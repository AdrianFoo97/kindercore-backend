import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoles, authRoleViews, bugReports, notifications, positions, sensitiveAccessLogs, sopFavorites, staffJoinRequests, teachers, users,
} from '../../db/schema.js';
import { resetAccessDedupe } from '../../services/accessLog.service.js';
import { APP_REQUEST_HEADER, APP_REQUEST_VALUE } from '../../services/session.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { activeUser } from '../fixtures/users.js';
import { OWNER_TEACHER_ID, PERSONA_PASSWORD, PERSONAS, personaRows } from '../fixtures/personas.js';

// View Staff App (ADR 0067; staff-records.md §18), over real HTTP and the real login. An admin's window sends
// `X-View-As: <teacherId>`; every read answers as that person, nothing can be written, nobody but an admin may send it,
// and each read is logged under the admin. The rules on their own: unit/viewAs.logic.test.ts.
//
//   Olive (t-olive) — a teacher with an activated account and one unread notification: the person viewed
//   Nia (t-nia)     — on the staff list, no app account yet
//   Lou (t-lou)     — left on 30 November
//   Ada's own staff record (t-ada-rec) — belongs to an admin account: never viewable

vi.setConfig({ testTimeout: 30_000 });

const NOW = new Date('2026-12-01T00:00:00Z');
const OLIVE = OWNER_TEACHER_ID;
const READ_ONLY = { message: 'View only — nothing can be changed here.', code: 'VIEW_AS_READ_ONLY' };
const FORBIDDEN = { message: 'Only an admin can view someone’s staff app.', code: 'VIEW_AS_FORBIDDEN' };
const UNAVAILABLE = { message: 'This staff app can’t be viewed.', code: 'VIEW_AS_UNAVAILABLE' };

let server: LiveServer;
let admin: Caller;
let teacher: Caller;
let hr: Caller;

/** A request from a View Staff App window for `teacherId`, with `who`'s session (none for signed out) and the app's header. */
async function asWindow(who: Caller | null, method: string, path: string, teacherId: string, body?: unknown | FormData) {
  const isForm = body instanceof FormData;
  const res = await fetch(`${server.base}${path}`, {
    method,
    headers: {
      ...(isForm ? {} : { 'Content-Type': 'application/json' }),
      ...(who ? { cookie: who.cookie!, [APP_REQUEST_HEADER]: APP_REQUEST_VALUE } : {}),
      'X-View-As': teacherId,
    },
    body: method === 'GET' || method === 'HEAD' ? undefined : isForm ? body : JSON.stringify(body ?? {}),
  });
  const text = await res.text();
  let parsed: unknown = text;
  try { parsed = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, body: parsed as any };
}
const bellTitles = (body: { items: { title: string }[] }) => body.items.map(n => n.title);
/** The access log once the writes after the answer have landed. */
async function accessLog(minRows: number) {
  return vi.waitFor(async () => {
    const rows = await db.select().from(sensitiveAccessLogs);
    expect(rows.length).toBeGreaterThanOrEqual(minRows);
    return rows;
  }, { timeout: 3_000 });
}
const settle = () => new Promise(r => setTimeout(r, 250));

beforeAll(async () => {
  resetAccessDedupe();
  await resetTables(sensitiveAccessLogs, notifications, bugReports, sopFavorites, staffJoinRequests, users, teachers, positions, authRoleViews, authRoleModules, authRoles);
  const rows = await personaRows();
  await db.insert(authRoles).values(rows.authRoles);
  await db.insert(authRoleModules).values(rows.authRoleModules);
  await db.insert(authRoleViews).values(rows.authRoleViews);
  await db.insert(positions).values(rows.positions);
  await db.insert(teachers).values([
    ...rows.teachers,
    { id: 't-nia', name: 'Nia New', color: '#16a34a', createdAt: NOW, updatedAt: NOW },
    { id: 't-lou', name: 'Lou Leaver', color: '#dc2626', resignedAt: new Date('2026-11-30T00:00:00Z'), createdAt: NOW, updatedAt: NOW },
    { id: 't-ada-rec', name: 'Ada Admin', color: '#0f172a', createdAt: NOW, updatedAt: NOW },
  ]);
  await db.insert(users).values([
    ...rows.users,
    await activeUser({ id: 'u-lou', email: 'lou@kindertech.test', role: 'USER', teacherId: 't-lou' }),
    await activeUser({ id: 'u-ada-rec', email: 'ada.rec@kindertech.test', role: 'ADMIN', teacherId: 't-ada-rec' }),
  ]);
  await db.insert(notifications).values([
    { id: 'n-olive', userId: PERSONAS.owner.id, kind: 'NEW_LEAD', title: 'Olive’s bell', body: null, link: '/x', createdAt: NOW, readAt: null },
    { id: 'n-admin', userId: PERSONAS.admin.id, kind: 'NEW_LEAD', title: 'The admin’s bell', body: null, link: '/x', createdAt: NOW, readAt: null },
  ]);
  server = await startLiveServer();
  admin = await signIn(server.base, PERSONAS.admin.email, PERSONA_PASSWORD);
  teacher = await signIn(server.base, PERSONAS.teacher.email, PERSONA_PASSWORD);
  hr = await signIn(server.base, PERSONAS.hr.email, PERSONA_PASSWORD);
}, 60_000);
afterAll(async () => {
  await server?.close();
  await pool.end();
});

describe('View Staff App — an admin sees exactly what the person sees', () => {
  it('answers an admin’s read from the window as the person — their bell and their permissions, not the admin’s', async () => {
    const bell = await asWindow(admin, 'GET', '/api/notifications', OLIVE);
    expect(bell.status).toBe(200);
    expect(bellTitles(bell.body)).toEqual(['Olive’s bell']);
    const perms = await asWindow(admin, 'GET', '/api/me/permissions', OLIVE);
    expect(perms.status).toBe(200);
    expect(perms.body.isAdmin).toBe(false);
    // Without the header the admin is themselves again.
    expect(bellTitles((await admin.call('GET', '/api/notifications')).body)).toEqual(['The admin’s bell']);
    expect((await admin.call('GET', '/api/me/permissions')).body.isAdmin).toBe(true);
  });

  it('leaves the admin’s own powers behind in the window — a page the person can’t open is refused there too', async () => {
    expect((await admin.call('GET', '/api/salary/teachers')).status).toBe(200);
    expect((await asWindow(admin, 'GET', '/api/salary/teachers', OLIVE)).status).toBe(403);
  });

  it('opens the app of someone with no account yet: their staff record reads, and an empty bell', async () => {
    const bell = await asWindow(admin, 'GET', '/api/notifications', 't-nia');
    expect(bell.status).toBe(200);
    expect(bell.body.items).toEqual([]);
    expect((await asWindow(admin, 'GET', '/api/me/permissions', 't-nia')).body.isAdmin).toBe(false);
    expect((await asWindow(admin, 'GET', '/api/teachers/t-nia/allowances', 't-nia')).status).toBe(200);
  });

  it('answers 404 “can’t be viewed” for an unknown staff id, someone who has left, and an admin’s own staff record', async () => {
    for (const id of ['t-nobody', 't-lou', 't-ada-rec']) {
      expect(await asWindow(admin, 'GET', '/api/notifications', id), id).toEqual({ status: 404, body: UNAVAILABLE });
    }
  });
});

describe('View Staff App — nobody but an admin, and never a change', () => {
  it('refuses the window’s header from anyone who isn’t an admin — HR included — with 403, never quietly ignoring it', async () => {
    for (const [who, caller] of [['teacher', teacher], ['hr', hr]] as const) {
      expect(await asWindow(caller, 'GET', '/api/notifications', OLIVE), who).toEqual({ status: 403, body: FORBIDDEN });
      // Not even their own record.
      expect(await asWindow(caller, 'GET', '/api/me/permissions', PERSONAS.teacher.teacherId), who).toEqual({ status: 403, body: FORBIDDEN });
    }
  });

  it('refuses every change from the window — POST, PUT, PATCH, DELETE and a file upload — with “View only”, and nothing is written', async () => {
    const form = new FormData();
    form.append('title', 'From the window');
    form.append('message', 'Should never be saved.');
    form.append('screenshot', new Blob(['png'], { type: 'image/png' }), 'shot.png');
    for (const [method, path, body] of [
      ['POST', '/api/notifications/read-all'],
      ['POST', '/api/notifications/n-olive/read'],
      ['POST', '/api/bug-reports', { title: 'From the window', message: 'Should never be saved.' }],
      ['POST', '/api/bug-reports', form],
      ['PUT', '/api/sop-favorites/g-any'],
      ['PUT', '/api/notifications/settings', { off: ['NEW_LEAD'] }],
      ['PATCH', `/api/auth/users/${PERSONAS.owner.id}/teacher`, { teacherId: null }],
      ['DELETE', '/api/auth/me/photo'],
      ['POST', '/api/no-such-route'],
    ] as [string, string, unknown?][]) {
      expect(await asWindow(admin, method, path, OLIVE, body), `${method} ${path}`).toEqual({ status: 403, body: READ_ONLY });
    }
    const [bell] = await db.select().from(notifications).where(eq(notifications.id, 'n-olive'));
    expect(bell.readAt).toBeNull();
    expect(await db.select().from(bugReports)).toEqual([]);
    expect(await db.select().from(sopFavorites)).toEqual([]);
    const [olive] = await db.select().from(users).where(eq(users.id, PERSONAS.owner.id));
    expect(olive.teacherId).toBe(OLIVE);
  });

  it('refuses a change carrying the header before anything else runs — from a non-admin, and on a public form with nobody signed in', async () => {
    expect(await asWindow(teacher, 'POST', '/api/bug-reports', OLIVE, { title: 'x', message: 'y' })).toEqual({ status: 403, body: READ_ONLY });
    const join = await asWindow(null, 'POST', '/api/staff-joins', OLIVE, { fullName: 'Aisyah Rahman', phone: '0123456789', dob: '1998-04-12', email: 'a@b.my' });
    expect(join).toEqual({ status: 403, body: READ_ONLY });
    expect(await db.select().from(staffJoinRequests)).toEqual([]);
    expect(await db.select().from(bugReports)).toEqual([]);
  });

  it('never lets an OPTIONS request from the window reach a route: the browser’s pre-flight check answers it with no content', async () => {
    const r = await asWindow(admin, 'OPTIONS', '/api/notifications/read-all', OLIVE);
    expect(r).toEqual({ status: 204, body: '' });
    const [bell] = await db.select().from(notifications).where(eq(notifications.id, 'n-olive'));
    expect(bell.readAt).toBeNull();
  });
});

describe('View Staff App — every look is logged under the admin', () => {
  it('logs a read from the window under the admin, with the person as the subject — and nothing for a read that was refused', async () => {
    resetAccessDedupe();
    await resetTables(sensitiveAccessLogs);
    expect((await asWindow(admin, 'GET', '/api/salary/teachers', OLIVE)).status).toBe(403);
    expect((await asWindow(admin, 'GET', '/api/notifications', 't-lou')).status).toBe(404);
    expect((await asWindow(teacher, 'GET', '/api/notifications', OLIVE)).status).toBe(403);
    expect((await asWindow(admin, 'GET', '/api/notifications?limit=5', OLIVE)).status).toBe(200);
    const rows = await accessLog(1);
    await settle();
    expect((await db.select().from(sensitiveAccessLogs)).map(e => [e.userId, e.userEmail, e.area, e.action, e.subjectTeacherId]))
      .toEqual([[PERSONAS.admin.id, PERSONAS.admin.email, 'VIEW_AS', 'GET /api/notifications', OLIVE]]);
    expect(rows).toHaveLength(1);
  });

  it('records the admin — not the person — when the window opens the person’s own pay, even though it is their own record', async () => {
    resetAccessDedupe();
    await resetTables(sensitiveAccessLogs);
    // The person themselves, without the window: their own record is never logged.
    const olive = await signIn(server.base, PERSONAS.owner.email, PERSONA_PASSWORD);
    expect((await olive.call('GET', `/api/teachers/${OLIVE}/allowances`)).status).toBe(200);
    expect((await asWindow(admin, 'GET', `/api/teachers/${OLIVE}/allowances`, OLIVE)).status).toBe(200);
    await accessLog(2);
    await settle();
    const rows = await db.select().from(sensitiveAccessLogs);
    expect(rows.map(e => [e.userId, e.area, e.subjectTeacherId]).sort()).toEqual([
      [PERSONAS.admin.id, 'STAFF_PAY', OLIVE],
      [PERSONAS.admin.id, 'VIEW_AS', OLIVE],
    ]);
    expect(rows.some(e => e.userId === PERSONAS.owner.id)).toBe(false);
  });
});
