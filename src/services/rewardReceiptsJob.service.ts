import fs from 'fs';
import path from 'path';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { rewardPayments, rewardReceiptFiles, rewardReceipts, rewardRedemptions } from '../db/schema.js';
import { malaysiaDate } from './staffAccess.service.js';
import { declinedReceiptDue, paidReceiptDue } from './rewardReceipts.logic.js';
import { REWARD_RECEIPTS_DIR, removeReceiptFiles } from './rewardReceipts.service.js';

// Reward receipts, ended by state every hour (ADR 0073 §11; BR-PTS-319, 326). Each receipt found by a plain read is
// deleted by id with its state checked again in the same statement, so a change that commits in between keeps it; its
// file rows go in the same transaction, and its files come off disk only once its row went. Approved but unpaid
// receipts are kept until they're paid.

const ORPHAN_AFTER_MS = 24 * 3600_000;

/** Deletes one receipt if `still` holds, with its file rows (and its payment record when asked); its files after the commit. */
async function dropReceipt(dir: string, id: string, still: ReturnType<typeof sql>, withPayments = false): Promise<boolean> {
  const files = await db.transaction(async tx => {
    const [result] = await tx.delete(rewardReceipts).where(and(eq(rewardReceipts.id, id), still));
    if (result.affectedRows !== 1) return null;
    const rows = await tx.select({ fileName: rewardReceiptFiles.fileName }).from(rewardReceiptFiles).where(eq(rewardReceiptFiles.receiptId, id));
    await tx.delete(rewardReceiptFiles).where(eq(rewardReceiptFiles.receiptId, id));
    if (withPayments) await tx.delete(rewardPayments).where(eq(rewardPayments.receiptId, id));
    return rows.map(r => r.fileName);
  });
  if (!files) return false;
  removeReceiptFiles(files, dir);
  return true;
}

export interface ReceiptsEnded { declined: number; cancelled: number; paid: number; orphans: number }

/** `dir` is the folder the orphan sweep (4) reads — a test passes its own, never the app's. */
export async function endRewardReceipts(now = new Date(), dir = REWARD_RECEIPTS_DIR): Promise<ReceiptsEnded> {
  const today = malaysiaDate(now);
  const counts: ReceiptsEnded = { declined: 0, cancelled: 0, paid: 0, orphans: 0 };
  const rc = rewardReceipts;
  const rows = await db.select({
    id: rc.id, status: rc.status, decidedAt: rc.decidedAt, paidOn: rc.paidOn, redemptionStatus: rewardRedemptions.status,
    redemptionId: rewardRedemptions.id,
  }).from(rc).leftJoin(rewardRedemptions, eq(rewardRedemptions.id, rc.redemptionId));

  for (const r of rows) {
    if (!r.redemptionId || r.redemptionStatus === 'cancelled') {
      // 2: its redemption was cancelled or is gone (the backstop to cancel's own clean-up).
      if (await dropReceipt(dir, r.id, sql`NOT EXISTS (SELECT 1 FROM ${rewardRedemptions} WHERE ${rewardRedemptions.id} = ${rc.redemptionId}
        AND ${rewardRedemptions.status} <> 'cancelled')`, true)) counts.cancelled++;
    } else if (r.status === 'DECLINED' && r.decidedAt && declinedReceiptDue(malaysiaDate(r.decidedAt), today)) {
      // 1: declined, 30 days on.
      if (await dropReceipt(dir, r.id, sql`${rc.status} = 'DECLINED' AND ${rc.decidedAt} = ${r.decidedAt}`)) counts.declined++;
    } else if (r.status === 'APPROVED' && r.paidOn && paidReceiptDue(r.paidOn, today)) {
      // 3: paid, 7 years after the end of the year it was paid — with its record; the redemption stays.
      if (await dropReceipt(dir, r.id, sql`${rc.status} = 'APPROVED' AND ${rc.paidOn} = ${r.paidOn}`, true)) counts.paid++;
    }
  }

  // 4: files on disk with no row, more than a day old (a crashed send, a failed discard or rm).
  const names = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  const live = new Set(names.length ? (await db.select({ fileName: rewardReceiptFiles.fileName }).from(rewardReceiptFiles)
    .where(inArray(rewardReceiptFiles.fileName, names))).map(r => r.fileName) : []);
  for (const name of names) {
    if (live.has(name)) continue;
    const full = path.join(dir, name);
    try {
      if (now.getTime() - fs.statSync(full).mtimeMs < ORPHAN_AFTER_MS) continue;
      fs.rmSync(full, { force: true });
      counts.orphans++;
    } catch (e) {
      console.warn(`[reward-receipts] Couldn't sweep ${name}:`, e instanceof Error ? e.message : e);
    }
  }
  return counts;
}
