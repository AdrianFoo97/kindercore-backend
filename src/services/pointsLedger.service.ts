import { and, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { pointsTransactionChanges, pointsTransactions, teachers } from '../db/schema.js';
import { totalBalance, type BalanceTotals } from './points.logic.js';
import { malaysiaDate } from './staffAccess.service.js';

// The points ledger: the Malaysian day, the balance worked out from it, the lock every change to it takes, and a refused
// change's shape.

// The kindergarten's calendar day (Malaysia, UTC+8) — a grant at 7am on the
// 1st belongs to the new month, not the old one as a UTC date would say.
export const todayISO = () => malaysiaDate(new Date());

type Executor = Pick<typeof db, 'select'>;

// Balance is derived from the ledger — small per-teacher row counts make
// summing in JS fine and keeps a single source of truth.
export async function computeBalance(teacherId: string, exec: Executor = db): Promise<BalanceTotals> {
  const rows = await exec.select().from(pointsTransactions)
    .where(eq(pointsTransactions.teacherId, teacherId));
  return totalBalance(rows, todayISO().slice(0, 7));
}

// Lock the teacher's row for the rest of the transaction, so two balance
// changes at once (a double-tapped Redeem, two HR grants) queue up instead
// of both reading — and spending — the same balance.
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export async function lockTeacherLedger(tx: Tx, teacherId: string): Promise<void> {
  await tx.select({ id: teachers.id }).from(teachers).where(eq(teachers.id, teacherId)).for('update');
}

/**
 * One confirm counts once (ADR 0047): the screen makes the id of the one ledger row a redeem or a grant writes and sends it
 * as `requestId`, a lower-case UUID. The table's primary key then makes a second row with it impossible.
 */
export const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export type LedgerRow = typeof pointsTransactions.$inferSelect;
export type SentBefore = { row: LedgerRow } | { removed: true } | null;

/**
 * What an earlier send with this id did: its ledger row, or that this person's row with it was removed. Call it under the
 * ledger lock and before any refusal: after a first send that worked, the balance, the stock or the price may have changed,
 * and "nothing was spent" would then be untrue (ADR 0047).
 */
export async function sentBefore(tx: Tx, requestId: string, teacherId: string): Promise<SentBefore> {
  const [row] = await tx.select().from(pointsTransactions).where(eq(pointsTransactions.id, requestId));
  if (row) return { row };
  // By person first, so the change log's teacher index is used, not a scan of the whole log.
  const [gone] = await tx.select({ id: pointsTransactionChanges.id }).from(pointsTransactionChanges).where(and(
    eq(pointsTransactionChanges.teacherId, teacherId), eq(pointsTransactionChanges.transactionId, requestId),
    eq(pointsTransactionChanges.action, 'removed'))).limit(1);
  return gone ? { removed: true } : null;
}

/** A refused change: its HTTP status and words, plus anything the screen needs to say what happened instead. */
export type Refusal = { status: number; message: string; extra?: Record<string, unknown> };
export const refuse = (status: number, message: string, extra?: Record<string, unknown>): Refusal => ({ status, message, ...(extra ? { extra } : {}) });
/** The id belongs to something else — another person's row, another granter's, another kind. No details (ADR 0047). */
export const requestIdUsed = () => refuse(409, 'That confirm was already used for something else. Try again.', { code: 'REQUEST_ID_USED' });
