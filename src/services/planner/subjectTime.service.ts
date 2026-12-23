import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { savedTimetables, scheduleBlocks, subjects } from '../../db/schema.js';
import { blocksOf } from './plannedWhere.logic.js';
import { WORKING_WEEK } from './plannedWhere.service.js';
import { outsideSubjectTime, type PlanBlock, type PlanSubject } from './rules.logic.js';

// A subject's allowed time (ADR 0058) — "before Save: how many fall outside" (BR-PLAN-121 (1)). Counts only: no names,
// no blocks. Drafts aren't counted; they're checked when opened (lessons outside are kept and marked).

type Lesson = Pick<PlanBlock, 'dayOfWeek' | 'startMinute' | 'durationMinutes' | 'subjectId' | 'taskId' | 'classroomId'>;

/** A saved timetable's stored blocks as lessons — anything that isn't one is skipped (only counted, never written back). */
const lessonsOf = (stored: unknown): Lesson[] => blocksOf(stored).filter((b): b is Lesson => {
  const x = b as Record<string, unknown> | null;
  return !!x && typeof x.dayOfWeek === 'number' && typeof x.startMinute === 'number' && typeof x.durationMinutes === 'number';
}).map(b => ({ dayOfWeek: b.dayOfWeek, startMinute: b.startMinute, durationMinutes: b.durationMinutes, subjectId: b.subjectId ?? null, taskId: b.taskId ?? null, classroomId: b.classroomId ?? null }));

export interface OutsideCount { count: number; workingCopy: number; published: number; scheduled: number }

/**
 * How many of this subject's lessons would fall outside `window` (null = any time → none): in the working copy, and in
 * the published and scheduled timetables of its branch. Null when the subject isn't there.
 */
export async function lessonsOutsideWindow(subjectId: string, window: { start: number; end: number } | null): Promise<OutsideCount | null> {
  const [row] = await db.select({ id: subjects.id, name: subjects.name, branchId: subjects.branchId }).from(subjects).where(eq(subjects.id, subjectId));
  if (!row) return null;
  const none = { count: 0, workingCopy: 0, published: 0, scheduled: 0 };
  if (!window) return none;
  const subject: PlanSubject = { id: row.id, name: row.name, branchId: row.branchId, defaultDuration: null, classLessons: {}, allowedStartMinute: window.start, allowedEndMinute: window.end };
  const ctx = { subjects: new Map([[row.id, subject]]), classes: new Map() };
  const count = (lessons: Lesson[]) => outsideSubjectTime(lessons.filter(b => b.subjectId === row.id), ctx).count;
  const [working, saved] = await Promise.all([
    db.select({ dayOfWeek: scheduleBlocks.dayOfWeek, startMinute: scheduleBlocks.startMinute, durationMinutes: scheduleBlocks.durationMinutes, subjectId: scheduleBlocks.subjectId, taskId: scheduleBlocks.taskId, classroomId: scheduleBlocks.classroomId })
      .from(scheduleBlocks).where(and(eq(scheduleBlocks.subjectId, row.id), eq(scheduleBlocks.weekDate, WORKING_WEEK))),
    row.branchId
      ? db.select({ status: savedTimetables.status, blocks: savedTimetables.blocks }).from(savedTimetables)
        .where(and(eq(savedTimetables.branchId, row.branchId), inArray(savedTimetables.status, ['published', 'scheduled'])))
      : Promise.resolve([]),
  ]);
  const inStatus = (status: string) => saved.filter(t => t.status === status).reduce((n, t) => n + count(lessonsOf(t.blocks)), 0);
  const out = { workingCopy: count(working), published: inStatus('published'), scheduled: inStatus('scheduled') };
  return { ...out, count: out.workingCopy + out.published + out.scheduled };
}
