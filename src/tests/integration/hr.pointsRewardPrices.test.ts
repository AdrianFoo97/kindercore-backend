import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { pointsRewardItems, pointsTransactions, rewardRedemptions } from '../../db/schema.js';
import type { LiveServer } from './liveServer.js';
import { NOW, emptyPointsSettings, startPointsSettings, type People } from './pointsSettingsPeople.js';

// Reward prices from the point value, over real HTTP and the real login (points-rewards.md §6.30, BR-PTS-379, 382 to 384,
// 392, 405, 410, 411; AC-PTS-432, 433, 439, 447, 453, 454; ADR 0098 §5; FB-165): once HR has set both the point value and
// the monthly budget, each reward's cost is suggested from its RM value (rounded up to the next 50 points); HR may save
// another cost, which is then marked as set by hand; a reward ticked "No money value" has no RM value and the cost HR
// typed. Hope: whole-school HR.

let server: LiveServer;
let who: People;
beforeAll(async () => { ({ server, people: who } = await startPointsSettings()); }, 120_000);
beforeEach(async () => { await emptyPointsSettings(); });
afterAll(async () => { await emptyPointsSettings(); await server?.close(); await pool.end(); });

type Managed = { id: string; label: string; cost: number; rmValue: string | null; noMoneyValue: boolean; costByHand: boolean; suggestedCost: number | null };
const add = (body: object) => who.hope.call('POST', '/api/points/rewards', { icon: 'gift', ...body });
const inSettings = async (id: string) =>
  ((await who.hope.call('GET', '/api/points/manage/rewards')).body as Managed[]).find(r => r.id === id);
const setValue = (pointValueSen: number, budgetSen: number) => who.hope.call('PUT', '/api/points/value', { pointValueSen, budgetSen });
/** Mia Member (t-member) with 1,000 happiness points to spend. */
const miaHas1000 = () => db.insert(pointsTransactions).values({
  id: 'tx-mia', teacherId: 't-member', kind: 'earned', label: 'Great term', delta: 1000, balanceAfter: 1000, date: '2026-01-02', createdAt: NOW,
});
const redeem = (rewardId: string, cost: number) => who.mia.call('POST', '/api/teachers/t-member/rewards/redeem', { rewardId, cost });
const price = (r: Managed | undefined) => r && { cost: r.cost, rmValue: r.rmValue, noMoneyValue: r.noMoneyValue, costByHand: r.costByHand, suggestedCost: r.suggestedCost };

describe('Reward prices from the point value (BR-PTS-382 to 384; AC-PTS-432, 433)', () => {
  it('suggests no cost until the point value is set; at RM 0.05 a point suggests 150 for RM 7.35, 200 for RM 8.00 and 300 for RM 15.00, keeps 250 typed by hand with 300 suggested, and saves “Half-day leave” with no money value at 500', async () => {
    const early = await add({ label: 'Early coffee', cost: 120, rmValue: '8.00' });
    expect(early.status, JSON.stringify(early.body)).toBe(201);
    expect(price(await inSettings(early.body.id))).toEqual({ cost: 120, rmValue: '8.00', noMoneyValue: false, costByHand: false, suggestedCost: null });

    expect((await who.hope.call('PUT', '/api/points/value', { pointValueSen: 5, budgetSen: 4000 })).status).toBe(200);
    // Saved before the point value: nothing repriced by itself, only the suggestion appears.
    expect(price(await inSettings(early.body.id))).toEqual({ cost: 120, rmValue: '8.00', noMoneyValue: false, costByHand: false, suggestedCost: 200 });

    for (const [rmValue, cost] of [['7.35', 150], ['8.00', 200], ['15.00', 300]] as const) {
      const r = await add({ label: `Worth RM ${rmValue}`, cost, rmValue });
      expect(r.status, rmValue).toBe(201);
      expect(price(await inSettings(r.body.id)), rmValue).toEqual({ cost, rmValue, noMoneyValue: false, costByHand: false, suggestedCost: cost });
    }

    const byHand = await add({ label: 'Movie ticket', cost: 250, rmValue: '15.00' });
    expect(byHand.status).toBe(201);
    expect(price(await inSettings(byHand.body.id))).toEqual({ cost: 250, rmValue: '15.00', noMoneyValue: false, costByHand: true, suggestedCost: 300 });

    const leave = await add({ label: 'Half-day leave', cost: 500, noMoneyValue: true });
    expect(leave.status, JSON.stringify(leave.body)).toBe(201);
    expect(price(await inSettings(leave.body.id))).toEqual({ cost: 500, rmValue: null, noMoneyValue: true, costByHand: false, suggestedCost: null });
    expect((await db.select().from(pointsRewardItems).where(eq(pointsRewardItems.id, leave.body.id)))[0].rmValue).toBeNull();
  });
});

describe('Reward prices — what HR can’t save (BR-PTS-384, 405; AC-PTS-433, 447)', () => {
  it('refuses a new reward with neither an RM value nor “No money value”, a “No money value” reward that needs a receipt, and unticking “No money value” without an RM value — each with its reason, saving nothing', async () => {
    const leave = await add({ label: 'Half-day leave', cost: 500, noMoneyValue: true });
    expect(leave.status).toBe(201);
    const NO_MONEY_NO_RECEIPT = 'A reward with no money value can’t need a receipt. Turn off Needs a receipt, or give it an RM value.';
    const rows = () => db.select().from(pointsRewardItems).orderBy(pointsRewardItems.id);
    const before = await rows();

    const neither = await add({ label: 'Movie ticket', cost: 300 });
    expect(neither.status).toBe(400);
    expect(neither.body.errors.map((e: { path: unknown[]; message: string }) => [e.path, e.message]))
      .toEqual([[['rmValue'], 'Give the RM value, or tick No money value.']]);
    expect(await add({ label: 'Leave, paid back', cost: 500, noMoneyValue: true, needsReceipt: true }))
      .toEqual({ status: 400, body: { message: NO_MONEY_NO_RECEIPT } });

    const edit = (body: object) => who.hope.call('PATCH', `/api/points/rewards/${leave.body.id}`, body);
    expect(await edit({ noMoneyValue: false })).toEqual({ status: 400, body: { message: 'Give the RM value to untick No money value.' } });
    expect(await edit({ needsReceipt: true })).toEqual({ status: 400, body: { message: NO_MONEY_NO_RECEIPT } });
    expect(await rows(), 'nothing saved').toEqual(before);

    // Unticked with an RM value in the same save, it may need a receipt.
    const fixed = await edit({ noMoneyValue: false, rmValue: '20', needsReceipt: true });
    expect(fixed.status, JSON.stringify(fixed.body)).toBe(200);
    expect(price(await inSettings(leave.body.id))).toMatchObject({ rmValue: '20.00', noMoneyValue: false });
  });
  it('refuses an RM value on a reward ticked “No money value” — a new one, one already ticked, or ticked in the same save — saving nothing, though a cleared RM value with the tick saves', async () => {
    const NO_MONEY_WITH_RM = 'A reward with No money value can’t have an RM value. Untick No money value, or clear the RM value.';
    const leave = await add({ label: 'Half-day leave', cost: 500, noMoneyValue: true });
    const movie = await add({ label: 'Movie ticket', cost: 300, rmValue: '15.00' });
    const rows = () => db.select().from(pointsRewardItems).orderBy(pointsRewardItems.id);
    const before = await rows();
    const edit = (id: string, body: object) => who.hope.call('PATCH', `/api/points/rewards/${id}`, body);

    expect(await add({ label: 'Day off', cost: 800, noMoneyValue: true, rmValue: '50' }), 'new')
      .toEqual({ status: 400, body: { message: NO_MONEY_WITH_RM } });
    expect(await edit(leave.body.id, { rmValue: '20' }), 'already ticked').toEqual({ status: 400, body: { message: NO_MONEY_WITH_RM } });
    expect(await edit(movie.body.id, { noMoneyValue: true, rmValue: '18' }), 'ticked in the same save')
      .toEqual({ status: 400, body: { message: NO_MONEY_WITH_RM } });
    expect(await rows(), 'nothing saved').toEqual(before);

    expect((await add({ label: 'Day off', cost: 800, noMoneyValue: true, rmValue: null })).status, 'new, RM value cleared').toBe(201);
    const ticked = await edit(movie.body.id, { noMoneyValue: true, rmValue: null });
    expect(ticked.status, JSON.stringify(ticked.body)).toBe(200);
    expect(price(await inSettings(movie.body.id))).toMatchObject({ rmValue: null, noMoneyValue: true });
  });
});

describe('Reward prices — Update costs, after the point value is set or changed (BR-PTS-392, 410, 411; AC-PTS-439, 453, 454)', () => {
  it('moves only the costs HR confirms to their suggestion — nothing changes by itself when the point value is first set or changed, past redemptions keep what they cost, balances stay, and a cost changed meanwhile is kept and named', async () => {
    const coffee = (await add({ label: 'Coffee voucher', cost: 100, rmValue: '8.00' })).body.id as string;
    const movie = (await add({ label: 'Movie ticket', cost: 300, rmValue: '15.00' })).body.id as string;
    const leave = (await add({ label: 'Half-day leave', cost: 500, noMoneyValue: true })).body.id as string;
    await miaHas1000();
    const past = await redeem(coffee, 100);
    expect(past.status).toBe(201);

    expect((await setValue(5, 4000)).status).toBe(200);
    // Offered under Update costs: only Coffee voucher, 100 now, 200 suggested. Nothing repriced by itself.
    expect(price(await inSettings(coffee))).toMatchObject({ cost: 100, suggestedCost: 200, costByHand: false });
    expect(price(await inSettings(movie))).toMatchObject({ cost: 300, suggestedCost: 300 });
    expect(price(await inSettings(leave))).toMatchObject({ cost: 500, suggestedCost: null });
    const ledger = await db.select().from(pointsTransactions).orderBy(pointsTransactions.id);

    const UPDATE = '/api/points/manage/rewards/costs';
    // Each with the cost and suggestion HR saw: Movie ticket's 250 is out of date (it costs 300), and one was deleted meanwhile.
    const confirm = [{ id: coffee, cost: 100, suggested: 200 }, { id: movie, cost: 250, suggested: 300 }, { id: 'r-deleted', cost: 80, suggested: 100 }];
    expect((await who.mia.call('POST', UPDATE, { rewards: confirm })).status, 'a teacher').toBe(403);
    expect(price(await inSettings(coffee)), 'nothing changed for the teacher').toMatchObject({ cost: 100 });

    const r = await who.hope.call('POST', UPDATE, { rewards: confirm });
    expect(r).toEqual({ status: 200, body: { set: [coffee], kept: [{ id: movie, label: 'Movie ticket', cost: 300, suggestedCost: 300 }], gone: ['r-deleted'] } });
    expect(price(await inSettings(coffee))).toEqual({ cost: 200, rmValue: '8.00', noMoneyValue: false, costByHand: false, suggestedCost: 200 });
    expect(price(await inSettings(movie))).toMatchObject({ cost: 300 });
    expect(price(await inSettings(leave))).toMatchObject({ cost: 500 });
    const [kept] = await db.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, past.body.id));
    expect(kept.pointsSpent, 'the past redemption keeps what it cost').toBe(100);
    expect(await db.select().from(pointsTransactions).orderBy(pointsTransactions.id), 'balances don’t change').toEqual(ledger);

    // RM 0.10 a point: no cost moves by itself; the suggestions follow.
    expect((await setValue(10, 4000)).status).toBe(200);
    expect(price(await inSettings(coffee))).toMatchObject({ cost: 200, suggestedCost: 100 });
    expect(price(await inSettings(movie))).toMatchObject({ cost: 300, suggestedCost: 150 });
  });

  it('keeps a reward whose RM value HR changed after seeing its suggestion — same cost, a new suggestion — and moves nothing', async () => {
    expect((await setValue(5, 4000)).status).toBe(200);
    const coffee = (await add({ label: 'Coffee voucher', cost: 100, rmValue: '8.00' })).body.id as string;
    expect(price(await inSettings(coffee))).toMatchObject({ cost: 100, suggestedCost: 200 });
    // Update costs is open at "100 → 200" when someone makes it RM 12.00: now 250 is suggested.
    expect((await who.hope.call('PATCH', `/api/points/rewards/${coffee}`, { rmValue: '12.00' })).status).toBe(200);
    const r = await who.hope.call('POST', '/api/points/manage/rewards/costs', { rewards: [{ id: coffee, cost: 100, suggested: 200 }] });
    expect(r).toEqual({ status: 200, body: { set: [], kept: [{ id: coffee, label: 'Coffee voucher', cost: 100, suggestedCost: 250 }], gone: [] } });
    expect(price(await inSettings(coffee))).toMatchObject({ cost: 100, rmValue: '12.00', suggestedCost: 250 });
  });

  it('clears “Movie ticket”’s RM 15.00 when HR ticks “No money value”, while its two past redemptions still show RM 15.00 to HR (AC-PTS-454)', async () => {
    const movie = (await add({ label: 'Movie ticket', cost: 300, rmValue: '15.00' })).body.id as string;
    await miaHas1000();
    const past = [(await redeem(movie, 300)).body.id, (await redeem(movie, 300)).body.id];
    const ticked = await who.hope.call('PATCH', `/api/points/rewards/${movie}`, { noMoneyValue: true });
    expect(ticked.status, JSON.stringify(ticked.body)).toBe(200);
    expect(price(await inSettings(movie))).toMatchObject({ rmValue: null, noMoneyValue: true });
    const open = await who.hope.call('GET', '/api/redemptions?view=open');
    expect(open.status).toBe(200);
    const shown = (open.body.rows as { id: string; rmValue: string | null }[]).filter(x => past.includes(x.id)).map(x => x.rmValue);
    expect(shown).toEqual(['15.00', '15.00']);
  });
});

describe('Reward prices — staff never see money (BR-PTS-381; AC-PTS-434)', () => {
  it('sends staff no point value, budget, suggested cost or RM value anywhere — Rewards, a reward, How to earn, Point history, their rewards, the bell or settings — only a receipt reward’s “Up to RM 15.00”', async () => {
    expect((await setValue(5, 4000)).status).toBe(200);
    const coffee = (await add({ label: 'Coffee voucher', cost: 200, rmValue: '8.00' })).body.id as string;
    const lunch = (await add({ label: 'Lunch, paid back', cost: 300, rmValue: '15.00', needsReceipt: true })).body.id as string;
    await add({ label: 'Half-day leave', cost: 500, noMoneyValue: true });
    expect((await who.hope.call('POST', '/api/points/rules', { icon: 'star', label: 'Help a colleague', amount: 15 })).status).toBe(201);
    await miaHas1000();
    const redeemed = await redeem(coffee, 200);
    expect(redeemed.status).toBe(201);
    expect((await who.hope.call('PATCH', `/api/redemptions/${redeemed.body.id}`, { status: 'delivered' })).status).toBe(200);

    const catalogue = await who.mia.call('GET', '/api/points/rewards');
    const upTo = Object.fromEntries((catalogue.body as { id: string; upToRm: string | null }[]).map(x => [x.id, x.upToRm]));
    expect([upTo[lunch], upTo[coffee]]).toEqual(['15.00', null]);
    const bell = await who.mia.call('GET', '/api/notifications');
    expect(JSON.stringify(bell.body), 'the bell has the delivery').toContain('Coffee voucher');

    const reads = {
      'Rewards': catalogue, 'the redeem reply': redeemed, 'the reward': await who.mia.call('GET', `/api/redemptions/${redeemed.body.id}`),
      'her rewards': await who.mia.call('GET', '/api/teachers/t-member/rewards'), 'How to earn': await who.mia.call('GET', '/api/points/rules'),
      'her points': await who.mia.call('GET', '/api/teachers/t-member/points'),
      'Point history': await who.mia.call('GET', '/api/teachers/t-member/points/transactions'),
      'the bell': bell, 'settings': await who.mia.call('GET', '/api/settings'),
    };
    for (const [where, reply] of Object.entries(reads)) {
      expect(reply.status, where).toBeLessThan(300);
      // A receipt reward's "Up to RM 15.00" is the one figure staff may see (BR-PTS-313); times (…:08.003Z) aren't money.
      const sent = JSON.stringify(reply.body).replaceAll('"upToRm":"15.00"', '').replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, '');
      for (const secret of ['"rmValue"', '"suggestedCost"', '"costByHand"', '"noMoneyValue"', '"pointValueSen"', '"budgetSen"', '"monthlyCap"', '8.00', '15.00', '0.05', '40.00']) {
        expect(sent, `${where}: ${secret}`).not.toContain(secret);
      }
    }
  });
});
