import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { notifications, pointsEarningRules, pointsRewardItems, pointsTransactions, rewardRedemptions } from '../../db/schema.js';
import type { LiveServer } from './liveServer.js';
import { NOW, emptyPointsSettings, startPointsSettings, type People } from './pointsSettingsPeople.js';

// One confirm counts once (ADR 0047; points-rewards.md "Sent twice"), over real HTTP and the real login. A redeem or a grant
// carries an id the screen made — the id of the one ledger row it writes — so a confirm sent again after a lost answer
// gives back what the first did instead of spending or giving twice. Sent again with other points or reason, or after
// the row was removed: ALREADY_SENT, nothing added. An id someone else's row used: REQUEST_ID_USED, no details.
//
// Lee Lead grants to Mia Member, whom he manages; Mia redeems her own points; Hope is whole-school HR; Ada is an admin.

let server: LiveServer;
let who: People;
beforeAll(async () => { ({ server, people: who } = await startPointsSettings()); }, 120_000);
afterAll(async () => { await emptyPointsSettings(); await server?.close(); await pool.end(); });

// Mia has 200 points; a coffee voucher costs 100; Lee's rule "Helped a colleague" gives 20.
beforeEach(async () => {
  await emptyPointsSettings();
  await db.insert(pointsEarningRules).values({ id: 'rule-help', icon: 'star', label: 'Helped a colleague', amount: 20, createdAt: NOW, updatedAt: NOW });
  await db.insert(pointsRewardItems).values({ id: 'r-coffee', icon: 'mug', label: 'Coffee voucher', cost: 100, rmValue: '15.00', createdAt: NOW, updatedAt: NOW });
  await db.insert(pointsRewardItems).values({ id: 'r-lunch', icon: 'bowl', label: 'Lunch voucher', cost: 50, rmValue: '10.00', createdAt: NOW, updatedAt: NOW });
  await db.insert(pointsTransactions).values({ id: 'tx-mia', teacherId: 't-member', kind: 'earned', label: 'Great term', delta: 200, balanceAfter: 200, date: '2026-01-02', createdAt: NOW });
});

const GRANT = '/api/teachers/t-member/points/grant';
const REDEEM = '/api/teachers/t-member/rewards/redeem';
const grant = (requestId: string, body: object = {}, by = who.lead) => by.call('POST', GRANT, { amount: 20, label: 'Helped a colleague', ruleId: 'rule-help', requestId, ...body });
const redeem = (requestId: string, body: object = {}) => who.mia.call('POST', REDEEM, { rewardId: 'r-coffee', cost: 100, requestId, ...body });
const ledgerIds = async () => (await db.select({ id: pointsTransactions.id }).from(pointsTransactions)).map(r => r.id).sort();
const bells = async () => (await db.select().from(notifications)).length;
const balance = async () => (await who.mia.call('GET', '/api/teachers/t-member/points')).body.balance.current;
const USED = { status: 409, body: { code: 'REQUEST_ID_USED', message: 'That confirm was already used for something else. Try again.' } };

describe('A grant sent twice counts once (ADR 0047)', () => {
  it('gives it once, answers the second send with the same row, and tells Mia once', async () => {
    const id = randomUUID();
    const first = await grant(id);
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    expect(first.body.id).toBe(id);
    const bellsAfterFirst = await bells();
    const second = await grant(id);
    expect([second.status, second.body.id, second.body.repeated]).toEqual([200, id, true]);
    expect(await ledgerIds()).toEqual([id, 'tx-mia'].sort());
    expect(await bells()).toBe(bellsAfterFirst);
    expect(await balance()).toBe(220);
  });

  it('writes one row when the same grant arrives twice at the same moment', async () => {
    const id = randomUUID();
    const replies = await Promise.all([grant(id), grant(id)]);
    expect(replies.map(r => r.status).sort()).toEqual([200, 201]);
    expect(await ledgerIds()).toEqual([id, 'tx-mia'].sort());
  });

  it('refuses the same id sent with other points or another reason, naming what went through, and adds nothing', async () => {
    const id = randomUUID();
    await grant(id);
    const already = { status: 409, body: { code: 'ALREADY_SENT', amount: 20, label: 'Helped a colleague', message: 'Already sent: 20 pts for “Helped a colleague”. Nothing more was added.' } };
    expect(await grant(id, { amount: 30, ruleId: null, label: 'Helped a colleague' })).toEqual(already);
    expect(await grant(id, { ruleId: null, label: 'Something else' })).toEqual(already);
    expect(await ledgerIds()).toEqual([id, 'tx-mia'].sort());
  });

  it('answers a send whose earlier grant was removed since as removed, adding nothing', async () => {
    const id = randomUUID();
    await grant(id);
    expect((await who.ada.call('POST', `/api/transactions/${id}/remove`, { reason: 'Entered wrongly' })).status).toBeLessThan(300);
    expect(await grant(id)).toEqual({ status: 409, body: { code: 'ALREADY_SENT', removed: true, message: 'This was already given, then removed. Nothing more was added.' } });
    expect(await ledgerIds()).toEqual(['tx-mia']);
  });

  it('gives a repeated deduction back though the balance can’t take another — the repeat is answered before any refusal', async () => {
    const id = randomUUID();
    expect((await grant(id, { amount: -200, ruleId: null, label: 'Granted twice' })).status).toBe(201);
    expect(await balance()).toBe(0);
    const again = await grant(id, { amount: -200, ruleId: null, label: 'Granted twice' });
    expect([again.status, again.body.repeated]).toEqual([200, true]);
    expect(await balance()).toBe(0);
  });

  it('refuses an id another granter used, or one a redeem used, without saying what it was', async () => {
    const id = randomUUID();
    await grant(id);
    expect(await grant(id, {}, who.ada)).toEqual(USED);
    const spent = randomUUID();
    expect((await redeem(spent)).status).toBe(201);
    expect(await grant(spent)).toEqual(USED);
    expect((await ledgerIds()).length).toBe(3);
  });

  it('refuses a request id that isn’t a lower-case UUID', async () => {
    for (const requestId of ['abc', randomUUID().toUpperCase(), `${randomUUID()}x`]) expect((await grant(requestId)).status, requestId).toBe(400);
    expect(await ledgerIds()).toEqual(['tx-mia']);
  });
});

describe('A redeem sent twice spends once (ADR 0047)', () => {
  it('spends once, answers the second send with the same redemption, and tells HR once', async () => {
    const id = randomUUID();
    const first = await redeem(id);
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    const bellsAfterFirst = await bells();
    const second = await redeem(id);
    expect([second.status, second.body.id, second.body.repeated]).toEqual([200, first.body.id, true]);
    expect(await db.select().from(rewardRedemptions)).toHaveLength(1);
    expect(await balance()).toBe(100);
    expect(await bells()).toBe(bellsAfterFirst);
  });

  it('spends once when the same redeem arrives twice at the same moment', async () => {
    const id = randomUUID();
    const replies = await Promise.all([redeem(id), redeem(id)]);
    expect(replies.map(r => r.status).sort()).toEqual([200, 201]);
    expect(await db.select().from(rewardRedemptions)).toHaveLength(1);
    expect(await balance()).toBe(100);
  });

  it('gives the earlier redemption back even after the price changed, it sold out and the points ran short — never “nothing was spent”', async () => {
    const id = randomUUID();
    const first = await redeem(id);
    expect((await redeem(randomUUID())).status).toBe(201); // balance now 0
    await db.update(pointsRewardItems).set({ cost: 150, stock: 'out' }).where(eq(pointsRewardItems.id, 'r-coffee'));
    const again = await redeem(id);
    expect([again.status, again.body.id, again.body.repeated]).toEqual([200, first.body.id, true]);
    expect(await db.select().from(rewardRedemptions)).toHaveLength(2);
  });

  it('gives back a redemption HR cancelled since as cancelled, spending nothing more', async () => {
    const id = randomUUID();
    const first = await redeem(id);
    expect((await who.hope.call('POST', `/api/redemptions/${first.body.id}/cancel`, { reason: 'Out of stock at the shop' })).status).toBeLessThan(300);
    const again = await redeem(id);
    expect([again.status, again.body.status, again.body.repeated]).toEqual([200, 'cancelled', true]);
    expect(await db.select().from(rewardRedemptions)).toHaveLength(1);
  });

  it('refuses the same id for another reward, or one a grant used, without saying what it was', async () => {
    const id = randomUUID();
    await redeem(id);
    expect(await redeem(id, { rewardId: 'r-lunch', cost: 50 })).toEqual(USED);
    const given = randomUUID();
    await grant(given);
    expect(await redeem(given)).toEqual(USED);
    expect(await db.select().from(rewardRedemptions)).toHaveLength(1);
  });
});
