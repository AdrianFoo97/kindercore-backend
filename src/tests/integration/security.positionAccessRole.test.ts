import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { authRoleModules, authRoles, authRoleViews, departments, positions, teachers, userAuthRoles, users } from '../../db/schema.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PERSONA_PASSWORD, PERSONAS, personaRows } from '../fixtures/personas.js';

// A position's access role (PUT /api/salary/positions/:positionId) is app access: everyone on the position gets it.
// Only an Admin grants access (threat model, invariant I6) — so HR with pay, who may edit a position's pay and words,
// must not set, change or remove its access role, or they could make their own position a Principal.

const NOW = new Date('2026-01-01T00:00:00Z');
const PRINCIPAL = 'builtin:PRINCIPAL';
const OWN = 'P-HR';
const WITH_ROLE = 'P-FIN';

let server: LiveServer;
let admin: Caller, hr: Caller;

beforeAll(async () => {
  await resetTables(userAuthRoles, users, teachers, positions, departments, authRoleViews, authRoleModules, authRoles);
  const rows = await personaRows();
  await db.insert(authRoles).values(rows.authRoles);
  await db.insert(authRoleModules).values(rows.authRoleModules);
  await db.insert(authRoleViews).values(rows.authRoleViews);
  await db.insert(positions).values(rows.positions);
  await db.insert(teachers).values(rows.teachers);
  await db.insert(users).values(rows.users);
  server = await startLiveServer();
  admin = await signIn(server.base, PERSONAS.admin.email, PERSONA_PASSWORD);
  hr = await signIn(server.base, PERSONAS.hr.email, PERSONA_PASSWORD);
}, 120_000);

beforeEach(async () => {
  await db.delete(teachers).where(eq(teachers.id, 't-hana'));
  await db.delete(positions).where(eq(positions.positionId, OWN));
  await db.delete(positions).where(eq(positions.positionId, WITH_ROLE));
  await db.delete(positions).where(eq(positions.positionId, 'P-NEW'));
  // HR's own position (no access role of its own), and a position that gives the Finance role.
  await db.insert(positions).values([
    { positionId: OWN, name: 'HR Officer', titleWeight: 2, basicSalary: 3000, maxLevel: 5, authRoleId: null, createdAt: NOW, updatedAt: NOW },
    { positionId: WITH_ROLE, name: 'Accounts', titleWeight: 2, basicSalary: 3000, maxLevel: 5, authRoleId: 'role-finance', createdAt: NOW, updatedAt: NOW },
  ]);
  await db.insert(teachers).values({ id: 't-hana', name: 'Hana HR', color: '#7c3aed', positionId: OWN, createdAt: NOW, updatedAt: NOW });
  await db.update(users).set({ teacherId: 't-hana' }).where(eq(users.id, PERSONAS.hr.id));
});

afterAll(async () => {
  await server?.close();
  await pool.end();
});

const roleOf = async (id: string) => (await db.select().from(positions).where(eq(positions.positionId, id)))[0]?.authRoleId;
/** The position form's save — every field, as PositionEditPage sends them. */
const save = (who: Caller, id: string, over: Record<string, unknown>) =>
  who.call('PUT', `/api/salary/positions/${id}`, { name: 'HR Officer', titleWeight: 2, basicSalary: 3000, maxLevel: 5, ...over });

describe('A position’s access role — only an Admin gives, changes or removes it (I6)', () => {
  it('refuses HR with pay access making their own position a Principal, and the position still gives no access role', async () => {
    const r = await save(hr, OWN, { authRoleId: PRINCIPAL });
    expect(r.status, JSON.stringify(r.body)).toBe(403);
    expect(await roleOf(OWN)).toBeNull();
  });

  it('refuses HR with pay access changing or removing the access role a position already gives, and it stays as it was', async () => {
    for (const authRoleId of [PRINCIPAL, null]) {
      const r = await save(hr, WITH_ROLE, { name: 'Accounts', authRoleId });
      expect(r.status, `${authRoleId}: ${JSON.stringify(r.body)}`).toBe(403);
      expect(await roleOf(WITH_ROLE)).toBe('role-finance');
    }
  });

  it('refuses HR with pay access adding a new position that gives an access role, and no position is added', async () => {
    const r = await save(hr, 'P-NEW', { name: 'Deputy', authRoleId: PRINCIPAL });
    expect(r.status, JSON.stringify(r.body)).toBe(403);
    expect(await roleOf('P-NEW')).toBeUndefined();
  });

  it('still lets HR with pay access change a position’s name and pay when the access role is left out or sent as it is', async () => {
    const left = await save(hr, WITH_ROLE, { name: 'Accounts Officer', basicSalary: 3200 });
    expect(left.status, JSON.stringify(left.body)).toBe(200);
    const same = await save(hr, WITH_ROLE, { name: 'Accounts Lead', basicSalary: 3400, authRoleId: 'role-finance' });
    expect(same.status, JSON.stringify(same.body)).toBe(200);
    const own = await save(hr, OWN, { basicSalary: 3100, authRoleId: null });
    expect(own.status, JSON.stringify(own.body)).toBe(200);
    const [row] = await db.select().from(positions).where(eq(positions.positionId, WITH_ROLE));
    expect(row).toMatchObject({ name: 'Accounts Lead', basicSalary: 3400, authRoleId: 'role-finance' });
    expect(await roleOf(OWN)).toBeNull();
  });

  it('lets an Admin give, change and remove a position’s access role', async () => {
    expect((await save(admin, OWN, { authRoleId: PRINCIPAL })).status).toBe(200);
    expect(await roleOf(OWN)).toBe(PRINCIPAL);
    expect((await save(admin, OWN, { authRoleId: 'role-finance' })).status).toBe(200);
    expect(await roleOf(OWN)).toBe('role-finance');
    expect((await save(admin, OWN, { authRoleId: null })).status).toBe(200);
    expect(await roleOf(OWN)).toBeNull();
  });
});
