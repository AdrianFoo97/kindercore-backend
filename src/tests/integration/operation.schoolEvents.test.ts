import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import bcrypt from 'bcryptjs';
import { and, asc, eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoles, authRoleViews, departments, notificationMutes, notifications, positions, schoolEventHistory, schoolEvents,
  staffNoticeCategories, staffNoticeSeen, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { resetTables } from './testDb.js';
import { anonymous, signIn, startLiveServer, type Caller, type LiveServer, type Reply } from './liveServer.js';
import { BRANCH, DEPT, NB, NB_PASSWORD, nbRows, nbTeacherRow } from '../fixtures/staffNotices.js';

// School events on the server (school-events.md AC-EV-1 to 26; ADR 0022, 0023), over real HTTP through the real login:
// who may manage them, Planning (nobody told), confirming, changes that tell staff and those that don't, a change of
// audience, a new date (no Postpone — school-events.md §15.1), cancel, delete, two managers at once, "seen", what staff are sent, the person in charge,
// the managers' list and its clash marks, Home's Coming up, reminder claims and the bells' words. The board itself comes later.
// The clock is faked (Date only) and everyone signs in under it, so a day can move forward without ending their session.

const API = '/api/school-events';
const NOW = '2026-12-01T02:00:00Z'; // 10 AM on Tuesday 1 December 2026 in Malaysia
/** An Operations Manager at Branch A (Support) — the second built-in role that manages events. */
const OLI = { userId: 'u-oli', teacherId: 't-oli', email: 'oli@kindertech.test', name: 'Oli Operations', branches: [BRANCH.A], position: 'P-SUP', roles: ['builtin:OPERATIONS_MANAGER'] };
/** A second Principal (no branch), so two planners with staff records can act at once (ADR 0026: the Operations Manager only tracks). */
const PIA = { userId: 'u-pia', teacherId: 't-pia', email: 'pia@kindertech.test', name: 'Pia Principal', branches: [] as string[], position: 'P-MGMT', roles: ['builtin:PRINCIPAL'] };
const PEOPLE = { ...NB, oli: OLI, pia: PIA };
type Who = keyof typeof PEOPLE;
/** Everyone on the staff now (Gina has left; the admin has no staff record) — who an Everyone event reaches. */
const STAFF: Who[] = ['pat', 'hana', 'dir', 'anna', 'sam', 'ben', 'bo', 'lead', 'cus', 'oli', 'pia'];
const AT_A: Who[] = ['pat', 'anna', 'sam', 'bo', 'oli'];
const AT_B: Who[] = ['hana', 'ben', 'bo', 'lead', 'cus'];
const EVERYONE = { everyone: true, branchIds: [] as string[], departmentIds: [] as string[] };
const branch = (...branchIds: string[]) => ({ everyone: false, branchIds, departmentIds: [] as string[] });

interface Form {
  title: string; body: string | null; place: string | null; firstDay: string; lastDay: string; startMinute: number | null; endMinute: number | null;
  audience: { everyone: boolean; branchIds: string[]; departmentIds: string[] }; inChargeTeacherId: string | null;
}
/** Sports day on Saturday 12 December, 9 AM to noon, in the Hall, for everyone. */
const FORM: Form = {
  title: 'Sports day', body: 'Bring hats.', place: 'Hall', firstDay: '2026-12-12', lastDay: '2026-12-12', startMinute: 540, endMinute: 720,
  audience: EVERYONE, inChargeTeacherId: null,
};

let server: LiveServer;
let teacherRows: (typeof teachers.$inferInsert)[] = [];
const signedIn = new Map<Who, Caller>();
const shortOfUser = new Map(Object.entries(PEOPLE).map(([k, p]) => [p.userId, k]));
const shortOfTeacher = new Map(Object.entries(PEOPLE).filter(([, p]) => p.teacherId).map(([k, p]) => [p.teacherId!, k]));

/** Moves the clock; sessions are signed again under the new time when next used. */
function to(iso: string) {
  vi.setSystemTime(new Date(iso));
  signedIn.clear();
}
async function call(who: Who | 'nobody', method: string, path: string, body?: unknown): Promise<Reply> {
  // Each change a second after the last, as in real use — the history lists them newest first by time.
  if (method !== 'GET') vi.setSystemTime(new Date(Date.now() + 1000));
  if (who === 'nobody') return anonymous(server.base).call(method, path, body);
  if (!signedIn.has(who)) signedIn.set(who, await signIn(server.base, PEOPLE[who].email, NB_PASSWORD));
  return signedIn.get(who)!.call(method, path, body);
}
const ok = (r: Reply) => expect(r.status, JSON.stringify(r.body)).toBe(204);
const row = async (id: string) => (await db.select().from(schoolEvents).where(eq(schoolEvents.id, id)))[0];
async function add(over: Partial<Form> = {}, who: Who = 'pat'): Promise<string> {
  const r = await call(who, 'POST', API, { ...FORM, ...over });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.id as string;
}
/** The event as the edit form would send it back. */
async function formOf(id: string): Promise<Form> {
  const e = await row(id);
  return {
    title: e.title, body: e.body, place: e.place, firstDay: e.firstDay, lastDay: e.lastDay, startMinute: e.startMinute, endMinute: e.endMinute,
    audience: { everyone: e.audienceEveryone, branchIds: e.audienceBranchIds ?? [], departmentIds: e.audienceDepartmentIds ?? [] }, inChargeTeacherId: e.inChargeTeacherId,
  };
}
const edit = async (id: string, over: Partial<Form> = {}, who: Who = 'pat', version?: number) =>
  call(who, 'PATCH', `${API}/${id}`, { ...(await formOf(id)), ...over, version: version ?? (await row(id)).version });
const confirm = async (id: string, who: Who = 'pat', version?: number) => call(who, 'POST', `${API}/${id}/confirm`, { version: version ?? (await row(id)).version });
const cancel = (id: string, reason: string | null, who: Who = 'pat') => call(who, 'POST', `${API}/${id}/cancel`, { reason });
const remove = (id: string, who: Who = 'pat') => call(who, 'DELETE', `${API}/${id}`);
const managerView = async (id: string, who: Who = 'pat') => (await call(who, 'GET', `${API}/${id}`)).body;
const staffView = async (who: Who, id: string) => call(who, 'GET', `${API}/${id}`);
/** The board's Upcoming events — the 2 events it pins at the top (BR-NB-97; ADR 0075), in the place Home's Coming up was. */
const comingUp = async (who: Who) => {
  const board = (await call(who, 'GET', '/api/staff-notices')).body;
  return { items: (Array.isArray(board) ? board : []).filter((i: any) => i.type === 'EVENT' && i.pinned) };
};
const history = async (id: string) => (await call('pat', 'GET', `${API}/${id}/history`)).body.events as { kind: string; byName: string | null; detail: any }[];
const list = async (view: 'upcoming' | 'past' = 'upcoming') => (await call('pat', 'GET', `${API}?view=${view}`)).body.events as any[];
/** Added by Pat and confirmed; the bells it sent are cleared, so a test sees only what comes after. */
async function confirmedEvent(over: Partial<Form> = {}): Promise<string> {
  const id = await add(over);
  ok(await confirm(id));
  await db.delete(notifications);
  return id;
}
/** "name: bell title", sorted — every School events bell sent. */
async function bells(): Promise<string[]> {
  const rows = await db.select().from(notifications).where(eq(notifications.kind, 'SCHOOL_EVENT'));
  return rows.map(n => `${shortOfUser.get(n.userId)}: ${n.title}`).sort();
}
const bellsTo = (who: Who[], title: string) => who.map(w => `${w}: ${title}`).sort();
const but = (people: Who[], ...out: Who[]) => people.filter(p => !out.includes(p));
async function seenBy(id: string): Promise<string[]> {
  const rows = await db.select().from(staffNoticeSeen).where(and(eq(staffNoticeSeen.itemKind, 'EVENT'), eq(staffNoticeSeen.itemId, id)));
  return rows.map(s => shortOfTeacher.get(s.teacherId)!).sort();
}
async function seeAll(id: string, who: Who[]) {
  const { version } = await row(id);
  for (const w of who) ok(await call(w, 'POST', `${API}/${id}/seen`, { version }));
}
const sorted = (who: Who[]) => [...who].sort();

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
  await resetTables(schoolEvents, schoolEventHistory, staffNoticeSeen, staffNoticeCategories, notifications, notificationMutes,
    userAuthRoles, users, teachers, positions, departments, authRoleViews, authRoleModules, authRoles);
  const rows = await nbRows();
  teacherRows = [...rows.teachers, nbTeacherRow({ ...OLI, teacherId: OLI.teacherId }), nbTeacherRow({ ...PIA, teacherId: PIA.teacherId })];
  await db.insert(departments).values(rows.departments);
  await db.insert(positions).values(rows.positions);
  await db.insert(teachers).values(teacherRows);
  await db.insert(users).values([...rows.users, {
    id: OLI.userId, email: OLI.email, name: OLI.name, passwordHash: await bcrypt.hash(NB_PASSWORD, 4), role: 'USER', activated: true,
    teacherId: OLI.teacherId, createdAt: new Date(NOW), updatedAt: new Date(NOW),
  }, {
    id: PIA.userId, email: PIA.email, name: PIA.name, passwordHash: await bcrypt.hash(NB_PASSWORD, 4), role: 'USER', activated: true,
    teacherId: PIA.teacherId, createdAt: new Date(NOW), updatedAt: new Date(NOW),
  }]);
  await db.insert(userAuthRoles).values([...rows.userAuthRoles, { id: 'uar-oli', userId: OLI.userId, authRoleId: 'builtin:OPERATIONS_MANAGER', createdAt: new Date(NOW) },
    { id: 'uar-pia', userId: PIA.userId, authRoleId: 'builtin:PRINCIPAL', createdAt: new Date(NOW) }]);
  await db.insert(authRoles).values(rows.authRoles);
  await db.insert(authRoleModules).values(rows.authRoleModules);
  await db.insert(authRoleViews).values(rows.authRoleViews);
  server = await startLiveServer();
}, 120_000);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  to(NOW);
  await resetTables(schoolEvents, schoolEventHistory, staffNoticeSeen, notifications, notificationMutes, teachers);
  await db.insert(teachers).values(teacherRows);
});
afterEach(() => { vi.useRealTimers(); });
afterAll(async () => {
  vi.useRealTimers();
  await server?.close();
  await pool.end();
});

describe('School events — who may manage them', () => {
  it('lets the Principal and an admin plan events, the Operations Manager and a Supervisor only track them — and refuses a Teacher, an HR Manager and a Team Lead every manager route (AC-EV-1, AC-EV-46, AC-EV-48)', async () => {
    const id = await add();
    const shown = await add({ title: 'Concert' });
    ok(await confirm(shown));
    const planRoutes: [string, string, unknown?][] = [
      ['GET', `${API}/check?firstDay=2026-12-12&lastDay=2026-12-12&everyone=true`], ['GET', `${API}/staff`], ['GET', `${API}?view=year&year=2026`],
      ['GET', `${API}/copy-plan?year=2026`], ['POST', `${API}/copy-plan`, { year: 2026, ids: [shown] }],
      ['POST', API, FORM], ['PATCH', `${API}/${id}`, { ...FORM, version: 1 }], ['DELETE', `${API}/${id}`],
      ['POST', `${API}/${id}/confirm`, { version: 1 }], ['POST', `${API}/${shown}/cancel`, { reason: 'x' }],
    ];
    const trackRoutes: [string, string, unknown?][] = [
      ['GET', API], ['GET', `${API}?view=past`], ['GET', `${API}/${shown}/history`], ['PUT', `${API}/${shown}/notes`, { notes: 'x', notesUpdatedAt: null }],
    ];
    const wrong: string[] = [];
    const expectStatus = async (who: Who | 'nobody', routes: [string, string, unknown?][], status: number) => {
      for (const [m, p, b] of routes) { const r = await call(who, m, p, b); if (r.status !== status) wrong.push(`${who} ${m} ${p} → ${r.status}, not ${status}`); }
    };
    for (const who of ['anna', 'hana', 'lead'] as const) await expectStatus(who, [...planRoutes, ...trackRoutes], 403);
    for (const who of ['sam', 'oli'] as const) await expectStatus(who, planRoutes, 403);
    await expectStatus('nobody', [...planRoutes, ...trackRoutes, ['GET', `${API}/${id}`], ['POST', `${API}/${id}/seen`, { version: 1 }]], 401);
    expect(wrong).toEqual([]);
    expect(await row(id)).toMatchObject({ status: 'PLANNING', version: 1 });
    expect(await row(shown)).toMatchObject({ status: 'CONFIRMED', notes: null });
    expect((await db.select().from(schoolEvents)).length).toBe(2);

    // Trackers: the list, the history and the notes of a Confirmed event (BR-EV-51).
    for (const who of ['sam', 'oli'] as const) {
      expect((await call(who, 'GET', API)).status, who).toBe(200);
      expect((await call(who, 'GET', `${API}/${shown}/history`)).status, who).toBe(200);
    }
    for (const who of ['pat', 'pia', 'admin'] as const) {
      expect((await call(who, 'GET', API)).status, who).toBe(200);
      expect((await call(who, 'GET', `${API}/staff`)).status, who).toBe(200);
      const mine = await add({ title: `Planned by ${who}` }, who);
      ok(await edit(mine, { place: 'Field' }, who));
      ok(await confirm(mine, who));
      ok(await cancel(mine, 'Rained off', who));
      expect((await call(who, 'GET', `${API}/${mine}/history`)).body.events.map((e: any) => e.kind)).toEqual(['CANCELLED', 'CONFIRMED', 'EDITED', 'ADDED']);
      ok(await remove(await add({ title: `Dropped by ${who}` }, who), who));
    }
  }, 60_000); // ~50 requests over HTTP — more than the 5-second default on a busy machine

  it('offers as person in charge only current staff, by name and position, in name order — and refuses anyone who can’t manage events', async () => {
    const r = await call('pat', 'GET', `${API}/staff`);
    expect(Object.keys(r.body)).toEqual(['staff']);
    expect(r.body.staff.map((p: any) => p.name)).toEqual(STAFF.map(w => PEOPLE[w].name).sort((a, b) => a.localeCompare(b)));
    for (const p of r.body.staff) expect(Object.keys(p).sort()).toEqual(['id', 'name', 'positionName']);
    expect(r.body.staff.find((p: any) => p.id === 't-anna')).toEqual({ id: 't-anna', name: 'Anna Academic', positionName: 'Teacher' });
    for (const who of ['anna', 'sam', 'oli'] as const) expect((await call(who, 'GET', `${API}/staff`)).status, who).toBe(403);
  });
});

describe('School events — planning', () => {
  it('keeps a new event in Planning, seen only by managers — no staff member can open it, it isn’t on Home, and nobody is told when it’s added or its dates change (AC-EV-3)', async () => {
    const id = await add();
    expect((await list()).map(e => [e.id, e.status])).toEqual([[id, 'PLANNING']]);
    for (const who of ['anna', 'ben', 'bo'] as const) {
      expect((await staffView(who, id)).status, who).toBe(404);
      expect((await call(who, 'POST', `${API}/${id}/seen`, { version: 1 })).status, who).toBe(404);
      expect((await comingUp(who)).items, who).toEqual([]);
    }
    ok(await edit(id, { firstDay: '2026-12-15', lastDay: '2026-12-15' }));
    expect(await bells()).toEqual([]);
    expect(await seenBy(id)).toEqual([]);
    const [edited, added] = await history(id);
    expect([edited.kind, added.kind]).toEqual(['EDITED', 'ADDED']);
    expect(edited.detail).toEqual({ dates: { from: ['2026-12-12', '2026-12-12'], to: ['2026-12-15', '2026-12-15'] } });
  });

  it('refuses an event dated before today, with no name, with a field left out, or with someone not on the staff in charge — saving nothing', async () => {
    expect(await call('pat', 'POST', API, { ...FORM, firstDay: '2026-11-30', lastDay: '2026-11-30' })).toMatchObject({ status: 400, body: { message: 'The date can’t be before today.' } });
    expect(await call('pat', 'POST', API, { ...FORM, title: '   ' })).toMatchObject({ status: 400, body: { message: 'Add a name.' } });
    const { body: _left, ...noBody } = FORM;
    expect((await call('pat', 'POST', API, noBody)).status).toBe(400);
    for (const inChargeTeacherId of ['t-gone', 't-nobody']) {
      expect(await call('pat', 'POST', API, { ...FORM, inChargeTeacherId }), inChargeTeacherId)
        .toMatchObject({ status: 400, body: { message: 'Choose a current staff member as the person in charge.' } });
    }
    expect(await db.select().from(schoolEvents)).toEqual([]);
    // An edit is a full replace: one with a field left out is refused, never quietly cleared.
    const id = await add();
    const { place: _p, ...noPlace } = await formOf(id);
    expect((await call('pat', 'PATCH', `${API}/${id}`, { ...noPlace, version: 1 })).status).toBe(400);
    expect(await row(id)).toMatchObject({ place: 'Hall', version: 1 });
  });
});

describe('School events — confirming', () => {
  it('tells only the 2 staff in “Academic at Branch A” with the School event bell; they can open it in Events and see it on Home, and nobody else can (AC-EV-5)', async () => {
    const id = await add({ audience: { everyone: false, branchIds: [BRANCH.A], departmentIds: [DEPT.ACADEMIC] } });
    expect(await managerView(id)).toMatchObject({ status: 'PLANNING', audienceCount: 2, canConfirm: true });
    ok(await confirm(id));
    expect(await bells()).toEqual(bellsTo(['anna', 'bo'], 'School event: Sports day, Sat 12 Dec, 9:00 AM'));
    const [toAnna] = await db.select().from(notifications).where(eq(notifications.userId, NB.anna.userId));
    expect(toAnna).toMatchObject({ kind: 'SCHOOL_EVENT', body: null, link: `/teachers/t-anna/notices/events/${id}` });
    const r = await staffView('anna', id);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ status: 'CONFIRMED', phase: 'UPCOMING', seen: false, firstDay: '2026-12-12', category: { id: 'EVENTS', name: 'Events', icon: 'faStar', color: '#ec4899' } });
    for (const who of ['ben', 'cus', 'hana', 'lead'] as const) expect((await staffView(who, id)).status, who).toBe(404);
    // A Supervisor outside the audience tracks events, so opens it as a manager — but not as staff.
    expect((await call('sam', 'GET', `${API}/${id}?view=staff`)).status).toBe(404);
    expect((await comingUp('anna')).items.map((i: any) => i.id)).toEqual([id]);
    expect((await comingUp('ben')).items).toEqual([]);
    expect((await history(id))[0]).toMatchObject({ kind: 'CONFIRMED', byName: (await row(id)).updatedByName, detail: { told: 2 } });
  });

  it('refuses to confirm a Planning event whose day has passed, and confirms it once moved to today (AC-EV-6)', async () => {
    const id = await add({ firstDay: '2026-12-01', lastDay: '2026-12-01' });
    to('2026-12-02T02:00:00Z');
    expect(await confirm(id)).toMatchObject({ status: 400, body: { message: 'The date has passed. Change it to confirm.' } });
    expect((await row(id)).status).toBe('PLANNING');
    ok(await edit(id, { firstDay: '2026-12-02', lastDay: '2026-12-02' }));
    ok(await confirm(id));
    expect((await row(id)).status).toBe('CONFIRMED');
  });

  it('marks it seen for the manager in its audience who confirms or moves it, with no bell for them — everyone else has it unread (AC-EV-26)', async () => {
    const id = await add({}, 'pia');
    ok(await confirm(id, 'pia'));
    expect(await bells()).toEqual(bellsTo(but(STAFF, 'pia'), 'School event: Sports day, Sat 12 Dec, 9:00 AM'));
    expect(await seenBy(id)).toEqual(['pia']);
    expect((await staffView('anna', id)).body.seen).toBe(false);
    await seeAll(id, ['anna']);
    await db.delete(notifications);
    ok(await edit(id, { firstDay: '2026-12-13', lastDay: '2026-12-13' }, 'pia'));
    expect(await bells()).toEqual(bellsTo(but(STAFF, 'pia'), 'Changed: Sports day, now Sun 13 Dec, 9:00 AM'));
    expect(await seenBy(id)).toEqual(['pia']);
  });

  it('sends no bell to someone who switched School events off, but they can still open it, unread, and see it on Home (AC-EV-21)', async () => {
    await db.insert(notificationMutes).values({ id: 'mute-anna', userId: NB.anna.userId, kind: 'SCHOOL_EVENT', createdAt: new Date(NOW) });
    const id = await add();
    ok(await confirm(id));
    expect(await bells()).toEqual(bellsTo(but(STAFF, 'pat', 'anna'), 'School event: Sports day, Sat 12 Dec, 9:00 AM'));
    expect((await staffView('anna', id)).body).toMatchObject({ status: 'CONFIRMED', seen: false });
    expect((await comingUp('anna')).items.map((i: any) => i.id)).toEqual([id]);
  });
});

describe('School events — changing a confirmed event', () => {
  it('tells everyone of a new date or place with a Changed bell, makes it unread again and shows what it was (AC-EV-8)', async () => {
    const id = await confirmedEvent();
    await seeAll(id, STAFF);
    ok(await edit(id, { firstDay: '2026-12-13', lastDay: '2026-12-13' }));
    expect(await bells()).toEqual(bellsTo(but(STAFF, 'pat'), 'Changed: Sports day, now Sun 13 Dec, 9:00 AM'));
    expect(await seenBy(id)).toEqual(['pat']);
    const was12 = { firstDay: '2026-12-12', lastDay: '2026-12-12', startMinute: 540, endMinute: 720, place: 'Hall' };
    expect((await staffView('anna', id)).body).toMatchObject({ firstDay: '2026-12-13', seen: false, changedFrom: was12 });
    expect((await history(id))[0]).toMatchObject({ kind: 'CHANGED', detail: { dates: { from: ['2026-12-12', '2026-12-12'], to: ['2026-12-13', '2026-12-13'] } } });

    // Only the place: the same.
    await seeAll(id, STAFF);
    await db.delete(notifications);
    ok(await edit(id, { place: 'Field' }));
    expect(await bells()).toEqual(bellsTo(but(STAFF, 'pat'), 'Changed: Sports day, now Sun 13 Dec, 9:00 AM'));
    expect(await seenBy(id)).toEqual(['pat']);
    expect((await staffView('anna', id)).body).toMatchObject({ place: 'Field', seen: false, changedFrom: { ...was12, firstDay: '2026-12-13', lastDay: '2026-12-13' } });
  });

  it('shows a wording fix to everyone at once with no bell, no Changed mark and no unread (AC-EV-9)', async () => {
    const id = await confirmedEvent();
    await seeAll(id, STAFF);
    ok(await edit(id, { title: 'Sports Day', body: 'Bring hats and water.' }));
    expect(await bells()).toEqual([]);
    expect(await seenBy(id)).toEqual(sorted(STAFF));
    expect((await staffView('anna', id)).body).toMatchObject({ title: 'Sports Day', body: 'Bring hats and water.', changedFrom: null, seen: true });
    expect((await history(id))[0]).toMatchObject({ kind: 'EDITED', detail: { wording: ['title', 'text'] } });
  });

  it('gives staff added to the audience the confirmation bell and the event unread; staff taken out stop seeing it and aren’t told (AC-EV-10)', async () => {
    const id = await confirmedEvent({ audience: branch(BRANCH.A) });
    ok(await edit(id, { audience: branch(BRANCH.A, BRANCH.B) }));
    expect(await bells()).toEqual(bellsTo(but(AT_B, 'bo'), 'School event: Sports day, Sat 12 Dec, 9:00 AM'));
    expect((await staffView('ben', id)).body).toMatchObject({ status: 'CONFIRMED', seen: false });
    await db.delete(notifications);
    ok(await edit(id, { audience: branch(BRANCH.B) }));
    expect(await bells()).toEqual([]);
    // Pat plans and Oli and Sam track events, so they still open it as managers; Anna (Branch A only) can't, nor Sam as staff.
    expect((await staffView('anna', id)).status).toBe(404);
    expect((await call('sam', 'GET', `${API}/${id}?view=staff`)).status).toBe(404);
    expect((await staffView('bo', id)).status).toBe(200);
  });

  it('in one save that adds a branch and moves the date, tells the newcomers it’s on and everyone else it changed — nobody gets both', async () => {
    const id = await confirmedEvent({ audience: branch(BRANCH.A) });
    ok(await edit(id, { audience: branch(BRANCH.A, BRANCH.B), firstDay: '2026-12-13', lastDay: '2026-12-13' }));
    expect(await bells()).toEqual([
      ...bellsTo(but(AT_B, 'bo'), 'School event: Sports day, Sun 13 Dec, 9:00 AM'),
      ...bellsTo(but(AT_A, 'pat'), 'Changed: Sports day, now Sun 13 Dec, 9:00 AM'),
    ].sort());
  });

  it('shows the event, unread and with no bell, to someone who joins its branch — and takes it away, untold, from someone who moves out (AC-EV-7)', async () => {
    const id = await confirmedEvent({ audience: branch(BRANCH.A) });
    expect((await staffView('ben', id)).status).toBe(404);
    await db.update(teachers).set({ branchIds: [BRANCH.A, BRANCH.B] }).where(eq(teachers.id, NB.ben.teacherId));
    expect((await staffView('ben', id)).body).toMatchObject({ status: 'CONFIRMED', seen: false });
    await db.update(teachers).set({ branchIds: [BRANCH.B] }).where(eq(teachers.id, NB.anna.teacherId));
    expect((await staffView('anna', id)).status).toBe(404);
    expect((await comingUp('anna')).items).toEqual([]);
    expect(await bells()).toEqual([]);
  });

  it('writes nothing for a save that changes nothing — branches in another order, ids left over under Everyone, or the same form again', async () => {
    const id = await confirmedEvent({ audience: branch(BRANCH.A, BRANCH.B) });
    const everyone = await confirmedEvent({ title: 'Concert' });
    const before = [await row(id), await row(everyone)].map(e => e.version);
    const lines = [(await history(id)).length, (await history(everyone)).length];
    ok(await edit(id, { audience: branch(BRANCH.B, BRANCH.A) }));
    ok(await edit(id));
    ok(await edit(everyone, { audience: { everyone: true, branchIds: [BRANCH.A], departmentIds: [DEPT.ACADEMIC] } }));
    expect([await row(id), await row(everyone)].map(e => e.version)).toEqual(before);
    expect([(await history(id)).length, (await history(everyone)).length]).toEqual(lines);
    expect(await bells()).toEqual([]);
  });
});

describe('School events — a new date, and cancel', () => {
  it('keeps a Confirmed event moved by haze to a best-guess 9 January Confirmed — a Changed bell, “Was 12 December”, unread again — and tells staff again the same way when it moves to 16 January (AC-EV-41)', async () => {
    const id = await confirmedEvent();
    await seeAll(id, but(STAFF, 'pat'));
    ok(await edit(id, { firstDay: '2027-01-09', lastDay: '2027-01-09' }));
    expect(await row(id)).toMatchObject({ status: 'CONFIRMED', firstDay: '2027-01-09', reason: null });
    expect(await bells()).toEqual(bellsTo(but(STAFF, 'pat'), 'Changed: Sports day, now Sat 9 Jan, 9:00 AM'));
    expect(await seenBy(id)).toEqual(['pat']);
    expect((await staffView('anna', id)).body).toMatchObject({
      status: 'CONFIRMED', phase: 'UPCOMING', firstDay: '2027-01-09', seen: false, reason: null,
      changedFrom: { firstDay: '2026-12-12', lastDay: '2026-12-12', startMinute: 540, endMinute: 720, place: 'Hall' },
    });
    expect((await comingUp('anna')).items).toEqual([expect.objectContaining({ id, firstDay: '2027-01-09', changed: true })]);
    expect(await managerView(id)).toMatchObject({ status: 'CONFIRMED', canEdit: true, canCancel: true, canConfirm: false, canDelete: false });
    expect((await history(id))[0]).toMatchObject({ kind: 'CHANGED' });

    await seeAll(id, but(STAFF, 'pat'));
    await db.delete(notifications);
    ok(await edit(id, { firstDay: '2027-01-16', lastDay: '2027-01-16' }));
    expect(await bells()).toEqual(bellsTo(but(STAFF, 'pat'), 'Changed: Sports day, now Sat 16 Jan, 9:00 AM'));
    expect((await staffView('anna', id)).body).toMatchObject({ status: 'CONFIRMED', firstDay: '2027-01-16', seen: false, changedFrom: { firstDay: '2027-01-09' } });
    expect((await history(id)).map(h => h.kind)).toEqual(['CHANGED', 'CHANGED', 'CONFIRMED', 'ADDED']);
  }, 60_000);

  it('cancels instead with “Haze: new date to come” — a Cancelled bell — and a new event for the new date starts in Planning, unseen by staff (AC-EV-41)', async () => {
    const id = await confirmedEvent();
    ok(await cancel(id, 'Haze: new date to come'));
    expect(await bells()).toEqual(bellsTo(but(STAFF, 'pat'), 'Cancelled: Sports day'));
    expect((await staffView('anna', id)).body).toMatchObject({ status: 'CANCELLED', reason: 'Haze: new date to come' });
    await db.delete(notifications);
    const again = await add({ title: 'Sports day', firstDay: '2027-01-16', lastDay: '2027-01-16' });
    expect(await row(again)).toMatchObject({ status: 'PLANNING' });
    expect((await staffView('anna', again)).status).toBe(404);
    expect(await bells()).toEqual([]);
  });

  it('answers 404 to a Postpone or a Share sent straight to the server — those are gone — and changes nothing (AC-EV-32)', async () => {
    const id = await confirmedEvent();
    const plan = await add({ title: 'Concert' });
    const before = [await row(id), await row(plan)];
    expect((await call('pat', 'POST', `${API}/${id}/postpone`, { reason: 'Haze' })).status).toBe(404);
    expect((await call('pat', 'POST', `${API}/share`, { items: [{ id: plan, version: 1 }] })).status).toBe(404);
    expect((await call('pat', 'GET', `${API}/share-check?ids=${plan}`)).status).toBe(404);
    expect([await row(id), await row(plan)]).toEqual(before);
    expect(await bells()).toEqual([]);
    const view = await managerView(id);
    expect(view).not.toHaveProperty('canPostpone');
    expect(view).not.toHaveProperty('canShare');
  });

  it('cancels only with a reason: a Cancelled bell, the reason shown, off Home — and then no change, confirm or delete is taken (AC-EV-13)', async () => {
    const id = await confirmedEvent();
    for (const reason of [null, '   ']) expect(await cancel(id, reason), String(reason)).toMatchObject({ status: 400, body: { message: 'Add a reason.' } });
    expect((await row(id)).status).toBe('CONFIRMED');
    expect(await bells()).toEqual([]);
    ok(await cancel(id, 'Venue flooded'));
    expect(await bells()).toEqual(bellsTo(but(STAFF, 'pat'), 'Cancelled: Sports day'));
    expect((await staffView('anna', id)).body).toMatchObject({ status: 'CANCELLED', phase: 'CANCELLED', reason: 'Venue flooded', seen: false });
    expect((await comingUp('anna')).items).toEqual([]);
    expect(await managerView(id)).toMatchObject({ canEdit: false, canConfirm: false, canCancel: false, canDelete: false });
    const refused = { status: 400, body: { message: 'This event was cancelled.' } };
    expect(await edit(id, { place: 'Gym' })).toMatchObject(refused);
    expect(await confirm(id)).toMatchObject(refused);
    expect(await cancel(id, 'Again')).toMatchObject(refused);
    expect(await remove(id)).toMatchObject({ status: 409, body: { message: 'This event was cancelled.' } });
    expect(await row(id)).toMatchObject({ status: 'CANCELLED', place: 'Hall', reason: 'Venue flooded' });
    expect((await bells()).length).toBe(STAFF.length - 1);
  });

  it('keeps an event cancelled on 1 December, due 10 to 12 December, current until the 12th ends, then past — and one cancelled while it’s on, until its last day (AC-EV-14)', async () => {
    const id = await confirmedEvent({ firstDay: '2026-12-10', lastDay: '2026-12-12' });
    ok(await cancel(id, 'Haze'));
    expect((await row(id)).boardUntil).toBe('2026-12-12');
    to('2026-12-12T15:59:00Z'); // 11:59 PM on 12 December in Malaysia
    expect((await staffView('anna', id)).body).toMatchObject({ status: 'CANCELLED', phase: 'CANCELLED' });
    to('2026-12-12T16:00:00Z'); // midnight — 13 December
    expect((await staffView('anna', id)).body).toMatchObject({ status: 'CANCELLED', phase: 'PAST' });

    to(NOW);
    const fair = await confirmedEvent({ title: 'Book fair', firstDay: '2026-12-01', lastDay: '2026-12-03' });
    to('2026-12-02T02:00:00Z'); // on its second day
    ok(await cancel(fair, 'No hall'));
    expect((await row(fair)).boardUntil).toBe('2026-12-03');
    expect((await staffView('anna', fair)).body.phase).toBe('CANCELLED');
    to('2026-12-03T16:00:00Z'); // midnight — 4 December
    expect((await staffView('anna', fair)).body.phase).toBe('PAST');
  });

  it('deletes only a Planning event, telling nobody — and refuses the rest with “Cancel it instead.”, “This event was cancelled.” or “This event has ended.” (AC-EV-15, AC-EV-16)', async () => {
    const planning = await add();
    ok(await remove(planning));
    expect(await row(planning)).toBeUndefined();
    expect(await db.select().from(schoolEventHistory).where(eq(schoolEventHistory.eventId, planning))).toEqual([]);
    expect(await bells()).toEqual([]);

    const confirmed = await confirmedEvent({ title: 'Concert' });
    expect(await remove(confirmed)).toMatchObject({ status: 409, body: { message: 'Cancel it instead.' } });
    const moved = await confirmedEvent({ title: 'Fair' });
    ok(await edit(moved, { firstDay: '2027-01-09', lastDay: '2027-01-09' }));
    expect(await remove(moved)).toMatchObject({ status: 409, body: { message: 'Cancel it instead.' } });
    const cancelled = await confirmedEvent({ title: 'Trip' });
    ok(await cancel(cancelled, 'Bus broke down'));
    expect(await remove(cancelled)).toMatchObject({ status: 409, body: { message: 'This event was cancelled.' } });
    const past = await confirmedEvent({ title: 'Open day', firstDay: '2026-12-01', lastDay: '2026-12-01' });
    to('2026-12-02T02:00:00Z');
    expect(await remove(past)).toMatchObject({ status: 409, body: { message: 'This event has ended.' } });
    expect(await edit(past, { place: 'Gym' })).toMatchObject({ status: 400, body: { message: 'This event has ended.' } });
    expect((await remove('no-such-event')).status).toBe(404);
    for (const id of [confirmed, moved, cancelled, past]) expect(await row(id), id).toBeDefined();
  });
});

describe('School events — two managers at once', () => {
  it('refuses a save or a confirm from an older copy with 409 — the event as it is now and who changed it — and writes nothing', async () => {
    const id = await add();
    const { version } = await row(id);
    ok(await edit(id, { title: 'Sports day (indoor)' }, 'pia'));
    const now = await row(id);
    const r = await edit(id, { place: 'Gym' }, 'pat', version);
    expect(r.status).toBe(409);
    expect(Object.keys(r.body).sort()).toEqual(['event', 'message', 'updatedAt', 'updatedByName']);
    expect(r.body).toMatchObject({
      message: 'Someone else changed this event while you were editing.', updatedByName: now.updatedByName,
      updatedAt: now.updatedAt.toISOString(), event: { id, title: 'Sports day (indoor)', place: 'Hall', version: version + 1 },
    });
    expect(now.updatedByName).toBeTruthy();
    expect(await confirm(id, 'pat', version)).toMatchObject({ status: 409, body: { event: { id, status: 'PLANNING' } } });
    expect(await row(id)).toMatchObject({ place: 'Hall', status: 'PLANNING', version: version + 1 });
    expect(await bells()).toEqual([]);
  });

  it('answers 409 with the event as it is now — not 400 — to a Confirm from an older copy when another manager has already confirmed it, and tells nobody twice', async () => {
    const id = await add();
    const { version } = await row(id);
    ok(await confirm(id, 'pia'));
    const sentBefore = await bells();
    const r = await confirm(id, 'pat', version);
    expect(r.status, JSON.stringify(r.body)).toBe(409);
    expect(r.body).toMatchObject({
      message: 'Someone else changed this event while you were editing.', updatedByName: PIA.name,
      event: { id, status: 'CONFIRMED', version: version + 1 },
    });
    expect(await row(id)).toMatchObject({ status: 'CONFIRMED', version: version + 1 });
    expect((await history(id)).filter(h => h.kind === 'CONFIRMED')).toHaveLength(1);
    expect(await bells()).toEqual(sentBefore);
  });

  it('answers 409 with the event as it is now — not 400 — to a save from an older copy when another manager has cancelled it, and changes nothing', async () => {
    const id = await confirmedEvent();
    const { version } = await row(id);
    ok(await cancel(id, 'Hall booked', 'pia'));
    const r = await edit(id, { place: 'Gym' }, 'pat', version);
    expect(r.status, JSON.stringify(r.body)).toBe(409);
    expect(r.body).toMatchObject({
      message: 'Someone else changed this event while you were editing.', updatedByName: PIA.name,
      event: { id, status: 'CANCELLED', place: 'Hall', version: version + 1 },
    });
    expect(await row(id)).toMatchObject({ status: 'CANCELLED', place: 'Hall', reason: 'Hall booked', version: version + 1 });
    expect((await history(id)).map(h => h.kind)).not.toContain('CHANGED');
  });

  it('answers 404 to anything done to an event someone deleted', async () => {
    const id = await add();
    ok(await remove(id, 'pia'));
    const gone = { status: 404, body: { message: 'This event isn’t available.' } };
    expect(await call('pat', 'PATCH', `${API}/${id}`, { ...FORM, version: 1 })).toMatchObject(gone);
    expect(await call('pat', 'POST', `${API}/${id}/confirm`, { version: 1 })).toMatchObject(gone);
    expect(await cancel(id, 'x')).toMatchObject(gone);
    expect(await remove(id)).toMatchObject(gone);
    expect(await call('pat', 'GET', `${API}/${id}/history`)).toMatchObject(gone);
    expect(await call('pat', 'GET', `${API}/${id}`)).toMatchObject(gone);
  });

  it('confirms only once when two managers press Confirm at the same moment — one history line, one bell each', async () => {
    for (let round = 0; round < 4; round++) {
      await resetTables(schoolEvents, schoolEventHistory, staffNoticeSeen, notifications);
      const id = await add();
      const [a, b] = await Promise.all([confirm(id, 'pat', 1), confirm(id, 'pia', 1)]);
      expect([a.status, b.status].sort(), `round ${round}`).toEqual([204, 409]);
      expect((await history(id)).filter(h => h.kind === 'CONFIRMED')).toHaveLength(1);
      const sent = await bells();
      expect(new Set(sent).size, `round ${round}`).toBe(sent.length);
      expect(sent).toHaveLength(STAFF.length - 1);
    }
  }, 60_000);

  it('ends Cancelled when one manager moves the date and another cancels at the same moment — the move either lands first or is refused, never a server error', async () => {
    for (let round = 0; round < 5; round++) {
      await resetTables(schoolEvents, schoolEventHistory, staffNoticeSeen, notifications);
      const id = await confirmedEvent();
      const body = { ...(await formOf(id)), firstDay: '2027-01-09', lastDay: '2027-01-09', version: (await row(id)).version };
      const [m, c] = await Promise.all([call('pat', 'PATCH', `${API}/${id}`, body), cancel(id, 'Hall booked', 'admin')]);
      expect(c.status, `round ${round}: ${JSON.stringify(c.body)}`).toBe(204);
      expect([204, 409], `round ${round}: ${JSON.stringify(m.body)}`).toContain(m.status);
      expect(await row(id)).toMatchObject({ status: 'CANCELLED', reason: 'Hall booked' });
      const kinds = (await history(id)).map(h => h.kind);
      // Sent at the same moment, the two lines may share a time — counted, not ordered.
      expect(kinds.filter(k => k === 'CANCELLED')).toHaveLength(1);
      expect(kinds.filter(k => k === 'CHANGED')).toHaveLength(m.status === 204 ? 1 : 0);
      // Nobody gets two Cancelled bells.
      const cancelledBells = (await bells()).filter(b => b.endsWith('Cancelled: Sports day'));
      expect(new Set(cancelledBells).size).toBe(cancelledBells.length);
    }
  }, 60_000);
});

describe('School events — “seen”', () => {
  it('records seen once, for the version on screen only — an older version is refused with EVENT_CHANGED and records nothing', async () => {
    const id = await confirmedEvent();
    const { version } = await row(id);
    ok(await call('anna', 'POST', `${API}/${id}/seen`, { version }));
    ok(await call('anna', 'POST', `${API}/${id}/seen`, { version }));
    expect(await seenBy(id)).toEqual(['anna', 'pat']);
    expect((await staffView('anna', id)).body.seen).toBe(true);
    expect(await call('ben', 'POST', `${API}/${id}/seen`, { version: version - 1 }))
      .toMatchObject({ status: 409, body: { code: 'EVENT_CHANGED', message: 'This event changed. Reload it.' } });
    expect(await seenBy(id)).toEqual(['anna', 'pat']);
    expect((await call('ben', 'POST', `${API}/${id}/seen`, {})).status).toBe(400);
  });

  it('answers 404 to seen on a Planning event, one the caller isn’t in the audience of, one that doesn’t exist, or from a login with no staff record', async () => {
    const planning = await add({ title: 'Plan' });
    const bOnly = await confirmedEvent({ title: 'Branch B only', audience: branch(BRANCH.B) });
    expect((await call('anna', 'POST', `${API}/${planning}/seen`, { version: 1 })).status).toBe(404);
    expect((await call('anna', 'POST', `${API}/${bOnly}/seen`, { version: (await row(bOnly)).version })).status).toBe(404);
    expect((await call('anna', 'POST', `${API}/no-such-event/seen`, { version: 1 })).status).toBe(404);
    expect((await call('admin', 'POST', `${API}/${bOnly}/seen`, { version: (await row(bOnly)).version })).status).toBe(404);
    expect(await seenBy(planning)).toEqual([]);
    expect(await seenBy(bOnly)).toEqual([]);
  });
});

describe('School events — what staff are sent', () => {
  it('sends a staff member only what they were told — no audience, history or who changed it — and a manager the whole event', async () => {
    const id = await confirmedEvent({ inChargeTeacherId: 't-sam' });
    const asStaff = (await staffView('anna', id)).body;
    // Since §15: the month (null for a dated event), the stage, "Stage n of m" and whether they may move it (BR-EV-34, 42, 41).
    expect(Object.keys(asStaff).sort()).toEqual([
      'body', 'canMoveStage', 'category', 'changedFrom', 'endMinute', 'firstDay', 'id', 'inChargeName', 'lastDay', 'month', 'phase', 'place', 'reason', 'seen',
      'stage', 'stagePosition', 'startMinute', 'status', 'title', 'version',
    ]);
    expect(asStaff).toMatchObject({ inChargeName: 'Sam Support', body: 'Bring hats.', place: 'Hall', reason: null });
    for (const who of ['pat', 'admin'] as const) {
      const full = await managerView(id, who);
      expect(full, who).toMatchObject({ audience: EVERYONE, audienceCount: STAFF.length, inCharge: { id: 't-sam', name: 'Sam Support', left: false } });
      expect(Object.keys(full), who).toEqual(expect.arrayContaining(['audience', 'clashes', 'updatedByName', 'canEdit', 'announced']));
    }
    expect((await staffView('anna', await add({ title: 'Plan' }))).status).toBe(404);
  });

  it('keeps showing the person in charge after they leave, flags it to managers, lets the event be saved with them unchanged — but never newly set (AC-EV-24)', async () => {
    const id = await confirmedEvent({ inChargeTeacherId: 't-sam' });
    await db.update(teachers).set({ resignedAt: new Date('2026-11-20T00:00:00Z') }).where(eq(teachers.id, NB.sam.teacherId));
    expect((await staffView('anna', id)).body.inChargeName).toBe('Sam Support');
    expect((await managerView(id)).inCharge).toEqual({ id: 't-sam', name: 'Sam Support', left: true });
    ok(await edit(id, { title: 'Sports day 2026' }));
    expect((await call('pat', 'GET', `${API}/staff`)).body.staff.map((p: any) => p.id)).not.toContain('t-sam');
    const plan = await add({ title: 'Plan' });
    const gone = { status: 400, body: { message: 'Choose a current staff member as the person in charge.' } };
    expect(await edit(plan, { inChargeTeacherId: 't-sam' })).toMatchObject(gone);
    expect(await edit(id, { inChargeTeacherId: 't-gone' })).toMatchObject(gone);
    ok(await edit(id, { inChargeTeacherId: 't-anna' }));
    ok(await edit(id, { inChargeTeacherId: null }));
    expect((await row(id)).inChargeTeacherId).toBeNull();
  });
});

describe('School events — the managers’ list', () => {
  it('lists Upcoming soonest first — a moved event under its new date — and Past (ended and cancelled) latest first (BR-EV-31)', async () => {
    await add({ title: 'Planning 15th', firstDay: '2026-12-15', lastDay: '2026-12-15' });
    await confirmedEvent({ title: 'Concert 10th', firstDay: '2026-12-10', lastDay: '2026-12-10' });
    await add({ title: 'Art day 10th', firstDay: '2026-12-10', lastDay: '2026-12-10' });
    ok(await edit(await confirmedEvent({ title: 'Fair moved to 18th', firstDay: '2026-12-05', lastDay: '2026-12-05' }), { firstDay: '2026-12-18', lastDay: '2026-12-18' }));
    await confirmedEvent({ title: 'Open day 1st', firstDay: '2026-12-01', lastDay: '2026-12-01' });
    ok(await cancel(await confirmedEvent({ title: 'Trip 20th', firstDay: '2026-12-20', lastDay: '2026-12-20' }), 'Bus broke down'));
    to('2026-12-02T02:00:00Z');
    expect((await list()).map(e => e.title)).toEqual(['Art day 10th', 'Concert 10th', 'Planning 15th', 'Fair moved to 18th']);
    expect((await list('past')).map(e => [e.title, e.status, e.phase])).toEqual([['Trip 20th', 'CANCELLED', 'CANCELLED'], ['Open day 1st', 'CONFIRMED', 'PAST']]);
    expect((await list())[0]).toMatchObject({ audience: EVERYONE, audienceCount: STAFF.length, announced: null, clashes: expect.any(Array) });
  });

  it('marks a Planning Branch A event and a Confirmed Everyone event that share a day as clashing, both ways — not once the other is cancelled, nor a Branch B one nobody shares, nor stale plans (AC-EV-4)', async () => {
    // Bo works at Branch B only in this test, so nobody works at both branches.
    await db.update(teachers).set({ branchIds: [BRANCH.B] }).where(eq(teachers.id, NB.bo.teacherId));
    to('2026-11-20T02:00:00Z');
    await add({ title: 'Stale plan 1', firstDay: '2026-11-25', lastDay: '2026-11-25' });
    await add({ title: 'Stale plan 2', firstDay: '2026-11-25', lastDay: '2026-11-25' });
    to(NOW);
    await add({ title: 'Planning A', audience: branch(BRANCH.A) });
    const fair = await confirmedEvent({ title: 'Fair', firstDay: '2026-12-11', lastDay: '2026-12-13' });
    await add({ title: 'Branch B only', audience: branch(BRANCH.B) });
    const marks = async () => Object.fromEntries((await list()).map(e => [e.title, e.clashes.map((c: any) => c.title).sort()]));
    expect(await marks()).toEqual({
      'Stale plan 1': [], 'Stale plan 2': [], 'Planning A': ['Fair'], 'Fair': ['Branch B only', 'Planning A'], 'Branch B only': ['Fair'],
    });
    ok(await cancel(fair, 'Rain'));
    expect(await marks()).toEqual({ 'Stale plan 1': [], 'Stale plan 2': [], 'Planning A': [], 'Branch B only': [] });
  });

  it('counts the staff an audience reaches and names the clashes for the form, leaving out the event being edited — and gives the count alone before a date is picked', async () => {
    const fair = await confirmedEvent({ title: 'Fair' });
    const check = async (q: string) => (await call('pia', 'GET', `${API}/check?${q}`));
    expect((await check('firstDay=2026-12-12&lastDay=2026-12-12&everyone=false&branchIds=br-a&departmentIds=ACADEMIC')).body).toEqual({
      audienceCount: 2, clashes: [{ id: fair, title: 'Fair', status: 'CONFIRMED', firstDay: '2026-12-12', lastDay: '2026-12-12' }],
    });
    expect((await check(`firstDay=2026-12-12&lastDay=2026-12-12&everyone=true&excludeId=${fair}`)).body).toEqual({ audienceCount: STAFF.length, clashes: [] });
    expect((await check('firstDay=2026-12-13&everyone=true')).body.clashes).toEqual([]);
    expect(await check('firstDay=12/12/2026&everyone=true')).toMatchObject({ status: 400, body: { message: 'Choose the date.' } });
    expect(await check('firstDay=2026-12-12&lastDay=13-12-2026&everyone=true')).toMatchObject({ status: 400, body: { message: 'Choose the date.' } });
    // No date yet: the staff count straight away, and no clashes (they need days).
    expect((await check('everyone=false&branchIds=br-a&departmentIds=ACADEMIC')).body).toEqual({ audienceCount: 2, clashes: [] });
    expect((await check('everyone=true')).body).toEqual({ audienceCount: STAFF.length, clashes: [] });
  });
});

describe('School events — the board’s Upcoming events (in place of Home’s Coming up)', () => {
  it('pins a staff member’s nearest 2 Confirmed events at the top of the board, soonest first — not Planning or Cancelled ones — and marks one that changed (AC-NB-101, 107; AC-EV-19)', async () => {
    const day = (d: number) => `2026-12-${String(d).padStart(2, '0')}`;
    for (const [title, d, startMinute] of [['3rd 9:00', 3, 540], ['3rd 14:00', 3, 840], ['9th', 9, null], ['20th', 20, null], ['30th', 30, null]] as const) {
      await confirmedEvent({ title, firstDay: day(d), lastDay: day(d), startMinute, endMinute: null });
    }
    await add({ title: 'Planning 2nd', firstDay: day(2), lastDay: day(2) });
    ok(await cancel(await confirmedEvent({ title: 'Cancelled 2nd', firstDay: day(2), lastDay: day(2) }), 'Rain'));
    const card = await comingUp('anna');
    expect(card.items.map((i: any) => i.title)).toEqual(['3rd 9:00', '3rd 14:00']);
    expect(card.items.map((i: any) => i.category.id)).toEqual(['EVENTS', 'EVENTS']);
    expect(card.items.map((i: any) => i.changed)).toEqual([false, false]);
    const second = card.items[1].id;
    ok(await edit(second, { place: 'Field' }));
    expect((await comingUp('anna')).items.map((i: any) => i.changed)).toEqual([false, true]);
    expect((await comingUp('admin')).items).toEqual([]);
    // Home's Coming up is gone: its route no longer answers.
    expect((await call('anna', 'GET', `${API}/coming-up`)).status).toBe(404);
  });
});

describe('School events — reminders and bells', () => {
  it('counts a bell sent on a reminder’s own day as that reminder — but a bell only to newcomers doesn’t (AC-EV-20)', async () => {
    to('2026-11-28T02:00:00Z');
    const concert = await confirmedEvent({ title: 'Concert', firstDay: '2026-12-08', lastDay: '2026-12-08', audience: branch(BRANCH.A) });
    expect(await row(concert)).toMatchObject({ remindedWeekFor: null, remindedDayFor: null });
    to(NOW); // 1 December — 7 days before the 8th
    ok(await edit(concert, { audience: branch(BRANCH.A, BRANCH.B) }));
    expect(await bells()).toEqual(bellsTo(but(AT_B, 'bo'), 'School event: Concert, Tue 8 Dec, 9:00 AM'));
    expect(await row(concert)).toMatchObject({ remindedWeekFor: null, remindedDayFor: null });

    const id = await confirmedEvent({ firstDay: '2026-12-08', lastDay: '2026-12-08' });
    expect(await row(id)).toMatchObject({ remindedWeekFor: '2026-12-08', remindedDayFor: null });
    to('2026-12-07T02:00:00Z'); // the day before
    ok(await edit(id, { place: 'Field' }));
    expect(await row(id)).toMatchObject({ remindedWeekFor: '2026-12-08', remindedDayFor: '2026-12-08' });
  });

  it('words each bell for what happened and opens the event — School event, Changed, Changed again, Cancelled — never to the manager who did it (BR-EV-29)', async () => {
    const id = await add();
    const steps: [string, () => Promise<Reply>][] = [
      ['2026-12-01T02:00:00Z', () => confirm(id)],
      ['2026-12-01T02:01:00Z', () => edit(id, { firstDay: '2026-12-13', lastDay: '2026-12-13' })],
      ['2026-12-01T02:02:00Z', () => edit(id, { firstDay: '2026-12-20', lastDay: '2026-12-20' })],
      ['2026-12-01T02:03:00Z', () => cancel(id, 'Rain all week')],
    ];
    for (const [at, step] of steps) { to(at); ok(await step()); }
    const toAnna = await db.select().from(notifications).where(eq(notifications.userId, NB.anna.userId)).orderBy(asc(notifications.createdAt));
    expect(toAnna.map(n => n.title)).toEqual([
      'School event: Sports day, Sat 12 Dec, 9:00 AM', 'Changed: Sports day, now Sun 13 Dec, 9:00 AM', 'Changed: Sports day, now Sun 20 Dec, 9:00 AM',
      'Cancelled: Sports day',
    ]);
    expect(new Set(toAnna.map(n => `${n.kind} ${n.link} ${n.body}`))).toEqual(new Set([`SCHOOL_EVENT /teachers/t-anna/notices/events/${id} null`]));
    expect(await db.select().from(notifications).where(eq(notifications.userId, NB.pat.userId))).toEqual([]);
  });
});
