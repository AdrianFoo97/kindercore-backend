import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { users } from '../../db/schema.js';
import { resetTables } from './testDb.js';
import { anonymous, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { pendingInvite } from '../fixtures/users.js';

// Setting a password from an invite (POST /api/auth/activate), over real HTTP — a JSON body can carry a number or a
// list where the form sends text. MySQL compares a number with a text column as numbers, so the token 7 would match
// every invite token that starts with "7…": anyone could take over a waiting invite without the link.

/** A real invite token's shape (createInvite: 32 random bytes in hex), starting with a digit. */
const TOKEN = '7f3a9c0e5b2d4a61887e9f0c3b5d7a1e7f3a9c0e5b2d4a61887e9f0c3b5d7a1e';
const GOOD = { name: 'Nina Teacher', password: 'Brand-New-Pass1' };

let server: LiveServer;
let visitor: Caller;

beforeAll(async () => {
  server = await startLiveServer();
  visitor = anonymous(server.base);
}, 120_000);
beforeEach(async () => {
  await resetTables(users);
  await db.insert(users).values(pendingInvite({ inviteToken: TOKEN }));
});
afterAll(async () => { await server?.close(); await pool.end(); });

const activate = (body: Record<string, unknown>) => visitor.call('POST', '/api/auth/activate', body);
const invited = async () => (await db.select().from(users).where(eq(users.id, 'user-pending')))[0];

/** The invite is still waiting: not activated, no password, its link still works. */
async function expectStillWaiting() {
  const row = await invited();
  expect(row.activated).toBe(false);
  expect(row.passwordHash).toBe('');
  expect(row.inviteToken).toBe(TOKEN);
}

describe('Setting a password from an invite — only the invite link’s own text opens it', () => {
  it('refuses the token sent as a number that matches the start of a waiting invite, and the invite stays unused with no password', async () => {
    const r = await activate({ token: 7, ...GOOD });
    expect([400, 404], JSON.stringify(r.body)).toContain(r.status);
    await expectStillWaiting();
  });

  it('refuses a token that isn’t text — true, a list or an object — and the invite stays unused', async () => {
    for (const token of [true, [TOKEN], { inviteToken: TOKEN }]) {
      const r = await activate({ token, ...GOOD });
      expect(r.status, JSON.stringify(token)).toBe(400);
    }
    await expectStillWaiting();
  });

  it('refuses a name or password that isn’t text with “400”, not a server error, and the invite stays unused', async () => {
    for (const body of [
      { token: TOKEN, name: 42, password: GOOD.password },
      { token: TOKEN, name: ['Nina'], password: GOOD.password },
      { token: TOKEN, name: GOOD.name, password: 123456789 },
      { token: TOKEN, name: GOOD.name, password: { length: 12 } },
    ]) {
      const r = await activate(body);
      expect(r.status, JSON.stringify(body)).toBe(400);
    }
    await expectStillWaiting();
  });

  it('refuses a name over 191 characters and a password over 72 bytes — “Password is too long — please use a shorter one.” — and the invite stays unused', async () => {
    const longName = await activate({ token: TOKEN, name: 'N'.repeat(192), password: GOOD.password });
    expect(longName.status).toBe(400);
    expect(longName.body.message).toBe('Your name is too long — use 191 characters or fewer.');
    // bcrypt reads only the first 72 bytes, so a longer password would also match on its first 72 alone.
    for (const password of ['p'.repeat(73), '密'.repeat(25)]) { // 73 bytes; 25 characters but 75 bytes
      const r = await activate({ token: TOKEN, name: GOOD.name, password });
      expect(r.status, password).toBe(400);
      expect(r.body.message, password).toBe('Password is too long — please use a shorter one.');
    }
    await expectStillWaiting();
  });

  it('accepts a name of exactly 191 characters and a password of exactly 72 bytes', async () => {
    const r = await activate({ token: TOKEN, name: 'N'.repeat(191), password: 'p'.repeat(72) });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect((await invited()).activated).toBe(true);
  });

  it('still sets the password and signs in with the invite link’s real token', async () => {
    const r = await activate({ token: TOKEN, ...GOOD });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const row = await invited();
    expect(row.activated).toBe(true);
    expect(row.inviteToken).toBeNull();
    expect(row.name).toBe('Nina Teacher');
  });
});

describe('Setting a password from an invite — a bot can’t guess tokens without limit', () => {
  it('lets one address try 10 times in 15 minutes, then answers “Too many attempts. Please try again later.” — even with the real token, which stays unused', async () => {
    const limited = await startLiveServer({ limitLogins: true });
    try {
      const bot = anonymous(limited.base);
      for (let i = 0; i < 10; i++) {
        const guess = `${i}`.repeat(64);
        const r = await bot.call('POST', '/api/auth/activate', { token: guess, ...GOOD });
        expect(r.status, `try ${i + 1}: ${JSON.stringify(r.body)}`).toBe(404);
      }
      const eleventh = await bot.call('POST', '/api/auth/activate', { token: TOKEN, ...GOOD });
      expect(eleventh.status).toBe(429);
      expect(eleventh.body).toEqual({ message: 'Too many attempts. Please try again later.' });
      await expectStillWaiting();
    } finally {
      await limited.close();
    }
  }, 30_000);
});

describe('Opening an invite link — only a token in the link’s own shape is looked up', () => {
  it('shows the waiting invite for its real token', async () => {
    const r = await visitor.call('GET', `/api/auth/invite/${TOKEN}`);
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toEqual({ email: 'new.teacher@kindertech.test', role: 'USER' });
  });

  it('answers “Invalid invite link” for a token that isn’t 64 lowercase hex — even one stored that way, or the real one in capitals', async () => {
    // Stored with a made-up token: it is never looked up, so it can't be found.
    await db.update(users).set({ inviteToken: 'old-style-token' }).where(eq(users.id, 'user-pending'));
    for (const token of ['old-style-token', TOKEN.slice(0, 63), `${TOKEN}0`, 'zz'.repeat(32)]) {
      const r = await visitor.call('GET', `/api/auth/invite/${token}`);
      expect(r.status, token).toBe(404);
      expect(r.body, token).toEqual({ message: 'Invalid invite link' });
    }
    // The real token in capitals: the database would match it regardless of case.
    await db.update(users).set({ inviteToken: TOKEN }).where(eq(users.id, 'user-pending'));
    const upper = await visitor.call('GET', `/api/auth/invite/${TOKEN.toUpperCase()}`);
    expect(upper.status).toBe(404);
    expect(upper.body).toEqual({ message: 'Invalid invite link' });
  });

  it('lets one address open 10 invite links in 15 minutes, then answers “Too many attempts. Please try again later.” — even for the real link', async () => {
    const limited = await startLiveServer({ limitLogins: true });
    try {
      const bot = anonymous(limited.base);
      for (let i = 0; i < 10; i++) {
        const r = await bot.call('GET', `/api/auth/invite/${`${i}`.repeat(64)}`);
        expect(r.status, `try ${i + 1}: ${JSON.stringify(r.body)}`).toBe(404);
      }
      const eleventh = await bot.call('GET', `/api/auth/invite/${TOKEN}`);
      expect(eleventh.status).toBe(429);
      expect(eleventh.body).toEqual({ message: 'Too many attempts. Please try again later.' });
    } finally {
      await limited.close();
    }
  }, 30_000);
});
