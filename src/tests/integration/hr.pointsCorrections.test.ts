import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  departments, notificationMutes, notifications, pointsRewardItems, pointsTransactionChanges, pointsTransactions, positions,
  rewardRedemptions, teachers, users,
} from '../../db/schema.js';
import {
  getTeacherPoints, listTransactionChanges, removeTransaction, updateTransaction,
} from '../../controllers/points.controller.js';
import { redeemReward } from '../../controllers/redemptions.controller.js';
import { standingsFor } from '../../services/pointsStandings.service.js';
import { resetTables } from './testDb.js';
import { reqWith, res } from './http.js';

// Correcting or removing a grant or a deduction (points-rewards.md BR-PTS-8, 36; AC-PTS-24, 25): a reason is required,
// every change is logged — who, when, before, after, why — the person is told when what they see changes, and the
// running balances and this month's figures follow. The handlers are called directly on the real test database; who may
// call them (the route's gate, never your own points, never a leaver) is security.pointsCorrect.test.ts.
//
//   Mia Member (t-mia, A1 — on the Leaderboard), Ola Other (t-ola, A1); both report to Hope Hassan (u-hope, an HR Manager:
//   whole-school HR with “Grant points”) — correcting follows the reporting line (ADR 0042).
//   The clock is faked: 15 December 2026, noon in Malaysia.

const NOW = new Date('2026-01-01T00:00:00Z');
const MID_DECEMBER = new Date('2026-12-15T04:00:00Z');
const HOPE = { id: 'u-hope', email: 'hope@kindertech.test', role: 'USER', teacherId: 't-hope' };
const MIA = { id: 'u-mia', email: 'mia@kindertech.test', role: 'USER', teacherId: 't-mia' };
const REASON = 'Counted the trip twice';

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
  const teacher = (id: string, name: string, positionId: string | null, reportsToTeacherId: string | null = null) =>
    ({ id, name, color: '#7c3aed', positionId, reportsToTeacherId, createdAt: NOW, updatedAt: NOW });
  await db.insert(teachers).values([
    teacher('t-hope', 'Hope Hassan', null), teacher('t-mia', 'Mia Member', 'A1', 't-hope'), teacher('t-ola', 'Ola Other', 'A1', 't-hope'),
  ]);
  const user = (u: typeof HOPE, name: string, authRoleId: string | null = null): typeof users.$inferInsert =>
    ({ ...u, role: 'USER', name, authRoleId, passwordHash: 'x', activated: true, createdAt: NOW, updatedAt: NOW });
  await db.insert(users).values([user(HOPE, 'Hope Hassan', 'builtin:HR_MANAGER'), user(MIA, 'Mia Member')]);
  await db.insert(pointsRewardItems).values({ id: 'r-coffee', icon: 'mug', label: 'Coffee treat', cost: 80, createdAt: NOW, updatedAt: NOW });
});
afterEach(() => { vi.useRealTimers(); });
afterAll(async () => { await pool.end(); });

let minute = 0;
/** A ledger row written straight into the database: a grant when positive, a deduction when negative. */
async function row(id: string, delta: number, label = 'Great parent feedback', teacherId = 't-mia', date = '2026-12-03') {
  await db.insert(pointsTransactions).values({
    id, teacherId, kind: delta > 0 ? 'earned' : 'deducted', label, delta, balanceAfter: 0, date,
    createdAt: new Date(Date.UTC(2026, 11, 3, 9, ++minute)),
  });
}
async function edit(id: string, body: object) {
  const r = res();
  await updateTransaction(reqWith({ params: { id }, body, user: HOPE }), r);
  return r;
}
async function remove(id: string, body: object = { reason: REASON }) {
  const r = res();
  await removeTransaction(reqWith({ params: { id }, body, user: HOPE }), r);
  return r;
}
const log = () => db.select().from(pointsTransactionChanges);
const ledger = async () => (await db.select().from(pointsTransactions)).map(r => `${r.id} ${r.delta} ${r.label}`).sort();
const toldMia = async () => (await db.select().from(notifications).where(eq(notifications.userId, MIA.id)))
  .map(n => ({ kind: n.kind, title: n.title, body: n.body }));
async function points(teacherId = 't-mia') {
  const r = res();
  // Read by the person themselves: the route always has a signed-in reader (whose rights the reply's viewer flags show, B10).
  await getTeacherPoints(reqWith({ params: { teacherId }, user: { id: 'u-self', email: 'self@kindertech.test', role: 'USER', teacherId } }), r);
  return r.body.balance as { current: number; earnedThisMonth: number; lifetimeEarned: number };
}
/** What the 400 says is wrong, field by field. */
const problems = (r: { body: { errors?: { path: string[]; message: string }[] } }) =>
  (r.body.errors ?? []).map(e => `${e.path.join('.')}: ${e.message}`);

describe('Correcting points — a reason is required (AC-PTS-24)', () => {
  it('refuses a correction with no reason, a blank one or one of 501 characters — nothing changes and nothing is logged', async () => {
    await row('g1', 30);
    for (const [what, body] of [
      ['none', { amount: 20 }], ['blank', { amount: 20, reason: '   ' }], ['501', { amount: 20, reason: 'x'.repeat(501) }],
    ] as const) {
      const r = await edit('g1', body);
      expect(r.statusCode, what).toBe(400);
      expect(problems(r)[0], what).toMatch(/^reason: /);
    }
    expect(problems(await edit('g1', { amount: 20 }))).toEqual(['reason: Give a reason.']);
    expect(problems(await edit('g1', { amount: 20, reason: '   ' }))).toEqual(['reason: Give a reason.']);
    expect(await ledger()).toEqual(['g1 30 Great parent feedback']);
    expect(await log()).toEqual([]);
    expect(await toldMia()).toEqual([]);
  });

  it('refuses a removal with no reason, a blank one or one of 501 characters — the grant stays and nothing is logged', async () => {
    await row('g1', 30);
    for (const body of [{}, { reason: '' }, { reason: '  \n ' }, { reason: 'x'.repeat(501) }]) {
      const r = await remove('g1', body);
      expect(r.statusCode, JSON.stringify(body).slice(0, 20)).toBe(400);
      expect(problems(r)[0]).toMatch(/^reason: /);
    }
    expect(problems(await remove('g1', {}))).toEqual(['reason: Give a reason.']);
    expect(await ledger()).toEqual(['g1 30 Great parent feedback']);
    expect(await log()).toEqual([]);
  });

  it('takes a reason of exactly 500 characters, and logs it without the spaces around it', async () => {
    await row('g1', 30);
    const reason = 'y'.repeat(500);
    expect((await edit('g1', { amount: 20, reason: `  ${reason} ` })).statusCode).toBe(200);
    const [entry] = await log();
    expect(entry.reason).toBe(reason);
  });
});

describe('Correcting points — what is logged and who is told (AC-PTS-25)', () => {
  it('logs a grant corrected from 30 to 20 — who, when, 30, 20 and the reason — tells the person, and counts 20 this month and on the Leaderboard', async () => {
    await row('g1', 30);
    expect((await standingsFor('t-mia', 'current', true)).rows.find(x => x.teacherId === 't-mia')?.pts).toBe(30);

    const r = await edit('g1', { amount: 20, reason: REASON });
    expect(r.statusCode).toBe(200);
    expect(r.body).toMatchObject({ id: 'g1', kind: 'earned', delta: 20, balanceAfter: 20 });

    expect(await log()).toEqual([{
      id: expect.any(String), transactionId: 'g1', teacherId: 't-mia', action: 'corrected',
      oldDelta: 30, newDelta: 20, oldLabel: 'Great parent feedback', newLabel: 'Great parent feedback',
      reason: REASON, changedByUserId: 'u-hope', changedByName: 'Hope Hassan', changedAt: MID_DECEMBER,
    }]);
    expect(await toldMia()).toEqual([{
      kind: 'MY_POINTS', title: 'A grant was corrected from 30 happiness points to 20 happiness points', body: `Great parent feedback: ${REASON}`,
    }]);
    expect(await points()).toEqual({ current: 20, earnedThisMonth: 20, lifetimeEarned: 20 });
    expect((await standingsFor('t-mia', 'current', true)).rows.find(x => x.teacherId === 't-mia')?.pts).toBe(20);
  });

  it('counts a grant corrected from 30 to 20 as 20 on the All time Leaderboard, and a removed grant as nothing (AC-PTS-46)', async () => {
    // Both granted in October, so only All time can show them.
    await row('g1', 30, 'Sports Day', 't-mia', '2026-10-05');
    await row('g2', 25, 'Open Day', 't-mia', '2026-10-06');
    const mia = async () => (await standingsFor('t-mia', 'all', true)).rows.find(x => x.teacherId === 't-mia')?.pts;
    expect(await mia()).toBe(55);
    expect((await edit('g1', { amount: 20, reason: REASON })).statusCode).toBe(200);
    expect((await remove('g2')).statusCode).toBe(200);
    expect(await mia()).toBe(20);
    expect((await points()).lifetimeEarned).toBe(20);
  });

  it('logs a removed grant as “removed”, with nothing after it, takes it off the balance and tells the person why', async () => {
    await row('g1', 50, 'First week');
    await row('g2', 30);
    expect((await remove('g2')).body).toEqual({ ok: true });
    expect(await log()).toEqual([expect.objectContaining({
      transactionId: 'g2', action: 'removed', oldDelta: 30, newDelta: null, oldLabel: 'Great parent feedback', newLabel: null,
      reason: REASON, changedByName: 'Hope Hassan',
    })]);
    expect(await toldMia()).toEqual([{ kind: 'MY_POINTS', title: 'A grant of 30 happiness points was removed', body: `Great parent feedback: ${REASON}` }]);
    expect(await ledger()).toEqual(['g1 50 First week']);
    expect(await points()).toEqual({ current: 50, earnedThisMonth: 50, lifetimeEarned: 50 });
  });

  it('tells the person when only the reason they see is corrected, and logs the old and new wording', async () => {
    await row('g1', 30, 'Helped at the concert');
    expect((await edit('g1', { label: 'Helped at Sports Day', reason: 'Wrong event' })).statusCode).toBe(200);
    expect(await log()).toEqual([expect.objectContaining({
      action: 'corrected', oldDelta: 30, newDelta: 30, oldLabel: 'Helped at the concert', newLabel: 'Helped at Sports Day',
    })]);
    expect(await toldMia()).toEqual([{
      kind: 'MY_POINTS', title: 'The reason for a grant of 30 happiness points was corrected', body: 'Helped at Sports Day: Wrong event',
    }]);
  });

  it('logs a change to HR’s own note but doesn’t tell the person, who never sees the note', async () => {
    await row('g1', 30);
    expect((await edit('g1', { note: 'Checked with the parent', reason: 'Adding context' })).statusCode).toBe(200);
    expect(await log()).toEqual([expect.objectContaining({ action: 'corrected', oldDelta: 30, newDelta: 30, reason: 'Adding context' })]);
    expect(await toldMia()).toEqual([]);
  });

  it('neither logs nor tells anyone about a save that changes nothing', async () => {
    await row('g1', 30);
    const r = await edit('g1', { amount: 30, label: 'Great parent feedback', reason: REASON });
    expect(r.statusCode).toBe(200);
    expect(r.body).toMatchObject({ id: 'g1', delta: 30 });
    expect(await log()).toEqual([]);
    expect(await toldMia()).toEqual([]);
  });

  it('writes nothing to the log, and tells nobody, when a change is refused', async () => {
    await row('g1', 100);
    await row('d1', -10, 'Late for duty');
    await db.insert(pointsTransactions).values([
      { id: 'spend', teacherId: 't-mia', kind: 'redeemed', label: 'Coffee treat', delta: -80, balanceAfter: 10, date: '2026-12-04', redemptionId: 'rd-1', createdAt: new Date(Date.UTC(2026, 11, 4, 9)) },
      { id: 'refund', teacherId: 't-mia', kind: 'refunded', label: 'Redemption cancelled', delta: 5, balanceAfter: 15, date: '2026-12-05', createdAt: new Date(Date.UTC(2026, 11, 5, 9)) },
    ]);
    const refused = [
      [await edit('g1', { amount: 50, reason: REASON }), 400, 'This edit would take the balance below zero.'],
      [await remove('g1'), 400, 'Removing this would take the balance below zero.'],
      [await edit('g1', { amount: -5, reason: REASON }), 400, 'A grant stays a grant. Remove it and make a deduction instead.'],
      [await edit('d1', { amount: 5, reason: REASON }), 400, 'A deduction stays a deduction. Remove it and grant happiness points instead.'],
      [await edit('spend', { label: 'x', reason: REASON }), 400, 'Only a grant or a deduction can be corrected here.'],
      [await remove('refund'), 400, 'Only a grant or a deduction can be removed here.'],
      [await remove('no-such-row'), 404, 'Transaction not found'],
    ] as const;
    for (const [r, status, message] of refused) expect({ status: r.statusCode, message: r.body.message }).toEqual({ status, message });
    expect(await log()).toEqual([]);
    expect(await toldMia()).toEqual([]);
    expect((await points()).current).toBe(15);
  });

  it('corrects a deduction’s size, logs it with its minus sign and tells the person in plain numbers', async () => {
    await row('g1', 50, 'First week');
    await row('d1', -10, 'Late for duty');
    expect((await edit('d1', { amount: -5, reason: 'Only five minutes late' })).body).toMatchObject({ kind: 'deducted', delta: -5, balanceAfter: 45 });
    expect(await log()).toEqual([expect.objectContaining({ oldDelta: -10, newDelta: -5, action: 'corrected' })]);
    expect((await toldMia()).map(n => n.title)).toEqual(['A deduction was corrected from 10 happiness points to 5 happiness points']);
  });
});

describe('Correcting points — at the same moment as something else', () => {
  it('never lets a removal and a redeem at the same moment take the balance below zero', async () => {
    for (let round = 0; round < 6; round++) {
      await resetTables(pointsTransactionChanges, pointsTransactions, rewardRedemptions);
      await row('g1', 100); // enough for one 80-point reward — but not once the 100 is removed
      const [removed, redeemed] = await Promise.all([
        remove('g1'),
        (async () => { const r = res(); await redeemReward(reqWith({ params: { teacherId: 't-mia' }, body: { rewardId: 'r-coffee', cost: 80 }, user: MIA }), r); return r; })(),
      ]);
      const ok = [removed.statusCode === 200, redeemed.statusCode === 201];
      expect(ok.filter(Boolean), `round ${round}: ${removed.statusCode} / ${redeemed.statusCode}`).toHaveLength(1);
      const { current } = await points();
      expect(current, `round ${round}`).toBeGreaterThanOrEqual(0);
      expect(current).toBe(removed.statusCode === 200 ? 0 : 20);
      expect(await log()).toHaveLength(removed.statusCode === 200 ? 1 : 0);
    }
  });

  it('lets only one of two removals of the same grant through — the other finds it gone — and logs it once', async () => {
    await row('g1', 50, 'First week');
    await row('g2', 30);
    const both = await Promise.all([remove('g2'), remove('g2')]);
    expect(both.map(r => r.statusCode).sort()).toEqual([200, 404]);
    expect(both.find(r => r.statusCode === 404)?.body).toEqual({ message: 'Transaction not found' });
    expect(await log()).toHaveLength(1);
    expect(await toldMia()).toHaveLength(1);
    expect((await points()).current).toBe(50);
  });
});

describe('Correcting points — the log (BR-PTS-36)', () => {
  async function changesOf(teacherId: string) {
    const r = res();
    await listTransactionChanges(reqWith({ params: { teacherId }, user: HOPE }), r);
    return r;
  }

  it('lists one person’s corrections and removals newest first — no one else’s — showing what changed, not the ids behind it', async () => {
    await row('g1', 30);
    await row('g2', 20, 'Tidy classroom');
    await row('o1', 40, 'Ola’s grant', 't-ola');
    await edit('g1', { amount: 25, reason: 'First' });
    vi.setSystemTime(new Date(MID_DECEMBER.getTime() + 60_000));
    await edit('o1', { amount: 35, reason: 'Ola’s' });
    vi.setSystemTime(new Date(MID_DECEMBER.getTime() + 120_000));
    await remove('g2', { reason: 'Second' });

    const r = await changesOf('t-mia');
    expect(r.statusCode).toBe(200);
    expect(r.body).toEqual([
      {
        id: expect.any(String), action: 'removed', oldDelta: 20, newDelta: null, oldLabel: 'Tidy classroom', newLabel: null,
        reason: 'Second', changedByName: 'Hope Hassan', changedAt: new Date(MID_DECEMBER.getTime() + 120_000),
      },
      {
        id: expect.any(String), action: 'corrected', oldDelta: 30, newDelta: 25, oldLabel: 'Great parent feedback', newLabel: 'Great parent feedback',
        reason: 'First', changedByName: 'Hope Hassan', changedAt: MID_DECEMBER,
      },
    ]);
    expect((await changesOf('t-ola')).body.map((c: { reason: string }) => c.reason)).toEqual(['Ola’s']);
  });

  it('never stores or shows an email for who made the change — an account without a name is logged with no name', async () => {
    // An admin account with no name (and no staff record): admins may correct anyone else's points.
    const NAMELESS = { id: 'u-nameless', email: 'nameless.hr@kindertech.test', role: 'ADMIN', teacherId: null };
    await db.insert(users).values({ ...NAMELESS, role: 'ADMIN', name: '', passwordHash: 'x', activated: true, createdAt: NOW, updatedAt: NOW });
    await row('g1', 30);
    const r = res();
    await updateTransaction(reqWith({ params: { id: 'g1' }, body: { amount: 20, reason: REASON }, user: NAMELESS }), r);
    expect(r.statusCode).toBe(200);
    const [entry] = await log();
    expect(entry).toMatchObject({ changedByUserId: 'u-nameless', changedByName: null });
    const list = await changesOf('t-mia');
    expect(list.body).toMatchObject([{ changedByName: null }]);
    expect(JSON.stringify(list.body)).not.toContain('@');
    expect(JSON.stringify(await log())).not.toContain('@');
  });

  it('answers an empty list for someone with no corrections, and “Teacher not found” for someone not on the staff list', async () => {
    expect((await changesOf('t-mia')).body).toEqual([]);
    expect(await changesOf('t-nobody')).toMatchObject({ statusCode: 404, body: { message: 'Teacher not found' } });
  });
});
