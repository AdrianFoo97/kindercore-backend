import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq, ne } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { careerRecords, departments, positions, systemSettings, teachers, userAuthRoles, users } from '../../db/schema.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Staff → Add staff member, with a confirmation date (staff-records.md BR-STAFF-19 to 22; AC-STAFF-16, 17), over real HTTP:
// a real date is accepted and kept as that day, anything else is refused with the reason and nobody is added. (2026-12-08:
// the date pattern had lost its backslashes, so every real date was refused.)

const NOW = new Date('2026-01-01T00:00:00Z');
const BOSS = 't-boss';
const JOINED = '2025-01-06';
const DAY_MS = 24 * 60 * 60 * 1000;

let server: LiveServer;
let hr: Caller;

beforeAll(async () => {
  await resetTables(careerRecords, userAuthRoles, users, teachers, positions, departments, systemSettings);
  await db.insert(teachers).values({ id: BOSS, name: 'Bea Boss', color: '#7c3aed', createdAt: NOW, updatedAt: NOW });
  await db.insert(users).values(await activeUser({ id: 'u-hrm', email: 'hrm@kindertech.test', name: 'Hana HR', role: 'USER', authRoleId: 'builtin:HR_MANAGER' }));
  server = await startLiveServer();
  hr = await signIn(server.base, 'hrm@kindertech.test', PASSWORD);
}, 120_000);
beforeEach(async () => { await db.delete(teachers).where(ne(teachers.id, BOSS)); });
afterAll(async () => { await server?.close(); await pool.end(); });

/** HR adds a staff member who joined on 6 January 2025, with whatever else is given. */
const add = (over: Record<string, unknown> = {}) =>
  hr.call('POST', '/api/planner/teachers', { name: 'Nia New', color: '#22c55e', reportsToTeacherId: BOSS, createdAt: JOINED, ...over });
/** Everyone added by the test. */
const added = () => db.select().from(teachers).where(ne(teachers.id, BOSS));

describe('HR — adding a staff member with a confirmation date', () => {
  it('accepts a real confirmation date and saves it as that day (AC-STAFF-16)', async () => {
    const r = await add({ confirmedAt: '2025-04-02' });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const [saved] = await db.select().from(teachers).where(eq(teachers.id, r.body.id));
    expect(saved).toMatchObject({ name: 'Nia New', reportsToTeacherId: BOSS });
    expect(saved.confirmedAt?.toISOString()).toBe('2025-04-02T00:00:00.000Z');
    const listed = ((await hr.call('GET', '/api/planner/teachers')).body as { id: string; confirmedAt: string | null }[]).find(t => t.id === r.body.id);
    expect(listed?.confirmedAt?.slice(0, 10)).toBe('2025-04-02');
  });

  it('refuses anything that isn’t a date with “Choose a date.”, adding nobody', async () => {
    for (const bad of ['2 April 2025', '02/04/2025', '2025-4-2', 'April', 'dddd-dd-dd', '']) {
      const r = await add({ confirmedAt: bad });
      expect(r.status, bad).toBe(400);
      expect((r.body.errors as { path: string[]; message: string }[]).map(e => [e.path[0], e.message]), bad).toEqual([['confirmedAt', 'Choose a date.']]);
    }
    expect(await added()).toEqual([]);
  });

  it('adds someone not confirmed yet — the date left out or blank', async () => {
    expect((await add()).status).toBe(201);
    expect((await add({ confirmedAt: null })).status).toBe(201);
    expect((await added()).map(t => t.confirmedAt)).toEqual([null, null]);
  });

  it('refuses a confirmation date before the join date or in the future, adding nobody — the join date itself is fine (BR-STAFF-21, 22)', async () => {
    const early = await add({ confirmedAt: '2025-01-05' });
    expect([early.status, early.body.message]).toEqual([400, 'The confirmation date can’t be before the join date.']);
    const future = await add({ confirmedAt: new Date(Date.now() + 2 * DAY_MS).toISOString().slice(0, 10) });
    expect([future.status, future.body.message]).toEqual([400, 'The confirmation date can’t be in the future.']);
    expect(await added()).toEqual([]);
    expect((await add({ confirmedAt: JOINED })).status).toBe(201);
  });
});
