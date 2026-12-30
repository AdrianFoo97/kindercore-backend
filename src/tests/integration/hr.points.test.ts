import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  teachers, positions, pointsTransactionChanges, pointsTransactions, pointsRewardItems, pointsEarningRules, rewardRedemptions,
} from '../../db/schema.js';
import {
  grantPoints, getTeacherPoints, updateTransaction, removeTransaction,
  createRule, updateRule, createReward, updateReward,
} from '../../controllers/points.controller.js';
import { redeemReward, updateRedemption } from '../../controllers/redemptions.controller.js';
import { pointsGranter } from '../../middlewares/teamAccess.middleware.js';
import { resetTables } from './testDb.js';
import { nextSpy, reqWith, res } from './http.js';
import { positionRows, teacherRows } from '../fixtures/permissions.js';

// Teacher points: the only way in is a supervisor grant, the only way out
// is redeeming a reward. The balance is real value to staff, so it must
// never go negative or be spent twice.

const NOW = new Date('2026-01-01T00:00:00Z');
const HR = { id: 'u-hr', email: 'hr@kindertech.test', role: 'ADMIN', teacherId: null };
const T = 't-1';

beforeEach(async () => {
  await resetTables(pointsTransactionChanges, pointsTransactions, rewardRedemptions, pointsRewardItems, pointsEarningRules, teachers, positions);
  await db.insert(positions).values(positionRows);
  await db.insert(teachers).values(teacherRows);
  await db.insert(pointsRewardItems).values([
    { id: 'r-coffee', icon: 'mug', label: 'Coffee treat', cost: 80, createdAt: NOW, updatedAt: NOW },
    { id: 'r-gone', icon: 'gift', label: 'Sold out mug', cost: 10, stock: 'out', createdAt: NOW, updatedAt: NOW },
    { id: 'r-hidden', icon: 'gift', label: 'Retired prize', cost: 10, active: false, createdAt: NOW, updatedAt: NOW },
  ]);
});
afterEach(() => { vi.useRealTimers(); });
afterAll(async () => { await pool.end(); });

/** A grant as its route runs it: the gate (pointsGranter — who, and never a leaver's points), then the handler. */
async function grant(amount: number, teacherId = T) {
  const r = res();
  const q = reqWith({ params: { teacherId }, body: { amount, label: 'Great parent feedback' }, user: HR });
  const next = nextSpy();
  await pointsGranter()(q, r, next);
  if (next.called) await grantPoints(q, r);
  return r;
}
/** Redeems at the price on the screen: r-coffee's 80, unless another is given. */
async function redeem(rewardId: string, cost = 80) {
  const r = res();
  await redeemReward(reqWith({ params: { teacherId: T }, body: { rewardId, cost }, user: { ...HR, teacherId: T, role: 'USER' } }), r);
  return r;
}
async function balance() {
  const r = res();
  // Read by the person themselves: the route always has a signed-in reader (whose rights the reply's viewer flags show, B10).
  await getTeacherPoints(reqWith({ params: { teacherId: T }, user: { id: 'u-self', email: 'self@kindertech.test', role: 'USER', teacherId: T } }), r);
  return r.body.balance as { current: number; earnedThisMonth: number; lifetimeEarned: number };
}
type Kind = typeof pointsTransactions.$inferInsert['kind'];
/**
 * Insert a ledger row directly, with a fixed time so the order is certain. A positive row is a grant, a negative one a
 * deduction — or the points spent on a redemption when it has one (ADR 0037).
 */
async function ledgerRow(id: string, delta: number, minute: number, redemptionId: string | null = null, kind?: Kind) {
  await db.insert(pointsTransactions).values({
    id, teacherId: T, kind: kind ?? (delta > 0 ? 'earned' : redemptionId ? 'redeemed' : 'deducted'), label: id, delta, balanceAfter: 0,
    date: '2026-01-05', redemptionId, createdAt: new Date(Date.UTC(2026, 0, 5, 9, minute)),
  });
}

/** HR corrects a grant or a deduction — always with a reason (BR-PTS-8). */
async function edit(id: string, body: object) {
  const r = res();
  await updateTransaction(reqWith({ params: { id }, body: { reason: 'Entered wrongly', ...body }, user: HR }), r);
  return r;
}
/** HR removes a grant or a deduction — always with a reason. */
async function remove(id: string) {
  const r = res();
  await removeTransaction(reqWith({ params: { id }, body: { reason: 'Entered wrongly' }, user: HR }), r);
  return r;
}

describe('HR — points balance', () => {
  it('adds a grant to the teacher\'s balance, this month\'s total and their lifetime total', async () => {
    expect((await grant(50)).statusCode).toBe(201);
    await grant(30);
    expect(await balance()).toEqual({ current: 80, earnedThisMonth: 80, lifetimeEarned: 80 });
  });

  it('takes points back with a negative adjustment, but never below zero', async () => {
    await grant(50);
    expect((await grant(-20)).statusCode).toBe(201);
    expect((await balance()).current).toBe(30);
    expect((await grant(-31)).statusCode).toBe(400);
    expect((await balance()).current).toBe(30);
  });

  it('dates a grant by the Malaysian day, so an early-morning grant on the 1st counts in the new month', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-03-31T23:30:00Z')); // 1 April, 7:30am in Malaysia
    const r = await grant(10);
    expect(r.body.date).toBe('2026-04-01');
  });
});

describe('HR — redeeming rewards', () => {
  it('lets a teacher redeem a reward they can afford, taking the cost off their balance', async () => {
    await grant(100);
    const r = await redeem('r-coffee');
    expect(r.statusCode).toBe(201);
    expect(r.body).toMatchObject({ status: 'redeemed', pointsSpent: 80 });
    expect((await balance()).current).toBe(20);
  });

  it('refuses a reward the teacher can\'t afford, and takes nothing off', async () => {
    await grant(79);
    expect((await redeem('r-coffee')).statusCode).toBe(409);
    expect((await balance()).current).toBe(79);
    expect(await db.select().from(rewardRedemptions)).toHaveLength(0);
  });

  it('refuses a reward that is out of stock or no longer offered', async () => {
    await grant(100);
    expect((await redeem('r-gone', 10)).statusCode).toBe(409);
    expect((await redeem('r-hidden', 10)).statusCode).toBe(404);
    expect((await balance()).current).toBe(100);
  });

  it('charges only once when Redeem is tapped twice at the same moment', async () => {
    await grant(100); // enough for one 80-point reward, not two
    const [a, b] = await Promise.all([redeem('r-coffee'), redeem('r-coffee')]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([201, 409]);
    expect((await balance()).current).toBe(20);
    expect(await db.select().from(rewardRedemptions)).toHaveLength(1);
  });
});

describe('HR — correcting the points ledger', () => {
  it('keeps every row\'s running balance right after an earlier grant is edited or deleted', async () => {
    await ledgerRow('g1', 50, 0);
    await ledgerRow('g2', 30, 1);
    await ledgerRow('g3', 20, 2);

    expect((await edit('g1', { amount: 40 })).statusCode).toBe(200);
    let rows = await db.select().from(pointsTransactions).orderBy(asc(pointsTransactions.createdAt));
    expect(rows.map(r => r.balanceAfter)).toEqual([40, 70, 90]);

    expect((await remove('g2')).statusCode).toBe(200);
    rows = await db.select().from(pointsTransactions).orderBy(asc(pointsTransactions.createdAt));
    expect(rows.map(r => r.balanceAfter)).toEqual([40, 60]);
  });

  it('refuses an edit or delete that would leave the balance below zero', async () => {
    await ledgerRow('g1', 100, 0);
    await ledgerRow('spend', -80, 1, 'rd-1');
    expect(await edit('g1', { amount: 50 })).toMatchObject({ statusCode: 400, body: { message: 'This edit would take the balance below zero.' } });
    expect(await remove('g1')).toMatchObject({ statusCode: 400, body: { message: 'Removing this would take the balance below zero.' } });
    expect((await balance()).current).toBe(20);
  });

  it('won\'t let HR edit or delete the points spent on a redemption', async () => {
    await ledgerRow('g1', 100, 0);
    await ledgerRow('spend', -80, 1, 'rd-1');
    expect(await edit('spend', { amount: -1 })).toMatchObject({ statusCode: 400, body: { message: 'Only a grant or a deduction can be corrected here.' } });
    expect(await remove('spend')).toMatchObject({ statusCode: 400, body: { message: 'Only a grant or a deduction can be removed here.' } });
    expect((await balance()).current).toBe(20);
  });
});

describe('HR — fulfilling a redemption', () => {
  async function setStatus(id: string, status: string) {
    const r = res();
    await updateRedemption(reqWith({ params: { id }, body: { status }, user: HR }), r);
    return r;
  }

  it('moves a redemption forward: redeemed, then pending, then delivered', async () => {
    await grant(100);
    const { id } = (await redeem('r-coffee')).body;
    expect((await setStatus(id, 'pending')).body.status).toBe('pending');
    expect((await setStatus(id, 'delivered')).body.status).toBe('delivered');
  });

  it('refuses to move a redemption backwards once it has moved on, and anywhere at all once it is delivered', async () => {
    await grant(100);
    const { id } = (await redeem('r-coffee')).body;
    await setStatus(id, 'pending');
    expect((await setStatus(id, 'redeemed')).statusCode).toBe(400);
    await setStatus(id, 'delivered');
    expect((await setStatus(id, 'redeemed')).statusCode).toBe(409);
    expect((await setStatus(id, 'pending')).statusCode).toBe(409);
    const [row] = await db.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, id));
    expect(row.status).toBe('delivered');
  });
});

describe('HR — deductions (BR-PTS-35)', () => {
  const rowsOf = async () => (await db.select().from(pointsTransactions).orderBy(asc(pointsTransactions.createdAt)))
    .map(r => ({ id: r.id, kind: r.kind, delta: r.delta, label: r.label }));

  it('saves points taken off as a deduction, lowering the balance but never this month’s or the lifetime earned points', async () => {
    await grant(100);
    const r = await grant(-10);
    expect(r.statusCode).toBe(201);
    expect(r.body).toMatchObject({ kind: 'deducted', delta: -10, balanceAfter: 90 });
    expect((await rowsOf()).map(x => x.kind)).toEqual(['earned', 'deducted']);
    expect(await balance()).toEqual({ current: 90, earnedThisMonth: 100, lifetimeEarned: 100 });
  });

  it('won’t turn a grant into a deduction, or a deduction into a grant, by editing its amount — and changes neither', async () => {
    await ledgerRow('g1', 50, 0);
    await ledgerRow('d1', -10, 1);
    const toMinus = await edit('g1', { amount: -5 });
    expect(toMinus.statusCode).toBe(400);
    expect(toMinus.body.message).toBe('A grant stays a grant. Remove it and make a deduction instead.');
    const toPlus = await edit('d1', { amount: 5 });
    expect(toPlus.statusCode).toBe(400);
    expect(toPlus.body.message).toBe('A deduction stays a deduction. Remove it and grant happiness points instead.');
    expect(await rowsOf()).toEqual([
      { id: 'g1', kind: 'earned', delta: 50, label: 'g1' },
      { id: 'd1', kind: 'deducted', delta: -10, label: 'd1' },
    ]);
  });

  it('lets HR correct a deduction’s reason or its size, and remove it', async () => {
    await ledgerRow('g1', 50, 0);
    await ledgerRow('d1', -10, 1);
    const relabel = await edit('d1', { label: 'Late for duty twice' });
    expect(relabel.statusCode).toBe(200);
    expect(relabel.body).toMatchObject({ kind: 'deducted', delta: -10, label: 'Late for duty twice' });
    expect((await edit('d1', { amount: -5 })).body).toMatchObject({ kind: 'deducted', delta: -5, balanceAfter: 45 });
    expect((await remove('d1')).statusCode).toBe(200);
    expect(await balance()).toEqual({ current: 50, earnedThisMonth: 0, lifetimeEarned: 50 }); // January rows; "this month" is today
  });
});

describe('HR — points limits, refused rather than changed', () => {

  it('takes a grant or a deduction of up to 10,000 points, and refuses 10,001 either way', async () => {
    expect((await grant(10_000)).statusCode).toBe(201);
    expect((await grant(10_001)).statusCode).toBe(400);
    expect((await grant(-10_001)).statusCode).toBe(400);
    expect((await balance()).current).toBe(10_000);
    expect((await grant(-10_000)).statusCode).toBe(201);
    expect((await balance()).current).toBe(0);
  });

  it('refuses correcting a grant to more than 10,000 points, and keeps it as it was', async () => {
    await ledgerRow('g1', 50, 0);
    const tooBig = await edit('g1', { amount: 10_001 });
    expect(tooBig.statusCode).toBe(400);
    expect(tooBig.body.errors.map((e: { path: string[] }) => e.path.join('.'))).toEqual(['amount']); // the amount, not the reason
    expect((await edit('g1', { amount: 10_000 })).statusCode).toBe(200);
    expect((await balance()).current).toBe(10_000);
  });

  it('refuses an earning rule worth 0 points or more than 10,000, when adding it or editing it', async () => {
    const add = async (amount: number) => {
      const r = res();
      await createRule(reqWith({ body: { icon: 'star', label: `Rule ${amount}`, amount } }), r);
      return r;
    };
    expect((await add(0)).statusCode).toBe(400);
    expect((await add(10_001)).statusCode).toBe(400);
    expect((await add(1)).statusCode).toBe(201);
    const top = await add(10_000);
    expect(top.statusCode).toBe(201);
    for (const amount of [0, 10_001]) {
      const r = res();
      await updateRule(reqWith({ params: { id: top.body.id }, body: { amount } }), r);
      expect(r.statusCode, String(amount)).toBe(400);
    }
    const [kept] = await db.select().from(pointsEarningRules).where(eq(pointsEarningRules.id, top.body.id));
    expect(kept.amount).toBe(10_000);
  });

  it('refuses a reward costing more than 100,000 points, and takes one costing 0 or exactly 100,000', async () => {
    const add = async (cost: number) => {
      const r = res();
      await createReward(reqWith({ body: { icon: 'gift', label: `Reward ${cost}`, cost, rmValue: '10.00' } }), r);
      return r;
    };
    expect((await add(100_001)).statusCode).toBe(400);
    expect((await add(0)).statusCode).toBe(201);
    expect((await add(100_000)).statusCode).toBe(201);
    const r = res();
    await updateReward(reqWith({ params: { id: 'r-coffee' }, body: { cost: 100_001 } }), r);
    expect(r.statusCode).toBe(400);
    const [coffee] = await db.select().from(pointsRewardItems).where(eq(pointsRewardItems.id, 'r-coffee'));
    expect(coffee.cost).toBe(80);
  });
});

describe('HR — rows HR can’t correct (AC-PTS-7)', () => {
  it('won’t let HR correct or remove a “Redemption cancelled” or “Points lapsed” row', async () => {
    await ledgerRow('g1', 100, 0);
    await ledgerRow('refund', 30, 1, null, 'refunded');
    await ledgerRow('lapse', -130, 2, null, 'lapsed');
    for (const id of ['refund', 'lapse']) {
      expect(await edit(id, { label: 'Changed' }), id).toMatchObject({ statusCode: 400, body: { message: 'Only a grant or a deduction can be corrected here.' } });
      expect(await remove(id), id).toMatchObject({ statusCode: 400, body: { message: 'Only a grant or a deduction can be removed here.' } });
    }
    const rows = await db.select().from(pointsTransactions);
    expect(rows.map(r => `${r.id} ${r.label} ${r.delta}`).sort()).toEqual(['g1 g1 100', 'lapse lapse -130', 'refund refund 30']);
  });
});

describe('HR — no points for someone who has left (BR-PTS-50)', () => {
  // 1 April 2026, 12:30 am in Malaysia (still 31 March by UTC).
  const AT = new Date('2026-03-31T16:30:00Z');
  const lastDay = (iso: string) => db.update(teachers).set({ resignedAt: new Date(iso) }).where(eq(teachers.id, T));

  it('refuses a grant or a deduction once their Last Working Day has passed in Malaysia, and the ledger stays as it was', async () => {
    await grant(40);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(AT);
    await lastDay('2026-03-31T00:00:00Z'); // 31 March — yesterday in Malaysia, though still today by UTC
    for (const amount of [10, -10]) {
      const r = await grant(amount);
      expect(r.statusCode, String(amount)).toBe(403);
      expect(r.body.message).toBe('Tina Teacher has left, so their happiness points can’t change.');
    }
    expect(await db.select().from(pointsTransactions)).toHaveLength(1);
  });

  it('still takes a grant on their Last Working Day itself, by the Malaysian date', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(AT);
    await lastDay('2026-03-31T16:00:00Z'); // 1 April in Malaysia — today there, though 31 March by UTC
    expect((await grant(10)).statusCode).toBe(201);
  });
});
