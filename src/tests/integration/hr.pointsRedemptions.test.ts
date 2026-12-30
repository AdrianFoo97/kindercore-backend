import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  departments, notificationMutes, notifications, pointsRewardItems, pointsTransactionChanges, pointsTransactions, positions,
  rewardRedemptions, teachers, users,
} from '../../db/schema.js';
import { getTeacherPoints } from '../../controllers/points.controller.js';
import { cancelRedemption, redeemReward, updateRedemption } from '../../controllers/redemptions.controller.js';
import { standingsFor } from '../../services/pointsStandings.service.js';
import { resetTables } from './testDb.js';
import { reqWith, res } from './http.js';

// Moving and cancelling a redemption (points-rewards.md BR-PTS-14, 25, 39, 40, 83–89; AC-PTS-11, 28–30, 79–81, 84–86).
// Whole-school HR moves a reward In wallet → Pending → Delivered, forward only, or cancels it from the first two with a
// reason: its cost comes back as a "Redemption cancelled" row that isn't a grant, and the person is told why. Delivered
// and Cancelled are final; nobody moves or cancels their own; who did it is kept by name (never an email), and whose
// account it was never leaves the server. The handlers are called directly on the real test database; who may reach the
// routes is security.defaultTeacher / security.pointsRead.
//
//   Mia Member (t-mia, A1 — on the Leaderboard); Hope Hassan (u-hope, t-hope) is whole-school HR; Ada Admin (u-ada, t-ada).
//   The clock is faked: 15 December 2026, noon in Malaysia.

const NOW = new Date('2026-01-01T00:00:00Z');
const MID_DECEMBER = new Date('2026-12-15T04:00:00Z');
const A_MINUTE_LATER = new Date(MID_DECEMBER.getTime() + 60_000);
type User = { id: string; email: string; role: string; teacherId: string | null };
const HOPE: User = { id: 'u-hope', email: 'hope@kindertech.test', role: 'USER', teacherId: 't-hope' };
const ADA: User = { id: 'u-ada', email: 'ada@kindertech.test', role: 'ADMIN', teacherId: 't-ada' };
const MIA: User = { id: 'u-mia', email: 'mia@kindertech.test', role: 'USER', teacherId: 't-mia' };
/** An HR account with no name: what's kept is no name at all, never the email. */
const NAMELESS: User = { id: 'u-nameless', email: 'nameless.hr@kindertech.test', role: 'USER', teacherId: null };
const REASON = 'The café has closed for renovation';
const OWN = 'You can’t deliver or cancel your own reward — someone else in HR does.';
const MOVE_BACK = 'A redemption can only move forward (redeemed → pending → delivered).';

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(MID_DECEMBER);
  await resetTables(
    pointsTransactionChanges, pointsTransactions, rewardRedemptions, pointsRewardItems, notifications, notificationMutes,
    users, teachers, positions, departments,
  );
  await db.insert(departments).values({ departmentId: 'ACADEMIC', name: 'Academic', createdAt: NOW, updatedAt: NOW });
  await db.insert(positions).values({
    positionId: 'A1', departmentId: 'ACADEMIC', name: 'A1', titleWeight: 1, inCareerProgression: true, createdAt: NOW, updatedAt: NOW,
  });
  const teacher = (id: string, name: string, positionId: string | null) => ({ id, name, color: '#7c3aed', positionId, createdAt: NOW, updatedAt: NOW });
  await db.insert(teachers).values([teacher('t-mia', 'Mia Member', 'A1'), teacher('t-hope', 'Hope Hassan', null), teacher('t-ada', 'Ada Admin', null)]);
  const user = (u: User, name: string): typeof users.$inferInsert =>
    ({ ...u, role: u.role as 'ADMIN' | 'USER', name, passwordHash: 'x', activated: true, createdAt: NOW, updatedAt: NOW });
  await db.insert(users).values([user(HOPE, 'Hope Hassan'), user(ADA, 'Ada Admin'), user(MIA, 'Mia Member'), user(NAMELESS, '')]);
  await db.insert(pointsRewardItems).values([
    { id: 'r-coffee', icon: 'mug', label: 'Coffee voucher', cost: 100, createdAt: NOW, updatedAt: NOW },
    { id: 'r-hamper', icon: 'gift', label: 'Festive hamper', cost: 350, createdAt: NOW, updatedAt: NOW },
  ]);
});
afterEach(() => { vi.useRealTimers(); });
afterAll(async () => { await pool.end(); });

let minute = 0;
/** A grant written straight into the ledger, this month. */
async function grant(amount: number, teacherId = 't-mia') {
  await db.insert(pointsTransactions).values({
    id: `g-${++minute}`, teacherId, kind: 'earned', label: 'Great parent feedback', delta: amount, balanceAfter: amount,
    date: '2026-12-03', createdAt: new Date(Date.UTC(2026, 11, 3, 9, minute % 60)),
  });
}
const COST: Record<string, number> = { 'r-coffee': 100, 'r-hamper': 350 };
/** The person redeems a reward themselves, at its price (BR-PTS-33); returns the new redemption's id. */
async function redeem(rewardId: string, who: User = MIA): Promise<string> {
  const r = res();
  await redeemReward(reqWith({ params: { teacherId: who.teacherId! }, body: { rewardId, cost: COST[rewardId] }, user: who }), r);
  expect(r.statusCode).toBe(201);
  return r.body.id;
}
async function move(id: string, body: object, user: User = HOPE) {
  const r = res();
  await updateRedemption(reqWith({ params: { id }, body, user }), r);
  return r;
}
async function cancel(id: string, body: object = { reason: REASON }, user: User = HOPE) {
  const r = res();
  await cancelRedemption(reqWith({ params: { id }, body, user }), r);
  return r;
}
const saved = async (id: string) => (await db.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, id)))[0];
/** The clock is frozen, so a spend and its refund can share a time: grants, then spends, then refunds within one moment. */
const KIND_ORDER = ['earned', 'redeemed', 'refunded'];
const ledgerOf = async (teacherId = 't-mia') => (await db.select().from(pointsTransactions).where(eq(pointsTransactions.teacherId, teacherId)))
  .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind));
const refunds = async () => (await db.select().from(pointsTransactions)).filter(r => r.kind === 'refunded');
async function points(teacherId = 't-mia') {
  const r = res();
  // Read by the person themselves: the route always has a signed-in reader (whose rights the reply's viewer flags show, B10).
  await getTeacherPoints(reqWith({ params: { teacherId }, user: { id: 'u-self', email: 'self@kindertech.test', role: 'USER', teacherId } }), r);
  return r.body.balance as { current: number; earnedThisMonth: number; lifetimeEarned: number };
}
const told = async (userId: string) => (await db.select().from(notifications).where(eq(notifications.userId, userId)))
  .map(n => ({ kind: n.kind, title: n.title, body: n.body, link: n.link }));
const boardPts = async (period: 'current' | 'all') => (await standingsFor('t-mia', period, true)).rows.find(x => x.teacherId === 't-mia')?.pts;
/** What the 400 says is wrong, field by field. */
const problems = (r: { body: { errors?: { path: string[]; message: string }[] } }) =>
  (r.body.errors ?? []).map(e => `${e.path.join('.')}: ${e.message}`);
/** Neither account id is in an answer — as keys or as values. */
function expectNoUserIds(body: unknown) {
  const text = JSON.stringify(body);
  for (const id of ['ByUserId', 'u-hope', 'u-ada', 'u-nameless']) expect(text).not.toContain(id);
}

describe('Cancelling a reward (BR-PTS-25; AC-PTS-28, 84)', () => {
  it('cancels a 350-point Pending reward with a reason: it’s Cancelled, 350 come back as a “Redemption cancelled” row, the earned figures and the Leaderboard stay put, and the person is told why', async () => {
    await grant(500);
    const id = await redeem('r-hamper');
    expect((await move(id, { status: 'pending' })).statusCode).toBe(200);
    expect(await points()).toEqual({ current: 150, earnedThisMonth: 500, lifetimeEarned: 500 });
    expect([await boardPts('current'), await boardPts('all')]).toEqual([500, 500]);

    const r = await cancel(id, { reason: `  ${REASON} ` });
    expect(r.statusCode).toBe(200);
    expect(r.body).toMatchObject({
      id, status: 'cancelled', cancelReason: REASON, cancelledByName: 'Hope Hassan', cancelledAt: MID_DECEMBER, voucherCode: null,
    });
    expectNoUserIds(r.body);
    expect(await saved(id)).toMatchObject({
      status: 'cancelled', cancelReason: REASON, cancelledAt: MID_DECEMBER, cancelledByName: 'Hope Hassan', cancelledByUserId: 'u-hope',
      deliveredAt: null, deliveredByName: null, deliveredByUserId: null, updatedAt: MID_DECEMBER,
    });
    const [, spent, back] = await ledgerOf();
    expect(spent).toMatchObject({ kind: 'redeemed', delta: -350, balanceAfter: 150, redemptionId: id });
    expect(back).toMatchObject({
      kind: 'refunded', label: 'Festive hamper', delta: 350, balanceAfter: 500, date: '2026-12-15', redemptionId: id, ruleId: null, note: null,
    });
    expect(await points()).toEqual({ current: 500, earnedThisMonth: 500, lifetimeEarned: 500 });
    expect([await boardPts('current'), await boardPts('all')]).toEqual([500, 500]);

    expect(await told(MIA.id)).toEqual([{
      kind: 'MY_REWARD_DELIVERED', title: 'Reward cancelled: Festive hamper — 350 happiness points back', body: REASON, link: `/teachers/t-mia/rewards/my/${id}`,
    }]);
    expect(await told(HOPE.id)).toEqual([]);
  });

  it('cancels a reward still in the wallet the same way, telling the owner “Reward cancelled: Coffee voucher — 100 happiness points back”', async () => {
    await grant(150);
    const id = await redeem('r-coffee');
    const r = await cancel(id);
    expect(r.statusCode).toBe(200);
    expect(r.body.status).toBe('cancelled');
    expect((await refunds()).map(x => [x.redemptionId, x.delta, x.balanceAfter])).toEqual([[id, 100, 150]]);
    expect((await points()).current).toBe(150);
    expect((await told(MIA.id)).map(n => [n.title, n.body])).toEqual([['Reward cancelled: Coffee voucher — 100 happiness points back', REASON]]);
  });

  it('still cancels and gives the points back, but tells nobody, when the owner turned “Your rewards” off', async () => {
    await db.insert(notificationMutes).values({ id: 'm1', userId: MIA.id, kind: 'MY_REWARD_DELIVERED', createdAt: NOW });
    await grant(100);
    const id = await redeem('r-coffee');
    expect((await cancel(id)).statusCode).toBe(200);
    expect((await points()).current).toBe(100);
    expect(await told(MIA.id)).toEqual([]);
  });

  it('dates the “Redemption cancelled” row by the Malaysian day, so a cancel at 7:30 am on 1 January is in January', async () => {
    await grant(100);
    const id = await redeem('r-coffee');
    vi.setSystemTime(new Date('2026-12-31T23:30:00Z')); // 1 January 2027, 7:30 am in Malaysia
    expect((await cancel(id)).statusCode).toBe(200);
    expect((await refunds())[0].date).toBe('2027-01-01');
  });

  it('refuses a cancel with no reason, a blank one or one of 501 characters — nothing changes, nothing comes back and nobody is told (AC-PTS-85)', async () => {
    await grant(120);
    const id = await redeem('r-coffee');
    for (const body of [{}, { reason: '' }, { reason: '  \n ' }, { reason: 'x'.repeat(501) }]) {
      const r = await cancel(id, body);
      expect(r.statusCode, JSON.stringify(body).slice(0, 20)).toBe(400);
      expect(problems(r)[0]).toMatch(/^reason: /);
    }
    expect(problems(await cancel(id, {}))).toEqual(['reason: Give a reason.']);
    expect(problems(await cancel(id, { reason: '   ' }))).toEqual(['reason: Give a reason.']);
    expect((await saved(id)).status).toBe('redeemed');
    expect(await refunds()).toEqual([]);
    expect((await points()).current).toBe(20);
    expect(await told(MIA.id)).toEqual([]);
  });

  it('takes a reason of exactly 500 characters, kept without the spaces around it (AC-PTS-85)', async () => {
    await grant(100);
    const id = await redeem('r-coffee');
    const reason = 'y'.repeat(500);
    expect((await cancel(id, { reason: ` ${reason}  ` })).statusCode).toBe(200);
    expect((await saved(id)).cancelReason).toBe(reason);
  });

  it('answers “Redemption not found” for a reward that doesn’t exist, and writes nothing', async () => {
    expect(await cancel('rd-nowhere')).toMatchObject({ statusCode: 404, body: { message: 'Redemption not found' } });
    expect(await move('rd-nowhere', { status: 'pending' })).toMatchObject({ statusCode: 404, body: { message: 'Redemption not found' } });
    expect(await refunds()).toEqual([]);
  });

  it('clears a voucher code HR typed before the cancel, so it’s never sent as if it could still be used (AC-PTS-81)', async () => {
    await grant(100);
    const id = await redeem('r-coffee');
    expect((await move(id, { status: 'pending', voucherCode: 'KC-LUNCH-9F4M', instructions: 'Show it at the counter.' })).statusCode).toBe(200);
    const r = await cancel(id);
    expect(r.body.voucherCode).toBeNull();
    expect(await saved(id)).toMatchObject({ voucherCode: null, status: 'cancelled' });
  });

  it('clears the instructions HR typed before the cancel too — in the saved reward and the reply — so nobody is sent them (AC-PTS-69)', async () => {
    await grant(100);
    const id = await redeem('r-coffee');
    expect((await move(id, { instructions: 'Collect it from the office on Monday.' })).body).toMatchObject({ instructions: 'Collect it from the office on Monday.' });
    const r = await cancel(id);
    expect(r.statusCode).toBe(200);
    expect(r.body).toHaveProperty('instructions', null);
    expect(await saved(id)).toMatchObject({ status: 'cancelled', voucherCode: null, instructions: null, cancelReason: REASON });
  });
});

describe('Delivered and Cancelled are final (BR-PTS-14; AC-PTS-29, 79)', () => {
  it('refuses to cancel a delivered reward, saying who delivered it and when — nothing comes back and nobody is told', async () => {
    await grant(120);
    const id = await redeem('r-coffee');
    expect((await move(id, { status: 'delivered' })).statusCode).toBe(200);
    await db.delete(notifications);
    vi.setSystemTime(A_MINUTE_LATER);
    const r = await cancel(id);
    expect(r.statusCode).toBe(409);
    expect(r.body).toEqual({
      message: 'This reward was already delivered, so it can’t be cancelled.', deliveredByName: 'Hope Hassan', deliveredAt: MID_DECEMBER,
    });
    expect((await saved(id)).status).toBe('delivered');
    expect(await refunds()).toEqual([]);
    expect((await points()).current).toBe(20);
    expect(await told(MIA.id)).toEqual([]);
  });

  it('refuses to cancel a reward twice, saying who cancelled it and when — the points come back only once', async () => {
    await grant(100);
    const id = await redeem('r-coffee');
    await cancel(id);
    vi.setSystemTime(A_MINUTE_LATER);
    const again = await cancel(id, { reason: 'Again' }, ADA);
    expect(again.statusCode).toBe(409);
    expect(again.body).toEqual({ message: 'This reward was already cancelled.', cancelledByName: 'Hope Hassan', cancelledAt: MID_DECEMBER });
    expect((await saved(id)).cancelReason).toBe(REASON);
    expect(await refunds()).toHaveLength(1);
    expect((await points()).current).toBe(100);
    expect(await told(MIA.id)).toHaveLength(1);
  });

  it('refuses to move a cancelled reward anywhere, or change its voucher code or instructions, saying who cancelled it and when', async () => {
    await grant(100);
    const id = await redeem('r-coffee');
    await cancel(id);
    const before = await saved(id);
    for (const body of [{ status: 'redeemed' }, { status: 'pending' }, { status: 'delivered' }, { voucherCode: 'NEW-CODE' }, { instructions: 'x' }]) {
      const r = await move(id, body);
      expect({ status: r.statusCode, body: r.body }, JSON.stringify(body)).toEqual({
        status: 409, body: { message: 'This reward was cancelled.', cancelledByName: 'Hope Hassan', cancelledAt: MID_DECEMBER },
      });
    }
    expect(await saved(id)).toEqual(before);
    expect(await told(MIA.id)).toHaveLength(1); // the cancel only
  });

  it('refuses to move a delivered reward again, or change what HR typed on it, saying who delivered it and when', async () => {
    await grant(100);
    const id = await redeem('r-coffee');
    await move(id, { status: 'delivered', voucherCode: 'KC-1', instructions: 'At the front desk.' });
    const before = await saved(id);
    for (const body of [{ status: 'redeemed' }, { status: 'pending' }, { status: 'delivered' }, { voucherCode: 'KC-2' }]) {
      const r = await move(id, body, ADA);
      expect({ status: r.statusCode, body: r.body }, JSON.stringify(body)).toEqual({
        status: 409, body: { message: 'This reward was already delivered.', deliveredByName: 'Hope Hassan', deliveredAt: MID_DECEMBER },
      });
    }
    expect(await saved(id)).toEqual(before);
    expect(await told(MIA.id)).toHaveLength(1); // the delivery only
  });

  it('refuses “moving” a reward to the state it’s already in, saying so in plain words, and changes nothing', async () => {
    await grant(100);
    const id = await redeem('r-coffee');
    expect(await move(id, { status: 'redeemed' })).toMatchObject({ statusCode: 409, body: { message: 'This reward is already in the wallet.' } });
    await move(id, { status: 'pending' });
    const before = await saved(id);
    expect(await move(id, { status: 'pending', voucherCode: 'X' })).toMatchObject({ statusCode: 409, body: { message: 'This reward is already pending.' } });
    expect(await saved(id)).toEqual(before);
  });
});

describe('Never your own reward (BR-PTS-39; AC-PTS-30)', () => {
  it('refuses whole-school HR moving or cancelling a reward they redeemed themselves, and nothing changes', async () => {
    await grant(100, 't-hope');
    const id = await redeem('r-coffee', HOPE);
    for (const r of [await move(id, { status: 'pending' }), await move(id, { status: 'delivered' }), await move(id, { voucherCode: 'MINE' }), await cancel(id)]) {
      expect({ status: r.statusCode, message: r.body.message }).toEqual({ status: 403, message: OWN });
    }
    expect(await saved(id)).toMatchObject({ status: 'redeemed', voucherCode: null });
    expect(await refunds()).toEqual([]);
    expect((await points('t-hope')).current).toBe(0);
  });

  it('refuses an admin on the staff list too — while someone else in HR may move the admin’s reward', async () => {
    await grant(200, 't-ada');
    const mine = await redeem('r-coffee', ADA);
    expect(await move(mine, { status: 'pending' }, ADA)).toMatchObject({ statusCode: 403, body: { message: OWN } });
    expect(await cancel(mine, { reason: REASON }, ADA)).toMatchObject({ statusCode: 403, body: { message: OWN } });
    expect((await saved(mine)).status).toBe('redeemed');
    expect((await move(mine, { status: 'delivered' }, HOPE)).statusCode).toBe(200);
  });
});

describe('Moving a reward forward (BR-PTS-14, 40, 84; AC-PTS-11, 80)', () => {
  it('moves In wallet → Pending → Delivered, keeps who delivered it and when, and tells the person, opening that reward', async () => {
    await grant(120);
    const id = await redeem('r-coffee');
    const pending = await move(id, { status: 'pending' });
    expect(pending.body).toMatchObject({ status: 'pending', deliveredAt: null, deliveredByName: null });
    expectNoUserIds(pending.body);
    expect(await told(MIA.id)).toEqual([]);

    vi.setSystemTime(A_MINUTE_LATER);
    const done = await move(id, { status: 'delivered', voucherCode: 'KC-LUNCH-9F4M', instructions: 'Show it at the counter.' });
    expect(done.statusCode).toBe(200);
    expect(done.body).toMatchObject({
      status: 'delivered', voucherCode: 'KC-LUNCH-9F4M', instructions: 'Show it at the counter.', deliveredByName: 'Hope Hassan', deliveredAt: A_MINUTE_LATER,
    });
    expectNoUserIds(done.body);
    expect(await saved(id)).toMatchObject({ deliveredByUserId: 'u-hope', deliveredByName: 'Hope Hassan', deliveredAt: A_MINUTE_LATER, updatedAt: A_MINUTE_LATER });
    expect(await told(MIA.id)).toEqual([{ kind: 'MY_REWARD_DELIVERED', title: 'Reward delivered: Coffee voucher', body: null, link: `/teachers/t-mia/rewards/my/${id}` }]);
    expect((await points()).current).toBe(20); // delivering gives nothing back
  });

  it('goes straight from In wallet to Delivered', async () => {
    await grant(100);
    const id = await redeem('r-coffee');
    expect((await move(id, { status: 'delivered' })).body.status).toBe('delivered');
  });

  it('refuses moving back from Pending to In wallet, and keeps it Pending', async () => {
    await grant(100);
    const id = await redeem('r-coffee');
    await move(id, { status: 'pending' });
    expect(await move(id, { status: 'redeemed' })).toMatchObject({ statusCode: 400, body: { message: MOVE_BACK } });
    expect((await saved(id)).status).toBe('pending');
  });

  it('lets HR add the voucher code and instructions to a reward that isn’t delivered yet, without moving it or telling anyone', async () => {
    await grant(100);
    const id = await redeem('r-coffee');
    const r = await move(id, { voucherCode: 'KC-1', instructions: 'Next Monday.' });
    expect(r.body).toMatchObject({ status: 'redeemed', voucherCode: 'KC-1', instructions: 'Next Monday.', deliveredAt: null });
    expect(await told(MIA.id)).toEqual([]);
  });
});

describe('Who did it is kept by name, never by email (BR-PTS-84; AC-PTS-80)', () => {
  it('keeps no name at all — never the email — when an account without a name delivers or cancels a reward, and sends neither the email nor the account', async () => {
    await grant(200);
    const delivered = await redeem('r-coffee');
    const cancelled = await redeem('r-coffee');
    const d = await move(delivered, { status: 'delivered' }, NAMELESS);
    const c = await cancel(cancelled, { reason: REASON }, NAMELESS);
    expect(d.body).toMatchObject({ status: 'delivered', deliveredByName: null, deliveredAt: MID_DECEMBER });
    expect(c.body).toMatchObject({ status: 'cancelled', cancelledByName: null, cancelledAt: MID_DECEMBER, cancelReason: REASON });
    expect(await saved(delivered)).toMatchObject({ deliveredByName: null, deliveredByUserId: 'u-nameless' });
    expect(await saved(cancelled)).toMatchObject({ cancelledByName: null, cancelledByUserId: 'u-nameless' });
    for (const body of [d.body, c.body, (await cancel(delivered, { reason: 'x' })).body, (await move(cancelled, { status: 'delivered' })).body]) {
      expect(JSON.stringify(body)).not.toContain('@');
      expectNoUserIds(body);
    }
    const stored = JSON.stringify((await db.select().from(rewardRedemptions)).map(r => [r.cancelledByName, r.deliveredByName]));
    expect(stored).not.toContain('@');
  });
});

/** These play many rounds against the real database: 2 to 8 s measured on the dev laptop, so vitest's 5 s default is too short. */
const RACE_LIMIT = 60_000;

describe('At the same moment (AC-PTS-86)', () => {
  it('gives the points back only once when two people cancel the same reward at the same moment', async () => {
    for (let round = 0; round < 6; round++) {
      await resetTables(pointsTransactions, rewardRedemptions, notifications);
      await grant(120);
      const id = await redeem('r-coffee');
      const both = await Promise.all([cancel(id, { reason: 'First' }), cancel(id, { reason: 'Second' }, ADA)]);
      expect(both.map(r => r.statusCode).sort(), `round ${round}`).toEqual([200, 409]);
      expect(both.find(r => r.statusCode === 409)!.body.message).toBe('This reward was already cancelled.');
      expect(await refunds(), `round ${round}`).toHaveLength(1);
      expect((await points()).current, `round ${round}`).toBe(120);
      expect((await ledgerOf()).map(r => r.balanceAfter), `round ${round}`).toEqual([120, 20, 120]);
      expect(await told(MIA.id), `round ${round}`).toHaveLength(1);
    }
  }, RACE_LIMIT);

  it('ends with one outcome when HR delivers and cancels the same reward at the same moment — never both', async () => {
    // The deliver starts a little later each round, so in some rounds it arrives while the cancel holds the reward.
    for (const [round, lag] of [0, 0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 15].entries()) {
      await resetTables(pointsTransactions, rewardRedemptions, notifications);
      await grant(120);
      const id = await redeem('r-coffee');
      await move(id, { status: 'pending' });
      const later = async () => { await new Promise(done => setTimeout(done, lag)); return move(id, { status: 'delivered' }); };
      const [delivered, cancelled] = await Promise.all([later(), cancel(id, { reason: REASON }, ADA)]);
      const ok = [delivered.statusCode === 200, cancelled.statusCode === 200];
      expect(ok.filter(Boolean), `round ${round}: ${delivered.statusCode} / ${cancelled.statusCode}`).toHaveLength(1);
      const row = await saved(id);
      if (ok[0]) {
        expect(row).toMatchObject({ status: 'delivered', cancelledAt: null, cancelReason: null });
        expect(cancelled.body.message).toBe('This reward was already delivered, so it can’t be cancelled.');
        expect(await refunds()).toEqual([]);
        expect((await points()).current).toBe(20);
        expect((await told(MIA.id)).map(n => n.title)).toEqual(['Reward delivered: Coffee voucher']);
      } else {
        expect(row).toMatchObject({ status: 'cancelled', deliveredAt: null, deliveredByName: null });
        expect(delivered.body.message).toBe('This reward was cancelled.');
        expect(await refunds()).toHaveLength(1);
        expect((await points()).current).toBe(120);
        expect((await told(MIA.id)).map(n => n.title)).toEqual(['Reward cancelled: Coffee voucher — 100 happiness points back']);
      }
    }
  }, RACE_LIMIT);
});
