import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoleViews, authRoles, notificationMutes, notifications, pointsRewardItems, pointsTransactionChanges,
  pointsTransactions, rewardRedemptions, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { redeemReward } from '../../controllers/redemptions.controller.js';
import { resetTables } from './testDb.js';
import { reqWith, res } from './http.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Whole-school HR's redemptions list, its "To deliver" card and the "Reward redeemed" notification (FB-102 B11;
// points-rewards.md BR-PTS-24, 26 f, 37, 39), over real HTTP through the real login. Open (not yet delivered) is oldest
// first and all of it; Delivered and Cancelled are newest first, 50 at a time, and a page never repeats or skips a row.
//
//   Mia Member (t-member), Lia Leaving (t-lia, Last Working Day 31 Dec 2099), Lee Left (t-lee, left 30 Nov 2026),
//   Rex Removed (t-rex, record removed, no Last Working Day saved), Hope HR (t-hope, built-in HR Manager),
//   Dina Director (t-dina, built-in HR Director), Wendy Wide (t-wendy, whole-school HR without "Grant points"),
//   Lou Lead (t-lead, built-in Team Lead), Bea Boss (an admin with no staff record).

const STAMP = new Date('2026-01-01T00:00:00Z');
const at = (iso: string) => new Date(`${iso}Z`);
const teacher = (id: string, name: string, over: Partial<typeof teachers.$inferInsert> = {}) =>
  ({ id, name, color: '#7c3aed', createdAt: STAMP, updatedAt: STAMP, ...over });

type Who = 'mia' | 'lia' | 'hope' | 'dina' | 'wendy' | 'lead' | 'boss';
const USER: Record<Who | 'lee', { id: string; teacherId: string | null }> = {
  mia: { id: 'u-mia', teacherId: 't-member' }, lia: { id: 'u-lia', teacherId: 't-lia' }, lee: { id: 'u-lee', teacherId: 't-lee' },
  hope: { id: 'u-hope', teacherId: 't-hope' }, dina: { id: 'u-dina', teacherId: 't-dina' }, wendy: { id: 'u-wendy', teacherId: 't-wendy' },
  lead: { id: 'u-lead', teacherId: 't-lead' }, boss: { id: 'u-boss', teacherId: null },
};
let server: LiveServer;
const by = {} as Record<Who, Caller>;

beforeAll(async () => {
  await resetTables(
    notifications, notificationMutes, rewardRedemptions, pointsTransactionChanges, pointsTransactions, pointsRewardItems,
    userAuthRoles, authRoleViews, authRoleModules, authRoles, users, teachers,
  );
  await db.insert(teachers).values([
    teacher('t-member', 'Mia Member'), teacher('t-lia', 'Lia Leaving', { resignedAt: at('2099-12-31T00:00:00') }),
    teacher('t-lee', 'Lee Left', { resignedAt: at('2026-11-30T00:00:00') }), teacher('t-rex', 'Rex Removed', { isActive: false }),
    teacher('t-hope', 'Hope HR'), teacher('t-dina', 'Dina Director'), teacher('t-wendy', 'Wendy Wide'), teacher('t-lead', 'Lou Lead'),
  ]);
  await db.insert(authRoles).values({ id: 'role-hr-wide', name: 'Whole-school HR, no points', createdAt: STAMP, updatedAt: STAMP });
  await db.insert(authRoleModules).values({ id: 'arm-wide-hr', authRoleId: 'role-hr-wide', module: 'HR', createdAt: STAMP });
  await db.insert(authRoleViews).values({ id: 'arv-wide-all', authRoleId: 'role-hr-wide', view: 'HR_SEE_ALL_STAFF', createdAt: STAMP });
  const extra: Record<Who | 'lee', Partial<typeof users.$inferInsert>> = {
    mia: {}, lia: {}, lee: {}, hope: { authRoleId: 'builtin:HR_MANAGER' }, dina: { authRoleId: 'builtin:HR_DIRECTOR' },
    wendy: { authRoleId: 'role-hr-wide' }, lead: { authRoleId: 'builtin:TEAM_LEAD' }, boss: { role: 'ADMIN' },
  };
  for (const [who, u] of Object.entries(USER) as [Who | 'lee', typeof USER.mia][]) {
    await db.insert(users).values(await activeUser({ id: u.id, email: `${who}@kindertech.test`, name: who, role: 'USER', teacherId: u.teacherId, ...extra[who] }));
  }
  await db.insert(pointsRewardItems).values({ id: 'r-coffee', icon: 'mug', label: 'Coffee treat', cost: 80, rmValue: '12.00', createdAt: STAMP, updatedAt: STAMP });
  server = await startLiveServer();
  for (const who of ['mia', 'lia', 'hope', 'dina', 'wendy', 'lead', 'boss'] as const) by[who] = await signIn(server.base, `${who}@kindertech.test`, PASSWORD);
}, 120_000);
beforeEach(async () => { await resetTables(notifications, rewardRedemptions, pointsTransactions); });
afterAll(async () => { await server?.close(); await pool.end(); });

type Status = 'redeemed' | 'pending' | 'delivered' | 'cancelled';
/** A redemption written straight to the table. */
const redemption = (id: string, teacherId: string, status: Status, over: Partial<typeof rewardRedemptions.$inferInsert> = {}) => ({
  id, teacherId, rewardId: 'r-coffee', label: 'Coffee treat', icon: 'mug', pointsSpent: 80, status,
  redemptionCode: `RDM-${id.toUpperCase()}`, redeemedDate: '2026-12-01', createdAt: at('2026-12-01T02:00:00'), updatedAt: STAMP, ...over,
});
const view = async (who: Caller, v: string, offset?: number) => {
  const r = await who.call('GET', `/api/redemptions?view=${v}${offset === undefined ? '' : `&offset=${offset}`}`);
  expect(r.status).toBe(200);
  return r.body as { rows: Record<string, unknown>[]; nextOffset: number | null };
};
const idsOf = (page: { rows: Record<string, unknown>[] }) => page.rows.map(r => r.id);

/** The open list's five, the delivered three and the cancelled two — with ties that only the later sort keys settle. */
async function seedViews() {
  await db.insert(rewardRedemptions).values([
    redemption('o-b', 't-rex', 'redeemed', { createdAt: at('2026-12-01T03:00:00') }),
    redemption('o-a', 't-member', 'redeemed', { createdAt: at('2026-12-01T03:00:00'), rmValue: '15.50' }),
    redemption('o-c', 't-lia', 'redeemed', { createdAt: at('2026-12-01T01:00:00') }),
    redemption('o-d', 't-lee', 'pending', { redeemedDate: '2026-11-20' }),
    redemption('o-own', 't-hope', 'redeemed', { redeemedDate: '2026-12-05' }),
    redemption('d-1', 't-member', 'delivered', { deliveredAt: at('2026-12-10T05:00:00'), deliveredByName: 'Hope HR', deliveredByUserId: 'u-hope' }),
    redemption('d-2', 't-member', 'delivered', { deliveredAt: at('2026-12-12T05:00:00'), deliveredByName: 'Hope HR', deliveredByUserId: 'u-hope' }),
    redemption('d-3', 't-lia', 'delivered', { deliveredAt: at('2026-12-12T05:00:00'), deliveredByName: 'Dina Director', deliveredByUserId: 'u-dina' }),
    redemption('c-1', 't-member', 'cancelled', { cancelledAt: at('2026-12-05T05:00:00'), cancelReason: 'Out of stock', cancelledByName: 'Hope HR', cancelledByUserId: 'u-hope' }),
    redemption('c-2', 't-member', 'cancelled', { cancelledAt: at('2026-12-08T05:00:00'), cancelReason: 'Café closed', cancelledByName: 'Hope HR', cancelledByUserId: 'u-hope' }),
  ]);
}

describe('HR’s redemptions list — what each view holds, and in what order (B11)', () => {
  it('lists everything not yet delivered on Open by default — redeemed and pending — oldest first, the earlier-written first on the same day, then by id', async () => {
    await seedViews();
    expect(idsOf(await view(by.hope, 'open'))).toEqual(['o-d', 'o-c', 'o-a', 'o-b', 'o-own']);
    const plain = await by.hope.call('GET', '/api/redemptions');
    expect(plain.body).toEqual(await view(by.hope, 'open'));
  });

  it('lists Delivered newest delivery first and Cancelled newest cancellation first — on a tie, the later-written, then the higher id', async () => {
    await seedViews();
    expect(idsOf(await view(by.hope, 'delivered'))).toEqual(['d-3', 'd-2', 'd-1']);
    expect(idsOf(await view(by.hope, 'cancelled'))).toEqual(['c-2', 'c-1']);
  });

  it('refuses a view that doesn’t exist, or an offset that isn’t a whole number of 0 or more', async () => {
    for (const q of ['view=all', 'view=OPEN', 'view=delivered&offset=-1', 'view=delivered&offset=abc', 'view=delivered&offset=1.5']) {
      const r = await by.hope.call('GET', `/api/redemptions?${q}`);
      expect(r.status, q).toBe(400);
      expect(r.body.message, q).toBe('Validation error');
    }
  });
});

describe('HR’s redemptions list — 50 at a time for Delivered and Cancelled (B11)', () => {
  const delivered = (n: number) => Array.from({ length: n }, (_, i) => redemption(`d-${String(i).padStart(3, '0')}`, 't-member', 'delivered', {
    // All delivered and written in the same instant: only the id keeps the order.
    deliveredAt: at('2026-12-10T05:00:00'),
  }));
  const allPages = async (v: string) => {
    const pages: { rows: Record<string, unknown>[]; nextOffset: number | null }[] = [];
    let offset: number | null = 0;
    while (offset !== null) { const p = await view(by.hope, v, offset); pages.push(p); offset = p.nextOffset; }
    return pages;
  };

  it('gives exactly 50 and the next offset, ends with no next offset when the last page is full, and never repeats or skips a row', async () => {
    await db.insert(rewardRedemptions).values(delivered(100));
    const pages = await allPages('delivered');
    expect(pages.map(p => [p.rows.length, p.nextOffset])).toEqual([[50, 50], [50, null]]);
    const ids = pages.flatMap(idsOf);
    expect(ids).toEqual(Array.from({ length: 100 }, (_, i) => `d-${String(99 - i).padStart(3, '0')}`));
  });

  it('carries one more row onto a third page, and an offset past the end gives an empty page', async () => {
    await db.insert(rewardRedemptions).values(delivered(101));
    expect((await allPages('delivered')).map(p => [p.rows.length, p.nextOffset])).toEqual([[50, 50], [50, 100], [1, null]]);
    expect(await view(by.hope, 'delivered', 500)).toEqual({ rows: [], nextOffset: null });
  });

  it('pages Cancelled the same way', async () => {
    await db.insert(rewardRedemptions).values(Array.from({ length: 51 }, (_, i) => redemption(`c-${String(i).padStart(3, '0')}`, 't-member', 'cancelled', {
      cancelledAt: at('2026-12-10T05:00:00'), cancelReason: 'Out of stock',
    })));
    expect((await allPages('cancelled')).map(p => [p.rows.length, p.nextOffset])).toEqual([[50, 50], [1, null]]);
  });

  it('shows all of Open on one page, however many there are', async () => {
    await db.insert(rewardRedemptions).values(Array.from({ length: 60 }, (_, i) => redemption(`o-${String(i).padStart(3, '0')}`, 't-member', 'redeemed')));
    const open = await view(by.hope, 'open');
    expect([open.rows.length, open.nextOffset]).toEqual([60, null]);
  });
});

const row0Switches = (r: Record<string, unknown>) => ({
  needsUseApproval: r.needsUseApproval, readyAtOnce: r.readyAtOnce, needsReceipt: r.needsReceipt, receiptState: r.receiptState, receipt: r.receipt,
});

describe('HR’s redemptions list — what each row says (B11)', () => {
  it('sends each row’s reward, person, RM value, its three switches and receipt, Last Working Day, whether they have left and whether it’s the reader’s own — never whose account delivered or cancelled it', async () => {
    await seedViews();
    const open = (await view(by.hope, 'open')).rows;
    expect(Object.keys(open[0]).sort()).toEqual([
      'cancelReason', 'cancelledAt', 'cancelledByName', 'createdAt', 'deliveredAt', 'deliveredByName', 'expired', 'expiresOn', 'hasLeft', 'icon', 'id',
      'instructions', 'isOwn', 'label', 'lastWorkingDay', 'needsReceipt', 'needsUseApproval', 'pointsSpent', 'readyAtOnce', 'receipt', 'receiptState',
      'redeemedDate', 'redemptionCode', 'rewardId', 'rmValue', 'status', 'teacherId',
      'teacherName', 'useDeclineReason', 'useNote', 'useOn', 'useRequestedAt', 'usedAt', 'usedByName', 'voucherCode',
    ]);
    // A redemption made before the switches (ADR 0073) keeps the 1.268.0 path: HR's OK on, no receipt — so no receipt state.
    expect(row0Switches(open[0])).toEqual({ needsUseApproval: true, readyAtOnce: false, needsReceipt: false, receiptState: null, receipt: null });
    const row = (id: string) => open.find(r => r.id === id);
    expect(row('o-a')).toMatchObject({ teacherName: 'Mia Member', rmValue: '15.50', lastWorkingDay: null, hasLeft: false, isOwn: false });
    // No RM value saved: null, for the screen to show "—".
    expect(row('o-b')).toMatchObject({ teacherName: 'Rex Removed', rmValue: null, lastWorkingDay: null, hasLeft: true });
    expect(row('o-c')).toMatchObject({ teacherName: 'Lia Leaving', lastWorkingDay: '2099-12-31', hasLeft: false });
    expect(row('o-d')).toMatchObject({ teacherName: 'Lee Left', lastWorkingDay: '2026-11-30', hasLeft: true, status: 'pending' });
    expect(row('o-own')).toMatchObject({ isOwn: true });
    for (const v of ['open', 'delivered', 'cancelled', 'use', 'pay']) {
      const text = JSON.stringify(await view(by.hope, v));
      expect(text, v).not.toContain('ByUserId');
      expect(text, v).not.toContain('u-hope');
      expect(text, v).not.toContain('u-dina');
    }
    expect((await view(by.hope, 'delivered')).rows.find(r => r.id === 'd-3')).toMatchObject({ deliveredByName: 'Dina Director' });
    expect((await view(by.hope, 'cancelled')).rows.find(r => r.id === 'c-2')).toMatchObject({ cancelReason: 'Café closed', cancelledByName: 'Hope HR' });
  });

  it('sends no instructions on a cancelled reward — even one cancelled before cancelling cleared them — while a delivered or waiting one keeps HR’s (AC-PTS-69)', async () => {
    await db.insert(rewardRedemptions).values([
      // Cancelled before 18 Dec 2026, when cancelling still left the instructions in place.
      redemption('c-old', 't-member', 'cancelled', {
        instructions: 'Collect it from the office.', cancelledAt: at('2026-12-05T05:00:00'), cancelReason: 'Out of stock', cancelledByName: 'Hope HR',
      }),
      redemption('d-1', 't-member', 'delivered', { voucherCode: 'KC-1', instructions: 'Show it at the counter.', deliveredAt: at('2026-12-10T05:00:00') }),
      redemption('o-1', 't-member', 'pending', { instructions: 'Ready next Monday.' }),
    ]);
    for (const who of ['hope', 'boss'] as const) {
      const cancelled = (await view(by[who], 'cancelled')).rows;
      expect(cancelled.map(r => [r.id, r.instructions, r.voucherCode]), who).toEqual([['c-old', null, null]]);
      expect(cancelled[0], who).toMatchObject({ cancelReason: 'Out of stock' });
      expect((await view(by[who], 'delivered')).rows.map(r => [r.id, r.instructions, r.voucherCode]), who).toEqual([['d-1', 'Show it at the counter.', 'KC-1']]);
      expect((await view(by[who], 'open')).rows.map(r => [r.id, r.instructions]), who).toEqual([['o-1', 'Ready next Monday.']]);
    }
  });

  it('marks nothing as the reader’s own for an admin with no staff record, and only their own for someone on the staff list', async () => {
    await seedViews();
    expect((await view(by.boss, 'open')).rows.filter(r => r.isOwn)).toEqual([]);
    expect((await view(by.dina, 'open')).rows.filter(r => r.isOwn)).toEqual([]);
    expect((await view(by.hope, 'open')).rows.filter(r => r.isOwn).map(r => r.id)).toEqual(['o-own']);
  });
});

describe('HR’s “To deliver” card (B11)', () => {
  it('counts what is still to deliver, gives the oldest one’s day, and counts those for anyone with a Last Working Day saved — leaving or already left', async () => {
    await seedViews();
    const r = await by.hope.call('GET', '/api/redemptions/summary');
    // Lia (leaving) and Lee (left) have a day saved; Rex's record was removed without one, so isn't counted as a leaver.
    expect(r).toEqual({ status: 200, body: { toDeliver: 5, oldestRedeemedDate: '2026-11-20', forLeavers: 2, askedToUse: 0, toPay: 0 } });
  });

  it('reads 0, no oldest day and 0 when nothing is left to deliver — delivered and cancelled rewards don’t count', async () => {
    await db.insert(rewardRedemptions).values([
      redemption('d-1', 't-lee', 'delivered', { deliveredAt: at('2026-12-10T05:00:00') }),
      redemption('c-1', 't-lia', 'cancelled', { cancelledAt: at('2026-12-10T05:00:00'), cancelReason: 'x' }),
    ]);
    expect((await by.hope.call('GET', '/api/redemptions/summary')).body).toEqual({ toDeliver: 0, oldestRedeemedDate: null, forLeavers: 0, askedToUse: 0, toPay: 0 });
  });

  it('answers “summary” as the card, never as a redemption’s id — and refuses it to anyone but whole-school HR', async () => {
    expect((await by.boss.call('GET', '/api/redemptions/summary')).body).toEqual({ toDeliver: 0, oldestRedeemedDate: null, forLeavers: 0, askedToUse: 0, toPay: 0 });
    for (const who of ['mia', 'lead'] as const) {
      expect(await by[who].call('GET', '/api/redemptions/summary'), who).toEqual({ status: 403, body: { message: 'That’s for whole-school HR.' } });
    }
  });
});

describe('The “Reward redeemed” notification (B11; BR-PTS-24, 37)', () => {
  const told = async (userId: string) => (await db.select().from(notifications).where(eq(notifications.userId, userId)))
    .filter(n => n.kind === 'REWARD_REDEEMED').map(n => ({ title: n.title, body: n.body, link: n.link }));
  const earn = (teacherId: string) => db.insert(pointsTransactions).values({
    id: `g-${teacherId}`, teacherId, kind: 'earned', label: 'Great term', delta: 500, balanceAfter: 500, date: '2026-12-01', createdAt: STAMP,
  });
  const redeemAs = async (who: Who, teacherId: string) => {
    const r = await by[who].call('POST', `/api/teachers/${teacherId}/rewards/redeem`, { rewardId: 'r-coffee', cost: 80 });
    expect(r.status).toBe(201);
    return r.body.id as string;
  };

  it('tells whole-school HR and admins which reward, by whom and how many points, “to deliver”, opening HR’s rewards list at it — never the person who redeemed it, nor a Team Lead', async () => {
    await earn('t-member');
    const id = await redeemAs('mia', 't-member');
    const note = [{ title: 'Reward redeemed: Coffee treat — Mia Member', body: '80 happiness points spent · to deliver', link: `/hr/rewards?r=${id}` }];
    for (const who of ['hope', 'dina', 'wendy', 'boss'] as const) expect(await told(USER[who].id), who).toEqual(note);
    for (const who of ['mia', 'lead', 'lia'] as const) expect(await told(USER[who].id), who).toEqual([]);
  });

  it('never tells whole-school HR about a reward they redeemed themselves — the rest of HR is told', async () => {
    await earn('t-hope');
    await redeemAs('hope', 't-hope');
    expect(await told(USER.hope.id)).toEqual([]);
    expect(await told(USER.dina.id)).toEqual([expect.objectContaining({ title: 'Reward redeemed: Coffee treat — Hope HR' })]);
  });

  it('tells HR the Last Working Day of someone leaving — “Last day 31 Dec” — so it is delivered in time', async () => {
    await earn('t-lia');
    const id = await redeemAs('lia', 't-lia');
    expect(await told(USER.hope.id)).toEqual([{ title: 'Reward redeemed: Coffee treat — Lia Leaving', body: '80 happiness points spent · Last day 31 Dec', link: `/hr/rewards?r=${id}` }]);
  });

  it('tells HR the day someone left — “Left 30 Nov” — when a reward is redeemed for a record whose Last Working Day has passed', async () => {
    // A leaver can't sign in, so the redeem is called directly, as for a session that outlived their last day.
    await earn('t-lee');
    const r = res();
    await redeemReward(reqWith({ params: { teacherId: 't-lee' }, body: { rewardId: 'r-coffee', cost: 80 }, user: { id: USER.lee.id, email: 'lee@kindertech.test', role: 'USER', teacherId: 't-lee' } }), r);
    expect(r.statusCode).toBe(201);
    expect(await told(USER.hope.id)).toEqual([{ title: 'Reward redeemed: Coffee treat — Lee Left', body: '80 happiness points spent · Left 30 Nov', link: `/hr/rewards?r=${r.body.id}` }]);
  });

  it('answers the redeem with the reward as it was written — the owner’s view, with no RM value and no account ids', async () => {
    await earn('t-member');
    const r = await by.mia.call('POST', '/api/teachers/t-member/rewards/redeem', { rewardId: 'r-coffee', cost: 80 });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ teacherId: 't-member', rewardId: 'r-coffee', label: 'Coffee treat', pointsSpent: 80, status: 'redeemed', voucherCode: null });
    expect(r.body).not.toHaveProperty('rmValue');
    expect(JSON.stringify(r.body)).not.toContain('ByUserId');
    const [saved] = await db.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, r.body.id));
    expect(saved).toMatchObject({ redemptionCode: r.body.redemptionCode, redeemedDate: r.body.redeemedDate, rmValue: '12.00' });
  });
});
