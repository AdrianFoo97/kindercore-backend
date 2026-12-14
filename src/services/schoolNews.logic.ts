// School news — what a post says, with no database (unit-tested).
// First kind: a new child enrols. For everyone to celebrate, so it shares only
// the class and the start date — never the child's name, parents, fees or photo.

export type SchoolNewsKind = 'ENROLMENT';

/** A post goes out only for a child starting now-ish: a past start older than this is an import of old records, not news. */
export const NEWS_MAX_PAST_START_DAYS = 30;
/** How long a post stays on everyone's Home. */
export const NEWS_SHOW_DAYS = 14;
/** At most this many posts on Home. */
export const NEWS_LIST_LIMIT = 5;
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

/** Whether the on/off setting allows enrolment posts (missing or anything but false = on). */
export const enrolmentNewsOn = (value: unknown): boolean => value !== false && value !== 'false';

/** Every post still showing: not hidden, posted within NEWS_SHOW_DAYS, newest first — the Notices board shows them all. */
export function recentVisibleNews<T extends { postedAt: Date; hiddenAt: Date | null }>(rows: T[], now: Date): T[] {
  const from = now.getTime() - NEWS_SHOW_DAYS * DAY_MS;
  return rows
    .filter(r => !r.hiddenAt && r.postedAt.getTime() >= from)
    .sort((a, b) => b.postedAt.getTime() - a.postedAt.getTime());
}

/** Posts shown on Home: as recentVisibleNews, at most NEWS_LIST_LIMIT. */
export const visibleNews = <T extends { postedAt: Date; hiddenAt: Date | null }>(rows: T[], now: Date): T[] =>
  recentVisibleNews(rows, now).slice(0, NEWS_LIST_LIMIT);
