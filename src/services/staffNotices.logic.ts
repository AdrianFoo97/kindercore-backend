// Staff noticeboard — the rules with no database (requirement staff-noticeboard.md BR-NB-*, ADR 0018). Unit-tested.
// Who a notice reaches is a rule (everyone, or branches and/or departments) worked out live on every read; every day
// boundary is the Malaysian calendar day (malaysiaDate — the one copy).

import { malaysiaDate } from './staffAccess.service.js';

export const NOTICE_TITLE_MAX = 120;
export const NOTICE_TEXT_MAX = 5000;
export const MAX_NOTICE_ATTACHMENTS = 5;
/** School-wide default for a new notice's Show until (BR-NB-29): whole days, 1–365, 30 until changed. */
export const SHOW_DAYS_SETTING = 'staff_notice_show_days';
export const SHOW_DAYS_DEFAULT = 30;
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

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Why this Show until can't be saved, or null. Never moved silently — a past date is refused with the reason. */
export function showUntilProblem(showUntil: string | null, now: Date): string | null {
  if (showUntil === null) return null;
  // A real day only — '2026-02-31' would roll over to 3 March in JS and be refused by MySQL.
  const parsed = Date.parse(`${showUntil}T00:00:00Z`);
  if (!DATE_RE.test(showUntil) || Number.isNaN(parsed) || new Date(parsed).toISOString().slice(0, 10) !== showUntil) return 'Choose a valid Show until date.';
  return showUntil < malaysiaDate(now) ? 'Show until can’t be before today.' : null;
}

/** Why this "Show new notices for" value can't be saved, or null. Whole days 1–365; nothing is clamped. */
export function showDaysProblem(value: unknown): string | null {
  if (value === '' || value === null || value === undefined) return 'Enter a number of days.';
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return 'Enter a number of days.';
  if (!Number.isInteger(n)) return 'Use a whole number of days.';
  return n < SHOW_DAYS_MIN || n > SHOW_DAYS_MAX ? `Use ${SHOW_DAYS_MIN} to ${SHOW_DAYS_MAX} days.` : null;
}

/** The stored setting as days — the default when missing or unreadable. */
export function showDays(stored: unknown): number {
  const n = typeof stored === 'string' ? Number(stored) : stored;
  return typeof n === 'number' && showDaysProblem(n) === null ? n : SHOW_DAYS_DEFAULT;
}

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

/** A board item: a notice, a school-news post or a school event (the last two never pinned, never confirmable). */
export interface BoardItem {
  type: 'NOTICE' | 'SCHOOL_NEWS' | 'EVENT';
  at: Date;
  pinned: boolean;
  /** Asks this person to confirm and they haven't yet. */
  waiting: boolean;
}

/** Board order (BR-NB-11): waiting for my confirmation, then pinned, then the rest — newest first within each. */
export function boardOrder<T extends BoardItem & { sortKey?: string }>(items: T[]): T[] {
  const group = (i: T) => (i.waiting ? 0 : i.pinned ? 1 : 2);
  // Told at the same moment (events shared together, BR-EV-36): by their own order — an event's month or first day.
  return [...items].sort((a, b) => group(a) - group(b) || b.at.getTime() - a.at.getTime() || (a.sortKey ?? '').localeCompare(b.sortKey ?? ''));
}

/** Pinned only while current — a pin on a notice whose Show until has passed does nothing. */
export const effectivePinned = (n: { pinned: boolean; showUntil: string | null }, now: Date) => n.pinned && isCurrent(n.showUntil, now);

/** How many board items this person hasn't seen (the tab badge: notices and school news, BR-NB-12 / 39). */
export const unreadCount = (items: { seen: boolean }[]) => items.filter(i => !i.seen).length;

/** Remind at most once per Malaysian day per notice (BR-NB-18). */
export const canRemind = (lastRemindedAt: Date | null, now: Date) => !lastRemindedAt || malaysiaDate(lastRemindedAt) < malaysiaDate(now);

type NoticeState = { status: NoticeStatus; asksConfirm: boolean; showUntil: string | null; lastRemindedAt: Date | null };

/** May this notice be reminded now: posted, current, asking for confirmation, not yet reminded today (BR-NB-17). */
export const remindable = (n: NoticeState, now: Date) => n.status === 'POSTED' && n.asksConfirm && isCurrent(n.showUntil, now) && canRemind(n.lastRemindedAt, now);

/** May this person confirm it now: posted, current, asking, they're in its audience and haven't yet (BR-NB-14). */
export const canConfirm = (n: Omit<NoticeState, 'lastRemindedAt'>, inIt: boolean, confirmed: boolean, now: Date) =>
  n.status === 'POSTED' && n.asksConfirm && isCurrent(n.showUntil, now) && inIt && !confirmed;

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

/** What an edit can change on a notice (besides its files). */
export interface NoticeContent { title: string; body: string; audience: NoticeAudience; pinned: boolean; asksConfirm: boolean; showUntil: string | null; categoryId: string }

/**
 * Did an edit change only the notice's category (BR-NB-54)? Then it's still an edit (Edited, history) but never asks
 * staff to confirm again. `filesChanged`: attachments were added or removed.
 */
export function changesOnlyCategory(before: NoticeContent, after: NoticeContent, filesChanged: boolean): boolean {
  const sameAudience = (a: NoticeAudience, b: NoticeAudience) => a.everyone === b.everyone
    && (a.everyone || (JSON.stringify([...a.branchIds].sort()) === JSON.stringify([...b.branchIds].sort())
      && JSON.stringify([...a.departmentIds].sort()) === JSON.stringify([...b.departmentIds].sort())));
  return before.categoryId !== after.categoryId && !filesChanged
    && before.title.trim() === after.title.trim() && before.body === after.body && before.pinned === after.pinned
    && before.asksConfirm === after.asksConfirm && before.showUntil === after.showUntil && sameAudience(before.audience, after.audience);
}
