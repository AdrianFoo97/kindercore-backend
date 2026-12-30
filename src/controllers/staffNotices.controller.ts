import { Request, Response } from 'express';
import { z } from 'zod';
import { fileStem, sendPrivateFile } from '../services/privateUploads.service.js';
import { staffMemberFor } from '../services/staffAudience.service.js';
import { NOTICE_ATTACHMENTS_DIR } from '../services/staffNoticeAttachments.service.js';
import { filterKinds } from '../services/noticeKinds.logic.js';
import { boardSwitches } from '../services/noticeKinds.service.js';
import {
  boardFor, confirmNotice, draftCount, loadNotice, markNewsSeen, markNoticeSeen, mayPost, mayRead, noticeFor, pastFor, summaryFor,
} from '../services/staffNotices.service.js';

// Staff noticeboard — what every staff member reads (any signed-in account; filtered to the caller on the server, see
// securityPolicy). Each caller sees only notices whose audience includes them now, and only their own seen / confirmed
// state. Someone with no staff record (e.g. an admin login) sees an empty board. Posters' actions: staffNoticesManage.

export const NOT_AVAILABLE = 'This notice isn’t available.';

/** GET /staff-notice-categories — the board filter's kinds: Announcement and Events always, the others while switched on. */
export async function getNoticeKinds(_req: Request, res: Response): Promise<void> {
  res.json({ categories: filterKinds(await boardSwitches()) });
}

const caller = async (req: Request) => {
  const [me, poster] = await Promise.all([staffMemberFor(req.user!.id), mayPost(req.user!)]);
  return { me, poster };
};

/** GET /staff-notices — the board: current notices for the caller plus recent school news, in board order. */
export async function getBoard(req: Request, res: Response): Promise<void> {
  const { me, poster } = await caller(req);
  res.json(await boardFor(me, poster));
}

/** GET /staff-notices/summary — the Notices tab badge (and, for posters, how many drafts there are). */
export async function getSummary(req: Request, res: Response): Promise<void> {
  const { me, poster } = await caller(req);
  const summary = await summaryFor(me);
  // Posters also get how many drafts there are — the board's "Drafts" row — without loading every notice.
  res.json(poster ? { ...summary, drafts: await draftCount() } : summary);
}

/** GET /staff-notices/past — the caller's past notices. */
export async function getPast(req: Request, res: Response): Promise<void> {
  res.json(await pastFor(await staffMemberFor(req.user!.id)));
}

/** GET /staff-notices/:id — one notice the caller may read, with their own status (posters: also counts and version). */
export async function getNotice(req: Request, res: Response): Promise<void> {
  const n = await loadNotice(req.params.id);
  const { me, poster } = await caller(req);
  if (!n || !mayRead(n, me, poster)) { res.status(404).json({ message: NOT_AVAILABLE }); return; }
  res.json(await noticeFor(n, me, poster));
}

/** POST /staff-notices/:id/seen — the caller opened it. Only for a posted notice in their audience; idempotent. */
export async function postSeen(req: Request, res: Response): Promise<void> {
  const n = await loadNotice(req.params.id);
  const me = await staffMemberFor(req.user!.id);
  if (!n || !me || !mayRead(n, me, false)) { res.status(404).json({ message: NOT_AVAILABLE }); return; }
  await markNoticeSeen(n.id, me);
  res.status(204).end();
}

const confirmSchema = z.object({ version: z.number().int().min(1) });

/**
 * POST /staff-notices/:id/confirm — "I've read this" for the version the caller read (`{ version }`): a current notice
 * that asks, in their audience. 409 when it changed since they opened it. Can't be undone.
 */
export async function postConfirm(req: Request, res: Response): Promise<void> {
  const n = await loadNotice(req.params.id);
  const me = await staffMemberFor(req.user!.id);
  if (!n || !me || !mayRead(n, me, false)) { res.status(404).json({ message: NOT_AVAILABLE }); return; }
  const parsed = confirmSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Send the version you read.' }); return; }
  const r = await confirmNotice(n.id, parsed.data.version, me);
  if (r === 'stale') { res.status(409).json({ message: 'This notice has changed — read it again, then confirm.', code: 'NOTICE_CHANGED' }); return; }
  if (r === 'not-asking') { res.status(409).json({ message: 'This notice no longer asks for confirmation.' }); return; }
  res.status(204).end();
}

/**
 * GET /staff-notices/:id/attachments/:fileId — one photo / PDF: to the audience while it's posted, posters and admins
 * always. Matched with or without its extension (the app asks without it — a CDN answers .jpg/.png/.pdf addresses itself).
 */
export async function getAttachment(req: Request, res: Response): Promise<void> {
  const n = await loadNotice(req.params.id);
  const wanted = req.params.fileId;
  const file = n?.attachments?.find(a => a.id === wanted || fileStem(a.id) === wanted);
  if (!n || !file) { res.status(404).json({ message: 'Attachment not found' }); return; }
  const { me, poster } = await caller(req);
  if (!mayRead(n, me, poster)) { res.status(403).json({ message: 'Forbidden' }); return; }
  // The id comes from the stored list, never straight from the URL, so it can't point outside the folder.
  sendPrivateFile(res, NOTICE_ATTACHMENTS_DIR, file.id, file.mime);
}

const newsSeenSchema = z.object({ ids: z.array(z.string().max(36)).max(200) });

/** POST /school-news/seen — the school-news posts shown on the caller's board are now seen (their own records only). */
export async function postNewsSeen(req: Request, res: Response): Promise<void> {
  const parsed = newsSeenSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Send the ids of the posts shown.' }); return; }
  const me = await staffMemberFor(req.user!.id);
  if (me) await markNewsSeen(parsed.data.ids, me);
  res.status(204).end();
}
