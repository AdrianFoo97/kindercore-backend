import { randomUUID } from 'crypto';
import { eq } from 'drizzle-orm';
import { pointsEarningRules, pointsTransactions } from '../db/schema.js';
import { linkedCoreValues, valuesOrNone, type CoreValue } from './coreValues.logic.js';
import { readCoreValues } from './coreValues.service.js';
import { isAdjustment, kindForAdjustment } from './points.logic.js';
import { computeBalance, lockTeacherLedger, refuse, requestIdUsed, sentBefore, todayISO, type Refusal, type SentBefore, type Tx } from './pointsLedger.service.js';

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
    return refuse(409, `The points changed to ${rule.amount.toLocaleString('en-MY')}. Check before you grant.`, { code: 'RULE_CHANGED', rule });
  }
  const { current } = await computeBalance(teacherId, tx);
  if (current + amount < 0) return refuse(400, 'Adjustment would make the balance negative');
  const suggester = request && 'suggestedBy' in request ? request.suggestedBy : null;
  const granted: Granted = { id: requestId ?? randomUUID(), amount, label: rule?.label ?? label, coreValues: rule?.coreValues ?? [] };
  await tx.insert(pointsTransactions).values({
    id: granted.id, teacherId, kind: kindForAdjustment(amount), label: granted.label, delta: amount, balanceAfter: current + amount,
    date: todayISO(), ruleId, redemptionId: null, note, coreValues: valuesOrNone(granted.coreValues),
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
    active: pointsEarningRules.active,
  }).from(pointsEarningRules).where(eq(pointsEarningRules.id, id));
  if (!rule) return undefined;
  const { coreValueIds, ...rest } = rule;
  return { ...rest, coreValues: linkedCoreValues(await readCoreValues(tx), coreValueIds) };
}
