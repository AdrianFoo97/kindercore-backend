import { whenKey, type ChecklistProgressItem, type When, type WhenKey, type WhenUnit } from './checklist.logic.js';
import { addDays, daysBetween } from './schoolEvents.logic.js';
import { addMonthsClamped } from './seniority.logic.js';

// Staff onboarding due dates (FB-109, FB-141; ADR 0043, 0062; BR-ONB-4 to 19, 36 to 38, 52 to 57). The server works out
// every date here, in one place; screens only put days ('YYYY-MM-DD', Malaysia) into words. Nothing here reads the
// database or the clock.

/** A group's key: the When's meaning (`whenKey`) — `'firstDay'` and Day 1 share the `'day1'` group (BR-ONB-56). */
export type GroupKey = WhenKey;

const DAYS_A_WEEK = 7;
/** A Day N task opens this many days before it's due (never before day 1). */
const DAY_OPENS_BEFORE = 7;

/** The unit and number of a dated group; null for Before start and Any time. */
function unitOf(key: GroupKey): { unit: WhenUnit; n: number } | null {
  const match = /^(day|week|month)(\d+)$/.exec(key);
  return match ? { unit: match[1] as WhenUnit, n: Number(match[2]) } : null;
}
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
  return whenKey(when);
}

/** When a group starts and is due (BR-ONB-6, 7, 11, 52 to 54; the table in staff-onboarding.md §6.1). */
export function spanOf(group: GroupKey, dayOne: string): Span {
  if (group === 'any') return { start: null, due: null };
  if (group === 'beforeStart') return { start: null, due: addDays(dayOne, -1) };
  const { unit, n } = unitOf(group)!;
  if (unit === 'week') return { start: addDays(dayOne, DAYS_A_WEEK * (n - 1)), due: addDays(dayOne, DAYS_A_WEEK * n - 1) };
  // Month N: the Nth month from day 1 — Month 1 from day 1 itself (BR-ONB-54) — to the day before the next one starts.
  if (unit === 'month') return { start: addMonthsClamped(dayOne, n - 1), due: addDays(addMonthsClamped(dayOne, n), -1) };
  // Day N: due on day N, open the 7 days before, never before day 1.
  const due = addDays(dayOne, n - 1);
  const weekBefore = addDays(due, -DAY_OPENS_BEFORE);
  return { start: weekBefore > dayOne ? weekBefore : dayOne, due };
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

/** Two groups due the same day and opened the same day: Before start, Month, Week, Day, then the smaller number; Any time last (BR-ONB-56). */
const UNIT_PLACE: Record<WhenUnit, number> = { month: 1, week: 2, day: 3 };
const UNIT_SPAN = 1000;
function keyPlace(key: GroupKey): number {
  if (key === 'beforeStart') return 0;
  if (key === 'any') return Number.MAX_SAFE_INTEGER;
  const { unit, n } = unitOf(key)!;
  return UNIT_PLACE[unit] * UNIT_SPAN + n;
}

/** BR-ONB-56's tie rule for groups due the same day: the one that opened first, then `keyPlace`. */
const byOpenedThenKey = (a: Span & { key: GroupKey }, b: Span & { key: GroupKey }) =>
  (a.start ?? '').localeCompare(b.start ?? '') || keyPlace(a.key) - keyPlace(b.key);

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
  return [...byKey.entries()]
    .map(([key, tasks]) => {
      const span = spanOf(key, dayOne);
      return { key, ...span, tasks, state: stateOf({ key, ...span, tasks }, today) };
    })
    .sort((a, b) => RANK[a.state] - RANK[b.state]
      || (a.due ?? '9999').localeCompare(b.due ?? '9999')
      || byOpenedThenKey(a, b));
}

/**
 * The period they're in now (BR-ONB-36, 57): "Starts on ⟨day⟩" before day 1, "First day" on it, then the week of
 * onboarding they're in — until every dated group in both lists (Before start and Any time left out) is past its due
 * date: then "After ⟨the group that ended last⟩".
 */
export type CurrentPeriod =
  | { kind: 'startsOn'; day: string }
  | { kind: 'firstDay' }
  | { kind: 'week'; n: number }
  | { kind: 'after'; key: GroupKey };

/** `groups`: both lists' groups, as `groupTasks` gives them. */
export function currentPeriodOf(j: Joiner, today: string, groups: Pick<Group, 'key' | 'start' | 'due'>[]): CurrentPeriod {
  const dayOne = dayOneOf(j);
  if (today < dayOne) return { kind: 'startsOn', day: dayOne };
  const dated = groups.filter(g => g.key !== 'any' && g.key !== 'beforeStart' && g.due);
  if (dated.length && dated.every(g => g.due! < today)) {
    // The latest due date; a tie goes to the one BR-ONB-56's order puts first.
    const [last] = [...dated].sort((a, b) => b.due!.localeCompare(a.due!) || byOpenedThenKey(a, b));
    return { kind: 'after', key: last.key };
  }
  if (today === dayOne) return { kind: 'firstDay' };
  return { kind: 'week', n: Math.floor(daysBetween(dayOne, today) / DAYS_A_WEEK) + 1 };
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
    period: currentPeriodOf(j, today, groups),
    nextDue: upcoming[0] ?? null,
    overdue: { hr: count('hr', t => t.overdue), own: count('own', t => t.overdue) },
    done: { hr: count('hr', t => t.done), own: count('own', t => t.done) },
    total: { hr: lists.hr.length, own: lists.own.length },
  };
}

/** Before day 1 only Before start is open, so Any time tasks wait in "more later" on Home (BR-ONB-12, 35). */
export const hasStarted = (j: Joiner, today: string) => today >= dayOneOf(j);
