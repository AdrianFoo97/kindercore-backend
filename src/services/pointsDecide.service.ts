import { and, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { pointsEarningRules, pointsRequestFiles, pointsRequests, pointsTransactions, positions, teachers, users } from '../db/schema.js';
import { EARNED_KIND, pointsChangeRefusal, type PointsTarget } from './points.logic.js';
import { pointsActorOf, pointsTargetOf } from './pointsAccess.service.js';
import { writeGrant, type Granted } from './pointsGrant.service.js';
import { lockTeacherLedger, refuse, type Refusal } from './pointsLedger.service.js';
import { COUNTED_STATUSES, isSelfRequest } from './pointsRequests.logic.js';
import { sentFile } from './pointsRequestFiles.logic.js';
import { requestOwnedFiles } from './pointsRequestFiles.service.js';
import { readCoreValues } from './coreValues.service.js';
import { linkedCoreValues } from './coreValues.logic.js';
import { isCurrentStaff, malaysiaDate } from './staffAccess.service.js';
import { nameOf } from './userNames.service.js';
import { notifyOwner } from './notifications.service.js';
import { myPointsMessage, myPointsRequestMessage } from './notifications.logic.js';

// A points request ("nomination" on screen), deciding side (ADR 0045, piece 3), for a colleague or for yourself (ADR
// 0055): the waiting list, approve and decline. Deciding is the grant rule (pointsChangeRefusal, ADR 0042) plus "not the
// one who asked"; it's checked when they decide, so a changed Reports-to or access role counts at once.

type Decider = { id: string; role: string; email: string; teacherId?: string | null };

/** They sent it: by their sign-in, or by their staff record (a sign-in removed and invited again gets a new id). */
const sentBy = (r: { requesterUserId: string; requesterTeacherId: string }, who: Decider) =>
  r.requesterUserId === who.id || (!!who.teacherId && r.requesterTeacherId === who.teacherId);

/** The first moment of this Malaysian calendar year (UTC+8), for "approved this year" (BR-PTS-176). */
const yearStart = (now: Date) => new Date(Date.UTC(Number(malaysiaDate(now).slice(0, 4)), 0, 1) - 8 * 3600_000);

/**
 * How many times each person was given points under each rule in each Malaysian month (BR-PTS-251): their earned rows,
 * from anyone, keyed "teacherId|ruleId|YYYY-MM". One grouped read over PointsTransaction_rule_idx; a removed grant is gone.
 */
async function givenIn(people: string[], ruleIds: string[], months: string[]): Promise<Map<string, number>> {
  if (!people.length) return new Map();
  const sorted = [...months].sort();
  const month = sql<string>`LEFT(${pointsTransactions.date}, 7)`;
  const rows = await db.select({ teacherId: pointsTransactions.teacherId, ruleId: pointsTransactions.ruleId, month, n: sql<number>`COUNT(*)` })
    .from(pointsTransactions)
    .where(and(inArray(pointsTransactions.ruleId, ruleIds), eq(pointsTransactions.kind, EARNED_KIND),
      gte(pointsTransactions.date, `${sorted[0]}-01`), lte(pointsTransactions.date, `${sorted[sorted.length - 1]}-31`),
      inArray(pointsTransactions.teacherId, people)))
    .groupBy(pointsTransactions.teacherId, pointsTransactions.ruleId, month);
  return new Map(rows.map(r => [`${r.teacherId}|${r.ruleId}|${r.month}`, Number(r.n)]));
}

/** The colleagues as the grant rule needs them (pointsTargetOf), in one read. */
async function targetsOf(ids: string[]): Promise<Map<string, PointsTarget>> {
  const rows = await db.select({
    id: teachers.id, name: teachers.name, isActive: teachers.isActive, resignedAt: teachers.resignedAt, reportsTo: teachers.reportsToTeacherId,
  }).from(teachers).where(inArray(teachers.id, ids));
  return new Map(rows.map(t => [t.id, { teacherId: t.id, name: t.name, current: isCurrentStaff(t), hasManager: !!t.reportsTo }]));
}

const shownNames = async (ids: string[]) => {
  if (!ids.length) return new Map<string, string>();
  const rows = await db.select({ id: teachers.id, name: teachers.name, displayName: users.displayName })
    .from(teachers).leftJoin(users, eq(users.teacherId, teachers.id)).where(inArray(teachers.id, ids));
  return new Map(rows.map(r => [r.id, r.displayName || r.name]));
};

/** Each colleague's position, so two people with the same name can be told apart in the list. */
const positionsOf = async (ids: string[]) => {
  const rows = await db.select({ id: teachers.id, position: positions.name })
    .from(teachers).leftJoin(positions, eq(positions.positionId, teachers.positionId)).where(inArray(teachers.id, ids));
  return new Map(rows.map(r => [r.id, r.position ?? null]));
};

/**
 * Waiting requests, oldest first (BR-PTS-175, 176, 205): those this reader may decide; and, for whole-school HR, the rest
 * view only, with why. Never one about the reader — their own for themselves included (BR-PTS-248) — nor one they sent.
 * Each has the rule as it is now, how many others wait for the same colleague and rule (whoever sent them), how many were
 * approved between the two this year, each way, and which of the requester's requests for that colleague and rule it is
 * in the month it was sent (`ordinal`, BR-PTS-226). A request for yourself (`self`, ADR 0055) has no "each way" counts
 * (null), and how many times they were given points under the rule in the month it was sent (`givenThisMonth`, BR-PTS-251).
 */
export async function waitingRequests(reader: Decider, wholeSchool: boolean, now = new Date()) {
  const rows = await db.select().from(pointsRequests).where(eq(pointsRequests.status, 'WAITING')).orderBy(pointsRequests.createdAt);
  const mine = rows.filter(r => r.teacherId !== reader.teacherId && !sentBy(r, reader));
  if (!mine.length) return [];
  const actor = await pointsActorOf(reader);
  const people = [...new Set(mine.flatMap(r => [r.teacherId, r.requesterTeacherId]))];
  const colleagues = [...new Set(mine.map(r => r.teacherId))];
  const selves = mine.filter(isSelfRequest);
  const [targets, names, jobs, rules, approved, counted, values, files, given] = await Promise.all([
    targetsOf(colleagues),
    shownNames(people),
    positionsOf(colleagues),
    db.select({ id: pointsEarningRules.id, amount: pointsEarningRules.amount, active: pointsEarningRules.active, coreValueIds: pointsEarningRules.coreValueIds })
      .from(pointsEarningRules).where(inArray(pointsEarningRules.id, [...new Set(mine.map(r => r.ruleId))])),
    db.select({ from: pointsRequests.requesterTeacherId, to: pointsRequests.teacherId, n: sql<number>`COUNT(*)` })
      .from(pointsRequests)
      .where(and(eq(pointsRequests.status, 'APPROVED'), gte(pointsRequests.endedAt, yearStart(now)), inArray(pointsRequests.requesterTeacherId, people), inArray(pointsRequests.teacherId, people)))
      .groupBy(pointsRequests.requesterTeacherId, pointsRequests.teacherId),
    // Every request that counts towards a limit, in the months these were sent: the ordinal is counted from them.
    db.select({ id: pointsRequests.id, from: pointsRequests.requesterTeacherId, to: pointsRequests.teacherId, ruleId: pointsRequests.ruleId,
      sentMonth: pointsRequests.sentMonth, createdAt: pointsRequests.createdAt })
      .from(pointsRequests)
      // Narrowed to these requesters, colleagues and rules so it range-scans PointsRequest_count_idx.
      .where(and(inArray(pointsRequests.requesterTeacherId, [...new Set(mine.map(r => r.requesterTeacherId))]), inArray(pointsRequests.teacherId, colleagues),
        inArray(pointsRequests.ruleId, [...new Set(mine.map(r => r.ruleId))]), inArray(pointsRequests.status, [...COUNTED_STATUSES]),
        inArray(pointsRequests.sentMonth, [...new Set(mine.map(r => r.sentMonth))]))),
    readCoreValues(),
    requestOwnedFiles(mine.map(r => r.id)),
    givenIn([...new Set(selves.map(r => r.teacherId))], [...new Set(selves.map(r => r.ruleId))], [...new Set(selves.map(r => r.sentMonth))]),
  ]);
  const targetOf = targets;
  const ruleOf = new Map(rules.map(r => [r.id, r]));
  const approvedCount = (from: string, to: string) => Number(approved.find(a => a.from === from && a.to === to)?.n ?? 0);
  const waitingFor = (r: typeof mine[number]) => rows.filter(o => o.teacherId === r.teacherId && o.ruleId === r.ruleId).length - 1;
  // Sent at the same instant: the id breaks the tie, so two never share an ordinal.
  const ordinalOf = (r: typeof mine[number]) => counted.filter(o => o.from === r.requesterTeacherId && o.to === r.teacherId
    && o.ruleId === r.ruleId && o.sentMonth === r.sentMonth
    && (o.createdAt < r.createdAt || (o.createdAt.getTime() === r.createdAt.getTime() && o.id <= r.id))).length;

  return mine.flatMap(r => {
    const target = targetOf.get(r.teacherId);
    const why = target ? pointsChangeRefusal(actor, target) : 'This colleague’s record was removed.';
    if (why && !wholeSchool) return [];
    const rule = ruleOf.get(r.ruleId);
    const self = isSelfRequest(r);
    return [{
      id: r.id, colleague: { teacherId: r.teacherId, name: names.get(r.teacherId) ?? '', position: jobs.get(r.teacherId) ?? null },
      requesterName: names.get(r.requesterTeacherId) || r.requesterName,
      ruleId: r.ruleId, ruleLabel: r.ruleLabel, note: r.note, createdAt: r.createdAt,
      // The rule as it is now: its points, or why it can't be approved (BR-PTS-171, 177).
      rule: rule ? { amount: rule.amount, active: rule.active, coreValues: linkedCoreValues(values, rule.coreValueIds) } : null,
      othersWaiting: waitingFor(r),
      self,
      // About two people, so not for yourself (BR-PTS-251).
      approvedThisYear: self ? null : { toThem: approvedCount(r.requesterTeacherId, r.teacherId), fromThem: approvedCount(r.teacherId, r.requesterTeacherId) },
      ...(self ? { givenThisMonth: given.get(`${r.teacherId}|${r.ruleId}|${r.sentMonth}`) ?? 0 } : {}),
      ordinal: ordinalOf(r), sentMonth: r.sentMonth,
      canDecide: !why, why,
      // Waiting, so every reader here may open them (ADR 0054); Remove is the take-down's own gate (C).
      files: (files.get(r.id) ?? []).map(file => sentFile(file, true)), canRemoveFiles: wholeSchool,
    }];
  });
}

/**
 * The request as a decider may act on it: refused for their own request for themselves, admins included (BR-PTS-248 — they
 * know it exists); 404 when it's about them (they never learn of it); refused when they can't.
 */
async function decidable(decider: Decider, id: string): Promise<{ refused: Refusal } | { request: typeof pointsRequests.$inferSelect }> {
  const [r] = await db.select().from(pointsRequests).where(eq(pointsRequests.id, id));
  // First, before any other check: nobody decides their own (ADR 0055).
  if (r && isSelfRequest(r) && !!decider.teacherId && r.teacherId === decider.teacherId) {
    return { refused: refuse(403, 'Someone else decides a nomination for yourself.') };
  }
  if (!r || r.teacherId === decider.teacherId) return { refused: refuse(404, 'Request not found') };
  if (sentBy(r, decider)) return { refused: refuse(403, 'Someone else decides a nomination you sent.') };
  const [actor, target] = await Promise.all([pointsActorOf(decider), pointsTargetOf(r.teacherId)]);
  if (!target) return { refused: refuse(404, 'Request not found') };
  const refusal = pointsChangeRefusal(actor, target);
  return refusal ? { refused: refuse(403, refusal) } : { request: r };
}

/**
 * Already decided: who and when, for the second of two people deciding at once (BR-PTS-179). `byYou` lets a retry after
 * a lost answer, or a second tab, count as done rather than as someone else deciding.
 */
const alreadyDecided = (r: { status: string; decidedByUserId: string | null; decidedByName: string | null; endedAt: Date | null }, decider: Decider) =>
  refuse(409, 'This nomination has already been decided.', {
    code: 'ALREADY_DECIDED', status: r.status, decidedByName: r.decidedByName, endedAt: r.endedAt, byYou: r.decidedByUserId === decider.id,
  });

/**
 * Approve: an ordinary grant of the rule as it is now, with the request's words as its note and the requester as "Suggested
 * by" (BR-PTS-171) — or, for yourself, marked self-requested with nobody as "Suggested by" (BR-PTS-250). Refused, with
 * nothing granted, if the points shown aren't the rule's now, or it was switched off or deleted (BR-PTS-177), or someone
 * decided it first (BR-PTS-179).
 */
export async function approveRequest(decider: Decider, id: string, amount: number, now = new Date()): Promise<Refusal | Granted> {
  const found = await decidable(decider, id);
  if ('refused' in found) return found.refused;
  const { request } = found;
  const name = (await nameOf(decider.id, '')) || null;
  const result = await db.transaction(async (tx): Promise<Refusal | Granted> => {
    // The person's ledger first, then the request: the same order as every grant, so two approvals queue up.
    await lockTeacherLedger(tx, request.teacherId);
    const [r] = await tx.select().from(pointsRequests).where(eq(pointsRequests.id, id)).for('update');
    if (!r) return refuse(404, 'Request not found');
    if (r.status !== 'WAITING') return alreadyDecided(r, decider);
    const granted = await writeGrant(tx, {
      teacherId: r.teacherId, amount, ruleId: r.ruleId, label: r.ruleLabel, note: r.note,
    }, { id: decider.id, email: decider.email, name }, now,
    isSelfRequest(r) ? { self: true } : { suggestedBy: { userId: r.requesterUserId, name: r.requesterName } });
    if ('status' in granted) return granted;
    await tx.update(pointsRequests).set({
      status: 'APPROVED', endedAt: now, updatedAt: now, decidedByUserId: decider.id, decidedByName: name,
      amount: granted.amount, transactionId: granted.id,
    }).where(eq(pointsRequests.id, id));
    // The grant owns the files from now on, in the same commit (ADR 0054 "Approving moves the owner").
    await tx.update(pointsRequestFiles).set({ transactionId: granted.id })
      .where(and(eq(pointsRequestFiles.requestId, id), isNull(pointsRequestFiles.transactionId)));
    return granted;
  });
  if ('status' in result) return result;
  // After the commit, as grants do: the person gets the usual bell with who nominated them; the requester, that it was
  // approved. For yourself, the one bell (BR-PTS-253).
  const self = isSelfRequest(request);
  const names = await shownNames([request.teacherId, request.requesterTeacherId]);
  await notifyOwner(tid => myPointsMessage({
    teacherId: tid, amount: result.amount, label: result.label, coreValues: result.coreValues.map(v => v.name),
    ...(self ? { selfRequested: true } : { suggestedBy: names.get(request.requesterTeacherId) || request.requesterName }),
  }), { teacherId: request.teacherId }, { actorUserId: decider.id });
  if (!self) await notifyOwner(tid => myPointsRequestMessage({
    teacherId: tid, outcome: 'approved', colleague: names.get(request.teacherId) ?? '', ruleLabel: result.label, amount: result.amount,
  }), { teacherId: request.requesterTeacherId }, { actorUserId: decider.id });
  return result;
}

/** Decline, with the reason the requester sees (BR-PTS-172). It still counts towards the rule's limit (BR-PTS-222). */
export async function declineRequest(decider: Decider, id: string, reason: string, now = new Date()): Promise<Refusal | null> {
  const found = await decidable(decider, id);
  if ('refused' in found) return found.refused;
  const name = (await nameOf(decider.id, '')) || null;
  const [result] = await db.update(pointsRequests).set({
    status: 'DECLINED', reason, endedAt: now, updatedAt: now, decidedByUserId: decider.id, decidedByName: name,
  }).where(and(eq(pointsRequests.id, id), eq(pointsRequests.status, 'WAITING')));
  if (result.affectedRows === 1) {
    const names = await shownNames([found.request.teacherId]);
    await notifyOwner(tid => myPointsRequestMessage({
      teacherId: tid, outcome: 'declined', colleague: names.get(found.request.teacherId) ?? '', ruleLabel: found.request.ruleLabel, reason,
      self: isSelfRequest(found.request),
    }), { teacherId: found.request.requesterTeacherId }, { actorUserId: decider.id });
    return null;
  }
  const [r] = await db.select().from(pointsRequests).where(eq(pointsRequests.id, id));
  return r ? alreadyDecided(r, decider) : refuse(404, 'Request not found');
}
