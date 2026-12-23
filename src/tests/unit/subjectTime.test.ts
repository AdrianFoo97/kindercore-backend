import { describe, it, expect } from 'vitest';
import {
  OUTSIDE_SUBJECT_TIME, blockProblems, outsideSubjectTime, outsideSubjectTimeMessage, placementProblems, resubjectProblems, subjectTimeProblems,
  subjectTimeText, subjectWindow, subjectWindowProblem,
  type PlanBlock, type PlanClass, type PlanContext, type PlanSubject, type PlanTask, type PlanTeacher,
} from '../../services/planner/rules.logic.js';
import { autoPlan } from '../../services/planner/autoPlan.logic.js';

// A subject's allowed time (FB-135; ADR 0058; operations-planner.md BR-PLAN-117 to 124, 129; AC-PLAN-148 to 154, 162):
// one window for every class and day, a placing rule on every path (refused with "Music is taught only 8 AM–10 AM."),
// lessons already outside kept but counted for Publish, and Auto-plan placing windowed subjects first, naming the window
// as the reason only when it is the cause.

const A = 'branch-a';
const teacher = (id: string, over: Partial<PlanTeacher> = {}): PlanTeacher => ({
  id, name: id, branchIds: [A], allowedSubjectIds: [], allowedClassroomIds: [], workStartMinute: 7 * 60, workEndMinute: 18 * 60, workDays: [], lunchMinutes: 0, ...over,
});
const cls = (id: string, over: Partial<PlanClass> = {}): PlanClass => ({ id, name: id, branchId: A, startMinute: 480, endMinute: 720, daysOfWeek: [0, 1, 2, 3, 4], ...over });
const subj = (id: string, name: string, classLessons: Record<string, number>, over: Partial<PlanSubject> = {}): PlanSubject =>
  ({ id, name, branchId: A, defaultDuration: 60, classLessons, ...over });
const block = (over: Partial<PlanBlock>): PlanBlock => ({ branchId: A, dayOfWeek: 0, startMinute: 480, durationMinutes: 60, teacherId: null, assignedTeacherIds: [], subjectId: null, taskId: null, classroomId: null, ...over });
const ctxOf = (teachers: PlanTeacher[], classes: PlanClass[], subjects: PlanSubject[], over: Partial<PlanContext> = {}): PlanContext => ({
  teachers: new Map(teachers.map(t => [t.id, t])), classes: new Map(classes.map(c => [c.id, c])), subjects: new Map(subjects.map(s => [s.id, s])), ...over,
});
/** Music, 60 min, allowed 8 AM to 10 AM. */
const MUSIC = subj('music', 'Music', { n1: 2 }, { allowedStartMinute: 480, allowedEndMinute: 600 });
const MUSIC_RULE = 'Music is taught only 8 AM–10 AM.';
const lesson = (start: number, over: Partial<PlanBlock> = {}) => block({ subjectId: 'music', classroomId: 'n1', teacherId: 'amy', startMinute: start, ...over });

describe('A subject’s allowed time — the rule', () => {
  const ctx = ctxOf([teacher('amy')], [cls('n1')], [MUSIC, subj('art', 'Art', { n1: 1 })]);

  it('has a window only when both times are set', () => {
    expect(subjectWindow(MUSIC)).toEqual({ start: 480, end: 600 });
    expect(subjectWindow({ allowedStartMinute: 480, allowedEndMinute: null })).toBeNull();
    expect(subjectWindow(null)).toBeNull();
  });

  it('places a Music lesson at 9:00 (9 to 10) and refuses 9:15, 10:00 or 1 PM with "Music is taught only 8 AM–10 AM."', () => {
    expect(placementProblems(lesson(540), [], ctx)).toEqual([]);
    for (const start of [555, 600]) expect(placementProblems(lesson(start), [], ctx), String(start)).toEqual([MUSIC_RULE]);
    // At 1 PM it is outside the class's hours too: both reasons are said, the class's first.
    expect(placementProblems(lesson(780), [], ctx)).toEqual(['n1 runs 8 AM–12 PM.', MUSIC_RULE]);
    expect(subjectTimeText('Music', { start: 480, end: 600 })).toBe(MUSIC_RULE);
  });

  it('refuses a Music lesson outside its time on a placeholder, with no teacher, or with no class too', () => {
    const placeholderCtx = ctxOf([teacher('amy'), teacher('ph', { placeholder: true })], [cls('n1')], [MUSIC]);
    expect(placementProblems(lesson(600, { teacherId: 'ph' }), [], placeholderCtx)).toEqual([MUSIC_RULE]);
    expect(placementProblems(lesson(600, { teacherId: null }), [], ctx)).toEqual([MUSIC_RULE]);
    expect(subjectTimeProblems({ subjectId: 'music', taskId: null, startMinute: 600, durationMinutes: 60 }, ctx)).toEqual([MUSIC_RULE]);
  });

  it('never applies to a task or a subject without an allowed time', () => {
    expect(subjectTimeProblems({ subjectId: 'music', taskId: 'duty', startMinute: 780, durationMinutes: 60 }, ctx)).toEqual([]);
    expect(subjectTimeProblems({ subjectId: 'art', taskId: null, startMinute: 780, durationMinutes: 60 }, ctx)).toEqual([]);
  });

  it('keeps a lesson already outside its time when the week is only loaded, restored or edited in place — and refuses giving a block the subject outside it', () => {
    // Undo / redo, notes and the lock answer to blockProblems: never refused for the window (BR-PLAN-121 (6)).
    expect(blockProblems(lesson(630), [], ctx)).toEqual([]);
    // A subject dropped on a block that stays put still answers to the new subject's window.
    expect(resubjectProblems(lesson(630), [], ctx)).toEqual([MUSIC_RULE]);
    expect(resubjectProblems(lesson(630, { subjectId: 'art' }), [], ctx)).toEqual([]);
  });

  it('combines with every other rule — a Music lesson inside its time but outside the class’s hours is still refused for the class', () => {
    const late = ctxOf([teacher('amy')], [cls('n1', { startMinute: 510, endMinute: 720 })], [MUSIC]);
    expect(placementProblems(lesson(480), [], late)).toEqual(['n1 runs 8:30 AM–12 PM.']);
  });
});

describe('A subject’s allowed time — what may be saved (BR-PLAN-120; AC-PLAN-150)', () => {
  it('takes both times or neither, the end after the start, and room for one lesson', () => {
    expect(subjectWindowProblem(null, null, 60)).toBeNull();
    expect(subjectWindowProblem(480, 600, 60)).toBeNull();
    expect(subjectWindowProblem(480, 540, 60)).toBeNull();
    expect(subjectWindowProblem(480, null, 60)).toBe('Set both the start and the end time.');
    expect(subjectWindowProblem(null, 600, 60)).toBe('Set both the start and the end time.');
    expect(subjectWindowProblem(600, 600, 60)).toBe('End after the start time.');
    expect(subjectWindowProblem(600, 480, 60)).toBe('End after the start time.');
  });

  it('refuses 8:00 to 8:45 for a 1-hour lesson with "The allowed time is shorter than one lesson (1 h)." — and a 2 h 15 min lesson in 8 to 10', () => {
    expect(subjectWindowProblem(480, 525, 60)).toBe('The allowed time is shorter than one lesson (1 h).');
    expect(subjectWindowProblem(480, 600, 135)).toBe('The allowed time is shorter than one lesson (2 h 15 min).');
    expect(subjectWindowProblem(480, 510, 45)).toBe('The allowed time is shorter than one lesson (45 min).');
    // No length set: a lesson is 1 h.
    expect(subjectWindowProblem(480, 525, null)).toBe('The allowed time is shorter than one lesson (1 h).');
  });
});

describe('A subject’s allowed time — lessons already outside it (BR-PLAN-121)', () => {
  const ctx = ctxOf([teacher('amy')], [cls('n1'), cls('n2')], [MUSIC, subj('art', 'Art', {}, { allowedStartMinute: 600, allowedEndMinute: 720 })]);

  it('counts the lessons outside, names their subjects, and points at the earliest (day, then time, then class)', () => {
    const week = [
      lesson(630, { dayOfWeek: 2, classroomId: 'n2' }), lesson(630, { dayOfWeek: 1, classroomId: 'n2' }), lesson(630, { dayOfWeek: 1, classroomId: 'n1' }),
      lesson(540), block({ subjectId: 'music', taskId: 'duty', startMinute: 780 }),
    ];
    expect(outsideSubjectTime(week, ctx)).toEqual({ count: 3, subjectIds: ['music'], first: { dayOfWeek: 1, startMinute: 630, classroomId: 'n1', subjectId: 'music' } });
    expect(outsideSubjectTime([lesson(540)], ctx)).toEqual({ count: 0, subjectIds: [], first: null });
  });

  it('words the refusal for one subject or several, one lesson or many — and has one code', () => {
    const three = outsideSubjectTime([lesson(630), lesson(630, { dayOfWeek: 1 }), lesson(630, { dayOfWeek: 2 })], ctx);
    expect(outsideSubjectTimeMessage(three, ctx, 'publish')).toBe('3 Music lessons are outside their allowed time — move them to publish.');
    const one = outsideSubjectTime([lesson(630)], ctx);
    expect(outsideSubjectTimeMessage(one, ctx, 'schedule')).toBe('1 Music lesson is outside its allowed time — move it to schedule.');
    const mixed = outsideSubjectTime([lesson(630), lesson(480, { subjectId: 'art' })], ctx);
    expect(outsideSubjectTimeMessage(mixed, ctx, 'copy the week')).toBe('2 lessons are outside their allowed time — move them to copy the week.');
    expect(OUTSIDE_SUBJECT_TIME).toBe('OUTSIDE_SUBJECT_TIME');
  });
});

describe('A subject’s allowed time — Auto-plan (BR-PLAN-118, 122, 129)', () => {
  it('places every N1 Music lesson inside 8 AM to 10 AM, whatever the seed', () => {
    const ctx = ctxOf([teacher('amy'), teacher('ben')], [cls('n1')], [MUSIC, subj('art', 'Art', { n1: 3 }), subj('math', 'Math', { n1: 5 })]);
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { placed } = autoPlan(A, [], ctx, { seed });
      const music = placed.filter(b => b.subjectId === 'music');
      expect(music, `seed ${seed}`).toHaveLength(2);
      for (const b of music) expect(b.startMinute >= 480 && b.startMinute + b.durationMinutes <= 600, `seed ${seed}`).toBe(true);
    }
  });

  it('fills a week that fits only when Music goes first — N1 8 to 12 Mon to Fri, Music 4 × 1 h in 8 to 10, Math, Art and Science 5 each: all 19 placed', () => {
    const music = subj('music', 'Music', { n1: 4 }, { allowedStartMinute: 480, allowedEndMinute: 600 });
    const ctx = ctxOf([teacher('amy'), teacher('ben')], [cls('n1')], [music, subj('math', 'Math', { n1: 5 }), subj('art', 'Art', { n1: 5 }), subj('science', 'Science', { n1: 5 })]);
    for (const seed of [1, 2, 3, 4, 5]) {
      const { placed, unplaced } = autoPlan(A, [], ctx, { seed });
      expect(unplaced, `seed ${seed}`).toEqual([]);
      expect(placed, `seed ${seed}`).toHaveLength(19);
      for (const b of placed.filter(x => x.subjectId === 'music')) expect(b.startMinute + b.durationMinutes, `seed ${seed}`).toBeLessThanOrEqual(600);
      for (const b of placed) expect(placementProblems(b, placed.filter(o => o !== b), ctx), `seed ${seed}`).toEqual([]);
    }
  });

  // AC-PLAN-162: N1 Monday only 8 to 12, Art 2 h (any time) and Music 2 h (8 to 10), one teacher for both.
  const monday = () => ctxOf([teacher('amy')], [cls('n1', { daysOfWeek: [0] })], [
    subj('music', 'Music', { n1: 1 }, { defaultDuration: 120, allowedStartMinute: 480, allowedEndMinute: 600 }), subj('art', 'Art', { n1: 1 }, { defaultDuration: 120 }),
    subj('circle', 'Circle', {}),
  ]);
  const locked = (start: number, minutes: number): PlanBlock => block({ id: `locked-${start}`, subjectId: 'circle', classroomId: 'n1', teacherId: 'amy', startMinute: start, durationMinutes: minutes });

  it('places Music 8 to 10 and Art 10 to 12 every time — Music, held to its time, goes first', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { placed, unplaced } = autoPlan(A, [], monday(), { seed });
      expect(unplaced, `seed ${seed}`).toEqual([]);
      expect(placed.map(b => [b.subjectId, b.startMinute]).sort(), `seed ${seed}`).toEqual([['art', 600], ['music', 480]]);
    }
  });

  it('names Music’s allowed time as the reason when 8 to 10 is taken and 10 to 12 is free', () => {
    const { placed, unplaced } = autoPlan(A, [locked(480, 120)], monday(), { seed: 1 });
    expect(unplaced.map(u => [u.subjectId, u.code, u.reason])).toEqual([['music', 'SUBJECT_TIME', 'Music is taught only 8 AM–10 AM, and no teacher who may teach it is free then.']]);
    expect(placed.map(b => [b.subjectId, b.startMinute])).toEqual([['art', 600]]);
  });

  it('says the class’s time is taken — not Music’s allowed time — when the whole morning is taken', () => {
    const { unplaced } = autoPlan(A, [locked(480, 240)], monday(), { seed: 1 });
    expect(unplaced.find(u => u.subjectId === 'music')).toMatchObject({ code: 'NO_FREE_TIME', reason: 'No free time when an allowed teacher is working and the class is free.' });
  });

  it('says why when no teacher who may teach Music works before 10 AM, naming the allowed time', () => {
    const ctx = ctxOf([teacher('amy', { workStartMinute: 600 })], [cls('n1')], [MUSIC]);
    const { placed, unplaced } = autoPlan(A, [], ctx, { seed: 2 });
    expect(placed).toEqual([]);
    expect(unplaced).toEqual([expect.objectContaining({ subjectId: 'music', missing: 2, code: 'SUBJECT_TIME', reason: 'Music is taught only 8 AM–10 AM, and no teacher who may teach it is free then.' })]);
  });

  it('says a class that runs 10:30 AM to 1 PM can’t have Music in 8 to 10', () => {
    const ctx = ctxOf([teacher('amy')], [cls('n3', { startMinute: 630, endMinute: 780 })], [subj('music', 'Music', { n3: 1 }, { allowedStartMinute: 480, allowedEndMinute: 600 })]);
    const { unplaced } = autoPlan(A, [], ctx, { seed: 1 });
    expect(unplaced).toEqual([expect.objectContaining({ className: 'n3', code: 'SUBJECT_TIME', reason: 'n3 runs 10:30 AM–1 PM, outside Music’s 8 AM–10 AM.' })]);
  });

  it('places Music on another day inside 8 to 10 when Friday’s 8 to 10 is taken, and says Friday was missed because of its allowed time', () => {
    const music = subj('music', 'Music', { n1: 1 }, { allowedStartMinute: 480, allowedEndMinute: 600, classPreferredDays: { n1: [4] } });
    const ctx = ctxOf([teacher('amy')], [cls('n1')], [music, subj('circle', 'Circle', {})]);
    const friday = block({ id: 'fri', subjectId: 'circle', classroomId: 'n1', teacherId: 'amy', dayOfWeek: 4, startMinute: 480, durationMinutes: 120 });
    const r = autoPlan(A, [friday], ctx, { seed: 1 });
    const placed = r.placed.filter(b => b.subjectId === 'music');
    expect(placed).toHaveLength(1);
    expect(placed[0].dayOfWeek).not.toBe(4);
    expect(placed[0].startMinute >= 480 && placed[0].startMinute + 60 <= 600).toBe(true);
    expect(r.missedPreferences).toEqual([expect.objectContaining({ subjectId: 'music', reasons: [{ day: 4, code: 'SUBJECT_TIME' }], allowedTime: { start: 480, end: 600 } })]);
  });

  it('keeps a locked lesson outside the time where it is, and places the rest inside it', () => {
    const ctx = ctxOf([teacher('amy')], [cls('n1')], [subj('music', 'Music', { n1: 3 }, { allowedStartMinute: 480, allowedEndMinute: 600 })]);
    const stuck = lesson(630, { id: 'stuck' });
    const { placed } = autoPlan(A, [stuck], ctx, { seed: 3 });
    expect(placed).toHaveLength(2);
    for (const b of placed) expect(b.startMinute + b.durationMinutes).toBeLessThanOrEqual(600);
    // The locked one still breaks the rule — counted, never moved.
    expect(outsideSubjectTime([stuck, ...placed], ctx).count).toBe(1);
  });

  it('lets a lunch part sit inside Music’s time — tasks aren’t lessons — and places Music only where the teacher is free', () => {
    const lunchTask: PlanTask = { id: 'lunch', name: 'Lunch', defaultDuration: 60, timesPerWeek: null, days: [0], requiredForAll: true, usesWorkTime: false, autoPlanned: true, timesPerDay: 1, windows: [{ start: 540, end: 600 }] };
    const ctx = ctxOf([teacher('amy', { workStartMinute: 480, workEndMinute: 720 })], [cls('n1', { daysOfWeek: [0] })], [subj('music', 'Music', { n1: 1 }, { allowedStartMinute: 480, allowedEndMinute: 600 })], { tasks: new Map([['lunch', lunchTask]]) });
    const { placed } = autoPlan(A, [], ctx, { seed: 1 });
    const lunchBlock = placed.find(b => b.taskId === 'lunch')!;
    const musicBlock = placed.find(b => b.subjectId === 'music')!;
    expect([lunchBlock.startMinute, musicBlock.startMinute]).toEqual([540, 480]);
  });
});
