import type { ChecklistProgressItem, When, WhenPeriod } from './checklist.logic.js';
import { addDays } from './schoolEvents.logic.js';
import { addMonthsClamped } from './seniority.logic.js';

// Staff onboarding due dates (FB-109; ADR 0043; BR-ONB-4 to 19, 36 to 38). The server works out every date here, in one
// place; screens only put days ('YYYY-MM-DD', Malaysia) into words. Nothing here reads the database or the clock.

/** A group's key: a period, a day number, or Any time. */
export type GroupKey = WhenPeriod | number | 'any';
export type GroupState = 'overdue' | 'open' | 'any' | 'later' | 'done';
export type ListName = 'hr' | 'own';

export interface Span {
  /** First day of the period; null for Before start (open since onboarding was set up) and Any time. */
  start: string | null;
  /** Last day it's due by (end of that day, Malaysia time); null for Any time. */
  due: string | null;
}

export interface Joiner {
  /** Their start date as a Malaysian day (Join Date, the time of day ignored — BR-ONB-4). */
  startDay: string;
  /** The day "Create Onboarding Tasks" set them up, when it did (BR-ONB-14); null for a normal joiner. */
  tasksCreatedOn: string | null;
}

/** Day 1: the start date, or — when later — the day their tasks were created (BR-ONB-14). */
export function dayOneOf(j: Joiner): string {
  return j.tasksCreatedOn && j.tasksCreatedOn > j.startDay ? j.tasksCreatedOn : j.startDay;
}

/** Before start counts as Any time only for someone given tasks after they had started (BR-ONB-11, 14). */
const beforeStartIsAnyTime = (j: Joiner) => !!j.tasksCreatedOn && j.startDay <= j.tasksCreatedOn;

/** The group a task falls in for this joiner. */
export function groupOf(when: When | undefined, j: Joiner): GroupKey {
  if (when === undefined) return 'any';
  if (when === 'beforeStart' && beforeStartIsAnyTime(j)) return 'any';
  return when;
}

/** When a group starts and is due (BR-ONB-6, 7, 11; the table in staff-onboarding.md §6.1). */
export function spanOf(group: GroupKey, dayOne: string): Span {
  const monthEnd = (n: number) => addDays(addMonthsClamped(dayOne, n), -1);
  switch (group) {
    case 'any': return { start: null, due: null };
    case 'beforeStart': return { start: null, due: addDays(dayOne, -1) };
    case 'firstDay': return { start: dayOne, due: dayOne };
    case 'week1': return { start: dayOne, due: addDays(dayOne, 6) };
    case 'week2': return { start: addDays(dayOne, 7), due: addDays(dayOne, 13) };
    case 'month1': return { start: addDays(dayOne, 14), due: monthEnd(1) };
    case 'month2': return { start: addMonthsClamped(dayOne, 1), due: monthEnd(2) };
    case 'month3': return { start: addMonthsClamped(dayOne, 2), due: monthEnd(3) };
    default: {
      // Day N: due on day N, open the 7 days before, never before day 1.
      const due = addDays(dayOne, group - 1);
      const weekBefore = addDays(due, -7);
      return { start: weekBefore > dayOne ? weekBefore : dayOne, due };
    }
  }
}

/** An unticked task is overdue from the day after its due date; a ticked one never is (BR-ONB-8, 9). */
export const isOverdue = (done: boolean, span: Span, today: string) => !done && !!span.due && span.due < today;

export interface DatedTask extends ChecklistProgressItem {
  list: ListName;
  /** Its place in its own list — what a tick sends. */
  index: number;
  overdue: boolean;
}

export interface Group extends Span {
  key: GroupKey;
  state: GroupState;
  tasks: DatedTask[];
}

const KEY_ORDER: GroupKey[] = ['beforeStart', 'firstDay', 'week1', 'week2', 'month1', 'month2', 'month3'];

function stateOf(g: Span & { key: GroupKey; tasks: DatedTask[] }, today: string): GroupState {
  if (g.tasks.every(t => t.done)) return 'done';
  if (g.tasks.some(t => t.overdue)) return 'overdue';
  if (g.key === 'any') return 'any';
  return !g.start || g.start <= today ? 'open' : 'later';
}

const RANK: Record<GroupState, number> = { overdue: 0, open: 1, any: 2, later: 3, done: 4 };

/**
 * The tasks of one or both lists, grouped by period with this person's dates and in the page's order (BR-ONB-16, 17):
 * overdue first, then open, earliest due first; then Any time; then later, by date; then all-ticked groups. A task keeps
 * its Settings order inside its group.
 */
export function groupTasks(lists: Partial<Record<ListName, ChecklistProgressItem[]>>, j: Joiner, today: string): Group[] {
  const dayOne = dayOneOf(j);
  const byKey = new Map<GroupKey, DatedTask[]>();
  for (const list of ['hr', 'own'] as const) {
    (lists[list] ?? []).forEach((t, index) => {
      const key = groupOf(t.when, j);
      const span = spanOf(key, dayOne);
      const tasks = byKey.get(key) ?? [];
      tasks.push({ ...t, list, index, overdue: isOverdue(t.done, span, today) });
      byKey.set(key, tasks);
    });
  }
  const keyPlace = (k: GroupKey) => (k === 'any' ? 1e6 : typeof k === 'number' ? 1e3 + k : KEY_ORDER.indexOf(k));
  return [...byKey.entries()]
    .map(([key, tasks]) => {
      const span = spanOf(key, dayOne);
      return { key, ...span, tasks, state: stateOf({ key, ...span, tasks }, today) };
    })
    .sort((a, b) => RANK[a.state] - RANK[b.state]
      || (a.due ?? '9999').localeCompare(b.due ?? '9999')
      || (a.start ?? '').localeCompare(b.start ?? '')
      || keyPlace(a.key) - keyPlace(b.key));
}

/** The period they're in now, for HR's list (BR-ONB-36). */
export type CurrentPeriod = { kind: 'startsOn'; day: string } | { kind: 'in'; key: WhenPeriod } | { kind: 'afterMonth3' };

export function currentPeriodOf(j: Joiner, today: string): CurrentPeriod {
  const dayOne = dayOneOf(j);
  if (today < dayOne) return { kind: 'startsOn', day: dayOne };
  for (const key of ['firstDay', 'week1', 'week2', 'month1', 'month2', 'month3'] as const) {
    const { due } = spanOf(key, dayOne);
    if (due && today <= due) return { kind: 'in', key };
  }
  return { kind: 'afterMonth3' };
}

export interface OnboardingSummary {
  period: CurrentPeriod;
  /** The earliest due date, in either list, not yet passed and with an unticked task (BR-ONB-36). */
  nextDue: string | null;
  overdue: Record<ListName, number>;
  done: Record<ListName, number>;
  total: Record<ListName, number>;
}

export function summaryOf(lists: Record<ListName, ChecklistProgressItem[]>, j: Joiner, today: string): OnboardingSummary {
  const groups = groupTasks(lists, j, today);
  const tasks = groups.flatMap(g => g.tasks.map(t => ({ ...t, due: g.due })));
  const count = (list: ListName, keep: (t: (typeof tasks)[number]) => boolean) => tasks.filter(t => t.list === list && keep(t)).length;
  const upcoming = tasks.filter(t => !t.done && t.due && t.due >= today).map(t => t.due!).sort();
  return {
    period: currentPeriodOf(j, today),
    nextDue: upcoming[0] ?? null,
    overdue: { hr: count('hr', t => t.overdue), own: count('own', t => t.overdue) },
    done: { hr: count('hr', t => t.done), own: count('own', t => t.done) },
    total: { hr: lists.hr.length, own: lists.own.length },
  };
}

/** Before day 1 only Before start is open, so Any time tasks wait in "more later" on Home (BR-ONB-12, 35). */
export const hasStarted = (j: Joiner, today: string) => today >= dayOneOf(j);
