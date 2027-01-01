import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { pointsEarningRules, pointsRewardItems, pointsTransactions, rewardRedemptions, systemSettings } from '../../db/schema.js';
import { waitingOrDone } from './lockWaits.js';
import type { LiveServer, Reply } from './liveServer.js';
import { NOW, emptyPointsSettings, startPointsSettings, type People } from './pointsSettingsPeople.js';

// How often each earning rule and reward is used, on HR's Settings lists only, over real HTTP and the real login (ADR 0046 A;
// points-rewards.md BR-PTS-208, 210 to 212, 214, 215, 217; AC-PTS-226 to 230, 232, 237, 238, 240 — the server's half):
//   • counts over the whole school, by id: the last 12 months back from the Malaysian day, ever, and the last day;
//   • switching off or changing the stock from the list changes nothing else;
//   • deleting keeps the history and what's waiting;
//   • staff lists carry exactly the fields staff may see — never a count, what's waiting, an RM value or an item that's off.
//
// The clock stands at 01:30 on 1 January 2027 in Malaysia — still 31 December 2026 in UTC. "The last 12 months" are the days
// after 1 January 2026.

const CLOCK = new Date('2026-12-31T17:30:00Z');
const INTEGRITY = { id: 'cv-1', name: 'Integrity' };
let server: LiveServer;
let who: People;
beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(CLOCK);
  ({ server, people: who } = await startPointsSettings());
}, 120_000);
afterAll(async () => { vi.useRealTimers(); await emptyPointsSettings(); await server?.close(); await pool.end(); });

const rule = (id: string, label: string, active = true) =>
  ({ id, icon: 'star', label, description: 'Any branch.', amount: 20, coreValueIds: ['cv-1'] as never, active, createdAt: NOW, updatedAt: NOW });
const reward = (id: string, label: string, active = true) =>
  ({ id, icon: 'mug', label, sub: 'Any café', cost: 80, rmValue: '15.00', active, createdAt: NOW, updatedAt: NOW });

beforeEach(async () => {
  await emptyPointsSettings();
  await db.insert(systemSettings).values({ id: 's-values', key: 'company_core_values', value: [INTEGRITY] as never, updatedAt: NOW });
  await db.insert(pointsEarningRules).values([rule('rule-1', 'Kind words'), rule('rule-2', 'On time'), rule('rule-off', 'Retired rule', false)]);
  await db.insert(pointsRewardItems).values([reward('r-coffee', 'Coffee voucher'), reward('r-lunch', 'Lunch voucher'), reward('r-off', 'Retired prize', false)]);
});

type Ledger = typeof pointsTransactions.$inferInsert;
type Redemption = typeof rewardRedemptions.$inferInsert;
let n = 0;
/** One grant per day given, for `ruleId`. */
const grants = (ruleId: string | null, days: string[], more: Partial<Ledger> = {}) => db.insert(pointsTransactions).values(days.map(date => (
  { id: `tx-${++n}`, teacherId: 't-member', kind: 'earned' as const, label: 'Kind words', delta: 20, balanceAfter: 500, date, ruleId, createdAt: NOW, ...more }
)));
const redemption = (rewardId: string, status: Redemption['status'], redeemedDate: string): Redemption => ({
  id: `rd-${++n}`, teacherId: 't-member', rewardId, label: 'Coffee voucher', icon: 'mug', pointsSpent: 80, rmValue: '15.00', status,
  redemptionCode: `RDM-${n}`, redeemedDate, createdAt: NOW, updatedAt: NOW,
});
const days = (month: string, count: number) => Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);

type Row = { id: string; usage: { last12Months: number; total: number; lastOn: string | null }; waiting?: number } & Record<string, unknown>;
const manage = async (what: 'rules' | 'rewards', as: People[keyof People] = who.hope) => {
  const r = await as.call('GET', `/api/points/manage/${what}`);
  expect(r.status).toBe(200);
  return r.body as Row[];
};
const ruleRow = async (id: string) => (await manage('rules')).find(r => r.id === id)!;
const rewardRow = async (id: string) => (await manage('rewards')).find(r => r.id === id)!;
const NEVER = { last12Months: 0, total: 0, lastOn: null };

describe('Earning rules — how often each was given', () => {
  it('counts 12 in the last 12 months, one corrected, and 4 before that — not one that was removed — with the last day (AC-PTS-226)', async () => {
    await grants('rule-1', [...days('2026-11', 10), '2026-12-05']);
    await grants('rule-1', days('2025-06', 4));
    await grants('rule-1', ['2026-12-24'], { id: 'tx-fix' });
    await grants('rule-1', ['2026-12-30'], { id: 'tx-oops' });
    expect((await ruleRow('rule-1')).usage).toEqual({ last12Months: 13, total: 17, lastOn: '2026-12-30' });
    expect((await who.ada.call('PATCH', '/api/transactions/tx-fix', { amount: 15, reason: 'Typed 20 by mistake' })).status).toBe(200);
    expect((await who.ada.call('POST', '/api/transactions/tx-oops/remove', { reason: 'Wrong person' })).status).toBe(200);
    expect((await ruleRow('rule-1')).usage).toEqual({ last12Months: 12, total: 16, lastOn: '2026-12-24' });
    // Only that rule's.
    expect((await ruleRow('rule-2')).usage).toEqual(NEVER);
  });

  it('runs back from today in Malaysia: on 1 January last December still counts, the same day a year ago doesn’t, the day after does (AC-PTS-227)', async () => {
    await grants('rule-1', ['2025-12-31', '2026-01-01']);
    expect((await ruleRow('rule-1')).usage).toEqual({ last12Months: 0, total: 2, lastOn: '2026-01-01' });
    await grants('rule-1', ['2026-01-02', '2026-12-31', '2027-01-01']);
    expect((await ruleRow('rule-1')).usage).toEqual({ last12Months: 3, total: 5, lastOn: '2027-01-01' });
  });

  it('shows the last day for a rule last given 14 months ago, and none only for one never given (AC-PTS-227)', async () => {
    await grants('rule-1', ['2025-11-03', '2025-10-01']);
    expect((await ruleRow('rule-1')).usage).toEqual({ last12Months: 0, total: 2, lastOn: '2025-11-03' });
    expect((await ruleRow('rule-off')).usage).toEqual(NEVER);
  });

  it('counts a real grant from the rule at once, over every staff member, and still after the rule is renamed', async () => {
    for (const teacherId of ['t-member', 't-lead']) {
      expect((await who.ada.call('POST', `/api/teachers/${teacherId}/points/grant`, { amount: 20, label: 'Kind words', ruleId: 'rule-1' })).status, teacherId).toBe(201);
    }
    const renamed = await who.hope.call('PATCH', '/api/points/rules/rule-1', { label: 'Kind to others' });
    expect(renamed.body).toMatchObject({ label: 'Kind to others', usage: { last12Months: 2, total: 2, lastOn: '2027-01-01' } });
    expect(await ruleRow('rule-1')).toEqual(renamed.body);
  });

  it('never counts points with no rule (“Other reason”) even under a rule’s own name, nor anything that isn’t a grant', async () => {
    await grants(null, ['2026-12-01']);
    await grants('rule-1', ['2026-12-02'], { kind: 'deducted', delta: -20 });
    expect((await manage('rules')).map(r => r.usage)).toEqual([NEVER, NEVER, NEVER]);
  });
});

describe('Rewards — how often each was redeemed, and how many wait', () => {
  it('leaves cancelled redemptions out of every number: 3 redeemed and 1 of them cancelled is 2 (AC-PTS-226)', async () => {
    await db.insert(rewardRedemptions).values([
      redemption('r-coffee', 'delivered', '2026-11-01'), redemption('r-coffee', 'redeemed', '2026-12-01'), redemption('r-coffee', 'cancelled', '2026-12-30'),
      redemption('r-lunch', 'cancelled', '2026-12-30'),
    ]);
    expect(await rewardRow('r-coffee')).toMatchObject({ usage: { last12Months: 2, total: 2, lastOn: '2026-12-01' }, waiting: 1 });
    expect(await rewardRow('r-lunch')).toMatchObject({ usage: NEVER, waiting: 0 });
  });

  it('follows a reward from redeemed to pending to delivered, then one cancelled: waiting goes down, the uses only for the cancelled one', async () => {
    await grants(null, ['2026-12-01'], { delta: 500 });
    const redeem = async () => (await who.mia.call('POST', '/api/teachers/t-member/rewards/redeem', { rewardId: 'r-coffee', cost: 80 })).body.id as string;
    const now = async () => { const r = await rewardRow('r-coffee'); return [r.usage.last12Months, r.usage.total, r.usage.lastOn, r.waiting]; };
    const [a, b] = [await redeem(), await redeem()];
    expect(await now()).toEqual([2, 2, '2027-01-01', 2]);
    expect((await who.hope.call('PATCH', `/api/redemptions/${a}`, { status: 'pending' })).status).toBe(200);
    expect(await now()).toEqual([2, 2, '2027-01-01', 2]);
    expect((await who.hope.call('PATCH', `/api/redemptions/${a}`, { status: 'delivered' })).status).toBe(200);
    expect(await now()).toEqual([2, 2, '2027-01-01', 1]);
    expect((await who.hope.call('POST', `/api/redemptions/${b}/cancel`, { reason: 'Out of stock' })).status).toBe(200);
    expect(await now()).toEqual([1, 1, '2027-01-01', 0]);
  });

  it('counts the last 12 months the same way as for rules, and an old one still waiting is waiting', async () => {
    await db.insert(rewardRedemptions).values([redemption('r-coffee', 'pending', '2026-01-01'), redemption('r-lunch', 'delivered', '2026-01-02')]);
    expect(await rewardRow('r-coffee')).toMatchObject({ usage: { last12Months: 0, total: 1, lastOn: '2026-01-01' }, waiting: 1 });
    expect(await rewardRow('r-lunch')).toMatchObject({ usage: { last12Months: 1, total: 1, lastOn: '2026-01-02' }, waiting: 0 });
  });
});

describe('Earning rules and Rewards — changing one thing from the list', () => {
  const storedReward = async (id: string) => (await db.select().from(pointsRewardItems).where(eq(pointsRewardItems.id, id)))[0];

  it('switches a reward off, changing nothing else: staff no longer see it, HR is told 2 wait, and those 2 can still be delivered (AC-PTS-228, 229)', async () => {
    const waiting = [redemption('r-coffee', 'redeemed', '2026-12-01'), redemption('r-coffee', 'pending', '2026-12-02')];
    await db.insert(rewardRedemptions).values(waiting);
    const [before, history] = [await storedReward('r-coffee'), await db.select().from(rewardRedemptions)];
    const r = await who.hope.call('PATCH', '/api/points/rewards/r-coffee', { active: false });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ active: false, waiting: 2, usage: { last12Months: 2, total: 2, lastOn: '2026-12-02' } });
    // The reply is the same row the list gives.
    expect(r.body).toEqual(await rewardRow('r-coffee'));
    expect(await storedReward('r-coffee')).toEqual({ ...before, active: false, updatedAt: expect.any(Date) });
    expect(await db.select().from(rewardRedemptions)).toEqual(history);
    expect(((await who.mia.call('GET', '/api/points/rewards')).body as Row[]).map(x => x.id)).toEqual(['r-lunch']);
    for (const { id } of waiting) expect((await who.hope.call('PATCH', `/api/redemptions/${id}`, { status: 'delivered' })).status).toBe(200);
  });

  it('switches a rule off, changing nothing else: it leaves How to earn, and a grant already open on it still goes through (AC-PTS-230)', async () => {
    const stored = async () => (await db.select().from(pointsEarningRules).where(eq(pointsEarningRules.id, 'rule-1')))[0];
    const before = await stored();
    const r = await who.hope.call('PATCH', '/api/points/rules/rule-1', { active: false });
    expect([r.status, r.body]).toEqual([200, await ruleRow('rule-1')]);
    expect(await stored()).toEqual({ ...before, active: false, updatedAt: expect.any(Date) });
    expect(((await who.mia.call('GET', '/api/points/rules')).body as Row[]).map(x => x.id)).toEqual(['rule-2']);
    expect((await who.ada.call('POST', '/api/teachers/t-member/points/grant', { amount: 20, label: 'Kind words', ruleId: 'rule-1' })).status).toBe(201);
    expect((await ruleRow('rule-1')).usage.total).toBe(1);
  });

  it('refuses a redeem confirmed after the reward was switched off, and spends nothing (AC-PTS-230)', async () => {
    await grants(null, ['2026-12-01'], { delta: 500 });
    const ledger = await db.select().from(pointsTransactions);
    expect((await who.hope.call('PATCH', '/api/points/rewards/r-coffee', { active: false })).status).toBe(200);
    expect(await who.mia.call('POST', '/api/teachers/t-member/rewards/redeem', { rewardId: 'r-coffee', cost: 80 })).toEqual({ status: 404, body: { message: 'It was taken off the list. Nothing was spent.' } });
    expect(await db.select().from(rewardRedemptions)).toEqual([]);
    expect(await db.select().from(pointsTransactions)).toEqual(ledger);
    // It was the switch that stopped it: back on, the same redeem goes through.
    expect((await who.hope.call('PATCH', '/api/points/rewards/r-coffee', { active: true })).status).toBe(200);
    expect((await who.mia.call('POST', '/api/teachers/t-member/rewards/redeem', { rewardId: 'r-coffee', cost: 80 })).status).toBe(201);
  });

  it('sets a reward to Out of stock, changing nothing else: staff still see it, sold out, and can’t redeem it (AC-PTS-232)', async () => {
    await grants(null, ['2026-12-01'], { delta: 500 });
    await db.insert(rewardRedemptions).values(redemption('r-coffee', 'redeemed', '2026-12-01'));
    const [before, history] = [await storedReward('r-coffee'), await db.select().from(rewardRedemptions)];
    expect((await who.hope.call('PATCH', '/api/points/rewards/r-coffee', { stock: 'out' })).body).toMatchObject({ stock: 'out', waiting: 1 });
    expect(await storedReward('r-coffee')).toEqual({ ...before, stock: 'out', updatedAt: expect.any(Date) });
    expect(((await who.mia.call('GET', '/api/points/rewards')).body as Row[]).find(x => x.id === 'r-coffee')).toMatchObject({ stock: 'out' });
    expect(await who.mia.call('POST', '/api/teachers/t-member/rewards/redeem', { rewardId: 'r-coffee', cost: 80 })).toEqual({ status: 409, body: { message: 'It has just sold out. Nothing was spent.' } });
    expect(await db.select().from(rewardRedemptions)).toEqual(history);
  });

  it('keeps both changes when one HR switches an item off while another saves its name', async () => {
    for (const [path, id] of [['rewards', 'r-coffee'], ['rules', 'rule-1']] as const) {
      const [a, b] = await Promise.all([
        who.hope.call('PATCH', `/api/points/${path}/${id}`, { active: false }), who.hana.call('PATCH', `/api/points/${path}/${id}`, { label: 'New name' }),
      ]);
      expect([a.status, b.status], path).toEqual([200, 200]);
      expect((await manage(path)).find(x => x.id === id), path).toMatchObject({ active: false, label: 'New name' });
    }
  });

  it('sends a new rule and a new reward back with no uses yet, in the same shape as the list', async () => {
    const r = await who.hope.call('POST', '/api/points/rules', { icon: 'star', label: 'New rule', amount: 5 });
    expect([r.status, r.body.usage]).toEqual([201, NEVER]);
    expect(await ruleRow(r.body.id)).toEqual(r.body);
    const w = await who.hope.call('POST', '/api/points/rewards', { icon: 'gift', label: 'New prize', cost: 5, rmValue: '3' });
    expect([w.status, w.body.usage, w.body.waiting]).toEqual([201, NEVER, 0]);
    expect(await rewardRow(w.body.id)).toEqual(w.body);
  });

  it('answers “Reward not found” (404) for a reward that’s gone, also when it’s deleted while the save is on its way', async () => {
    expect(await who.hope.call('PATCH', '/api/points/rewards/nope', { stock: 'out' })).toEqual({ status: 404, body: { message: 'Reward not found' } });
    let saving!: Promise<Reply>;
    await db.transaction(async tx => {
      await tx.delete(pointsRewardItems).where(eq(pointsRewardItems.id, 'r-coffee'));
      saving = who.hope.call('PATCH', '/api/points/rewards/r-coffee', { stock: 'out' });
      await waitingOrDone(saving);
    });
    expect(await saving).toEqual({ status: 404, body: { message: 'Reward not found' } });
  });

  it('saves whether a rule needs evidence for HR’s Settings, and never sends it in the staff How to earn list (ADR 0081; BR-PTS-362)', async () => {
    expect((await who.hope.call('PATCH', '/api/points/rules/rule-1', { evidenceRequired: true })).status).toBe(200);
    expect((await db.select().from(pointsEarningRules).where(eq(pointsEarningRules.id, 'rule-1')))[0].evidenceRequired).toBe(true);
    const managed = (await who.hope.call('GET', '/api/points/manage/rules')).body as Row[];
    expect(Object.fromEntries(managed.map(r => [r.id, r.evidenceRequired]))).toMatchObject({ 'rule-1': true, 'rule-2': false });
    const staff = (await who.mia.call('GET', '/api/points/rules')).body as Row[];
    expect(staff.length).toBeGreaterThan(0);
    for (const r of staff) expect(r).not.toHaveProperty('evidenceRequired');
    expect((await who.hope.call('PATCH', '/api/points/rules/rule-1', { evidenceRequired: false })).status).toBe(200);
  });
});

describe('Earning rules and Rewards — deleting one that was used', () => {
  it('keeps every points row given for a deleted rule as it was (AC-PTS-237)', async () => {
    await grants('rule-1', days('2026-11', 12));
    const before = await db.select().from(pointsTransactions);
    expect((await who.hope.call('DELETE', '/api/points/rules/rule-1')).status).toBeLessThan(300);
    expect((await manage('rules')).map(r => r.id).sort()).toEqual(['rule-2', 'rule-off']);
    expect(await db.select().from(pointsTransactions)).toEqual(before);
  });

  it('keeps every redemption of a deleted reward with its name, cost and value, and the 2 waiting can still be delivered (AC-PTS-238)', async () => {
    const five = [
      ...days('2026-11', 3).map(d => redemption('r-coffee', 'delivered', d)), redemption('r-coffee', 'redeemed', '2026-12-01'), redemption('r-coffee', 'pending', '2026-12-02'),
    ];
    await db.insert(rewardRedemptions).values(five);
    const before = await db.select().from(rewardRedemptions);
    expect((await who.hope.call('DELETE', '/api/points/rewards/r-coffee')).status).toBeLessThan(300);
    expect(await db.select().from(rewardRedemptions)).toEqual(before);
    for (const { id } of five.slice(3)) {
      expect((await who.hope.call('PATCH', `/api/redemptions/${id}`, { status: 'delivered' })).body).toMatchObject({ status: 'delivered', label: 'Coffee voucher', pointsSpent: 80, rmValue: '15.00' });
    }
  });
});

describe('Earning rules and Rewards — exactly what each person is sent (BR-PTS-217; AC-PTS-240)', () => {
  // Which kinds of nomination it allows and its received limit (BR-PTS-368, 369) — never its request limits or evidence choice (ADR 0055, 0081).
  const STAFF_RULE = ['active', 'amount', 'coreValues', 'createdAt', 'description', 'icon', 'id', 'label', 'receiveLimit', 'staffCanRequest', 'staffCanRequestSelf', 'updatedAt'];
  // useWithinDays: how many days a received one can be used within (1.268.0) — a setting of the reward, about nobody.
  // With its three switches (ADR 0073) — HR's Settings and staff alike; staff also get upToRm, the RM value of a receipt reward only.
  const REWARD = ['active', 'category', 'cost', 'createdAt', 'icon', 'id', 'label', 'needsReceipt', 'needsUseApproval', 'readyAtOnce', 'stock', 'sub', 'updatedAt', 'useWithinDays'];
  const STAFF_REWARD = [...REWARD, 'upToRm'].sort();
  beforeEach(async () => {
    await grants('rule-1', ['2026-12-01'], { note: 'Private note', createdByName: 'Hope HR' });
    await db.insert(rewardRedemptions).values(redemption('r-coffee', 'redeemed', '2026-12-01'));
  });

  it('sends the staff lists with these fields and no others — a rule’s received limit but never its request limits or evidence choice — and nothing switched off, to a teacher, a Team Lead who grants points, whole-school HR and an admin alike (AC-PTS-421)', async () => {
    for (const name of ['mia', 'lead', 'hope', 'ada'] as const) {
      const rules = (await who[name].call('GET', '/api/points/rules')).body as Row[];
      expect(rules.map(r => r.id).sort(), name).toEqual(['rule-1', 'rule-2']);
      for (const r of rules) {
        expect(Object.keys(r).sort(), `${name} ${r.id}`).toEqual(STAFF_RULE);
        expect(r.coreValues, `${name} ${r.id}`).toEqual([{ ...INTEGRITY, icon: 'heart', nameZh: null }]); // with its icon (ADR 0056), and no Chinese name (ADR 0070)
      }
      const rewards = (await who[name].call('GET', '/api/points/rewards')).body as Row[];
      expect(rewards.map(r => r.id).sort(), name).toEqual(['r-coffee', 'r-lunch']);
      for (const r of rewards) expect(Object.keys(r).sort(), `${name} ${r.id}`).toEqual(STAFF_REWARD);
      // No receipt on these: no RM value to staff (BR-PTS-313).
      expect(rewards.map(r => r.upToRm), name).toEqual([null, null]);
    }
  });

  it('sends staff each live rule’s received limit — the number HR set, or null for No limit — and the new one on the next read once HR changes it (BR-PTS-368 to 370; AC-PTS-421, 422)', async () => {
    const limits = async () => Object.fromEntries(((await who.mia.call('GET', '/api/points/rules')).body as Row[]).map(r => [r.id, r.receiveLimit]));
    expect(await limits()).toEqual({ 'rule-1': null, 'rule-2': null });
    for (const [limit, expected] of [[4, 4], [1, 1], [31, 31], [null, null]] as const) {
      expect((await who.hope.call('PATCH', '/api/points/rules/rule-1', { receiveLimit: limit })).status, `set ${limit}`).toBe(200);
      expect(await limits(), `after ${limit}`).toEqual({ 'rule-1': expected, 'rule-2': null });
    }
  });

  it('sends HR’s Settings the same plus the uses — for a rule its Chinese name, request limits, limit per person received and whether it needs evidence, for a reward its RM value or “No money value”, its suggested cost and whether its cost was typed by hand, and what waits — and never who they were', async () => {
    for (const name of ['hope', 'ada'] as const) {
      const rules = await manage('rules', who[name]);
      expect(rules.map(r => r.id).sort(), name).toEqual(['rule-1', 'rule-2', 'rule-off']);
      for (const r of rules) expect(Object.keys(r).sort(), `${name} ${r.id}`).toEqual([...STAFF_RULE, 'evidenceRequired', 'labelZh', 'requestLimit', 'selfRequestLimit', 'usage'].sort());
      // Every rule starts at 1 (ADR 0049), and with no limit per person received (ADR 0071).
      expect(rules.map(r => r.requestLimit), name).toEqual([1, 1, 1]);
      expect(rules.map(r => r.receiveLimit), name).toEqual([null, null, null]);
      const rewards = await manage('rewards', who[name]);
      expect(rewards.map(r => r.id).sort(), name).toEqual(['r-coffee', 'r-lunch', 'r-off']);
      for (const r of rewards) expect(Object.keys(r).sort(), `${name} ${r.id}`).toEqual([...REWARD, 'costByHand', 'noMoneyValue', 'rmValue', 'suggestedCost', 'usage', 'waiting'].sort());
      for (const r of [...rules, ...rewards]) expect(Object.keys(r.usage).sort()).toEqual(['last12Months', 'lastOn', 'total']);
      for (const person of ['Mia', 't-member', 'Hope', 'Private note']) expect(JSON.stringify([rules, rewards]), `${name}: ${person}`).not.toContain(person);
    }
  });

  it('refuses HR’s lists to a teacher and to a Team Lead who grants points (403)', async () => {
    for (const name of ['mia', 'lead'] as const) {
      for (const what of ['rules', 'rewards']) expect((await who[name].call('GET', `/api/points/manage/${what}`)).status, `${name} ${what}`).toBe(403);
    }
  });
});
