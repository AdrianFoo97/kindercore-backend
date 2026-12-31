import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { userAuthRoles, users } from '../../db/schema.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Removing an account (DELETE /api/auth/users/:id, Settings → Users): nobody removes their own account, a Super Admin
// included — the school could be left with no one who can sign in to manage it. The database compares User ids without
// regard to case or trailing spaces (utf8mb4_unicode_ci), so "U-SAM" or "u-sam " still finds Sam's own account: the
// refusal has to hold for every spelling of it, over real HTTP and the real login.

let server: LiveServer;
let sam: Caller;
const exists = async (id: string) => (await db.select({ id: users.id }).from(users).where(eq(users.id, id))).map(r => r.id);

beforeAll(async () => {
  server = await startLiveServer();
}, 120_000);
beforeEach(async () => {
  await resetTables(userAuthRoles, users);
  await db.insert(users).values([
    await activeUser({ id: 'u-sam', email: 'sam@kindertech.test', name: 'Sam Super', role: 'SUPERADMIN' }),
    await activeUser({ id: 'u-tina', email: 'tina@kindertech.test', name: 'Tina Teacher', role: 'USER' }),
  ]);
  sam = await signIn(server.base, 'sam@kindertech.test', PASSWORD);
});
afterAll(async () => {
  await resetTables(userAuthRoles, users);
  await server?.close();
  await pool.end();
});

describe('Removing an account — never your own (Settings → Users)', () => {
  it('refuses a Super Admin removing their own account when the address spells its id in capitals or with a trailing space — and the account stays', async () => {
    const answers: string[] = [];
    for (const spelled of ['U-SAM', 'u-sam ', 'U-Sam ']) {
      const r = await sam.call('DELETE', `/api/auth/users/${encodeURIComponent(spelled)}`);
      answers.push(`"${spelled}": ${r.status} ${JSON.stringify(r.body)}`);
    }
    // Refused as their own (400), or not found as not spelled as stored (403 / 404).
    const removed = answers.filter(a => !/: (400 .*own account|403 |404 )/.test(a));
    expect(removed, answers.join('\n')).toEqual([]);
    expect(await exists('u-sam')).toEqual(['u-sam']);
  });

  it('still refuses the same Super Admin removing their own account spelled as stored, and lets them remove someone else’s', async () => {
    const own = await sam.call('DELETE', '/api/auth/users/u-sam');
    expect([own.status, own.body.message]).toEqual([400, 'Cannot delete your own account']);
    const other = await sam.call('DELETE', '/api/auth/users/u-tina');
    expect(other.status, JSON.stringify(other.body)).toBe(200);
    expect(await exists('u-sam')).toEqual(['u-sam']);
    expect(await exists('u-tina')).toEqual([]);
  });
});
