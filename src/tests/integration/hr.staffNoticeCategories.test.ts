import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoles, authRoleViews, departments, notificationMutes, notifications, positions, schoolEvents, schoolNews, staffNoticeCategories,
  staffNoticeDeletions, staffNoticeEvents, staffNoticeSeen, staffNotices, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { malaysiaDate } from '../../services/staffAccess.service.js';
import { NOTICE_CATEGORY_ICONS } from '../../services/staffNoticeCategories.logic.js';
import { loadNotice } from '../../services/staffNotices.service.js';
import { resetTables } from './testDb.js';
import { anonymous, signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { NB, NB_PASSWORD, nbRows, type NbWho } from '../fixtures/staffNotices.js';
import { NOTICE_CATEGORY as CAT, noticeCategoryRows } from '../fixtures/staffNoticeCategories.js';

// Notice categories (staff-noticeboard.md §14, AC-NB-43 to 53 — the server's side; ADR 0020), over real HTTP through the
// real login: keeping the list (add, rename, recolour, icon, reorder, delete-and-move), the three built-ins known by their
// marker (General, the default; New students, for school news; Events, for school events — BR-NB-62, never deleted but
// still holding ordinary notices), every notice in exactly one category, the category on
// every notice payload, a category-only edit, and who may do what. The screens (form pre-fill, filter) come later.

const DAY = 24 * 60 * 60 * 1000;
const EVERYONE = { everyone: true, branchIds: [] as string[], departmentIds: [] as string[] };
const BASE = { title: 'Fire drill on Friday', body: 'Assemble at the front gate at 10am.', audience: EVERYONE, pinned: false, asksConfirm: false, showUntil: null as string | null, categoryId: CAT.general as string };
const NEW_CATEGORY = { name: 'Inspection & compliance', icon: 'faClipboardCheck', color: '#0EA5E9', newNoticesAskConfirm: false, newNoticesNoEnd: false };
const PICK = 'Pick a category.';
const POSTERS = ['pat', 'hana', 'dir', 'cus', 'admin'] as const;
const STAFF = ['anna', 'sam', 'ben', 'bo', 'lead'] as const;

let server: LiveServer;
const as = {} as Record<Exclude<NbWho, 'gone'>, Caller>;

beforeAll(async () => {
  await resetTables(staffNotices, staffNoticeSeen, staffNoticeEvents, staffNoticeDeletions, staffNoticeCategories, schoolNews, notifications,
    notificationMutes, userAuthRoles, users, teachers, positions, departments, authRoleViews, authRoleModules, authRoles);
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
  // School events are board items too — none here, whatever another file left behind.
  await resetTables(staffNotices, staffNoticeSeen, staffNoticeEvents, staffNoticeDeletions, staffNoticeCategories, schoolNews, notifications, notificationMutes, schoolEvents);
  await db.insert(staffNoticeCategories).values(noticeCategoryRows);
});
afterAll(async () => {
  await server?.close();
  await pool.end();
});

type Who = keyof typeof as;
const listOf = async (who: Who = 'pat') => (await as[who].call('GET', '/api/staff-notice-categories')).body;
const namesInOrder = async () => (await listOf()).categories.map((c: any) => c.name as string);
const categoryRow = async (id: string) => (await db.select().from(staffNoticeCategories).where(eq(staffNoticeCategories.id, id)))[0];
async function postAs(who: Who, over: Partial<typeof BASE> = {}, action: 'post' | 'draft' = 'post'): Promise<string> {
  const r = await as[who].call('POST', '/api/staff-notices', { ...BASE, ...over, action });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.id as string;
}
const versionOf = async (id: string) => (await loadNotice(id))!.version;
const edit = async (who: Who, id: string, over: Record<string, unknown> = {}) =>
  as[who].call('PATCH', `/api/staff-notices/${id}`, { ...BASE, keepAttachmentIds: [], ...over, version: await versionOf(id) });
const confirmAs = async (who: Who, id: string) => expect((await as[who].call('POST', `/api/staff-notices/${id}/confirm`, { version: await versionOf(id) })).status).toBe(204);
const boardOf = async (who: Who) => (await as[who].call('GET', '/api/staff-notices')).body as any[];
const historyOf = async (id: string) => (await as.pat.call('GET', `/api/staff-notices/${id}/history`)).body.events as any[];
/** Everything about a notice a delete or rename must never touch: its own fields, history, seen records, bell messages. */
async function untouched(ids: string[]) {
  const notices = (await db.select().from(staffNotices)).filter(n => ids.includes(n.id))
    .map(n => ({ id: n.id, version: n.version, editedAt: n.editedAt, updatedAt: n.updatedAt, updatedByName: n.updatedByName, status: n.status, title: n.title }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const seen = (await db.select().from(staffNoticeSeen)).map(s => `${s.itemId}/${s.teacherId}/${!!s.confirmedAt}`).sort();
  return { notices, events: (await db.select().from(staffNoticeEvents)).length, seen, bells: (await db.select().from(notifications)).length };
}
const tag = (id: string, name: string, icon: string, color: string) => ({ id, name, icon, color });
/** A school-news post, `daysAgo` old. */
async function news(id: string, daysAgo = 0) {
  await db.insert(schoolNews).values({
    id, kind: 'ENROLMENT', sourceId: `student-${id}`, title: 'Great news — a new student is joining Full Day (4Y)!', body: 'Starting next week.',
    postedAt: new Date(Date.now() - daysAgo * DAY),
  });
}
/** Four notices in a category (Events unless told): a draft, two posted (one asking for confirmation, 3 confirmed), and one past. */
async function fourIn(categoryId: string = CAT.events) {
  const draft = await postAs('pat', { title: 'Concert costumes (draft)', categoryId }, 'draft');
  const asking = await postAs('pat', { title: 'Concert rehearsal', categoryId, asksConfirm: true });
  const plain = await postAs('hana', { title: 'Sports day', categoryId });
  const past = await postAs('pat', { title: 'Hari Raya open house', categoryId });
  await db.update(staffNotices).set({ showUntil: malaysiaDate(new Date(Date.now() - 2 * DAY)) }).where(eq(staffNotices.id, past));
  for (const who of ['anna', 'sam', 'ben'] as const) await confirmAs(who, asking);
  return { draft, asking, plain, past, all: [draft, asking, plain, past] };
}

describe('Notice categories — the list', () => {
  it('lists the starting categories in order for everyone; General is marked the default, and New students and Events built in (AC-NB-42, AC-NB-59)', async () => {
    const { categories } = await listOf('anna');
    expect(categories.map((c: any) => [c.name, c.icon, c.color, c.builtIn, c.sortOrder])).toEqual([
      ['General', 'faBullhorn', '#14b8a6', 'DEFAULT', 0], ['Policy & procedure', 'faFileLines', '#3b82f6', null, 1],
      ['Health & safety', 'faShieldHalved', '#ef4444', null, 2], ['Holidays & closures', 'faCalendarXmark', '#22c55e', null, 3],
      ['Events', 'faStar', '#ec4899', 'EVENTS', 4], ['Meetings & training', 'faUsers', '#a855f7', null, 5],
      ['Reminders & deadlines', 'faClock', '#f59e0b', null, 6], ['New students', 'faChildren', '#84cc16', 'SCHOOL_NEWS', 7],
    ]);
  });

  it('gives staff only each category’s name, icon, colour and place — the counts, starting values and icon set go only to those who may post (AC-NB-52)', async () => {
    await postAs('pat', { categoryId: CAT.events });
    for (const who of STAFF) {
      const body = await listOf(who);
      expect(Object.keys(body), who).toEqual(['categories']);
      for (const c of body.categories) expect(Object.keys(c).sort(), who).toEqual(['builtIn', 'color', 'icon', 'id', 'name', 'sortOrder']);
    }
    for (const who of POSTERS) {
      const body = await listOf(who);
      expect(body.icons, who).toEqual([...NOTICE_CATEGORY_ICONS]);
      expect(body.categories.find((c: any) => c.id === CAT.events), who).toMatchObject({ noticeCount: 1, newNoticesAskConfirm: false, newNoticesNoEnd: false });
    }
    expect((await anonymous(server.base).call('GET', '/api/staff-notice-categories')).status).toBe(401);
  });

  it('counts every notice in a category — drafts, posted, withdrawn and past — and gives New students no count or starting values', async () => {
    const { all } = await fourIn();
    const withdrawn = await postAs('pat', { categoryId: CAT.events, title: 'Cancelled outing' });
    expect((await as.pat.call('POST', `/api/staff-notices/${withdrawn}/withdraw`)).status).toBe(204);
    const { categories } = await listOf('hana');
    const byId = new Map(categories.map((c: any) => [c.id, c]));
    expect(byId.get(CAT.events)).toMatchObject({ noticeCount: all.length + 1 });
    expect(byId.get(CAT.general)).toMatchObject({ noticeCount: 0 });
    expect(byId.get(CAT.policy)).toMatchObject({ noticeCount: 0, newNoticesAskConfirm: true, newNoticesNoEnd: true });
    expect(byId.get(CAT.newStudents)).toMatchObject({ noticeCount: null, newNoticesAskConfirm: null, newNoticesNoEnd: null });
  });
});

describe('Notice categories — adding one', () => {
  it('adds “Inspection & compliance” at the end of the list, with the icon picked and the colour given (AC-NB-45)', async () => {
    const r = await as.hana.call('POST', '/api/staff-notice-categories', NEW_CATEGORY);
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const { categories } = await listOf('anna');
    expect(categories.at(-1)).toEqual({ id: r.body.id, name: 'Inspection & compliance', icon: 'faClipboardCheck', color: '#0ea5e9', builtIn: null, sortOrder: 8 });
    // A notice can go in it straight away.
    const id = await postAs('pat', { categoryId: r.body.id });
    expect((await loadNotice(id))!.categoryId).toBe(r.body.id);
  });

  it('adds a new category last even after categories in the middle were deleted (never in the middle of the list)', async () => {
    for (const id of [CAT.health, CAT.meetings]) expect((await as.hana.call('DELETE', `/api/staff-notice-categories/${id}`)).status).toBe(200);
    const r = await as.hana.call('POST', '/api/staff-notice-categories', NEW_CATEGORY);
    expect(r.status).toBe(201);
    const { categories } = await listOf('anna');
    expect(categories.at(-1)).toMatchObject({ id: r.body.id, sortOrder: 8 });
    expect(categories.map((c: any) => c.sortOrder)).toEqual([0, 1, 3, 4, 6, 7, 8]);
  });

  it('refuses “ general ” and “new students” as names already used, and a blank name or one of 31 characters, each with the reason — nothing is added (AC-NB-45)', async () => {
    const add = (name: string) => as.hana.call('POST', '/api/staff-notice-categories', { ...NEW_CATEGORY, name });
    expect(await add(' general ')).toMatchObject({ status: 409, body: { message: 'There\'s already a category called “general”.' } });
    expect(await add('new students')).toMatchObject({ status: 409, body: { message: 'There\'s already a category called “new students”.' } });
    expect(await add('   ')).toMatchObject({ status: 400, body: { message: 'Give the category a name.' } });
    expect(await add('x'.repeat(31))).toMatchObject({ status: 400, body: { message: 'Keep the name to 30 characters (now 31).' } });
    expect((await add('x'.repeat(30))).status).toBe(201);
    expect(await namesInOrder()).toHaveLength(9);
  });

  it('allows an icon or colour another category has, and refuses an icon not in the set or the children icon (AC-NB-46)', async () => {
    const add = (over: object) => as.hana.call('POST', '/api/staff-notice-categories', { ...NEW_CATEGORY, ...over });
    expect((await add({ name: 'Concerts', icon: 'faStar', color: '#ec4899' })).status).toBe(201);
    for (const icon of ['faChildren', 'faThumbtack', 'faSkull']) {
      expect(await add({ name: `With ${icon}`, icon }), icon).toMatchObject({ status: 400, body: { message: 'Pick an icon from the list.' } });
    }
    expect((await add({ name: 'Bad colour', color: 'pink' })).status).toBe(400);
    expect(await namesInOrder()).not.toContain('With faChildren');
  });
});

describe('Notice categories — changing one', () => {
  it('renames and recolours Events on all its notices at once — board, past, the notice and the desktop list — without marking them Edited, touching confirmations or telling anyone (AC-NB-47)', async () => {
    const { asking, plain, past, all } = await fourIn();
    const before = await untouched(all);
    const r = await as.hana.call('PATCH', `/api/staff-notice-categories/${CAT.events}`, { name: 'School events', color: '#D946EF' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const now = tag(CAT.events, 'School events', 'faStar', '#d946ef');
    const board = await boardOf('anna');
    expect(board.filter(i => [asking, plain].includes(i.id)).map(i => i.category)).toEqual([now, now]);
    expect((await as.anna.call('GET', '/api/staff-notices/past')).body.find((n: any) => n.id === past).category).toEqual(now);
    expect((await as.anna.call('GET', `/api/staff-notices/${plain}`)).body.category).toEqual(now);
    const manage = (await as.pat.call('GET', '/api/staff-notices/manage')).body.notices.filter((n: any) => all.includes(n.id));
    expect(manage.map((n: any) => n.category)).toEqual([now, now, now, now]);
    expect(await untouched(all)).toEqual(before);
    expect(before.seen.filter(s => s.startsWith(asking) && s.endsWith('/true'))).toHaveLength(4); // 3 staff + the poster's own
  });

  it('changes an icon and the starting values, and lets a category keep its own name re-cased — but not take another’s', async () => {
    const patch = (body: object) => as.pat.call('PATCH', `/api/staff-notice-categories/${CAT.events}`, body);
    expect((await patch({ icon: 'faMusic', newNoticesAskConfirm: true, newNoticesNoEnd: true })).status).toBe(200);
    expect(await categoryRow(CAT.events)).toMatchObject({ icon: 'faMusic', newNoticesAskConfirm: true, newNoticesNoEnd: true, name: 'Events' });
    expect((await patch({ name: 'EVENTS' })).status).toBe(200);
    expect(await patch({ name: ' health & SAFETY ' })).toMatchObject({ status: 409, body: { message: 'There\'s already a category called “health & SAFETY”.' } });
    expect(await patch({ name: 'x'.repeat(31) })).toMatchObject({ status: 400, body: { message: 'Keep the name to 30 characters (now 31).' } });
    expect(await patch({ icon: 'faChildren' })).toMatchObject({ status: 400, body: { message: 'Pick an icon from the list.' } });
    expect((await categoryRow(CAT.events)).name).toBe('EVENTS');
    expect((await as.pat.call('PATCH', '/api/staff-notice-categories/gone', { name: 'X' })).status).toBe(404);
  });

  it('changes no notice or draft when a category’s starting values are switched off (AC-NB-50)', async () => {
    const posted = await postAs('pat', { categoryId: CAT.policy, asksConfirm: true });
    const draft = await postAs('pat', { categoryId: CAT.policy, asksConfirm: true }, 'draft');
    const before = await untouched([posted, draft]);
    expect((await as.pat.call('PATCH', `/api/staff-notice-categories/${CAT.policy}`, { newNoticesAskConfirm: false, newNoticesNoEnd: false })).status).toBe(200);
    expect(await untouched([posted, draft])).toEqual(before);
    expect([(await loadNotice(posted))!.asksConfirm, (await loadNotice(draft))!.asksConfirm, (await loadNotice(posted))!.pinned]).toEqual([true, true, false]);
  });

  it('keeps General the default when it’s renamed “Announcements” and moved to the bottom — a notice put in it shows the new name (AC-NB-43)', async () => {
    const ids = noticeCategoryRows.map(c => c.id).filter(id => id !== CAT.general);
    expect((await as.pat.call('POST', '/api/staff-notice-categories/reorder', { orderedIds: [...ids, CAT.general] })).status).toBe(200);
    expect((await as.pat.call('PATCH', `/api/staff-notice-categories/${CAT.general}`, { name: 'Announcements', icon: 'faHandshake' })).status).toBe(200);
    const { categories } = await listOf('anna');
    expect(categories.at(-1)).toMatchObject({ id: CAT.general, name: 'Announcements', builtIn: 'DEFAULT', sortOrder: 7 });
    expect(categories.filter((c: any) => c.builtIn === 'DEFAULT')).toHaveLength(1);
    const id = await postAs('pat', { categoryId: CAT.general });
    expect((await as.anna.call('GET', `/api/staff-notices/${id}`)).body.category).toEqual(tag(CAT.general, 'Announcements', 'faHandshake', '#14b8a6'));
    // Still can't be deleted, renamed or not.
    expect((await as.pat.call('DELETE', `/api/staff-notice-categories/${CAT.general}?moveTo=${CAT.events}`)).body.message).toBe('“Announcements” is the default category — it can’t be deleted.');
  });

  it('never makes another category the default or built in, whatever an edit sends', async () => {
    await as.pat.call('PATCH', `/api/staff-notice-categories/${CAT.meetings}`, { builtIn: 'DEFAULT', name: 'Meetings & training' });
    await as.pat.call('PATCH', `/api/staff-notice-categories/${CAT.health}`, { builtIn: 'EVENTS', name: 'Health & safety' });
    await as.pat.call('PATCH', `/api/staff-notice-categories/${CAT.events}`, { builtIn: null, name: 'Events' });
    await as.pat.call('POST', '/api/staff-notice-categories', { ...NEW_CATEGORY, builtIn: 'SCHOOL_NEWS' });
    await as.pat.call('POST', '/api/staff-notice-categories', { ...NEW_CATEGORY, name: 'More events', builtIn: 'EVENTS' });
    const rows = await db.select().from(staffNoticeCategories);
    expect(rows.filter(r => r.builtIn).map(r => [r.id, r.builtIn]).sort()).toEqual([[CAT.events, 'EVENTS'], [CAT.general, 'DEFAULT'], [CAT.newStudents, 'SCHOOL_NEWS']]);
  });

  it('renames and recolours New students on every school news post on the board, but refuses it an icon or starting values (AC-NB-53)', async () => {
    await news('n1');
    await news('n2', 3);
    expect((await as.hana.call('PATCH', `/api/staff-notice-categories/${CAT.newStudents}`, { name: 'New friends', color: '#65a30d' })).status).toBe(200);
    const posts = (await boardOf('ben')).filter(i => i.type === 'SCHOOL_NEWS');
    expect(posts.map(p => p.category)).toEqual([tag(CAT.newStudents, 'New friends', 'faChildren', '#65a30d'), tag(CAT.newStudents, 'New friends', 'faChildren', '#65a30d')]);
    expect((await listOf('ben')).categories.map((c: any) => c.name)).toContain('New friends');
    const fixed = 'New students’ icon is fixed for school news, and it has no starting values.';
    for (const body of [{ icon: 'faStar' }, { newNoticesAskConfirm: true }, { newNoticesNoEnd: false }, { name: 'Kids', icon: 'faStar' }]) {
      expect(await as.hana.call('PATCH', `/api/staff-notice-categories/${CAT.newStudents}`, body), JSON.stringify(body)).toMatchObject({ status: 400, body: { message: fixed } });
    }
    // The children icon is no category's to be given — not even sent back to New students itself.
    expect(await as.hana.call('PATCH', `/api/staff-notice-categories/${CAT.newStudents}`, { name: 'Kids', icon: 'faChildren' })).toMatchObject({ status: 400, body: { message: 'Pick an icon from the list.' } });
    expect(await categoryRow(CAT.newStudents)).toMatchObject({ name: 'New friends', icon: 'faChildren', newNoticesAskConfirm: false });
  });

  it('reorders the list — the new order is what everyone gets — and refuses an order made from an older copy of the list', async () => {
    const reversed = noticeCategoryRows.map(c => c.id!).reverse();
    expect((await as.cus.call('POST', '/api/staff-notice-categories/reorder', { orderedIds: reversed })).status).toBe(200);
    expect((await listOf('anna')).categories.map((c: any) => c.id)).toEqual(reversed);
    const stale = 'The list changed — reload and try again.';
    expect(await as.cus.call('POST', '/api/staff-notice-categories/reorder', { orderedIds: reversed.slice(1) })).toMatchObject({ status: 409, body: { message: stale } });
    expect(await as.cus.call('POST', '/api/staff-notice-categories/reorder', { orderedIds: [...reversed, 'ncat-new'] })).toMatchObject({ status: 409, body: { message: stale } });
    expect((await listOf('anna')).categories.map((c: any) => c.id)).toEqual(reversed);
  });
});

describe('Notice categories — deleting one', () => {
  it('moves Meetings & training’s 4 notices to General and deletes it together — not Edited, no history line, Seen and Confirmed kept, nobody told (AC-NB-48)', async () => {
    const { all } = await fourIn(CAT.meetings);
    const before = await untouched(all);
    const r = await as.hana.call('DELETE', `/api/staff-notice-categories/${CAT.meetings}?moveTo=${CAT.general}`);
    expect(r).toMatchObject({ status: 200, body: { moved: 4 } });
    expect((await db.select().from(staffNotices)).map(n => n.categoryId)).toEqual([CAT.general, CAT.general, CAT.general, CAT.general]);
    expect(await untouched(all)).toEqual(before);
    expect(await namesInOrder()).not.toContain('Meetings & training');
    expect((await listOf('hana')).categories.find((c: any) => c.id === CAT.general).noticeCount).toBe(4);
  });

  it('refuses to delete a category in use without one to move to, or moving to New students or itself — and then nothing changes (AC-NB-48)', async () => {
    const { all } = await fourIn(CAT.meetings);
    const before = await untouched(all);
    const del = (q: string) => as.hana.call('DELETE', `/api/staff-notice-categories/${CAT.meetings}${q}`);
    expect(await del('')).toMatchObject({ status: 409, body: { message: '4 notices use it — pick a category to move them to.' } });
    const pickAnother = { status: 400, body: { message: 'Pick another category to move its notices to.' } };
    expect(await del(`?moveTo=${CAT.newStudents}`)).toMatchObject(pickAnother);
    expect(await del(`?moveTo=${CAT.meetings}`)).toMatchObject(pickAnother);
    expect(await del('?moveTo=ncat-gone')).toMatchObject(pickAnother);
    expect(await namesInOrder()).toContain('Meetings & training');
    expect((await db.select().from(staffNotices)).every(n => n.categoryId === CAT.meetings)).toBe(true);
    expect(await untouched(all)).toEqual(before);
  });

  it('refuses to delete General, New students or Events, with the reason, and deletes a category no notice uses straight away (AC-NB-48, AC-NB-59)', async () => {
    expect(await as.pat.call('DELETE', `/api/staff-notice-categories/${CAT.general}?moveTo=${CAT.meetings}`))
      .toMatchObject({ status: 409, body: { message: '“General” is the default category — it can’t be deleted.' } });
    expect(await as.pat.call('DELETE', `/api/staff-notice-categories/${CAT.newStudents}?moveTo=${CAT.meetings}`))
      .toMatchObject({ status: 409, body: { message: '“New students” is built in for school news — it can’t be deleted.' } });
    expect(await as.pat.call('DELETE', `/api/staff-notice-categories/${CAT.events}`))
      .toMatchObject({ status: 409, body: { message: '“Events” is built in for school events — it can’t be deleted.' } });
    expect(await as.pat.call('DELETE', `/api/staff-notice-categories/${CAT.reminders}`)).toMatchObject({ status: 200, body: { moved: 0 } });
    expect(await as.pat.call('DELETE', `/api/staff-notice-categories/${CAT.reminders}`)).toMatchObject({ status: 404, body: { message: 'That category no longer exists.' } });
    expect(await namesInOrder()).toEqual(['General', 'Policy & procedure', 'Health & safety', 'Holidays & closures', 'Events', 'Meetings & training', 'New students']);
  });

  it('refuses a save from a form still open on a deleted category — “Pick a category.”, not “someone else changed it”', async () => {
    const id = await postAs('pat', { categoryId: CAT.reminders });
    const version = await versionOf(id);
    expect((await as.hana.call('DELETE', `/api/staff-notice-categories/${CAT.reminders}?moveTo=${CAT.general}`)).status).toBe(200);
    // The form still has the deleted category and the version from before the move (the move didn't change it).
    const r = await as.pat.call('PATCH', `/api/staff-notices/${id}`, { ...BASE, keepAttachmentIds: [], title: 'Lesson plans due', categoryId: CAT.reminders, version });
    expect(r).toMatchObject({ status: 400, body: { message: PICK } });
    expect(await as.pat.call('POST', '/api/staff-notices', { ...BASE, categoryId: CAT.reminders, action: 'post' })).toMatchObject({ status: 400, body: { message: PICK } });
    expect((await loadNotice(id))!).toMatchObject({ categoryId: CAT.general, title: BASE.title, version });
  });

  it('never leaves a notice in a deleted category when an edit into it and its delete happen at the same moment', async () => {
    for (let round = 0; round < 6; round++) {
      await resetTables(staffNotices, staffNoticeSeen, staffNoticeEvents, staffNoticeCategories, notifications);
      await db.insert(staffNoticeCategories).values(noticeCategoryRows);
      const id = await postAs('pat', { title: `Round ${round}` });
      const inMeetings = await postAs('pat', { title: `Already in Meetings ${round}`, categoryId: CAT.meetings });
      const version = await versionOf(id);
      const [saved, deleted] = await Promise.all([
        as.hana.call('PATCH', `/api/staff-notices/${id}`, { ...BASE, keepAttachmentIds: [], title: `Round ${round}`, categoryId: CAT.meetings, version }),
        as.pat.call('DELETE', `/api/staff-notice-categories/${CAT.meetings}?moveTo=${CAT.holidays}`),
      ]);
      expect(deleted.status, JSON.stringify(deleted.body)).toBe(200);
      expect([204, 400], JSON.stringify(saved.body)).toContain(saved.status);
      if (saved.status === 400) expect(saved.body.message).toBe(PICK);
      const ids = new Set((await db.select().from(staffNoticeCategories)).map(c => c.id));
      expect(ids.has(CAT.meetings)).toBe(false);
      for (const n of await db.select().from(staffNotices)) expect(ids.has(n.categoryId), `${n.title} → ${n.categoryId}`).toBe(true);
      expect((await loadNotice(inMeetings))!.categoryId).toBe(CAT.holidays);
      expect(deleted.body.moved).toBe(saved.status === 204 ? 2 : 1);
    }
  }, 60_000);

  it('adds a name only once when two people add it at the same moment', async () => {
    for (let round = 0; round < 8; round++) {
      const name = `Inspection round ${round}`;
      const [a, b] = await Promise.all([
        as.pat.call('POST', '/api/staff-notice-categories', { ...NEW_CATEGORY, name }),
        as.hana.call('POST', '/api/staff-notice-categories', { ...NEW_CATEGORY, name }),
      ]);
      expect([a.status, b.status].sort(), `round ${round}: ${JSON.stringify([a.body, b.body])}`).toEqual([201, 409]);
      expect((await namesInOrder()).filter(n => n === name)).toHaveLength(1);
    }
  });
});

describe('Notice categories — a notice’s category', () => {
  it('refuses a notice with no category, one not in the list or New students — posted, as a draft or on an edit — with “Pick a category.” (AC-NB-44)', async () => {
    const { categoryId: _, ...noCategory } = BASE;
    for (const body of [
      { ...noCategory, action: 'post' }, { ...BASE, categoryId: 'ncat-gone', action: 'post' }, { ...BASE, categoryId: CAT.newStudents, action: 'post' },
      { ...BASE, categoryId: CAT.newStudents, action: 'draft' }, { ...BASE, categoryId: '', action: 'post' },
    ]) {
      expect(await as.pat.call('POST', '/api/staff-notices', body), JSON.stringify(body)).toMatchObject({ status: 400, body: { message: PICK } });
    }
    expect(await db.select().from(staffNotices)).toEqual([]);
    const id = await postAs('pat');
    for (const categoryId of [undefined, 'ncat-gone', CAT.newStudents]) {
      expect(await edit('pat', id, { categoryId }), String(categoryId)).toMatchObject({ status: 400, body: { message: PICK } });
    }
    expect((await loadNotice(id))!).toMatchObject({ categoryId: CAT.general, version: 1 });
  });

  it('refuses an edit that leaves out pinned, confirm, the audience’s branches or departments, or the attachments to keep — never quietly resetting them', async () => {
    const id = await postAs('pat', { pinned: true, asksConfirm: true, categoryId: CAT.health });
    const full = { ...BASE, pinned: true, asksConfirm: true, categoryId: CAT.health, keepAttachmentIds: [], version: 1 };
    const without = (key: string) => { const b: any = structuredClone(full); delete b[key]; return b; };
    const noBranches: any = structuredClone(full); delete noBranches.audience.branchIds;
    const noDepartments: any = structuredClone(full); delete noDepartments.audience.departmentIds;
    for (const [what, body] of [['pinned', without('pinned')], ['asksConfirm', without('asksConfirm')], ['keepAttachmentIds', without('keepAttachmentIds')],
      ['branchIds', noBranches], ['departmentIds', noDepartments]] as const) {
      expect((await as.pat.call('PATCH', `/api/staff-notices/${id}`, body)).status, what).toBe(400);
    }
    expect((await loadNotice(id))!).toMatchObject({ pinned: true, asksConfirm: true, version: 1 });
    expect((await as.pat.call('PATCH', `/api/staff-notices/${id}`, full)).status).toBe(204);
  });

  it('carries the category’s id, name, icon and colour on every notice payload — board, past, the notice, the desktop list and the 409 body', async () => {
    const health = tag(CAT.health, 'Health & safety', 'faShieldHalved', '#ef4444');
    const id = await postAs('pat', { categoryId: CAT.health });
    const past = await postAs('pat', { categoryId: CAT.holidays, title: 'Deepavali closure' });
    await db.update(staffNotices).set({ showUntil: malaysiaDate(new Date(Date.now() - DAY)) }).where(eq(staffNotices.id, past));
    expect((await boardOf('anna')).find(i => i.id === id).category).toEqual(health);
    expect((await as.anna.call('GET', '/api/staff-notices/past')).body[0].category).toEqual(tag(CAT.holidays, 'Holidays & closures', 'faCalendarXmark', '#22c55e'));
    expect((await as.anna.call('GET', `/api/staff-notices/${id}`)).body.category).toEqual(health);
    expect((await as.pat.call('GET', '/api/staff-notices/manage')).body.notices.find((n: any) => n.id === id).category).toEqual(health);
    const old = await versionOf(id);
    expect((await edit('hana', id, { categoryId: CAT.events })).status).toBe(204);
    const stale = await as.pat.call('PATCH', `/api/staff-notices/${id}`, { ...BASE, keepAttachmentIds: [], categoryId: CAT.policy, version: old });
    expect(stale.status).toBe(409);
    expect(stale.body.notice.category).toEqual(tag(CAT.events, 'Events', 'faStar', '#ec4899'));
  });

  it('shows a notice whose category is missing as in the default category (a fallback the start-up repair makes rare)', async () => {
    const id = await postAs('pat', { categoryId: CAT.events });
    await db.update(staffNotices).set({ categoryId: 'ncat-vanished' }).where(eq(staffNotices.id, id));
    expect((await as.anna.call('GET', `/api/staff-notices/${id}`)).body.category).toEqual(tag(CAT.general, 'General', 'faBullhorn', '#14b8a6'));
  });

  it('shows school news on the board as New students (children icon, no poster), keeps the board order whatever the category, and gives Home’s school news the same posts dressed in New students’ look (AC-NB-49)', async () => {
    await news('n1', 1);
    const plain = await postAs('pat', { categoryId: CAT.events, title: 'Newest, plain' });
    const pinned = await postAs('pat', { categoryId: CAT.general, title: 'Pinned', pinned: true });
    const waiting = await postAs('pat', { categoryId: CAT.health, title: 'Waiting', asksConfirm: true });
    // Post times apart, so "the rest by date" has one answer: the plain one is the newest.
    await db.update(staffNotices).set({ postedAt: new Date(Date.now() - 3 * 60_000) }).where(eq(staffNotices.id, waiting));
    await db.update(staffNotices).set({ postedAt: new Date(Date.now() - 2 * 60_000) }).where(eq(staffNotices.id, pinned));
    const board = await boardOf('anna');
    expect(board.map(i => i.id)).toEqual([waiting, pinned, plain, 'n1']);
    const post = board.find(i => i.type === 'SCHOOL_NEWS');
    expect(post.category).toEqual(tag(CAT.newStudents, 'New students', 'faChildren', '#84cc16'));
    expect(post).not.toHaveProperty('postedByName');
    // Home: the same post, with exactly these fields — the post's own and New students' look (BR-NB-76), nothing about the child.
    const home = (await as.anna.call('GET', '/api/school-news')).body;
    expect(home).toHaveLength(1);
    expect(Object.keys(home[0]).sort()).toEqual(['body', 'category', 'id', 'kind', 'postedAt', 'title']);
    expect(home[0]).toMatchObject({ id: 'n1', kind: 'ENROLMENT', title: 'Great news — a new student is joining Full Day (4Y)!', category: post.category });
    expect(JSON.stringify(home)).not.toContain('student-n1'); // the child's record it came from
  });

  it('dresses Home’s school news in New students’ colour as it is now — a recolour shows on Home and the board at once — and, with New students missing, still lists the posts with no category (AC-NB-77)', async () => {
    await news('n1');
    await news('n2', 3);
    expect((await as.hana.call('PATCH', `/api/staff-notice-categories/${CAT.newStudents}`, { color: '#0EA5E9' })).status).toBe(200);
    const recoloured = tag(CAT.newStudents, 'New students', 'faChildren', '#0ea5e9');
    const home = async () => (await as.anna.call('GET', '/api/school-news')).body as { id: string; category: unknown }[];
    expect((await home()).map(p => [p.id, p.category])).toEqual([['n1', recoloured], ['n2', recoloured]]);
    expect((await boardOf('anna')).filter(i => i.type === 'SCHOOL_NEWS').map(i => i.category)).toEqual([recoloured, recoloured]);
    // Only possible outside the app (the start-up repair puts it back): Home gets null and falls back to violet.
    await db.delete(staffNoticeCategories).where(eq(staffNoticeCategories.id, CAT.newStudents));
    expect((await home()).map(p => [p.id, p.category])).toEqual([['n1', null], ['n2', null]]);
  });

  it('changing only the category shows Edited and records who, when and the earlier category — confirmations kept, nobody told, even with “ask everyone again” (AC-NB-51)', async () => {
    const id = await postAs('hana', { title: 'Medication policy', asksConfirm: true, categoryId: CAT.general });
    for (const who of ['anna', 'sam', 'ben', 'bo', 'lead'] as const) await confirmAs(who, id);
    await resetTables(notifications);
    const before = (await db.select().from(staffNoticeSeen).where(eq(staffNoticeSeen.itemId, id))).filter(s => s.confirmedAt).length;
    expect(before).toBe(6); // the 5 + the poster's own
    const r = await edit('pat', id, { title: 'Medication policy', asksConfirm: true, categoryId: CAT.policy, reconfirm: true });
    expect(r.status, JSON.stringify(r.body)).toBe(204);
    const n = (await loadNotice(id))!;
    expect(n).toMatchObject({ categoryId: CAT.policy, version: 2, updatedByName: 'Pat Principal' });
    expect(n.editedAt).not.toBeNull();
    expect((await as.anna.call('GET', `/api/staff-notices/${id}`)).body).toMatchObject({ editedAt: expect.any(String), confirmedAt: expect.any(String) });
    expect((await db.select().from(staffNoticeSeen).where(eq(staffNoticeSeen.itemId, id))).filter(s => s.confirmedAt)).toHaveLength(6);
    expect(await db.select().from(notifications)).toEqual([]);
    // The history names the earlier category as it was then, even after a later rename.
    expect((await as.pat.call('PATCH', `/api/staff-notice-categories/${CAT.general}`, { name: 'Announcements' })).status).toBe(200);
    const [latest] = await historyOf(id);
    expect(latest).toMatchObject({ kind: 'EDITED', byName: 'Pat Principal', detail: { categoryFrom: 'General', categoryTo: 'Policy & procedure' } });
  });

  it('still asks everyone again when the category changes along with the words and “ask everyone again” is chosen — and records the category change too', async () => {
    const id = await postAs('hana', { title: 'Sick-child policy', asksConfirm: true });
    await confirmAs('anna', id);
    expect((await edit('pat', id, { title: 'Sick-child policy v2', asksConfirm: true, categoryId: CAT.health, reconfirm: true })).status).toBe(204);
    const [latest] = await historyOf(id);
    expect(latest).toMatchObject({ kind: 'ASKED_AGAIN', detail: { categoryFrom: 'General', categoryTo: 'Health & safety', title: 'Sick-child policy' } });
    expect((await as.anna.call('GET', `/api/staff-notices/${id}`)).body.confirmedAt).toBeNull();
  });

  it('records the category change on an edit that also stops asking for confirmation', async () => {
    const id = await postAs('hana', { title: 'Uniform reminder', asksConfirm: true });
    await confirmAs('anna', id);
    expect((await edit('pat', id, { title: 'Uniform reminder', asksConfirm: false, categoryId: CAT.reminders })).status).toBe(204);
    const [latest] = await historyOf(id);
    expect(latest).toMatchObject({ kind: 'CONFIRM_OFF', detail: { categoryFrom: 'General', categoryTo: 'Reminders & deadlines', confirmationsKept: 2 } });
  });

  it('names in the history the category the notice was really in — the one a delete moved it to while the form was open', async () => {
    const id = await postAs('hana', { categoryId: CAT.meetings });
    const version = await versionOf(id);
    expect((await as.pat.call('DELETE', `/api/staff-notice-categories/${CAT.meetings}?moveTo=${CAT.holidays}`)).status).toBe(200);
    const r = await as.hana.call('PATCH', `/api/staff-notices/${id}`, { ...BASE, keepAttachmentIds: [], categoryId: CAT.policy, version });
    expect(r.status, JSON.stringify(r.body)).toBe(204);
    const [latest] = await historyOf(id);
    expect(latest).toMatchObject({ kind: 'EDITED', detail: { categoryFrom: 'Holidays & closures', categoryTo: 'Policy & procedure' } });
  });

  it('writes no category in the history of an edit that kept the category', async () => {
    const id = await postAs('hana', { categoryId: CAT.events });
    expect((await edit('pat', id, { title: 'Fire drill moved to Monday', categoryId: CAT.events })).status).toBe(204);
    const [latest] = await historyOf(id);
    expect(latest).toMatchObject({ kind: 'EDITED', detail: null });
  });
});

describe('Notice categories — Events, built in for school events', () => {
  it('refuses to delete Events with notices in it — even renamed, even with a category to move them to — and nothing changes (AC-NB-59)', async () => {
    const { all } = await fourIn();
    const before = await untouched(all);
    expect((await as.hana.call('PATCH', `/api/staff-notice-categories/${CAT.events}`, { name: 'School events' })).status).toBe(200);
    const refused = { status: 409, body: { message: '“School events” is built in for school events — it can’t be deleted.' } };
    expect(await as.hana.call('DELETE', `/api/staff-notice-categories/${CAT.events}?moveTo=${CAT.general}`)).toMatchObject(refused);
    expect(await as.admin.call('DELETE', `/api/staff-notice-categories/${CAT.events}`)).toMatchObject(refused);
    expect(await categoryRow(CAT.events)).toMatchObject({ name: 'School events', builtIn: 'EVENTS' });
    expect((await db.select().from(staffNotices)).every(n => n.categoryId === CAT.events)).toBe(true);
    expect(await untouched(all)).toEqual(before);
  });

  it('still takes an ordinary notice in Events — posted, as a draft, or moved there by an edit — after it’s renamed and given another icon (AC-NB-59)', async () => {
    expect((await as.pat.call('PATCH', `/api/staff-notice-categories/${CAT.events}`, { name: 'School events', icon: 'faMusic', newNoticesAskConfirm: true })).status).toBe(200);
    const posted = await postAs('pat', { title: 'Costumes due Friday', categoryId: CAT.events });
    const draft = await postAs('hana', { title: 'Sports day helpers', categoryId: CAT.events }, 'draft');
    const moved = await postAs('pat', { title: 'Concert seating' });
    expect((await edit('pat', moved, { title: 'Concert seating', categoryId: CAT.events })).status).toBe(204);
    for (const id of [posted, draft, moved]) expect((await loadNotice(id))!.categoryId, id).toBe(CAT.events);
    const now = tag(CAT.events, 'School events', 'faMusic', '#ec4899');
    expect((await as.anna.call('GET', `/api/staff-notices/${posted}`)).body.category).toEqual(now);
    expect((await boardOf('anna')).filter(i => [posted, moved].includes(i.id)).map(i => i.category)).toEqual([now, now]);
    expect(await categoryRow(CAT.events)).toMatchObject({ builtIn: 'EVENTS', newNoticesAskConfirm: true });
  });
});

describe('Notice categories — who may keep the list', () => {
  it('refuses staff without “Post staff notices” — a Teacher, a Supervisor, a Team Lead — every change to the list, and lets every poster and an admin make them (AC-NB-52)', async () => {
    const writes = (n: number): [string, string, unknown?][] => [
      ['POST', '/api/staff-notice-categories', { ...NEW_CATEGORY, name: `Added ${n}` }],
      ['PATCH', `/api/staff-notice-categories/${CAT.events}`, { name: `Events ${n}` }],
      ['POST', '/api/staff-notice-categories/reorder', { orderedIds: noticeCategoryRows.map(c => c.id) }],
      ['DELETE', `/api/staff-notice-categories/${CAT.reminders}`],
    ];
    for (const who of STAFF) {
      for (const [method, url, body] of writes(0)) expect((await as[who].call(method, url, body)).status, `${who} ${method} ${url}`).toBe(403);
    }
    expect(await namesInOrder()).toEqual(noticeCategoryRows.map(c => c.name));
    for (const [i, who] of POSTERS.entries()) {
      const [add, rename, reorder] = writes(i + 1);
      expect((await as[who].call(...(add as [string, string, unknown]))).status, `${who} add`).toBe(201);
      expect((await as[who].call(...(rename as [string, string, unknown]))).status, `${who} rename`).toBe(200);
      const ids = (await listOf()).categories.map((c: any) => c.id);
      expect((await as[who].call(reorder[0], reorder[1], { orderedIds: ids })).status, `${who} reorder`).toBe(200);
    }
    expect((await as.admin.call('DELETE', `/api/staff-notice-categories/${CAT.reminders}`)).status).toBe(200);
  });
});
