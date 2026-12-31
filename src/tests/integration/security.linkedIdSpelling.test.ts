import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import jwt from 'jsonwebtoken';
import { db, pool } from '../../db/client.js';
import { teachers, userAuthRoles, users } from '../../db/schema.js';
import { SESSION_COOKIE } from '../../services/session.service.js';
import { resetTables } from './testDb.js';
import { startLiveServer, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser, pendingInvite } from '../fixtures/users.js';

// An account's link to its staff record may be stored in another spelling of the staff id (capitals, say: the database
// compares ids without regard to case, so the link still finds the record). Every check after sign-in compares ids as
// stored (ADR 0093), so signing in — and setting a password from an invite, which signs straight in — must hand the
// browser and the session the staff id exactly as the staff record stores it, never the link's own spelling. Over real
// HTTP: the user object in the reply, and the claims in the session cookie.

const NOW = new Date('2026-01-01T00:00:00Z');
const STORED = 't-mei';
const SPELLED = 'T-MEI';
const INVITE = '0a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f9';

let server: LiveServer;

beforeAll(async () => { server = await startLiveServer(); }, 120_000);
beforeEach(async () => {
  await resetTables(userAuthRoles, users, teachers);
  await db.insert(teachers).values({ id: STORED, name: 'Mei Ling', color: '#7c3aed', createdAt: NOW, updatedAt: NOW });
});
afterAll(async () => {
  await resetTables(userAuthRoles, users, teachers);
  await server?.close();
  await pool.end();
});

/** POSTs as a browser would, returning the reply and the session cookie's claims. */
async function post(path: string, body: Record<string, unknown>) {
  const res = await fetch(`${server.base}${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const token = (res.headers.get('set-cookie') ?? '').match(new RegExp(`${SESSION_COOKIE}=([^;]+)`))?.[1];
  return { status: res.status, body: await res.json() as { user?: { teacherId?: string | null } }, session: token ? jwt.decode(token) as { teacherId?: string | null } : null };
}

describe('Signing in with a staff link stored in another spelling — the staff id as stored (ADR 0093)', () => {
  it('gives the browser and the session the staff id as the staff record stores it — “t-mei” — when the account’s link says “T-MEI”', async () => {
    await db.insert(users).values(await activeUser({ id: 'u-mei', email: 'mei@kindertech.test', name: 'Mei Ling', role: 'USER', teacherId: SPELLED }));
    const r = await post('/api/auth/login', { email: 'mei@kindertech.test', password: PASSWORD });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.user?.teacherId, 'the user object sent to the browser').toBe(STORED);
    expect(r.session?.teacherId, 'the session').toBe(STORED);
  });

  it('does the same when they set their password from an invite and are signed straight in', async () => {
    await db.insert(users).values(pendingInvite({ id: 'u-new', email: 'new@kindertech.test', inviteToken: INVITE, teacherId: SPELLED }));
    const r = await post('/api/auth/activate', { token: INVITE, name: 'Mei Ling', password: 'Brand-New-Pass1' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.user?.teacherId, 'the user object sent to the browser').toBe(STORED);
    expect(r.session?.teacherId, 'the session').toBe(STORED);
  });
});
