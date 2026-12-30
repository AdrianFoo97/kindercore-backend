import { describe, it, expect } from 'vitest';
import {
  NEWS_LIST_LIMIT, NEWS_MAX_PAST_START_DAYS, NEWS_SEEN_KEEP_DAYS, NEWS_SHOW_DAYS_DEFAULT, NEWS_SHOW_DAYS_MAX, NEWS_SHOW_DAYS_MIN, NEWS_SHOW_DAYS_SETTING,
  enrolmentNews, monthTotalSentence, newsPinned, newsShowDays, newsShowDaysProblem, recentVisibleNews, visibleNews,
} from '../../services/schoolNews.logic.js';

// School news — what an enrolment post says, and which posts Home and the board show for how long (§16: the period is a
// setting, 4 days unless changed, whole days 1 to 30, counted from the moment of posting).

const PKG = { programme: 'Full Day', age: 4 };
const TODAY = new Date(2026, 10, 26); // 26 Nov 2026
const daysAgo = (n: number) => new Date(TODAY.getTime() - n * 24 * 60 * 60 * 1000);

/** A first day as the database keeps it: the calendar day at midnight UTC. */
const day = (ymd: string) => new Date(`${ymd}T00:00:00Z`);
/** A moment given in Malaysia time (UTC+8). */
const myt = (local: string) => new Date(`${local}+08:00`);
/** Tue 15 Dec 2026, 10 AM in Malaysia. */
const TUE_15_DEC = myt('2026-12-15T10:00:00');

describe('School news', () => {
  it('says a new child is joining or has joined their class, by class and start date only — never their name (BR-NB-34, AC-NB-31)', () => {
    expect(enrolmentNews(PKG, day('2026-12-15'), TUE_15_DEC)).toEqual({ title: 'New student joining Full Day (4Y)', body: 'Starts Tue 15 Dec.' });
    expect(enrolmentNews(PKG, day('2026-12-18'), TUE_15_DEC)).toEqual({ title: 'New student joining Full Day (4Y)', body: 'Starts Fri 18 Dec.' });
    expect(enrolmentNews(PKG, day('2026-11-30'), TUE_15_DEC)).toEqual({ title: 'New student joined Full Day (4Y)', body: 'Started Mon 30 Nov.' });
    expect(enrolmentNews(PKG, day('2026-12-14'), TUE_15_DEC)).toEqual({ title: 'New student joined Full Day (4Y)', body: 'Started Mon 14 Dec.' });
    expect(enrolmentNews({ programme: 'Half Day', age: 5 }, day('2026-12-15'), TUE_15_DEC)?.title).toBe('New student joining Half Day (5Y)');
  });

  it('adds the year only when the first day isn’t in the year the post is made, Malaysia time (BR-NB-34, AC-NB-31, AC-NB-88, AC-NB-91)', () => {
    // Posted in December 2026 for a January start.
    expect(enrolmentNews(PKG, day('2027-01-05'), TUE_15_DEC)?.body).toBe('Starts Tue 5 Jan 2027.');
    expect(enrolmentNews(PKG, myt('2027-01-04T00:00:00'), myt('2026-12-10T11:00:00'))?.body).toBe('Starts Mon 4 Jan 2027.');
    // Announced on Tue 5 Jan 2027 for a child who started on Mon 28 Dec 2026.
    expect(enrolmentNews(PKG, day('2026-12-28'), myt('2027-01-05T10:00:00'))).toEqual({ title: 'New student joined Full Day (4Y)', body: 'Started Mon 28 Dec 2026.' });
    // 12:30 AM on 1 January in Malaysia is already 2027 — still 31 December in UTC.
    const newYear = myt('2027-01-01T00:30:00');
    expect(enrolmentNews(PKG, day('2027-01-04'), newYear)?.body).toBe('Starts Mon 4 Jan.');
    expect(enrolmentNews(PKG, day('2026-12-31'), newYear)?.body).toBe('Started Thu 31 Dec 2026.');
    // 11:59 PM on 31 December in Malaysia is still 2026.
    expect(enrolmentNews(PKG, day('2027-01-04'), myt('2026-12-31T23:59:00'))?.body).toBe('Starts Mon 4 Jan 2027.');
  });

  it('judges “today” in Malaysia — a post made before 8 AM doesn’t read against yesterday (BR-NB-34)', () => {
    const wed6am = myt('2026-12-16T06:00:00'); // still Tue 15 Dec in UTC
    expect(enrolmentNews(PKG, day('2026-12-16'), wed6am)).toEqual({ title: 'New student joining Full Day (4Y)', body: 'Starts Wed 16 Dec.' });
    expect(enrolmentNews(PKG, day('2026-12-15'), wed6am)).toEqual({ title: 'New student joined Full Day (4Y)', body: 'Started Tue 15 Dec.' });
    expect(enrolmentNews(PKG, day('2026-12-16'), myt('2026-12-16T00:00:00'))?.title).toBe('New student joining Full Day (4Y)'); // midnight
    expect(enrolmentNews(PKG, day('2026-12-16'), myt('2026-12-16T23:59:59'))?.title).toBe('New student joining Full Day (4Y)');
    expect(enrolmentNews(PKG, day('2026-12-16'), myt('2026-12-17T00:00:00'))?.title).toBe('New student joined Full Day (4Y)');
  });

  it('with no first day, reads the enrolment moment as a Malaysian day — 11 PM UTC on 15 Dec is Wed 16 Dec (BR-NB-34)', () => {
    const enrolledAt = new Date('2026-12-15T23:00:00Z'); // 7 AM on Wed 16 Dec in Malaysia, e.g. an import's timestamp
    expect(enrolmentNews(PKG, enrolledAt, myt('2026-12-16T10:00:00'))).toEqual({ title: 'New student joining Full Day (4Y)', body: 'Starts Wed 16 Dec.' });
    expect(enrolmentNews(PKG, enrolledAt, myt('2026-12-16T07:30:00'))).toEqual({ title: 'New student joining Full Day (4Y)', body: 'Starts Wed 16 Dec.' });
    expect(enrolmentNews(PKG, enrolledAt, myt('2026-12-17T09:00:00'))).toEqual({ title: 'New student joined Full Day (4Y)', body: 'Started Wed 16 Dec.' });
    // 3 PM UTC is still the same Malaysian day (11 PM).
    expect(enrolmentNews(PKG, new Date('2026-12-15T15:00:00Z'), myt('2026-12-16T10:00:00'))?.body).toBe('Started Tue 15 Dec.');
  });

  it('never says “Great news” or “warm welcome” in a new post (AC-NB-91)', () => {
    const starts = ['2026-11-15', '2026-12-01', '2026-12-15', '2026-12-31', '2027-01-04', '2020-01-06'].map(day);
    const nows = [TUE_15_DEC, myt('2027-01-01T00:30:00'), myt('2026-12-16T06:00:00')];
    let checked = 0;
    for (const start of starts) for (const now of nows) {
      const post = enrolmentNews(PKG, start, now, true)!;
      for (const words of [post.title, post.body]) expect(words, `${start.toISOString()} at ${now.toISOString()}`).not.toMatch(/great news|warm welcome/i);
      checked += 1;
    }
    expect(checked).toBe(18);
  });

  it('doesn’t post for a start date long past — importing old records isn’t news', () => {
    // 30 days before Tue 15 Dec is Sun 15 Nov.
    expect(enrolmentNews(PKG, day('2026-11-15'), TUE_15_DEC)).not.toBeNull();
    expect(enrolmentNews(PKG, day('2026-11-14'), TUE_15_DEC)).toBeNull();
    expect(enrolmentNews(PKG, day('2020-01-06'), TUE_15_DEC)).toBeNull();
    expect(NEWS_MAX_PAST_START_DAYS).toBe(30);
  });

  it('posts an old start only when someone chose to announce it — 8 Nov is 30 days before 8 Dec, 7 Nov is 31 (AC-NB-73)', () => {
    // 7 AM on 8 Dec in Malaysia — still 7 Dec in UTC, so the days are counted from Malaysia's 8 Dec.
    const on8Dec = (start: string, chosen?: boolean) => enrolmentNews(PKG, day(start), myt('2026-12-08T07:00:00'), chosen)?.body ?? null;
    expect(on8Dec('2026-11-08')).toBe('Started Sun 8 Nov.');
    expect(on8Dec('2026-11-07')).toBeNull();
    expect(on8Dec('2026-11-07', false)).toBeNull();
    expect(on8Dec('2026-11-07', true)).toBe('Started Sat 7 Nov.');
    expect(on8Dec('2026-12-08', true)).toBe('Starts Tue 8 Dec.');
    expect(on8Dec('2020-01-06', true)).toBe('Started Mon 6 Jan 2020.');
  });

  it('shows Home only the newest recent post nobody hid', () => {
    const post = (id: string, ago: number, hidden = false) => ({ id, postedAt: daysAgo(ago), hiddenAt: hidden ? TODAY : null });
    const rows = [post('old', NEWS_SHOW_DAYS_DEFAULT + 1), post('hidden', 1, true), post('a', 3), post('b', 1)];
    expect(NEWS_LIST_LIMIT).toBe(1); // user, 2026-12-15: "always show the latest only"
    expect(visibleNews(rows, TODAY, NEWS_SHOW_DAYS_DEFAULT).map(r => r.id)).toEqual(['b']);
    expect(visibleNews(rows.filter(r => r.id !== 'b'), TODAY, NEWS_SHOW_DAYS_DEFAULT).map(r => r.id)).toEqual(['a']);
    const many = Array.from({ length: NEWS_LIST_LIMIT + 3 }, (_, i) => post(`p${i}`, i % NEWS_SHOW_DAYS_DEFAULT));
    expect(visibleNews(many, TODAY, NEWS_SHOW_DAYS_DEFAULT)).toHaveLength(NEWS_LIST_LIMIT);
  });

  it('lists every recent post nobody hid on the Notices board, newest first, with no limit of 5 (AC-NB-33)', () => {
    const post = (id: string, ago: number, hidden = false) => ({ id, postedAt: daysAgo(ago), hiddenAt: hidden ? TODAY : null });
    const many = Array.from({ length: 7 }, (_, i) => post(`p${i}`, i + 1));
    expect(recentVisibleNews([...many, post('hidden', 1, true), post('old', 15)], TODAY, 14).map(r => r.id))
      .toEqual(['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6']);
    expect(recentVisibleNews([post('edge', 14)], TODAY, 14).map(r => r.id)).toEqual(['edge']);
  });

  it('shows a post for the set number of days × 24 hours from when it was made — Monday 3 PM to Friday 3 PM with 4 days (AC-NB-81)', () => {
    const monday3pm = new Date('2026-12-14T07:00:00.000Z'); // Mon 14 Dec 2026, 3:00 PM in Malaysia
    const post = [{ id: 'mon', postedAt: monday3pm, hiddenAt: null }];
    const at = (iso: string, days = 4) => recentVisibleNews(post, new Date(iso), days).map(r => r.id);
    expect(at('2026-12-18T06:59:00.000Z')).toEqual(['mon']); // Fri 2:59 PM
    expect(at('2026-12-18T07:00:00.000Z')).toEqual(['mon']); // Fri 3:00 PM — the last moment
    expect(at('2026-12-18T07:01:00.000Z')).toEqual([]); // Fri 3:01 PM — not to the end of the day
    expect(visibleNews(post, new Date('2026-12-18T07:01:00.000Z'), 4)).toEqual([]);
    // The same post with 1 day or 30 days.
    expect(at('2026-12-15T07:01:00.000Z', 1)).toEqual([]);
    expect(at('2027-01-13T06:59:00.000Z', 30)).toEqual(['mon']);
  });

  it('pins a post for 3 days unless the school saved another whole number of days from 1 to 30 — a saved 4 stays 4 (BR-NB-77, 129; AC-NB-124, 127)', () => {
    expect(NEWS_SHOW_DAYS_SETTING).toBe('school_news_show_days');
    expect([NEWS_SHOW_DAYS_DEFAULT, NEWS_SHOW_DAYS_MIN, NEWS_SHOW_DAYS_MAX]).toEqual([3, 1, 30]);
    expect(newsShowDays(undefined)).toBe(3);
    expect(newsShowDays(4)).toBe(4);
    expect(newsShowDays(1)).toBe(1);
    expect(newsShowDays(30)).toBe(30);
    expect(newsShowDays('7')).toBe(7);
    for (const unreadable of [0, 31, 2.5, 'four', '', null]) expect(newsShowDays(unreadable), String(unreadable)).toBe(3);
  });

  it('pins a post made Monday 3 PM, Malaysia time, until Thursday 3 PM with 3 days — from 3:01 PM it is an ordinary Latest row (AC-NB-124)', () => {
    const monday3pm = new Date('2026-12-14T07:00:00.000Z'); // Mon 14 Dec 2026, 3:00 PM in Malaysia
    expect(newsPinned(monday3pm, new Date('2026-12-14T07:00:00.000Z'), 3)).toBe(true);
    expect(newsPinned(monday3pm, new Date('2026-12-17T07:00:00.000Z'), 3)).toBe(true); // Thu 3:00 PM
    expect(newsPinned(monday3pm, new Date('2026-12-17T07:01:00.000Z'), 3)).toBe(false); // Thu 3:01 PM
    expect(newsPinned(monday3pm, new Date('2026-12-21T07:01:00.000Z'), 7)).toBe(false);
    expect(newsPinned(monday3pm, new Date('2026-12-21T06:59:00.000Z'), 7)).toBe(true);
  });

  it('refuses a period that isn’t a whole number of days from 1 to 30, saying why — never rounding it', () => {
    expect(newsShowDaysProblem(1)).toBeNull();
    expect(newsShowDaysProblem(30)).toBeNull();
    expect(newsShowDaysProblem('4')).toBeNull();
    expect(newsShowDaysProblem(0)).toBe('Use 1 to 30 days.');
    expect(newsShowDaysProblem(31)).toBe('Use 1 to 30 days.');
    expect(newsShowDaysProblem('-5')).toBe('Use 1 to 30 days.'); // a whole number, out of range
    expect(newsShowDaysProblem(2.5)).toBe('Use a whole number of days.');
    expect(newsShowDaysProblem('2.5')).toBe('Use a whole number of days.');
    expect(newsShowDaysProblem('four')).toBe('Use a whole number of days.');
    // Number() would read these as 5 and 10 — saved as something other than what was typed.
    expect(newsShowDaysProblem('0x5')).toBe('Use a whole number of days.');
    expect(newsShowDaysProblem('1e1')).toBe('Use a whole number of days.');
    expect(newsShowDaysProblem('')).toBe('Enter a number of days.');
    expect(newsShowDaysProblem('  ')).toBe('Enter a number of days.');
    expect(newsShowDaysProblem(null)).toBe('Enter a number of days.');
  });

  it('keeps seen records for 60 days — twice the longest period — whatever the period is (BR-NB-82)', () => {
    expect(NEWS_SEEN_KEEP_DAYS).toBe(60);
    expect(NEWS_SEEN_KEEP_DAYS).toBeGreaterThanOrEqual(NEWS_SHOW_DAYS_MAX * 2);
  });

  it('ends an enrolment post with the month’s total, naming the month — “first” for one, digits from two (BR-NB-87)', () => {
    expect(monthTotalSentence(1, 11)).toBe('Our first new enrolment in December!');
    expect(monthTotalSentence(2, 11)).toBe('That\'s 2 new enrolments in December so far!');
    expect(monthTotalSentence(3, 11)).toBe('That\'s 3 new enrolments in December so far!');
    expect(monthTotalSentence(1, 0)).toBe('Our first new enrolment in January!');
    expect(monthTotalSentence(12, 5)).toBe('That\'s 12 new enrolments in June so far!');
  });
});
