import { describe, it, expect } from 'vitest';
import { blockProblems, clashProblems, deletedTaskIn, eligibilityProblems,lessonCountProblems, mostAtOnce, taskProblems, teacherProblems, type PlanBlock, type PlanClass, type PlanContext, type PlanSubject, type PlanTask, type PlanTeacher } from '../../services/planner/rules.logic.js';
import { autoPlan } from '../../services/planner/autoPlan.logic.js';

// Operations Planner — the rules every block must meet, and Auto-plan.

const A = 'branch-a';
const B = 'branch-b';
const teacher = (id: string, over: Partial<PlanTeacher> = {}): PlanTeacher => ({
  id, name: id, branchIds: [A], allowedSubjectIds: [], allowedClassroomIds: [], workStartMinute: 7 * 60, workEndMinute: 18 * 60, workDays: [], lunchMinutes: 0, ...over,
});
const cls = (id: string, branchId = A, over: Partial<PlanClass> = {}): PlanClass => ({ id, name: id, branchId, startMinute: 480, endMinute: 720, daysOfWeek: [0, 1, 2, 3, 4], ...over });
const subj = (id: string, classLessons: Record<string, number>, branchId = A): PlanSubject => ({ id, name: id, branchId, defaultDuration: 60, classLessons });
const block = (over: Partial<PlanBlock>): PlanBlock => ({ branchId: A, dayOfWeek: 0, startMinute: 480, durationMinutes: 60, teacherId: null, assignedTeacherIds: [], subjectId: null, taskId: null, classroomId: null, ...over });
const ctxOf = (teachers: PlanTeacher[], classes: PlanClass[], subjects: PlanSubject[]): PlanContext => ({
  teachers: new Map(teachers.map(t => [t.id, t])), classes: new Map(classes.map(c => [c.id, c])), subjects: new Map(subjects.map(s => [s.id, s])),
});

describe('Planner — rules', () => {
  it('keeps a teacher to their branch, subjects, classes, working days and hours — and none without working hours', () => {
    const ctx = ctxOf([
      teacher('amy', { allowedSubjectIds: ['math'], allowedClassroomIds: ['n1'], workDays: [0, 1], workStartMinute: 480, workEndMinute: 600 }),
      teacher('ben', { branchIds: [B] }),
    ], [cls('n1'), cls('n2')], [subj('math', {}), subj('art', {})]);
    expect(eligibilityProblems(block({ teacherId: 'amy', subjectId: 'math', classroomId: 'n1' }), ctx)).toEqual([]);
    expect(eligibilityProblems(block({ teacherId: 'amy', subjectId: 'art', classroomId: 'n1' }), ctx)).toEqual(['amy can’t teach this subject.']);
    expect(eligibilityProblems(block({ teacherId: 'amy', subjectId: 'math', classroomId: 'n2' }), ctx)).toEqual(['amy can’t teach this class.']);
    expect(eligibilityProblems(block({ teacherId: 'amy', dayOfWeek: 3 }), ctx)).toEqual(['amy doesn’t work on Thursday.']);
    expect(eligibilityProblems(block({ teacherId: 'amy', startMinute: 570 }), ctx)).toEqual(['amy works 8 AM–10 AM.']);
    expect(eligibilityProblems(block({ teacherId: 'ben' }), ctx)).toEqual(['ben doesn’t work at this branch.']);
    // No working hours → can't be planned at all.
    expect(teacherProblems(teacher('cat', { workStartMinute: null, workEndMinute: null }), block({ teacherId: 'cat' }))).toEqual(['cat has no working hours set.']);
    // Every teacher added to a task is checked too.
    expect(eligibilityProblems(block({ taskId: 'duty', assignedTeacherIds: ['ben'] }), ctx)).toEqual(['ben doesn’t work at this branch.']);
  });

  it('keeps every block inside its class’s days and hours', () => {
    const ctx = ctxOf([teacher('amy')], [cls('n1', A, { daysOfWeek: [0, 1, 2, 3] })], [subj('math', {})]);
    expect(eligibilityProblems(block({ classroomId: 'n1', startMinute: 480 }), ctx)).toEqual([]);
    expect(eligibilityProblems(block({ classroomId: 'n1', startMinute: 690 }), ctx)).toEqual(['n1 runs 8 AM–12 PM.']);
    expect(eligibilityProblems(block({ classroomId: 'n1', dayOfWeek: 4 }), ctx)).toEqual(['n1 doesn’t meet on Friday.']);
  });

  it('leaves every teacher time for lunch each day — counting their bookings at every branch', () => {
    // Amy works 8 AM–12 PM with a 1 h lunch → 3 h she can be booked.
    const ctx = ctxOf([teacher('amy', { branchIds: [A, B], workStartMinute: 480, workEndMinute: 720, lunchMinutes: 60 })], [cls('n1')], [subj('math', {})]);
    const booked = [block({ id: 'x', teacherId: 'amy', startMinute: 480, durationMinutes: 120 }), block({ id: 'y', branchId: B, teacherId: 'amy', startMinute: 600, durationMinutes: 60 })];
    expect(blockProblems(block({ teacherId: 'amy', startMinute: 660, durationMinutes: 60 }), booked, ctx)).toEqual(['amy would have no time for lunch on Monday.']);
    expect(blockProblems(block({ teacherId: 'amy', startMinute: 660, durationMinutes: 60 }), booked.slice(0, 1), ctx)).toEqual([]);
    expect(blockProblems(block({ teacherId: 'amy', dayOfWeek: 1, startMinute: 660, durationMinutes: 60 }), booked, ctx)).toEqual([]);
  });

  it('gives a class a subject once a day — unless the subject allows more', () => {
    const ctx = ctxOf([teacher('amy')], [cls('n1')], [subj('math', { n1: 5 }), { ...subj('art', { n1: 5 }), maxPerDay: 2 }]);
    const monday = [block({ id: 'm1', subjectId: 'math', classroomId: 'n1', startMinute: 480 }), block({ id: 'a1', subjectId: 'art', classroomId: 'n1', startMinute: 540 })];
    expect(lessonCountProblems(block({ id: 'm2', subjectId: 'math', classroomId: 'n1', startMinute: 600 }), monday, ctx)).toEqual(['n1 already has math on Monday.']);
    expect(lessonCountProblems(block({ id: 'm2', subjectId: 'math', classroomId: 'n1', dayOfWeek: 1 }), monday, ctx)).toEqual([]);
    expect(lessonCountProblems(block({ id: 'a2', subjectId: 'art', classroomId: 'n1', startMinute: 600 }), monday, ctx)).toEqual([]);
    expect(lessonCountProblems(block({ id: 'a3', subjectId: 'art', classroomId: 'n1', startMinute: 660 }), [...monday, block({ id: 'a2', subjectId: 'art', classroomId: 'n1', startMinute: 600 })], ctx)).toEqual(['n1 already has art 2× on Monday.']);
  });

  it('keeps every lesson to its subject’s set length', () => {
    const ctx = ctxOf([teacher('amy')], [cls('n1')], [subj('math', {})]);
    expect(eligibilityProblems(block({ subjectId: 'math', classroomId: 'n1', durationMinutes: 60 }), ctx)).toEqual([]);
    expect(eligibilityProblems(block({ subjectId: 'math', classroomId: 'n1', durationMinutes: 30 }), ctx)).toEqual(['math lessons are 1 h long.']);
  });

  it('won’t use another branch’s class or subject', () => {
    const ctx = ctxOf([], [cls('s-n1', B)], [subj('s-math', {}, B)]);
    expect(eligibilityProblems(block({ classroomId: 's-n1', subjectId: 's-math' }), ctx)).toEqual(['s-n1 is at another branch.', 's-math is taught at another branch.']);
  });

  it('never double-books a teacher — even across branches — or a class; drag-swaps may skip only this branch’s clashes', () => {
    const ctx = ctxOf([teacher('amy', { branchIds: [A, B] })], [cls('n1')], []);
    const elsewhere = block({ id: 'x', branchId: B, teacherId: 'amy', startMinute: 510 });
    const here = block({ id: 'y', teacherId: 'amy', classroomId: 'n1', startMinute: 510 });
    const mine = block({ teacherId: 'amy', classroomId: 'n1', startMinute: 480 });
    expect(clashProblems(mine, [elsewhere], ctx)).toEqual(['amy is already at another branch then.']);
    expect(clashProblems(mine, [here], ctx)).toEqual(['amy is already booked then.', 'n1 already has something then.']);
    expect(clashProblems(mine, [here], ctx, { sameBranchToo: false })).toEqual([]);
    expect(clashProblems(mine, [elsewhere], ctx, { sameBranchToo: false })).toEqual(['amy is already at another branch then.']);
    expect(blockProblems(block({ teacherId: 'amy', startMinute: 600 }), [elsewhere, here], ctx)).toEqual([]);
  });
});

describe('Planner — a deleted task can’t come back', () => {
  const gate: PlanTask = { id: 'gate', name: 'Gate duty', defaultDuration: 30, timesPerWeek: null, days: [], requiredForAll: false, usesWorkTime: true, autoPlanned: false };
  const withTasks: PlanContext = { ...ctxOf([teacher('amy')], [cls('n1')], []), tasks: new Map([[gate.id, gate]]) };

  it('refuses a block of a task that no longer exists — “That task no longer exists.” — but not a task that does', () => {
    expect(eligibilityProblems(block({ taskId: 'gate', teacherId: 'amy', durationMinutes: 30 }), withTasks)).toEqual([]);
    expect(eligibilityProblems(block({ taskId: 'gone', teacherId: 'amy', durationMinutes: 30 }), withTasks)).toEqual(['That task no longer exists.']);
    expect(blockProblems(block({ taskId: 'gone', teacherId: 'amy', durationMinutes: 30 }), [], withTasks)).toContain('That task no longer exists.');
  });

  it('only checks tasks when it’s been given the list of tasks — without it, a task block isn’t called deleted', () => {
    const noTasks = ctxOf([teacher('amy')], [cls('n1')], []);
    expect(eligibilityProblems(block({ taskId: 'gone', teacherId: 'amy', durationMinutes: 30 }), noTasks)).toEqual([]);
  });

  it('finds the first block of a deleted task in a whole week, and says when it is (undo, redo, load)', () => {
    const week = [
      block({ taskId: 'gate', dayOfWeek: 0, startMinute: 480, durationMinutes: 30 }),
      block({ subjectId: 'math', dayOfWeek: 1, startMinute: 540 }),
      block({ taskId: 'gone', dayOfWeek: 2, startMinute: 750, durationMinutes: 30 }),
      block({ taskId: 'gone-too', dayOfWeek: 3, startMinute: 600, durationMinutes: 30 }),
    ];
    expect(deletedTaskIn(week, withTasks)).toBe('Wednesday 12:30 PM: That task no longer exists.');
    expect(deletedTaskIn(week.slice(0, 2), withTasks)).toBeNull();
    expect(deletedTaskIn(week, ctxOf([], [], []))).toBeNull(); // no task list → nothing to judge by
  });
});

describe('Planner — Auto-plan', () => {
  it('fills each class’s weekly lessons, spread over the week, with allowed and free teachers', () => {
    const ctx = ctxOf(
      [teacher('amy', { allowedSubjectIds: ['math'] }), teacher('cal', { allowedSubjectIds: ['art'] })],
      [cls('n1'), cls('n2')],
      [subj('math', { n1: 3, n2: 2 }), subj('art', { n1: 1 })],
    );
    const { placed, unplaced } = autoPlan(A, [], ctx);
    expect(unplaced).toEqual([]);
    expect(placed.filter(b => b.subjectId === 'math')).toHaveLength(5);
    expect(placed.every(b => b.teacherId === (b.subjectId === 'math' ? 'amy' : 'cal'))).toBe(true);
    // N1's three maths lessons are on three different days.
    expect(new Set(placed.filter(b => b.classroomId === 'n1' && b.subjectId === 'math').map(b => b.dayOfWeek)).size).toBe(3);
    // Nothing it placed breaks a rule against everything else.
    for (const b of placed) expect(blockProblems(b, placed.filter(o => o !== b), ctx)).toEqual([]);
  });

  it('spreads a class’s lessons over the week — five one-a-week subjects land one per day, not all on Monday', () => {
    const subjectsFive = ['math', 'english', 'malay', 'science', 'chinese'].map(id => subj(id, { n1: 1 }));
    const ctx = ctxOf([teacher('amy')], [cls('n1')], subjectsFive);
    const { placed, unplaced } = autoPlan(A, [], ctx);
    expect(unplaced).toEqual([]);
    expect(placed.map(b => b.dayOfWeek).sort()).toEqual([0, 1, 2, 3, 4]);
  });

  it('plans exactly each class’s lessons per week — never more — and refuses an extra one by hand', () => {
    // Math 1× and Art 2× a week for N1: that's 3 lessons, however much room the week has.
    const ctx = ctxOf([teacher('amy'), teacher('cal')], [cls('n1'), cls('daycare', A, { startMinute: 480, endMinute: 600 })], [subj('math', { n1: 1 }), subj('art', { n1: 2 })]);
    const { placed, load } = autoPlan(A, [], ctx);
    expect(placed.filter(b => b.subjectId === 'math')).toHaveLength(1);
    expect(placed.filter(b => b.subjectId === 'art')).toHaveLength(2);
    // A second Math lesson for N1 breaks the rule.
    const extra = block({ id: 'extra', subjectId: 'math', classroomId: 'n1', teacherId: 'cal', dayOfWeek: 4, startMinute: 660 });
    expect(blockProblems(extra, placed, ctx)).toContain('n1 has math 1× a week — that’s all planned.');
    // A class with no subjects set has nothing to plan — and says so.
    expect(load.find(l => l.classId === 'daycare')).toMatchObject({ plannedMinutes: 0, noSubjects: true });
  });

  it('never places a block that breaks a rule — class days and hours, teacher days, hours, subjects, classes and bookings anywhere', () => {
    const ctx = ctxOf([
      teacher('amy', { branchIds: [A, B], workDays: [0, 1, 2], workStartMinute: 540, workEndMinute: 660, allowedSubjectIds: ['math'] }),
      teacher('cal', { allowedClassroomIds: ['n1'] }),
      teacher('dee', { workStartMinute: null, workEndMinute: null }), // no working hours → never planned
    ], [cls('n1', A, { daysOfWeek: [0, 1, 3] }), cls('n2', A, { startMinute: 600, endMinute: 720 })], [subj('math', { n1: 3, n2: 2 }), subj('art', { n1: 2, n2: 2 })]);
    const elsewhere = block({ branchId: B, teacherId: 'amy', dayOfWeek: 0, startMinute: 540, classroomId: null });
    const { placed } = autoPlan(A, [elsewhere], ctx);
    expect(placed.length).toBeGreaterThan(0);
    for (const b of placed) expect(blockProblems(b, [elsewhere, ...placed.filter(o => o !== b)], ctx)).toEqual([]);
    expect(placed.some(b => b.teacherId === 'dee')).toBe(false);
    expect(placed.filter(b => b.classroomId === 'n1').every(b => [0, 1, 3].includes(b.dayOfWeek))).toBe(true);
    expect(placed.filter(b => b.classroomId === 'n2').every(b => b.startMinute >= 600 && b.startMinute + b.durationMinutes <= 720)).toBe(true);
  });

  it('completes a locked lesson missing its subject or teacher — at its own time, within the rules — and counts it', () => {
    const ctx = ctxOf([teacher('amy', { allowedSubjectIds: ['math'] }), teacher('cal')], [cls('n1')], [subj('math', { n1: 2 }), subj('art', { n1: 1 })]);
    const noSubject = block({ id: 'lockA', teacherId: 'amy', classroomId: 'n1', startMinute: 540, durationMinutes: 30 }); // Amy, 9 AM, 30 min — may only teach Math (1 h)
    const noTeacher = block({ id: 'lockB', subjectId: 'art', classroomId: 'n1', dayOfWeek: 1, startMinute: 600 }); // Art, Tue 10 AM
    const { completed, placed } = autoPlan(A, [noSubject, noTeacher], ctx);
    expect(completed).toEqual([
      { id: 'lockA', subjectId: 'math', teacherId: 'amy', durationMinutes: 60 }, // takes Math's own length
      { id: 'lockB', subjectId: 'art', teacherId: 'cal', durationMinutes: 60 },
    ]);
    // Math needed 2 and Art 1: the completed ones count, so only one more Math is planned.
    expect(placed.map(b => b.subjectId)).toEqual(['math']);
  });

  it('keeps a task inside its time windows — and Auto-plan plans it there', () => {
    const lunch: PlanTask = { id: 'lunch', name: 'Lunch', defaultDuration: 30, timesPerWeek: null, timesPerDay: 1, days: [], requiredForAll: true, usesWorkTime: false, autoPlanned: true, windows: [{ start: 660, end: 900 }] };
    const ctx: PlanContext = { ...ctxOf([teacher('amy', { workStartMinute: 480, workEndMinute: 1020 })], [cls('n1')], [subj('math', { n1: 1 })]), tasks: new Map([[lunch.id, lunch]]) };
    const lunches = autoPlan(A, [], ctx).placed.filter(b => b.taskId === 'lunch');
    expect(lunches).toHaveLength(5);
    expect(lunches.every(b => b.startMinute >= 660 && b.startMinute + b.durationMinutes <= 900)).toBe(true);
    expect(taskProblems({ ...lunches[0], id: 'x', startMinute: 600, dayOfWeek: 0 }, [], ctx)).toEqual(['Lunch is only between 11 AM–3 PM.']);
  });

  it('plans nothing while the branch is closed — not on a closed day, nor outside its opening hours — and Auto-plan keeps to it', () => {
    const ctx: PlanContext = { ...ctxOf([teacher('amy')], [cls('n1', A, { startMinute: 420, endMinute: 1080 })], [subj('math', { n1: 2 })]), branches: new Map([[A, { name: 'Skudai', openDays: [0, 1, 2, 3], openMinute: 540, closeMinute: 720 }]]) };
    expect(eligibilityProblems(block({ teacherId: 'amy', subjectId: 'math', classroomId: 'n1', startMinute: 540 }), ctx)).toEqual([]);
    expect(eligibilityProblems(block({ teacherId: 'amy', subjectId: 'math', classroomId: 'n1', startMinute: 480 }), ctx)).toEqual(['Skudai is open 9 AM–12 PM.']);
    expect(eligibilityProblems(block({ teacherId: 'amy', subjectId: 'math', classroomId: 'n1', startMinute: 540, dayOfWeek: 4 }), ctx)).toEqual(['Skudai is closed on Friday.']);
    const placed = autoPlan(A, [], ctx, { seed: 7 }).placed;
    expect(placed).toHaveLength(2);
    for (const b of placed) expect(b.dayOfWeek < 4 && b.startMinute >= 540 && b.startMinute + b.durationMinutes <= 720).toBe(true);
  });

  it('lets only so many do a task at the same time — e.g. 2 on lunch at once — and Auto-plan keeps to it', () => {
    const lunch: PlanTask = { id: 'lunch', name: 'Lunch', defaultDuration: 60, timesPerWeek: null, timesPerDay: 1, days: [0], requiredForAll: true, usesWorkTime: false, autoPlanned: true, windows: [{ start: 720, end: 900 }], maxAtOnce: 2 };
    const four = ['a', 'b', 'c', 'd'].map(id => teacher(id, { workStartMinute: 480, workEndMinute: 1020 }));
    const ctx: PlanContext = { ...ctxOf(four, [cls('n1')], [subj('math', { n1: 1 })]), tasks: new Map([[lunch.id, lunch]]) };
    const lunches = autoPlan(A, [], ctx).placed.filter(b => b.taskId === 'lunch');
    expect(lunches).toHaveLength(4);
    // At most 2 people at lunch at any one moment (AC-PLAN-161): each lunch plus the most others on lunch with it at once.
    for (const b of lunches) expect(mostAtOnce(b, lunches.filter(o => o !== b)) + 1).toBeLessThanOrEqual(2);
    const two = [block({ id: 'x', taskId: 'lunch', teacherId: 'a', startMinute: 720, durationMinutes: 60 }), block({ id: 'y', taskId: 'lunch', teacherId: 'b', startMinute: 720, durationMinutes: 60 })];
    expect(taskProblems(block({ id: 'z', taskId: 'lunch', teacherId: 'c', startMinute: 750, durationMinutes: 60 }), two, ctx)).toEqual(['Only 2 can have Lunch at the same time.']);
  });

  it('staggers an every-teacher task across its allowed time — not everyone at lunch at once', () => {
    const lunch: PlanTask = { id: 'lunch', name: 'Lunch', defaultDuration: 30, timesPerWeek: null, timesPerDay: 1, days: [0], requiredForAll: true, usesWorkTime: false, autoPlanned: true, windows: [{ start: 720, end: 840 }] };
    const four = ['a', 'b', 'c', 'd'].map(id => teacher(id, { workStartMinute: 480, workEndMinute: 1020 }));
    const ctx: PlanContext = { ...ctxOf(four, [cls('n1')], [subj('math', { n1: 1 })]), tasks: new Map([[lunch.id, lunch]]) };
    const starts = autoPlan(A, [], ctx, { seed: 3 }).placed.filter(b => b.taskId === 'lunch').map(b => b.startMinute);
    expect(starts).toHaveLength(4);
    expect(new Set(starts).size).toBeGreaterThan(1); // staggered
    expect(starts.every(m => m >= 720 && m + 30 <= 840)).toBe(true); // still inside 12–2 PM
  });

  it('plans times a day × days a week — twice a day on 5 days is 10 a week, each day no more than twice', () => {
    const lunch: PlanTask = { id: 'lunch', name: 'Lunch', defaultDuration: 30, timesPerWeek: 5, timesPerDay: 2, days: [], requiredForAll: true, usesWorkTime: false, autoPlanned: true };
    const ctx: PlanContext = { ...ctxOf([teacher('amy', { workStartMinute: 480, workEndMinute: 1020 })], [cls('n1')], [subj('math', { n1: 1 })]), tasks: new Map([[lunch.id, lunch]]) };
    const lunches = autoPlan(A, [], ctx).placed.filter(b => b.taskId === 'lunch');
    expect(lunches).toHaveLength(10);
    for (let d = 0; d < 5; d++) expect(lunches.filter(b => b.dayOfWeek === d)).toHaveLength(2);
    // 3 days a week: only 3 days get it.
    const three = { ...lunch, timesPerWeek: 3 };
    const placed = autoPlan(A, [], { ...ctx, tasks: new Map([[three.id, three]]) }).placed.filter(b => b.taskId === 'lunch');
    expect(new Set(placed.map(b => b.dayOfWeek)).size).toBe(3);
    expect(taskProblems({ ...placed[0], id: 'x', dayOfWeek: [0, 1, 2, 3, 4].find(d => !placed.some(b => b.dayOfWeek === d))! }, placed, { ...ctx, tasks: new Map([[three.id, three]]) })).toEqual(['amy already has Lunch on 3 days this week.']);
  });

  it('plans each task its times a week on its days — every teacher’s own, near the middle of their day — and no more (unless it’s by hand only)', () => {
    const lunch: PlanTask = { id: 'lunch', name: 'Lunch', defaultDuration: 60, timesPerWeek: 3, days: [0, 1, 2], requiredForAll: true, usesWorkTime: false, autoPlanned: true };
    const duty: PlanTask = { id: 'duty', name: 'Gate duty', defaultDuration: 30, timesPerWeek: 2, days: [], requiredForAll: false, usesWorkTime: true, autoPlanned: true };
    const byHand: PlanTask = { ...duty, id: 'hand', name: 'Assembly', autoPlanned: false };
    const tea: PlanTask = { ...duty, id: 'tea', name: 'Tea break', defaultDuration: 30, timesPerWeek: null, timesPerDay: 2, days: [4], requiredForAll: true, usesWorkTime: false };
    const ctx: PlanContext = { ...ctxOf([teacher('amy', { workStartMinute: 480, workEndMinute: 1020 }), teacher('cal', { workStartMinute: 480, workEndMinute: 1020 })], [cls('n1')], [subj('math', { n1: 1 })]), tasks: new Map([[lunch.id, lunch], [duty.id, duty], [byHand.id, byHand], [tea.id, tea]]) };
    const { placed } = autoPlan(A, [], ctx);
    const lunches = placed.filter(b => b.taskId === 'lunch');
    expect(lunches.filter(b => b.teacherId === 'amy')).toHaveLength(3);
    expect(lunches.filter(b => b.teacherId === 'cal')).toHaveLength(3);
    expect(lunches.every(b => [0, 1, 2].includes(b.dayOfWeek))).toBe(true);
    // 8 AM–5 PM: the middle is 12:30, so a 1 h lunch sits around then.
    expect(lunches.every(b => b.startMinute >= 11 * 60 && b.startMinute <= 13 * 60)).toBe(true);
    expect(placed.filter(b => b.taskId === 'duty')).toHaveLength(2);
    expect(placed.some(b => b.taskId === 'hand')).toBe(false); // "by hand only" — Auto-plan leaves it
    // Times a day: two tea breaks on Friday for each teacher — and a third is refused.
    const teas = placed.filter(b => b.taskId === 'tea');
    expect(teas.filter(b => b.teacherId === 'amy' && b.dayOfWeek === 4)).toHaveLength(2);
    expect(teas.filter(b => b.teacherId === 'cal')).toHaveLength(2);
    expect(taskProblems({ ...teas[0], id: 'x', startMinute: 900 }, placed, ctx)).toEqual([`${teas[0].teacherId} already has Tea break 2× on Friday.`]);
    for (const b of placed) expect(blockProblems(b, placed.filter(o => o !== b), ctx)).toEqual([]);
    // A fourth lunch for Amy, or one on Thursday, is refused.
    expect(taskProblems({ ...lunches[0], id: 'x', dayOfWeek: 3 }, placed, ctx)).toEqual(['Lunch is only on Mon, Tue, Wed.']);
    expect(taskProblems({ ...lunches.find(b => b.teacherId === 'amy')!, id: 'x' }, placed, ctx)).toEqual([`amy already has Lunch 1× on ${['Monday', 'Tuesday', 'Wednesday'][lunches.find(b => b.teacherId === 'amy')!.dayOfWeek]}.`]);
  });

  it('plans differently from run to run (by seed) — every plan within the rules, the same seed the same plan', () => {
    const ctx = ctxOf([teacher('amy'), teacher('cal'), teacher('dee')], [cls('n1'), cls('n2')], [subj('math', { n1: 2, n2: 2 }), subj('art', { n1: 2, n2: 2 }), subj('music', { n1: 1, n2: 1 })]);
    const key = (seed: number) => JSON.stringify(autoPlan(A, [], ctx, { seed }).placed.map(b => [b.dayOfWeek, b.startMinute, b.classroomId, b.subjectId, b.teacherId]));
    const plans = new Set([1, 2, 3, 4, 5].map(key));
    expect(plans.size).toBeGreaterThan(1);
    expect(key(7)).toBe(key(7));
    for (const seed of [1, 2, 3]) {
      const { placed } = autoPlan(A, [], ctx, { seed });
      for (const b of placed) expect(blockProblems(b, placed.filter(o => o !== b), ctx)).toEqual([]);
    }
  });

  it('counts lessons already planned, and keeps clear of a teacher’s time at another branch', () => {
    const ctx = ctxOf([teacher('amy', { branchIds: [A, B], workDays: [0], workStartMinute: 480, workEndMinute: 600 })], [cls('n1')], [subj('math', { n1: 2 })]);
    const already = block({ teacherId: 'amy', subjectId: 'math', classroomId: 'n1', startMinute: 480 });
    const elsewhere = block({ branchId: B, teacherId: 'amy', startMinute: 540 });
    const { placed, unplaced } = autoPlan(A, [already, elsewhere], ctx);
    expect(placed).toEqual([]); // Monday 8–10 is used up: 8–9 here, 9–10 at the other branch
    expect(unplaced).toEqual([{ classId: 'n1', className: 'n1', subjectId: 'math', subjectName: 'math', missing: 1, code: 'NO_FREE_TIME', reason: 'No free time when an allowed teacher is working and the class is free.' }]);
  });

  it('says why a lesson can’t be planned when no teacher at the branch may teach it', () => {
    const ctx = ctxOf([teacher('ben', { branchIds: [B] })], [cls('n1')], [subj('math', { n1: 1 })]);
    expect(autoPlan(A, [], ctx).unplaced[0].reason).toBe('No teacher at this branch is allowed to teach it.');
  });
});

describe('Planner — staff who aren’t planned (BR-PLAN-62, 63; ADR 0039)', () => {
  // Lea has left; Kim is a cook, switched off in Staff to plan. Neither is in the context's teachers (planContext leaves them out).
  const notPlanned = new Map([['lea', { name: 'Lea', reason: 'left' as const }], ['kim', { name: 'Kim', reason: 'excluded' as const }]]);
  const ctx: PlanContext = { ...ctxOf([teacher('amy', { allowedSubjectIds: ['math'] })], [cls('n1')], [subj('math', { n1: 2 })]), notPlanned };

  it('refuses a block on someone who has left or isn’t planned, with the reason — as main teacher or added to a task', () => {
    expect(eligibilityProblems(block({ teacherId: 'lea' }), ctx)).toEqual(['Lea has left.']);
    expect(eligibilityProblems(block({ teacherId: 'kim' }), ctx)).toEqual(['Kim isn’t planned (Details → Staff to plan).']);
    expect(eligibilityProblems(block({ taskId: 'duty', teacherId: 'amy', assignedTeacherIds: ['lea', 'kim'] }), ctx))
      .toEqual(['Lea has left.', 'Kim isn’t planned (Details → Staff to plan).']);
    expect(blockProblems(block({ teacherId: 'lea' }), [], ctx)[0]).toBe('Lea has left.');
  });

  it('keeps the old “isn’t available any more” for an id with no staff record, or when it isn’t told who isn’t planned', () => {
    expect(eligibilityProblems(block({ teacherId: 'ghost' }), ctx)).toEqual(['That teacher isn’t available any more.']);
    expect(eligibilityProblems(block({ teacherId: 'lea' }), { ...ctx, notPlanned: undefined })).toEqual(['That teacher isn’t available any more.']);
  });

  it('still names someone who isn’t planned in a clash or a task count, instead of “That teacher”', () => {
    const leasLesson = block({ id: 'x', teacherId: 'lea', startMinute: 480 });
    expect(clashProblems(block({ teacherId: 'lea', startMinute: 510 }), [leasLesson], ctx)).toEqual(['Lea is already booked then.']);
    const lunch: PlanTask = { id: 'lunch', name: 'Lunch', defaultDuration: 30, timesPerWeek: null, timesPerDay: 1, days: [], requiredForAll: true, usesWorkTime: false, autoPlanned: true };
    const withLunch: PlanContext = { ...ctx, tasks: new Map([[lunch.id, lunch]]) };
    const hadLunch = block({ id: 'l1', taskId: 'lunch', teacherId: 'lea', startMinute: 720, durationMinutes: 30 });
    expect(taskProblems(block({ taskId: 'lunch', teacherId: 'lea', startMinute: 780, durationMinutes: 30 }), [hadLunch], withLunch)).toEqual(['Lea already has Lunch 1× on Monday.']);
  });

  it('Auto-plan places no lesson and no everyone’s-lunch on someone who isn’t planned', () => {
    const lunch: PlanTask = { id: 'lunch', name: 'Lunch', defaultDuration: 30, timesPerWeek: null, timesPerDay: 1, days: [0], requiredForAll: true, usesWorkTime: false, autoPlanned: true };
    const { placed } = autoPlan(A, [], { ...ctx, tasks: new Map([[lunch.id, lunch]]) }, { seed: 5 });
    expect(placed.filter(b => b.subjectId === 'math')).toHaveLength(2);
    expect(placed.filter(b => b.taskId === 'lunch').map(b => b.teacherId)).toEqual(['amy']);
    expect(placed.flatMap(b => [b.teacherId, ...(b.assignedTeacherIds ?? [])]).filter(id => id === 'lea' || id === 'kim')).toEqual([]);
  });
});
