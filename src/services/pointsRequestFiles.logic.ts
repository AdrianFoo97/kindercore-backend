import { MALAYSIA_OFFSET_MS } from './staffAccess.service.js';

// Limits for a points request's photos and videos (ADR 0054, BR-PTS-229). Pure. The request form will mirror them (piece 6,
// with a parity test keeping the two in step).

const MB = 1024 * 1024;

export const MAX_REQUEST_FILES = 3;
export const MAX_REQUEST_VIDEOS = 1;
export const MAX_REQUEST_PHOTO_BYTES = 10 * MB;
export const MAX_REQUEST_VIDEO_BYTES = 50 * MB;
export const MAX_REQUEST_DOCUMENT_BYTES = 10 * MB;

export const REQUEST_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const;
export const REQUEST_VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'] as const;
/** PDF only (BR-PTS-229): Word and Excel don't open in a browser and can carry macros. */
export const REQUEST_DOCUMENT_TYPES = ['application/pdf'] as const;

export const REQUEST_FILE_TYPE_MESSAGE = 'Only photos (JPG, PNG, WebP, GIF), videos (MP4, MOV, WebM) or PDF documents can be added.';
export const REQUEST_FILES_TOO_MANY = `Add up to ${MAX_REQUEST_FILES} files.`;
export const REQUEST_VIDEOS_TOO_MANY = 'Add only one video.';
export const REQUEST_VIDEO_TOO_BIG = `A video must be under ${MAX_REQUEST_VIDEO_BYTES / MB} MB.`;
export const REQUEST_PHOTO_TOO_BIG = `A photo must be under ${MAX_REQUEST_PHOTO_BYTES / MB} MB.`;
export const REQUEST_DOCUMENT_TOO_BIG = `A document must be under ${MAX_REQUEST_DOCUMENT_BYTES / MB} MB.`;
/** Multer's one cap can't tell a photo from a video, so its refusal names both. */
export const REQUEST_FILE_TOO_BIG = `A photo or document must be under ${MAX_REQUEST_PHOTO_BYTES / MB} MB and a video under ${MAX_REQUEST_VIDEO_BYTES / MB} MB.`;

export type RequestFileKind = 'image' | 'video' | 'pdf';

export function requestFileKind(mime: string): RequestFileKind | null {
  if ((REQUEST_PHOTO_TYPES as readonly string[]).includes(mime)) return 'image';
  if ((REQUEST_VIDEO_TYPES as readonly string[]).includes(mime)) return 'video';
  if ((REQUEST_DOCUMENT_TYPES as readonly string[]).includes(mime)) return 'pdf';
  return null;
}

/** Why these files can't go with a nomination (count, one video, type, size per kind), or null when they're fine. */
export function requestFileProblem(files: readonly { mimetype: string; size: number }[]): string | null {
  if (files.length > MAX_REQUEST_FILES) return REQUEST_FILES_TOO_MANY;
  let videos = 0;
  for (const f of files) {
    const kind = requestFileKind(f.mimetype);
    if (!kind) return REQUEST_FILE_TYPE_MESSAGE;
    if (kind === 'video' && ++videos > MAX_REQUEST_VIDEOS) return REQUEST_VIDEOS_TOO_MANY;
    const [max, tooBig] = kind === 'video' ? [MAX_REQUEST_VIDEO_BYTES, REQUEST_VIDEO_TOO_BIG]
      : kind === 'pdf' ? [MAX_REQUEST_DOCUMENT_BYTES, REQUEST_DOCUMENT_TOO_BIG] : [MAX_REQUEST_PHOTO_BYTES, REQUEST_PHOTO_TOO_BIG];
    if (f.size > max) return tooBig;
  }
  return null;
}

/**
 * An activity that requires evidence can't be nominated for without at least one file (BR-PTS-364; ADR 0081), for a
 * colleague or for yourself; null when it's fine. The browser mirrors it (`requestForm.ts`, a parity test).
 */
export function evidenceProblem(rule: { label: string; evidenceRequired: boolean }, fileCount: number): string | null {
  return rule.evidenceRequired && fileCount < 1 ? `Add a photo, video or PDF. “${rule.label}” needs evidence.` : null;
}

// ── Who may open a file (ADR 0054 "Who may open a file", amended F) — the one copy for both file routes ──────────────

export type RequestStatus = 'WAITING' | 'APPROVED' | 'DECLINED' | 'WITHDRAWN' | 'CLOSED';

/** What the service found out about the viewer and a file the request still owns. */
export interface RequestFileFacts {
  gone: boolean;
  status: RequestStatus;
  /** A request for yourself (isSelfRequest, from the request row — never from the viewer or the URL; ADR 0055). */
  self: boolean;
  isReceiver: boolean;
  isRequester: boolean;
  mayDecide: boolean;
  isWholeSchoolHr: boolean;
}

/**
 * A colleague's request-owned file opens only while the request waits, and never for its receiver — they don't learn of
 * a request that isn't approved (0045). Then the requester, anyone who may decide it, and whole-school HR (view only). A
 * declined, withdrawn or closed one opens for nobody (F). Anything refused is a 404, so nobody learns a request exists.
 *
 * A request for yourself (ADR 0055): the person is its sender, so it opens for them; while it waits, also for anyone who
 * may decide it and whole-school HR; once declined or closed, for the person only, until its files end (BR-PTS-257,
 * 258). Withdrawn: nobody.
 */
export function mayOpenRequestFile(f: RequestFileFacts): boolean {
  if (f.gone || f.status === 'WITHDRAWN') return false;
  if (f.self) return f.isRequester || (f.status === 'WAITING' && (f.mayDecide || f.isWholeSchoolHr));
  if (f.status !== 'WAITING' || f.isReceiver) return false;
  return f.isRequester || f.mayDecide || f.isWholeSchoolHr;
}

/** A file as a reply sends it: never its stored name, type, path, or who removed it. */
export type SentFile = { id: string; kind: RequestFileKind; size: number; name: string } | { id: string; kind: RequestFileKind; gone: true };

export function sentFile(row: { id: string; kind: RequestFileKind; size: number; name: string; goneAt: Date | null }, open: boolean): SentFile {
  return open && !row.goneAt ? { id: row.id, kind: row.kind, size: row.size, name: row.name } : { id: row.id, kind: row.kind, gone: true };
}

/**
 * The files a requester's My requests row carries (E, F): while it waits, the files; once declined or closed, each as gone
 * ("no longer available") — for yourself still openable, until they end (ADR 0055, BR-PTS-258); approved (they're the
 * grant's now, BR-PTS-242) or withdrawn, none at all.
 */
export function requesterFiles(status: RequestStatus, rows: readonly Parameters<typeof sentFile>[0][], self: boolean): SentFile[] | undefined {
  if (status === 'WITHDRAWN' || status === 'APPROVED') return undefined;
  return rows.map(r => sentFile(r, self || status === 'WAITING'));
}

// ── When a file ends (ADR 0054 "Clean-up: by state") — the hourly job reads these ───────────────────────────────────

/** How long a declined or closed request's files, and a leaver's moment files, are kept (BR-PTS-238, 239). */
export const FILE_KEEP_DAYS = 30;

/** The first instant of the Malaysian day `days` before `today` ('YYYY-MM-DD', a Malaysian date). */
export function malaysianDayStart(today: string, days: number): Date {
  const [y, m, d] = today.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - days) - MALAYSIA_OFFSET_MS);
}

/**
 * Declined or closed: its files end 30 days after the Malaysian day it ended — declined on 1 Dec, they end on 31 Dec. So
 * due when it ended before the start of the day 29 days ago. The one window, for the check below and the job's SQL.
 */
export const endedFilesCutoff = (today: string): Date => malaysianDayStart(today, FILE_KEEP_DAYS - 1);

/** A request-owned file is due to end: withdrawn at once; declined or closed 30 days after it ended. */
export function requestFileDue(r: { status: RequestStatus; endedAt: Date | null }, today: string): boolean {
  if (r.status === 'WITHDRAWN') return true;
  if (r.status !== 'DECLINED' && r.status !== 'CLOSED') return false;
  return !!r.endedAt && r.endedAt < endedFilesCutoff(today);
}

/**
 * A grant-owned file of someone who has left is due 30 days after a Malaysian date: their Last Working Day, or — switched
 * off with none saved — the day the clean-up first found them so (BR-PTS-239; the job notes it on the file).
 */
export function leaverFileDue(lastWorkingDay: string | null, today: string): boolean {
  if (!lastWorkingDay) return false;
  const [y, m, d] = lastWorkingDay.split('-').map(Number);
  const due = new Date(Date.UTC(y, m - 1, d + FILE_KEEP_DAYS)).toISOString().slice(0, 10);
  return today >= due;
}
