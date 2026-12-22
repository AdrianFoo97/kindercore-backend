import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoleViews, authRoles, classrooms, notificationMutes, notifications, personalTasks, placeholderTeachers, plannerTaskCategories,
  plannerTasks, savedTimetables, scheduleBlocks, subjects, systemSettings, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { BRANCHES_SETTING } from '../../services/branches.logic.js';
import { OUTSIDE_TEAM } from '../../services/performanceScope.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';
import { CATEGORY, taskCategoryRows } from '../fixtures/taskCategories.js';

// Who may plan the timetable (operations-planner.md BR-PLAN-47 to 58, AC-PLAN-54 to 69 and 73; ADR 0034), over real HTTP:
// planning is the Operation function "Plan the timetable" — held by the built-in Supervisor, Operations Manager and Principal,
// or a school-made role — and never the Tools module. A planner sees colleagues' planning row only and changes only how a
// teacher's lunch is split and their allowed subjects and classes; HR keeps its own team's records, the lunch length included
// (FB-126; ADR 0053).
//
// People (each signs in with one kind of access):
//   sam  — Supervisor (built-in), works at branch A only; Bea reports to him      bea — plain teacher at branch B
//   oli  — Operations Manager (built-in)       pia — Principal (built-in, no staff record)      admin — an admin login
//   tina — Teacher (built-in)                  lee — Team Lead (HR for his team: Mia)            leo — Team Lead (team: Max) AND Supervisor
//   hrm  — HR Manager (whole-school HR)        dir — HR Director (whole-school HR with pay)
//   toby — a school-made role with only the Tools module     opal — a school-made role with Operation but not the function
//   pam  — a school-made role with Operation and "Plan the timetable", no Tools
// Olive (t-olive) is a colleague in nobody's team, carrying phone, date of birth and pay so a leak would show.

const NOW = new Date('2026-01-01T00:00:00Z');
const WEEK = '2000-01-03';
const A = 'branch-a';
const B = 'branch-b';
const LUNCH_KEY = 'planner_lunch_minutes';
/** A planning row as saved and answered by a change. */
const PLANNING_ROW = ['allowedClassroomIds', 'allowedSubjectIds', 'branchIds', 'color', 'id', 'isActive', 'lunchBreakMinutes', 'lunchParts', 'name', 'workDays', 'workEndMinute', 'workStartMinute'];
/** The same in the staff list, with how the lunch is planned and that the planner may not change the record (FB-124, FB-126). */
const PLANNING_LIST_ROW = [...PLANNING_ROW, 'canEditRecord', 'lunchPlan'].sort();
/** A colleague by name only, with "may not change the record". */
const NAME_ONLY = ['canEditRecord', 'color', 'id', 'isActive', 'name'];

const person = (id: string, name: string, branchIds: string[], reportsToTeacherId: string | null = null) => ({
  id, name, color: '#7c3aed', branchIds: branchIds as never, reportsToTeacherId, isActive: true,
  phone: '0123456789', dob: new Date('1990-05-01'), isFixedSalary: true, fixedSalaryAmount: 3200, salaryType: 'fixed',
  workStartMinute: 480, workEndMinute: 1020, workDays: null, lunchBreakMinutes: null, createdAt: NOW, updatedAt: NOW,
});
const STAFF = [
  person('t-sam', 'Sam Supervisor', [A]), person('t-bea', 'Bea', [B], 't-sam'), person('t-oli', 'Oli', [A]),
  person('t-tina', 'Tina', [A]), person('t-lee', 'Lee', [A]), person('t-mia', 'Mia', [A], 't-lee'),
  person('t-leo', 'Leo', [A]), person('t-max', 'Max', [A], 't-leo'), person('t-toby', 'Toby', [A]),
  { ...person('t-olive', 'Olive', [A]), fixedSalaryAmount: 4321, hourlyRate: 25 },
];

let server: LiveServer;
const as: Record<string, Caller> = {};
const WHO = ['sam', 'bea', 'oli', 'pia', 'admin', 'tina', 'lee', 'leo', 'hrm', 'dir', 'toby', 'opal', 'pam'] as const;
type Who = typeof WHO[number];

const lesson = (over: Record<string, unknown> = {}) =>
  ({ weekDate: WEEK, branchId: B, dayOfWeek: 0, startMinute: 600, durationMinutes: 60, teacherId: null, subjectId: 'b-math', classroomId: 'b-n1', ...over });
const olive = async () => (await db.select().from(teachers).where(eq(teachers.id, 't-olive')))[0];
const count = async (table: typeof scheduleBlocks | typeof plannerTasks | typeof savedTimetables | typeof classrooms | typeof subjects) =>
  Number((await db.select({ n: sql<number>`COUNT(*)` }).from(table))[0].n);

beforeAll(async () => {
  await resetTables(userAuthRoles, users, authRoleViews, authRoleModules, authRoles);
  await db.insert(authRoles).values([
    { id: 'role-toby', name: 'Forms and templates', createdAt: NOW, updatedAt: NOW },
    { id: 'role-opal', name: 'Operation, no planning', createdAt: NOW, updatedAt: NOW },
    { id: 'role-pam', name: 'Timetable planner', createdAt: NOW, updatedAt: NOW },
  ]);
  await db.insert(authRoleModules).values([
    { id: 'arm-toby', authRoleId: 'role-toby', module: 'TOOLS', createdAt: NOW },
    { id: 'arm-opal', authRoleId: 'role-opal', module: 'OPERATION', createdAt: NOW },
    { id: 'arm-pam', authRoleId: 'role-pam', module: 'OPERATION', createdAt: NOW },
  ]);
  await db.insert(authRoleViews).values([
    { id: 'arv-opal', authRoleId: 'role-opal', view: 'OPERATION_SOP_APPROVE', createdAt: NOW },
    { id: 'arv-pam', authRoleId: 'role-pam', view: 'OPERATION_TIMETABLE_PLAN', createdAt: NOW },
  ]);
  const user = (who: Who, over: Partial<typeof users.$inferInsert>) =>
    activeUser({ id: `u-${who}`, email: `${who}@kindertech.test`, name: who, role: 'USER', ...over });
  await db.insert(users).values(await Promise.all([
    user('sam', { teacherId: 't-sam', authRoleId: 'builtin:SUPERVISOR' }), user('bea', { teacherId: 't-bea' }),
    user('oli', { teacherId: 't-oli', authRoleId: 'builtin:OPERATIONS_MANAGER' }), user('pia', { authRoleId: 'builtin:PRINCIPAL' }),
    user('admin', { role: 'ADMIN' }), user('tina', { teacherId: 't-tina', authRoleId: 'builtin:TEACHER' }),
    user('lee', { teacherId: 't-lee', authRoleId: 'builtin:TEAM_LEAD' }), user('leo', { teacherId: 't-leo', authRoleId: 'builtin:TEAM_LEAD' }),
    user('hrm', { authRoleId: 'builtin:HR_MANAGER' }), user('dir', { authRoleId: 'builtin:HR_DIRECTOR' }),
    user('toby', { teacherId: 't-toby', authRoleId: 'role-toby' }), user('opal', { authRoleId: 'role-opal' }), user('pam', { authRoleId: 'role-pam' }),
  ]));
  // Leo holds two roles: HR for his own team (Team Lead) and planning (Supervisor).
  await db.insert(userAuthRoles).values({ id: 'uar-leo-sup', userId: 'u-leo', authRoleId: 'builtin:SUPERVISOR', createdAt: NOW });
  server = await startLiveServer();
  for (const who of WHO) as[who] = await signIn(server.base, `${who}@kindertech.test`, PASSWORD);
}, 120_000);

beforeEach(async () => {
  await resetTables(scheduleBlocks, savedTimetables, classrooms, subjects, plannerTasks, plannerTaskCategories, placeholderTeachers, personalTasks,
    notifications, notificationMutes, teachers);
  await db.insert(teachers).values(STAFF as never);
  await db.insert(plannerTaskCategories).values(taskCategoryRows);
  await db.delete(systemSettings).where(eq(systemSettings.key, BRANCHES_SETTING));
  await db.delete(systemSettings).where(eq(systemSettings.key, LUNCH_KEY));
  await db.insert(systemSettings).values({ id: 'set-branches', key: BRANCHES_SETTING, value: [{ id: A, name: 'Bukit Indah', address: 'x' }, { id: B, name: 'Skudai', address: 'y' }] as never, updatedAt: NOW });
  await db.insert(classrooms).values([{ id: 'b-n1', name: 'N1', branchId: B, createdAt: NOW, updatedAt: NOW }, { id: 'a-n1', name: 'N1', branchId: A, createdAt: NOW, updatedAt: NOW }]);
  await db.insert(subjects).values([{ id: 'b-math', name: 'Math', color: '#ef4444', branchId: B, defaultDuration: 60, createdAt: NOW }]);
  await db.insert(plannerTasks).values({ id: 'gate', name: 'Gate duty', categoryId: CATEGORY.duty, defaultDuration: 30, createdAt: NOW });
  await db.insert(savedTimetables).values({ id: 'tt-b', name: 'Term 1', branchId: B, status: 'draft' as never, blocks: [] as never, createdAt: NOW, updatedAt: NOW });
});

afterAll(async () => {
  await resetTables(scheduleBlocks, savedTimetables, classrooms, subjects, plannerTasks, personalTasks, notifications, userAuthRoles);
  await db.delete(systemSettings).where(eq(systemSettings.key, BRANCHES_SETTING));
  await db.delete(systemSettings).where(eq(systemSettings.key, LUNCH_KEY));
  await server?.close();
  await pool.end();
});

describe('Planning the timetable — who may plan and publish', () => {
  it('lets a Supervisor plan and publish another branch’s timetable: place a lesson, Auto-plan, add a task, save, publish (the branch’s staff are told), schedule and unpublish (AC-PLAN-54, 64)', async () => {
    const sam = as.sam;
    expect((await sam.call('GET', `/api/planner/timetables?branchId=${B}`)).status).toBe(200);
    expect((await sam.call('POST', '/api/planner/blocks/auto-plan', { weekDate: WEEK, branchId: B })).status).toBe(200);
    expect((await sam.call('POST', '/api/planner/blocks', lesson({ teacherId: 't-bea' }))).status).toBe(201);
    expect((await sam.call('POST', '/api/planner/tasks', { name: 'Tidy-up', categoryId: CATEGORY.duty })).status).toBe(201);
    const term = await sam.call('POST', '/api/planner/timetables', { name: 'Term 2', weekDate: WEEK, branchId: B });
    expect(term.status).toBe(201);
    expect(term.body.blockCount).toBeGreaterThan(0);
    const pub = await sam.call('POST', `/api/planner/timetables/${term.body.id}/publish`, {});
    expect([pub.status, pub.body.status]).toEqual([200, 'published']);
    // Sam works at branch A only; branch B's staff (Bea) are told, not Sam.
    const told = (await db.select().from(notifications)).filter(n => n.kind === 'TIMETABLE_PUBLISHED').map(n => n.userId);
    expect(told).toEqual(['u-bea']);
    const later = await sam.call('POST', '/api/planner/timetables/tt-b/publish', { at: '2099-01-01T00:00:00+08:00' });
    expect([later.status, later.body.status]).toEqual([200, 'scheduled']);
    expect((await sam.call('POST', `/api/planner/timetables/${term.body.id}/unpublish`)).body).toEqual({ id: term.body.id, status: 'draft' });
    const statuses = Object.fromEntries((await db.select().from(savedTimetables)).map(t => [t.id, t.status]));
    expect(statuses).toEqual({ [term.body.id]: 'draft', 'tt-b': 'scheduled' });
  });

  it('lets the Operations Manager, the Principal, an admin and a school-made role with “Plan the timetable” (no Tools) plan and publish too (AC-PLAN-57, 59)', async () => {
    for (const [i, who] of (['oli', 'pia', 'admin', 'pam'] as const).entries()) {
      expect((await as[who].call('POST', '/api/planner/blocks', lesson({ dayOfWeek: i }))).status, who).toBe(201);
      const t = await as[who].call('POST', '/api/planner/timetables', { name: `By ${who}`, weekDate: WEEK, branchId: B });
      expect(t.status, who).toBe(201);
      expect((await as[who].call('POST', `/api/planner/timetables/${t.body.id}/publish`, {})).body.status, who).toBe('published');
    }
  });

  it('refuses every planning request to a Teacher, a Team Lead, an HR Manager, an HR Director, the Tools module alone and an Operation role without the function — and nothing changes (AC-PLAN-56, 58, 60, 61)', async () => {
    const requests: [string, string, unknown?][] = [
      ['GET', `/api/planner/timetables?branchId=${B}`], ['GET', `/api/planner/blocks?weekDate=${WEEK}&branchId=${B}`],
      ['POST', '/api/planner/blocks', lesson()], ['POST', '/api/planner/blocks/auto-plan', { weekDate: WEEK, branchId: B }],
      ['PUT', '/api/planner/blocks/replace', { weekDate: WEEK, branchId: B, blocks: [] }],
      ['POST', '/api/planner/tasks', { name: 'Tidy-up', categoryId: CATEGORY.duty }], ['DELETE', '/api/planner/tasks/gate'],
      ['POST', '/api/planner/timetables', { name: 'Mine', weekDate: WEEK, branchId: B }],
      ['POST', '/api/planner/timetables/tt-b/publish', {}], ['POST', '/api/planner/timetables/tt-b/unpublish'], ['DELETE', '/api/planner/timetables/tt-b'],
      ['POST', '/api/planner/classrooms', { name: 'K1', branchId: B }], ['POST', '/api/planner/subjects', { name: 'Art', color: '#22c55e', branchId: B }],
      ['POST', '/api/planner/branches/copy', { fromBranchId: B, toBranchId: A }],
      ['GET', '/api/planner/placeholders'], ['GET', '/api/planner/task-categories'],
    ];
    const before = await Promise.all([scheduleBlocks, plannerTasks, savedTimetables, classrooms, subjects].map(count));
    for (const who of ['tina', 'lee', 'hrm', 'dir', 'toby', 'opal'] as const) {
      for (const [method, path, body] of requests) expect((await as[who].call(method, path, body)).status, `${who}: ${method} ${path}`).toBe(403);
    }
    expect(await Promise.all([scheduleBlocks, plannerTasks, savedTimetables, classrooms, subjects].map(count))).toEqual(before);
    expect((await db.select().from(savedTimetables).where(eq(savedTimetables.id, 'tt-b')))[0].status).toBe('draft');
  });

  it('keeps the class and subject lists to planners and admins — a Team Lead, an HR Manager, an HR Director, a Teacher, the Tools module alone and Operation without the function are refused and sent none (AC-PLAN-60, 61, 114)', async () => {
    for (const path of ['/api/planner/classrooms', '/api/planner/subjects']) {
      for (const who of ['sam', 'oli', 'pia', 'admin', 'pam'] as const) {
        const r = await as[who].call('GET', path);
        expect([r.status, Array.isArray(r.body) && r.body.length > 0], `${who} ${path}`).toEqual([200, true]);
      }
      for (const who of ['lee', 'hrm', 'dir', 'tina', 'toby', 'opal'] as const) {
        const r = await as[who].call('GET', path);
        expect(r.status, `${who} ${path}`).toBe(403);
        expect(JSON.stringify(r.body), `${who} ${path}`).not.toMatch(/b-n1|b-math|Math/);
      }
    }
  });

  it('stops a school-made role planning the moment an admin unticks “Plan the timetable” — and the timetable it published stays live (AC-PLAN-57)', async () => {
    expect((await as.pam.call('POST', '/api/planner/timetables/tt-b/publish', {})).status).toBe(200);
    await db.delete(authRoleViews).where(eq(authRoleViews.id, 'arv-pam'));
    try {
      expect((await as.pam.call('GET', `/api/planner/timetables?branchId=${B}`)).status).toBe(403);
      expect((await as.pam.call('POST', '/api/planner/timetables/tt-b/unpublish')).status).toBe(403);
      expect((await db.select().from(savedTimetables).where(eq(savedTimetables.id, 'tt-b')))[0].status).toBe('published');
    } finally {
      await db.insert(authRoleViews).values({ id: 'arv-pam', authRoleId: 'role-pam', view: 'OPERATION_TIMETABLE_PLAN', createdAt: NOW });
    }
  });

  it('gives a Supervisor none of the rest of Tools — bug reports and feature requests are refused (AC-PLAN-55)', async () => {
    for (const who of ['sam', 'oli', 'pam'] as const) {
      for (const [method, path] of [['GET', '/api/bug-reports'], ['POST', '/api/bug-reports/x/resolve'], ['GET', '/api/feature-requests'], ['POST', '/api/feature-requests/x/review']] as const) {
        expect((await as[who].call(method, path, {})).status, `${who}: ${method} ${path}`).toBe(403);
      }
    }
  });

  it('gives a Supervisor no school events planning — adding an event is refused (AC-PLAN-66)', async () => {
    expect((await as.sam.call('POST', '/api/school-events', {})).status).toBe(403);
  });
});

describe('Planning the timetable — the planning pages in Settings', () => {
  it('lets a Supervisor add a class but not change the school’s default lunch break — whole-school HR sets that; a Teacher, a Team Lead and the Tools module alone can’t (AC-PLAN-67, 126)', async () => {
    expect((await as.sam.call('POST', '/api/planner/classrooms', { name: 'K1', branchId: B })).status).toBe(201);
    for (const who of ['hrm', 'dir'] as const) {
      expect((await as[who].call('PATCH', `/api/settings/${LUNCH_KEY}`, { value: 45 })).status, who).toBe(200);
    }
    for (const who of ['sam', 'oli', 'pam', 'tina', 'lee', 'toby', 'opal'] as const) {
      expect((await as[who].call('PATCH', `/api/settings/${LUNCH_KEY}`, { value: 30 })).status, who).toBe(403);
    }
    for (const who of ['tina', 'hrm', 'toby', 'opal'] as const) {
      expect((await as[who].call('POST', '/api/planner/classrooms', { name: 'K2', branchId: B })).status, who).toBe(403);
    }
    const [setting] = await db.select().from(systemSettings).where(eq(systemSettings.key, LUNCH_KEY));
    expect(Number(setting.value)).toBe(45);
  });
});

describe('Planning the timetable — what a planner sees of colleagues', () => {
  it('gives a Supervisor each colleague’s planning row only — no phone, date of birth or pay — and their own record in full (AC-PLAN-62)', async () => {
    const rows = (await as.sam.call('GET', '/api/planner/teachers')).body as Record<string, unknown>[];
    const byId = Object.fromEntries(rows.map(r => [r.id, r]));
    expect(Object.keys(byId['t-olive']).sort()).toEqual(PLANNING_LIST_ROW);
    expect(byId['t-olive']).toMatchObject({ canEditRecord: false, lunchParts: 1 });
    expect(byId['t-olive']).toMatchObject({ name: 'Olive', color: '#7c3aed', branchIds: [A], workStartMinute: 480, workEndMinute: 1020, isActive: true });
    for (const r of rows.filter(r => r.id !== 't-sam')) expect(Object.keys(r).sort(), String(r.id)).toEqual(PLANNING_LIST_ROW);
    expect(byId['t-sam']).toMatchObject({ phone: '0123456789', fixedSalaryAmount: 3200 });
  });

  it('gives the Tools module alone colleagues’ name and colour only — and their own record in full (AC-PLAN-69)', async () => {
    const rows = (await as.toby.call('GET', '/api/planner/teachers')).body as Record<string, unknown>[];
    const byId = Object.fromEntries(rows.map(r => [r.id, r]));
    for (const r of rows.filter(r => r.id !== 't-toby')) expect(Object.keys(r).sort(), String(r.id)).toEqual(NAME_ONLY);
    expect(byId['t-toby']).toMatchObject({ phone: '0123456789', fixedSalaryAmount: 3200, workStartMinute: 480 });
  });

  it('lets a Supervisor read any staff member’s published timetable — never the Tools module alone or Operation without the function; whole-school HR may, a Team Lead only for their team (AC-PLAN-60, BR-PLAN-48)', async () => {
    const read = (who: Who, teacherId: string) => as[who].call('GET', `/api/teachers/${teacherId}/timetable`).then(r => r.status);
    expect(await read('sam', 't-olive')).toBe(200);
    expect(await read('pam', 't-olive')).toBe(200);
    expect(await read('hrm', 't-olive')).toBe(200);
    expect(await read('lee', 't-mia')).toBe(200);
    for (const who of ['toby', 'opal', 'tina', 'lee'] as const) expect(await read(who, 't-olive'), who).toBe(403);
  });
});

describe('Planning the timetable — what a planner may change on a staff record', () => {
  it('saves a Supervisor’s change to how a teacher’s lunch is split and their allowed subjects and classes, and answers with the planning row only (AC-PLAN-63)', async () => {
    const planning = { lunchParts: 3, allowedSubjectIds: ['b-math'], allowedClassroomIds: ['b-n1'] };
    const r = await as.sam.call('PUT', '/api/planner/teachers/t-olive', planning);
    expect(r.status).toBe(200);
    expect(Object.keys(r.body).sort()).toEqual(PLANNING_ROW);
    expect(r.body).toMatchObject(planning);
    expect(await olive()).toMatchObject(planning);
  });

  it('refuses a Supervisor’s change to a teacher’s name, colour, branches, working days or hours, or any HR-only or pay field — nothing changes (AC-PLAN-63)', async () => {
    const before = await olive();
    const refused: [Record<string, unknown>, string][] = [
      [{ name: 'Olivia' }, 'Only HR can change: name'], [{ color: '#000000' }, 'Only HR can change: color'],
      [{ branchIds: [A, B] }, 'Only HR can change: branchIds'], [{ workDays: [0, 1] }, 'Only HR can change working days, hours and the lunch break.'],
      [{ workStartMinute: 540 }, 'Only HR can change working days, hours and the lunch break.'], [{ workEndMinute: 900 }, 'Only HR can change working days, hours and the lunch break.'],
      [{ lunchBreakMinutes: 45 }, 'Only HR can change working days, hours and the lunch break.'],
      [{ phone: '0199999999' }, 'Only HR can change: phone'], [{ dob: '1991-01-01' }, 'Only HR can change: dob'],
      [{ fixedSalaryAmount: 9999 }, 'Only HR can change: fixedSalaryAmount'], [{ hourlyRate: 99 }, 'Only HR can change: hourlyRate'],
      [{ isActive: false }, 'Only HR can change: isActive'], [{ name: 'Olivia', allowedSubjectIds: ['b-math'] }, 'Only HR can change: name'],
    ];
    for (const [body, message] of refused) {
      const r = await as.sam.call('PUT', '/api/planner/teachers/t-olive', body);
      expect([r.status, r.body.message], JSON.stringify(body)).toEqual([403, message]);
    }
    expect(await olive()).toEqual(before);
  });

  it('refuses a Supervisor adding or removing a staff member (AC-PLAN-63)', async () => {
    expect((await as.sam.call('POST', '/api/planner/teachers', { name: 'New', color: '#7c3aed' })).status).toBe(403);
    expect((await as.sam.call('DELETE', '/api/planner/teachers/t-olive')).status).toBe(403);
    expect(await olive()).toBeTruthy();
  });

  it('refuses an HR Team Lead without the function any change to the lunch split or allowed subjects or classes — for his own team too — and anything of someone outside his team; his own team’s lunch length he sets (AC-PLAN-73, 115, 125)', async () => {
    const mia = async () => (await db.select().from(teachers).where(eq(teachers.id, 't-mia')))[0];
    const before = { olive: await olive(), mia: await mia() };
    for (const id of ['t-olive', 't-mia']) {
      for (const body of [{ lunchParts: 3 }, { allowedSubjectIds: ['b-math'] }, { allowedClassroomIds: ['b-n1'] }]) {
        const r = await as.lee.call('PUT', `/api/planner/teachers/${id}`, body);
        expect([r.status, r.body.message], `${id} ${JSON.stringify(body)}`).toEqual([403, 'Only someone who plans the timetable can change what a teacher may teach or how their lunch is split.']);
      }
    }
    for (const body of [{ phone: '0199999999' }, { lunchBreakMinutes: 30 }]) {
      const outside = await as.lee.call('PUT', '/api/planner/teachers/t-olive', body);
      expect([outside.status, outside.body.message], JSON.stringify(body)).toEqual([403, OUTSIDE_TEAM]);
    }
    expect({ olive: await olive(), mia: await mia() }).toEqual(before);
    // His own team's HR fields he still changes — the lunch length among them.
    expect((await as.lee.call('PUT', '/api/planner/teachers/t-mia', { phone: '0199999999', lunchBreakMinutes: 30 })).status).toBe(200);
    expect(await mia()).toMatchObject({ phone: '0199999999', lunchBreakMinutes: 30 });
  });

  it('lets an HR Team Lead who also plans change the planning fields of someone outside their team — and nothing else of theirs (AC-PLAN-73)', async () => {
    const planning = { lunchParts: 3, allowedSubjectIds: ['b-math'], allowedClassroomIds: ['b-n1'] };
    expect((await as.leo.call('PUT', '/api/planner/teachers/t-olive', planning)).status).toBe(200);
    expect(await olive()).toMatchObject(planning);
    const before = await olive();
    for (const body of [{ name: 'Olivia' }, { color: '#000000' }, { branchIds: [A, B] }, { workStartMinute: 540 }, { lunchBreakMinutes: 40 }, { phone: '0199999999' }]) {
      expect((await as.leo.call('PUT', '/api/planner/teachers/t-olive', body)).status, JSON.stringify(body)).toBe(403);
    }
    expect(await olive()).toEqual(before);
  });

  it('tells an HR Team Lead who also plans “Only HR can change: …” for every other field of someone outside their team — working hours and HR-only fields too (AC-PLAN-73)', async () => {
    for (const [body, message] of [
      [{ name: 'Olivia' }, 'Only HR can change: name'], [{ branchIds: [A, B] }, 'Only HR can change: branchIds'],
      [{ workStartMinute: 540 }, 'Only HR can change'], [{ phone: '0199999999' }, 'Only HR can change'],
    ] as const) {
      const r = await as.leo.call('PUT', '/api/planner/teachers/t-olive', body);
      expect(r.status, JSON.stringify(body)).toBe(403);
      expect(r.body.message, JSON.stringify(body)).toMatch(new RegExp(`^${message}`));
    }
  });
});

describe('Planning the timetable — personal tasks stay out of it (AC-PLAN-65)', () => {
  it('lets a Supervisor who is Bea’s manager place a lesson over her personal task with no warning — the Planner never shows it, My team does', async () => {
    await db.insert(personalTasks).values({ id: 'pt-bea', teacherId: 't-bea', title: 'Dentist appointment', dayOfWeek: 0, startMinute: 600, durationMinutes: 60, createdAt: NOW, updatedAt: NOW });
    const placed = await as.sam.call('POST', '/api/planner/blocks', lesson({ teacherId: 't-bea' }));
    expect(placed.status).toBe(201);
    const planner = await Promise.all([
      `/api/planner/blocks?weekDate=${WEEK}&branchId=${B}`, '/api/planner/teachers', `/api/planner/timetables?branchId=${B}`,
    ].map(p => as.sam.call('GET', p)));
    for (const r of [placed, ...planner]) expect(JSON.stringify(r.body)).not.toContain('Dentist');
    // My team → Bea: Sam is above her, so he reads it — read-only.
    const mine = await as.sam.call('GET', '/api/teachers/t-bea/personal-tasks');
    expect([mine.status, mine.body.tasks.map((t: { title: string }) => t.title)]).toEqual([200, ['Dentist appointment']]);
    expect((await as.sam.call('POST', '/api/teachers/t-bea/personal-tasks', { title: 'x', dayOfWeek: 1, startMinute: 600, durationMinutes: 30 })).status).toBe(403);
    // A planner who isn't above her never sees them.
    expect((await as.oli.call('GET', '/api/teachers/t-bea/personal-tasks')).status).toBe(403);
  });
});
