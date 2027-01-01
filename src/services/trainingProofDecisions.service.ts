import { randomUUID } from 'crypto';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import { trainingHistory, trainingProofFiles, trainingProofs, users } from '../db/schema.js';
import { myTrainingProofMessage } from './notifications.logic.js';
import { notifyOwner } from './notifications.service.js';

// Deciding a proof of training (BR-TRN-16, 17; ADR 0095 §3): the steps an approval or a rejection shares, whether a
// recorder decides it or ticks its course — the conditional status change, the Done record an approval makes, the history
// line, and the person's bell after the commit. The callers hold the person's Teacher row (and, for a tick, the setting).

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type TrainingProof = typeof trainingProofs.$inferSelect;
export type HistoryAction = typeof trainingHistory.$inferInsert['action'];

/** Who did it, as the history and the proof keep them: a name, so a removed account still reads. */
export interface TrainingActor { userId: string; name: string }

export async function trainingActorOf(q: Pick<Tx, 'select'>, userId: string): Promise<TrainingActor> {
  const [row] = await q.select({ name: users.name }).from(users).where(eq(users.id, userId));
  return { userId, name: row?.name ?? 'Someone no longer here' };
}

/** One line of a person's training history. */
export function historyLine(
  step: { teacherId: string; courseId: string; semester: string; action: HistoryAction; proofId?: string | null; reason?: string | null },
  actor: TrainingActor, at: Date,
): typeof trainingHistory.$inferInsert {
  return { id: randomUUID(), proofId: null, reason: null, ...step, byUserId: actor.userId, byName: actor.name, at };
}

/**
 * Marks a waiting proof approved or rejected. The caller holds its row FOR UPDATE and has read it waiting, so this
 * decision is the first (BR-TRN-16).
 */
export async function markDecided(
  tx: Tx, proofId: string, decision: { approve: true; byTick?: boolean } | { approve: false; reason: string }, actor: TrainingActor, now: Date,
): Promise<void> {
  await tx.update(trainingProofs).set({
    status: decision.approve ? 'APPROVED' : 'REJECTED',
    reason: decision.approve === false ? decision.reason : null,
    decidedByUserId: actor.userId, decidedByName: actor.name, decidedAt: now,
    decidedByTick: decision.approve && !!decision.byTick,
    // Status kept in the WHERE as a backstop: the caller's row lock already makes this decision the first.
  }).where(and(eq(trainingProofs.id, proofId), eq(trainingProofs.status, 'WAITING')));
}

/** The Done record an approved proof makes: in the semester of its date attended, with that date (source PROOF). */
export const proofRecord = (proof: TrainingProof, actor: TrainingActor, now: Date) => ({
  teacherId: proof.teacherId, courseId: proof.courseId, semester: proof.semester, recordedBy: actor.userId, recordedAt: now,
  source: 'PROOF' as const, proofId: proof.id, attendedOn: proof.attendedOn,
});

/** After the commit: tells the person what became of their proof. Never throws (notifyOwner). */
export function tellDecided(
  proof: Pick<TrainingProof, 'teacherId' | 'courseId' | 'attendedOn' | 'semester'>, courseName: string, decision: { approve: boolean; reason?: string | null }, actorUserId: string,
): Promise<void> {
  return notifyOwner(
    teacherId => myTrainingProofMessage({
      teacherId, courseId: proof.courseId, courseName, attendedOn: proof.attendedOn, semester: proof.semester, approved: decision.approve, reason: decision.reason ?? null,
    }),
    { teacherId: proof.teacherId }, { actorUserId },
  );
}

/** What a screen gets of a proof's file: never its stored name or type. */
export interface ProofFileView { id: string; kind: 'image' | 'pdf'; name: string; size: number }

/** What a screen gets of a proof's files — the one select list: never their stored names or types. */
export const PROOF_FILE_FIELDS = {
  id: trainingProofFiles.id, kind: trainingProofFiles.kind, name: trainingProofFiles.name, size: trainingProofFiles.size,
};

/** The files of these proofs, in order, by proof (the files' proof index). */
export async function proofFilesOf(proofIds: readonly string[]): Promise<Map<string, ProofFileView[]>> {
  const byProof = new Map<string, ProofFileView[]>(proofIds.map(id => [id, []]));
  if (proofIds.length === 0) return byProof;
  const rows = await db.select({ ...PROOF_FILE_FIELDS, proofId: trainingProofFiles.proofId }).from(trainingProofFiles)
    .where(inArray(trainingProofFiles.proofId, [...proofIds])).orderBy(asc(trainingProofFiles.position));
  for (const { proofId, ...file } of rows) byProof.get(proofId)?.push(file);
  return byProof;
}

/** Every proof a person sent that is still kept (withdrawn ones are gone), oldest first, each with its files in order. */
export async function proofsWithFilesOf(teacherId: string): Promise<(TrainingProof & { files: ProofFileView[] })[]> {
  const proofs = await db.select().from(trainingProofs).where(eq(trainingProofs.teacherId, teacherId)).orderBy(asc(trainingProofs.sentAt));
  const files = await proofFilesOf(proofs.map(p => p.id));
  return proofs.map(p => ({ ...p, files: files.get(p.id) ?? [] }));
}
