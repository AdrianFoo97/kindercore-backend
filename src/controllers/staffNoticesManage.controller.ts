import { Request, Response } from 'express';
import { z } from 'zod';
import { staffMemberFor } from '../services/staffAudience.service.js';
import { discardUploads } from '../services/staffNoticeAttachments.service.js';
import {
  audienceCount, draftList, historyFor, loadNotice, manageList, noticeFor, readListFor,
} from '../services/staffNotices.service.js';
import {
  PICK_CATEGORY, createNotice, deleteNotice, editNotice, postDraft, remindNotice, restoreNotice, setPinned, withdrawNotice,
  type Actor, type WriteResult,
} from '../services/staffNoticesWrite.service.js';
import { nameOf } from '../services/userNames.service.js';
import { parseList } from '../utils/jsonList.js';
import { NOT_AVAILABLE } from './staffNotices.controller.js';

// Staff noticeboard — what those who may post do (HR_NOTICES_POST; admins always — the routes check it): write, edit,
// post, pin, withdraw / put back, remind, delete, and see the read list and history. Every rule is checked again in
// staffNoticesWrite.service; this file only reads the request and shapes the answer.

const audienceSchema = z.object({
  everyone: z.boolean(),
  branchIds: z.array(z.string().max(36)).max(100),
  departmentIds: z.array(z.string().max(20)).max(100),
});
// Lengths are checked with the form's own words (noticeTextProblem); these caps only stop absurd requests. Every field is
// required, no defaults: the edit is a full replace (columnsOf writes every column), so a field left out must be refused,
// never quietly turned into "not pinned" / "no attachments" (ARCHITECTURE: PATCH bodies).
const noticeFields = {
  title: z.string().max(2000),
  body: z.string().max(50000),
  audience: audienceSchema,
  pinned: z.boolean(),
  asksConfirm: z.boolean(),
  showUntil: z.string().max(10).nullable(),
  // Missing, empty or absurd → the form's own words, not zod's (AC-NB-44).
  categoryId: z.string({ error: PICK_CATEGORY }).min(1, PICK_CATEGORY).max(36, PICK_CATEGORY),
};
const createSchema = z.object({ ...noticeFields, action: z.enum(['draft', 'post']) });
const editSchema = z.object({
  ...noticeFields,
  version: z.number().int().min(1),
  keepAttachmentIds: z.array(z.string().max(60)).max(10),
  // Leaving it out is the harmless choice (keep the confirmations).
  reconfirm: z.boolean().default(false),
});
const versionSchema = z.object({ version: z.number().int().min(1) });
const pinSchema = z.object({ pinned: z.boolean() });

/** The form arrives as multipart (a `data` JSON field plus files) or plain JSON. */
function formData(req: Request): unknown {
  if (typeof req.body?.data !== 'string') return req.body;
  try { return JSON.parse(req.body.data); } catch { return null; }
}

/** Runs a save; the uploaded files are thrown away unless it saved — refused, or failed with an error. */
async function keepFilesOnlyIfSaved<T extends WriteResult>(files: Express.Multer.File[], save: () => Promise<T>): Promise<T> {
  try {
    const r = await save();
    if (r.status !== 'ok') discardUploads(files);
    return r;
  } catch (e) { discardUploads(files); throw e; }
}

const filesOf = (req: Request) => (req.files as Express.Multer.File[] | undefined) ?? [];

async function actorOf(req: Request): Promise<Actor> {
  const [name, staff] = await Promise.all([nameOf(req.user!.id, req.user!.email), staffMemberFor(req.user!.id)]);
  return { userId: req.user!.id, name, staff };
}

/** Sends a write's answer: 409 with who changed it and when, 404 when it's gone, 400 with the reason. */
async function answer(req: Request, res: Response, r: WriteResult, ok: () => void): Promise<void> {
  if (r.status === 'ok') { ok(); return; }
  if (r.status === 'missing') { res.status(404).json({ message: NOT_AVAILABLE }); return; }
  if (r.status === 'problem') { res.status(400).json({ message: r.message }); return; }
  if (r.status === 'already') { res.status(409).json({ message: 'Already reminded today. You can remind again tomorrow.' }); return; }
  const latest = await noticeFor(r.notice, await staffMemberFor(req.user!.id), true);
  res.status(409).json({
    message: 'Someone else changed this notice while you were editing.',
    notice: latest, updatedByName: r.notice.updatedByName, updatedAt: r.notice.updatedAt,
  });
}

const badRequest = (res: Response, error: z.ZodError | null) =>
  res.status(400).json({ message: error?.issues[0]?.message ?? 'Couldn’t read the notice.' });

/** GET /staff-notices/manage — every notice with its counts, and the deletion records. */
export async function getManage(_req: Request, res: Response): Promise<void> {
  res.json(await manageList());
}

/** GET /staff-notices/drafts — the drafts, for picking one up again. */
export async function getDrafts(_req: Request, res: Response): Promise<void> {
  res.json(await draftList());
}

/** GET /staff-notices/audience-count — how many staff an audience reaches now (`{ count }` only). */
export async function getAudienceCount(req: Request, res: Response): Promise<void> {
  const everyone = req.query.everyone !== 'false';
  const count = await audienceCount({
    everyone, branchIds: parseList(String(req.query.branchIds ?? '[]')), departmentIds: parseList(String(req.query.departmentIds ?? '[]')),
  });
  res.json({ count });
}

/** POST /staff-notices — a new notice (multipart), saved as a draft or posted. */
export async function postNotice(req: Request, res: Response): Promise<void> {
  const files = filesOf(req);
  const parsed = createSchema.safeParse(formData(req));
  if (!parsed.success) { discardUploads(files); badRequest(res, parsed.error); return; }
  const { action, ...input } = parsed.data;
  const r = await keepFilesOnlyIfSaved(files, async () => createNotice({ ...input, showUntil: input.showUntil ?? null }, files, action, await actorOf(req)));
  await answer(req, res, r, () => res.status(201).json({ id: r.status === 'ok' ? r.id : null }));
}

/** PATCH /staff-notices/:id — edit (multipart): the version the form started from, attachments to keep, new files. */
export async function patchNotice(req: Request, res: Response): Promise<void> {
  const files = filesOf(req);
  const parsed = editSchema.safeParse(formData(req));
  if (!parsed.success) { discardUploads(files); badRequest(res, parsed.error); return; }
  const { version, keepAttachmentIds, reconfirm, ...input } = parsed.data;
  const r = await keepFilesOnlyIfSaved(files, async () => editNotice(req.params.id, { ...input, showUntil: input.showUntil ?? null }, { version, keepAttachmentIds, reconfirm }, files, await actorOf(req)));
  await answer(req, res, r, () => res.status(204).end());
}

/** POST /staff-notices/:id/post — post a draft. */
export async function postPostDraft(req: Request, res: Response): Promise<void> {
  const parsed = versionSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  await answer(req, res, await postDraft(req.params.id, parsed.data.version, await actorOf(req)), () => res.status(204).end());
}

/** POST /staff-notices/:id/pin — `{ pinned }`. */
export async function postPin(req: Request, res: Response): Promise<void> {
  const parsed = pinSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  await answer(req, res, await setPinned(req.params.id, parsed.data.pinned, await actorOf(req)), () => res.status(204).end());
}

/** POST /staff-notices/:id/withdraw. */
export async function postWithdraw(req: Request, res: Response): Promise<void> {
  await answer(req, res, await withdrawNotice(req.params.id, await actorOf(req)), () => res.status(204).end());
}

/** POST /staff-notices/:id/restore — put a withdrawn notice back. */
export async function postRestore(req: Request, res: Response): Promise<void> {
  await answer(req, res, await restoreNotice(req.params.id, await actorOf(req)), () => res.status(204).end());
}

/** POST /staff-notices/:id/remind — once a Malaysian day; 409 when it was already used today. */
export async function postRemind(req: Request, res: Response): Promise<void> {
  const r = await remindNotice(req.params.id, await actorOf(req));
  await answer(req, res, r, () => res.json({ reminded: r.status === 'ok' ? r.reminded : 0 }));
}

/** DELETE /staff-notices/:id — for good, with its files and read records (a deletion record stays). */
export async function removeNotice(req: Request, res: Response): Promise<void> {
  await answer(req, res, await deleteNotice(req.params.id, await actorOf(req)), () => res.status(204).end());
}

/** GET /staff-notices/:id/read-list. */
export async function getReadList(req: Request, res: Response): Promise<void> {
  const n = await loadNotice(req.params.id);
  if (!n) { res.status(404).json({ message: NOT_AVAILABLE }); return; }
  res.json(await readListFor(n));
}

/** GET /staff-notices/:id/history. */
export async function getHistory(req: Request, res: Response): Promise<void> {
  const n = await loadNotice(req.params.id);
  if (!n) { res.status(404).json({ message: NOT_AVAILABLE }); return; }
  res.json(await historyFor(n));
}
