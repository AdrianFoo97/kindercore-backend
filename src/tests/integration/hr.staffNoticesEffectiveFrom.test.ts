import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  annualBonusPublications, authRoleModules, authRoles, authRoleViews, departments, leads, notificationMutes, notifications, positions, schoolEvents, schoolNews,
  profitSharePublications, staffNoticeDeletions, staffNoticeEvents, staffNoticeSeen, staffNotices, students, systemSettings, teachers,
  userAuthRoles, users,
} from '../../db/schema.js';
import { malaysiaDate } from '../../services/staffAccess.service.js';
import { staffMemberFor } from '../../services/staffAudience.service.js';
import { SHOW_DAYS_SETTING } from '../../services/staffNotices.logic.js';
import { NEWS_SHOW_DAYS_SETTING } from '../../services/schoolNews.logic.js';
import { boardFor, loadNotice, manageList, pastFor } from '../../services/staffNotices.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { NB, NB_PASSWORD, nbRows, type NbWho } from '../fixtures/staffNotices.js';

// "Effective from" on HR's staff notices (staff-noticeboard.md §23, BR-NB-143 to 148; AC-NB-139 to 144), over real HTTP
// through the real login: an optional day what a notice announces takes effect — any real day, past included; refused
// when it isn't a real day; kept on drafts, edits and every poster list; shown only, so it never moves, orders or tells
// anything. When a notice is current is checked by calling the service with a `now` and a fixed Malaysian postedAt.

const DAY = 24 * 60 * 60 * 1000;
const EVERYONE = { everyone: true, branchIds: [], departmentIds: [] };
const BASE = { title: 'New pick-up procedure', body: 'From 5 January parents collect at gate B.', audience: EVERYONE, pinned: false, asksConfirm: false, showUntil: null as string | null, effectiveFrom: null as string | null };
const INVALID_DATE = 'Choose a valid Effective from date.';

let server: LiveServer;
const as = {} as Record<Exclude<NbWho, 'gone'>, Caller>;

const dayFromToday = (n: number) => malaysiaDate(new Date(Date.now() + n * DAY));
/** An instant given as Malaysia local time. */
const myt = (date: string, time: string) => new Date(`${date}T${time}+08:00`);

beforeAll(async () => {
  await resetTables(staffNotices, staffNoticeSeen, staffNoticeEvents, staffNoticeDeletions, notifications, notificationMutes,
    userAuthRoles, users, teachers, positions, departments, authRoleViews, authRoleModules, authRoles);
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
  for (const who of ['pat', 'hana', 'anna'] as const) as[who] = await signIn(server.base, NB[who].email, NB_PASSWORD);
}, 120_000);
beforeEach(async () => {
  // Nothing on the board but what each test puts there (school news, events, booked visits and the team pool and annual
  // bonus lines — of any year, ADR 0092 — are board items too).
  await resetTables(staffNotices, staffNoticeSeen, staffNoticeEvents, staffNoticeDeletions, schoolNews, notifications, notificationMutes, schoolEvents, students, leads,
    profitSharePublications, annualBonusPublications);
  await db.delete(systemSettings).where(eq(systemSettings.key, SHOW_DAYS_SETTING));
  await db.delete(systemSettings).where(eq(systemSettings.key, NEWS_SHOW_DAYS_SETTING));
});
afterAll(async () => {
  await resetTables(staffNotices, staffNoticeSeen, staffNoticeEvents, notifications, schoolNews);
  await server?.close();
  await pool.end();
});

const send = (who: keyof typeof as, over: Partial<typeof BASE>, action: 'post' | 'draft' = 'post') =>
  as[who].call('POST', '/api/staff-notices', { ...BASE, ...over, action });
async function postAs(who: keyof typeof as, over: Partial<typeof BASE> = {}, action: 'post' | 'draft' = 'post'): Promise<string> {
  const r = await send(who, over, action);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.id as string;
}
const versionOf = async (id: string) => (await loadNotice(id))!.version;
const edit = async (who: keyof typeof as, id: string, over: Partial<typeof BASE> & { reconfirm?: boolean } = {}) =>
  as[who].call('PATCH', `/api/staff-notices/${id}`, { ...BASE, keepAttachmentIds: [], ...over, version: await versionOf(id) });
const managed = async (id: string) => ((await as.pat.call('GET', '/api/staff-notices/manage')).body.notices as any[]).find(n => n.id === id);
const anna = async () => (await staffMemberFor(NB.anna.userId))!;

describe('Staff notices — Effective from: which days it takes (BR-NB-143, 144; AC-NB-140)', () => {
  it('saves a notice effective from a day before today, today or a later day, and staff read that day on the notice and on the board', async () => {
    for (const day of [dayFromToday(-2), dayFromToday(0), dayFromToday(40)]) {
      const id = await postAs('pat', { title: `Effective ${day}`, effectiveFrom: day });
      expect((await loadNotice(id))!.effectiveFrom, day).toBe(day);
      expect((await as.anna.call('GET', `/api/staff-notices/${id}`)).body.effectiveFrom, day).toBe(day);
      const onBoard = ((await as.anna.call('GET', '/api/staff-notices')).body as any[]).find(i => i.id === id);
      expect(onBoard.effectiveFrom, day).toBe(day);
    }
  });

  it('saves a notice with no Effective from as having none, on the notice and on the board', async () => {
    const id = await postAs('pat');
    expect((await as.anna.call('GET', `/api/staff-notices/${id}`)).body.effectiveFrom).toBeNull();
    expect(((await as.anna.call('GET', '/api/staff-notices')).body as any[])[0].effectiveFrom).toBeNull();
  });

  it('refuses a day that doesn’t exist, a month 13, a half-typed date or words — posted, as a draft or on an edit — with “Choose a valid Effective from date.”, saving nothing', async () => {
    for (const bad of ['2027-02-30', '2027-13-01', '2027-1-5', '2027-01', '', 'next week']) {
      for (const action of ['post', 'draft'] as const) {
        expect(await send('pat', { effectiveFrom: bad }, action), `${action} ${bad}`).toMatchObject({ status: 400, body: { message: INVALID_DATE } });
      }
    }
    expect(await db.select().from(staffNotices)).toEqual([]);
    const id = await postAs('pat', { effectiveFrom: '2027-01-05' });
    expect(await edit('pat', id, { effectiveFrom: '2027-02-30' })).toMatchObject({ status: 400, body: { message: INVALID_DATE } });
    expect((await loadNotice(id))!.effectiveFrom).toBe('2027-01-05');
  });

  it('refuses an Effective from that isn’t text or is far too long, with a 400 and nothing saved', async () => {
    for (const bad of [20270105, true, '2027-01-05T00:00:00Z']) {
      const r = await as.pat.call('POST', '/api/staff-notices', { ...BASE, effectiveFrom: bad, action: 'post' });
      expect(r.status, String(bad)).toBe(400);
    }
    expect(await db.select().from(staffNotices)).toEqual([]);
  });
});

describe('Staff notices — Effective from on drafts and poster lists (BR-NB-146; AC-NB-142)', () => {
  it('keeps a draft’s Effective from — on the Drafts list too — and the notice has it once the draft is posted', async () => {
    const id = await postAs('hana', { effectiveFrom: '2027-01-05' }, 'draft');
    expect((await loadNotice(id))!.effectiveFrom).toBe('2027-01-05');
    expect(await managed(id)).toMatchObject({ status: 'DRAFT', effectiveFrom: '2027-01-05' }); // HRMS → Staff notices → Drafts
    expect((await as.hana.call('POST', `/api/staff-notices/${id}/post`, { version: await versionOf(id) })).status).toBe(204);
    expect(await loadNotice(id)).toMatchObject({ status: 'POSTED', effectiveFrom: '2027-01-05' });
    expect((await managed(id)).effectiveFrom).toBe('2027-01-05');
  });

  it('gives the date with the notice in HRMS → Staff notices under Current, then under Past once it has left staff’s Latest', async () => {
    const POSTED = myt('2026-12-01', '10:00:00');
    await db.insert(staffNotices).values({
      id: 'nb-eff', status: 'POSTED', title: 'New pick-up procedure', body: 'Gate B.', audienceEveryone: true, pinned: false, asksConfirm: false,
      showUntil: '2026-12-31', effectiveFrom: '2027-01-05', createdByUserId: NB.pat.userId, createdAt: POSTED,
      postedByUserId: NB.pat.userId, postedByName: NB.pat.name, postedAt: POSTED, updatedAt: POSTED,
    });
    const row = async (now: Date) => (await manageList(now)).notices.find(n => n.id === 'nb-eff')!;
    expect(await row(myt('2026-12-03', '09:00:00'))).toMatchObject({ current: true, effectiveFrom: '2027-01-05' });
    expect(await row(myt('2026-12-20', '09:00:00'))).toMatchObject({ current: false, effectiveFrom: '2027-01-05' });
  }, 30_000);
});

// Display only (BR-NB-147): the same notice with and without a date behaves the same in every list, at every moment.
describe('Staff notices — Effective from changes nothing but what’s shown (BR-NB-147; AC-NB-141)', () => {
  const POSTED = myt('2026-12-01', '10:00:00');
  async function insertNotice(id: string, over: Partial<typeof staffNotices.$inferInsert> = {}) {
    await db.insert(staffNotices).values({
      id, status: 'POSTED', title: id, body: 'Gate B from January.', audienceEveryone: true, pinned: false, asksConfirm: false, showUntil: null,
      createdByUserId: NB.pat.userId, createdAt: POSTED, postedByUserId: NB.pat.userId, postedByName: NB.pat.name, postedAt: POSTED, updatedAt: POSTED, ...over,
    });
  }

  it('moves a notice effective 5 Jan to staff’s Past notices and the poster’s Past at 8 Dec 10:00 AM, exactly as one without a date — and nothing moves on 5 Jan', async () => {
    await insertNotice('with-date', { effectiveFrom: '2027-01-05' });
    await insertNotice('no-date');
    const where = async (now: Date) => {
      const me = await anna();
      const board = (await boardFor(me, false, now)).map(i => i.id).sort();
      const past = (await pastFor(me, now)).map(i => i.id).sort();
      const current = Object.fromEntries((await manageList(now)).notices.map(n => [n.id, n.current]));
      return { board, past, current };
    };
    expect(await where(myt('2026-12-08', '09:59:00'))).toEqual({ board: ['no-date', 'with-date'], past: [], current: { 'no-date': true, 'with-date': true } });
    expect(await where(myt('2026-12-08', '10:00:01'))).toEqual({ board: [], past: ['no-date', 'with-date'], current: { 'no-date': false, 'with-date': false } });
    expect(await where(myt('2027-01-05', '08:00:00'))).toEqual({ board: [], past: ['no-date', 'with-date'], current: { 'no-date': false, 'with-date': false } });
    expect(await db.select().from(notifications)).toEqual([]);
  }, 30_000);

  it('orders the board by when notices were posted — the later-posted first, even when its Effective from is earlier', async () => {
    await insertNotice('posted-first', { postedAt: POSTED, effectiveFrom: '2027-03-01' });
    await insertNotice('posted-later', { postedAt: myt('2026-12-02', '10:00:00'), effectiveFrom: '2026-12-15' });
    const board = await boardFor(await anna(), false, myt('2026-12-03', '09:00:00'));
    expect(board.filter(i => i.type === 'NOTICE').map(i => i.id)).toEqual(['posted-later', 'posted-first']);
  }, 30_000);
});

describe('Staff notices — changing Effective from is an edit (BR-NB-148; AC-NB-143)', () => {
  it('moves the date on a notice asking for confirmation, keeping the confirmations: “Edited”, nobody told, the change in its history with who', async () => {
    const id = await postAs('hana', { asksConfirm: true, effectiveFrom: '2027-01-05' });
    expect((await as.anna.call('POST', `/api/staff-notices/${id}/confirm`, { version: await versionOf(id) })).status).toBe(204);
    const confirmedBefore = (await as.pat.call('GET', `/api/staff-notices/${id}/read-list`)).body.confirmed;
    expect(confirmedBefore).toBe(2); // Hana, who posted it, and Anna
    await db.delete(notifications);

    expect((await edit('pat', id, { asksConfirm: true, effectiveFrom: '2027-01-12', reconfirm: false })).status).toBe(204);
    const after = await loadNotice(id);
    expect(after).toMatchObject({ effectiveFrom: '2027-01-12' });
    expect(after!.editedAt).not.toBeNull();
    expect((await as.anna.call('GET', `/api/staff-notices/${id}`)).body).toMatchObject({ effectiveFrom: '2027-01-12', confirmedAt: expect.any(String) });
    expect((await as.pat.call('GET', `/api/staff-notices/${id}/read-list`)).body.confirmed).toBe(confirmedBefore);
    expect(await db.select().from(notifications)).toEqual([]);
    const events = (await as.pat.call('GET', `/api/staff-notices/${id}/history`)).body.events as any[];
    expect(events.find(e => e.kind === 'EDITED')).toMatchObject({ byName: NB.pat.name, at: expect.any(String) });
  });

  it('clears the date: staff and posters see none on the notice, the board and the poster’s list', async () => {
    const id = await postAs('pat', { effectiveFrom: '2027-01-05' });
    expect((await edit('pat', id, { effectiveFrom: null })).status).toBe(204);
    expect((await as.anna.call('GET', `/api/staff-notices/${id}`)).body.effectiveFrom).toBeNull();
    expect(((await as.anna.call('GET', '/api/staff-notices')).body as any[]).find(i => i.id === id).effectiveFrom).toBeNull();
    expect((await managed(id)).effectiveFrom).toBeNull();
  });
});

describe('Staff notices — only HR’s notices have an Effective from (BR-NB-143; AC-NB-144)', () => {
  it('gives school news on the board no Effective from', async () => {
    await db.insert(schoolNews).values({
      id: 'news-1', kind: 'ENROLMENT', sourceId: 'secret-student-1', title: 'New student joining Full Day (4Y)',
      body: 'Starts Tue 5 Jan 2027.', postedAt: new Date(Date.now() - DAY), hiddenAt: null,
    });
    const items = (await as.anna.call('GET', '/api/staff-notices')).body as any[];
    const news = items.find(i => i.type === 'SCHOOL_NEWS');
    expect(news).toBeTruthy();
    expect(news).not.toHaveProperty('effectiveFrom');
  });
});
