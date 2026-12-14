import { randomUUID } from 'crypto';
import { and, eq, inArray, notInArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import { retryOnDeadlock } from '../db/deadlockRetry.js';
import { personalTasks, teachers } from '../db/schema.js';
import { managerChainOf } from './appraisalScoring.service.js';
import * as L from './personalTasks.logic.js';
import { parseDays } from './planner/staffTimetable.service.js';
import { hasLeft } from './staffAccess.service.js';

// Personal tasks on the staff timetable (personal-tasks.md, ADR 0033): reading, writing and keeping. The rules are in
// personalTasks.logic; this file only loads and stores. Never read by the planner.

const affected = (r: unknown) => (r as [{ affectedRows?: number }])[0]?.affectedRows ?? 0;

const FIELDS = {
  id: personalTasks.id, title: personalTasks.title, dayOfWeek: personalTasks.dayOfWeek,
  startMinute: personalTasks.startMinute, durationMinutes: personalTasks.durationMinutes,
};

/**
 * The person's tasks, and whether anyone still here above them in the reporting line can see them (the form's
 * who-can-see line, BR-PTASK-22). Null when there's no such staff member.
 */
export async function personalTasksOf(teacherId: string, now = new Date()): Promise<{ managersCanSee: boolean; tasks: L.PersonalTask[] } | null> {
  const people = await db.select({ id: teachers.id, reportsTo: teachers.reportsToTeacherId, resignedAt: teachers.resignedAt }).from(teachers);
  const person = people.find(p => p.id === teacherId);
  if (!person) return null;
  // Only people still here can see: a manager who has left, or a reports-to that's gone, doesn't count.
  const here = new Set(people.filter(p => !hasLeft(p.resignedAt, now)).map(p => p.id));
  const managersCanSee = managerChainOf(teacherId, new Map(people.map(p => [p.id, p.reportsTo ?? null]))).some(id => here.has(id));
  // Someone who has left keeps nothing here; the clean-up job deletes the rows (BR-PTASK-18).
  if (hasLeft(person.resignedAt, now)) return { managersCanSee, tasks: [] };
  const tasks = await db.select(FIELDS).from(personalTasks).where(eq(personalTasks.teacherId, teacherId));
  tasks.sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startMinute - b.startMinute);
  return { managersCanSee, tasks };
}

export type WriteResult = { status: 'ok' } | { status: 400 | 404 | 409; message: string };

const NOT_FOUND: WriteResult = { status: 404, message: 'That task isn’t there any more. Refresh and try again.' };

/** The person's working hours from their staff record — the limits a task must fit in (BR-PTASK-11). */
async function workHoursOf(teacherId: string): Promise<L.WorkHours> {
  const [t] = await db.select({ start: teachers.workStartMinute, end: teachers.workEndMinute, days: teachers.workDays })
    .from(teachers).where(eq(teachers.id, teacherId));
  return { startMinute: t?.start ?? null, endMinute: t?.end ?? null, days: parseDays(t?.days) };
}

/**
 * Add (taskId null) or change a task. The person's rows are locked while the day's limit is checked, so two saves at once
 * can't both pass it.
 */
async function saveTask(teacherId: string, taskId: string | null, fields: L.TaskFields, now: Date): Promise<WriteResult> {
  const problem = L.fieldsProblem(fields, await workHoursOf(teacherId));
  if (problem) return { status: 400, message: problem };
  const row = { ...fields, title: fields.title.trim() };
  return retryOnDeadlock(() => db.transaction(async (tx): Promise<WriteResult> => {
    const mine = await tx.select({ id: personalTasks.id, dayOfWeek: personalTasks.dayOfWeek }).from(personalTasks)
      .where(eq(personalTasks.teacherId, teacherId)).for('update');
    if (taskId && !mine.some(t => t.id === taskId)) return NOT_FOUND;
    if (L.overDayLimit(mine.filter(t => t.id !== taskId), fields.dayOfWeek)) return { status: 409, message: L.overLimitText(fields.dayOfWeek) };
    if (taskId) {
      await tx.update(personalTasks).set({ ...row, updatedAt: now }).where(and(eq(personalTasks.id, taskId), eq(personalTasks.teacherId, teacherId)));
    } else {
      await tx.insert(personalTasks).values({ ...row, id: randomUUID(), teacherId, createdAt: now, updatedAt: now });
    }
    return { status: 'ok' };
  }));
}

/** A new task (UC-PTASK-1). */
export const addPersonalTask = (teacherId: string, fields: L.TaskFields, now = new Date()) => saveTask(teacherId, null, fields, now);

/** Change a task (UC-PTASK-3). Another person's task is "not there" (404). */
export const changePersonalTask = (teacherId: string, taskId: string, fields: L.TaskFields, now = new Date()) =>
  saveTask(teacherId, taskId, fields, now);

/** Delete a task (UC-PTASK-4). Another person's task is "not there" (404). */
export async function deletePersonalTask(teacherId: string, taskId: string): Promise<WriteResult> {
  const r = await db.delete(personalTasks).where(and(eq(personalTasks.id, taskId), eq(personalTasks.teacherId, teacherId)));
  return affected(r) ? { status: 'ok' } : NOT_FOUND;
}

/**
 * The clean-up (BR-PTASK-18): every task of someone who has left or whose staff record is gone. "Left" depends on the
 * date (a leaving day can be set ahead), so this runs on a timer rather than when someone is marked as left.
 */
export async function purgePersonalTasks(now = new Date()): Promise<number> {
  const people = await db.select({ id: teachers.id, resignedAt: teachers.resignedAt }).from(teachers);
  const current = people.filter(p => !hasLeft(p.resignedAt, now)).map(p => p.id);
  // Found with a plain read, then deleted by id: a DELETE with this WHERE would scan and lock every row, and could
  // deadlock with someone saving. With no current staff at all, everything goes (notInArray of an empty list is true).
  const rows = await db.select({ id: personalTasks.id }).from(personalTasks).where(notInArray(personalTasks.teacherId, current));
  if (!rows.length) return 0;
  return affected(await db.delete(personalTasks).where(inArray(personalTasks.id, rows.map(x => x.id))));
}
