import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { and, eq, inArray } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoles, authRoleViews, departments, notificationMutes, notifications, positions, schoolEvents, schoolNews, staffNoticeCategories,
  staffNoticeDeletions, staffNoticeEvents, staffNoticeSeen, staffNotices, systemSettings, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { purgeOldNewsSeen } from '../../services/staffNoticesWrite.service.js';
import { ENROLMENT_NEWS_SETTING, NEWS_SHOW_DAYS_SETTING } from '../../services/schoolNews.logic.js';
import { SHOW_DAYS_SETTING } from '../../services/staffNotices.logic.js';
import { BOARD_SWITCH_KEYS } from '../../services/noticeKinds.logic.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { NB, NB_PASSWORD, nbRows, nbTeacherRow } from '../fixtures/staffNotices.js';

// School news on the Notices board (staff-noticeboard.md BR-NB-32 to 40, §16, §21 BR-NB-128 to 131, §22 BR-NB-135; ADR 0075;
// AC-NB-31 to 39, 78 to 83, 124 to 128, 131), over real HTTP: a post is pinned in New enrolments for its first days — 3
// unless the school sets another, 1 to 30 — then an ordinary Latest row until "Keep in Latest for" (7) has passed since it
// was posted, then in Past notices. Home shows the newest post only while it's pinned. It counts as unread only while
// pinned, until it's shown in their Notices list — never because Home showed it. Never confirmable or managed as a notice.

const DAY = 24 * 60 * 60 * 1000;
const BASE = { title: 'Staff meeting', body: 'Friday 3pm in the hall.', audience: { everyone: true, branchIds: [], departmentIds: [] }, pinned: false, asksConfirm: false, showUntil: null, effectiveFrom: null };

let server: LiveServer;
let anna: Caller; // Teacher, Branch A
let ben: Caller; // Teacher, Branch B only
let hana: Caller; // HR Manager: may post staff notices (so sets the pin days), no Students module
let desk: Caller; // Front Desk Officer: Students module
let seq = 0;

/** A school-news post, `daysAgo` old. */
async function news(daysAgo: number, opts: { hidden?: boolean } = {}): Promise<string> {
  seq += 1;
  const id = `news-${seq}`;
  await db.insert(schoolNews).values({
    id, kind: 'ENROLMENT', sourceId: `secret-student-${seq}`, title: 'New student joining Full Day (4Y)',
    body: 'Starts Tue 5 Jan 2027. Our first new enrolment in December!', postedAt: new Date(Date.now() - daysAgo * DAY),
    hiddenAt: opts.hidden ? new Date() : null,
  });
  return id;
}
const boardOf = async (who: Caller) => (await who.call('GET', '/api/staff-notices')).body as any[];
const newsIdsOn = async (who: Caller) => (await boardOf(who)).filter(i => i.type === 'SCHOOL_NEWS').map(i => i.id as string);
const unreadOf = async (who: Caller) => (await who.call('GET', '/api/staff-notices/summary')).body.unread as number;
const markShown = (who: Caller, ids: string[]) => who.call('POST', '/api/school-news/seen', { ids });
const pastOf = async (who: Caller) => (await who.call('GET', '/api/staff-notices/past')).body as any[];
const pastNewsIdsOf = async (who: Caller) => (await pastOf(who)).filter(i => i.type === 'SCHOOL_NEWS').map(i => i.id as string);
/** The Malaysian day `days` × 24 hours after `daysAgo` days ago — when such a post leaves the board. */
const mytDayAfter = (daysAgo: number, days: number, nowMs: number) => new Date(nowMs - daysAgo * DAY + days * DAY + 8 * 3_600_000).toISOString().slice(0, 10);
const homeIdsOf = async (who: Caller) => ((await who.call('GET', '/api/school-news')).body as any[]).map(p => p.id as string);
/** "Pin new enrolments for", saved through Settings → Staff notices by a notice poster (Hana, HR Manager). */
async function setPeriod(days: unknown) {
  const r = await hana.call('PATCH', `/api/settings/${NEWS_SHOW_DAYS_SETTING}`, { value: days });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
}
async function postNotice(over: Partial<typeof BASE> = {}): Promise<string> {
  const r = await hana.call('POST', '/api/staff-notices', { ...BASE, ...over, action: 'post' });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.id;
}

beforeAll(async () => {
  await resetTables(staffNotices, staffNoticeSeen, staffNoticeEvents, staffNoticeDeletions, schoolNews, notifications, notificationMutes, schoolEvents,
    userAuthRoles, users, teachers, positions, departments, authRoleViews, authRoleModules, authRoles, staffNoticeCategories);
  const rows = await nbRows();
  await db.insert(departments).values(rows.departments);
  await db.insert(positions).values(rows.positions);
  await db.insert(teachers).values(rows.teachers);
  const [annaRow] = rows.users.filter(u => u.id === NB.anna.userId);
  await db.insert(users).values([...rows.users, { ...annaRow, id: 'u-desk', email: 'desk@kindertech.test', name: 'Dana Desk', teacherId: null }]);
  await db.insert(userAuthRoles).values([...rows.userAuthRoles, { id: 'uar-desk', userId: 'u-desk', authRoleId: 'builtin:FRONT_DESK_OFFICER', createdAt: new Date() }]);
  await db.insert(authRoles).values(rows.authRoles);
  await db.insert(authRoleModules).values(rows.authRoleModules);
  await db.insert(authRoleViews).values(rows.authRoleViews);
  server = await startLiveServer();
  [anna, ben, hana, desk] = await Promise.all([NB.anna.email, NB.ben.email, NB.hana.email, 'desk@kindertech.test'].map(e => signIn(server.base, e, NB_PASSWORD)));
}, 120_000);
beforeEach(async () => {
  // School events count in the same unread number — none here, whatever another file left behind.
  await resetTables(staffNotices, staffNoticeSeen, staffNoticeEvents, staffNoticeDeletions, schoolNews, notifications, notificationMutes, schoolEvents);
  await db.delete(teachers).where(eq(teachers.id, 't-new'));
  await db.delete(users).where(eq(users.id, 'u-new'));
  // The pin days, "Keep in Latest for" and the board switches: the starting values, whatever another file saved.
  await db.delete(systemSettings).where(inArray(systemSettings.key, [NEWS_SHOW_DAYS_SETTING, ENROLMENT_NEWS_SETTING, SHOW_DAYS_SETTING, ...Object.values(BOARD_SWITCH_KEYS)]));
});
afterAll(async () => {
  await db.delete(systemSettings).where(inArray(systemSettings.key, [NEWS_SHOW_DAYS_SETTING, ENROLMENT_NEWS_SETTING, SHOW_DAYS_SETTING, ...Object.values(BOARD_SWITCH_KEYS)]));
  await server?.close();
  await pool.end();
});

describe('School news on the Notices board', () => {
  it('shows a post on the board marked as school news, with no poster’s name and nothing about the child (AC-NB-31)', async () => {
    const id = await news(0);
    const [item] = await boardOf(anna);
    expect(item).toMatchObject({ type: 'SCHOOL_NEWS', id, title: 'New student joining Full Day (4Y)', seen: false });
    expect(item).not.toHaveProperty('postedByName');
    expect(JSON.stringify(await boardOf(anna))).not.toContain('secret-student');
  });

  it('pins a post in New enrolments for 3 days, then keeps it as a read Latest row until 7 days from posting, then in Past notices — never asks to confirm, has no read list and can’t be managed as a notice (AC-NB-32, 124, 125, 131)', async () => {
    const nowMs = Date.now();
    const fresh = await news(1);
    const latest = await news(5);
    const old = await news(8);
    const board = (await boardOf(hana)).filter(i => i.type === 'SCHOOL_NEWS');
    expect(board.map(i => [i.id, i.pinned, i.seen])).toEqual([[fresh, true, false], [latest, false, true]]);
    for (const i of board) {
      expect(i).toMatchObject({ waiting: false });
      for (const key of ['asksConfirm', 'counts', 'confirmed']) expect(i, key).not.toHaveProperty(key);
    }
    expect((await hana.call('GET', `/api/staff-notices/${fresh}`)).status).toBe(404);
    expect((await hana.call('GET', `/api/staff-notices/${fresh}/read-list`)).status).toBe(404);
    expect((await hana.call('DELETE', `/api/staff-notices/${fresh}`)).status).toBe(404);
    expect((await hana.call('POST', `/api/staff-notices/${fresh}/withdraw`)).status).toBe(404);
    expect(await db.select().from(schoolNews).where(eq(schoolNews.id, fresh))).toHaveLength(1);
    // Past notices: the 8-day post, read-only, ended the Malaysian day 7 days after it was posted.
    const past = (await pastOf(anna)).filter(i => i.type === 'SCHOOL_NEWS');
    expect(past.map(i => i.id)).toEqual([old]);
    expect(past[0]).toMatchObject({ category: { id: 'NEW_STUDENTS' }, endedOn: mytDayAfter(8, 7, nowMs), seen: true, pinned: false });
    expect(JSON.stringify(past)).not.toContain('secret-student');
    // Home: only while pinned.
    expect(await homeIdsOf(anna)).toEqual([fresh]);
  }, 30_000);

  it('goes straight from New enrolments to Past notices when it is pinned for longer than it is kept in Latest — never a Latest row (AC-NB-131)', async () => {
    await setPeriod(10);
    const nowMs = Date.now();
    const pinned = await news(9);
    const done = await news(11);
    expect((await boardOf(anna)).filter(i => i.type === 'SCHOOL_NEWS').map(i => [i.id, i.pinned])).toEqual([[pinned, true]]);
    const past = (await pastOf(anna)).filter(i => i.type === 'SCHOOL_NEWS');
    expect(past.map(i => [i.id, i.endedOn])).toEqual([[done, mytDayAfter(11, 10, nowMs)]]);
  });

  it('orders the board: waiting for confirmation, then new students pinned, HR’s pinned, then Latest newest first — and only the newest pinned post on Home (AC-NB-33, 101)', async () => {
    const posts = [];
    for (const daysAgo of [1, 2, 4, 5]) posts.push(await news(daysAgo));
    const waiting = await postNotice({ title: 'Confirm', asksConfirm: true });
    const pinned = await postNotice({ title: 'Pinned', pinned: true });
    const plain = await postNotice({ title: 'Plain' });
    await db.update(staffNotices).set({ postedAt: new Date(Date.now() - 3.5 * DAY) }).where(eq(staffNotices.id, plain));
    await db.update(staffNotices).set({ postedAt: new Date(Date.now() - 10 * DAY) }).where(eq(staffNotices.id, waiting));
    await db.update(staffNotices).set({ postedAt: new Date(Date.now() - 10 * DAY) }).where(eq(staffNotices.id, pinned));
    expect(await homeIdsOf(anna)).toEqual([posts[0]]);
    expect((await boardOf(anna)).map(i => i.id)).toEqual([waiting, posts[0], posts[1], pinned, plain, posts[2], posts[3]]);
  });

  it('lets the Students team hide a post for everyone, recording who and when — off the board, Home and Past notices; posting rights alone can’t hide it (AC-NB-34)', async () => {
    const id = await news(1);
    const pastId = await news(9);
    expect(await pastNewsIdsOf(anna)).toEqual([pastId]);
    expect((await hana.call('POST', `/api/school-news/${id}/hide`)).status).toBe(403);
    expect((await desk.call('POST', `/api/school-news/${id}/hide`)).status).toBe(200);
    expect((await desk.call('POST', `/api/school-news/${pastId}/hide`)).status).toBe(200);
    expect(await newsIdsOn(anna)).toEqual([]);
    expect(await newsIdsOn(ben)).toEqual([]);
    expect(await pastNewsIdsOf(anna)).toEqual([]);
    expect((await anna.call('GET', '/api/school-news')).body).toEqual([]);
    const [row] = await db.select().from(schoolNews).where(eq(schoolNews.id, id));
    expect(row.hiddenByUserId).toBe('u-desk');
    expect(row.hiddenAt).not.toBeNull();
  });

  it('shows only the newest post on Home — hiding it brings up the next newest still pinned, never one past its 3 days', async () => {
    const older = await news(2);
    const newest = await news(1);
    await news(4); // past the 3-day pin: a Latest row on the board, not on Home
    expect(await homeIdsOf(anna)).toEqual([newest]);
    expect((await desk.call('POST', `/api/school-news/${newest}/hide`)).status).toBe(200);
    expect(await homeIdsOf(anna)).toEqual([older]);
    expect((await desk.call('POST', `/api/school-news/${older}/hide`)).status).toBe(200);
    expect(await homeIdsOf(anna)).toEqual([]);
  });

  it('shows school news to staff at every branch — it names no branch (AC-NB-36)', async () => {
    const id = await news(0);
    expect(await newsIdsOn(ben)).toEqual([id]);
    expect(JSON.stringify(await boardOf(ben))).not.toMatch(/br-[ab]/);
  });
});

describe('School news and the unread count', () => {
  it('counts a new post as unread until it’s shown in the Notices list — Home doesn’t count, nor does a muted bell (AC-NB-37)', async () => {
    await postNotice({ title: 'One' });
    await postNotice({ title: 'Two' });
    expect(await unreadOf(anna)).toBe(2);
    const id = await news(0);
    expect(await unreadOf(anna)).toBe(3);
    await anna.call('GET', '/api/school-news'); // Home
    expect(await unreadOf(anna)).toBe(3);
    // Reading the board writes nothing: the post still looks new on this visit.
    expect((await boardOf(anna)).find(i => i.id === id).seen).toBe(false);
    expect(await unreadOf(anna)).toBe(3);
    expect((await markShown(anna, [id])).status).toBe(204);
    expect(await unreadOf(anna)).toBe(2);
    const [seen] = await db.select().from(staffNoticeSeen).where(and(eq(staffNoticeSeen.itemKind, 'SCHOOL_NEWS'), eq(staffNoticeSeen.itemId, id)));
    expect(seen).toMatchObject({ teacherId: NB.anna.teacherId, confirmedAt: null });
    expect(seen.seenAt).not.toBeNull();
    // Only Anna's record: Ben still has it unread, even with the School news bell switched off.
    await db.insert(notificationMutes).values({ id: 'mute-ben-news', userId: NB.ben.userId, kind: 'SCHOOL_NEWS', createdAt: new Date() });
    expect(await unreadOf(ben)).toBe(3);
  }, 30_000);

  it('drops a post from the count when its 3 pinned days end — it stays in Latest, read — or for everyone at once when it’s hidden (AC-NB-38, 126)', async () => {
    const latest = await news(5);
    expect(await unreadOf(anna)).toBe(0);
    expect((await boardOf(anna)).find(i => i.id === latest)).toMatchObject({ pinned: false, seen: true });
    const id = await news(2);
    expect(await unreadOf(anna)).toBe(1);
    expect(await unreadOf(ben)).toBe(1);
    expect((await desk.call('POST', `/api/school-news/${id}/hide`)).status).toBe(200);
    expect(await unreadOf(anna)).toBe(0);
    expect(await unreadOf(ben)).toBe(0);
  });

  it('counts a 2-day-old post as unread for a staff member whose account is activated today (AC-NB-39)', async () => {
    const id = await news(2);
    await db.insert(teachers).values(nbTeacherRow({ ...NB.anna, teacherId: 't-new', name: 'Nora New' }));
    const [annaRow] = await db.select().from(users).where(eq(users.id, NB.anna.userId));
    await db.insert(users).values({ ...annaRow, id: 'u-new', email: 'nora@kindertech.test', name: 'Nora New', teacherId: 't-new' });
    const nora = await signIn(server.base, 'nora@kindertech.test', NB_PASSWORD);
    expect(await unreadOf(nora)).toBe(1);
    await markShown(nora, [id]);
    expect(await unreadOf(nora)).toBe(0);
  });

  it('marks only the caller’s own records, once each, for posts the board holds — never a hidden or unknown one — and refuses a malformed request', async () => {
    const showing = await news(1);
    const latest = await news(5);
    const hidden = await news(1, { hidden: true });
    expect((await markShown(anna, [showing, hidden, latest, 'no-such-post', showing])).status).toBe(204);
    const rows = await db.select().from(staffNoticeSeen);
    expect(rows.map(r => [r.itemId, r.teacherId]).sort()).toEqual([[showing, NB.anna.teacherId], [latest, NB.anna.teacherId]].sort());
    expect((await anna.call('POST', '/api/school-news/seen', { ids: 'all' })).status).toBe(400);
    // An admin login with no staff record keeps no records.
    const admin = await signIn(server.base, NB.admin.email, NB_PASSWORD);
    expect((await markShown(admin, [showing])).status).toBe(204);
    expect(await db.select().from(staffNoticeSeen)).toHaveLength(2);
  });

  it('keeps school-news seen records until their post is 60 days old, whatever the period, then clears them (BR-NB-82)', async () => {
    await setPeriod(1);
    const recent = await news(5);
    const nearly = await news(59);
    const gone = await news(61);
    const notice = await postNotice();
    await db.insert(staffNoticeSeen).values([
      { id: 's1', itemKind: 'SCHOOL_NEWS', itemId: recent, teacherId: NB.anna.teacherId, seenAt: new Date() },
      { id: 's2', itemKind: 'SCHOOL_NEWS', itemId: gone, teacherId: NB.anna.teacherId, seenAt: new Date() },
      { id: 's3', itemKind: 'NOTICE', itemId: notice, teacherId: NB.anna.teacherId, seenAt: new Date() },
      { id: 's4', itemKind: 'SCHOOL_NEWS', itemId: nearly, teacherId: NB.anna.teacherId, seenAt: new Date() },
    ]);
    await purgeOldNewsSeen();
    expect((await db.select().from(staffNoticeSeen).where(eq(staffNoticeSeen.teacherId, NB.anna.teacherId))).map(r => r.id).sort()).toEqual(['s1', 's3', 's4']);
  });
});

describe('How long a new enrolment is pinned — set in Settings → Staff notices (§16, §21)', () => {
  const save = (who: Caller, value: unknown) => who.call('PATCH', `/api/settings/${NEWS_SHOW_DAYS_SETTING}`, { value });
  const stored = async () => (await db.select().from(systemSettings).where(eq(systemSettings.key, NEWS_SHOW_DAYS_SETTING)))[0]?.value ?? null;

  it('refuses a period that isn’t a whole number of days from 1 to 30, saying why, and keeps what was saved (AC-NB-79)', async () => {
    await setPeriod(7);
    for (const [value, message] of [
      [0, 'Use 1 to 30 days.'], [31, 'Use 1 to 30 days.'], ['-5', 'Use 1 to 30 days.'], [-5, 'Use 1 to 30 days.'], [2.5, 'Use a whole number of days.'], ['0x5', 'Use a whole number of days.'],
      ['1e1', 'Use a whole number of days.'], ['four', 'Use a whole number of days.'], ['', 'Enter a number of days.'],
    ] as const) {
      expect(await save(hana, value), String(value)).toMatchObject({ status: 400, body: { message } });
    }
    expect(await stored()).toBe(7);
  });

  it('saves 1 and 30 — as a number — and the same value again changes nothing (AC-NB-79)', async () => {
    expect((await save(hana, 1)).status).toBe(200);
    expect(await stored()).toBe(1);
    expect((await save(hana, '30')).status).toBe(200);
    expect(await stored()).toBe(30);
    expect((await save(hana, 30)).status).toBe(200);
    expect(await stored()).toBe(30);
  });

  it('lets only those who may post staff notices change it, and admins — no longer the Students team, nor a teacher — even with New enrolments off (AC-NB-127; BR-NB-112)', async () => {
    expect((await save(desk, 7)).status).toBe(403);
    expect((await save(anna, 7)).status).toBe(403);
    expect(await stored()).toBeNull();
    expect((await desk.call('PATCH', `/api/settings/${ENROLMENT_NEWS_SETTING}`, { value: false })).status).toBe(403);
    expect((await hana.call('PATCH', `/api/settings/${ENROLMENT_NEWS_SETTING}`, { value: false })).status).toBe(200);
    expect((await save(hana, 7)).status).toBe(200);
    const admin = await signIn(server.base, NB.admin.email, NB_PASSWORD);
    expect((await save(admin, 9)).status).toBe(200);
    expect(await stored()).toBe(9);
  });

  it('keeps the pin days on the server — the summary gives the board only its counts, whatever the setting (ADR 0075)', async () => {
    await setPeriod(1);
    expect(Object.keys((await anna.call('GET', '/api/staff-notices/summary')).body).sort()).toEqual(['unread', 'waiting']);
  });

  it('with 1 day, moves a 2-day-old post from New enrolments to Latest at once, read and out of the count — Home still shows the newest (AC-NB-80, 81)', async () => {
    const recent = await news(0.5);
    const twoDays = await news(2);
    expect(await homeIdsOf(anna)).toEqual([recent]); // Home shows only the newest
    expect((await boardOf(anna)).filter(i => i.type === 'SCHOOL_NEWS').map(i => [i.id, i.pinned])).toEqual([[recent, true], [twoDays, true]]);
    expect(await unreadOf(anna)).toBe(2);
    await setPeriod(1);
    expect(await homeIdsOf(anna)).toEqual([recent]);
    expect((await boardOf(anna)).filter(i => i.type === 'SCHOOL_NEWS').map(i => [i.id, i.pinned, i.seen])).toEqual([[recent, true, false], [twoDays, false, true]]);
    expect(await unreadOf(anna)).toBe(1);
  });

  it('a shorter pin moves older posts to Latest or Past notices, a longer one pins them again — a post already seen stays read, a hidden one never returns, and nobody is told (AC-NB-82)', async () => {
    await setPeriod(14);
    const two = await news(2);
    const six = await news(6);
    const ten = await news(10);
    await news(3, { hidden: true });
    expect((await markShown(anna, [six])).status).toBe(204);
    expect(await newsIdsOn(anna)).toEqual([two, six, ten]);
    expect(await unreadOf(anna)).toBe(2); // the 2- and 10-day posts
    const bellsBefore = (await db.select().from(notifications)).length;

    await setPeriod(4);
    expect(await homeIdsOf(anna)).toEqual([two]);
    expect((await boardOf(anna)).filter(i => i.type === 'SCHOOL_NEWS').map(i => [i.id, i.pinned])).toEqual([[two, true], [six, false]]);
    expect(await pastNewsIdsOf(anna)).toEqual([ten]); // past its pin and the 7 days in Latest
    expect(await unreadOf(anna)).toBe(1); // the 10-day post left the count

    await setPeriod(30);
    const board = (await boardOf(anna)).filter(i => i.type === 'SCHOOL_NEWS');
    expect(board.map(i => [i.id, i.seen])).toEqual([[two, false], [six, true], [ten, false]]);
    expect(await pastNewsIdsOf(anna)).toEqual([]);
    expect(await unreadOf(anna)).toBe(2); // the 10-day post is unread again; the 6-day one stays read
    expect(await homeIdsOf(anna)).toEqual([two]);
    expect((await db.select().from(notifications)).length).toBe(bellsBefore);
  }, 30_000);

  it('keeps a 29-day-old post read after the start-up clean-up, even if the period was 1 day in between (AC-NB-83)', async () => {
    const old = await news(29);
    await db.insert(staffNoticeSeen).values({ id: 's-old', itemKind: 'SCHOOL_NEWS', itemId: old, teacherId: NB.anna.teacherId, seenAt: new Date(Date.now() - 28 * DAY) });
    await setPeriod(1);
    await purgeOldNewsSeen(); // the server restarts
    await setPeriod(30);
    expect((await boardOf(anna)).find(i => i.id === old)?.seen).toBe(true);
    expect(await unreadOf(anna)).toBe(0);
  });
});
