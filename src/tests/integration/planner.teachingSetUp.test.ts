import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { careerRecords, classrooms, positions, subjects, systemSettings, teachers, userAuthRoles, users } from '../../db/schema.js';
import { BRANCHES_SETTING } from '../../services/branches.logic.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// A teacher's teaching set-up — what they may teach (allowed subjects and classes) and how their lunch is split — is
// Operation's (FB-123; ADR 0051, 0053; operations-planner.md BR-PLAN-90 to 94, AC-PLAN-114 to 118, 125), over real HTTP and
// the real login. The lunch break's length is HR's, with working days and hours (FB-126; ADR 0053).
// Only someone with "Plan the timetable" (or an admin) receives it or changes it; HR keeps its own fields. HR changing a
// teacher's branches still moves their subjects to the same-name subjects at the new branches, on the server.
//
// People:
//   hrm — HR Manager (whole-school HR, no pay), with a staff record of her own (t-hrm)
//   dir — HR Director (whole-school HR with pay)        lee — Team Lead (HR for his team: Mia)
//   fin — Finance Manager (full rows, no HR, no planning)
//   sam — Supervisor (plans), works at branch A          pia — Principal (HR and planning)      admin — an admin
// Olive (t-olive) works at branch A, may teach Chinese and Math there, in class N1 only, with a 60-minute lunch break planned in two parts.

const NOW = new Date('2026-01-01T00:00:00Z');
const A = 'branch-a';
const B = 'branch-b';
const C = 'branch-c';
const SET_UP = ['allowedClassroomIds', 'allowedSubjectIds', 'lunchParts'];
const ONLY_PLANNERS = 'Only someone who plans the timetable can change what a teacher may teach or how their lunch is split.';
const OLIVE_SET_UP = { allowedSubjectIds: ['a-chinese', 'a-math'], allowedClassroomIds: ['a-n1'], lunchParts: 2 };

const person = (id: string, name: string, branchIds: string[], more: Record<string, unknown> = {}) => ({
  id, name, color: '#7c3aed', branchIds: branchIds as never, isActive: true, reportsToTeacherId: null,
  phone: '0123456789', isFixedSalary: true, fixedSalaryAmount: 3200, salaryType: 'fixed',
  workStartMinute: 480, workEndMinute: 1020, workDays: null, lunchBreakMinutes: 30,
  allowedSubjectIds: ['a-math'] as never, allowedClassroomIds: ['a-n1'] as never, createdAt: NOW, updatedAt: NOW, ...more,
});
const STAFF = [
  person('t-hrm', 'Hana HR', [A]), person('t-sam', 'Sam Supervisor', [A]), person('t-lee', 'Lee', [A]),
  person('t-mia', 'Mia', [A], { reportsToTeacherId: 't-lee' }),
  person('t-olive', 'Olive', [A], { ...OLIVE_SET_UP, lunchBreakMinutes: 60, fixedSalaryAmount: 4321 }),
  person('t-any', 'Andy Any', [A], { allowedSubjectIds: null, allowedClassroomIds: null, lunchBreakMinutes: null }),
];
const SUBJECTS = [
  ['a-chinese', 'Chinese', A], ['a-math', 'Math', A], ['a-art', 'Art', A],
  ['b-chinese', 'chinese ', B], ['b-art', 'Art', B], ['c-music', 'Music', C],
] as const;

let server: LiveServer;
const as: Record<string, Caller> = {};
const WHO = ['hrm', 'dir', 'lee', 'fin', 'sam', 'pia', 'admin'] as const;
type Who = typeof WHO[number];

const row = async (id: string) => (await db.select().from(teachers).where(eq(teachers.id, id)))[0];
const list = (v: unknown) => (v == null ? null : [...(typeof v === 'string' ? JSON.parse(v) : v) as string[]].sort());
const setUpOf = async (id: string) => {
  const r = await row(id);
  return { allowedSubjectIds: list(r.allowedSubjectIds), allowedClassroomIds: list(r.allowedClassroomIds), lunchParts: r.lunchParts };
};
const staffList = async (who: Who) => {
  const r = await as[who].call('GET', '/api/planner/teachers');
  expect(r.status, who).toBe(200);
  return Object.fromEntries((r.body as Record<string, unknown>[]).map(t => [t.id as string, t]));
};
const setUpKeys = (r: Record<string, unknown>) => SET_UP.filter(k => k in r);

beforeAll(async () => {
  // Staff rows another file left behind (a t-lee who has left) would refuse the sign-ins below: start from none.
  await resetTables(userAuthRoles, users, careerRecords, teachers);
  const user = (who: Who, over: Partial<typeof users.$inferInsert>) =>
    activeUser({ id: `u-${who}`, email: `${who}@kindertech.test`, name: who, role: 'USER', ...over });
  await db.insert(users).values(await Promise.all([
    user('hrm', { teacherId: 't-hrm', authRoleId: 'builtin:HR_MANAGER' }), user('dir', { authRoleId: 'builtin:HR_DIRECTOR' }),
    user('lee', { teacherId: 't-lee', authRoleId: 'builtin:TEAM_LEAD' }), user('fin', { authRoleId: 'builtin:FINANCE_MANAGER' }),
    user('sam', { teacherId: 't-sam', authRoleId: 'builtin:SUPERVISOR' }), user('pia', { authRoleId: 'builtin:PRINCIPAL' }),
    user('admin', { role: 'ADMIN' }),
  ]));
  server = await startLiveServer();
  for (const who of WHO) as[who] = await signIn(server.base, `${who}@kindertech.test`, PASSWORD);
}, 120_000);

beforeEach(async () => {
  await resetTables(careerRecords, classrooms, subjects, teachers);
  await db.insert(teachers).values(STAFF as never);
  await db.delete(systemSettings).where(eq(systemSettings.key, BRANCHES_SETTING));
  await db.insert(systemSettings).values({
    id: 'set-branches', key: BRANCHES_SETTING, updatedAt: NOW,
    value: [{ id: A, name: 'Bukit Indah', address: 'x' }, { id: B, name: 'Skudai', address: 'y' }, { id: C, name: 'Tebrau', address: 'z' }] as never,
  });
  await db.insert(classrooms).values([{ id: 'a-n1', name: 'N1', branchId: A, createdAt: NOW, updatedAt: NOW }, { id: 'b-n1', name: 'N1', branchId: B, createdAt: NOW, updatedAt: NOW }]);
  await db.insert(subjects).values(SUBJECTS.map(([id, name, branchId]) => ({ id, name, color: '#ef4444', branchId, defaultDuration: 60, createdAt: NOW })));
});

afterAll(async () => {
  await resetTables(careerRecords, classrooms, subjects, teachers, userAuthRoles, users);
  await db.delete(positions).where(inArray(positions.positionId, ['P-TCH', 'P-SNR']));
  await db.delete(systemSettings).where(eq(systemSettings.key, BRANCHES_SETTING));
  await server?.close();
  await pool.end();
});

describe('The teaching set-up — what HR receives (AC-PLAN-114)', () => {
  it('sends HR, a Team Lead and Finance no allowed subjects, allowed classes or lunch split on any staff row — HR’s own row and full rows with pay included — while HR sees the lunch length, with working hours', async () => {
    const lists = Object.fromEntries(await Promise.all((['hrm', 'dir', 'lee', 'fin'] as const).map(async who => [who, await staffList(who)] as const)));
    for (const [who, rows] of Object.entries(lists)) {
      for (const r of Object.values(rows)) expect(setUpKeys(r as Record<string, unknown>), `${who}: ${(r as { id: string }).id}`).toEqual([]);
    }
    // They are full rows still: HR's own record, whole-school HR's view of Olive (with pay for the HR Director), a Team Lead's team.
    expect(lists.hrm['t-hrm']).toMatchObject({ phone: '0123456789', workStartMinute: 480 });
    expect(lists.hrm['t-olive']).toMatchObject({ phone: '0123456789', workStartMinute: 480, lunchBreakMinutes: 60, branchIds: [A] });
    expect(lists.lee['t-mia']).toMatchObject({ lunchBreakMinutes: 30 });
    expect(lists.dir['t-olive']).toMatchObject({ fixedSalaryAmount: 4321 });
    expect(lists.lee['t-mia']).toMatchObject({ phone: '0123456789' });
    expect(lists.fin['t-olive']).toMatchObject({ fixedSalaryAmount: 4321 });
  });

  it('sends the teaching set-up to a planner, the Principal and an admin — on colleagues’ rows and a planner’s own', async () => {
    for (const who of ['sam', 'pia', 'admin'] as const) expect((await staffList(who))['t-olive'], who).toMatchObject(OLIVE_SET_UP);
    expect((await staffList('sam'))['t-sam']).toMatchObject({ allowedSubjectIds: ['a-math'], allowedClassroomIds: ['a-n1'], lunchParts: 1, lunchBreakMinutes: 30, phone: '0123456789' });
  });

  it('leaves the teaching set-up and the lunch length out of payroll’s staff rows and a person’s own pay record', async () => {
    for (const who of ['dir', 'fin', 'admin'] as const) {
      const r = await as[who].call('GET', '/api/salary/teachers');
      expect(r.status, who).toBe(200);
      const rows = r.body as Record<string, unknown>[];
      expect(rows.length, who).toBe(STAFF.length);
      for (const t of rows) expect([...setUpKeys(t), ...('lunchBreakMinutes' in t ? ['lunchBreakMinutes'] : [])], `${who}: ${t.id}`).toEqual([]);
      expect(rows.find(t => t.id === 't-olive'), who).toMatchObject({ fixedSalaryAmount: 4321 });
    }
    const own = await as.sam.call('GET', '/api/salary/teachers/t-sam');
    expect(own.status).toBe(200);
    expect(setUpKeys(own.body)).toEqual([]);
    expect('lunchBreakMinutes' in own.body).toBe(false);
    expect(own.body).toMatchObject({ id: 't-sam', fixedSalaryAmount: 3200 });
  });
});

describe('The teaching set-up — what HR may change (AC-PLAN-115)', () => {
  it('refuses whole-school HR, HR with pay, and a Team Lead for his own team any change to allowed subjects, allowed classes or the lunch split, in words — and nothing changes', async () => {
    const before = { olive: await row('t-olive'), mia: await row('t-mia') };
    for (const [who, id] of [['hrm', 't-olive'], ['dir', 't-olive'], ['lee', 't-mia']] as const) {
      for (const body of [{ allowedSubjectIds: ['a-art'] }, { allowedSubjectIds: null }, { allowedClassroomIds: ['b-n1'] }, { allowedClassroomIds: [] }, { lunchParts: 3 }]) {
        const r = await as[who].call('PUT', `/api/planner/teachers/${id}`, body);
        expect([r.status, r.body.message], `${who} ${id} ${JSON.stringify(body)}`).toEqual([403, ONLY_PLANNERS]);
      }
    }
    // Olive's two parts sent back as one break (null) is a change too.
    const asOne = await as.hrm.call('PUT', '/api/planner/teachers/t-olive', { lunchParts: null });
    expect([asOne.status, asOne.body.message]).toEqual([403, ONLY_PLANNERS]);
    expect({ olive: await row('t-olive'), mia: await row('t-mia') }).toEqual(before);
  });

  it('lets whole-school HR and a Team Lead for his own team change the lunch break’s length — a planner who isn’t their HR can’t (AC-PLAN-125)', async () => {
    expect((await as.hrm.call('PUT', '/api/planner/teachers/t-olive', { lunchBreakMinutes: 90 })).status).toBe(200);
    expect((await as.lee.call('PUT', '/api/planner/teachers/t-mia', { lunchBreakMinutes: null })).status).toBe(200);
    expect(await row('t-olive')).toMatchObject({ lunchBreakMinutes: 90, lunchParts: 2 }); // the split stays as the planner set it
    expect(await row('t-mia')).toMatchObject({ lunchBreakMinutes: null });
    const sam = await as.sam.call('PUT', '/api/planner/teachers/t-olive', { lunchBreakMinutes: 30 });
    expect([sam.status, sam.body.message]).toEqual([403, 'Only HR can change working days, hours and the lunch break.']);
    expect((await row('t-olive')).lunchBreakMinutes).toBe(90);
  });

  it('refuses the teaching set-up before anything else: sent with working hours, nothing is saved; a Team Lead outside his team is told the same', async () => {
    const before = await row('t-olive');
    const both = await as.hrm.call('PUT', '/api/planner/teachers/t-olive', { workStartMinute: 540, phone: '0199999999', lunchBreakMinutes: 90, lunchParts: 3 });
    expect([both.status, both.body.message]).toEqual([403, ONLY_PLANNERS]);
    const outside = await as.lee.call('PUT', '/api/planner/teachers/t-olive', { allowedSubjectIds: ['a-art'] });
    expect([outside.status, outside.body.message]).toEqual([403, ONLY_PLANNERS]);
    expect(await row('t-olive')).toEqual(before);
  });

  it('lets HR send the teaching set-up back unchanged, in another order, with working hours, the lunch length, HR-only fields and pay — and saves those', async () => {
    const r = await as.dir.call('PUT', '/api/planner/teachers/t-olive', {
      allowedSubjectIds: ['a-math', 'a-chinese'], allowedClassroomIds: ['a-n1'], lunchParts: 2, lunchBreakMinutes: 90,
      workStartMinute: 540, workDays: [0, 1, 2], phone: '0199999999', fixedSalaryAmount: 5000,
    });
    expect(r.status).toBe(200);
    expect(setUpKeys(r.body)).toEqual([]); // the reply is as HR sees it
    expect(await row('t-olive')).toMatchObject({ workStartMinute: 540, lunchBreakMinutes: 90, phone: '0199999999', fixedSalaryAmount: 5000 });
    expect(await setUpOf('t-olive')).toEqual(OLIVE_SET_UP);
    // Nothing set (any subject, any class, one break) re-sent as an empty list and nulls is unchanged too.
    expect((await as.hrm.call('PUT', '/api/planner/teachers/t-any', { allowedSubjectIds: [], allowedClassroomIds: null, lunchParts: null, workEndMinute: 1000 })).status).toBe(200);
    expect(await row('t-any')).toMatchObject({ workEndMinute: 1000, lunchParts: 1 });
  });

  it('lets the Principal, who has HR and planning, change the teaching set-up and HR fields in one save — the split checked against the new length', async () => {
    const r = await as.pia.call('PUT', '/api/planner/teachers/t-olive', { lunchBreakMinutes: 90, lunchParts: 3, allowedClassroomIds: ['a-n1', 'b-n1'], phone: '0188888888' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ lunchBreakMinutes: 90, lunchParts: 3, phone: '0188888888' });
    expect(await setUpOf('t-olive')).toEqual({ ...OLIVE_SET_UP, lunchParts: 3, allowedClassroomIds: ['a-n1', 'b-n1'] });
  });
});

describe('The teaching set-up — HR changing a teacher’s branches (ADR 0051)', () => {
  it('moves the subjects they may teach to the same-name subjects at their new branches when HR changes only their branches — classes and lunch stay', async () => {
    expect((await as.hrm.call('PUT', '/api/planner/teachers/t-olive', { branchIds: [A, B] })).status).toBe(200);
    // Chinese is at Skudai too (named "chinese " there); Math isn't, so it stays at Bukit Indah only; Art was never picked.
    expect(await setUpOf('t-olive')).toEqual({ ...OLIVE_SET_UP, allowedSubjectIds: ['a-chinese', 'a-math', 'b-chinese'] });
    expect((await as.hrm.call('PUT', '/api/planner/teachers/t-olive', { branchIds: [B] })).status).toBe(200);
    expect(await setUpOf('t-olive')).toEqual({ ...OLIVE_SET_UP, allowedSubjectIds: ['b-chinese'] });
    expect(list((await row('t-olive')).branchIds)).toEqual([B]);
  });

  it('keeps the subjects as they were when none of them is offered at the new branches — never widening to any subject — and leaves “any subject” as any', async () => {
    expect((await as.hrm.call('PUT', '/api/planner/teachers/t-olive', { branchIds: [C] })).status).toBe(200);
    expect(await setUpOf('t-olive')).toEqual(OLIVE_SET_UP);
    expect(list((await row('t-olive')).branchIds)).toEqual([C]);
    expect((await as.hrm.call('PUT', '/api/planner/teachers/t-any', { branchIds: [B] })).status).toBe(200);
    expect(await setUpOf('t-any')).toEqual({ allowedSubjectIds: null, allowedClassroomIds: null, lunchParts: 1 });
  });

  it('changes nothing of the subjects when the branches are sent back unchanged', async () => {
    await db.update(teachers).set({ allowedSubjectIds: ['a-chinese', 'c-music'] as never }).where(eq(teachers.id, 't-olive'));
    expect((await as.hrm.call('PUT', '/api/planner/teachers/t-olive', { branchIds: [A], phone: '0177777777' })).status).toBe(200);
    expect((await setUpOf('t-olive')).allowedSubjectIds).toEqual(['a-chinese', 'c-music']);
  });
});

describe('The teaching set-up — a new staff member (AC-PLAN-118, BR-PLAN-93)', () => {
  const SENT = { name: 'Nina New', color: '#22c55e', reportsToTeacherId: 't-sam', workStartMinute: 480, workEndMinute: 1020, lunchBreakMinutes: 60, ...OLIVE_SET_UP };

  it('starts a new staff member with any subject, any class and lunch as one break, whatever HR sends — with the lunch length HR gives', async () => {
    for (const who of ['hrm', 'dir'] as const) {
      const r = await as[who].call('POST', '/api/planner/teachers', { ...SENT, name: `Nina by ${who}` });
      expect(r.status, `${who}: ${JSON.stringify(r.body)}`).toBe(201);
      expect(await setUpOf(r.body.id), who).toEqual({ allowedSubjectIds: null, allowedClassroomIds: null, lunchParts: 1 });
      expect(await row(r.body.id), who).toMatchObject({ name: `Nina by ${who}`, workStartMinute: 480, workEndMinute: 1020, lunchBreakMinutes: 60 });
    }
  });

  it('answers the new record as the sender may see it: no pay to whole-school HR without pay, pay to the HR Director, the teaching set-up only to an admin', async () => {
    const hrm = await as.hrm.call('POST', '/api/planner/teachers', SENT);
    expect(hrm.status).toBe(201);
    expect(hrm.body).toMatchObject({ name: 'Nina New', workStartMinute: 480 });
    for (const k of ['fixedSalaryAmount', 'hourlyRate', 'salaryType', 'isFixedSalary', ...SET_UP]) expect(k in hrm.body, `hrm: ${k}`).toBe(false);
    const dir = await as.dir.call('POST', '/api/planner/teachers', { ...SENT, name: 'Nina Two', fixedSalaryAmount: 2800 });
    expect(dir.status).toBe(201);
    expect(dir.body).toMatchObject({ fixedSalaryAmount: 2800 });
    expect(setUpKeys(dir.body)).toEqual([]);
    const admin = await as.admin.call('POST', '/api/planner/teachers', { ...SENT, name: 'Nina Three' });
    expect(admin.status).toBe(201);
    expect(admin.body).toMatchObject({ allowedSubjectIds: null, allowedClassroomIds: null, lunchParts: 1 });
  });
});

// Adding someone sets their pay only with "See pay & salaries", as editing does (KNOWN-DEBT, fixed 2026-12-22): HR without
// pay may still pick a position and level, which set pay through the position (user, 2026-12-22); a pay field sent at what
// a new record gets anyway isn't pay set by hand.
describe('Adding a staff member — pay needs “See pay & salaries”', () => {
  const NEW = { name: 'Nina New', color: '#22c55e', reportsToTeacherId: 't-sam', workStartMinute: 480, workEndMinute: 1020 };
  const count = async () => (await db.select({ id: teachers.id }).from(teachers)).length;

  it('refuses HR without pay adding someone with a salary, a contribution switched off or a profit-share weight, naming the fields — and adds nobody', async () => {
    const before = await count();
    for (const [pay, fields] of [
      [{ fixedSalaryAmount: 2800 }, 'fixedSalaryAmount'], [{ hasEpf: false }, 'hasEpf'],
      [{ isFixedSalary: true, salaryType: 'fixed', fixedSalaryAmount: 2800 }, 'isFixedSalary, fixedSalaryAmount, salaryType'],
      [{ hourlyRate: 12 }, 'hourlyRate'], [{ overrideProfitShareWeight: true, customProfitShareWeight: 1.5 }, 'overrideProfitShareWeight, customProfitShareWeight'],
    ] as const) {
      const r = await as.hrm.call('POST', '/api/planner/teachers', { ...NEW, ...pay });
      expect([r.status, r.body.message], JSON.stringify(pay)).toEqual([403, `Pay isn’t part of your access: ${fields}`]);
    }
    expect(await count()).toBe(before);
  });

  it('adds someone for HR without pay when the pay fields are sent as a new record has them anyway', async () => {
    const defaults = {
      isFixedSalary: false, fixedSalaryAmount: null, salaryType: 'formula', hourlyRate: null, excludeFromProfitShare: false,
      excludeFromStaffCost: false, overrideProfitShareWeight: false, customProfitShareWeight: null, hasEpf: true, hasSocso: true, hasEis: true,
    };
    const r = await as.hrm.call('POST', '/api/planner/teachers', { ...NEW, ...defaults });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(await row(r.body.id)).toMatchObject(defaults);
  });

  it('lets HR without pay pick a new staff member’s position and level, and starts their career record there', async () => {
    // Nina will report to Sam, a Senior Teacher above her in the same department (the reporting-line rule).
    await db.delete(positions).where(inArray(positions.positionId, ['P-TCH', 'P-SNR']));
    await db.insert(positions).values([
      { positionId: 'P-TCH', name: 'Teacher', departmentId: 'D-ACAD', titleWeight: 1, createdAt: NOW, updatedAt: NOW },
      { positionId: 'P-SNR', name: 'Senior Teacher', departmentId: 'D-ACAD', titleWeight: 5, createdAt: NOW, updatedAt: NOW },
    ] as never);
    await db.update(teachers).set({ positionId: 'P-SNR' }).where(eq(teachers.id, 't-sam'));
    const r = await as.hrm.call('POST', '/api/planner/teachers', { ...NEW, positionId: 'P-TCH', level: 2 });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(await row(r.body.id)).toMatchObject({ positionId: 'P-TCH', level: 2, fixedSalaryAmount: null, salaryType: 'formula' });
    const career = await db.select().from(careerRecords).where(eq(careerRecords.teacherId, r.body.id));
    expect(career.map(c => [c.positionId, c.level])).toEqual([['P-TCH', 2]]);
  });

  it('saves the pay HR with pay sends when adding someone — a profit-share weight of their own included', async () => {
    const pay = { isFixedSalary: true, fixedSalaryAmount: 2800, salaryType: 'fixed', hasEpf: false, excludeFromStaffCost: true, overrideProfitShareWeight: true, customProfitShareWeight: 1.5 };
    const r = await as.dir.call('POST', '/api/planner/teachers', { ...NEW, ...pay });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body).toMatchObject(pay);
    expect(await row(r.body.id)).toMatchObject(pay);
  });
});
