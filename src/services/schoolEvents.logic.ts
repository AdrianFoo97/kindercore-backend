// School events — the rules (requirement school-events.md; ADR 0022, 0023). Pure and unit-tested: every day is a
// Malaysian 'YYYY-MM-DD' and every time is minutes after midnight, so callers pass `today` / `now` and nothing reads the clock.

import { malaysiaDate } from './staffAccess.service.js';
import { audienceShapeProblem, inAudience, type AudiencePerson, type NoticeAudience } from './staffNotices.logic.js';

export const EVENT_TITLE_MAX = 120;
export const EVENT_TEXT_MAX = 5000;
export const EVENT_PLACE_MAX = 120;
export const EVENT_REASON_MAX = 500;
/** Reminders go out from this hour, Malaysia time (BR-EV-28). */
export const REMINDER_HOUR = 7;
/** Home's Coming up card shows this many (BR-EV-26). */
export const COMING_UP_COUNT = 3;

export type EventStatus = 'PLANNING' | 'CONFIRMED' | 'POSTPONED' | 'CANCELLED';
/** Where an event stands on a given day. CANCELLED = cancelled and still on the board's current list (BR-EV-19). */
export type EventPhase = 'PLANNING' | 'UPCOMING' | 'ON' | 'POSTPONED' | 'CANCELLED' | 'PAST';
export type EventAction = 'edit' | 'confirm' | 'postpone' | 'cancel' | 'delete';

/** When and where — what staff are told about (ADR 0022 `announced`). */
export interface EventWhen { firstDay: string; lastDay: string; startMinute: number | null; endMinute: number | null; place: string | null }

export interface EventInput extends EventWhen {
  title: string;
  body: string | null;
  audience: NoticeAudience;
  inChargeTeacherId: string | null;
}

export interface EventState { status: EventStatus; firstDay: string; lastDay: string; boardUntil: string | null }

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
    case 'POSTPONED': return 'POSTPONED';
    case 'CANCELLED': return e.boardUntil && today <= e.boardUntil ? 'CANCELLED' : 'PAST';
    case 'CONFIRMED': return hasEnded(e, today) ? 'PAST' : today >= e.firstDay ? 'ON' : 'UPCOMING';
  }
}

/** Is it on staff's board's current list (Confirmed and not ended, Postponed, or Cancelled until boardUntil)? */
export const onBoard = (e: EventState, today: string) => ['UPCOMING', 'ON', 'POSTPONED', 'CANCELLED'].includes(phaseOf(e, today));

/**
 * Why this event can't be saved as typed, or null (BR-EV-5, 6, 7, 8). Nothing is changed for the user — the first problem
 * is the reason Save stays off. `existing`: the event as stored, when editing — a first day before today is refused only
 * when the dates change, and an event on now keeps its first day and can't end before today.
 */
export function eventInputProblem(input: EventInput, today: string, existing?: EventState): string | null {
  const title = input.title.trim();
  if (!title) return 'Add a name.';
  if (title.length > EVENT_TITLE_MAX) return `Keep the name to ${EVENT_TITLE_MAX} characters (now ${title.length}).`;
  if (!isRealDay(input.firstDay)) return 'Choose the date.';
  if (!isRealDay(input.lastDay)) return 'Choose the last day.';
  if (input.lastDay < input.firstDay) return 'The last day can’t be before the first.';
  if (input.startMinute !== null && !isMinute(input.startMinute)) return 'Choose a start time.';
  if (input.endMinute !== null && !isMinute(input.endMinute)) return 'Choose an end time.';
  if (input.endMinute !== null && input.startMinute === null) return 'Add a start time, or clear the end time.';
  if (input.startMinute !== null && input.endMinute !== null && input.endMinute <= input.startMinute) return 'The end time must be after the start.';
  const place = input.place?.trim() ?? '';
  if (place.length > EVENT_PLACE_MAX) return `Keep the place to ${EVENT_PLACE_MAX} characters (now ${place.length}).`;
  const body = input.body ?? '';
  if (body.length > EVENT_TEXT_MAX) return `Keep the details to ${EVENT_TEXT_MAX.toLocaleString('en-US')} characters (now ${body.length.toLocaleString('en-US')}).`;
  const shape = audienceShapeProblem(input.audience);
  if (shape) return shape;
  return datesProblem(input, today, existing);
}

function datesProblem(input: Pick<EventWhen, 'firstDay' | 'lastDay'>, today: string, existing?: EventState): string | null {
  const started = !!existing && existing.status === 'CONFIRMED' && isOn(existing, today);
  if (started) {
    if (input.firstDay !== existing.firstDay) return 'It has started, so the first day can’t change.';
    return input.lastDay < today ? 'The last day can’t be before today.' : null;
  }
  const datesChanged = !existing || input.firstDay !== existing.firstDay || input.lastDay !== existing.lastDay;
  return datesChanged && input.firstDay < today ? 'The date can’t be before today.' : null;
}

/** Why this action can't be done to the event on `today`, or null (BR-EV-7, 9, 16–21). */
export function actionProblem(e: EventState, action: EventAction, today: string): string | null {
  if (e.status === 'CANCELLED') return 'This event was cancelled.';
  if (phaseOf(e, today) === 'PAST') return 'This event has ended.';
  switch (action) {
    case 'edit': return null;
    case 'confirm':
      if (e.status === 'CONFIRMED') return 'This event is already confirmed.';
      return e.firstDay < today ? 'The date has passed. Change it to confirm.' : null;
    case 'postpone': return e.status === 'CONFIRMED' ? null : 'Only a confirmed event can be postponed.';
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

/** The when and where of a stored event. */
export const whenOf = (e: EventWhen): EventWhen => ({
  firstDay: e.firstDay, lastDay: e.lastDay, startMinute: e.startMinute ?? null, endMinute: e.endMinute ?? null, place: e.place?.trim() || null,
});

/** Did the dates, times or place change — a change that tells staff on a Confirmed event (BR-EV-13)? */
export function announces(before: EventWhen, after: EventWhen): boolean {
  const a = whenOf(before);
  const b = whenOf(after);
  return a.firstDay !== b.firstDay || a.lastDay !== b.lastDay || a.startMinute !== b.startMinute || a.endMinute !== b.endMinute || a.place !== b.place;
}

/** Do the two day ranges share at least one day? */
const overlaps = (a: Pick<EventWhen, 'firstDay' | 'lastDay'>, b: Pick<EventWhen, 'firstDay' | 'lastDay'>) => a.firstDay <= b.lastDay && b.firstDay <= a.lastDay;

export interface ClashCandidate extends EventState { id: string; audience: NoticeAudience }

/**
 * The other events this one clashes with (BR-EV-12): Planning or Confirmed (not ended), sharing at least one day and at
 * least one current staff member. A Postponed or Cancelled event clashes with nothing. Warning only.
 */
export function clashesOf<T extends ClashCandidate>(
  target: Pick<EventState, 'status' | 'firstDay' | 'lastDay'> & { id?: string; audience: NoticeAudience }, others: T[], staff: AudiencePerson[], today: string,
): T[] {
  // Planning or Confirmed, and not ended — a stale Planning event whose dates have passed clashes with nothing either.
  const live = (e: Pick<EventState, 'status' | 'lastDay'>) => (e.status === 'PLANNING' || e.status === 'CONFIRMED') && !hasEnded(e, today);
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

/** A cancelled event's last day on the board (BR-EV-19): its last day if it was Confirmed, the cancel day if Postponed. */
export const boardUntilOnCancel = (e: Pick<EventState, 'status' | 'lastDay'>, today: string) => (e.status === 'POSTPONED' ? today : e.lastDay);

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayParts = (day: string) => { const d = new Date(`${day}T00:00:00Z`); return { dow: DAY_NAMES[d.getUTCDay()], date: d.getUTCDate(), month: MONTHS[d.getUTCMonth()] }; };

/** "9:00 AM" from minutes after midnight. */
export function timeLabel(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** The date in a bell: "Sat 13 Dec", "Thu 11 – Sat 13 Dec", with ", 9:00 AM" when it has a start time. */
export function eventWhenLabel(e: Pick<EventWhen, 'firstDay' | 'lastDay' | 'startMinute'>): string {
  const a = dayParts(e.firstDay);
  const b = dayParts(e.lastDay);
  const days = e.firstDay === e.lastDay ? `${a.dow} ${a.date} ${a.month}`
    : a.month === b.month ? `${a.dow} ${a.date} – ${b.dow} ${b.date} ${b.month}` : `${a.dow} ${a.date} ${a.month} – ${b.dow} ${b.date} ${b.month}`;
  return e.startMinute === null ? days : `${days}, ${timeLabel(e.startMinute)}`;
}
