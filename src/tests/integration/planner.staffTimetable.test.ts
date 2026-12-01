import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { classrooms, notificationMutes, notifications, plannerTaskCategories, plannerTasks, savedTimetables, subjects, systemSettings, teachers, users } from '../../db/schema.js';
import { BRANCHES_SETTING } from '../../services/branches.logic.js';
import { activateDueTimetables } from '../../services/planner/publishing.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';
import { CATEGORY, taskCategoryRows } from '../fixtures/taskCategories.js';

// Staff app → the published timetable, over real HTTP:
//  • each person sees only their own lessons and tasks (every branch they work at);
//  • someone above them in the reporting line (a supervisor) sees their team's,
//    and can list the team — nobody else's;
//  • every staff member can read a class's timetable — placeholders unnamed;
//  • staff at the branch are told when a timetable goes live (now or on its date).
//
// Sam (supervisor) ← Tina ← Ben. Zed reports to nobody. Sam has no HR module —
// the reporting line alone lets him see his team's timetable.

const NOW = new Date('2026-01-01T00:00:00Z');
const A = 'branch-a';
const B = 'branch-b';
let server: LiveServer;
let sam: Caller, tina: Caller, zed: Caller, admin: Caller;

const person = (id: string, name: string, branchIds: string[], reportsToTeacherId: string | null = null) =>
  ({ id, name, color: '#7c3aed', branchIds: branchIds as never, reportsToTeacherId, isActive: true, createdAt: NOW, updatedAt: NOW });
const block = (over: Record<string, unknown>) => ({ dayOfWeek: 0, startMinute: 540, durationMinutes: 60, teacherId: null, assignedTeacherIds: null, subjectId: null, taskId: null, classroomId: null, notes: null, ...over });
const published = (id: string, branchId: string, blocks: unknown[], status = 'published') =>
  ({ id, name: `Term 1 ${branchId}`, branchId, blocks: blocks as never, status: status as never, publishedAt: status === 'published' ? NOW : null, createdAt: NOW, updatedAt: NOW });

beforeAll(async () => {
  await resetTables(users, teachers);
  await db.insert(teachers).values([
    person('t-sam', 'Sam', [A]), person('t-tina', 'Tina', [A, B], 't-sam'), person('t-ben', 'Ben', [A], 't-tina'), person('t-zed', 'Zed', [B]),
  ]);
  await db.insert(users).values([
    await activeUser({ id: 'u-admin', email: 'admin@kindertech.test', role: 'ADMIN' }),
    await activeUser({ id: 'u-sam', email: 'sam@kindertech.test', name: 'Sam', role: 'USER', teacherId: 't-sam' }),
    await activeUser({ id: 'u-tina', email: 'tina@kindertech.test', name: 'Tina', role: 'USER', teacherId: 't-tina' }),
    await activeUser({ id: 'u-zed', email: 'zed@kindertech.test', name: 'Zed', role: 'USER', teacherId: 't-zed' }),
  ]);
  server = await startLiveServer();
  [admin, sam, tina, zed] = await Promise.all(['admin', 'sam', 'tina', 'zed'].map(n => signIn(server.base, `${n}@kindertech.test`, PASSWORD)));
}, 120_000);

beforeEach(async () => {
  await resetTables(savedTimetables, classrooms, subjects, plannerTasks, plannerTaskCategories, notifications, notificationMutes);
  await db.insert(plannerTaskCategories).values(taskCategoryRows);
  await db.delete(systemSettings).where(eq(systemSettings.key, BRANCHES_SETTING));
  await db.insert(systemSettings).values({ id: 'set-branches', key: BRANCHES_SETTING, value: [{ id: A, name: 'Bukit Indah', address: 'x', openMinute: 450, closeMinute: 1080 }, { id: B, name: 'Skudai', address: 'y' }] as never, updatedAt: NOW });
  await db.insert(classrooms).values([{ id: 'n1', name: 'N1', branchId: A, createdAt: NOW, updatedAt: NOW }, { id: 'p1', name: 'P1', branchId: B, createdAt: NOW, updatedAt: NOW }]);
  await db.insert(subjects).values([
    { id: 'math', name: 'Math', color: '#ef4444', branchId: A, createdAt: NOW },
    { id: 'art', name: 'Art', color: '#22c55e', branchId: B, createdAt: NOW },
  ]);
  await db.insert(plannerTasks).values({ id: 'lunch', name: 'Lunch Break', categoryId: CATEGORY.break, createdAt: NOW });
  await db.insert(savedTimetables).values([
    published('tt-a', A, [
      block({ teacherId: 't-tina', subjectId: 'math', classroomId: 'n1' }),
      block({ teacherId: 't-ben', subjectId: 'math', classroomId: 'n1', startMinute: 600 }),
      block({ teacherId: 'ph-1', subjectId: 'math', classroomId: 'n1', startMinute: 660 }), // a placeholder teacher
      block({ teacherId: 't-tina', taskId: 'lunch', startMinute: 720, durationMinutes: 30 }),
    ]),
    published('tt-b', B, [block({ teacherId: 't-tina', subjectId: 'art', classroomId: 'p1', dayOfWeek: 2 })]),
    // A draft is never shown to staff.
    published('tt-draft', A, [block({ teacherId: 't-tina', subjectId: 'math', classroomId: 'n1', dayOfWeek: 4 })], 'draft'),
  ]);
});
afterAll(async () => {
  await db.delete(systemSettings).where(eq(systemSettings.key, BRANCHES_SETTING));
  await server?.close();
  await pool.end();
});

describe('Staff timetable — who sees what', () => {
  it('shows a person only their own published lessons and tasks, from every branch — never a draft or a colleague’s', async () => {
    const r = await tina.call('GET', '/api/teachers/t-tina/timetable');
    expect(r.status).toBe(200);
    expect(r.body.blocks.map((b: { title: string; branchName: string; dayOfWeek: number }) => `${b.dayOfWeek} ${b.title} ${b.branchName}`))
      .toEqual(['0 Math Bukit Indah', '0 Lunch Break Bukit Indah', '2 Art Skudai']);
    expect(JSON.stringify(r.body)).not.toContain('t-ben');
  });

  it('shows a task in its category’s colour on the staff timetable — and in the new colour as soon as the category is recoloured', async () => {
    const lunch = async () => ((await tina.call('GET', '/api/teachers/t-tina/timetable')).body.blocks as { title: string; color: string }[]).find(b => b.title === 'Lunch Break')!;
    expect((await lunch()).color).toBe('#22c55e'); // Break's green
    await db.update(plannerTaskCategories).set({ color: '#14b8a6' }).where(eq(plannerTaskCategories.id, CATEGORY.break));
    expect((await lunch()).color).toBe('#14b8a6');
  });

  it('lets a supervisor see the timetable of anyone below them in the reporting line — and list that team', async () => {
    expect((await sam.call('GET', '/api/teachers/t-tina/timetable')).status).toBe(200);
    expect((await sam.call('GET', '/api/teachers/t-ben/timetable')).status).toBe(200); // further down the line
    expect((await sam.call('GET', '/api/teachers/t-sam/timetable/team')).body).toEqual([{ id: 't-ben', name: 'Ben' }, { id: 't-tina', name: 'Tina' }]);
  });

  it('refuses anyone else’s timetable: not your team, or above you', async () => {
    expect((await zed.call('GET', '/api/teachers/t-tina/timetable')).status).toBe(403);
    expect((await tina.call('GET', '/api/teachers/t-sam/timetable')).status).toBe(403); // her supervisor — above her, not her team
    expect((await zed.call('GET', '/api/teachers/t-sam/timetable/team')).status).toBe(403);
    expect((await admin.call('GET', '/api/teachers/t-zed/timetable')).status).toBe(200);
  });

  it('shows any staff member a class’s timetable with who teaches — a placeholder lesson has no name', async () => {
    expect((await zed.call('GET', '/api/timetable/classes')).body).toEqual([{ id: 'n1', name: 'N1', branchName: 'Bukit Indah' }, { id: 'p1', name: 'P1', branchName: 'Skudai' }]);
    const n1 = await zed.call('GET', '/api/timetable/classes/n1');
    expect(n1.body.blocks.map((b: { subject: string; teachers: string[] }) => `${b.subject}:${b.teachers.join('+') || '-'}`)).toEqual(['Math:Tina', 'Math:Ben', 'Math:-']);
    expect((await zed.call('GET', '/api/timetable/classes/nope')).status).toBe(404);
  });

  it('sends each branch’s opening hours and the working hours, so the day grid shows the whole school day', async () => {
    const mine = await tina.call('GET', '/api/teachers/t-tina/timetable');
    expect(mine.body.branches.map((b: { name: string; openMinute: number | null; closeMinute: number | null }) => [b.name, b.openMinute, b.closeMinute]).sort())
      .toEqual([['Bukit Indah', 450, 1080], ['Skudai', null, null]]);
    const n1 = await zed.call('GET', '/api/timetable/classes/n1');
    expect([n1.body.openMinute, n1.body.closeMinute]).toEqual([450, 1080]);
    const p1 = await zed.call('GET', '/api/timetable/classes/p1'); // Skudai has no opening hours set
    expect([p1.body.openMinute, p1.body.closeMinute]).toEqual([null, null]);
    // …and the person’s working hours / the class’s hours, to grey the time outside them
    expect(mine.body.workHours).toEqual({ startMinute: null, endMinute: null, days: [] }); // none set yet
    await db.update(teachers).set({ workStartMinute: 480, workEndMinute: 1020, workDays: [0, 1, 2, 3] as never }).where(eq(teachers.id, 't-tina'));
    await db.update(classrooms).set({ startMinute: 510, endMinute: 720, daysOfWeek: [0, 2, 4] as never }).where(eq(classrooms.id, 'n1'));
    try {
      expect((await tina.call('GET', '/api/teachers/t-tina/timetable')).body.workHours).toEqual({ startMinute: 480, endMinute: 1020, days: [0, 1, 2, 3] });
      expect((await zed.call('GET', '/api/timetable/classes/n1')).body.workHours).toEqual({ startMinute: 510, endMinute: 720, days: [0, 2, 4] });
      expect((await sam.call('GET', '/api/teachers/t-ben/timetable')).body.workHours).toEqual({ startMinute: null, endMinute: null, days: [] }); // Ben: none set
    } finally {
      await db.update(teachers).set({ workStartMinute: null, workEndMinute: null, workDays: null }).where(eq(teachers.id, 't-tina'));
    }
  });

  it('gives a class its own branch’s opening hours — even when another branch’s timetable mentions it first', async () => {
    // P1 is a Skudai class (no opening hours set); Bukit Indah’s timetable (open 7:30 AM–6 PM) also has a P1 lesson, listed first.
    await db.update(savedTimetables).set({ blocks: [block({ teacherId: 't-tina', subjectId: 'math', classroomId: 'p1' })] as never }).where(eq(savedTimetables.id, 'tt-a'));
    const p1 = await zed.call('GET', '/api/timetable/classes/p1');
    expect(p1.status).toBe(200);
    expect([p1.body.openMinute, p1.body.closeMinute]).toEqual([null, null]);
  });

  it('tells the staff at that branch when a timetable goes live — now or on its scheduled day — unless they switched it off', async () => {
    await db.insert(notificationMutes).values({ id: 'mute-zed', userId: 'u-zed', kind: 'TIMETABLE_PUBLISHED', createdAt: NOW });
    await db.update(savedTimetables).set({ status: 'draft' }).where(eq(savedTimetables.id, 'tt-a'));
    expect((await admin.call('POST', '/api/planner/timetables/tt-a/publish', {})).status).toBe(200);
    const told = (await db.select().from(notifications)).filter(n => n.kind === 'TIMETABLE_PUBLISHED');
    expect(told.map(n => n.userId).sort()).toEqual(['u-sam', 'u-tina']); // Branch A staff with a login (Ben has none; Zed works at B)
    expect(told.find(n => n.userId === 'u-tina')?.link).toBe('/teachers/t-tina/timetable');

    // Skudai's next timetable goes live on its day: Tina is told; Zed switched it off.
    await resetTables(notifications);
    await db.insert(savedTimetables).values({ ...published('tt-b2', B, []), status: 'scheduled' as never, publishAt: new Date('2026-01-02T00:00:00Z') });
    expect(await activateDueTimetables(new Date('2026-01-03T00:00:00Z'))).toBe(1);
    expect((await db.select().from(notifications)).map(n => n.userId)).toEqual(['u-tina']);
  });
});
