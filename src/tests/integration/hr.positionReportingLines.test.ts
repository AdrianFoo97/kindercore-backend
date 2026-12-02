import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { authRoleModules, authRoles, authRoleViews, departments, positions, teachers, userAuthRoles, users } from '../../db/schema.js';
import { resetTables } from './testDb.js';
import { anonymous, signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PERSONA_PASSWORD, PERSONAS, personaRows } from '../fixtures/personas.js';

// Position reporting lines over real HTTP (org-structure.md BR-ORG-6 to 10, AC-ORG-1 to 6): a department with no head may
// report into Management — through both ways the server saves a line (Settings → Positions' "Reports to", and the
// position form) — and setting a department's head later never rewrites a saved line.
// The requirement's example: Management (marked; head Principal 6); Academic (head Supervisor 4, Junior EI 2);
// Support Team (no head; Admin 0, Helper 0, Clerk 1).

const NOW = new Date('2026-01-01T00:00:00Z');
const HEADLESS = 'A department without a head reports within itself or to a position in a Management department.';
const WITHIN = 'It reports within its own department — only the department’s head reports outside it.';
const RANK = 'It can only report to a higher-ranked position.';

const dept = (departmentId: string, name: string, sortOrder: number, headPositionId: string | null, isManagement = false) =>
  ({ departmentId, name, sortOrder, headPositionId, isManagement, createdAt: NOW, updatedAt: NOW });
const position = (positionId: string, name: string, departmentId: string, titleWeight: number, reportsToPositionId: string | null = null) =>
  ({ positionId, name, departmentId, titleWeight, basicSalary: 2000, maxLevel: 5, reportsToPositionId, createdAt: NOW, updatedAt: NOW });

let server: LiveServer;
let admin: Caller, hr: Caller, teacher: Caller;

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
  teacher = await signIn(server.base, PERSONAS.teacher.email, PERSONA_PASSWORD);
}, 120_000);

beforeEach(async () => {
  await resetTables(departments);
  await db.delete(positions).where(eq(positions.departmentId, 'MGMT'));
  await db.delete(positions).where(eq(positions.departmentId, 'ACAD'));
  await db.delete(positions).where(eq(positions.departmentId, 'SUP'));
  await db.insert(departments).values([
    dept('MGMT', 'Management', 0, 'EP', true), dept('ACAD', 'Academic', 1, 'SV'), dept('SUP', 'Support Team', 2, null),
  ]);
  await db.insert(positions).values([
    position('EP', 'Principal', 'MGMT', 6),
    position('SV', 'Supervisor', 'ACAD', 4, 'EP'), position('JEI', 'Junior EI', 'ACAD', 2, 'SV'),
    position('ADM', 'Admin', 'SUP', 0), position('HLP', 'Helper', 'SUP', 0), position('CLK', 'Clerk', 'SUP', 1),
  ]);
});

afterAll(async () => {
  await server?.close();
  await pool.end();
});

const rowOf = async (id: string) => (await db.select().from(positions).where(eq(positions.positionId, id)))[0];
const setLine = (who: Caller, id: string, parent: string | null) => who.call('PUT', `/api/salary/positions/${id}/reports-to`, { reportsToPositionId: parent });
/** The position form's save — a full upsert carrying the line. */
const saveForm = (who: Caller, id: string, over: Record<string, unknown>) =>
  who.call('PUT', `/api/salary/positions/${id}`, { name: 'Admin', titleWeight: 0, basicSalary: 2000, maxLevel: 5, departmentId: 'SUP', ...over });

describe('Position reporting lines — a department with no head (BR-ORG-6 to 10)', () => {
  it('saves a Support Team position reporting to the Principal in Management, or to nobody (AC-ORG-1)', async () => {
    const r = await setLine(admin, 'ADM', 'EP');
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.reportsToPositionId).toBe('EP');
    expect((await rowOf('ADM')).reportsToPositionId).toBe('EP');
    expect((await setLine(admin, 'ADM', null)).status).toBe(200);
    expect((await rowOf('ADM')).reportsToPositionId).toBeNull();
  });

  it('refuses a Support Team position reporting to the Supervisor (not Management), with the reason, and changes nothing (AC-ORG-2)', async () => {
    await db.update(positions).set({ reportsToPositionId: 'EP' }).where(eq(positions.positionId, 'ADM'));
    const r = await setLine(admin, 'ADM', 'SV');
    expect(r.status).toBe(400);
    expect(r.body.message).toBe(HEADLESS);
    expect((await rowOf('ADM')).reportsToPositionId).toBe('EP');
  });

  it('refuses the same line through the position form too, saving nothing else from it (AC-ORG-2)', async () => {
    const r = await saveForm(admin, 'ADM', { name: 'Admin renamed', reportsToPositionId: 'JEI' });
    expect(r.status).toBe(400);
    expect(r.body.message).toBe(HEADLESS);
    const row = await rowOf('ADM');
    expect(row.name).toBe('Admin');
    expect(row.reportsToPositionId).toBeNull();
    // Into Management through the form: saved.
    const ok = await saveForm(admin, 'ADM', { reportsToPositionId: 'EP' });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect((await rowOf('ADM')).reportsToPositionId).toBe('EP');
  });

  it('saves a Support Team position reporting into another department while none is marked Management (AC-ORG-3)', async () => {
    await db.update(departments).set({ isManagement: false }).where(eq(departments.departmentId, 'MGMT'));
    expect((await setLine(admin, 'ADM', 'SV')).status).toBe(200);
    expect((await rowOf('ADM')).reportsToPositionId).toBe('SV');
    expect((await setLine(admin, 'CLK', 'EP')).status).toBe(200);
  });

  it('saves a Helper reporting to the higher Clerk and the Clerk to the Principal, but refuses the Helper reporting to the same-rank Admin (AC-ORG-5)', async () => {
    expect((await setLine(admin, 'HLP', 'CLK')).status).toBe(200);
    expect((await setLine(admin, 'CLK', 'EP')).status).toBe(200);
    const r = await setLine(admin, 'HLP', 'ADM');
    expect(r.status).toBe(400);
    expect(r.body.message).toBe(RANK);
    expect((await rowOf('HLP')).reportsToPositionId).toBe('CLK');
  });

  it('still refuses a Junior EI in Academic (which has a head) reporting to the Principal (AC-ORG-10)', async () => {
    const r = await setLine(admin, 'JEI', 'EP');
    expect(r.status).toBe(400);
    expect(r.body.message).toBe(WITHIN);
    expect((await rowOf('JEI')).reportsToPositionId).toBe('SV');
  });

  it('lets the Clerk be made Support Team’s head without changing the Admin’s saved line, which then needs changing (AC-ORG-6)', async () => {
    expect((await setLine(admin, 'ADM', 'EP')).status).toBe(200);
    expect((await setLine(admin, 'CLK', 'EP')).status).toBe(200);
    const r = await admin.call('PUT', '/api/salary/departments/SUP', { name: 'Support Team', headPositionId: 'CLK' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body.headPositionId).toBe('CLK');
    // Nothing rewritten by itself.
    expect((await rowOf('ADM')).reportsToPositionId).toBe('EP');
    expect((await rowOf('CLK')).reportsToPositionId).toBe('EP');
    // The Admin's line now breaks the rules (saving it again is refused); pointing it to the new head is fine.
    const again = await setLine(admin, 'ADM', 'EP');
    expect(again.status).toBe(400);
    expect(again.body.message).toBe(WITHIN);
    expect((await setLine(admin, 'ADM', 'CLK')).status).toBe(200);
    // The head's own line into Management stays valid.
    expect((await setLine(admin, 'CLK', 'EP')).status).toBe(200);
  });

  it('lets HR (with pay) set a line, but not a plain teacher or someone signed out', async () => {
    expect((await setLine(hr, 'ADM', 'EP')).status).toBe(200);
    expect((await setLine(teacher, 'ADM', null)).status).toBe(403);
    expect((await setLine(anonymous(server.base), 'ADM', null)).status).toBe(401);
    expect((await rowOf('ADM')).reportsToPositionId).toBe('EP');
  });
});
