import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { db, pool } from '../../db/client.js';
import { systemSettings, users } from '../../db/schema.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// The staff onboarding lists in Settings (HR's list for a new joiner, and the joiner's own list), saved over real HTTP
// by whole-school HR with the real login. A link button saved before links had to be https keeps its http link when the
// list is saved again with that link unchanged; a new or changed http link is still refused, and nothing is saved.

const NOW = new Date('2026-12-01T00:00:00Z');
const OLD = 'http://kindertech.example/handbook';
const STAFF_LISTS = ['staff_onboarding_tasks', 'staff_self_onboarding_tasks'] as const;

let server: LiveServer;
let hr: Caller;

beforeAll(async () => {
  await resetTables(users, systemSettings);
  await db.insert(users).values(await activeUser({ id: 'u-hr', email: 'hr@kindertech.test', role: 'USER', authRoleId: 'builtin:HR_DIRECTOR' }));
  server = await startLiveServer();
  hr = await signIn(server.base, 'hr@kindertech.test', PASSWORD);
}, 120_000);
beforeEach(async () => {
  await resetTables(systemSettings);
  await db.insert(systemSettings).values(STAFF_LISTS.map(key => ({
    id: `s-${key}`, key, updatedAt: NOW,
    value: [{ task: 'Read the staff handbook', linkLabel: 'Open handbook', linkUrl: OLD, when: 'week1' }],
  })));
});
afterAll(async () => {
  await resetTables(users, systemSettings);
  await server?.close();
  await pool.end();
});

const listOf = async (key: string) => ((await hr.call('GET', '/api/settings')).body as Record<string, unknown>)[key];

describe('Settings — a staff onboarding list with a link saved before links had to be https', () => {
  it('keeps the old http link when HR saves the HR list, or the joiner’s own list, with a step added and that link unchanged', async () => {
    for (const key of STAFF_LISTS) {
      const r = await hr.call('PATCH', `/api/settings/${key}`, {
        value: [{ task: 'Meet your buddy', when: 'day1' }, { task: 'Read the staff handbook', linkLabel: 'Open handbook', linkUrl: OLD, when: 'week1' }],
      });
      expect(r.status, `${key}: ${JSON.stringify(r.body)}`).toBe(200);
      expect(await listOf(key), key).toEqual([
        { task: 'Meet your buddy', when: 1 }, { task: 'Read the staff handbook', linkLabel: 'Open handbook', linkUrl: OLD, when: 'week1' },
      ]);
    }
  }, 30_000);

  it('refuses a changed http link on the HR list, or the joiner’s own list, with the https reason, keeping the list stored', async () => {
    for (const key of STAFF_LISTS) {
      const r = await hr.call('PATCH', `/api/settings/${key}`, {
        value: [{ task: 'Read the staff handbook', linkLabel: 'Open handbook', linkUrl: 'http://kindertech.example/handbook-2026', when: 'week1' }],
      });
      expect(r.status, key).toBe(400);
      expect(r.body.message, key).toBe('“Read the staff handbook”: Use a web address starting with https:// (or a page in the app starting with /).');
      expect(await listOf(key), key).toEqual([{ task: 'Read the staff handbook', linkLabel: 'Open handbook', linkUrl: OLD, when: 'week1' }]);
    }
  }, 30_000);
});
