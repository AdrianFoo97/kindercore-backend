import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { notifications, pointsEarningRules, pointsRewardItems, pointsTransactions, systemSettings, teachers } from '../../db/schema.js';
import { waitingOrDone } from './lockWaits.js';
import type { LiveServer, Reply } from './liveServer.js';
import { NOW, emptyPointsSettings, startPointsSettings, type People } from './pointsSettingsPeople.js';

// A grant comes from its rule (ADR 0044 "grants"; points-rewards.md BR-PTS-159 to 161; AC-PTS-178 to 180 — the server's
// half), over real HTTP and the real login:
//   • the points, the name and the core values are the rule's own as it is now, never what the screen sent;
//   • the rule's points changed or it was deleted: 409, nothing written — also while the grant waits for the person's ledger;
//   • the values stay as they were that day, whatever happens later to the rule, the company's list or the grant;
//   • who wrote it is kept by account id, and that id is never sent to anyone.
//
// Lee Lead grants to Mia Member, whom he manages; Ada is an admin; Hope is whole-school HR, who reads.

const KEY = 'company_core_values';
const INTEGRITY = { id: 'cv-1', name: 'Integrity' };
const KINDNESS = { id: 'cv-2', name: 'Kindness' };
const RESPECT = { id: 'cv-3', name: 'Respect' };
const VALUES = [INTEGRITY, KINDNESS, RESPECT];
/**
 * As a reply shows a value: with its icon, looked up by id — the heart for values saved before icons (ADR 0056) — and its
 * Chinese name, none here (ADR 0070).
 */
const withIcon = (values: { id: string; name: string }[]) => values.map(v => ({ ...v, icon: 'heart', nameZh: null }));

let server: LiveServer;
let who: People;
beforeAll(async () => { ({ server, people: who } = await startPointsSettings()); }, 120_000);
afterEach(() => { vi.unstubAllEnvs(); });
afterAll(async () => { await emptyPointsSettings(); await server?.close(); await pool.end(); });

const rule = (id: string, label: string, coreValueIds: string[] | null) =>
  ({ id, icon: 'star', label, amount: 20, coreValueIds: coreValueIds as never, createdAt: NOW, updatedAt: NOW });
beforeEach(async () => {
  await emptyPointsSettings();
  await db.insert(systemSettings).values({ id: 's-values', key: KEY, value: VALUES as never, updatedAt: NOW });
  // Linked in another order than the company's.
  await db.insert(pointsEarningRules).values([rule('rule-help', 'Helped a colleague', ['cv-3', 'cv-2']), rule('rule-time', 'On time', null)]);
});

const GRANT = '/api/teachers/t-member/points/grant';
const HISTORY = '/api/teachers/t-member/points/transactions';
const grant = (body: object = {}) => who.lead.call('POST', GRANT, { amount: 20, label: 'Helped a colleague', ruleId: 'rule-help', ...body });
const changeRule = (body: object) => who.hope.call('PATCH', '/api/points/rules/rule-help', body);
const deleteRule = () => who.hope.call('DELETE', '/api/points/rules/rule-help');
const row = async (id: string) => (await db.select().from(pointsTransactions).where(eq(pointsTransactions.id, id)))[0];
const told = async () => (await db.select().from(notifications).where(eq(notifications.userId, 'u-member'))).map(n => [n.title, n.body]);
const expectNothingWritten = async () => {
  expect(await db.select().from(pointsTransactions)).toEqual([]);
  expect(await told()).toEqual([]);
};
const saveValues = async (values: object[], before: object[], takeOffRules?: string[]) =>
  expect((await who.ada.call('PUT', `/api/settings/${KEY}`, { values, before, ...(takeOffRules ? { takeOffRules } : {}) })).status).toBe(200);
/** Points from before this was built: no values, no granter. */
const oldPoints = () => db.insert(pointsTransactions).values({
  id: 'tx-old', teacherId: 't-member', kind: 'earned', label: 'Great term', delta: 100, balanceAfter: 100, date: '2026-01-02', ruleId: 'rule-help', createdAt: NOW,
});
const GONE = { status: 409, body: { code: 'RULE_GONE', message: 'This earning rule was deleted.' } };

describe('A grant from an earning rule', () => {
  it('keeps the rule’s own points, name and core values, in the company’s order, whatever name or values the screen sent (AC-PTS-178)', async () => {
    const r = await grant({ label: 'Something else', coreValues: [INTEGRITY], note: 'Covered two classes' });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ label: 'Helped a colleague', delta: 20, ruleId: 'rule-help', coreValues: [KINDNESS, RESPECT], note: 'Covered two classes' });
    expect(await row(r.body.id)).toMatchObject({
      label: 'Helped a colleague', delta: 20, balanceAfter: 20, coreValues: [KINDNESS, RESPECT],
      createdByUserId: 'u-lead', createdBy: 'lead@kindertech.test', createdByName: 'Lee Lead',
    });
  });

  it('names the values in the notification, and on the row for the person, their manager, HR and an admin (AC-PTS-178)', async () => {
    const { id } = (await grant()).body;
    expect(await told()).toEqual([['You received 20 happiness points', 'Helped a colleague · Kindness · Respect']]);
    for (const name of ['mia', 'lead', 'hope', 'ada'] as const) {
      const rows = (await who[name].call('GET', HISTORY)).body;
      expect(rows.map((x: { id: string; coreValues: unknown }) => [x.id, x.coreValues]), name).toEqual([[id, withIcon([KINDNESS, RESPECT])]]);
    }
  });

  it('is refused when it asks for other points than the rule’s, also when the rule went up or down meanwhile: it says the new points and sends the rule as it is now, and nothing is granted (AC-PTS-210)', async () => {
    expect(await grant({ amount: 500 })).toMatchObject({ status: 409, body: { code: 'RULE_CHANGED', rule: { amount: 20 } } });
    for (const [amount, text] of [[1500, '1,500'], [5, '5']] as const) {
      expect((await changeRule({ amount, label: 'Went out of their way', coreValueIds: ['cv-1'] })).status).toBe(200);
      expect(await grant()).toEqual({
        status: 409,
        body: {
          code: 'RULE_CHANGED', message: `The happiness points changed to ${text}. Check before you grant.`,
          // The rule as it is now, its limit per person received included (none here; ADR 0071).
          rule: { amount, label: 'Went out of their way', coreValues: withIcon([INTEGRITY]), active: true, receiveLimit: null },
        },
      });
    }
    await expectNothingWritten();
    // It was only the points: agreeing to the new ones goes through.
    expect((await grant({ amount: 5 })).body).toMatchObject({ delta: 5, label: 'Went out of their way', coreValues: [INTEGRITY] });
  });

  it('goes through when only the rule’s name or values changed, under the new ones', async () => {
    expect((await changeRule({ label: 'Helped out', coreValueIds: ['cv-1'] })).status).toBe(200);
    expect((await grant()).body).toMatchObject({ delta: 20, label: 'Helped out', coreValues: [INTEGRITY] });
    expect(await told()).toEqual([['You received 20 happiness points', 'Helped out · Integrity']]);
  });

  it('is refused when the rule was deleted meanwhile, and nothing is granted (AC-PTS-210)', async () => {
    expect((await deleteRule()).status).toBeLessThan(300);
    expect(await grant()).toEqual(GONE);
    await expectNothingWritten();
  });

  it('still goes through when the rule was only switched off meanwhile', async () => {
    expect((await changeRule({ active: false })).status).toBe(200);
    expect(await grant()).toMatchObject({ status: 201, body: { delta: 20, label: 'Helped a colleague', coreValues: [KINDNESS, RESPECT] } });
  });

  it('can’t be a deduction that names a rule, nor name an empty rule', async () => {
    await oldPoints();
    expect(await grant({ amount: -20 })).toMatchObject({ status: 409, body: { code: 'RULE_CHANGED' } });
    expect((await grant({ ruleId: '' })).status).toBe(400);
    expect((await db.select().from(pointsTransactions)).map(x => x.id)).toEqual(['tx-old']);
  });
});

describe('A rule changed while the grant waits for someone else’s change to the same person’s points', () => {
  /** Holds Mia's ledger, sends the grant, runs `meanwhile` once the grant is waiting, then lets go. */
  async function grantWaitsFor(meanwhile: () => Promise<Reply>): Promise<Reply> {
    let waiting!: Promise<Reply>;
    let answered = false;
    await db.transaction(async tx => {
      await tx.select({ id: teachers.id }).from(teachers).where(eq(teachers.id, 't-member')).for('update');
      waiting = grant();
      waiting.then(() => { answered = true; });
      await waitingOrDone(waiting);
      expect(answered, 'answered without waiting').toBe(false);
      expect((await meanwhile()).status).toBeLessThan(300);
    });
    return waiting;
  }

  it('uses the rule as it is once it’s the grant’s turn: new points refuse it, and nothing is granted', async () => {
    expect(await grantWaitsFor(() => changeRule({ amount: 30 }))).toMatchObject({ status: 409, body: { code: 'RULE_CHANGED', rule: { amount: 30 } } });
    await expectNothingWritten();
  });

  it('refuses it when the rule was deleted while it waited', async () => {
    expect(await grantWaitsFor(deleteRule)).toEqual(GONE);
    await expectNothingWritten();
  });

  it('grants under the name and the values the rule has by then', async () => {
    expect(await grantWaitsFor(() => changeRule({ label: 'Helped out', coreValueIds: ['cv-1'] })))
      .toMatchObject({ status: 201, body: { label: 'Helped out', coreValues: [INTEGRITY] } });
  });
});

describe('What a grant keeps', () => {
  it('still says Kindness and Respect after a value is renamed, one is removed, the rule is moved to Integrity, or the grant is corrected; the next grant has today’s values (AC-PTS-179)', async () => {
    const { id } = (await grant()).body;
    const shown = async () => (await who.mia.call('GET', HISTORY)).body.find((x: { id: string }) => x.id === id).coreValues;
    const KEPT = [KINDNESS, RESPECT];
    const care = { id: 'cv-2', name: 'Care' };

    await saveValues([INTEGRITY, care, RESPECT], VALUES);
    // The names as granted; each icon is the value's own now (ADR 0056).
    expect(await shown(), 'renamed').toEqual(withIcon(KEPT));
    expect((await grant()).body.coreValues, 'the next grant, after the rename').toEqual(withIcon([care, RESPECT]));

    await saveValues([INTEGRITY, care], [INTEGRITY, care, RESPECT], ['cv-3']);
    expect(await shown(), 'removed').toEqual(withIcon(KEPT));
    expect((await grant()).body.coreValues, 'the next grant, after the removal').toEqual(withIcon([care]));

    expect((await changeRule({ coreValueIds: ['cv-1'] })).status).toBe(200);
    expect(await shown(), 'the rule moved').toEqual(withIcon(KEPT));
    expect((await grant()).body.coreValues, 'the next grant, after the move').toEqual(withIcon([INTEGRITY]));

    const fixed = await who.ada.call('PATCH', `/api/transactions/${id}`, { amount: 15, label: 'Helped for half a day', reason: 'Only half a day' });
    expect([fixed.status, fixed.body.delta, fixed.body.coreValues]).toEqual([200, 15, withIcon(KEPT)]);
    expect(await shown(), 'corrected').toEqual(withIcon(KEPT));
    // The granter's account stays too: it isn't the corrector's.
    expect(await row(id)).toMatchObject({ delta: 15, label: 'Helped for half a day', coreValues: KEPT, createdByUserId: 'u-lead' });
  });

  it('shows a grant’s Chinese name only while the value still has the English name it was given under, and never keeps it on the grant (BR-PTS-285; AC-PTS-324)', async () => {
    const zh = [INTEGRITY, { ...KINDNESS, nameZh: '仁爱' }, RESPECT];
    await saveValues(zh, VALUES);
    const first = await grant();
    const kindness = { ...KINDNESS, icon: 'heart', nameZh: '仁爱' };
    const respect = { ...RESPECT, icon: 'heart', nameZh: null };
    expect(first.body.coreValues, 'the grant').toEqual([kindness, respect]);
    const shown = async () => (await who.mia.call('GET', HISTORY)).body.find((x: { id: string }) => x.id === first.body.id).coreValues;
    expect(await shown(), 'in the history').toEqual([kindness, respect]);
    expect((await row(first.body.id)).coreValues, 'as kept').toEqual([KINDNESS, RESPECT]);

    // Renamed Care, with a Chinese name of its own: the old grant says Kindness, with no Chinese; a new one says Care, 关怀.
    const care = [INTEGRITY, { id: 'cv-2', name: 'Care', nameZh: '关怀' }, RESPECT];
    await saveValues(care, zh);
    expect(await shown(), 'after the rename').toEqual([{ ...kindness, nameZh: null }, respect]);
    expect((await grant()).body.coreValues, 'the next grant').toEqual([{ id: 'cv-2', name: 'Care', icon: 'heart', nameZh: '关怀' }, respect]);

    // Named Kindness again: the old grant's name is the value's name once more, so its Chinese shows.
    await saveValues([INTEGRITY, { id: 'cv-2', name: 'Kindness' }, RESPECT], care);
    expect(await shown(), 'renamed back').toEqual([{ ...kindness, nameZh: '关怀' }, respect]);
  });

  it('keeps no value for another reason, a deduction, a rule with none, or points from before this, whatever the screen sent (AC-PTS-180)', async () => {
    await oldPoints();
    const other = await grant({ ruleId: null, label: 'Helped at sports day', amount: 7, coreValues: [KINDNESS] });
    const deduction = await grant({ ruleId: null, label: 'Granted twice', amount: -3, coreValues: [KINDNESS] });
    const plain = await grant({ ruleId: 'rule-time', label: 'On time' });
    for (const [name, r] of Object.entries({ other, deduction, plain })) {
      expect([r.status, r.body.coreValues], name).toEqual([201, null]);
      expect(await row(r.body.id), name).toMatchObject({ coreValues: null, createdByUserId: 'u-lead' });
    }
    expect((await who.mia.call('GET', HISTORY)).body.map((x: { coreValues: unknown }) => x.coreValues)).toEqual([null, null, null, null]);
    expect((await told()).sort()).toEqual([['3 happiness points taken off', 'Granted twice'], ['You received 20 happiness points', 'On time'], ['You received 7 happiness points', 'Helped at sports day']]);
  });

  it('never sends the granter’s account id or email to anyone: not when granting, deducting, correcting or removing, nor in any list', async () => {
    const other = { ruleId: null, label: 'Thanks', amount: 50 };
    const replies: [string, Reply][] = [
      ['grant', await grant()], ['other reason', await grant(other)], ['deduction', await grant({ ...other, amount: -5 })],
    ];
    const id = replies[0][1].body.id;
    replies.push(['correct', await who.ada.call('PATCH', `/api/transactions/${id}`, { amount: 10, reason: 'Half' })]);
    for (const name of ['mia', 'lead', 'hope', 'ada'] as const) {
      replies.push([`history for ${name}`, await who[name].call('GET', HISTORY)], [`points for ${name}`, await who[name].call('GET', '/api/teachers/t-member/points')]);
    }
    for (const name of ['hope', 'ada'] as const) {
      replies.push(
        [`changes for ${name}`, await who[name].call('GET', '/api/teachers/t-member/points/changes')],
        [`rules for ${name}`, await who[name].call('GET', '/api/points/manage/rules')],
        [`staff list for ${name}`, await who[name].call('GET', '/api/points/staff')],
      );
    }
    replies.push(['remove', await who.ada.call('POST', `/api/transactions/${id}/remove`, { reason: 'Twice' })]);
    for (const [name, r] of replies) {
      expect(r.status, name).toBeLessThan(300);
      const text = JSON.stringify(r.body);
      for (const secret of ['ByUserId', 'u-lead', 'u-ada', '@kindertech.test']) expect(text, `${name}: ${secret}`).not.toContain(secret);
    }
    expect((await db.select().from(pointsTransactions)).map(x => x.createdByUserId)).toEqual(['u-lead', 'u-lead']);
  });

  it('keeps no granter and no values on a reward’s own rows: redeemed, then cancelled', async () => {
    await db.insert(pointsRewardItems).values({ id: 'r-tea', icon: 'mug', label: 'Tea', cost: 15, createdAt: NOW, updatedAt: NOW });
    expect((await grant()).status).toBe(201);
    const redeemed = await who.mia.call('POST', '/api/teachers/t-member/rewards/redeem', { rewardId: 'r-tea', cost: 15 });
    expect(redeemed.status).toBe(201);
    expect((await who.hope.call('POST', `/api/redemptions/${redeemed.body.id}/cancel`, { reason: 'Out of stock' })).status).toBe(200);
    const spent = (await db.select().from(pointsTransactions)).filter(x => x.redemptionId);
    expect(spent.map(x => [x.kind, x.createdByUserId, x.coreValues]).sort()).toEqual([['redeemed', null, null], ['refunded', null, null]]);
  });
});

describe('Dummy points (Settings → Test)', () => {
  it('carry the core values of the rule each came from, as a real grant does, and nobody’s account', async () => {
    vi.stubEnv('TEST_RUNNER_ENABLED', 'true');
    expect((await who.ada.call('POST', '/api/points/seed-dummy')).status).toBe(200);
    const rows = (await db.select().from(pointsTransactions)).filter(x => x.ruleId);
    expect([...new Set(rows.map(x => x.ruleId))].sort()).toEqual(['rule-help', 'rule-time']);
    for (const x of rows) expect([x.coreValues, x.createdByUserId], x.ruleId!).toEqual([x.ruleId === 'rule-help' ? [KINDNESS, RESPECT] : null, null]);
  });
});
