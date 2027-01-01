import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  notifications, pointsEarningRules, pointsRewardItems, pointsTransactionChanges, pointsTransactions, rewardRedemptions, teachers,
  users,
} from '../../db/schema.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// A reward's RM value (FB-102 B9; points-rewards.md BR-PTS-11, 15, 26 a–g, 30; AC-PTS-31, 94, 95), over real HTTP,
// through the real login:
//   • HR saves it as typed (RM 0.00 or more, at most 2 decimals); a new reward needs one unless ticked “No money value”; once set it can be
//     changed, and cleared only by ticking “No money value” (ADR 0098 §5); a reward made before release saves other changes and keeps none;
//   • each redemption keeps the value of the day it was redeemed — none if the reward had none, even after HR sets one;
//   • staff are never sent it: not in the catalogue, someone's rewards list, one redemption or the redeem reply — not
//     to the owner, their Team Lead, HR or an admin reading through those staff endpoints. Nor who delivered or
//     cancelled a reward, or their account (the days are sent). HR's own Settings list and HR's replies when they move or
//     cancel a reward keep the value and the names;
//   • a reward's voucher code and instructions go only to its owner, and to nobody once it's cancelled (BR-PTS-70).
//
//   Lee Lead (t-lead, built-in Team Lead) ← Mia Member (t-member); Hope HR (t-hope, built-in HR Manager — whole-school
//   HR); Ada Admin (t-ada, an admin on the staff list).

const NOW = new Date('2026-01-01T00:00:00Z');
const teacher = (id: string, name: string, reportsToTeacherId: string | null = null) =>
  ({ id, name, color: '#7c3aed', reportsToTeacherId, createdAt: NOW, updatedAt: NOW });
/** A reward the way staff should never see it: with its RM value, or none (made before release). */
const reward = (id: string, label: string, rmValue: string | null, cost = 80) =>
  ({ id, icon: 'mug', label, cost, rmValue, createdAt: NOW, updatedAt: NOW });
const HIDDEN = ['rmValue', 'deliveredByName', 'cancelledByName', 'deliveredByUserId', 'cancelledByUserId'] as const;

let server: LiveServer;
let mia: Caller;
let lead: Caller;
let hope: Caller;
let ada: Caller;

beforeAll(async () => {
  await resetTables(
    rewardRedemptions, pointsTransactionChanges, pointsTransactions, pointsRewardItems, pointsEarningRules, notifications, users, teachers,
  );
  await db.insert(teachers).values([
    teacher('t-lead', 'Lee Lead'), teacher('t-member', 'Mia Member', 't-lead'), teacher('t-hope', 'Hope HR'), teacher('t-ada', 'Ada Admin'),
  ]);
  await db.insert(users).values([
    await activeUser({ id: 'u-member', email: 'mia@kindertech.test', name: 'Mia Member', role: 'USER', teacherId: 't-member' }),
    await activeUser({ id: 'u-lead', email: 'lead@kindertech.test', name: 'Lee Lead', role: 'USER', teacherId: 't-lead', authRoleId: 'builtin:TEAM_LEAD' }),
    await activeUser({ id: 'u-hope', email: 'hope@kindertech.test', name: 'Hope HR', role: 'USER', teacherId: 't-hope', authRoleId: 'builtin:HR_MANAGER' }),
    await activeUser({ id: 'u-ada', email: 'ada@kindertech.test', name: 'Ada Admin', role: 'ADMIN', teacherId: 't-ada' }),
  ]);
  server = await startLiveServer();
  mia = await signIn(server.base, 'mia@kindertech.test', PASSWORD);
  lead = await signIn(server.base, 'lead@kindertech.test', PASSWORD);
  hope = await signIn(server.base, 'hope@kindertech.test', PASSWORD);
  ada = await signIn(server.base, 'ada@kindertech.test', PASSWORD);
}, 120_000);

// Two rewards — a coffee voucher worth RM 15.00 and an old lunch voucher made before release, with no value — and Mia
// with 500 points.
beforeEach(async () => {
  await resetTables(rewardRedemptions, pointsTransactionChanges, pointsTransactions, pointsRewardItems, notifications);
  await db.insert(pointsRewardItems).values([reward('r-coffee', 'Coffee voucher', '15.00'), reward('r-old', 'Lunch voucher', null)]);
  await db.insert(pointsTransactions).values({
    id: 'tx-mia', teacherId: 't-member', kind: 'earned', label: 'Great term', delta: 500, balanceAfter: 500, date: '2026-01-02', createdAt: NOW,
  });
});
afterAll(async () => { await server?.close(); await pool.end(); });

const NEW = { icon: 'gift', label: 'Movie ticket', cost: 120 };
const storedReward = async (id: string) => (await db.select().from(pointsRewardItems).where(eq(pointsRewardItems.id, id)))[0];
const storedRedemption = async (id: string) => (await db.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, id)))[0];
/** Which field the server refused (the form shows the message under the field it names). */
const refusedField = (body: { errors?: { path: unknown[] }[] }) => body.errors?.map(e => e.path[0]);

describe('A reward’s RM value — what HR can save (BR-PTS-26 a, b, c; AC-PTS-31, 94)', () => {
  it('saves a new reward’s RM value of 15, 15.5 or 0 to the cent (15.00, 15.50, 0.00) — spaces around it ignored — and sends it back to HR', async () => {
    for (const [typed, kept] of [['15', '15.00'], ['15.5', '15.50'], ['0', '0.00'], ['99999999.99', '99999999.99'], [' 12.30 ', '12.30']] as const) {
      const r = await hope.call('POST', '/api/points/rewards', { ...NEW, rmValue: typed });
      expect(r.status, typed).toBe(201);
      expect(r.body.rmValue, typed).toBe(kept);
      expect((await storedReward(r.body.id)).rmValue, typed).toBe(kept);
    }
  });

  it('refuses a new reward with no RM value, one below 0, with 3 decimals, a comma, “RM” in front or over RM 99,999,999.99 — naming the RM value — and saves nothing', async () => {
    const before = (await db.select().from(pointsRewardItems)).length;
    const missing = await hope.call('POST', '/api/points/rewards', NEW);
    expect(missing.status).toBe(400);
    expect(refusedField(missing.body)).toEqual(['rmValue']);
    for (const rmValue of ['-1', '1.234', '1,200', 'RM15', '', '15.', '100000000', null]) {
      const r = await hope.call('POST', '/api/points/rewards', { ...NEW, rmValue });
      expect(r.status, String(rmValue)).toBe(400);
      expect(refusedField(r.body), String(rmValue)).toEqual(['rmValue']);
    }
    expect((await db.select().from(pointsRewardItems)).length).toBe(before);
  });

  it('lets HR change a reward’s RM value but never blank it — an empty or no value is refused and the reward keeps its RM 15.00; only ticking “No money value” clears it (AC-PTS-94, 454)', async () => {
    for (const rmValue of [null, '']) {
      const r = await hope.call('PATCH', '/api/points/rewards/r-coffee', { label: 'Coffee voucher', rmValue });
      expect(r.status, String(rmValue)).toBe(400);
      expect(refusedField(r.body), String(rmValue)).toEqual(['rmValue']);
    }
    expect((await storedReward('r-coffee')).rmValue).toBe('15.00');
    const changed = await hope.call('PATCH', '/api/points/rewards/r-coffee', { rmValue: '18.5' });
    expect(changed.status).toBe(200);
    expect(changed.body.rmValue).toBe('18.50');
    const ticked = await hope.call('PATCH', '/api/points/rewards/r-coffee', { noMoneyValue: true });
    expect([ticked.status, ticked.body.rmValue, ticked.body.noMoneyValue]).toEqual([200, null, true]);
    expect((await storedReward('r-coffee')).rmValue).toBeNull();
  });

  it('saves a name change to a reward made before release without asking for an RM value, and it still has none (AC-PTS-94)', async () => {
    const r = await hope.call('PATCH', '/api/points/rewards/r-old', { label: 'Lunch voucher (any café)', cost: 90 });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ label: 'Lunch voucher (any café)', cost: 90, rmValue: null });
    expect(await storedReward('r-old')).toMatchObject({ label: 'Lunch voucher (any café)', rmValue: null });
  });

  it('shows HR every reward’s RM value, or none, in Settings’ list', async () => {
    const r = await hope.call('GET', '/api/points/manage/rewards');
    expect(r.status).toBe(200);
    expect(r.body.map((x: { id: string; rmValue: string | null }) => [x.id, x.rmValue]).sort())
      .toEqual([['r-coffee', '15.00'], ['r-old', null]]);
  });
});

describe('Staff are never sent an RM value, or who delivered or cancelled a reward (BR-PTS-26 f, 30, 66, 70, 84; AC-PTS-31, 69, 98)', () => {
  const DAY_GIVEN = new Date('2026-01-06T02:00:00.000Z');
  const DAY_VOID = new Date('2026-01-07T03:00:00.000Z');
  /**
   * Mia's three rewards, all worth RM 15.00: one delivered by Hope (with a voucher code and how to use it), one cancelled
   * by Ada, one still in her wallet.
   */
  async function miasRewards() {
    const base = {
      teacherId: 't-member', rewardId: 'r-coffee', label: 'Coffee voucher', icon: 'mug', pointsSpent: 80, rmValue: '15.00',
      redeemedDate: '2026-01-05', createdAt: NOW, updatedAt: NOW,
    };
    await db.insert(rewardRedemptions).values([
      {
        ...base, id: 'rd-given', redemptionCode: 'RDM-260105-GIVN', status: 'delivered', voucherCode: 'KC-LUNCH-9F4M',
        instructions: 'Show it at the counter.', deliveredAt: DAY_GIVEN, deliveredByName: 'Hope HR', deliveredByUserId: 'u-hope',
      },
      { ...base, id: 'rd-void', redemptionCode: 'RDM-260105-VOID', status: 'cancelled', cancelReason: 'Out of stock', cancelledAt: DAY_VOID, cancelledByName: 'Ada Admin', cancelledByUserId: 'u-ada' },
      { ...base, id: 'rd-wallet', redemptionCode: 'RDM-260105-WALL', status: 'redeemed' },
    ]);
  }
  const expectNothingHidden = (body: object, who: string) => {
    for (const key of HIDDEN) expect(body, `${who}: ${key}`).not.toHaveProperty(key);
    for (const account of ['u-hope', 'u-ada', '@']) expect(JSON.stringify(body), `${who}: ${account}`).not.toContain(account);
  };
  const VIEWERS = [['Team Lead', () => lead], ['HR Manager', () => hope], ['admin', () => ada]] as const;
  const EVERYONE = [['owner', () => mia], ...VIEWERS] as const;
  /** Mia's rewards as `who` gets them: the list, and each one's page. */
  const read = async (who: Caller) => {
    const list = await who.call('GET', '/api/teachers/t-member/rewards');
    expect(list.status).toBe(200);
    const pages = [];
    for (const id of ['rd-given', 'rd-void', 'rd-wallet']) {
      const one = await who.call('GET', `/api/redemptions/${id}`);
      expect(one.status, id).toBe(200);
      pages.push(one.body);
    }
    return { list: list.body as Record<string, unknown>[], pages: pages as Record<string, unknown>[] };
  };

  it('leaves the RM value out of the reward catalogue staff read — for a teacher, a Team Lead, HR and an admin alike', async () => {
    for (const [name, who] of [['teacher', mia], ['Team Lead', lead], ['HR Manager', hope], ['admin', ada]] as const) {
      const r = await who.call('GET', '/api/points/rewards');
      expect(r.status, name).toBe(200);
      expect(r.body.map((x: { id: string }) => x.id).sort(), name).toEqual(['r-coffee', 'r-old']);
      for (const item of r.body) expect(item, `${name}: ${item.id}`).not.toHaveProperty('rmValue');
    }
  });

  it('never sends the RM value, or who delivered or cancelled it or their account, in someone’s rewards list — to the owner, their Team Lead, HR or an admin (AC-PTS-98)', async () => {
    await miasRewards();
    for (const [name, who] of EVERYONE) {
      const { list } = await read(who());
      expect(list.map(x => x.id).sort(), name).toEqual(['rd-given', 'rd-void', 'rd-wallet']);
      for (const row of list) expectNothingHidden(row, `${name}: ${row.id}`);
    }
  });

  it('never sends the RM value, or who delivered or cancelled it or their account, on one reward’s page — to the owner, their Team Lead, HR or an admin (AC-PTS-98)', async () => {
    await miasRewards();
    for (const [name, who] of EVERYONE) {
      for (const page of (await read(who())).pages) expectNothingHidden(page, `${name}: ${page.id}`);
    }
  });

  it('still sends everyone the days a reward was delivered and cancelled — Past rewards shows and orders by them (AC-PTS-98)', async () => {
    await miasRewards();
    for (const [name, who] of EVERYONE) {
      const { list, pages } = await read(who());
      for (const [where, rows] of [['list', list], ['page', pages]] as const) {
        expect(rows.find(r => r.id === 'rd-given'), `${name} ${where}`).toMatchObject({ deliveredAt: DAY_GIVEN.toISOString() });
        expect(rows.find(r => r.id === 'rd-void'), `${name} ${where}`).toMatchObject({ cancelledAt: DAY_VOID.toISOString(), cancelReason: 'Out of stock' });
      }
    }
  });

  it('sends a delivered reward’s voucher code and how to use it only to its owner — their Team Lead, HR and an admin reading their Rewards get neither (BR-PTS-70; AC-PTS-69)', async () => {
    await miasRewards();
    const own = await read(mia);
    for (const [where, rows] of [['list', own.list], ['page', own.pages]] as const) {
      expect(rows.find(r => r.id === 'rd-given'), `owner ${where}`).toMatchObject({ voucherCode: 'KC-LUNCH-9F4M', instructions: 'Show it at the counter.' });
    }
    for (const [name, who] of VIEWERS) {
      const { list, pages } = await read(who());
      for (const [where, rows] of [['list', list], ['page', pages]] as const) {
        expect(rows.find(r => r.id === 'rd-given'), `${name} ${where}`).toMatchObject({ voucherCode: null, instructions: null });
      }
      expect(JSON.stringify([list, pages]), name).not.toContain('Show it at the counter.');
      expect(JSON.stringify([list, pages]), name).not.toContain('KC-LUNCH-9F4M');
    }
  });

  it('sends nobody — not even its owner — the voucher code or instructions of a reward once it’s cancelled (BR-PTS-70)', async () => {
    const r = await mia.call('POST', '/api/teachers/t-member/rewards/redeem', { rewardId: 'r-coffee', cost: 80 });
    expect((await hope.call('PATCH', `/api/redemptions/${r.body.id}`, { status: 'pending', voucherCode: 'KC-SOON-0001', instructions: 'Collect it from the office.' })).status).toBe(200);
    expect((await mia.call('GET', `/api/redemptions/${r.body.id}`)).body).toMatchObject({ voucherCode: 'KC-SOON-0001', instructions: 'Collect it from the office.' });
    expect((await ada.call('POST', `/api/redemptions/${r.body.id}/cancel`, { reason: 'Out of stock' })).status).toBe(200);
    // Cleared on the server too, like the voucher code (BR-PTS-85, changed 2026-12-18) — nothing left to send.
    expect(await storedRedemption(r.body.id)).toMatchObject({ voucherCode: null, instructions: null });
    for (const [name, who] of EVERYONE) {
      const one = await who().call('GET', `/api/redemptions/${r.body.id}`);
      expect(one.body, name).toMatchObject({ status: 'cancelled', voucherCode: null, instructions: null });
      const list = (await who().call('GET', '/api/teachers/t-member/rewards')).body as Record<string, unknown>[];
      expect(list.find(x => x.id === r.body.id), name).toMatchObject({ voucherCode: null, instructions: null });
    }
  });

  it('sends the person who redeems a reward no RM value in the reply', async () => {
    const r = await mia.call('POST', '/api/teachers/t-member/rewards/redeem', { rewardId: 'r-coffee', cost: 80 });
    expect(r.status).toBe(201);
    expectNothingHidden(r.body, 'redeem reply');
  });

  it('keeps the RM value and who did it, by name, in HR’s own replies when they deliver or cancel a reward — never their account (AC-PTS-98)', async () => {
    const a = await mia.call('POST', '/api/teachers/t-member/rewards/redeem', { rewardId: 'r-coffee', cost: 80 });
    const b = await mia.call('POST', '/api/teachers/t-member/rewards/redeem', { rewardId: 'r-coffee', cost: 80 });
    const delivered = await hope.call('PATCH', `/api/redemptions/${a.body.id}`, { status: 'delivered' });
    expect(delivered.status).toBe(200);
    expect(delivered.body).toMatchObject({ status: 'delivered', rmValue: '15.00', deliveredByName: 'Hope HR' });
    const cancelled = await ada.call('POST', `/api/redemptions/${b.body.id}/cancel`, { reason: 'Out of stock' });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body).toMatchObject({ status: 'cancelled', rmValue: '15.00', cancelledByName: 'Ada Admin' });
    for (const body of [delivered.body, cancelled.body]) {
      expect(body).not.toHaveProperty('deliveredByUserId');
      expect(body).not.toHaveProperty('cancelledByUserId');
    }
  });

  it('names who already delivered or cancelled a reward when HR is refused for being too late — by name, never their account (AC-PTS-98)', async () => {
    await miasRewards();
    for (const [what, call] of [
      ['deliver again', () => ada.call('PATCH', '/api/redemptions/rd-given', { status: 'delivered' })],
      ['cancel a delivered one', () => ada.call('POST', '/api/redemptions/rd-given/cancel', { reason: 'Changed our mind' })],
    ] as const) {
      const r = await call();
      expect(r.status, what).toBe(409);
      expect(r.body, what).toMatchObject({ deliveredByName: 'Hope HR', deliveredAt: DAY_GIVEN.toISOString() });
      expect(JSON.stringify(r.body), what).not.toContain('u-hope');
    }
    for (const [what, call] of [
      ['move a cancelled one', () => hope.call('PATCH', '/api/redemptions/rd-void', { status: 'delivered' })],
      ['cancel again', () => hope.call('POST', '/api/redemptions/rd-void/cancel', { reason: 'Out of stock' })],
    ] as const) {
      const r = await call();
      expect(r.status, what).toBe(409);
      expect(r.body, what).toMatchObject({ cancelledByName: 'Ada Admin', cancelledAt: DAY_VOID.toISOString() });
      expect(JSON.stringify(r.body), what).not.toContain('u-ada');
    }
  });
});

describe('A redemption keeps the RM value of the day it was redeemed (BR-PTS-15, 26 d, e; AC-PTS-31, 95)', () => {
  it('copies the reward’s RM value onto the redemption, and keeps it when HR changes the reward’s value later', async () => {
    const r = await mia.call('POST', '/api/teachers/t-member/rewards/redeem', { rewardId: 'r-coffee', cost: 80 });
    expect(r.status).toBe(201);
    expect((await storedRedemption(r.body.id)).rmValue).toBe('15.00');
    expect((await hope.call('PATCH', '/api/points/rewards/r-coffee', { rmValue: '20' })).status).toBe(200);
    expect((await storedRedemption(r.body.id)).rmValue).toBe('15.00');
  });

  it('lets staff redeem a reward with no RM value just like any other — the same reply — and the redemption keeps none, even after HR sets one (AC-PTS-95)', async () => {
    const valued = await mia.call('POST', '/api/teachers/t-member/rewards/redeem', { rewardId: 'r-coffee', cost: 80 });
    const old = await mia.call('POST', '/api/teachers/t-member/rewards/redeem', { rewardId: 'r-old', cost: 80 });
    expect(old.status).toBe(201);
    expect(old.body).toMatchObject({ label: 'Lunch voucher', pointsSpent: 80, status: 'redeemed', voucherCode: null });
    // Staff see no difference: the same fields come back for both.
    expect(Object.keys(old.body).sort()).toEqual(Object.keys(valued.body).sort());
    expect((await storedRedemption(old.body.id)).rmValue).toBeNull();
    expect((await hope.call('PATCH', '/api/points/rewards/r-old', { rmValue: '30' })).status).toBe(200);
    expect((await storedReward('r-old')).rmValue).toBe('30.00');
    expect((await storedRedemption(old.body.id)).rmValue).toBeNull();
  });
});
