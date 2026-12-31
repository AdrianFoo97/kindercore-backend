import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '../db/client.js';
import { pointsRequestFiles, pointsRequests, pointsTransactions } from '../db/schema.js';
import { pointsChangeRefusal } from './points.logic.js';
import { pointsActorOf, pointsTargetOf } from './pointsAccess.service.js';
import fs from 'fs';
import path from 'path';
import { privateFolder, privateUpload } from './privateUploads.service.js';
import { nameOf } from './userNames.service.js';
import { isMoment } from './strengths.logic.js';
import { isSelfRequest } from './pointsRequests.logic.js';
import {
  mayOpenRequestFile,
  MAX_REQUEST_FILES, MAX_REQUEST_VIDEO_BYTES, REQUEST_FILE_TOO_BIG, REQUEST_FILE_TYPE_MESSAGE, REQUEST_FILES_TOO_MANY,
} from './pointsRequestFiles.logic.js';

// A points request's photos and videos (ADR 0054). Private — at a kindergarten they often show children — and served only
// through the signed-in file endpoints, to the people the file-access rule lets in.

export const POINTS_REQUEST_FILES_DIR = privateFolder('points-requests');

/** Accepts the request form as multipart, with up to MAX_REQUEST_FILES files under "files"; plain JSON passes through. */
export const pointsRequestFilesUpload = privateUpload({
  dir: POINTS_REQUEST_FILES_DIR,
  field: 'files',
  maxFiles: MAX_REQUEST_FILES,
  // Multer's cap is the larger (video) one; requestFileProblem checks each kind, the type list and the one video.
  maxBytes: MAX_REQUEST_VIDEO_BYTES,
  kinds: ['image', 'video', 'pdf'],
  typeMessage: REQUEST_FILE_TYPE_MESSAGE,
  tooBigMessage: REQUEST_FILE_TOO_BIG,
  tooManyMessage: REQUEST_FILES_TOO_MANY,
});

type FileRow = typeof pointsRequestFiles.$inferSelect;

/** What a list needs of a file: never its stored name, type, or who removed it. */
const listedColumns = {
  id: pointsRequestFiles.id, kind: pointsRequestFiles.kind, size: pointsRequestFiles.size, name: pointsRequestFiles.name,
  goneAt: pointsRequestFiles.goneAt, requestId: pointsRequestFiles.requestId, transactionId: pointsRequestFiles.transactionId,
};
type ListedFile = { id: string; kind: 'image' | 'video' | 'pdf'; size: number; name: string; goneAt: Date | null; requestId: string; transactionId: string | null };

/** The files these requests still own (not yet moved to a grant), in the order picked, by request. */
export async function requestOwnedFiles(requestIds: readonly string[]): Promise<Map<string, ListedFile[]>> {
  const byRequest = new Map<string, ListedFile[]>();
  if (!requestIds.length) return byRequest;
  const rows = await db.select(listedColumns).from(pointsRequestFiles)
    .where(and(inArray(pointsRequestFiles.requestId, [...requestIds]), isNull(pointsRequestFiles.transactionId)))
    .orderBy(asc(pointsRequestFiles.position));
  for (const r of rows) byRequest.set(r.requestId, [...(byRequest.get(r.requestId) ?? []), r]);
  return byRequest;
}

/** One file the request still owns, matched by its id (the stored name's stem) — never a path from the URL. */
export async function requestOwnedFile(requestId: string, fileId: string): Promise<FileRow | null> {
  const [row] = await db.select().from(pointsRequestFiles).where(and(
    eq(pointsRequestFiles.requestId, requestId), eq(pointsRequestFiles.id, fileId), isNull(pointsRequestFiles.transactionId)));
  return row ?? null;
}

type Viewer = { id: string; role: string; email: string; teacherId?: string | null };

/**
 * The file this viewer may open from a request that still owns it (BR-PTS-233; ADR 0054 F), or null — the route answers
 * 404 for every refusal alike. "May decide" is the grant rule on its colleague, as To approve's. Whether it is a request for
 * yourself comes from the request row (ADR 0055).
 */
export async function requestFileFor(viewer: Viewer, wholeSchool: boolean, requestId: string, fileId: string): Promise<FileRow | null> {
  const [request] = await db.select({
    status: pointsRequests.status, teacherId: pointsRequests.teacherId,
    requesterUserId: pointsRequests.requesterUserId, requesterTeacherId: pointsRequests.requesterTeacherId,
  }).from(pointsRequests).where(eq(pointsRequests.id, requestId));
  if (!request) return null;
  const file = await requestOwnedFile(requestId, fileId);
  if (!file) return null;
  const isReceiver = !!viewer.teacherId && request.teacherId === viewer.teacherId;
  const isRequester = request.requesterUserId === viewer.id || (!!viewer.teacherId && request.requesterTeacherId === viewer.teacherId);
  let mayDecide = false;
  if (!isReceiver && !isRequester && request.status === 'WAITING') {
    const [actor, target] = await Promise.all([pointsActorOf(viewer), pointsTargetOf(request.teacherId)]);
    mayDecide = !!target && pointsChangeRefusal(actor, target) === null;
  }
  return mayOpenRequestFile({
    gone: !!file.goneAt, status: request.status, self: isSelfRequest(request), isReceiver, isRequester, mayDecide, isWholeSchoolHr: wholeSchool,
  })
    ? file : null;
}

/** The files these grants own (moved there on approval), in the order picked, by grant. */
export async function grantOwnedFiles(transactionIds: readonly string[]): Promise<Map<string, ListedFile[]>> {
  const byGrant = new Map<string, ListedFile[]>();
  if (!transactionIds.length) return byGrant;
  const rows = await db.select(listedColumns).from(pointsRequestFiles)
    .where(inArray(pointsRequestFiles.transactionId, [...transactionIds])).orderBy(asc(pointsRequestFiles.position));
  for (const r of rows) byGrant.set(r.transactionId!, [...(byGrant.get(r.transactionId!) ?? []), r]);
  return byGrant;
}

/** A moment that opens, with the nomination it came from — the request's words, never the grant's own note (ADR 0080). */
export interface MomentGrant {
  id: string;
  date: string;
  rule: string;
  suggestedByName: string | null;
  /** The nominator's account id, to tell whether the reader wrote the words — never sent out. */
  suggestedByUserId: string | null;
  selfRequested: boolean;
  note: string;
  /** Sent after the form told the nominator the receiver will read it. */
  receiverSeesNote: boolean;
}

/**
 * One of the person's moments that opens (ADR 0080), or null: the grant exists, is theirs, is a moment (the list's own
 * test, isMoment), and an approved nomination made it — a direct grant doesn't open. The one look-up for the moment's
 * sheet and its files, so the two routes can't drift; ids reach the same readers through the points history, so "exists
 * and is theirs" isn't enough.
 */
export async function momentGrantOf(teacherId: string, momentId: string): Promise<MomentGrant | null> {
  const [row] = await db.select({
    id: pointsTransactions.id, kind: pointsTransactions.kind, coreValues: pointsTransactions.coreValues, date: pointsTransactions.date,
    rule: pointsTransactions.label, suggestedByName: pointsTransactions.suggestedByName, suggestedByUserId: pointsTransactions.suggestedByUserId,
    selfRequested: pointsTransactions.selfRequested, note: pointsRequests.note, receiverSeesNote: pointsRequests.receiverSeesNote,
  }).from(pointsTransactions)
    .innerJoin(pointsRequests, and(eq(pointsRequests.transactionId, pointsTransactions.id), eq(pointsRequests.status, 'APPROVED')))
    .where(and(eq(pointsTransactions.id, momentId), eq(pointsTransactions.teacherId, teacherId)))
    .limit(1);
  if (!row || !isMoment(row)) return null;
  return {
    id: row.id, date: row.date, rule: row.rule, suggestedByName: row.suggestedByName, suggestedByUserId: row.suggestedByUserId,
    selfRequested: row.selfRequested, note: row.note, receiverSeesNote: row.receiverSeesNote,
  };
}

/** The grants among these that an approved nomination made (ADR 0080): found by the request's transactionId. */
export async function nominatedGrants(transactionIds: readonly string[]): Promise<Set<string>> {
  if (!transactionIds.length) return new Set();
  const rows = await db.select({ transactionId: pointsRequests.transactionId }).from(pointsRequests)
    .where(and(inArray(pointsRequests.transactionId, [...transactionIds]), eq(pointsRequests.status, 'APPROVED')));
  return new Set(rows.map(r => r.transactionId!));
}

/**
 * A file a grant owns, for the person it was given to and those who may see their strengths — the route's
 * strengthsReader() is that gate (BR-PTS-241). Null unless the moment opens (momentGrantOf) and the file is still there.
 */
export async function grantFileFor(teacherId: string, transactionId: string, fileId: string): Promise<FileRow | null> {
  if (!(await momentGrantOf(teacherId, transactionId))) return null;
  const [file] = await db.select().from(pointsRequestFiles)
    .where(and(eq(pointsRequestFiles.transactionId, transactionId), eq(pointsRequestFiles.id, fileId), isNull(pointsRequestFiles.goneAt)));
  return file ?? null;
}

/**
 * HR takes a file down (BR-PTS-237): marked gone with who removed it (never sent to anyone), then off the disk. The route's
 * wholeSchoolHr() is the gate; the receiver of a request that still owns the file gets the same 404 as a missing one, so
 * they never learn of it. Already gone counts as done. False when there's no such file.
 */
export async function takeDownFile(viewer: Viewer, fileId: string, now = new Date()): Promise<boolean> {
  const [file] = await db.select({
    id: pointsRequestFiles.id, fileName: pointsRequestFiles.fileName, transactionId: pointsRequestFiles.transactionId,
    teacherId: pointsRequestFiles.teacherId, goneAt: pointsRequestFiles.goneAt,
  }).from(pointsRequestFiles).where(eq(pointsRequestFiles.id, fileId));
  if (!file) return false;
  if (!file.transactionId && !!viewer.teacherId && file.teacherId === viewer.teacherId) return false;
  if (file.goneAt) return true;
  const [result] = await db.update(pointsRequestFiles)
    .set({ goneAt: now, removedByUserId: viewer.id, removedByName: (await nameOf(viewer.id, '')) || viewer.email })
    .where(and(eq(pointsRequestFiles.id, fileId), isNull(pointsRequestFiles.goneAt)));
  if (result.affectedRows === 1) {
    fs.rm(path.join(POINTS_REQUEST_FILES_DIR, file.fileName), { force: true }, err => {
      // The hourly sweep retries it.
      if (err) console.warn(`[points-request-files] Couldn't delete ${file.fileName}: ${err.message}`);
    });
  }
  return true;
}
