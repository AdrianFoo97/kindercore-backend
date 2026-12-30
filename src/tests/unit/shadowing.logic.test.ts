import { describe, it, expect } from 'vitest';
import { MAX_SHADOWED, liveLinks, shadowChanges, shadowProblem, type ShadowPerson } from '../../services/planner/shadowing.logic.js';
import { shadowLessons, type Lookups, type PublishedTimetable } from '../../services/planner/staffTimetable.logic.js';

// Shadowing (requirements/operations-planner.md §14, BR-PLAN-130 to 147; ADR 0079) — the server's rules, with no database:
// who may be in A's list, which stored links count, what a save changes, and that only lessons ever reach the shadower.

const people = new Map<string, ShadowPerson>([
  ['a1', { name: 'A1', current: true }], ['b1', { name: 'B1', current: true }], ['b2', { name: 'B2', current: true }],
  ['b3', { name: 'B3', current: true }], ['b4', { name: 'B4', current: true }], ['gone', { name: 'Leaver', current: false }],
]);
const a1 = { id: 'a1', ...people.get('a1')! };

describe('Shadowing — who A may shadow (BR-PLAN-133, 134)', () => {
  it('takes up to 3 colleagues, and refuses a fourth with the agreed words — never trimming the list', () => {
    expect(MAX_SHADOWED).toBe(3);
    expect(shadowProblem(a1, ['b1', 'b2', 'b3'], [], people)).toBeNull();
    expect(shadowProblem(a1, ['b1', 'b2', 'b3', 'b4'], ['b1', 'b2', 'b3'], people)).toBe('A1 already shadows 3 people. Remove one first.');
  });

  it('refuses A themselves, the same person twice, a leaver, someone unknown, and any list from an A who has left', () => {
    expect(shadowProblem(a1, ['a1'], [], people)).toBe('A1 can’t shadow themselves.');
    expect(shadowProblem(a1, ['b1', 'b1'], [], people)).toBe('B1 is chosen twice.');
    expect(shadowProblem(a1, ['gone'], [], people)).toBe('Leaver has left, so they can’t be shadowed.');
    expect(shadowProblem(a1, ['nobody'], [], people)).toMatch(/isn’t a staff member any more/);
    expect(shadowProblem({ id: 'gone', name: 'Leaver', current: false }, ['b1'], [], people)).toBe('Leaver has left, so they can’t shadow anyone.');
    // An empty list is how every link is removed.
    expect(shadowProblem(a1, [], ['b1'], people)).toBeNull();
  });

  it('applies the cap only when adding: 4 live links after a cancelled leaving still save while nobody new is added (§14.6)', () => {
    const four = ['b1', 'b2', 'b3', 'b4'];
    expect(shadowProblem(a1, four, four, people)).toBeNull();
    expect(shadowProblem(a1, ['b1', 'b2', 'b3'], four, people)).toBeNull();
  });
});

describe('Shadowing — which links count, and what a save changes (BR-PLAN-142, 145)', () => {
  it('skips every link where either person has left, as A or as B', () => {
    const links = [{ teacherId: 'a1', shadowedTeacherId: 'b1' }, { teacherId: 'a1', shadowedTeacherId: 'gone' }, { teacherId: 'gone', shadowedTeacherId: 'b1' }];
    expect(liveLinks(links, people)).toEqual([{ teacherId: 'a1', shadowedTeacherId: 'b1' }]);
  });

  it('adds the new, removes only live links no longer listed, and keeps the rest (and a leaver’s hidden link) as they are', () => {
    expect(shadowChanges(['b1', 'b2'], ['b2', 'b3'])).toEqual({ add: ['b3'], remove: ['b1'] });
    expect(shadowChanges(['b1'], ['b1'])).toEqual({ add: [], remove: [] });
    // `live` never holds the leaver, so their row is never in `remove`: it comes back if the leaving is undone.
    expect(shadowChanges(['b1'], []).remove).not.toContain('gone');
  });
});

describe('Shadowing — only a colleague’s published lessons reach the shadower (BR-PLAN-136)', () => {
  const l: Lookups = {
    subjects: new Map([['math', { name: 'Math', color: '#f00' }]]),
    classes: new Map([['n1', { name: 'N1' }]]),
    tasks: new Map([['lunch', { name: 'Lunch Break', color: '#22c55e', icon: 'utensils' }], ['duty', { name: 'Gate duty', color: '#64748b', icon: null }]]),
    staff: new Map([['b1', { name: 'B1' }]]),
  };
  const block = (over: Partial<PublishedTimetable['blocks'][number]>) => ({ dayOfWeek: 0, startMinute: 540, durationMinutes: 60, teacherId: 'b1', assignedTeacherIds: null, subjectId: null, taskId: null, classroomId: null, ...over });
  const north: PublishedTimetable = { branchId: 'n', branchName: 'North', name: 'Term 1', publishedAt: null, hours: { openMinute: null, closeMinute: null }, blocks: [
    block({ subjectId: 'math', classroomId: 'n1' }),
    block({ taskId: 'lunch', startMinute: 720 }),
    block({ taskId: 'duty', startMinute: 480, durationMinutes: 15 }),
    block({ teacherId: 'someone-else', subjectId: 'math', classroomId: 'n1', startMinute: 600 }),
  ] };

  it('leaves out lunch and every task, and anyone else’s lessons', () => {
    expect(shadowLessons('b1', [north], l)).toEqual([
      { dayOfWeek: 0, startMinute: 540, durationMinutes: 60, title: 'Math', color: '#f00', classId: 'n1', className: 'N1', branchName: 'North' },
    ]);
  });

  it('sends only the listed fields — no kind or icon, nothing a later MyBlock field could add', () => {
    const [lesson] = shadowLessons('b1', [north], l);
    expect(Object.keys(lesson).sort()).toEqual(['branchName', 'classId', 'className', 'color', 'dayOfWeek', 'durationMinutes', 'startMinute', 'title']);
  });
});
