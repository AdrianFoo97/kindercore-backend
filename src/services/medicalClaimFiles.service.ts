import fs from 'fs';
import path from 'path';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import { medicalClaimFiles } from '../db/schema.js';
import { fileStem, privateFolder, privateUpload } from './privateUploads.service.js';
import {
  MAX_RECEIPT_BYTES, MAX_RECEIPTS, RECEIPT_TOO_BIG, RECEIPT_TYPE_MESSAGE, RECEIPTS_TOO_MANY, receiptKind,
} from './medicalClaims.logic.js';

// A medical claim's receipts (BR-MED-8, 28; ADR 0059): private — a receipt can show a diagnosis — kept in their own folder
// and served only through signed-in routes, by id and without an extension (the production CDN).

export const MEDICAL_CLAIM_FILES_DIR = privateFolder('medical-claims');

/** Accepts the claim form as multipart, with up to MAX_RECEIPTS files under "files"; plain JSON passes through. */
export const medicalClaimFilesUpload = privateUpload({
  dir: MEDICAL_CLAIM_FILES_DIR,
  field: 'files',
  maxFiles: MAX_RECEIPTS,
  maxBytes: MAX_RECEIPT_BYTES,
  kinds: ['image', 'pdf'],
  typeMessage: RECEIPT_TYPE_MESSAGE,
  tooBigMessage: RECEIPT_TOO_BIG,
  tooManyMessage: RECEIPTS_TOO_MANY,
});

/** What a screen gets of a receipt: never its stored name or type. */
export interface ListedReceipt { id: string; kind: 'image' | 'pdf'; size: number; name: string }

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Reader = Pick<Tx, 'select'>;

/** These claims' receipts, in the order added, by claim. */
export async function receiptsOf(claimIds: readonly string[], q: Reader = db): Promise<Map<string, ListedReceipt[]>> {
  const byClaim = new Map<string, ListedReceipt[]>();
  if (!claimIds.length) return byClaim;
  const rows = await q.select({
    id: medicalClaimFiles.id, kind: medicalClaimFiles.kind, size: medicalClaimFiles.size, name: medicalClaimFiles.name, claimId: medicalClaimFiles.claimId,
  }).from(medicalClaimFiles).where(inArray(medicalClaimFiles.claimId, [...claimIds])).orderBy(asc(medicalClaimFiles.position), asc(medicalClaimFiles.createdAt));
  for (const { claimId, ...f } of rows) byClaim.set(claimId, [...(byClaim.get(claimId) ?? []), f]);
  return byClaim;
}

/** One receipt of this claim, matched by its id (the stored name's stem) — never a path from the address. */
export async function receiptOf(claimId: string, fileId: string) {
  const [row] = await db.select().from(medicalClaimFiles)
    .where(and(eq(medicalClaimFiles.claimId, claimId), eq(medicalClaimFiles.id, fileStem(fileId))));
  return row ?? null;
}

/** The rows for newly uploaded receipts, placed after `from` (those kept). */
export function receiptRows(claimId: string, files: readonly Express.Multer.File[], from: number, now: Date) {
  return files.map((f, i) => ({
    id: fileStem(f.filename), fileName: f.filename, claimId,
    kind: receiptKind(f.mimetype) ?? 'image', mime: f.mimetype, size: f.size, name: f.originalname.slice(0, 120),
    position: from + i, createdAt: now,
  }));
}

/** Takes stored receipts off the disk once their rows are gone (after the commit). Best effort. */
export function removeStoredReceipts(fileNames: readonly string[]): void {
  for (const name of fileNames) {
    fs.rm(path.join(MEDICAL_CLAIM_FILES_DIR, path.basename(name)), { force: true }, err => {
      if (err) console.warn(`[medical-claims] Couldn't delete ${name}: ${err.message}`);
    });
  }
}
