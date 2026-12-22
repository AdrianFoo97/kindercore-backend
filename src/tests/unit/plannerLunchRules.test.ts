import { describe, it, expect } from 'vitest';
import {
  blockProblems, lunchFitProblems, lunchPartProblems, placementProblems, taskProblems,
  type PlanBlock, type PlanContext, type PlanTask, type PlanTeacher,
} from '../../services/planner/rules.logic.js';
import { autoPlan } from '../../services/planner/autoPlan.logic.js';
import { lunchPlanOf } from '../../services/planner/lunchParts.logic.js';

// Lunch in parts — the placement rules and Auto-plan (FB-126; ADR 0053; operations-planner.md BR-PLAN-104, 105;
// AC-PLAN-130, 141). Each teacher's lunch parts are blocks of the one lunch task, inside its times. Placing or moving a
// block obeys them (placementProblems); blocks already in the week never do (blockProblems), so a saved lunch block that
// no longer fits is only flagged.

const A = 'branch-a';
const B = 'branch-b';
const LUNCH = 'k-lunch';
const NOON = 12 * 60;
/** Mei works 8 AM to 5 PM at both branches, lunch planned as 2 × 30 min. */
const teacher = (id: string, over: Partial<PlanTeacher> = {}): PlanTeacher => ({
  id, name: id === 'mei' ? 'Mei' : id, branchIds: [A, B], allowedSubjectIds: [], allowedClassroomIds: [], workStartMinute: 480, workEndMinute: 1020, workDays: [],
  lunchMinutes: 60, lunchParts: 2, lunchPartMinutes: 30, ...over,
});
/** The lunch task: 12 PM to 2 PM, Monday to Thursday, never working time; its own length and counts are ignored. */
const lunchTask = (over: Partial<PlanTask> = {}): PlanTask => ({
  id: LUNCH, name: 'Lunch Break', defaultDuration: 30, timesPerWeek: null, days: [0, 1, 2, 3], requiredForAll: true, usesWorkTime: false, autoPlanned: true,
  timesPerDay: 1, windows: [{ start: NOON, end: 14 * 60 }], isLunch: true, ...over,
});
const tea: PlanTask = { id: 'k-tea', name: 'Tea break', defaultDuration: 30, timesPerWeek: null, days: [], requiredForAll: false, usesWorkTime: false, autoPlanned: false };
const ctxOf = (teachers: PlanTeacher[], over: Partial<PlanContext> = {}): PlanContext => ({
  teachers: new Map(teachers.map(t => [t.id, t])), classes: new Map(), subjects: new Map(),
  tasks: new Map([lunchTask(), tea].map(k => [k.id, k])), lunchTaskId: LUNCH, ...over,
});
const block = (over: Partial<PlanBlock>): PlanBlock => ({
  branchId: A, dayOfWeek: 0, startMinute: 480, durationMinutes: 60, teacherId: 'mei', assignedTeacherIds: [], subjectId: null, taskId: null, classroomId: null, ...over,
});
const lunchPart = (id: string, start: number, over: Partial<PlanBlock> = {}) => block({ id, taskId: LUNCH, startMinute: start, durationMinutes: 30, ...over });

describe('Lunch parts — a block of the lunch task', () => {
  const ctx = ctxOf([teacher('mei'), teacher('ali')]);

  it('refuses a lunch block of the wrong length, naming how the teacher’s lunch is planned', () => {
    expect(lunchPartProblems(lunchPart('x', NOON, { durationMinutes: 45 }), [], ctx)).toEqual(['Mei’s lunch is planned as 2 × 30 min.']);
    const one = ctxOf([teacher('mei', { lunchParts: 1, lunchPartMinutes: 60 })]);
    expect(lunchPartProblems(lunchPart('x', NOON), [], one)).toEqual(['Mei’s lunch is planned as one 60-min break.']);
    expect(lunchPartProblems(lunchPart('x', NOON), [], ctx)).toEqual([]);
  });

  it('refuses one more part than planned that day, counting parts at every branch — and allows the same part moved inside the window', () => {
    const placed = [lunchPart('p1', NOON, { branchId: B }), lunchPart('p2', 13 * 60, { branchId: B })];
    expect(lunchPartProblems(lunchPart('p3', 13 * 60 + 30), placed, ctx)).toEqual(['Mei already has all 2 lunch parts on Monday.']);
    expect(lunchPartProblems(lunchPart('p3', 13 * 60 + 30, { dayOfWeek: 1 }), placed, ctx)).toEqual([]);
    // Moving p2 by hand to 1:30 PM: it's the same block, so it isn't counted twice (AC-PLAN-130).
    expect(placementProblems(lunchPart('p2', 13 * 60 + 30, { branchId: B }), placed, ctx)).toEqual([]);
    const once = ctxOf([teacher('mei', { lunchParts: 1, lunchPartMinutes: 60 })]);
    expect(lunchPartProblems(lunchPart('x', 13 * 60, { durationMinutes: 60 }), [lunchPart('p', NOON, { durationMinutes: 60 })], once)).toEqual(['Mei already has lunch on Monday.']);
  });

  it('keeps each lunch block to one teacher, and refuses one for a teacher with no lunch break', () => {
    expect(lunchPartProblems(lunchPart('x', NOON, { assignedTeacherIds: ['ali'] }), [], ctx)).toEqual(['Each Lunch Break is one teacher’s.']);
    expect(lunchPartProblems(lunchPart('x', NOON, { teacherId: null }), [], ctx)).toEqual(['Each Lunch Break is one teacher’s.']);
    const none = ctxOf([teacher('mei', { lunchMinutes: 0, lunchParts: 0, lunchPartMinutes: 0 })]);
    expect(lunchPartProblems(lunchPart('x', NOON), [], none)).toEqual(['Mei has no lunch break.']);
  });

  it('ignores the lunch task’s own times a day: two parts are fine though the task says once', () => {
    expect(taskProblems(lunchPart('p2', 13 * 60), [lunchPart('p1', NOON)], ctx)).toEqual([]);
  });

  it('applies none of the lunch rules when no task is marked as the lunch break', () => {
    const unmarked = ctxOf([teacher('mei')], { lunchTaskId: null });
    expect(lunchPartProblems(lunchPart('x', NOON, { durationMinutes: 45 }), [], unmarked)).toEqual([]);
    expect(lunchFitProblems(block({ startMinute: NOON, durationMinutes: 120 }), [], unmarked)).toEqual([]);
  });
});

describe('Lunch parts — a working block can’t take the last room for lunch', () => {
  const ctx = ctxOf([teacher('mei')]);

  it('refuses a lesson that leaves no room for both lunch parts inside the lunch times, and allows one that leaves enough', () => {
    expect(lunchFitProblems(block({ startMinute: NOON, durationMinutes: 90 }), [], ctx))
      .toEqual(['That leaves Mei no room for lunch on Monday (2 × 30 min between 12 PM–2 PM).']);
    expect(lunchFitProblems(block({ startMinute: NOON, durationMinutes: 60 }), [], ctx)).toEqual([]);
    expect(lunchFitProblems(block({ startMinute: 9 * 60, durationMinutes: 120 }), [], ctx)).toEqual([]);
  });

  it('counts the parts already placed — at another branch too — and says how many more are needed', () => {
    const one = [lunchPart('p1', NOON, { branchId: B })];
    expect(lunchFitProblems(block({ startMinute: NOON + 30, durationMinutes: 90 }), one, ctx))
      .toEqual(['That leaves Mei no room for lunch on Monday (1 more part of 30 min between 12 PM–2 PM).']);
    expect(lunchFitProblems(block({ startMinute: NOON + 30, durationMinutes: 60 }), one, ctx)).toEqual([]);
    const both = [...one, lunchPart('p2', 13 * 60)];
    expect(lunchFitProblems(block({ startMinute: 13 * 60 + 30, durationMinutes: 30 }), both, ctx)).toEqual([]);
  });

  it('never refuses a block on a day that already had no room for lunch, so a full day isn’t made unplannable', () => {
    const full = [block({ id: 'busy', startMinute: NOON, durationMinutes: 120, branchId: B })];
    expect(lunchFitProblems(block({ startMinute: 9 * 60 }), full, ctx)).toEqual([]);
    expect(lunchFitProblems(block({ startMinute: 15 * 60 }), full, ctx)).toEqual([]);
  });

  it('skips breaks (the lunch part itself, a tea break), days the lunch task doesn’t run and days the teacher doesn’t work', () => {
    expect(lunchFitProblems(block({ taskId: 'k-tea', startMinute: NOON, durationMinutes: 120 }), [], ctx)).toEqual([]);
    expect(lunchFitProblems(lunchPart('x', NOON + 30, { durationMinutes: 30 }), [], ctx)).toEqual([]);
    expect(lunchFitProblems(block({ dayOfWeek: 4, startMinute: NOON, durationMinutes: 120 }), [], ctx)).toEqual([]);
    const monTue = ctxOf([teacher('mei', { workDays: [0, 1] })]);
    expect(lunchFitProblems(block({ dayOfWeek: 2, startMinute: NOON, durationMinutes: 120 }), [], monTue)).toEqual([]);
    expect(lunchFitProblems(block({ dayOfWeek: 1, startMinute: NOON, durationMinutes: 120 }), [], monTue)).toHaveLength(1);
  });

  it('uses the teacher’s whole working day when the lunch task has no times', () => {
    const anyTime = ctxOf([teacher('mei', { workStartMinute: 480, workEndMinute: 600 })], { tasks: new Map([[LUNCH, lunchTask({ windows: [] })]]) });
    expect(lunchFitProblems(block({ startMinute: 480, durationMinutes: 90 }), [], anyTime))
      .toEqual(['That leaves Mei no room for lunch on Monday (2 × 30 min in their hours).']);
    expect(lunchFitProblems(block({ startMinute: 480, durationMinutes: 60 }), [], anyTime)).toEqual([]);
  });
});

describe('Lunch parts — placing a block versus blocks already in the week (AC-PLAN-141)', () => {
  // HR changed Mei's lunch to 45 min: her plan is now one 45-min break, but the week still holds her 2 × 30.
  const after45 = ctxOf([teacher('mei', { lunchMinutes: 45, ...(() => { const p = lunchPlanOf({ lunchMinutes: 45, lunchParts: 2 }); return { lunchParts: p.parts, lunchPartMinutes: p.partMinutes }; })() })]);
  const old = [lunchPart('p1', NOON), lunchPart('p2', 13 * 60)];

  it('lets a saved 2 × 30 lunch stand against a 45-minute length, but refuses placing a new 30-minute part', () => {
    for (const b of old) expect(blockProblems(b, old, after45), b.id!).toEqual([]);
    expect(placementProblems(lunchPart('p3', NOON, { dayOfWeek: 1 }), old, after45)).toEqual(['Mei’s lunch is planned as one 45-min break.']);
    expect(placementProblems(lunchPart('p3', NOON, { dayOfWeek: 1, durationMinutes: 45 }), old, after45)).toEqual([]);
  });

  it('refuses dragging a lesson over a placed lunch part, as a clash', () => {
    const ctx = ctxOf([teacher('mei')]);
    expect(placementProblems(block({ startMinute: NOON, durationMinutes: 60 }), old, ctx).length).toBeGreaterThan(0);
  });
});

describe('Auto-plan — each teacher’s lunch parts first', () => {
  const run = (ctx: PlanContext, existing: PlanBlock[] = []) => autoPlan(A, existing, ctx, { seed: 7, newId: (() => { let n = 0; return () => `new-${n++}`; })() });

  it('places each teacher’s parts × part length on every working day inside the lunch times, apart where it can', () => {
    const ctx = ctxOf([teacher('mei'), teacher('ali', { lunchMinutes: 45, lunchParts: 1, lunchPartMinutes: 45 })]);
    const r = run(ctx);
    expect(r.lunchUnplaced).toEqual([]);
    for (const [id, parts, minutes] of [['mei', 2, 30], ['ali', 1, 45]] as const) {
      for (const day of [0, 1, 2, 3]) {
        const mine = r.placed.filter(b => b.taskId === LUNCH && b.teacherId === id && b.dayOfWeek === day);
        expect(mine.length, `${id} ${day}`).toBe(parts);
        for (const b of mine) {
          expect(b.durationMinutes).toBe(minutes);
          expect(b.startMinute).toBeGreaterThanOrEqual(NOON);
          expect(b.startMinute + b.durationMinutes).toBeLessThanOrEqual(14 * 60);
        }
      }
      // Friday isn't one of the lunch task's days.
      expect(r.placed.some(b => b.taskId === LUNCH && b.teacherId === id && b.dayOfWeek === 4)).toBe(false);
    }
    // Mei's two parts don't touch, so they aren't one hour-long break.
    const [p, q] = r.placed.filter(b => b.taskId === LUNCH && b.teacherId === 'mei' && b.dayOfWeek === 0).sort((x, y) => x.startMinute - y.startMinute);
    expect(p.startMinute + p.durationMinutes).toBeLessThan(q.startMinute);
  });

  it('reports a day where lunch couldn’t be placed, with how many parts and why — and still places the lessons', () => {
    // Monday's lunch times are taken by a locked meeting at another branch.
    const busy = [block({ id: 'meet', branchId: B, startMinute: NOON, durationMinutes: 120, taskId: null, teacherId: 'mei' })];
    const ctx: PlanContext = {
      ...ctxOf([teacher('mei', { allowedSubjectIds: [] })]),
      classes: new Map([['n1', { id: 'n1', name: 'N1', branchId: A, startMinute: 480, endMinute: 720, daysOfWeek: [0, 1, 2, 3, 4] }]]),
      subjects: new Map([['math', { id: 'math', name: 'Math', branchId: A, defaultDuration: 60, classLessons: { n1: 2 } }]]),
    };
    const r = run(ctx, busy);
    expect(r.lunchUnplaced).toHaveLength(1);
    expect(r.lunchUnplaced[0]).toMatchObject({ teacherId: 'mei', teacherName: 'Mei', day: 0, placed: 0, parts: 2, partMinutes: 30 });
    expect(r.lunchUnplaced[0].reason).toBeTruthy();
    expect(r.placed.filter(b => b.subjectId === 'math')).toHaveLength(2);
  });

  it('places no lunch when the lunch task isn’t auto-planned, or none is marked', () => {
    expect(run(ctxOf([teacher('mei')], { tasks: new Map([[LUNCH, lunchTask({ autoPlanned: false })]]) })).placed.filter(b => b.taskId === LUNCH)).toEqual([]);
    const unmarked = run(ctxOf([teacher('mei')], { lunchTaskId: null, tasks: new Map([[LUNCH, lunchTask({ isLunch: false, timesPerDay: null, requiredForAll: false })]]) }));
    expect(unmarked.lunchUnplaced).toEqual([]);
  });
});
