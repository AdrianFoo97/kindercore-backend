import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { lockedTransaction } from '../db/lockedTransaction.js';
import { teachers, trainingCompletions, trainingHistory, trainingProofFiles, trainingProofs } from '../db/schema.js';
import { fileStem, privateFolder, privateUpload } from './privateUploads.service.js';
import { MAX_RECEIPT_BYTES, MAX_RECEIPTS, RECEIPT_TOO_BIG, RECEIPT_TYPE_MESSAGE, RECEIPTS_TOO_MANY, receiptKind, receiptsProblem } from './medicalClaims.logic.js';
import {
  NO_PROOF_FILE, PROOF_ALREADY_DONE, PROOF_ALREADY_WAITING, PROOF_SENDER_LEFT, doneFor, proofDateProblem, recordableCoursesFor,
  samePeriod, semesterOfDay,
} from './externalTraining.logic.js';
import { LIST_CHANGED, readRequiredTraining, type WriteRefusal } from './payIncentives.service.js';
import { dayMonth, trainingProofSentMessage } from './notifications.logic.js';
import { notifyPeople } from './notifications.service.js';
import { isCurrentStaff, malaysiaDate } from './staffAccess.service.js';
import { trainingRecordersOf } from './trainingRecorders.service.js';
import {
  historyLine, markDecided, proofFilesOf, proofRecord, tellDecided, trainingActorOf, type ProofFileView, type TrainingProof, type Tx,
} from './trainingProofDecisions.service.js';
import { firstName } from './points.logic.js';

// A staff member's proofs that they attended a course (external-training.md BR-TRN-13 to 16; ADR 0095 §3, §4): sent by the
// person only, 1 to 3 photos or PDFs (medical receipts' one copy of the limits) and the date attended, which decides the
// semester. Whoever may record their training approves it — the course is Done from it — or rejects it with a reason;
// the first decision wins, and the one too late is told who decided first. The files are private, in their own folder, served by id without an extension.

export const TRAINING_PROOF_FILES_DIR = privateFolder('training-proofs');

/** Accepts the Send proof form as multipart: the fields as JSON in "data", up to MAX_RECEIPTS files under "files". */
export const trainingProofFilesUpload = privateUpload({
  dir: TRAINING_PROOF_FILES_DIR,
  field: 'files',
  maxFiles: MAX_RECEIPTS,
  maxBytes: MAX_RECEIPT_BYTES,
  kinds: ['image', 'pdf'],
  typeMessage: RECEIPT_TYPE_MESSAGE,
  tooBigMessage: RECEIPT_TOO_BIG,
  tooManyMessage: RECEIPTS_TOO_MANY,
});

const PROOF_GONE: WriteRefusal = { status: 404, message: 'This proof is no longer there.' };
const STAFF_GONE: WriteRefusal = { status: 404, message: 'This staff member no longer exists.' };

/** What a screen gets of a proof: never its files' stored names or types. */
export interface ProofView {
  id: string; courseId: string; semester: string; attendedOn: string; note: string | null;
  status: TrainingProof['status']; reason: string | null; sentAt: Date;
  decidedByName: string | null; decidedAt: Date | null; decidedByTick: boolean;
  files: ProofFileView[];
}

async function proofView(proofId: string): Promise<ProofView | null> {
  const [proof] = await db.select().from(trainingProofs).where(eq(trainingProofs.id, proofId));
  if (!proof) return null;
  const files = (await proofFilesOf([proofId])).get(proofId) ?? [];
  const { teacherId: _t, decidedByUserId: _u, ...shown } = proof;
  return { ...shown, files };
}

/** Why a proof was already decided: "Lee already approved this on 3 Aug." (BR-TRN-16, first decision wins). */
function decidedRefusal(proof: TrainingProof): WriteRefusal {
  const who = firstName(proof.decidedByName ?? 'Someone');
  const what = proof.status === 'APPROVED' ? 'approved' : 'rejected';
  const when = proof.decidedAt ? ` on ${dayMonth(malaysiaDate(proof.decidedAt))}` : '';
  return { status: 409, message: `${who} already ${what} this${when}.` };
}

/** Why the person can't withdraw a decided proof — never who decided it (BR-TRN-19). */
const withdrawRefusal = (proof: TrainingProof): WriteRefusal =>
  ({ status: 409, message: `This proof was already ${proof.status === 'APPROVED' ? 'approved' : 'not approved'}.` });

/** A proof that isn't there: "Tina withdrew this proof." when the person withdrew it (its history line stays), else gone. */
async function missingProofRefusal(tx: Pick<Tx, 'select'>, teacherId: string, proofId: string): Promise<WriteRefusal> {
  const [withdrawn] = await tx.select({ byName: trainingHistory.byName }).from(trainingHistory).where(and(
    eq(trainingHistory.teacherId, teacherId), eq(trainingHistory.proofId, proofId), eq(trainingHistory.action, 'PROOF_WITHDRAWN'),
  ));
  return withdrawn ? { status: 409, message: `${firstName(withdrawn.byName)} withdrew this proof.` } : PROOF_GONE;
}

export interface SentProof { courseId: string; attendedOn: string; note?: string }

/** A proof just saved, with the words its bell needs. */
export interface SavedProof { proof: TrainingProof; courseName: string; personName: string }

/**
 * Saves a sent proof (BR-TRN-14, 15): a course on the list for their position, not Done for the period of the date
 * attended, with no other proof of it waiting for that period. Only the save: the caller keeps the files once it commits
 * (keepFilesOnlyIfSaved), then tells the deciders (proofSent) — so nothing after the commit can throw the files away.
 */
export async function saveProof(
  teacherId: string, sent: SentProof, files: readonly Express.Multer.File[], byUserId: string, now = new Date(),
): Promise<{ saved: SavedProof } | WriteRefusal> {
  if (files.length === 0) return { status: 400, message: NO_PROOF_FILE };
  const fileProblem = receiptsProblem(files);
  if (fileProblem) return { status: 400, message: fileProblem };
  return lockedTransaction(async (tx): Promise<{ saved: SavedProof } | WriteRefusal> => {
    const [person] = await tx.select({ name: teachers.name, positionId: teachers.positionId, isActive: teachers.isActive, resignedAt: teachers.resignedAt })
      .from(teachers).where(eq(teachers.id, teacherId)).for('update');
    if (!person) return STAFF_GONE;
    if (!isCurrentStaff(person, now)) return { status: 403, message: PROOF_SENDER_LEFT };
    const course = recordableCoursesFor(await readRequiredTraining(tx), person.positionId).find(c => c.id === sent.courseId);
    if (!course) return LIST_CHANGED;
    const dateProblem = proofDateProblem(sent.attendedOn, course.frequency, malaysiaDate(now));
    if (dateProblem) return { status: 400, message: dateProblem };
    const semester = semesterOfDay(sent.attendedOn);
    const records = await tx.select({ semester: trainingCompletions.semester }).from(trainingCompletions)
      .where(and(eq(trainingCompletions.teacherId, teacherId), eq(trainingCompletions.courseId, course.id)));
    // Done for the period of the date attended — a once-only course Done in any semester, before or after it.
    if (records.some(r => samePeriod(course.frequency, r.semester, semester))) return { status: 409, message: PROOF_ALREADY_DONE };
    const waiting = await tx.select({ semester: trainingProofs.semester }).from(trainingProofs)
      .where(and(eq(trainingProofs.teacherId, teacherId), eq(trainingProofs.courseId, course.id), eq(trainingProofs.status, 'WAITING')));
    if (waiting.some(p => samePeriod(course.frequency, p.semester, semester))) return { status: 409, message: PROOF_ALREADY_WAITING };

    const actor = await trainingActorOf(tx, byUserId);
    const proof: TrainingProof = {
      id: randomUUID(), teacherId, courseId: course.id, semester, attendedOn: sent.attendedOn, note: sent.note?.trim() || null,
      status: 'WAITING', reason: null, sentAt: now, decidedByUserId: null, decidedByName: null, decidedAt: null, decidedByTick: false,
    };
    await tx.insert(trainingProofs).values(proof);
    await tx.insert(trainingProofFiles).values(files.map((f, i) => ({
      id: fileStem(f.filename), fileName: f.filename, proofId: proof.id, teacherId,
      kind: receiptKind(f.mimetype) ?? 'image', mime: f.mimetype, size: f.size, name: f.originalname.slice(0, 120), position: i, createdAt: now,
    })));
    await tx.insert(trainingHistory).values(historyLine({ teacherId, courseId: course.id, semester, action: 'PROOF_SENT', proofId: proof.id }, actor, now));
    return { saved: { proof, courseName: course.name, personName: person.name } };
  });
}

/** After a proof is saved: everyone who may decide it is told (never the sender; a failure only logs), then the proof. */
export async function proofSent(teacherId: string, { proof, courseName, personName }: SavedProof, byUserId: string): Promise<ProofView> {
  try {
    const deciders = await trainingRecordersOf(teacherId);
    await notifyPeople(trainingProofSentMessage({ proofId: proof.id, teacherId, personName, courseName, attendedOn: proof.attendedOn }), deciders, { actorUserId: byUserId });
  } catch (e) {
    console.warn(`[training-proofs] Couldn't tell the deciders: ${e instanceof Error ? e.message : String(e)}`);
  }
  return (await proofView(proof.id))!;
}

/**
 * Approves or rejects a waiting proof (BR-TRN-16). The gate has checked the decider may record for the person (never their
 * own). Approving makes the course Done from the proof — in the semester of the date attended — unless it already is for
 * that period. The first decision wins: one that no longer waits is refused with who decided it and when.
 */
export async function decideProof(
  teacherId: string, proofId: string, decision: { approve: true } | { approve: false; reason: string }, byUserId: string, now = new Date(),
): Promise<{ proof: ProofView } | WriteRefusal> {
  const result = await lockedTransaction(async (tx): Promise<{ proof: TrainingProof } | WriteRefusal> => {
    const [person] = await tx.select({ id: teachers.id }).from(teachers).where(eq(teachers.id, teacherId)).for('update');
    if (!person) return STAFF_GONE;
    const [proof] = await tx.select().from(trainingProofs)
      .where(and(eq(trainingProofs.id, proofId), eq(trainingProofs.teacherId, teacherId))).for('update');
    if (!proof) return missingProofRefusal(tx, teacherId, proofId);
    if (proof.status !== 'WAITING') return decidedRefusal(proof);
    const actor = await trainingActorOf(tx, byUserId);
    await markDecided(tx, proof.id, decision, actor, now);
    if (decision.approve) {
      const course = (await readRequiredTraining(tx)).courses.find(c => c.id === proof.courseId);
      const records = await tx.select({ semester: trainingCompletions.semester }).from(trainingCompletions)
        .where(and(eq(trainingCompletions.teacherId, teacherId), eq(trainingCompletions.courseId, proof.courseId)));
      // Already Done for its period (a course gone from the list counts by its own semester): the approval adds nothing.
      const done = course ? doneFor(proof.semester, course.frequency, records) : records.some(r => r.semester === proof.semester);
      if (!done) await tx.insert(trainingCompletions).values(proofRecord(proof, actor, now));
    }
    await tx.insert(trainingHistory).values(historyLine({
      teacherId, courseId: proof.courseId, semester: proof.semester, proofId: proof.id,
      action: decision.approve ? 'PROOF_APPROVED' : 'PROOF_REJECTED', reason: decision.approve === false ? decision.reason : null,
    }, actor, now));
    return { proof };
  });
  if ('status' in result) return result;
  const courseName = (await readRequiredTraining()).courses.find(c => c.id === result.proof.courseId)?.name ?? 'A course';
  await tellDecided(result.proof, courseName, decision, byUserId);
  return { proof: (await proofView(result.proof.id))! };
}

/** One file of this person's proof, matched by its id (the stored name's stem) — never a path from the address. */
export async function proofFileOf(teacherId: string, proofId: string, fileId: string) {
  const [row] = await db.select({ fileName: trainingProofFiles.fileName, mime: trainingProofFiles.mime }).from(trainingProofFiles)
    .where(and(eq(trainingProofFiles.teacherId, teacherId), eq(trainingProofFiles.proofId, proofId), eq(trainingProofFiles.id, fileStem(fileId))));
  return row ?? null;
}

/**
 * Withdraws the person's waiting proof (BR-TRN-19): its rows go, a history line stays, and its files are taken off the
 * disk after the commit. Only while it waits — a decided proof stays with the staff record — and not after their last
 * working day (BR-TRN-28). Nobody is told.
 */
export async function withdrawProof(teacherId: string, proofId: string, byUserId: string, now = new Date()): Promise<null | WriteRefusal> {
  const result = await lockedTransaction(async (tx): Promise<{ fileNames: string[] } | WriteRefusal> => {
    const [person] = await tx.select({ isActive: teachers.isActive, resignedAt: teachers.resignedAt }).from(teachers)
      .where(eq(teachers.id, teacherId)).for('update');
    if (!person) return STAFF_GONE;
    if (!isCurrentStaff(person, now)) return { status: 403, message: PROOF_SENDER_LEFT };
    const [proof] = await tx.select().from(trainingProofs)
      .where(and(eq(trainingProofs.id, proofId), eq(trainingProofs.teacherId, teacherId))).for('update');
    if (!proof) return PROOF_GONE;
    if (proof.status !== 'WAITING') return withdrawRefusal(proof);
    const files = await tx.select({ fileName: trainingProofFiles.fileName }).from(trainingProofFiles).where(eq(trainingProofFiles.proofId, proof.id));
    await tx.delete(trainingProofFiles).where(eq(trainingProofFiles.proofId, proof.id));
    await tx.delete(trainingProofs).where(and(eq(trainingProofs.id, proof.id), eq(trainingProofs.status, 'WAITING')));
    const actor = await trainingActorOf(tx, byUserId);
    await tx.insert(trainingHistory).values(historyLine({
      teacherId, courseId: proof.courseId, semester: proof.semester, action: 'PROOF_WITHDRAWN', proofId: proof.id,
    }, actor, now));
    return { fileNames: files.map(f => f.fileName) };
  });
  if ('status' in result) return result;
  await removeProofFiles(result.fileNames);
  return null;
}

/** Takes a withdrawn proof's files off the disk (after the commit). Best effort: a leftover file has no row, so is never served. */
async function removeProofFiles(fileNames: readonly string[]): Promise<void> {
  await Promise.all(fileNames.map(name => fs.promises.rm(path.join(TRAINING_PROOF_FILES_DIR, path.basename(name)), { force: true })
    .catch((err: Error) => console.warn(`[training-proofs] Couldn't delete ${name}: ${err.message}`))));
}
