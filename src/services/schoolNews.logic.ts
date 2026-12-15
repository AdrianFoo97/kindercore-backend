// School news — what a post says, with no database (unit-tested).
// First kind: a new child enrols. For everyone to celebrate, so it shares only
// the class and the start date — never the child's name, parents, fees or photo.

import { storedDays, wholeDaysProblem } from './days.logic.js';

export type SchoolNewsKind = 'ENROLMENT';

/** A post goes out only for a child starting now-ish: a past start older than this is an import of old records, not news. */
export const NEWS_MAX_PAST_START_DAYS = 30;
/** "Show school news for" (Settings → Students → School news): how long a post stays on Home and the board (BR-NB-77). */
export const NEWS_SHOW_DAYS_SETTING = 'school_news_show_days';
export const NEWS_SHOW_DAYS_DEFAULT = 4;
export const NEWS_SHOW_DAYS_MIN = 1;
export const NEWS_SHOW_DAYS_MAX = 30;
/** Seen records are kept this long, whatever the setting — twice the longest period (BR-NB-82). */
export const NEWS_SEEN_KEEP_DAYS = NEWS_SHOW_DAYS_MAX * 2;
/** Home shows only the newest post; the rest are on the Notices board ("See all") — user, 2026-12-15: "always show the latest only". */
export const NEWS_LIST_LIMIT = 1;
/** Setting that turns enrolment posts on or off (Settings → Students → School news). On unless switched off. */
export const ENROLMENT_NEWS_SETTING = 'school_news_enrolments';

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Full Day (4Y)" — the programme and the age group the package is for. */
export const classLabel = (pkg: { programme: string; age: number }): string => `${pkg.programme} (${pkg.age}Y)`;

/** "Wed 9 Dec 2026". */
const dayText = (d: Date) => `${WEEKDAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;

/**
 * The post for a new enrolment, or null when it isn't news (a start date long
 * past — e.g. importing last year's students), unless someone chose to announce it. `today` and `start` are compared by day.
 */
export function enrolmentNews(pkg: { programme: string; age: number }, start: Date, today: Date, chosen = false): { title: string; body: string } | null {
  const startDay = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate());
  const todayDay = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const daysPast = Math.round((todayDay - startDay) / DAY_MS);
  if (daysPast > NEWS_MAX_PAST_START_DAYS && !chosen) return null;
  return {
    // For staff, so it reads as good news for the school (user, 2026-12-09: "should be an excited news, and why new friends").
    title: daysPast > 0 ? `Great news — a new student has joined ${classLabel(pkg)}!` : `Great news — a new student is joining ${classLabel(pkg)}!`,
    body: daysPast > 0 ? `Started ${dayText(start)}. Say hello and give them a warm welcome.` : `Starting ${dayText(start)}. Let's give them a warm welcome.`,
  };
}

const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * The month's running total, added to the end of an enrolment post (BR-NB-83–87). `n` counts this post; `monthIndex` is
 * the Malaysian month it's posted in (0 = January). The month is named, never "this month" — a post may be read next month.
 */
export function monthTotalSentence(n: number, monthIndex: number): string {
  const month = FULL_MONTHS[monthIndex];
  return n <= 1 ? `Our first new enrolment in ${month}!` : `That's ${n} new enrolments in ${month} so far!`;
}

/** Whether the on/off setting allows enrolment posts (missing or anything but false = on). */
export const enrolmentNewsOn = (value: unknown): boolean => value !== false && value !== 'false';

/** Why this "Show school news for" value can't be saved, or null — whole days 1–30, never clamped. */
export const newsShowDaysProblem = (value: unknown): string | null => wholeDaysProblem(value, NEWS_SHOW_DAYS_MIN, NEWS_SHOW_DAYS_MAX);

/** The stored setting as days — 4 when nothing (valid) is saved. */
export const newsShowDays = (stored: unknown): number => storedDays(stored, NEWS_SHOW_DAYS_MIN, NEWS_SHOW_DAYS_MAX, NEWS_SHOW_DAYS_DEFAULT);

/** The earliest post time still showing with this period: days × 24 hours before now (BR-NB-79). */
export const newsShowsFrom = (now: Date, days: number): Date => new Date(now.getTime() - days * DAY_MS);

/** Every post still showing: not hidden, posted within `days`, newest first — the Notices board shows them all. */
export function recentVisibleNews<T extends { postedAt: Date; hiddenAt: Date | null }>(rows: T[], now: Date, days: number): T[] {
  const from = newsShowsFrom(now, days).getTime();
  return rows
    .filter(r => !r.hiddenAt && r.postedAt.getTime() >= from)
    .sort((a, b) => b.postedAt.getTime() - a.postedAt.getTime());
}

/** Posts shown on Home: as recentVisibleNews, at most NEWS_LIST_LIMIT. */
export const visibleNews = <T extends { postedAt: Date; hiddenAt: Date | null }>(rows: T[], now: Date, days: number): T[] =>
  recentVisibleNews(rows, now, days).slice(0, NEWS_LIST_LIMIT);
