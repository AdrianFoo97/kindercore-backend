import { describe, it, expect } from 'vitest';
import {
  NEWS_LIST_LIMIT, NEWS_MAX_PAST_START_DAYS, NEWS_SEEN_KEEP_DAYS, NEWS_SHOW_DAYS_DEFAULT, NEWS_SHOW_DAYS_MAX, NEWS_SHOW_DAYS_MIN, NEWS_SHOW_DAYS_SETTING,
  enrolmentNews, enrolmentNewsOn, monthTotalSentence, newsShowDays, newsShowDaysProblem, recentVisibleNews, visibleNews,
} from '../../services/schoolNews.logic.js';

// School news — what an enrolment post says, and which posts Home and the board show for how long (§16: the period is a
// setting, 4 days unless changed, whole days 1 to 30, counted from the moment of posting).

const PKG = { programme: 'Full Day', age: 4 };
const TODAY = new Date(2026, 10, 26); // 26 Nov 2026
const daysAgo = (n: number) => new Date(TODAY.getTime() - n * 24 * 60 * 60 * 1000);

describe('School news', () => {
  it('celebrates a new child by class and start date only — never their name', () => {
    expect(enrolmentNews(PKG, new Date(2026, 11, 3), TODAY)).toEqual({
      title: 'Great news — a new student is joining Full Day (4Y)!',
      body: 'Starting Thu 3 Dec 2026. Let\'s give them a warm welcome.',
    });
    expect(enrolmentNews(PKG, new Date(2026, 10, 20), TODAY)).toEqual({
      title: 'Great news — a new student has joined Full Day (4Y)!',
      body: 'Started Fri 20 Nov 2026. Say hello and give them a warm welcome.',
    });
    // Starting today is still news to come: "is joining".
    expect(enrolmentNews(PKG, TODAY, TODAY)).toEqual({
      title: 'Great news — a new student is joining Full Day (4Y)!',
      body: 'Starting Thu 26 Nov 2026. Let\'s give them a warm welcome.',
    });
  });

  it('doesn’t post for a start date long past — importing old records isn’t news', () => {
    expect(enrolmentNews(PKG, daysAgo(NEWS_MAX_PAST_START_DAYS), TODAY)).not.toBeNull();
    expect(enrolmentNews(PKG, daysAgo(NEWS_MAX_PAST_START_DAYS + 1), TODAY)).toBeNull();
  });

  it('posts an old start only when someone chose to announce it — 8 Nov is 30 days before 8 Dec, 7 Nov is 31 (AC-NB-73)', () => {
    const on8Dec = (start: Date, chosen?: boolean) => enrolmentNews(PKG, start, new Date(2026, 11, 8), chosen)?.body ?? null;
    expect(on8Dec(new Date(2026, 10, 8))).toBe('Started Sun 8 Nov 2026. Say hello and give them a warm welcome.');
    expect(on8Dec(new Date(2026, 10, 7))).toBeNull();
    expect(on8Dec(new Date(2026, 10, 7), false)).toBeNull();
    expect(on8Dec(new Date(2026, 10, 7), true)).toBe('Started Sat 7 Nov 2026. Say hello and give them a warm welcome.');
    expect(on8Dec(new Date(2026, 11, 8), true)).toBe('Starting Tue 8 Dec 2026. Let\'s give them a warm welcome.');
  });

  it('is on unless switched off', () => {
    expect(enrolmentNewsOn(undefined)).toBe(true);
    expect(enrolmentNewsOn(true)).toBe(true);
    expect(enrolmentNewsOn(false)).toBe(false);
    expect(enrolmentNewsOn('false')).toBe(false);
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

  it('shows 4 days unless the school saved another whole number of days from 1 to 30 (BR-NB-77)', () => {
    expect(NEWS_SHOW_DAYS_SETTING).toBe('school_news_show_days');
    expect([NEWS_SHOW_DAYS_DEFAULT, NEWS_SHOW_DAYS_MIN, NEWS_SHOW_DAYS_MAX]).toEqual([4, 1, 30]);
    expect(newsShowDays(undefined)).toBe(4);
    expect(newsShowDays(1)).toBe(1);
    expect(newsShowDays(30)).toBe(30);
    expect(newsShowDays('7')).toBe(7);
    for (const unreadable of [0, 31, 2.5, 'four', '', null]) expect(newsShowDays(unreadable), String(unreadable)).toBe(4);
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
