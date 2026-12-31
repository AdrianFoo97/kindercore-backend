// Staff noticeboard — the rules with no database (requirement staff-noticeboard.md BR-NB-*, ADR 0018). Unit-tested.
// Who a notice reaches is a rule (everyone, or branches and/or departments) worked out live on every read; every day
// boundary is the Malaysian calendar day (malaysiaDate — the one copy).

import { malaysiaDate } from './staffAccess.service.js';
import { storedDays, wholeDaysProblem } from './days.logic.js';
import { isRealDay } from '../utils/dateKey.js';

export const NOTICE_TITLE_MAX = 120;
export const NOTICE_TEXT_MAX = 5000;
export const MAX_NOTICE_ATTACHMENTS = 5;
/**
 * "Keep in Latest for" (BR-NB-29; ADR 0075): how long an item stays in the board's Latest before Past notices, and a
 * new notice's prefilled Show until. Whole days, 1–365; 7 when nothing is saved (a saved value stays).
 */
export const SHOW_DAYS_SETTING = 'staff_notice_show_days';
export const SHOW_DAYS_DEFAULT = 7;
export const SHOW_DAYS_MIN = 1;
export const SHOW_DAYS_MAX = 365;

export type NoticeStatus = 'DRAFT' | 'POSTED' | 'WITHDRAWN';

/** Who a notice is for. Branches and departments together = someone at one of the branches AND in one of the departments. */
export interface NoticeAudience { everyone: boolean; branchIds: string[]; departmentIds: string[] }

/** A staff member as the audience sees them: the branches they work at and their position's department. */
export interface AudiencePerson { branchIds: string[]; departmentId: string | null }

/** Is this person in the audience (now)? */
export function inAudience(person: AudiencePerson, a: NoticeAudience): boolean {
  if (a.everyone) return true;
  if (!a.branchIds.length && !a.departmentIds.length) return false;
  const branchOk = !a.branchIds.length || person.branchIds.some(b => a.branchIds.includes(b));
  const deptOk = !a.departmentIds.length || (!!person.departmentId && a.departmentIds.includes(person.departmentId));
  return branchOk && deptOk;
}

/** Why this audience can't be saved, or null. (An audience that matches nobody now is checked against the staff list.) */
export function audienceShapeProblem(a: NoticeAudience): string | null {
  if (a.everyone) return null;
  return a.branchIds.length || a.departmentIds.length ? null : 'Choose a branch or a department.';
}

/** Is a notice with this Show until (a Malaysian 'YYYY-MM-DD', or null = no end) still current at `now`? Runs to the end of that day. */
export function isCurrent(showUntil: string | null, now: Date): boolean {
  return showUntil === null || showUntil >= malaysiaDate(now);
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Is an item from `at` still inside the Latest age limit of `days` (ADR 0075)? The one test for the board and Past. */
export const inLatest = (at: Date, now: Date, days: number): boolean => at.getTime() >= now.getTime() - days * DAY_MS;

/** The Malaysian day an item from `at` leaves Latest — Past notices' "Ended" for an item that aged out. */
export const latestEndedOn = (at: Date, days: number): string => malaysiaDate(new Date(at.getTime() + days * DAY_MS));

/** Why this Show until can't be saved, or null. Never moved silently — a past date is refused with the reason. */
export function showUntilProblem(showUntil: string | null, now: Date): string | null {
  if (showUntil === null) return null;
  if (!isRealDay(showUntil)) return 'Choose a valid Show until date.';
  return showUntil < malaysiaDate(now) ? 'Show until can’t be before today.' : null;
}

/** Why this Effective from can't be saved, or null (BR-NB-144): none, or any real day — past, today or future. */
export const effectiveFromProblem = (effectiveFrom: string | null): string | null =>
  effectiveFrom === null || isRealDay(effectiveFrom) ? null : 'Choose a valid Effective from date.';

/** Why this "Keep in Latest for" value can't be saved, or null. Whole days 1–365; nothing is clamped. */
export const showDaysProblem = (value: unknown): string | null => wholeDaysProblem(value, SHOW_DAYS_MIN, SHOW_DAYS_MAX);

/** The stored setting as days — the default when missing or unreadable. */
export const showDays = (stored: unknown): number => storedDays(stored, SHOW_DAYS_MIN, SHOW_DAYS_MAX, SHOW_DAYS_DEFAULT);

/** A new notice's Show until: the Malaysian day it was started plus `days` (BR-NB-30). */
export function defaultShowUntil(now: Date, days: number): string {
  const today = new Date(`${malaysiaDate(now)}T00:00:00Z`);
  return new Date(today.getTime() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** Why the notice's words can't be saved, or null — the first problem, as the form says it. `forPosting` also needs the text. */
export function noticeTextProblem(n: { title: string; body: string }, forPosting: boolean): string | null {
  const title = n.title.trim();
  if (!title) return 'Add a title.';
  if (title.length > NOTICE_TITLE_MAX) return `Keep the title to ${NOTICE_TITLE_MAX} characters (now ${title.length}).`;
  if (forPosting && !n.body.trim()) return 'Add the text.';
  if (n.body.length > NOTICE_TEXT_MAX) return `Keep the text to ${NOTICE_TEXT_MAX.toLocaleString('en-GB')} characters (now ${n.body.length.toLocaleString('en-GB')}).`;
  return null;
}

/**
 * A board item: a notice, a school-news post, a school event or the team pool published (only a notice is ever waiting).
 * `pinned` is HR's pin on a notice, and the server's on new enrolment news and the next 2 events (ADR 0075).
 */
export interface BoardItem {
  type: 'NOTICE' | 'SCHOOL_NEWS' | 'EVENT' | 'TEAM_POOL' | 'ANNUAL_BONUS';
  at: Date;
  pinned: boolean;
  /** Asks this person to confirm and they haven't yet. */
  waiting: boolean;
  /** A pinned upcoming event's place: 0 is the soonest. */
  upcomingRank?: number;
  /** An event that's a Latest row — only with Upcoming events switched off (BR-NB-139). */
  latest?: boolean;
  /** A notice's own end (BR-NB-19): past it, it leaves Latest even inside the age limit. */
  showUntil?: string | null;
}

/**
 * Is this item still on the board (ADR 0075; BR-NB-134, 137)? Waiting for my confirmation or pinned: yes, whatever its
 * age or Show until; otherwise only inside the Latest age limit and, for a notice, its Show until. Events are all sent,
 * whatever their age, until they end (BR-NB-141): the whole board shows the pinned 2 (or, with Upcoming events off, every
 * one in Latest), the Events view every upcoming one. Past notices takes what this leaves out, so an item is on exactly
 * one of the two.
 */
export const stillOnBoard = (i: BoardItem, now: Date, days: number): boolean =>
  i.type === 'EVENT' || i.pinned || i.waiting || (isCurrent(i.showUntil ?? null, now) && inLatest(i.at, now, days));

/**
 * The day an HR notice left the board, for Past notices: its Show until or the Latest age limit, whichever came first —
 * or, for one that waited for this person's confirmation, the day they confirmed if that was later (BR-NB-137).
 */
export function noticeEndedOn(postedAt: Date, showUntil: string | null, confirmedAt: Date | null, days: number): string {
  const leftLatest = latestEndedOn(postedAt, days);
  const ended = showUntil && showUntil < leftLatest ? showUntil : leftLatest;
  const confirmedOn = confirmedAt ? malaysiaDate(confirmedAt) : null;
  return confirmedOn && confirmedOn > ended ? confirmedOn : ended;
}

/**
 * The latest confirmation of a notice, or null when nobody confirmed (BR-NB-142): for the poster, a notice asking staff to
 * confirm stays current until the last person confirms, so that day — when later — is when it ended for them
 * (`noticeEndedOn`'s `confirmedAt`).
 */
export function lastConfirmedAt(rows: { confirmedAt: Date | null }[]): Date | null {
  return rows.reduce<Date | null>((latest, r) => (r.confirmedAt && (!latest || r.confirmedAt > latest) ? r.confirmedAt : latest), null);
}

/**
 * Is a posted notice still showing anywhere (the posters' "current"; BR-NB-19, 134, 137)? The board's own test
 * (stillOnBoard), so the poster's Current / Past split matches staff's Latest / Past: pinned, asking for confirmation
 * while `stillToConfirm` people (or this person: 1) haven't yet, or inside both its Show until and "Keep in Latest for"
 * `days`. Not posted (no `postedAt`): not showing.
 */
export const stillShowing = (n: { postedAt: Date | null; showUntil: string | null; pinned: boolean; asksConfirm: boolean }, now: Date,
  stillToConfirm: number, days: number) =>
  n.postedAt !== null && stillOnBoard(
    { type: 'NOTICE', at: n.postedAt, pinned: n.pinned, waiting: n.asksConfirm && stillToConfirm > 0, showUntil: n.showUntil }, now, days);

/**
 * The day a team pool row left Latest, for Past notices (BR-NB-136): its age limit, or sooner the day a later month was
 * published (which took its place); the day it was published when a later month was already out (it never showed).
 */
export function poolRowEndedOn(at: Date, laterMonthsPublishedAt: Date[], days: number): string {
  if (laterMonthsPublishedAt.some(t => t < at)) return malaysiaDate(at);
  const aged = latestEndedOn(at, days);
  const takenOver = laterMonthsPublishedAt.map(t => malaysiaDate(t)).sort()[0];
  return takenOver && takenOver < aged ? takenOver : aged;
}

/** The board's groups, top first (ADR 0075). Visits are their own group, added after these by the board. */
const groupOf = (i: BoardItem): number => {
  if (i.waiting) return 0;
  if (!i.pinned) return 4;
  return i.type === 'SCHOOL_NEWS' ? 1 : i.type === 'NOTICE' ? 2 : 3;
};

/**
 * Board order (BR-NB-11, 97): waiting for my confirmation, then new students (pinned), HR's pinned notices, the next 2
 * events, then Latest — newest first within each, except the events, soonest first.
 */
export function boardOrder<T extends BoardItem>(items: T[]): T[] {
  return [...items].sort((a, b) => groupOf(a) - groupOf(b)
    || (groupOf(a) === 3 ? (a.upcomingRank ?? 0) - (b.upcomingRank ?? 0) : b.at.getTime() - a.at.getTime()));
}

/**
 * How many board items this person hasn't seen (the tab badge, BR-NB-12 / 39) — only what the whole board shows: an
 * event neither pinned nor in Latest shows only in the Events view, so it doesn't count (ADR 0075; BR-NB-140), as news
 * past its pin never does. With Upcoming events off every event is in Latest, so each counts until opened.
 */
export const unreadCount = (items: (Pick<BoardItem, 'type' | 'pinned' | 'latest'> & { seen: boolean })[]) =>
  items.filter(i => !i.seen && !(i.type === 'EVENT' && !i.pinned && !i.latest)).length;

/** Remind at most once per Malaysian day per notice (BR-NB-18). */
export const canRemind = (lastRemindedAt: Date | null, now: Date) => !lastRemindedAt || malaysiaDate(lastRemindedAt) < malaysiaDate(now);

type NoticeState = { status: NoticeStatus; asksConfirm: boolean; lastRemindedAt: Date | null };

/**
 * May this notice be reminded now: posted, asking for confirmation, not yet reminded today (BR-NB-17) — whatever its Show
 * until: it keeps asking until confirmed (BR-NB-137).
 */
export const remindable = (n: NoticeState, now: Date) => n.status === 'POSTED' && n.asksConfirm && canRemind(n.lastRemindedAt, now);

/** May this person confirm it now: posted, asking, they're in its audience and haven't yet (BR-NB-14), whatever its date (BR-NB-137). */
export const canConfirm = (n: Omit<NoticeState, 'lastRemindedAt'>, inIt: boolean, confirmed: boolean) =>
  n.status === 'POSTED' && n.asksConfirm && inIt && !confirmed;

/** The people in `after` who weren't in `before` — they get "New notice" when an edit widens the audience. */
export function newlyInAudience<P extends { id: string }>(before: P[], after: P[]): P[] {
  const had = new Set(before.map(p => p.id));
  return after.filter(p => !had.has(p.id));
}

export type ReadState = 'NOT_YET' | 'SEEN' | 'CONFIRMED';

/**
 * The read list (BR-NB-16): each audience member's state, with totals. Records of people no longer in it aren't here
 * (History has them). On a notice that no longer asks (BR-NB-42), nobody shows as Confirmed — only Seen or Not yet; the
 * earlier confirmations stay in the history.
 */
export function readList<P extends { id: string }>(
  audience: P[],
  rows: { teacherId: string; seenAt: Date | null; confirmedAt: Date | null }[],
  asksConfirm: boolean,
): { people: (P & { state: ReadState; seenAt: Date | null; confirmedAt: Date | null })[]; total: number; seen: number; confirmed: number } {
  const byId = new Map(rows.map(r => [r.teacherId, r]));
  const people = audience.map(p => {
    const r = byId.get(p.id);
    const confirmedAt = asksConfirm ? r?.confirmedAt ?? null : null;
    const state: ReadState = confirmedAt ? 'CONFIRMED' : r?.seenAt ? 'SEEN' : 'NOT_YET';
    return { ...p, state, seenAt: r?.seenAt ?? null, confirmedAt };
  });
  return {
    people,
    total: people.length,
    seen: people.filter(p => p.state !== 'NOT_YET').length,
    confirmed: people.filter(p => p.state === 'CONFIRMED').length,
  };
}

