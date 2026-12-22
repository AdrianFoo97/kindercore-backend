import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { classrooms, savedTimetables, scheduleBlocks, subjects, systemSettings, teachers, users } from '../../db/schema.js';
import { BRANCHES_SETTING } from '../../services/branches.logic.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// A subject's preferred days for each class, over real HTTP on the real test database (FB-121; operations-planner.md
// BR-PLAN-78, 79, 82, 84, 89; AC-PLAN-101, 103, 107, 112; ADR 0048): saved as picked and tidied, left alone when a save
// doesn't send them, refused when they aren't Monday to Friday each once, and only for someone who plans; Auto-plan uses
// them and says what missed, pointing at the lessons it saved; Copy to branch takes them with the daily limit.

const NOW = new Date('2026-01-01T00:00:00Z');
const WEEK = '2000-01-03';
const A = 'branch-a';
const B = 'branch-b';
let server: LiveServer;
let admin: Caller;
let teacherCaller: Caller;

beforeAll(async () => {
  await resetTables(users);
  await db.insert(users).values([
    await activeUser({ id: 'u-admin', email: 'admin@kindertech.test', role: 'ADMIN' }),
    await activeUser({ id: 'u-teacher', email: 'teacher@kindertech.test', role: 'USER', authRoleId: 'builtin:TEACHER' }),
  ]);
  server = await startLiveServer();
  admin = await signIn(server.base, 'admin@kindertech.test', PASSWORD);
  teacherCaller = await signIn(server.base, 'teacher@kindertech.test', PASSWORD);
}, 120_000);
beforeEach(async () => {
  await resetTables(scheduleBlocks, savedTimetables, classrooms, subjects, teachers);
  await db.delete(systemSettings).where(eq(systemSettings.key, BRANCHES_SETTING));
  await db.insert(systemSettings).values({ id: 'set-branches', key: BRANCHES_SETTING, value: [{ id: A, name: 'Bukit Indah', address: 'x' }, { id: B, name: 'Skudai', address: 'y' }] as never, updatedAt: NOW });
  await db.insert(classrooms).values(['n1', 'n2', 'n3'].map(id => (
    { id, name: id.toUpperCase(), branchId: A, startMinute: 480, endMinute: 720, daysOfWeek: [0, 1, 2, 3, 4] as never, createdAt: NOW, updatedAt: NOW })));
});
afterAll(async () => {
  await resetTables(scheduleBlocks, savedTimetables, classrooms, subjects, teachers, users);
  await db.delete(systemSettings).where(eq(systemSettings.key, BRANCHES_SETTING));
  await server?.close();
  await pool.end();
});

const saved = async (id: string) => (await db.select().from(subjects).where(eq(subjects.id, id)))[0];
const music = (more: Record<string, unknown> = {}) => admin.call('POST', '/api/planner/subjects', {
  name: 'Music', color: '#06b6d4', branchId: A, defaultDuration: 60, classLessons: { n1: 2, n2: 1, n3: 1 }, ...more,
});

describe('Preferred days — saving them', () => {
  it('saves each class’s days as picked, sorted and once each; a class with none has no preference, and all five stay five (AC-PLAN-107)', async () => {
    const r = await music({ classPreferredDays: { n1: [3, 0], n2: [1], n3: [] } });
    expect(r.status).toBe(201);
    expect(r.body.classPreferredDays).toEqual({ n1: [0, 3], n2: [1] });
    expect((await saved(r.body.id)).classPreferredDays).toEqual({ n1: [0, 3], n2: [1] });
    const all = await admin.call('PUT', `/api/planner/subjects/${r.body.id}`, { classPreferredDays: { n1: [4, 3, 2, 1, 0] } });
    expect(all.status).toBe(200);
    expect(all.body.classPreferredDays).toEqual({ n1: [0, 1, 2, 3, 4] });
    // Nothing picked anywhere is no preference at all.
    expect((await admin.call('PUT', `/api/planner/subjects/${r.body.id}`, { classPreferredDays: { n1: [] } })).body.classPreferredDays).toBeNull();
    expect((await music({ name: 'Art' })).body.classPreferredDays).toBeNull();
  });

  it('keeps them as they were when a save doesn’t send them, and clears them when it sends none (BR-PLAN-79)', async () => {
    const { id } = (await music({ classPreferredDays: { n1: [0, 3] } })).body;
    expect((await admin.call('PUT', `/api/planner/subjects/${id}`, { name: 'Music and movement', maxPerDay: 2 })).status).toBe(200);
    expect(await saved(id)).toMatchObject({ name: 'Music and movement', maxPerDay: 2, classPreferredDays: { n1: [0, 3] } });
    expect((await admin.call('PUT', `/api/planner/subjects/${id}`, { classPreferredDays: null })).status).toBe(200);
    expect((await saved(id)).classPreferredDays).toBeNull();
  });

  it('refuses a day that isn’t Monday to Friday, a day twice, more than five days or not a whole day — and changes nothing (BR-PLAN-78)', async () => {
    const { id } = (await music({ classPreferredDays: { n1: [0] } })).body;
    for (const bad of [{ n1: [5] }, { n1: [-1] }, { n1: [0, 0] }, { n1: [0, 1, 2, 3, 4, 4] }, { n1: [1.5] }, { n1: ['Monday'] }, { n1: 0 }, ['n1']]) {
      expect((await admin.call('PUT', `/api/planner/subjects/${id}`, { classPreferredDays: bad })).status, JSON.stringify(bad)).toBe(400);
      expect((await music({ name: `New ${JSON.stringify(bad)}`, classPreferredDays: bad })).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await saved(id)).classPreferredDays).toEqual({ n1: [0] });
    expect(await db.select().from(subjects)).toHaveLength(1);
  });

  it('refuses the change to someone who doesn’t plan the timetable, sent straight to the server — nothing changes (AC-PLAN-107)', async () => {
    const { id } = (await music({ classPreferredDays: { n1: [0] } })).body;
    expect((await teacherCaller.call('PUT', `/api/planner/subjects/${id}`, { classPreferredDays: { n1: [4] } })).status).toBe(403);
    expect((await teacherCaller.call('POST', '/api/planner/subjects', { name: 'PE', color: '#000000', classPreferredDays: { n1: [4] } })).status).toBe(403);
    expect((await saved(id)).classPreferredDays).toEqual({ n1: [0] });
  });
});

describe('Preferred days — Auto-plan and Copy to branch', () => {
  beforeEach(async () => {
    await db.insert(teachers).values([
      { id: 'amy', name: 'Amy', color: '#7c3aed', branchIds: [A] as never, allowedSubjectIds: ['music'] as never, workDays: [0, 1, 2, 3] as never, workStartMinute: 420, workEndMinute: 1080, createdAt: NOW, updatedAt: NOW },
    ] as never);
  });

  it('plans N1’s Music on its preferred Monday and Thursday, and for N2’s Friday — when its only teacher doesn’t work Fridays — says so, pointing at the lesson it saved (AC-PLAN-101, 103)', async () => {
    await db.insert(subjects).values({
      id: 'music', name: 'Music', color: '#06b6d4', branchId: A, defaultDuration: 60, classLessons: { n1: 2, n2: 1 } as never,
      classPreferredDays: { n1: [3, 0], n2: [4] } as never, createdAt: NOW,
    });
    const r = await admin.call('POST', '/api/planner/blocks/auto-plan', { weekDate: WEEK, branchId: A });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ added: 3, lessons: 3, tasks: 0, unplaced: [] });
    const blocks = await db.select().from(scheduleBlocks);
    expect(blocks.filter(b => b.classroomId === 'n1').map(b => b.dayOfWeek).sort()).toEqual([0, 3]);
    const n2 = blocks.find(b => b.classroomId === 'n2')!;
    expect([0, 1, 2, 3]).toContain(n2.dayOfWeek);
    expect(r.body.missedPreferences).toEqual([{
      classId: 'n2', className: 'N2', subjectId: 'music', subjectName: 'Music', lessons: 1, preferred: [4], used: [n2.dayOfWeek],
      reasons: [{ day: 4, code: 'NO_TEACHER_WORKS' }], blockIds: [n2.id],
    }]);
  });

  it('copies a subject’s preferred days and its daily limit to the other branch, each class’s to the class of the same name (AC-PLAN-112)', async () => {
    const { id } = (await music({ maxPerDay: 2, classPreferredDays: { n1: [0, 3] } })).body;
    expect(id).toBeTruthy();
    const r = await admin.call('POST', '/api/planner/branches/copy', { fromBranchId: A, toBranchId: B });
    expect(r.status).toBe(200);
    const [bN1] = (await db.select().from(classrooms).where(eq(classrooms.branchId, B))).filter(c => c.name === 'N1');
    const [bMusic] = await db.select().from(subjects).where(eq(subjects.branchId, B));
    expect(bMusic).toMatchObject({ name: 'Music', maxPerDay: 2, classPreferredDays: { [bN1.id]: [0, 3] } });
  });
});
