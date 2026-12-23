import fs from 'fs';
import path from 'path';
import { and, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { pointsRequestFiles, pointsRequests, pointsTransactions, teachers } from '../db/schema.js';
import { isCurrentStaff, lastWorkingDayOf, malaysiaDate } from './staffAccess.service.js';
import { endedFilesCutoff, leaverFileDue, requestFileDue } from './pointsRequestFiles.logic.js';
import { POINTS_REQUEST_FILES_DIR } from './pointsRequestFiles.service.js';

// A points request's photos and videos, ended by state every hour (ADR 0054 "Clean-up: by state"). Withdraw, decline,
// close and removing a grant never touch files themselves: the access rules already refuse what must end at once, and this
// takes it off the disk. Each file found by a plain read is changed by id with its state checked again in the same
// statement, so an approval that commits in between keeps its files; the file comes off disk only when its row changed.

const ORPHAN_AFTER_MS = 24 * 3600_000;

function removeFromDisk(dir: string, fileName: string): void {
  fs.rm(path.join(dir, fileName), { force: true }, err => {
    // The orphan sweep (6) retries it next hour.
    if (err) console.warn(`[points-request-files] Couldn't delete ${fileName}: ${err.message}`);
  });
}

/** Marks a file gone and takes it off disk — only if `still` (its state, checked again) holds in the same statement. */
async function endFile(dir: string, row: { id: string; fileName: string }, still: ReturnType<typeof sql>, now: Date): Promise<boolean> {
  const [result] = await db.update(pointsRequestFiles).set({ goneAt: now })
    .where(and(eq(pointsRequestFiles.id, row.id), isNull(pointsRequestFiles.goneAt), still));
  if (result.affectedRows !== 1) return false;
  removeFromDisk(dir, row.fileName);
  return true;
}

/** Deletes a file's row (its owner is gone) and the file with it — only if `still` holds in the same statement. */
async function dropFile(dir: string, row: { id: string; fileName: string }, still: ReturnType<typeof sql>): Promise<boolean> {
  const [result] = await db.delete(pointsRequestFiles).where(and(eq(pointsRequestFiles.id, row.id), still));
  if (result.affectedRows !== 1) return false;
  removeFromDisk(dir, row.fileName);
  return true;
}

export interface FilesEnded { ended: number; dropped: number; orphans: number; keptBytes: number }

/** `dir` is the folder the sweep (6) reads — a test passes its own, never the app's. */
export async function endRequestFiles(now = new Date(), dir = POINTS_REQUEST_FILES_DIR): Promise<FilesEnded> {
  const today = malaysiaDate(now);
  const cutoff = endedFilesCutoff(today);
  let ended = 0;
  let dropped = 0;

  // 1, 2 and 5 — files a request still owns.
  const owned = await db.select({
    id: pointsRequestFiles.id, fileName: pointsRequestFiles.fileName, goneAt: pointsRequestFiles.goneAt,
    status: pointsRequests.status, endedAt: pointsRequests.endedAt, requestId: pointsRequests.id,
  }).from(pointsRequestFiles).leftJoin(pointsRequests, eq(pointsRequests.id, pointsRequestFiles.requestId))
    .where(isNull(pointsRequestFiles.transactionId));
  for (const f of owned) {
    if (!f.requestId) {
      // 5: the request was deleted (the 12-month purge).
      if (await dropFile(dir, f, sql`${pointsRequestFiles.transactionId} IS NULL AND NOT EXISTS (SELECT 1 FROM ${pointsRequests} WHERE ${pointsRequests.id} = ${pointsRequestFiles.requestId})`)) dropped++;
    } else if (!f.goneAt && requestFileDue({ status: f.status!, endedAt: f.endedAt }, today)) {
      if (await endFile(dir, f, sql`${pointsRequestFiles.transactionId} IS NULL AND EXISTS (SELECT 1 FROM ${pointsRequests} WHERE ${pointsRequests.id} = ${pointsRequestFiles.requestId}
        AND (${pointsRequests.status} = 'WITHDRAWN' OR (${pointsRequests.status} IN ('DECLINED', 'CLOSED') AND ${pointsRequests.endedAt} < ${cutoff})))`, now)) ended++;
    }
  }

  // 3 and 4 — files a grant owns.
  const granted = await db.select({
    id: pointsRequestFiles.id, fileName: pointsRequestFiles.fileName, goneAt: pointsRequestFiles.goneAt,
    teacherId: pointsRequestFiles.teacherId, grantId: pointsTransactions.id, leaverSeenAt: pointsRequestFiles.leaverSeenAt,
  }).from(pointsRequestFiles).leftJoin(pointsTransactions, eq(pointsTransactions.id, pointsRequestFiles.transactionId))
    .where(isNotNull(pointsRequestFiles.transactionId));
  const people = granted.length ? await db.select({ id: teachers.id, isActive: teachers.isActive, resignedAt: teachers.resignedAt })
    .from(teachers).where(inArray(teachers.id, [...new Set(granted.map(g => g.teacherId))])) : [];
  const personOf = new Map(people.map(p => [p.id, p]));
  for (const f of granted) {
    if (!f.grantId) {
      // 4: the grant was removed — the moment is gone already.
      if (await dropFile(dir, f, sql`${pointsRequestFiles.transactionId} IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ${pointsTransactions} WHERE ${pointsTransactions.id} = ${pointsRequestFiles.transactionId})`)) dropped++;
      continue;
    }
    if (f.goneAt) continue;
    const person = personOf.get(f.teacherId);
    const lastDay = person ? lastWorkingDayOf(person.resignedAt) : null;
    const left = !person || !isCurrentStaff(person, now);
    if (person && left && !lastDay && !f.leaverSeenAt) {
      // Switched off with no Last Working Day: from today, 30 days (BR-PTS-239).
      await db.update(pointsRequestFiles).set({ leaverSeenAt: now })
        .where(and(eq(pointsRequestFiles.id, f.id), isNull(pointsRequestFiles.leaverSeenAt)));
      continue;
    }
    if (!left && f.leaverSeenAt) {
      // Current again: the count starts over if they're switched off later.
      await db.update(pointsRequestFiles).set({ leaverSeenAt: null }).where(eq(pointsRequestFiles.id, f.id));
      continue;
    }
    // 3: the person has left, 30 days after their Last Working Day (or the day they were found switched off without
    // one); a record that's gone, at once.
    const from = lastDay ?? (f.leaverSeenAt ? malaysiaDate(f.leaverSeenAt) : null);
    const due = !person || (left && leaverFileDue(from, today));
    // Checked again in the statement: the grant is still there and they still count as left (HR may just have
    // cleared a mistaken Last Working Day).
    if (due && await endFile(dir, f, sql`${pointsRequestFiles.transactionId} IS NOT NULL
      AND EXISTS (SELECT 1 FROM ${pointsTransactions} WHERE ${pointsTransactions.id} = ${pointsRequestFiles.transactionId})
      AND NOT EXISTS (SELECT 1 FROM ${teachers} WHERE ${teachers.id} = ${pointsRequestFiles.teacherId}
        AND ${teachers.isActive} = 1 AND (${teachers.resignedAt} IS NULL OR ${teachers.resignedAt} >= ${now}))`, now)) ended++;
  }

  // 6 — files on disk with no row, or whose row is gone, more than a day old (a crashed send, a failed discard or rm).
  const live = new Set((await db.select({ fileName: pointsRequestFiles.fileName }).from(pointsRequestFiles)
    .where(isNull(pointsRequestFiles.goneAt))).map(r => r.fileName));
  let orphans = 0;
  for (const name of fs.readdirSync(dir)) {
    if (live.has(name)) continue;
    const full = path.join(dir, name);
    try {
      if (now.getTime() - fs.statSync(full).mtimeMs < ORPHAN_AFTER_MS) continue;
      fs.rmSync(full, { force: true });
      orphans++;
    } catch (e) {
      console.warn(`[points-request-files] Couldn't sweep ${name}:`, e instanceof Error ? e.message : e);
    }
  }

  // Growth shows in the server log (files on approved requests are kept forever).
  const [{ kept }] = await db.select({ kept: sql<number>`COALESCE(SUM(${pointsRequestFiles.size}), 0)` })
    .from(pointsRequestFiles).where(isNull(pointsRequestFiles.goneAt));
  return { ended, dropped, orphans, keptBytes: Number(kept) };
}
