import { readPreferredDays } from './preferredDays.logic.js';
import { randomUUID } from 'crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { classrooms, placeholderTeachers, plannerTasks, scheduleBlocks, subjects, systemSettings } from '../../db/schema.js';
import { lunchPlanOf } from './lunchParts.logic.js';
import { DEFAULT_LUNCH_MINUTES, LUNCH_SETTING, blockProblems, deletedTaskIn, placementProblems, resubjectProblems, weekClash, type PlanBlock, type PlanContext } from './rules.logic.js';
import { autoPlan } from './autoPlan.logic.js';
import { readBranches } from '../branches.service.js';
import { NotPlannedError, plannerStaff } from './plannerStaff.service.js';
import { notPlannedPeople, peopleOf, type NotPlannedResult } from './plannerStaff.logic.js';

// Operations Planner — the rules applied to real data: who's who (teachers,
// classes, subjects) and the week's blocks across every branch, loaded once
// per request. The rules themselves are in rules.logic.ts.

/** A JSON id list column as an array (bad or missing = none). */
export const idList = (v: unknown): string[] => {
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return []; } }
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
};
const nums = (v: unknown): number[] => {
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return []; } }
  return Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : [];
};
const lessons = (v: unknown): Record<string, number> => {
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return {}; } }
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, number>) : {};
};

/** Teachers, classes and subjects as the rules see them. */
/** A task's time windows from the database. */
const windowsOf = (v: unknown): { start: number; end: number }[] => {
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return []; } }
  return Array.isArray(v) ? v.filter((w): w is { start: number; end: number } => typeof w?.start === 'number' && typeof w?.end === 'number' && w.end > w.start) : [];
};

/** The default lunch break (minutes) from Settings — 60 when not set. */
export async function defaultLunchMinutes(): Promise<number> {
  const [row] = await db.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, LUNCH_SETTING));
  let v: unknown = row?.value;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { /* keep */ } }
  const n = Number(v);
  return row && Number.isFinite(n) && n >= 0 ? n : DEFAULT_LUNCH_MINUTES;
}

export async function planContext(): Promise<PlanContext> {
  const [staff, c, s, lunch, k] = await Promise.all([
    plannerStaff(),
    db.select().from(classrooms).where(eq(classrooms.isActive, true)),
    db.select().from(subjects),
    defaultLunchMinutes(),
    db.select().from(plannerTasks),
  ]);
  const [stand, branchList] = await Promise.all([db.select().from(placeholderTeachers), readBranches()]);
  // Each teacher's lunch: the length (theirs, else the default) and how it's split (ADR 0053).
  const lunchOf = (r: { lunchBreakMinutes: number | null; lunchParts: number | null }) => {
    const lunchMinutes = r.lunchBreakMinutes ?? lunch;
    const plan = lunchPlanOf({ lunchMinutes, lunchParts: r.lunchParts });
    return { lunchMinutes, lunchParts: plan.parts, lunchPartMinutes: plan.partMinutes };
  };
  return {
    lunchTaskId: k.find(r => r.isLunch)?.id ?? null,
    notPlanned: staff.notPlanned,
    branches: new Map(branchList.filter(b => b.id).map(b => [b.id!, { name: b.name, openDays: Array.isArray(b.openDays) ? b.openDays : [], openMinute: b.openMinute ?? null, closeMinute: b.closeMinute ?? null }])),
    teachers: new Map([...stand.map(r => [r.id, {
      id: r.id, name: r.name, branchIds: idList(r.branchIds), allowedSubjectIds: idList(r.allowedSubjectIds), allowedClassroomIds: idList(r.allowedClassroomIds),
      workStartMinute: r.workStartMinute, workEndMinute: r.workEndMinute, workDays: nums(r.workDays), ...lunchOf(r), placeholder: true,
    }] as const), ...staff.planned.map(r => [r.id, {
      id: r.id, name: r.name, branchIds: idList(r.branchIds), allowedSubjectIds: idList(r.allowedSubjectIds), allowedClassroomIds: idList(r.allowedClassroomIds),
      workStartMinute: r.workStartMinute, workEndMinute: r.workEndMinute, workDays: nums(r.workDays),
      ...lunchOf(r),
    }] as const)]),
    classes: new Map(c.map(r => [r.id, { id: r.id, name: r.name, branchId: r.branchId, startMinute: r.startMinute, endMinute: r.endMinute, daysOfWeek: nums(r.daysOfWeek) }])),
    subjects: new Map(s.map(r => [r.id, { id: r.id, name: r.name, branchId: r.branchId, defaultDuration: r.defaultDuration, classLessons: lessons(r.classLessons), maxPerDay: r.maxPerDay, classPreferredDays: readPreferredDays(r.classPreferredDays), allowedStartMinute: r.allowedStartMinute, allowedEndMinute: r.allowedEndMinute }])),
    tasks: new Map(k.map(r => [r.id, { id: r.id, name: r.name, defaultDuration: r.defaultDuration, timesPerWeek: r.timesPerWeek, days: nums(r.daysOfWeek), requiredForAll: !!r.requiredForAll, usesWorkTime: !!r.usesWorkTime, autoPlanned: !!r.autoPlanned, timesPerDay: r.timesPerDay, windows: windowsOf(r.timeWindows), maxAtOnce: r.maxAtOnce, isLunch: !!r.isLunch }])),
  };
}

type BlockRow = typeof scheduleBlocks.$inferSelect;
export const toPlanBlock = (r: BlockRow): PlanBlock => ({
  id: r.id, branchId: r.branchId, dayOfWeek: r.dayOfWeek, startMinute: r.startMinute, durationMinutes: r.durationMinutes,
  teacherId: r.teacherId, assignedTeacherIds: idList(r.assignedTeacherIds), subjectId: r.subjectId, taskId: r.taskId, classroomId: r.classroomId,
});

/** Every block of the week — all branches (a teacher's time is shared between them). */
export async function weekBlocks(weekDate: Date): Promise<PlanBlock[]> {
  return (await db.select().from(scheduleBlocks).where(eq(scheduleBlocks.weekDate, weekDate))).map(toPlanBlock);
}

/**
 * The rules for a block as it would be ([] = fine; `sameBranchToo: false` lets a drag-swap pass through a brief clash in
 * this branch). `placing` (the default): it's being placed or moved, so the placing rules apply too; false for an edit
 * that keeps its day, time, length, people and task (ADR 0053) — then `subjectChanged` (a subject dropped on it) still
 * checks the new subject's allowed time (ADR 0058).
 */
export async function checkBlock(block: PlanBlock, weekDate: Date, opts: { sameBranchToo?: boolean; placing?: boolean; subjectChanged?: boolean } = {}): Promise<string[]> {
  const [ctx, others] = await Promise.all([planContext(), weekBlocks(weekDate)]);
  return rulesFor(opts.placing !== false, !!opts.subjectChanged)(block, others, ctx, opts);
}

/** Which rule set an edit answers to: a placement, a new subject on a block that stays put, or neither (notes, the lock, undo). */
const rulesFor = (placing: boolean, subjectChanged: boolean) => (placing ? placementProblems : subjectChanged ? resubjectProblems : blockProblems);

/** Whether an edit places the block anew — a change to when it is, how long, who, or which task (ADR 0053). */
export function movesBlock(before: PlanBlock, after: PlanBlock): boolean {
  const people = (b: PlanBlock) => [...(b.assignedTeacherIds ?? [])].sort().join(',');
  return before.dayOfWeek !== after.dayOfWeek || before.startMinute !== after.startMinute || before.durationMinutes !== after.durationMinutes
    || (before.teacherId ?? null) !== (after.teacherId ?? null) || people(before) !== people(after) || (before.taskId ?? null) !== (after.taskId ?? null);
}

export interface BlockData {
  dayOfWeek: number; startMinute: number; durationMinutes: number;
  teacherId: string | null; subjectId: string | null; taskId: string | null; classroomId: string | null;
  assignedTeacherIds?: string[] | null; notes: string | null;
  /** Auto-plan keeps a locked block as it is. */
  isLocked?: boolean;
}

/**
 * Put this branch's week back to exactly `blocks` (undo / redo, load a saved
 * timetable, clear all) — one step, all or nothing. Other branches are untouched.
 */
export class WeekClashError extends Error {}

/**
 * `keepNotPlanned`: opening a saved timetable keeps the blocks of people who aren't planned any more — marked, and Publish
 * waits until they're moved (BR-PLAN-63; ADR 0039). Every other whole-week write refuses them (NotPlannedError).
 */
export async function replaceBranchWeek(weekDate: Date, branchId: string, blocks: BlockData[], opts: { keepNotPlanned?: boolean } = {}): Promise<{ count: number; notPlanned: NotPlannedResult | null }> {
  let notPlanned: NotPlannedResult | null = null;
  // Never write a double-booking, however the week got here (undo, redo, an old saved timetable).
  if (blocks.length) {
    const [ctx, every] = await Promise.all([planContext(), weekBlocks(weekDate)]);
    notPlanned = notPlannedPeople(blocks.map(peopleOf), id => ctx.notPlanned?.get(id));
    if (notPlanned && !opts.keepNotPlanned) throw new NotPlannedError(notPlanned);
    const week: PlanBlock[] = blocks.map(b => ({ branchId, dayOfWeek: b.dayOfWeek, startMinute: b.startMinute, durationMinutes: b.durationMinutes, teacherId: b.teacherId, assignedTeacherIds: b.assignedTeacherIds ?? [], subjectId: b.subjectId, taskId: b.taskId, classroomId: b.classroomId }));
    const clash = deletedTaskIn(week, ctx) ?? weekClash(week, every.filter(o => o.branchId !== branchId), ctx);
    if (clash) throw new WeekClashError(clash);
  }
  const now = new Date();
  await db.transaction(async tx => {
    await tx.delete(scheduleBlocks).where(and(eq(scheduleBlocks.weekDate, weekDate), eq(scheduleBlocks.branchId, branchId)));
    if (blocks.length) {
      await tx.insert(scheduleBlocks).values(blocks.map(b => ({
        id: randomUUID(), weekDate, branchId, dayOfWeek: b.dayOfWeek, startMinute: b.startMinute, durationMinutes: b.durationMinutes,
        teacherId: b.teacherId, subjectId: b.subjectId, taskId: b.taskId, classroomId: b.classroomId,
        assignedTeacherIds: (b.assignedTeacherIds?.length ? b.assignedTeacherIds : null) as never, notes: b.notes, isLocked: b.isLocked ?? false, createdAt: now, updatedAt: now,
      })));
    }
  });
  return { count: blocks.length, notPlanned };
}

/**
 * Swap two blocks (day, time, class) in one step — checking the END result
 * against every rule, so a swap can never leave someone double-booked. Null
 * when done; otherwise the reason it can't.
 */
export async function swapBlocks(aId: string, bId: string): Promise<string | null> {
  const [rowA] = await db.select().from(scheduleBlocks).where(eq(scheduleBlocks.id, aId));
  const [rowB] = await db.select().from(scheduleBlocks).where(eq(scheduleBlocks.id, bId));
  if (!rowA || !rowB) return 'That block isn’t there any more.';
  const a = toPlanBlock(rowA);
  const b = toPlanBlock(rowB);
  const nextA: PlanBlock = { ...a, dayOfWeek: b.dayOfWeek, startMinute: b.startMinute, classroomId: b.classroomId };
  const nextB: PlanBlock = { ...b, dayOfWeek: a.dayOfWeek, startMinute: a.startMinute, classroomId: a.classroomId };
  const [ctx, every] = await Promise.all([planContext(), weekBlocks(rowA.weekDate)]);
  const others = every.filter(o => o.id !== aId && o.id !== bId);
  const problem = placementProblems(nextA, [...others, nextB], ctx)[0] ?? placementProblems(nextB, [...others, nextA], ctx)[0];
  if (problem) return problem;
  const now = new Date();
  await db.transaction(async tx => {
    await tx.update(scheduleBlocks).set({ dayOfWeek: nextA.dayOfWeek, startMinute: nextA.startMinute, classroomId: nextA.classroomId, updatedAt: now }).where(eq(scheduleBlocks.id, aId));
    await tx.update(scheduleBlocks).set({ dayOfWeek: nextB.dayOfWeek, startMinute: nextB.startMinute, classroomId: nextB.classroomId, updatedAt: now }).where(eq(scheduleBlocks.id, bId));
  });
  return null;
}

export interface BlockChanges { deletes: string[]; updates: { id: string; data: BlockData }[]; creates: BlockData[] }

/**
 * Apply a few changes to one branch's week in one step — what undo / redo of a
 * single change needs (only the blocks that change are touched). The END result
 * is checked against every rule, so e.g. undoing a swap never trips over its own
 * half-way state. Returns the new blocks' ids (in order), or the reason it can't.
 * `restore` (undo / redo): it puts back a week that existed, so its blocks count as saved — the placing rules don't
 * apply (ADR 0053, 0058). Otherwise (a bulk action) a block placed or moved obeys them; one whose place stays doesn't,
 * but a new subject on it still meets that subject's allowed time.
 */
export async function applyBlockChanges(weekDate: Date, branchId: string, c: BlockChanges, opts: { restore?: boolean } = {}): Promise<{ createdIds: string[] } | { problem: string }> {
  const [ctx, every] = await Promise.all([planContext(), weekBlocks(weekDate)]);
  const mine = new Set(every.filter(b => b.branchId === branchId).map(b => b.id));
  if ([...c.deletes, ...c.updates.map(u => u.id)].some(id => !mine.has(id))) return { problem: 'That block isn’t there any more.' };
  const asPlan = (d: BlockData, id: string): PlanBlock => ({ id, branchId, dayOfWeek: d.dayOfWeek, startMinute: d.startMinute, durationMinutes: d.durationMinutes, teacherId: d.teacherId, assignedTeacherIds: d.assignedTeacherIds ?? [], subjectId: d.subjectId, taskId: d.taskId, classroomId: d.classroomId });
  const gone = new Set([...c.deletes, ...c.updates.map(u => u.id)]);
  const createdIds = c.creates.map(() => randomUUID());
  const touched = [...c.updates.map(u => asPlan(u.data, u.id)), ...c.creates.map((d, i) => asPlan(d, createdIds[i]))];
  const end = [...every.filter(b => !gone.has(b.id!)), ...touched];
  const before = new Map(every.map(b => [b.id, b]));
  for (const b of touched) {
    const was = before.get(b.id);
    const placing = !opts.restore && (!was || movesBlock(was, b));
    const subjectChanged = !opts.restore && !!was && (was.subjectId ?? null) !== (b.subjectId ?? null);
    const problem = rulesFor(placing, subjectChanged)(b, end.filter(o => o.id !== b.id), ctx)[0];
    if (problem) return { problem };
  }
  const now = new Date();
  const row = (d: BlockData) => ({ dayOfWeek: d.dayOfWeek, startMinute: d.startMinute, durationMinutes: d.durationMinutes, teacherId: d.teacherId, subjectId: d.subjectId, taskId: d.taskId, classroomId: d.classroomId, assignedTeacherIds: (d.assignedTeacherIds?.length ? d.assignedTeacherIds : null) as never, notes: d.notes, isLocked: d.isLocked ?? false, updatedAt: now });
  await db.transaction(async tx => {
    for (const id of c.deletes) await tx.delete(scheduleBlocks).where(eq(scheduleBlocks.id, id));
    for (const u of c.updates) await tx.update(scheduleBlocks).set(row(u.data)).where(eq(scheduleBlocks.id, u.id));
    if (c.creates.length) await tx.insert(scheduleBlocks).values(c.creates.map((d, i) => ({ ...row(d), id: createdIds[i], weekDate, branchId, createdAt: now })));
  });
  return { createdIds };
}

/** Auto-plan this branch's missing lessons and add them. Returns how many were added and what couldn't be planned. */
/**
 * Auto-plan this branch's week again: its unlocked lessons are re-planned from
 * scratch (so are the tasks Auto-plan plans) around what stays — locked blocks, "by hand only" tasks and
 * other branches' bookings. A locked lesson missing its subject or teacher has
 * just that filled in. One step: removed, completed and added together.
 */
export async function runAutoPlan(weekDate: Date, branchId: string) {
  const [ctx, rows] = await Promise.all([planContext(), db.select().from(scheduleBlocks).where(eq(scheduleBlocks.weekDate, weekDate))]);
  // Re-planned: unlocked lessons, and unlocked blocks of tasks Auto-plan plans. Kept: locked blocks, "by hand only" tasks, other branches.
  const replanned = new Set(rows.filter(r => r.branchId === branchId && !r.isLocked && (!r.taskId || ctx.tasks?.get(r.taskId)?.autoPlanned)).map(r => r.id));
  const kept = rows.filter(r => !replanned.has(r.id)).map(toPlanBlock);
  // A fresh seed each run — pressing Auto-plan again gives a different (equally valid) week.
  // Each new block gets its id now, so the preferred-days report can point at it (ADR 0048).
  const { placed, unplaced, load, completed, missedPreferences, lunchUnplaced } = autoPlan(branchId, kept, ctx, { seed: Math.floor(Math.random() * 2 ** 32), newId: randomUUID });
  const now = new Date();
  await db.transaction(async tx => {
    if (replanned.size) await tx.delete(scheduleBlocks).where(inArray(scheduleBlocks.id, [...replanned]));
    // Locked lessons that were missing a subject / teacher: only that part filled in.
    for (const c of completed) await tx.update(scheduleBlocks).set({ subjectId: c.subjectId, teacherId: c.teacherId, durationMinutes: c.durationMinutes, updatedAt: now }).where(eq(scheduleBlocks.id, c.id));
    if (placed.length) {
      await tx.insert(scheduleBlocks).values(placed.map(b => ({
        id: b.id ?? randomUUID(), weekDate, branchId, dayOfWeek: b.dayOfWeek, startMinute: b.startMinute, durationMinutes: b.durationMinutes,
        teacherId: b.teacherId, subjectId: b.subjectId, taskId: b.taskId, classroomId: b.classroomId, assignedTeacherIds: null as never, // keep the task (a lunch break is a task, not an empty lesson)
        notes: null, createdAt: now, updatedAt: now,
      })));
    }
  });
  // `added` counts lessons and tasks together, for older pages; `lessons` / `tasks` say which (ADR 0048).
  const tasks = placed.filter(b => b.taskId).length;
  return { added: placed.length, lessons: placed.length - tasks, tasks, completed: completed.length, unplaced, load, missedPreferences, lunchUnplaced };
}
