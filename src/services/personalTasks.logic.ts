// Personal tasks on the staff timetable (requirements/personal-tasks.md, ADR 0033) — no database (unit-tested).
// A staff member's own plan on a weekday at a time, shown every week like a lesson (user, 2026-12-09: "no need the date"),
// inside their own working hours ("Only working hours"). Nothing in the planner reads these — they never change the
// school's timetable. Days are 0 = Monday … 4 = Friday; times are minutes from midnight, like timetable blocks.

export const TITLE_MAX = 80;
/** The step every start and length moves in. */
export const MINUTE_STEP = 5;
/** Shortest task (user, 2026-12-30: "the minimum should be 15 mins"). */
export const MIN_TASK_MINUTES = 15;
export const MAX_PER_DAY = 20;
/** The school week the timetable shows. */
export const SCHOOL_DAYS = 5;
/** With no working hours on the staff record, a task fits anywhere in the grid's default day (7 AM–7 PM). */
export const DEFAULT_DAY = { startMinute: 7 * 60, endMinute: 19 * 60 } as const;

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

export interface PersonalTask {
  id: string;
  title: string;
  dayOfWeek: number;
  startMinute: number;
  durationMinutes: number;
}

/** What the person types: a new task, or the full new values of a changed one. */
export type TaskFields = Omit<PersonalTask, 'id'>;

/** The staff record's working hours: days 0 = Monday… (empty = every day); times null = not set. */
export interface WorkHours {
  startMinute: number | null;
  endMinute: number | null;
  days: number[];
}

/** "8 AM", "12:30 PM". */
export function clock(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 || h === 24 ? 'AM' : 'PM'}`;
}

/** True when the staff record holds usable working hours (both set, end after start). */
export const hoursSet = (work: WorkHours): boolean =>
  work.startMinute != null && work.endMinute != null && work.endMinute > work.startMinute;

/** The hours a task may use on a day they work: their working hours, or the default day when none are set. */
export function allowedHours(work: WorkHours): { startMinute: number; endMinute: number } {
  return hoursSet(work) ? { startMinute: work.startMinute!, endMinute: work.endMinute! } : DEFAULT_DAY;
}

/** Why these fields can't be saved, or null (BR-PTASK-1 to 3, 11). Never changes what was typed (house rule). */
export function fieldsProblem(f: TaskFields, work: WorkHours): string | null {
  const title = f.title.trim();
  if (!title) return 'Add a title.';
  if (title.length > TITLE_MAX) return `Keep the title to ${TITLE_MAX} characters — it's ${title.length}.`;
  if (!Number.isInteger(f.dayOfWeek) || f.dayOfWeek < 0 || f.dayOfWeek >= SCHOOL_DAYS) return 'Choose a day, Monday to Friday.';
  if (!Number.isInteger(f.startMinute) || !Number.isInteger(f.durationMinutes)) return 'Choose a start and an end time.';
  if (f.durationMinutes < 0) return 'Ends before it starts.';
  if (f.durationMinutes === 0) return 'Ends when it starts.';
  if (f.durationMinutes < MIN_TASK_MINUTES) return `Make it at least ${MIN_TASK_MINUTES} minutes.`;
  if (f.startMinute % MINUTE_STEP || f.durationMinutes % MINUTE_STEP) return 'Use 5-minute steps, like 10:00 or 10:05.';
  if (work.days.length && !work.days.includes(f.dayOfWeek)) return `You don't work on ${DAY_NAMES[f.dayOfWeek]}s. Choose a day you work.`;
  const { startMinute, endMinute } = allowedHours(work);
  if (f.startMinute < startMinute || f.startMinute + f.durationMinutes > endMinute) {
    return hoursSet(work)
      ? `Outside your working hours (${clock(startMinute)}–${clock(endMinute)}).`
      : `Keep it between ${clock(startMinute)} and ${clock(endMinute)}.`;
  }
  return null;
}

/**
 * The day's limit (BR-PTASK-16): true when the day already holds 20 of the person's tasks. `others` are their other
 * tasks — for a change, without the one being changed.
 */
export const overDayLimit = (others: Pick<PersonalTask, 'dayOfWeek'>[], dayOfWeek: number): boolean =>
  others.filter(t => t.dayOfWeek === dayOfWeek).length >= MAX_PER_DAY;

export const overLimitText = (dayOfWeek: number): string =>
  `${DAY_NAMES[dayOfWeek]} already has ${MAX_PER_DAY} tasks, the most for one day.`;
