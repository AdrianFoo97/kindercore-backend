import { randomUUID } from 'crypto';
import { and, asc, eq, gte, inArray, lte, ne } from 'drizzle-orm';
import { lockedTransaction } from '../db/lockedTransaction.js';
import { medicalClaimFiles, medicalClaimHistory, medicalClaims, teachers } from '../db/schema.js';
import { lastWorkingDayOf, malaysiaDate } from './staffAccess.service.js';
import { notifyOwner } from './notifications.service.js';
import { medicalClaimPaidMessage, medicalClaimRecordedMessage } from './notifications.logic.js';
import { ownLimitOf, readSchoolLimit, type Actor, type Tx } from './medicalClaimLimits.service.js';
import { receiptRows, removeStoredReceipts } from './medicalClaimFiles.service.js';
import { rmText } from '../utils/bellText.js';
import {
  NOT_PAID_REASON_MAX, approvedFor, claimProblem, leftOf, limitOf, paidProblem, periodOf, receiptsProblem, usedIn,
  type ClaimInput, type VisitFacts,
} from './medicalClaims.logic.js';

// Recording, editing, deleting and paying medical claims (BR-MED-8 to 19; ADR 0059). Every write runs in lockedTransaction
// with the person's Teacher row locked FOR UPDATE first, then the claim: two holders saving for one person at the same
// moment are worked out one after the other, so they never both use the same room (BR-MED-14). What a claim approves is
// worked out here, once, when it's saved (BR-MED-13) — never on read. Bells go after the commit, to the person only.

/** A write's outcome: done, or refused with the status and reason the screen shows. */
/** `claimId`: the claim the refusal is about, sent back with it (a retry that differs from what was recorded). */
export type Refusal = { status: 400 | 404 | 409; message: string; code?: string; claimId?: string };
/** `replayed`: a retry of a record already saved (the same createKey) — the claim it found, nothing new written. */
export type WriteResult = { ok: true; id: string; replayed?: true } | { ok: false; refusal: Refusal };

const NOT_FOUND: Refusal = { status: 404, message: 'This claim is no longer there.' };
const NO_LIMIT: Refusal = { status: 409, code: 'NO_LIMIT', message: 'Set the medical claim limit in Settings first.' };
const CHANGED: Refusal = { status: 409, code: 'CLAIM_CHANGED', message: 'Someone else changed this claim. Close it to see the latest, then try again.' };
const PAID: Refusal = { status: 409, code: 'CLAIM_PAID', message: 'A paid claim can’t change. Mark it as not paid first.' };

const KEY_USED: Refusal = { status: 409, code: 'CLAIM_KEY_USED', message: 'This form was already used for someone else. Close it and start again.' };
const refused = (refusal: Refusal): WriteResult => ({ ok: false, refusal });
const DUPLICATE_KEY = 'ER_DUP_ENTRY';

type ClaimRow = typeof medicalClaims.$inferSelect;

/** What history keeps of a claim: its fields, never a file. */
const snapshotOf = (c: Pick<ClaimRow, 'visitDate' | 'clinic' | 'amountSen' | 'approvedSen' | 'note'>) =>
  ({ visitDate: c.visitDate, clinic: c.clinic, amountSen: c.amountSen, approvedSen: c.approvedSen, note: c.note });

async function historyLine(tx: Tx, line: {
  kind: 'RECORDED' | 'EDITED' | 'PAID' | 'NOT_PAID' | 'DELETED'; teacherId: string; claimId: string;
  before?: unknown; after?: unknown; reason?: string | null;
}, actor: Actor, now: Date): Promise<void> {
  await tx.insert(medicalClaimHistory).values({
    id: randomUUID(), kind: line.kind, teacherId: line.teacherId, claimId: line.claimId,
    before: line.before ?? null, after: line.after ?? null, reason: line.reason ?? null,
    byUserId: actor.userId, byName: actor.name, at: now,
  });
}

/** The person, locked: every write about their claims starts here (the one lock order: Teacher, then claim). */
async function lockPerson(tx: Tx, teacherId: string, now: Date): Promise<VisitFacts | null> {
  const [p] = await tx.select({ createdAt: teachers.createdAt, resignedAt: teachers.resignedAt })
    .from(teachers).where(eq(teachers.id, teacherId)).for('update');
  if (!p) return null;
  return { today: malaysiaDate(now), joinDate: malaysiaDate(p.createdAt), lastWorkingDay: lastWorkingDayOf(p.resignedAt) };
}

async function lockClaim(tx: Tx, teacherId: string, claimId: string): Promise<ClaimRow | null> {
  const [c] = await tx.select().from(medicalClaims)
    .where(and(eq(medicalClaims.id, claimId), eq(medicalClaims.teacherId, teacherId))).for('update');
  return c ?? null;
}

/**
 * What this claim approves (BR-MED-10, 11): the amount, or what's left in its visit date's period, counting every other
 * claim of the person's there. Null when the school's limit isn't set (BR-MED-4). Read after the person's lock (the first
 * statement of every write), so it sees every claim committed by the writer before.
 */
async function approvedNow(tx: Tx, teacherId: string, c: ClaimInput, exceptClaimId: string | null): Promise<number | null> {
  const school = await readSchoolLimit(tx);
  if (!school) return null;
  const own = await ownLimitOf(teacherId, tx);
  const window = periodOf(c.visitDate, school.period);
  const others = await tx.select({ approvedSen: medicalClaims.approvedSen }).from(medicalClaims).where(and(
    eq(medicalClaims.teacherId, teacherId), gte(medicalClaims.visitDate, window.from), lte(medicalClaims.visitDate, window.to),
    exceptClaimId ? ne(medicalClaims.id, exceptClaimId) : undefined,
  ));
  return approvedFor(c.amountSen, leftOf(limitOf(school, own), usedIn(others)));
}

const cleanInput = (c: ClaimInput): ClaimInput => ({ ...c, clinic: c.clinic.trim(), note: c.note.trim() });

/**
 * Records a claim (UC-MED-3). The person is told after the commit (BR-MED-25). `createKey` is the browser's key for one
 * pop-up (BR-MED-33): a retry after a lost answer finds the claim it already saved and answers with it — no second claim,
 * history line or bell. A new pop-up has a new key, so a claim filled in again on purpose is a second claim.
 */
export async function recordClaim(
  actor: Actor, teacherId: string, input: ClaimInput & { createKey?: string | null }, files: readonly Express.Multer.File[], now = new Date(),
): Promise<WriteResult> {
  const c = cleanInput(input);
  const createKey = input.createKey || null;
  const result = await lockedTransaction(async (tx): Promise<WriteResult & { approvedSen?: number }> => {
    const facts = await lockPerson(tx, teacherId, now);
    if (!facts) return refused({ status: 404, message: 'This staff member is no longer there.' });
    // After the person's lock, so two sends of the same key can't both get past this.
    if (createKey) {
      const [saved] = await tx.select().from(medicalClaims).where(eq(medicalClaims.createKey, createKey)).limit(1);
      if (saved) {
        if (saved.teacherId !== teacherId) return refused(KEY_USED);
        // The same send again — the same fields and the same receipts (count, sizes and names, in order): the claim it
        // saved; this send's uploads are dropped. Anything different changes nothing — Edit does that.
        const savedFiles = await tx.select({ size: medicalClaimFiles.size, name: medicalClaimFiles.name }).from(medicalClaimFiles)
          .where(eq(medicalClaimFiles.claimId, saved.id)).orderBy(asc(medicalClaimFiles.position));
        const sameFiles = savedFiles.length === files.length
          && savedFiles.every((f, i) => f.size === files[i].size && f.name === files[i].originalname.slice(0, 120));
        const same = saved.visitDate === c.visitDate && saved.clinic === c.clinic && saved.amountSen === c.amountSen && saved.note === c.note;
        if (same && sameFiles) return { ok: true, id: saved.id, replayed: true };
        return refused({
          status: 409, code: 'CLAIM_ALREADY_RECORDED', claimId: saved.id,
          message: `This claim was already recorded as ${rmText(saved.amountSen)}. Use Edit to change it.`,
        });
      }
    }
    const problem = claimProblem(c, facts);
    if (problem) return refused({ status: 400, message: problem });
    const fileProblem = receiptsProblem(files);
    if (fileProblem) return refused({ status: 400, code: 'FILE_PROBLEM', message: fileProblem });
    const approvedSen = await approvedNow(tx, teacherId, c, null);
    if (approvedSen === null) return refused(NO_LIMIT);
    const id = randomUUID();
    await tx.insert(medicalClaims).values({
      id, teacherId, visitDate: c.visitDate, clinic: c.clinic, amountSen: c.amountSen, approvedSen, note: c.note,
      recordedAt: now, recordedByUserId: actor.userId, recordedByName: actor.name, updatedAt: now, version: 1, createKey,
    });
    if (files.length) await tx.insert(medicalClaimFiles).values(receiptRows(id, files, 0, now));
    await historyLine(tx, { kind: 'RECORDED', teacherId, claimId: id, after: snapshotOf({ ...c, approvedSen }) }, actor, now);
    return { ok: true, id, approvedSen };
  }).catch((e: { code?: string; cause?: { code?: string } }) => {
    // Two sends of one key for two people at once: the second insert hits the key's UNIQUE index.
    if (createKey && (e?.code === DUPLICATE_KEY || e?.cause?.code === DUPLICATE_KEY)) return refused(KEY_USED) as WriteResult & { approvedSen?: number };
    throw e;
  });
  if (result.ok && !result.replayed && result.approvedSen !== undefined) {
    const approvedSen = result.approvedSen;
    void notifyOwner(tid => medicalClaimRecordedMessage({ teacherId: tid, visitDate: c.visitDate, amountSen: c.amountSen, approvedSen }),
      { teacherId }, { actorUserId: actor.userId });
  }
  return result.ok ? { ok: true, id: result.id, ...(result.replayed ? { replayed: true as const } : {}) } : result;
}

export interface EditInput extends ClaimInput { version: number; keepFileIds: string[] }

/** Edits a claim that isn't paid, in full but for the person (BR-MED-18); what it approves is worked out again (BR-MED-13). */
export async function editClaim(
  actor: Actor, teacherId: string, claimId: string, input: EditInput, files: readonly Express.Multer.File[], now = new Date(),
): Promise<WriteResult> {
  const c = cleanInput(input);
  const result = await lockedTransaction(async (tx): Promise<WriteResult & { dropped?: string[] }> => {
    const facts = await lockPerson(tx, teacherId, now);
    if (!facts) return refused(NOT_FOUND);
    const claim = await lockClaim(tx, teacherId, claimId);
    if (!claim) return refused(NOT_FOUND);
    if (claim.version !== input.version) return refused(CHANGED);
    if (claim.paidOn) return refused(PAID);
    const problem = claimProblem(c, facts);
    if (problem) return refused({ status: 400, message: problem });
    const existing = await tx.select({ id: medicalClaimFiles.id, fileName: medicalClaimFiles.fileName, position: medicalClaimFiles.position })
      .from(medicalClaimFiles).where(eq(medicalClaimFiles.claimId, claimId));
    const keep = new Set(input.keepFileIds);
    const kept = existing.filter(f => keep.has(f.id));
    const dropped = existing.filter(f => !keep.has(f.id));
    const fileProblem = receiptsProblem(files, kept.length);
    if (fileProblem) return refused({ status: 400, code: 'FILE_PROBLEM', message: fileProblem });
    const approvedSen = await approvedNow(tx, teacherId, c, claimId);
    if (approvedSen === null) return refused(NO_LIMIT);
    await tx.update(medicalClaims).set({
      visitDate: c.visitDate, clinic: c.clinic, amountSen: c.amountSen, approvedSen, note: c.note, updatedAt: now, version: claim.version + 1,
    }).where(eq(medicalClaims.id, claimId));
    if (dropped.length) await tx.delete(medicalClaimFiles).where(inArray(medicalClaimFiles.id, dropped.map(f => f.id)));
    if (files.length) {
      const from = Math.max(-1, ...kept.map(f => f.position)) + 1;
      await tx.insert(medicalClaimFiles).values(receiptRows(claimId, files, from, now));
    }
    await historyLine(tx, { kind: 'EDITED', teacherId, claimId, before: snapshotOf(claim), after: snapshotOf({ ...c, approvedSen }) }, actor, now);
    return { ok: true, id: claimId, dropped: dropped.map(f => f.fileName) };
  });
  if (result.ok) removeStoredReceipts(result.dropped ?? []);
  return result.ok ? { ok: true, id: claimId } : result;
}

/** Deletes a claim that isn't paid, with its receipts; history keeps who, when, the person, date and amounts (BR-MED-19). */
export async function deleteClaim(actor: Actor, teacherId: string, claimId: string, version: number, now = new Date()): Promise<WriteResult> {
  const result = await lockedTransaction(async (tx): Promise<WriteResult & { fileNames?: string[] }> => {
    if (!(await lockPerson(tx, teacherId, now))) return refused(NOT_FOUND);
    const claim = await lockClaim(tx, teacherId, claimId);
    if (!claim) return refused(NOT_FOUND);
    if (claim.version !== version) return refused(CHANGED);
    if (claim.paidOn) return refused(PAID);
    const files = await tx.select({ fileName: medicalClaimFiles.fileName }).from(medicalClaimFiles).where(eq(medicalClaimFiles.claimId, claimId));
    await tx.delete(medicalClaimFiles).where(eq(medicalClaimFiles.claimId, claimId));
    await tx.delete(medicalClaims).where(eq(medicalClaims.id, claimId));
    await historyLine(tx, { kind: 'DELETED', teacherId, claimId, before: snapshotOf(claim) }, actor, now);
    return { ok: true, id: claimId, fileNames: files.map(f => f.fileName) };
  });
  if (result.ok) removeStoredReceipts(result.fileNames ?? []);
  return result.ok ? { ok: true, id: claimId } : result;
}

/** Marks a To pay claim paid, outside payroll (BR-MED-16); the person is told after the commit (BR-MED-25). */
export async function markClaimPaid(
  actor: Actor, teacherId: string, claimId: string, p: { paidOn: string; reference: string; version: number }, now = new Date(),
): Promise<WriteResult> {
  const result = await lockedTransaction(async (tx): Promise<WriteResult & { claim?: ClaimRow }> => {
    if (!(await lockPerson(tx, teacherId, now))) return refused(NOT_FOUND);
    const claim = await lockClaim(tx, teacherId, claimId);
    if (!claim) return refused(NOT_FOUND);
    if (claim.version !== p.version) return refused(CHANGED);
    const problem = paidProblem(p, claim, malaysiaDate(now));
    if (problem) return refused({ status: 400, message: problem });
    const reference = p.reference.trim() || null;
    await tx.update(medicalClaims).set({
      paidOn: p.paidOn, paidReference: reference, paidAt: now, paidByUserId: actor.userId, paidByName: actor.name,
      updatedAt: now, version: claim.version + 1,
    }).where(eq(medicalClaims.id, claimId));
    await historyLine(tx, { kind: 'PAID', teacherId, claimId, after: { paidOn: p.paidOn, reference } }, actor, now);
    return { ok: true, id: claimId, claim };
  });
  if (result.ok && result.claim) {
    const { approvedSen, visitDate } = result.claim;
    void notifyOwner(tid => medicalClaimPaidMessage({ teacherId: tid, approvedSen, visitDate }), { teacherId }, { actorUserId: actor.userId });
  }
  return result.ok ? { ok: true, id: claimId } : result;
}

/** Undoes Paid, with a reason (BR-MED-17): To pay again. Nobody is told. */
export async function markClaimNotPaid(
  actor: Actor, teacherId: string, claimId: string, p: { reason: string; version: number }, now = new Date(),
): Promise<WriteResult> {
  const reason = p.reason.trim();
  if (!reason) return refused({ status: 400, message: 'Add the reason.' });
  if (reason.length > NOT_PAID_REASON_MAX) return refused({ status: 400, message: `Use ${NOT_PAID_REASON_MAX} characters or fewer.` });
  return lockedTransaction(async tx => {
    if (!(await lockPerson(tx, teacherId, now))) return refused(NOT_FOUND);
    const claim = await lockClaim(tx, teacherId, claimId);
    if (!claim) return refused(NOT_FOUND);
    if (claim.version !== p.version) return refused(CHANGED);
    if (!claim.paidOn) return refused({ status: 409, code: 'CLAIM_NOT_PAID', message: 'This claim isn’t marked as paid.' });
    await tx.update(medicalClaims).set({
      paidOn: null, paidReference: null, paidAt: null, paidByUserId: null, paidByName: null, updatedAt: now, version: claim.version + 1,
    }).where(eq(medicalClaims.id, claimId));
    await historyLine(tx, {
      kind: 'NOT_PAID', teacherId, claimId, before: { paidOn: claim.paidOn, reference: claim.paidReference }, reason,
    }, actor, now);
    return { ok: true, id: claimId };
  });
}
