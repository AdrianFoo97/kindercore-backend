import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { departments, placeholderTeachers, positions, systemSettings, teachers, userAuthRoles, users } from '../../db/schema.js';
import { STAFF_TO_PLAN_SETTING } from '../../services/planner/plannerStaff.logic.js';
import { resetTables } from './testDb.js';
import { anonymous, signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Settings → Operations → Staff to plan (operations-planner.md BR-PLAN-64 to 68; AC-PLAN-79, 81, 82, 84, 90; ADR 0039), over
// real HTTP: GET / PUT /api/planner/staff-to-plan. One school-wide list of positions (and "No position"), each with a tick;
// only the unticked are stored, so with nothing saved — or a position added later — everything is ticked. Counts only,
// never staff or pay. Planners (the built-in Supervisor here) and admins only.
//
// Departments: Academic (first), Kitchen. Positions: Teacher (Academic), Cook (Kitchen), Principal (Academic, nobody in it).
// Staff: Amy, Fay (leaves 2099), Tod (leaves today) — teachers; Lea — a teacher who left; Rex — removed; Kim, Kai (leaves
// 2099) — cooks; Noa — no position; Orv — a position that was deleted. A placeholder, which is never counted.

const NOW = new Date('2026-01-01T00:00:00Z');
const PAY = { titleWeight: 1.25, basicSalary: 2750, payRangeMin: 2600, payRangeMax: 3900 };
const person = (id: string, name: string, over: Record<string, unknown> = {}) =>
  ({ id, name, color: '#7c3aed', positionId: 'P-TCH', isActive: true, createdAt: NOW, updatedAt: NOW, ...over });

let server: LiveServer;
const as = {} as Record<'admin' | 'sam' | 'tina' | 'hrm' | 'nobody', Caller>;

type View = {
  departments: { id: string; name: string }[];
  positions: { id: string; name: string; departmentId: string | null; planned: boolean; staffCount: number }[];
  noPosition: { planned: boolean; staffCount: number };
  lastChanged: { byName: string; at: string } | null;
};
const view = async (who: Caller = as.admin) => {
  const r = await who.call('GET', '/api/planner/staff-to-plan');
  expect(r.status).toBe(200);
  return r.body as View;
};
const ticks = (v: View) => Object.fromEntries([...v.positions.map(p => [p.id, p.planned]), ['none', v.noPosition.planned]]);
const stored = async () => {
  const rows = await db.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, STAFF_TO_PLAN_SETTING));
  return rows.map(r => (typeof r.value === 'string' ? JSON.parse(r.value) : r.value) as Record<string, unknown>);
};
const save = (body: unknown, who: Caller = as.admin) => who.call('PUT', '/api/planner/staff-to-plan', body);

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
  await resetTables(teachers, placeholderTeachers, positions, departments);
  await db.delete(systemSettings).where(eq(systemSettings.key, STAFF_TO_PLAN_SETTING));
  await db.insert(departments).values([
    { departmentId: 'KITCHEN', name: 'Kitchen', sortOrder: 2, createdAt: NOW, updatedAt: NOW },
    { departmentId: 'ACADEMIC', name: 'Academic', sortOrder: 1, createdAt: NOW, updatedAt: NOW },
  ] as never);
  await db.insert(positions).values([
    { positionId: 'P-COOK', name: 'Cook', departmentId: 'KITCHEN', sortOrder: 3, ...PAY, createdAt: NOW, updatedAt: NOW },
    { positionId: 'P-TCH', name: 'Teacher', departmentId: 'ACADEMIC', sortOrder: 1, ...PAY, createdAt: NOW, updatedAt: NOW },
    { positionId: 'P-PRIN', name: 'Principal', departmentId: 'ACADEMIC', sortOrder: 2, ...PAY, createdAt: NOW, updatedAt: NOW },
  ] as never);
  await db.insert(teachers).values([
    person('amy', 'Amy'), person('fay', 'Fay', { resignedAt: new Date('2099-12-31T02:00:00Z') }), person('tod', 'Tod', { resignedAt: new Date() }),
    person('lea', 'Lea', { resignedAt: new Date('2026-01-15T02:00:00Z') }), person('rex', 'Rex', { isActive: false }),
    person('kim', 'Kim', { positionId: 'P-COOK' }), person('kai', 'Kai', { positionId: 'P-COOK', resignedAt: new Date('2099-06-30T02:00:00Z') }),
    person('noa', 'Noa', { positionId: null }), person('orv', 'Orv', { positionId: 'P-GONE' }),
  ] as never);
  await db.insert(placeholderTeachers).values({ id: 'ph-1', name: 'Teacher A', color: '#64748b', workStartMinute: 480, workEndMinute: 1080, createdAt: NOW } as never);
});

afterAll(async () => {
  await db.delete(systemSettings).where(eq(systemSettings.key, STAFF_TO_PLAN_SETTING));
  await resetTables(teachers, placeholderTeachers, positions, departments, userAuthRoles);
  await server?.close();
  await pool.end();
});

describe('Staff to plan — the list', () => {
  it('with nothing saved, ticks every position and “No position” — and a position added later starts ticked (AC-PLAN-82; Q25)', async () => {
    const v = await view();
    expect(ticks(v)).toEqual({ 'P-TCH': true, 'P-PRIN': true, 'P-COOK': true, none: true });
    expect(v.lastChanged).toBeNull();
    // Cooks unticked, then HR adds a Nanny position: it's ticked, and the cooks stay unticked.
    expect((await save({ unplannedPositionIds: ['P-COOK'], noPositionPlanned: true })).status).toBe(200);
    await db.insert(positions).values({ positionId: 'P-NAN', name: 'Nanny', departmentId: 'KITCHEN', sortOrder: 4, createdAt: NOW, updatedAt: NOW } as never);
    expect(ticks(await view())).toEqual({ 'P-TCH': true, 'P-PRIN': true, 'P-COOK': false, 'P-NAN': true, none: true });
  });

  it('lists departments and positions in their Settings order', async () => {
    const v = await view();
    expect(v.departments).toEqual([{ id: 'ACADEMIC', name: 'Academic' }, { id: 'KITCHEN', name: 'Kitchen' }]);
    expect(v.positions.map(p => [p.id, p.name, p.departmentId])).toEqual([['P-TCH', 'Teacher', 'ACADEMIC'], ['P-PRIN', 'Principal', 'ACADEMIC'], ['P-COOK', 'Cook', 'KITCHEN']]);
  });

  it('counts current staff in each position — a future leaver counts; leavers, removed records and placeholders don’t; no position and a deleted one count under “No position”', async () => {
    const v = await view();
    expect(Object.fromEntries(v.positions.map(p => [p.id, p.staffCount]))).toEqual({ 'P-TCH': 3, 'P-PRIN': 0, 'P-COOK': 2 });
    expect(v.noPosition.staffCount).toBe(2);
  });

  it('sends counts only — no pay, no staff names or ids, no Last Working Days (AC-PLAN-90)', async () => {
    const v = await view();
    for (const p of v.positions) expect(Object.keys(p).sort()).toEqual(['departmentId', 'id', 'name', 'planned', 'staffCount']);
    expect(Object.keys(v).sort()).toEqual(['departments', 'lastChanged', 'noPosition', 'positions']);
    const text = JSON.stringify(v);
    for (const secret of ['basicSalary', 'payRange', 'titleWeight', '2750', '3900', '1.25', 'Amy', 'Kim', 'Lea', '"amy"', 'resignedAt', '2099', 'Teacher A']) {
      expect(text, secret).not.toContain(secret);
    }
  });
});

describe('Staff to plan — saving it', () => {
  it('stores only the unticked positions, says who changed it, and the Planner follows at once (AC-PLAN-79, 81)', async () => {
    const r = await save({ unplannedPositionIds: ['P-COOK'], noPositionPlanned: false }, as.sam);
    expect(r.status).toBe(200);
    expect(ticks(r.body as View)).toEqual({ 'P-TCH': true, 'P-PRIN': true, 'P-COOK': false, none: false });
    expect((r.body as View).lastChanged).toEqual({ byName: 'Sam Supervisor', at: expect.stringMatching(/^\d{4}-\d\d-\d\dT/) });
    expect(await stored()).toEqual([expect.objectContaining({ unplannedPositionIds: ['P-COOK'], noPositionPlanned: false, changedByName: 'Sam Supervisor' })]);
    // The Planner's list changes with it: cooks, Noa and Orv are out.
    const planned = ((await as.sam.call('GET', '/api/planner/staff')).body as { plannedIds: string[] }).plannedIds.slice().sort();
    expect(planned).toEqual(['amy', 'fay', 'tod']);
    // Ticking them again puts them back.
    await save({ unplannedPositionIds: [], noPositionPlanned: true }, as.sam);
    expect(((await as.sam.call('GET', '/api/planner/staff')).body as { plannedIds: string[] }).plannedIds.slice().sort()).toEqual(['amy', 'fay', 'kai', 'kim', 'noa', 'orv', 'tod']);
  });

  it('keeps one saved setting however often it’s saved — the last save wins', async () => {
    await save({ unplannedPositionIds: ['P-COOK'], noPositionPlanned: true });
    await save({ unplannedPositionIds: ['P-PRIN', 'P-PRIN'], noPositionPlanned: true }, as.sam);
    expect(await stored()).toEqual([expect.objectContaining({ unplannedPositionIds: ['P-PRIN'], changedByName: 'Sam Supervisor' })]);
    expect((await view()).lastChanged?.byName).toBe('Sam Supervisor');
  });

  it('allows unticking everything — then nobody is planned', async () => {
    const r = await save({ unplannedPositionIds: ['P-TCH', 'P-PRIN', 'P-COOK'], noPositionPlanned: false });
    expect(ticks(r.body as View)).toEqual({ 'P-TCH': false, 'P-PRIN': false, 'P-COOK': false, none: false });
    expect(((await as.admin.call('GET', '/api/planner/staff')).body as { plannedIds: string[] }).plannedIds).toEqual([]);
  });

  it('refuses a position that was deleted meanwhile, says to save again, and keeps what was saved', async () => {
    await save({ unplannedPositionIds: ['P-COOK'], noPositionPlanned: true });
    const r = await save({ unplannedPositionIds: ['P-COOK', 'P-GONE'], noPositionPlanned: false });
    expect([r.status, r.body.message]).toEqual([400, 'A position was deleted meanwhile — the list is updated, so save again.']);
    expect(await stored()).toEqual([expect.objectContaining({ unplannedPositionIds: ['P-COOK'], noPositionPlanned: true })]);
  });

  it('drops a deleted position’s old tick on the next save — it’s never shown or kept', async () => {
    await db.insert(systemSettings).values({ id: 'set-stp', key: STAFF_TO_PLAN_SETTING, value: { unplannedPositionIds: ['P-GONE', 'P-COOK'], noPositionPlanned: true } as never, updatedAt: NOW });
    expect((await view()).positions.map(p => p.id)).not.toContain('P-GONE');
    await save({ unplannedPositionIds: ['P-COOK'], noPositionPlanned: true });
    expect((await stored())[0].unplannedPositionIds).toEqual(['P-COOK']);
  });

  it('refuses anything but the two fields, in the right shape, and changes nothing', async () => {
    for (const body of [
      {}, { unplannedPositionIds: ['P-COOK'] }, { unplannedPositionIds: 'P-COOK', noPositionPlanned: true },
      { unplannedPositionIds: ['P-COOK'], noPositionPlanned: 'yes' }, { unplannedPositionIds: ['P-TOO-LONG-ID'], noPositionPlanned: true },
      { unplannedPositionIds: [], noPositionPlanned: true, changedByName: 'Someone else' },
    ]) {
      expect((await save(body)).status, JSON.stringify(body)).toBe(400);
    }
    expect(await stored()).toEqual([]);
  });
});

describe('Staff to plan — who may see and change it (AC-PLAN-84)', () => {
  it('is for planners and admins only — a teacher, an HR Manager and nobody are refused, and nothing changes', async () => {
    for (const [who, status] of [['nobody', 401], ['tina', 403], ['hrm', 403]] as const) {
      expect((await as[who].call('GET', '/api/planner/staff-to-plan')).status, who).toBe(status);
      expect((await save({ unplannedPositionIds: ['P-TCH'], noPositionPlanned: false }, as[who])).status, who).toBe(status);
    }
    expect(await stored()).toEqual([]);
    expect((await as.sam.call('GET', '/api/planner/staff-to-plan')).status).toBe(200);
  });

  it('can’t be read or changed through the general settings — not even by a Supervisor', async () => {
    await save({ unplannedPositionIds: ['P-COOK'], noPositionPlanned: true });
    for (const who of ['tina', 'sam'] as const) {
      const all = (await as[who].call('GET', '/api/settings')).body as Record<string, unknown>;
      expect(Object.keys(all), who).not.toContain(STAFF_TO_PLAN_SETTING);
    }
    const patch = await as.sam.call('PATCH', `/api/settings/${STAFF_TO_PLAN_SETTING}`, { value: [] });
    expect(patch.status).toBe(403);
    expect((await stored())[0]).toEqual(expect.objectContaining({ unplannedPositionIds: ['P-COOK'] }));
  });
});
