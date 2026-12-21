import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  notifications, pointsRewardItems, pointsTransactions, rewardRedemptions, teachers, users,
} from '../../db/schema.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Who may spend someone's points, over real HTTP, through the real login (points-rewards.md BR-PTS-13, 17, 33, AC-PTS-21;
// ADR 0037). Redeeming and marking the points seen are the person's own — never their manager's, HR's or an admin's on
// their behalf. Those people may still read the balance and redemptions. There is no reward goal any more (BR-PTS-76,
// AC-PTS-74): the points reply carries none, and asking to set or clear one is refused, even for the owner.
//
//   Lee Lead (t-lead, built-in Team Lead)  ← Mia Member (t-member, signs in herself)
//   Hope HR (t-hope, built-in HR Manager — whole-school HR), Ada Admin (t-ada, an admin on the staff list).

const NOW = new Date('2026-01-01T00:00:00Z');
const teacher = (id: string, name: string, reportsToTeacherId: string | null = null) =>
  ({ id, name, color: '#7c3aed', reportsToTeacherId, createdAt: NOW, updatedAt: NOW });
const OWNER_ONLY = { status: 403, body: { message: 'Only the person themselves can change this.' } };

let server: LiveServer;
let mia: Caller;
let lead: Caller;
let hope: Caller;
let ada: Caller;

beforeAll(async () => {
  await resetTables(rewardRedemptions, pointsTransactions, pointsRewardItems, notifications, users, teachers);
  await db.insert(teachers).values([
    teacher('t-lead', 'Lee Lead'), teacher('t-member', 'Mia Member', 't-lead'),
    teacher('t-hope', 'Hope HR'), teacher('t-ada', 'Ada Admin'),
  ]);
  await db.insert(pointsRewardItems).values([
    { id: 'r-coffee', icon: 'mug', label: 'Coffee treat', cost: 80, createdAt: NOW, updatedAt: NOW },
    { id: 'r-book', icon: 'book', label: 'Picture book', cost: 150, createdAt: NOW, updatedAt: NOW },
  ]);
  await db.insert(users).values([
    await activeUser({ id: 'u-member', email: 'mia@kindertech.test', role: 'USER', teacherId: 't-member' }),
    await activeUser({ id: 'u-lead', email: 'lead@kindertech.test', role: 'USER', teacherId: 't-lead', authRoleId: 'builtin:TEAM_LEAD' }),
    await activeUser({ id: 'u-hope', email: 'hope@kindertech.test', role: 'USER', teacherId: 't-hope', authRoleId: 'builtin:HR_MANAGER' }),
    await activeUser({ id: 'u-ada', email: 'ada@kindertech.test', role: 'ADMIN', teacherId: 't-ada' }),
  ]);
  server = await startLiveServer();
  mia = await signIn(server.base, 'mia@kindertech.test', PASSWORD);
  lead = await signIn(server.base, 'lead@kindertech.test', PASSWORD);
  hope = await signIn(server.base, 'hope@kindertech.test', PASSWORD);
  ada = await signIn(server.base, 'ada@kindertech.test', PASSWORD);
}, 120_000);

// Mia and Ada each start with 500 points, and nobody has marked their points seen.
beforeEach(async () => {
  await resetTables(rewardRedemptions, pointsTransactions, notifications);
  await db.update(teachers).set({ pointsLastSeenAt: null });
  await db.insert(pointsTransactions).values(['t-member', 't-ada'].map(teacherId => ({
    id: `start-${teacherId}`, teacherId, kind: 'earned' as const, label: 'Great term', delta: 500, balanceAfter: 500, date: '2026-01-02', createdAt: NOW,
  })));
});
afterAll(async () => { await server?.close(); await pool.end(); });

/** The two ways to spend someone's points: redeem, mark the points seen. */
const spend = (who: Caller, teacherId: string) => ({
  redeem: () => who.call('POST', `/api/teachers/${teacherId}/rewards/redeem`, { rewardId: 'r-coffee', cost: 80 }),
  seen: () => who.call('POST', `/api/teachers/${teacherId}/points/seen`),
});

/** Everything spending could change about someone: their ledger, their redemptions and when they last saw their points. */
const stateOf = async (teacherId: string) => ({
  ledger: (await db.select().from(pointsTransactions).where(eq(pointsTransactions.teacherId, teacherId))).map(r => `${r.kind} ${r.delta}`).sort(),
  redemptions: (await db.select().from(rewardRedemptions).where(eq(rewardRedemptions.teacherId, teacherId))).map(r => r.rewardId),
  seenAt: (await db.select({ at: teachers.pointsLastSeenAt }).from(teachers).where(eq(teachers.id, teacherId)))[0].at,
});
const UNTOUCHED = { ledger: ['earned 500'], redemptions: [], seenAt: null };

/** Tries both on Mia's points as `who`; each must be refused with the owner-only message, and nothing may change. */
async function expectAllRefused(who: Caller) {
  const s = spend(who, 't-member');
  expect(await s.redeem(), 'redeem').toEqual(OWNER_ONLY);
  expect(await s.seen(), 'seen').toEqual(OWNER_ONLY);
  expect(await stateOf('t-member')).toEqual(UNTOUCHED);
}

describe('Spending points — nobody but the person themselves (AC-PTS-21)', () => {
  it('refuses a manager in the reporting line redeeming or marking points seen for someone in their team', async () => {
    await expectAllRefused(lead);
  });

  it('refuses an HR Manager (whole-school HR) redeeming or marking points seen for a staff member', async () => {
    await expectAllRefused(hope);
  });

  it('refuses an admin redeeming or marking points seen for a staff member', async () => {
    await expectAllRefused(ada);
  });

  it('still lets the manager, the HR Manager and an admin see the staff member’s balance and redemptions', async () => {
    await db.insert(rewardRedemptions).values({
      id: 'rd-mia', teacherId: 't-member', rewardId: 'r-coffee', label: 'Coffee treat', icon: 'mug', pointsSpent: 80,
      redemptionCode: 'RDM-260102-AAAA', redeemedDate: '2026-01-02', createdAt: NOW, updatedAt: NOW,
    });
    for (const [name, who] of [['manager', lead], ['HR Manager', hope], ['admin', ada]] as const) {
      const points = await who.call('GET', '/api/teachers/t-member/points');
      expect(points.status, `${name} points`).toBe(200);
      expect(points.body.balance.current, `${name} balance`).toBe(500);
      const rewards = await who.call('GET', '/api/teachers/t-member/rewards');
      expect(rewards.status, `${name} rewards`).toBe(200);
      expect(rewards.body.map((r: { id: string }) => r.id), `${name} rewards`).toEqual(['rd-mia']);
    }
  });
});

describe('Spending points — the person themselves', () => {
  it('lets a staff member redeem and mark their points seen', async () => {
    const s = spend(mia, 't-member');
    const redeemed = await s.redeem();
    expect(redeemed.status).toBe(201);
    expect(redeemed.body).toMatchObject({ teacherId: 't-member', rewardId: 'r-coffee', pointsSpent: 80 });
    expect((await s.seen()).status).toBe(200);
    const after = await stateOf('t-member');
    expect(after).toMatchObject({ ledger: ['earned 500', 'redeemed -80'], redemptions: ['r-coffee'] });
    expect(after.seenAt).not.toBeNull();
  });

  it('lets an admin who is on the staff list do both on their own points', async () => {
    const s = spend(ada, 't-ada');
    expect((await s.redeem()).status).toBe(201);
    expect((await s.seen()).status).toBe(200);
    const after = await stateOf('t-ada');
    expect(after).toMatchObject({ ledger: ['earned 500', 'redeemed -80'], redemptions: ['r-coffee'] });
    expect(after.seenAt).not.toBeNull();
  });
});

describe('There is no reward goal (BR-PTS-76, AC-PTS-74)', () => {
  it('sends no goal with the points — to the person themselves or anyone reading them', async () => {
    for (const [name, who] of [['the person', mia], ['manager', lead], ['HR Manager', hope], ['admin', ada]] as const) {
      const points = await who.call('GET', '/api/teachers/t-member/points');
      expect(points.status, name).toBe(200);
      // Exactly these, and no goal: the balance, when they last saw it, whose points (display name), and (B10, for HR's page
      // of one person) their real name, position, branches, Last Working Day, whether they've left, and what the reader may do.
      expect(Object.keys(points.body).sort(), name).toEqual([
        'balance', 'branchNames', 'fullName', 'hasLeft', 'lastWorkingDay', 'name', 'pointsLastSeenAt', 'positionName', 'viewer',
      ]);
    }
  });

  it('refuses the person themselves setting or clearing a goal (the address no longer exists), and nothing is stored', async () => {
    expect((await mia.call('PUT', '/api/teachers/t-member/points/goal', { rewardId: 'r-coffee' })).status, 'set').toBe(404);
    expect((await mia.call('DELETE', '/api/teachers/t-member/points/goal')).status, 'clear').toBe(404);
    expect(await stateOf('t-member')).toEqual(UNTOUCHED);
    // …and there is nowhere left to keep a goal.
    const [goalTable] = await pool.query("SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'TeacherRewardGoal'");
    expect(goalTable).toEqual([]);
    expect((await mia.call('GET', '/api/teachers/t-member/points')).body).not.toHaveProperty('goal');
  });
});
