import { describe, it, expect } from 'vitest';
import { NEWS_LIST_LIMIT, NEWS_MAX_PAST_START_DAYS, NEWS_SHOW_DAYS, enrolmentNews, enrolmentNewsOn, recentVisibleNews, visibleNews } from '../../services/schoolNews.logic.js';

// School news — what an enrolment post says, and which posts Home shows.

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

  it('shows recent posts nobody hid, newest first, a handful at most', () => {
    const post = (id: string, ago: number, hidden = false) => ({ id, postedAt: daysAgo(ago), hiddenAt: hidden ? TODAY : null });
    const rows = [post('old', NEWS_SHOW_DAYS + 1), post('hidden', 1, true), post('a', 3), post('b', 1)];
    expect(visibleNews(rows, TODAY).map(r => r.id)).toEqual(['b', 'a']);
    const many = Array.from({ length: NEWS_LIST_LIMIT + 3 }, (_, i) => post(`p${i}`, i % NEWS_SHOW_DAYS));
    expect(visibleNews(many, TODAY)).toHaveLength(NEWS_LIST_LIMIT);
  });

  it('lists every recent post nobody hid on the Notices board, newest first, with no limit of 5 (AC-NB-33)', () => {
    const post = (id: string, ago: number, hidden = false) => ({ id, postedAt: daysAgo(ago), hiddenAt: hidden ? TODAY : null });
    const many = Array.from({ length: 7 }, (_, i) => post(`p${i}`, i + 1));
    expect(recentVisibleNews([...many, post('hidden', 1, true), post('old', NEWS_SHOW_DAYS + 1)], TODAY).map(r => r.id))
      .toEqual(['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6']);
    expect(recentVisibleNews([post('edge', NEWS_SHOW_DAYS)], TODAY).map(r => r.id)).toEqual(['edge']);
  });
});
