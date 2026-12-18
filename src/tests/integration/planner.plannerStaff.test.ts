import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  classrooms, placeholderTeachers, plannerTaskCategories, plannerTasks, positions, savedTimetables, scheduleBlocks, subjects, systemSettings,
  teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { BRANCHES_SETTING } from '../../services/branches.logic.js';
import { malaysiaDate } from '../../services/staffAccess.service.js';
import { LEGACY_STAFF_TO_PLAN_SETTING } from '../../db/migrationSql.logic.js';
import { resetTables } from './testDb.js';
import { anonymous, signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';
import { CATEGORY, taskCategoryRows } from '../fixtures/taskCategories.js';

// Who the Planner plans, on the server (operations-planner.md BR-PLAN-60 to 66, 71; AC-PLAN-74, 75, 78, 80, 84, 85, 90;
// ADR 0041), over real HTTP: GET /api/planner/staff, and every path that puts someone on a block refusing a leaver and
// someone switched off in Staff to plan (`excludeFromPlanner`), with the reason — Auto-plan included. Positions play no part.
//
// Staff (branch A unless said):
//   amy — teacher, planned                    lea — teacher, left on 15 Jan 2026          kim — cook, not planned
//   rex — record removed                      kai — cook, not planned, Last Working Day 30 Jun 2099 (B)
//   fay — teacher, Last Working Day 31 Dec 2099 (B)   tod — teacher, Last Working Day today (B)
//   noa — no position (B)                     orv — a position that was deleted (B)
// Lea and Kim carry a phone, date of birth and pay, so a leak would show. Sign-ins: an admin, Sam (built-in Supervisor),
// Tina (built-in Teacher), an HR Manager, and Kim herself.

const NOW = new Date('2026-01-01T00:00:00Z');
const WEEK = '2000-01-03'; // the working copy
const OTHER_WEEK = '2000-01-10';
const A = 'branch-a';
const B = 'branch-b';
const NOT_PLANNED_TEXT = (name: string) => `${name} isn’t planned (Details → Staff to plan).`;

const person = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id, name, color: '#7c3aed', branchIds: [A] as never, positionId: 'P-TCH', isActive: true, allowedSubjectIds: ['math', 'art'] as never,
  workStartMinute: 420, workEndMinute: 1080, createdAt: NOW, updatedAt: NOW, ...over,
});
const PRIVATE = { phone: '0123456789', dob: new Date('1990-05-01'), isFixedSalary: true, fixedSalaryAmount: 4321, salaryType: 'fixed' };
const staffRows = () => [
  person('amy', 'Amy', { allowedSubjectIds: ['math'] as never }),
  person('lea', 'Lea', { ...PRIVATE, resignedAt: new Date('2026-01-15T02:00:00Z') }),
  person('kim', 'Kim', { ...PRIVATE, positionId: 'P-COOK', excludeFromPlanner: true }),
  person('rex', 'Rex', { isActive: false }),
  person('kai', 'Kai', { branchIds: [B] as never, positionId: 'P-COOK', excludeFromPlanner: true, resignedAt: new Date('2099-06-30T02:00:00Z') }),
  person('fay', 'Fay', { branchIds: [B] as never, resignedAt: new Date('2099-12-31T02:00:00Z') }),
  person('tod', 'Tod', { branchIds: [B] as never, resignedAt: new Date() }),
  person('noa', 'Noa', { branchIds: [B] as never, positionId: null }),
  person('orv', 'Orv', { branchIds: [B] as never, positionId: 'P-GONE' }),
];

let server: LiveServer;
const as = {} as Record<'admin' | 'sam' | 'tina' | 'hrm' | 'nobody', Caller>;


type Staff = { plannedIds: string[]; lastDays: Record<string, string>; notPlanned: { id: string; reason: string }[] };
const staff = async (who: Caller = as.admin) => {
  const r = await who.call('GET', '/api/planner/staff');
  expect(r.status).toBe(200);
  return r.body as Staff;
};
const planned = async () => (await staff()).plannedIds.slice().sort();

/** A block put straight into the database — as one saved before the person left or was switched off. */
const putBlock = async (id: string, over: Record<string, unknown> = {}) => {
  await db.insert(scheduleBlocks).values({
    id, weekDate: new Date(`${WEEK}T00:00:00Z`), branchId: A, dayOfWeek: 0, startMinute: 480, durationMinutes: 60,
    subjectId: 'math', classroomId: 'n1', teacherId: null, createdAt: NOW, updatedAt: NOW, ...over,
  } as never);
  return id;
};
const lesson = (over: Record<string, unknown> = {}) =>
  ({ weekDate: WEEK, branchId: A, dayOfWeek: 0, startMinute: 480, durationMinutes: 60, teacherId: 'amy', subjectId: 'math', classroomId: 'n1', ...over });
const gateDuty = (over: Record<string, unknown> = {}) =>
  ({ weekDate: WEEK, branchId: A, dayOfWeek: 0, startMinute: 450, durationMinutes: 30, teacherId: 'amy', taskId: 'gate', ...over });
const blockRows = async () => (await db.select().from(scheduleBlocks)).map(b => ({ id: b.id, teacherId: b.teacherId, assigned: b.assignedTeacherIds, day: b.dayOfWeek, start: b.startMinute })).sort((x, y) => x.id.localeCompare(y.id));
const blockCount = async () => Number((await db.select({ n: sql<number>`COUNT(*)` }).from(scheduleBlocks))[0].n);

beforeAll(async () => {
  await resetTables(userAuthRoles, users);
  await db.insert(users).values(await Promise.all([
    activeUser({ id: 'u-admin', email: 'admin@kindertech.test', name: 'Admin', role: 'ADMIN' }),
    activeUser({ id: 'u-sam', email: 'sam@kindertech.test', name: 'Sam', role: 'USER', authRoleId: 'builtin:SUPERVISOR' }),
    activeUser({ id: 'u-tina', email: 'tina@kindertech.test', name: 'Tina', role: 'USER', authRoleId: 'builtin:TEACHER' }),
    activeUser({ id: 'u-hrm', email: 'hrm@kindertech.test', name: 'Hana', role: 'USER', authRoleId: 'builtin:HR_MANAGER' }),
    activeUser({ id: 'u-kim', email: 'kim@kindertech.test', name: 'Kim', role: 'USER', teacherId: 'kim', authRoleId: 'builtin:TEACHER' }),
  ]));
  server = await startLiveServer();
  for (const who of ['admin', 'sam', 'tina', 'hrm'] as const) as[who] = await signIn(server.base, `${who}@kindertech.test`, PASSWORD);
  as.nobody = anonymous(server.base);
}, 120_000);

beforeEach(async () => {
  await resetTables(scheduleBlocks, savedTimetables, classrooms, subjects, placeholderTeachers, plannerTasks, plannerTaskCategories, teachers, positions);
  await db.insert(positions).values([
    { positionId: 'P-TCH', name: 'Teacher', createdAt: NOW, updatedAt: NOW },
    { positionId: 'P-COOK', name: 'Cook', createdAt: NOW, updatedAt: NOW },
  ] as never);
  await db.insert(teachers).values(staffRows() as never);
  await db.delete(systemSettings).where(eq(systemSettings.key, LEGACY_STAFF_TO_PLAN_SETTING));
  await db.delete(systemSettings).where(eq(systemSettings.key, BRANCHES_SETTING));
  await db.insert(systemSettings).values({ id: 'set-branches', key: BRANCHES_SETTING, value: [{ id: A, name: 'Bukit Indah', address: 'x' }, { id: B, name: 'Skudai', address: 'y' }] as never, updatedAt: NOW });
  await db.insert(classrooms).values({ id: 'n1', name: 'N1', branchId: A, startMinute: 420, endMinute: 720, daysOfWeek: [0, 1, 2, 3, 4] as never, createdAt: NOW, updatedAt: NOW });
  await db.insert(subjects).values([
    { id: 'math', name: 'Math', color: '#ef4444', branchId: A, defaultDuration: 60, classLessons: { n1: 2 } as never, createdAt: NOW },
    { id: 'art', name: 'Art', color: '#22c55e', branchId: A, defaultDuration: 60, classLessons: { n1: 1 } as never, createdAt: NOW },
  ]);
  await db.insert(plannerTaskCategories).values(taskCategoryRows);
  await db.insert(plannerTasks).values({ id: 'gate', name: 'Gate duty', categoryId: CATEGORY.duty, defaultDuration: 30, createdAt: NOW });
});

afterAll(async () => {
  await resetTables(scheduleBlocks, savedTimetables, classrooms, subjects, placeholderTeachers, plannerTasks, userAuthRoles, positions);
  await db.delete(systemSettings).where(eq(systemSettings.key, LEGACY_STAFF_TO_PLAN_SETTING));
  await db.delete(systemSettings).where(eq(systemSettings.key, BRANCHES_SETTING));
  await server?.close();
  await pool.end();
});

describe('Planner staff — who the Planner is told it may plan', () => {
  it('leaves out leavers, removed records and staff switched off in Staff to plan — and their position plays no part (AC-PLAN-79, 81)', async () => {
    // Noa has no position, Orv a deleted one: both planned like anyone.
    expect(await planned()).toEqual(['amy', 'fay', 'noa', 'orv', 'tod']);
    // Kai and Kim are both cooks: switching Kai on brings Kai back, and Kim (same position) stays out.
    expect((await as.sam.call('PUT', '/api/planner/staff-to-plan', { changes: [{ teacherId: 'kai', planned: true }, { teacherId: 'noa', planned: false }] })).status).toBe(200);
    expect(await planned()).toEqual(['amy', 'fay', 'kai', 'orv', 'tod']);
  });

  it('pays no attention to an old position setting left behind — the tick on each person is the only thing that counts (AC-PLAN-89)', async () => {
    await db.insert(systemSettings).values({ id: 'set-old-stp', key: LEGACY_STAFF_TO_PLAN_SETTING, value: { unplannedPositionIds: ['P-TCH'], noPositionPlanned: false } as never, updatedAt: NOW });
    expect(await planned()).toEqual(['amy', 'fay', 'noa', 'orv', 'tod']);
  });

  it('sends a Last Working Day only for planned staff whose last day is today or later, as a Malaysian date (BR-PLAN-71)', async () => {
    // Not Lea's (passed), not Kai's (switched off — not planned), not anyone without one.
    expect((await staff()).lastDays).toEqual({ fay: '2099-12-31', tod: malaysiaDate(new Date()) });
  });

  it('gives a reason only for people who aren’t planned and are on a block of the working copy', async () => {
    expect((await staff()).notPlanned).toEqual([]);
    await putBlock('b-lea', { teacherId: 'lea' });
    await putBlock('b-gate', { taskId: 'gate', subjectId: null, classroomId: null, teacherId: 'amy', assignedTeacherIds: ['kim'] as never, startMinute: 450, durationMinutes: 30 });
    await putBlock('b-rex', { teacherId: 'rex', dayOfWeek: 1 });
    await putBlock('b-kai', { teacherId: 'kai', weekDate: new Date(`${OTHER_WEEK}T00:00:00Z`) }); // another week: not the working copy
    const reasons = (await staff()).notPlanned.slice().sort((x, y) => x.id.localeCompare(y.id));
    expect(reasons).toEqual([{ id: 'kim', reason: 'excluded' }, { id: 'lea', reason: 'left' }, { id: 'rex', reason: 'removed' }]);
  });

  it('never sends a position, a passed or switched-off person’s Last Working Day, contact details or pay (AC-PLAN-90)', async () => {
    await putBlock('b-lea', { teacherId: 'lea' });
    await putBlock('b-kim', { teacherId: 'kim', dayOfWeek: 1 });
    const body = await staff();
    expect(Object.keys(body).sort()).toEqual(['lastDays', 'notPlanned', 'plannedIds']);
    for (const p of body.notPlanned) expect(Object.keys(p).sort()).toEqual(['id', 'reason']);
    const text = JSON.stringify(body);
    for (const secret of ['P-TCH', 'P-COOK', 'Cook', '2026-01-15', '2099-06-30', '0123456789', '1990', '4321', 'Aisyah', 'positionId', 'resignedAt', 'phone', 'dob', 'Salary']) {
      expect(text, secret).not.toContain(secret);
    }
  });

  it('is only for people who plan the timetable — a Supervisor and an admin get it; a teacher, an HR Manager and nobody don’t (AC-PLAN-84)', async () => {
    expect((await as.nobody.call('GET', '/api/planner/staff')).status).toBe(401);
    expect((await as.tina.call('GET', '/api/planner/staff')).status).toBe(403);
    expect((await as.hrm.call('GET', '/api/planner/staff')).status).toBe(403);
    expect((await staff(as.sam)).plannedIds.slice().sort()).toEqual(['amy', 'fay', 'noa', 'orv', 'tod']);
    expect((await as.admin.call('GET', '/api/planner/staff')).status).toBe(200);
  });

  it('puts someone back in the Planner the moment HR clears their Last Working Day or moves it later (AC-PLAN-78)', async () => {
    expect((await as.admin.call('POST', '/api/planner/blocks', lesson({ teacherId: 'lea' }))).body.message).toBe('Lea has left.');
    expect((await as.admin.call('PUT', '/api/planner/teachers/lea', { resignedAt: null })).status).toBe(200);
    expect(await planned()).toContain('lea');
    expect((await as.admin.call('POST', '/api/planner/blocks', lesson({ teacherId: 'lea' }))).status).toBe(201);
    // Moved later instead: planned, and the planner sees the new last day.
    expect((await as.admin.call('PUT', '/api/planner/teachers/lea', { resignedAt: '2099-03-31' })).status).toBe(200);
    const body = await staff();
    expect(body.plannedIds).toContain('lea');
    expect(body.lastDays.lea).toBe('2099-03-31');
  });

  it('lets someone who isn’t planned still sign in — Staff to plan never changes their access (AC-PLAN-80)', async () => {
    await expect(signIn(server.base, 'kim@kindertech.test', PASSWORD)).resolves.toBeTruthy();
  });
});

describe('Planner staff — every way onto a block refuses someone who isn’t planned (AC-PLAN-75, 85)', () => {
  it('refuses a new lesson or task on a leaver or a cook who isn’t planned, with the reason, and saves nothing', async () => {
    for (const [body, message] of [
      [lesson({ teacherId: 'lea' }), 'Lea has left.'],
      [lesson({ teacherId: 'kim' }), NOT_PLANNED_TEXT('Kim')],
      [gateDuty({ assignedTeacherIds: ['kim'] }), NOT_PLANNED_TEXT('Kim')],
      [gateDuty({ teacherId: 'lea' }), 'Lea has left.'],
    ] as const) {
      const r = await as.admin.call('POST', '/api/planner/blocks', body);
      expect([r.status, r.body.message]).toEqual([409, message]);
    }
    expect(await blockCount()).toBe(0);
    expect((await as.admin.call('POST', '/api/planner/blocks', lesson())).status).toBe(201);
  });

  it('refuses someone the moment a planner switches them off in Staff to plan — and takes them again once switched back on (AC-PLAN-79)', async () => {
    const stp = (planned: boolean) => as.sam.call('PUT', '/api/planner/staff-to-plan', { changes: [{ teacherId: 'amy', planned }] });
    expect((await stp(false)).status).toBe(200);
    const r = await as.sam.call('POST', '/api/planner/blocks', lesson());
    expect([r.status, r.body.message]).toEqual([409, NOT_PLANNED_TEXT('Amy')]);
    expect(await blockCount()).toBe(0);
    expect((await stp(true)).status).toBe(200);
    expect((await as.sam.call('POST', '/api/planner/blocks', lesson())).status).toBe(201);
  });

  it('refuses giving a lesson or a task to them, and moving a block already on them — but lets it be handed to someone planned or deleted', async () => {
    const amys = await putBlock('b-amy', { teacherId: 'amy' });
    const gate = await putBlock('b-gate', { taskId: 'gate', subjectId: null, classroomId: null, teacherId: 'amy', startMinute: 450, durationMinutes: 30, dayOfWeek: 2 });
    const leas = await putBlock('b-lea', { teacherId: 'lea', dayOfWeek: 1 });
    const kims = await putBlock('b-kim', { teacherId: 'kim', subjectId: 'art', dayOfWeek: 3 }); // N1 has Math only twice a week
    const before = await blockRows();
    const tries: [string, Record<string, unknown>, string][] = [
      [amys, { teacherId: 'lea' }, 'Lea has left.'],
      [amys, { teacherId: 'kim' }, NOT_PLANNED_TEXT('Kim')],
      [gate, { assignedTeacherIds: ['kim'] }, NOT_PLANNED_TEXT('Kim')],
      [leas, { startMinute: 600 }, 'Lea has left.'], // moving it puts her at a new time
      [kims, { dayOfWeek: 4 }, NOT_PLANNED_TEXT('Kim')],
    ];
    for (const [id, change, message] of tries) {
      const r = await as.admin.call('PUT', `/api/planner/blocks/${id}`, change);
      expect([r.status, r.body.message], `${id} ${JSON.stringify(change)}`).toEqual([409, message]);
    }
    expect(await blockRows()).toEqual(before);
    // The way to fix it: give the block to a planned teacher, or delete it.
    expect((await as.admin.call('PUT', `/api/planner/blocks/${leas}`, { teacherId: 'amy' })).status).toBe(200);
    expect((await as.admin.call('DELETE', `/api/planner/blocks/${kims}`)).status).toBe(204);
  });

  it('refuses copying a block that’s on them', async () => {
    const leas = await putBlock('b-lea', { teacherId: 'lea' });
    const kims = await putBlock('b-kim', { teacherId: 'kim', dayOfWeek: 1 });
    expect((await as.admin.call('POST', '/api/planner/blocks/duplicate', { blockId: leas, dayOfWeek: 2 })).body.message).toBe('Lea has left.');
    expect((await as.admin.call('POST', '/api/planner/blocks/duplicate', { blockId: kims, dayOfWeek: 2 })).body.message).toBe(NOT_PLANNED_TEXT('Kim'));
    expect(await blockCount()).toBe(2);
  });

  it('refuses swapping a block that’s on them, and moves nothing', async () => {
    const leas = await putBlock('b-lea', { teacherId: 'lea' });
    const amys = await putBlock('b-amy', { teacherId: 'amy', dayOfWeek: 1 });
    const kims = await putBlock('b-kim', { teacherId: 'kim', subjectId: 'art', dayOfWeek: 2 }); // N1 has Math only twice a week
    const before = await blockRows();
    const swap = await as.admin.call('POST', '/api/planner/blocks/swap', { aId: leas, bId: amys });
    expect([swap.status, swap.body.message]).toEqual([409, 'Lea has left.']);
    expect((await as.admin.call('POST', '/api/planner/blocks/swap', { aId: amys, bId: kims })).body.message).toBe(NOT_PLANNED_TEXT('Kim'));
    expect(await blockRows()).toEqual(before);
  });

  it('refuses an undo or redo that would put them back on a block, and changes nothing', async () => {
    const amys = await putBlock('b-amy', { teacherId: 'amy' });
    const data = (teacherId: string, over: Record<string, unknown> = {}) => ({ dayOfWeek: 0, startMinute: 600, durationMinutes: 60, teacherId, subjectId: 'math', taskId: null, classroomId: 'n1', assignedTeacherIds: null, notes: null, ...over });
    const before = await blockRows();
    // Undoing "delete Lea's lesson" re-creates it.
    const undo = await as.admin.call('POST', '/api/planner/blocks/apply', { weekDate: WEEK, branchId: A, deletes: [], updates: [], creates: [data('lea', { dayOfWeek: 1 })] });
    expect([undo.status, undo.body.message]).toEqual([409, 'Lea has left.']);
    // Undoing "give Kim's lesson to Amy" gives it back to Kim.
    const back = await as.admin.call('POST', '/api/planner/blocks/apply', { weekDate: WEEK, branchId: A, deletes: [], updates: [{ id: amys, data: data('kim', { startMinute: 480 }) }], creates: [] });
    expect([back.status, back.body.message]).toEqual([409, NOT_PLANNED_TEXT('Kim')]);
    expect(await blockRows()).toEqual(before);
  });

  it('refuses handing a placeholder’s lessons to a leaver or a cook who isn’t planned, and keeps them on the placeholder (AC-PLAN-85)', async () => {
    await db.insert(placeholderTeachers).values({ id: 'ph-1', name: 'Teacher A', color: '#64748b', branchIds: [A] as never, allowedSubjectIds: ['math', 'art'] as never, workStartMinute: 420, workEndMinute: 1080, createdAt: NOW } as never);
    await putBlock('b-ph', { teacherId: 'ph-1' });
    for (const [teacherId, message] of [['lea', 'Lea has left.'], ['kim', NOT_PLANNED_TEXT('Kim')]]) {
      const r = await as.admin.call('POST', '/api/planner/placeholders/ph-1/replace', { teacherId, weekDate: WEEK, branchId: A });
      expect([r.status, r.body.message]).toEqual([409, message]);
    }
    expect((await blockRows()).map(b => b.teacherId)).toEqual(['ph-1']);
    expect((await as.admin.call('POST', '/api/planner/placeholders/ph-1/replace', { teacherId: 'amy', weekDate: WEEK, branchId: A })).body.replaced).toBe(1);
  });

  it('Auto-plan places nothing on them — their unlocked lessons are re-planned, everyone’s lunch skips them, and a placeholder takes what only they could teach', async () => {
    await db.insert(placeholderTeachers).values({ id: 'ph-1', name: 'Teacher A', color: '#64748b', branchIds: [A] as never, allowedSubjectIds: ['art'] as never, workStartMinute: 420, workEndMinute: 1080, createdAt: NOW } as never);
    await db.insert(plannerTasks).values({ id: 'lunch', name: 'Lunch', categoryId: CATEGORY.break, defaultDuration: 30, timesPerDay: 1, daysOfWeek: [0] as never, requiredForAll: true, usesWorkTime: false, autoPlanned: true, createdAt: NOW });
    await putBlock('b-lea', { teacherId: 'lea' }); // an unlocked lesson saved before she left
    const r = await as.admin.call('POST', '/api/planner/blocks/auto-plan', { weekDate: WEEK, branchId: A });
    expect(r.status).toBe(200);
    const week = await db.select().from(scheduleBlocks);
    const people = week.flatMap(b => [b.teacherId, ...((b.assignedTeacherIds as string[] | null) ?? [])]);
    expect(people.filter(id => id === 'lea' || id === 'kim')).toEqual([]);
    expect(week.some(b => b.id === 'b-lea')).toBe(false);
    expect(week.filter(b => b.subjectId === 'math').map(b => b.teacherId)).toEqual(['amy', 'amy']);
    // Art: only Lea, Kim and the placeholder may teach it — so the placeholder does.
    expect(week.filter(b => b.subjectId === 'art').map(b => b.teacherId)).toEqual(['ph-1']);
    expect(week.filter(b => b.taskId === 'lunch').map(b => b.teacherId)).toContain('amy');
  });
});

describe('Planner staff — a saved timetable still holding them: opens, but won’t publish (BR-PLAN-63; AC-PLAN-75, 76)', () => {
  /** A block as a saved timetable stores it. */
  const snap = (over: Record<string, unknown>) => ({ dayOfWeek: 0, startMinute: 480, durationMinutes: 60, teacherId: null, assignedTeacherIds: null, subjectId: null, taskId: null, classroomId: null, notes: null, ...over });
  /** Lea (left): 3 blocks; Kim (cook): 2, one as someone added to Amy's gate duty; a gate duty on a placeholder that was deleted. */
  const HOLDING = [
    snap({ teacherId: 'lea', subjectId: 'math', classroomId: 'n1', dayOfWeek: 0 }),
    snap({ teacherId: 'lea', subjectId: 'math', classroomId: 'n1', dayOfWeek: 1 }),
    snap({ teacherId: 'lea', taskId: 'gate', dayOfWeek: 2, startMinute: 450, durationMinutes: 30 }),
    snap({ teacherId: 'kim', subjectId: 'art', classroomId: 'n1', dayOfWeek: 3 }),
    snap({ teacherId: 'amy', taskId: 'gate', assignedTeacherIds: ['kim'], dayOfWeek: 0, startMinute: 450, durationMinutes: 30 }),
    snap({ teacherId: 'ph-gone', taskId: 'gate', dayOfWeek: 4, startMinute: 450, durationMinutes: 30 }),
  ];
  const REFUSAL = {
    message: '5 blocks are on staff who aren’t planned: Lea and Kim.', code: 'NOT_PLANNED', count: 5,
    people: [{ id: 'lea', name: 'Lea', reason: 'left', count: 3 }, { id: 'kim', name: 'Kim', reason: 'excluded', count: 2 }],
  };
  const saveTimetable = (id: string, blocks: unknown, status = 'draft') => db.insert(savedTimetables).values({
    id, name: `Term ${id}`, branchId: A, blocks: blocks as never, status: status as never, publishedAt: status === 'published' ? NOW : null, createdAt: NOW, updatedAt: NOW,
  });
  const stateOf = async (id: string) => {
    const [t] = await db.select({ status: savedTimetables.status, publishAt: savedTimetables.publishAt }).from(savedTimetables).where(eq(savedTimetables.id, id));
    return t;
  };

  it('refuses to publish it, naming who and how many — and it stays a draft', async () => {
    await saveTimetable('tt-1', HOLDING);
    const r = await as.admin.call('POST', '/api/planner/timetables/tt-1/publish', {});
    expect([r.status, r.body]).toEqual([409, REFUSAL]);
    expect(await stateOf('tt-1')).toEqual({ status: 'draft', publishAt: null });
  });

  it('refuses to schedule it the same way — and nothing is scheduled', async () => {
    await saveTimetable('tt-1', HOLDING);
    const r = await as.sam.call('POST', '/api/planner/timetables/tt-1/publish', { at: '2099-01-01T00:00:00+08:00' });
    expect([r.status, r.body]).toEqual([409, REFUSAL]);
    expect(await stateOf('tt-1')).toEqual({ status: 'draft', publishAt: null });
  });

  it('counts the same when the timetable was saved as text, with the added people saved as text or left empty', async () => {
    const asText = HOLDING.map(b => ({ ...b, assignedTeacherIds: b.assignedTeacherIds ? JSON.stringify(b.assignedTeacherIds) : null }));
    await saveTimetable('tt-text', JSON.stringify(asText));
    const r = await as.admin.call('POST', '/api/planner/timetables/tt-text/publish', {});
    expect([r.status, r.body]).toEqual([409, REFUSAL]);
    // Opening it reads it too, and keeps Kim on Amy's gate duty.
    const load = await as.admin.call('POST', `/api/planner/timetables/tt-text/load?weekDate=${WEEK}`);
    expect([load.status, load.body.notPlanned]).toEqual([200, { count: REFUSAL.count, people: REFUSAL.people }]);
    expect((await blockRows()).filter(b => b.teacherId === 'amy').map(b => b.assigned)).toEqual([['kim']]);
  });

  it('a deleted task is still reported first — the not-planned refusal comes after it', async () => {
    await saveTimetable('tt-1', [...HOLDING, snap({ teacherId: 'amy', taskId: 'gone-task', dayOfWeek: 1, startMinute: 450, durationMinutes: 30 })]);
    const r = await as.admin.call('POST', '/api/planner/timetables/tt-1/publish', {});
    expect(r.status).toBe(409);
    expect(r.body.code).toBeUndefined();
  });

  it('publishes a timetable whose only odd block is on a placeholder that was deleted — that block just has no teacher', async () => {
    await saveTimetable('tt-ok', [snap({ teacherId: 'amy', subjectId: 'math', classroomId: 'n1' }), snap({ teacherId: 'ph-gone', taskId: 'gate', dayOfWeek: 4, startMinute: 450, durationMinutes: 30 })]);
    const r = await as.admin.call('POST', '/api/planner/timetables/tt-ok/publish', {});
    expect([r.status, r.body.status]).toEqual([200, 'published']);
  });

  it('still lets a live timetable holding them be unpublished', async () => {
    await saveTimetable('tt-live', HOLDING, 'published');
    expect((await as.admin.call('POST', '/api/planner/timetables/tt-live/unpublish', {})).status).toBe(200);
    expect((await stateOf('tt-live')).status).toBe('draft');
  });

  it('opens it: their blocks are kept in the working copy, the planner is told who and how many, and the editor can mark them', async () => {
    await saveTimetable('tt-1', HOLDING, 'published');
    const r = await as.admin.call('POST', `/api/planner/timetables/tt-1/load?weekDate=${WEEK}`);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ message: 'Timetable loaded', blockCount: 6, leftOut: [], notPlanned: { count: 5, people: REFUSAL.people } });
    expect((await blockRows()).map(b => b.teacherId).sort()).toEqual(['amy', 'kim', 'lea', 'lea', 'lea', 'ph-gone']);
    const reasons = (await staff()).notPlanned.slice().sort((x, y) => x.id.localeCompare(y.id));
    expect(reasons).toEqual([{ id: 'kim', reason: 'excluded' }, { id: 'lea', reason: 'left' }]);
  });

  it('says nothing about it when opening a timetable with everyone planned', async () => {
    await saveTimetable('tt-ok', [snap({ teacherId: 'amy', subjectId: 'math', classroomId: 'n1' })]);
    const r = await as.admin.call('POST', `/api/planner/timetables/tt-ok/load?weekDate=${WEEK}`);
    expect([r.status, r.body.notPlanned]).toEqual([200, null]);
  });

  it('once their blocks are given to planned staff or deleted and it’s saved again, it publishes', async () => {
    await saveTimetable('tt-1', HOLDING);
    await as.admin.call('POST', `/api/planner/timetables/tt-1/load?weekDate=${WEEK}`);
    const week = await db.select().from(scheduleBlocks);
    for (const b of week.filter(x => x.teacherId === 'lea')) {
      expect((await as.admin.call('PUT', `/api/planner/blocks/${b.id}`, { teacherId: 'amy' })).status, `${b.id}`).toBe(200);
    }
    expect((await as.admin.call('DELETE', `/api/planner/blocks/${week.find(x => x.teacherId === 'kim')!.id}`)).status).toBe(204);
    expect((await as.admin.call('PUT', `/api/planner/blocks/${week.find(x => x.teacherId === 'amy')!.id}`, { assignedTeacherIds: [] })).status).toBe(200);
    expect((await as.admin.call('POST', '/api/planner/timetables', { id: 'tt-1', name: 'Term 1 fixed', weekDate: WEEK, branchId: A })).status).toBe(200);
    const r = await as.admin.call('POST', '/api/planner/timetables/tt-1/publish', {});
    expect([r.status, r.body.status]).toEqual([200, 'published']);
  });

  it('refuses putting a whole week back with them on it (undo, redo, clear) with the same answer, and writes nothing', async () => {
    await putBlock('b-amy', { teacherId: 'amy' });
    const block = (teacherId: string, over: Record<string, unknown> = {}) => ({ dayOfWeek: 1, startMinute: 480, durationMinutes: 60, teacherId, subjectId: 'math', classroomId: 'n1', ...over });
    const r = await as.admin.call('PUT', '/api/planner/blocks/replace', { weekDate: WEEK, branchId: A, blocks: [block('lea')] });
    expect([r.status, r.body]).toEqual([409, { message: '1 block is on Lea, who has left.', code: 'NOT_PLANNED', count: 1, people: [{ id: 'lea', name: 'Lea', reason: 'left', count: 1 }] }]);
    expect((await blockRows()).map(b => b.id)).toEqual(['b-amy']);
    expect((await as.admin.call('PUT', '/api/planner/blocks/replace', { weekDate: WEEK, branchId: A, blocks: [block('amy')] })).body).toEqual({ blockCount: 1 });
  });

  it('refuses copying a week with them on it to another week, and copies nothing', async () => {
    await putBlock('b-amy', { teacherId: 'amy' });
    await putBlock('b-kim', { teacherId: 'kim', subjectId: 'art', dayOfWeek: 1 });
    const r = await as.admin.call('POST', '/api/planner/blocks/copy-week', { sourceWeekDate: WEEK, targetWeekDate: OTHER_WEEK });
    expect([r.status, r.body]).toEqual([409, { message: '1 block is on Kim, who isn’t planned.', code: 'NOT_PLANNED', count: 1, people: [{ id: 'kim', name: 'Kim', reason: 'excluded', count: 1 }] }]);
    expect(await blockCount()).toBe(2);
  });
});
