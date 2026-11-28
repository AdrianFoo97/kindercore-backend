import { and, asc, eq, isNull, lte } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { savedTimetables } from '../../db/schema.js';
import { notifyTimetablePublished } from './staffTimetable.service.js';

// Operations Planner → publishing a timetable. Each branch has at most one
// PUBLISHED timetable (what staff follow). A timetable can be published now,
// or SCHEDULED for a date (e.g. next year's, from 1 Jan) — the current one
// stays live until then. When one is published, the one before becomes PAST
// (inactive, kept for reference). Scheduled ones go live by themselves: an
// hourly check, plus whenever the list is read.

export type TimetableStatus = 'draft' | 'scheduled' | 'published' | 'past';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Make `id` the branch's published timetable; the one before becomes past. */
async function makePublished(tx: Tx, id: string, branchId: string | null, at: Date) {
  const sameBranch = branchId ? eq(savedTimetables.branchId, branchId) : isNull(savedTimetables.branchId);
  await tx.update(savedTimetables).set({ status: 'past' }).where(and(sameBranch, eq(savedTimetables.status, 'published')));
  await tx.update(savedTimetables).set({ status: 'published', publishedAt: at, publishAt: null }).where(eq(savedTimetables.id, id));
}

/** Publish now, or schedule for `at` (a future moment). Null when the timetable isn't there. */
export async function publishTimetable(id: string, at: Date | null, now: Date = new Date()): Promise<{ status: TimetableStatus; publishAt: Date | null } | null> {
  const [t] = await db.select({ id: savedTimetables.id, branchId: savedTimetables.branchId }).from(savedTimetables).where(eq(savedTimetables.id, id));
  if (!t) return null;
  if (at && at > now) {
    await db.update(savedTimetables).set({ status: 'scheduled', publishAt: at }).where(eq(savedTimetables.id, id));
    return { status: 'scheduled', publishAt: at };
  }
  await db.transaction(tx => makePublished(tx, t.id, t.branchId, now));
  await notifyTimetablePublished(t.branchId);
  return { status: 'published', publishAt: null };
}

/** Back to a draft: unpublish (the branch then has none) or cancel a schedule. */
export async function unpublishTimetable(id: string): Promise<boolean> {
  const r = await db.update(savedTimetables).set({ status: 'draft', publishedAt: null, publishAt: null }).where(eq(savedTimetables.id, id));
  return !!(r as unknown as [{ affectedRows: number }])[0]?.affectedRows;
}

/** Publish every scheduled timetable whose day has come (earliest first, so the latest due one ends up live). */
export async function activateDueTimetables(now: Date = new Date()): Promise<number> {
  const due = await db.select({ id: savedTimetables.id, branchId: savedTimetables.branchId, publishAt: savedTimetables.publishAt })
    .from(savedTimetables).where(and(eq(savedTimetables.status, 'scheduled'), lte(savedTimetables.publishAt, now))).orderBy(asc(savedTimetables.publishAt));
  for (const t of due) {
    await db.transaction(tx => makePublished(tx, t.id, t.branchId, t.publishAt ?? now));
    await notifyTimetablePublished(t.branchId);
  }
  return due.length;
}
