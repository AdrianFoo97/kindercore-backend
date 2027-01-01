import type { Request, Response } from 'express';
import { z } from 'zod';
import { discardUploads, filesOf, formData, keepFilesOnlyIfSaved, sendPrivateFile } from '../services/privateUploads.service.js';
import { PROOF_NOTE_MAX, PROOF_REASON_MAX } from '../services/externalTraining.logic.js';
import { TRAINING_PROOF_FILES_DIR, decideProof, proofFileOf, proofSent, saveProof, withdrawProof } from '../services/trainingProofs.service.js';
import type { WriteRefusal } from '../services/payIncentives.service.js';
import { isRealDay } from '../utils/dateKey.js';

// Proofs of external training (external-training.md BR-TRN-13 to 19; ADR 0095 §3, §4). Sent and withdrawn by the person
// only (ownTrainingOnly); approved or rejected by whoever may record their training (trainingRecorder — never their own);
// a file opened by either (selfOrTrainingRecorder), logged as Training proofs. The routes say who; these say what.

const sendSchema = z.object({
  courseId: z.string({ error: 'Choose the course.' }).min(1, 'Choose the course.').max(60),
  attendedOn: z.string({ error: 'Add the date attended.' }).refine(isRealDay, 'Add the date attended.'),
  note: z.string().max(PROOF_NOTE_MAX, `Keep the note to ${PROOF_NOTE_MAX} characters.`).optional(),
});
const rejectSchema = z.object({
  reason: z.string({ error: 'Add the reason.' }).trim().min(1, 'Add the reason.').max(PROOF_REASON_MAX, `Keep the reason to ${PROOF_REASON_MAX} characters.`),
});

const badRequest = (res: Response, error: z.ZodError) => res.status(400).json({ message: error.issues[0]?.message ?? 'Check the form and try again.' });
const refuse = (res: Response, r: WriteRefusal) => res.status(r.status).json({ message: r.message, ...(r.code ? { code: r.code } : {}) });

/**
 * Multipart: the fields as JSON in "data", 1 to 3 photos or PDFs under "files". A refused or failed save keeps none of
 * them; once it commits they stay, whatever happens after (the bells, the answer).
 */
export async function postProof(req: Request, res: Response): Promise<void> {
  const files = filesOf(req);
  const parsed = sendSchema.safeParse(formData(req));
  if (!parsed.success) { discardUploads(files); badRequest(res, parsed.error); return; }
  const r = await keepFilesOnlyIfSaved(files, async () => {
    const result = await saveProof(req.params.teacherId, parsed.data, files, req.user!.id);
    return { status: 'saved' in result ? 'ok' : 'refused', result };
  });
  if (!('saved' in r.result)) { refuse(res, r.result); return; }
  res.status(201).json(await proofSent(req.params.teacherId, r.result.saved, req.user!.id));
}

export async function postApprove(req: Request, res: Response): Promise<void> {
  const r = await decideProof(req.params.teacherId, req.params.proofId, { approve: true }, req.user!.id);
  if ('proof' in r) { res.json(r.proof); return; }
  refuse(res, r);
}

export async function postReject(req: Request, res: Response): Promise<void> {
  const parsed = rejectSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  const r = await decideProof(req.params.teacherId, req.params.proofId, { approve: false, reason: parsed.data.reason }, req.user!.id);
  if ('proof' in r) { res.json(r.proof); return; }
  refuse(res, r);
}

export async function deleteProof(req: Request, res: Response): Promise<void> {
  const refusal = await withdrawProof(req.params.teacherId, req.params.proofId, req.user!.id);
  if (refusal) { refuse(res, refusal); return; }
  res.json({ ok: true });
}

/** One file of the person's proof, found by its id under that person and proof — the stored name comes from the table. */
export async function getProofFile(req: Request, res: Response): Promise<void> {
  const file = await proofFileOf(req.params.teacherId, req.params.proofId, req.params.fileId);
  if (!file) { res.status(404).json({ message: 'File not found' }); return; }
  sendPrivateFile(res, TRAINING_PROOF_FILES_DIR, file.fileName, file.mime);
}
