import fs from 'fs';
import path from 'path';
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoles, authRoleViews, departments, leads, notificationMutes, notifications, positions, schoolEvents, schoolNews, staffNoticeCategories,
  staffNoticeDeletions, staffNoticeEvents, staffNoticeSeen, staffNotices, students, systemSettings, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { malaysiaDate } from '../../services/staffAccess.service.js';
import { staffMemberFor } from '../../services/staffAudience.service.js';
import { NOTICE_ATTACHMENTS_DIR } from '../../services/staffNoticeAttachments.service.js';
import { SHOW_DAYS_SETTING } from '../../services/staffNotices.logic.js';
import { NEWS_SHOW_DAYS_SETTING } from '../../services/schoolNews.logic.js';
import { boardFor, loadNotice, manageList, noticeFor, pastFor, showDaysSetting } from '../../services/staffNotices.service.js';
import { remindNotice } from '../../services/staffNoticesWrite.service.js';
import { nameOf } from '../../services/userNames.service.js';
import { APP_REQUEST_HEADER, APP_REQUEST_VALUE } from '../../services/session.service.js';
import { resetTables } from './testDb.js';
import { anonymous, signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { BRANCH, CUSTOM_POSTER_ROLE, DEPT, NB, NB_PASSWORD, NB_STAFF, nbRows, nbTeacherRow, type NbWho } from '../fixtures/staffNotices.js';

// Staff noticeboard (requirement staff-noticeboard.md, AC-NB-1 to 30 and 40, 41), over real HTTP through the real login:
// who may post, who a notice reaches (worked out live), seen / confirmed, Remind, edits, withdraw, delete, attachments and
// the "Show new notices for" setting. Day boundaries are Malaysian days; where a test needs another day it calls the
// service with that moment.

const DAY = 24 * 60 * 60 * 1000;
const EVERYONE = { everyone: true, branchIds: [], departmentIds: [] };
const ONLY_A = { everyone: false, branchIds: [BRANCH.A], departmentIds: [] };
const BASE = { title: 'New pick-up procedure', body: 'From 5 January parents collect at gate B.', audience: EVERYONE, pinned: false, asksConfirm: false, showUntil: null as string | null, effectiveFrom: null as string | null };
const PDF = Buffer.from('%PDF-1.4\n% staff notice test\n');
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

let server: LiveServer;
const as = {} as Record<Exclude<NbWho, 'gone'>, Caller>;
const createdFiles = new Set<string>();

const today = () => malaysiaDate(new Date());
const dayFromToday = (n: number) => malaysiaDate(new Date(Date.now() + n * DAY));
/** An instant given as Malaysia local time. */
const myt = (date: string, time: string) => new Date(`${date}T${time}+08:00`);

async function resetPeople() {
  await resetTables(teachers);
  await db.delete(users).where(eq(users.id, 'u-new'));
  await db.insert(teachers).values((await nbRows()).teachers);
}

beforeAll(async () => {
  await resetTables(staffNotices, staffNoticeSeen, staffNoticeEvents, staffNoticeDeletions, notifications, notificationMutes,
    userAuthRoles, users, teachers, positions, departments, authRoleViews, authRoleModules, authRoles, staffNoticeCategories);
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
  // School events are board items too (and count as unread) — none here, whatever another file left behind. So are booked
  // school visits (read from the leads, ADR 0060): no lead here either, so a board that should be empty is
  // (students first — a Student row left by another suite points at its lead).
  await resetTables(staffNotices, staffNoticeSeen, staffNoticeEvents, staffNoticeDeletions, schoolNews, notifications, notificationMutes, schoolEvents, students, leads);
  await db.delete(systemSettings).where(eq(systemSettings.key, SHOW_DAYS_SETTING));
  // The summary also carries school news' period (4 days unless saved) — never what another file saved.
  await db.delete(systemSettings).where(eq(systemSettings.key, NEWS_SHOW_DAYS_SETTING));
  await resetPeople();
});
afterAll(async () => {
  await db.delete(systemSettings).where(eq(systemSettings.key, SHOW_DAYS_SETTING));
  for (const f of createdFiles) fs.rmSync(path.join(NOTICE_ATTACHMENTS_DIR, f), { force: true });
  await server?.close();
  await pool.end();
});

/** Posts (or saves as a draft) a notice as this person; returns its id. */
async function postAs(who: keyof typeof as, over: Partial<typeof BASE> = {}, action: 'post' | 'draft' = 'post'): Promise<string> {
  const r = await as[who].call('POST', '/api/staff-notices', { ...BASE, ...over, action });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.id as string;
}
/** A multipart request with the form as `data` plus files, as the app sends it. */
async function multipart(who: Caller, method: string, url: string, data: unknown, files: { bytes: Buffer; type: string; name: string }[]) {
  const form = new FormData();
  form.append('data', JSON.stringify(data));
  for (const f of files) form.append('attachments', new Blob([f.bytes], { type: f.type }), f.name);
  const res = await fetch(`${server.base}${url}`, { method, body: form, headers: { cookie: who.cookie!, [APP_REQUEST_HEADER]: APP_REQUEST_VALUE } });
  const text = await res.text();
  let body: any = text;
  try { body = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, body };
}
const boardOf = async (who: keyof typeof as) => (await as[who].call('GET', '/api/staff-notices')).body as any[];
const noticeIdsOn = async (who: keyof typeof as) => (await boardOf(who)).filter(i => i.type === 'NOTICE').map(i => i.id as string);
const summaryOf = async (who: keyof typeof as) => (await as[who].call('GET', '/api/staff-notices/summary')).body as { unread: number; waiting: number; drafts?: number };
const readListOf = async (id: string) => (await as.pat.call('GET', `/api/staff-notices/${id}/read-list`)).body;
const stateOf = (list: any, who: NbWho) => list.people.find((p: any) => p.id === NB[who].teacherId)?.state;
const historyOf = async (id: string) => (await as.pat.call('GET', `/api/staff-notices/${id}/history`)).body;
const versionOf = async (id: string) => (await loadNotice(id))!.version;
/** "I've read this", sending the version the person read (as the app does). */
const confirmAs = async (who: keyof typeof as, id: string) => as[who].call('POST', `/api/staff-notices/${id}/confirm`, { version: await versionOf(id) });
const edit = async (who: keyof typeof as, id: string, over: Partial<typeof BASE> & { reconfirm?: boolean; keepAttachmentIds?: string[] } = {}) =>
  as[who].call('PATCH', `/api/staff-notices/${id}`, { ...BASE, keepAttachmentIds: [], ...over, version: await versionOf(id) });
/** Staff-notice bell messages, by who got them. */
async function told(): Promise<Record<string, string[]>> {
  const rows = await db.select().from(notifications).where(eq(notifications.kind, 'STAFF_NOTICE'));
  const out: Record<string, string[]> = {};
  for (const r of rows) (out[r.userId] ??= []).push(r.title);
  return out;
}
const userIdsOf = (...who: NbWho[]) => who.map(w => NB[w].userId).sort();
const actorFor = async (who: NbWho) => ({ userId: NB[who].userId, name: NB[who].name, staff: await staffMemberFor(NB[who].userId) });
async function fileGone(fileId: string): Promise<boolean> {
  for (let i = 0; i < 20; i++) {
    if (!fs.existsSync(path.join(NOTICE_ATTACHMENTS_DIR, fileId))) return true;
    await new Promise(r => setTimeout(r, 50));
  }
  return false;
}

describe('Staff notices — who may post', () => {
  it('lets the Principal, an HR Manager and an HR Director post, and refuses a Teacher, a Supervisor and a Team Lead (AC-NB-1)', async () => {
    for (const who of ['pat', 'hana', 'dir'] as const) await postAs(who, { title: `From ${who}` });
    for (const who of ['anna', 'sam', 'lead'] as const) {
      const r = await as[who].call('POST', '/api/staff-notices', { ...BASE, action: 'post' });
      expect(r.status, who).toBe(403);
    }
    expect(await db.select().from(staffNotices)).toHaveLength(3);
  });

  it('lets a school-made role with “Post staff notices” post and open HR; taking it away stops them, and their notice stays (AC-NB-2)', async () => {
    const id = await postAs('cus', { title: 'From a custom role' });
    expect((await as.cus.call('GET', '/api/me/permissions')).body.modules).toContain('HR');
    await db.delete(authRoleViews).where(eq(authRoleViews.authRoleId, CUSTOM_POSTER_ROLE));
    try {
      expect((await as.cus.call('POST', '/api/staff-notices', { ...BASE, action: 'post' })).status).toBe(403);
      expect((await as.cus.call('GET', '/api/staff-notices/manage')).status).toBe(403);
      const manage = (await as.pat.call('GET', '/api/staff-notices/manage')).body;
      expect(manage.notices.find((n: any) => n.id === id)).toMatchObject({ status: 'POSTED', postedByName: 'Cus Custom' });
    } finally {
      await db.insert(authRoleViews).values((await nbRows()).authRoleViews);
    }
  }, 30_000);

  it('lets an admin with no staff record post and manage notices, and never sends that login a notice (AC-NB-3)', async () => {
    const mine = await postAs('admin', { title: 'From the admin' });
    const other = await postAs('pat', { title: 'From Pat' });
    expect((await as.admin.call('GET', '/api/staff-notices/manage')).status).toBe(200);
    expect((await as.admin.call('POST', `/api/staff-notices/${other}/pin`, { pinned: true })).status).toBe(204);
    expect(await boardOf('admin')).toEqual([]);
    expect(await summaryOf('admin')).toEqual({ unread: 0, waiting: 0, drafts: 0 });
    expect((await told())[NB.admin.userId]).toBeUndefined();
    expect((await as.admin.call('GET', `/api/staff-notices/${mine}`)).body.postedByName).toBe('Ada Admin');
  });
});

describe('Staff notices — who a notice reaches', () => {
  it('shows a notice for Everyone to every staff member who hasn’t left, and tells each of them except the poster (AC-NB-4)', async () => {
    const id = await postAs('pat', { title: 'Staff meeting Friday' });
    for (const who of NB_STAFF) expect(await noticeIdsOn(who as keyof typeof as), who).toEqual([id]);
    const t = await told();
    expect(Object.keys(t).sort()).toEqual(userIdsOf(...NB_STAFF.filter(w => w !== 'pat')));
    expect(Object.values(t).every(titles => titles.length === 1 && titles[0] === 'New notice: Staff meeting Friday')).toBe(true);
    const [annaBell] = await db.select().from(notifications).where(eq(notifications.userId, NB.anna.userId));
    expect(annaBell.link).toBe(`/teachers/${NB.anna.teacherId}/notices/${id}`);
    // The leaver is in no audience: not on the read list, never told.
    expect((await readListOf(id)).people.map((p: any) => p.id)).not.toContain(NB.gone.teacherId);
    expect((await readListOf(id)).total).toBe(NB_STAFF.length);
  });

  it('shows a Branch A notice to Branch A’s staff and to someone at both branches once — not to Branch B-only staff (AC-NB-5)', async () => {
    const id = await postAs('hana', { title: 'Branch A closed Monday', audience: ONLY_A });
    for (const who of ['pat', 'anna', 'sam', 'bo'] as const) expect(await noticeIdsOn(who), who).toEqual([id]);
    for (const who of ['ben', 'lead', 'cus', 'hana'] as const) expect(await noticeIdsOn(who), who).toEqual([]);
    expect((await as.ben.call('GET', `/api/staff-notices/${id}`)).status).toBe(404);
    const t = await told();
    expect(Object.keys(t).sort()).toEqual(userIdsOf('pat', 'anna', 'sam', 'bo'));
    expect(t[NB.bo.userId]).toHaveLength(1);
  });

  it('needs both the branch and the department when a notice names both (AC-NB-6)', async () => {
    const id = await postAs('pat', { audience: { everyone: false, branchIds: [BRANCH.A], departmentIds: [DEPT.ACADEMIC] } });
    expect(await noticeIdsOn('anna')).toEqual([id]);
    expect(await noticeIdsOn('bo')).toEqual([id]);
    expect(await noticeIdsOn('sam')).toEqual([]);
    expect(await noticeIdsOn('ben')).toEqual([]);
  });

  it('counts the staff an audience reaches, and refuses to post to an audience of nobody, with the reason (AC-NB-7)', async () => {
    const count = async (q: string) => (await as.hana.call('GET', `/api/staff-notices/audience-count?${q}`)).body.count;
    expect(await count('everyone=true')).toBe(NB_STAFF.length);
    expect(await count(`everyone=false&branchIds=${encodeURIComponent(JSON.stringify([BRANCH.A]))}`)).toBe(4);
    expect(await count(`everyone=false&departmentIds=${encodeURIComponent(JSON.stringify([DEPT.EMPTY]))}`)).toBe(0);
    const empty = { everyone: false, branchIds: [], departmentIds: [DEPT.EMPTY] };
    const r = await as.pat.call('POST', '/api/staff-notices', { ...BASE, audience: empty, action: 'post' });
    expect(r).toMatchObject({ status: 400, body: { message: 'No staff match this audience.' } });
    const none = await as.pat.call('POST', '/api/staff-notices', { ...BASE, audience: { everyone: false, branchIds: [], departmentIds: [] }, action: 'post' });
    expect(none).toMatchObject({ status: 400, body: { message: 'Choose a branch or a department.' } });
    // A posted notice can't be changed to reach nobody either.
    const id = await postAs('pat');
    expect(await edit('pat', id, { audience: empty })).toMatchObject({ status: 400, body: { message: 'No staff match this audience.' } });
    expect((await as.anna.call('GET', '/api/staff-notices/audience-count?everyone=true')).status).toBe(403);
  });

  it('works the audience out live: a joiner sees it waiting for them untold, and someone who moves away leaves it — their confirmation kept in its history (AC-NB-8)', async () => {
    const id = await postAs('pat', { title: 'Safety policy', audience: ONLY_A, asksConfirm: true });
    expect((await confirmAs('anna', id)).status).toBe(204);
    await db.delete(notifications);

    // A new staff member joins at Branch A.
    await db.insert(teachers).values(nbTeacherRow({ ...NB.anna, teacherId: 't-new', name: 'Nora New' }));
    const [annaUser] = await db.select().from(users).where(eq(users.id, NB.anna.userId));
    await db.insert(users).values({ ...annaUser, id: 'u-new', email: 'nora@kindertech.test', name: 'Nora New', teacherId: 't-new' });
    const nora = await signIn(server.base, 'nora@kindertech.test', NB_PASSWORD);
    const noraBoard = (await nora.call('GET', '/api/staff-notices')).body;
    expect(noraBoard[0]).toMatchObject({ id, waiting: true, seen: false });
    expect(await db.select().from(notifications)).toEqual([]);

    // Anna moves to Branch B.
    await db.update(teachers).set({ branchIds: [BRANCH.B] }).where(eq(teachers.id, NB.anna.teacherId));
    expect(await noticeIdsOn('anna')).toEqual([]);
    expect((await readListOf(id)).people.map((p: any) => p.id)).not.toContain(NB.anna.teacherId);
    const outside = (await historyOf(id)).noLongerInAudience;
    expect(outside).toHaveLength(1);
    expect(outside[0].name).toBe('Anna Academic');
    expect(outside[0].confirmedAt).not.toBeNull();
  });
});

describe('Staff notices — what a notice holds', () => {
  it('refuses a title over 120 characters or missing text, with the reason (AC-NB-9)', async () => {
    const long = await as.pat.call('POST', '/api/staff-notices', { ...BASE, title: 'x'.repeat(121), action: 'post' });
    expect(long).toMatchObject({ status: 400, body: { message: 'Keep the title to 120 characters (now 121).' } });
    const noText = await as.pat.call('POST', '/api/staff-notices', { ...BASE, body: '  ', action: 'post' });
    expect(noText).toMatchObject({ status: 400, body: { message: 'Add the text.' } });
    const tooLong = await as.pat.call('POST', '/api/staff-notices', { ...BASE, body: 'x'.repeat(5001), action: 'post' });
    expect(tooLong).toMatchObject({ status: 400, body: { message: 'Keep the text to 5,000 characters (now 5,001).' } });
    expect(await db.select().from(staffNotices)).toEqual([]);
  });

  it('takes photos and PDFs, and refuses a sixth file, a file over 10 MB or any other kind, with the reason (AC-NB-9)', async () => {
    const data = { ...BASE, action: 'post' };
    const ok = await multipart(as.pat, 'POST', '/api/staff-notices', data, [
      { bytes: PDF, type: 'application/pdf', name: 'policy.pdf' }, { bytes: PNG, type: 'image/png', name: 'gate.png' },
    ]);
    expect(ok.status, JSON.stringify(ok.body)).toBe(201);
    const stored = (await loadNotice(ok.body.id))!.attachments!;
    stored.forEach(a => createdFiles.add(a.id));
    expect(stored.map(a => [a.kind, a.name])).toEqual([['pdf', 'policy.pdf'], ['image', 'gate.png']]);

    const six = Array.from({ length: 6 }, (_, i) => ({ bytes: PNG, type: 'image/png', name: `p${i}.png` }));
    expect(await multipart(as.pat, 'POST', '/api/staff-notices', data, six)).toMatchObject({ status: 400, body: { message: '5 files at most.' } });
    expect(await multipart(as.pat, 'POST', '/api/staff-notices', data, [{ bytes: Buffer.from('hi'), type: 'text/plain', name: 'a.txt' }]))
      .toMatchObject({ status: 400, body: { message: 'Only photos and PDFs can be attached.' } });
    expect(await multipart(as.pat, 'POST', '/api/staff-notices', data, [{ bytes: Buffer.from('v'), type: 'video/mp4', name: 'a.mp4' }]))
      .toMatchObject({ status: 400, body: { message: 'Only photos and PDFs can be attached.' } });
    const big = Buffer.alloc(10 * 1024 * 1024 + 1, 1);
    expect(await multipart(as.pat, 'POST', '/api/staff-notices', data, [{ bytes: big, type: 'application/pdf', name: 'big.pdf' }]))
      .toMatchObject({ status: 400, body: { message: 'That file is over 10 MB.' } });
    expect(await db.select().from(staffNotices)).toHaveLength(1);
  });

  it('tells staff when it was posted and “Edited” with the date — never who posted it; posters are told who (AC-NB-10)', async () => {
    const before = Date.now();
    const id = await postAs('pat');
    const first = (await as.anna.call('GET', `/api/staff-notices/${id}`)).body;
    expect(first).not.toHaveProperty('postedByName');
    expect(new Date(first.postedAt).getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(first.editedAt).toBeNull();
    expect((await edit('hana', id, { title: 'New pick-up procedure (gate B)' })).status).toBe(204);
    const after = (await as.anna.call('GET', `/api/staff-notices/${id}`)).body;
    expect(after.editedAt).not.toBeNull();
    expect(after).not.toHaveProperty('postedByName');
    const row = (await boardOf('anna'))[0];
    expect(row.editedAt).not.toBeNull();
    expect(row).not.toHaveProperty('postedByName');
    // No name of the poster or the editor anywhere in what a staff member is sent.
    for (const sent of [after, await boardOf('anna')]) {
      expect(JSON.stringify(sent)).not.toContain('Pat Principal');
      expect(JSON.stringify(sent)).not.toContain('Hana HR');
    }

    // Those who may post are told who posted it — on the notice and on their board.
    expect((await as.hana.call('GET', `/api/staff-notices/${id}`)).body.postedByName).toBe('Pat Principal');
    expect((await boardOf('pat')).find(i => i.id === id)?.postedByName).toBe('Pat Principal');
    expect((await boardOf('hana')).find(i => i.id === id)?.postedByName).toBe('Pat Principal');

    // Past notices carry no name, for anyone.
    await db.update(staffNotices).set({ showUntil: dayFromToday(-1) }).where(eq(staffNotices.id, id));
    for (const who of ['anna', 'pat'] as const) {
      const past = (await as[who].call('GET', '/api/staff-notices/past')).body as any[];
      expect(past.map(i => i.id), who).toEqual([id]);
      expect(past[0], who).not.toHaveProperty('postedByName');
    }
  }, 30_000);

  it('keeps a draft for posters only, telling nobody, and posts it as a normal notice later (AC-NB-11)', async () => {
    const id = await postAs('pat', { title: 'Draft concert notice' }, 'draft');
    expect(await noticeIdsOn('anna')).toEqual([]);
    expect((await as.anna.call('GET', `/api/staff-notices/${id}`)).status).toBe(404);
    expect((await as.anna.call('POST', `/api/staff-notices/${id}/seen`)).status).toBe(404);
    expect(await told()).toEqual({});
    expect((await as.hana.call('GET', `/api/staff-notices/${id}`)).body.status).toBe('DRAFT');
    expect((await as.pat.call('GET', '/api/staff-notices/manage')).body.notices.map((n: any) => n.status)).toEqual(['DRAFT']);

    expect((await as.anna.call('POST', `/api/staff-notices/${id}/post`, { version: await versionOf(id) })).status).toBe(403);
    expect((await as.pat.call('POST', `/api/staff-notices/${id}/post`, { version: await versionOf(id) })).status).toBe(204);
    expect(await noticeIdsOn('anna')).toEqual([id]);
    expect((await told())[NB.anna.userId]).toEqual(['New notice: Draft concert notice']);
    expect((await as.pat.call('POST', `/api/staff-notices/${id}/post`, { version: await versionOf(id) })))
      .toMatchObject({ status: 400, body: { message: 'This notice is already posted.' } });
  }, 30_000);

  it('lists drafts for posters only — title, when last changed and by whom, newest first, never the text — and refuses staff', async () => {
    const older = await postAs('pat', { title: 'Concert draft', body: 'Secret plans for the concert.' }, 'draft');
    await db.update(staffNotices).set({ updatedAt: new Date(Date.now() - 60 * 60 * 1000) }).where(eq(staffNotices.id, older));
    const newer = await postAs('hana', { title: 'Sports day draft' }, 'draft');
    await postAs('pat', { title: 'Posted, not a draft' });

    const r = await as.pat.call('GET', '/api/staff-notices/drafts');
    expect(r.status).toBe(200);
    expect(r.body.map((d: any) => [d.id, d.title, d.updatedByName])).toEqual([[newer, 'Sports day draft', 'Hana HR'], [older, 'Concert draft', 'Pat Principal']]);
    for (const d of r.body) expect(Object.keys(d).sort()).toEqual(['id', 'title', 'updatedAt', 'updatedByName']);
    expect(JSON.stringify(r.body)).not.toContain('Secret plans');
    expect((await as.admin.call('GET', '/api/staff-notices/drafts')).status).toBe(200);
    for (const who of ['anna', 'sam', 'lead'] as const) expect((await as[who].call('GET', '/api/staff-notices/drafts')).status, who).toBe(403);

    // Posting a draft takes it off the list.
    expect((await as.pat.call('POST', `/api/staff-notices/${older}/post`, { version: await versionOf(older) })).status).toBe(204);
    expect((await as.pat.call('GET', '/api/staff-notices/drafts')).body.map((d: any) => d.id)).toEqual([newer]);
  });

  it('counts drafts in a poster’s Notices summary, and never in a staff member’s', async () => {
    await postAs('pat', { title: 'Draft one' }, 'draft');
    await postAs('hana', { title: 'Draft two' }, 'draft');
    expect(await summaryOf('pat')).toMatchObject({ drafts: 2 });
    expect(await summaryOf('hana')).toMatchObject({ drafts: 2 });
    const staff = await summaryOf('anna');
    expect(staff).toEqual({ unread: 0, waiting: 0 });
    expect(staff).not.toHaveProperty('drafts');
    expect(await summaryOf('lead')).not.toHaveProperty('drafts'); // HR, but can't post
  });

  it('refuses a save made from an older copy (409, with who changed it), and says “not available” once it’s deleted', async () => {
    const id = await postAs('pat');
    const old = await versionOf(id);
    expect((await edit('hana', id, { title: 'Changed by Hana' })).status).toBe(204);
    const stale = await as.pat.call('PATCH', `/api/staff-notices/${id}`, { ...BASE, keepAttachmentIds: [], title: 'Pat’s change', version: old });
    expect(stale.status).toBe(409);
    expect(stale.body).toMatchObject({ updatedByName: 'Hana HR', notice: { title: 'Changed by Hana' } });
    expect((await loadNotice(id))!.title).toBe('Changed by Hana');
    expect((await as.pat.call('DELETE', `/api/staff-notices/${id}`)).status).toBe(204);
    expect((await as.pat.call('PATCH', `/api/staff-notices/${id}`, { ...BASE, keepAttachmentIds: [], version: old })).status).toBe(404);
  });
});

describe('Staff notices — reading, seen and confirmed', () => {
  it('sends lists only a short preview of the text — the whole text only when a notice is opened, and none on the manage list', async () => {
    const body = `${'a'.repeat(160)}SECOND-PART`;
    const id = await postAs('pat', { body });
    const [item] = await boardOf('anna');
    expect(item.preview).toBe('a'.repeat(160));
    expect(JSON.stringify(item)).not.toContain('SECOND-PART');
    expect((await as.anna.call('GET', `/api/staff-notices/${id}`)).body.body).toBe(body);
    expect(JSON.stringify((await as.pat.call('GET', '/api/staff-notices/manage')).body)).not.toContain('aaaa');
  });

  it('keeps the bell quiet for someone who switched it off, but still counts the notice as unread (AC-NB-12)', async () => {
    await db.insert(notificationMutes).values({ id: 'mute-anna', userId: NB.anna.userId, kind: 'STAFF_NOTICE', createdAt: new Date() });
    const before = (await summaryOf('anna')).unread;
    await postAs('pat');
    expect((await told())[NB.anna.userId]).toBeUndefined();
    expect((await told())[NB.ben.userId]).toHaveLength(1);
    expect((await summaryOf('anna')).unread).toBe(before + 1);
    expect((await boardOf('anna'))[0].seen).toBe(false);
  });

  it('lists the notice waiting for my confirmation first, then the pinned one, then a newer plain one (AC-NB-13)', async () => {
    const confirm = await postAs('pat', { title: 'Confirm me', asksConfirm: true });
    const pinned = await postAs('pat', { title: 'Pinned', pinned: true });
    const plain = await postAs('pat', { title: 'Plain' });
    // Oldest first, all inside "Keep in Latest for" (7 days).
    const hoursAgo = (h: number) => new Date(Date.now() - h * 3_600_000);
    await db.update(staffNotices).set({ postedAt: hoursAgo(3) }).where(eq(staffNotices.id, confirm));
    await db.update(staffNotices).set({ postedAt: hoursAgo(2) }).where(eq(staffNotices.id, pinned));
    await db.update(staffNotices).set({ postedAt: hoursAgo(1) }).where(eq(staffNotices.id, plain));
    expect(await noticeIdsOn('anna')).toEqual([confirm, pinned, plain]);
    expect(await summaryOf('anna')).toEqual({ unread: 3, waiting: 1 });
  });

  it('marks a notice seen when it’s opened: the unread count drops by one and the read list shows Seen with the time (AC-NB-14)', async () => {
    const id = await postAs('pat');
    await postAs('pat', { title: 'Another' });
    expect((await summaryOf('anna')).unread).toBe(2);
    expect((await as.anna.call('POST', `/api/staff-notices/${id}/seen`)).status).toBe(204);
    expect((await summaryOf('anna')).unread).toBe(1);
    const list = await readListOf(id);
    expect(stateOf(list, 'anna')).toBe('SEEN');
    const firstSeen = list.people.find((p: any) => p.id === NB.anna.teacherId).seenAt;
    expect(firstSeen).not.toBeNull();
    // Opening it again keeps the first time.
    await as.anna.call('POST', `/api/staff-notices/${id}/seen`);
    expect((await readListOf(id)).people.find((p: any) => p.id === NB.anna.teacherId).seenAt).toBe(firstSeen);
    expect((await as.anna.call('GET', `/api/staff-notices/${id}`)).body.seenAt).toBe(firstSeen);
  });

  it('records “I’ve read this” with the time, takes it off the top, and can’t be undone by pressing again (AC-NB-15)', async () => {
    const id = await postAs('pat', { asksConfirm: true });
    expect((await summaryOf('anna')).waiting).toBe(1);
    expect((await confirmAs('anna', id)).status).toBe(204);
    const list = await readListOf(id);
    expect(stateOf(list, 'anna')).toBe('CONFIRMED');
    const at = list.people.find((p: any) => p.id === NB.anna.teacherId).confirmedAt;
    expect(at).not.toBeNull();
    expect((await boardOf('anna'))[0]).toMatchObject({ waiting: false, confirmed: true, seen: true });
    expect((await summaryOf('anna')).waiting).toBe(0);
    await confirmAs('anna', id);
    expect((await readListOf(id)).people.find((p: any) => p.id === NB.anna.teacherId).confirmedAt).toBe(at);
    // A notice that doesn't ask can't be confirmed; someone outside the audience can't confirm.
    const plain = await postAs('pat', { audience: ONLY_A });
    expect((await confirmAs('anna', plain)).status).toBe(409);
    expect((await confirmAs('ben', id)).status).toBe(204);
    expect((await as.ben.call('POST', `/api/staff-notices/${plain}/seen`)).status).toBe(404);
  });

  it('gives posters the totals and each person’s status; a staff member gets only their own and is refused the read list (AC-NB-16)', async () => {
    const id = await postAs('pat', { asksConfirm: true });
    for (const who of ['anna', 'bo'] as const) await confirmAs(who, id);
    await as.ben.call('POST', `/api/staff-notices/${id}/seen`);
    const list = await readListOf(id);
    // The poster counts as confirmed (they wrote it).
    expect({ total: list.total, seen: list.seen, confirmed: list.confirmed }).toEqual({ total: NB_STAFF.length, seen: 4, confirmed: 3 });
    expect(stateOf(list, 'ben')).toBe('SEEN');
    expect(stateOf(list, 'sam')).toBe('NOT_YET');
    expect((await as.anna.call('GET', `/api/staff-notices/${id}/read-list`)).status).toBe(403);
    expect((await as.anna.call('GET', `/api/staff-notices/${id}/history`)).status).toBe(403);
    const mine = (await as.anna.call('GET', `/api/staff-notices/${id}`)).body;
    expect(mine.confirmedAt).not.toBeNull();
    for (const key of ['counts', 'audience', 'people', 'lastRemindedAt', 'canRemind']) expect(mine, key).not.toHaveProperty(key);
    expect(JSON.stringify(mine)).not.toContain('Bo Both');
    expect((await as.hana.call('GET', `/api/staff-notices/${id}`)).body.counts).toEqual({ total: NB_STAFF.length, seen: 4, confirmed: 3 });
  });

  it('offers “I’ve read this” only to someone in the audience who hasn’t confirmed — never to a poster outside it, nor an admin', async () => {
    const id = await postAs('pat', { audience: ONLY_A, asksConfirm: true });
    const canConfirm = async (who: keyof typeof as) => (await as[who].call('GET', `/api/staff-notices/${id}`)).body.canConfirm;
    expect(await canConfirm('anna')).toBe(true);
    expect(await canConfirm('pat')).toBe(false); // posted it, so already counts as confirmed
    expect(await canConfirm('hana')).toBe(false); // may post, but works at Branch B
    expect(await canConfirm('admin')).toBe(false);
    await confirmAs('anna', id);
    expect(await canConfirm('anna')).toBe(false);
    const plain = await postAs('pat', { audience: ONLY_A });
    expect((await as.anna.call('GET', `/api/staff-notices/${plain}`)).body.canConfirm).toBe(false);
  });

  it('refuses a confirmation of words that changed since the person opened the notice (409, “read it again”)', async () => {
    const id = await postAs('pat', { asksConfirm: true });
    const read = (await as.anna.call('GET', `/api/staff-notices/${id}`)).body.version;
    expect((await edit('pat', id, { title: 'Changed', asksConfirm: true })).status).toBe(204);
    const r = await as.anna.call('POST', `/api/staff-notices/${id}/confirm`, { version: read });
    expect(r).toMatchObject({ status: 409, body: { code: 'NOTICE_CHANGED' } });
    expect(stateOf(await readListOf(id), 'anna')).toBe('NOT_YET');
    expect((await as.anna.call('POST', `/api/staff-notices/${id}/confirm`, {})).status).toBe(400);
    expect((await confirmAs('anna', id)).status).toBe(204);
  });
});

describe('Staff notices — Remind', () => {
  it('reminds only those who haven’t confirmed, then only once that Malaysian day (AC-NB-17)', async () => {
    const id = await postAs('pat', { title: 'Safety policy', asksConfirm: true });
    for (const who of ['anna', 'bo'] as const) await confirmAs(who, id);
    await db.delete(notifications);
    const r = await as.hana.call('POST', `/api/staff-notices/${id}/remind`);
    expect(r).toMatchObject({ status: 200, body: { reminded: 6 } });
    const t = await told();
    // Not Pat (the poster, confirmed), Anna or Bo (confirmed), nor Hana (pressing it) — 6 waiting, 5 told.
    expect(Object.keys(t).sort()).toEqual(userIdsOf('dir', 'sam', 'ben', 'lead', 'cus'));
    expect(t[NB.ben.userId]).toEqual(['Please confirm you’ve read: Safety policy']);

    const again = await as.pat.call('POST', `/api/staff-notices/${id}/remind`);
    expect(again).toMatchObject({ status: 409, body: { message: 'Already reminded today. You can remind again tomorrow.' } });
    const list = await readListOf(id);
    expect(list.canRemind).toBe(false);
    expect(list.lastRemindedAt).not.toBeNull();
    expect((await historyOf(id)).events.find((e: any) => e.kind === 'REMINDED')).toMatchObject({ byName: 'Hana HR', detail: { count: 6 } });

    // The next Malaysian day it can be used again.
    const tomorrow = new Date(`${dayFromToday(1)}T00:00:01+08:00`);
    expect(await remindNotice(id, await actorFor('hana'), tomorrow)).toMatchObject({ status: 'ok', reminded: 6 });
  });

  it('sends one round when two people press Remind at the same moment', async () => {
    const id = await postAs('pat', { asksConfirm: true });
    await db.delete(notifications);
    const statuses = (await Promise.all([as.hana.call('POST', `/api/staff-notices/${id}/remind`), as.dir.call('POST', `/api/staff-notices/${id}/remind`)]))
      .map(r => r.status).sort();
    expect(statuses).toEqual([200, 409]);
    expect((await told())[NB.ben.userId]).toHaveLength(1);
  });

  it('refuses Remind on a notice that doesn’t ask for confirmation', async () => {
    const id = await postAs('pat');
    expect(await as.pat.call('POST', `/api/staff-notices/${id}/remind`))
      .toMatchObject({ status: 400, body: { message: 'Only a posted notice that asks for confirmation can be reminded.' } });
  });

  it('sends no reminder for a notice that was withdrawn or stopped asking', async () => {
    const withdrawn = await postAs('pat', { asksConfirm: true });
    const stopped = await postAs('pat', { asksConfirm: true });
    await db.delete(notifications);
    expect((await as.pat.call('POST', `/api/staff-notices/${withdrawn}/withdraw`)).status).toBe(204);
    expect((await edit('pat', stopped, { asksConfirm: false })).status).toBe(204);
    for (const id of [withdrawn, stopped]) expect((await as.hana.call('POST', `/api/staff-notices/${id}/remind`)).status).toBe(400);
    expect(await told()).toEqual({});
    expect((await loadNotice(stopped))!.lastRemindedAt).toBeNull();
  });
});

describe('Staff notices — Show until, past notices and the default length', () => {
  it('moves an ordinary notice to Past notices the day after its Show until in Malaysia, its read list kept (AC-NB-18, 130)', async () => {
    const id = await postAs('pat', { title: 'Ends today', showUntil: today() });
    await as.anna.call('POST', `/api/staff-notices/${id}/seen`);
    const anna = (await staffMemberFor(NB.anna.userId))!;
    const lastMinute = myt(today(), '23:59:00');
    const nextDay = myt(dayFromToday(1), '00:00:30');
    expect((await boardFor(anna, false, lastMinute)).map(i => i.id)).toEqual([id]);
    expect(await boardFor(anna, false, nextDay)).toEqual([]);
    const past = await pastFor(anna, nextDay);
    expect(past.map(p => [p.id, p.endedOn])).toEqual([[id, today()]]);
    // Over HTTP, once its day has passed.
    await db.update(staffNotices).set({ showUntil: dayFromToday(-1) }).where(eq(staffNotices.id, id));
    expect(await noticeIdsOn('anna')).toEqual([]);
    expect((await as.anna.call('GET', '/api/staff-notices/past')).body.map((p: any) => p.id)).toEqual([id]);
    // Anna, and the poster (who counts as having read it).
    expect((await readListOf(id)).seen).toBe(2);
  }, 30_000);

  it('keeps a pinned notice in Pinned past its Show until — and moves it to Past notices at once when it’s unpinned (BR-NB-134; AC-NB-130)', async () => {
    const id = await postAs('pat', { title: 'Pinned, ends today', pinned: true, showUntil: today() });
    const anna = (await staffMemberFor(NB.anna.userId))!;
    const later = myt(dayFromToday(3), '09:00:00');
    const onBoard = await boardFor(anna, false, later);
    expect(onBoard.map(i => [i.id, i.pinned])).toEqual([[id, true]]);
    expect((await pastFor(anna, later)).map(p => p.id)).toEqual([]);
    // Over HTTP: its day has passed, still pinned at the top.
    await db.update(staffNotices).set({ showUntil: dayFromToday(-2) }).where(eq(staffNotices.id, id));
    expect((await boardOf('anna')).map(i => [i.id, i.pinned])).toEqual([[id, true]]);
    expect((await as.pat.call('POST', `/api/staff-notices/${id}/pin`, { pinned: false })).status).toBe(204);
    expect(await noticeIdsOn('anna')).toEqual([]);
    expect((await as.anna.call('GET', '/api/staff-notices/past')).body.map((p: any) => p.id)).toEqual([id]);
  }, 30_000);

  it('keeps asking past its Show until until each person confirms — Remind still offered, a joiner asked too — and then it’s in their Past notices (BR-NB-137; AC-NB-133)', async () => {
    const id = await postAs('pat', { title: 'Confirm by today', asksConfirm: true, showUntil: today() });
    expect((await confirmAs('anna', id)).status).toBe(204);
    // Its day has passed.
    await db.update(staffNotices).set({ showUntil: dayFromToday(-2) }).where(eq(staffNotices.id, id));
    expect(await noticeIdsOn('anna')).toEqual([]);
    expect((await as.anna.call('GET', '/api/staff-notices/past')).body.map((p: any) => p.id)).toEqual([id]);
    const benBoard = await boardOf('ben');
    expect(benBoard.map(i => [i.id, i.waiting])).toEqual([[id, true]]);
    expect((await summaryOf('ben')).waiting).toBe(1);
    expect((await readListOf(id)).canRemind).toBe(true);
    expect(await remindNotice(id, await actorFor('pat'))).toMatchObject({ status: 'ok' });
    // Someone who joins after its day has passed is asked too.
    await db.insert(teachers).values(nbTeacherRow({ ...NB.anna, teacherId: 't-new', name: 'Nora New' }));
    const [annaUser] = await db.select().from(users).where(eq(users.id, NB.anna.userId));
    await db.insert(users).values({ ...annaUser, id: 'u-new', email: 'nora@kindertech.test', name: 'Nora New', teacherId: 't-new' });
    const nora = await signIn(server.base, 'nora@kindertech.test', NB_PASSWORD);
    expect(((await nora.call('GET', '/api/staff-notices')).body as any[]).map(i => [i.id, i.waiting])).toEqual([[id, true]]);
    // Ben confirms: off his board, into his Past notices, dated the day he confirmed.
    expect((await confirmAs('ben', id)).status).toBe(204);
    expect(await noticeIdsOn('ben')).toEqual([]);
    const benPast = (await as.ben.call('GET', '/api/staff-notices/past')).body as any[];
    expect(benPast.map(p => [p.id, p.endedOn])).toEqual([[id, today()]]);
    // Anna, Ben and the poster (who counts as confirmed).
    expect((await readListOf(id)).confirmed).toBe(3);
  }, 30_000);

  it('moves a notice with no end to Past notices once “Keep in Latest for” has passed, and refuses a Show until before today (AC-NB-29; ADR 0075)', async () => {
    const id = await postAs('pat', { showUntil: null });
    const anna = (await staffMemberFor(NB.anna.userId))!;
    expect((await boardFor(anna, false, new Date(Date.now() + 6 * DAY))).map(i => i.id)).toEqual([id]);
    const afterLatest = new Date(Date.now() + 8 * DAY);
    expect(await boardFor(anna, false, afterLatest)).toEqual([]);
    expect((await pastFor(anna, afterLatest)).map(p => [p.id, p.endedOn])).toEqual([[id, dayFromToday(7)]]);
    const past = await as.pat.call('POST', '/api/staff-notices', { ...BASE, showUntil: dayFromToday(-1), action: 'post' });
    expect(past).toMatchObject({ status: 400, body: { message: 'Show until can’t be before today.' } });
    const draft = await as.pat.call('POST', '/api/staff-notices', { ...BASE, showUntil: dayFromToday(-1), action: 'draft' });
    expect(draft).toMatchObject({ status: 400, body: { message: 'Show until can’t be before today.' } });
    await postAs('pat', { showUntil: today() });
  }, 30_000);

  it('keeps the most recently ended in Past notices when there are more than 100 — a notice just aged out of Latest isn’t lost behind 100 posted later that ended sooner (ADR 0075)', async () => {
    // Posted 8 days ago with no end: out of Latest yesterday.
    const aged = await postAs('pat', { title: 'Aged out', showUntil: null });
    await db.update(staffNotices).set({ postedAt: new Date(Date.now() - 8 * DAY) }).where(eq(staffNotices.id, aged));
    // 101 posted later (6 days ago) whose Show until passed 3 days ago.
    const template = (await loadNotice(await postAs('pat', { title: 'Ended sooner' })))!;
    await db.delete(staffNotices).where(eq(staffNotices.id, template.id));
    const sooner = Array.from({ length: 101 }, (_, i) => `ended-sooner-${i}`);
    await db.insert(staffNotices).values(sooner.map((id, i) => ({
      ...template, id, title: `Ended sooner ${i}`, postedAt: new Date(Date.now() - 6 * DAY + i * 1000), showUntil: dayFromToday(-3),
    })));
    const past = (await as.anna.call('GET', '/api/staff-notices/past')).body as any[];
    expect(past).toHaveLength(100);
    expect([past[0].id, past[0].endedOn]).toEqual([aged, dayFromToday(-1)]);
    // The one cut is the earliest posted of those that ended the same day.
    expect(past.map(p => p.id)).not.toContain('ended-sooner-0');
    expect(await noticeIdsOn('anna')).toEqual([]);
  }, 30_000);

  it('starts “Keep in Latest for” at 7 days, lets posters change it, refuses everyone else and refuses 0, 366, 2.5 or nothing with the reason (AC-NB-28, 129)', async () => {
    expect(await showDaysSetting()).toBe(7);
    const save = (who: keyof typeof as, value: unknown) => as[who].call('PATCH', `/api/settings/${SHOW_DAYS_SETTING}`, { value });
    expect((await save('hana', 14)).status).toBe(200);
    expect(await showDaysSetting()).toBe(14);
    expect((await save('cus', 21)).status).toBe(200);
    expect((await save('dir', 14)).status).toBe(200);
    for (const who of ['anna', 'sam', 'lead'] as const) expect((await save(who, 10)).status, who).toBe(403);
    expect(await save('hana', 0)).toMatchObject({ status: 400, body: { message: 'Use 1 to 365 days.' } });
    expect(await save('hana', 366)).toMatchObject({ status: 400, body: { message: 'Use 1 to 365 days.' } });
    expect(await save('hana', 2.5)).toMatchObject({ status: 400, body: { message: 'Use a whole number of days.' } });
    expect(await save('hana', '')).toMatchObject({ status: 400, body: { message: 'Enter a number of days.' } });
    expect(await save('hana', 'ten')).toMatchObject({ status: 400, body: { message: 'Use a whole number of days.' } });
    expect(await save('hana', '0x5')).toMatchObject({ status: 400, body: { message: 'Use a whole number of days.' } });
    expect(await showDaysSetting()).toBe(14);
  });

  it('keeps a draft’s Show until when the setting changes and when it’s posted days later — and never moves a date that has passed (AC-NB-30)', async () => {
    const until = dayFromToday(30);
    const id = await postAs('pat', { showUntil: until }, 'draft');
    expect((await as.hana.call('PATCH', `/api/settings/${SHOW_DAYS_SETTING}`, { value: 14 })).status).toBe(200);
    expect((await as.pat.call('POST', `/api/staff-notices/${id}/post`, { version: await versionOf(id) })).status).toBe(204);
    expect((await loadNotice(id))!.showUntil).toBe(until);

    const stale = await postAs('pat', { showUntil: today() }, 'draft');
    await db.update(staffNotices).set({ showUntil: dayFromToday(-2) }).where(eq(staffNotices.id, stale));
    expect(await as.pat.call('POST', `/api/staff-notices/${stale}/post`, { version: await versionOf(stale) }))
      .toMatchObject({ status: 400, body: { message: 'Show until can’t be before today.' } });
    expect((await loadNotice(stale))!).toMatchObject({ status: 'DRAFT', showUntil: dayFromToday(-2) });
  });
});

describe('Staff notices — editing a posted notice', () => {
  it('keeps confirmations on a small fix and tells nobody; “ask everyone again” clears them, keeps the old words in history and tells the audience (AC-NB-19)', async () => {
    const id = await postAs('pat', { title: 'Safety policy', asksConfirm: true });
    for (const who of ['anna', 'bo'] as const) await confirmAs(who, id);
    await db.delete(notifications);

    expect((await edit('hana', id, { title: 'Safety policy (typo fixed)', asksConfirm: true, reconfirm: false })).status).toBe(204);
    let list = await readListOf(id);
    expect(list.confirmed).toBe(3);
    expect(await told()).toEqual({});

    const unreadBefore = (await summaryOf('anna')).unread;
    expect((await edit('hana', id, { title: 'Safety policy v2', body: 'New wording.', asksConfirm: true, reconfirm: true })).status).toBe(204);
    list = await readListOf(id);
    // Everyone is Not yet again — only the editor counts as confirmed (they made the change).
    expect(list.people.filter((p: any) => p.state !== 'NOT_YET').map((p: any) => p.id)).toEqual([NB.hana.teacherId]);
    expect(stateOf(list, 'anna')).toBe('NOT_YET');
    expect((await summaryOf('anna')).unread).toBe(unreadBefore + 1);
    expect((await boardOf('anna'))[0]).toMatchObject({ id, waiting: true, seen: false });
    const asked = (await historyOf(id)).events.find((e: any) => e.kind === 'ASKED_AGAIN');
    expect(asked).toMatchObject({ byName: 'Hana HR', detail: { title: 'Safety policy (typo fixed)', body: BASE.body, confirmed: 3 } });
    expect(asked.detail.records.map((r: any) => r.name).sort()).toEqual(['Anna Academic', 'Bo Both', 'Pat Principal']);
    const t = await told();
    expect(Object.keys(t).sort()).toEqual(userIdsOf(...NB_STAFF.filter(w => w !== 'hana')));
    expect(t[NB.anna.userId]).toEqual(['Updated notice: Safety policy v2']);
  });

  it('tells only the people new to a widened audience, and hides it again from them when narrowed back (AC-NB-20)', async () => {
    const id = await postAs('pat', { title: 'Branch A only', audience: ONLY_A });
    await db.delete(notifications);
    expect((await edit('pat', id, { title: 'Branch A only', audience: EVERYONE })).status).toBe(204);
    const t = await told();
    expect(Object.keys(t).sort()).toEqual(userIdsOf('hana', 'dir', 'ben', 'lead', 'cus'));
    expect(t[NB.ben.userId]).toEqual(['New notice: Branch A only']);
    expect(await noticeIdsOn('ben')).toEqual([id]);
    expect((await edit('pat', id, { title: 'Branch A only', audience: ONLY_A })).status).toBe(204);
    expect(await noticeIdsOn('ben')).toEqual([]);
    expect(await noticeIdsOn('anna')).toEqual([id]);
  });

  it('switching on “Ask staff to confirm” asks everyone: all Not yet, waiting at the top, earlier seen records in history, the audience told (AC-NB-40)', async () => {
    const id = await postAs('pat', { title: 'Rota' });
    for (const who of ['anna', 'bo', 'ben'] as const) await as[who].call('POST', `/api/staff-notices/${id}/seen`);
    await db.delete(notifications);
    expect((await edit('pat', id, { title: 'Rota', asksConfirm: true })).status).toBe(204);
    const list = await readListOf(id);
    expect(list.people.filter((p: any) => p.state !== 'NOT_YET').map((p: any) => p.id)).toEqual([NB.pat.teacherId]);
    expect((await boardOf('anna'))[0]).toMatchObject({ id, waiting: true, seen: false });
    const asked = (await historyOf(id)).events.find((e: any) => e.kind === 'ASKED_AGAIN');
    expect(asked.detail.seen).toBe(4);
    expect(asked.detail.records.map((r: any) => r.name).sort()).toEqual(['Anna Academic', 'Ben Branch-B', 'Bo Both', 'Pat Principal']);
    const t = await told();
    expect(Object.keys(t).sort()).toEqual(userIdsOf(...NB_STAFF.filter(w => w !== 'pat')));
    expect(t[NB.sam.userId]).toEqual(['Updated notice: Rota']);
  });

  it('switching off “Ask staff to confirm” stops asking quietly: no Remind, confirmations kept in history, the read list shows Seen or Not yet (AC-NB-41)', async () => {
    const id = await postAs('pat', { title: 'Safety policy', asksConfirm: true });
    for (const who of ['anna', 'bo'] as const) await confirmAs(who, id);
    await as.ben.call('POST', `/api/staff-notices/${id}/seen`);
    await db.delete(notifications);
    expect((await edit('pat', id, { title: 'Safety policy', asksConfirm: false })).status).toBe(204);
    expect(await told()).toEqual({});
    expect((await boardOf('sam'))[0]).toMatchObject({ id, waiting: false, asksConfirm: false });
    expect((await as.pat.call('POST', `/api/staff-notices/${id}/remind`)).status).toBe(400);
    expect((await historyOf(id)).events.find((e: any) => e.kind === 'CONFIRM_OFF')).toMatchObject({ byName: 'Pat Principal', detail: { confirmationsKept: 3 } });
    const list = await readListOf(id);
    expect(list).toMatchObject({ asksConfirm: false, canRemind: false, seen: 4 });
    expect(stateOf(list, 'anna')).toBe('SEEN');
    expect(stateOf(list, 'ben')).toBe('SEEN');
    expect(stateOf(list, 'sam')).toBe('NOT_YET');
  });
});

describe('Staff notices — withdraw, put back and delete', () => {
  it('takes a withdrawn notice off every staff list, keeps it with its read list for posters, and puts it back telling nobody (AC-NB-21)', async () => {
    const id = await postAs('pat', { showUntil: null });
    await as.anna.call('POST', `/api/staff-notices/${id}/seen`);
    await db.delete(notifications);
    expect((await as.hana.call('POST', `/api/staff-notices/${id}/withdraw`)).status).toBe(204);
    expect(await noticeIdsOn('anna')).toEqual([]);
    expect((await as.anna.call('GET', '/api/staff-notices/past')).body).toEqual([]);
    expect((await as.anna.call('GET', `/api/staff-notices/${id}`)).status).toBe(404);
    expect((await historyOf(id)).events.find((e: any) => e.kind === 'WITHDRAWN')).toMatchObject({ byName: 'Hana HR' });
    expect(stateOf(await readListOf(id), 'anna')).toBe('SEEN');
    expect((await as.pat.call('GET', '/api/staff-notices/manage')).body.notices[0]).toMatchObject({ status: 'WITHDRAWN' });
    expect((await as.pat.call('POST', `/api/staff-notices/${id}/withdraw`)))
      .toMatchObject({ status: 400, body: { message: 'Only a posted notice can be withdrawn.' } });

    expect((await as.pat.call('POST', `/api/staff-notices/${id}/restore`)).status).toBe(204);
    expect(await noticeIdsOn('anna')).toEqual([id]);
    expect(await told()).toEqual({});
    expect((await as.pat.call('POST', `/api/staff-notices/${id}/restore`)))
      .toMatchObject({ status: 400, body: { message: 'Only a withdrawn notice can be put back.' } });
  });

  it('keeps a withdrawn notice read-only: editing or pinning it is refused until it’s put back', async () => {
    const id = await postAs('pat');
    await as.pat.call('POST', `/api/staff-notices/${id}/withdraw`);
    const v = await versionOf(id);
    expect(await edit('pat', id, { title: 'Changed while withdrawn' }))
      .toMatchObject({ status: 400, body: { message: 'Put this notice back before changing it.' } });
    expect(await as.pat.call('POST', `/api/staff-notices/${id}/pin`, { pinned: true }))
      .toMatchObject({ status: 400, body: { message: 'Put this notice back before changing it.' } });
    expect((await loadNotice(id))!).toMatchObject({ title: BASE.title, pinned: false, version: v });
  });

  it('records one withdrawal when two people withdraw at the same moment, and nothing for a change that changes nothing', async () => {
    const id = await postAs('pat');
    const statuses = (await Promise.all([as.pat.call('POST', `/api/staff-notices/${id}/withdraw`), as.hana.call('POST', `/api/staff-notices/${id}/withdraw`)]))
      .map(r => r.status).sort();
    expect(statuses).toEqual([204, 400]);
    await as.pat.call('POST', `/api/staff-notices/${id}/restore`);
    await as.pat.call('POST', `/api/staff-notices/${id}/pin`, { pinned: true });
    await as.pat.call('POST', `/api/staff-notices/${id}/pin`, { pinned: true });
    const kinds = ((await historyOf(id)).events as { kind: string }[]).map(e => e.kind);
    expect(kinds.filter(k => k === 'WITHDRAWN')).toHaveLength(1);
    expect(kinds.filter(k => k === 'PINNED')).toHaveLength(1);
  });

  it('deletes a confirmed notice for good — files and records gone — leaving one deletion record with counts and no text or names; a draft leaves nothing (AC-NB-22)', async () => {
    const posted = await multipart(as.pat, 'POST', '/api/staff-notices', { ...BASE, title: 'Old policy', asksConfirm: true, action: 'post' },
      [{ bytes: PDF, type: 'application/pdf', name: 'policy.pdf' }]);
    expect(posted.status).toBe(201);
    const id = posted.body.id as string;
    const [file] = (await loadNotice(id))!.attachments!;
    createdFiles.add(file.id);
    for (const who of ['anna', 'bo'] as const) await confirmAs(who, id);
    // What the delete dialog reads: how many confirmed.
    expect((await as.hana.call('GET', `/api/staff-notices/${id}`)).body.counts.confirmed).toBe(3);

    expect((await as.hana.call('DELETE', `/api/staff-notices/${id}`)).status).toBe(204);
    expect(await noticeIdsOn('anna')).toEqual([]);
    expect((await as.anna.call('GET', `/api/staff-notices/${id}/attachments/${file.id}`)).status).toBe(404);
    expect(await fileGone(file.id)).toBe(true);
    expect(await db.select().from(staffNoticeSeen).where(eq(staffNoticeSeen.itemId, id))).toEqual([]);
    expect(await db.select().from(staffNoticeEvents).where(eq(staffNoticeEvents.noticeId, id))).toEqual([]);
    const { deletions } = (await as.pat.call('GET', '/api/staff-notices/manage')).body;
    expect(deletions).toHaveLength(1);
    expect(deletions[0]).toMatchObject({
      title: 'Old policy', postedByName: 'Pat Principal', deletedByName: 'Hana HR',
      audienceCount: NB_STAFF.length, seenCount: 3, confirmedCount: 3, asksConfirm: true,
    });
    expect(deletions[0].postedAt).not.toBeNull();
    expect(JSON.stringify(deletions)).not.toContain(BASE.body);
    expect(JSON.stringify(deletions)).not.toContain('Anna');

    const draft = await postAs('pat', {}, 'draft');
    expect((await as.pat.call('DELETE', `/api/staff-notices/${draft}`)).status).toBe(204);
    expect(await db.select().from(staffNoticeDeletions)).toHaveLength(1);
    expect((await as.pat.call('DELETE', `/api/staff-notices/${draft}`)).status).toBe(404);
  });

  it('lets one poster edit, pin, remind, withdraw, put back and delete another’s notice, with each change recorded by name (AC-NB-23)', async () => {
    const id = await postAs('pat', { asksConfirm: true });
    expect((await edit('hana', id, { title: 'Edited by Hana', asksConfirm: true })).status).toBe(204);
    expect((await as.hana.call('POST', `/api/staff-notices/${id}/pin`, { pinned: true })).status).toBe(204);
    expect((await as.hana.call('POST', `/api/staff-notices/${id}/pin`, { pinned: false })).status).toBe(204);
    expect((await as.hana.call('POST', `/api/staff-notices/${id}/remind`)).status).toBe(200);
    expect((await as.hana.call('POST', `/api/staff-notices/${id}/withdraw`)).status).toBe(204);
    expect((await as.hana.call('POST', `/api/staff-notices/${id}/restore`)).status).toBe(204);
    const events = (await historyOf(id)).events as { kind: string; byName: string }[];
    expect(events.map(e => [e.kind, e.byName]).reverse()).toEqual([
      ['POSTED', 'Pat Principal'], ['EDITED', 'Hana HR'], ['PINNED', 'Hana HR'], ['UNPINNED', 'Hana HR'],
      ['REMINDED', 'Hana HR'], ['WITHDRAWN', 'Hana HR'], ['RESTORED', 'Hana HR'],
    ]);
    expect((await loadNotice(id))!).toMatchObject({ updatedByName: 'Hana HR', postedByName: 'Pat Principal' });
    expect((await as.hana.call('DELETE', `/api/staff-notices/${id}`)).status).toBe(204);
    expect((await db.select().from(staffNoticeDeletions))[0]).toMatchObject({ deletedByName: 'Hana HR', postedByName: 'Pat Principal' });
  });

  it('refuses a Team Lead (HR without the function) every poster action and the setting', async () => {
    const id = await postAs('pat', { asksConfirm: true });
    const v = await versionOf(id);
    for (const [method, url, body] of [
      ['GET', '/api/staff-notices/manage'], ['GET', '/api/staff-notices/audience-count?everyone=true'],
      ['POST', '/api/staff-notices', { ...BASE, action: 'post' }], ['PATCH', `/api/staff-notices/${id}`, { ...BASE, keepAttachmentIds: [], version: v }],
      ['POST', `/api/staff-notices/${id}/post`, { version: v }], ['POST', `/api/staff-notices/${id}/pin`, { pinned: true }],
      ['POST', `/api/staff-notices/${id}/withdraw`], ['POST', `/api/staff-notices/${id}/restore`], ['POST', `/api/staff-notices/${id}/remind`],
      ['GET', `/api/staff-notices/${id}/read-list`], ['GET', `/api/staff-notices/${id}/history`], ['DELETE', `/api/staff-notices/${id}`],
      ['PATCH', `/api/settings/${SHOW_DAYS_SETTING}`, { value: 10 }],
    ] as [string, string, unknown?][]) {
      expect((await as.lead.call(method, url, body)).status, `${method} ${url}`).toBe(403);
    }
    expect((await loadNotice(id))!.version).toBe(v);
  });
});

describe('Staff notices — attachments stay private', () => {
  it('opens an attachment for its audience and posters only — not for staff outside it, nor anyone signed out (AC-NB-26)', async () => {
    const r = await multipart(as.pat, 'POST', '/api/staff-notices', { ...BASE, audience: ONLY_A, action: 'post' },
      [{ bytes: PDF, type: 'application/pdf', name: 'map.pdf' }]);
    expect(r.status).toBe(201);
    const [file] = (await loadNotice(r.body.id))!.attachments!;
    createdFiles.add(file.id);
    const stem = file.id.replace(/\.pdf$/, '');
    const open = (who: Caller | null, fileId = stem) =>
      fetch(`${server.base}/api/staff-notices/${r.body.id}/attachments/${fileId}`, { headers: who ? { cookie: who.cookie! } : {} });

    const annaGets = await open(as.anna);
    expect(annaGets.status).toBe(200);
    expect(annaGets.headers.get('content-type')).toContain('application/pdf');
    expect(Buffer.from(await annaGets.arrayBuffer()).equals(PDF)).toBe(true);
    expect((await open(as.anna, file.id)).status).toBe(200);
    expect((await open(as.hana)).status).toBe(200);
    expect((await open(as.admin)).status).toBe(200);
    expect((await open(as.ben)).status).toBe(403);
    expect((await anonymous(server.base).call('GET', `/api/staff-notices/${r.body.id}/attachments/${stem}`)).status).toBe(401);
    expect((await open(as.anna, '..%2F..%2Fpackage')).status).toBe(404);
    // The app gets attachments without a server path, and without the extension.
    expect((await as.anna.call('GET', `/api/staff-notices/${r.body.id}`)).body.attachments).toEqual([
      { id: stem, kind: 'pdf', mime: 'application/pdf', size: PDF.length, name: 'map.pdf' },
    ]);
    // Withdrawn: staff can't open it any more; posters still can.
    await as.pat.call('POST', `/api/staff-notices/${r.body.id}/withdraw`);
    expect((await open(as.anna)).status).toBe(403);
    expect((await open(as.pat)).status).toBe(200);
  });

  it('keeps the attachments chosen on an edit and removes the rest from the server', async () => {
    const r = await multipart(as.pat, 'POST', '/api/staff-notices', { ...BASE, action: 'post' },
      [{ bytes: PDF, type: 'application/pdf', name: 'a.pdf' }, { bytes: PNG, type: 'image/png', name: 'b.png' }]);
    const [keep, drop] = (await loadNotice(r.body.id))!.attachments!;
    [keep, drop].forEach(f => createdFiles.add(f.id));
    const e = await multipart(as.pat, 'PATCH', `/api/staff-notices/${r.body.id}`,
      { ...BASE, version: await versionOf(r.body.id), keepAttachmentIds: [keep.id.replace(/\.pdf$/, '')] }, []);
    expect(e.status, JSON.stringify(e.body)).toBe(204);
    expect((await loadNotice(r.body.id))!.attachments!.map(a => a.id)).toEqual([keep.id]);
    expect(await fileGone(drop.id)).toBe(true);
    expect(fs.existsSync(path.join(NOTICE_ATTACHMENTS_DIR, keep.id))).toBe(true);
  });
});

describe('Staff notices — names on records', () => {
  it('records a person by their name, or by the fallback when they have none', async () => {
    expect(await nameOf(NB.pat.userId, 'x@y')).toBe('Pat Principal');
    expect(await nameOf('u-nobody', 'fallback@kindertech.test')).toBe('fallback@kindertech.test');
    await db.update(users).set({ name: '' }).where(eq(users.id, NB.sam.userId));
    try {
      expect(await nameOf(NB.sam.userId, NB.sam.email)).toBe(NB.sam.email);
    } finally {
      await db.update(users).set({ name: NB.sam.name }).where(eq(users.id, NB.sam.userId));
    }
  });
});

describe('Staff notices — “Current” for the poster is what staff still see (BR-NB-142; AC-NB-138)', () => {
  // Posted 1 December 2026 at 10 AM Malaysia time, Show until 31 December, "Keep in Latest for" 7 days (the default):
  // it leaves staff's Latest on 8 December at 10 AM — and the poster's Current tab at the same moment, not on the 31st.
  const POSTED = myt('2026-12-01', '10:00:00');
  const BEFORE = myt('2026-12-08', '09:00:00');
  const AFTER = myt('2026-12-08', '10:00:01');
  const LATER = myt('2026-12-20', '09:00:00');
  async function insertNotice(id: string, over: Partial<typeof staffNotices.$inferInsert> = {}) {
    await db.insert(staffNotices).values({
      id, status: 'POSTED', title: 'Fire drill on Friday', body: 'Everyone to the field at 10 AM.', audienceEveryone: true,
      pinned: false, asksConfirm: false, showUntil: '2026-12-31', createdByUserId: NB.pat.userId, createdAt: POSTED,
      postedByUserId: NB.pat.userId, postedByName: NB.pat.name, postedAt: POSTED, updatedAt: POSTED, ...over,
    });
    return (await loadNotice(id))!;
  }
  const inManage = async (id: string, now: Date) => (await manageList(now)).notices.find(n => n.id === id)!.current;
  const anna = async () => (await staffMemberFor(NB.anna.userId))!;

  it('moves a notice to Past for its poster the moment it leaves staff’s Latest — 8 Dec at 10 AM, not its Show until of 31 Dec', async () => {
    const n = await insertNotice('nb-138');
    expect(await inManage('nb-138', BEFORE)).toBe(true);
    expect((await boardFor(await anna(), false, BEFORE)).map(i => i.id)).toContain('nb-138');
    expect(await inManage('nb-138', AFTER)).toBe(false);
    expect((await boardFor(await anna(), false, AFTER)).map(i => i.id)).not.toContain('nb-138'); // the same moment for staff
    expect(await noticeFor(n, null, true, BEFORE)).toMatchObject({ current: true, endedOn: null });
    expect(await noticeFor(n, null, true, AFTER)).toMatchObject({ current: false, endedOn: '2026-12-08' });
  }, 30_000);

  it('shows a staff member opening it from Past notices that it has ended — “Ended 8 Dec”, not 31 Dec', async () => {
    const n = await insertNotice('nb-138');
    expect(await noticeFor(n, await anna(), false, BEFORE)).toMatchObject({ current: true, endedOn: null });
    expect(await noticeFor(n, await anna(), false, AFTER)).toMatchObject({ current: false, endedOn: '2026-12-08' });
    expect((await pastFor(await anna(), AFTER)).map(p => [p.id, p.endedOn])).toEqual([['nb-138', '2026-12-08']]);
  }, 30_000);

  it('keeps a pinned notice under Current past both 7 days and its Show until — and moves it to Past once unpinned', async () => {
    await insertNotice('nb-pin', { pinned: true, showUntil: '2026-12-10' });
    expect(await inManage('nb-pin', LATER)).toBe(true);
    await db.update(staffNotices).set({ pinned: false }).where(eq(staffNotices.id, 'nb-pin'));
    expect(await inManage('nb-pin', LATER)).toBe(false);
  }, 30_000);

  it('keeps a notice waiting for confirmations under Current past 7 days, and moves it to Past once the last person confirms — dated that day', async () => {
    const n = await insertNotice('nb-ask', { asksConfirm: true });
    expect(await inManage('nb-ask', LATER)).toBe(true);
    expect(await noticeFor(n, null, true, LATER)).toMatchObject({ current: true, endedOn: null });
    // For Anna it is current while she hasn't confirmed.
    expect(await noticeFor(n, await anna(), false, LATER)).toMatchObject({ current: true });
    // Everyone in the audience confirms — the last on 20 December at 4:30 PM, after it left Latest on the 8th.
    const everyone = await db.select({ id: teachers.id }).from(teachers);
    const last = myt('2026-12-20', '16:30:00');
    await db.insert(staffNoticeSeen).values(everyone.map((t, i) => ({
      id: `seen-${i}`, itemKind: 'NOTICE' as const, itemId: 'nb-ask', teacherId: t.id, seenAt: POSTED,
      confirmedAt: i === 0 ? last : myt('2026-12-03', '09:00:00'),
    })));
    const after = myt('2026-12-20', '17:00:00');
    expect(await inManage('nb-ask', after)).toBe(false);
    expect(await noticeFor(n, null, true, after)).toMatchObject({ current: false, endedOn: '2026-12-20' });
  }, 30_000);

  it('moves a notice with no Show until to Past after 7 days — it no longer stays Current for ever', async () => {
    await insertNotice('nb-open', { showUntil: null });
    expect(await inManage('nb-open', BEFORE)).toBe(true);
    expect(await inManage('nb-open', AFTER)).toBe(false);
    expect(await inManage('nb-open', LATER)).toBe(false);
  }, 30_000);
});

describe('Staff notices — Effective from from a form opened before it existed (BR-NB-143, 144)', () => {
  it('saves a new notice sent with no Effective from as having none, and an edit sent with none keeps the date already saved — only one sent as none clears it', async () => {
    const { effectiveFrom: _left, ...oldForm } = BASE;
    const made = await as.pat.call('POST', '/api/staff-notices', { ...oldForm, action: 'post' });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    expect((await loadNotice(made.body.id))!.effectiveFrom).toBeNull();

    const id = await postAs('hana', { effectiveFrom: '2027-01-05' });
    const fixed = await as.pat.call('PATCH', `/api/staff-notices/${id}`, { ...oldForm, title: 'New pick-up procedure (gate B)', keepAttachmentIds: [], version: await versionOf(id) });
    expect(fixed.status, JSON.stringify(fixed.body)).toBe(204);
    expect(await loadNotice(id)).toMatchObject({ title: 'New pick-up procedure (gate B)', effectiveFrom: '2027-01-05' });

    expect((await edit('pat', id, { effectiveFrom: null })).status).toBe(204);
    expect((await loadNotice(id))!.effectiveFrom).toBeNull();
  });
});
