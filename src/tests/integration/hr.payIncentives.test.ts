import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  allowanceTypes, authRoleModules, authRoleViews, authRoles, sensitiveAccessLogs, systemSettings, teacherAllowances, teacherQualificationTiers, teachers,
  trainingCompletions, users,
} from '../../db/schema.js';
import { resetAccessDedupe } from '../../services/accessLog.service.js';
import {
  QUALIFICATION_TIERS_SETTING, REQUIRED_TRAINING_SETTING, recentSemesters, semesterOn,
} from '../../services/payIncentives.logic.js';
import { resetTables } from './testDb.js';
import { anonymous, signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Pay incentives over real HTTP (1.268.0): the required training behind the per-semester allowance and the qualification
// incentive tiers, set in Settings → Compensation & Benefits → Training & qualification by HR with "See pay & salaries"
// (and admins). A person's record — the semester's courses done and their tier — is read by them (the Earn more cards) or
// by HR with pay for someone in their team, and changed only by HR with pay for someone in their team. Nobody changes
// their own, admins included. A removed course keeps its completions; a rename keeps the course's id; a tier someone has
// can't be removed; a course or tier that changed since the page opened is refused (409), never dropped.
//
// Hana: whole-school HR with pay (her own record t-hana). Nora: whole-school HR without pay. Lena: HR with pay for her
// team only (Ann reports to her). Fiona: Finance. Sam: Bob's supervisor, no HR. Ada: an admin with her own staff record.
//
// Since external training (ADR 0095) the course list has one save, PUT /api/training/courses, behind its own gate
// (trainingListAccess: the HR module with "Manage the training list" or pay, or an admin); its part-by-part checks are in
// hr.externalTrainingList. The old PUT /api/pay-incentives/settings/training answers 409 to a page left open.
//
// A tier sets the person's Qualification Allowance (user, 2026-12-24: "Tier sets the allowance"): the allowance type of
// that name, written to the tier's amount; None takes it away only from someone who had a tier.

const NOW = new Date('2020-01-01T00:00:00Z');
const CURRENT = semesterOn();
const [, LAST, , , , FIVE_BACK] = recentSemesters(CURRENT);
const SIX_BACK = recentSemesters(CURRENT, 6)[6];
const NEXT = (() => { const [y, s] = CURRENT.split('-S'); return s === '1' ? `${y}-S2` : `${Number(y) + 1}-S1`; })();

const NO_PAY = { status: 403, body: { message: 'Pay isn’t part of your access.' } };
const OUTSIDE = { status: 403, body: { message: 'That’s only for staff in your team.' } };
const NOT_HR = { status: 403, body: { message: 'Forbidden: not your record' } };
const OWN = { status: 403, body: { message: 'You can’t change your own training or tier.' } };
const NO_LIST = { status: 403, body: { message: 'The training list isn’t part of your access.' } };

// Many calls per test on a busy machine: room for them, so a slow test never runs on into the next one's data.
vi.setConfig({ testTimeout: 30_000 });

let server: LiveServer;
let hana: Caller, nora: Caller, lena: Caller, fiona: Caller, sam: Caller, ada: Caller, ann: Caller, bob: Caller;

const person = (id: string, name: string, over: Record<string, unknown> = {}) =>
  ({ id, name, color: '#7c3aed', branchIds: ['br-1'] as never, isActive: true, createdAt: NOW, updatedAt: NOW, ...over });

beforeAll(async () => {
  await resetTables(users, teachers, authRoleViews, authRoleModules, authRoles);
  await db.insert(authRoles).values(['hr-pay', 'hr-nopay', 'hr-team-pay', 'finance'].map(id => ({ id: `role-${id}`, name: id, createdAt: NOW, updatedAt: NOW })) as never);
  await db.insert(authRoleModules).values([
    { id: 'arm-1', authRoleId: 'role-hr-pay', module: 'HR', createdAt: NOW }, { id: 'arm-2', authRoleId: 'role-hr-nopay', module: 'HR', createdAt: NOW },
    { id: 'arm-3', authRoleId: 'role-hr-team-pay', module: 'HR', createdAt: NOW }, { id: 'arm-4', authRoleId: 'role-finance', module: 'FINANCE', createdAt: NOW },
  ] as never);
  await db.insert(authRoleViews).values([
    { id: 'arv-1', authRoleId: 'role-hr-pay', view: 'HR_SEE_ALL_STAFF', createdAt: NOW }, { id: 'arv-2', authRoleId: 'role-hr-pay', view: 'HR_SEE_PAY', createdAt: NOW },
    { id: 'arv-3', authRoleId: 'role-hr-nopay', view: 'HR_SEE_ALL_STAFF', createdAt: NOW }, { id: 'arv-4', authRoleId: 'role-hr-team-pay', view: 'HR_SEE_PAY', createdAt: NOW },
    // HR with pay holds “Manage the training list” too, as the release-day grant gives it (external-training.md BR-TRN-12).
    { id: 'arv-5', authRoleId: 'role-hr-pay', view: 'HR_TRAINING_LIST_MANAGE', createdAt: NOW }, { id: 'arv-6', authRoleId: 'role-hr-team-pay', view: 'HR_TRAINING_LIST_MANAGE', createdAt: NOW },
    // … and “Record staff training”, which ticks training now (external training slice 2, ADR 0095 §5).
    { id: 'arv-7', authRoleId: 'role-hr-pay', view: 'HR_TRAINING_RECORD', createdAt: NOW }, { id: 'arv-8', authRoleId: 'role-hr-team-pay', view: 'HR_TRAINING_RECORD', createdAt: NOW },
  ] as never);
  await db.insert(teachers).values([
    person('t-hana', 'Hana Hassan'), person('t-lena', 'Lena Lim'), person('t-ann', 'Ann Tan', { reportsToTeacherId: 't-lena' }),
    person('t-sam', 'Sam Lee'), person('t-bob', 'Bob Ong', { reportsToTeacherId: 't-sam' }), person('t-ada', 'Ada Admin'),
  ] as never);
  const u = (id: string, email: string, name: string, over: Record<string, unknown>) => activeUser({ id, email, name, role: 'USER', ...over });
  await db.insert(users).values([
    await u('u-hana', 'hana@kindertech.test', 'Hana Hassan', { teacherId: 't-hana', authRoleId: 'role-hr-pay' }),
    await u('u-nora', 'nora@kindertech.test', 'Nora Noh', { authRoleId: 'role-hr-nopay' }),
    await u('u-lena', 'lena@kindertech.test', 'Lena Lim', { teacherId: 't-lena', authRoleId: 'role-hr-team-pay' }),
    await u('u-fiona', 'fiona@kindertech.test', 'Fiona Fong', { authRoleId: 'role-finance' }),
    await u('u-sam', 'sam@kindertech.test', 'Sam Lee', { teacherId: 't-sam' }),
    await u('u-ada', 'ada@kindertech.test', 'Ada Admin', { teacherId: 't-ada', role: 'ADMIN' }),
    await u('u-ann', 'ann@kindertech.test', 'Ann Tan', { teacherId: 't-ann' }),
    await u('u-bob', 'bob@kindertech.test', 'Bob Ong', { teacherId: 't-bob' }),
  ] as never);
  server = await startLiveServer();
  [hana, nora, lena, fiona, sam, ada, ann, bob] = await Promise.all(['hana', 'nora', 'lena', 'fiona', 'sam', 'ada', 'ann', 'bob'].map(n => signIn(server.base, `${n}@kindertech.test`, PASSWORD)));
}, 120_000);

const clearSettings = () => db.delete(systemSettings).where(inArray(systemSettings.key, [REQUIRED_TRAINING_SETTING, QUALIFICATION_TIERS_SETTING]));
beforeEach(async () => {
  resetAccessDedupe();
  await resetTables(trainingCompletions, teacherQualificationTiers, sensitiveAccessLogs, teacherAllowances, allowanceTypes);
  await clearSettings();
  await db.insert(allowanceTypes).values([
    { id: 'at-qual', name: 'Qualification Allowance', createdAt: NOW },
    { id: 'at-meal', name: 'Meal Allowance', createdAt: NOW },
  ]);
});
afterAll(async () => {
  await clearSettings();
  await server?.close();
  await pool.end();
});

type CourseIn = { id?: string; name: string; mandatory: boolean; frequency?: 'SEMESTER' | 'YEAR' | 'ONCE'; positionIds?: 'ALL' | string[]; countsToAllowance?: boolean };
/**
 * Saves the course list through its one save (external training, ADR 0095 §1). Each course goes as Once a semester, All
 * positions and counting toward the allowance unless said otherwise: how every course before external training reads.
 */
const putTraining = (who: Caller, body: { allowanceSen?: unknown; minOptional?: unknown; courses: CourseIn[] }) =>
  who.call('PUT', '/api/training/courses', { ...body, courses: body.courses.map(c => ({ frequency: 'SEMESTER', positionIds: 'ALL', countsToAllowance: true, ...c })) });
const readList = (who: Caller) => who.call('GET', '/api/training/courses');
/** The list as read, without the positions to pick from (Position rows aren't this file's). */
const listOf = (r: { body: { allowanceSen?: number; minOptional?: number; courses: unknown[] } }) =>
  ({ allowanceSen: r.body.allowanceSen, minOptional: r.body.minOptional, courses: r.body.courses });
const putTiers = (who: Caller, tiers: { id?: string; name: string; condition?: string; amountSen: number }[]) =>
  who.call('PUT', '/api/pay-incentives/settings/tiers', { tiers });
const readPerson = (who: Caller, teacherId: string, semester?: string) =>
  who.call('GET', `/api/teachers/${teacherId}/pay-incentives${semester ? `?semester=${semester}` : ''}`);
/** Ticks a person's training for a semester: the staff record's Training section (ADR 0095 §6; who may: hr.trainingRecords),
 *  from a page showing the record as it is now — the save says so in `baseCourseIds` (stale saves: hr.trainingRecords). */
const record = async (who: Caller, teacherId: string, semester: string, courseIds: string[]) => {
  const path = `/api/teachers/${teacherId}/training/records`;
  const read = await who.call('GET', `${path}?semester=${semester}`);
  return who.call('PUT', path, { semester, courseIds, baseCourseIds: read.status === 200 ? read.body.doneCourseIds : [] });
};
const giveTier = (who: Caller, teacherId: string, tierId: string | null) => who.call('PUT', `/api/teachers/${teacherId}/pay-incentives/tier`, { tierId });

/** First aid (mandatory), Phonics and Montessori (optional), at least 1 optional, RM 200 a semester — saved by Hana. */
async function setUpTraining() {
  const res = await putTraining(hana, {
    allowanceSen: 20000, minOptional: 1,
    courses: [{ name: 'First aid', mandatory: true }, { name: 'Phonics', mandatory: false }, { name: 'Montessori', mandatory: false }],
  });
  expect(res.status).toBe(200);
  const [firstAid, phonics, montessori] = res.body.courses as { id: string }[];
  return { firstAid: firstAid.id, phonics: phonics.id, montessori: montessori.id };
}
/** Diploma (RM 100) and Degree (RM 300) — saved by Hana. */
async function setUpTiers() {
  const res = await putTiers(hana, [{ name: 'Diploma', condition: 'CGPA > 3', amountSen: 10000 }, { name: 'Degree', amountSen: 30000 }]);
  expect(res.status).toBe(200);
  const [diploma, degree] = res.body.tiers as { id: string }[];
  return { diploma: diploma.id, degree: degree.id };
}
const completions = async () => (await db.select().from(trainingCompletions))
  .map(r => `${r.teacherId} ${r.courseId} ${r.semester} by ${r.recordedBy}`).sort();
const heldTiers = async () => (await db.select().from(teacherQualificationTiers)).map(r => `${r.teacherId} ${r.tierId} by ${r.updatedBy}`).sort();
const statusBody = (r: { status: number; body: unknown }) => ({ status: r.status, body: r.body });

describe('Pay incentives — the settings (Training & qualification)', () => {
  it('starts with no qualification tiers and nobody holding one — and the training list is no longer part of this reply', async () => {
    expect(statusBody(await hana.call('GET', '/api/pay-incentives/settings')))
      .toEqual({ status: 200, body: { tiers: [], holders: {} } });
  });

  it('lets only HR with “See pay & salaries” and admins read or change the settings — HR without pay, Finance and staff are refused, and nothing is saved', async () => {
    const training = { allowanceSen: 20000, minOptional: 0, courses: [{ name: 'First aid', mandatory: true }] };
    const tiers = [{ name: 'Diploma', amountSen: 10000 }];
    for (const who of [hana, lena, ada]) expect((await who.call('GET', '/api/pay-incentives/settings')).status).toBe(200);
    for (const who of [nora, fiona, sam, ann]) {
      expect(statusBody(await who.call('GET', '/api/pay-incentives/settings'))).toEqual(NO_PAY);
      // The course list's own gate (external training): neither the list function nor pay.
      expect(statusBody(await readList(who))).toEqual(NO_LIST);
      expect(statusBody(await putTraining(who, training))).toEqual(NO_LIST);
      expect(statusBody(await putTiers(who, tiers))).toEqual(NO_PAY);
    }
    expect((await anonymous(server.base).call('GET', '/api/pay-incentives/settings')).status).toBe(401);
    expect((await db.select().from(systemSettings).where(inArray(systemSettings.key, [REQUIRED_TRAINING_SETTING, QUALIFICATION_TIERS_SETTING]))).length).toBe(0);
    // An admin and HR with pay for her team only may.
    expect((await putTraining(ada, training)).status).toBe(200);
    expect((await putTraining(lena, training)).status).toBe(200);
    expect((await putTiers(lena, tiers)).status).toBe(200);
  });

  it('saves the courses in HR’s order with their mandatory flags, trims the names and gives each an id', async () => {
    const res = await putTraining(hana, {
      allowanceSen: 20000, minOptional: 1,
      courses: [{ name: '  First aid ', mandatory: true }, { name: 'Phonics', mandatory: false }, { name: 'Montessori', mandatory: false }],
    });
    expect(res.status).toBe(200);
    const courses = res.body.courses as { id: string; name: string; mandatory: boolean; frequency: string; positionIds: unknown; countsToAllowance: boolean }[];
    expect(courses.map(c => [c.name, c.mandatory, c.frequency, c.positionIds, c.countsToAllowance])).toEqual([
      ['First aid', true, 'SEMESTER', 'ALL', true], ['Phonics', false, 'SEMESTER', 'ALL', true], ['Montessori', false, 'SEMESTER', 'ALL', true],
    ]);
    expect(new Set(courses.map(c => c.id)).size).toBe(3);
    expect(listOf(res)).toEqual({ allowanceSen: 20000, minOptional: 1, courses });
    expect(listOf(await readList(hana))).toEqual({ allowanceSen: 20000, minOptional: 1, courses });
  });

  it('keeps a renamed course’s id, and hides a removed one from the settings while keeping it stored', async () => {
    const ids = await setUpTraining();
    const res = await putTraining(hana, {
      allowanceSen: 25000, minOptional: 1,
      courses: [{ id: ids.phonics, name: 'Phonics & reading', mandatory: false }, { id: ids.firstAid, name: 'First aid', mandatory: true }],
    });
    expect(res.status).toBe(200);
    expect(res.body.courses.map((c: { id: string; name: string }) => [c.id, c.name])).toEqual([[ids.phonics, 'Phonics & reading'], [ids.firstAid, 'First aid']]);
    const read = await readList(hana);
    expect(read.body.courses.map((c: { name: string }) => c.name)).toEqual(['Phonics & reading', 'First aid']);
    const [stored] = await db.select().from(systemSettings).where(eq(systemSettings.key, REQUIRED_TRAINING_SETTING));
    const value = (typeof stored.value === 'string' ? JSON.parse(stored.value) : stored.value) as { courses: { id: string; removed: boolean }[] };
    expect(value.courses.find(c => c.id === ids.montessori)?.removed).toBe(true);
  });

  it('gives a new id to a course sent with an id it doesn’t know', async () => {
    await setUpTraining();
    const res = await putTraining(hana, { allowanceSen: 0, minOptional: 0, courses: [{ id: 'made-up', name: 'Storytelling', mandatory: true }] });
    expect(res.status).toBe(200);
    expect(res.body.courses[0].id).not.toBe('made-up');
  });

  it('refuses a course list it can’t save, with the reason, and keeps what was saved', async () => {
    await setUpTraining();
    const before = listOf(await readList(hana));
    const cases: [{ allowanceSen?: unknown; minOptional?: unknown; courses: CourseIn[] }, string][] = [
      [{ allowanceSen: 100.5, minOptional: 0, courses: [] }, 'Enter the allowance in ringgit and sen.'],
      [{ allowanceSen: -1, minOptional: 0, courses: [] }, 'The allowance can’t be below RM 0.'],
      [{ allowanceSen: 10_000_000, minOptional: 0, courses: [] }, 'The allowance can’t be more than RM 99,999.99.'],
      [{ allowanceSen: '200', minOptional: 0, courses: [] }, 'Enter the allowance.'],
      [{ allowanceSen: 0, minOptional: 0, courses: [{ name: 'Phonics', mandatory: false }, { name: 'PHONICS', mandatory: true }] }, 'Two courses are called “PHONICS”.'],
      [{ allowanceSen: 0, minOptional: 0, courses: [{ name: '  ', mandatory: true }] }, 'Give every course a name.'],
      [{ allowanceSen: 0, minOptional: 0, courses: [{ name: 'x'.repeat(121), mandatory: true }] }, 'Course names can be at most 120 characters.'],
      [{ allowanceSen: 0, minOptional: 2, courses: [{ name: 'Phonics', mandatory: false }] }, 'There’s only 1 optional course, so at most 1 can be needed.'],
      [{ allowanceSen: 0, minOptional: -1, courses: [] }, 'Enter how many optional courses are needed, 0 or more.'],
      [{ allowanceSen: 0, minOptional: 0, courses: [{ name: 'Phonics', mandatory: false, positionIds: [] }] }, 'Choose the positions for “Phonics”, or All positions.'],
      [{ allowanceSen: 0, minOptional: 0, courses: Array.from({ length: 101 }, (_, i) => ({ name: `C${i}`, mandatory: true })) }, 'List at most 100 courses.'],
    ];
    for (const [body, message] of cases) {
      expect(statusBody(await putTraining(hana, body)), message).toEqual({ status: 400, body: { message } });
    }
    expect(listOf(await readList(hana))).toEqual(before);
  });

  it('answers the course list’s old save with “This page is out of date. Reload it and try again.” (409) — the list has one save now — and changes nothing', async () => {
    await setUpTraining();
    const before = listOf(await readList(hana));
    for (const who of [hana, ada]) {
      expect(statusBody(await who.call('PUT', '/api/pay-incentives/settings/training', { allowanceSen: 0, minOptional: 0, courses: [{ name: 'Storytelling', mandatory: true }] })))
        .toEqual({ status: 409, body: { message: 'This page is out of date. Reload it and try again.' } });
    }
    expect(listOf(await readList(hana))).toEqual(before);
  });

  it('saves the tiers in order with their conditions and amounts, keeps an id through a rename, and refuses tiers it can’t save', async () => {
    const { diploma, degree } = await setUpTiers();
    const renamed = await putTiers(hana, [{ id: degree, name: 'Bachelor’s degree', condition: '', amountSen: 35000 }, { id: diploma, name: 'Diploma', condition: 'CGPA > 3', amountSen: 10000 }]);
    expect(statusBody(renamed)).toEqual({
      status: 200, body: { tiers: [
        { id: degree, name: 'Bachelor’s degree', condition: '', amountSen: 35000 },
        { id: diploma, name: 'Diploma', condition: 'CGPA > 3', amountSen: 10000 },
      ] },
    });
    const cases: [unknown[], string][] = [
      [[{ name: 'Degree', amountSen: 100 }, { name: ' degree', amountSen: 200 }], 'Two tiers are called “degree”.'],
      [[{ name: ' ', amountSen: 100 }], 'Give every tier a qualification name.'],
      [[{ name: 'Degree', amountSen: 10.5 }], 'Enter the amount for Degree in ringgit and sen.'],
      [[{ name: 'Degree', amountSen: -5 }], 'The amount for Degree can’t be below RM 0.'],
      [[{ name: 'Degree', condition: 'c'.repeat(121), amountSen: 100 }], 'Conditions can be at most 120 characters.'],
      [Array.from({ length: 21 }, (_, i) => ({ name: `T${i}`, amountSen: 100 })), 'List at most 20 tiers.'],
    ];
    for (const [tiers, message] of cases) {
      expect(statusBody(await hana.call('PUT', '/api/pay-incentives/settings/tiers', { tiers })), message).toEqual({ status: 400, body: { message } });
    }
    expect((await hana.call('GET', '/api/pay-incentives/settings')).body.tiers.map((t: { name: string }) => t.name)).toEqual(['Bachelor’s degree', 'Diploma']);
  });

  it('won’t remove a tier someone has — it says how many have it — and removes it once they have another', async () => {
    const { diploma, degree } = await setUpTiers();
    expect((await giveTier(hana, 't-ann', diploma)).status).toBe(200);
    const refused = await putTiers(hana, [{ id: degree, name: 'Degree', amountSen: 30000 }]);
    expect(statusBody(refused)).toEqual({ status: 409, body: { message: 'Diploma is given to 1 staff member. Choose another tier on their staff record before removing it.' } });
    expect((await hana.call('GET', '/api/pay-incentives/settings')).body.tiers.map((t: { name: string }) => t.name)).toEqual(['Diploma', 'Degree']);
    expect((await giveTier(hana, 't-bob', diploma)).status).toBe(200);
    // Settings says how many hold each tier, so HR is warned before a price change rewrites their pay.
    expect((await hana.call('GET', '/api/pay-incentives/settings')).body.holders).toEqual({ [diploma]: 2 });
    expect((await putTiers(hana, [{ id: degree, name: 'Degree', amountSen: 30000 }])).body.message)
      .toBe('Diploma is given to 2 staff members. Choose another tier on their staff record before removing it.');
    await giveTier(hana, 't-ann', degree);
    await giveTier(hana, 't-bob', null);
    expect((await putTiers(hana, [{ id: degree, name: 'Degree', amountSen: 30000 }])).status).toBe(200);
  });
});

describe('Pay incentives — one person’s training and tier', () => {
  it('sends the person this semester’s courses, what they’ve done, the allowance, the tiers and their tier — with the semesters the record offers', async () => {
    const ids = await setUpTraining();
    const tiers = await setUpTiers();
    await record(hana, 't-ann', CURRENT, [ids.firstAid, ids.phonics]);
    await giveTier(hana, 't-ann', tiers.degree);
    const res = await readPerson(ann, 't-ann');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      semester: CURRENT,
      semesters: recentSemesters(CURRENT),
      allowanceSen: 20000,
      minOptional: 1,
      courses: [
        { id: ids.firstAid, name: 'First aid', mandatory: true, removed: false },
        { id: ids.phonics, name: 'Phonics', mandatory: false, removed: false },
        { id: ids.montessori, name: 'Montessori', mandatory: false, removed: false },
      ],
      completedCourseIds: [ids.firstAid, ids.phonics],
      tiers: [
        { id: tiers.diploma, name: 'Diploma', condition: 'CGPA > 3', amountSen: 10000 },
        { id: tiers.degree, name: 'Degree', condition: '', amountSen: 30000 },
      ],
      tierId: tiers.degree,
      qualificationAllowanceSen: 30000,
    });
    expect(res.body.semesters).toHaveLength(6);
  });

  it('sends nothing set up, and no tier, for someone when HR hasn’t set anything up', async () => {
    expect((await readPerson(ann, 't-ann')).body).toMatchObject({ allowanceSen: 0, minOptional: 0, courses: [], completedCourseIds: [], tiers: [], tierId: null, qualificationAllowanceSen: null });
  });

  it('lets the person, HR with pay for their team and admins read a record — HR without pay, another team’s HR, a supervisor without HR and a colleague are refused', async () => {
    for (const [who, id] of [[ann, 't-ann'], [hana, 't-ann'], [lena, 't-ann'], [ada, 't-ann'], [hana, 't-bob'], [bob, 't-bob'], [hana, 't-hana']] as const) {
      expect((await readPerson(who, id)).status, id).toBe(200);
    }
    expect(statusBody(await readPerson(nora, 't-ann'))).toEqual(NO_PAY);
    expect(statusBody(await readPerson(lena, 't-bob'))).toEqual(OUTSIDE);
    expect(statusBody(await readPerson(sam, 't-bob'))).toEqual(NOT_HR);
    expect(statusBody(await readPerson(bob, 't-ann'))).toEqual(NOT_HR);
    expect(statusBody(await readPerson(fiona, 't-ann'))).toEqual(NOT_HR);
    expect((await anonymous(server.base).call('GET', '/api/teachers/t-ann/pay-incentives')).status).toBe(401);
  });

  it('writes HR’s read of someone’s record to the access log as staff pay — and not the person reading their own', async () => {
    await readPerson(ann, 't-ann');
    await readPerson(hana, 't-ann');
    await vi.waitFor(async () => {
      const rows = await db.select().from(sensitiveAccessLogs);
      expect(rows.map(r => [r.userId, r.area, r.subjectTeacherId])).toEqual([['u-hana', 'STAFF_PAY', 't-ann']]);
    });
  });

  it('reads a past semester when asked, refuses one that isn’t a semester or hasn’t started, and says “no longer there” for someone not there', async () => {
    const ids = await setUpTraining();
    await record(hana, 't-ann', LAST, [ids.montessori]);
    const past = await readPerson(hana, 't-ann', LAST);
    expect(past.body).toMatchObject({ semester: LAST, completedCourseIds: [ids.montessori] });
    expect((await readPerson(hana, 't-ann')).body.completedCourseIds).toEqual([]);
    expect(statusBody(await readPerson(hana, 't-ann', 'last-year'))).toEqual({ status: 400, body: { message: 'Choose a semester.' } });
    expect(statusBody(await readPerson(hana, 't-ann', NEXT))).toEqual({ status: 400, body: { message: 'Training can’t be recorded for a semester that hasn’t started.' } });
    expect(statusBody(await readPerson(ada, 't-gone'))).toEqual({ status: 404, body: { message: 'This staff member is no longer there.' } });
  });

  it('records the courses a person finished in a semester — the set sent replaces the one before — and their Grow my pay record reads it', async () => {
    const ids = await setUpTraining();
    const done = async () => (await readPerson(hana, 't-ann')).body.completedCourseIds;
    expect((await record(hana, 't-ann', CURRENT, [ids.firstAid, ids.phonics])).status).toBe(200);
    expect(await done()).toEqual([ids.firstAid, ids.phonics]);
    expect(await completions()).toEqual([`t-ann ${ids.firstAid} ${CURRENT} by u-hana`, `t-ann ${ids.phonics} ${CURRENT} by u-hana`].sort());
    expect((await record(lena, 't-ann', CURRENT, [ids.montessori])).status).toBe(200);
    expect(await done()).toEqual([ids.montessori]);
    expect(await completions()).toEqual([`t-ann ${ids.montessori} ${CURRENT} by u-lena`]);
    expect((await record(hana, 't-ann', CURRENT, [])).status).toBe(200);
    expect(await done()).toEqual([]);
    expect(await completions()).toEqual([]);
  });

  it('keeps a removed course’s completion: the person’s record still shows it, as removed, for that semester only', async () => {
    const ids = await setUpTraining();
    await record(hana, 't-ann', CURRENT, [ids.firstAid, ids.montessori]);
    await putTraining(hana, { allowanceSen: 20000, minOptional: 0, courses: [{ id: ids.firstAid, name: 'First aid', mandatory: true }, { id: ids.phonics, name: 'Phonics', mandatory: false }] });
    const res = await readPerson(hana, 't-ann');
    expect(res.body.courses.map((c: { name: string; removed: boolean }) => [c.name, c.removed])).toEqual([['First aid', false], ['Phonics', false], ['Montessori', true]]);
    expect(res.body.completedCourseIds).toEqual([ids.firstAid, ids.montessori]);
    // Bob never did it, so it isn't on his.
    expect((await readPerson(hana, 't-bob')).body.courses.map((c: { name: string }) => c.name)).toEqual(['First aid', 'Phonics']);
    // Saving Ann's listed courses again leaves the removed one's record where it is.
    await record(hana, 't-ann', CURRENT, [ids.phonics]);
    expect(await completions()).toEqual([`t-ann ${ids.montessori} ${CURRENT} by u-hana`, `t-ann ${ids.phonics} ${CURRENT} by u-hana`].sort());
  });

  it('refuses a course that’s no longer listed (409) and a semester it can’t record — and writes nothing', async () => {
    const ids = await setUpTraining();
    await putTraining(hana, { allowanceSen: 0, minOptional: 0, courses: [{ id: ids.firstAid, name: 'First aid', mandatory: true }] });
    expect(statusBody(await record(hana, 't-ann', CURRENT, [ids.firstAid, ids.phonics])))
      .toEqual({ status: 409, body: { message: 'The course list has changed. Reload the page and try again.' } });
    expect(statusBody(await record(hana, 't-ann', CURRENT, ['made-up']))).toMatchObject({ status: 409 });
    expect(statusBody(await record(hana, 't-ann', NEXT, [ids.firstAid])))
      .toEqual({ status: 400, body: { message: 'Training can’t be recorded for a semester that hasn’t started.' } });
    expect(statusBody(await record(hana, 't-ann', SIX_BACK, [ids.firstAid])))
      .toEqual({ status: 400, body: { message: 'Training can only be recorded for this semester and the 5 before it.' } });
    expect(statusBody(await record(hana, 't-ann', '2026-S3', [ids.firstAid]))).toEqual({ status: 400, body: { message: 'Choose a semester.' } });
    expect(await completions()).toEqual([]);
    // 5 back is still open.
    expect((await record(hana, 't-ann', FIVE_BACK, [ids.firstAid])).status).toBe(200);
  });

  it('refuses to untick a once-only course whose Done mark is older than the 5 semesters that can be recorded (409, with why) — and keeps the mark', async () => {
    const res = await putTraining(hana, { allowanceSen: 20000, minOptional: 0, courses: [{ name: 'Child protection', mandatory: true, frequency: 'ONCE' }] });
    const course = res.body.courses[0].id as string;
    await db.insert(trainingCompletions).values({ teacherId: 't-ann', courseId: course, semester: SIX_BACK, recordedBy: 'u-hana', recordedAt: NOW });
    // Done once, six semesters ago: still Done now.
    expect((await readPerson(hana, 't-ann')).body.completedCourseIds).toEqual([course]);
    expect(statusBody(await record(hana, 't-ann', CURRENT, [])))
      .toEqual({ status: 409, body: { message: 'Training can only be recorded for this semester and the 5 before it.' } });
    expect(await completions()).toEqual([`t-ann ${course} ${SIX_BACK} by u-hana`]);
  });

  it('gives a person a tier, changes it, takes it away — and refuses a tier that’s been removed (409)', async () => {
    const tiers = await setUpTiers();
    const given = await giveTier(hana, 't-ann', tiers.diploma);
    expect(given.status).toBe(200);
    expect(given.body.tierId).toBe(tiers.diploma);
    expect(await heldTiers()).toEqual([`t-ann ${tiers.diploma} by u-hana`]);
    expect((await giveTier(lena, 't-ann', tiers.degree)).body.tierId).toBe(tiers.degree);
    expect(await heldTiers()).toEqual([`t-ann ${tiers.degree} by u-lena`]);
    expect((await giveTier(hana, 't-ann', null)).body.tierId).toBeNull();
    expect(await heldTiers()).toEqual([]);
    expect(statusBody(await giveTier(hana, 't-ann', 'made-up')))
      .toEqual({ status: 409, body: { message: 'That tier has been removed. Reload the page and choose again.' } });
    expect(await heldTiers()).toEqual([]);
    expect(statusBody(await giveTier(ada, 't-gone', tiers.diploma))).toEqual({ status: 404, body: { message: 'This staff member is no longer there.' } });
  });

  // Who may tick training moved to "Record staff training" (hr.trainingRecords); a tier stays with pay.
  it('lets only HR with pay for the person’s team, and admins, change their tier — HR without pay, another team’s HR, a supervisor and the person are refused, and nothing is written', async () => {
    const tiers = await setUpTiers();
    const refusals: [Caller, string, { status: number; body: unknown }][] = [
      [nora, 't-ann', NO_PAY], [lena, 't-bob', OUTSIDE], [sam, 't-bob', NOT_HR], [fiona, 't-ann', NOT_HR], [bob, 't-ann', NOT_HR], [ann, 't-ann', NOT_HR],
    ];
    for (const [who, id, refusal] of refusals) expect(statusBody(await giveTier(who, id, tiers.diploma)), id).toEqual(refusal);
    expect(await heldTiers()).toEqual([]);
    expect((await giveTier(ada, 't-bob', tiers.diploma)).status).toBe(200);
  });

  it('never lets anyone change their own training or tier — whole-school HR with pay and admins included — and writes nothing', async () => {
    const ids = await setUpTraining();
    const tiers = await setUpTiers();
    for (const [who, id] of [[hana, 't-hana'], [ada, 't-ada']] as const) {
      expect(statusBody(await record(who, id, CURRENT, [ids.firstAid])), id).toEqual(OWN);
      expect(statusBody(await giveTier(who, id, tiers.diploma)), id).toEqual(OWN);
    }
    expect(await completions()).toEqual([]);
    expect(await heldTiers()).toEqual([]);
  });

  it('never lets whole-school HR with pay or an admin change their own training or tier when the address spells their id in capitals or with a trailing space — and writes nothing', async () => {
    const ids = await setUpTraining();
    const tiers = await setUpTiers();
    const answers: string[] = [];
    const ownOrGone = (label: string, r: { status: number; body: unknown }) => {
      answers.push(`${label}: ${r.status} ${JSON.stringify(r.body).slice(0, 80)}`);
      const refusedAsOwn = r.status === 403 && (r.body as { message?: string }).message === OWN.body.message;
      expect(refusedAsOwn || r.status === 404, answers.join('\n')).toBe(true);
    };
    for (const [who, id] of [[hana, 't-hana'], [ada, 't-ada']] as const) {
      for (const spelled of [id.toUpperCase(), `${id} `]) {
        ownOrGone(`"${spelled}" training`, await record(who, encodeURIComponent(spelled), CURRENT, [ids.firstAid]));
        ownOrGone(`"${spelled}" tier`, await giveTier(who, encodeURIComponent(spelled), tiers.diploma));
      }
    }
    expect(await completions()).toEqual([]);
    expect(await heldTiers()).toEqual([]);
    expect(await db.select().from(teacherAllowances)).toEqual([]);
  });
});

describe('Pay incentives — a tier sets the person’s Qualification Allowance', () => {
  const allowances = async (teacherId: string) => (await db.select().from(teacherAllowances).where(eq(teacherAllowances.teacherId, teacherId)))
    .map(r => `${r.allowanceTypeId} ${r.amount}`).sort();
  const handTyped = (teacherId: string, allowanceTypeId: string, amount: number) =>
    db.insert(teacherAllowances).values({ id: `ta-${teacherId}-${allowanceTypeId}`, teacherId, allowanceTypeId, amount, updatedAt: NOW });
  const saveAllowances = (who: Caller, teacherId: string, list: { allowanceTypeId: string; amount: number }[]) =>
    who.call('PUT', `/api/teachers/${teacherId}/allowances`, { allowances: list });
  const SET_BY_TIER = { status: 409, body: { message: 'Qualification Allowance is set by their qualification tier. Change the tier instead.' } };

  it('writes the tier’s amount as their Qualification Allowance, changes it with the tier, and takes it away with None', async () => {
    const tiers = await setUpTiers();
    await handTyped('t-ann', 'at-meal', 50);
    expect((await giveTier(hana, 't-ann', tiers.diploma)).body.qualificationAllowanceSen).toBe(10000);
    expect(await allowances('t-ann')).toEqual(['at-meal 50', 'at-qual 100']);
    expect((await giveTier(hana, 't-ann', tiers.degree)).body.qualificationAllowanceSen).toBe(30000);
    expect(await allowances('t-ann')).toEqual(['at-meal 50', 'at-qual 300']);
    expect((await giveTier(hana, 't-ann', null)).body.qualificationAllowanceSen).toBeNull();
    expect(await allowances('t-ann')).toEqual(['at-meal 50']);
  });

  it('replaces a hand-typed Qualification Allowance when a tier is picked, but leaves it alone when None is picked for someone with no tier', async () => {
    const tiers = await setUpTiers();
    await handTyped('t-ann', 'at-qual', 150);
    await handTyped('t-bob', 'at-qual', 150);
    expect((await giveTier(hana, 't-ann', null)).status).toBe(200);
    expect(await allowances('t-ann')).toEqual(['at-qual 150']);
    expect((await readPerson(hana, 't-ann')).body.qualificationAllowanceSen).toBe(15000);
    await giveTier(hana, 't-bob', tiers.diploma);
    expect(await allowances('t-bob')).toEqual(['at-qual 100']);
  });

  it('leaves no Qualification Allowance for a tier of RM 0', async () => {
    const res = await putTiers(hana, [{ name: 'Certificate', amountSen: 0 }]);
    await handTyped('t-ann', 'at-qual', 150);
    expect((await giveTier(hana, 't-ann', res.body.tiers[0].id)).body).toMatchObject({ tierId: res.body.tiers[0].id, qualificationAllowanceSen: null });
    expect(await allowances('t-ann')).toEqual([]);
  });

  it('refuses a tier when the Qualification Allowance type is missing (409), and gives no tier', async () => {
    const tiers = await setUpTiers();
    await db.delete(allowanceTypes).where(eq(allowanceTypes.id, 'at-qual'));
    expect(statusBody(await giveTier(hana, 't-ann', tiers.diploma)))
      .toEqual({ status: 409, body: { message: 'The Qualification Allowance type is missing. Add it back in Settings → Payroll first.' } });
    expect(await heldTiers()).toEqual([]);
    expect(await allowances('t-ann')).toEqual([]);
  });

  it('rewrites every holder’s Qualification Allowance when HR changes a tier’s amount — and nobody else’s', async () => {
    const tiers = await setUpTiers();
    await giveTier(hana, 't-ann', tiers.diploma);
    await giveTier(hana, 't-bob', tiers.diploma);
    await giveTier(hana, 't-lena', tiers.degree);
    await handTyped('t-sam', 'at-qual', 80);
    const res = await putTiers(hana, [{ id: tiers.diploma, name: 'Diploma', condition: 'CGPA > 3', amountSen: 12050 }, { id: tiers.degree, name: 'Degree', amountSen: 30000 }]);
    expect(res.status).toBe(200);
    expect(await allowances('t-ann')).toEqual(['at-qual 120.5']);
    expect(await allowances('t-bob')).toEqual(['at-qual 120.5']);
    expect(await allowances('t-lena')).toEqual(['at-qual 300']);
    expect(await allowances('t-sam')).toEqual(['at-qual 80']);
  });

  it('refuses a different Qualification Allowance typed for someone with a tier, and nothing is saved; the same amount, or leaving it out, keeps it', async () => {
    const tiers = await setUpTiers();
    await giveTier(hana, 't-ann', tiers.diploma);
    expect(statusBody(await saveAllowances(hana, 't-ann', [{ allowanceTypeId: 'at-meal', amount: 60 }, { allowanceTypeId: 'at-qual', amount: 250 }]))).toEqual(SET_BY_TIER);
    expect(await allowances('t-ann')).toEqual(['at-qual 100']);
    expect((await saveAllowances(hana, 't-ann', [{ allowanceTypeId: 'at-meal', amount: 60 }, { allowanceTypeId: 'at-qual', amount: 100 }])).status).toBe(200);
    expect(await allowances('t-ann')).toEqual(['at-meal 60', 'at-qual 100']);
    expect((await saveAllowances(hana, 't-ann', [{ allowanceTypeId: 'at-meal', amount: 70 }])).status).toBe(200);
    expect(await allowances('t-ann')).toEqual(['at-meal 70', 'at-qual 100']);
    // Without a tier it's an allowance like any other.
    expect((await saveAllowances(hana, 't-bob', [{ allowanceTypeId: 'at-qual', amount: 250 }])).status).toBe(200);
    expect(await allowances('t-bob')).toEqual(['at-qual 250']);
  });

  it('refuses an allowance save for someone who no longer exists (404), and one that sends the same allowance twice (400) — nothing is saved', async () => {
    expect(statusBody(await saveAllowances(hana, 't-gone', [{ allowanceTypeId: 'at-meal', amount: 60 }])))
      .toEqual({ status: 404, body: { message: 'This staff member is no longer there.' } });
    expect(await allowances('t-gone')).toEqual([]);
    await handTyped('t-ann', 'at-meal', 50);
    expect(statusBody(await saveAllowances(hana, 't-ann', [{ allowanceTypeId: 'at-meal', amount: 60 }, { allowanceTypeId: 'at-meal', amount: 70 }])))
      .toEqual({ status: 400, body: { message: 'Each allowance can be sent once.' } });
    expect(await allowances('t-ann')).toEqual(['at-meal 50']);
  });

  it('writes the tier to the oldest “Qualification Allowance” type when an older database has two of that name — not the one listed first', async () => {
    const tiers = await setUpTiers();
    await db.delete(allowanceTypes).where(eq(allowanceTypes.id, 'at-qual'));
    await db.insert(allowanceTypes).values([
      { id: 'aa-qual-newer', name: 'Qualification Allowance', createdAt: new Date(NOW.getTime() + 86_400_000) },
      { id: 'zz-qual-older', name: 'Qualification Allowance', createdAt: new Date(NOW.getTime() - 86_400_000) },
    ]);
    expect((await giveTier(hana, 't-ann', tiers.diploma)).body.qualificationAllowanceSen).toBe(10000);
    expect(await allowances('t-ann')).toEqual(['zz-qual-older 100']);
    expect(statusBody(await saveAllowances(hana, 't-ann', [{ allowanceTypeId: 'zz-qual-older', amount: 250 }]))).toEqual(SET_BY_TIER);
    // The newer twin is an ordinary allowance.
    expect((await saveAllowances(hana, 't-ann', [{ allowanceTypeId: 'aa-qual-newer', amount: 40 }])).status).toBe(200);
    expect(await allowances('t-ann')).toEqual(['aa-qual-newer 40', 'zz-qual-older 100']);
  });

  it('keeps the Qualification Allowance type’s name: it can’t be renamed, no other type can take the name in any case or spacing, and it can’t be deleted while anyone has a tier', async () => {
    const tiers = await setUpTiers();
    expect(statusBody(await hana.call('PUT', '/api/allowance-types/at-qual', { name: 'Degree Allowance' })))
      .toEqual({ status: 409, body: { message: 'Qualification Allowance can’t be renamed: qualification tiers set it.' } });
    const reserved = { status: 409, body: { message: 'Qualification Allowance is the allowance qualification tiers set. Choose another name.' } };
    expect(statusBody(await hana.call('PUT', '/api/allowance-types/at-meal', { name: '  qualification ALLOWANCE ' }))).toEqual(reserved);
    expect(statusBody(await hana.call('POST', '/api/allowance-types', { name: 'Qualification allowance' }))).toEqual(reserved);
    expect((await db.select().from(allowanceTypes)).map(t => t.name).sort()).toEqual(['Meal Allowance', 'Qualification Allowance']);
    // Other changes to it, and renaming other types, still work.
    expect((await hana.call('PUT', '/api/allowance-types/at-qual', { icon: 'award' })).status).toBe(200);
    expect((await hana.call('PUT', '/api/allowance-types/at-meal', { name: 'Lunch Allowance' })).status).toBe(200);
    await giveTier(hana, 't-ann', tiers.diploma);
    expect(statusBody(await hana.call('DELETE', '/api/allowance-types/at-qual')))
      .toEqual({ status: 409, body: { message: 'Qualification Allowance can’t be deleted while staff have a qualification tier — it’s their pay.' } });
    expect(await allowances('t-ann')).toEqual(['at-qual 100']);
    await giveTier(hana, 't-ann', null);
    expect((await hana.call('DELETE', '/api/allowance-types/at-qual')).status).toBe(200);
  });
});
