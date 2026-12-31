import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  classrooms, notificationMutes, notifications, plannerTaskCategories, plannerTasks, savedTimetables, staffShadows, subjects, systemSettings, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { BRANCHES_SETTING } from '../../services/branches.logic.js';
import { APP_REQUEST_HEADER, APP_REQUEST_VALUE } from '../../services/session.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';
import { CATEGORY, taskCategoryRows } from '../fixtures/taskCategories.js';

// Shadowing (operations-planner.md §14, BR-PLAN-130 to 147; ADR 0079), over real HTTP: "Amy shadows Ben" lets Amy see Ben's
// published lessons on her own Timetable. Whoever plans the timetable, whole-school HR and admins set who shadows whom;
// Amy reads her own (whose lessons, and who shadows her). Made-up people:
//
//   Amy, Ben, Cat, Dan, Eve — teachers. Lou left a month ago. Sue plans the timetable (Supervisor) and teaches.
//   Hana is whole-school HR (HR Manager). Lee is a Team Lead (HR for her own team only). Ada is an admin.

const NOW = new Date('2026-01-01T00:00:00Z');
const A = 'branch-a';
const NOT_ALLOWED = 'Only HR or someone who plans the timetable can set who shadows whom.';

const person = (id: string, name: string, over: Record<string, unknown> = {}) =>
  ({ id, name, color: '#7c3aed', branchIds: [A] as never, reportsToTeacherId: null, isActive: true, createdAt: NOW, updatedAt: NOW, ...over });
const block = (over: Record<string, unknown>) => ({ dayOfWeek: 0, startMinute: 540, durationMinutes: 60, teacherId: null, assignedTeacherIds: null, subjectId: null, taskId: null, classroomId: null, notes: null, ...over });
const timetable = (id: string, blocks: unknown[], status = 'published') =>
  ({ id, name: `Term 1 ${id}`, branchId: A, blocks: blocks as never, status: status as never, publishedAt: status === 'published' ? NOW : null, createdAt: NOW, updatedAt: NOW });

let server: LiveServer;
const as = {} as Record<'amy' | 'ben' | 'sue' | 'hana' | 'lee' | 'ada', Caller>;

beforeAll(async () => {
  await resetTables(staffShadows, notifications, notificationMutes, userAuthRoles, users, teachers);
  await db.insert(teachers).values([
    person('t-amy', 'Amy'), person('t-ben', 'Ben'), person('t-cat', 'Cat'), person('t-dan', 'Dan'), person('t-eve', 'Eve'),
    person('t-lou', 'Lou', { resignedAt: new Date(Date.now() - 30 * 24 * 3600_000) }),
    person('t-sue', 'Sue'), person('t-hana', 'Hana'), person('t-lee', 'Lee'),
  ]);
  const user = (who: string, name: string, teacherId: string | null, more: Record<string, unknown> = {}) =>
    activeUser({ id: `u-${who}`, email: `${who}@kindertech.test`, name, role: 'USER', teacherId, ...more });
  await db.insert(users).values([
    await user('amy', 'Amy', 't-amy', { authRoleId: 'builtin:TEACHER' }), await user('ben', 'Ben', 't-ben', { authRoleId: 'builtin:TEACHER' }),
    await user('sue', 'Sue', 't-sue', { authRoleId: 'builtin:SUPERVISOR' }), await user('hana', 'Hana', 't-hana', { authRoleId: 'builtin:HR_MANAGER' }),
    await user('lee', 'Lee', 't-lee', { authRoleId: 'builtin:TEAM_LEAD' }), await user('ada', 'Ada Admin', null, { role: 'ADMIN' }),
  ]);
  server = await startLiveServer();
  for (const who of ['amy', 'ben', 'sue', 'hana', 'lee', 'ada'] as const) as[who] = await signIn(server.base, `${who}@kindertech.test`, PASSWORD);
}, 120_000);
beforeEach(async () => {
  await resetTables(staffShadows, notifications, notificationMutes, savedTimetables, classrooms, subjects, plannerTasks, plannerTaskCategories);
  await db.insert(plannerTaskCategories).values(taskCategoryRows);
  await db.delete(systemSettings).where(eq(systemSettings.key, BRANCHES_SETTING));
  await db.insert(systemSettings).values({ id: 'set-branches', key: BRANCHES_SETTING, value: [{ id: A, name: 'Bukit Indah', address: 'x' }] as never, updatedAt: NOW });
  await db.insert(classrooms).values({ id: 'n1', name: 'N1', branchId: A, createdAt: NOW, updatedAt: NOW });
  await db.insert(subjects).values({ id: 'math', name: 'Math', color: '#ef4444', branchId: A, createdAt: NOW });
  await db.insert(plannerTasks).values({ id: 'lunch', name: 'Lunch Break', categoryId: CATEGORY.break, createdAt: NOW });
  await db.insert(savedTimetables).values([
    timetable('tt-live', [
      block({ teacherId: 't-ben', subjectId: 'math', classroomId: 'n1' }),
      block({ teacherId: 't-ben', taskId: 'lunch', startMinute: 720, durationMinutes: 30 }),
      block({ teacherId: 't-cat', subjectId: 'math', classroomId: 'n1', dayOfWeek: 1 }),
    ]),
    // Never shown: a draft.
    timetable('tt-draft', [block({ teacherId: 't-ben', subjectId: 'math', classroomId: 'n1', dayOfWeek: 4 })], 'draft'),
  ]);
});
afterAll(async () => {
  await db.delete(systemSettings).where(eq(systemSettings.key, BRANCHES_SETTING));
  await server?.close();
  await pool.end();
});

const save = (who: keyof typeof as, teacherId: string, ids: string[]) => as[who].call('PUT', `/api/staff-shadowing/${teacherId}`, { shadowedTeacherIds: ids });
const linksOf = async (teacherId: string) =>
  (await db.select().from(staffShadows).where(eq(staffShadows.teacherId, teacherId))).map(l => l.shadowedTeacherId).sort();
const toldTo = async (userId: string) =>
  (await db.select().from(notifications).where(eq(notifications.userId, userId))).filter(n => n.kind === 'SHADOW_ADDED').map(n => n.title).sort();

describe('Shadowing — who may set it (ADR 0079; BR-PLAN-131, 132)', () => {
  it('lets whoever plans the timetable, whole-school HR and an admin set who shadows whom', async () => {
    expect((await save('sue', 't-amy', ['t-ben'])).status).toBe(204);
    expect((await save('hana', 't-amy', ['t-ben', 't-cat'])).status).toBe(204);
    expect((await save('ada', 't-amy', ['t-cat'])).status).toBe(204);
    expect(await linksOf('t-amy')).toEqual(['t-cat']);
  });

  it('refuses team-only HR and staff — the person and the colleague — with the reason, saving nothing; listing too', async () => {
    for (const who of ['lee', 'amy', 'ben'] as const) {
      expect(await save(who, 't-amy', ['t-ben']), who).toMatchObject({ status: 403, body: { message: NOT_ALLOWED } });
      expect(await as[who].call('GET', '/api/staff-shadowing'), who).toMatchObject({ status: 403, body: { message: NOT_ALLOWED } });
    }
    expect(await linksOf('t-amy')).toEqual([]);
    expect((await as.sue.call('GET', '/api/staff-shadowing')).status).toBe(200);
  });

  it('changes nothing from View Staff App, even for an admin', async () => {
    const res = await fetch(`${server.base}/api/staff-shadowing/t-amy`, {
      method: 'PUT', body: JSON.stringify({ shadowedTeacherIds: ['t-ben'] }),
      headers: { 'Content-Type': 'application/json', cookie: as.ada.cookie!, [APP_REQUEST_HEADER]: APP_REQUEST_VALUE, 'X-View-As': 't-sue' },
    });
    expect(res.status).toBe(403);
    expect((await res.json() as { code: string }).code).toBe('VIEW_AS_READ_ONLY');
    expect(await linksOf('t-amy')).toEqual([]);
  });
});

describe('Shadowing — the list’s rules (BR-PLAN-133 to 135, 145)', () => {
  it('refuses a 4th person, the person themselves, someone chosen twice and a leaver, with the reason — saving nothing; an unknown person is not found', async () => {
    expect((await save('sue', 't-amy', ['t-ben', 't-cat', 't-dan'])).status).toBe(204);
    for (const [ids, message] of [
      [['t-ben', 't-cat', 't-dan', 't-eve'], 'Amy already shadows 3 people. Remove one first.'],
      [['t-amy'], 'Amy can’t shadow themselves.'],
      [['t-ben', 't-ben'], 'Ben is chosen twice.'],
      [['t-lou'], 'Lou has left, so they can’t be shadowed.'],
      [['t-nobody'], 'One of the people chosen isn’t a staff member any more. Refresh and try again.'],
    ] as const) {
      expect(await save('sue', 't-amy', [...ids]), message).toMatchObject({ status: 400, body: { message } });
    }
    expect(await linksOf('t-amy')).toEqual(['t-ben', 't-cat', 't-dan']);
    expect(await save('sue', 't-nobody', ['t-ben'])).toMatchObject({ status: 404, body: { message: 'This staff member is no longer there.' } });
    expect((await save('sue', 't-amy', [7] as never)).status).toBe(400);
  });

  it('keeps a kept link’s “added by”, adds and removes the rest — and never deletes a leaver’s hidden link', async () => {
    expect((await save('sue', 't-amy', ['t-ben'])).status).toBe(204);
    // A link to Lou from before she left: hidden, kept.
    await db.insert(staffShadows).values({ id: 'sh-lou', teacherId: 't-amy', shadowedTeacherId: 't-lou', createdAt: NOW, createdByUserId: 'u-sue', createdByName: 'Sue' });
    expect((await save('hana', 't-amy', ['t-ben', 't-cat'])).status).toBe(204);
    const rows = await db.select().from(staffShadows).where(eq(staffShadows.teacherId, 't-amy'));
    expect(Object.fromEntries(rows.map(r => [r.shadowedTeacherId, r.createdByName]))).toEqual({ 't-ben': 'Sue', 't-cat': 'Hana', 't-lou': 'Sue' });
    expect((await save('hana', 't-amy', [])).status).toBe(204);
    expect(await linksOf('t-amy')).toEqual(['t-lou']);
    // The listing skips it.
    expect((await as.hana.call('GET', '/api/staff-shadowing')).body).toEqual([]);
  });

  it('tells the person once for each colleague newly added, opening their Timetable with that colleague chosen — not for one kept — and never the person who set their own', async () => {
    expect((await save('sue', 't-amy', ['t-ben'])).status).toBe(204);
    expect((await save('sue', 't-amy', ['t-ben', 't-cat'])).status).toBe(204);
    expect(await toldTo('u-amy')).toEqual(['You can now see Ben’s lessons on your Timetable.', 'You can now see Cat’s lessons on your Timetable.']);
    // Each opens Amy's Timetable with that colleague chosen under Shadowing (BR-PLAN-141).
    const told = await db.select().from(notifications).where(eq(notifications.userId, 'u-amy'));
    expect(told.map(n => n.link).sort()).toEqual(['/teachers/t-amy/timetable?view=shadow&who=t-ben', '/teachers/t-amy/timetable?view=shadow&who=t-cat']);
    expect(await toldTo('u-ben')).toEqual([]);
    // Sue plans the timetable and sets her own: she isn't told of what she just did.
    expect((await save('sue', 't-sue', ['t-ben'])).status).toBe(204);
    expect(await toldTo('u-sue')).toEqual([]);
  });
});

describe('Shadowing — what each person reads (BR-PLAN-136 to 140, 142)', () => {
  it('shows the one shadowing only the colleague’s lessons from published timetables — no task, no draft — A to Z', async () => {
    expect((await save('sue', 't-amy', ['t-cat', 't-ben'])).status).toBe(204);
    const mine = await as.amy.call('GET', '/api/teachers/t-amy/timetable/shadowing');
    expect(mine.status).toBe(200);
    expect(mine.body.people.map((p: { name: string }) => p.name)).toEqual(['Ben', 'Cat']);
    const ben = mine.body.people[0];
    expect(ben.lessons.map((l: { dayOfWeek: number; title: string; className: string }) => `${l.dayOfWeek} ${l.title} ${l.className}`)).toEqual(['0 Math N1']);
    expect(JSON.stringify(mine.body)).not.toContain('Lunch Break');
    expect(mine.body.shadowedBy).toEqual([]);
  });

  it('shows the one shadowed who shadows them, A to Z — not a leaver — and nothing of their lessons', async () => {
    expect((await save('sue', 't-sue', ['t-ben'])).status).toBe(204);
    expect((await save('sue', 't-amy', ['t-ben'])).status).toBe(204);
    await db.insert(staffShadows).values({ id: 'sh-lou-ben', teacherId: 't-lou', shadowedTeacherId: 't-ben', createdAt: NOW, createdByUserId: 'u-sue', createdByName: 'Sue' });
    const ben = (await as.ben.call('GET', '/api/teachers/t-ben/timetable/shadowing')).body;
    expect(ben).toEqual({ people: [], shadowedBy: [{ teacherId: 't-amy', name: 'Amy' }, { teacherId: 't-sue', name: 'Sue' }] });
  });

  it('answers only the person themselves — not a colleague, not a setter', async () => {
    expect((await as.ben.call('GET', '/api/teachers/t-amy/timetable/shadowing')).status).toBe(403);
    expect((await as.sue.call('GET', '/api/teachers/t-amy/timetable/shadowing')).status).toBe(403);
  });
});
