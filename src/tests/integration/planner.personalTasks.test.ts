import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoles, authRoleViews, classrooms, personalTasks, positions, savedTimetables, subjects, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { purgePersonalTasks } from '../../services/personalTasks.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Personal tasks on the staff timetable — weekday version (personal-tasks.md, ADR 0033), over real HTTP on the real app:
//  • only the owner adds, changes and deletes them (BR-PTASK-4) — 204, or 400 / 404 / 409 with the reason as {message};
//  • a task must fit the person's working hours on a day they work, checked by the server (BR-PTASK-11, AC-PTASK-7, 30);
//  • at most 20 on a weekday, kept even when saves race (BR-PTASK-16, AC-PTASK-14);
//  • HR changing the hours never touches a saved task (BR-PTASK-27, AC-PTASK-31);
//  • the owner and everyone above them in the reporting line read them, titles included; nobody else — not a peer, a
//    report, an admin, a timetable planner or whole-school HR outside the line (BR-PTASK-26, AC-PTASK-8, 26; BR-PLAN-57);
//  • the school timetable never carries them (AC-PTASK-8, 9);
//  • the hourly clean-up of leavers' tasks (BR-PTASK-18, AC-PTASK-16), called directly with the clock it would run at.
//
// The reporting line: Pat ← Amy ← Ben ← Ria, Amy ← Cal (Ben's peer), Pat ← Dan. Tom (plans the timetable: Operation + "Plan the
// timetable", ADR 0034), Hana (whole-school HR) and Ada
// (an admin) each have a staff record outside Ben's line; Owen is an office login with no staff record; Root is an admin
// with none. Ben works 8 AM–5 PM; no working days set = every weekday.

const MADE = new Date('2026-01-01T00:00:00Z');
const BEN = 't-ben';
const BASE = `/api/teachers/${BEN}/personal-tasks`;
const WED = 2;
const at = (h: number, m = 0) => h * 60 + m;

const person = (id: string, reportsToTeacherId: string | null = null) => ({
  id, name: id.slice(2), color: '#7c3aed', reportsToTeacherId, isActive: true, branchIds: ['pt-branch'] as never,
  workStartMinute: at(8), workEndMinute: at(17), workDays: null, createdAt: MADE, updatedAt: MADE,
});
const LINE: Record<string, string | null> = { 't-pat': null, 't-amy': 't-pat', [BEN]: 't-amy', 't-ria': BEN, 't-cal': 't-amy', 't-dan': 't-pat' };

/** A task as the form sends it: "Prepare art materials", Wednesday 2–3 PM (AC-PTASK-1). */
const fields = (over: Record<string, unknown> = {}) => ({ title: 'Prepare art materials', dayOfWeek: WED, startMinute: at(14), durationMinutes: 60, ...over });
/** A row put straight into the table — for setting up a full day or the clean-up. */
const row = (id: string, over: Partial<typeof personalTasks.$inferInsert> = {}): typeof personalTasks.$inferInsert =>
  ({ id, teacherId: BEN, title: `Task ${id}`, dayOfWeek: WED, startMinute: at(14), durationMinutes: 60, createdAt: MADE, updatedAt: MADE, ...over });

type Shown = { id: string; title: string; dayOfWeek: number; startMinute: number; durationMinutes: number };

let server: LiveServer;
let ben: Caller, amy: Caller, pat: Caller, cal: Caller, ria: Caller, dan: Caller, tom: Caller, hana: Caller, ada: Caller, owen: Caller, root: Caller;

const listOf = async (who: Caller, teacherId = BEN) => (await who.call('GET', `/api/teachers/${teacherId}/personal-tasks`)).body.tasks as Shown[];
const idsInDb = async () => (await db.select({ id: personalTasks.id }).from(personalTasks)).map(r => r.id).sort();
const setBen = (set: Partial<typeof teachers.$inferInsert>) => db.update(teachers).set(set).where(eq(teachers.id, BEN));
const BEN_AS_SET = { workStartMinute: at(8), workEndMinute: at(17), workDays: null, reportsToTeacherId: 't-amy', resignedAt: null };

beforeAll(async () => {
  await resetTables(personalTasks, savedTimetables, classrooms, subjects, userAuthRoles, users, teachers, positions, authRoleViews, authRoleModules, authRoles);
  await db.insert(teachers).values([...Object.entries(LINE).map(([id, up]) => person(id, up)), person('t-tom'), person('t-hana'), person('t-ada')]);
  await db.insert(authRoles).values([
    { id: 'role-pt-tools', name: 'Planner', createdAt: MADE, updatedAt: MADE },
    { id: 'role-pt-hr', name: 'Whole-school HR', createdAt: MADE, updatedAt: MADE },
  ]);
  await db.insert(authRoleModules).values([
    { id: 'arm-pt-tools', authRoleId: 'role-pt-tools', module: 'OPERATION', createdAt: MADE },
    { id: 'arm-pt-hr', authRoleId: 'role-pt-hr', module: 'HR', createdAt: MADE },
  ]);
  await db.insert(authRoleViews).values([
    { id: 'arv-pt-plan', authRoleId: 'role-pt-tools', view: 'OPERATION_TIMETABLE_PLAN', createdAt: MADE },
    { id: 'arv-pt-hr-all', authRoleId: 'role-pt-hr', view: 'HR_SEE_ALL_STAFF', createdAt: MADE },
    { id: 'arv-pt-hr-pay', authRoleId: 'role-pt-hr', view: 'HR_SEE_PAY', createdAt: MADE },
  ]);
  const user = (name: string, over: Partial<typeof users.$inferInsert> = {}) =>
    activeUser({ id: `u-pt-${name}`, email: `${name}@kindertech.test`, name, role: 'USER', teacherId: `t-${name}`, ...over });
  await db.insert(users).values(await Promise.all([
    user('ben'), user('amy'), user('pat'), user('cal'), user('ria'), user('dan'),
    user('tom', { authRoleId: 'role-pt-tools' }), user('hana', { authRoleId: 'role-pt-hr' }), user('ada', { role: 'ADMIN' }),
    user('owen', { teacherId: null }), user('root', { role: 'ADMIN', teacherId: null }),
  ]));
  // Ben's published school timetable: Science with N1, Wednesdays 9:30–10:30 AM.
  await db.insert(classrooms).values({ id: 'pt-n1', name: 'N1', branchId: 'pt-branch', createdAt: MADE, updatedAt: MADE });
  await db.insert(subjects).values({ id: 'pt-science', name: 'Science', color: '#ef4444', branchId: 'pt-branch', createdAt: MADE });
  await db.insert(savedTimetables).values({
    id: 'pt-tt', name: 'Term 1', branchId: 'pt-branch', status: 'published' as never, publishedAt: MADE, createdAt: MADE, updatedAt: MADE,
    blocks: [{ dayOfWeek: WED, startMinute: at(9, 30), durationMinutes: 60, teacherId: BEN, assignedTeacherIds: null, subjectId: 'pt-science', taskId: null, classroomId: 'pt-n1', notes: null }] as never,
  });
  server = await startLiveServer();
  [ben, amy, pat, cal, ria, dan, tom, hana, ada, owen, root] = await Promise.all(
    ['ben', 'amy', 'pat', 'cal', 'ria', 'dan', 'tom', 'hana', 'ada', 'owen', 'root'].map(n => signIn(server.base, `${n}@kindertech.test`, PASSWORD)),
  );
}, 120_000);

beforeEach(async () => {
  await resetTables(personalTasks);
  await setBen(BEN_AS_SET);
});

afterAll(async () => {
  await resetTables(personalTasks, savedTimetables, classrooms, subjects);
  await server?.close();
  await pool.end();
});

describe('Personal tasks — the owner adds, changes and deletes their own (live HTTP)', () => {
  it('lets a staff member add a task on a weekday, see it with no date, change it and delete it (AC-PTASK-1, 12, 13)', async () => {
    const added = await ben.call('POST', BASE, fields({ title: '  Prepare art materials ' }));
    expect([added.status, added.body]).toEqual([204, '']);
    const r = await ben.call('GET', BASE);
    expect(r.status).toBe(200);
    // Amy and Pat are above Ben, so the form says his managers can see them.
    expect(r.body).toEqual({ managersCanSee: true, tasks: [{ id: expect.any(String), title: 'Prepare art materials', dayOfWeek: WED, startMinute: at(14), durationMinutes: 60 }] });
    const id = r.body.tasks[0].id;

    const changed = await ben.call('PATCH', `${BASE}/${id}`, fields({ title: 'Call parents', dayOfWeek: 3, startMinute: at(10), durationMinutes: 45 }));
    expect(changed.status).toBe(204);
    expect(await listOf(ben)).toEqual([{ id, title: 'Call parents', dayOfWeek: 3, startMinute: at(10), durationMinutes: 45 }]);

    expect((await ben.call('DELETE', `${BASE}/${id}`)).status).toBe(204);
    expect(await listOf(ben)).toEqual([]);
    expect(await idsInDb()).toEqual([]);
  });

  it('lists the tasks Monday first, earliest first', async () => {
    await db.insert(personalTasks).values([
      row('wed-late', { dayOfWeek: 2, startMinute: at(15) }), row('mon', { dayOfWeek: 0, startMinute: at(16) }),
      row('wed-early', { dayOfWeek: 2, startMinute: at(9) }), row('fri', { dayOfWeek: 4, startMinute: at(8) }),
    ]);
    expect((await listOf(ben)).map(t => t.id)).toEqual(['mon', 'wed-early', 'wed-late', 'fri']);
  });

  it('refuses what can’t be saved with 400 and only the reason, keeping nothing (AC-PTASK-2)', async () => {
    const refused = async (body: unknown, message: string) => {
      const r = await ben.call('POST', BASE, body);
      expect([r.status, r.body], JSON.stringify(body)).toEqual([400, { message }]);
    };
    await refused(fields({ title: ' ' }), 'Add a title.');
    await refused(fields({ title: 'x'.repeat(81) }), 'Keep the title to 80 characters — it\'s 81.');
    await refused(fields({ durationMinutes: 0 }), 'Ends when it starts.');
    await refused(fields({ durationMinutes: -15 }), 'Ends before it starts.');
    await refused(fields({ durationMinutes: 4 }), 'Make it at least 15 minutes.');
    await refused(fields({ durationMinutes: 10 }), 'Make it at least 15 minutes.');
    await refused(fields({ durationMinutes: 14 }), 'Make it at least 15 minutes.');
    await refused(fields({ startMinute: at(14, 2) }), 'Use 5-minute steps, like 10:00 or 10:05.');
    await refused(fields({ dayOfWeek: 5 }), 'Choose a day, Monday to Friday.');
    // The shape is checked first: anything but the task's own four fields, a missing one or the wrong type is a 400 with one reason.
    for (const body of [{ ...fields(), colour: 'red' }, { title: 'No time' }, fields({ dayOfWeek: 'Wednesday' }), fields({ startMinute: 840.5 }), fields({ title: 'x'.repeat(501) })]) {
      const r = await ben.call('POST', BASE, body);
      expect(r.status, JSON.stringify(body)).toBe(400);
      expect(Object.keys(r.body), JSON.stringify(body)).toEqual(['message']);
      expect(typeof r.body.message).toBe('string');
    }
    expect(await idsInDb()).toEqual([]);
  });

  it('saves a 15-minute task, the shortest, after refusing the same task at 14 minutes (user, 2026-12-30)', async () => {
    const short = await ben.call('POST', BASE, fields({ durationMinutes: 14 }));
    expect([short.status, short.body]).toEqual([400, { message: 'Make it at least 15 minutes.' }]);
    expect(await idsInDb()).toEqual([]);
    const shortest = await ben.call('POST', BASE, fields({ durationMinutes: 15 }));
    expect(shortest.status).toBe(204);
    expect(await listOf(ben)).toEqual([{ id: expect.any(String), title: 'Prepare art materials', dayOfWeek: WED, startMinute: at(14), durationMinutes: 15 }]);
  });

  it('refuses a change to something invalid with 400 and leaves the task as it was', async () => {
    await db.insert(personalTasks).values(row('mine', { title: 'Mark workbooks' }));
    const r = await ben.call('PATCH', `${BASE}/mine`, fields({ title: '' }));
    expect([r.status, r.body]).toEqual([400, { message: 'Add a title.' }]);
    expect(await listOf(ben)).toEqual([{ id: 'mine', title: 'Mark workbooks', dayOfWeek: WED, startMinute: at(14), durationMinutes: 60 }]);
  });

  it('treats another person’s task, or one that isn’t there, as not there (404) — it is left as it was', async () => {
    await db.insert(personalTasks).values(row('cals', { teacherId: 't-cal', title: 'Cal’s plan' }));
    const notThere = { message: 'That task isn’t there any more. Refresh and try again.' };
    for (const [method, path] of [['PATCH', `${BASE}/cals`], ['DELETE', `${BASE}/cals`], ['PATCH', `${BASE}/no-such-task`], ['DELETE', `${BASE}/no-such-task`]] as const) {
      const r = await ben.call(method, path, method === 'PATCH' ? fields() : undefined);
      expect([r.status, r.body], `${method} ${path}`).toEqual([404, notThere]);
    }
    expect(await db.select().from(personalTasks)).toEqual([expect.objectContaining({ id: 'cals', teacherId: 't-cal', title: 'Cal’s plan', dayOfWeek: WED })]);
  });
});

describe('Personal tasks — inside working hours, on a working day (AC-PTASK-7, 30)', () => {
  it('with 8 AM–5 PM Monday to Thursday, refuses 4:30–5:30 PM and 7:30–8:30 AM naming the hours and Friday naming the day; 4–5 PM on Thursday saves', async () => {
    await setBen({ workDays: [0, 1, 2, 3] as never });
    const tries: [Record<string, unknown>, string][] = [
      [fields({ dayOfWeek: 3, startMinute: at(16, 30) }), 'Outside your working hours (8 AM–5 PM).'],
      [fields({ dayOfWeek: 3, startMinute: at(7, 30) }), 'Outside your working hours (8 AM–5 PM).'],
      [fields({ dayOfWeek: 4, startMinute: at(10) }), 'You don\'t work on Fridays. Choose a day you work.'],
    ];
    for (const [body, message] of tries) {
      const r = await ben.call('POST', BASE, body);
      expect([r.status, r.body], JSON.stringify(body)).toEqual([400, { message }]);
    }
    expect(await idsInDb()).toEqual([]);
    expect((await ben.call('POST', BASE, fields({ dayOfWeek: 3, startMinute: at(16) }))).status).toBe(204);
  });

  it('with no start or end time set, saves 7 AM–7 PM and refuses 6:30 AM or ending 7:30 PM', async () => {
    await setBen({ workStartMinute: null, workEndMinute: null });
    expect((await ben.call('POST', BASE, fields({ startMinute: at(7), durationMinutes: 12 * 60 }))).status).toBe(204);
    for (const body of [fields({ startMinute: at(6, 30) }), fields({ startMinute: at(18, 30) })]) {
      const r = await ben.call('POST', BASE, body);
      expect([r.status, r.body]).toEqual([400, { message: 'Keep it between 7 AM and 7 PM.' }]);
    }
  });

  it('with working days Monday to Wednesday and no times, saves 9 AM on Monday and refuses Thursday', async () => {
    await setBen({ workStartMinute: null, workEndMinute: null, workDays: [0, 1, 2] as never });
    expect((await ben.call('POST', BASE, fields({ dayOfWeek: 0, startMinute: at(9) }))).status).toBe(204);
    const r = await ben.call('POST', BASE, fields({ dayOfWeek: 3, startMinute: at(9) }));
    expect([r.status, r.body]).toEqual([400, { message: 'You don\'t work on Thursdays. Choose a day you work.' }]);
  });

  it('with no working days set and 8 AM–5 PM, allows every weekday', async () => {
    for (const day of [0, 1, 2, 3, 4]) expect((await ben.call('POST', BASE, fields({ dayOfWeek: day }))).status, `day ${day}`).toBe(204);
    expect((await listOf(ben)).map(t => t.dayOfWeek)).toEqual([0, 1, 2, 3, 4]);
  });
});

describe('Personal tasks — HR changes the hours after a task was saved (AC-PTASK-31)', () => {
  it('lets HR end the day at 3 PM without a word; the 4–5 PM task stays for Ben and his managers, can’t be saved as it is, saves at 2–3 PM, and can be deleted', async () => {
    expect((await ben.call('POST', BASE, fields({ startMinute: at(16) }))).status).toBe(204);
    const [task] = await listOf(ben);
    const hrSave = await hana.call('PUT', `/api/planner/teachers/${BEN}`, { workEndMinute: at(15) });
    expect(hrSave.status).toBe(200);
    expect(JSON.stringify(hrSave.body)).not.toMatch(/personal|task/i); // no warning about it
    // Still there, unchanged, for Ben and for Amy.
    expect(await listOf(ben)).toEqual([task]);
    expect(await listOf(amy)).toEqual([task]);
    // Saving it as it is is refused, naming 3 PM; moved to 2–3 PM it saves.
    const asIs = await ben.call('PATCH', `${BASE}/${task.id}`, fields({ startMinute: at(16) }));
    expect([asIs.status, asIs.body]).toEqual([400, { message: 'Outside your working hours (8 AM–3 PM).' }]);
    expect((await ben.call('PATCH', `${BASE}/${task.id}`, fields({ startMinute: at(14) }))).status).toBe(204);
    expect(await listOf(ben)).toEqual([{ ...task, startMinute: at(14) }]);
    expect((await ben.call('DELETE', `${BASE}/${task.id}`)).status).toBe(204);
  });

  it('lets HR take Wednesday off; the Wednesday task stays and saving it there is refused naming Wednesday', async () => {
    expect((await ben.call('POST', BASE, fields())).status).toBe(204);
    const [task] = await listOf(ben);
    expect((await hana.call('PUT', `/api/planner/teachers/${BEN}`, { workDays: [0, 1, 3, 4] })).status).toBe(200);
    expect(await listOf(ben)).toEqual([task]);
    const r = await ben.call('PATCH', `${BASE}/${task.id}`, fields());
    expect([r.status, r.body]).toEqual([400, { message: 'You don\'t work on Wednesdays. Choose a day you work.' }]);
    expect((await ben.call('PATCH', `${BASE}/${task.id}`, fields({ dayOfWeek: 3 }))).status).toBe(204);
  });
});

describe('Personal tasks — at most 20 on a weekday (AC-PTASK-14)', () => {
  const twentyOnTuesday = () => db.insert(personalTasks).values(Array.from({ length: 20 }, (_, i) => row(`tue${String(i).padStart(2, '0')}`, { dayOfWeek: 1 })));

  it('refuses a 21st task on Tuesday with 409 naming Tuesday; adding on Wednesday works', async () => {
    await twentyOnTuesday();
    const r = await ben.call('POST', BASE, fields({ dayOfWeek: 1 }));
    expect([r.status, r.body]).toEqual([409, { message: 'Tuesday already has 20 tasks, the most for one day.' }]);
    expect((await ben.call('POST', BASE, fields({ dayOfWeek: 2 }))).status).toBe(204);
    expect((await idsInDb()).length).toBe(21);
  });

  it('lets one of the 20 on a full Tuesday be changed there, and refuses moving a Wednesday task onto it', async () => {
    await twentyOnTuesday();
    await db.insert(personalTasks).values(row('wed'));
    expect((await ben.call('PATCH', `${BASE}/tue05`, fields({ dayOfWeek: 1, title: 'Renamed' }))).status).toBe(204);
    const r = await ben.call('PATCH', `${BASE}/wed`, fields({ dayOfWeek: 1 }));
    expect([r.status, r.body]).toEqual([409, { message: 'Tuesday already has 20 tasks, the most for one day.' }]);
    expect((await db.select().from(personalTasks).where(eq(personalTasks.id, 'wed')))[0].dayOfWeek).toBe(WED);
  });

  it('counts only Ben’s own tasks — a colleague’s 20 on Tuesday don’t stop him', async () => {
    await db.insert(personalTasks).values(Array.from({ length: 20 }, (_, i) => row(`cal${i}`, { teacherId: 't-cal', dayOfWeek: 1 })));
    expect((await ben.call('POST', BASE, fields({ dayOfWeek: 1 }))).status).toBe(204);
  });

  // Saves of one person at the same moment (two devices, or a double tap): the rows are locked while the day is counted.
  // Three at once is the most checked here — at five, MySQL's deadlock retries can run out (reported 2026-12-09).
  it('never goes past 20 when saves arrive at the same moment — two on a day with 19: one saves, one gets 409; three on a day with 18: two save, one gets 409', async () => {
    for (const [already, saves] of [[19, 2], [18, 3]] as const) {
      await resetTables(personalTasks);
      await db.insert(personalTasks).values(Array.from({ length: already }, (_, i) => row(`tue${i}`, { dayOfWeek: 1 })));
      const replies = await Promise.all(Array.from({ length: saves }, (_, i) => ben.call('POST', BASE, fields({ dayOfWeek: 1, title: `Race ${i}` }))));
      expect(replies.map(r => r.status).sort(), `${saves} saves on ${already}`).toEqual([...Array(20 - already).fill(204), 409]);
      expect((await db.select().from(personalTasks).where(eq(personalTasks.dayOfWeek, 1))).length).toBe(20);
    }
  });
});

describe('Personal tasks — who may see and change them (AC-PTASK-8, 25, 26)', () => {
  it('shows Ben’s tasks, titles and times, to his manager Amy and her manager Pat', async () => {
    await db.insert(personalTasks).values(row('doctor', { title: 'Doctor 4 PM', startMinute: at(16) }));
    for (const [name, who] of [['amy', amy], ['pat', pat]] as const) {
      const r = await who.call('GET', BASE);
      expect(r.status, name).toBe(200);
      expect(r.body.tasks, name).toEqual([{ id: 'doctor', title: 'Doctor 4 PM', dayOfWeek: WED, startMinute: at(16), durationMinutes: 60 }]);
    }
  });

  it('refuses Ben’s tasks to his peer, his own report, another manager, an admin, a timetable planner and whole-school HR outside his line, and to logins with no staff record (AC-PLAN-65)', async () => {
    await db.insert(personalTasks).values(row('doctor', { title: 'Doctor 4 PM' }));
    const wrong: string[] = [];
    for (const [name, who] of [['cal (peer)', cal], ['ria (report)', ria], ['dan (another manager)', dan], ['ada (admin)', ada], ['root (admin, no record)', root], ['tom (planner)', tom], ['hana (whole-school HR)', hana], ['owen (no staff record)', owen]] as const) {
      const r = await who.call('GET', BASE);
      if (r.status !== 403 || JSON.stringify(r.body).includes('Doctor')) wrong.push(`${name}: ${r.status} ${JSON.stringify(r.body)}`);
    }
    expect(wrong).toEqual([]);
    // Ben can't read up the line either.
    expect((await ben.call('GET', '/api/teachers/t-amy/personal-tasks')).status).toBe(403);
  });

  it('lets nobody but Ben add, change or delete his tasks — not his manager, an admin, whole-school HR or a timetable planner', async () => {
    await db.insert(personalTasks).values(row('doctor', { title: 'Doctor 4 PM' }));
    const wrong: string[] = [];
    for (const [name, who] of [['amy (manager)', amy], ['pat (manager’s manager)', pat], ['ada (admin)', ada], ['root (admin, no record)', root], ['hana (whole-school HR)', hana], ['tom (planner)', tom], ['owen (no staff record)', owen]] as const) {
      for (const [method, path, body] of [
        ['POST', BASE, fields({ title: 'Added by someone else' })],
        ['PATCH', `${BASE}/doctor`, fields({ title: 'Changed by someone else' })],
        ['DELETE', `${BASE}/doctor`, undefined],
      ] as const) {
        const r = await who.call(method, path, body);
        if (r.status !== 403 || r.body.message !== 'Only the person themselves can change this.') wrong.push(`${name} ${method}: ${r.status} ${JSON.stringify(r.body)}`);
      }
    }
    expect(wrong).toEqual([]);
    expect(await db.select().from(personalTasks)).toEqual([expect.objectContaining({ id: 'doctor', title: 'Doctor 4 PM' })]);
  });

  it('refuses a login with no staff record its own personal tasks — there is no “own” to write to: “This staff member is no longer there.”', async () => {
    for (const who of [owen, root]) {
      for (const id of ['undefined', 'null']) {
        const r = await who.call('POST', `/api/teachers/${id}/personal-tasks`, fields());
        expect([r.status, r.body.message], id).toEqual([404, 'This staff member is no longer there.']);
      }
    }
    expect(await idsInDb()).toEqual([]);
  });

  it('moves who can see Ben’s tasks the moment his reporting line changes: from Amy to Dan, and Pat still above both', async () => {
    await db.insert(personalTasks).values(row('doctor', { title: 'Doctor 4 PM' }));
    await setBen({ reportsToTeacherId: 't-dan' });
    expect((await amy.call('GET', BASE)).status).toBe(403);
    const asDan = await dan.call('GET', BASE);
    expect([asDan.status, asDan.body.tasks?.[0]?.title]).toEqual([200, 'Doctor 4 PM']);
    expect((await pat.call('GET', BASE)).status).toBe(200);
    // Dan reads, but still can't write.
    expect((await dan.call('DELETE', `${BASE}/doctor`)).status).toBe(403);
    expect(await idsInDb()).toEqual(['doctor']);
  });

  it('tells the form whether anyone above them can see the tasks — someone at the top, or whose managers have all left, sees “only you” (AC-PTASK-25)', async () => {
    expect((await ben.call('GET', BASE)).body.managersCanSee).toBe(true);
    expect((await pat.call('GET', '/api/teachers/t-pat/personal-tasks')).body.managersCanSee).toBe(false); // nobody above Pat
    await db.update(teachers).set({ resignedAt: new Date('2020-06-30T04:00:00Z') }).where(eq(teachers.id, 't-pat'));
    try {
      expect((await dan.call('GET', '/api/teachers/t-dan/personal-tasks')).body.managersCanSee).toBe(false); // Dan's only manager has left
      expect((await ben.call('GET', BASE)).body.managersCanSee).toBe(true); // Amy is still here
      // A leaving day still ahead doesn't count as left.
      await db.update(teachers).set({ resignedAt: new Date('2099-06-30T04:00:00Z') }).where(eq(teachers.id, 't-pat'));
      expect((await dan.call('GET', '/api/teachers/t-dan/personal-tasks')).body.managersCanSee).toBe(true);
    } finally {
      await db.update(teachers).set({ resignedAt: null }).where(eq(teachers.id, 't-pat'));
    }
  });

  it('shows a leaver’s managers none of their tasks, even before the clean-up has run', async () => {
    await db.insert(personalTasks).values(row('doctor', { title: 'Doctor 4 PM' }));
    await setBen({ resignedAt: new Date('2020-06-30T04:00:00Z') });
    const r = await amy.call('GET', BASE);
    expect([r.status, r.body.tasks]).toEqual([200, []]);
    expect(await idsInDb()).toEqual(['doctor']); // still in the table until the clean-up
  });

  it('leaves the school timetable exactly as it was — for Ben, his manager, an admin, a timetable planner, HR, and the class’s timetable (AC-PTASK-8, 9)', async () => {
    const reads: [string, Caller, string][] = [
      ['ben', ben, `/api/teachers/${BEN}/timetable`], ['amy', amy, `/api/teachers/${BEN}/timetable`], ['root', root, `/api/teachers/${BEN}/timetable`],
      ['tom', tom, `/api/teachers/${BEN}/timetable`], ['hana', hana, `/api/teachers/${BEN}/timetable`], ['cal', cal, '/api/timetable/classes/pt-n1'],
    ];
    const read = () => Promise.all(reads.map(([, who, path]) => who.call('GET', path)));
    const before = await read();
    expect(before.map(r => r.status)).toEqual([200, 200, 200, 200, 200, 200]);
    expect(before[0].body.blocks).toHaveLength(1); // the Science lesson
    // A task clashing with Science (Wednesday 10:00–10:45) and one on its own.
    expect((await ben.call('POST', BASE, fields({ title: 'Private plan', startMinute: at(10), durationMinutes: 45 }))).status).toBe(204);
    expect((await ben.call('POST', BASE, fields({ title: 'Private other', dayOfWeek: 0 }))).status).toBe(204);
    const after = await read();
    after.forEach((r, i) => {
      expect(r.body, reads[i][0]).toEqual(before[i].body);
      expect(JSON.stringify(r.body), reads[i][0]).not.toContain('Private');
    });
  });
});

describe('Personal tasks — the hourly clean-up of leavers’ tasks (AC-PTASK-16)', () => {
  /** A Malaysia time on a day, as a UTC instant. */
  const myt = (day: string, time = '00:30') => new Date(`${day}T${time}:00+08:00`);

  it('keeps a task however long ago it was added', async () => {
    await db.insert(personalTasks).values(row('old', { createdAt: new Date('2020-01-01T00:00:00Z'), updatedAt: new Date('2020-01-01T00:00:00Z') }));
    expect(await purgePersonalTasks(myt('2099-01-01'))).toBe(0);
    expect(await idsInDb()).toEqual(['old']);
  });

  it('deletes all of a leaver’s tasks once their leaving day has passed in Malaysia time — not before — and any task whose staff record is gone', async () => {
    await db.insert(personalTasks).values([
      row('ben-mon', { dayOfWeek: 0 }), row('ben-wed'), row('cal-keep', { teacherId: 't-cal' }), row('nobody', { teacherId: 't-gone' }),
    ]);
    // Ben's last day is Friday 18 December (set ahead of time), 6 PM Malaysia time.
    await setBen({ resignedAt: myt('2026-12-18', '18:00') });
    expect(await purgePersonalTasks(myt('2026-12-14'))).toBe(1); // only the task with no staff record
    expect(await idsInDb()).toEqual(['ben-mon', 'ben-wed', 'cal-keep']);
    expect(await purgePersonalTasks(myt('2026-12-18', '23:59'))).toBe(0); // still his last day
    // 12:30 AM on the 19th in Malaysia is still the 18th in UTC: the Malaysia day counts.
    expect(await purgePersonalTasks(new Date('2026-12-18T16:30:00Z'))).toBe(2);
    expect(await idsInDb()).toEqual(['cal-keep']);
  });
});
