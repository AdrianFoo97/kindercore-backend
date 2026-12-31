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

// What each person is sent when they read someone's points and rewards, over real HTTP, through the real login
// (points-rewards.md BR-PTS-33, 40, AC-PTS-21, 32; ADR 0037). One redemption (by its id or its code) goes to the
// person, an admin, or HR for someone in their team — anyone else gets the same 404 as a missing one, so a code
// can't be probed. A voucher code can be spent, so only its owner is sent it; HR's delivery list keeps it. The person
// sees why they got points, not who granted them or HR's note. Staff read only the live rules and rewards; Settings
// reads every one through the whole-school HR "manage" lists. A cancelled reward's code is cleared and sent to nobody,
// and whose account delivered or cancelled a reward never leaves the server (BR-PTS-25, 85; B7).
//
//   Hope HR (t-hope) ← Lee Lead (t-lead, built-in Team Lead) ← Mia Member (t-member, display name "Mimi") — Hope grants to Mia
//   from above in the reporting line (ADR 0042).
//   Otto Outsider (t-out, a teacher in nobody's team, no display name), Nia New (t-new, no sign-in yet),
//   Hope HR (t-hope, built-in HR Manager — whole-school HR), Ada Admin (t-ada, an admin on the staff list).

const NOW = new Date('2026-01-01T00:00:00Z');
const teacher = (id: string, name: string, reportsToTeacherId: string | null = null) =>
  ({ id, name, color: '#7c3aed', reportsToTeacherId, createdAt: NOW, updatedAt: NOW });
const NOT_FOUND = { status: 404, body: { message: 'Redemption not found' } };
/** Mia's reward: HR gave her a code when they delivered it. */
const MIA_REWARD = { id: 'rd-mia', code: 'RDM-260105-MIA1', voucher: 'KC-LUNCH-9F4M' };
const OTTO_REWARD = { id: 'rd-otto', code: 'RDM-260105-OTT1', voucher: 'OTTO-CODE-1' };

let server: LiveServer;
let mia: Caller;
let lead: Caller;
let otto: Caller;
let hope: Caller;
let ada: Caller;

beforeAll(async () => {
  await resetTables(
    rewardRedemptions, pointsTransactionChanges, pointsTransactions, pointsRewardItems, pointsEarningRules, notifications, users, teachers,
  );
  await db.insert(teachers).values([
    teacher('t-lead', 'Lee Lead', 't-hope'), teacher('t-member', 'Mia Member', 't-lead'), teacher('t-out', 'Otto Outsider'),
    teacher('t-new', 'Nia New'), teacher('t-hope', 'Hope HR'), teacher('t-ada', 'Ada Admin'),
  ]);
  await db.insert(pointsEarningRules).values([
    { id: 'rule-live', icon: 'star', label: 'Helped at sports day', amount: 20, createdAt: NOW, updatedAt: NOW },
    { id: 'rule-off', icon: 'star', label: 'Retired rule', amount: 5, active: false, createdAt: NOW, updatedAt: NOW },
  ]);
  await db.insert(pointsRewardItems).values([
    { id: 'r-coffee', icon: 'mug', label: 'Coffee voucher', cost: 80, createdAt: NOW, updatedAt: NOW },
    { id: 'r-off', icon: 'gift', label: 'Retired prize', cost: 10, active: false, createdAt: NOW, updatedAt: NOW },
  ]);
  await db.insert(users).values([
    await activeUser({ id: 'u-member', email: 'mia@kindertech.test', name: 'Mia Member', role: 'USER', teacherId: 't-member', displayName: 'Mimi' }),
    // Otto's account has no name: who wrote his rows is "nobody named", never his email.
    await activeUser({ id: 'u-out', email: 'otto@kindertech.test', name: '', role: 'USER', teacherId: 't-out' }),
    await activeUser({ id: 'u-lead', email: 'lead@kindertech.test', name: 'Lee Lead', role: 'USER', teacherId: 't-lead', authRoleId: 'builtin:TEAM_LEAD' }),
    await activeUser({ id: 'u-hope', email: 'hope@kindertech.test', name: 'Hope HR', role: 'USER', teacherId: 't-hope', authRoleId: 'builtin:HR_MANAGER' }),
    await activeUser({ id: 'u-ada', email: 'ada@kindertech.test', name: 'Ada Admin', role: 'ADMIN', teacherId: 't-ada' }),
  ]);
  server = await startLiveServer();
  mia = await signIn(server.base, 'mia@kindertech.test', PASSWORD);
  lead = await signIn(server.base, 'lead@kindertech.test', PASSWORD);
  otto = await signIn(server.base, 'otto@kindertech.test', PASSWORD);
  hope = await signIn(server.base, 'hope@kindertech.test', PASSWORD);
  ada = await signIn(server.base, 'ada@kindertech.test', PASSWORD);
}, 120_000);

// Mia and Otto each have 500 points and one delivered reward with a voucher code; Mia's grant carries HR's note.
beforeEach(async () => {
  await resetTables(rewardRedemptions, pointsTransactionChanges, pointsTransactions, notifications);
  await db.insert(pointsTransactions).values([
    {
      id: 'tx-mia', teacherId: 't-member', kind: 'earned', label: 'Great term', delta: 500, balanceAfter: 500, date: '2026-01-02',
      note: 'Late twice in December, still the best term', createdBy: 'hope@kindertech.test', createdByName: 'Hope HR', createdAt: NOW,
    },
    { id: 'tx-otto', teacherId: 't-out', kind: 'earned', label: 'Great term', delta: 500, balanceAfter: 500, date: '2026-01-02', createdAt: NOW },
  ]);
  await db.insert(rewardRedemptions).values([MIA_REWARD, OTTO_REWARD].map((r, i) => ({
    id: r.id, teacherId: i === 0 ? 't-member' : 't-out', rewardId: 'r-coffee', label: 'Coffee voucher', icon: 'mug', pointsSpent: 80,
    status: 'delivered' as const, voucherCode: r.voucher, redemptionCode: r.code, instructions: 'Show it at the counter.',
    redeemedDate: '2026-01-05', createdAt: NOW, updatedAt: NOW,
  })));
});
afterAll(async () => { await server?.close(); await pool.end(); });

/** Opens one redemption by its id and by its code; both must give the same answer. */
async function openBoth(who: Caller, reward: { id: string; code: string }) {
  const byId = await who.call('GET', `/api/redemptions/${reward.id}`);
  const byCode = await who.call('GET', `/api/redemptions/${reward.code}`);
  expect(byCode, 'by code = by id').toEqual(byId);
  return byId;
}

describe('One redemption, by its id or its code', () => {
  it('gives the owner their reward with its voucher code', async () => {
    const r = await openBoth(mia, MIA_REWARD);
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ id: 'rd-mia', teacherId: 't-member', voucherCode: 'KC-LUNCH-9F4M' });
  });

  it('gives a Team Lead a reward of someone in their team without the voucher code or its instructions, and “not found” for anyone else’s', async () => {
    const mine = await openBoth(lead, MIA_REWARD);
    expect(mine.status).toBe(200);
    expect(mine.body).toMatchObject({ id: 'rd-mia', voucherCode: null, instructions: null });
    expect(await openBoth(lead, OTTO_REWARD)).toEqual(NOT_FOUND);
  });

  it('tells a teacher a colleague’s reward is “not found” — the same answer as a code that doesn’t exist', async () => {
    expect(await openBoth(otto, MIA_REWARD)).toEqual(NOT_FOUND);
    expect(await otto.call('GET', '/api/redemptions/RDM-000000-NONE')).toEqual(NOT_FOUND);
  });

  it('gives an HR Manager and an admin anyone’s reward, without the voucher code', async () => {
    for (const [name, who] of [['HR Manager', hope], ['admin', ada]] as const) {
      const r = await openBoth(who, MIA_REWARD);
      expect(r.status, name).toBe(200);
      expect(r.body, name).toMatchObject({ id: 'rd-mia', voucherCode: null });
    }
  });
});

describe('Someone’s reward list and points history', () => {
  it('sends the voucher codes in a reward list only to its owner; HR’s delivery list keeps them', async () => {
    const own = await mia.call('GET', '/api/teachers/t-member/rewards');
    expect(own.body.map((r: { voucherCode: string | null }) => r.voucherCode)).toEqual(['KC-LUNCH-9F4M']);
    for (const [name, who] of [['Team Lead', lead], ['HR Manager', hope], ['admin', ada]] as const) {
      const r = await who.call('GET', '/api/teachers/t-member/rewards');
      expect(r.status, name).toBe(200);
      expect(r.body.map((x: { id: string; voucherCode: string | null }) => [x.id, x.voucherCode]), name).toEqual([['rd-mia', null]]);
    }
    // Both rewards are delivered: they're on the Delivered view of HR's list (B11), which pages its rows.
    const desk = await hope.call('GET', '/api/redemptions?view=delivered');
    expect(desk.body.rows.map((r: { id: string; voucherCode: string | null }) => [r.id, r.voucherCode]).sort())
      .toEqual([['rd-mia', 'KC-LUNCH-9F4M'], ['rd-otto', 'OTTO-CODE-1']]);
  });

  it('shows the person why they got points but not who wrote the row, HR’s note or what it said before; their manager, HR and an admin see who by name and the note — nobody is sent the email', async () => {
    const own = await mia.call('GET', '/api/teachers/t-member/points/transactions');
    expect(own.status).toBe(200);
    expect(own.body).toEqual([expect.objectContaining({
      id: 'tx-mia', label: 'Great term', delta: 500, note: null, createdByName: null, was: null,
    })]);
    expect(own.body[0]).not.toHaveProperty('createdBy');
    for (const [name, who] of [['Team Lead', lead], ['HR Manager', hope], ['admin', ada]] as const) {
      const r = await who.call('GET', '/api/teachers/t-member/points/transactions');
      expect(r.status, name).toBe(200);
      expect(r.body, name).toEqual([expect.objectContaining({
        id: 'tx-mia', note: 'Late twice in December, still the best term', createdByName: 'Hope HR', was: null,
      })]);
      expect(r.body[0], name).not.toHaveProperty('createdBy');
      expect(JSON.stringify(r.body), name).not.toContain('hope@kindertech.test');
    }
  });

  it('names whose points they are by their display name, else their full name — also for someone who hasn’t signed in yet', async () => {
    expect((await hope.call('GET', '/api/teachers/t-member/points')).body.name).toBe('Mimi');
    expect((await hope.call('GET', '/api/teachers/t-out/points')).body.name).toBe('Otto Outsider');
    expect((await hope.call('GET', '/api/teachers/t-new/points')).body.name).toBe('Nia New');
    expect((await mia.call('GET', '/api/teachers/t-member/points')).body.name).toBe('Mimi');
  });
});

describe('Who wrote each history row, and what a corrected grant said first (BR-PTS-73; AC-PTS-71; B8)', () => {
  type Row = { id: string; kind: string; label: string; delta: number; createdByName: string | null; note: string | null; was: unknown };
  const history = async (who: Caller) => (await who.call('GET', '/api/teachers/t-member/points/transactions')).body as Row[];
  const rowOf = async (who: Caller, id: string) => (await history(who)).find(r => r.id === id)!;

  it('sends the grant and correction replies with who wrote the row by name — never the email, and no “was”', async () => {
    const grant = await hope.call('POST', '/api/teachers/t-member/points/grant', { amount: 30, label: 'Helped at sports day' });
    expect(grant.status).toBe(201);
    expect(grant.body).toMatchObject({ delta: 30, label: 'Helped at sports day', createdByName: 'Hope HR' });
    expect(grant.body).not.toHaveProperty('createdBy');
    expect(grant.body).not.toHaveProperty('was');
    const fix = await ada.call('PATCH', `/api/transactions/${grant.body.id}`, { amount: 20, reason: 'Only a half day' });
    expect(fix.status).toBe(200);
    // Who wrote the row stays the granter; the corrector is in the correction log.
    expect(fix.body).toMatchObject({ delta: 20, createdByName: 'Hope HR' });
    expect(fix.body).not.toHaveProperty('createdBy');
    expect(fix.body).not.toHaveProperty('was');
    expect(JSON.stringify([grant.body, fix.body])).not.toContain('@');
  });

  it('shows a grant of 30 corrected to 20 as +20 only to the person and their Team Lead, while HR and an admin may see it was 30 (AC-PTS-71)', async () => {
    const grant = await hope.call('POST', '/api/teachers/t-member/points/grant', { amount: 30, label: 'Helped at sports day' });
    expect((await hope.call('PATCH', `/api/transactions/${grant.body.id}`, { amount: 20, reason: 'Only a half day' })).status).toBe(200);
    for (const [name, who] of [['the person', mia], ['Team Lead', lead]] as const) {
      const row = await rowOf(who, grant.body.id);
      expect(row, name).toMatchObject({ delta: 20, label: 'Helped at sports day', was: null });
      expect(Object.values(row), name).not.toContain(30);
      expect(Object.values(row), name).not.toContain(-30);
    }
    expect((await rowOf(lead, grant.body.id)).createdByName, 'the Team Lead still sees who').toBe('Hope HR');
    for (const [name, who] of [['HR Manager', hope], ['admin', ada]] as const) {
      const rows = await history(who);
      expect(rows.find(r => r.id === grant.body.id), name).toMatchObject({ delta: 20, was: { delta: 30, label: 'Helped at sports day' } });
      expect(rows.find(r => r.id === 'tx-mia')?.was, `${name}: a row never corrected`).toBeNull();
    }
  });

  it('shows HR the first version of a row corrected twice — the earliest correction’s, whatever order the log was written in', async () => {
    // tx-mia: 450 "Good term" → 480 "Great term" (1 Feb) → 500 "Great term" (1 Mar). The later change is stored first.
    const change = (id: string, oldDelta: number, oldLabel: string, newDelta: number, changedAt: string) => ({
      id, transactionId: 'tx-mia', teacherId: 't-member', action: 'corrected' as const, oldDelta, newDelta, oldLabel,
      newLabel: 'Great term', reason: 'Typo', changedByName: 'Hope HR', changedAt: new Date(changedAt),
    });
    await db.insert(pointsTransactionChanges).values([
      change('ch-a-later', 480, 'Great term', 500, '2026-03-01T02:00:00Z'),
      change('ch-b-first', 450, 'Good term', 480, '2026-02-01T02:00:00Z'),
    ]);
    expect((await rowOf(hope, 'tx-mia')).was).toEqual({ delta: 450, label: 'Good term' });
    expect((await rowOf(mia, 'tx-mia')).was).toBeNull();
    expect((await rowOf(lead, 'tx-mia')).was).toBeNull();
  });

  it('shows HR and an admin a grant of 30 “Training” corrected to 20 and then 25 as +25 that was 30 “Training”, and the Team Lead +25 only (AC-PTS-90)', async () => {
    const grant = await hope.call('POST', '/api/teachers/t-member/points/grant', { amount: 30, label: 'Training' });
    expect((await ada.call('PATCH', `/api/transactions/${grant.body.id}`, { amount: 20, reason: 'Half the session' })).status).toBe(200);
    await new Promise(done => setTimeout(done, 5)); // the two log rows a few ms apart, so "first" is well defined
    expect((await ada.call('PATCH', `/api/transactions/${grant.body.id}`, { amount: 25, label: 'Training (most of it)', reason: 'Left early' })).status).toBe(200);
    for (const [name, who] of [['HR Manager', hope], ['admin', ada]] as const) {
      expect(await rowOf(who, grant.body.id), name).toMatchObject({ delta: 25, was: { delta: 30, label: 'Training' } });
    }
    expect(await rowOf(lead, grant.body.id)).toMatchObject({ delta: 25, was: null });
  });

  it('shows whole-school HR and an admin nothing of who wrote, the note or a first version on their own history — they read it as its owner', async () => {
    await db.insert(pointsTransactions).values([
      { id: 'tx-hope-own', teacherId: 't-hope', kind: 'earned', label: 'Great term', delta: 40, balanceAfter: 40, date: '2026-01-02', note: 'From the principal', createdBy: 'ada@kindertech.test', createdByName: 'Ada Admin', createdAt: NOW },
      { id: 'tx-ada-own', teacherId: 't-ada', kind: 'earned', label: 'Great term', delta: 40, balanceAfter: 40, date: '2026-01-02', note: 'From HR', createdBy: 'hope@kindertech.test', createdByName: 'Hope HR', createdAt: NOW },
    ]);
    await db.insert(pointsTransactionChanges).values(['tx-hope-own', 'tx-ada-own'].map((transactionId, i) => ({
      id: `ch-own-${i}`, transactionId, teacherId: i === 0 ? 't-hope' : 't-ada', action: 'corrected' as const, oldDelta: 50, newDelta: 40,
      oldLabel: 'Great term', newLabel: 'Great term', reason: 'Typo', changedByName: 'Someone', changedAt: NOW,
    })));
    for (const [name, who, teacherId] of [['HR Manager', hope, 't-hope'], ['admin', ada, 't-ada']] as const) {
      const r = await who.call('GET', `/api/teachers/${teacherId}/points/transactions`);
      expect(r.status, name).toBe(200);
      expect(r.body, name).toEqual([expect.objectContaining({ delta: 40, note: null, createdByName: null, was: null })]);
      expect(r.body[0], name).not.toHaveProperty('createdBy');
    }
  });

  it('still reads whole-school HR’s and an admin’s own history as its owner when the address spells their id in capitals or with a trailing space — no note, no who, no first version', async () => {
    await db.insert(pointsTransactions).values([
      { id: 'tx-hope-own', teacherId: 't-hope', kind: 'earned', label: 'Great term', delta: 40, balanceAfter: 40, date: '2026-01-02', note: 'From the principal', createdBy: 'ada@kindertech.test', createdByName: 'Ada Admin', createdAt: NOW },
      { id: 'tx-ada-own', teacherId: 't-ada', kind: 'earned', label: 'Great term', delta: 40, balanceAfter: 40, date: '2026-01-02', note: 'From HR', createdBy: 'hope@kindertech.test', createdByName: 'Hope HR', createdAt: NOW },
    ]);
    await db.insert(pointsTransactionChanges).values(['tx-hope-own', 'tx-ada-own'].map((transactionId, i) => ({
      id: `ch-own-${i}`, transactionId, teacherId: i === 0 ? 't-hope' : 't-ada', action: 'corrected' as const, oldDelta: 50, newDelta: 40,
      oldLabel: 'Great term', newLabel: 'Great term', reason: 'Typo', changedByName: 'Someone', changedAt: NOW,
    })));
    for (const [name, who, teacherId] of [['HR Manager', hope, 't-hope'], ['admin', ada, 't-ada']] as const) {
      for (const spelled of [teacherId.toUpperCase(), `${teacherId} `]) {
        const r = await who.call('GET', `/api/teachers/${encodeURIComponent(spelled)}/points/transactions`);
        const label = `${name} as "${spelled}": ${r.status} ${JSON.stringify(r.body).slice(0, 160)}`;
        if (r.status === 404) continue; // refused as not spelled as stored: nothing read
        expect(r.status, label).toBe(200);
        expect(r.body, label).toEqual([expect.objectContaining({ delta: 40, note: null, createdByName: null, was: null })]);
        expect(r.body[0], label).not.toHaveProperty('createdBy');
      }
    }
  });

  it('shows no “was” to HR for a row corrected back to exactly what it first said', async () => {
    const grant = await hope.call('POST', '/api/teachers/t-member/points/grant', { amount: 30, label: 'Helped at sports day' });
    await hope.call('PATCH', `/api/transactions/${grant.body.id}`, { amount: 20, reason: 'Only a half day' });
    await new Promise(done => setTimeout(done, 5)); // the two log rows a few ms apart, so "first" is well defined
    await hope.call('PATCH', `/api/transactions/${grant.body.id}`, { amount: 30, reason: 'It was a full day after all' });
    expect(await db.select().from(pointsTransactionChanges)).toHaveLength(2);
    expect((await rowOf(hope, grant.body.id))).toMatchObject({ delta: 30, was: null });
  });

  it('records the granter on a grant, the owner on a redemption and the canceller on its refund — by name, or nothing for an account with no name', async () => {
    const grant = await hope.call('POST', '/api/teachers/t-member/points/grant', { amount: 30, label: 'Helped at sports day' });
    const redeemed = await mia.call('POST', '/api/teachers/t-member/rewards/redeem', { rewardId: 'r-coffee', cost: 80 });
    expect(redeemed.status).toBe(201);
    expect((await hope.call('POST', `/api/redemptions/${redeemed.body.id}/cancel`, { reason: 'Out of stock' })).status).toBe(200);
    const ottoRedeemed = await otto.call('POST', '/api/teachers/t-out/rewards/redeem', { rewardId: 'r-coffee', cost: 80 });
    expect(ottoRedeemed.status).toBe(201);
    const stored = await db.select().from(pointsTransactions);
    const by = (pick: (r: typeof stored[number]) => boolean) => {
      const r = stored.find(pick)!;
      return { createdBy: r.createdBy, createdByName: r.createdByName };
    };
    expect(by(r => r.id === grant.body.id)).toEqual({ createdBy: 'hope@kindertech.test', createdByName: 'Hope HR' });
    expect(by(r => r.kind === 'redeemed' && r.redemptionId === redeemed.body.id))
      .toEqual({ createdBy: 'mia@kindertech.test', createdByName: 'Mia Member' });
    expect(by(r => r.kind === 'refunded' && r.redemptionId === redeemed.body.id))
      .toEqual({ createdBy: 'hope@kindertech.test', createdByName: 'Hope HR' });
    // Otto's account has no name: the email is kept for the record, but never put in the name.
    expect(by(r => r.kind === 'redeemed' && r.redemptionId === ottoRedeemed.body.id))
      .toEqual({ createdBy: 'otto@kindertech.test', createdByName: null });
    expect((await hope.call('GET', '/api/teachers/t-out/points/transactions')).body
      .find((r: Row) => r.kind === 'redeemed')).toMatchObject({ createdByName: null });
  });

  it('records nothing as who granted a row when the granter’s account has no name — never their email', async () => {
    await db.update(users).set({ name: '' }).where(eq(users.id, 'u-hope'));
    try {
      const grant = await hope.call('POST', '/api/teachers/t-member/points/grant', { amount: 30, label: 'Helped at sports day' });
      expect(grant.status).toBe(201);
      expect(grant.body.createdByName).toBeNull();
      expect((await rowOf(lead, grant.body.id)).createdByName).toBeNull();
      expect(JSON.stringify(await history(ada))).not.toContain('@');
    } finally {
      await db.update(users).set({ name: 'Hope HR' }).where(eq(users.id, 'u-hope'));
    }
  });
});

describe('Redeeming, and HR’s notes on a reward', () => {
  it('saves a new redemption with no voucher code and no instructions — HR types the real ones when it’s delivered (AC-PTS-32)', async () => {
    const r = await mia.call('POST', '/api/teachers/t-member/rewards/redeem', { rewardId: 'r-coffee', cost: 80 });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ label: 'Coffee voucher', voucherCode: null, instructions: null, status: 'redeemed' });
    const [saved] = await db.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, r.body.id));
    expect(saved).toMatchObject({ voucherCode: null, instructions: null });
  });

  it('keeps an em dash HR types in a reward’s instructions exactly as typed', async () => {
    const typed = 'Show this code at the staff lounge café — any weekday before 5 pm.';
    // HR types it as they deliver it — a delivered reward is final (BR-PTS-14).
    await db.update(rewardRedemptions).set({ status: 'pending', instructions: null }).where(eq(rewardRedemptions.id, MIA_REWARD.id));
    expect((await hope.call('PATCH', `/api/redemptions/${MIA_REWARD.id}`, { status: 'delivered', instructions: typed })).status).toBe(200);
    expect((await mia.call('GET', `/api/redemptions/${MIA_REWARD.id}`)).body.instructions).toBe(typed);
    const [saved] = await db.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, MIA_REWARD.id));
    expect(saved.instructions).toBe(typed);
  });
});

describe('Cancelling a reward, and who did it (BR-PTS-25, 39, 85; AC-PTS-30, 81)', () => {
  /** A reward of Mia's not yet delivered, paid for in her ledger. */
  async function pending(id: string, extra: Partial<typeof rewardRedemptions.$inferInsert> = {}) {
    await db.insert(rewardRedemptions).values({
      id, teacherId: 't-member', rewardId: 'r-coffee', label: 'Coffee voucher', icon: 'mug', pointsSpent: 80, status: 'pending',
      redemptionCode: `RDM-261215-${id.slice(-4).toUpperCase()}`, redeemedDate: '2026-01-05', createdAt: NOW, updatedAt: NOW, ...extra,
    });
    await db.insert(pointsTransactions).values({
      id: `spend-${id}`, teacherId: 't-member', kind: 'redeemed', label: 'Coffee voucher', delta: -80, balanceAfter: 420,
      date: '2026-01-05', redemptionId: id, createdAt: new Date(NOW.getTime() + 1),
    });
  }

  it('lets an HR Manager or an admin cancel a colleague’s reward, and refuses a Team Lead or the person themselves', async () => {
    await pending('rd-p1');
    await pending('rd-p2');
    const WHOLE_SCHOOL = { status: 403, body: { message: 'That’s for whole-school HR.' } };
    expect(await lead.call('POST', '/api/redemptions/rd-p1/cancel', { reason: 'x' })).toEqual(WHOLE_SCHOOL);
    expect(await mia.call('POST', '/api/redemptions/rd-p1/cancel', { reason: 'x' })).toEqual(WHOLE_SCHOOL);
    expect((await hope.call('POST', '/api/redemptions/rd-p1/cancel', { reason: 'Out of stock' })).status).toBe(200);
    expect((await ada.call('POST', '/api/redemptions/rd-p2/cancel', { reason: 'Out of stock' })).status).toBe(200);
    const statuses = (await db.select().from(rewardRedemptions)).filter(r => r.id.startsWith('rd-p')).map(r => r.status);
    expect(statuses).toEqual(['cancelled', 'cancelled']);
  });

  it('refuses an HR Manager cancelling or moving a reward they redeemed themselves, over the app (AC-PTS-30)', async () => {
    await db.insert(pointsTransactions).values({ id: 'tx-hope', teacherId: 't-hope', kind: 'earned', label: 'Great term', delta: 100, balanceAfter: 100, date: '2026-01-02', createdAt: NOW });
    const mine = await hope.call('POST', '/api/teachers/t-hope/rewards/redeem', { rewardId: 'r-coffee', cost: 80 });
    expect(mine.status).toBe(201);
    const OWN = { status: 403, body: { message: 'You can’t deliver or cancel your own reward — someone else in HR does.' } };
    expect(await hope.call('POST', `/api/redemptions/${mine.body.id}/cancel`, { reason: 'Changed my mind' })).toEqual(OWN);
    expect(await hope.call('PATCH', `/api/redemptions/${mine.body.id}`, { status: 'delivered' })).toEqual(OWN);
  });

  it('clears a cancelled reward’s voucher code and never sends it — not to its owner, not to HR, in the reward or any list (AC-PTS-81)', async () => {
    await pending('rd-p1');
    expect((await hope.call('PATCH', '/api/redemptions/rd-p1', { voucherCode: 'KC-VOID-0001', instructions: 'Show it at the counter.' })).status).toBe(200);
    expect((await mia.call('GET', '/api/redemptions/rd-p1')).body.voucherCode).toBe('KC-VOID-0001'); // hers, while it's live
    expect((await hope.call('POST', '/api/redemptions/rd-p1/cancel', { reason: 'Out of stock' })).body.voucherCode).toBeNull();
    for (const [name, who] of [['owner', mia], ['HR Manager', hope], ['admin', ada]] as const) {
      expect((await who.call('GET', '/api/redemptions/rd-p1')).body.voucherCode, name).toBeNull();
      const list = (await who.call('GET', '/api/teachers/t-member/rewards')).body as { id: string; voucherCode: string | null }[];
      expect(list.find(r => r.id === 'rd-p1')?.voucherCode, name).toBeNull();
    }
    const desk = (await hope.call('GET', '/api/redemptions?view=cancelled')).body.rows as { id: string; voucherCode: string | null }[];
    expect(desk.map(r => r.id)).toContain('rd-p1');
    expect(desk.find(r => r.id === 'rd-p1')?.voucherCode).toBeNull();
    expect(JSON.stringify(await mia.call('GET', '/api/teachers/t-member/rewards'))).not.toContain('KC-VOID-0001');
  });

  it('never sends its owner the voucher code of a cancelled reward, even one still stored with it', async () => {
    await pending('rd-p1', { status: 'cancelled', voucherCode: 'KC-OLD-0001', cancelReason: 'Out of stock', cancelledAt: NOW, cancelledByName: 'Hope HR' });
    expect((await mia.call('GET', '/api/redemptions/rd-p1')).body).toMatchObject({ status: 'cancelled', voucherCode: null, cancelReason: 'Out of stock' });
    const list = (await mia.call('GET', '/api/teachers/t-member/rewards')).body as { id: string; voucherCode: string | null }[];
    expect(list.find(r => r.id === 'rd-p1')?.voucherCode).toBeNull();
  });

  it('never sends whose account delivered or cancelled a reward — not in any reward, list or answer, to anyone', async () => {
    await pending('rd-p1');
    await pending('rd-p2');
    const answers: unknown[] = [
      (await hope.call('POST', '/api/redemptions/rd-p1/cancel', { reason: 'Out of stock' })).body,
      (await ada.call('PATCH', '/api/redemptions/rd-p2', { status: 'delivered' })).body,
      (await mia.call('POST', '/api/teachers/t-member/rewards/redeem', { rewardId: 'r-coffee', cost: 80 })).body,
      ...await Promise.all(['open', 'delivered', 'cancelled'].map(async view => (await hope.call('GET', `/api/redemptions?view=${view}`)).body)),
    ];
    for (const who of [mia, lead, hope, ada]) {
      answers.push((await who.call('GET', '/api/teachers/t-member/rewards')).body);
      for (const id of ['rd-p1', 'rd-p2']) answers.push((await who.call('GET', `/api/redemptions/${id}`)).body);
    }
    const [stored1, stored2] = [await db.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, 'rd-p1')), await db.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, 'rd-p2'))];
    expect([stored1[0].cancelledByUserId, stored2[0].deliveredByUserId]).toEqual(['u-hope', 'u-ada']); // kept on the server
    for (const body of answers) {
      const text = JSON.stringify(body);
      expect(text).not.toContain('ByUserId');
      expect(text).not.toContain('u-hope');
      expect(text).not.toContain('u-ada');
    }
  });
});

describe('The earning rules and the reward catalogue', () => {
  it('lists only the live rules and rewards to staff', async () => {
    const rules = await mia.call('GET', '/api/points/rules');
    expect(rules.body.map((r: { id: string }) => r.id)).toEqual(['rule-live']);
    const rewards = await mia.call('GET', '/api/points/rewards');
    expect(rewards.body.map((r: { id: string }) => r.id)).toEqual(['r-coffee']);
  });

  it('gives every rule and reward, live or not, to an HR Manager and an admin — and refuses a Team Lead or a teacher', async () => {
    for (const [name, who] of [['HR Manager', hope], ['admin', ada]] as const) {
      const rules = await who.call('GET', '/api/points/manage/rules');
      expect(rules.status, name).toBe(200);
      expect(rules.body.map((r: { id: string }) => r.id).sort(), name).toEqual(['rule-live', 'rule-off']);
      const rewards = await who.call('GET', '/api/points/manage/rewards');
      expect(rewards.status, name).toBe(200);
      expect(rewards.body.map((r: { id: string }) => r.id).sort(), name).toEqual(['r-coffee', 'r-off']);
    }
    for (const [name, who] of [['Team Lead', lead], ['teacher', mia]] as const) {
      expect((await who.call('GET', '/api/points/manage/rules')).status, name).toBe(403);
      expect((await who.call('GET', '/api/points/manage/rewards')).status, name).toBe(403);
    }
  });
});
