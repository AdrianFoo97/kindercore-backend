import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  classrooms, placeholderTeachers, plannerTaskCategories, plannerTasks, savedTimetables, scheduleBlocks, subjects, systemSettings, teachers, users,
} from '../../db/schema.js';
import { BRANCHES_SETTING } from '../../services/branches.logic.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';
import { CATEGORY, taskCategoryRows } from '../fixtures/taskCategories.js';

// A subject's allowed time and the 15-minute steps, over real HTTP (operations-planner.md BR-PLAN-112 to 129; AC-PLAN-142
// to 162; ADR 0057, 0058). Music may be taught only 8 AM–10 AM. The server refuses placing a Music lesson outside it —
// by drop, move, swap, duplicate, a bulk action, a new subject on a block — and publishing, scheduling or copying a week
// holding one; it never refuses undo / load (a week that existed) or a notes / lock edit. Before Save, the subject form
// asks how many planned lessons a new window would leave outside. Lengths are 15 min to 4 h, an old one kept as it is.

const NOW = new Date('2026-01-01T00:00:00Z');
const WEEK = '2000-01-03'; // the working copy
const PAST_WEEK = '1999-12-27';
const NEXT_WEEK = '2000-01-10';
const A = 'branch-a';
const B = 'branch-b';
const MUSIC_RULE = 'Music is taught only 8 AM–10 AM.';
let server: LiveServer;
let admin: Caller;

const lesson = (over: Record<string, unknown> = {}) => ({
  dayOfWeek: 0, startMinute: 480, durationMinutes: 60, teacherId: 'amy', assignedTeacherIds: null, subjectId: 'music', taskId: null, classroomId: 'n1', notes: null, ...over,
});
const putBlock = (id: string, over: Record<string, unknown> = {}, week = WEEK) => db.insert(scheduleBlocks).values({
  id, weekDate: new Date(week), branchId: A, createdAt: NOW, updatedAt: NOW, ...lesson(over),
} as never);
const saved = (id: string, blocks: unknown[], status: string, branchId = A) => db.insert(savedTimetables).values({
  id, name: `Term ${id}`, branchId, blocks: blocks as never, status, publishedAt: status === 'published' ? NOW : null,
  publishAt: status === 'scheduled' ? new Date('2099-01-01T00:00:00Z') : null, createdAt: NOW, updatedAt: NOW,
});
const create = (over: Record<string, unknown>) => admin.call('POST', '/api/planner/blocks', { weekDate: WEEK, branchId: A, ...lesson(over) });
const blockRow = async (id: string) => (await db.select().from(scheduleBlocks).where(eq(scheduleBlocks.id, id)))[0];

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
  await db.insert(classrooms).values({ id: 'n1', name: 'N1', branchId: A, startMinute: 480, endMinute: 720, daysOfWeek: [0, 1, 2, 3, 4] as never, createdAt: NOW, updatedAt: NOW });
  await db.insert(subjects).values([
    { id: 'music', name: 'Music', color: '#ef4444', branchId: A, defaultDuration: 60, classLessons: { n1: 4 } as never, allowedStartMinute: 480, allowedEndMinute: 600, createdAt: NOW },
    { id: 'math', name: 'Math', color: '#22c55e', branchId: A, defaultDuration: 60, classLessons: { n1: 3 } as never, createdAt: NOW },
  ]);
  await db.insert(teachers).values([
    { id: 'amy', name: 'Amy', color: '#7c3aed', branchIds: [A] as never, allowedSubjectIds: ['music', 'math'] as never, workStartMinute: 420, workEndMinute: 1080, createdAt: NOW, updatedAt: NOW },
  ] as never);
  await db.insert(placeholderTeachers).values({ id: 'ph-1', name: 'Teacher 1', color: '#94a3b8', branchIds: [A] as never, allowedSubjectIds: ['music', 'math'] as never, workStartMinute: 420, workEndMinute: 1080, createdAt: NOW } as never);
  await db.insert(plannerTasks).values({ id: 'duty', name: 'Gate duty', categoryId: CATEGORY.break, defaultDuration: 30, createdAt: NOW });
});
afterAll(async () => {
  await db.delete(systemSettings).where(eq(systemSettings.key, BRANCHES_SETTING));
  await server?.close();
  await pool.end();
});

describe('A subject’s allowed time — what the subject form may save (BR-PLAN-119, 120; AC-PLAN-149, 150)', () => {
  it('saves both times or neither, and refuses half a window, one that ends first, or one shorter than a lesson — word for word', async () => {
    const base = { name: 'Art', color: '#0ea5e9', branchId: A };
    const ok = await admin.call('POST', '/api/planner/subjects', { ...base, allowedStartMinute: 495, allowedEndMinute: 615 });
    expect([ok.status, ok.body.allowedStartMinute, ok.body.allowedEndMinute]).toEqual([201, 495, 615]);
    const none = await admin.call('POST', '/api/planner/subjects', { ...base, name: 'Drama' });
    expect([none.status, none.body.allowedStartMinute, none.body.allowedEndMinute]).toEqual([201, null, null]);
    const half = await admin.call('POST', '/api/planner/subjects', { ...base, allowedStartMinute: 480 });
    expect([half.status, half.body.message]).toEqual([400, 'Set both the start and the end time.']);
    const backwards = await admin.call('POST', '/api/planner/subjects', { ...base, allowedStartMinute: 600, allowedEndMinute: 480 });
    expect([backwards.status, backwards.body.message]).toEqual([400, 'End after the start time.']);
    const short = await admin.call('POST', '/api/planner/subjects', { ...base, allowedStartMinute: 480, allowedEndMinute: 510 });
    expect([short.status, short.body.message]).toEqual([400, 'The allowed time is shorter than one lesson (1 h).']);
  });

  it('refuses lengthening Music’s lesson past its window, saves a change that fits, and clears the window with both empty', async () => {
    const longer = await admin.call('PUT', '/api/planner/subjects/music', { defaultDuration: 150 });
    expect([longer.status, longer.body.message]).toEqual([400, 'The allowed time is shorter than one lesson (2 h 30 min).']);
    expect((await admin.call('PUT', '/api/planner/subjects/music', { allowedStartMinute: 480, allowedEndMinute: 660 })).status).toBe(200);
    expect((await admin.call('PUT', '/api/planner/subjects/music', { allowedStartMinute: 480, allowedEndMinute: null })).body.message).toBe('Set both the start and the end time.');
    expect((await admin.call('PUT', '/api/planner/subjects/music', { allowedStartMinute: null, allowedEndMinute: null })).status).toBe(200);
    const [music] = await db.select().from(subjects).where(eq(subjects.id, 'music'));
    expect([music.allowedStartMinute, music.allowedEndMinute]).toEqual([null, null]);
  });

  it('copies a subject’s allowed time to another branch with it (BR-PLAN-124)', async () => {
    const r = await admin.call('POST', '/api/planner/branches/copy', { fromBranchId: A, toBranchId: B });
    expect(r.status).toBe(200);
    const copied = await db.select().from(subjects).where(eq(subjects.branchId, B));
    expect(copied.map(s => [s.name, s.allowedStartMinute, s.allowedEndMinute]).sort()).toEqual([['Math', null, null], ['Music', 480, 600]]);
  });

  it('never sends the allowed time to staff with their timetable', async () => {
    await saved('tt-pub', [lesson()], 'published');
    await db.update(teachers).set({ isActive: true } as never).where(eq(teachers.id, 'amy'));
    const r = await admin.call('GET', '/api/teachers/amy/timetable');
    expect(r.status).toBe(200);
    expect(r.body.blocks.length).toBeGreaterThan(0);
    expect(JSON.stringify(r.body)).not.toMatch(/allowed(Start|End)Minute/);
  });
});

describe('Lengths in 15-minute steps, 15 min to 4 h (BR-PLAN-113, 114; AC-PLAN-143, 144)', () => {
  it('refuses a new task or subject shorter than 15 min or longer than 4 h, and takes 15 and 240', async () => {
    const task = (defaultDuration: number) => admin.call('POST', '/api/planner/tasks', { name: `Task ${defaultDuration}`, categoryId: CATEGORY.break, defaultDuration });
    expect((await task(10)).status).toBe(400);
    expect((await task(245)).status).toBe(400);
    expect((await task(15)).status).toBe(201);
    expect((await task(240)).status).toBe(201);
    const subject = (defaultDuration: number) => admin.call('POST', '/api/planner/subjects', { name: `S ${defaultDuration}`, color: '#000000', branchId: A, defaultDuration });
    expect((await subject(10)).status).toBe(400);
    expect((await subject(250)).status).toBe(400);
    expect((await subject(15)).status).toBe(201);
    expect((await subject(240)).status).toBe(201);
  });

  it('saves a task’s or subject’s old off-list length unchanged, and refuses changing it to one off the list — word for word', async () => {
    await db.update(plannerTasks).set({ defaultDuration: 5 }).where(eq(plannerTasks.id, 'duty'));
    expect((await admin.call('PUT', '/api/planner/tasks/duty', { name: 'Gate duty AM', defaultDuration: 5 })).status).toBe(200);
    const tooShort = await admin.call('PUT', '/api/planner/tasks/duty', { defaultDuration: 10 });
    expect([tooShort.status, tooShort.body.message]).toEqual([400, 'A task is 15 min to 4 h long.']);
    const tooLong = await admin.call('PUT', '/api/planner/tasks/duty', { defaultDuration: 300 });
    expect([tooLong.status, tooLong.body.message]).toEqual([400, 'A task is 15 min to 4 h long.']);
    expect((await admin.call('PUT', '/api/planner/tasks/duty', { defaultDuration: 45 })).status).toBe(200);

    await db.update(subjects).set({ defaultDuration: 300, allowedStartMinute: null, allowedEndMinute: null }).where(eq(subjects.id, 'math'));
    expect((await admin.call('PUT', '/api/planner/subjects/math', { name: 'Maths', defaultDuration: 300 })).status).toBe(200);
    const longer = await admin.call('PUT', '/api/planner/subjects/math', { defaultDuration: 270 });
    expect([longer.status, longer.body.message]).toEqual([400, 'A lesson is at most 4 h.']);
  });

  it('places a 15-minute task block at 8:15 and refuses a 10-minute one with "A block is at least 15 min long."', async () => {
    const task = (over: Record<string, unknown>) => create({ subjectId: null, classroomId: null, taskId: 'duty', ...over });
    expect((await task({ startMinute: 495, durationMinutes: 15 })).status).toBe(201);
    const short = await task({ startMinute: 540, durationMinutes: 10 });
    expect([short.status, short.body.message]).toEqual([409, 'A block is at least 15 min long.']);
  });
});

describe('A subject’s allowed time — placing lessons (BR-PLAN-118; AC-PLAN-151 to 154)', () => {
  it('places Music at 9 AM and refuses 9:15 AM or 10 AM with its rule — on a placeholder or with no teacher too', async () => {
    expect((await create({ startMinute: 540 })).status).toBe(201);
    for (const over of [{ startMinute: 555, dayOfWeek: 1 }, { startMinute: 600, dayOfWeek: 2 }, { startMinute: 600, dayOfWeek: 3, teacherId: 'ph-1' }, { startMinute: 600, dayOfWeek: 4, teacherId: null }]) {
      const r = await create(over);
      expect([r.status, r.body.message], JSON.stringify(over)).toEqual([409, MUSIC_RULE]);
    }
  });

  it('refuses moving a lesson outside, putting Music on a Math lesson at 10 AM, a swap or a duplicate that lands outside — and changes nothing', async () => {
    await putBlock('mus', { startMinute: 480 });
    await putBlock('mat', { subjectId: 'math', startMinute: 600, dayOfWeek: 1 });
    const moved = await admin.call('PUT', '/api/planner/blocks/mus', { startMinute: 630 });
    expect([moved.status, moved.body.message]).toEqual([409, MUSIC_RULE]);
    const resubject = await admin.call('PUT', '/api/planner/blocks/mat', { subjectId: 'music' });
    expect([resubject.status, resubject.body.message]).toEqual([409, MUSIC_RULE]);
    const swap = await admin.call('POST', '/api/planner/blocks/swap', { aId: 'mus', bId: 'mat' });
    expect([swap.status, swap.body.message]).toEqual([409, MUSIC_RULE]);
    // A Music lesson left outside (saved before the window) can't be duplicated to another day either.
    await putBlock('old', { startMinute: 630, dayOfWeek: 2 });
    const dup = await admin.call('POST', '/api/planner/blocks/duplicate', { blockId: 'old', dayOfWeek: 3 });
    expect([dup.status, dup.body.message]).toEqual([409, MUSIC_RULE]);
    expect([(await blockRow('mus')).startMinute, (await blockRow('mat')).subjectId]).toEqual([480, 'math']);
    expect(await db.select().from(scheduleBlocks)).toHaveLength(3);
  });

  it('refuses a bulk action placing Music outside, but puts back an undo or a loaded week holding one (BR-PLAN-121 (2))', async () => {
    const apply = (body: Record<string, unknown>) => admin.call('POST', '/api/planner/blocks/apply', { weekDate: WEEK, branchId: A, deletes: [], updates: [], creates: [], ...body });
    const bulk = await apply({ creates: [lesson({ startMinute: 630 })] });
    expect([bulk.status, bulk.body.message]).toEqual([409, MUSIC_RULE]);
    const undo = await apply({ restore: true, creates: [lesson({ startMinute: 630 })] });
    expect(undo.status, JSON.stringify(undo.body)).toBe(200);
    const replace = await admin.call('PUT', '/api/planner/blocks/replace', { weekDate: WEEK, branchId: A, blocks: [lesson({ startMinute: 630, dayOfWeek: 1 })] });
    expect([replace.status, replace.body]).toEqual([200, { blockCount: 1 }]);
  });

  it('saves a notes-only or lock-only edit to a lesson already outside, and keeps it there (BR-PLAN-121 (2); AC-PLAN-153)', async () => {
    await putBlock('old', { startMinute: 630 });
    expect((await admin.call('PUT', '/api/planner/blocks/old', { notes: 'Hall is free' })).status).toBe(200);
    expect((await admin.call('PUT', '/api/planner/blocks/old', { isLocked: true })).status).toBe(200);
    expect(await blockRow('old')).toMatchObject({ notes: 'Hall is free', isLocked: true, startMinute: 630, subjectId: 'music' });
  });

  it('Auto-plan places all 4 Music lessons inside 8 AM–10 AM (BR-PLAN-122)', async () => {
    const r = await admin.call('POST', '/api/planner/blocks/auto-plan', { weekDate: WEEK, branchId: A });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const music = (await db.select().from(scheduleBlocks)).filter(b => b.subjectId === 'music');
    expect(music).toHaveLength(4);
    for (const b of music) expect(b.startMinute >= 480 && b.startMinute + b.durationMinutes <= 600, `${b.dayOfWeek} ${b.startMinute}`).toBe(true);
  });
});

describe('A subject’s allowed time — before Save, how many lessons a new one leaves outside (BR-PLAN-121 (1); AC-PLAN-155)', () => {
  const check = (body: unknown, id = 'music') => admin.call('POST', `/api/planner/subjects/${id}/period-check`, body);

  it('counts the working copy, the published and the scheduled timetables — never a past week, a draft, another subject or another branch', async () => {
    await putBlock('w1', { startMinute: 480 });
    await putBlock('w2', { startMinute: 540, dayOfWeek: 1 });
    await putBlock('w-math', { subjectId: 'math', startMinute: 480, dayOfWeek: 2 });
    await putBlock('past', { startMinute: 480, dayOfWeek: 3 }, PAST_WEEK);
    await saved('tt-pub', [lesson({ startMinute: 480 }), lesson({ startMinute: 540, dayOfWeek: 2 }), lesson({ subjectId: 'math', startMinute: 480 })], 'published');
    await saved('tt-sched', [lesson({ startMinute: 480, dayOfWeek: 4 })], 'scheduled');
    await saved('tt-draft', [lesson({ startMinute: 480 })], 'draft');
    await saved('tt-b', [lesson({ startMinute: 480 })], 'published', B);
    // A new window of 9 AM–11 AM leaves every 8 AM Music lesson outside.
    const r = await check({ start: 540, end: 660 });
    expect([r.status, r.body]).toEqual([200, { count: 3, workingCopy: 1, published: 1, scheduled: 1 }]);
    expect((await check({ start: 480, end: 720 })).body).toEqual({ count: 0, workingCopy: 0, published: 0, scheduled: 0 });
  });

  it('counts nothing for no window, half a window or one that ends first', async () => {
    await putBlock('w1', { startMinute: 480 });
    const zero = { count: 0, workingCopy: 0, published: 0, scheduled: 0 };
    for (const body of [{ start: null, end: null }, { start: 540, end: null }, { start: 660, end: 540 }]) {
      const r = await check(body);
      expect([r.status, r.body], JSON.stringify(body)).toEqual([200, zero]);
    }
  });

  it('says “That subject isn’t there any more.” for a deleted subject, and refuses anything but two minutes or nulls', async () => {
    const gone = await check({ start: 540, end: 660 }, 'no-such-subject');
    expect([gone.status, gone.body.message]).toEqual([404, 'That subject isn’t there any more.']);
    for (const body of [{ start: '9:00', end: 660 }, { start: 540, end: 1500 }, { start: 540, end: 660, subjectId: 'math' }, {}]) {
      const r = await check(body);
      expect([r.status, r.body.message], JSON.stringify(body)).toEqual([400, 'Send the allowed time as a start and an end (minutes), or both empty.']);
    }
  });
});

describe('A subject’s allowed time — publishing, scheduling and copying a week (BR-PLAN-121 (3); AC-PLAN-156)', () => {
  it('refuses publishing or scheduling a timetable with Music outside — how many, which subject and the first — and publishes once moved', async () => {
    await saved('tt-1', [lesson({ startMinute: 630, dayOfWeek: 2 }), lesson({ startMinute: 600, dayOfWeek: 1 }), lesson({ subjectId: 'math', startMinute: 630 })], 'draft');
    const pub = await admin.call('POST', '/api/planner/timetables/tt-1/publish', {});
    expect(pub.status).toBe(409);
    expect(pub.body).toEqual({
      code: 'OUTSIDE_SUBJECT_TIME', count: 2, subjectIds: ['music'], first: { dayOfWeek: 1, startMinute: 600, classroomId: 'n1', subjectId: 'music' },
      message: '2 Music lessons are outside their allowed time — move them to publish.',
    });
    const later = await admin.call('POST', '/api/planner/timetables/tt-1/publish', { at: '2099-01-01T00:00:00+08:00' });
    expect([later.status, later.body.message]).toEqual([409, '2 Music lessons are outside their allowed time — move them to schedule.']);
    const [still] = await db.select().from(savedTimetables).where(eq(savedTimetables.id, 'tt-1'));
    expect(still.status).toBe('draft');
    await db.update(savedTimetables).set({ blocks: [lesson({ startMinute: 480 }), lesson({ subjectId: 'math', startMinute: 630 })] as never }).where(eq(savedTimetables.id, 'tt-1'));
    const ok = await admin.call('POST', '/api/planner/timetables/tt-1/publish', {});
    expect([ok.status, ok.body.status]).toEqual([200, 'published']);
  });

  it('names no subject when lessons of several are outside', async () => {
    await db.update(subjects).set({ allowedStartMinute: 600, allowedEndMinute: 720 }).where(eq(subjects.id, 'math'));
    await saved('tt-2', [lesson({ startMinute: 630 }), lesson({ subjectId: 'math', startMinute: 480, dayOfWeek: 1 })], 'draft');
    const pub = await admin.call('POST', '/api/planner/timetables/tt-2/publish', {});
    expect([pub.status, pub.body.count, [...pub.body.subjectIds].sort(), pub.body.message])
      .toEqual([409, 2, ['math', 'music'], '2 lessons are outside their allowed time — move them to publish.']);
  });

  it('refuses copying a week with a Music lesson outside, and copies nothing', async () => {
    await putBlock('old', { startMinute: 630 });
    const copy = await admin.call('POST', '/api/planner/blocks/copy-week', { sourceWeekDate: WEEK, targetWeekDate: NEXT_WEEK });
    expect([copy.status, copy.body.code, copy.body.message]).toEqual([409, 'OUTSIDE_SUBJECT_TIME', '1 Music lesson is outside its allowed time — move it to copy the week.']);
    expect((await db.select().from(scheduleBlocks)).map(b => b.id)).toEqual(['old']);
  });
});
