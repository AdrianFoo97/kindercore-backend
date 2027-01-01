import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { pointsRewardItems, pointsTransactions, rewardRedemptions } from '../../db/schema.js';
import { waitingOrDone } from './lockWaits.js';
import type { LiveServer, Reply } from './liveServer.js';
import { NOW, emptyPointsSettings, startPointsSettings, type People } from './pointsSettingsPeople.js';

// Settings → Rewards → Set RM values: the missing values in one go, over real HTTP and the real login (ADR 0046 B;
// points-rewards.md BR-PTS-213, 214; AC-PTS-233 to 236): all the values sent are saved together or, if one is wrong, none;
// a value a reward already has is never replaced — not even by two people saving at the same moment; past redemptions
// keep what was recorded.

const RM_VALUES = '/api/points/manage/rewards/rm-values';
let server: LiveServer;
let who: People;
beforeAll(async () => { ({ server, people: who } = await startPointsSettings()); }, 120_000);
afterAll(async () => { await emptyPointsSettings(); await server?.close(); await pool.end(); });

const MISSING = ['r-1', 'r-2', 'r-3', 'r-4', 'r-5', 'r-6', 'r-off'];
// Seven rewards with no RM value (one switched off), one worth RM 15.00 and one worth nothing (RM 0.00).
beforeEach(async () => {
  await emptyPointsSettings();
  const reward = (id: string, label: string, rmValue: string | null, active = true) =>
    ({ id, icon: 'mug', label, cost: 80, rmValue, active, createdAt: NOW, updatedAt: NOW });
  await db.insert(pointsRewardItems).values([
    ...MISSING.map(id => reward(id, `Reward ${id}`, null, id !== 'r-off')), reward('r-coffee', 'Coffee voucher', '15.00'), reward('r-free', 'Thank-you card', '0.00'),
  ]);
});

const set = (values: unknown, as: People[keyof People] = who.hope) => as.call('POST', RM_VALUES, { values });
const all = () => db.select().from(pointsRewardItems).orderBy(pointsRewardItems.id);
const valueOf = async (id: string) => (await db.select().from(pointsRewardItems).where(eq(pointsRewardItems.id, id)))[0].rmValue;
const withoutValue = async () => ((await who.hope.call('GET', '/api/points/manage/rewards')).body as { id: string; rmValue: string | null }[])
  .filter(r => r.rmValue === null).map(r => r.id).sort();

describe('Rewards — setting the missing RM values in one go', () => {
  it('saves the 3 filled in of 7, to the cent, switched-off rewards too; 4 are still missing, and nothing else about a reward changes (AC-PTS-233)', async () => {
    expect(await withoutValue()).toEqual(MISSING);
    const before = await all();
    const r = await set([{ id: 'r-1', rmValue: '15' }, { id: 'r-off', rmValue: ' 12.5 ' }, { id: 'r-2', rmValue: 0 }]);
    expect(r).toEqual({ status: 200, body: { set: ['r-1', 'r-off', 'r-2'], kept: [], gone: [] } });
    expect(await withoutValue()).toEqual(['r-3', 'r-4', 'r-5', 'r-6']);
    const now: Record<string, string> = { 'r-1': '15.00', 'r-off': '12.50', 'r-2': '0.00' };
    expect(await all()).toEqual(before.map(x => (now[x.id] ? { ...x, rmValue: now[x.id], updatedAt: expect.any(Date) } : x)));
  });

  it('saves none of them when one is wrong, and says which (400) (AC-PTS-234)', async () => {
    const before = await all();
    for (const rmValue of ['1,200', '-1', '1.234', 'RM15', '', '15.', '100000000', null, undefined]) {
      const r = await set([{ id: 'r-1', rmValue: '15' }, { id: 'r-2', rmValue }]);
      expect(r.status, String(rmValue)).toBe(400);
      expect(r.body.errors.map((e: { path: unknown[] }) => e.path), String(rmValue)).toEqual([['values', 1, 'rmValue']]);
    }
    expect(await all()).toEqual(before);
  });

  it('refuses an empty list, a reward listed twice, one with no id, and more than 500 at once (400) — and saves nothing', async () => {
    const before = await all();
    const many = (n: number) => [{ id: 'r-1', rmValue: '15' }, ...Array.from({ length: n - 1 }, (_, i) => ({ id: `x-${i}`, rmValue: '1' }))];
    const twice = await set([{ id: 'r-1', rmValue: '15' }, { id: 'r-1', rmValue: '20' }]);
    expect([twice.status, twice.body.errors[0].message]).toEqual([400, 'Each reward can be listed only once.']);
    for (const [what, values] of [['empty', []], ['no list', undefined], ['no id', [{ rmValue: '15' }]], ['501', many(501)]] as const) {
      expect((await set(values)).status, what).toBe(400);
    }
    expect(await all()).toEqual(before);
    const most = await set(many(500));
    expect([most.status, most.body.set, most.body.gone.length]).toEqual([200, ['r-1'], 499]);
  });

  it('keeps a value set meanwhile — RM 0.00 is one too — says so by name, skips a deleted reward, and still saves the others (AC-PTS-235)', async () => {
    const before = await all();
    const r = await set([{ id: 'r-coffee', rmValue: '20' }, { id: 'r-free', rmValue: '5' }, { id: 'r-deleted', rmValue: '7' }, { id: 'r-1', rmValue: '9.90' }]);
    expect(r).toEqual({
      status: 200,
      body: {
        set: ['r-1'], gone: ['r-deleted'],
        kept: [{ id: 'r-coffee', label: 'Coffee voucher', rmValue: '15.00' }, { id: 'r-free', label: 'Thank-you card', rmValue: '0.00' }],
      },
    });
    // The two that had a value weren't touched at all.
    expect(await all()).toEqual(before.map(x => (x.id === 'r-1' ? { ...x, rmValue: '9.90', updatedAt: expect.any(Date) } : x)));
  });

  it('skips a reward ticked “No money value” — it keeps no RM value and stays ticked, said by name — while the others are saved (ADR 0098 §5)', async () => {
    await db.insert(pointsRewardItems).values({ id: 'r-leave', icon: 'mug', label: 'Half-day leave', cost: 500, rmValue: null, noMoneyValue: true, active: true, createdAt: NOW, updatedAt: NOW });
    const before = (await db.select().from(pointsRewardItems).where(eq(pointsRewardItems.id, 'r-leave')))[0];
    const r = await set([{ id: 'r-leave', rmValue: '50' }, { id: 'r-1', rmValue: '15' }]);
    expect(r).toEqual({ status: 200, body: { set: ['r-1'], kept: [{ id: 'r-leave', label: 'Half-day leave', rmValue: null }], gone: [] } });
    expect((await db.select().from(pointsRewardItems).where(eq(pointsRewardItems.id, 'r-leave')))[0], 'not touched at all').toEqual(before);
  });

  it('never fills in a past redemption: those two still have none, and the next one has the new value (AC-PTS-236)', async () => {
    await db.insert(pointsTransactions).values({
      id: 'tx-mia', teacherId: 't-member', kind: 'earned', label: 'Great term', delta: 500, balanceAfter: 500, date: '2026-01-02', createdAt: NOW,
    });
    const redeem = () => who.mia.call('POST', '/api/teachers/t-member/rewards/redeem', { rewardId: 'r-1', cost: 80 });
    const past = [await redeem(), await redeem()].map(r => r.body.id);
    expect((await set([{ id: 'r-1', rmValue: '15' }])).body.set).toEqual(['r-1']);
    const next = (await redeem()).body.id;
    const recorded = Object.fromEntries((await db.select().from(rewardRedemptions)).map(x => [x.id, x.rmValue]));
    expect(recorded).toEqual({ [past[0]]: null, [past[1]]: null, [next]: '15.00' });
  });

  it('refuses a teacher and a Team Lead with “Grant points” (403) and saves nothing; an admin may', async () => {
    const before = await all();
    for (const name of ['mia', 'lead'] as const) expect((await set([{ id: 'r-1', rmValue: '15' }], who[name])).status, name).toBe(403);
    expect(await all()).toEqual(before);
    expect((await set([{ id: 'r-1', rmValue: '15' }], who.ada)).body.set).toEqual(['r-1']);
  });
});

describe('Rewards — two people setting RM values at the same moment', () => {
  it('waits for a value someone else is just saving, then keeps theirs and says so', async () => {
    let second!: Promise<Reply>;
    await db.transaction(async tx => {
      await tx.update(pointsRewardItems).set({ rmValue: '15.00' }).where(eq(pointsRewardItems.id, 'r-1'));
      second = set([{ id: 'r-1', rmValue: '20' }, { id: 'r-2', rmValue: '30' }]);
      await waitingOrDone(second);
    });
    expect((await second).body).toEqual({ set: ['r-2'], kept: [{ id: 'r-1', label: 'Reward r-1', rmValue: '15.00' }], gone: [] });
    expect([await valueOf('r-1'), await valueOf('r-2')]).toEqual(['15.00', '30.00']);
  });

  it('gives each reward the value of whoever was first — the other is told it — whatever order their lists are in', async () => {
    const ids = ['r-1', 'r-2', 'r-3', 'r-4'];
    for (let round = 0; round < 10; round++) {
      await db.update(pointsRewardItems).set({ rmValue: null });
      const [a, b] = await Promise.all([
        set(ids.map(id => ({ id, rmValue: '15' })), who.hope), set([...ids].reverse().map(id => ({ id, rmValue: '20' })), who.hana),
      ]);
      expect([a.status, b.status], `round ${round}`).toEqual([200, 200]);
      for (const id of ids) {
        const now = await valueOf(id);
        const [first, other] = now === '15.00' ? [a, b] : [b, a];
        expect(['15.00', '20.00'], `round ${round}`).toContain(now);
        expect([first.body.set.includes(id), other.body.set.includes(id)], `round ${round} ${id}`).toEqual([true, false]);
        expect(other.body.kept, `round ${round} ${id}`).toContainEqual({ id, label: `Reward ${id}`, rmValue: now });
      }
    }
  }, 60_000);
});
