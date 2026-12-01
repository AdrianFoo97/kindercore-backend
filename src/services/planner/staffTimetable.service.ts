import { and, eq, isNotNull } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { classrooms, plannerTaskCategories, plannerTasks, savedTimetables, subjects, teachers, users } from '../../db/schema.js';
import { FALLBACK_TASK_COLOR } from './taskCategories.service.js';
import { readBranches } from '../branches.service.js';
import { teamOf } from '../appraisalScoring.service.js';
import { notifyPeople } from '../notifications.service.js';
import { timetablePublishedMessage } from '../notifications.logic.js';
import { blocksFromJson, classTimetable, classesInTimetables, myTimetable, type Lookups, type PublishedTimetable } from './staffTimetable.logic.js';

// Staff app → the published timetable (see staffTimetable.logic.ts), plus the
// people someone may look at: themselves and everyone below them in the
// reporting line (their team) — set by HR, never by job title.

const parseList = (v: unknown): string[] => {
  let x = v;
  if (typeof x === 'string') { try { x = JSON.parse(x); } catch { return []; } }
  return Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : [];
};

const parseDays = (v: unknown): number[] => {
  let x = v;
  if (typeof x === 'string') { try { x = JSON.parse(x); } catch { return []; } }
  return Array.isArray(x) ? x.filter((d): d is number => Number.isInteger(d)) : [];
};

/** Working hours for the staff app's day grid (time outside is greyed). Days empty = every day; times null = not set. */
const workHours = (startMinute: number | null, endMinute: number | null, days: unknown) => ({ startMinute, endMinute, days: parseDays(days) });

/** Every branch's published timetable. */
export async function publishedTimetables(): Promise<PublishedTimetable[]> {
  const [rows, branches] = await Promise.all([
    db.select().from(savedTimetables).where(eq(savedTimetables.status, 'published')),
    readBranches(),
  ]);
  const byId = new Map(branches.filter(b => b.id).map(b => [b.id!, b]));
  return rows.map(r => {
    const branch = r.branchId ? byId.get(r.branchId) : undefined;
    return {
      branchId: r.branchId ?? '', branchName: branch?.name || 'School',
      name: r.name, publishedAt: r.publishedAt ?? null, blocks: blocksFromJson(r.blocks),
      hours: { openMinute: branch?.openMinute ?? null, closeMinute: branch?.closeMinute ?? null },
    };
  });
}

async function lookups(): Promise<Lookups> {
  const [s, c, k, t] = await Promise.all([
    db.select({ id: subjects.id, name: subjects.name, color: subjects.color }).from(subjects),
    db.select({ id: classrooms.id, name: classrooms.name }).from(classrooms),
    db.select({ id: plannerTasks.id, name: plannerTasks.name, color: plannerTaskCategories.color, icon: plannerTasks.icon }).from(plannerTasks)
      .leftJoin(plannerTaskCategories, eq(plannerTasks.categoryId, plannerTaskCategories.id)), // colour = its category's (BR-TCAT-5)
    db.select({ id: teachers.id, name: teachers.name }).from(teachers),
  ]);
  return {
    subjects: new Map(s.map(r => [r.id, { name: r.name, color: r.color }])),
    classes: new Map(c.map(r => [r.id, { name: r.name }])),
    tasks: new Map(k.map(r => [r.id, { name: r.name, color: r.color ?? FALLBACK_TASK_COLOR, icon: r.icon ?? null }])),
    staff: new Map(t.map(r => [r.id, { name: r.name }])),
  };
}

/** One person's own published timetable (every branch) — nobody else's blocks. */
export async function timetableOf(teacherId: string) {
  const [published, l, [person]] = await Promise.all([
    publishedTimetables(), lookups(),
    db.select({ name: teachers.name, branchIds: teachers.branchIds, workStartMinute: teachers.workStartMinute, workEndMinute: teachers.workEndMinute, workDays: teachers.workDays })
      .from(teachers).where(eq(teachers.id, teacherId)),
  ]);
  if (!person) return null;
  const theirs = published.filter(t => parseList(person.branchIds).includes(t.branchId));
  return {
    teacherName: person.name,
    workHours: workHours(person.workStartMinute, person.workEndMinute, person.workDays),
    blocks: myTimetable(teacherId, published, l),
    /** The branches they work at and whether each has a published timetable yet. */
    branches: theirs.map(t => ({ name: t.branchName, timetable: t.name, publishedAt: t.publishedAt, ...t.hours })),
  };
}

/** The people below this person in the reporting line, by name (current staff only). */
export async function teamMembersOf(teacherId: string): Promise<{ id: string; name: string }[]> {
  const rows = await db.select({ id: teachers.id, name: teachers.name, reportsTo: teachers.reportsToTeacherId, isActive: teachers.isActive }).from(teachers);
  const team = teamOf(teacherId, new Map(rows.map(r => [r.id, r.reportsTo ?? null])));
  return rows.filter(r => team.has(r.id) && r.isActive).map(r => ({ id: r.id, name: r.name })).sort((a, b) => a.name.localeCompare(b.name));
}

/** Classes that have a published timetable — for the "By class" picker. */
export async function timetableClasses() {
  const [published, l] = await Promise.all([publishedTimetables(), lookups()]);
  return classesInTimetables(published, l);
}

/** One class's published timetable. Null when the class isn't in one. */
export async function timetableOfClass(classId: string) {
  const [published, l] = await Promise.all([publishedTimetables(), lookups()]);
  const cls = classesInTimetables(published, l).find(c => c.id === classId);
  if (!cls) return null;
  // The class's own branch's opening hours (not whichever timetable happens to mention it first).
  const [[room], branches] = await Promise.all([
    db.select({ startMinute: classrooms.startMinute, endMinute: classrooms.endMinute, daysOfWeek: classrooms.daysOfWeek, branchId: classrooms.branchId }).from(classrooms).where(eq(classrooms.id, classId)),
    readBranches(),
  ]);
  const branch = room?.branchId ? branches.find(b => b.id === room.branchId) : undefined;
  const hours = { openMinute: branch?.openMinute ?? null, closeMinute: branch?.closeMinute ?? null };
  return {
    className: cls.name, branchName: cls.branchName, ...hours,
    workHours: workHours(room?.startMinute ?? null, room?.endMinute ?? null, room?.daysOfWeek),
    blocks: classTimetable(classId, published, l),
  };
}

/**
 * A branch's timetable went live (published now, or its scheduled day came):
 * tell the staff who work there (each can switch it off). Never fails the publish.
 */
export async function notifyTimetablePublished(branchId: string | null) {
  try {
    if (!branchId) return;
    const branchName = (await readBranches()).find(b => b.id === branchId)?.name ?? 'Your branch';
    const staff = await db.select({ userId: users.id, teacherId: users.teacherId, branchIds: teachers.branchIds })
      .from(users).innerJoin(teachers, eq(teachers.id, users.teacherId))
      .where(and(eq(users.activated, true), isNotNull(users.teacherId), eq(teachers.isActive, true)));
    for (const p of staff) {
      if (!parseList(p.branchIds).includes(branchId)) continue;
      await notifyPeople(timetablePublishedMessage({ teacherId: p.teacherId!, branchName }), [p.userId]);
    }
  } catch (e) {
    console.warn('[timetable] Publish notification skipped:', e instanceof Error ? e.message : e);
  }
}
