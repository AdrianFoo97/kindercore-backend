import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { db, pool } from '../../db/client.js';
import { authRoleModules, authRoleViews, authRoles, careerRecords, departments, levelIncentives, positions, teachers, userAuthRoles, users } from '../../db/schema.js';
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
  // Extra roles too: another file's leftover (e.g. u-pat as Principal in the finance publish tests) would give pay here.
  await resetTables(userAuthRoles, users, teachers, positions, departments, authRoleViews, authRoleModules, authRoles);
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

// Level incentives (ADR 0096): GET /api/salary/level-incentives gives whoever seesPayroll the whole matrix, and anyone
// else only the rows for the positions on their OWN career ladder — taken from their linked staff record, never the
// address. No staff record, or no position: none. Two departments, each with a head:
//   Academic: Junior Teacher → Senior Teacher → Supervisor (head) — Tina (Junior) and Lee (Senior, a Team Lead) are on it.
//   Office:   Office Assistant → Office Manager (head) — Olive (HR without pay, an Office Assistant) is on it.
// The Principal (Management) is on neither ladder. Pat is on the staff list with no position; Nora has no staff record.
// Otto, an Office Manager, reports to Lee: Lee's team reaches another ladder, which Lee still doesn't get.
// Cora is a Cook (Kitchen, no career path): her position is off every ladder but has level incentives, which her pay uses.
// Max is paid as a Junior Teacher today, with a move to Office Assistant recorded for a later date: his staff record already
// says Office Assistant, but his pay stays on Junior Teacher until that date.
describe('Security — level incentives: the whole matrix to pay readers, otherwise only your own ladder (ADR 0096)', () => {
  const MATRIX: [string, number, number][] = [
    ['P-JT', 1, 50], ['P-JT', 2, 100], ['P-ST', 1, 150], ['P-ST', 2, 200], ['P-SV', 1, 300],
    ['P-OA', 1, 40], ['P-OM', 1, 250], ['P-PR', 1, 500], ['P-CK', 1, 30], ['P-CK', 2, 60],
  ];
  const ACADEMIC_LADDER = MATRIX.filter(([p]) => ['P-JT', 'P-ST', 'P-SV'].includes(p));
  const OFFICE_LADDER = MATRIX.filter(([p]) => ['P-OA', 'P-OM'].includes(p));
  let olive: Caller, pat: Caller, alan: Caller, cora: Caller, max: Caller;

  beforeAll(async () => {
    await db.insert(departments).values([
      { departmentId: 'ACADEMIC', name: 'Academic', sortOrder: 1, headPositionId: 'P-SV', createdAt: NOW, updatedAt: NOW },
      { departmentId: 'OFFICE', name: 'Office', sortOrder: 2, headPositionId: 'P-OM', createdAt: NOW, updatedAt: NOW },
      { departmentId: 'MGMT', name: 'Management', sortOrder: 3, createdAt: NOW, updatedAt: NOW },
      { departmentId: 'KITCHEN', name: 'Kitchen', sortOrder: 4, hasCareerPath: false, createdAt: NOW, updatedAt: NOW },
    ] as never);
    await db.insert(positions).values([
      { positionId: 'P-SV', departmentId: 'ACADEMIC', name: 'Supervisor', titleWeight: 3, basicSalary: 4500, payRangeMin: 4200, payRangeMax: 5600, sortOrder: 4, inCareerProgression: true },
      { positionId: 'P-OA', departmentId: 'OFFICE', name: 'Office Assistant', titleWeight: 1, basicSalary: 2200, payRangeMin: 2000, payRangeMax: 2800, sortOrder: 5, inCareerProgression: true },
      { positionId: 'P-OM', departmentId: 'OFFICE', name: 'Office Manager', titleWeight: 2, basicSalary: 3800, payRangeMin: 3500, payRangeMax: 4800, sortOrder: 6, inCareerProgression: true },
      { positionId: 'P-CK', departmentId: 'KITCHEN', name: 'Cook', titleWeight: 1, basicSalary: 2000, payRangeMin: 1800, payRangeMax: 2500, sortOrder: 7, inCareerProgression: false },
    ].map(p => ({ ...p, createdAt: NOW, updatedAt: NOW })) as never);
    await resetTables(levelIncentives);
    await db.insert(levelIncentives).values(MATRIX.map(([positionId, level, amount], i) => ({ id: `li-${i}`, positionId, level, amount, updatedAt: NOW })));
    await db.insert(authRoles).values({ id: 'role-analysis', name: 'analysis', createdAt: NOW, updatedAt: NOW } as never);
    await db.insert(authRoleModules).values({ id: 'arm-5', authRoleId: 'role-analysis', module: 'ANALYSIS', createdAt: NOW } as never);
    await db.insert(teachers).values([
      { id: 't-olive', name: 'Olive Ong', color: '#16a34a', branchIds: ['br-1'], positionId: 'P-OA', level: 1, isActive: true, createdAt: NOW, updatedAt: NOW },
      { id: 't-pat', name: 'Pat Png', color: '#db2777', branchIds: ['br-1'], positionId: null, level: 1, isActive: true, createdAt: NOW, updatedAt: NOW },
      { id: 't-otto', name: 'Otto Ooi', color: '#ca8a04', branchIds: ['br-1'], positionId: 'P-OM', level: 1, isActive: true, reportsToTeacherId: 't-lee', createdAt: NOW, updatedAt: NOW },
      { id: 't-cora', name: 'Cora Chin', color: '#ea580c', branchIds: ['br-1'], positionId: 'P-CK', level: 1, isActive: true, createdAt: NOW, updatedAt: NOW },
      { id: 't-max', name: 'Max Mah', color: '#4f46e5', branchIds: ['br-1'], positionId: 'P-OA', level: 1, isActive: true, createdAt: NOW, updatedAt: NOW },
    ] as never);
    // Max's steps: Junior Teacher since 2025, Office Assistant from 2099 — the staff record already shows the latest step.
    await resetTables(careerRecords);
    await db.insert(careerRecords).values([
      { id: 'cr-max-1', teacherId: 't-max', positionId: 'P-JT', level: 1, effectiveDate: new Date('2025-01-01T00:00:00Z'), createdAt: new Date('2025-01-01T00:00:00Z') },
      { id: 'cr-max-2', teacherId: 't-max', positionId: 'P-OA', level: 1, effectiveDate: new Date('2099-01-01T00:00:00Z'), createdAt: NOW },
    ]);
    const u = (id: string, email: string, name: string, over: Record<string, unknown>) => activeUser({ id, email, name, role: 'USER', ...over });
    await db.insert(users).values([
      await u('u-olive', 'olive@kindertech.test', 'Olive Ong', { teacherId: 't-olive', authRoleId: 'role-hr-nopay' }),
      await u('u-pat', 'pat@kindertech.test', 'Pat Png', { teacherId: 't-pat' }),
      await u('u-alan', 'alan@kindertech.test', 'Alan Analyst', { authRoleId: 'role-analysis' }),
      await u('u-cora', 'cora@kindertech.test', 'Cora Chin', { teacherId: 't-cora' }),
      await u('u-max', 'max@kindertech.test', 'Max Mah', { teacherId: 't-max' }),
    ] as never);
    [olive, pat, alan, cora, max] = await Promise.all(['olive', 'pat', 'alan', 'cora', 'max'].map(n => signIn(server.base, `${n}@kindertech.test`, PASSWORD)));
  }, 120_000);

  afterAll(async () => { await resetTables(levelIncentives, careerRecords); });

  /** The rows a caller is sent, as [position, level, amount], in a fixed order. */
  const incentivesFor = async (caller: Caller, path = '/api/salary/level-incentives') => {
    const res = await caller.call('GET', path);
    expect(res.status).toBe(200);
    return (res.body as { positionId: string; level: number; amount: number }[])
      .map((r): [string, number, number] => [r.positionId, r.level, r.amount])
      .sort((a, b) => a[0].localeCompare(b[0]) || a[1] - b[1]);
  };
  const sorted = (rows: [string, number, number][]) => [...rows].sort((a, b) => a[0].localeCompare(b[0]) || a[1] - b[1]);

  it('sends a plain teacher only the level incentives of their own career ladder — none from another department or above it', async () => {
    expect(await incentivesFor(tina)).toEqual(sorted(ACADEMIC_LADDER));
  });

  it('takes the ladder from the teacher’s own staff record, never the address — asking for another department’s position changes nothing', async () => {
    expect(await incentivesFor(tina, '/api/salary/level-incentives?positionId=P-OM&teacherId=t-olive')).toEqual(sorted(ACADEMIC_LADDER));
  });

  it('sends a Team Lead without pay and HR without “See pay & salaries” only their own ladder’s level incentives — not their team’s or anyone else’s', async () => {
    expect(await incentivesFor(lee), 'Team Lead without pay').toEqual(sorted(ACADEMIC_LADDER));
    expect(await incentivesFor(olive), 'HR without pay').toEqual(sorted(OFFICE_LADDER));
  });

  it('sends a staff member on a position off every career path that position’s level incentives — the ones their own pay uses', async () => {
    expect(await incentivesFor(cora)).toEqual(sorted(MATRIX.filter(([p]) => p === 'P-CK')));
  });

  it('sends a staff member with a move to another department recorded for a later date the level incentives of the position they are paid on now, as well as their new ladder’s', async () => {
    expect(await incentivesFor(max)).toEqual(sorted(MATRIX.filter(([p]) => ['P-JT', 'P-OA', 'P-OM'].includes(p))));
  });

  it('still sends an admin, Finance, Analysis and HR with “See pay & salaries” the whole level-incentive matrix', async () => {
    for (const [who, caller] of [['admin', ada], ['Finance', fiona], ['Analysis', alan], ['HR with pay', hana]] as const) {
      expect(await incentivesFor(caller), who).toEqual(sorted(MATRIX));
    }
  });

  it('sends no level incentives to a signed-in account with no staff record, or to a staff member with no position', async () => {
    expect(await incentivesFor(nora), 'no staff record').toEqual([]);
    expect(await incentivesFor(pat), 'no position').toEqual([]);
  });

  it('sends a staff member with no position no salary or pay range on their own career page', async () => {
    const res = await pat.call('GET', '/api/teachers/t-pat/career-page');
    expect(res.status).toBe(200);
    const shown = [...res.body.ladder, res.body.currentPosition, res.body.nextPosition].filter(Boolean) as Record<string, unknown>[];
    expect(shown.length, 'the career map still shows the path').toBeGreaterThan(0);
    expect(payFieldsOf(shown)).toEqual({});
  });
});
