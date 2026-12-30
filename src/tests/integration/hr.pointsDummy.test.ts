import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach, vi } from 'vitest';
import { eq, like } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  notifications, pointsEarningRules, pointsRewardItems, pointsTransactionChanges, pointsTransactions, rewardRedemptions, teachers, users,
} from '../../db/schema.js';
import { grantPoints } from '../../controllers/points.controller.js';
import { redeemReward } from '../../controllers/redemptions.controller.js';
import { replaceDummyPoints } from '../../services/pointsDummy.service.js';
import { DUMMY_BY_NAME, DUMMY_CANCEL_REASON, DUMMY_CREATED_BY, OPENING_LABEL, dummyPointsMessage } from '../../services/pointsDummy.logic.js';
import { replayBalances } from '../../services/points.logic.js';
import { malaysiaDate } from '../../services/staffAccess.service.js';
import { resetTables } from './testDb.js';
import { reqWith, res } from './http.js';
import { anonymous, signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Settings → Test → Seed dummy points (FB-102): fills last month and this month with points, a few deductions and
// redemptions, so the Leaderboard, Rewards and HR's screens have something to show on dev and the test site. Admins
// only, and only where the test tools are on (TEST_RUNNER_ENABLED=true) — never production. A second run replaces only
// its own rows: real grants, redemptions and their ids stay, and no running balance ever goes below zero (BR-PTS-3).

const NOW = new Date('2026-01-01T00:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const HR = { id: 'u-hr', email: 'hr@kindertech.test', role: 'ADMIN', teacherId: null };
const NO_STAFF = 'No current staff to give happiness points to. Add staff first.';
const NO_REWARDS = 'No rewards on offer (active and in stock), so no redemptions.';

const teacher = (id: string, extra: Partial<typeof teachers.$inferInsert> = {}): typeof teachers.$inferInsert =>
  ({ id, name: id, color: '#7c3aed', createdAt: NOW, updatedAt: NOW, ...extra });
/** Three current staff, a leaver whose Last Working Day has passed, and someone switched off. */
const staffRows = () => [
  teacher('t-1'), teacher('t-2'), teacher('t-3'),
  teacher('t-left', { resignedAt: new Date(Date.now() - 30 * DAY) }),
  teacher('t-off', { isActive: false }),
];
const reward = (id: string, cost: number, extra: Partial<typeof pointsRewardItems.$inferInsert> = {}): typeof pointsRewardItems.$inferInsert =>
  ({ id, icon: 'gift', label: id, cost, createdAt: NOW, updatedAt: NOW, ...extra });

let server: LiveServer;
let admin: Caller;
let hrManager: Caller;
let staff: Caller;

beforeAll(async () => {
  await resetTables(users, teachers);
  await db.insert(teachers).values(staffRows());
  await db.insert(users).values([
    await activeUser({ id: 'u-ada', email: 'ada@kindertech.test', role: 'ADMIN' }),
    await activeUser({ id: 'u-hope', email: 'hope@kindertech.test', role: 'USER', authRoleId: 'builtin:HR_MANAGER' }),
    await activeUser({ id: 'u-tina', email: 'tina@kindertech.test', role: 'USER', teacherId: 't-1' }),
  ]);
  server = await startLiveServer();
  admin = await signIn(server.base, 'ada@kindertech.test', PASSWORD);
  hrManager = await signIn(server.base, 'hope@kindertech.test', PASSWORD);
  staff = await signIn(server.base, 'tina@kindertech.test', PASSWORD);
}, 120_000);

beforeEach(async () => {
  vi.stubEnv('TEST_RUNNER_ENABLED', 'true');
  await resetTables(notifications, pointsTransactionChanges, pointsTransactions, rewardRedemptions, pointsRewardItems, pointsEarningRules, teachers);
  await db.insert(teachers).values(staffRows());
  await db.insert(pointsRewardItems).values([
    reward('r-mug', 10),
    reward('r-sold-out', 1, { stock: 'out' }),
    reward('r-retired', 1, { active: false }),
  ]);
});
afterEach(() => { vi.unstubAllEnvs(); });
afterAll(async () => { await server?.close(); await pool.end(); });

const seed = () => admin.call('POST', '/api/points/seed-dummy');
const ledgerRows = () => db.select().from(pointsTransactions);
const dummyRows = async () => (await ledgerRows()).filter(r => r.createdBy === DUMMY_CREATED_BY);
const dummyRedemptions = () => db.select().from(rewardRedemptions).where(like(rewardRedemptions.redemptionCode, 'DMY-%'));
/** Everything in the points tables, for "nothing changed". */
const snapshot = async () => ({
  ledger: (await ledgerRows()).sort((a, b) => a.id.localeCompare(b.id)),
  redemptions: (await db.select().from(rewardRedemptions)).sort((a, b) => a.id.localeCompare(b.id)),
  changes: (await db.select().from(pointsTransactionChanges)).sort((a, b) => a.id.localeCompare(b.id)),
});

/** A real grant, through the real grant action (HR, today). */
async function realGrant(teacherId: string, amount: number) {
  const r = res();
  await grantPoints(reqWith({ params: { teacherId }, body: { amount, label: 'Great parent feedback' }, user: HR }), r);
  expect(r.statusCode).toBe(201);
  return r.body as { id: string };
}
/** A real redemption of the 10-point mug, by the staff member themselves (BR-PTS-33). */
async function realRedeem(teacherId: string, rewardId: string) {
  const r = res();
  await redeemReward(reqWith({ params: { teacherId }, body: { rewardId, cost: 10 }, user: { ...HR, id: `u-${teacherId}`, role: 'USER', teacherId } }), r);
  expect(r.statusCode).toBe(201);
  return r.body as { id: string };
}
/** A row as an earlier dummy run left it. */
async function earlierDummyGrant(id: string, teacherId: string, delta: number, date: string) {
  await db.insert(pointsTransactions).values({
    id, teacherId, kind: 'earned', label: 'Parent compliment', delta, balanceAfter: delta, date,
    createdBy: DUMMY_CREATED_BY, note: 'Dummy data (Settings → Test)', createdAt: new Date(`${date}T02:00:00Z`),
  });
}

/** Every ledger: no running balance below zero, and each one is what replaying the ledger in order gives. */
async function expectLedgersSound() {
  const rows = await ledgerRows();
  for (const r of rows) expect(r.balanceAfter, `${r.teacherId} ${r.label} ${r.date}`).toBeGreaterThanOrEqual(0);
  for (const id of new Set(rows.map(r => r.teacherId))) {
    expect(replayBalances(rows.filter(r => r.teacherId === id)), id).toEqual([]);
  }
  // Every dummy redemption has the one ledger row that paid for it, and every paid row its redemption.
  const redemptions = await dummyRedemptions();
  const paid = rows.filter(r => r.kind === 'redeemed' && r.createdBy === DUMMY_CREATED_BY);
  expect(paid.map(r => r.redemptionId).sort()).toEqual(redemptions.map(r => r.id).sort());
  for (const red of redemptions) {
    const row = paid.find(r => r.redemptionId === red.id)!;
    expect([row.teacherId, row.delta]).toEqual([red.teacherId, -red.pointsSpent]);
  }
  // Every cancelled dummy redemption has the one refund that gave its points back, and every dummy refund its cancel.
  const refunds = rows.filter(r => r.kind === 'refunded' && r.createdBy === DUMMY_CREATED_BY);
  const cancelled = redemptions.filter(r => r.status === 'cancelled');
  expect(refunds.map(r => r.redemptionId).sort()).toEqual(cancelled.map(r => r.id).sort());
  for (const red of cancelled) {
    const row = refunds.find(r => r.redemptionId === red.id)!;
    expect([row.teacherId, row.delta]).toEqual([red.teacherId, red.pointsSpent]);
  }
}

describe('Seed dummy points — who may run it', () => {
  it('refuses anyone who isn’t an admin — HR and staff included — and writes nothing', async () => {
    expect(await hrManager.call('POST', '/api/points/seed-dummy')).toEqual({ status: 403, body: { message: 'Forbidden: Admin only' } });
    expect(await staff.call('POST', '/api/points/seed-dummy')).toEqual({ status: 403, body: { message: 'Forbidden: Admin only' } });
    expect((await anonymous(server.base).call('POST', '/api/points/seed-dummy')).status).toBe(401);
    expect(await ledgerRows()).toEqual([]);
    expect(await db.select().from(rewardRedemptions)).toEqual([]);
  });

  it('answers “not found” on a server without the test tools (production), even for an admin, and writes nothing', async () => {
    vi.stubEnv('TEST_RUNNER_ENABLED', '');
    expect(await seed()).toEqual({ status: 404, body: { message: 'Not found' } });
    vi.stubEnv('TEST_RUNNER_ENABLED', 'TRUE');
    expect((await seed()).status).toBe(404);
    expect(await ledgerRows()).toEqual([]);
    expect(await db.select().from(rewardRedemptions)).toEqual([]);
  });
});

describe('Seed dummy points — what a run writes', () => {
  it('says there is nobody to give points to when every staff member has left, and changes nothing — earlier dummy points stay', async () => {
    await resetTables(teachers);
    await db.insert(teachers).values([teacher('t-left', { resignedAt: new Date(Date.now() - 30 * DAY) }), teacher('t-off', { isActive: false })]);
    await earlierDummyGrant('old-dummy', 't-left', 40, '2026-11-02');
    await db.insert(rewardRedemptions).values({
      id: 'old-red', teacherId: 't-left', rewardId: 'r-mug', label: 'r-mug', icon: 'gift', pointsSpent: 10, status: 'pending',
      redemptionCode: 'DMY-261102-ABCD', redeemedDate: '2026-11-02', createdAt: NOW, updatedAt: NOW,
    });
    const before = await snapshot();
    expect(await seed()).toEqual({ status: 400, body: { message: NO_STAFF } });
    expect(await replaceDummyPoints()).toBe('no-staff');
    expect(await snapshot()).toEqual(before);
  });

  it('gives points to everyone who hasn’t left — someone whose last day is today included — and says what it did', async () => {
    await resetTables(teachers);
    await db.insert(teachers).values([...staffRows().filter(t => t.id !== 't-3'), teacher('t-3', { resignedAt: new Date() })]);
    await realGrant('t-1', 100); // so at least one person can afford the 10-point mug
    const reply = await seed();
    expect(reply.status).toBe(200);
    const rows = await dummyRows();
    const counts = {
      people: 3,
      grants: rows.filter(r => r.kind === 'earned' && r.label !== OPENING_LABEL).length,
      deductions: rows.filter(r => r.kind === 'deducted').length,
      redemptions: (await dummyRedemptions()).length,
      openings: 0,
    };
    expect(reply.body).toEqual({ message: dummyPointsMessage(counts), ...counts });
    expect(counts.grants).toBeGreaterThan(0);
    expect(counts.redemptions).toBeGreaterThan(0);
    // Leavers and people switched off get nothing new.
    expect(rows.some(r => r.teacherId === 't-left' || r.teacherId === 't-off')).toBe(false);
    // Only the reward on offer is redeemed, under a DMY- code, dated today.
    const today = malaysiaDate(new Date());
    for (const red of await dummyRedemptions()) {
      expect(red.rewardId).toBe('r-mug');
      expect(red.redemptionCode).toMatch(new RegExp(`^DMY-${today.replace(/-/g, '').slice(2)}-[0-9A-F]{4}$`));
      expect(red.redeemedDate).toBe(today);
    }
    for (const r of rows) expect(r.date <= today, r.date).toBe(true);
    await expectLedgersSound();
  });

  it('replaces only its own rows on a second run — real points, redemptions and their ids stay exactly as they were', async () => {
    await realGrant('t-1', 100);
    await realGrant('t-2', 30);
    await realRedeem('t-1', 'r-mug');
    const realOnly = async () => ({
      ledger: (await ledgerRows()).filter(r => r.createdBy !== DUMMY_CREATED_BY)
        .map(({ balanceAfter: _replayed, ...r }) => r).sort((a, b) => a.id.localeCompare(b.id)),
      redemptions: (await db.select().from(rewardRedemptions)).filter(r => !r.redemptionCode.startsWith('DMY-')).sort((a, b) => a.id.localeCompare(b.id)),
    });
    const real = await realOnly();
    expect(real.ledger).toHaveLength(3);
    expect(real.redemptions).toHaveLength(1);

    const first = await seed();
    const firstIds = new Set((await dummyRows()).map(r => r.id));
    const firstCount = { ledger: firstIds.size, redemptions: (await dummyRedemptions()).length };
    const second = await seed();
    expect(second).toEqual(first); // the same day: the same plan
    const secondRows = await dummyRows();
    expect({ ledger: secondRows.length, redemptions: (await dummyRedemptions()).length }).toEqual(firstCount);
    expect(secondRows.some(r => firstIds.has(r.id))).toBe(false); // every earlier dummy row was replaced
    expect(await realOnly()).toEqual(real);
    await expectLedgersSound();
  });

  it('removes HR’s refund of a dummy redemption along with it, and keeps a refund of a real one', async () => {
    await realGrant('t-1', 100);
    const realRedemption = await realRedeem('t-1', 'r-mug');
    await seed();
    const [dummy] = await dummyRedemptions();
    expect(dummy).toBeDefined();
    const refund = (id: string, teacherId: string, redemptionId: string, delta: number) => db.insert(pointsTransactions).values({
      id, teacherId, kind: 'refunded', label: 'Refund', delta, balanceAfter: 0, date: malaysiaDate(new Date()), redemptionId,
      createdBy: HR.email, createdAt: new Date(),
    });
    await refund('refund-dummy', dummy.teacherId, dummy.id, dummy.pointsSpent);
    await refund('refund-real', 't-1', realRedemption.id, 10);
    await seed();
    const ids = (await ledgerRows()).map(r => r.id);
    expect(ids).not.toContain('refund-dummy');
    expect(ids).toContain('refund-real');
    expect((await db.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, dummy.id)))).toEqual([]);
    await expectLedgersSound();
  });

  it('times today’s dummy rows after every real row of today, so a spend made from today’s real points never dips below zero', async () => {
    // A rule worth 1 point: dummy grants (at most 6) can't pay for the 10-point mug — only t-1's real 100 points of today can.
    await db.insert(pointsEarningRules).values({ id: 'rule-tiny', icon: 'star', label: 'Tidy shelf', amount: 1, createdAt: NOW, updatedAt: NOW });
    await realGrant('t-1', 100);
    expect((await seed()).status).toBe(200);
    const mine = await dummyRedemptions();
    expect(mine.map(r => r.teacherId)).toContain('t-1');
    expect((await dummyRows()).filter(r => r.kind === 'earned').every(r => r.ruleId === 'rule-tiny' && r.delta === 1)).toBe(true);
    await expectLedgersSound();
  });

  it('notes that no redemptions were made when no reward is on offer (active and in stock)', async () => {
    await resetTables(pointsRewardItems);
    await db.insert(pointsRewardItems).values([reward('r-sold-out', 1, { stock: 'out' }), reward('r-retired', 1, { active: false })]);
    await realGrant('t-1', 100);
    const reply = await seed();
    expect(reply.status).toBe(200);
    expect(reply.body).toMatchObject({ note: NO_REWARDS, redemptions: 0 });
    expect(await dummyRedemptions()).toEqual([]);
    // With a reward on offer, there is no note at all.
    await db.insert(pointsRewardItems).values(reward('r-mug', 10));
    expect((await seed()).body).not.toHaveProperty('note');
  });

  it('removes HR’s corrections of a dummy row with it on the next run, and keeps those of real rows', async () => {
    await earlierDummyGrant('old-dummy', 't-2', 40, '2026-11-02');
    const real = await realGrant('t-2', 25);
    const change = (id: string, transactionId: string) => db.insert(pointsTransactionChanges).values({
      id, transactionId, teacherId: 't-2', action: 'corrected', oldDelta: 50, newDelta: 40, oldLabel: 'x', newLabel: 'x',
      reason: 'Entered wrongly', changedByUserId: HR.id, changedByName: 'Hope HR', changedAt: NOW,
    });
    await change('change-of-dummy', 'old-dummy');
    await change('change-of-real', real.id);
    await seed();
    expect((await db.select().from(pointsTransactionChanges)).map(c => c.id)).toEqual(['change-of-real']);
    expect((await ledgerRows()).map(r => r.id)).not.toContain('old-dummy');
  });
});

describe('Seed dummy points — one redemption in each state (BR-PTS-14, 25)', () => {
  it('makes four redemptions — in the wallet, pending, delivered and cancelled — the cancelled one with its points back and why, and stamped the way HR’s screens show', async () => {
    await db.insert(teachers).values(teacher('t-4'));
    for (const id of ['t-1', 't-2', 't-3', 't-4']) await realGrant(id, 100);
    expect((await seed()).body).toMatchObject({ redemptions: 4 });
    const reds = await dummyRedemptions();
    expect(reds.map(r => r.status).sort()).toEqual(['cancelled', 'delivered', 'pending', 'redeemed']);
    const of = (status: string) => reds.find(r => r.status === status)!;
    const stamps = (r: typeof reds[number]) => ({
      cancelReason: r.cancelReason, cancelledByName: r.cancelledByName, cancelledByUserId: r.cancelledByUserId, cancelled: r.cancelledAt !== null,
      deliveredByName: r.deliveredByName, deliveredByUserId: r.deliveredByUserId, delivered: r.deliveredAt !== null, voucherCode: r.voucherCode,
    });
    const none = { cancelReason: null, cancelledByName: null, cancelledByUserId: null, cancelled: false, deliveredByName: null, deliveredByUserId: null, delivered: false, voucherCode: null };
    expect(stamps(of('redeemed'))).toEqual(none);
    expect(stamps(of('pending'))).toEqual(none);
    expect(stamps(of('delivered'))).toEqual({ ...none, deliveredByName: DUMMY_BY_NAME, delivered: true });
    expect(of('delivered').deliveredAt).toEqual(of('delivered').createdAt);
    expect(stamps(of('cancelled'))).toEqual({ ...none, cancelReason: DUMMY_CANCEL_REASON, cancelledByName: DUMMY_BY_NAME, cancelled: true });

    // The cancelled one: spent, then given back right after — so that person's balance is as if they'd never redeemed.
    const c = of('cancelled');
    const theirs = (await ledgerRows()).filter(r => r.teacherId === c.teacherId)
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.getTime() - b.createdAt.getTime());
    const [spent, back] = theirs.slice(-2);
    expect([spent.kind, spent.delta, spent.redemptionId]).toEqual(['redeemed', -c.pointsSpent, c.id]);
    expect([back.kind, back.delta, back.redemptionId, back.label]).toEqual(['refunded', c.pointsSpent, c.id, c.label]);
    expect(back.balanceAfter).toBe(spent.balanceAfter + c.pointsSpent);
    expect(back.balanceAfter).toBe(theirs.reduce((s, r) => s + r.delta, 0));
    expect(back.balanceAfter - c.pointsSpent).toBeGreaterThanOrEqual(0);
    // Everyone else's cost stays spent.
    for (const status of ['redeemed', 'pending', 'delivered']) {
      const r = of(status);
      expect((await ledgerRows()).filter(x => x.redemptionId === r.id).map(x => x.kind), status).toEqual(['redeemed']);
    }
    await expectLedgersSound();

    // A second run takes the refund away with its cancelled redemption — never a refund left behind.
    await seed();
    expect((await ledgerRows()).some(r => r.id === back.id)).toBe(false);
    await expectLedgersSound();
  });

  it('copies the reward’s RM value onto each dummy redemption, as a real one does — and none when the reward has none (BR-PTS-15, 26)', async () => {
    await db.insert(teachers).values(teacher('t-4'));
    for (const id of ['t-1', 't-2', 't-3', 't-4']) await realGrant(id, 100);
    await db.update(pointsRewardItems).set({ rmValue: '12.50' }).where(eq(pointsRewardItems.id, 'r-mug'));
    await seed();
    expect((await dummyRedemptions()).map(r => r.rmValue)).toEqual(['12.50', '12.50', '12.50', '12.50']);
    // A reward made before release, with no value yet: its dummy redemptions keep none.
    await db.update(pointsRewardItems).set({ rmValue: null }).where(eq(pointsRewardItems.id, 'r-mug'));
    await seed();
    expect((await dummyRedemptions()).map(r => r.rmValue)).toEqual([null, null, null, null]);
  });

  it('names “Dummy data” as who wrote every dummy history row — grants, redemptions and the refund — and leaves real rows’ writer as it was', async () => {
    await db.insert(teachers).values(teacher('t-4'));
    for (const id of ['t-1', 't-2', 't-3', 't-4']) await realGrant(id, 100);
    await seed();
    const rows = await dummyRows();
    expect([...new Set(rows.map(r => r.kind))]).toEqual(expect.arrayContaining(['earned', 'redeemed', 'refunded']));
    expect([...new Set(rows.map(r => r.createdByName))]).toEqual([DUMMY_BY_NAME]);
    // HR's account here has no User row, so its real grants carry no name — the seed doesn't touch them.
    const real = (await ledgerRows()).filter(r => r.createdBy !== DUMMY_CREATED_BY);
    expect(real).toHaveLength(4);
    expect(real.map(r => r.createdByName)).toEqual([null, null, null, null]);
  });
});

describe('Seed dummy points — a balance never goes below zero (BR-PTS-3)', () => {
  it('adds “Opening points” before the first row when a real redemption was paid with dummy points that are now gone', async () => {
    // An earlier run gave Tina 100 dummy points; she really redeemed the 10-point mug, then HR took 50 off for real.
    await earlierDummyGrant('old-dummy', 't-1', 100, '2026-11-02');
    const redemption = await realRedeem('t-1', 'r-mug');
    const deduction = await realGrant('t-1', -50);
    const realRows = (await ledgerRows()).filter(r => r.id !== 'old-dummy');
    const first = realRows.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.getTime() - b.createdAt.getTime())[0];
    expect(first.redemptionId).toBe(redemption.id);

    const reply = await seed();
    expect(reply.status).toBe(200);
    expect(reply.body.openings).toBe(1);
    expect(reply.body.message).toMatch(/ Opening happiness points added for 1 staff, so no balance goes below zero\.$/);
    const openings = (await ledgerRows()).filter(r => r.label === OPENING_LABEL);
    expect(openings).toHaveLength(1);
    expect(openings[0]).toMatchObject({
      teacherId: 't-1', kind: 'earned', delta: 60, createdBy: DUMMY_CREATED_BY, createdByName: DUMMY_BY_NAME, date: first.date,
      createdAt: new Date(first.createdAt.getTime() - 1),
    });
    expect((await ledgerRows()).map(r => r.id)).toEqual(expect.arrayContaining([deduction.id]));
    await expectLedgersSound();

    // Run again: the opening is a dummy row too, so it's replaced by one just the same — never piled up.
    const again = await seed();
    expect(again.body.openings).toBe(1);
    expect((await ledgerRows()).filter(r => r.label === OPENING_LABEL).map(r => r.delta)).toEqual([60]);
    await expectLedgersSound();
  });

  it('tops up a leaver’s ledger too, but gives them nothing else', async () => {
    // Lea spent 10 of her dummy points for real before she left.
    await db.update(teachers).set({ resignedAt: null }).where(eq(teachers.id, 't-left'));
    await earlierDummyGrant('old-dummy', 't-left', 40, '2026-11-02');
    await realRedeem('t-left', 'r-mug');
    await db.update(teachers).set({ resignedAt: new Date(Date.now() - 30 * DAY) }).where(eq(teachers.id, 't-left'));

    await seed();
    const hers = (await ledgerRows()).filter(r => r.teacherId === 't-left');
    expect(hers.filter(r => r.createdBy === DUMMY_CREATED_BY).map(r => [r.label, r.delta])).toEqual([[OPENING_LABEL, 10]]);
    expect((await dummyRedemptions()).some(r => r.teacherId === 't-left')).toBe(false);
    await expectLedgersSound();
  });
});

describe('Seed dummy points — two runs at the same moment', () => {
  it('lets two runs take turns: no error, and one complete set of dummy points with every balance right', async () => {
    for (let round = 0; round < 3; round++) {
      await resetTables(pointsTransactionChanges, pointsTransactions, rewardRedemptions);
      await realGrant('t-1', 100);
      const alone = await seed();
      expect(alone.status).toBe(200);
      const expected = { ledger: (await dummyRows()).length, redemptions: (await dummyRedemptions()).length };

      const [a, b] = await Promise.all([seed(), seed()]);
      expect([a.status, b.status], `round ${round}`).toEqual([200, 200]);
      expect(a.body).toEqual(alone.body);
      expect(b.body).toEqual(alone.body);
      expect({ ledger: (await dummyRows()).length, redemptions: (await dummyRedemptions()).length }, `round ${round}`).toEqual(expected);
      await expectLedgersSound();
    }
  }, 60_000);
});
