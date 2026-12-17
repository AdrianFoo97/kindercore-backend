import type { Response } from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client.js';
import { pointsTransactions, teachers } from '../db/schema.js';
import { malaysiaDate } from '../services/staffAccess.service.js';
import { REASON_MAX, totalBalance, type BalanceTotals } from '../services/points.logic.js';

// What the points and the redemptions controllers share: the Malaysian day, the balance from the ledger, the ledger lock,
// the person check, a refusal's shape and the reason field.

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

export async function ensureTeacher(teacherId: string, res: Response): Promise<boolean> {
  const [t] = await db.select().from(teachers).where(eq(teachers.id, teacherId));
  if (!t) { res.status(404).json({ message: 'Teacher not found' }); return false; }
  return true;
}

/** A refused change: its HTTP status and words, plus anything the screen needs to say what happened instead. */
export type Refusal = { status: number; message: string; extra?: Record<string, unknown> };
export const refuse = (status: number, message: string, extra?: Record<string, unknown>): Refusal => ({ status, message, ...(extra ? { extra } : {}) });

/** A reason HR must give (a correction, a cancel): 1 to REASON_MAX characters, trimmed. */
export const reasonField = z.string({ error: 'Give a reason.' }).trim().min(1, 'Give a reason.').max(REASON_MAX);
