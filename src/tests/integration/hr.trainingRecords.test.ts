import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { authRoleModules, authRoleViews, authRoles, positions, systemSettings, teachers, trainingCompletions, users } from '../../db/schema.js';
import { REQUIRED_TRAINING_SETTING, recentSemesters, semesterOn } from '../../services/payIncentives.logic.js';
import { OUTSIDE_TEAM } from '../../services/performanceScope.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// External training, slice 2 — recording attendance, over real HTTP (external-training.md BR-TRN-11, 16, 17, 28, 29,
// AC-TRN-7, 19, 20; ADR 0095 §2, §5, §6). A recorder ticks or unticks each course Done for a person and a semester:
// `PUT /api/teachers/:teacherId/training/records` with `{ semester, courseIds, baseCourseIds }`: the course ids Done for that
// semester, and the ones the recorder's page showed as Done when they opened it — a save from a page someone has since
// changed is refused (409), so it can't undo a colleague's record unseen (code review 2027-01-01).
//   • Who: the `trainingRecorder()` gate (`trainingRecordRefusal`): admins, or the HR module with "Record staff training",
//     for the staff in their scope — the people below them in the reporting line, or everyone with Whole-school HR. It
//     never needs "See pay & salaries" (D3), and nobody records their own training, admins included.
//   • What: every course on the list for the person's current position, whether or not it counts toward the allowance.
//   • The Salary section's old ticks (`PUT /api/teachers/:teacherId/pay-incentives/training`) are gone: 409, out of date.
//
// Lee: a Team Lead (the HR module with "Record staff training", no pay, no Whole-school HR), teacher t-lee. Tina and Leah
// (who left last year) report to Lee; Olly reports to nobody. Rita: whole-school HR with "Record staff training", no pay.
// Nora: whole-school HR with "See pay & salaries" but without "Record staff training". Vic: "Record staff training" in a
// role without the HR module (Operation only). Ada: an admin.

vi.setConfig({ testTimeout: 30_000 });

const NOW = new Date('2026-01-01T00:00:00Z');
const RECORDS = (teacherId: string) => `/api/teachers/${teacherId}/training/records`;

/** First aid (every position, counts) and Phonics (teachers only, once a year, doesn't count); a cooks-only course. */
const TRAINING = {
  allowanceSen: 10000, minOptional: 0, courses: [
    { id: 'c-first-aid', name: 'First aid & CPR', mandatory: true, removed: false, frequency: 'SEMESTER', positionIds: 'ALL', countsToAllowance: true },
    { id: 'c-phonics', name: 'Phonics', mandatory: false, removed: false, frequency: 'YEAR', positionIds: ['P-TCH'], countsToAllowance: false },
    { id: 'c-food', name: 'Food handling', mandatory: true, removed: false, frequency: 'ONCE', positionIds: ['P-COOK'], countsToAllowance: true },
    { id: 'c-safeguard', name: 'Child protection', mandatory: false, removed: false, frequency: 'ONCE', positionIds: 'ALL', countsToAllowance: false },
  ],
};

let server: LiveServer;
let lee: Caller, tina: Caller, rita: Caller, nora: Caller, vic: Caller, ada: Caller;

beforeAll(async () => {
  await resetTables(users, teachers, positions, authRoleViews, authRoleModules, authRoles);
  await db.insert(positions).values([
    { positionId: 'P-TCH', departmentId: 'ACADEMIC', name: 'Teacher', titleWeight: 1, basicSalary: 2500, sortOrder: 1, createdAt: NOW, updatedAt: NOW },
    { positionId: 'P-COOK', departmentId: 'OPS', name: 'Cook', titleWeight: 1, basicSalary: 1800, sortOrder: 2, createdAt: NOW, updatedAt: NOW },
  ] as never);
  await db.insert(authRoles).values(['team-lead', 'hr-record', 'hr-pay', 'record-no-hr'].map(id => ({ id: `role-${id}`, name: id, createdAt: NOW, updatedAt: NOW })) as never);
  await db.insert(authRoleModules).values([
    { id: 'arm-1', authRoleId: 'role-team-lead', module: 'HR', createdAt: NOW },
    { id: 'arm-2', authRoleId: 'role-hr-pay', module: 'HR', createdAt: NOW },
    { id: 'arm-3', authRoleId: 'role-hr-record', module: 'HR', createdAt: NOW },
    { id: 'arm-4', authRoleId: 'role-record-no-hr', module: 'OPERATION', createdAt: NOW },
  ] as never);
  await db.insert(authRoleViews).values([
    { id: 'arv-1', authRoleId: 'role-team-lead', view: 'HR_TRAINING_RECORD', createdAt: NOW },
    { id: 'arv-2', authRoleId: 'role-hr-pay', view: 'HR_SEE_ALL_STAFF', createdAt: NOW },
    { id: 'arv-3', authRoleId: 'role-hr-pay', view: 'HR_SEE_PAY', createdAt: NOW },
    { id: 'arv-4', authRoleId: 'role-hr-record', view: 'HR_SEE_ALL_STAFF', createdAt: NOW },
    { id: 'arv-5', authRoleId: 'role-hr-record', view: 'HR_TRAINING_RECORD', createdAt: NOW },
    { id: 'arv-6', authRoleId: 'role-record-no-hr', view: 'HR_SEE_ALL_STAFF', createdAt: NOW },
    { id: 'arv-7', authRoleId: 'role-record-no-hr', view: 'HR_TRAINING_RECORD', createdAt: NOW },
  ] as never);
  const teacher = (id: string, name: string, reportsToTeacherId: string | null) =>
    ({ id, name, color: '#7c3aed', branchIds: ['br-1'], positionId: 'P-TCH', level: 1, isActive: true, reportsToTeacherId, createdAt: NOW, updatedAt: NOW });
  await db.insert(teachers).values([
    teacher('t-lee', 'Lee Lim', null), teacher('t-tina', 'Tina Tan', 't-lee'), teacher('t-olly', 'Olly Ong', null),
    { ...teacher('t-leah', 'Leah Lau', 't-lee'), isActive: false, resignedAt: new Date(Date.now() - 365 * 24 * 3600 * 1000) },
  ] as never);
  await db.insert(users).values([
    await activeUser({ id: 'u-lee', email: 'lee@kindertech.test', name: 'Lee Lim', role: 'USER', teacherId: 't-lee', authRoleId: 'role-team-lead' }),
    await activeUser({ id: 'u-tina', email: 'tina@kindertech.test', name: 'Tina Tan', role: 'USER', teacherId: 't-tina' }),
    await activeUser({ id: 'u-rita', email: 'rita@kindertech.test', name: 'Rita Rao', role: 'USER', authRoleId: 'role-hr-record' }),
    await activeUser({ id: 'u-nora', email: 'nora@kindertech.test', name: 'Nora Noh', role: 'USER', authRoleId: 'role-hr-pay' }),
    await activeUser({ id: 'u-vic', email: 'vic@kindertech.test', name: 'Vic Voon', role: 'USER', authRoleId: 'role-record-no-hr' }),
    await activeUser({ id: 'u-ada', email: 'ada@kindertech.test', name: 'Ada Admin', role: 'ADMIN' }),
  ] as never);
  server = await startLiveServer();
  [lee, tina, rita, nora, vic, ada] = await Promise.all(['lee', 'tina', 'rita', 'nora', 'vic', 'ada'].map(n => signIn(server.base, `${n}@kindertech.test`, PASSWORD)));
}, 120_000);

const clearList = () => db.delete(systemSettings).where(eq(systemSettings.key, REQUIRED_TRAINING_SETTING));
beforeEach(async () => {
  await resetTables(trainingCompletions);
  await clearList();
  await db.insert(systemSettings).values({ id: 'ss-training', key: REQUIRED_TRAINING_SETTING, value: TRAINING, updatedAt: NOW });
});
afterAll(async () => {
  await resetTables(trainingCompletions);
  await clearList();
  await server?.close();
  await pool.end();
});

/** Every Done record, as "person course semester by whom (how)". */
const records = async () => (await db.select().from(trainingCompletions))
  .map(r => `${r.teacherId} ${r.courseId} ${r.semester} by ${r.recordedBy} (${r.source})`).sort();
const statusBody = (r: { status: number; body: unknown }) => ({ status: r.status, body: r.body });
/** A Done record written straight to the table, as a tick or an approved proof would leave it. */
const done = (teacherId: string, courseId: string, semester: string, by = 'u-ada', source: 'TICK' | 'PROOF' = 'TICK', attendedOn: string | null = null) =>
  db.insert(trainingCompletions).values({ teacherId, courseId, semester, recordedBy: by, recordedAt: NOW, source, proofId: source === 'PROOF' ? 'proof-1' : null, attendedOn });
/** The list, stored with a course removed from it (Old workshop) — the courses before it as they are. */
const listWithRemoved = () => db.update(systemSettings).set({
  value: { ...TRAINING, courses: [...TRAINING.courses, { id: 'c-old', name: 'Old workshop', mandatory: true, removed: true, frequency: 'SEMESTER', positionIds: 'ALL', countsToAllowance: true }] },
}).where(eq(systemSettings.key, REQUIRED_TRAINING_SETTING));
/** A Done course as the read shows it. */
const shown = (source: 'TICK' | 'PROOF', semester: string, recordedByName: string, over: { attendedOn?: string; tooOld?: boolean } = {}) =>
  ({ source, semester, recordedAt: NOW.toISOString(), recordedByName, attendedOn: over.attendedOn ?? null, tooOld: over.tooOld ?? false });
/** Last year's two halves and the second half of the year before, all within the 5 semesters that can be recorded. */
const pastSemesters = () => {
  const year = Number(semesterOn().slice(0, 4));
  return { lastS1: `${year - 1}-S1`, lastS2: `${year - 1}-S2`, beforeS2: `${year - 2}-S2` };
};
const PAY_WORDS = /allowanceSen|minOptional|countsToAllowance/;
/** What a page opened now shows as Done for that semester (read as an admin; [] when it can't be read). */
const baseOf = async (teacherId: string, semester: string): Promise<string[]> => {
  const r = await ada.call('GET', `${RECORDS(teacherId)}?semester=${semester}`);
  return r.status === 200 ? r.body.doneCourseIds : [];
};
/** A save from a page showing the record as it is now. */
const save = async (caller: Caller, teacherId: string, body: { semester: string; courseIds: string[] }) =>
  caller.call('PUT', RECORDS(teacherId), { ...body, baseCourseIds: await baseOf(teacherId, body.semester) });
// The code lets the screen tell this refusal from the other 409s (the list changed, a record too old), as CORE_VALUES_CHANGED does.
const STALE = { status: 409, body: { message: 'This record was changed since you opened it. Reload it and try again.', code: 'RECORD_CHANGED' } };

describe('External training — recording attendance (BR-TRN-11, 17)', () => {
  it('lets a Team Lead with “Record staff training” and no pay tick training for someone in their team — every course for their position, one that doesn’t count toward the allowance included — and sends them no pay', async () => {
    const semester = semesterOn();
    const res = await save(lee, 't-tina', { semester, courseIds: ['c-first-aid', 'c-phonics'] });
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(/allowanceSen|minOptional|countsToAllowance/);
    expect(await records()).toEqual([
      `t-tina c-first-aid ${semester} by u-lee (TICK)`,
      `t-tina c-phonics ${semester} by u-lee (TICK)`,
    ]);
  });

  it('refuses, with the reason, a Team Lead ticking for someone outside their team or their own training, HR without “Record staff training”, and a staff member ticking their own — and records nothing', async () => {
    const body = { semester: semesterOn(), courseIds: ['c-first-aid'] };
    const refused: [string, Caller, string, { status: number; body: { message: string } }][] = [
      ['a Team Lead, someone outside their team', lee, 't-olly', { status: 403, body: { message: OUTSIDE_TEAM } }],
      ['a Team Lead, their own training', lee, 't-lee', { status: 403, body: { message: 'You can’t change your own training or tier.' } }],
      ['HR with pay but without the function', nora, 't-tina', { status: 403, body: { message: 'Recording staff training isn’t part of your access.' } }],
      ['the staff member, their own training', tina, 't-tina', { status: 403, body: { message: 'You can’t change your own training or tier.' } }],
    ];
    for (const [who, caller, teacherId, expected] of refused) expect(statusBody(await save(caller, teacherId, body)), who).toEqual(expected);
    expect(await records()).toEqual([]);
  });

  it('answers the Salary section’s old training ticks “out of date” (409), even for an admin, and records nothing — ticking moved to the Training section', async () => {
    const res = await ada.call('PUT', '/api/teachers/t-tina/pay-incentives/training', { semester: semesterOn(), courseIds: ['c-first-aid'] });
    expect(statusBody(res)).toEqual({ status: 409, body: { message: 'This page is out of date. Reload it and try again.' } });
    expect(await records()).toEqual([]);
  });

  it('lets whole-school HR with “Record staff training” and no pay tick training for anyone, someone in no one’s team included', async () => {
    const semester = semesterOn();
    expect((await save(rita, 't-olly', { semester, courseIds: ['c-first-aid'] })).status).toBe(200);
    expect(await records()).toEqual([`t-olly c-first-aid ${semester} by u-rita (TICK)`]);
  });

  it('refuses “Record staff training” held in a role without the HR module, with the reason — and records nothing', async () => {
    expect(statusBody(await save(vic, 't-tina', { semester: semesterOn(), courseIds: ['c-first-aid'] })))
      .toEqual({ status: 403, body: { message: 'Recording staff training isn’t part of your access.' } });
    expect(await records()).toEqual([]);
  });

  it('records only the courses for the person’s current position — another position’s course is refused (409) until they move to it, and then theirs are the new position’s', async () => {
    const semester = semesterOn();
    const LIST_CHANGED = { status: 409, body: { message: 'The course list has changed. Reload the page and try again.' } };
    expect(statusBody(await save(lee, 't-tina', { semester, courseIds: ['c-food'] }))).toEqual(LIST_CHANGED);
    await db.update(teachers).set({ positionId: 'P-COOK' }).where(eq(teachers.id, 't-tina'));
    try {
      expect((await save(lee, 't-tina', { semester, courseIds: ['c-food'] })).status).toBe(200);
      expect(statusBody(await save(lee, 't-tina', { semester, courseIds: ['c-food', 'c-phonics'] }))).toEqual(LIST_CHANGED);
    } finally {
      await db.update(teachers).set({ positionId: 'P-TCH' }).where(eq(teachers.id, 't-tina'));
    }
    expect(await records()).toEqual([`t-tina c-food ${semester} by u-lee (TICK)`]);
  });

  it('saves only what changed: a record left ticked keeps who made it and how, an untick of a once-a-year course removes that year’s record only, and of a once-only course every record up to that semester', async () => {
    const now = semesterOn();
    const { lastS1, lastS2, beforeS2 } = pastSemesters();
    await done('t-tina', 'c-first-aid', lastS2, 'u-ada', 'PROOF');
    await done('t-tina', 'c-phonics', lastS1);
    await done('t-tina', 'c-phonics', beforeS2);
    await done('t-tina', 'c-safeguard', beforeS2);
    await done('t-tina', 'c-safeguard', now);
    // For the second half of last year: First aid stays ticked; Phonics (once a year) and Child protection (once only) are unticked.
    expect((await save(lee, 't-tina', { semester: lastS2, courseIds: ['c-first-aid'] })).status).toBe(200);
    expect(await records()).toEqual([
      `t-tina c-first-aid ${lastS2} by u-ada (PROOF)`,
      `t-tina c-phonics ${beforeS2} by u-ada (TICK)`,
      `t-tina c-safeguard ${now} by u-ada (TICK)`,
    ].sort());
  });

  it('refuses to untick a record older than the 5 semesters that can be recorded (409, with why) — and keeps it', async () => {
    const tooOld = recentSemesters(semesterOn(), 6)[6];
    await done('t-tina', 'c-safeguard', tooOld);
    expect(statusBody(await save(lee, 't-tina', { semester: semesterOn(), courseIds: [] })))
      .toEqual({ status: 409, body: { message: 'Training can only be recorded for this semester and the 5 before it.' } });
    expect(await records()).toEqual([`t-tina c-safeguard ${tooOld} by u-ada (TICK)`]);
  });

  it('still lets a recorder tick training for someone after their last working day', async () => {
    const semester = semesterOn();
    expect((await save(lee, 't-leah', { semester, courseIds: ['c-first-aid'] })).status).toBe(200);
    expect(await records()).toEqual([`t-leah c-first-aid ${semester} by u-lee (TICK)`]);
  });

  it('lets the person, a recorder for them and an admin read their training record — anyone else is refused — and sends the allowance only to an admin, never to a recorder without pay', async () => {
    const path = `${RECORDS('t-tina')}?semester=${semesterOn()}`;
    for (const [who, caller] of [['the person', tina], ['their Team Lead', lee], ['whole-school recorder', rita], ['admin', ada]] as const) {
      expect((await caller.call('GET', path)).status, who).toBe(200);
    }
    expect(statusBody(await nora.call('GET', path))).toEqual({ status: 403, body: { message: 'Recording staff training isn’t part of your access.' } });
    expect(statusBody(await lee.call('GET', `${RECORDS('t-olly')}?semester=${semesterOn()}`))).toEqual({ status: 403, body: { message: OUTSIDE_TEAM } });
    for (const [who, caller] of [['their Team Lead', lee], ['whole-school recorder', rita]] as const) {
      expect(JSON.stringify((await caller.call('GET', path)).body), who).not.toMatch(PAY_WORDS);
    }
    expect((await ada.call('GET', path)).body).toMatchObject({ allowanceSen: 10000 });
  });
});

// The Training section's read, in full (ADR 0095 §2; the designer's spec §2): for each course Done for the semester, how
// it was recorded — a tick or an approved proof, in which semester, when, by whom (their name), the date attended for a
// proof, and whether it is too old to change here (outside this semester and the 5 before it). After the listed courses,
// the ones removed from the list or no longer for their position that still have a record making them Done for that
// semester, marked removed. The allowance parts only with pay. A save answers with the same record.
describe('External training — what a person’s training record shows (ADR 0095 §2)', () => {
  it('shows, for each course Done, how it was recorded — a tick or an approved proof, in which semester, when, by whom, the date attended, and whether it is too old to change here', async () => {
    const now = semesterOn();
    const tooOld = recentSemesters(now, 6)[6];
    await done('t-tina', 'c-first-aid', now, 'u-lee');
    await done('t-tina', 'c-phonics', now, 'u-ada', 'PROOF', '2026-02-12');
    await done('t-tina', 'c-safeguard', tooOld, 'u-ada');
    const res = await lee.call('GET', `${RECORDS('t-tina')}?semester=${now}`);
    expect(statusBody(res)).toEqual({
      status: 200,
      body: {
        firstName: 'Tina',
        semester: now,
        semesters: recentSemesters(now),
        courses: [
          { id: 'c-first-aid', name: 'First aid & CPR', mandatory: true, frequency: 'SEMESTER', removed: false, done: shown('TICK', now, 'Lee Lim'), proof: null },
          { id: 'c-phonics', name: 'Phonics', mandatory: false, frequency: 'YEAR', removed: false, done: shown('PROOF', now, 'Ada Admin', { attendedOn: '2026-02-12' }), proof: null },
          { id: 'c-safeguard', name: 'Child protection', mandatory: false, frequency: 'ONCE', removed: false, done: shown('TICK', tooOld, 'Ada Admin', { tooOld: true }), proof: null },
        ],
        doneCourseIds: ['c-first-aid', 'c-phonics', 'c-safeguard'],
        // Proofs waiting for a decision (slice 3): none here.
        waiting: [],
      },
    });
  });

  it('shows a course not done as not done, with no record', async () => {
    const res = await lee.call('GET', `${RECORDS('t-tina')}?semester=${semesterOn()}`);
    expect(res.status).toBe(200);
    expect(res.body.courses.map((c: { id: string; done: unknown }) => [c.id, c.done])).toEqual([['c-first-aid', null], ['c-phonics', null], ['c-safeguard', null]]);
    expect(res.body.doneCourseIds).toEqual([]);
  });

  it('adds, after the listed courses, a course removed from the list and one no longer for their position that are Done that semester — marked removed — and leaves out ones that aren’t', async () => {
    const now = semesterOn();
    const { lastS2 } = pastSemesters();
    await listWithRemoved();
    await done('t-tina', 'c-old', now, 'u-lee');
    await done('t-tina', 'c-food', now, 'u-lee');
    // Done in another semester only: not shown for this one.
    await done('t-olly', 'c-old', lastS2, 'u-lee');
    const tina = await lee.call('GET', `${RECORDS('t-tina')}?semester=${now}`);
    expect(tina.body.courses.map((c: { id: string; removed: boolean; done: { recordedByName: string } | null }) => [c.id, c.removed, c.done?.recordedByName ?? null])).toEqual([
      ['c-first-aid', false, null], ['c-phonics', false, null], ['c-safeguard', false, null],
      ['c-food', true, 'Lee Lim'], ['c-old', true, 'Lee Lim'],
    ]);
    expect(tina.body.doneCourseIds).toEqual(['c-food', 'c-old']);
    const olly = await rita.call('GET', `${RECORDS('t-olly')}?semester=${now}`);
    expect(olly.body.courses.map((c: { id: string }) => c.id)).toEqual(['c-first-aid', 'c-phonics', 'c-safeguard']);
  });

  it('sends the allowance, the minimum and each course’s allowance tick to an admin — and none of them to a recorder without pay', async () => {
    const path = `${RECORDS('t-tina')}?semester=${semesterOn()}`;
    const admin = (await ada.call('GET', path)).body;
    expect({ allowanceSen: admin.allowanceSen, minOptional: admin.minOptional }).toEqual({ allowanceSen: 10000, minOptional: 0 });
    expect(admin.courses.map((c: { id: string; countsToAllowance: boolean }) => [c.id, c.countsToAllowance])).toEqual([['c-first-aid', true], ['c-phonics', false], ['c-safeguard', false]]);
    const lead = (await lee.call('GET', path)).body;
    expect(Object.keys(lead).sort()).toEqual(['courses', 'doneCourseIds', 'firstName', 'semester', 'semesters', 'waiting']);
    expect(lead.courses.every((c: object) => !('countsToAllowance' in c))).toBe(true);
  });

  it('answers a save with the person’s record for that semester — the same as reading it', async () => {
    const semester = semesterOn();
    const saved = await save(lee, 't-tina', { semester, courseIds: ['c-first-aid'] });
    expect(saved.status).toBe(200);
    const read = await lee.call('GET', `${RECORDS('t-tina')}?semester=${semester}`);
    expect(saved.body).toEqual(read.body);
    expect(read.body.courses[0]).toMatchObject({ id: 'c-first-aid', done: { source: 'TICK', semester, recordedByName: 'Lee Lim', tooOld: false } });
  });
});

// Two recorders on one record (code review 2027-01-01, finding 2): each save says what the recorder's page showed as Done
// for the semester (`baseCourseIds`). If the stored record no longer matches, the save is refused and nothing changes —
// otherwise a page opened before a colleague's tick would quietly untick it. A save that doesn't say is refused too.
describe('External training — saving from a page someone else has changed since', () => {
  it('refuses a save from a page opened before a colleague recorded another course (409, “Reload it”), keeps the colleague’s record — and saves once reloaded', async () => {
    const semester = semesterOn();
    const leesPage = (await lee.call('GET', `${RECORDS('t-tina')}?semester=${semester}`)).body.doneCourseIds;
    expect(leesPage).toEqual([]);
    expect((await save(rita, 't-tina', { semester, courseIds: ['c-phonics'] })).status).toBe(200);
    expect(statusBody(await lee.call('PUT', RECORDS('t-tina'), { semester, courseIds: ['c-first-aid'], baseCourseIds: leesPage }))).toEqual(STALE);
    expect(await records()).toEqual([`t-tina c-phonics ${semester} by u-rita (TICK)`]);
    const reloaded = (await lee.call('GET', `${RECORDS('t-tina')}?semester=${semester}`)).body.doneCourseIds;
    expect((await lee.call('PUT', RECORDS('t-tina'), { semester, courseIds: ['c-first-aid', 'c-phonics'], baseCourseIds: reloaded })).status).toBe(200);
    expect(await records()).toEqual([`t-tina c-first-aid ${semester} by u-lee (TICK)`, `t-tina c-phonics ${semester} by u-rita (TICK)`]);
  });

  it('refuses a save that doesn’t say what the page showed (400) — and records nothing', async () => {
    const res = await lee.call('PUT', RECORDS('t-tina'), { semester: semesterOn(), courseIds: ['c-first-aid'] });
    expect(res.status).toBe(400);
    expect(await records()).toEqual([]);
  });
});

// Finding 3: a once-only course can have several records making it Done for a semester. If any of them is too old to
// change here, unticking it would remove that one too — so the course reads too old to change.
describe('External training — a course Done by an old record and a recent one', () => {
  it('reads a once-only course too old to change when one of its records is outside this semester and the 5 before it, even with a recent one too', async () => {
    const now = semesterOn();
    await done('t-tina', 'c-safeguard', recentSemesters(now, 6)[6]);
    await done('t-tina', 'c-safeguard', now);
    const res = await lee.call('GET', `${RECORDS('t-tina')}?semester=${now}`);
    expect(res.status).toBe(200);
    expect(res.body.courses.find((c: { id: string }) => c.id === 'c-safeguard').done).toMatchObject({ tooOld: true });
  });
});
