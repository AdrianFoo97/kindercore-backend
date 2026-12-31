import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoleViews, authRoles, notifications, pointsTransactionChanges, pointsTransactions, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Who may correct or remove a grant or a deduction, and read the correction log — over real HTTP, through the real
// login (points-rewards.md BR-PTS-8, 36, 115; AC-PTS-26, 133; ADR 0042). Correcting is the same people as granting: a
// holder of "Grant points" above the person in the reporting line (pointsCorrector checks the function, then the
// controller the line on whose row it is), and admins. Whole-school HR alone is no longer enough. Never on your own points,
// admins included; never for someone whose Last Working Day has passed. The log is whole-school HR's and admins' (wholeSchoolHr).
//
//   Hope HR (t-hope, built-in HR Manager: whole-school HR + "Grant points"; nobody below her)
//   Wes Wide (t-wes, school-built: HR module + "See every staff member", no "Grant points")
//   Lee Lead (t-lead, built-in Team Lead — grants points to his own team) ← Mia Member (t-member)
//   Tia Teacher (t-tia, no access role, reports to nobody), Ada Admin (t-ada, an admin on the staff list), Lea Leaver (t-left, left in January).

const NOW = new Date('2026-01-01T00:00:00Z');
const teacher = (id: string, name: string, reportsToTeacherId: string | null = null, resignedAt: Date | null = null) =>
  ({ id, name, color: '#7c3aed', reportsToTeacherId, resignedAt, createdAt: NOW, updatedAt: NOW });
const NOT_A_CORRECTOR = { status: 403, body: { message: 'Granting happiness points isn’t part of your access.' } };
const MIA_NOT_IN_TEAM = { status: 403, body: { message: 'Mia isn’t in your team. Only Mia’s managers or an admin can change Mia’s happiness points.' } };
const TIA_ADMIN_ONLY = { status: 403, body: { message: 'Nobody is set above Tia, so only an admin can change Tia’s happiness points.' } };
const NOT_YOUR_OWN = { status: 403, body: { message: 'You can’t change your own happiness points.' } };

let server: LiveServer;
let hope: Caller;
let wes: Caller;
let lead: Caller;
let tia: Caller;
let ada: Caller;

beforeAll(async () => {
  await resetTables(pointsTransactionChanges, pointsTransactions, notifications, userAuthRoles, authRoleViews, authRoleModules, authRoles, users, teachers);
  await db.insert(teachers).values([
    teacher('t-hope', 'Hope HR'), teacher('t-wes', 'Wes Wide'), teacher('t-lead', 'Lee Lead'), teacher('t-member', 'Mia Member', 't-lead'),
    teacher('t-tia', 'Tia Teacher'), teacher('t-ada', 'Ada Admin'), teacher('t-left', 'Lea Leaver', null, new Date('2026-01-31T00:00:00Z')),
  ]);
  // Whole-school HR without "Grant points": sees every staff member's points, may not change them.
  await db.insert(authRoles).values({ id: 'role-hr-wide', name: 'HR Officer', createdAt: NOW, updatedAt: NOW });
  await db.insert(authRoleModules).values({ id: 'arm-hr-wide', authRoleId: 'role-hr-wide', module: 'HR', createdAt: NOW });
  await db.insert(authRoleViews).values({ id: 'arv-hr-wide', authRoleId: 'role-hr-wide', view: 'HR_SEE_ALL_STAFF', createdAt: NOW });
  await db.insert(users).values([
    await activeUser({ id: 'u-hope', email: 'hope@kindertech.test', role: 'USER', teacherId: 't-hope', authRoleId: 'builtin:HR_MANAGER' }),
    await activeUser({ id: 'u-wes', email: 'wes@kindertech.test', role: 'USER', teacherId: 't-wes', authRoleId: 'role-hr-wide' }),
    await activeUser({ id: 'u-lead', email: 'lead@kindertech.test', role: 'USER', teacherId: 't-lead', authRoleId: 'builtin:TEAM_LEAD' }),
    await activeUser({ id: 'u-tia', email: 'tia@kindertech.test', role: 'USER', teacherId: 't-tia' }),
    await activeUser({ id: 'u-ada', email: 'ada@kindertech.test', role: 'ADMIN', teacherId: 't-ada' }),
  ]);
  server = await startLiveServer();
  hope = await signIn(server.base, 'hope@kindertech.test', PASSWORD);
  wes = await signIn(server.base, 'wes@kindertech.test', PASSWORD);
  lead = await signIn(server.base, 'lead@kindertech.test', PASSWORD);
  tia = await signIn(server.base, 'tia@kindertech.test', PASSWORD);
  ada = await signIn(server.base, 'ada@kindertech.test', PASSWORD);
}, 120_000);
beforeEach(async () => {
  await resetTables(pointsTransactionChanges, pointsTransactions);
  // One 50-point grant on each person's points.
  await db.insert(pointsTransactions).values(['t-hope', 't-member', 't-tia', 't-ada', 't-left'].map(teacherId => ({
    id: `${teacherId}-g1`, teacherId, kind: 'earned' as const, label: 'Great week', delta: 50, balanceAfter: 50, date: '2026-01-05', createdAt: NOW,
  })));
});
afterAll(async () => { await server?.close(); await pool.end(); });

const correct = (who: Caller, teacherId: string) => who.call('PATCH', `/api/transactions/${teacherId}-g1`, { amount: 40, reason: 'Entered wrongly' });
const remove = (who: Caller, teacherId: string) => who.call('POST', `/api/transactions/${teacherId}-g1/remove`, { reason: 'Entered wrongly' });
/** Each grant as 'teacher amount', and how many corrections are logged. */
const state = async () => ({
  ledger: (await db.select().from(pointsTransactions)).map(r => `${r.teacherId} ${r.delta}`).sort(),
  logged: (await db.select().from(pointsTransactionChanges)).length,
});
const untouched = { ledger: ['t-ada 50', 't-hope 50', 't-left 50', 't-member 50', 't-tia 50'], logged: 0 };

describe('Correcting points — from above in the reporting line, and admins (ADR 0042)', () => {
  it('lets a Team Lead correct and remove a grant of someone below them (AC-PTS-133)', async () => {
    expect((await correct(lead, 't-member')).status).toBe(200);
    expect(await state()).toEqual({ ledger: ['t-ada 50', 't-hope 50', 't-left 50', 't-member 40', 't-tia 50'], logged: 1 });
    expect((await remove(lead, 't-member')).status).toBe(200);
    expect(await state()).toEqual({ ledger: ['t-ada 50', 't-hope 50', 't-left 50', 't-tia 50'], logged: 2 });
  });

  it('refuses whole-school HR holding “Grant points” correcting or removing a grant outside their own line — nothing changes and nothing is logged (AC-PTS-133)', async () => {
    expect(await correct(hope, 't-member')).toEqual(MIA_NOT_IN_TEAM);
    expect(await remove(hope, 't-member')).toEqual(MIA_NOT_IN_TEAM);
    expect(await correct(hope, 't-tia')).toEqual(TIA_ADMIN_ONLY);
    expect(await remove(hope, 't-tia')).toEqual(TIA_ADMIN_ONLY);
    // A Team Lead outside his own line is refused the same way.
    expect(await correct(lead, 't-tia')).toEqual(TIA_ADMIN_ONLY);
    expect(await state()).toEqual(untouched);
  });

  it('lets an admin correct and remove someone else’s grant', async () => {
    expect((await correct(ada, 't-member')).status).toBe(200);
    expect((await remove(ada, 't-tia')).status).toBe(200);
    expect((await state()).logged).toBe(2);
  });

  it('refuses whole-school HR without “Grant points” and a teacher — nothing changes and nothing is logged', async () => {
    for (const [name, who] of [['whole-school HR, no “Grant points”', wes], ['teacher', tia]] as const) {
      expect(await correct(who, 't-member'), name).toEqual(NOT_A_CORRECTOR);
      expect(await remove(who, 't-member'), name).toEqual(NOT_A_CORRECTOR);
    }
    expect(await state()).toEqual(untouched);
  });
});

describe('Correcting points — never your own, never someone who has left', () => {
  it('refuses whole-school HR, and an admin on the staff list, correcting or removing a grant on their own points — nothing is logged (AC-PTS-26)', async () => {
    expect(await correct(hope, 't-hope')).toEqual(NOT_YOUR_OWN);
    expect(await remove(hope, 't-hope')).toEqual(NOT_YOUR_OWN);
    expect(await correct(ada, 't-ada')).toEqual(NOT_YOUR_OWN);
    expect(await remove(ada, 't-ada')).toEqual(NOT_YOUR_OWN);
    expect(await state()).toEqual(untouched);
  });

  it('refuses correcting or removing the points of someone whose Last Working Day has passed — even for an admin — and nothing is logged', async () => {
    const left = { status: 403, body: { message: 'Lea Leaver has left, so their happiness points can’t change.' } };
    for (const who of [hope, ada]) {
      expect(await correct(who, 't-left')).toEqual(left);
      expect(await remove(who, 't-left')).toEqual(left);
    }
    expect(await state()).toEqual(untouched);
  });

  it('no longer has a way to delete a ledger row outright — a removal needs the POST with its reason', async () => {
    const r = await hope.call('DELETE', '/api/transactions/t-member-g1');
    expect(r.status).toBe(404);
    expect(await state()).toEqual(untouched);
  });
});

describe('The correction log — whole-school HR and admins only', () => {
  it('opens a person’s correction log for whole-school HR (with or without “Grant points”) and admins, and refuses a Team Lead and a teacher', async () => {
    expect((await correct(lead, 't-member')).status).toBe(200);
    for (const [name, who] of [['HR Manager', hope], ['whole-school HR, no “Grant points”', wes], ['admin', ada]] as const) {
      const r = await who.call('GET', '/api/teachers/t-member/points/changes');
      expect(r.status, name).toBe(200);
      expect(r.body, name).toMatchObject([{ action: 'corrected', oldDelta: 50, newDelta: 40, reason: 'Entered wrongly', changedByName: expect.any(String) }]);
    }
    for (const [name, who] of [['Team Lead', lead], ['teacher', tia]] as const) {
      expect(await who.call('GET', '/api/teachers/t-member/points/changes'), name).toEqual({ status: 403, body: { message: 'That’s for whole-school HR.' } });
    }
  });

  it('answers 404 for someone who isn’t on the staff list', async () => {
    expect(await hope.call('GET', '/api/teachers/t-nobody/points/changes')).toEqual({ status: 404, body: { message: 'This staff member is no longer there.' } });
  });
});
