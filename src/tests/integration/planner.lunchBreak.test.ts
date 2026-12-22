import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  careerRecords, placeholderTeachers, plannerTaskCategories, plannerTasks, savedTimetables, scheduleBlocks, systemSettings, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { BRANCHES_SETTING } from '../../services/branches.logic.js';
import { LUNCH_SETTING } from '../../services/planner/rules.logic.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';
import { CATEGORY, taskCategoryRows } from '../fixtures/taskCategories.js';

// The lunch break (FB-126; ADR 0053; operations-planner.md BR-PLAN-96 to 106; AC-PLAN-130 to 141), over real HTTP and the
// real login. HR sets each teacher's lunch length (with their working days and hours) and the school's default; planners
// choose how it's split — 1, 2 or 3 equal parts of at least 15 minutes. The parts are blocks of the one task marked as
// the lunch break. Placing or moving a block obeys the lunch rules; blocks already in the week (undo / redo, a saved
// timetable, publish, copy-week, a notes- or lock-only edit) are never refused for them — they're only flagged.
//
// People: sam — Supervisor (plans, not HR)   hrm — HR Manager (whole-school HR, doesn't plan)
//         lee — Team Lead (HR for Mia only)  pia — Principal (HR and planning)       admin — an admin
// Mei works 8 AM to 5 PM at branch A, lunch 60 min planned as 2 × 30; the lunch task runs 12 PM to 2 PM.

const NOW = new Date('2026-01-01T00:00:00Z');
const WEEK = '2000-01-03';
const NEXT_WEEK = '2000-01-10';
const A = 'branch-a';
const LUNCH = 'k-lunch';
const NOON = 720;
const ONLY_PLANNERS = 'Only someone who plans the timetable can change what a teacher may teach or how their lunch is split.';
const ONLY_HR = 'Only HR can change working days, hours and the lunch break.';

const person = (id: string, name: string, more: Record<string, unknown> = {}) => ({
  id, name, color: '#7c3aed', branchIds: [A] as never, isActive: true, reportsToTeacherId: null, phone: '0123456789',
  workStartMinute: 480, workEndMinute: 1020, workDays: null, lunchBreakMinutes: 60, lunchParts: 2, createdAt: NOW, updatedAt: NOW, ...more,
});
const STAFF = [
  person('t-mei', 'Mei'), person('t-ali', 'Ali', { lunchParts: 1 }), person('t-lee', 'Lee'), person('t-mia', 'Mia', { reportsToTeacherId: 't-lee' }),
  person('t-sam', 'Sam'), person('t-def', 'Dee Default', { lunchBreakMinutes: null, lunchParts: 1 }),
];

let server: LiveServer;
const as: Record<string, Caller> = {};
const WHO = ['sam', 'hrm', 'lee', 'pia', 'admin'] as const;

const row = async (id: string) => (await db.select().from(teachers).where(eq(teachers.id, id)))[0];
const lunchBlocks = async () => (await db.select().from(scheduleBlocks).where(eq(scheduleBlocks.taskId, LUNCH)))
  .map(b => [b.dayOfWeek, b.startMinute, b.durationMinutes, b.teacherId]).sort((a, b) => Number(a[0]) - Number(b[0]) || Number(a[1]) - Number(b[1]));
/** A block as the bulk action and undo / redo send it. */
const data = (over: Record<string, unknown> = {}) => ({
  dayOfWeek: 0, startMinute: NOON, durationMinutes: 30, teacherId: 't-mei', subjectId: null, taskId: LUNCH, classroomId: null, assignedTeacherIds: null, notes: null, ...over,
});
const putBlock = (id: string, over: Record<string, unknown> = {}) => db.insert(scheduleBlocks).values({
  id, weekDate: new Date(WEEK), branchId: A, createdAt: NOW, updatedAt: NOW, ...data(over),
} as never);
const setDefaultLunch = async (minutes: number) => {
  await db.delete(systemSettings).where(eq(systemSettings.key, LUNCH_SETTING));
  await db.insert(systemSettings).values({ id: 'set-lunch', key: LUNCH_SETTING, value: minutes as never, updatedAt: NOW });
};

beforeAll(async () => {
  await resetTables(userAuthRoles, users);
  const user = (who: string, over: Partial<typeof users.$inferInsert>) =>
    activeUser({ id: `u-${who}`, email: `${who}@kindertech.test`, name: who, role: 'USER', ...over });
  await db.insert(users).values(await Promise.all([
    user('sam', { teacherId: 't-sam', authRoleId: 'builtin:SUPERVISOR' }), user('hrm', { authRoleId: 'builtin:HR_MANAGER' }),
    user('lee', { teacherId: 't-lee', authRoleId: 'builtin:TEAM_LEAD' }), user('pia', { authRoleId: 'builtin:PRINCIPAL' }),
    user('admin', { role: 'ADMIN' }),
  ]));
  server = await startLiveServer();
  for (const who of WHO) as[who] = await signIn(server.base, `${who}@kindertech.test`, PASSWORD);
}, 120_000);

beforeEach(async () => {
  await resetTables(scheduleBlocks, savedTimetables, careerRecords, placeholderTeachers, plannerTasks, plannerTaskCategories, teachers);
  await db.insert(plannerTaskCategories).values(taskCategoryRows);
  await db.insert(teachers).values(STAFF as never);
  await db.delete(systemSettings).where(eq(systemSettings.key, BRANCHES_SETTING));
  await db.insert(systemSettings).values({ id: 'set-branches', key: BRANCHES_SETTING, updatedAt: NOW, value: [{ id: A, name: 'Bukit Indah', address: 'x' }] as never });
  await setDefaultLunch(60);
  await db.insert(plannerTasks).values([
    { id: LUNCH, name: 'Lunch Break', categoryId: CATEGORY.break, defaultDuration: 30, timesPerDay: 2, requiredForAll: true, usesWorkTime: false, autoPlanned: true, isLunch: true, timeWindows: [{ start: NOON, end: 840 }] as never, createdAt: NOW },
    { id: 'k-duty', name: 'Gate duty', categoryId: CATEGORY.break, defaultDuration: 30, usesWorkTime: true, autoPlanned: false, createdAt: NOW },
  ] as never);
});

afterAll(async () => {
  await resetTables(scheduleBlocks, savedTimetables, careerRecords, placeholderTeachers, plannerTasks, plannerTaskCategories, teachers, userAuthRoles, users);
  await db.delete(systemSettings).where(eq(systemSettings.key, BRANCHES_SETTING));
  await db.delete(systemSettings).where(eq(systemSettings.key, LUNCH_SETTING));
  await server?.close();
  await pool.end();
});

describe('Lunch break — HR sets the length, planners the split (BR-PLAN-100, 102)', () => {
  it('lets a planner change how a teacher’s lunch is split but not its length, and HR the length but not the split, in words', async () => {
    const sam = await as.sam.call('PUT', '/api/planner/teachers/t-mei', { lunchParts: 3 });
    expect(sam.status, JSON.stringify(sam.body)).toBe(200);
    expect((await row('t-mei')).lunchParts).toBe(3);
    const samLength = await as.sam.call('PUT', '/api/planner/teachers/t-mei', { lunchBreakMinutes: 45 });
    expect([samLength.status, samLength.body.message]).toEqual([403, ONLY_HR]);
    const hrLength = await as.hrm.call('PUT', '/api/planner/teachers/t-mei', { lunchBreakMinutes: 90 });
    expect(hrLength.status, JSON.stringify(hrLength.body)).toBe(200);
    const hrSplit = await as.hrm.call('PUT', '/api/planner/teachers/t-mei', { lunchParts: 1 });
    expect([hrSplit.status, hrSplit.body.message]).toEqual([403, ONLY_PLANNERS]);
    expect(await row('t-mei')).toMatchObject({ lunchBreakMinutes: 90, lunchParts: 3 });
  });

  it('lets HR send the split back unchanged with the length, and treats a split sent as none as one break', async () => {
    expect((await as.hrm.call('PUT', '/api/planner/teachers/t-mei', { lunchParts: 2, lunchBreakMinutes: 30 })).status).toBe(200);
    expect((await as.hrm.call('PUT', '/api/planner/teachers/t-ali', { lunchParts: null, phone: '0199999999' })).status).toBe(200);
    expect(await row('t-mei')).toMatchObject({ lunchBreakMinutes: 30, lunchParts: 2 });
    expect(await row('t-ali')).toMatchObject({ lunchParts: 1, phone: '0199999999' });
  });

  it('refuses a split that doesn’t fit the length — the teacher’s own or the school’s default — and checks it only when the split changes', async () => {
    await db.update(teachers).set({ lunchBreakMinutes: 45, lunchParts: 1 }).where(eq(teachers.id, 't-ali'));
    const bad = await as.sam.call('PUT', '/api/planner/teachers/t-ali', { lunchParts: 2 });
    expect([bad.status, bad.body.message]).toEqual([400, '45 min can’t be split into 2 equal parts of at least 15 min.']);
    expect((await as.sam.call('PUT', '/api/planner/teachers/t-ali', { lunchParts: 3 })).status).toBe(200);
    await setDefaultLunch(45);
    expect((await as.sam.call('PUT', '/api/planner/teachers/t-def', { lunchParts: 2 })).status).toBe(400);
    // HR changes Mei's length so her 2 parts no longer fit: HR isn't refused, the split is kept, and a later save that
    // re-sends the same split (with another change) isn't refused either.
    expect((await as.hrm.call('PUT', '/api/planner/teachers/t-mei', { lunchBreakMinutes: 45 })).status).toBe(200);
    expect((await row('t-mei')).lunchParts).toBe(2);
    expect((await as.sam.call('PUT', '/api/planner/teachers/t-mei', { lunchParts: 2, allowedSubjectIds: [] })).status).toBe(200);
  });

  it('checks a split against the length sent in the same save, for someone who is HR and plans', async () => {
    const bad = await as.pia.call('PUT', '/api/planner/teachers/t-ali', { lunchBreakMinutes: 45, lunchParts: 2 });
    expect([bad.status, bad.body.message]).toEqual([400, '45 min can’t be split into 2 equal parts of at least 15 min.']);
    expect(await row('t-ali')).toMatchObject({ lunchBreakMinutes: 60, lunchParts: 1 });
    expect((await as.pia.call('PUT', '/api/planner/teachers/t-ali', { lunchBreakMinutes: 45, lunchParts: 3 })).status).toBe(200);
    expect(await row('t-ali')).toMatchObject({ lunchBreakMinutes: 45, lunchParts: 3 });
  });

  it('sends planners how each teacher’s lunch is planned and whether a saved split fell back; HR the length, never the split (AC-PLAN-131)', async () => {
    await db.update(teachers).set({ lunchBreakMinutes: 45 }).where(eq(teachers.id, 't-mei'));
    const planner = Object.fromEntries(((await as.sam.call('GET', '/api/planner/teachers')).body as Record<string, unknown>[]).map(t => [t.id, t]));
    expect(planner['t-mei']).toMatchObject({ lunchParts: 2, lunchPlan: { minutes: 45, usesDefault: false, parts: 1, partMinutes: 45, fellBack: true } });
    expect(planner['t-ali']).toMatchObject({ lunchPlan: { minutes: 60, usesDefault: false, parts: 1, partMinutes: 60, fellBack: false } });
    expect(planner['t-def']).toMatchObject({ lunchPlan: { minutes: 60, usesDefault: true, parts: 1, partMinutes: 60, fellBack: false } });
    const hr = Object.fromEntries(((await as.hrm.call('GET', '/api/planner/teachers')).body as Record<string, unknown>[]).map(t => [t.id, t]));
    expect(hr['t-mei']).toMatchObject({ lunchBreakMinutes: 45 });
    expect(hr['t-mei']).not.toHaveProperty('lunchParts');
    expect(hr['t-mei']).not.toHaveProperty('lunchPlan');
  });

  it('leaves both the lunch length and the split out of payroll’s staff rows', async () => {
    for (const who of ['admin', 'pia'] as const) {
      const r = await as[who].call('GET', '/api/salary/teachers');
      expect(r.status, who).toBe(200);
      for (const t of r.body as Record<string, unknown>[]) {
        expect(['lunchBreakMinutes', 'lunchParts', 'lunchPlan'].filter(k => k in t), `${who}: ${t.id}`).toEqual([]);
      }
    }
  });

  it('lets only whole-school HR change the school’s default lunch break', async () => {
    expect((await as.sam.call('PATCH', `/api/settings/${LUNCH_SETTING}`, { value: 45 })).status).toBe(403);
    expect((await as.lee.call('PATCH', `/api/settings/${LUNCH_SETTING}`, { value: 45 })).status).toBe(403);
    for (const who of ['hrm', 'admin'] as const) expect((await as[who].call('PATCH', `/api/settings/${LUNCH_SETTING}`, { value: 30 })).status, who).toBe(200);
  });
});

describe('Lunch break — who may set working hours from the Planner (BR-PLAN-97, 98)', () => {
  const canEdit = async (who: keyof typeof as) =>
    Object.fromEntries(((await as[who].call('GET', '/api/planner/teachers')).body as { id: string; canEditRecord?: boolean }[]).map(t => [t.id, t.canEditRecord]));

  it('says HR may change a person’s record only where they are that person’s HR — never for a planner who isn’t, nor on a name-only row', async () => {
    expect(Object.values(await canEdit('sam')).every(v => v === false)).toBe(true);
    expect(Object.values(await canEdit('hrm')).every(v => v === true)).toBe(true);
    expect(Object.values(await canEdit('admin')).every(v => v === true)).toBe(true);
    const lee = await canEdit('lee');
    expect(lee['t-mia']).toBe(true);
    expect(lee['t-mei']).toBe(false);
  });
});

describe('Lunch break — placeholders (BR-PLAN-99)', () => {
  const ph = (over: Record<string, unknown> = {}) => ({ name: 'Teacher A', color: '#64748b', branchIds: [A], workStartMinute: 480, workEndMinute: 1020, workDays: [0, 1, 2, 3, 4], ...over });

  it('saves a placeholder’s own lunch length and split, and refuses a split that doesn’t fit', async () => {
    const r = await as.sam.call('POST', '/api/planner/placeholders', ph({ lunchBreakMinutes: 60, lunchParts: 3 }));
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const [saved] = await db.select().from(placeholderTeachers).where(eq(placeholderTeachers.id, r.body.id));
    expect(saved).toMatchObject({ lunchBreakMinutes: 60, lunchParts: 3 });
    const bad = await as.sam.call('POST', '/api/planner/placeholders', ph({ lunchBreakMinutes: 45, lunchParts: 2 }));
    expect([bad.status, bad.body.message]).toEqual([400, '45 min can’t be split into 2 equal parts of at least 15 min.']);
    // Changing only the length checks it against the saved split: 3 × 15 fits 45 min, 50 min can't be split in 3.
    expect((await as.sam.call('PUT', `/api/planner/placeholders/${r.body.id}`, ph({ lunchBreakMinutes: 45 }))).status).toBe(200);
    const badEdit = await as.sam.call('PUT', `/api/planner/placeholders/${r.body.id}`, ph({ lunchBreakMinutes: 50 }));
    expect([badEdit.status, badEdit.body.message]).toEqual([400, '50 min can’t be split into 3 equal parts of at least 15 min.']);
  });

  it('keeps the saved split when an older form leaves it out, and never refuses an unrelated save after HR changes the default', async () => {
    const r = await as.sam.call('POST', '/api/planner/placeholders', ph({ lunchParts: 2 }));
    expect(r.status).toBe(201);
    await setDefaultLunch(45);
    const renamed = await as.sam.call('PUT', `/api/planner/placeholders/${r.body.id}`, ph({ name: 'Teacher B', lunchParts: 2 }));
    expect(renamed.status, JSON.stringify(renamed.body)).toBe(200);
    expect((await as.sam.call('PUT', `/api/planner/placeholders/${r.body.id}`, ph({ name: 'Teacher C' }))).status).toBe(200);
    const [saved] = await db.select().from(placeholderTeachers).where(eq(placeholderTeachers.id, r.body.id));
    expect(saved).toMatchObject({ name: 'Teacher C', lunchBreakMinutes: null, lunchParts: 2 });
  });
});

describe('Lunch break — the lunch task (BR-PLAN-104)', () => {
  const task = (over: Record<string, unknown> = {}) => ({ name: 'Rest', categoryId: CATEGORY.break, defaultDuration: 30, ...over });
  const marks = async () => Object.fromEntries((await db.select().from(plannerTasks)).map(k => [k.id, [!!k.isLunch, !!k.usesWorkTime]]));

  it('marks one task as the lunch break, unmarking the one before in the same save, and never counts it as working time', async () => {
    const made = await as.sam.call('POST', '/api/planner/tasks', task({ isLunch: true, usesWorkTime: true }));
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    expect(await marks()).toMatchObject({ [made.body.id]: [true, false], [LUNCH]: [false, false] });
    expect((await as.sam.call('PUT', `/api/planner/tasks/${LUNCH}`, { isLunch: true })).status).toBe(200);
    expect(await marks()).toMatchObject({ [made.body.id]: [false, false], [LUNCH]: [true, false] });
  });

  it('keeps the lunch task off working time on a later save that tries to turn it on', async () => {
    expect((await as.sam.call('PUT', `/api/planner/tasks/${LUNCH}`, { usesWorkTime: true, name: 'Lunch' })).status).toBe(200);
    expect((await marks())[LUNCH]).toEqual([true, false]);
    // Unmarked, it may count as working time again.
    expect((await as.sam.call('PUT', `/api/planner/tasks/${LUNCH}`, { isLunch: false, usesWorkTime: true })).status).toBe(200);
    expect((await marks())[LUNCH]).toEqual([false, true]);
  });
});

describe('Lunch break — placing blocks versus blocks already in the week (BR-PLAN-105; AC-PLAN-130, 140, 141)', () => {
  /** Mei's week holds 2 × 30 lunch parts on Monday, then HR changes her lunch to 45 min. */
  async function meiAfter45() {
    await putBlock('p1', { startMinute: NOON });
    await putBlock('p2', { startMinute: 780 });
    await db.update(teachers).set({ lunchBreakMinutes: 45 }).where(eq(teachers.id, 't-mei'));
  }
  const apply = (body: Record<string, unknown>) => as.sam.call('POST', '/api/planner/blocks/apply', { weekDate: WEEK, branchId: A, deletes: [], updates: [], creates: [], ...body });
  const lunchIds = async () => (await db.select().from(scheduleBlocks).where(eq(scheduleBlocks.taskId, LUNCH))).map(b => b.id);

  it('puts back Mei’s 2 × 30 lunch on undo though her lunch is now 45 min, and brings back the 45 on redo — while a bulk action sending the same is refused (AC-PLAN-141)', async () => {
    await meiAfter45();
    // Auto-plan (or the planner) replaces her 2 × 30 with one 45-minute part.
    const replaced = await apply({ deletes: ['p1', 'p2'], creates: [data({ durationMinutes: 45 })] });
    expect(replaced.status, JSON.stringify(replaced.body)).toBe(200);
    expect(await lunchBlocks()).toEqual([[0, NOON, 45, 't-mei']]);
    // Undo: the two 30-minute parts come back, and nothing is refused.
    const undo = await apply({ restore: true, deletes: replaced.body.createdIds, creates: [data(), data({ startMinute: 780 })] });
    expect(undo.status, JSON.stringify(undo.body)).toBe(200);
    expect(await lunchBlocks()).toEqual([[0, NOON, 30, 't-mei'], [0, 780, 30, 't-mei']]);
    // The same two parts sent as a bulk action, not undo: placing them is refused, and nothing changes.
    const bulk = await apply({ deletes: undo.body.createdIds, creates: [data(), data({ startMinute: 780, dayOfWeek: 0 })] });
    expect([bulk.status, bulk.body.message]).toEqual([409, 'Mei’s lunch is planned as one 45-min break.']);
    expect(await lunchBlocks()).toEqual([[0, NOON, 30, 't-mei'], [0, 780, 30, 't-mei']]);
    // Redo brings back the 45-minute part.
    const redo = await apply({ restore: true, deletes: undo.body.createdIds, creates: [data({ durationMinutes: 45 })] });
    expect(redo.status, JSON.stringify(redo.body)).toBe(200);
    expect(await lunchBlocks()).toEqual([[0, NOON, 45, 't-mei']]);
  });

  it('refuses a bulk action that creates a new lunch part of the wrong length, and one that moves a saved part', async () => {
    await meiAfter45();
    const created = await apply({ creates: [data({ dayOfWeek: 1 })] });
    expect([created.status, created.body.message]).toEqual([409, 'Mei’s lunch is planned as one 45-min break.']);
    const moved = await apply({ updates: [{ id: 'p1', data: data({ startMinute: 750 }) }] });
    expect([moved.status, moved.body.message]).toEqual([409, 'Mei’s lunch is planned as one 45-min break.']);
    // An update that keeps its place (only its notes change) isn't placing it: allowed.
    expect((await apply({ updates: [{ id: 'p1', data: data({ notes: 'Eat at the pantry' }) }] })).status).toBe(200);
    expect(await lunchIds()).toHaveLength(2);
  });

  it('saves a notes-only or lock-only change to a lunch block that no longer fits, and refuses moving it (AC-PLAN-141)', async () => {
    await meiAfter45();
    expect((await as.sam.call('PUT', '/api/planner/blocks/p1', { notes: 'Pantry' })).status).toBe(200);
    expect((await as.sam.call('PUT', '/api/planner/blocks/p1', { isLocked: true })).status).toBe(200);
    const moved = await as.sam.call('PUT', '/api/planner/blocks/p1', { startMinute: 750 });
    expect([moved.status, moved.body.message]).toEqual([409, 'Mei’s lunch is planned as one 45-min break.']);
    const [p1] = await db.select().from(scheduleBlocks).where(eq(scheduleBlocks.id, 'p1'));
    expect(p1).toMatchObject({ notes: 'Pantry', isLocked: true, startMinute: NOON, durationMinutes: 30 });
  });

  it('treats a block whose people are only listed in another order as not moved', async () => {
    // A lunch block saved before the rule, on two teachers — refused if placed, kept if only reordered.
    await putBlock('both', { teacherId: null, assignedTeacherIds: ['t-mei', 't-ali'], dayOfWeek: 2 });
    const reordered = await apply({ updates: [{ id: 'both', data: data({ teacherId: null, assignedTeacherIds: ['t-ali', 't-mei'], dayOfWeek: 2, notes: 'x' }) }] });
    expect(reordered.status, JSON.stringify(reordered.body)).toBe(200);
    const moved = await apply({ updates: [{ id: 'both', data: data({ teacherId: null, assignedTeacherIds: ['t-ali', 't-mei'], dayOfWeek: 3 }) }] });
    expect([moved.status, moved.body.message]).toEqual([409, 'Each Lunch Break is one teacher’s.']);
  });

  it('replaces the week, copies it, saves, publishes and opens a timetable holding lunch blocks that no longer match (AC-PLAN-140)', async () => {
    await meiAfter45();
    const replace = await as.sam.call('PUT', '/api/planner/blocks/replace', { weekDate: WEEK, branchId: A, blocks: [data(), data({ startMinute: 780 })] });
    expect([replace.status, replace.body]).toEqual([200, { blockCount: 2 }]);
    const copy = await as.sam.call('POST', '/api/planner/blocks/copy-week', { sourceWeekDate: WEEK, targetWeekDate: NEXT_WEEK });
    expect([200, 201]).toContain(copy.status);
    const saved = await as.sam.call('POST', '/api/planner/timetables', { name: 'Term 1', weekDate: WEEK, branchId: A });
    expect([200, 201], JSON.stringify(saved.body)).toContain(saved.status);
    const pub = await as.sam.call('POST', `/api/planner/timetables/${saved.body.id}/publish`, {});
    expect([pub.status, pub.body.status], JSON.stringify(pub.body)).toEqual([200, 'published']);
    const load = await as.sam.call('POST', `/api/planner/timetables/${saved.body.id}/load?weekDate=${NEXT_WEEK}`);
    expect(load.status, JSON.stringify(load.body)).toBe(200);
  });

  it('refuses a block that takes the last room for a teacher’s lunch, or a lesson-time task over a lunch part, and allows moving a part inside the window (AC-PLAN-130)', async () => {
    const block = (over: Record<string, unknown>) => ({ weekDate: WEEK, branchId: A, dayOfWeek: 1, startMinute: NOON, durationMinutes: 30, teacherId: 't-mei', taskId: 'k-duty', ...over });
    const full = await as.sam.call('POST', '/api/planner/blocks', block({ durationMinutes: 90 }));
    expect([full.status, full.body.message]).toEqual([409, 'That leaves Mei no room for lunch on Tuesday (2 × 30 min between 12 PM–2 PM).']);
    expect((await as.sam.call('POST', '/api/planner/blocks', block({ durationMinutes: 60 }))).status).toBe(201);
    await putBlock('p1', { startMinute: NOON });
    expect((await as.sam.call('POST', '/api/planner/blocks', block({ dayOfWeek: 0 }))).status).toBe(409);
    expect((await as.sam.call('PUT', '/api/planner/blocks/p1', { startMinute: 780 })).status).toBe(200);
  });

  it('obeys the lunch rules when two blocks are swapped', async () => {
    await putBlock('duty', { taskId: 'k-duty', dayOfWeek: 0, startMinute: 600, durationMinutes: 90 });
    await putBlock('part', { dayOfWeek: 1, startMinute: NOON });
    const swap = await as.sam.call('POST', '/api/planner/blocks/swap', { aId: 'duty', bId: 'part' });
    expect(swap.status).toBe(409);
    expect(swap.body.message).toMatch(/no room for lunch|lunch/);
    const [duty] = await db.select().from(scheduleBlocks).where(eq(scheduleBlocks.id, 'duty'));
    expect([duty.dayOfWeek, duty.startMinute]).toEqual([0, 600]);
  });

  it('Auto-plan places each teacher’s parts on their working days and says which days it couldn’t', async () => {
    // Mei is in a meeting all through Wednesday's lunch times, locked.
    await putBlock('meet', { taskId: 'k-duty', dayOfWeek: 2, startMinute: NOON, durationMinutes: 120 });
    await db.update(scheduleBlocks).set({ isLocked: true }).where(eq(scheduleBlocks.id, 'meet'));
    const r = await as.sam.call('POST', '/api/planner/blocks/auto-plan', { weekDate: WEEK, branchId: A });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const mei = (await db.select().from(scheduleBlocks).where(eq(scheduleBlocks.taskId, LUNCH))).filter(b => b.teacherId === 't-mei');
    for (const day of [0, 1, 3, 4]) {
      const parts = mei.filter(b => b.dayOfWeek === day);
      expect(parts.map(b => b.durationMinutes), `day ${day}`).toEqual([30, 30]);
      for (const b of parts) expect(b.startMinute >= NOON && b.startMinute + b.durationMinutes <= 840, `day ${day}`).toBe(true);
    }
    expect(r.body.lunchUnplaced).toEqual([expect.objectContaining({ teacherId: 't-mei', day: 2, placed: 0, parts: 2, partMinutes: 30 })]);
  });
});
