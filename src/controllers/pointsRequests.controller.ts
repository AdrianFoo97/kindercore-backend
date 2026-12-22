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
});

const refused = (res: Response, r: Refusal) => res.status(r.status).json({ message: r.message, ...r.extra });

export async function requestOptions(req: Request, res: Response): Promise<void> {
  res.json(await optionsFor(req.user!));
}

export async function listMyRequests(req: Request, res: Response): Promise<void> {
  res.json(await myRequests(req.params.teacherId));
}

export async function sendRequest(req: Request, res: Response): Promise<void> {
  const parsed = sendSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const result = await send(req.user!, parsed.data);
  if ('status' in result) { refused(res, result); return; }
  res.status(201).json(result);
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
