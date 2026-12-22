import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { notifications, pointsRewardItems, pointsTransactions, rewardRedemptions, teachers } from '../../db/schema.js';
import { waitingOrDone } from './lockWaits.js';
import type { LiveServer, Reply } from './liveServer.js';
import { NOW, emptyPointsSettings, startPointsSettings, type People } from './pointsSettingsPeople.js';

// Nobody pays a price they didn't see (FB-118; ADR 0044; points-rewards.md BR-PTS-204; AC-PTS-221, 223, 242, 245, 246 — the
// server's half), over real HTTP: a redeem sends the price on the screen, and is refused when the reward costs something else,
// or when no price came. Each refusal's words, which one is said when several apply, and that nothing is ever written.

let server: LiveServer;
let who: People;
beforeAll(async () => { ({ server, people: who } = await startPointsSettings()); }, 120_000);
afterAll(async () => { await emptyPointsSettings(); await server?.close(); await pool.end(); });

// Mia has 200 points; a coffee voucher costs 100.
beforeEach(async () => {
  await emptyPointsSettings();
  await db.insert(pointsRewardItems).values({ id: 'r-coffee', icon: 'mug', label: 'Coffee voucher', cost: 100, rmValue: '15.00', createdAt: NOW, updatedAt: NOW });
  await db.insert(pointsTransactions).values({ id: 'tx-mia', teacherId: 't-member', kind: 'earned', label: 'Great term', delta: 200, balanceAfter: 200, date: '2026-01-02', createdAt: NOW });
});

const redeem = (body: object): Promise<Reply> => who.mia.call('POST', '/api/teachers/t-member/rewards/redeem', { rewardId: 'r-coffee', ...body });
const hr = async (change: object) => expect((await who.hope.call('PATCH', '/api/points/rewards/r-coffee', change)).status).toBe(200);
const points = async () => (await who.mia.call('GET', '/api/teachers/t-member/points')).body.balance.current;
const expectNothingSpent = async () => {
  expect((await db.select().from(pointsTransactions)).map(r => r.id)).toEqual(['tx-mia']);
  expect(await db.select().from(rewardRedemptions)).toEqual([]);
  expect(await db.select().from(notifications)).toEqual([]);
};
const no = (message: string, code?: string) => ({ status: 409, body: { ...(code ? { code } : {}), message } });
const PRICE = (cost: string) => no(`The price changed to ${cost} pts. Nothing was spent.`, 'PRICE_CHANGED');
const GONE = { status: 404, body: { message: 'It was taken off the list. Nothing was spent.' } };
const SOLD_OUT = no('It has just sold out. Nothing was spent.');
const OLD_PAGE = no('This page is out of date. Reload it and try again.');
const TOO_FEW = no('Your balance has changed. Nothing was spent.');

describe('Redeeming at the price on the screen (BR-PTS-204)', () => {
  it('is refused when HR has raised or lowered the price since, saying the new one, and spends nothing; at the new price it goes through (AC-PTS-223)', async () => {
    for (const [cost, shown] of [[150, '150'], [80, '80']] as const) {
      await hr({ cost });
      expect(await redeem({ cost: 100 })).toEqual(PRICE(shown));
      await expectNothingSpent();
    }
    const r = await redeem({ cost: 80 });
    expect([r.status, r.body.pointsSpent, await points()]).toEqual([201, 80, 120]);
  });

  it('is refused when no price came with it, as from a page opened before this, and spends nothing (AC-PTS-246)', async () => {
    expect(await redeem({})).toEqual(OLD_PAGE);
    await expectNothingSpent();
  });

  it('says the price changed, not that the points are too few, when both are true (AC-PTS-245)', async () => {
    await hr({ cost: 1300 });
    expect(await redeem({ cost: 100 })).toEqual(PRICE('1,300'));
    await expectNothingSpent();
  });

  it('says the balance has changed when the price is right but the points are too few; exactly enough is enough (AC-PTS-221)', async () => {
    for (let i = 0; i < 2; i++) expect((await redeem({ cost: 100 })).status).toBe(201);
    expect(await redeem({ cost: 100 })).toEqual(TOO_FEW);
    expect(await points()).toBe(0);
    expect(await db.select().from(rewardRedemptions)).toHaveLength(2);
  });

  it('says only the first reason when several are true: off the list, then sold out, then an old page, then the price', async () => {
    await hr({ cost: 1300, stock: 'out', active: false });
    for (const body of [{}, { cost: 100 }]) expect(await redeem(body), 'off the list').toEqual(GONE);
    await hr({ active: true });
    for (const body of [{}, { cost: 100 }]) expect(await redeem(body), 'sold out').toEqual(SOLD_OUT);
    await hr({ stock: 'in' });
    expect(await redeem({}), 'an old page').toEqual(OLD_PAGE);
    expect(await redeem({ cost: 100 }), 'the price').toEqual(PRICE('1,300'));
    expect(await redeem({ cost: 1300 }), 'the points').toEqual(TOO_FEW);
    await expectNothingSpent();
  });

  it('is refused when the reward was deleted, in the same words as one switched off (AC-PTS-242)', async () => {
    expect((await who.hope.call('DELETE', '/api/points/rewards/r-coffee')).status).toBeLessThan(300);
    expect(await redeem({ cost: 100 })).toEqual(GONE);
    await expectNothingSpent();
  });

  it('refuses a price that isn’t a whole number (400), and spends nothing', async () => {
    for (const cost of ['100', 100.5, null]) expect((await redeem({ cost })).status, String(cost)).toBe(400);
    await expectNothingSpent();
  });

  it('refuses with the new price, spending nothing, when HR changes it in the very moment it’s being redeemed — the price is checked after the wait (ADR 0047)', async () => {
    let redeeming!: Promise<Reply>;
    let answered = false;
    await db.transaction(async tx => {
      // Someone else is changing Mia's points, so the redeem waits, its price already checked.
      await tx.select({ id: teachers.id }).from(teachers).where(eq(teachers.id, 't-member')).for('update');
      redeeming = redeem({ cost: 100 });
      redeeming.then(() => { answered = true; });
      await waitingOrDone(redeeming);
      expect(answered, 'answered without waiting').toBe(false);
      await hr({ cost: 300 });
    });
    expect(await redeeming).toEqual(PRICE('300'));
    await expectNothingSpent();
  });
});
