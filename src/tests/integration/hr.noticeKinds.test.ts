import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoles, authRoleViews, departments, leads, notificationMutes, notifications, positions, profitSharePublications, schoolEvents,
  schoolNews, staffNoticeDeletions, staffNoticeEvents, staffNoticeSeen, staffNotices, students, systemSettings, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { BOARD_SWITCH_KEYS, SWITCH_VALUE_MESSAGE } from '../../services/noticeKinds.logic.js';
import { NEWS_SHOW_DAYS_SETTING } from '../../services/schoolNews.logic.js';
import { SHOW_DAYS_SETTING } from '../../services/staffNotices.logic.js';
import { malaysiaDate } from '../../services/staffAccess.service.js';
import { resetTables } from './testDb.js';
import { jsonWithoutMoments } from './jsonWithoutMoments.js';
import { anonymous, signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { NB, NB_PASSWORD, nbRows, type NbWho } from '../fixtures/staffNotices.js';

// The notice board's fixed kinds and their switches (staff-noticeboard.md §19 to 21, BR-NB-104 to 123; ADR 0075;
// AC-NB-108 to 123), over real HTTP: every HR notice is an Announcement, the category list is fixed and can't be written,
// four switches in Settings → Staff notices show or hide a system kind — at once, on the board, Past notices, Home and the
// unread count — and the Team pool row says a month was published, never an amount.

const DAY = 24 * 60 * 60 * 1000;
const BASE = { title: 'Staff meeting', body: 'Friday 3pm in the hall.', audience: { everyone: true, branchIds: [], departmentIds: [] }, pinned: false, asksConfirm: false, showUntil: null, effectiveFrom: null };
const SWITCH_KEYS = Object.values(BOARD_SWITCH_KEYS);

let server: LiveServer;
const as = {} as Record<Exclude<NbWho, 'gone'>, Caller>;
let seq = 0;

/** A school-news post, `daysAgo` old. */
async function news(daysAgo: number): Promise<string> {
  seq += 1;
  const id = `kind-news-${seq}`;
  await db.insert(schoolNews).values({
    id, kind: 'ENROLMENT', sourceId: `secret-student-${seq}`, title: 'Great news — a new student is joining Full Day (4Y)!',
    body: 'Starting Tue 5 Jan 2027.', postedAt: new Date(Date.now() - daysAgo * DAY), hiddenAt: null,
  });
  return id;
}
/** The calendar month (0 = January) and year in Malaysia `daysAgo` days ago — inside the pool page's window. */
const monthOf = (daysAgo: number) => {
  const [y, m] = malaysiaDate(new Date(Date.now() - daysAgo * DAY)).split('-').map(Number);
  return { year: y, month: m - 1 };
};
/** Finance publishes (or takes back) a month, `daysAgo` days ago — RM 900 into the pool, target hit. */
async function publication(month: { year: number; month: number }, action: 'PUBLISHED' | 'UNPUBLISHED', daysAgo: number): Promise<string> {
  seq += 1;
  const id = `kind-pub-${seq}`;
  await db.insert(profitSharePublications).values({
    id, ...month, action, poolAmount: action === 'PUBLISHED' ? '900.00' : null, annualBonusAmount: action === 'PUBLISHED' ? '450.00' : null,
    hit: action === 'PUBLISHED' ? true : null, reason: action === 'UNPUBLISHED' ? 'Wrong costs secret-reason' : 'Moved stock secret-reason',
    byUserId: NB.hana.userId, byName: 'Fiona Finance', createdAt: new Date(Date.now() - daysAgo * DAY),
  });
  return id;
}
const boardOf = async (who: keyof typeof as) => (await as[who].call('GET', '/api/staff-notices')).body as any[];
const pastOf = async (who: keyof typeof as) => (await as[who].call('GET', '/api/staff-notices/past')).body as any[];
const unreadOf = async (who: keyof typeof as) => (await as[who].call('GET', '/api/staff-notices/summary')).body.unread as number;
const homeOf = async (who: keyof typeof as) => (await as[who].call('GET', '/api/school-news')).body as any[];
const ofType = (items: any[], type: string) => items.filter(i => i.type === type);
const kindsOf = async (who: Caller) => ((await who.call('GET', '/api/staff-notice-categories')).body.categories as any[]).map(c => c.id);
const setSwitch = (who: keyof typeof as, key: string, value: unknown) => as[who].call('PATCH', `/api/settings/${key}`, { value });
const storedSwitch = async (key: string) => (await db.select().from(systemSettings).where(eq(systemSettings.key, key)))[0]?.value;

beforeAll(async () => {
  await resetTables(staffNotices, staffNoticeSeen, staffNoticeEvents, staffNoticeDeletions, schoolNews, notifications, notificationMutes, schoolEvents,
    profitSharePublications, userAuthRoles, users, teachers, positions, departments, authRoleViews, authRoleModules, authRoles);
  const rows = await nbRows();
  await db.insert(departments).values(rows.departments);
  await db.insert(positions).values(rows.positions);
  await db.insert(teachers).values(rows.teachers);
  await db.insert(users).values(rows.users);
  await db.insert(userAuthRoles).values(rows.userAuthRoles);
  await db.insert(authRoles).values(rows.authRoles);
  await db.insert(authRoleModules).values(rows.authRoleModules);
  await db.insert(authRoleViews).values(rows.authRoleViews);
  server = await startLiveServer();
  for (const who of Object.keys(NB).filter(w => w !== 'gone') as Exclude<NbWho, 'gone'>[]) as[who] = await signIn(server.base, NB[who].email, NB_PASSWORD);
}, 120_000);
beforeEach(async () => {
  // Events and booked visits are board items too: none here, whatever another file left behind (students before leads).
  await resetTables(staffNotices, staffNoticeSeen, staffNoticeEvents, staffNoticeDeletions, schoolNews, notifications, notificationMutes, schoolEvents,
    profitSharePublications, students, leads);
  await db.delete(systemSettings).where(inArray(systemSettings.key, [...SWITCH_KEYS, SHOW_DAYS_SETTING, NEWS_SHOW_DAYS_SETTING]));
});
afterAll(async () => {
  await db.delete(systemSettings).where(inArray(systemSettings.key, [...SWITCH_KEYS, SHOW_DAYS_SETTING, NEWS_SHOW_DAYS_SETTING]));
  await server?.close();
  await pool.end();
});

describe('Notice kinds — a fixed list, not kept in Settings', () => {
  it('gives every signed-in person the same kinds for the board filter — Announcement, Events, School visits, New students, Team pool, Annual bonus — and nobody signed out (AC-NB-111)', async () => {
    for (const who of ['anna', 'hana', 'admin'] as const) expect(await kindsOf(as[who]), who).toEqual(['ANNOUNCEMENT', 'EVENTS', 'SCHOOL_VISITS', 'NEW_STUDENTS', 'TEAM_POOL', 'ANNUAL_BONUS']);
    const [first] = (await as.anna.call('GET', '/api/staff-notice-categories')).body.categories;
    expect(first).toEqual({ id: 'ANNOUNCEMENT', name: 'Announcement', icon: 'faBullhorn', color: '#14b8a6' });
    expect((await anonymous(server.base).call('GET', '/api/staff-notice-categories')).status).toBe(401);
  });

  it('has no way left to add, rename, reorder or delete a kind — not even for an admin (AC-NB-110)', async () => {
    for (const [method, url, body] of [
      ['POST', '/api/staff-notice-categories', { name: 'Fun', icon: 'faStar', color: '#123456' }],
      ['POST', '/api/staff-notice-categories/reorder', { orderedIds: ['ANNOUNCEMENT'] }],
      ['PATCH', '/api/staff-notice-categories/ANNOUNCEMENT', { name: 'News' }],
      ['DELETE', '/api/staff-notice-categories/EVENTS'],
    ] as const) {
      expect((await as.admin.call(method, url, body)).status, `${method} ${url}`).toBe(404);
    }
    expect(await kindsOf(as.anna)).toEqual(['ANNOUNCEMENT', 'EVENTS', 'SCHOOL_VISITS', 'NEW_STUDENTS', 'TEAM_POOL', 'ANNUAL_BONUS']);
  });

  it('files every HR notice as an Announcement — a category sent by an older app is ignored, and nothing is stored for it (AC-NB-108, 109)', async () => {
    const r = await as.hana.call('POST', '/api/staff-notices', { ...BASE, categoryId: 'EVENTS', action: 'post' });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const [item] = ofType(await boardOf('anna'), 'NOTICE');
    expect(item).toMatchObject({ id: r.body.id, category: { id: 'ANNOUNCEMENT', name: 'Announcement' } });
    const [row] = await db.select().from(staffNotices).where(eq(staffNotices.id, r.body.id));
    expect(row.categoryId).toBeNull();
    const edit = await as.hana.call('PATCH', `/api/staff-notices/${r.body.id}`, { ...BASE, title: 'Staff meeting moved', categoryId: 'TEAM_POOL', keepAttachmentIds: [], version: row.version });
    expect(edit.status, JSON.stringify(edit.body)).toBe(204);
    expect((await db.select().from(staffNotices).where(eq(staffNotices.id, r.body.id)))[0].categoryId).toBeNull();
    expect(ofType(await boardOf('anna'), 'NOTICE')[0].category.id).toBe('ANNOUNCEMENT');
  });
});

describe('Notice kinds — the board switches in Settings → Staff notices', () => {
  it('saves a switch as on or off only, saying “Choose on or off.” for anything else — and keeps what was saved (BR-NB-109)', async () => {
    for (const key of SWITCH_KEYS) {
      for (const bad of ['false', 0, 1, null, 'off']) {
        expect(await setSwitch('hana', key, bad), `${key} ${JSON.stringify(bad)}`).toMatchObject({ status: 400, body: { message: SWITCH_VALUE_MESSAGE } });
      }
      // A list or an object never reaches the switch's own check: the settings route refuses it first.
      expect((await setSwitch('hana', key, {})).status).toBe(400);
      expect((await setSwitch('hana', key, false)).status).toBe(200);
      expect(await storedSwitch(key)).toBe(false);
      expect((await setSwitch('hana', key, 'nope')).status).toBe(400);
      expect(await storedSwitch(key)).toBe(false);
      expect((await setSwitch('hana', key, true)).status).toBe(200);
      expect(await storedSwitch(key)).toBe(true);
    }
  }, 30_000);

  it('lets only those who may post staff notices, and admins, change a switch — not a teacher, a supervisor or a Team Lead (AC-NB-112)', async () => {
    for (const key of SWITCH_KEYS) {
      for (const who of ['anna', 'sam', 'lead'] as const) expect((await setSwitch(who, key, false)).status, `${who} ${key}`).toBe(403);
      expect(await storedSwitch(key)).toBeUndefined();
      for (const who of ['pat', 'cus', 'admin'] as const) expect((await setSwitch(who, key, false)).status, `${who} ${key}`).toBe(200);
    }
  }, 30_000);

  it('takes a kind out of the board filter while its switch is off — Announcement and Events always stay (AC-NB-111, 115)', async () => {
    for (const key of SWITCH_KEYS) expect((await setSwitch('hana', key, false)).status).toBe(200);
    expect(await kindsOf(as.anna)).toEqual(['ANNOUNCEMENT', 'EVENTS']);
    expect((await setSwitch('hana', BOARD_SWITCH_KEYS.TEAM_POOL, true)).status).toBe(200);
    expect(await kindsOf(as.anna)).toEqual(['ANNOUNCEMENT', 'EVENTS', 'TEAM_POOL']);
  });

  it('hides every enrolment post at once with New enrolments off — on the board, Past notices, Home and the unread count — and shows them again, as they were, when it’s back on (AC-NB-114, 116)', async () => {
    const pinned = await news(1);
    const latest = await news(5);
    const past = await news(9);
    expect(ofType(await boardOf('anna'), 'SCHOOL_NEWS').map(i => i.id)).toEqual([pinned, latest]);
    expect(ofType(await pastOf('anna'), 'SCHOOL_NEWS').map(i => i.id)).toEqual([past]);
    expect((await homeOf('anna')).map(p => p.id)).toEqual([pinned]);
    expect(await unreadOf('anna')).toBe(1);

    expect((await setSwitch('hana', BOARD_SWITCH_KEYS.NEW_STUDENTS, false)).status).toBe(200);
    expect(ofType(await boardOf('anna'), 'SCHOOL_NEWS')).toEqual([]);
    expect(ofType(await pastOf('anna'), 'SCHOOL_NEWS')).toEqual([]);
    expect(await homeOf('anna')).toEqual([]);
    expect(await unreadOf('anna')).toBe(0);
    // Nothing is deleted or hidden for good: the posts are all still there.
    expect((await db.select().from(schoolNews)).filter(p => p.hiddenAt === null)).toHaveLength(3);

    expect((await setSwitch('hana', BOARD_SWITCH_KEYS.NEW_STUDENTS, true)).status).toBe(200);
    expect(ofType(await boardOf('anna'), 'SCHOOL_NEWS').map(i => i.id)).toEqual([pinned, latest]);
    expect(await unreadOf('anna')).toBe(1);
  }, 30_000);
});

describe('Notice kinds — the Team pool row (BR-NB-118 to 123)', () => {
  it('tells everyone on the board that the latest month was published, with the words and where to look — never the amount, the target, the reason or who published it (AC-NB-118, 119)', async () => {
    const month = monthOf(20);
    const id = await publication(month, 'PUBLISHED', 2);
    for (const who of ['anna', 'ben', 'hana'] as const) {
      const rows = ofType(await boardOf(who), 'TEAM_POOL');
      expect(rows, who).toHaveLength(1);
      expect(Object.keys(rows[0]).sort()).toEqual(['at', 'body', 'category', 'id', 'month', 'pinned', 'quarter', 'seen', 'title', 'type', 'waiting', 'year']);
      expect(rows[0]).toMatchObject({
        id, year: month.year, month: month.month, quarter: `${month.year}-Q${Math.floor(month.month / 3) + 1}`, body: 'See My Pay.',
        category: { id: 'TEAM_POOL', name: 'Team pool' }, pinned: false, waiting: false, seen: true,
      });
      expect(rows[0].title).toMatch(/^[A-Z][a-z]+( \d{4})?’s team pool is published$/);
      expect(jsonWithoutMoments(rows[0])).not.toMatch(/900|450|secret-reason|Fiona|hit/i);
    }
  });

  it('never counts as unread, and is in Latest — not pinned (AC-NB-118)', async () => {
    await publication(monthOf(20), 'PUBLISHED', 1);
    expect(await unreadOf('anna')).toBe(0);
    const board = await boardOf('anna');
    expect(board.map(i => i.type)).toEqual(['TEAM_POOL']);
  });

  it('shows the latest calendar month still published — a take-back brings back the month before, and nothing shows once none is (AC-NB-120, 121)', async () => {
    const earlier = monthOf(50);
    const later = monthOf(20);
    const earlierId = await publication(earlier, 'PUBLISHED', 3);
    const laterId = await publication(later, 'PUBLISHED', 2);
    // Republishing the earlier month later doesn't make it the row.
    await publication(earlier, 'UNPUBLISHED', 1.5);
    const again = await publication(earlier, 'PUBLISHED', 1);
    expect(ofType(await boardOf('anna'), 'TEAM_POOL').map(i => i.id)).toEqual([laterId]);
    await publication(later, 'UNPUBLISHED', 0.5);
    expect(ofType(await boardOf('anna'), 'TEAM_POOL').map(i => i.id)).toEqual([again]);
    expect(again).not.toBe(earlierId);
    await publication(earlier, 'UNPUBLISHED', 0.2);
    expect(ofType(await boardOf('anna'), 'TEAM_POOL')).toEqual([]);
  });

  it('hides the row at once with “Team pool published” off — on the board and in Past notices — and shows it again when it’s back on (AC-NB-117, 123)', async () => {
    const id = await publication(monthOf(20), 'PUBLISHED', 2);
    expect(ofType(await boardOf('anna'), 'TEAM_POOL').map(i => i.id)).toEqual([id]);
    expect((await setSwitch('hana', BOARD_SWITCH_KEYS.TEAM_POOL, false)).status).toBe(200);
    expect(ofType(await boardOf('anna'), 'TEAM_POOL')).toEqual([]);
    expect(ofType(await pastOf('anna'), 'TEAM_POOL')).toEqual([]);
    expect((await setSwitch('hana', BOARD_SWITCH_KEYS.TEAM_POOL, true)).status).toBe(200);
    expect(ofType(await boardOf('anna'), 'TEAM_POOL').map(i => i.id)).toEqual([id]);
  });

  it('moves the row to Past notices once “Keep in Latest for” has passed since the month was published, on the day it left (BR-NB-136; AC-NB-132)', async () => {
    const nowMs = Date.now();
    const id = await publication(monthOf(20), 'PUBLISHED', 8);
    expect(ofType(await boardOf('anna'), 'TEAM_POOL')).toEqual([]);
    const past = ofType(await pastOf('anna'), 'TEAM_POOL');
    expect(past.map(i => [i.id, i.endedOn])).toEqual([[id, malaysiaDate(new Date(nowMs - 8 * DAY + 7 * DAY))]]);
    expect(jsonWithoutMoments(past)).not.toMatch(/900|450|secret-reason|Fiona/);
  });

  it('keeps one row per month still published in Past notices — the board has the latest while it’s in Latest; an earlier one ended the day the next came out; a month taken back shows nowhere (BR-NB-136; AC-NB-132)', async () => {
    const nowMs = Date.now();
    const earlier = await publication(monthOf(50), 'PUBLISHED', 4);
    const later = await publication(monthOf(20), 'PUBLISHED', 2);
    expect(ofType(await boardOf('anna'), 'TEAM_POOL').map(i => i.id)).toEqual([later]);
    expect(ofType(await pastOf('anna'), 'TEAM_POOL').map(i => [i.id, i.endedOn])).toEqual([[earlier, malaysiaDate(new Date(nowMs - 2 * DAY))]]);
    // The later month taken back: the earlier one is back on the board (still inside 7 days), and nothing is in Past.
    await publication(monthOf(20), 'UNPUBLISHED', 1);
    expect(ofType(await boardOf('anna'), 'TEAM_POOL').map(i => i.id)).toEqual([earlier]);
    expect(ofType(await pastOf('anna'), 'TEAM_POOL')).toEqual([]);
  });
});

describe('Notice kinds — every enrolment post on exactly one list', () => {
  it('cuts the board and Past notices at the same moment — the longer of the pin days and “Keep in Latest for” — so no post is on both or neither (BR-NB-135)', async () => {
    const ids = [await news(2), await news(6.9), await news(7.1), await news(20)];
    const check = async (onBoard: string[]) => {
      const board = ofType(await boardOf('anna'), 'SCHOOL_NEWS').map(i => i.id);
      const past = ofType(await pastOf('anna'), 'SCHOOL_NEWS').map(i => i.id);
      expect(board).toEqual(onBoard);
      expect([...board, ...past].sort()).toEqual([...ids].sort());
    };
    await check([ids[0], ids[1]]);
    // Pinned for 10 days: the cut moves to 10.
    expect((await setSwitch('hana', NEWS_SHOW_DAYS_SETTING, 10)).status).toBe(200);
    await check([ids[0], ids[1], ids[2]]);
    // Kept in Latest for 1 day, pinned for 3: the cut is 3.
    expect((await setSwitch('hana', NEWS_SHOW_DAYS_SETTING, 3)).status).toBe(200);
    expect((await setSwitch('hana', SHOW_DAYS_SETTING, 1)).status).toBe(200);
    await check([ids[0]]);
  });
});
