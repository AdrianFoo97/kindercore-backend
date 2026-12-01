import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { classrooms, savedTimetables, scheduleBlocks, subjects, systemSettings, teachers, placeholderTeachers, plannerTasks, plannerTaskCategories, users } from '../../db/schema.js';
import { BRANCHES_SETTING } from '../../services/branches.logic.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';
import { CATEGORY, taskCategoryRows } from '../fixtures/taskCategories.js';

// Operations Planner over real HTTP: the server refuses a block that breaks a
// teacher's rules or double-books them (across branches too); a branch's week
// is replaced in one step; Auto-plan fills the missing lessons; saved
// timetables belong to a branch.

const NOW = new Date('2026-01-01T00:00:00Z');
const WEEK = '2000-01-03';
const A = 'branch-a';
const B = 'branch-b';
let server: LiveServer;
let admin: Caller;

beforeAll(async () => {
  await resetTables(users);
  await db.insert(users).values(await activeUser({ id: 'u-admin', email: 'admin@kindertech.test', role: 'ADMIN' }));
  server = await startLiveServer();
  admin = await signIn(server.base, 'admin@kindertech.test', PASSWORD);
}, 120_000);
beforeEach(async () => {
  await resetTables(scheduleBlocks, savedTimetables, classrooms, subjects, teachers, placeholderTeachers, plannerTasks, plannerTaskCategories);
  await db.insert(plannerTaskCategories).values(taskCategoryRows);
  await db.delete(systemSettings).where(eq(systemSettings.key, BRANCHES_SETTING));
  await db.insert(systemSettings).values({ id: 'set-branches', key: BRANCHES_SETTING, value: [{ id: A, name: 'Bukit Indah', address: 'x' }, { id: B, name: 'Skudai', address: 'y' }] as never, updatedAt: NOW });
  await db.insert(classrooms).values([
    { id: 'n1', name: 'N1', branchId: A, startMinute: 480, endMinute: 720, daysOfWeek: [0, 1, 2, 3, 4] as never, createdAt: NOW, updatedAt: NOW },
    { id: 's-n1', name: 'N1', branchId: B, createdAt: NOW, updatedAt: NOW },
  ]);
  await db.insert(subjects).values([
    { id: 'math', name: 'Math', color: '#ef4444', branchId: A, defaultDuration: 60, classLessons: { n1: 2 } as never, maxPerDay: 3, createdAt: NOW },
    { id: 'art', name: 'Art', color: '#22c55e', branchId: A, defaultDuration: 60, createdAt: NOW },
  ]);
  await db.insert(teachers).values([
    { id: 'amy', name: 'Amy', color: '#7c3aed', branchIds: [A, B] as never, allowedSubjectIds: ['math'] as never, workStartMinute: 420, workEndMinute: 1080, createdAt: NOW, updatedAt: NOW },
    { id: 'ben', name: 'Ben', color: '#2563eb', branchIds: [B] as never, workStartMinute: 420, workEndMinute: 1080, createdAt: NOW, updatedAt: NOW },
  ] as never);
});
afterAll(async () => {
  await db.delete(systemSettings).where(eq(systemSettings.key, BRANCHES_SETTING));
  await server?.close();
  await pool.end();
});

const lesson = (over: Record<string, unknown> = {}) => ({ weekDate: WEEK, branchId: A, dayOfWeek: 0, startMinute: 480, durationMinutes: 60, teacherId: 'amy', subjectId: 'math', classroomId: 'n1', ...over });
const blocksAt = async (branchId: string) => (await admin.call('GET', `/api/planner/blocks?weekDate=${WEEK}&branchId=${branchId}`)).body as { id: string; teacherId: string }[];

describe('Planner — the server keeps to the rules', () => {
  it('refuses a teacher outside their subjects or branch, with the reason', async () => {
    const art = await admin.call('POST', '/api/planner/blocks', lesson({ subjectId: 'art' }));
    expect(art.status).toBe(409);
    expect(art.body.message).toBe('Amy can’t teach this subject.');
    expect((await admin.call('POST', '/api/planner/blocks', lesson({ teacherId: 'ben' }))).body.message).toBe('Ben doesn’t work at this branch.');
    expect((await admin.call('POST', '/api/planner/blocks', lesson())).status).toBe(201);
  });

  it('won’t book a teacher at one branch while they’re booked at another — even when skipping this branch’s clashes', async () => {
    await admin.call('POST', '/api/planner/blocks', { weekDate: WEEK, branchId: B, dayOfWeek: 0, startMinute: 480, durationMinutes: 60, teacherId: 'amy', classroomId: 's-n1' });
    const r = await admin.call('POST', '/api/planner/blocks', lesson({ skipConflictCheck: true }));
    expect(r.status).toBe(409);
    expect(r.body.message).toBe('Amy is already at another branch then.');
  });

  it('replaces one branch’s week in a single step — the other branch is untouched', async () => {
    await admin.call('POST', '/api/planner/blocks', lesson());
    await admin.call('POST', '/api/planner/blocks', { weekDate: WEEK, branchId: B, dayOfWeek: 1, startMinute: 480, durationMinutes: 60, teacherId: 'ben', classroomId: 's-n1' });
    const r = await admin.call('PUT', '/api/planner/blocks/replace', { weekDate: WEEK, branchId: A, blocks: [] });
    expect(r.body).toEqual({ blockCount: 0 });
    expect(await blocksAt(A)).toEqual([]);
    expect((await blocksAt(B)).map(b => b.teacherId)).toEqual(['ben']);
  });

  it('refuses to put back a week with a double-booking (undo / redo / load) — and says when', async () => {
    const twice = [480, 480].map(() => ({ dayOfWeek: 0, startMinute: 480, durationMinutes: 60, teacherId: 'amy', subjectId: 'math', classroomId: 'n1' }));
    twice[1] = { ...twice[1], classroomId: null as never };
    const r = await admin.call('PUT', '/api/planner/blocks/replace', { weekDate: WEEK, branchId: A, blocks: twice });
    expect(r.status).toBe(409);
    expect(r.body.message).toBe('Monday 8 AM: Amy is already booked then.');
    expect(await blocksAt(A)).toEqual([]);
  });

  it('swaps two blocks in one step, and refuses a swap that would double-book a teacher', async () => {
    await db.insert(classrooms).values({ id: 'n2', name: 'N2', branchId: A, createdAt: NOW, updatedAt: NOW });
    const x = (await admin.call('POST', '/api/planner/blocks', lesson({ startMinute: 480 }))).body.id; // Amy, N1, 8 AM
    const y = (await admin.call('POST', '/api/planner/blocks', lesson({ startMinute: 540, classroomId: 'n2', teacherId: null }))).body.id; // no teacher, N2, 9 AM
    const z = (await admin.call('POST', '/api/planner/blocks', lesson({ startMinute: 540, teacherId: 'amy', classroomId: 'n1' }))).body.id; // Amy, N1, 9 AM
    // Swapping x (Amy, 8 AM) with y (9 AM) would put Amy in N2 at 9 AM while she's in N1 at 9 AM.
    const bad = await admin.call('POST', '/api/planner/blocks/swap', { aId: x, bId: y });
    expect(bad.status).toBe(409);
    expect(bad.body.message).toBe('Amy is already booked then.');
    expect((await admin.call('POST', '/api/planner/blocks/swap', { aId: x, bId: z })).status).toBe(200);
  });

  it('undoes one change on its own — only the blocks it touched — and refuses what would break a rule', async () => {
    const x = (await admin.call('POST', '/api/planner/blocks', lesson({ startMinute: 480 }))).body.id; // Amy, N1, 8 AM
    const y = (await admin.call('POST', '/api/planner/blocks', lesson({ startMinute: 600, teacherId: null }))).body.id; // N1, 10 AM
    const data = (start: number, teacherId: string | null) => ({ dayOfWeek: 0, startMinute: start, durationMinutes: 60, teacherId, subjectId: 'math', taskId: null, classroomId: 'n1', assignedTeacherIds: null, notes: null });
    // Put x back to 9 AM and bring a deleted block back — y is never touched.
    const r = await admin.call('POST', '/api/planner/blocks/apply', { weekDate: WEEK, branchId: A, deletes: [], updates: [{ id: x, data: data(540, 'amy') }], creates: [{ ...data(660, null), subjectId: 'art' }] });
    expect(r.status).toBe(200);
    expect(r.body.createdIds).toHaveLength(1);
    const week = await blocksAt(A) as unknown as { id: string; startMinute: number }[];
    expect(week.find(b => b.id === x)?.startMinute).toBe(540);
    expect(week.find(b => b.id === y)?.startMinute).toBe(600);
    expect(week).toHaveLength(3);
    // Outside N1's hours (8 AM–12 PM) is refused, and nothing changes.
    const bad = await admin.call('POST', '/api/planner/blocks/apply', { weekDate: WEEK, branchId: A, deletes: [y], updates: [{ id: x, data: data(720, 'amy') }], creates: [] });
    expect(bad.status).toBe(409);
    expect(bad.body.message).toBe('N1 runs 8 AM–12 PM.');
    expect(await blocksAt(A)).toHaveLength(3);
  });

  it('auto-plans the lessons a class still needs, with an allowed free teacher, and says what it couldn’t', async () => {
    await db.insert(subjects).values({ id: 'music', name: 'Music', color: '#06b6d4', branchId: A, defaultDuration: 60, classLessons: { n1: 1 } as never, createdAt: NOW });
    const r = await admin.call('POST', '/api/planner/blocks/auto-plan', { weekDate: WEEK, branchId: A });
    expect(r.status).toBe(200);
    expect(r.body.added).toBe(2); // Math × 2 for N1, by Amy
    expect(r.body.unplaced).toEqual([expect.objectContaining({ subjectName: 'Music', missing: 1, reason: 'No teacher at this branch is allowed to teach it.' })]);
    expect((await blocksAt(A)).every(b => b.teacherId === 'amy')).toBe(true);
    // Running it again re-plans the same lessons — nothing doubles up.
    expect((await admin.call('POST', '/api/planner/blocks/auto-plan', { weekDate: WEEK, branchId: A })).body.added).toBe(2);
    expect(await blocksAt(A)).toHaveLength(2);
  });

  it('saves the tasks Auto-plan places as tasks — not as empty lessons — and re-plans them on the next run', async () => {
    await db.insert(plannerTasks).values({ id: 'lunch', name: 'Lunch', categoryId: CATEGORY.break, defaultDuration: 30, timesPerDay: 1, daysOfWeek: [0] as never, requiredForAll: true, usesWorkTime: false, autoPlanned: true, createdAt: NOW });
    await admin.call('POST', '/api/planner/blocks/auto-plan', { weekDate: WEEK, branchId: A });
    const week = (await admin.call('GET', `/api/planner/blocks?weekDate=${WEEK}&branchId=${A}`)).body as { taskId: string | null; subjectId: string | null; teacherId: string }[];
    const lunches = week.filter(b => b.taskId === 'lunch');
    expect(lunches).toHaveLength(1); // Amy is the only teacher at this branch
    expect(week.some(b => !b.taskId && !b.subjectId)).toBe(false);
    // Running it again re-plans the task too — never doubled.
    await admin.call('POST', '/api/planner/blocks/auto-plan', { weekDate: WEEK, branchId: A });
    expect(((await admin.call('GET', `/api/planner/blocks?weekDate=${WEEK}&branchId=${A}`)).body as { taskId: string | null }[]).filter(b => b.taskId === 'lunch')).toHaveLength(1);
  });

  it('plans a task exactly the same whatever category it’s in — a category named “Break” changes nothing', async () => {
    await db.insert(plannerTasks).values({ id: 'lunch', name: 'Lunch', categoryId: CATEGORY.break, defaultDuration: 30, timesPerDay: 1, timesPerWeek: 3, daysOfWeek: [0, 1, 2] as never, requiredForAll: true, usesWorkTime: false, autoPlanned: true, timeWindows: [{ start: 720, end: 840 }] as never, createdAt: NOW });
    // Auto-plan takes a fresh random seed each run; the same seed both times, so any difference is the category's doing.
    const week = async () => {
      const seed = vi.spyOn(Math, 'random').mockReturnValue(0.42);
      try {
        expect((await admin.call('POST', '/api/planner/blocks/auto-plan', { weekDate: WEEK, branchId: A })).status).toBe(200);
      } finally { seed.mockRestore(); }
      return ((await admin.call('GET', `/api/planner/blocks?weekDate=${WEEK}&branchId=${A}`)).body as { taskId: string | null; subjectId: string | null; teacherId: string; dayOfWeek: number; startMinute: number; durationMinutes: number }[])
        .map(b => `${b.dayOfWeek} ${b.startMinute} ${b.durationMinutes} ${b.teacherId} ${b.taskId ?? b.subjectId}`).sort();
    };
    const inBreak = await week();
    expect(inBreak.filter(b => b.endsWith('lunch'))).toHaveLength(3);
    // Moved into a new category, "Meals", with every setting of its own the same
    const meals = await admin.call('POST', '/api/planner/task-categories', { name: 'Meals', color: '#14b8a6', newTasksUseWorkTime: true });
    expect((await admin.call('PUT', '/api/planner/tasks/lunch', { categoryId: meals.body.id })).status).toBe(200);
    expect(await week()).toEqual(inBreak);
  });

  it('keeps locked blocks exactly where they are and re-plans the rest around them', async () => {
    // Lock Math on Monday 11 AM — Auto-plan must keep it and plan only the second Math lesson.
    const locked = (await admin.call('POST', '/api/planner/blocks', lesson({ startMinute: 660 }))).body.id;
    expect((await admin.call('PUT', `/api/planner/blocks/${locked}`, { isLocked: true })).status).toBe(200);
    const loose = (await admin.call('POST', '/api/planner/blocks', lesson({ dayOfWeek: 2, startMinute: 600 }))).body.id;
    const r = await admin.call('POST', '/api/planner/blocks/auto-plan', { weekDate: WEEK, branchId: A });
    expect(r.body.added).toBe(1); // only the lesson still missing
    const week = await blocksAt(A) as unknown as { id: string; startMinute: number; dayOfWeek: number; isLocked: boolean }[];
    expect(week).toHaveLength(2);
    expect(week.find(b => b.id === locked)).toMatchObject({ dayOfWeek: 0, startMinute: 660, isLocked: true });
    expect(week.some(b => b.id === loose)).toBe(false); // unlocked → re-planned
  });

  it('saves over an open timetable, and publishes one per branch — the one before goes back to draft', async () => {
    await admin.call('POST', '/api/planner/blocks', lesson());
    const a = (await admin.call('POST', '/api/planner/timetables', { name: 'Term 1', weekDate: WEEK, branchId: A })).body;
    const b = (await admin.call('POST', '/api/planner/timetables', { name: 'Term 2', weekDate: WEEK, branchId: A })).body;
    expect(a.status).toBe('draft');
    // Save over Term 1 — no new copy.
    expect((await admin.call('POST', '/api/planner/timetables', { id: a.id, name: 'Term 1 v2', weekDate: WEEK, branchId: A })).status).toBe(200);
    const list = async () => (await admin.call('GET', `/api/planner/timetables?branchId=${A}`)).body as { id: string; name: string; status: string; blockCount: number }[];
    expect((await list()).map(t => t.name).sort()).toEqual(['Term 1 v2', 'Term 2']);
    expect((await list())[0].blockCount).toBe(1);
    await admin.call('POST', `/api/planner/timetables/${a.id}/publish`);
    await admin.call('POST', `/api/planner/timetables/${b.id}/publish`);
    const byId = new Map((await list()).map(t => [t.id, t.status]));
    expect(byId.get(b.id)).toBe('published');
    expect(byId.get(a.id)).toBe('past'); // the one before is kept, not live
    await admin.call('POST', `/api/planner/timetables/${b.id}/unpublish`);
    expect((await list()).find(t => t.id === b.id)?.status).toBe('draft');
    expect((await list()).some(t => t.status === 'published')).toBe(false);
  });

  it('keeps at most 10 drafts per branch — an 11th is refused with the reason', async () => {
    for (let i = 0; i < 10; i++) expect((await admin.call('POST', '/api/planner/timetables', { name: `D${i}`, weekDate: WEEK, branchId: A })).status).toBe(201);
    const r = await admin.call('POST', '/api/planner/timetables', { name: 'One too many', weekDate: WEEK, branchId: A });
    expect(r.status).toBe(409);
    expect(r.body.message).toBe('This branch already has 10 drafts — delete one first.');
    // Another branch has its own 10.
    expect((await admin.call('POST', '/api/planner/timetables', { name: 'Skudai', weekDate: WEEK, branchId: B })).status).toBe(201);
  });

  it('says which saved timetable the working copy is exactly — not once a block changes, and only when asked for a week', async () => {
    type Row = { id: string; name: string; matchesWorkingCopy?: boolean };
    const x = (await admin.call('POST', '/api/planner/blocks', lesson({ startMinute: 480 }))).body.id; // Amy, N1, 8 AM
    await admin.call('POST', '/api/planner/blocks', lesson({ startMinute: 600, teacherId: null })); // N1, 10 AM
    await admin.call('POST', '/api/planner/timetables', { name: 'Term 1', weekDate: WEEK, branchId: A });
    await admin.call('POST', '/api/planner/timetables', { name: 'Skudai', weekDate: WEEK, branchId: B }); // another branch’s
    const list = async (q: string) => (await admin.call('GET', `/api/planner/timetables?${q}`)).body as Row[];
    const matches = async () => Object.fromEntries((await list(`branchId=${A}&weekDate=${WEEK}`)).map(r => [r.name, r.matchesWorkingCopy]));
    expect(await matches()).toEqual({ 'Term 1': true }); // just saved: the working copy is exactly Term 1
    // Change one block (same number of blocks): no longer a match
    const data = (start: number) => ({ dayOfWeek: 0, startMinute: start, durationMinutes: 60, teacherId: 'amy', subjectId: 'math', taskId: null, classroomId: 'n1', assignedTeacherIds: null, notes: null });
    expect((await admin.call('POST', '/api/planner/blocks/apply', { weekDate: WEEK, branchId: A, deletes: [], updates: [{ id: x, data: data(540) }], creates: [] })).status).toBe(200);
    expect(await matches()).toEqual({ 'Term 1': false });
    // Put it back: a match again
    await admin.call('POST', '/api/planner/blocks/apply', { weekDate: WEEK, branchId: A, deletes: [], updates: [{ id: x, data: data(480) }], creates: [] });
    expect(await matches()).toEqual({ 'Term 1': true });
    // A block more (a different number of blocks): not a match
    const added = await admin.call('POST', '/api/planner/blocks', lesson({ dayOfWeek: 1, startMinute: 480, teacherId: null, subjectId: 'art' })); // Art, N1, Tuesday
    expect([added.status, added.body.message]).toEqual([201, undefined]);
    const extra = added.body.id;
    expect(await matches()).toEqual({ 'Term 1': false });
    await admin.call('DELETE', `/api/planner/blocks/${extra}`);
    expect(await matches()).toEqual({ 'Term 1': true });
    // Without a week (or with a malformed one) the field isn’t sent at all
    for (const q of [`branchId=${A}`, `branchId=${A}&weekDate=2000-1-3`, `weekDate=${WEEK}`]) {
      expect((await list(q)).every(r => !('matchesWorkingCopy' in r)), q).toBe(true);
    }
  });

  it('schedules next year’s timetable — the current one stays live until the day, then becomes past', async () => {
    await admin.call('POST', '/api/planner/blocks', lesson());
    const now = (await admin.call('POST', '/api/planner/timetables', { name: '2026', weekDate: WEEK, branchId: A })).body;
    const next = (await admin.call('POST', '/api/planner/timetables', { name: '2027', weekDate: WEEK, branchId: A })).body;
    await admin.call('POST', `/api/planner/timetables/${now.id}/publish`);
    const r = await admin.call('POST', `/api/planner/timetables/${next.id}/publish`, { at: '2099-01-01T00:00:00+08:00' });
    expect(r.body.status).toBe('scheduled');
    const statusOf = async () => new Map(((await admin.call('GET', `/api/planner/timetables?branchId=${A}`)).body as { id: string; status: string }[]).map(t => [t.id, t.status]));
    expect((await statusOf()).get(now.id)).toBe('published'); // still live
    // The day comes (moved into the past here) — 2027 goes live, 2026 becomes past.
    await db.update(savedTimetables).set({ publishAt: new Date('2000-01-01T00:00:00Z') }).where(eq(savedTimetables.id, next.id));
    const after = await statusOf();
    expect(after.get(next.id)).toBe('published');
    expect(after.get(now.id)).toBe('past');
  });

  it('plans with a placeholder teacher like any teacher, then hands its lessons to a real one', async () => {
    const ph = (await admin.call('POST', '/api/planner/placeholders', { name: 'Teacher A', color: '#64748b', branchIds: [A], allowedSubjectIds: ['math'], workStartMinute: 480, workEndMinute: 720, workDays: [0, 1, 2, 3, 4] })).body;
    expect(ph.id).toBeTruthy();
    // The placeholder is held to the same rules — outside its hours is refused.
    expect((await admin.call('POST', '/api/planner/blocks', lesson({ teacherId: ph.id, startMinute: 690 }))).status).toBe(409);
    const x = (await admin.call('POST', '/api/planner/blocks', lesson({ teacherId: ph.id }))).body.id;
    expect(x).toBeTruthy();
    // Amy takes over every lesson of Teacher A in this branch's week.
    const r = await admin.call('POST', `/api/planner/placeholders/${ph.id}/replace`, { teacherId: 'amy', weekDate: WEEK, branchId: A });
    expect(r.body.replaced).toBe(1);
    expect((await blocksAt(A)).find(b => b.id === x)?.teacherId).toBe('amy');
    // Deleting a placeholder leaves its blocks needing a teacher.
    const y = (await admin.call('POST', '/api/planner/blocks', lesson({ teacherId: ph.id, dayOfWeek: 1 }))).body.id;
    await admin.call('DELETE', `/api/planner/placeholders/${ph.id}`);
    expect((await blocksAt(A)).find(b => b.id === y)?.teacherId).toBeNull();
  });

  it('saves and loads a timetable for one branch only', async () => {
    await admin.call('POST', '/api/planner/blocks', lesson());
    const saved = await admin.call('POST', '/api/planner/timetables', { name: 'Term 1', weekDate: WEEK, branchId: A });
    expect(saved.body.blockCount).toBe(1);
    expect((await admin.call('GET', `/api/planner/timetables?branchId=${B}`)).body).toEqual([]);
    await admin.call('PUT', '/api/planner/blocks/replace', { weekDate: WEEK, branchId: A, blocks: [] });
    await admin.call('POST', `/api/planner/timetables/${saved.body.id}/load?weekDate=${WEEK}`);
    expect(await blocksAt(A)).toHaveLength(1);
  });
});
