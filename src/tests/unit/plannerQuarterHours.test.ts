import { describe, it, expect } from 'vitest';
import {
  MAX_BLOCK_MINUTES, MIN_BLOCK_MINUTES, blockLengthProblems, clockText, mostAtOnce, placementFits, placementProblems, taskProblems,
  type PlanBlock, type PlanClass, type PlanContext, type PlanSubject, type PlanTask, type PlanTeacher,
} from '../../services/planner/rules.logic.js';
import { SLOT_MINUTES, autoPlan } from '../../services/planner/autoPlan.logic.js';

// The Planner in 15-minute steps (FB-134; ADR 0057; operations-planner.md BR-PLAN-11, 112 to 116; AC-PLAN-142 to 146,
// 161): the shortest block, Auto-plan's quarter-hour starts, "at most N at once" counted as people at one moment, and
// Auto-plan's quick "does it fit?" agreeing with the full list of reasons.

const A = 'branch-a';
const B = 'branch-b';
const LUNCH = 'k-lunch';
const teacher = (id: string, over: Partial<PlanTeacher> = {}): PlanTeacher => ({
  id, name: id, branchIds: [A, B], allowedSubjectIds: [], allowedClassroomIds: [], workStartMinute: 7 * 60, workEndMinute: 18 * 60, workDays: [], lunchMinutes: 0, ...over,
});
const cls = (id: string, over: Partial<PlanClass> = {}): PlanClass => ({ id, name: id, branchId: A, startMinute: 480, endMinute: 720, daysOfWeek: [0, 1, 2, 3, 4], ...over });
const subj = (id: string, classLessons: Record<string, number>, over: Partial<PlanSubject> = {}): PlanSubject => ({ id, name: id, branchId: A, defaultDuration: 60, classLessons, ...over });
const block = (over: Partial<PlanBlock>): PlanBlock => ({ branchId: A, dayOfWeek: 0, startMinute: 480, durationMinutes: 60, teacherId: null, assignedTeacherIds: [], subjectId: null, taskId: null, classroomId: null, ...over });
const lunch = (over: Partial<PlanTask> = {}): PlanTask => ({
  id: 'lunch', name: 'Lunch', defaultDuration: 60, timesPerWeek: null, timesPerDay: 1, days: [], requiredForAll: false, usesWorkTime: false, autoPlanned: false, maxAtOnce: 2, ...over,
});
const ctxOf = (teachers: PlanTeacher[], classes: PlanClass[], subjects: PlanSubject[], over: Partial<PlanContext> = {}): PlanContext => ({
  teachers: new Map(teachers.map(t => [t.id, t])), classes: new Map(classes.map(c => [c.id, c])), subjects: new Map(subjects.map(s => [s.id, s])), ...over,
});

describe('Planner — 15-minute steps and the shortest block', () => {
  it('places blocks of 15 minutes to 4 hours, and Auto-plan tries a start every quarter hour', () => {
    expect([MIN_BLOCK_MINUTES, MAX_BLOCK_MINUTES, SLOT_MINUTES]).toEqual([15, 240, 15]);
  });

  it('refuses to place a block shorter than 15 minutes with "A block is at least 15 min long." — but a lunch part may be shorter', () => {
    const ctx = ctxOf([teacher('amy')], [], [], { tasks: new Map([[LUNCH, lunch({ id: LUNCH, isLunch: true, maxAtOnce: null })], ['duty', lunch({ id: 'duty', name: 'Duty', maxAtOnce: null })]]), lunchTaskId: LUNCH });
    expect(blockLengthProblems({ durationMinutes: 10, taskId: 'duty' }, ctx)).toEqual(['A block is at least 15 min long.']);
    expect(blockLengthProblems({ durationMinutes: 15, taskId: 'duty' }, ctx)).toEqual([]);
    expect(blockLengthProblems({ durationMinutes: 10, taskId: LUNCH }, ctx)).toEqual([]);
    // Placing it says so with the other rules; a 15-minute duty block at 9:15 passes every one.
    expect(placementProblems(block({ teacherId: 'amy', taskId: 'duty', startMinute: 555, durationMinutes: 10 }), [], ctx)).toContain('A block is at least 15 min long.');
    expect(placementProblems(block({ teacherId: 'amy', taskId: 'duty', startMinute: 555, durationMinutes: 15 }), [], ctx)).toEqual([]);
  });

  it('lets Auto-plan start a 45-minute lesson at 8:15 in a class that runs from 8:15 — and every block it places keeps every rule', () => {
    const ctx = ctxOf([teacher('amy')], [cls('n1', { startMinute: 495, endMinute: 660, daysOfWeek: [0] })], [subj('science', { n1: 1 }, { defaultDuration: 45 })]);
    const { placed, unplaced } = autoPlan(A, [], ctx);
    expect(unplaced).toEqual([]);
    expect(placed.map(b => [b.startMinute, b.durationMinutes])).toEqual([[495, 45]]);
    for (const b of placed) expect(placementProblems(b, placed.filter(o => o !== b), ctx)).toEqual([]);
  });

  it('writes the end of the day, minute 1440, as "12 AM" (midnight), never "12 PM"', () => {
    expect([clockText(0), clockText(720), clockText(1440), clockText(495)]).toEqual(['12 AM', '12 PM', '12 AM', '8:15 AM']);
  });
});

describe('Planner — "at most N at once" counts people at one moment (BR-PLAN-11; AC-PLAN-161)', () => {
  const at = (id: string, start: number, who: string, over: Partial<PlanBlock> = {}) =>
    block({ id, taskId: 'lunch', teacherId: who, startMinute: start, durationMinutes: 60, ...over });

  it('counts chained lunches at 12:00, 12:45 and 1:30 PM as 2 at once, never 3', () => {
    const chain = [at('a', 720, 'a'), at('b', 765, 'b'), at('c', 810, 'c')];
    // Across 12:00 to 2:30 the most at one moment is 2 (12:45 to 1:00 and 1:30 to 1:45).
    expect(mostAtOnce(block({ startMinute: 720, durationMinutes: 150 }), chain)).toBe(2);
    // C at 1:30 meets only B.
    expect(mostAtOnce(chain[2], chain.slice(0, 2))).toBe(1);
  });

  it('counts each person on a block — a lunch with two teachers on it is 2', () => {
    expect(mostAtOnce(block({ startMinute: 720, durationMinutes: 60 }), [at('a', 720, 'a', { assignedTeacherIds: ['b'] })])).toBe(2);
    // Another day never counts.
    expect(mostAtOnce(block({ startMinute: 720, durationMinutes: 60 }), [at('a', 720, 'a', { dayOfWeek: 1 })])).toBe(0);
  });

  it('allows A, B and C at 12:00, 12:45 and 1:30 with at most 2 at once, and refuses D at 12:15 with "Only 2 can have Lunch at the same time."', () => {
    // Every teacher's own lunch (once a day each), at most 2 at once.
    const ctx = ctxOf(['a', 'b', 'c', 'd'].map(id => teacher(id)), [], [], { tasks: new Map([['lunch', lunch({ requiredForAll: true })]]) });
    const week: PlanBlock[] = [];
    for (const [id, start] of [['a', 720], ['b', 765], ['c', 810]] as const) {
      expect(taskProblems(at(id, start, id), week, ctx), id).toEqual([]);
      week.push(at(id, start, id));
    }
    expect(taskProblems(at('d', 735, 'd'), week, ctx)).toEqual(['Only 2 can have Lunch at the same time.']);
    // The same times at another branch don't count towards this branch's 2.
    expect(taskProblems(at('d', 735, 'd'), week.map(b => ({ ...b, branchId: B })), ctx)).toEqual([]);
  });

  it('lets B join A’s Lunch block (2 at once) and refuses C joining it too, with "Only 2 can have Lunch at the same time."', () => {
    const ctx = ctxOf(['a', 'b', 'c'].map(id => teacher(id)), [], [], { tasks: new Map([['lunch', lunch({ requiredForAll: true })]]) });
    const aOnly = at('x', 720, 'a');
    expect(taskProblems({ ...aOnly, assignedTeacherIds: ['b'] }, [aOnly], ctx)).toEqual([]);
    expect(taskProblems({ ...aOnly, assignedTeacherIds: ['b', 'c'] }, [{ ...aOnly, assignedTeacherIds: ['b'] }], ctx)).toEqual(['Only 2 can have Lunch at the same time.']);
  });

  it('keeps Auto-plan to the same count — never more than 2 people on lunch at one moment', () => {
    const autoLunch = lunch({ requiredForAll: true, autoPlanned: true, days: [0], windows: [{ start: 720, end: 900 }] });
    const four = ['a', 'b', 'c', 'd'].map(id => teacher(id, { workStartMinute: 480, workEndMinute: 1020 }));
    const ctx = ctxOf(four, [cls('n1')], [subj('math', { n1: 1 })], { tasks: new Map([['lunch', autoLunch]]) });
    for (const seed of [1, 2, 3]) {
      const lunches = autoPlan(A, [], ctx, { seed }).placed.filter(b => b.taskId === 'lunch');
      expect(lunches).toHaveLength(4);
      for (const b of lunches) expect(mostAtOnce(b, lunches.filter(o => o !== b)) + 1, `seed ${seed}`).toBeLessThanOrEqual(2);
    }
  });
});

describe('Planner — Auto-plan’s quick check agrees with the full rules', () => {
  it('says a block fits exactly when placementProblems finds nothing — over many blocks, tasks, lunch parts and allowed times', () => {
    const tasks = new Map<string, PlanTask>([
      [LUNCH, lunch({ id: LUNCH, name: 'Lunch', isLunch: true, requiredForAll: true, maxAtOnce: 2, windows: [{ start: 690, end: 840 }], defaultDuration: 30 })],
      ['duty', lunch({ id: 'duty', name: 'Duty', maxAtOnce: 1, days: [0, 1, 2], windows: [{ start: 450, end: 600 }], defaultDuration: 15, usesWorkTime: true })],
    ]);
    const ctx = ctxOf(
      [teacher('amy', { allowedSubjectIds: ['music', 'math'], lunchMinutes: 60, lunchParts: 2, lunchPartMinutes: 30 }), teacher('ben', { workStartMinute: 540, workEndMinute: 900, workDays: [0, 1, 2], lunchMinutes: 30 })],
      [cls('n1'), cls('n2', { startMinute: 630, endMinute: 780, daysOfWeek: [0, 2] })],
      [subj('music', { n1: 2, n2: 1 }, { allowedStartMinute: 480, allowedEndMinute: 600 }), subj('math', { n1: 3 }, { defaultDuration: 45 })],
      { tasks, lunchTaskId: LUNCH, branches: new Map([[A, { name: 'Skudai', openDays: [0, 1, 2, 3, 4], openMinute: 450, closeMinute: 900 }]]) },
    );
    // A fixed pseudo-random walk, so a failure is the same every run.
    let s = 42;
    // (The high bits: an LCG's low bits repeat in short cycles.)
    const pick = <T>(xs: readonly T[]): T => { s = (s * 1103515245 + 12345) % 2147483648; return xs[Math.floor((s / 2147483648) * xs.length)]; };
    const week: PlanBlock[] = [];
    let fits = 0, refused = 0;
    for (let i = 0; i < 600; i++) {
      // A fresh week every 50 tries, so the lesson counts don't fill up and stop every block early.
      if (i % 50 === 0) week.length = 0;
      const kind = pick(['lesson', 'lesson', 'duty', 'lunch'] as const);
      const subjectId = kind === 'lesson' ? pick(['music', 'math']) : null;
      // A lesson mostly its subject's own length (music 1 h, math 45 min), sometimes another.
      const lessonLength = subjectId === 'music' ? pick([60, 60, 45]) : pick([45, 45, 60]);
      const b = block({
        id: `b${i}`, dayOfWeek: pick([0, 1, 2, 3, 4]), startMinute: pick([420, 450, 480, 495, 525, 540, 600, 630, 690, 720, 750, 810, 870]),
        durationMinutes: kind === 'lunch' ? pick([20, 30]) : kind === 'lesson' ? lessonLength : pick([10, 15, 30, 45]), teacherId: pick(['amy', 'ben', null]),
        subjectId, taskId: kind === 'duty' ? 'duty' : kind === 'lunch' ? LUNCH : null,
        classroomId: kind === 'lesson' ? pick(['n1', 'n2']) : null,
      });
      const ok = placementFits(b, week, ctx);
      expect(ok, JSON.stringify(b)).toBe(placementProblems(b, week, ctx).length === 0);
      if (ok) { fits++; week.push(b); } else refused++;
    }
    // Both answers came up often, so the comparison meant something.
    expect(fits).toBeGreaterThan(40);
    expect(refused).toBeGreaterThan(100);
  });
});
