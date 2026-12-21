import { randomUUID } from 'crypto';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import { pointsEarningRules, pointsRequests, positions, teachers, users } from '../db/schema.js';
import { parseList } from '../utils/jsonList.js';
import { readBranches } from './branches.service.js';
import { readCoreValues } from './coreValues.service.js';
import { linkedCoreValues } from './coreValues.logic.js';
import { pointsRefusalOf } from './points.logic.js';
import { pointsActorOf } from './pointsAccess.service.js';
import { decidersOf } from './pointsDeciders.service.js';
import { refuse, type Refusal } from './pointsLedger.service.js';
import { colleagueLabels, onceMonthOf, type Colleague, type PickBlock } from './pointsRequests.logic.js';
import { isCurrentStaff } from './staffAccess.service.js';
import { nameOf } from './userNames.service.js';

// A colleague's points request, asking side (ADR 0045, piece 2): what can be asked for and of whom, sending, the
// person's own requests and withdrawing one. Deciding is piece 3; nobody is told yet (piece 4).

type Asker = { id: string; role: string; teacherId?: string | null };

const DUPLICATE_KEY = 'ER_DUP_ENTRY';
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/** Current staff with the name colleagues see (their display name, else their name), branch and position. */
async function currentStaff(): Promise<(Colleague & { hasManager: boolean })[]> {
  const [rows, branches, posRows] = await Promise.all([
    db.select({
      id: teachers.id, name: teachers.name, displayName: users.displayName, isActive: teachers.isActive,
      resignedAt: teachers.resignedAt, branchIds: teachers.branchIds, positionId: teachers.positionId,
      reportsTo: teachers.reportsToTeacherId,
    }).from(teachers).leftJoin(users, eq(users.teacherId, teachers.id)),
    readBranches(),
    db.select({ id: positions.positionId, name: positions.name }).from(positions),
  ]);
  const branchName = new Map(branches.filter(b => b.id).map(b => [b.id!, b.name]));
  const positionName = new Map(posRows.map(p => [p.id, p.name]));
  const byId = new Map<string, Colleague & { hasManager: boolean }>();
  // One row each: a staff record has at most one sign-in (User.teacherId is unique).
  for (const t of rows) {
    if (!isCurrentStaff(t)) continue;
    const branch = parseList(t.branchIds).map(id => branchName.get(id)).filter(Boolean).join(', ') || null;
    byId.set(t.id, {
      teacherId: t.id, name: t.displayName || t.name, branch,
      position: t.positionId ? positionName.get(t.positionId) ?? null : null, hasManager: !!t.reportsTo,
    });
  }
  return [...byId.values()];
}

/** The rules that may be asked for: active, with requests switched on. */
async function requestableRules() {
  const [rows, values] = await Promise.all([
    db.select({
      id: pointsEarningRules.id, icon: pointsEarningRules.icon, label: pointsEarningRules.label,
      amount: pointsEarningRules.amount, coreValueIds: pointsEarningRules.coreValueIds,
    }).from(pointsEarningRules)
      .where(and(eq(pointsEarningRules.active, true), eq(pointsEarningRules.staffCanRequest, true))),
    readCoreValues(),
  ]);
  return rows.sort((a, b) => a.label.localeCompare(b.label))
    .map(({ coreValueIds, ...r }) => ({ ...r, coreValues: linkedCoreValues(values, coreValueIds) }));
}

/** Why each colleague can't be picked by this person, or null (BR-PTS-166, 167, 169). */
async function blocksFor(asker: Asker, people: readonly (Colleague & { hasManager: boolean })[]): Promise<Map<string, PickBlock | null>> {
  const [actor, deciders] = await Promise.all([pointsActorOf(asker), decidersOf(people.map(p => p.teacherId), asker.id)]);
  return new Map(people.map(p => [p.teacherId,
    pointsRefusalOf(actor, { teacherId: p.teacherId, name: p.name, current: true, hasManager: p.hasManager }) === null ? 'canGrant'
      : deciders.get(p.teacherId) ? null : 'noDecider']));
}

/**
 * What the request form offers: the rules; every other current colleague with why they can't be picked; and what this
 * person has already asked for this month (waiting, approved or declined), so the form can say so before sending.
 */
export async function requestOptions(asker: Asker, now = new Date()) {
  const [rules, staff, asked] = await Promise.all([
    requestableRules(), currentStaff(),
    db.select({ teacherId: pointsRequests.teacherId, ruleId: pointsRequests.ruleId }).from(pointsRequests)
      .where(and(eq(pointsRequests.requesterTeacherId, asker.teacherId!), eq(pointsRequests.onceMonth, onceMonthOf(now)))),
  ]);
  const others = staff.filter(p => p.teacherId !== asker.teacherId);
  const blocks = await blocksFor(asker, others);
  return {
    rules,
    colleagues: colleagueLabels(others).map(c => ({ ...c, blocked: blocks.get(c.teacherId) ?? null })),
    askedThisMonth: asked,
  };
}

/** Sends a request, after every check the form shows (BR-PTS-165 to 169, 174). Once a month is the database's unique key. */
export async function sendRequest(asker: Asker, input: { teacherId: string; ruleId: string; note: string }, now = new Date()): Promise<Refusal | { id: string }> {
  const me = asker.teacherId!;
  if (input.teacherId === me) return refuse(400, 'You can’t ask for points for yourself.');
  const staff = await currentStaff();
  if (!staff.some(p => p.teacherId === me)) return refuse(403, 'Only current staff can ask for points for a colleague.');
  const colleague = staff.find(p => p.teacherId === input.teacherId);
  if (!colleague) return refuse(409, 'This colleague has left or can’t be found.', { code: 'COLLEAGUE_GONE' });
  const rule = (await requestableRules()).find(r => r.id === input.ruleId);
  if (!rule) return refuse(409, 'This earning rule can’t be asked for any more.', { code: 'RULE_OFF' });
  const block = (await blocksFor(asker, [colleague])).get(colleague.teacherId);
  const first = firstName(colleague.name);
  if (block === 'canGrant') return refuse(409, `You can grant ${first} points yourself, in Grant points.`, { code: 'CAN_GRANT' });
  if (block === 'noDecider') return refuse(409, `Nobody can decide points for ${first} at the moment.`, { code: 'NO_DECIDER' });

  const id = randomUUID();
  try {
    await db.insert(pointsRequests).values({
      id, requesterUserId: asker.id, requesterTeacherId: me, requesterName: (await nameOf(asker.id, '')) || staffName(staff, me),
      teacherId: colleague.teacherId, ruleId: rule.id, ruleLabel: rule.label, note: input.note, status: 'WAITING',
      onceMonth: onceMonthOf(now), createdAt: now, updatedAt: now,
    });
  } catch (e) {
    if ((e as { code?: string }).code === DUPLICATE_KEY || (e as { cause?: { code?: string } }).cause?.code === DUPLICATE_KEY) {
      return refuse(409, `You’ve already asked for “${rule.label}” for ${first} this month.`, { code: 'ONCE_A_MONTH' });
    }
    throw e;
  }
  return { id };
}

const staffName = (staff: readonly Colleague[], id: string) => staff.find(p => p.teacherId === id)?.name ?? '';

/**
 * The person's own requests, newest first (BR-PTS-172, 173): the colleague, the rule, what they wrote, where it stands
 * and a decline's reason. Never who decided.
 */
export async function myRequests(teacherId: string) {
  const rows = await db.select({
    id: pointsRequests.id, teacherId: pointsRequests.teacherId, ruleId: pointsRequests.ruleId, ruleLabel: pointsRequests.ruleLabel,
    note: pointsRequests.note, status: pointsRequests.status, reason: pointsRequests.reason, amount: pointsRequests.amount,
    createdAt: pointsRequests.createdAt, endedAt: pointsRequests.endedAt,
  }).from(pointsRequests).where(eq(pointsRequests.requesterTeacherId, teacherId)).orderBy(desc(pointsRequests.createdAt));
  if (!rows.length) return [];
  const names = await db.select({ id: teachers.id, name: teachers.name, displayName: users.displayName })
    .from(teachers).leftJoin(users, eq(users.teacherId, teachers.id))
    .where(inArray(teachers.id, [...new Set(rows.map(r => r.teacherId))]));
  const nameOfColleague = new Map<string, string>();
  for (const n of names) if (!nameOfColleague.get(n.id) || n.displayName) nameOfColleague.set(n.id, n.displayName || n.name);
  return rows.map(r => ({ ...r, colleagueName: nameOfColleague.get(r.teacherId) ?? '' }));
}

/** Withdraws one that still waits (BR-PTS-173); it then no longer counts towards once a month. */
export async function withdrawRequest(teacherId: string, id: string, now = new Date()): Promise<Refusal | null> {
  const [result] = await db.update(pointsRequests)
    .set({ status: 'WITHDRAWN', onceMonth: null, endedAt: now, updatedAt: now })
    .where(and(eq(pointsRequests.id, id), eq(pointsRequests.requesterTeacherId, teacherId), eq(pointsRequests.status, 'WAITING')));
  if (result.affectedRows === 1) return null;
  const [row] = await db.select({ status: pointsRequests.status }).from(pointsRequests)
    .where(and(eq(pointsRequests.id, id), eq(pointsRequests.requesterTeacherId, teacherId)));
  return row ? refuse(409, 'This request has already been decided.', { code: 'ALREADY_DECIDED', status: row.status })
    : refuse(404, 'Request not found');
}
