import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  notifications, pointsRewardItems, pointsTransactions, rewardRedemptions, teacherRewardGoals, teachers, users,
} from '../../db/schema.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Who may spend someone's points, over real HTTP, through the real login (points-rewards.md BR-PTS-13, 17, 33, AC-PTS-21;
// ADR 0037). Redeeming, setting or clearing the goal and marking the points seen are the person's own — never their
// manager's, HR's or an admin's on their behalf. Those people may still read the balance, goal and redemptions.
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
  await resetTables(teacherRewardGoals, rewardRedemptions, pointsTransactions, pointsRewardItems, notifications, users, teachers);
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

// Mia and Ada each start with 500 points, Mia with the picture book as her goal, and nobody has marked their points seen.
beforeEach(async () => {
  await resetTables(teacherRewardGoals, rewardRedemptions, pointsTransactions, notifications);
  await db.update(teachers).set({ pointsLastSeenAt: null });
  await db.insert(pointsTransactions).values(['t-member', 't-ada'].map(teacherId => ({
    id: `start-${teacherId}`, teacherId, kind: 'earned' as const, label: 'Great term', delta: 500, balanceAfter: 500, date: '2026-01-02', createdAt: NOW,
  })));
  await db.insert(teacherRewardGoals).values({ teacherId: 't-member', rewardId: 'r-book', setAt: '2026-01-02', updatedAt: NOW });
});
afterAll(async () => { await server?.close(); await pool.end(); });

/** The four ways to spend someone's points: redeem, set the goal, clear the goal, mark the points seen. */
const spend = (who: Caller, teacherId: string) => ({
  redeem: () => who.call('POST', `/api/teachers/${teacherId}/rewards/redeem`, { rewardId: 'r-coffee' }),
  setGoal: () => who.call('PUT', `/api/teachers/${teacherId}/points/goal`, { rewardId: 'r-coffee' }),
  clearGoal: () => who.call('DELETE', `/api/teachers/${teacherId}/points/goal`),
  seen: () => who.call('POST', `/api/teachers/${teacherId}/points/seen`),
});

/** Everything spending could change about someone: their ledger, their redemptions, their goal and when they last saw their points. */
const stateOf = async (teacherId: string) => ({
  ledger: (await db.select().from(pointsTransactions).where(eq(pointsTransactions.teacherId, teacherId))).map(r => `${r.kind} ${r.delta}`).sort(),
  redemptions: (await db.select().from(rewardRedemptions).where(eq(rewardRedemptions.teacherId, teacherId))).map(r => r.rewardId),
  goal: (await db.select().from(teacherRewardGoals).where(eq(teacherRewardGoals.teacherId, teacherId))).map(g => g.rewardId),
  seenAt: (await db.select({ at: teachers.pointsLastSeenAt }).from(teachers).where(eq(teachers.id, teacherId)))[0].at,
});
const UNTOUCHED = { ledger: ['earned 500'], redemptions: [], goal: ['r-book'], seenAt: null };

/** Tries all four on Mia's points as `who`; each must be refused with the owner-only message, and nothing may change. */
async function expectAllRefused(who: Caller) {
  const s = spend(who, 't-member');
  expect(await s.redeem(), 'redeem').toEqual(OWNER_ONLY);
  expect(await s.setGoal(), 'set goal').toEqual(OWNER_ONLY);
  expect(await s.clearGoal(), 'clear goal').toEqual(OWNER_ONLY);
  expect(await s.seen(), 'seen').toEqual(OWNER_ONLY);
  expect(await stateOf('t-member')).toEqual(UNTOUCHED);
}

describe('Spending points — nobody but the person themselves (AC-PTS-21)', () => {
  it('refuses a manager in the reporting line redeeming, setting or clearing the goal, or marking points seen for someone in their team', async () => {
    await expectAllRefused(lead);
  });

  it('refuses an HR Manager (whole-school HR) redeeming, setting or clearing the goal, or marking points seen for a staff member', async () => {
    await expectAllRefused(hope);
  });

  it('refuses an admin redeeming, setting or clearing the goal, or marking points seen for a staff member', async () => {
    await expectAllRefused(ada);
  });

  it('still lets the manager, the HR Manager and an admin see the staff member’s balance, goal and redemptions', async () => {
    await db.insert(rewardRedemptions).values({
      id: 'rd-mia', teacherId: 't-member', rewardId: 'r-coffee', label: 'Coffee treat', icon: 'mug', pointsSpent: 80,
      redemptionCode: 'RDM-260102-AAAA', redeemedDate: '2026-01-02', createdAt: NOW, updatedAt: NOW,
    });
    for (const [name, who] of [['manager', lead], ['HR Manager', hope], ['admin', ada]] as const) {
      const points = await who.call('GET', '/api/teachers/t-member/points');
      expect(points.status, `${name} points`).toBe(200);
      expect(points.body.balance.current, `${name} balance`).toBe(500);
      expect(points.body.goal, `${name} goal`).toEqual({ rewardId: 'r-book', setAt: '2026-01-02' });
      const rewards = await who.call('GET', '/api/teachers/t-member/rewards');
      expect(rewards.status, `${name} rewards`).toBe(200);
      expect(rewards.body.map((r: { id: string }) => r.id), `${name} rewards`).toEqual(['rd-mia']);
    }
  });
});

describe('Spending points — the person themselves', () => {
  it('lets a staff member redeem, set and clear their goal, and mark their points seen', async () => {
    const s = spend(mia, 't-member');
    const redeemed = await s.redeem();
    expect(redeemed.status).toBe(201);
    expect(redeemed.body).toMatchObject({ teacherId: 't-member', rewardId: 'r-coffee', pointsSpent: 80 });
    expect((await s.setGoal()).status).toBe(200);
    expect((await stateOf('t-member')).goal).toEqual(['r-coffee']);
    expect((await s.clearGoal()).status).toBe(200);
    expect((await s.seen()).status).toBe(200);
    const after = await stateOf('t-member');
    expect(after).toMatchObject({ ledger: ['earned 500', 'redeemed -80'], redemptions: ['r-coffee'], goal: [] });
    expect(after.seenAt).not.toBeNull();
  });

  it('lets an admin who is on the staff list do all four on their own points', async () => {
    const s = spend(ada, 't-ada');
    expect((await s.redeem()).status).toBe(201);
    expect((await s.setGoal()).status).toBe(200);
    expect((await stateOf('t-ada')).goal).toEqual(['r-coffee']);
    expect((await s.clearGoal()).status).toBe(200);
    expect((await s.seen()).status).toBe(200);
    const after = await stateOf('t-ada');
    expect(after).toMatchObject({ ledger: ['earned 500', 'redeemed -80'], redemptions: ['r-coffee'], goal: [] });
    expect(after.seenAt).not.toBeNull();
  });

  it('sets the goal once when it’s chosen twice at the same moment, without an error', async () => {
    // A double tap: both requests run together. Repeated a few times from no goal, so the two really do overlap.
    for (let round = 1; round <= 5; round++) {
      await resetTables(teacherRewardGoals);
      const replies = await Promise.all([spend(mia, 't-member').setGoal(), spend(mia, 't-member').setGoal()]);
      expect(replies.map(r => r.status), `round ${round}`).toEqual([200, 200]);
      expect(await db.select().from(teacherRewardGoals), `round ${round}`).toEqual([
        expect.objectContaining({ teacherId: 't-member', rewardId: 'r-coffee' }),
      ]);
    }
  });
});
