import { describe, it, expect } from 'vitest';
import {
  currentPeriodOf, dayOneOf, groupOf, groupTasks, hasStarted, isOverdue, spanOf, summaryOf, type GroupKey, type Joiner,
} from '../../services/onboardingDates.logic.js';
import type { ChecklistProgressItem } from '../../services/checklist.logic.js';

// Staff onboarding by week and month (FB-109; ADR 0043; staff-onboarding.md BR-ONB-4 to 19, 36 to 38). The server works out
// every date. "J" is the joiner of the acceptance criteria: start date Monday 4 January 2027.

const J: Joiner = { startDay: '2027-01-04', tasksCreatedOn: null };
const task = (when: ChecklistProgressItem['when'], done = false, name = String(when ?? 'any')): ChecklistProgressItem =>
  ({ task: name, done, ...(when === undefined ? {} : { when }) });

describe('Staff onboarding dates — when each period runs', () => {
  it('gives J’s periods the dates of the requirement (AC-ONB-3)', () => {
    const d = '2027-01-04';
    expect(spanOf('beforeStart', d)).toEqual({ start: null, due: '2027-01-03' });
    expect(spanOf('firstDay', d)).toEqual({ start: '2027-01-04', due: '2027-01-04' });
    expect(spanOf('week1', d)).toEqual({ start: '2027-01-04', due: '2027-01-10' });
    expect(spanOf('week2', d)).toEqual({ start: '2027-01-11', due: '2027-01-17' });
    expect(spanOf('month1', d)).toEqual({ start: '2027-01-18', due: '2027-02-03' });
    expect(spanOf('month2', d)).toEqual({ start: '2027-02-04', due: '2027-03-03' });
    expect(spanOf('month3', d)).toEqual({ start: '2027-03-04', due: '2027-04-03' });
    expect(spanOf(45, d)).toEqual({ start: '2027-02-10', due: '2027-02-17' });
    expect(spanOf('any', d)).toEqual({ start: null, due: null });
  });

  it('opens a day number the week before it is due, never before day 1 — for Day 1, 7, 8 and 365', () => {
    const d = '2027-01-04';
    expect(spanOf(1, d)).toEqual({ start: '2027-01-04', due: '2027-01-04' });
    expect(spanOf(7, d)).toEqual({ start: '2027-01-04', due: '2027-01-10' });
    expect(spanOf(8, d)).toEqual({ start: '2027-01-04', due: '2027-01-11' });
    expect(spanOf(9, d)).toEqual({ start: '2027-01-05', due: '2027-01-12' });
    expect(spanOf(365, d)).toEqual({ start: '2027-12-27', due: '2028-01-03' });
  });

  it('ends a month on the day before the same date next month, keeping to the month’s last day for starts on the 29th to 31st (AC-ONB-4)', () => {
    const months = (d: string) => (['month1', 'month2', 'month3'] as const).map(k => spanOf(k, d));
    expect(months('2027-01-31')).toEqual([
      { start: '2027-02-14', due: '2027-02-27' }, { start: '2027-02-28', due: '2027-03-30' }, { start: '2027-03-31', due: '2027-04-29' },
    ]);
    expect(months('2027-01-30')).toEqual([
      { start: '2027-02-13', due: '2027-02-27' }, { start: '2027-02-28', due: '2027-03-29' }, { start: '2027-03-30', due: '2027-04-29' },
    ]);
    expect(months('2027-01-29')).toEqual([
      { start: '2027-02-12', due: '2027-02-27' }, { start: '2027-02-28', due: '2027-03-28' }, { start: '2027-03-29', due: '2027-04-28' },
    ]);
    // A leap year: Month 1 from 31 January 2028 ends 28 February, Month 2 starts on the 29th.
    expect(months('2028-01-31').slice(0, 2)).toEqual([{ start: '2028-02-14', due: '2028-02-28' }, { start: '2028-02-29', due: '2028-03-30' }]);
  });
});

describe('Staff onboarding dates — day 1 and Before start', () => {
  it('counts from the start date for a normal joiner, and from the day tasks were created for someone who had already started (AC-ONB-10)', () => {
    expect(dayOneOf(J)).toBe('2027-01-04');
    expect(dayOneOf({ startDay: '2024-05-01', tasksCreatedOn: '2027-01-04' })).toBe('2027-01-04');
    // Created in advance of a later start: the start date is still day 1.
    expect(dayOneOf({ startDay: '2027-02-01', tasksCreatedOn: '2027-01-04' })).toBe('2027-02-01');
  });

  it('reads Before start as Any time for someone given tasks after they started, and as the day before the start otherwise (AC-ONB-37)', () => {
    const late = { startDay: '2024-05-01', tasksCreatedOn: '2027-01-04' };
    expect(groupOf('beforeStart', late)).toBe('any');
    const ahead = { startDay: '2027-02-01', tasksCreatedOn: '2027-01-04' };
    expect(groupOf('beforeStart', ahead)).toBe('beforeStart');
    expect(spanOf(groupOf('beforeStart', ahead), dayOneOf(ahead)).due).toBe('2027-01-31');
    expect(groupOf('beforeStart', J)).toBe('beforeStart');
    expect(groupOf(undefined, J)).toBe('any');
    expect(groupOf('week2', late)).toBe('week2');
  });

  it('never makes a late joiner’s Before start task overdue (AC-ONB-37)', () => {
    const late = { startDay: '2024-05-01', tasksCreatedOn: '2027-01-04' };
    const [g] = groupTasks({ hr: [task('beforeStart')] }, late, '2028-06-01');
    expect(g).toMatchObject({ key: 'any', due: null, state: 'any' });
    expect(g.tasks[0].overdue).toBe(false);
  });
});

describe('Staff onboarding dates — overdue', () => {
  it('makes an unticked task overdue from the day after its due date, and a ticked one never (AC-ONB-5)', () => {
    const week1 = spanOf('week1', '2027-01-04');
    expect(isOverdue(false, week1, '2027-01-10')).toBe(false);
    expect(isOverdue(false, week1, '2027-01-11')).toBe(true);
    expect(isOverdue(true, week1, '2027-01-12')).toBe(false);
    expect(isOverdue(false, spanOf('any', '2027-01-04'), '2028-01-04')).toBe(false); // AC-ONB-7
  });

  it('makes Before start, Week 1 and Week 2 overdue at once for someone added after the start (AC-ONB-11)', () => {
    const groups = groupTasks({ hr: [task('beforeStart'), task('week1'), task('week2'), task('month1')] }, J, '2027-01-20');
    expect(Object.fromEntries(groups.map(g => [String(g.key), g.state]))).toEqual({ beforeStart: 'overdue', week1: 'overdue', week2: 'overdue', month1: 'open' });
  });

  it('shows Before start first and open before the start, and overdue from day 1 (AC-ONB-36)', () => {
    const lists = { hr: [task('week1'), task('beforeStart')] };
    const before = groupTasks(lists, J, '2026-12-20');
    expect(before[0]).toMatchObject({ key: 'beforeStart', state: 'open', due: '2027-01-03' });
    expect(before[1]).toMatchObject({ key: 'week1', state: 'later' });
    expect(groupTasks(lists, J, '2027-01-04')[0]).toMatchObject({ key: 'beforeStart', state: 'overdue' });
  });

  it('marks nothing overdue before the start date (AC-ONB-8)', () => {
    const groups = groupTasks({ hr: [task('firstDay'), task('week1'), task('month2')] }, J, '2026-12-20');
    expect(groups.flatMap(g => g.tasks).some(t => t.overdue)).toBe(false);
  });
});

describe('Staff onboarding dates — the page’s order', () => {
  it('puts overdue first, then open by due date, then Any time, then later by date, then all-ticked periods (AC-ONB-12)', () => {
    const hr = [task('firstDay', true, 'Welcome'), task('week1', false, 'IC copy'), task('month3'), task('month1'), task(undefined, false, 'Handbook')];
    const own = [task('week2', false, 'Meet buddy'), task('month2'), task('week1', true, 'Tour')];
    const order: GroupKey[] = groupTasks({ hr, own }, J, '2027-01-12').map(g => g.key);
    expect(order).toEqual(['week1', 'week2', 'any', 'month1', 'month2', 'month3', 'firstDay']);
  });

  it('keeps each task’s list, its place in that list and its Settings order inside the period', () => {
    const hr = [task('week1', false, 'A'), task('month1', false, 'B'), task('week1', false, 'C')];
    const own = [task('week1', false, 'D')];
    const [week1] = groupTasks({ hr, own }, J, '2027-01-05');
    expect(week1.tasks.map(t => [t.task, t.list, t.index])).toEqual([['A', 'hr', 0], ['C', 'hr', 2], ['D', 'own', 0]]);
  });
});

describe('Staff onboarding dates — HR’s list row', () => {
  it('names the period they are in now, at each boundary', () => {
    const at = (today: string) => currentPeriodOf(J, today);
    expect(at('2027-01-03')).toEqual({ kind: 'startsOn', day: '2027-01-04' });
    expect(at('2027-01-04')).toEqual({ kind: 'in', key: 'firstDay' });
    expect(at('2027-01-05')).toEqual({ kind: 'in', key: 'week1' });
    expect(at('2027-01-10')).toEqual({ kind: 'in', key: 'week1' });
    expect(at('2027-01-11')).toEqual({ kind: 'in', key: 'week2' });
    expect(at('2027-01-18')).toEqual({ kind: 'in', key: 'month1' });
    expect(at('2027-02-03')).toEqual({ kind: 'in', key: 'month1' });
    expect(at('2027-02-04')).toEqual({ kind: 'in', key: 'month2' });
    expect(at('2027-04-03')).toEqual({ kind: 'in', key: 'month3' });
    expect(at('2027-04-04')).toEqual({ kind: 'afterMonth3' });
  });

  it('gives Week 2, next due 17 January and the overdue counts per list (AC-ONB-27)', () => {
    const lists = { hr: [task('week1'), task('week1', true)], own: [task('week1'), task('week1'), task('week2')] };
    expect(summaryOf(lists, J, '2027-01-12')).toEqual({
      period: { kind: 'in', key: 'week2' }, nextDue: '2027-01-17',
      overdue: { hr: 1, own: 2 }, done: { hr: 1, own: 0 }, total: { hr: 2, own: 3 },
    });
  });

  it('is on track with the next due date 3 March when only Month 2 and Month 3 are left (AC-ONB-28)', () => {
    const lists = { hr: [task('week1', true), task('month2')], own: [task('month3')] };
    const s = summaryOf(lists, J, '2027-01-20');
    expect(s.nextDue).toBe('2027-03-03');
    expect(s.overdue).toEqual({ hr: 0, own: 0 });
  });

  it('has no next due date when only Any time tasks are left, and knows whether day 1 has come', () => {
    expect(summaryOf({ hr: [task(undefined)], own: [] }, J, '2027-01-12').nextDue).toBeNull();
    expect(hasStarted(J, '2027-01-03')).toBe(false);
    expect(hasStarted(J, '2027-01-04')).toBe(true);
  });
});
