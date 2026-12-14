import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoles, authRoleViews, departments, notificationMutes, notifications, positions, schoolEvents, schoolNews, staffNoticeCategories,
  staffNoticeDeletions, staffNoticeEvents, staffNoticeSeen, staffNotices, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { purgeOldNewsSeen } from '../../services/staffNoticesWrite.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { NB, NB_PASSWORD, nbRows, nbTeacherRow } from '../fixtures/staffNotices.js';
import { NOTICE_CATEGORY, noticeCategoryRows } from '../fixtures/staffNoticeCategories.js';

// School news on the Notices board (staff-noticeboard.md BR-NB-32 to 40, AC-NB-31 to 39), over real HTTP: every post of
// the last 14 days is on every staff member's board (Home keeps its 5), marked as automatic, never confirmable, pinned or
// managed; it counts as unread until it's shown in their Notices list — never because Home showed it.

const DAY = 24 * 60 * 60 * 1000;
const BASE = { title: 'Staff meeting', body: 'Friday 3pm in the hall.', audience: { everyone: true, branchIds: [], departmentIds: [] }, pinned: false, asksConfirm: false, showUntil: null, categoryId: NOTICE_CATEGORY.general };

let server: LiveServer;
let anna: Caller; // Teacher, Branch A
let ben: Caller; // Teacher, Branch B only
let hana: Caller; // HR Manager: may post, no Students module
let desk: Caller; // Front Desk Officer: Students module
let seq = 0;

/** A school-news post, `daysAgo` old. */
async function news(daysAgo: number, opts: { hidden?: boolean } = {}): Promise<string> {
  seq += 1;
  const id = `news-${seq}`;
  await db.insert(schoolNews).values({
    id, kind: 'ENROLMENT', sourceId: `secret-student-${seq}`, title: 'Great news — a new student is joining Full Day (4Y)!',
    body: 'Starting Tue 5 Jan 2027. Let\'s give them a warm welcome.', postedAt: new Date(Date.now() - daysAgo * DAY),
    hiddenAt: opts.hidden ? new Date() : null,
  });
  return id;
}
const boardOf = async (who: Caller) => (await who.call('GET', '/api/staff-notices')).body as any[];
const newsIdsOn = async (who: Caller) => (await boardOf(who)).filter(i => i.type === 'SCHOOL_NEWS').map(i => i.id as string);
const unreadOf = async (who: Caller) => (await who.call('GET', '/api/staff-notices/summary')).body.unread as number;
const markShown = (who: Caller, ids: string[]) => who.call('POST', '/api/school-news/seen', { ids });
async function postNotice(over: Partial<typeof BASE> = {}): Promise<string> {
  const r = await hana.call('POST', '/api/staff-notices', { ...BASE, ...over, action: 'post' });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.id;
}

beforeAll(async () => {
  await resetTables(staffNotices, staffNoticeSeen, staffNoticeEvents, staffNoticeDeletions, schoolNews, notifications, notificationMutes, schoolEvents,
    userAuthRoles, users, teachers, positions, departments, authRoleViews, authRoleModules, authRoles, staffNoticeCategories);
  await db.insert(staffNoticeCategories).values(noticeCategoryRows);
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
});
afterAll(async () => {
  await server?.close();
  await pool.end();
});

describe('School news on the Notices board', () => {
  it('shows a post on the board marked as school news, with no poster’s name and nothing about the child (AC-NB-31)', async () => {
    const id = await news(0);
    const [item] = await boardOf(anna);
    expect(item).toMatchObject({ type: 'SCHOOL_NEWS', id, title: 'Great news — a new student is joining Full Day (4Y)!', seen: false });
    expect(item).not.toHaveProperty('postedByName');
    expect(JSON.stringify(await boardOf(anna))).not.toContain('secret-student');
  });

  it('never asks to confirm, is never pinned, has no read list, can’t be managed as a notice, and is gone after 14 days (AC-NB-32)', async () => {
    const id = await news(1);
    const old = await news(15);
    const [item] = (await boardOf(hana)).filter(i => i.id === id);
    expect(item).toMatchObject({ pinned: false, waiting: false });
    for (const key of ['asksConfirm', 'counts', 'confirmed']) expect(item, key).not.toHaveProperty(key);
    expect((await hana.call('GET', `/api/staff-notices/${id}`)).status).toBe(404);
    expect((await hana.call('GET', `/api/staff-notices/${id}/read-list`)).status).toBe(404);
    expect((await hana.call('DELETE', `/api/staff-notices/${id}`)).status).toBe(404);
    expect((await hana.call('POST', `/api/staff-notices/${id}/withdraw`)).status).toBe(404);
    expect(await db.select().from(schoolNews).where(eq(schoolNews.id, id))).toHaveLength(1);
    expect(await newsIdsOn(anna)).toEqual([id]);
    expect(JSON.stringify((await anna.call('GET', '/api/staff-notices/past')).body)).not.toContain(old);
    expect(((await anna.call('GET', '/api/school-news')).body as any[]).map(p => p.id)).toEqual([id]);
  });

  it('shows all 7 recent posts on the board but 5 on Home, below notices waiting for confirmation and pinned ones (AC-NB-33)', async () => {
    const posts = [];
    for (let i = 1; i <= 7; i++) posts.push(await news(i));
    const waiting = await postNotice({ title: 'Confirm', asksConfirm: true });
    const pinned = await postNotice({ title: 'Pinned', pinned: true });
    const plainOld = await postNotice({ title: 'Older plain' });
    await db.update(staffNotices).set({ postedAt: new Date(Date.now() - 3.5 * DAY) }).where(eq(staffNotices.id, plainOld));
    await db.update(staffNotices).set({ postedAt: new Date(Date.now() - 10 * DAY) }).where(eq(staffNotices.id, waiting));
    await db.update(staffNotices).set({ postedAt: new Date(Date.now() - 10 * DAY) }).where(eq(staffNotices.id, pinned));
    expect(((await anna.call('GET', '/api/school-news')).body as any[])).toHaveLength(5);
    expect((await boardOf(anna)).map(i => i.id)).toEqual([waiting, pinned, posts[0], posts[1], posts[2], plainOld, posts[3], posts[4], posts[5], posts[6]]);
  });

  it('lets the Students team hide a post for everyone, recording who and when; posting rights alone can’t hide it (AC-NB-34)', async () => {
    const id = await news(1);
    expect((await hana.call('POST', `/api/school-news/${id}/hide`)).status).toBe(403);
    expect((await desk.call('POST', `/api/school-news/${id}/hide`)).status).toBe(200);
    expect(await newsIdsOn(anna)).toEqual([]);
    expect(await newsIdsOn(ben)).toEqual([]);
    expect((await anna.call('GET', '/api/school-news')).body).toEqual([]);
    const [row] = await db.select().from(schoolNews).where(eq(schoolNews.id, id));
    expect(row.hiddenByUserId).toBe('u-desk');
    expect(row.hiddenAt).not.toBeNull();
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
  });

  it('drops a post from the count when its 14 days end, or for everyone at once when it’s hidden (AC-NB-38)', async () => {
    await news(15);
    expect(await unreadOf(anna)).toBe(0);
    const id = await news(2);
    expect(await unreadOf(anna)).toBe(1);
    expect(await unreadOf(ben)).toBe(1);
    expect((await desk.call('POST', `/api/school-news/${id}/hide`)).status).toBe(200);
    expect(await unreadOf(anna)).toBe(0);
    expect(await unreadOf(ben)).toBe(0);
  });

  it('counts a 3-day-old post as unread for a staff member whose account is activated today (AC-NB-39)', async () => {
    const id = await news(3);
    await db.insert(teachers).values(nbTeacherRow({ ...NB.anna, teacherId: 't-new', name: 'Nora New' }));
    const [annaRow] = await db.select().from(users).where(eq(users.id, NB.anna.userId));
    await db.insert(users).values({ ...annaRow, id: 'u-new', email: 'nora@kindertech.test', name: 'Nora New', teacherId: 't-new' });
    const nora = await signIn(server.base, 'nora@kindertech.test', NB_PASSWORD);
    expect(await unreadOf(nora)).toBe(1);
    await markShown(nora, [id]);
    expect(await unreadOf(nora)).toBe(0);
  });

  it('marks only the caller’s own posts still on the board as seen, and refuses a malformed request', async () => {
    const showing = await news(1);
    const hidden = await news(1, { hidden: true });
    const old = await news(20);
    expect((await markShown(anna, [showing, hidden, old, 'no-such-post', showing])).status).toBe(204);
    const rows = await db.select().from(staffNoticeSeen);
    expect(rows.map(r => [r.itemId, r.teacherId])).toEqual([[showing, NB.anna.teacherId]]);
    expect((await anna.call('POST', '/api/school-news/seen', { ids: 'all' })).status).toBe(400);
    // An admin login with no staff record keeps no records.
    const admin = await signIn(server.base, NB.admin.email, NB_PASSWORD);
    expect((await markShown(admin, [showing])).status).toBe(204);
    expect(await db.select().from(staffNoticeSeen)).toHaveLength(1);
  });

  it('clears school-news seen records once their post is long gone from every board, and keeps the rest', async () => {
    const recent = await news(5);
    const gone = await news(31);
    const notice = await postNotice();
    await db.insert(staffNoticeSeen).values([
      { id: 's1', itemKind: 'SCHOOL_NEWS', itemId: recent, teacherId: NB.anna.teacherId, seenAt: new Date() },
      { id: 's2', itemKind: 'SCHOOL_NEWS', itemId: gone, teacherId: NB.anna.teacherId, seenAt: new Date() },
      { id: 's3', itemKind: 'NOTICE', itemId: notice, teacherId: NB.anna.teacherId, seenAt: new Date() },
    ]);
    await purgeOldNewsSeen();
    expect((await db.select().from(staffNoticeSeen).where(eq(staffNoticeSeen.teacherId, NB.anna.teacherId))).map(r => r.id).sort()).toEqual(['s1', 's3']);
  });
});
