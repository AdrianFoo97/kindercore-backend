import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { placeholderTeachers, positions, scheduleBlocks, systemSettings, teachers, userAuthRoles, users } from '../../db/schema.js';
import { BRANCHES_SETTING } from '../../services/branches.logic.js';
import { LEGACY_STAFF_TO_PLAN_SETTING } from '../../db/migrationSql.logic.js';
import { malaysiaDate } from '../../services/staffAccess.service.js';
import { resetTables } from './testDb.js';
import { anonymous, signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// The Planner's Staff to plan (operations-planner.md BR-PLAN-53, 64 to 68, 75, 76; AC-PLAN-79 to 84, 89, 90, 93, 95; ADR 0041),
// over real HTTP: GET / PUT /api/planner/staff-to-plan. One tick per person (`Teacher.excludeFromPlanner`), the same at
// every branch. The list: every current staff member A–Z, with the position's NAME (never its id, grade or pay), branch
// names A–Z, the tick, and a Last Working Day only while it's ahead. Leavers, removed records and placeholders never show.
// Planners (the built-in Supervisor here) and admins only.
//
// Branches: X "Skudai", Y "Bukit Indah" (so names sort differently from ids). Positions (with pay): Assistant EI, Cook, Admin.
//   aina  — Assistant EI, at X and Y                 badrul — no position, at X
//   chong — Cook, at Y, NOT planned, leaving 30 Jun 2099   farah — Admin, no branch
//   dina  — left last year (Cook)                    ella — Assistant EI, at X, leaving 31 Dec 2099
//   gus   — a deleted position, at X and a deleted branch   rex — record removed
//   tod   — leaving today, at X                      a placeholder, "Teacher A"
// Aina and Chong carry a phone, date of birth and pay, so a leak would show.

const NOW = new Date('2026-01-01T00:00:00Z');
const X = 'branch-x';
const Y = 'branch-y';
const PAY = { titleWeight: 1.25, basicSalary: 2750, payRangeMin: 2600, payRangeMax: 3900 };
const PRIVATE = { phone: '0123456789', dob: new Date('1990-05-01'), isFixedSalary: true, fixedSalaryAmount: 4321, salaryType: 'fixed' };
const person = (id: string, name: string, over: Record<string, unknown> = {}) =>
  ({ id, name, color: '#7c3aed', positionId: 'P-AEI', branchIds: [X] as never, isActive: true, createdAt: NOW, updatedAt: NOW, ...over });
const staffRows = () => [
  person('aina', 'Aina', { ...PRIVATE, branchIds: [X, Y] as never }), // Skudai first in the record: the answer sorts it
  person('badrul', 'Badrul', { positionId: null }),
  person('chong', 'Chong', { ...PRIVATE, positionId: 'P-COOK', branchIds: [Y] as never, excludeFromPlanner: true, resignedAt: new Date('2099-06-30T02:00:00Z') }),
  person('farah', 'Farah', { positionId: 'P-ADMIN', branchIds: null }),
  person('dina', 'Dina', { positionId: 'P-COOK', resignedAt: new Date('2025-12-20T02:00:00Z') }),
  person('ella', 'Ella', { resignedAt: new Date('2099-12-31T02:00:00Z') }),
  person('gus', 'Gus', { positionId: 'P-GONE', branchIds: [X, 'branch-gone'] as never }),
  person('rex', 'Rex', { isActive: false }),
  person('tod', 'Tod', { resignedAt: new Date() }),
];

let server: LiveServer;
const as = {} as Record<'admin' | 'sam' | 'tina' | 'hrm' | 'nobody', Caller>;

type Person = { id: string; name: string; positionName: string | null; branches: string[]; branchIds: string[]; planned: boolean; lastDay: string | null };
type View = { people: Person[] };
type Skipped = { id: string; name: string; reason: 'left' | 'removed' };
const view = async (who: Caller = as.admin) => {
  const r = await who.call('GET', '/api/planner/staff-to-plan');
  expect(r.status).toBe(200);
  return r.body as View;
};
const save = (changes: unknown, who: Caller = as.admin) => who.call('PUT', '/api/planner/staff-to-plan', { changes });
/** Who is switched off in the database, by id. */
const offInDb = async () => (await db.select({ id: teachers.id }).from(teachers).where(eq(teachers.excludeFromPlanner, true))).map(t => t.id).sort();
const plannedIds = async (who: Caller = as.admin) => ((await who.call('GET', '/api/planner/staff')).body as { plannedIds: string[] }).plannedIds.slice().sort();
const reasonsOnBlocks = async () => ((await as.admin.call('GET', '/api/planner/staff')).body as { notPlanned: { id: string; reason: string }[] }).notPlanned
  .slice().sort((a, b) => a.id.localeCompare(b.id));

const resetStaff = async () => {
  await resetTables(teachers, placeholderTeachers, scheduleBlocks);
  await db.insert(teachers).values(staffRows() as never);
  await db.insert(placeholderTeachers).values({ id: 'ph-1', name: 'Teacher A', color: '#64748b', workStartMinute: 480, workEndMinute: 1080, createdAt: NOW } as never);
};

beforeAll(async () => {
  await resetTables(userAuthRoles, users);
  await db.insert(users).values(await Promise.all([
    activeUser({ id: 'u-admin', email: 'admin@kindertech.test', name: 'Aisyah Admin', role: 'ADMIN' }),
    activeUser({ id: 'u-sam', email: 'sam@kindertech.test', name: 'Sam Supervisor', role: 'USER', authRoleId: 'builtin:SUPERVISOR' }),
    activeUser({ id: 'u-tina', email: 'tina@kindertech.test', name: 'Tina', role: 'USER', authRoleId: 'builtin:TEACHER' }),
    activeUser({ id: 'u-hrm', email: 'hrm@kindertech.test', name: 'Hana', role: 'USER', authRoleId: 'builtin:HR_MANAGER' }),
  ]));
  server = await startLiveServer();
  for (const who of ['admin', 'sam', 'tina', 'hrm'] as const) as[who] = await signIn(server.base, `${who}@kindertech.test`, PASSWORD);
  as.nobody = anonymous(server.base);
}, 120_000);

beforeEach(async () => {
  await resetTables(positions);
  await db.delete(systemSettings).where(inArray(systemSettings.key, [BRANCHES_SETTING, LEGACY_STAFF_TO_PLAN_SETTING]));
  await db.insert(systemSettings).values({ id: 'set-branches', key: BRANCHES_SETTING, value: [{ id: X, name: 'Skudai', address: 'x' }, { id: Y, name: 'Bukit Indah', address: 'y' }] as never, updatedAt: NOW });
  await db.insert(positions).values([
    { positionId: 'P-AEI', name: 'Assistant EI', sortOrder: 1, ...PAY, createdAt: NOW, updatedAt: NOW },
    { positionId: 'P-COOK', name: 'Cook', sortOrder: 2, ...PAY, createdAt: NOW, updatedAt: NOW },
    { positionId: 'P-ADMIN', name: 'Admin', sortOrder: 3, ...PAY, createdAt: NOW, updatedAt: NOW },
  ] as never);
  await resetStaff();
});

afterAll(async () => {
  await db.delete(systemSettings).where(inArray(systemSettings.key, [BRANCHES_SETTING, LEGACY_STAFF_TO_PLAN_SETTING]));
  await resetTables(teachers, placeholderTeachers, scheduleBlocks, positions, userAuthRoles);
  await server?.close();
  await pool.end();
});

describe('Staff to plan — the list', () => {
  it('lists every current staff member A to Z with their tick, position name and branch names A to Z (AC-PLAN-95)', async () => {
    const v = await view(as.sam);
    expect(v.people.map(p => [p.name, p.positionName, p.branches, p.planned])).toEqual([
      ['Aina', 'Assistant EI', ['Bukit Indah', 'Skudai'], true],
      ['Badrul', null, ['Skudai'], true],
      ['Chong', 'Cook', ['Bukit Indah'], false],
      ['Ella', 'Assistant EI', ['Skudai'], true],
      ['Farah', 'Admin', [], true],
      ['Gus', null, ['Skudai'], true],
      ['Tod', 'Assistant EI', ['Skudai'], true],
    ]);
  });

  it('never lists someone who has left, a removed record or a placeholder (AC-PLAN-90, 95; Q32 (c))', async () => {
    const ids = (await view()).people.map(p => p.id);
    for (const gone of ['dina', 'rex', 'ph-1']) expect(ids, gone).not.toContain(gone);
  });

  it('gives no position for someone with none or whose position was deleted, and drops a branch that no longer exists', async () => {
    const byId = Object.fromEntries((await view()).people.map(p => [p.id, p]));
    expect([byId.badrul.positionName, byId.gus.positionName]).toEqual([null, null]);
    expect(byId.gus.branches).toEqual(['Skudai']);
    expect(byId.farah.branches).toEqual([]);
  });

  it('gives a Last Working Day only while it’s still ahead — for someone ticked or not — as a Malaysian date (AC-PLAN-95; BR-PLAN-76)', async () => {
    const days = Object.fromEntries((await view()).people.map(p => [p.id, p.lastDay]));
    expect(days).toEqual({
      aina: null, badrul: null, chong: '2099-06-30', ella: '2099-12-31', farah: null, gus: null, tod: malaysiaDate(new Date()),
    });
  });

  it('sends each person’s position name only — no position id, grade, pay, phone or date of birth — and the ids of only the branches that still exist (AC-PLAN-90, 95; FB-127)', async () => {
    const v = await view(as.sam);
    expect(Object.keys(v)).toEqual(['people']);
    for (const p of v.people) expect(Object.keys(p).sort(), p.id).toEqual(['branchIds', 'branches', 'id', 'lastDay', 'name', 'planned', 'positionName']);
    const text = JSON.stringify(v);
    for (const secret of ['P-AEI', 'P-COOK', 'positionId', 'basicSalary', 'payRange', 'titleWeight', '2750', '3900', '1.25',
      '0123456789', '1990', '4321', 'phone', 'dob', 'Salary', 'resignedAt', 'branch-gone', 'Dina', 'Rex', 'Teacher A']) {
      expect(text, secret).not.toContain(secret);
    }
    // The branch ids, so the pop-up keeps the editor's branch by id (FB-127): a branch that's gone is dropped.
    const ids = Object.fromEntries(v.people.map(p => [p.id, p.branchIds]));
    expect(ids).toMatchObject({ aina: [X, Y], gus: [X], farah: [] });
  });
});

describe('Staff to plan — saving it', () => {
  it('switching someone off takes them out of the Planner at once, and their working-copy blocks show why; on again puts them back (AC-PLAN-79, 83)', async () => {
    await db.insert(scheduleBlocks).values({ id: 'b-aina', weekDate: new Date('2000-01-03T00:00:00Z'), dayOfWeek: 0, startMinute: 480, durationMinutes: 60, teacherId: 'aina', createdAt: NOW, updatedAt: NOW } as never);
    expect(await plannedIds()).toContain('aina');
    const off = await save([{ teacherId: 'aina', planned: false }], as.sam);
    expect(off.status).toBe(200);
    expect(off.body.skipped).toEqual([]);
    expect((off.body as View).people.find(p => p.id === 'aina')?.planned).toBe(false);
    expect(await plannedIds(as.sam)).not.toContain('aina');
    expect(await reasonsOnBlocks()).toEqual([{ id: 'aina', reason: 'excluded' }]);
    // Ticked again: back in the Planner, and the block no longer breaks a rule.
    const on = await save([{ teacherId: 'aina', planned: true }], as.sam);
    expect(on.status).toBe(200);
    expect(await plannedIds(as.sam)).toContain('aina');
    expect(await reasonsOnBlocks()).toEqual([]);
  });

  it('saves several changes in one go — some off, some on — and touches nobody else', async () => {
    const r = await save([{ teacherId: 'badrul', planned: false }, { teacherId: 'chong', planned: true }, { teacherId: 'farah', planned: false }]);
    expect(r.status).toBe(200);
    expect(await offInDb()).toEqual(['badrul', 'farah']);
    expect(await plannedIds()).toEqual(['aina', 'chong', 'ella', 'gus', 'tod']);
  });

  it('sends a change that’s already so without complaint — nothing else moves', async () => {
    const r = await save([{ teacherId: 'chong', planned: false }, { teacherId: 'aina', planned: true }]);
    expect(r.status).toBe(200);
    expect(await offInDb()).toEqual(['chong']);
  });

  it('allows switching everyone off — then nobody is planned', async () => {
    const everyone = (await view()).people.map(p => ({ teacherId: p.id, planned: false }));
    expect((await save(everyone)).status).toBe(200);
    expect(await plannedIds()).toEqual([]);
  });

  it('skips someone who left or was removed meanwhile, saves the rest, and says who wasn’t changed (AC-PLAN-93; BR-PLAN-75)', async () => {
    const r = await save([{ teacherId: 'aina', planned: false }, { teacherId: 'dina', planned: false }, { teacherId: 'rex', planned: false }]);
    expect(r.status).toBe(200);
    expect((r.body.skipped as Skipped[]).slice().sort((a, b) => a.id.localeCompare(b.id))).toEqual([
      { id: 'dina', name: 'Dina', reason: 'left' }, { id: 'rex', name: 'Rex', reason: 'removed' },
    ]);
    expect(await offInDb()).toEqual(['aina', 'chong']);
    // The list sent back is the fresh one: still no leaver or removed record in it.
    expect((r.body as View).people.map(p => p.id)).not.toContain('dina');
  });

  it('skips someone whose last day passed meanwhile even when the change is to tick them, so a leaver is never changed', async () => {
    await db.update(teachers).set({ excludeFromPlanner: true }).where(eq(teachers.id, 'dina'));
    const r = await save([{ teacherId: 'dina', planned: true }]);
    expect([r.status, r.body.skipped]).toEqual([200, [{ id: 'dina', name: 'Dina', reason: 'left' }]]);
    expect(await offInDb()).toEqual(['chong', 'dina']);
  });

  it('refuses a placeholder’s id or an id with no staff record — with “Not a staff member.” — and saves none of the changes', async () => {
    for (const bad of ['ph-1', 'no-such-person']) {
      const r = await save([{ teacherId: 'aina', planned: false }, { teacherId: bad, planned: false }]);
      expect([r.status, r.body.message], bad).toEqual([400, 'Not a staff member.']);
    }
    expect(await offInDb()).toEqual(['chong']);
  });

  it('refuses anything but a list of 1 to 500 changes, each person once, in the right shape — and changes nothing', async () => {
    const many = Array.from({ length: 501 }, (_, i) => ({ teacherId: `t-${i}`, planned: false }));
    for (const [label, body] of [
      ['no changes', { changes: [] }], ['no body', {}], ['not a list', { changes: { teacherId: 'aina', planned: false } }],
      ['501 changes', { changes: many }], ['the same person twice', { changes: [{ teacherId: 'aina', planned: false }, { teacherId: 'aina', planned: true }] }],
      ['planned not true or false', { changes: [{ teacherId: 'aina', planned: 'no' }] }], ['no planned', { changes: [{ teacherId: 'aina' }] }],
      ['an empty id', { changes: [{ teacherId: '', planned: false }] }], ['an id too long', { changes: [{ teacherId: 'x'.repeat(37), planned: false }] }],
      ['an id that isn’t text', { changes: [{ teacherId: 7, planned: false }] }],
      ['an extra field on a change', { changes: [{ teacherId: 'aina', planned: false, positionId: 'P-COOK' }] }],
      ['an extra field on the body', { changes: [{ teacherId: 'aina', planned: false }], unplannedPositionIds: ['P-COOK'] }],
      ['the old position shape', { unplannedPositionIds: ['P-COOK'], noPositionPlanned: true }],
    ] as const) {
      expect((await as.admin.call('PUT', '/api/planner/staff-to-plan', body)).status, label).toBe(400);
    }
    expect(await offInDb()).toEqual(['chong']);
  });

  it('keeps both of two planners’ changes made at the same moment on different people — neither undoes the other (AC-PLAN-93)', async () => {
    for (let round = 0; round < 4; round++) {
      await resetStaff();
      const [a, b] = await Promise.all([
        save([{ teacherId: 'aina', planned: false }, { teacherId: 'chong', planned: true }], as.sam),
        save([{ teacherId: 'badrul', planned: false }], as.admin),
      ]);
      expect([a.status, b.status], `round ${round}`).toEqual([200, 200]);
      expect(await offInDb(), `round ${round}`).toEqual(['aina', 'badrul']);
    }
  }, 60_000);

  it('lets the later save win when two planners change the same person', async () => {
    await save([{ teacherId: 'aina', planned: false }], as.sam);
    await save([{ teacherId: 'aina', planned: true }], as.admin);
    expect(await offInDb()).toEqual(['chong']);
  });

  it('changes nothing else on the staff record — position, branches and access stay as they were (AC-PLAN-80)', async () => {
    const [before] = await db.select().from(teachers).where(eq(teachers.id, 'aina'));
    await save([{ teacherId: 'aina', planned: false }]);
    const [after] = await db.select().from(teachers).where(eq(teachers.id, 'aina'));
    expect({ ...after, excludeFromPlanner: before.excludeFromPlanner }).toEqual(before);
    expect(after.excludeFromPlanner).toBe(true);
  });

  it('records nobody as having changed it — the answer carries no “changed by” (AC-PLAN-93)', async () => {
    const r = await save([{ teacherId: 'aina', planned: false }], as.sam);
    expect(Object.keys(r.body).sort()).toEqual(['people', 'skipped']);
    expect(JSON.stringify(r.body)).not.toContain('Sam');
  });
});

describe('Staff to plan — HR’s staff record never changes it (AC-PLAN-81, 82, 89)', () => {
  it('ignores a tick sent with an HR staff-record save', async () => {
    const r = await as.admin.call('PUT', '/api/planner/teachers/aina', { name: 'Aina', excludeFromPlanner: true });
    expect(r.status).toBe(200);
    const r2 = await as.admin.call('PUT', '/api/planner/teachers/chong', { name: 'Chong', excludeFromPlanner: false });
    expect(r2.status).toBe(200);
    expect(await offInDb()).toEqual(['chong']);
  });

  it('keeps someone planned — or not — when HR gives them a position, changes it or takes it away', async () => {
    for (const [id, positionId] of [['aina', 'P-ADMIN'], ['badrul', 'P-COOK'], ['farah', null], ['chong', 'P-AEI']] as const) {
      expect((await as.admin.call('PUT', `/api/planner/teachers/${id}`, { positionId })).status, id).toBe(200);
    }
    expect(await offInDb()).toEqual(['chong']);
    expect(await plannedIds()).toEqual(['aina', 'badrul', 'ella', 'farah', 'gus', 'tod']);
  });

  it('starts someone HR adds as planned — even if the form sends a tick', async () => {
    const r = await as.admin.call('POST', '/api/planner/teachers', { name: 'Mira New', color: '#22c55e', reportsToTeacherId: 'aina', branchIds: [X], excludeFromPlanner: true });
    expect(r.status).toBe(201);
    const mira = (await view()).people.find(p => p.name === 'Mira New');
    expect(mira?.planned).toBe(true);
    expect(await plannedIds()).toContain(mira!.id);
  });

  it('brings a leaver back with the tick they left with when HR clears their Last Working Day (AC-PLAN-82)', async () => {
    await db.update(teachers).set({ resignedAt: new Date('2025-12-20T02:00:00Z') }).where(eq(teachers.id, 'chong')); // left, not planned
    expect((await as.admin.call('PUT', '/api/planner/teachers/chong', { resignedAt: null })).status).toBe(200);
    expect((await as.admin.call('PUT', '/api/planner/teachers/dina', { resignedAt: null })).status).toBe(200); // left, planned
    const ticks = Object.fromEntries((await view()).people.map(p => [p.id, p.planned]));
    expect([ticks.chong, ticks.dina]).toEqual([false, true]);
  });
});

describe('Staff to plan — who may see and change it (AC-PLAN-84)', () => {
  it('is for planners and admins only — a teacher, an HR Manager and nobody are refused, and nothing changes', async () => {
    for (const [who, status] of [['nobody', 401], ['tina', 403], ['hrm', 403]] as const) {
      expect((await as[who].call('GET', '/api/planner/staff-to-plan')).status, who).toBe(status);
      expect((await save([{ teacherId: 'aina', planned: false }], as[who])).status, who).toBe(status);
    }
    expect(await offInDb()).toEqual(['chong']);
    expect((await as.sam.call('GET', '/api/planner/staff-to-plan')).status).toBe(200);
    expect((await save([{ teacherId: 'aina', planned: false }], as.sam)).status).toBe(200);
  });

  it('never sends a leftover old position setting through the general settings, and no one can change it there', async () => {
    await db.insert(systemSettings).values({ id: 'set-stp', key: LEGACY_STAFF_TO_PLAN_SETTING, value: { unplannedPositionIds: ['P-AEI'], noPositionPlanned: false } as never, updatedAt: NOW });
    for (const who of ['tina', 'sam'] as const) {
      const all = (await as[who].call('GET', '/api/settings')).body as Record<string, unknown>;
      expect(Object.keys(all), who).not.toContain(LEGACY_STAFF_TO_PLAN_SETTING);
    }
    expect((await as.sam.call('PATCH', `/api/settings/${LEGACY_STAFF_TO_PLAN_SETTING}`, { value: [] })).status).toBe(403);
    // And it no longer decides anything: Assistant EIs and staff with no position, unticked in it, stay planned.
    expect(await plannedIds()).toEqual(['aina', 'badrul', 'ella', 'farah', 'gus', 'tod']);
  });
});
