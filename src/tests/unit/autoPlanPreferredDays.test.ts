import { describe, it, expect } from 'vitest';
import { blockProblems, type PlanBlock, type PlanClass, type PlanContext, type PlanSubject, type PlanTeacher } from '../../services/planner/rules.logic.js';
import { autoPlan } from '../../services/planner/autoPlan.logic.js';

// Auto-plan and a subject's preferred days for each class (FB-121; operations-planner.md BR-PLAN-78 to 89,
// AC-PLAN-100 to 106, 110, 111, 113; ADR 0048). A preferred day is a wish: tried first, inside every hard rule, and never
// at the cost of a lesson. What missed is reported with why. Days: 0 = Monday … 4 = Friday. Class N1 runs Monday to
// Friday, 8 AM to 12 PM, unless a test says otherwise.

const A = 'branch-a';
const B = 'branch-b';
const SEEDS = [1, 2, 3, 4, 5, 6];
const teacher = (id: string, over: Partial<PlanTeacher> = {}): PlanTeacher => ({
  id, name: id, branchIds: [A], allowedSubjectIds: [], allowedClassroomIds: [], workStartMinute: 7 * 60, workEndMinute: 18 * 60, workDays: [], lunchMinutes: 0, ...over,
});
const cls = (id: string, over: Partial<PlanClass> = {}): PlanClass => ({ id, name: id.toUpperCase(), branchId: A, startMinute: 480, endMinute: 720, daysOfWeek: [0, 1, 2, 3, 4], ...over });
const subj = (id: string, classLessons: Record<string, number>, over: Partial<PlanSubject> = {}): PlanSubject =>
  ({ id, name: id[0].toUpperCase() + id.slice(1), branchId: A, defaultDuration: 60, classLessons, ...over });
const block = (over: Partial<PlanBlock>): PlanBlock => ({ branchId: A, dayOfWeek: 0, startMinute: 480, durationMinutes: 60, teacherId: null, assignedTeacherIds: [], subjectId: null, taskId: null, classroomId: null, ...over });
const ctxOf = (teachers: PlanTeacher[], classes: PlanClass[], subjects: PlanSubject[], more: Partial<PlanContext> = {}): PlanContext => ({
  teachers: new Map(teachers.map(t => [t.id, t])), classes: new Map(classes.map(c => [c.id, c])), subjects: new Map(subjects.map(s => [s.id, s])), ...more,
});
/** The days a class's lessons of a subject went on, in order. */
const daysOf = (placed: PlanBlock[], classId: string, subjectId: string) =>
  placed.filter(b => b.classroomId === classId && b.subjectId === subjectId).map(b => b.dayOfWeek).sort((a, b) => a - b);
const week = (placed: PlanBlock[]) => JSON.stringify(placed.map(b => [b.dayOfWeek, b.startMinute, b.classroomId, b.subjectId, b.teacherId]));

describe('Auto-plan — preferred days come first', () => {
  it('plans the same week as without them, and says nothing, when no class has a preference — none, an empty list, or all five days (AC-PLAN-100)', () => {
    const subjects = (prefs?: Record<string, number[]>) => [subj('music', { n1: 2, n2: 3 }, { classPreferredDays: prefs }), subj('art', { n1: 2, n2: 1 })];
    const plain = (seed?: number) => autoPlan(A, [], ctxOf([teacher('amy'), teacher('ben')], [cls('n1'), cls('n2')], subjects()), { seed });
    for (const seed of [undefined, ...SEEDS]) {
      for (const prefs of [{}, { n1: [] }, { n1: [0, 1, 2, 3, 4], n2: [4, 3, 2, 1, 0] }]) {
        const r = autoPlan(A, [], ctxOf([teacher('amy'), teacher('ben')], [cls('n1'), cls('n2')], subjects(prefs)), { seed });
        expect(week(r.placed), `seed ${seed} ${JSON.stringify(prefs)}`).toBe(week(plain(seed).placed));
        expect(r.missedPreferences).toEqual([]);
      }
    }
  });

  it('puts 2 a week on Monday and Thursday when those are preferred, every run, with nothing missed (AC-PLAN-101)', () => {
    for (const seed of SEEDS) {
      const r = autoPlan(A, [], ctxOf([teacher('amy')], [cls('n1')], [subj('music', { n1: 2 }, { classPreferredDays: { n1: [0, 3] } })]), { seed });
      expect(daysOf(r.placed, 'n1', 'music'), `seed ${seed}`).toEqual([0, 3]);
      expect(r.missedPreferences).toEqual([]);
    }
  });

  it('puts one of 3 a week on a preferred Friday and two elsewhere without calling it missed, and both of 2 on Monday when twice a day is allowed (AC-PLAN-102)', () => {
    for (const seed of SEEDS) {
      const three = autoPlan(A, [], ctxOf([teacher('amy')], [cls('n1')], [subj('music', { n1: 3 }, { classPreferredDays: { n1: [4] } })]), { seed });
      const days = daysOf(three.placed, 'n1', 'music');
      expect(days.filter(d => d === 4), `seed ${seed}`).toEqual([4]);
      expect(days).toHaveLength(3);
      expect(three.missedPreferences).toEqual([]);
      const twice = autoPlan(A, [], ctxOf([teacher('amy')], [cls('n1')], [subj('music', { n1: 2 }, { maxPerDay: 2, classPreferredDays: { n1: [0] } })]), { seed });
      expect(daysOf(twice.placed, 'n1', 'music')).toEqual([0, 0]);
      expect(twice.missedPreferences).toEqual([]);
    }
  });

  it('gives each class its own preferred day — N1’s PE on Monday, N2’s on Tuesday — and plans and never lists a class with none (AC-PLAN-113)', () => {
    for (const seed of SEEDS) {
      const r = autoPlan(A, [], ctxOf([teacher('amy')], [cls('n1'), cls('n2'), cls('n3')], [subj('pe', { n1: 1, n2: 1, n3: 1 }, { classPreferredDays: { n1: [0], n2: [1] } })]), { seed });
      expect([daysOf(r.placed, 'n1', 'pe'), daysOf(r.placed, 'n2', 'pe')], `seed ${seed}`).toEqual([[0], [1]]);
      expect(daysOf(r.placed, 'n3', 'pe')).toHaveLength(1);
      expect(r.missedPreferences).toEqual([]);
    }
  });

  it('keeps every block it places inside every hard rule when several classes and subjects have preferences (AC-PLAN-106)', () => {
    const ctx = ctxOf(
      [teacher('amy', { workDays: [0, 1, 2], lunchMinutes: 30 }), teacher('ben', { allowedSubjectIds: ['music', 'pe'] }), teacher('cal', { branchIds: [A, B], workDays: [3, 4] })],
      [cls('n1'), cls('n2', { daysOfWeek: [0, 1, 2, 3] }), cls('n3', { startMinute: 540, endMinute: 660 })],
      [
        subj('music', { n1: 2, n2: 2, n3: 1 }, { classPreferredDays: { n1: [0, 3], n2: [4], n3: [2] } }),
        subj('pe', { n1: 1, n2: 1, n3: 1 }, { classPreferredDays: { n1: [0], n2: [0], n3: [0] } }),
        subj('art', { n1: 2, n2: 1, n3: 2 }, { maxPerDay: 2, classPreferredDays: { n1: [4], n3: [1, 2] } }),
      ],
    );
    const elsewhere = [block({ id: 'b-cal', branchId: B, teacherId: 'cal', dayOfWeek: 4, startMinute: 480, durationMinutes: 180 })];
    for (const seed of SEEDS) {
      const { placed } = autoPlan(A, elsewhere, ctx, { seed });
      for (const b of placed) expect(blockProblems(b, [...elsewhere, ...placed.filter(o => o !== b)], ctx), `seed ${seed}`).toEqual([]);
      // Exactly the lessons a week, never more.
      for (const [s, c, n] of [['music', 'n1', 2], ['music', 'n2', 2], ['pe', 'n3', 1], ['art', 'n3', 2]] as const) expect(daysOf(placed, c, s)).toHaveLength(n);
    }
  });
});

describe('Auto-plan — what it couldn’t meet, and why', () => {
  it('places the lesson on another day when no teacher who may teach it works on the preferred day, and says so (AC-PLAN-103)', () => {
    const ctx = ctxOf([teacher('amy', { allowedSubjectIds: ['music'], workDays: [0, 1, 2, 3] })], [cls('n1')], [subj('music', { n1: 1 }, { classPreferredDays: { n1: [4] } })]);
    for (const seed of SEEDS) {
      const r = autoPlan(A, [], ctx, { seed, newId: (() => { let n = 0; return () => `new-${++n}`; })() });
      expect(r.unplaced).toEqual([]);
      const [day] = daysOf(r.placed, 'n1', 'music');
      expect([0, 1, 2, 3]).toContain(day);
      expect(r.missedPreferences).toEqual([{
        classId: 'n1', className: 'N1', subjectId: 'music', subjectName: 'Music', lessons: 1, preferred: [4], used: [day],
        reasons: [{ day: 4, code: 'NO_TEACHER_WORKS' }], blockIds: [r.placed.find(b => b.subjectId === 'music')!.id],
      }]);
    }
  });

  it('never moves locked lessons: a Monday they fill sends Art elsewhere, listed as taken; a locked Art on Wednesday stays and isn’t listed (AC-PLAN-104)', () => {
    const lockedMonday = [0, 1, 2, 3].map(i => block({ id: `lock-${i}`, classroomId: 'n1', subjectId: 'maths', teacherId: 'ben', startMinute: 480 + i * 60, dayOfWeek: 0 }));
    const ctx = ctxOf([teacher('amy', { allowedSubjectIds: ['art'] }), teacher('ben', { allowedSubjectIds: ['maths'] })], [cls('n1')],
      [subj('art', { n1: 1 }, { classPreferredDays: { n1: [0] } }), subj('maths', { n1: 4 })]);
    const r = autoPlan(A, lockedMonday, ctx, { seed: 1 });
    expect(r.unplaced).toEqual([]);
    expect(daysOf(r.placed, 'n1', 'art')).toHaveLength(1);
    expect(daysOf(r.placed, 'n1', 'art')[0]).not.toBe(0);
    expect(r.missedPreferences.map(m => [m.subjectId, m.reasons])).toEqual([['art', [{ day: 0, code: 'TIME_TAKEN' }]]]);
    // Nothing locked moved: they aren't among the blocks it placed.
    expect(r.placed.some(b => b.id?.startsWith('lock-'))).toBe(false);

    const lockedArt = block({ id: 'lock-art', classroomId: 'n1', subjectId: 'art', teacherId: 'amy', dayOfWeek: 2 });
    const kept = autoPlan(A, [lockedArt], ctx, { seed: 1 });
    expect(daysOf(kept.placed, 'n1', 'art')).toEqual([]);
    expect(kept.missedPreferences.filter(m => m.subjectId === 'art')).toEqual([]);
  });

  it('gives a day to the lesson that can only go there before a preference, so nothing is left unplaced — and lists the preference that missed (AC-PLAN-105)', () => {
    // N1 runs Monday and Tuesday with one free hour each. Chinese can only be on Monday (its teacher works Mondays only).
    const ctx = ctxOf(
      [teacher('amy', { allowedSubjectIds: ['art'] }), teacher('chen', { allowedSubjectIds: ['chinese'], workDays: [0] })],
      [cls('n1', { daysOfWeek: [0, 1], startMinute: 480, endMinute: 540 })],
      [subj('art', { n1: 1 }, { classPreferredDays: { n1: [0] } }), subj('chinese', { n1: 1 })],
    );
    for (const seed of [undefined, ...SEEDS]) {
      const r = autoPlan(A, [], ctx, { seed });
      expect(r.unplaced, `seed ${seed}`).toEqual([]);
      expect([daysOf(r.placed, 'n1', 'chinese'), daysOf(r.placed, 'n1', 'art')]).toEqual([[0], [1]]);
      // Chinese fills N1's only Monday hour, so Art's Monday is taken by another lesson (ADR 0048).
      expect(r.missedPreferences.map(m => [m.subjectId, m.used, m.reasons])).toEqual([['art', [1], [{ day: 0, code: 'TIME_TAKEN' }]]]);
    }
  });

  it('places first the lesson whose teachers work on the fewest of the class’s days, also with no preference at all — Chinese on its only Monday, Art on Tuesday, every run', () => {
    // N1 runs Monday and Tuesday, one hour each. Chinese's only teacher works Mondays; Art's works every day. One teacher each.
    const ctx = ctxOf(
      [teacher('amy', { allowedSubjectIds: ['art'] }), teacher('chen', { allowedSubjectIds: ['chinese'], workDays: [0] })],
      [cls('n1', { daysOfWeek: [0, 1], startMinute: 480, endMinute: 540 })],
      [subj('art', { n1: 1 }), subj('chinese', { n1: 1 })],
    );
    for (const seed of [undefined, ...SEEDS]) {
      const r = autoPlan(A, [], ctx, { seed });
      expect(r.unplaced, `seed ${seed}`).toEqual([]);
      expect([daysOf(r.placed, 'n1', 'chinese'), daysOf(r.placed, 'n1', 'art')], `seed ${seed}`).toEqual([[0], [1]]);
      expect(r.missedPreferences).toEqual([]);
    }
  });

  it('plans the week as without preferences when the preference would leave a lesson unplaced, and says the preferred day had room but was used for other lessons (BR-PLAN-81, 84)', () => {
    // N1 runs Monday and Tuesday, 8 AM to 12 PM; Monday 8 to 9 is a locked Maths lesson. Art (one teacher) prefers Monday.
    // Chinese has two teachers, both working Mondays 9 to 10 only. With the preference, Art takes Monday 9 to 10 and Chinese
    // can't be placed; without it, Art goes on the emptier Tuesday and Chinese gets its hour — so that week is kept. Monday
    // still has room after 10, so the reason is that using it would have left other lessons unplaced.
    const lock = block({ id: 'lock-maths', classroomId: 'n1', subjectId: 'maths', teacherId: 'ben', dayOfWeek: 0, startMinute: 480 });
    const monday9to10 = { workDays: [0], workStartMinute: 540, workEndMinute: 600 };
    const ctx = ctxOf(
      [teacher('amy', { allowedSubjectIds: ['art'] }), teacher('ben', { allowedSubjectIds: ['maths'] }),
        teacher('chen', { allowedSubjectIds: ['chinese'], ...monday9to10 }), teacher('wei', { allowedSubjectIds: ['chinese'], ...monday9to10 })],
      [cls('n1', { daysOfWeek: [0, 1] })],
      [subj('art', { n1: 1 }, { classPreferredDays: { n1: [0] } }), subj('chinese', { n1: 1 }), subj('maths', { n1: 1 })],
    );
    for (const seed of [undefined, ...SEEDS]) {
      const r = autoPlan(A, [lock], ctx, { seed });
      expect(r.unplaced, `seed ${seed}`).toEqual([]);
      expect([daysOf(r.placed, 'n1', 'chinese'), daysOf(r.placed, 'n1', 'art')], `seed ${seed}`).toEqual([[0], [1]]);
      expect(r.missedPreferences.map(m => [m.subjectId, m.used, m.reasons]), `seed ${seed}`).toEqual([['art', [1], [{ day: 0, code: 'FOR_OTHER_LESSONS' }]]]);
    }
  });

  it('plans a class as without a preference when it doesn’t run on the preferred day, and says the class doesn’t run then (AC-PLAN-110)', () => {
    const ctx = ctxOf([teacher('amy')], [cls('n2', { daysOfWeek: [0, 1, 2, 3] })], [subj('music', { n2: 1 }, { classPreferredDays: { n2: [4] } })]);
    const r = autoPlan(A, [], ctx, { seed: 2 });
    expect(r.unplaced).toEqual([]);
    expect([0, 1, 2, 3]).toContain(daysOf(r.placed, 'n2', 'music')[0]);
    expect(r.missedPreferences.map(m => m.reasons)).toEqual([[{ day: 4, code: 'CLASS_DAY_OFF' }]]);
  });

  it('says the branch is closed when the preferred day falls on a day the branch is shut', () => {
    const ctx = ctxOf([teacher('amy')], [cls('n1')], [subj('music', { n1: 1 }, { classPreferredDays: { n1: [4] } })],
      { branches: new Map([[A, { name: 'Skudai', openDays: [0, 1, 2, 3], openMinute: null, closeMinute: null }]]) });
    const r = autoPlan(A, [], ctx, { seed: 1 });
    expect(r.unplaced).toEqual([]);
    expect(r.missedPreferences.map(m => m.reasons)).toEqual([[{ day: 4, code: 'BRANCH_CLOSED' }]]);
  });

  it('says no teacher is free when the only one who may teach it works then but is booked all morning at another branch', () => {
    const ctx = ctxOf([teacher('amy', { branchIds: [A, B], allowedSubjectIds: ['music'] })], [cls('n1')], [subj('music', { n1: 1 }, { classPreferredDays: { n1: [4] } })]);
    const busy = [block({ id: 'at-b', branchId: B, teacherId: 'amy', dayOfWeek: 4, startMinute: 420, durationMinutes: 660 })];
    const r = autoPlan(A, busy, ctx, { seed: 1 });
    expect(r.unplaced).toEqual([]);
    expect(daysOf(r.placed, 'n1', 'music')[0]).not.toBe(4);
    expect(r.missedPreferences.map(m => m.reasons)).toEqual([[{ day: 4, code: 'NO_TEACHER_FREE' }]]);
  });

  it('puts one of two subjects wanting a Friday with room for one on it, the other elsewhere and listed — both planned (AC-PLAN-111)', () => {
    // Three of N1's four Friday hours are locked.
    const friday = [0, 1, 2].map(i => block({ id: `lock-${i}`, classroomId: 'n1', subjectId: 'maths', teacherId: 'ben', dayOfWeek: 4, startMinute: 480 + i * 60 }));
    const ctx = ctxOf([teacher('amy', { allowedSubjectIds: ['art', 'music'] }), teacher('ben', { allowedSubjectIds: ['maths'] })], [cls('n1')], [
      subj('art', { n1: 1 }, { classPreferredDays: { n1: [4] } }), subj('music', { n1: 1 }, { classPreferredDays: { n1: [4] } }), subj('maths', { n1: 3 }),
    ]);
    for (const seed of SEEDS) {
      const r = autoPlan(A, friday, ctx, { seed });
      expect(r.unplaced, `seed ${seed}`).toEqual([]);
      const art = daysOf(r.placed, 'n1', 'art'), music = daysOf(r.placed, 'n1', 'music');
      expect([art.length, music.length]).toEqual([1, 1]);
      expect([art[0], music[0]].filter(d => d === 4)).toEqual([4]);
      const missed = r.missedPreferences;
      expect(missed).toHaveLength(1);
      expect(missed[0].subjectId).toBe(art[0] === 4 ? 'music' : 'art');
      expect(missed[0].reasons).toEqual([{ day: 4, code: 'TIME_TAKEN' }]);
    }
  });

  it('leaves a day another subject of the class prefers to that subject — Art keeps its Monday and Music, with no preference, goes on Tuesday, every run (BR-PLAN-88)', () => {
    // N1 runs Monday and Tuesday, one hour each: one lesson a day fits.
    const ctx = ctxOf([teacher('amy', { allowedSubjectIds: ['art', 'music'] })], [cls('n1', { daysOfWeek: [0, 1], startMinute: 480, endMinute: 540 })], [
      subj('art', { n1: 1 }, { classPreferredDays: { n1: [0] } }), subj('music', { n1: 1 }),
    ]);
    for (const seed of [undefined, ...SEEDS, 7, 8, 9, 10, 11, 12]) {
      const r = autoPlan(A, [], ctx, { seed });
      expect(r.unplaced, `seed ${seed}`).toEqual([]);
      expect([daysOf(r.placed, 'n1', 'art'), daysOf(r.placed, 'n1', 'music')], `seed ${seed}`).toEqual([[0], [1]]);
      expect(r.missedPreferences, `seed ${seed}`).toEqual([]);
    }
  });
});
