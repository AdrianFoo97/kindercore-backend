import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoleViews, authRoles, careerMissions, careerRecords, positions, systemSettings, teacherAppraisals,
  teacherMissionProgress, teachers, users,
} from '../../db/schema.js';
import { DEFAULT_GROW_CARDS, GROW_DEFAULTS, GROW_MY_PAY_SETTING } from '../../services/growMyPay.logic.js';
import { currentMalaysiaMonth } from '../../services/appraisal.service.js';
import { resetTables } from './testDb.js';
import { anonymous, signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Settings → Compensation & Benefits → Grow my pay over real HTTP (grow-my-pay.md BR-GMP-1 to 19; AC-GMP-1, 2, 4 to 6):
// the six "Ways your earnings can grow" cards in My pay, read by any signed-in person (it's the school's policy, about
// nobody) and saved one card at a time by HR with "See pay & salaries" and admins. A save changes that card only; the
// general settings save can't write it. The promotion card's mark and supervisor switch are also what the promotion check
// on the Career page uses (one source, BR-GMP-8, 9).
//
// Hana: whole-school HR with pay. Nora: whole-school HR without pay. Fiona: Finance. Ann: a teacher (Junior EI, next step
// Senior EI). Ada: an admin.

const NOW = new Date('2020-01-01T00:00:00Z');
const NO_PAY = { status: 403, body: { message: 'Pay isn’t part of your access.' } };

vi.setConfig({ testTimeout: 30_000 });

let server: LiveServer;
let hana: Caller, nora: Caller, fiona: Caller, ann: Caller, ada: Caller;

beforeAll(async () => {
  await resetTables(users, teachers, authRoleViews, authRoleModules, authRoles, positions);
  await db.insert(authRoles).values(['hr-pay', 'hr-nopay', 'finance'].map(id => ({ id: `role-${id}`, name: id, createdAt: NOW, updatedAt: NOW })) as never);
  await db.insert(authRoleModules).values([
    { id: 'arm-1', authRoleId: 'role-hr-pay', module: 'HR', createdAt: NOW }, { id: 'arm-2', authRoleId: 'role-hr-nopay', module: 'HR', createdAt: NOW },
    { id: 'arm-3', authRoleId: 'role-finance', module: 'FINANCE', createdAt: NOW },
  ] as never);
  await db.insert(authRoleViews).values([
    { id: 'arv-1', authRoleId: 'role-hr-pay', view: 'HR_SEE_ALL_STAFF', createdAt: NOW }, { id: 'arv-2', authRoleId: 'role-hr-pay', view: 'HR_SEE_PAY', createdAt: NOW },
    { id: 'arv-3', authRoleId: 'role-hr-nopay', view: 'HR_SEE_ALL_STAFF', createdAt: NOW },
  ] as never);
  await db.insert(positions).values([
    { positionId: 'p-jr', departmentId: 'ACADEMIC', name: 'Junior EI', titleWeight: 1, inCareerProgression: true, createdAt: NOW, updatedAt: NOW },
    { positionId: 'p-sr', departmentId: 'ACADEMIC', name: 'Senior EI', titleWeight: 2, inCareerProgression: true, createdAt: NOW, updatedAt: NOW },
  ] as never);
  const person = (id: string, name: string, over: Record<string, unknown> = {}) =>
    ({ id, name, color: '#7c3aed', branchIds: ['br-1'] as never, isActive: true, createdAt: NOW, updatedAt: NOW, ...over });
  await db.insert(teachers).values([person('t-hana', 'Hana Hassan'), person('t-ann', 'Ann Tan', { positionId: 'p-jr', level: 1 }), person('t-ada', 'Ada Admin')] as never);
  const u = (id: string, email: string, name: string, over: Record<string, unknown>) => activeUser({ id, email, name, role: 'USER', ...over });
  await db.insert(users).values([
    await u('u-hana', 'hana@kindertech.test', 'Hana Hassan', { teacherId: 't-hana', authRoleId: 'role-hr-pay' }),
    await u('u-nora', 'nora@kindertech.test', 'Nora Noh', { authRoleId: 'role-hr-nopay' }),
    await u('u-fiona', 'fiona@kindertech.test', 'Fiona Fong', { authRoleId: 'role-finance' }),
    await u('u-ann', 'ann@kindertech.test', 'Ann Tan', { teacherId: 't-ann' }),
    await u('u-ada', 'ada@kindertech.test', 'Ada Admin', { teacherId: 't-ada', role: 'ADMIN' }),
  ] as never);
  server = await startLiveServer();
  [hana, nora, fiona, ann, ada] = await Promise.all(['hana', 'nora', 'fiona', 'ann', 'ada'].map(n => signIn(server.base, `${n}@kindertech.test`, PASSWORD)));
}, 120_000);

const clearSetting = () => db.delete(systemSettings).where(eq(systemSettings.key, GROW_MY_PAY_SETTING));
beforeEach(async () => {
  await resetTables(careerMissions, teacherMissionProgress, teacherAppraisals, careerRecords);
  await clearSetting();
});
afterAll(async () => {
  await clearSetting();
  await resetTables(positions);
  await server?.close();
  await pool.end();
});

const statusBody = (r: { status: number; body: unknown }) => ({ status: r.status, body: r.body });
const read = (who: Caller) => who.call('GET', '/api/grow-my-pay');
const put = (who: Caller, card: string, body: unknown) => who.call('PUT', `/api/grow-my-pay/${card}`, body);
const stored = async () => (await db.select().from(systemSettings).where(eq(systemSettings.key, GROW_MY_PAY_SETTING)))[0]?.value ?? null;
const PROMOTION_70 = { ...DEFAULT_GROW_CARDS.promotion, appraisalRequired: 70, needsSupervisorApproval: false };

describe('Grow my pay — reading and saving the cards', () => {
  it('gives every signed-in person the cards — the defaults before anyone saves — and nobody signed out (BR-GMP-6; AC-GMP-4)', async () => {
    for (const who of [ann, fiona, nora, hana, ada]) {
      expect(statusBody(await read(who))).toEqual({ status: 200, body: { cards: DEFAULT_GROW_CARDS, defaults: GROW_DEFAULTS } });
    }
    expect((await read(anonymous(server.base))).status).toBe(401);
  });

  it('lets only HR with “See pay & salaries” and admins save a card — HR without pay, Finance and a teacher are refused, and nothing is saved (AC-GMP-1)', async () => {
    for (const who of [nora, fiona, ann]) expect(statusBody(await put(who, 'promotion', PROMOTION_70))).toEqual(NO_PAY);
    expect((await put(anonymous(server.base), 'promotion', PROMOTION_70)).status).toBe(401);
    expect(await stored()).toBeNull();
    for (const who of [hana, ada]) expect((await put(who, 'promotion', PROMOTION_70)).status).toBe(200);
  });

  it('saves one card and leaves the other five as they were — a switched-off card comes back with what was saved (AC-GMP-2)', async () => {
    const enrolment = { ...DEFAULT_GROW_CARDS.enrolment, enabled: false, note: '', tiers: [{ enrolments: 1, ratePct: 15 }, { enrolments: 3, ratePct: 35 }], conditions: ['Form in'] };
    const first = await put(hana, 'enrolment', enrolment);
    expect(first.status).toBe(200);
    expect(first.body.cards.enrolment).toEqual(enrolment);
    const second = await put(hana, 'promotion', PROMOTION_70);
    expect(second.status).toBe(200);
    const { cards } = (await read(ann)).body;
    expect(cards).toEqual({ ...DEFAULT_GROW_CARDS, promotion: PROMOTION_70, enrolment });
    // Back on: everything saved with it is still there.
    await put(hana, 'enrolment', { ...enrolment, enabled: true });
    expect((await read(ann)).body.cards.enrolment).toEqual({ ...enrolment, enabled: true });
  });

  it('stores words equal to the default as the default, so “Use default text” brings back today’s words (AC-GMP-4)', async () => {
    await put(hana, 'level', { enabled: true, description: 'Our own words.', note: 'Soon.' });
    expect((await read(ann)).body.cards.level).toEqual({ enabled: true, description: 'Our own words.', note: 'Soon.' });
    await put(hana, 'level', { enabled: true, description: GROW_DEFAULTS.level.description, note: GROW_DEFAULTS.level.note });
    expect((await read(ann)).body.cards.level).toEqual({ enabled: true, description: null, note: null });
  });

  it('refuses a card that doesn’t exist with 404, and a card that fails its checks with the reason — saving nothing', async () => {
    expect(statusBody(await put(hana, 'salary', { enabled: true, description: null, note: null }))).toEqual({ status: 404, body: { message: 'That card doesn’t exist.' } });
    expect(statusBody(await put(hana, 'promotion', { ...PROMOTION_70, appraisalRequired: 101 })))
      .toEqual({ status: 400, body: { message: 'The average appraisal needed must be a whole number from 1 to 100.' } });
    expect(statusBody(await put(hana, 'enrolment', { ...DEFAULT_GROW_CARDS.enrolment, tiers: [{ enrolments: 3, ratePct: 25 }, { enrolments: 2, ratePct: 20 }] })))
      .toEqual({ status: 400, body: { message: 'Each tier needs more enrolments than the one above.' } });
    expect(statusBody(await put(hana, 'level', { enabled: true, description: '  ', note: null }))).toEqual({ status: 400, body: { message: 'Enter a description.' } });
    expect((await put(hana, 'trainingDay', { enabled: true })).status).toBe(400);
    expect(await stored()).toBeNull();
  });

  it('saves the drive card with no allowance a day, refuses a drive bonus below RM 0 with the reason, and never touches the daily allowance saved before nor sends it back (AC-GMP-7, 22)', async () => {
    // Saved before the change (2027-01-01): RM 25.00 a day, which nothing shows or pays any more.
    await db.insert(systemSettings).values({
      id: 'ss-grow', key: GROW_MY_PAY_SETTING, updatedAt: NOW,
      value: { trainingDay: { enabled: true, description: null, note: null, perDaySen: 2500, driveBonusSen: 6000, conditions: null } },
    } as never);
    const drive = { enabled: true, description: null, note: null, driveBonusSen: 7500, conditions: null };
    expect(statusBody(await put(hana, 'trainingDay', { ...drive, driveBonusSen: -1 })))
      .toEqual({ status: 400, body: { message: 'The drive bonus can’t be below RM 0.00.' } });
    const saved = await put(hana, 'trainingDay', drive);
    expect(saved.status).toBe(200);
    expect((await read(ann)).body.cards.trainingDay.driveBonusSen).toBe(7500);
    // The old allowance stays in the stored row but never goes out: not in the save's reply, nor in what staff or HR read.
    for (const [what, reply] of [['the save', saved], ['staff', await read(ann)], ['HR', await read(hana)]] as const) {
      expect(JSON.stringify(reply.body), what).not.toContain('perDaySen');
    }
    expect((await put(hana, 'trainingDay', { ...drive, driveBonusSen: 0 })).status).toBe(200);
    expect((await stored() as { trainingDay: { perDaySen: number } }).trainingDay.perDaySen, 'the old daily allowance, as saved').toBe(2500);
  });

  it('refuses writing Grow my pay through the general settings save with 409 — only its own save checks each card', async () => {
    const r = await ada.call('PATCH', `/api/settings/${GROW_MY_PAY_SETTING}`, { value: { promotion: { appraisalRequired: 1 } } });
    expect([r.status, r.body.message]).toEqual([409, 'This page is out of date. Reload it and try again.']);
    expect(await stored()).toBeNull();
    expect((await read(ann)).body.cards.promotion.appraisalRequired).toBe(75);
  });
});

describe('Grow my pay — the promotion check uses the promotion card (BR-GMP-8, 9; AC-GMP-5, 6)', () => {
  /** Ann's average this year: one appraisal this month. */
  const appraise = (score: number) => {
    const { year, month } = currentMalaysiaMonth();
    return db.insert(teacherAppraisals).values({ id: `ta-${score}`, teacherId: 't-ann', year, month, score, createdAt: NOW, updatedAt: NOW });
  };
  const career = async () => {
    const r = await ann.call('GET', '/api/teachers/t-ann/career-page');
    expect(r.status).toBe(200);
    return r.body as { readiness: { appraisal: { required: number; met: boolean }; supervisorApproval: { required: boolean }; blockers: string[] }; nextPositionRequirements: string[] };
  };

  it('asks for 75% and no supervisor’s approval before anything is saved', async () => {
    await appraise(72);
    const c = await career();
    expect(c.readiness.appraisal).toMatchObject({ required: 75, met: false });
    expect(c.readiness.supervisorApproval.required).toBe(false);
    expect(c.readiness.blockers).toContain('Average appraisal below 75% (currently 72%)');
    expect(c.readiness.blockers.filter(b => /Supervisor/i.test(b))).toEqual([]);
    expect(c.nextPositionRequirements).toContain('Appraisal score ≥ 75%');
    expect(c.nextPositionRequirements).not.toContain('Supervisor approval');
  });

  it('uses the saved mark — 72% meets 70% — and drops the supervisor gate, its blocker and its line, when it’s switched off', async () => {
    await appraise(72);
    expect((await put(hana, 'promotion', PROMOTION_70)).status).toBe(200);
    const c = await career();
    expect(c.readiness.appraisal).toMatchObject({ required: 70, met: true });
    expect(c.readiness.supervisorApproval.required).toBe(false);
    expect(c.readiness.blockers.filter(b => /appraisal|Supervisor/i.test(b))).toEqual([]);
    expect(c.nextPositionRequirements).toContain('Appraisal score ≥ 70%');
    expect(c.nextPositionRequirements).not.toContain('Supervisor approval');
  });

  it('shows 69% as below a 70% mark, and keeps the supervisor gate while it’s on', async () => {
    await appraise(69);
    expect((await put(hana, 'promotion', { ...PROMOTION_70, needsSupervisorApproval: true })).status).toBe(200);
    const c = await career();
    expect(c.readiness.appraisal).toMatchObject({ required: 70, met: false });
    expect(c.readiness.blockers).toContain('Average appraisal below 70% (currently 69%)');
    expect(c.readiness.blockers).toContain('Supervisor approval pending');
    expect(c.nextPositionRequirements).toContain('Supervisor approval');
  });
});

describe('Promotion check — required missions (user, 2026-12-29)', () => {
  const LATER = new Date('2020-01-02T00:00:00Z');
  const appraise = (score: number) => {
    const { year, month } = currentMalaysiaMonth();
    return db.insert(teacherAppraisals).values({ id: `ta-m-${score}`, teacherId: 't-ann', year, month, score, createdAt: NOW, updatedAt: NOW });
  };
  const mission = (id: string, required: boolean, positionId = 'p-jr') =>
    ({ id, positionId, title: `Mission ${id}`, category: 'TEACHING', required, createdAt: NOW, updatedAt: NOW });
  const done = (missionId: string) =>
    ({ id: `tmp-${missionId}`, teacherId: 't-ann', missionId, status: 'COMPLETED' as const, createdAt: NOW, updatedAt: LATER });
  const career = async () => {
    const r = await ann.call('GET', '/api/teachers/t-ann/career-page');
    expect(r.status).toBe(200);
    return r.body as { readiness: { missions: { completed: number; total: number; met: boolean }; blockers: string[] }; nextPositionRequirements: string[] };
  };

  it('counts the missions as met, with no blocker and no missions line, when the position has no required missions', async () => {
    await appraise(80);
    // Optional ones, and required ones for another rank, don't count.
    await db.insert(careerMissions).values([mission('m-opt', false), mission('m-sr', true, 'p-sr')] as never);
    const c = await career();
    expect(c.readiness.missions).toMatchObject({ completed: 0, total: 0, met: true });
    expect(c.readiness.blockers.filter(b => /mission/i.test(b))).toEqual([]);
    expect(c.nextPositionRequirements.some(l => /mission/i.test(l))).toBe(false);
    expect(c.nextPositionRequirements[0]).toBe('Appraisal score ≥ 75%');
  });

  it('still needs every required mission once the position has some — 1 of 2 done isn’t met, 2 of 2 is', async () => {
    await appraise(80);
    await db.insert(careerMissions).values([mission('m-1', true), mission('m-2', true), mission('m-opt', false)] as never);
    await db.insert(teacherMissionProgress).values([done('m-1'), done('m-opt')] as never);
    const half = await career();
    expect(half.readiness.missions).toMatchObject({ completed: 1, total: 2, met: false });
    expect(half.readiness.blockers).toContain('1 required mission incomplete');
    expect(half.nextPositionRequirements).toContain('Complete all 2 required Junior EI missions');
    await db.insert(teacherMissionProgress).values([done('m-2')] as never);
    const all = await career();
    expect(all.readiness.missions).toMatchObject({ completed: 2, total: 2, met: true });
    expect(all.readiness.blockers.filter(b => /mission/i.test(b))).toEqual([]);
    expect(all.nextPositionRequirements).toContain('Complete all 2 required Junior EI missions');
  });
});
