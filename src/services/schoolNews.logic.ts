// School news — what a post says, with no database (unit-tested).
// First kind: a new child enrols. For everyone to celebrate, so it shares only
// the class and the start date — never the child's name, parents, fees or photo.

import { storedDays, wholeDaysProblem } from './days.logic.js';
import { malaysiaDate } from './staffAccess.service.js';

export type SchoolNewsKind = 'ENROLMENT';

/** A post goes out only for a child starting now-ish: a past start older than this is an import of old records, not news. */
export const NEWS_MAX_PAST_START_DAYS = 30;
/** "Show school news for" (Settings → Staff notices): how long a post is pinned on the board and shows on Home (BR-NB-77; ADR 0075). */
export const NEWS_SHOW_DAYS_SETTING = 'school_news_show_days';
export const NEWS_SHOW_DAYS_DEFAULT = 3;
export const NEWS_SHOW_DAYS_MIN = 1;
export const NEWS_SHOW_DAYS_MAX = 30;
/** Seen records are kept this long, whatever the setting — twice the longest period (BR-NB-82). A post past its pin
 *  never counts as unread (BR-NB-131), so a record purged later changes nothing anyone sees. */
export const NEWS_SEEN_KEEP_DAYS = NEWS_SHOW_DAYS_MAX * 2;
/** The most school-news posts the board reads, newest first (ADR 0075): after its pin a post stays in Latest, so the read is bounded. */
export const BOARD_NEWS_LIMIT = 100;
/** Home shows only the newest post; the rest are on the Notices board ("See all") — user, 2026-12-15: "always show the latest only". */
export const NEWS_LIST_LIMIT = 1;
/** Setting that turns enrolment posts on or off (Settings → Staff notices; noticeKinds.logic's switch). On unless switched off. */
export const ENROLMENT_NEWS_SETTING = 'school_news_enrolments';

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Full Day (4Y)" — the programme and the age group the package is for. */
export const classLabel = (pkg: { programme: string; age: number }): string => `${pkg.programme} (${pkg.age}Y)`;

/** "Tue 15 Dec", or "Mon 4 Jan 2027" when the day isn't in `postYear` (BR-NB-34). `day` is a calendar day at UTC midnight. */
const dayText = (day: Date, postYear: number) => {
  const year = day.getUTCFullYear();
  return `${WEEKDAYS[day.getUTCDay()]} ${day.getUTCDate()} ${MONTHS[day.getUTCMonth()]}${year === postYear ? '' : ` ${year}`}`;
};

/**
 * The post for a new enrolment, or null when it isn't news (a start date long past — e.g. importing last year's students),
 * unless someone chose to announce it. `start` and `now` are both judged as Malaysian days,
 * so a post made before 08:00 Malaysia time doesn't read against yesterday.
 */
export function enrolmentNews(pkg: { programme: string; age: number }, start: Date, now: Date, chosen = false): { title: string; body: string } | null {
  // Malaysia day of the start: right for a calendar date stored at UTC midnight (start date, picked enrolment date) and for
  // a real moment (an imported or defaulted enrolledAt) alike.
  const startDay = new Date(`${malaysiaDate(start)}T00:00:00Z`).getTime();
  const today = new Date(`${malaysiaDate(now)}T00:00:00Z`);
  const daysPast = Math.round((today.getTime() - startDay) / DAY_MS);
  if (daysPast > NEWS_MAX_PAST_START_DAYS && !chosen) return null;
  const date = dayText(new Date(startDay), today.getUTCFullYear());
  // Short, so it fits the Home card (user, 2026-12-15); the month's total carries the excitement.
  return daysPast > 0
    ? { title: `New student joined ${classLabel(pkg)}`, body: `Started ${date}.` }
    : { title: `New student joining ${classLabel(pkg)}`, body: `Starts ${date}.` };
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

/** Why this "Show school news for" value can't be saved, or null — whole days 1–30, never clamped. */
export const newsShowDaysProblem = (value: unknown): string | null => wholeDaysProblem(value, NEWS_SHOW_DAYS_MIN, NEWS_SHOW_DAYS_MAX);

/** The stored setting as days — 3 when nothing (valid) is saved. */
export const newsShowDays = (stored: unknown): number => storedDays(stored, NEWS_SHOW_DAYS_MIN, NEWS_SHOW_DAYS_MAX, NEWS_SHOW_DAYS_DEFAULT);

/** The earliest post time still showing with this period: days × 24 hours before now (BR-NB-79). */
export const newsShowsFrom = (now: Date, days: number): Date => new Date(now.getTime() - days * DAY_MS);

/** Pinned on the board while it's new: posted within the last `days` × 24 hours (ADR 0075). After that it's a Latest row. */
export const newsPinned = (postedAt: Date, now: Date, days: number): boolean => postedAt.getTime() >= newsShowsFrom(now, days).getTime();

/** Every post still new: not hidden, posted within `days`, newest first. */
export function recentVisibleNews<T extends { postedAt: Date; hiddenAt: Date | null }>(rows: T[], now: Date, days: number): T[] {
  const from = newsShowsFrom(now, days).getTime();
  return rows
    .filter(r => !r.hiddenAt && r.postedAt.getTime() >= from)
    .sort((a, b) => b.postedAt.getTime() - a.postedAt.getTime());
}

/** Posts shown on Home: as recentVisibleNews, at most NEWS_LIST_LIMIT. */
export const visibleNews = <T extends { postedAt: Date; hiddenAt: Date | null }>(rows: T[], now: Date, days: number): T[] =>
  recentVisibleNews(rows, now, days).slice(0, NEWS_LIST_LIMIT);
