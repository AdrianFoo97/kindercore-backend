import { discardUploads, fileStem, filesOf, formData, keepFilesOnlyIfSaved, sendPrivateFile } from '../services/privateUploads.service.js';
import { POINTS_REQUEST_FILES_DIR, requestFileFor, takeDownFile } from '../services/pointsRequestFiles.service.js';
import { Request, Response } from 'express';
import { z } from 'zod';
import { REQUEST_NOTE_MAX } from '../services/pointsRequests.logic.js';
import { myRequests, requestOptions as optionsFor, sendRequest as send, withdrawRequest as withdraw } from '../services/pointsRequests.service.js';
import type { Refusal } from '../services/pointsLedger.service.js';
import { approveRequest as approve, declineRequest as decline, waitingRequests } from '../services/pointsDecide.service.js';
import { GRANT_MAX } from '../services/points.logic.js';
import { isWholeSchoolHr } from '../middlewares/teamAccess.middleware.js';
import { reasonField } from './pointsShared.js';

// A colleague's points request, asking side (ADR 0045, piece 2). Every route is the person themselves (ownTeacher):
// `:teacherId` is the one asking.

const sendSchema = z.object({
  teacherId: z.string().min(1).max(36),
  ruleId: z.string().min(1).max(36),
  note: z.string({ error: 'Describe what your colleague did.' }).trim().min(1, 'Describe what your colleague did.')
    .max(REQUEST_NOTE_MAX, `Use ${REQUEST_NOTE_MAX} characters or fewer.`),
  // Sent by a form that told the sender the person will see their words (ADR 0080); an older form leaves it out.
  receiverToldNote: z.boolean().optional(),
});

const refused = (res: Response, r: Refusal) => res.status(r.status).json({ message: r.message, ...r.extra });

export async function requestOptions(req: Request, res: Response): Promise<void> {
  // Someone viewing this person's staff app is sent no colleague photos (BR-PTS-346).
  res.json(await optionsFor(req.user!, new Date(), { photos: !req.viewAs }));
}

export async function listMyRequests(req: Request, res: Response): Promise<void> {
  res.json(await myRequests(req.params.teacherId));
}

/** Takes the form as plain JSON or as multipart with photos and videos; any refusal throws the uploaded files away (ADR 0054). */
export async function sendRequest(req: Request, res: Response): Promise<void> {
  const files = filesOf(req);
  const parsed = sendSchema.safeParse(formData(req));
  if (!parsed.success) {
    discardUploads(files);
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const outcome = await keepFilesOnlyIfSaved(files, async () => {
    const result = await send(req.user!, { ...parsed.data, files });
    return 'status' in result ? { status: 'refused' as const, result } : { status: 'ok' as const, result };
  });
  if (outcome.status === 'refused') { refused(res, outcome.result); return; }
  res.status(201).json(outcome.result);
}

export async function withdrawRequest(req: Request, res: Response): Promise<void> {
  const result = await withdraw(req.params.teacherId, req.params.id);
  if (result) { refused(res, result); return; }
  res.json({ ok: true });
}

// ── Deciding (ADR 0045, piece 3) ─────────────────────────────────────────────
// The route lets in anyone who holds "Grant points" (pointsCorrector) or reads staff points (pointsReader); whose request
// they may decide is the grant rule on its colleague, checked by the service.

const approveSchema = z.object({ amount: z.number().int().min(1).max(GRANT_MAX) });
const declineSchema = z.object({ reason: reasonField });

export async function listWaitingRequests(req: Request, res: Response): Promise<void> {
  res.json(await waitingRequests(req.user!, await isWholeSchoolHr(req)));
}

export async function approveRequest(req: Request, res: Response): Promise<void> {
  const parsed = approveSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Validation error', errors: parsed.error.issues }); return; }
  const result = await approve(req.user!, req.params.id, parsed.data.amount);
  if ('status' in result) { refused(res, result); return; }
  res.json({ ok: true, transactionId: result.id });
}

export async function declineRequest(req: Request, res: Response): Promise<void> {
  const parsed = declineSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Validation error', errors: parsed.error.issues }); return; }
  const result = await decline(req.user!, req.params.id, parsed.data.reason);
  if (result) { refused(res, result); return; }
  res.json({ ok: true });
}

/**
 * A photo or video from a request that still owns it (BR-PTS-233; ADR 0054). Any signed-in person may ask; the rule decides,
 * and every refusal is the same 404, so nobody learns a request exists. Matched with or without its extension (the app asks
 * without: a CDN answers addresses ending in .jpg itself).
 */
export async function getRequestFile(req: Request, res: Response): Promise<void> {
  const file = await requestFileFor(req.user!, await isWholeSchoolHr(req), req.params.id, fileStem(req.params.fileId));
  if (!file) { res.status(404).json({ message: 'File not found' }); return; }
  // The stored name comes from the table, never from the URL, so it can't point outside the folder.
  sendPrivateFile(res, POINTS_REQUEST_FILES_DIR, file.fileName, file.mime);
}

/** HR takes a photo or video down (BR-PTS-237); the route's wholeSchoolHr() is the gate. Done already: still ok. */
export async function removeRequestFile(req: Request, res: Response): Promise<void> {
  if (!(await takeDownFile(req.user!, fileStem(req.params.fileId)))) { res.status(404).json({ message: 'File not found' }); return; }
  res.json({ ok: true });
}
