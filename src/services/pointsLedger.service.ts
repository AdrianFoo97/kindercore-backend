import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { pointsTransactions, teachers } from '../db/schema.js';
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

/** A refused change: its HTTP status and words, plus anything the screen needs to say what happened instead. */
export type Refusal = { status: number; message: string; extra?: Record<string, unknown> };
export const refuse = (status: number, message: string, extra?: Record<string, unknown>): Refusal => ({ status, message, ...(extra ? { extra } : {}) });
