import { randomUUID } from 'crypto';
import { and, desc, eq, inArray, or } from 'drizzle-orm';
import { db } from '../db/client.js';
import { pointsEarningRules, pointsRequestFiles, pointsRequests, positions, teachers, users } from '../db/schema.js';
import { parseList } from '../utils/jsonList.js';
import { readBranches } from './branches.service.js';
import { readCoreValues } from './coreValues.service.js';
import { linkedCoreValues } from './coreValues.logic.js';
import { firstName, pointsRefusalOf } from './points.logic.js';
import { pointsActorOf } from './pointsAccess.service.js';
import { decidersOf } from './pointsDeciders.service.js';
import { refuse, type Refusal } from './pointsLedger.service.js';
import {
  colleagueLabels, countsTowardsLimit, FOR_YOURSELF, isSelfRequest, limitOf, limitReachedMessage, receiveFullMessage, receiveLimitProblem,
  sentMonthOf, underLimit, type Colleague, type PickBlock,
} from './pointsRequests.logic.js';
import { receivedCounts } from './pointsGrant.service.js';
import { lockedTransaction } from '../db/lockedTransaction.js';
import { fileStem } from './privateUploads.service.js';
import { evidenceProblem, requestFileKind, requestFileProblem, requesterFiles } from './pointsRequestFiles.logic.js';
import { requestOwnedFiles } from './pointsRequestFiles.service.js';
import { isCurrentStaff } from './staffAccess.service.js';
import { withColleaguePhotos } from './boardPhotos.service.js';
import { nameOf } from './userNames.service.js';
import { notifyPeople } from './notifications.service.js';
import { pointsRequestedMessage } from './notifications.logic.js';

// A points request ("nomination" on screen), asking side (ADR 0045, piece 2), for a colleague or for yourself (ADR 0055):
// what can be asked for and of whom, sending, the person's own requests and withdrawing one. Deciding is pointsDecide.service; the people who decide are told when one is sent (piece 4).

type Asker = { id: string; role: string; teacherId?: string | null };

/** Current staff with the name colleagues see (their display name, else their name), branch, position and staff colour. */
async function currentStaff(): Promise<(Colleague & { hasManager: boolean; color: string })[]> {
  const [rows, branches, posRows] = await Promise.all([
    db.select({
      id: teachers.id, name: teachers.name, color: teachers.color, displayName: users.displayName, isActive: teachers.isActive,
      resignedAt: teachers.resignedAt, branchIds: teachers.branchIds, positionId: teachers.positionId,
      reportsTo: teachers.reportsToTeacherId,
    }).from(teachers).leftJoin(users, eq(users.teacherId, teachers.id)),
    readBranches(),
    db.select({ id: positions.positionId, name: positions.name }).from(positions),
  ]);
  const branchName = new Map(branches.filter(b => b.id).map(b => [b.id!, b.name]));
  const positionName = new Map(posRows.map(p => [p.id, p.name]));
  const byId = new Map<string, Colleague & { hasManager: boolean; color: string }>();
  // One row each: a staff record has at most one sign-in (User.teacherId is unique).
  for (const t of rows) {
    if (!isCurrentStaff(t)) continue;
    const branch = parseList(t.branchIds).map(id => branchName.get(id)).filter(Boolean).join(', ') || null;
    byId.set(t.id, {
      teacherId: t.id, name: t.displayName || t.name, branch,
      position: t.positionId ? positionName.get(t.positionId) ?? null : null, hasManager: !!t.reportsTo, color: t.color,
    });
  }
  return [...byId.values()];
}

/**
 * The rules that may be asked for: active, with requests switched on for a colleague, for yourself or both — which, and
 * each kind's limit (ADR 0055). Sending checks the kind (allows).
 */
async function requestableRules() {
  const [rows, values] = await Promise.all([
    db.select({
      id: pointsEarningRules.id, icon: pointsEarningRules.icon, label: pointsEarningRules.label,
      amount: pointsEarningRules.amount, coreValueIds: pointsEarningRules.coreValueIds,
      forColleague: pointsEarningRules.staffCanRequest, forSelf: pointsEarningRules.staffCanRequestSelf,
      requestLimit: pointsEarningRules.requestLimit, selfRequestLimit: pointsEarningRules.selfRequestLimit,
      receiveLimit: pointsEarningRules.receiveLimit, evidenceRequired: pointsEarningRules.evidenceRequired,
    }).from(pointsEarningRules)
      .where(and(eq(pointsEarningRules.active, true),
        or(eq(pointsEarningRules.staffCanRequest, true), eq(pointsEarningRules.staffCanRequestSelf, true)))),
    readCoreValues(),
  ]);
  return rows.sort((a, b) => a.label.localeCompare(b.label))
    .map(({ coreValueIds, ...r }) => ({ ...r, coreValues: linkedCoreValues(values, coreValueIds) }));
}

/** Whether a requestable rule may be asked for this kind of request (BR-PTS-243). */
const allows = (rule: { forColleague: boolean; forSelf: boolean }, self: boolean) => (self ? rule.forSelf : rule.forColleague);

/**
 * Why each person can't be picked by this one, or null (BR-PTS-166, 167, 169); and who would decide for each. For the asker
 * themselves it is never 'canGrant' — pointsRefusalOf answers 'own' — so only 'noDecider' or null (BR-PTS-247, 248).
 */
async function blocksFor(asker: Asker, people: readonly (Colleague & { hasManager: boolean })[]) {
  const [actor, deciders] = await Promise.all([pointsActorOf(asker), decidersOf(people.map(p => p.teacherId), asker.id)]);
  const blocks = new Map<string, PickBlock | null>(people.map(p => [p.teacherId,
    pointsRefusalOf(actor, { teacherId: p.teacherId, name: p.name, current: true, hasManager: p.hasManager }) === null ? 'canGrant'
      : deciders.get(p.teacherId) ? null : 'noDecider']));
  return { blocks, deciders };
}

/**
 * What the request form offers: the rules, each with the kinds it allows and their limits (null = none); whether anyone
 * can decide for the asker themselves (ADR 0055); every other current colleague with why they can't be picked; how many
 * this person has asked this month for each person and rule — their own id is the count for themselves (counted ones
 * only, BR-PTS-222); who can't receive each rule again this month — ids only, never counts (ADR 0071; BR-PTS-290); and
 * the Malaysian month, so the form's "in December" doesn't depend on the phone's clock (ADR 0049).
 * Each colleague has their staff colour and photo link (ADR 0074). Photos only for someone they could nominate: while
 * some rule allows nominating a colleague, and not for one nobody can decide for; none at all when `photos` is off —
 * someone viewing this person's staff app (BR-PTS-346).
 */
export async function requestOptions(asker: Asker, now = new Date(), { photos = true }: { photos?: boolean } = {}) {
  const month = sentMonthOf(now);
  const [rules, staff, sent] = await Promise.all([
    requestableRules(), currentStaff(),
    db.select({ teacherId: pointsRequests.teacherId, ruleId: pointsRequests.ruleId, status: pointsRequests.status }).from(pointsRequests)
      .where(and(eq(pointsRequests.requesterTeacherId, asker.teacherId!), eq(pointsRequests.sentMonth, month))),
  ]);
  const others = staff.filter(p => p.teacherId !== asker.teacherId);
  const me = staff.find(p => p.teacherId === asker.teacherId);
  const colorOf = new Map(others.map(p => [p.teacherId, p.color]));
  const [{ blocks }, receiveFull] = await Promise.all([blocksFor(asker, me ? [...others, me] : others), fullThisMonth(rules, staff, month)]);
  // Their staff colour, for the avatar: what every colleague may already see of a staff record (staffRecordAccess).
  const listed = colleagueLabels(others).map(c => ({
    ...c, color: colorOf.get(c.teacherId) ?? null, blocked: blocks.get(c.teacherId) ?? null,
  }));
  const canNominateColleague = photos && rules.some(r => r.forColleague);
  const withPhotos = new Map((await withColleaguePhotos(
    canNominateColleague ? listed.filter(c => c.blocked !== 'noDecider') : [], asker.id, now,
  )).map(c => [c.teacherId, c]));
  const colleagues = listed.map(c => withPhotos.get(c.teacherId) ?? { ...c, photo: null });
  const counts = new Map<string, { teacherId: string; ruleId: string; count: number }>();
  for (const r of sent) {
    if (!countsTowardsLimit(r.status)) continue;
    const key = `${r.teacherId}:${r.ruleId}`;
    counts.set(key, { teacherId: r.teacherId, ruleId: r.ruleId, count: (counts.get(key)?.count ?? 0) + 1 });
  }
  return {
    rules,
    self: { blocked: me && blocks.get(me.teacherId) == null ? null : 'noDecider' as const },
    colleagues,
    askedThisMonth: [...counts.values()],
    receiveFull,
    month,
  };
}

/** For each rule with a received limit, the current staff already given it that many times this month (ADR 0071). */
async function fullThisMonth(rules: { id: string; receiveLimit: number | null }[], staff: readonly Colleague[], month: string) {
  const limitOfRule = new Map(rules.filter(r => r.receiveLimit != null).map(r => [r.id, r.receiveLimit]));
  const current = new Set(staff.map(p => p.teacherId));
  const full: Record<string, string[]> = {};
  for (const c of await receivedCounts(db, { ruleIds: [...limitOfRule.keys()], month })) {
    if (!current.has(c.teacherId) || !receiveLimitProblem(limitOfRule.get(c.ruleId) ?? null, c.count)) continue;
    (full[c.ruleId] ??= []).push(c.teacherId);
  }
  return full;
}

/**
 * Sends a request, for a colleague or — `teacherId` the asker's own — for yourself (ADR 0055), after every check the form
 * shows (BR-PTS-165 to 169, 246 to 248), within its kind's limit (BR-PTS-220 to 224, 244, 245). With a limit, this person's
 * requests for this person, rule and month are locked FOR UPDATE (the range, gaps included) and counted before the insert,
 * so two sent at once can't both pass; the deadlock that can cause is retried (ADR 0049). The range holds one kind only, so
 * the two limits share nothing.
 */
export async function sendRequest(asker: Asker, input: SendInput, now = new Date()): Promise<Refusal | { id: string }> {
  const me = asker.teacherId!;
  const self = input.teacherId === me;
  const files = input.files ?? [];
  const fileProblem = requestFileProblem(files);
  if (fileProblem) return refuse(400, fileProblem, { code: 'FILE_PROBLEM' });
  const staff = await currentStaff();
  if (!staff.some(p => p.teacherId === me)) return refuse(403, 'Only current staff can nominate.');
  const colleague = staff.find(p => p.teacherId === input.teacherId);
  if (!colleague) return refuse(409, 'This colleague has left or can’t be found.', { code: 'COLLEAGUE_GONE' });
  const rule = (await requestableRules()).find(r => r.id === input.ruleId);
  if (!rule) return refuse(409, 'This earning rule no longer allows nominations.', { code: 'RULE_OFF' });
  if (!allows(rule, self)) {
    return refuse(409, `“${rule.label}” can’t be used to nominate ${self ? 'yourself' : 'a colleague'}.`, { code: 'RULE_OFF' });
  }
  // As the activity is now: switched to Required while the form was open refuses this send (BR-PTS-365; ADR 0081).
  const noEvidence = evidenceProblem(rule, files.length);
  if (noEvidence) return refuse(400, noEvidence, { code: 'EVIDENCE_REQUIRED' });
  const { blocks, deciders } = await blocksFor(asker, [colleague]);
  const block = blocks.get(colleague.teacherId);
  const first = firstName(colleague.name);
  // Never for yourself: nobody may grant themselves (blocksFor).
  if (block === 'canGrant') return refuse(409, `You can grant ${first} happiness points yourself, in Grant happiness points.`, { code: 'CAN_GRANT' });
  if (block === 'noDecider') {
    return refuse(409, `Nobody can decide happiness points for ${self ? 'you' : first} at the moment.`, { code: 'NO_DECIDER' });
  }
  const month = sentMonthOf(now);
  // Already given the rule as often as it allows this month: refused early, without a lock — approving is the real check
  // (writeGrant). Never the count, nor who gave it (ADR 0071; BR-PTS-290).
  if (rule.receiveLimit != null) {
    const [counted] = await receivedCounts(db, { teacherIds: [colleague.teacherId], ruleIds: [rule.id], month });
    if (receiveLimitProblem(rule.receiveLimit, counted?.count ?? 0)) {
      return refuse(409, receiveFullMessage(self ? null : first, rule.label, month), { code: 'RECEIVE_LIMIT', month });
    }
  }

  const id = randomUUID();
  const requesterName = (await nameOf(asker.id, '')) || staffName(staff, me);
  const row = {
    id, requesterUserId: asker.id, requesterTeacherId: me, requesterName,
    teacherId: colleague.teacherId, ruleId: rule.id, ruleLabel: rule.label, note: input.note, status: 'WAITING' as const,
    // The form now tells the nominator the receiver will read it (ADR 0080); for yourself the words are your own.
    sentMonth: month, receiverSeesNote: input.receiverToldNote === true, createdAt: now, updatedAt: now,
  };
  // The request and its files are one commit (ADR 0054). The files are already on disk, so a deadlock retry only
  // inserts the same rows again.
  const fileRows = files.map((f, position) => ({
    id: fileStem(f.filename), fileName: f.filename, requestId: id, teacherId: colleague.teacherId,
    kind: requestFileKind(f.mimetype)!, mime: f.mimetype, size: f.size, name: f.originalname.slice(0, 120), position, createdAt: now,
  }));
  const save = async (tx: Pick<typeof db, 'insert'>) => {
    await tx.insert(pointsRequests).values(row);
    if (fileRows.length) await tx.insert(pointsRequestFiles).values(fileRows);
  };
  // No limit: nothing to count, so no lock (ADR 0049).
  if (limitOf(rule, self) == null) await db.transaction(save);
  else {
    const refusal = await lockedTransaction(async tx => {
      const mine = await tx.select({ status: pointsRequests.status }).from(pointsRequests).where(and(
        eq(pointsRequests.requesterTeacherId, me), eq(pointsRequests.teacherId, colleague.teacherId),
        eq(pointsRequests.ruleId, rule.id), eq(pointsRequests.sentMonth, month),
      )).for('update');
      // The limit as it is now, in the same transaction: HR may have just changed it.
      const [current] = await tx.select({ requestLimit: pointsEarningRules.requestLimit, selfRequestLimit: pointsEarningRules.selfRequestLimit })
        .from(pointsEarningRules).where(eq(pointsEarningRules.id, rule.id));
      const limit = current ? limitOf(current, self) : null;
      const count = mine.filter(r => countsTowardsLimit(r.status)).length;
      if (limit != null && !underLimit(limit, count)) {
        return refuse(409, limitReachedMessage(self ? FOR_YOURSELF : first, rule.label, limit, month, count), { code: 'REQUEST_LIMIT', limit, count, month });
      }
      await save(tx);
      return null;
    });
    if (refusal) return refusal;
  }
  // Told after the request is saved, outside the lock (ADR 0045, piece 4).
  await notifyPeople(pointsRequestedMessage({ requestId: id, requesterName: staffName(staff, me) || requesterName, colleagueName: colleague.name, ruleLabel: rule.label, self }),
    deciders.get(colleague.teacherId)?.userIds ?? [], { actorUserId: asker.id });
  return { id };
}

/** What the form sends; files are the ones multer already saved (ADR 0054). */
export interface SendInput {
  teacherId: string;
  ruleId: string;
  note: string;
  /** The form said "⟨name⟩ will see what you write." — only then may the person read the words (ADR 0080). */
  receiverToldNote?: boolean;
  files?: readonly { filename: string; mimetype: string; size: number; originalname: string }[];
}

const staffName = (staff: readonly Colleague[], id: string) => staff.find(p => p.teacherId === id)?.name ?? '';

/**
 * The person's own requests, newest first (BR-PTS-172, 173): the colleague (or `self`, ADR 0055), the rule, what they
 * wrote, where it stands and a decline's reason. Never who decided.
 */
export async function myRequests(teacherId: string) {
  const rows = await db.select({
    id: pointsRequests.id, teacherId: pointsRequests.teacherId, ruleId: pointsRequests.ruleId, ruleLabel: pointsRequests.ruleLabel,
    note: pointsRequests.note, status: pointsRequests.status, reason: pointsRequests.reason, amount: pointsRequests.amount,
    createdAt: pointsRequests.createdAt, endedAt: pointsRequests.endedAt,
  }).from(pointsRequests).where(eq(pointsRequests.requesterTeacherId, teacherId)).orderBy(desc(pointsRequests.createdAt));
  if (!rows.length) return [];
  const selfOf = (r: { teacherId: string }) => isSelfRequest({ requesterTeacherId: teacherId, teacherId: r.teacherId });
  const [names, files] = await Promise.all([
    db.select({ id: teachers.id, name: teachers.name, displayName: users.displayName })
      .from(teachers).leftJoin(users, eq(users.teacherId, teachers.id))
      .where(inArray(teachers.id, [...new Set(rows.map(r => r.teacherId))])),
    // Approved: the grant's now, for yourself too, so none here (BR-PTS-242, 258); withdrawn: none (ADR 0054 E).
    requestOwnedFiles(rows.filter(r => r.status !== 'WITHDRAWN' && r.status !== 'APPROVED').map(r => r.id)),
  ]);
  const nameOfColleague = new Map<string, string>();
  for (const n of names) if (!nameOfColleague.get(n.id) || n.displayName) nameOfColleague.set(n.id, n.displayName || n.name);
  return rows.map(r => {
    const self = selfOf(r);
    const sent = requesterFiles(r.status, files.get(r.id) ?? [], self);
    return { ...r, self, colleagueName: nameOfColleague.get(r.teacherId) ?? '', ...(sent?.length ? { files: sent } : {}) };
  });
}

/** Withdraws one that still waits (BR-PTS-173); it then no longer counts towards its rule's limit. */
export async function withdrawRequest(teacherId: string, id: string, now = new Date()): Promise<Refusal | null> {
  const [result] = await db.update(pointsRequests)
    .set({ status: 'WITHDRAWN', endedAt: now, updatedAt: now })
    .where(and(eq(pointsRequests.id, id), eq(pointsRequests.requesterTeacherId, teacherId), eq(pointsRequests.status, 'WAITING')));
  if (result.affectedRows === 1) return null;
  const [row] = await db.select({ status: pointsRequests.status }).from(pointsRequests)
    .where(and(eq(pointsRequests.id, id), eq(pointsRequests.requesterTeacherId, teacherId)));
  return row ? refuse(409, 'This nomination has already been decided.', { code: 'ALREADY_DECIDED', status: row.status })
    : refuse(404, 'Request not found');
}
