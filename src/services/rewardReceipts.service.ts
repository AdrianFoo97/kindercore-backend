import fs from 'fs';
import path from 'path';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import { rewardReceiptFiles, rewardReceipts } from '../db/schema.js';
import { fileStem, privateFolder, privateUpload } from './privateUploads.service.js';
import {
  MAX_RECEIPT_BYTES, MAX_RECEIPTS, RECEIPT_TOO_BIG, RECEIPT_TYPE_MESSAGE, RECEIPTS_TOO_MANY, receiptKind,
} from './medicalClaims.logic.js';

// A receipt reward's receipts (ADR 0073 §4, §7): private — a personal financial record — kept in their own folder and
// served only through signed-in routes, by id and without an extension (the production CDN). The limits and words are
// medical claims' (one copy).

export const REWARD_RECEIPTS_DIR = privateFolder('reward-receipts');

/** Accepts "Use" as multipart, with up to MAX_RECEIPTS files under "files" and the form in a `data` field; plain JSON passes. */
export const rewardReceiptsUpload = privateUpload({
  dir: REWARD_RECEIPTS_DIR,
  field: 'files',
  maxFiles: MAX_RECEIPTS,
  maxBytes: MAX_RECEIPT_BYTES,
  kinds: ['image', 'pdf'],
  typeMessage: RECEIPT_TYPE_MESSAGE,
  tooBigMessage: RECEIPT_TOO_BIG,
  tooManyMessage: RECEIPTS_TOO_MANY,
});

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Reader = Pick<Tx, 'select'>;

export type ReceiptRow = typeof rewardReceipts.$inferSelect;
/** What a screen gets of a receipt file: never its stored name or type. */
export interface ListedReceiptFile { id: string; kind: 'image' | 'pdf'; name: string; size: number }

/** The rows for newly uploaded receipt files, in the order sent. */
export function receiptFileRows(receiptId: string, files: readonly Express.Multer.File[], now: Date) {
  return files.map((f, position) => ({
    id: fileStem(f.filename), fileName: f.filename, receiptId,
    kind: receiptKind(f.mimetype) ?? 'image', mime: f.mimetype, size: f.size, name: f.originalname.slice(0, 120),
    position, createdAt: now,
  }));
}

/** Each redemption's latest receipt (the newest sent), with its files in the order added. */
export async function latestReceiptsOf(redemptionIds: readonly string[], q: Reader = db): Promise<Map<string, ReceiptRow & { files: ListedReceiptFile[] }>> {
  const out = new Map<string, ReceiptRow & { files: ListedReceiptFile[] }>();
  if (!redemptionIds.length) return out;
  const rows = await q.select().from(rewardReceipts).where(inArray(rewardReceipts.redemptionId, [...redemptionIds]))
    .orderBy(desc(rewardReceipts.submittedAt), desc(rewardReceipts.id));
  for (const r of rows) if (!out.has(r.redemptionId)) out.set(r.redemptionId, { ...r, files: [] });
  const files = await filesOf([...out.values()].map(r => r.id), q);
  for (const r of out.values()) r.files = files.get(r.id) ?? [];
  return out;
}

/** These receipts' files, in the order added, by receipt. */
export async function filesOf(receiptIds: readonly string[], q: Reader = db): Promise<Map<string, ListedReceiptFile[]>> {
  const byReceipt = new Map<string, ListedReceiptFile[]>();
  if (!receiptIds.length) return byReceipt;
  const rows = await q.select({
    id: rewardReceiptFiles.id, kind: rewardReceiptFiles.kind, name: rewardReceiptFiles.name, size: rewardReceiptFiles.size,
    receiptId: rewardReceiptFiles.receiptId,
  }).from(rewardReceiptFiles).where(inArray(rewardReceiptFiles.receiptId, [...receiptIds]))
    .orderBy(asc(rewardReceiptFiles.position), asc(rewardReceiptFiles.createdAt));
  for (const { receiptId, ...f } of rows) byReceipt.set(receiptId, [...(byReceipt.get(receiptId) ?? []), f]);
  return byReceipt;
}

/**
 * One receipt file, only when the receipt belongs to this redemption and person, still opens (sent, or approved — a
 * declined one opens for nobody, BR-PTS-319), and the file is this receipt's, matched by its id (never a path from the
 * address). Null for every refusal alike, so nothing can be probed.
 */
export async function openableReceiptFile(teacherId: string, redemptionId: string, receiptId: string, fileId: string) {
  const [row] = await db.select({ fileName: rewardReceiptFiles.fileName, mime: rewardReceiptFiles.mime })
    .from(rewardReceiptFiles).innerJoin(rewardReceipts, eq(rewardReceipts.id, rewardReceiptFiles.receiptId))
    .where(and(
      eq(rewardReceiptFiles.id, fileStem(fileId)), eq(rewardReceiptFiles.receiptId, receiptId),
      eq(rewardReceipts.redemptionId, redemptionId), eq(rewardReceipts.teacherId, teacherId),
      inArray(rewardReceipts.status, ['SUBMITTED', 'APPROVED']),
    ));
  return row ?? null;
}

/**
 * Deletes these receipts' file rows and the receipts, in the caller's transaction (their payment record stays); returns the
 * stored file names, to take off disk once it commits (removeReceiptFiles).
 */
export async function deleteReceipts(tx: Tx, receiptIds: readonly string[]): Promise<string[]> {
  if (!receiptIds.length) return [];
  const files = await tx.select({ fileName: rewardReceiptFiles.fileName }).from(rewardReceiptFiles)
    .where(inArray(rewardReceiptFiles.receiptId, [...receiptIds]));
  await tx.delete(rewardReceiptFiles).where(inArray(rewardReceiptFiles.receiptId, [...receiptIds]));
  await tx.delete(rewardReceipts).where(inArray(rewardReceipts.id, [...receiptIds]));
  return files.map(f => f.fileName);
}

/** Takes stored receipt files off disk once their rows are gone (after the commit). Best effort: the job sweeps orphans. */
export function removeReceiptFiles(fileNames: readonly string[], dir = REWARD_RECEIPTS_DIR): void {
  for (const name of fileNames) {
    fs.rm(path.join(dir, path.basename(name)), { force: true }, err => {
      if (err) console.warn(`[reward-receipts] Couldn't delete ${name}: ${err.message}`);
    });
  }
}
