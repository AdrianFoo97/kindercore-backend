import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { db, pool } from '../../db/client.js';
import { authRoleModules, authRoleViews, authRoles, departments, positions, teachers, users } from '../../db/schema.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Positions carry pay (the security auditor's finding, 2026-12-31): a position's basic salary, its pay range and the
// access role it gives. Over real HTTP:
//   • GET /api/salary/positions is open to every signed-in person (pickers, recruitment, career), but only whoever may
//     read school-wide pay (payrollAccess: an admin, Finance, Analysis, or HR with "See pay & salaries") gets those four
//     fields. A plain teacher and HR without pay get each position without them;
//   • GET /api/teachers/:id/career-page sends no list of every position with pay or access roles, to anyone. The person's
//     own career ladder keeps its basic salary and pay range: My Pay and the career map show them on purpose, and so does
//     whoever may read school-wide pay. Anyone else let in (a Team Lead for their team, HR without pay for everyone) gets
//     the ladder, current and next position without them. No position on the page carries the access role it gives.
//
// Tina: a teacher (Junior Teacher), no access role, who reports to Lee. Lee: a Team Lead (the HR module alone, no pay).
// Nora: HR without pay. Hana: HR with "See pay & salaries". Fiona: Finance. Ada: an admin.

vi.setConfig({ testTimeout: 30_000 });

const NOW = new Date('2026-01-01T00:00:00Z');
const PAY_FIELDS = ['basicSalary', 'payRangeMin', 'payRangeMax', 'authRoleId'] as const;

/** Two positions on one career ladder, and one off it, each with a salary, a pay range and an access role. */
const POSITIONS = [
  { positionId: 'P-JT', departmentId: 'ACADEMIC', name: 'Junior Teacher', titleWeight: 1, basicSalary: 2500, payRangeMin: 2400, payRangeMax: 3600, sortOrder: 1, inCareerProgression: true, authRoleId: 'role-teacher' },
  { positionId: 'P-ST', departmentId: 'ACADEMIC', name: 'Senior Teacher', titleWeight: 2, basicSalary: 3200, payRangeMin: 3000, payRangeMax: 4500, sortOrder: 2, inCareerProgression: true, authRoleId: 'role-teacher' },
  { positionId: 'P-PR', departmentId: 'MGMT', name: 'Principal', titleWeight: 5, basicSalary: 9000, payRangeMin: 8000, payRangeMax: 12000, sortOrder: 3, inCareerProgression: true, authRoleId: 'role-principal' },
];

let server: LiveServer;
let tina: Caller, lee: Caller, nora: Caller, hana: Caller, fiona: Caller, ada: Caller;

beforeAll(async () => {
  await resetTables(users, teachers, positions, departments, authRoleViews, authRoleModules, authRoles);
  await db.insert(authRoles).values(['team-lead', 'hr-nopay', 'hr-pay', 'finance'].map(id => ({ id: `role-${id}`, name: id, createdAt: NOW, updatedAt: NOW })) as never);
  await db.insert(authRoleModules).values([
    { id: 'arm-1', authRoleId: 'role-hr-nopay', module: 'HR', createdAt: NOW },
    { id: 'arm-2', authRoleId: 'role-hr-pay', module: 'HR', createdAt: NOW },
    { id: 'arm-3', authRoleId: 'role-finance', module: 'FINANCE', createdAt: NOW },
    { id: 'arm-4', authRoleId: 'role-team-lead', module: 'HR', createdAt: NOW },
  ] as never);
  await db.insert(authRoleViews).values([
    { id: 'arv-1', authRoleId: 'role-hr-nopay', view: 'HR_SEE_ALL_STAFF', createdAt: NOW },
    { id: 'arv-2', authRoleId: 'role-hr-pay', view: 'HR_SEE_ALL_STAFF', createdAt: NOW },
    { id: 'arv-3', authRoleId: 'role-hr-pay', view: 'HR_SEE_PAY', createdAt: NOW },
  ] as never);
  await db.insert(positions).values(POSITIONS.map(p => ({ ...p, createdAt: NOW, updatedAt: NOW })) as never);
  await db.insert(teachers).values([
    { id: 't-lee', name: 'Lee Lim', color: '#0891b2', branchIds: ['br-1'], positionId: 'P-ST', level: 1, isActive: true, createdAt: NOW, updatedAt: NOW },
    { id: 't-tina', name: 'Tina Tan', color: '#7c3aed', branchIds: ['br-1'], positionId: 'P-JT', level: 1, isActive: true, reportsToTeacherId: 't-lee', createdAt: NOW, updatedAt: NOW },
  ] as never);
  const u = (id: string, email: string, name: string, over: Record<string, unknown>) => activeUser({ id, email, name, role: 'USER', ...over });
  await db.insert(users).values([
    await u('u-tina', 'tina@kindertech.test', 'Tina Tan', { teacherId: 't-tina' }),
    await u('u-lee', 'lee@kindertech.test', 'Lee Lim', { teacherId: 't-lee', authRoleId: 'role-team-lead' }),
    await u('u-nora', 'nora@kindertech.test', 'Nora Noh', { authRoleId: 'role-hr-nopay' }),
    await u('u-hana', 'hana@kindertech.test', 'Hana Hassan', { authRoleId: 'role-hr-pay' }),
    await u('u-fiona', 'fiona@kindertech.test', 'Fiona Fong', { authRoleId: 'role-finance' }),
    await u('u-ada', 'ada@kindertech.test', 'Ada Admin', { role: 'ADMIN' }),
  ] as never);
  server = await startLiveServer();
  [tina, lee, nora, hana, fiona, ada] = await Promise.all(['tina', 'lee', 'nora', 'hana', 'fiona', 'ada'].map(n => signIn(server.base, `${n}@kindertech.test`, PASSWORD)));
}, 120_000);

afterAll(async () => {
  await server?.close();
  await pool.end();
});

/** The positions the career page shows: the ladder, then the current and the next position. */
const careerPositions = (body: { ladder: Record<string, unknown>[]; currentPosition: Record<string, unknown>; nextPosition: Record<string, unknown> }) =>
  [...body.ladder, body.currentPosition, body.nextPosition];

/** The pay fields a position in a reply carries, by position id — empty when it carries none. */
const payFieldsOf = (rows: Record<string, unknown>[]) =>
  Object.fromEntries(rows.map((r): [unknown, string[]] => [r.positionId, PAY_FIELDS.filter(f => f in r)]).filter(([, fields]) => fields.length > 0));

describe('Security — a position’s pay goes only to whoever may read pay', () => {
  it('sends a plain teacher and HR without pay every position without its basic salary, pay range or access role — but with its name and place', async () => {
    for (const [who, caller] of [['teacher', tina], ['HR without pay', nora]] as const) {
      const res = await caller.call('GET', '/api/salary/positions');
      expect(res.status, who).toBe(200);
      expect(payFieldsOf(res.body), who).toEqual({});
      expect(res.body.map((p: { positionId: string; name: string; titleWeight: number }) => [p.positionId, p.name, p.titleWeight]), who)
        .toEqual([['P-JT', 'Junior Teacher', 1], ['P-ST', 'Senior Teacher', 2], ['P-PR', 'Principal', 5]]);
    }
  });

  it('still sends an admin, Finance and HR with “See pay & salaries” every position whole — salary, pay range and access role', async () => {
    for (const [who, caller] of [['admin', ada], ['Finance', fiona], ['HR with pay', hana]] as const) {
      const res = await caller.call('GET', '/api/salary/positions');
      expect(res.status, who).toBe(200);
      expect(res.body.map((p: Record<string, unknown>) => [p.positionId, p.basicSalary, p.payRangeMin, p.payRangeMax, p.authRoleId]), who).toEqual([
        ['P-JT', 2500, 2400, 3600, 'role-teacher'],
        ['P-ST', 3200, 3000, 4500, 'role-teacher'],
        ['P-PR', 9000, 8000, 12000, 'role-principal'],
      ]);
    }
  });

  it('sends no list of positions with pay or access roles on the career page — to the teacher, HR with pay or an admin', async () => {
    for (const [who, caller] of [['the teacher', tina], ['HR with pay', hana], ['admin', ada]] as const) {
      const res = await caller.call('GET', '/api/teachers/t-tina/career-page');
      expect(res.status, who).toBe(200);
      expect(payFieldsOf(res.body.positions ?? []), who).toEqual({});
    }
  });

  it('sends no access role with the career page’s ladder, current position or next position — to the teacher, HR with pay or an admin', async () => {
    for (const [who, caller] of [['the teacher', tina], ['HR with pay', hana], ['admin', ada]] as const) {
      const res = await caller.call('GET', '/api/teachers/t-tina/career-page');
      expect(res.status, who).toBe(200);
      // Tina is a Junior Teacher: her ladder is Junior → Senior Teacher, and Senior Teacher is next.
      expect([res.body.currentPosition?.positionId, res.body.nextPosition?.positionId], who).toEqual(['P-JT', 'P-ST']);
      const shown = [...res.body.ladder, res.body.currentPosition, res.body.nextPosition] as Record<string, unknown>[];
      expect(shown.filter(p => 'authRoleId' in p).map(p => p.positionId), who).toEqual([]);
    }
  });

  it('keeps the basic salary and pay range on the teacher’s own career ladder, which My Pay and the career map show', async () => {
    const res = await tina.call('GET', '/api/teachers/t-tina/career-page');
    expect(res.status).toBe(200);
    expect(res.body.ladder.map((p: Record<string, unknown>) => [p.positionId, p.basicSalary, p.payRangeMin, p.payRangeMax]))
      .toEqual([['P-JT', 2500, 2400, 3600], ['P-ST', 3200, 3000, 4500]]);
  });

  it('sends a Team Lead without pay, reading someone in their team, and HR without pay, reading anyone, the career page’s ladder, current and next position without the basic salary or pay range', async () => {
    for (const [who, caller] of [['Team Lead without pay', lee], ['HR without pay', nora]] as const) {
      const res = await caller.call('GET', '/api/teachers/t-tina/career-page');
      expect(res.status, who).toBe(200);
      expect([res.body.currentPosition?.positionId, res.body.nextPosition?.positionId], who).toEqual(['P-JT', 'P-ST']);
      expect(payFieldsOf(careerPositions(res.body)), who).toEqual({});
    }
  });

  it('still sends HR with “See pay & salaries” and an admin the basic salary and pay range with someone’s career ladder, current and next position', async () => {
    for (const [who, caller] of [['HR with pay', hana], ['admin', ada]] as const) {
      const res = await caller.call('GET', '/api/teachers/t-tina/career-page');
      expect(res.status, who).toBe(200);
      expect(careerPositions(res.body).map(p => [p.positionId, p.basicSalary, p.payRangeMin, p.payRangeMax]), who).toEqual([
        ['P-JT', 2500, 2400, 3600], ['P-ST', 3200, 3000, 4500], ['P-JT', 2500, 2400, 3600], ['P-ST', 3200, 3000, 4500],
      ]);
    }
  });
});
