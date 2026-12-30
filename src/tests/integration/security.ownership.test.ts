import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  users, teachers, positions, authRoles, authRoleModules, authRoleViews, rewardRedemptions, pointsTransactions,
} from '../../db/schema.js';
import { selfOrModule, requireAnyModule } from '../../middlewares/auth.middleware.js';
import { pointsGranter } from '../../middlewares/teamAccess.middleware.js';
import { getTeachers, updateTeacher } from '../../controllers/planner.controller.js';
import { grantPoints } from '../../controllers/points.controller.js';
import { getRedemption } from '../../controllers/redemptions.controller.js';
import { resetTables } from './testDb.js';
import { reqWith, res, nextSpy } from './http.js';
import { authRoleRows, moduleRows, viewRows, positionRows, teacherRows, userRows, USER_ID } from '../fixtures/permissions.js';

// "Your own record, not someone else's" — against the real (test) DB.
// Fixtures (../fixtures/permissions.ts):
//   u-teacher → teacher t-1, no HR      u-office → HR module, no teacher
//   u-both    → HR module + teacher t-2 u-nobody → nothing
// plus u-planner (the Operation module and "Plan the timetable" — ADR 0034), added here.

const NOW = new Date('2026-01-01T00:00:00Z');
const as = (id: string, teacherId: string | null = null, role = 'USER') => ({ id, email: `${id}@kindertech.test`, role, teacherId });
const TEACHER = as(USER_ID.teacher, 't-1');
const BOTH = as(USER_ID.both, 't-2');
const OFFICE = as(USER_ID.office);
const NOBODY = as(USER_ID.nobody);
const PLANNER = as('u-planner');

beforeEach(async () => {
  await resetTables(pointsTransactions, rewardRedemptions, users, teachers, positions, authRoleViews, authRoleModules, authRoles);
  await db.insert(authRoles).values([...authRoleRows, { id: 'role-planner', name: 'Planner', createdAt: NOW, updatedAt: NOW }]);
  await db.insert(authRoleModules).values([...moduleRows, { id: 'arm-planner', authRoleId: 'role-planner', module: 'OPERATION', createdAt: NOW }]);
  await db.insert(authRoleViews).values([...viewRows, { id: 'arv-planner', authRoleId: 'role-planner', view: 'OPERATION_TIMETABLE_PLAN', createdAt: NOW }]);
  await db.insert(positions).values(positionRows);
  await db.insert(teachers).values(teacherRows.map(t => ({ ...t, fixedSalaryAmount: 3200, phone: '0123456789' })));
  await db.insert(users).values([
    ...userRows,
    { id: 'u-planner', email: 'u-planner@kindertech.test', name: 'Planner', passwordHash: 'x', role: 'USER', activated: true, authRoleId: 'role-planner', createdAt: NOW, updatedAt: NOW },
  ]);
  // HR's existing module fixture lives on the office role; give it HR explicitly.
  await db.update(authRoleModules).set({ module: 'HR' }).where(eq(authRoleModules.id, 'arm-1'));
  // …as whole-school HR with pay (team-only / no-pay HR: security.teamAccess.test.ts).
  const office = moduleRows.find(m => m.id === 'arm-1')!.authRoleId;
  await db.insert(authRoleViews).values([
    { id: 'arv-office-all', authRoleId: office, view: 'HR_SEE_ALL_STAFF', createdAt: NOW },
    { id: 'arv-office-pay', authRoleId: office, view: 'HR_SEE_PAY', createdAt: NOW },
    { id: 'arv-office-grant', authRoleId: office, view: 'HR_POINTS_GRANT', createdAt: NOW },
  ]);
});
afterAll(async () => {
  await pool.end();
});

async function gate(mw: ReturnType<typeof selfOrModule>, user: ReturnType<typeof as>, params: Record<string, string> = {}) {
  const r = res();
  const next = nextSpy();
  await mw(reqWith({ user, params }), r, next);
  return next.called;
}

describe('Security — a teacher\'s own record (selfOrModule)', () => {
  it('lets a teacher open their own record', async () => {
    expect(await gate(selfOrModule('HR'), TEACHER, { teacherId: 't-1' })).toBe(true);
  });

  it('stops a teacher opening another teacher\'s record by changing the id', async () => {
    expect(await gate(selfOrModule('HR'), TEACHER, { teacherId: 't-2' })).toBe(false);
  });

  it('lets HR staff open any teacher\'s record', async () => {
    expect(await gate(selfOrModule('HR'), OFFICE, { teacherId: 't-1' })).toBe(true);
  });

  it('refuses someone with no teacher record and no HR access', async () => {
    expect(await gate(selfOrModule('HR'), NOBODY, { teacherId: 't-1' })).toBe(false);
  });

  it('lets Admins open any record', async () => {
    expect(await gate(selfOrModule('HR'), as('admin', null, 'ADMIN'), { teacherId: 't-1' })).toBe(true);
  });
});

describe('Security — shared areas (requireAnyModule)', () => {
  it('allows staff holding any one of the listed modules', async () => {
    expect(await gate(requireAnyModule('FINANCE', 'HR'), OFFICE)).toBe(true);
  });

  it('refuses staff holding none of them', async () => {
    expect(await gate(requireAnyModule('FINANCE', 'HR'), TEACHER)).toBe(false);
  });
});

describe('Security — staff list and pay fields', () => {
  it('shows a teacher only names of colleagues — no salary, phone or date of birth', async () => {
    const r = res();
    await getTeachers(reqWith({ user: TEACHER }), r);
    const other = r.body.find((t: { id: string }) => t.id === 't-2');
    expect(Object.keys(other).sort()).toEqual(['canEditRecord', 'color', 'id', 'isActive', 'name']);
    expect(other.canEditRecord).toBe(false);
  });

  it('still gives a teacher their own full record', async () => {
    const r = res();
    await getTeachers(reqWith({ user: TEACHER }), r);
    expect(r.body.find((t: { id: string }) => t.id === 't-1')).toMatchObject({ fixedSalaryAmount: 3200 });
  });

  it('gives HR staff everyone\'s full record', async () => {
    const r = res();
    await getTeachers(reqWith({ user: OFFICE }), r);
    expect(r.body.every((t: { fixedSalaryAmount?: number }) => t.fixedSalaryAmount === 3200)).toBe(true);
  });

  it('stops a timetable planner changing a teacher\'s working days, hours or lunch length — they set hourly pay; HR can', async () => {
    for (const body of [{ workDays: [0, 1, 2] }, { workStartMinute: 480 }, { workEndMinute: 1020 }, { workStartMinute: 480, workEndMinute: 1020, workDays: [0, 1] }, { lunchBreakMinutes: 45 }]) {
      const r = res();
      await updateTeacher(reqWith({ user: PLANNER, params: { id: 't-1' }, body }), r);
      expect(r.statusCode, JSON.stringify(body)).toBe(403);
      expect(r.body.message).toBe('Only HR can change working days, hours and the lunch break.');
    }
    // …mixed with another HR-only field, the refusal names them all
    const mixed = res();
    await updateTeacher(reqWith({ user: PLANNER, params: { id: 't-1' }, body: { workDays: [0], phone: '0199999999' } }), mixed);
    expect([mixed.statusCode, mixed.body.message]).toEqual([403, 'Only HR can change: phone, workDays']);
    const [row] = await db.select().from(teachers).where(eq(teachers.id, 't-1'));
    expect([row.workStartMinute, row.workEndMinute, row.workDays ?? null]).toEqual([null, null, null]); // nothing saved
    // HR (whole school, so this teacher is in scope) can
    const hr = res();
    await updateTeacher(reqWith({ user: OFFICE, params: { id: 't-1' }, body: { workStartMinute: 480, workEndMinute: 1020, workDays: [0, 1, 2] } }), hr);
    expect(hr.statusCode).toBe(200);
    const [after] = await db.select().from(teachers).where(eq(teachers.id, 't-1'));
    expect(after).toMatchObject({ workStartMinute: 480, workEndMinute: 1020, workDays: [0, 1, 2] });
  });

  it('lets a timetable planner re-send a teacher\'s working days and hours unchanged — in any order — with a lunch split change', async () => {
    await db.update(teachers).set({ workStartMinute: 480, workEndMinute: 1020, workDays: [0, 1, 2, 3] as never }).where(eq(teachers.id, 't-1'));
    for (const workDays of [[0, 1, 2, 3], [3, 2, 1, 0]]) {
      const r = res();
      await updateTeacher(reqWith({ user: PLANNER, params: { id: 't-1' }, body: { workStartMinute: 480, workEndMinute: 1020, workDays, lunchParts: 3 } }), r);
      expect(r.statusCode, JSON.stringify(workDays)).toBe(200);
    }
    const [row] = await db.select().from(teachers).where(eq(teachers.id, 't-1'));
    expect(row).toMatchObject({ lunchParts: 3, workStartMinute: 480, workEndMinute: 1020 });
    // No days set, and an empty list sent: the same thing — not a change
    await db.update(teachers).set({ workDays: null }).where(eq(teachers.id, 't-2'));
    const empty = res();
    await updateTeacher(reqWith({ user: PLANNER, params: { id: 't-2' }, body: { workDays: [], lunchParts: 3 } }), empty);
    expect(empty.statusCode).toBe(200);
  });

  it('treats a list as the same whatever its order — a different list still counts; subjects re-sent in another order save fine', async () => {
    // The days stored in one order, re-sent in another: not a change
    await db.update(teachers).set({ workDays: [2, 0, 1] as never }).where(eq(teachers.id, 't-1'));
    const planner = res();
    await updateTeacher(reqWith({ user: PLANNER, params: { id: 't-1' }, body: { workDays: [0, 1, 2], lunchParts: 2 } }), planner);
    expect(planner.statusCode).toBe(200);
    // …but a different list still is
    const changed = res();
    await updateTeacher(reqWith({ user: PLANNER, params: { id: 't-1' }, body: { workDays: [0, 1] } }), changed);
    expect(changed.statusCode).toBe(403);
    // Another list field: HR re-sending a teacher\'s subjects in another order, with a change of its own, saves fine — the
    // same subjects, so no change to the teaching set-up, which only planners make (ADR 0051)
    await db.update(teachers).set({ allowedSubjectIds: ['math-a', 'art-a'] as never }).where(eq(teachers.id, 't-1'));
    const hr = res();
    await updateTeacher(reqWith({ user: OFFICE, params: { id: 't-1' }, body: { allowedSubjectIds: ['art-a', 'math-a'], phone: '0199999999' } }), hr);
    expect(hr.statusCode).toBe(200);
    expect((await db.select().from(teachers).where(eq(teachers.id, 't-1')))[0].phone).toBe('0199999999');
    const [row] = await db.select().from(teachers).where(eq(teachers.id, 't-1'));
    expect([...(row.allowedSubjectIds as string[])].sort()).toEqual(['art-a', 'math-a']);
  });

  it('stops a timetable planner changing pay', async () => {
    const r = res();
    await updateTeacher(reqWith({ user: PLANNER, params: { id: 't-1' }, body: { fixedSalaryAmount: 9999 } }), r);
    expect(r.statusCode).toBe(403);
    const [row] = await db.select().from(teachers).where(eq(teachers.id, 't-1'));
    expect(row.fixedSalaryAmount).toBe(3200);
  });

  it('does not block a form that re-sends unchanged pay values', async () => {
    const r = res();
    await updateTeacher(reqWith({ user: PLANNER, params: { id: 't-1' }, body: { fixedSalaryAmount: 3200, lunchParts: 2 } }), r);
    expect(r.statusCode).toBe(200);
  });

  it('lets a timetable planner change the planning details — the lunch split, subjects and classes', async () => {
    const r = res();
    const planning = { lunchParts: 3, allowedSubjectIds: ['math-a'], allowedClassroomIds: ['n1'] };
    await updateTeacher(reqWith({ user: PLANNER, params: { id: 't-1' }, body: planning }), r);
    expect(r.statusCode).toBe(200);
    const [row] = await db.select().from(teachers).where(eq(teachers.id, 't-1'));
    expect(row).toMatchObject(planning);
  });

  it('stops a timetable planner changing full- / part-time, phone, position or pay — it changes profit share and is HR’s call', async () => {
    for (const body of [{ employmentType: 'part-time' }, { phone: '0199999999' }, { positionId: 'P-XX' }, { hourlyRate: 50 }]) {
      const r = res();
      await updateTeacher(reqWith({ user: PLANNER, params: { id: 't-1' }, body }), r);
      expect(r.statusCode, Object.keys(body)[0]).toBe(403);
      expect(r.body.message).toBe(`Only HR can change: ${Object.keys(body)[0]}`);
    }
    const [row] = await db.select().from(teachers).where(eq(teachers.id, 't-1'));
    expect([row.employmentType, row.phone, row.positionId, row.hourlyRate]).toEqual(['full-time', '0123456789', 'P-CT', null]);
    // HR can
    const hr = res();
    await updateTeacher(reqWith({ user: OFFICE, params: { id: 't-1' }, body: { employmentType: 'part-time' } }), hr);
    expect(hr.statusCode).toBe(200);
  });

  it('lets HR change pay', async () => {
    const r = res();
    await updateTeacher(reqWith({ user: OFFICE, params: { id: 't-1' }, body: { fixedSalaryAmount: 3500 } }), r);
    expect(r.statusCode).toBe(200);
  });
});

describe('Security — points and rewards', () => {
  /** A grant as its route runs it: the "Grant points" gate (pointsGranter), then the handler if the gate lets it through. */
  async function grantViaRoute(user: ReturnType<typeof as>, teacherId: string, body: object) {
    const r = res();
    const q = reqWith({ user, params: { teacherId }, body });
    const next = nextSpy();
    await pointsGranter()(q, r, next);
    if (next.called) await grantPoints(q, r);
    return r;
  }

  it('stops HR staff granting points to their own teacher account', async () => {
    const r = await grantViaRoute(BOTH, 't-2', { amount: 500, label: 'Bonus' });
    expect(r.statusCode).toBe(403);
    expect(r.body.message).toBe('You can’t change your own happiness points.');
    expect((await db.select().from(pointsTransactions)).length).toBe(0);
  });

  it('still lets HR staff grant points to someone who reports to them', async () => {
    await db.update(teachers).set({ reportsToTeacherId: 't-2' }).where(eq(teachers.id, 't-1'));
    const r = await grantViaRoute(BOTH, 't-1', { amount: 50, label: 'Helped at open day' });
    expect(r.statusCode).toBe(201);
    expect((await db.select().from(pointsTransactions)).length).toBe(1);
  });

  it('refuses whole-school HR granting points to someone outside their reporting line (ADR 0042)', async () => {
    // Tina reports to nobody, so only an admin may; once she reports to someone else, it's the team refusal.
    const none = await grantViaRoute(BOTH, 't-1', { amount: 50, label: 'Helped at open day' });
    expect(none.statusCode).toBe(403);
    expect(none.body.message).toBe('Nobody is set above Tina, so only an admin can change Tina’s happiness points.');
    await db.insert(teachers).values({ id: 't-3', name: 'Mo Manager', color: '#7c3aed', createdAt: NOW, updatedAt: NOW });
    await db.update(teachers).set({ reportsToTeacherId: 't-3' }).where(eq(teachers.id, 't-1'));
    const outside = await grantViaRoute(BOTH, 't-1', { amount: 50, label: 'Helped at open day' });
    expect(outside.statusCode).toBe(403);
    expect(outside.body.message).toBe('Tina isn’t in your team. Only Tina’s managers or an admin can change Tina’s happiness points.');
    expect((await db.select().from(pointsTransactions)).length).toBe(0);
  });

  it('shows a redemption only to its owner (or HR / Admin)', async () => {
    await db.insert(rewardRedemptions).values({
      id: 'rd-1', teacherId: 't-2', rewardId: 'rw-1', label: 'Movie voucher', icon: 'ticket', pointsSpent: 200,
      redemptionCode: 'KC-0001', redeemedDate: '2026-01-02', createdAt: NOW, updatedAt: NOW,
    });
    const look = async (user: ReturnType<typeof as>) => {
      const r = res();
      await getRedemption(reqWith({ user, params: { id: 'rd-1' } }), r);
      return r.statusCode;
    };
    expect(await look(BOTH)).toBe(200);    // owner
    expect(await look(OFFICE)).toBe(200);  // HR
    expect(await look(TEACHER)).toBe(404); // another teacher — not even told it exists
  });
});
