import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { authRoleModules, authRoles, authRoleViews, departments, positions, sensitiveAccessLogs, teachers, userAuthRoles, users } from '../../db/schema.js';
import { APP_REQUEST_HEADER, APP_REQUEST_VALUE } from '../../services/session.service.js';
import { PROFILE_ICON_PROBLEM } from '../../services/profileIcon.logic.js';
import { resetTables } from './testDb.js';
import { anonymous, signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { NB, NB_PASSWORD, nbRows } from '../fixtures/staffNotices.js';

// My Profile → the icon you love, shown faded on your Home card (ADR 0078), over real HTTP: always your own (the address
// has no user id), one from the set or refused with nothing changed, the seedling until chosen; in View Staff App the
// admin sees the viewed person's and can't change it. Made-up people.

let server: LiveServer;
const as = {} as Record<'anna' | 'ben' | 'admin', Caller>;

const iconOf = async (userId: string) => (await db.select({ icon: users.profileIcon }).from(users).where(eq(users.id, userId)))[0].icon;
/** A request from the admin's View Staff App window for `teacherId`. */
async function viewingAs(teacherId: string, method: string, body?: unknown) {
  const res = await fetch(`${server.base}/api/auth/me/icon`, {
    method,
    headers: { 'Content-Type': 'application/json', cookie: as.admin.cookie!, [APP_REQUEST_HEADER]: APP_REQUEST_VALUE, 'X-View-As': teacherId },
    body: method === 'GET' ? undefined : JSON.stringify(body ?? {}),
  });
  return { status: res.status, body: await res.json() as any };
}

beforeAll(async () => {
  await resetTables(sensitiveAccessLogs, userAuthRoles, users, teachers, positions, departments, authRoleViews, authRoleModules, authRoles);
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
  for (const who of ['anna', 'ben', 'admin'] as const) as[who] = await signIn(server.base, NB[who].email, NB_PASSWORD);
}, 120_000);
beforeEach(async () => {
  await db.update(users).set({ profileIcon: null });
});
afterAll(async () => {
  await server?.close();
  await pool.end();
});

describe('My Profile — the icon on my Home card (ADR 0078)', () => {
  it('shows the seedling until one is chosen, then the one chosen', async () => {
    expect((await as.anna.call('GET', '/api/auth/me/icon')).body).toEqual({ icon: 'seedling' });
    expect(await as.anna.call('PUT', '/api/auth/me/icon', { icon: 'otter' })).toMatchObject({ status: 200, body: { icon: 'otter' } });
    expect((await as.anna.call('GET', '/api/auth/me/icon')).body).toEqual({ icon: 'otter' });
    // Back to the seedling = choosing it.
    expect((await as.anna.call('PUT', '/api/auth/me/icon', { icon: 'seedling' })).status).toBe(200);
    expect(await iconOf(NB.anna.userId)).toBe('seedling');
  });

  it('changes only my own icon — a colleague keeps theirs', async () => {
    expect((await as.ben.call('PUT', '/api/auth/me/icon', { icon: 'cat' })).status).toBe(200);
    expect((await as.anna.call('PUT', '/api/auth/me/icon', { icon: 'rocket' })).status).toBe(200);
    expect(await iconOf(NB.ben.userId)).toBe('cat');
    expect(await iconOf(NB.anna.userId)).toBe('rocket');
    expect((await as.ben.call('GET', '/api/auth/me/icon')).body).toEqual({ icon: 'cat' });
    expect(await iconOf(NB.pat.userId)).toBeNull();
  });

  it('refuses an icon not in the set — the star (kept for Home’s own use), an unknown key, a number or nothing — saying why, with nothing changed', async () => {
    expect((await as.anna.call('PUT', '/api/auth/me/icon', { icon: 'otter' })).status).toBe(200);
    for (const body of [{ icon: 'star' }, { icon: 'unicorn' }, { icon: 'Otter' }, { icon: 7 }, {}]) {
      expect(await as.anna.call('PUT', '/api/auth/me/icon', body), JSON.stringify(body))
        .toMatchObject({ status: 400, body: { message: PROFILE_ICON_PROBLEM } });
    }
    expect(await iconOf(NB.anna.userId)).toBe('otter');
  });

  it('shows the person being viewed’s icon in View Staff App, and changes nothing there — not theirs, not the admin’s', async () => {
    expect((await as.anna.call('PUT', '/api/auth/me/icon', { icon: 'frog' })).status).toBe(200);
    expect(await viewingAs(NB.anna.teacherId!, 'GET')).toMatchObject({ status: 200, body: { icon: 'frog' } });
    expect(await viewingAs(NB.anna.teacherId!, 'PUT', { icon: 'cat' })).toMatchObject({ status: 403, body: { code: 'VIEW_AS_READ_ONLY' } });
    expect(await iconOf(NB.anna.userId)).toBe('frog');
    expect(await iconOf(NB.admin.userId)).toBeNull();
  });

  it('answers nobody signed out', async () => {
    const nobody = anonymous(server.base);
    expect((await nobody.call('GET', '/api/auth/me/icon')).status).toBe(401);
    expect((await nobody.call('PUT', '/api/auth/me/icon', { icon: 'cat' })).status).toBe(401);
  });
});
