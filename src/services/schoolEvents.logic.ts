// School events — the rules (requirement school-events.md; ADR 0022, 0023). Pure and unit-tested: every day is a
// Malaysian 'YYYY-MM-DD' and every time is minutes after midnight, so callers pass `today` / `now` and nothing reads the clock.

import { malaysiaDate } from './staffAccess.service.js';
import { audienceShapeProblem, inAudience, type AudiencePerson, type NoticeAudience } from './staffNotices.logic.js';
import { COMPLETED_STAGE } from './schoolEventStages.logic.js';

export const EVENT_TITLE_MAX = 120;
export const EVENT_TEXT_MAX = 5000;
export const EVENT_PLACE_MAX = 120;
export const EVENT_REASON_MAX = 500;
/** Reminders go out from this hour, Malaysia time (BR-EV-28). */
export const REMINDER_HOUR = 7;
/** Home's Coming up card shows this many (BR-EV-26). */
export const COMING_UP_COUNT = 3;

export type EventStatus = 'PLANNING' | 'TENTATIVE' | 'CONFIRMED' | 'POSTPONED' | 'CANCELLED';
/**
 * Where an event stands on a given day. CANCELLED = cancelled and still on the board's current list (BR-EV-19).
 * OVERDUE = Tentative and its month or tentative last day has passed unconfirmed (BR-EV-38) — off staff's board.
 */
export type EventPhase = 'PLANNING' | 'TENTATIVE' | 'OVERDUE' | 'UPCOMING' | 'ON' | 'POSTPONED' | 'CANCELLED' | 'PAST';
export type EventAction = 'edit' | 'share' | 'confirm' | 'postpone' | 'cancel' | 'delete';

/**
 * When and where — what staff are told about (ADR 0022 `announced`). A month-only event (BR-EV-34; ADR 0024) is stored
 * as its month's first and last day with `monthOnly` set and no times — so every day bound still works; it's sent to
 * screens as a month, never as those days.
 */
export interface EventWhen { firstDay: string; lastDay: string; startMinute: number | null; endMinute: number | null; place: string | null; monthOnly?: boolean }

export interface EventInput extends EventWhen {
  title: string;
  body: string | null;
  audience: NoticeAudience;
  inChargeTeacherId: string | null;
}

export interface EventState { status: EventStatus; firstDay: string; lastDay: string; boardUntil: string | null; monthOnly?: boolean; place?: string | null }

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
/** A month 'YYYY-MM'. */
export const isMonth = (m: unknown): m is string => typeof m === 'string' && MONTH_RE.test(m);
/** The month a day is in: '2027-11-14' → '2027-11'. */
export const monthOf = (day: string) => day.slice(0, 7);
/** A month's first and last day — how a month-only event is stored (ADR 0024). */
export function monthBounds(month: string): { firstDay: string; lastDay: string } {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { firstDay: `${month}-01`, lastDay: `${month}-${String(last).padStart(2, '0')}` };
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
/** A real calendar day 'YYYY-MM-DD' — it must round-trip, so '2027-02-31' isn't one. */
export const isRealDay = (d: unknown): d is string => {
  if (typeof d !== 'string' || !DAY_RE.test(d)) return false;
  const t = new Date(`${d}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
};
const isMinute = (m: unknown): m is number => Number.isInteger(m) && (m as number) >= 0 && (m as number) < 24 * 60;

/** `day` moved by `n` calendar days. */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Whole calendar days from `from` to `to` (negative when `to` is earlier). */
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** Has the event's last day passed by `today` (Malaysian days)? The one copy of "ended". */
export const hasEnded = (e: Pick<EventState, 'lastDay'>, today: string) => today > e.lastDay;

/** Has the event started and not ended on `today`? */
export const isOn = (e: Pick<EventState, 'firstDay' | 'lastDay'>, today: string) => e.firstDay <= today && !hasEnded(e, today);

/** Where the event stands on `today` (past is worked out, never stored — BR-EV-19, 21). */
export function phaseOf(e: EventState, today: string): EventPhase {
  switch (e.status) {
    case 'PLANNING': return 'PLANNING';
    case 'TENTATIVE': return hasEnded(e, today) ? 'OVERDUE' : 'TENTATIVE';
    case 'POSTPONED': return 'POSTPONED';
    case 'CANCELLED': return e.boardUntil && today <= e.boardUntil ? 'CANCELLED' : 'PAST';
    case 'CONFIRMED': return hasEnded(e, today) ? 'PAST' : today >= e.firstDay ? 'ON' : 'UPCOMING';
  }
}

/**
 * Is it on staff's board's current list (Tentative and not overdue, Confirmed and not ended, Postponed, or Cancelled
 * until boardUntil)?
 */
export const onBoard = (e: EventState, today: string) => ['TENTATIVE', 'UPCOMING', 'ON', 'POSTPONED', 'CANCELLED'].includes(phaseOf(e, today));

/**
 * Flagged to managers "Not confirmed in time" (BR-EV-38): Planning or Tentative, and its month or (tentative) last day has
 * passed. Nothing changes by itself — a manager moves, confirms, cancels (or, for Planning, deletes) it.
 */
export const notConfirmedInTime = (e: Pick<EventState, 'status' | 'lastDay'>, today: string) =>
  (e.status === 'PLANNING' || e.status === 'TENTATIVE') && hasEnded(e, today);

/**
 * Why this event can't be saved as typed, or null (BR-EV-5, 6, 7, 8). Nothing is changed for the user — the first problem
 * is the reason Save stays off. `existing`: the event as stored, when editing — a first day before today is refused only
 * when the dates change, and an event on now keeps its first day and can't end before today.
 */
export function eventInputProblem(input: EventInput, today: string, existing?: EventState): string | null {
  const title = input.title.trim();
  if (!title) return 'Add a name.';
  if (title.length > EVENT_TITLE_MAX) return `Keep the name to ${EVENT_TITLE_MAX} characters (now ${title.length}).`;
  if (input.monthOnly) {
    // A month (BR-EV-34): only before it's firm — never on a Confirmed or Postponed event, and with no times.
    if (existing && (existing.status === 'CONFIRMED' || existing.status === 'POSTPONED')) return 'A confirmed event needs its exact dates.';
    const bounds = monthBounds(monthOf(input.firstDay));
    if (!isRealDay(input.firstDay) || input.firstDay !== bounds.firstDay || input.lastDay !== bounds.lastDay) return 'Choose the month.';
    if (input.startMinute !== null || input.endMinute !== null) return 'A month has no times — choose dates to add them.';
  } else {
    if (!isRealDay(input.firstDay)) return 'Choose the date.';
    if (!isRealDay(input.lastDay)) return 'Choose the last day.';
    if (input.lastDay < input.firstDay) return 'The last day can’t be before the first.';
    if (input.startMinute !== null && !isMinute(input.startMinute)) return 'Choose a start time.';
    if (input.endMinute !== null && !isMinute(input.endMinute)) return 'Choose an end time.';
    if (input.endMinute !== null && input.startMinute === null) return 'Add a start time, or clear the end time.';
    if (input.startMinute !== null && input.endMinute !== null && input.endMinute <= input.startMinute) return 'The end time must be after the start.';
  }
  const place = input.place?.trim() ?? '';
  if (place.length > EVENT_PLACE_MAX) return `Keep the place to ${EVENT_PLACE_MAX} characters (now ${place.length}).`;
  // Once Confirmed (or Postponed after it), the place can change but not be cleared (BR-EV-11).
  if (!place && existing?.place?.trim() && (existing.status === 'CONFIRMED' || existing.status === 'POSTPONED')) return 'A confirmed event keeps a place — change it rather than clear it.';
  const body = input.body ?? '';
  if (body.length > EVENT_TEXT_MAX) return `Keep the details to ${EVENT_TEXT_MAX.toLocaleString('en-US')} characters (now ${body.length.toLocaleString('en-US')}).`;
  const shape = audienceShapeProblem(input.audience);
  if (shape) return shape;
  return datesProblem(input, today, existing);
}

function datesProblem(input: Pick<EventWhen, 'firstDay' | 'lastDay' | 'monthOnly'>, today: string, existing?: EventState): string | null {
  const started = !!existing && existing.status === 'CONFIRMED' && isOn(existing, today);
  if (started) {
    if (input.firstDay !== existing.firstDay) return 'It has started, so the first day can’t change.';
    return input.lastDay < today ? 'The last day can’t be before today.' : null;
  }
  const datesChanged = !existing || input.firstDay !== existing.firstDay || input.lastDay !== existing.lastDay || !!input.monthOnly !== !!existing.monthOnly;
  if (!datesChanged) return null;
  // A month can't be before this month; a date can't be before today (BR-EV-7).
  if (input.monthOnly) return monthOf(input.firstDay) < monthOf(today) ? 'The month can’t be before this month.' : null;
  return input.firstDay < today ? 'The date can’t be before today.' : null;
}

/** Why this action can't be done to the event on `today`, or null (BR-EV-7, 9, 11, 16–21, 33, 36). */
export function actionProblem(e: EventState, action: EventAction, today: string): string | null {
  if (e.status === 'CANCELLED') return 'This event was cancelled.';
  if (phaseOf(e, today) === 'PAST') return 'This event has ended.';
  switch (action) {
    case 'edit': return null;
    case 'share':
      if (e.status !== 'PLANNING') return e.status === 'TENTATIVE' ? 'This event is already shared.' : 'Only a planned event can be shared.';
      // A month not before this month; dates not before today — as Confirm (BR-EV-7, 36): staff never see a stale date.
      if (e.monthOnly) return hasEnded(e, today) ? 'The month has passed. Change it to share.' : null;
      return e.firstDay < today ? 'The date has passed. Change it to share.' : null;
    case 'confirm':
      if (e.status === 'CONFIRMED') return 'This event is already confirmed.';
      // Exact dates and a place, the first day not before today (BR-EV-11).
      if (e.monthOnly) return 'Choose the exact dates to confirm.';
      if (e.firstDay < today) return 'The date has passed. Change it to confirm.';
      return e.place?.trim() ? null : 'Add the place to confirm.';
    case 'postpone':
      if (e.status === 'TENTATIVE') return 'Its date isn’t fixed yet — move it instead.';
      return e.status === 'CONFIRMED' ? null : 'Only a confirmed event can be postponed.';
    case 'cancel': return e.status === 'PLANNING' ? 'A planned event isn’t cancelled — delete it instead.' : null;
    case 'delete': return e.status === 'PLANNING' ? null : 'Cancel it instead.';
  }
}

const reasonTooLong = (n: number) => `Keep the reason to ${EVENT_REASON_MAX} characters (now ${n}).`;

/** A postpone reason (BR-EV-16): optional, up to 500 characters once trimmed. */
export function postponeReasonProblem(reason: string | null | undefined): string | null {
  const r = reason?.trim() ?? '';
  return r.length > EVENT_REASON_MAX ? reasonTooLong(r.length) : null;
}

/** A cancel reason (BR-EV-18): required, up to 500 characters once trimmed — staff see it. */
export function cancelReasonProblem(reason: string | null | undefined): string | null {
  const r = reason?.trim() ?? '';
  if (!r) return 'Add a reason.';
  return r.length > EVENT_REASON_MAX ? reasonTooLong(r.length) : null;
}

/** The when and where of a stored event (a month-only one keeps `monthOnly: true`; dated ones leave it out). */
export const whenOf = (e: EventWhen): EventWhen => ({
  firstDay: e.firstDay, lastDay: e.lastDay, startMinute: e.startMinute ?? null, endMinute: e.endMinute ?? null, place: e.place?.trim() || null,
  ...(e.monthOnly ? { monthOnly: true } : {}),
});

/**
 * Did the month, dates, times or place change — a change that tells staff on a Confirmed event (BR-EV-13) and marks a
 * Tentative one Changed (BR-EV-37)? Moving between a month and dates counts.
 */
export function announces(before: EventWhen, after: EventWhen): boolean {
  const a = whenOf(before);
  const b = whenOf(after);
  return a.firstDay !== b.firstDay || a.lastDay !== b.lastDay || a.startMinute !== b.startMinute || a.endMinute !== b.endMinute || a.place !== b.place
    || !!a.monthOnly !== !!b.monthOnly;
}

/** Do the two day ranges share at least one day? */
const overlaps = (a: Pick<EventWhen, 'firstDay' | 'lastDay'>, b: Pick<EventWhen, 'firstDay' | 'lastDay'>) => a.firstDay <= b.lastDay && b.firstDay <= a.lastDay;

export interface ClashCandidate extends EventState { id: string; audience: NoticeAudience }

/**
 * The other events this one clashes with (BR-EV-12): Planning, Tentative or Confirmed (not ended), with days, sharing at
 * least one day and at least one current staff member. A Postponed or Cancelled event clashes with nothing, nor does a
 * month-only one (no days) or one whose last day passed unconfirmed. Warning only.
 */
export function clashesOf<T extends ClashCandidate>(
  target: Pick<EventState, 'status' | 'firstDay' | 'lastDay' | 'monthOnly'> & { id?: string; audience: NoticeAudience }, others: T[], staff: AudiencePerson[], today: string,
): T[] {
  const live = (e: Pick<EventState, 'status' | 'lastDay' | 'monthOnly'>) =>
    (e.status === 'PLANNING' || e.status === 'TENTATIVE' || e.status === 'CONFIRMED') && !e.monthOnly && !hasEnded(e, today);
  if (!live(target)) return [];
  const mine = staff.filter(p => inAudience(p, target.audience));
  if (!mine.length) return [];
  return others.filter(o => o.id !== target.id && live(o) && overlaps(o, target) && mine.some(p => inAudience(p, o.audience)));
}

export interface ComingUpCandidate extends EventState { id: string; title: string; startMinute: number | null; audience: NoticeAudience }

/** Home's Coming up (BR-EV-26): the person's nearest Confirmed events that haven't ended — by first day, start time (none first), title. */
export function comingUp<T extends ComingUpCandidate>(events: T[], me: AudiencePerson, today: string): T[] {
  return events
    .filter(e => e.status === 'CONFIRMED' && !hasEnded(e, today) && inAudience(me, e.audience))
    .sort((a, b) => a.firstDay.localeCompare(b.firstDay) || (a.startMinute ?? -1) - (b.startMinute ?? -1) || a.title.localeCompare(b.title))
    .slice(0, COMING_UP_COUNT);
}

export type ReminderKind = 'WEEK' | 'DAY';
/** The day each reminder is due for an event starting on `firstDay` (BR-EV-28). */
export const reminderDay = (firstDay: string, kind: ReminderKind) => addDays(firstDay, kind === 'WEEK' ? -7 : -1);

export interface ReminderState { status: EventStatus; firstDay: string; remindedWeekFor: string | null; remindedDayFor: string | null }

/**
 * The reminder due now, or null (BR-EV-28; ADR 0023): a Confirmed event, on the reminder's own day (a passed day is never
 * sent), from 07:00 Malaysia time, not yet claimed for this first day.
 */
export function reminderDue(e: ReminderState, now: Date): ReminderKind | null {
  if (e.status !== 'CONFIRMED') return null;
  if (malaysiaHour(now) < REMINDER_HOUR) return null;
  const today = malaysiaDate(now);
  if (today === reminderDay(e.firstDay, 'WEEK') && e.remindedWeekFor !== e.firstDay) return 'WEEK';
  if (today === reminderDay(e.firstDay, 'DAY') && e.remindedDayFor !== e.firstDay) return 'DAY';
  return null;
}

/**
 * The reminder a bell sent on `today` stands in for (no double bell — BR-EV-28): telling staff on a reminder's own day
 * claims that reminder, so the 07:00 one isn't sent too. A reminder already sent stays claimed; the real bell still goes.
 */
export function claimsOnTell(firstDay: string, today: string): Partial<Record<'remindedWeekFor' | 'remindedDayFor', string>> {
  if (today === reminderDay(firstDay, 'WEEK')) return { remindedWeekFor: firstDay };
  if (today === reminderDay(firstDay, 'DAY')) return { remindedDayFor: firstDay };
  return {};
}

/** The hour of `now` in Malaysia (UTC+8, no daylight saving). */
export const malaysiaHour = (now: Date) => (now.getUTCHours() + 8) % 24;

/**
 * A cancelled event's last day on the board (BR-EV-19): its last day if it was Confirmed; the cancel day if it was
 * Postponed or Tentative (its dates were never firm).
 */
export const boardUntilOnCancel = (e: Pick<EventState, 'status' | 'lastDay'>, today: string) =>
  (e.status === 'POSTPONED' || e.status === 'TENTATIVE' ? today : e.lastDay);

// ── Stages (BR-EV-39..42; ADR 0024) ───────────────────────────────────────────

/**
 * Is the event "on a stage" (BR-EV-40) — not cancelled and not past: Planning, Tentative, Postponed, or Confirmed and not
 * ended. Its stage can be moved and shows as "Stage n of m". The SQL twin is onAStageSql (schoolEvents.service).
 */
export const onAStage = (e: EventState, today: string) => e.status !== 'CANCELLED' && phaseOf(e, today) !== 'PAST';

/** The stage an event shows (BR-EV-40): "Completed" once past, none when cancelled, else its stage's name (if any). */
export function stageShown(e: EventState, stageName: string | null, today: string): string | null {
  if (onAStage(e, today)) return stageName;
  return e.status === 'CANCELLED' ? null : COMPLETED_STAGE;
}

/**
 * Why this person can't move the event's stage, or null (BR-EV-41). Managers always may (while it's live); the person in
 * charge may while the Settings switch is on and the event is visible to them. 404 when they can't read the event at
 * all, so its existence isn't given away.
 */
export function moveStageRefusal(o: { isManager: boolean; switchOn: boolean; isInCharge: boolean; mayRead: boolean; status: EventStatus; phase: EventPhase }): { status: 400 | 403 | 404; message: string } | null {
  if (!o.isManager && !o.mayRead) return { status: 404, message: 'This event isn’t available.' };
  if (o.status === 'CANCELLED') return { status: 400, message: 'This event was cancelled.' };
  if (o.phase === 'PAST') return { status: 400, message: 'This event has ended.' };
  if (o.isManager) return null;
  if (!o.isInCharge) return { status: 403, message: 'Only managers or the event’s person in charge can move its stage.' };
  return o.switchOn ? null : { status: 403, message: 'Only managers can move the stage — the school has turned this off for the person in charge.' };
}

// ── Year plan (BR-EV-43..45) ──────────────────────────────────────────────────

/**
 * Copy plan's list (BR-EV-45): which of a year's events start ticked. Confirmed (past included) and Tentative ones; not
 * Planning, Postponed or Cancelled, nor any already copied into the next year.
 */
export const copyPlanTicked = (e: { id: string; status: EventStatus }, copiedIds: Set<string>) =>
  (e.status === 'CONFIRMED' || e.status === 'TENTATIVE') && !copiedIds.has(e.id);

/** The month a copy lands on: its first day's month, one year on. */
export const monthNextYear = (firstDay: string) => `${Number(firstDay.slice(0, 4)) + 1}${firstDay.slice(4, 7)}`;

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "November", or "November 2027" when it isn't this year (`today`'s year). */
export function monthLabel(month: string, today: string): string {
  const name = MONTH_NAMES[Number(month.slice(5, 7)) - 1];
  return month.slice(0, 4) === today.slice(0, 4) ? name : `${name} ${month.slice(0, 4)}`;
}

/** The when sent to screens (ADR 0024): a month-only event as its month with no days, never its stored first and last day. */
export function wireWhen(e: EventWhen): { month: string | null; firstDay: string | null; lastDay: string | null; startMinute: number | null; endMinute: number | null } {
  return e.monthOnly
    ? { month: monthOf(e.firstDay), firstDay: null, lastDay: null, startMinute: null, endMinute: null }
    : { month: null, firstDay: e.firstDay, lastDay: e.lastDay, startMinute: e.startMinute ?? null, endMinute: e.endMinute ?? null };
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayParts = (day: string) => { const d = new Date(`${day}T00:00:00Z`); return { dow: DAY_NAMES[d.getUTCDay()], date: d.getUTCDate(), month: MONTHS[d.getUTCMonth()] }; };

/** "9:00 AM" from minutes after midnight. */
export function timeLabel(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/**
 * The date in a bell: "Sat 13 Dec", "Thu 11 – Sat 13 Dec", with ", 9:00 AM" when it has a start time; a month-only event
 * as its month ("November", or "November 2027" when `today` is in another year).
 */
export function eventWhenLabel(e: Pick<EventWhen, 'firstDay' | 'lastDay' | 'startMinute' | 'monthOnly'>, today: string): string {
  if (e.monthOnly) return monthLabel(monthOf(e.firstDay), today);
  const a = dayParts(e.firstDay);
  const b = dayParts(e.lastDay);
  const days = e.firstDay === e.lastDay ? `${a.dow} ${a.date} ${a.month}`
    : a.month === b.month ? `${a.dow} ${a.date} – ${b.dow} ${b.date} ${b.month}` : `${a.dow} ${a.date} ${a.month} – ${b.dow} ${b.date} ${b.month}`;
  return e.startMinute === null ? days : `${days}, ${timeLabel(e.startMinute)}`;
}
