import { describe, it, expect } from 'vitest';
import {
  currentPeriodOf, dayOneOf, groupOf, groupTasks, hasStarted, isOverdue, spanOf, summaryOf, type GroupKey, type Joiner,
} from '../../services/onboardingDates.logic.js';
import type { ChecklistProgressItem } from '../../services/checklist.logic.js';

// Staff onboarding by day, week and month (FB-109, FB-141; ADR 0043, 0062; staff-onboarding.md BR-ONB-4 to 19, 36 to 38,
// 52 to 60). The server works out every date. "J" is the joiner of the acceptance criteria: start date Monday 4 January
// 2027; "K" starts Sunday 31 January 2027. Groups are keyed by meaning: First day and Day 1 are both 'day1'.

const J: Joiner = { startDay: '2027-01-04', tasksCreatedOn: null };
const K: Joiner = { startDay: '2027-01-31', tasksCreatedOn: null };
const task = (when: ChecklistProgressItem['when'], done = false, name = String(when ?? 'any')): ChecklistProgressItem =>
  ({ task: name, done, ...(when === undefined ? {} : { when }) });

describe('Staff onboarding dates — when each period runs', () => {
  it('gives J’s periods the dates of the requirement — First day is Day 1, and Month 1 now opens on day 1 with the same due date (AC-ONB-3, 47)', () => {
    const d = '2027-01-04';
    expect(spanOf('beforeStart', d)).toEqual({ start: null, due: '2027-01-03' });
    expect(spanOf('day1', d)).toEqual({ start: '2027-01-04', due: '2027-01-04' });
    expect(spanOf('week1', d)).toEqual({ start: '2027-01-04', due: '2027-01-10' });
    expect(spanOf('week2', d)).toEqual({ start: '2027-01-11', due: '2027-01-17' });
    // It opened on 18 January before FB-141 (BR-ONB-54, 58).
    expect(spanOf('month1', d)).toEqual({ start: '2027-01-04', due: '2027-02-03' });
    expect(spanOf('month2', d)).toEqual({ start: '2027-02-04', due: '2027-03-03' });
    expect(spanOf('month3', d)).toEqual({ start: '2027-03-04', due: '2027-04-03' });
    expect(spanOf('day45', d)).toEqual({ start: '2027-02-10', due: '2027-02-17' });
    expect(spanOf('any', d)).toEqual({ start: null, due: null });
  });

  it('opens a Day N task the week before it is due, never before day 1 — for Day 1, 7, 8, 9 and 365 (BR-ONB-52)', () => {
    const d = '2027-01-04';
    expect(spanOf('day1', d)).toEqual({ start: '2027-01-04', due: '2027-01-04' });
    expect(spanOf('day7', d)).toEqual({ start: '2027-01-04', due: '2027-01-10' });
    expect(spanOf('day8', d)).toEqual({ start: '2027-01-04', due: '2027-01-11' });
    expect(spanOf('day9', d)).toEqual({ start: '2027-01-05', due: '2027-01-12' });
    expect(spanOf('day365', d)).toEqual({ start: '2027-12-27', due: '2028-01-03' });
  });

  it('ends a month on the day before the same date next month, keeping to the month’s last day for starts on the 29th to 31st (AC-ONB-4)', () => {
    const months = (d: string) => (['month1', 'month2', 'month3'] as const).map(k => spanOf(k, d));
    expect(months('2027-01-31')).toEqual([
      { start: '2027-01-31', due: '2027-02-27' }, { start: '2027-02-28', due: '2027-03-30' }, { start: '2027-03-31', due: '2027-04-29' },
    ]);
    expect(months('2027-01-30')).toEqual([
      { start: '2027-01-30', due: '2027-02-27' }, { start: '2027-02-28', due: '2027-03-29' }, { start: '2027-03-30', due: '2027-04-29' },
    ]);
    expect(months('2027-01-29')).toEqual([
      { start: '2027-01-29', due: '2027-02-27' }, { start: '2027-02-28', due: '2027-03-28' }, { start: '2027-03-29', due: '2027-04-28' },
    ]);
    // A leap year: Month 1 from 31 January 2028 ends 28 February, Month 2 starts on the 29th.
    expect(months('2028-01-31').slice(0, 2)).toEqual([{ start: '2028-01-31', due: '2028-02-28' }, { start: '2028-02-29', due: '2028-03-30' }]);
  });
});

describe('Staff onboarding dates — any day, week or month (FB-141)', () => {
  it('gives J’s Week 3, Week 6, Month 1, Month 9, Month 12, Week 52 and Day 45 the dates of the requirement (AC-ONB-42)', () => {
    const d = J.startDay;
    expect(spanOf('week3', d)).toEqual({ start: '2027-01-18', due: '2027-01-24' });
    expect(spanOf('week6', d)).toEqual({ start: '2027-02-08', due: '2027-02-14' });
    expect(spanOf('month1', d)).toEqual({ start: '2027-01-04', due: '2027-02-03' });
    expect(spanOf('month9', d)).toEqual({ start: '2027-09-04', due: '2027-10-03' });
    expect(spanOf('month12', d)).toEqual({ start: '2027-12-04', due: '2028-01-03' });
    expect(spanOf('week52', d)).toEqual({ start: '2027-12-27', due: '2028-01-02' });
    expect(spanOf('day45', d).due).toBe('2027-02-17');
  });

  it('gives K, who starts on 31 January, Week 6 from 7 to 13 March and months that keep to the month’s last day (AC-ONB-43)', () => {
    const d = K.startDay;
    expect(spanOf('week6', d)).toEqual({ start: '2027-03-07', due: '2027-03-13' });
    expect(spanOf('month1', d).due).toBe('2027-02-27');
    expect(spanOf('month9', d)).toEqual({ start: '2027-09-30', due: '2027-10-30' });
    expect(spanOf('month12', d)).toEqual({ start: '2027-12-31', due: '2028-01-30' });
  });

  it('puts First day and Day 1 in one group, and keeps Week 1 and Day 7 apart (BR-ONB-56, 59)', () => {
    expect([groupOf('firstDay', J), groupOf(1, J), groupOf(45, J), groupOf('week1', J), groupOf(7, J)]).toEqual(['day1', 'day1', 'day45', 'week1', 'day7']);
    const groups = groupTasks({ hr: [task('firstDay', false, 'Welcome')], own: [task(1, false, 'Tour'), task(7, false, 'Buddy'), task('week1', false, 'IC')] }, J, '2026-12-20');
    expect(groups.map(g => [g.key, g.tasks.map(t => t.task)])).toEqual([['day1', ['Welcome', 'Tour']], ['week1', ['IC']], ['day7', ['Buddy']]]);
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
  it('puts overdue first, then open by due date, then Any time, then later by date, then all-ticked periods — Month 1 open from day 1 (AC-ONB-12)', () => {
    const hr = [task('firstDay', true, 'Welcome'), task('week1', false, 'IC copy'), task('month3'), task('month1'), task(undefined, false, 'Handbook')];
    const own = [task('week2', false, 'Meet buddy'), task('month2'), task('week1', true, 'Tour')];
    const order: GroupKey[] = groupTasks({ hr, own }, J, '2027-01-12').map(g => g.key);
    // Month 1 opened on day 1 (BR-ONB-54), so on 12 January it is open, after Week 2 (due first).
    expect(order).toEqual(['week1', 'week2', 'month1', 'any', 'month2', 'month3', 'day1']);
  });

  it('keeps each task’s list, its place in that list and its Settings order inside the period', () => {
    const hr = [task('week1', false, 'A'), task('month1', false, 'B'), task('week1', false, 'C')];
    const own = [task('week1', false, 'D')];
    const [week1] = groupTasks({ hr, own }, J, '2027-01-05');
    expect(week1.tasks.map(t => [t.task, t.list, t.index])).toEqual([['A', 'hr', 0], ['C', 'hr', 2], ['D', 'own', 0]]);
  });
});

describe('Staff onboarding dates — overlapping periods and ties (FB-141)', () => {
  it('opens Week 3 and Month 1 together on 20 January, Week 3 (due 24 January) above Month 1, each task in one group — and on 25 January only the Week 3 task is overdue (AC-ONB-44)', () => {
    const lists = { own: [task('month1', false, 'Probation goals'), task('week3', false, 'Shadow a class')] };
    const on20 = groupTasks(lists, J, '2027-01-20');
    expect(on20.map(g => [g.key, g.state, g.due, g.tasks.map(t => t.task)])).toEqual([
      ['week3', 'open', '2027-01-24', ['Shadow a class']], ['month1', 'open', '2027-02-03', ['Probation goals']],
    ]);
    const on25 = groupTasks(lists, J, '2027-01-25');
    expect(on25.flatMap(g => g.tasks).map(t => [t.task, t.overdue])).toEqual([['Shadow a class', true], ['Probation goals', false]]);
  });

  it('puts Week 1 above Day 7, Month 1 above Day 31 and Month 12 above Day 365 when they are due the same day (AC-ONB-45)', () => {
    const order = (whens: ChecklistProgressItem['when'][]) => groupTasks({ hr: whens.map(w => task(w)) }, J, '2026-12-20').map(g => [g.key, g.due]);
    expect(order([7, 'week1'])).toEqual([['week1', '2027-01-10'], ['day7', '2027-01-10']]);
    expect(order([31, 'month1'])).toEqual([['month1', '2027-02-03'], ['day31', '2027-02-03']]);
    expect(order([365, 'month12'])).toEqual([['month12', '2028-01-03'], ['day365', '2028-01-03']]);
  });

  it('shows J’s unticked Month 1 tasks as open on her first day, with the First day and Week 1 ones, due 3 February and overdue from 4 February (AC-ONB-49)', () => {
    const lists = { own: [task('month1', false, 'Goals'), task('firstDay', false, 'Tour'), task('week1', false, 'Handbook')] };
    expect(groupTasks(lists, J, '2027-01-04').map(g => [g.key, g.state])).toEqual([['day1', 'open'], ['week1', 'open'], ['month1', 'open']]);
    const month1 = (today: string) => groupTasks({ own: [task('month1')] }, J, today)[0];
    expect([month1('2027-02-03').due, month1('2027-02-03').tasks[0].overdue]).toEqual(['2027-02-03', false]);
    expect(month1('2027-02-04').tasks[0].overdue).toBe(true);
  });
});

describe('Staff onboarding dates — HR’s list row', () => {
  it('names the period they are in: Starts on before day 1, First day on it, then the week of onboarding — day 9 Week 2, day 38 Week 6, day 200 Week 29 (AC-ONB-46)', () => {
    const at = (today: string) => currentPeriodOf(J, today, groupTasks({ hr: [task('month12')] }, J, today));
    expect(at('2026-12-20')).toEqual({ kind: 'startsOn', day: '2027-01-04' });
    expect(at('2027-01-03')).toEqual({ kind: 'startsOn', day: '2027-01-04' });
    expect(at('2027-01-04')).toEqual({ kind: 'firstDay' });
    expect(at('2027-01-05')).toEqual({ kind: 'week', n: 1 });
    expect(at('2027-01-10')).toEqual({ kind: 'week', n: 1 });
    expect(at('2027-01-11')).toEqual({ kind: 'week', n: 2 });
    expect(at('2027-01-12')).toEqual({ kind: 'week', n: 2 });
    expect(at('2027-02-10')).toEqual({ kind: 'week', n: 6 });
    expect(at('2027-07-22')).toEqual({ kind: 'week', n: 29 });
  });

  it('reads “After Month 3” once every dated period in both lists has ended, and “After Week 8” when Week 8 ended last (AC-ONB-46)', () => {
    const at = (lists: Parameters<typeof groupTasks>[0], today: string) => currentPeriodOf(J, today, groupTasks(lists, J, today));
    const toMonth3 = { hr: [task('beforeStart'), task('week1', true)], own: [task('month3'), task(undefined)] };
    expect(at(toMonth3, '2027-04-03')).toEqual({ kind: 'week', n: 13 });
    expect(at(toMonth3, '2027-04-04')).toEqual({ kind: 'after', key: 'month3' });
    const toWeek8 = { hr: [task('week8')], own: [task('firstDay', true)] };
    expect(at(toWeek8, '2027-02-28')).toEqual({ kind: 'week', n: 8 });
    expect(at(toWeek8, '2027-03-01')).toEqual({ kind: 'after', key: 'week8' });
    // A tie for the last period: BR-ONB-56's order names it — Month 12 before Day 365.
    expect(at({ hr: [task(365), task('month12')] }, '2028-01-04')).toEqual({ kind: 'after', key: 'month12' });
  });

  it('stays “Week N” with only Any time and Before start tasks (AC-ONB-46)', () => {
    const lists = { hr: [task('beforeStart'), task(undefined)], own: [task(undefined)] };
    expect(currentPeriodOf(J, '2027-02-10', groupTasks(lists, J, '2027-02-10'))).toEqual({ kind: 'week', n: 6 });
    expect(currentPeriodOf(J, '2027-02-10', [])).toEqual({ kind: 'week', n: 6 });
  });

  it('gives Week 2, next due 17 January and the overdue counts per list (AC-ONB-27)', () => {
    const lists = { hr: [task('week1'), task('week1', true)], own: [task('week1'), task('week1'), task('week2')] };
    expect(summaryOf(lists, J, '2027-01-12')).toEqual({
      period: { kind: 'week', n: 2 }, nextDue: '2027-01-17',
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
