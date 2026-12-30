import { randomUUID } from 'crypto';
import { and, eq, gte, inArray, isNotNull, lte, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { pointsEarningRules, pointsTransactions, teachers, users } from '../db/schema.js';
import { linkedCoreValues, valuesOrNone, type CoreValue } from './coreValues.logic.js';
import { readCoreValues } from './coreValues.service.js';
import { EARNED_KIND, firstName, isAdjustment, kindForAdjustment, pointsChangeRefusal, type PointsActor } from './points.logic.js';
import { computeBalance, lockTeacherLedger, refuse, requestIdUsed, sentBefore, todayISO, type Refusal, type SentBefore, type Tx } from './pointsLedger.service.js';
import { monthDays, receiveLimitMessage, receiveLimitProblem } from './pointsRequests.logic.js';
import { isCurrentStaff, malaysiaDate } from './staffAccess.service.js';

// Writing a grant or a deduction (ADR 0044). The one place that does, so a grant made any other way follows the same rules.

export interface NewGrant {
  teacherId: string;
  /** Negative: a deduction. */
  amount: number;
  /** Null: "Other reason" or a deduction, whose points and `label` are the writer's own. */
  ruleId: string | null;
  label: string;
  note: string | null;
  /** The screen's id for the row (ADR 0047): a second send with it writes nothing. Left out: the server makes one. */
  requestId?: string;
}
/** Who writes it. `name` is what HR's history shows: a name or nothing, never their email. */
export interface Granter { id: string; email: string; name: string | null }
export interface Granted { id: string; amount: number; label: string; coreValues: CoreValue[]; /** An earlier send with this id wrote it. */ repeated?: true }
/**
 * A grant from a request (ADR 0045): a colleague's names who suggested it; the person's own is marked as such and names
 * nobody (ADR 0055). The rule must still be on — a request can wait for weeks, so approving it is a new decision, not one
 * made moments ago in an open pop-up.
 */
export type FromRequest = { suggestedBy: { userId: string; name: string } } | { self: true };

/**
 * Add it to the person's ledger, under their ledger lock. From a rule, the points, the name and the core values are the
 * rule's own as it is now; when the points asked for aren't the rule's, or it was deleted, nothing is written, so nobody
 * grants an amount they didn't see (BR-PTS-161). A rule only switched off meanwhile still grants.
 *
 * A rule with a received limit (ADR 0071) is refused once the person has been given it that many times this Malaysian
 * month, however it happened: counted here, under their ledger lock, so two grants at once can't both take the last place.
 *
 * Call it before any plain read in the transaction: the first one fixes what the transaction sees, and that must be after
 * the ledger lock, or the balance and the rule could be out of date.
 */
export async function writeGrant(
  tx: Tx, { teacherId, amount, ruleId, label, note, requestId }: NewGrant, by: Granter, now = new Date(), request?: FromRequest,
): Promise<Refusal | Granted> {
  await lockTeacherLedger(tx, teacherId);
  // Before any refusal: a second send of one that went through gets that one back, whatever changed since (ADR 0047).
  const before = requestId ? await sentBefore(tx, requestId, teacherId) : null;
  if (before) return grantSentBefore(before, { teacherId, amount, ruleId, label }, by);
  const rule = ruleId === null ? null : await ruleNow(tx, ruleId);
  // A request: switched off and deleted are one answer — it can't be approved any more (ADR 0045).
  if (request && !rule?.active) return refuse(409, 'This earning rule is switched off or was deleted.', { code: 'RULE_OFF' });
  if (rule === undefined) return refuse(409, 'This earning rule was deleted.', { code: 'RULE_GONE' });
  if (rule && rule.amount !== amount) {
    return refuse(409, `The happiness points changed to ${rule.amount.toLocaleString('en-MY')}. Check before you grant.`, { code: 'RULE_CHANGED', rule });
  }
  const date = todayISO();
  if (rule?.receiveLimit != null) {
    const month = date.slice(0, 7);
    const [counted] = await receivedCounts(tx, { teacherIds: [teacherId], ruleIds: [ruleId!], month });
    const full = receiveLimitProblem(rule.receiveLimit, counted?.count ?? 0);
    if (full) {
      const words = receiveLimitMessage(await firstNameOf(tx, teacherId), rule.label, full.limit, full.count, month, request ? 'approve' : 'grant');
      return refuse(409, words, { code: 'RECEIVE_LIMIT', ...full, month });
    }
  }
  const { current } = await computeBalance(teacherId, tx);
  if (current + amount < 0) return refuse(400, 'Adjustment would make the balance negative');
  const suggester = request && 'suggestedBy' in request ? request.suggestedBy : null;
  const granted: Granted = { id: requestId ?? randomUUID(), amount, label: rule?.label ?? label, coreValues: rule?.coreValues ?? [] };
  await tx.insert(pointsTransactions).values({
    id: granted.id, teacherId, kind: kindForAdjustment(amount), label: granted.label, delta: amount, balanceAfter: current + amount,
    date, ruleId, redemptionId: null, note, coreValues: valuesOrNone(granted.coreValues),
    createdBy: by.email, createdByUserId: by.id, createdByName: by.name,
    suggestedByUserId: suggester?.userId ?? null, suggestedByName: suggester?.name ?? null, selfRequested: !!request && 'self' in request,
    createdAt: now,
  });
  return granted;
}

/**
 * The answer to a grant sent again (ADR 0047). The same one — same person, granter, points and reason (the rule if there is
 * one, else the typed reason) — comes back as it is now. Other points or reason, or removed since: ALREADY_SENT, nothing
 * added. Anyone else's row, or a redeem: REQUEST_ID_USED, no details.
 */
function grantSentBefore(before: NonNullable<SentBefore>, sent: { teacherId: string; amount: number; ruleId: string | null; label: string }, by: Granter): Refusal | Granted {
  if ('removed' in before) return refuse(409, 'This was already given, then removed. Nothing more was added.', { code: 'ALREADY_SENT', removed: true });
  const { row } = before;
  if (row.teacherId !== sent.teacherId || row.createdByUserId !== by.id || !isAdjustment(row.kind) || row.redemptionId) return requestIdUsed();
  const sameReason = sent.ruleId ? row.ruleId === sent.ruleId : row.ruleId === null && row.label === sent.label;
  if (row.delta !== sent.amount || !sameReason) {
    return refuse(409, `Already sent: ${row.delta.toLocaleString('en-MY')} pts for “${row.label}”. Nothing more was added.`,
      { code: 'ALREADY_SENT', amount: row.delta, label: row.label });
  }
  return { id: row.id, amount: row.delta, label: row.label, coreValues: [], repeated: true };
}

/** The rule as it is now, with its core values; undefined when it was deleted. */
async function ruleNow(tx: Tx, id: string) {
  const [rule] = await tx.select({
    amount: pointsEarningRules.amount, label: pointsEarningRules.label, coreValueIds: pointsEarningRules.coreValueIds,
    active: pointsEarningRules.active, receiveLimit: pointsEarningRules.receiveLimit,
  }).from(pointsEarningRules).where(eq(pointsEarningRules.id, id));
  if (!rule) return undefined;
  const { coreValueIds, ...rest } = rule;
  return { ...rest, coreValues: linkedCoreValues(await readCoreValues(tx), coreValueIds) };
}

/**
 * How many times each of these people has been given each of these rules in a Malaysian month ('YYYY-MM'): their earned
 * grants under it dated that month (ADR 0071). Only pairs with at least one. Range-scans PointsTransaction_rule_idx.
 */
export async function receivedCounts(
  exec: Pick<typeof db, 'select'>, { teacherIds, ruleIds, month }: { teacherIds?: string[]; ruleIds: string[]; month: string },
): Promise<{ teacherId: string; ruleId: string; count: number }[]> {
  if (!ruleIds.length || teacherIds?.length === 0) return [];
  const t = pointsTransactions;
  const [first, last] = monthDays(month);
  const rows = await exec.select({ teacherId: t.teacherId, ruleId: t.ruleId, count: sql`COUNT(*)` }).from(t).where(and(
    inArray(t.ruleId, ruleIds), eq(t.kind, EARNED_KIND), gte(t.date, first), lte(t.date, last),
    teacherIds ? inArray(t.teacherId, teacherIds) : undefined,
  )).groupBy(t.teacherId, t.ruleId);
  return rows.map(r => ({ teacherId: r.teacherId, ruleId: r.ruleId!, count: Number(r.count) }));
}

/**
 * For whoever may grant this person points (ADR 0071; BR-PTS-294): each active rule with a received limit, its limit and how
 * many times they've been given it this Malaysian month (0 when none). Rules without a limit aren't listed.
 */
export async function receivedThisMonth(teacherId: string, now = new Date()): Promise<{ ruleId: string; count: number; limit: number }[]> {
  const limited = await db.select({ id: pointsEarningRules.id, limit: pointsEarningRules.receiveLimit })
    .from(pointsEarningRules).where(and(eq(pointsEarningRules.active, true), isNotNull(pointsEarningRules.receiveLimit)));
  const counts = await receivedCounts(db, { teacherIds: [teacherId], ruleIds: limited.map(r => r.id), month: malaysiaDate(now).slice(0, 7) });
  const countOf = new Map(counts.map(c => [c.ruleId, c.count]));
  return limited.map(r => ({ ruleId: r.id, count: countOf.get(r.id) ?? 0, limit: r.limit! }));
}

/**
 * One rule's received limit and how many times each person `actor` may grant points to has been given it this Malaysian
 * month — one grouped count, for the Grant points pop-up (ADR 0071). Only people with at least one are listed, and never
 * anyone outside the actor's line (pointsChangeRefusal). No limit, or the rule switched off: limit null and no counts.
 * Null: no such rule.
 */
export async function receivedOfRule(
  actor: PointsActor, ruleId: string, now = new Date(),
): Promise<{ limit: number | null; counts: { teacherId: string; count: number }[] } | null> {
  const [rule] = await db.select({ active: pointsEarningRules.active, limit: pointsEarningRules.receiveLimit })
    .from(pointsEarningRules).where(eq(pointsEarningRules.id, ruleId));
  if (!rule) return null;
  // A rule switched off meanwhile still grants, and writeGrant still holds it to its limit, so report the limit either way.
  if (rule.limit == null) return { limit: null, counts: [] };
  const counts = await receivedCounts(db, { ruleIds: [ruleId], month: malaysiaDate(now).slice(0, 7) });
  if (!counts.length) return { limit: rule.limit, counts: [] };
  const people = await db.select({
    id: teachers.id, name: teachers.name, isActive: teachers.isActive, resignedAt: teachers.resignedAt, reportsTo: teachers.reportsToTeacherId,
  }).from(teachers).where(inArray(teachers.id, counts.map(c => c.teacherId)));
  const mayGrant = new Set(people.filter(p => pointsChangeRefusal(actor, {
    teacherId: p.id, name: p.name, current: isCurrentStaff(p, now), hasManager: !!p.reportsTo,
  }) === null).map(p => p.id));
  return { limit: rule.limit, counts: counts.filter(c => mayGrant.has(c.teacherId)).map(({ teacherId, count }) => ({ teacherId, count })) };
}

/** The person's first name as colleagues see it (their display name, else their name), for a limit message. Their row is locked. */
async function firstNameOf(tx: Tx, teacherId: string): Promise<string> {
  const [t] = await tx.select({ name: teachers.name, displayName: users.displayName })
    .from(teachers).leftJoin(users, eq(users.teacherId, teachers.id)).where(eq(teachers.id, teacherId));
  if (!t) throw new Error(`Staff record ${teacherId} not found under its ledger lock`);
  return firstName(t.displayName || t.name);
}
