import { vi, expect } from 'vitest';
import bcrypt from 'bcryptjs';
import { and, eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoles, authRoleViews, departments, notificationMutes, notifications, positions, schoolEventHistory, schoolEvents,
  schoolEventStages, schoolNews, staffNoticeCategories, staffNoticeEvents, staffNoticeSeen, staffNotices, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { resetTables } from './testDb.js';
import { anonymous, signIn, startLiveServer, type Caller, type LiveServer, type Reply } from './liveServer.js';
import { BRANCH, NB, NB_PASSWORD, nbRows, nbTeacherRow } from '../fixtures/staffNotices.js';
import { noticeCategoryRows } from '../fixtures/staffNoticeCategories.js';
import { stageRows } from '../fixtures/schoolEventStages.js';

// Shared by the school-events test files that need the staff, a live server and a faked clock (operation.schoolEvents*.test.ts
// besides the first): the noticeboard's people plus an Operations Manager, sign-in under the faked clock (sessions last 8
// hours and are checked against it), and short helpers to add / change / confirm events and read bells and seen rows.

export const API = '/api/school-events';
export const NOW = '2026-12-01T02:00:00Z'; // 10 AM on Tuesday 1 December 2026 in Malaysia
/** An Operations Manager at Branch A (Support) — the second built-in role that manages events. */
export const OLI = { userId: 'u-oli', teacherId: 't-oli', email: 'oli@kindertech.test', name: 'Oli Operations', branches: [BRANCH.A], position: 'P-SUP', roles: ['builtin:OPERATIONS_MANAGER'] };
/**
 * Two school-made roles (ADR 0026): one with only "Plan school events", one with only "Track upcoming school events" — each
 * held by a sign-in with no staff record, so they're in no event's audience and don't change who an event reaches.
 */
export const PLAN_ONLY_ROLE = 'role-events-plan';
export const TRACK_ONLY_ROLE = 'role-events-track';
const PLANNER = { userId: 'u-planner', teacherId: null, email: 'planner@kindertech.test', name: 'Paula Planner', role: PLAN_ONLY_ROLE, view: 'OPERATION_EVENTS_MANAGE' };
const TRACKER = { userId: 'u-tracker', teacherId: null, email: 'tracker@kindertech.test', name: 'Theo Tracker', role: TRACK_ONLY_ROLE, view: 'OPERATION_EVENTS_TRACK' };
export const PEOPLE = { ...NB, oli: OLI, planner: PLANNER, tracker: TRACKER };
export type Who = keyof typeof PEOPLE;
/** Everyone on the staff now (Gina has left; the admin has no staff record) — who an Everyone event reaches. */
export const STAFF: Who[] = ['pat', 'hana', 'dir', 'anna', 'sam', 'ben', 'bo', 'lead', 'cus', 'oli'];
export const EVERYONE = { everyone: true, branchIds: [] as string[], departmentIds: [] as string[] };
export const branch = (...branchIds: string[]) => ({ everyone: false, branchIds, departmentIds: [] as string[] });

export interface Form {
  title: string; body: string | null; place: string | null; firstDay: string | null; lastDay: string | null; startMinute: number | null; endMinute: number | null;
  /** 'YYYY-MM' for an event held as a month only (BR-EV-34) — then firstDay / lastDay are null. */
  month?: string | null;
  audience: { everyone: boolean; branchIds: string[]; departmentIds: string[] }; inChargeTeacherId: string | null;
}
/** Sports day on Sunday 20 December, 9 AM to noon, in the Hall, for everyone. */
export const FORM: Form = {
  title: 'Sports day', body: 'Bring hats.', place: 'Hall', firstDay: '2026-12-20', lastDay: '2026-12-20', startMinute: 540, endMinute: 720,
  audience: EVERYONE, inChargeTeacherId: null,
};

let server: LiveServer;
let teacherRows: (typeof teachers.$inferInsert)[] = [];
const signedIn = new Map<Who, Caller>();
const shortOfUser = new Map(Object.entries(PEOPLE).map(([k, p]) => [p.userId, k]));
const shortOfTeacher = new Map(Object.entries(PEOPLE).filter(([, p]) => p.teacherId).map(([k, p]) => [p.teacherId!, k]));

/** beforeAll: the people, the notice categories, the event stages and a live server. */
export async function setUp() {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
  await resetTables(schoolEvents, schoolEventHistory, staffNotices, staffNoticeEvents, staffNoticeSeen, staffNoticeCategories, schoolNews,
    notifications, notificationMutes, userAuthRoles, users, teachers, positions, departments, authRoleViews, authRoleModules, authRoles, schoolEventStages);
  const rows = await nbRows();
  teacherRows = [...rows.teachers, nbTeacherRow({ ...OLI, teacherId: OLI.teacherId })];
  await db.insert(departments).values(rows.departments);
  await db.insert(positions).values(rows.positions);
  await db.insert(teachers).values(teacherRows);
  await db.insert(users).values([...rows.users, {
    id: OLI.userId, email: OLI.email, name: OLI.name, passwordHash: await bcrypt.hash(NB_PASSWORD, 4), role: 'USER', activated: true,
    teacherId: OLI.teacherId, createdAt: new Date(NOW), updatedAt: new Date(NOW),
  }]);
  await db.insert(userAuthRoles).values([...rows.userAuthRoles, { id: 'uar-oli', userId: OLI.userId, authRoleId: 'builtin:OPERATIONS_MANAGER', createdAt: new Date(NOW) }]);
  await db.insert(authRoles).values(rows.authRoles);
  await db.insert(authRoleModules).values(rows.authRoleModules);
  await db.insert(authRoleViews).values(rows.authRoleViews);
  // The two school-made events roles and the sign-ins that hold them.
  const at = new Date(NOW);
  for (const p of [PLANNER, TRACKER]) {
    await db.insert(users).values({ id: p.userId, email: p.email, name: p.name, passwordHash: await bcrypt.hash(NB_PASSWORD, 4), role: 'USER', activated: true, teacherId: null, createdAt: at, updatedAt: at });
    await db.insert(authRoles).values({ id: p.role, name: p.name, createdAt: at, updatedAt: at });
    await db.insert(authRoleModules).values({ id: `arm-${p.role}`, authRoleId: p.role, module: 'OPERATION', createdAt: at });
    await db.insert(authRoleViews).values({ id: `arv-${p.role}`, authRoleId: p.role, view: p.view, createdAt: at });
    await db.insert(userAuthRoles).values({ id: `uar-${p.userId}`, userId: p.userId, authRoleId: p.role, createdAt: at });
  }
  await db.insert(staffNoticeCategories).values(noticeCategoryRows);
  await db.insert(schoolEventStages).values(stageRows);
  server = await startLiveServer();
}
/** beforeEach: no events, notices, seen rows, bells or mutes; the staff as they started; the clock at NOW. */
export async function fresh() {
  vi.useFakeTimers({ toFake: ['Date'] });
  to(NOW);
  await resetTables(schoolEvents, schoolEventHistory, staffNotices, staffNoticeEvents, staffNoticeSeen, schoolNews, notifications, notificationMutes, teachers);
  await db.insert(teachers).values(teacherRows);
}
export async function tearDown() {
  vi.useRealTimers();
  await server?.close();
  await pool.end();
}

/** Moves the clock; sessions are signed again under the new time when next used. */
export function to(iso: string) {
  vi.setSystemTime(new Date(iso));
  signedIn.clear();
}
export async function call(who: Who | 'nobody', method: string, path: string, body?: unknown): Promise<Reply> {
  // Each change a second after the last, as in real use — histories list them newest first by time.
  if (method !== 'GET') vi.setSystemTime(new Date(Date.now() + 1000));
  if (who === 'nobody') return anonymous(server.base).call(method, path, body);
  if (!signedIn.has(who)) signedIn.set(who, await signIn(server.base, PEOPLE[who].email, NB_PASSWORD));
  return signedIn.get(who)!.call(method, path, body);
}
export const ok = (r: Reply) => expect(r.status, JSON.stringify(r.body)).toBe(204);
export const row = async (id: string) => (await db.select().from(schoolEvents).where(eq(schoolEvents.id, id)))[0];
export async function add(over: Partial<Form> = {}, who: Who = 'pat'): Promise<string> {
  const r = await call(who, 'POST', API, { ...FORM, ...over });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.id as string;
}
/** The event as the edit form would send it back — a month-only one as its month (ADR 0024). */
async function formOf(id: string): Promise<Form> {
  const e = await row(id);
  const when = e.monthOnly ? { month: e.firstDay.slice(0, 7), firstDay: null, lastDay: null } : { firstDay: e.firstDay, lastDay: e.lastDay };
  return {
    title: e.title, body: e.body, place: e.place, ...when, startMinute: e.startMinute, endMinute: e.endMinute,
    audience: { everyone: e.audienceEveryone, branchIds: e.audienceBranchIds ?? [], departmentIds: e.audienceDepartmentIds ?? [] }, inChargeTeacherId: e.inChargeTeacherId,
  };
}
/** The form sent back with `over` — giving dates replaces a month, giving a month replaces the dates. */
export async function edit(id: string, over: Partial<Form> = {}, who: Who = 'pat', version?: number) {
  const form: Form = { ...(await formOf(id)), ...over };
  if (('firstDay' in over || 'lastDay' in over) && !('month' in over)) form.month = null;
  if ('month' in over && over.month && !('firstDay' in over)) Object.assign(form, { firstDay: null, lastDay: null, startMinute: null, endMinute: null });
  return call(who, 'PATCH', `${API}/${id}`, { ...form, version: version ?? (await row(id)).version });
}
/** A new event held as `month` only ('YYYY-MM'), no times. */
export const addMonth = (month: string, over: Partial<Form> = {}, who: Who = 'pat') =>
  add({ month, firstDay: null, lastDay: null, startMinute: null, endMinute: null, ...over }, who);
export const confirm = async (id: string, who: Who = 'pat') => call(who, 'POST', `${API}/${id}/confirm`, { version: (await row(id)).version });
export const cancel = (id: string, reason: string, who: Who = 'pat') => call(who, 'POST', `${API}/${id}/cancel`, { reason });
/** Added by Pat and confirmed; the bells it sent are cleared, so a test sees only what comes after. */
export async function confirmedEvent(over: Partial<Form> = {}): Promise<string> {
  const id = await add(over);
  ok(await confirm(id));
  await db.delete(notifications);
  return id;
}
/** "name: bell title", sorted — every School events bell sent. */
export async function bells(): Promise<string[]> {
  const rows = await db.select().from(notifications).where(eq(notifications.kind, 'SCHOOL_EVENT'));
  return rows.map(n => `${shortOfUser.get(n.userId)}: ${n.title}`).sort();
}
export const bellsTo = (who: Who[], title: string) => who.map(w => `${w}: ${title}`).sort();
export const but = (people: Who[], ...out: Who[]) => people.filter(p => !out.includes(p));
export async function seenBy(id: string): Promise<string[]> {
  const rows = await db.select().from(staffNoticeSeen).where(and(eq(staffNoticeSeen.itemKind, 'EVENT'), eq(staffNoticeSeen.itemId, id)));
  return rows.map(s => shortOfTeacher.get(s.teacherId)!).sort();
}
export async function see(id: string, ...who: Who[]) {
  const { version } = await row(id);
  for (const w of who) ok(await call(w, 'POST', `${API}/${id}/seen`, { version }));
}
export const history = async (id: string) => (await call('pat', 'GET', `${API}/${id}/history`)).body.events as { kind: string; byName: string | null; detail: any }[];
