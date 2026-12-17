import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoles, authRoleViews, classrooms, placeholderTeachers, plannerTaskCategories, plannerTasks, savedTimetables, scheduleBlocks, subjects,
  systemSettings, teachers, users,
} from '../../db/schema.js';
import { BRANCHES_SETTING } from '../../services/branches.logic.js';
import { resetTables } from './testDb.js';
import { anonymous, signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';
import { CATEGORY, taskCategoryRows } from '../fixtures/taskCategories.js';

// Planner → deleting a task (operations-planner.md BR-PLAN-34 / 35, AC-PLAN-29 to 31, 39, 47; task-categories.md
// AC-TCAT-5), over real HTTP: refused while the task is planned in any branch's working week, a draft, a scheduled or a
// published timetable — saying where; allowed when it's only in the past, which keeps its name, colour and icon; and
// once deleted it can't come back onto a timetable by any path (add, undo / redo, load, publish).
//
// Paula plans the timetable through a custom access role with the Operation module and “Plan the timetable” (BR-PLAN-47);
// Hana's role (HR) doesn't have it, and Toby's has only the Tools module, which no longer plans (BR-PLAN-52).

const NOW = new Date('2026-01-01T00:00:00Z');
const SAVED = new Date('2026-06-01T08:00:00Z');
const WEEK = '2000-01-03';
const OLDER_WEEK = new Date('1999-12-27T00:00:00Z');
const A = 'branch-a';
const B = 'branch-b';
let server: LiveServer;
let admin: Caller, paula: Caller, hana: Caller, toby: Caller;

const task = (id: string, name: string, categoryId: string, icon: string | null = null) => ({ id, name, categoryId, icon, defaultDuration: 30, createdAt: NOW });
/** A block as stored in a saved timetable. */
const stored = (over: Record<string, unknown> = {}) => ({
  dayOfWeek: 0, startMinute: 720, durationMinutes: 30, teacherId: null, subjectId: null, taskId: 'lunch', classroomId: null, notes: null, ...over,
});
const lunchTimes = (n: number) => Array.from({ length: n }, (_, i) => stored({ dayOfWeek: i }));
const timetable = (id: string, name: string, branchId: string, status: string, blocks: unknown[], over: Partial<typeof savedTimetables.$inferInsert> = {}) =>
  ({ id, name, branchId, status, blocks: blocks as never, publishAt: null, createdAt: NOW, updatedAt: SAVED, ...over });
/** A block in a branch's working copy (the Planner's working week unless said). */
const workingBlock = (id: string, branchId: string, taskId: string | null, dayOfWeek = 0, weekDate = new Date(`${WEEK}T00:00:00Z`)) =>
  ({ id, weekDate, branchId, dayOfWeek, startMinute: 720, durationMinutes: 30, taskId, createdAt: NOW, updatedAt: NOW });

const taskIds = async () => (await db.select({ id: plannerTasks.id }).from(plannerTasks)).map(t => t.id).sort();
const snapshot = async (id: string) => (await db.select().from(savedTimetables).where(eq(savedTimetables.id, id)))[0];
const weekOf = async (branchId: string) => (await db.select().from(scheduleBlocks).where(eq(scheduleBlocks.branchId, branchId)))
  .filter(b => b.weekDate.toISOString().startsWith(WEEK)).map(b => `${b.dayOfWeek}@${b.startMinute}:${b.taskId ?? b.subjectId}`).sort();

beforeAll(async () => {
  await resetTables(users, authRoleViews, authRoleModules, authRoles);
  await db.insert(authRoles).values([
    { id: 'role-planner', name: 'Timetable planner', createdAt: NOW, updatedAt: NOW },
    { id: 'role-office', name: 'Office (no planning)', createdAt: NOW, updatedAt: NOW },
    { id: 'role-tools', name: 'Tools only', createdAt: NOW, updatedAt: NOW },
  ]);
  await db.insert(authRoleModules).values([
    { id: 'arm-planner', authRoleId: 'role-planner', module: 'OPERATION', createdAt: NOW },
    { id: 'arm-office', authRoleId: 'role-office', module: 'HR', createdAt: NOW },
    { id: 'arm-tools', authRoleId: 'role-tools', module: 'TOOLS', createdAt: NOW },
  ]);
  await db.insert(authRoleViews).values({ id: 'arv-planner', authRoleId: 'role-planner', view: 'OPERATION_TIMETABLE_PLAN', createdAt: NOW });
  await db.insert(users).values([
    await activeUser({ id: 'u-admin', email: 'admin@kindertech.test', role: 'ADMIN' }),
    await activeUser({ id: 'u-paula', email: 'paula@kindertech.test', name: 'Paula', role: 'USER', authRoleId: 'role-planner' }),
    await activeUser({ id: 'u-hana', email: 'hana@kindertech.test', name: 'Hana', role: 'USER', authRoleId: 'role-office' }),
    await activeUser({ id: 'u-toby', email: 'toby@kindertech.test', name: 'Toby', role: 'USER', authRoleId: 'role-tools' }),
  ]);
  server = await startLiveServer();
  [admin, paula, hana, toby] = await Promise.all(['admin', 'paula', 'hana', 'toby'].map(n => signIn(server.base, `${n}@kindertech.test`, PASSWORD)));
}, 120_000);

beforeEach(async () => {
  await resetTables(scheduleBlocks, savedTimetables, classrooms, subjects, teachers, placeholderTeachers, plannerTasks, plannerTaskCategories);
  await db.insert(plannerTaskCategories).values(taskCategoryRows);
  await db.insert(plannerTasks).values([task('lunch', 'Lunch duty', CATEGORY.break, 'utensils'), task('gate', 'Gate duty', CATEGORY.duty)]);
  await db.delete(systemSettings).where(eq(systemSettings.key, BRANCHES_SETTING));
  await db.insert(systemSettings).values({ id: 'set-branches', key: BRANCHES_SETTING, value: [{ id: A, name: 'Bukit Indah', address: 'x' }, { id: B, name: 'Skudai', address: 'y' }] as never, updatedAt: NOW });
});

afterAll(async () => {
  await db.delete(systemSettings).where(eq(systemSettings.key, BRANCHES_SETTING));
  await server?.close();
  await pool.end();
});

describe('Deleting a task that is planned somewhere — refused, saying where', () => {
  it('refuses deleting a task planned in branch A’s working week (2), branch B’s draft “Term 2” (1) and branch A’s published timetable (3) — listing those three places — and the task stays (AC-PLAN-29)', async () => {
    await db.insert(scheduleBlocks).values([workingBlock('w1', A, 'lunch', 0), workingBlock('w2', A, 'lunch', 1), workingBlock('w3', A, 'gate', 2)]);
    await db.insert(savedTimetables).values([
      timetable('tt-b-draft', 'Term 2', B, 'draft', lunchTimes(1)),
      timetable('tt-a-pub', 'Term 1', A, 'published', lunchTimes(3)),
    ]);
    const r = await admin.call('DELETE', '/api/planner/tasks/lunch');
    expect(r.status).toBe(409);
    expect(r.body.message).toBe('“Lunch duty” is planned in 3 places — take it out of each first.');
    expect(r.body.places.map((p: { branchName: string; kind: string; timetableName: string | null; count: number }) => [p.branchName, p.kind, p.timetableName, p.count])).toEqual([
      ['Bukit Indah', 'published', 'Term 1', 3],
      ['Bukit Indah', 'working', null, 2],
      ['Skudai', 'draft', 'Term 2', 1],
    ]);
    expect(await taskIds()).toEqual(['gate', 'lunch']);
  });

  it('the server answers “where is it planned” with exactly the places a delete is refused for — a scheduled timetable counts, a past one doesn’t (AC-PLAN-30)', async () => {
    await db.insert(scheduleBlocks).values([workingBlock('w1', B, 'lunch')]);
    await db.insert(savedTimetables).values([
      timetable('tt-sched', 'Next year', A, 'scheduled', lunchTimes(2), { publishAt: new Date('2099-01-01T00:00:00Z') }),
      timetable('tt-past', 'Last year', A, 'past', lunchTimes(4)),
    ]);
    const where = await admin.call('GET', '/api/planner/tasks/lunch/planned-where');
    expect(where.status).toBe(200);
    expect(where.body.taskName).toBe('Lunch duty');
    expect(where.body.usedInPast).toBe(true);
    expect(where.body.places).toEqual([
      { branchId: A, branchName: 'Bukit Indah', kind: 'scheduled', timetableId: 'tt-sched', timetableName: 'Next year', publishAt: '2099-01-01T00:00:00.000Z', savedAt: SAVED.toISOString(), count: 2 },
      { branchId: B, branchName: 'Skudai', kind: 'working', timetableId: null, timetableName: null, publishAt: null, savedAt: null, count: 1 },
    ]);
    const del = await admin.call('DELETE', '/api/planner/tasks/lunch');
    expect(del.status).toBe(409);
    expect(del.body.places).toEqual(where.body.places);
    expect(await taskIds()).toEqual(['gate', 'lunch']);
    expect((await snapshot('tt-past')).blocks).toEqual(lunchTimes(4)); // refused → the past one isn't touched either
  });

  it('says “1 place — take it out of it first” when it’s planned in just one', async () => {
    await db.insert(savedTimetables).values(timetable('tt-draft', 'Draft', A, 'draft', lunchTimes(1)));
    const r = await admin.call('DELETE', '/api/planner/tasks/lunch');
    expect(r.status).toBe(409);
    expect(r.body.message).toBe('“Lunch duty” is planned in 1 place — take it out of it first.');
  });

  it('a task in a branch’s working copy only in an older week (not the working week) doesn’t stop the delete (AC-PLAN-47)', async () => {
    await db.insert(scheduleBlocks).values(workingBlock('old', A, 'lunch', 0, OLDER_WEEK));
    const where = await admin.call('GET', '/api/planner/tasks/lunch/planned-where');
    expect(where.body).toEqual({ taskName: 'Lunch duty', places: [], usedInPast: false });
    expect((await admin.call('DELETE', '/api/planner/tasks/lunch')).status).toBe(204);
    expect(await taskIds()).toEqual(['gate']);
  });
});

describe('Deleting a task used only in the past — allowed, and the past keeps it', () => {
  const pastBlocks = [
    stored({ dayOfWeek: 0, notes: 'with tray' }), stored({ dayOfWeek: 1 }),
    stored({ dayOfWeek: 2, taskId: 'gate', startMinute: 450 }), stored({ dayOfWeek: 0, taskId: null, subjectId: 'math', startMinute: 480, durationMinutes: 60 }),
  ];
  beforeEach(async () => {
    await db.insert(savedTimetables).values([
      timetable('tt-past', 'Last year', A, 'past', pastBlocks),
      timetable('tt-past-other', 'Two years ago', A, 'past', [stored({ taskId: 'gate' })], { updatedAt: new Date('2025-01-01T00:00:00Z') }),
      timetable('tt-pub', 'Term 1', A, 'published', [stored({ taskId: 'gate' })]),
      timetable('tt-draft', 'Draft', B, 'draft', [stored({ taskId: null, subjectId: 'math' })]),
    ]);
  });

  it('deletes “Lunch duty” used only in a past timetable; the past timetable’s blocks keep its name, its category’s colour and its icon — every other block and timetable untouched, and its “last changed” time too (AC-PLAN-39, 47)', async () => {
    const before = await db.select().from(savedTimetables);
    const where = await admin.call('GET', '/api/planner/tasks/lunch/planned-where');
    expect(where.body).toEqual({ taskName: 'Lunch duty', places: [], usedInPast: true });

    expect((await admin.call('DELETE', '/api/planner/tasks/lunch')).status).toBe(204);
    expect(await taskIds()).toEqual(['gate']);

    const past = await snapshot('tt-past');
    const keep = { taskName: 'Lunch duty', taskColor: '#22c55e', taskIcon: 'utensils' };
    expect(past.blocks).toEqual([{ ...pastBlocks[0], ...keep }, { ...pastBlocks[1], ...keep }, pastBlocks[2], pastBlocks[3]]);
    expect(past.updatedAt.toISOString()).toBe(SAVED.toISOString());
    expect(past.status).toBe('past');
    for (const id of ['tt-past-other', 'tt-pub', 'tt-draft']) expect(await snapshot(id), id).toEqual(before.find(t => t.id === id));
  });

  it('keeps the colour the task had when it was deleted, even after its old category is recoloured (AC-TCAT-5)', async () => {
    expect((await admin.call('DELETE', '/api/planner/tasks/lunch')).status).toBe(204);
    expect((await admin.call('PUT', `/api/planner/task-categories/${CATEGORY.break}`, { color: '#14b8a6' })).status).toBe(200);
    const kept = ((await snapshot('tt-past')).blocks as { taskId: string | null; taskColor?: string }[]).filter(b => b.taskId === 'lunch');
    expect(kept.map(b => b.taskColor)).toEqual(['#22c55e', '#22c55e']);
  });

  it('opening that past timetable afterwards leaves its 2 “Lunch duty” blocks out and says so — the rest is loaded (AC-PLAN-39)', async () => {
    await db.insert(subjects).values({ id: 'math', name: 'Math', color: '#ef4444', branchId: A, defaultDuration: 60, createdAt: NOW });
    await db.insert(scheduleBlocks).values(workingBlock('w-old', A, 'gate', 4));
    expect((await admin.call('DELETE', '/api/planner/tasks/lunch')).status).toBe(204);
    const r = await admin.call('POST', `/api/planner/timetables/tt-past/load?weekDate=${WEEK}`);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ message: 'Timetable loaded', blockCount: 2, leftOut: [{ name: 'Lunch duty', count: 2 }], notPlanned: null });
    expect(await weekOf(A)).toEqual(['0@480:math', '2@450:gate']);
  });
});

describe('A deleted task can’t come back onto a timetable (AC-PLAN-31)', () => {
  const lunchBlock = { dayOfWeek: 0, startMinute: 720, durationMinutes: 30, taskId: 'lunch' };
  beforeEach(async () => {
    await db.insert(scheduleBlocks).values(workingBlock('w-gate', A, 'gate', 3));
    expect((await admin.call('DELETE', '/api/planner/tasks/lunch')).status).toBe(204);
  });

  it('adding a block of the deleted task is refused with “That task no longer exists.” — a live task is still added', async () => {
    const r = await admin.call('POST', '/api/planner/blocks', { weekDate: WEEK, branchId: A, ...lunchBlock });
    expect(r.status).toBe(409);
    expect(r.body.message).toBe('That task no longer exists.');
    expect(await weekOf(A)).toEqual(['3@720:gate']);
    expect((await admin.call('POST', '/api/planner/blocks', { weekDate: WEEK, branchId: A, ...lunchBlock, taskId: 'gate' })).status).toBe(201);
  });

  it('undo / redo of one change can’t put it back — and can’t turn a block into it', async () => {
    const add = await admin.call('POST', '/api/planner/blocks/apply', { weekDate: WEEK, branchId: A, deletes: [], updates: [], creates: [lunchBlock] });
    expect(add.status).toBe(409);
    expect(add.body.message).toBe('That task no longer exists.');
    const change = await admin.call('POST', '/api/planner/blocks/apply', { weekDate: WEEK, branchId: A, deletes: [], updates: [{ id: 'w-gate', data: { ...lunchBlock, dayOfWeek: 3 } }], creates: [] });
    expect(change.status).toBe(409);
    expect(await weekOf(A)).toEqual(['3@720:gate']);
  });

  it('putting the whole week back (undo / redo / clear) with the deleted task in it is refused, saying when — the week stays as it was', async () => {
    const r = await admin.call('PUT', '/api/planner/blocks/replace', { weekDate: WEEK, branchId: A, blocks: [{ ...lunchBlock, taskId: 'gate', dayOfWeek: 3 }, lunchBlock] });
    expect(r.status).toBe(409);
    expect(r.body.message).toBe('Monday 12 PM: That task no longer exists.');
    expect(await weekOf(A)).toEqual(['3@720:gate']);
  });

  it('a timetable still holding the deleted task can’t be published — named by its kept name, or “A deleted task” — and stays as it was', async () => {
    await db.insert(savedTimetables).values([
      timetable('tt-kept', 'Last year', A, 'past', [stored({ taskName: 'Lunch duty' })]),
      timetable('tt-raw', 'Old draft', A, 'draft', [stored()]),
    ]);
    const kept = await admin.call('POST', '/api/planner/timetables/tt-kept/publish', {});
    expect(kept.status).toBe(409);
    expect(kept.body.message).toBe('This timetable still has “Lunch duty”, which was deleted. Open it and save it before publishing.');
    const raw = await admin.call('POST', '/api/planner/timetables/tt-raw/publish', { at: '2099-01-01T00:00:00+08:00' });
    expect(raw.status).toBe(409);
    expect(raw.body.message).toBe('This timetable still has “A deleted task”, which was deleted. Open it and save it before publishing.');
    expect([(await snapshot('tt-kept')).status, (await snapshot('tt-raw')).status]).toEqual(['past', 'draft']);
  });

  it('publishing a timetable that isn’t there any more still says so', async () => {
    const r = await admin.call('POST', '/api/planner/timetables/tt-gone/publish', {});
    expect(r.status).toBe(404);
    expect(r.body.message).toBe('That timetable isn’t there any more.');
  });
});

describe('Opening a saved timetable that can’t be read', () => {
  it('refuses with “This timetable can’t be read — nothing was changed.” and leaves the working week exactly as it was', async () => {
    await db.insert(scheduleBlocks).values([workingBlock('w1', A, 'gate', 0), workingBlock('w2', A, 'lunch', 1)]);
    await db.insert(savedTimetables).values([
      timetable('tt-text', 'Broken text', A, 'draft', 'not a list' as never),
      timetable('tt-object', 'An object', A, 'draft', { taskId: 'gate' } as never),
    ]);
    for (const id of ['tt-text', 'tt-object']) {
      const r = await admin.call('POST', `/api/planner/timetables/${id}/load?weekDate=${WEEK}`);
      expect(r.status, id).toBe(400);
      expect(r.body.message).toBe('This timetable can’t be read — nothing was changed.');
    }
    expect(await weekOf(A)).toEqual(['0@720:gate', '1@720:lunch']);
  });

  it('loads a timetable with no deleted tasks as before, with nothing left out', async () => {
    await db.insert(savedTimetables).values(timetable('tt-ok', 'Term 1', A, 'draft', [stored(), stored({ taskId: 'gate', dayOfWeek: 1 })]));
    const r = await admin.call('POST', `/api/planner/timetables/tt-ok/load?weekDate=${WEEK}`);
    expect(r.body).toEqual({ message: 'Timetable loaded', blockCount: 2, leftOut: [], notPlanned: null });
    expect(await weekOf(A)).toEqual(['0@720:lunch', '1@720:gate']);
  });
});

describe('Deleting a task — a task that isn’t there, and who may', () => {
  it('a task that isn’t there any more is 404 “That task isn’t there any more.” — for “where is it planned” and for delete', async () => {
    for (const [method, path] of [['GET', '/api/planner/tasks/ghost/planned-where'], ['DELETE', '/api/planner/tasks/ghost']] as const) {
      const r = await admin.call(method, path);
      expect(r.status, path).toBe(404);
      expect(r.body.message).toBe('That task isn’t there any more.');
    }
    // Deleting twice: the second is 404.
    expect((await admin.call('DELETE', '/api/planner/tasks/gate')).status).toBe(204);
    expect((await admin.call('DELETE', '/api/planner/tasks/gate')).status).toBe(404);
  });

  it('refuses someone without “Plan the timetable” — HR, or the Tools module alone — (403) and anybody not signed in (401); nothing is deleted', async () => {
    for (const [method, path] of [['GET', '/api/planner/tasks/lunch/planned-where'], ['DELETE', '/api/planner/tasks/lunch']] as const) {
      expect((await hana.call(method, path)).status, `${method} ${path}`).toBe(403);
      expect((await toby.call(method, path)).status, `Tools: ${method} ${path}`).toBe(403);
      expect((await anonymous(server.base).call(method, path)).status, `${method} ${path}`).toBe(401);
    }
    expect(await taskIds()).toEqual(['gate', 'lunch']);
  });

  it('lets someone whose custom access role includes “Plan the timetable” check where a task is planned and delete it', async () => {
    expect((await paula.call('GET', '/api/planner/tasks/lunch/planned-where')).body).toEqual({ taskName: 'Lunch duty', places: [], usedInPast: false });
    expect((await paula.call('DELETE', '/api/planner/tasks/lunch')).status).toBe(204);
    expect(await taskIds()).toEqual(['gate']);
  });
});
