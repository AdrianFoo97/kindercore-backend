import { and, asc, eq, inArray, isNull, lte } from 'drizzle-orm';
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

/** Who did it (BR-PLAN-59): the signed-in person, and their name as it is now — kept as it was. */
export interface ActionBy { userId: string; name: string }
export type LastActionKind = 'PUBLISHED' | 'SCHEDULED' | 'UNPUBLISHED' | 'UNSCHEDULED';

const lastAction = (kind: LastActionKind, by: ActionBy, now: Date) =>
  ({ lastActionKind: kind, lastActionByUserId: by.userId, lastActionByName: by.name, lastActionAt: now });

/** What a screen shows of the last action — never the user id. Null for one published before this was recorded. */
export function lastActionOf(r: { lastActionKind: string | null; lastActionByName: string | null; lastActionAt: Date | null }) {
  return r.lastActionKind && r.lastActionByName && r.lastActionAt
    ? { kind: r.lastActionKind as LastActionKind, byName: r.lastActionByName, at: r.lastActionAt }
    : null;
}

/**
 * Make `id` the branch's published timetable; the one before becomes past. Leaves the last action alone: one going live
 * by itself on its date keeps "scheduled by", and the one becoming past keeps who published it (BR-PLAN-59).
 */
async function makePublished(tx: Tx, id: string, branchId: string | null, at: Date) {
  const sameBranch = branchId ? eq(savedTimetables.branchId, branchId) : isNull(savedTimetables.branchId);
  await tx.update(savedTimetables).set({ status: 'past' }).where(and(sameBranch, eq(savedTimetables.status, 'published')));
  await tx.update(savedTimetables).set({ status: 'published', publishedAt: at, publishAt: null }).where(eq(savedTimetables.id, id));
}

/** Publish now, or schedule for `at` (a future moment), recording who did it. Null when the timetable isn't there. */
export async function publishTimetable(id: string, at: Date | null, by: ActionBy, now: Date = new Date()): Promise<{ status: TimetableStatus; publishAt: Date | null } | null> {
  const [t] = await db.select({ id: savedTimetables.id, branchId: savedTimetables.branchId }).from(savedTimetables).where(eq(savedTimetables.id, id));
  if (!t) return null;
  if (at && at > now) {
    await db.update(savedTimetables).set({ status: 'scheduled', publishAt: at, ...lastAction('SCHEDULED', by, now) }).where(eq(savedTimetables.id, id));
    return { status: 'scheduled', publishAt: at };
  }
  await db.transaction(async tx => {
    await makePublished(tx, t.id, t.branchId, now);
    await tx.update(savedTimetables).set(lastAction('PUBLISHED', by, now)).where(eq(savedTimetables.id, t.id));
  });
  await notifyTimetablePublished(t.branchId);
  return { status: 'published', publishAt: null };
}

/** Back to a draft: unpublish (the branch then has none) or cancel a schedule, recording who did it. False when it isn't there. */
export async function unpublishTimetable(id: string, by: ActionBy, now: Date = new Date()): Promise<boolean> {
  // Each step changes it only from the status it names, so a double-click, a second tab or the hourly go-live in
  // between never records the wrong action — and one already a draft is left as it is (nothing recorded).
  const toDraft = (kind: LastActionKind, from: TimetableStatus[]) =>
    db.update(savedTimetables).set({ status: 'draft', publishedAt: null, publishAt: null, ...lastAction(kind, by, now) })
      .where(and(eq(savedTimetables.id, id), inArray(savedTimetables.status, from)));
  if (affected(await toDraft('UNSCHEDULED', ['scheduled']))) return true;
  if (affected(await toDraft('UNPUBLISHED', ['published', 'past']))) return true;
  const [t] = await db.select({ id: savedTimetables.id }).from(savedTimetables).where(eq(savedTimetables.id, id));
  return !!t;
}

const affected = (r: unknown) => !!(r as [{ affectedRows: number }])[0]?.affectedRows;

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
