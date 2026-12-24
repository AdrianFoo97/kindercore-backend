import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  notificationMutes, notifications, pointsRewardItems, pointsTransactionChanges, pointsTransactions, rewardRedemptions, teachers, users,
} from '../../db/schema.js';
import { todayISO } from '../../services/pointsLedger.service.js';
import { addDays } from '../../services/schoolEvents.logic.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Using a received reward, and its expiry (points-rewards.md, 1.268.0), over real HTTP through the real login. A delivered
// reward is asked to use by its owner — with a day and a note, both optional — and they may take the ask back while it
// waits; whole-school HR approves it (used, final) or declines it with a reason (back to delivered, the reason kept).
// A reward may say "use within N days" (1–3,650): the last day is the Malaysian delivered day + N, copied onto it at
// delivery. An expired one can't be asked; a day after its last day is refused; one asked in time stays approvable.
// Nobody answers their own ask, admins included. No points move at any step.
//
//   Mia Member (t-member) reports to Lou Lead (t-lead, built-in Team Lead). Hope HR (t-hope, built-in HR Manager) and
//   Dina Director (t-dina, built-in HR Director) are whole-school HR; Ada Admin (t-ada) is an admin with a staff record.

const STAMP = new Date('2026-01-01T00:00:00Z');
const teacher = (id: string, name: string, reportsToTeacherId: string | null = null) =>
  ({ id, name, color: '#7c3aed', reportsToTeacherId, createdAt: STAMP, updatedAt: STAMP });
const OWNER_ONLY = { status: 403, body: { message: 'Only the person themselves can change this.' } };
const OWN_USE = 'You can’t approve or decline your own reward — someone else in HR does.';
const REASON = 'That day is the school concert — please pick another';

type Who = 'mia' | 'lead' | 'hope' | 'dina' | 'ada';
const USER: Record<Who, { id: string; teacherId: string; extra: Partial<typeof users.$inferInsert> }> = {
  mia: { id: 'u-mia', teacherId: 't-member', extra: {} },
  lead: { id: 'u-lead', teacherId: 't-lead', extra: { authRoleId: 'builtin:TEAM_LEAD' } },
  hope: { id: 'u-hope', teacherId: 't-hope', extra: { authRoleId: 'builtin:HR_MANAGER' } },
  dina: { id: 'u-dina', teacherId: 't-dina', extra: { authRoleId: 'builtin:HR_DIRECTOR' } },
  ada: { id: 'u-ada', teacherId: 't-ada', extra: { role: 'ADMIN' } },
};
let server: LiveServer;
const by = {} as Record<Who, Caller>;

beforeAll(async () => {
  await resetTables(
    notifications, notificationMutes, rewardRedemptions, pointsTransactionChanges, pointsTransactions, pointsRewardItems, users, teachers,
  );
  await db.insert(teachers).values([
    teacher('t-lead', 'Lou Lead'), teacher('t-member', 'Mia Member', 't-lead'), teacher('t-hope', 'Hope HR'),
    teacher('t-dina', 'Dina Director'), teacher('t-ada', 'Ada Admin'),
  ]);
  for (const [who, u] of Object.entries(USER) as [Who, typeof USER.mia][]) {
    await db.insert(users).values(await activeUser({ id: u.id, email: `${who}@kindertech.test`, name: { mia: 'Mia Member', lead: 'Lou Lead', hope: 'Hope HR', dina: 'Dina Director', ada: 'Ada Admin' }[who], role: 'USER', teacherId: u.teacherId, ...u.extra }));
  }
  server = await startLiveServer();
  for (const who of Object.keys(USER) as Who[]) by[who] = await signIn(server.base, `${who}@kindertech.test`, PASSWORD);
}, 120_000);

const TODAY = todayISO();
beforeEach(async () => {
  await resetTables(notifications, rewardRedemptions, pointsTransactions, pointsRewardItems);
  await db.insert(pointsRewardItems).values([
    { id: 'r-leave', icon: 'umbrella-beach', label: 'Half-day leave', cost: 300, rmValue: '0.00', useWithinDays: 7, createdAt: STAMP, updatedAt: STAMP },
    { id: 'r-coffee', icon: 'mug', label: 'Coffee treat', cost: 80, rmValue: '12.00', createdAt: STAMP, updatedAt: STAMP },
  ]);
  // Everyone's points, so a step that moved any would show.
  await db.insert(pointsTransactions).values((['t-member', 't-hope', 't-ada'] as const).map(teacherId => ({
    id: `start-${teacherId}`, teacherId, kind: 'earned' as const, label: 'Great term', delta: 500, balanceAfter: 500, date: '2026-01-02', createdAt: STAMP,
  })));
});
afterAll(async () => { await server?.close(); await pool.end(); });

type Status = 'redeemed' | 'pending' | 'delivered' | 'use_requested' | 'used';
/** A redemption written straight to the table (a delivered one with its last day, when given). */
async function seed(id: string, teacherId: string, status: Status, over: Partial<typeof rewardRedemptions.$inferInsert> = {}) {
  await db.insert(rewardRedemptions).values({
    id, teacherId, rewardId: 'r-leave', label: 'Half-day leave', icon: 'umbrella-beach', pointsSpent: 300, status,
    redemptionCode: `RDM-${id.toUpperCase()}`, redeemedDate: '2026-12-01', createdAt: STAMP, updatedAt: STAMP,
    ...(status === 'redeemed' || status === 'pending' ? {} : { deliveredAt: STAMP, deliveredByName: 'Dina Director', deliveredByUserId: 'u-dina' }),
    ...over,
  });
}
const saved = async (id: string) => (await db.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, id)))[0];
/** What a step could change about a redemption. */
const stateOf = async (id: string) => {
  const r = await saved(id);
  return { status: r.status, useOn: r.useOn, useNote: r.useNote, useDeclineReason: r.useDeclineReason, usedByName: r.usedByName };
};
const ledger = async () => (await db.select().from(pointsTransactions)).map(r => `${r.teacherId} ${r.kind} ${r.delta}`).sort();
const START_LEDGER = ['t-ada earned 500', 't-hope earned 500', 't-member earned 500'];
const told = async (userId: string) => (await db.select().from(notifications).where(eq(notifications.userId, userId)))
  .map(n => ({ kind: n.kind, title: n.title, body: n.body, link: n.link }));

const use = (who: Caller, id: string, body: object = {}, teacherId = 't-member') => who.call('POST', `/api/teachers/${teacherId}/rewards/${id}/use`, body);
const withdraw = (who: Caller, id: string, teacherId = 't-member') => who.call('POST', `/api/teachers/${teacherId}/rewards/${id}/withdraw-use`);
const approve = (who: Caller, id: string) => who.call('POST', `/api/redemptions/${id}/approve-use`);
const decline = (who: Caller, id: string, body: object = { reason: REASON }) => who.call('POST', `/api/redemptions/${id}/decline-use`, body);
const day = (n: number) => addDays(TODAY, n);
const DAY_TEXT = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

describe('Using a reward — who may ask, and who may answer', () => {
  it('lets only the person themselves ask to use their reward or take the ask back — their manager, HR and an admin are refused, and nothing changes', async () => {
    await seed('rd-ask', 't-member', 'delivered');
    await seed('rd-wait', 't-member', 'use_requested', { useOn: day(2), useNote: 'Friday afternoon', useRequestedAt: STAMP });
    for (const who of ['lead', 'hope', 'dina', 'ada'] as const) {
      expect(await use(by[who], 'rd-ask', { useOn: day(1) }), `${who} use`).toEqual(OWNER_ONLY);
      expect(await withdraw(by[who], 'rd-wait'), `${who} withdraw`).toEqual(OWNER_ONLY);
    }
    expect(await stateOf('rd-ask')).toEqual({ status: 'delivered', useOn: null, useNote: null, useDeclineReason: null, usedByName: null });
    expect(await stateOf('rd-wait')).toEqual({ status: 'use_requested', useOn: day(2), useNote: 'Friday afternoon', useDeclineReason: null, usedByName: null });
    // …while the person themselves may.
    expect((await use(by.mia, 'rd-ask')).status).toBe(200);
    expect((await withdraw(by.mia, 'rd-wait')).status).toBe(200);
  });

  it('answers someone else’s reward on your own address as a missing one, so an id can’t be probed', async () => {
    await seed('rd-hope', 't-hope', 'delivered');
    await seed('rd-hope-wait', 't-hope', 'use_requested', { useRequestedAt: STAMP });
    expect(await use(by.mia, 'rd-hope')).toEqual({ status: 404, body: { message: 'Redemption not found' } });
    expect(await withdraw(by.mia, 'rd-hope-wait')).toEqual({ status: 404, body: { message: 'Redemption not found' } });
    expect((await stateOf('rd-hope')).status).toBe('delivered');
    expect((await stateOf('rd-hope-wait')).status).toBe('use_requested');
  });

  it('lets only whole-school HR and admins answer an ask — the person and their manager are refused, and nothing changes', async () => {
    await seed('rd-wait', 't-member', 'use_requested', { useRequestedAt: STAMP });
    for (const who of ['mia', 'lead'] as const) {
      expect((await approve(by[who], 'rd-wait')).status, `${who} approve`).toBe(403);
      expect((await decline(by[who], 'rd-wait')).status, `${who} decline`).toBe(403);
    }
    expect((await stateOf('rd-wait')).status).toBe('use_requested');
  });

  it('never lets anyone approve or decline their own ask — HR and an admin included — and nothing changes; someone else in HR can', async () => {
    await seed('rd-hope', 't-hope', 'use_requested', { useOn: day(3), useRequestedAt: STAMP });
    await seed('rd-ada', 't-ada', 'use_requested', { useRequestedAt: STAMP });
    const before = { hope: await stateOf('rd-hope'), ada: await stateOf('rd-ada') };
    expect(await approve(by.hope, 'rd-hope')).toEqual({ status: 403, body: { message: OWN_USE } });
    expect(await decline(by.hope, 'rd-hope')).toEqual({ status: 403, body: { message: OWN_USE } });
    expect(await approve(by.ada, 'rd-ada')).toEqual({ status: 403, body: { message: OWN_USE } });
    expect(await decline(by.ada, 'rd-ada')).toEqual({ status: 403, body: { message: OWN_USE } });
    expect({ hope: await stateOf('rd-hope'), ada: await stateOf('rd-ada') }).toEqual(before);
    expect(await told('u-hope')).toEqual([]);
    // Someone else answers them.
    expect((await approve(by.dina, 'rd-hope')).status).toBe(200);
    expect((await decline(by.hope, 'rd-ada')).status).toBe(200);
    expect([(await saved('rd-hope')).status, (await saved('rd-ada')).status]).toEqual(['used', 'delivered']);
  });
});

describe('Using a reward — asking, taking it back, approved, declined', () => {
  it('copies the last day onto a reward when it’s delivered — the Malaysian day plus the reward’s days — and none for a reward without a limit; a later change to the reward never moves it', async () => {
    await seed('rd-leave', 't-member', 'pending');
    await seed('rd-coffee', 't-member', 'pending', { rewardId: 'r-coffee', label: 'Coffee treat', icon: 'mug' });
    for (const id of ['rd-leave', 'rd-coffee']) expect((await by.hope.call('PATCH', `/api/redemptions/${id}`, { status: 'delivered' })).status).toBe(200);
    expect((await saved('rd-leave')).expiresOn).toBe(day(7));
    expect((await saved('rd-coffee')).expiresOn).toBeNull();
    expect((await by.hope.call('PATCH', '/api/points/rewards/r-leave', { useWithinDays: 30 })).status).toBe(200);
    expect((await saved('rd-leave')).expiresOn).toBe(day(7));
    // The person sees the last day, and that it hasn't expired.
    const mine = await by.mia.call('GET', '/api/redemptions/rd-leave');
    expect([mine.body.expiresOn, mine.body.expired]).toEqual([day(7), false]);
  });

  it('asks to use it by a day with a note: it waits for HR, HR is told, it shows on HR’s “Asked to use” list and card and stays on Delivered — and no points move', async () => {
    await seed('rd-ask', 't-member', 'delivered', { expiresOn: day(7) });
    const r = await use(by.mia, 'rd-ask', { useOn: day(3), note: '  Friday afternoon, please  ' });
    expect(r.status).toBe(200);
    expect([r.body.status, r.body.useOn, r.body.useNote, r.body.expired]).toEqual(['use_requested', day(3), 'Friday afternoon, please', false]);
    expect(await stateOf('rd-ask')).toEqual({ status: 'use_requested', useOn: day(3), useNote: 'Friday afternoon, please', useDeclineReason: null, usedByName: null });
    const [toHope] = await told('u-hope');
    expect(toHope.title).toBe('Asked to use: Half-day leave — Mia Member');
    expect(toHope.body).toMatch(/^For /);
    expect(toHope.link).toContain('view=use');
    expect(await told('u-mia')).toEqual([]); // not themselves
    expect((await by.hope.call('GET', '/api/redemptions?view=use')).body.rows.map((x: { id: string }) => x.id)).toEqual(['rd-ask']);
    expect((await by.hope.call('GET', '/api/redemptions?view=delivered')).body.rows.map((x: { id: string }) => x.id)).toEqual(['rd-ask']);
    expect((await by.hope.call('GET', '/api/redemptions/summary')).body.askedToUse).toBe(1);
    // Asked once is enough.
    expect(await use(by.mia, 'rd-ask')).toEqual({ status: 409, body: { message: 'You’ve already asked to use this reward.' } });
    expect(await ledger()).toEqual(START_LEDGER);
  });

  it('asks with no day and no note, and takes it back while it waits — it’s theirs to use again, and taking it back twice says it isn’t waiting', async () => {
    await seed('rd-ask', 't-member', 'delivered');
    expect((await use(by.mia, 'rd-ask')).status).toBe(200);
    expect(await stateOf('rd-ask')).toEqual({ status: 'use_requested', useOn: null, useNote: null, useDeclineReason: null, usedByName: null });
    const back = await withdraw(by.mia, 'rd-ask');
    expect([back.status, back.body.status, back.body.useOn, back.body.useNote]).toEqual([200, 'delivered', null, null]);
    expect(await withdraw(by.mia, 'rd-ask')).toEqual({ status: 409, body: { message: 'This reward isn’t waiting for approval to use any more.' } });
    expect((await by.hope.call('GET', '/api/redemptions/summary')).body.askedToUse).toBe(0);
    expect((await use(by.mia, 'rd-ask')).status).toBe(200); // and can ask again
  });

  it('approved: it’s used — final — kept with who approved it by name, the person is told, and asking, declining or approving again is refused', async () => {
    await seed('rd-ask', 't-member', 'delivered');
    expect((await use(by.mia, 'rd-ask', { useOn: day(1) })).status).toBe(200);
    const r = await approve(by.hope, 'rd-ask');
    expect([r.status, r.body.status, r.body.usedByName]).toEqual([200, 'used', 'Hope HR']);
    expect(JSON.stringify(r.body)).not.toContain('u-hope'); // whose account, never
    expect((await saved('rd-ask')).usedAt).not.toBeNull();
    expect((await told('u-mia')).map(n => [n.title, n.body])).toEqual([['Your Half-day leave use was approved', null]]);
    // The person's own view never says who approved it.
    const mine = await by.mia.call('GET', '/api/redemptions/rd-ask');
    expect([mine.body.status, 'usedByName' in mine.body, 'usedByUserId' in mine.body]).toEqual(['used', false, false]);
    expect((await approve(by.dina, 'rd-ask')).body.message).toBe('This reward was already used.');
    expect((await decline(by.dina, 'rd-ask')).body.message).toBe('This reward was already used.');
    expect(await use(by.mia, 'rd-ask')).toEqual({ status: 409, body: { message: 'This reward was already used.' } });
    expect(await ledger()).toEqual(START_LEDGER);
  });

  it('declined: it needs a reason, goes back to delivered with the reason kept, the person is told why, and they may ask again', async () => {
    await seed('rd-ask', 't-member', 'delivered');
    expect((await use(by.mia, 'rd-ask', { useOn: day(2), note: 'Concert day off' })).status).toBe(200);
    for (const body of [{}, { reason: '   ' }]) {
      expect((await decline(by.hope, 'rd-ask', body)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await saved('rd-ask')).status).toBe('use_requested');
    const r = await decline(by.hope, 'rd-ask');
    expect([r.status, r.body.status]).toEqual([200, 'delivered']);
    expect(await stateOf('rd-ask')).toEqual({ status: 'delivered', useOn: null, useNote: null, useDeclineReason: REASON, usedByName: null });
    expect((await told('u-mia')).map(n => [n.title, n.body])).toEqual([['Your Half-day leave use was declined', REASON]]);
    // Declining one no longer waiting says so.
    expect((await decline(by.hope, 'rd-ask')).body.message).toBe('This reward isn’t waiting for approval to use any more.');
    // Asking again clears the old reason.
    expect((await use(by.mia, 'rd-ask', { useOn: day(4) })).status).toBe(200);
    expect(await stateOf('rd-ask')).toEqual({ status: 'use_requested', useOn: day(4), useNote: null, useDeclineReason: null, usedByName: null });
    expect(await ledger()).toEqual(START_LEDGER);
  });

  it('refuses asking for one not delivered yet, a day already past, a day after its last day, a day that isn’t real, or a note over 500 characters — each with its own words', async () => {
    await seed('rd-pending', 't-member', 'pending');
    await seed('rd-ask', 't-member', 'delivered', { expiresOn: day(5) });
    expect(await use(by.mia, 'rd-pending')).toEqual({ status: 409, body: { message: 'This reward hasn’t been delivered yet.' } });
    expect((await use(by.mia, 'rd-ask', { useOn: day(-1) })).body.message).toBe('Choose today or a later day.');
    const late = await use(by.mia, 'rd-ask', { useOn: day(6) });
    expect([late.status, late.body.message]).toEqual([400, `Choose a day by ${DAY_TEXT(day(5))}, when this reward expires.`]);
    expect((await use(by.mia, 'rd-ask', { useOn: '2027-02-30' })).body.message).toBe('Give a real day.');
    expect((await use(by.mia, 'rd-ask', { useOn: '30/12/2026' })).body.message).toBe('Give the day as YYYY-MM-DD.');
    expect((await use(by.mia, 'rd-ask', { note: 'x'.repeat(501) })).body.message).toBe('Keep the note to 500 characters.');
    expect((await saved('rd-ask')).status).toBe('delivered');
    // Its last day itself is fine.
    expect((await use(by.mia, 'rd-ask', { useOn: day(5) })).status).toBe(200);
  });
});

describe('Using a reward — once it expires', () => {
  it('refuses asking to use an expired reward, with the day it expired, and marks it expired for the person and for HR', async () => {
    await seed('rd-old', 't-member', 'delivered', { expiresOn: day(-1) });
    const r = await use(by.mia, 'rd-old');
    expect(r).toEqual({ status: 409, body: { message: `This reward expired on ${DAY_TEXT(day(-1))}.` } });
    expect((await saved('rd-old')).status).toBe('delivered');
    expect((await by.mia.call('GET', '/api/redemptions/rd-old')).body.expired).toBe(true);
    const [row] = (await by.hope.call('GET', '/api/redemptions?view=delivered')).body.rows;
    expect([row.id, row.expired]).toEqual(['rd-old', true]);
  });

  it('keeps one asked in time approvable after its last day passes — it isn’t counted as expired', async () => {
    await seed('rd-asked', 't-member', 'use_requested', { expiresOn: day(-2), useOn: day(-3), useRequestedAt: STAMP });
    expect((await by.mia.call('GET', '/api/redemptions/rd-asked')).body.expired).toBe(false);
    const r = await approve(by.hope, 'rd-asked');
    expect([r.status, r.body.status]).toEqual([200, 'used']);
  });

  it('gives 7 more days from the day HR declines an ask that came in time but is answered after its last day — so the person can ask again; taking an ask back after its last day gives none', async () => {
    await seed('rd-late', 't-member', 'use_requested', { expiresOn: day(-2), useRequestedAt: STAMP });
    const r = await decline(by.hope, 'rd-late');
    expect(r.status).toBe(200);
    expect((await saved('rd-late')).expiresOn).toBe(day(7));
    expect((await by.mia.call('GET', '/api/redemptions/rd-late')).body.expired).toBe(false);
    expect((await use(by.mia, 'rd-late', { useOn: day(7) })).status).toBe(200);
    // Declined in time: its last day stays.
    await seed('rd-on-time', 't-member', 'use_requested', { expiresOn: day(3), useRequestedAt: STAMP });
    expect((await decline(by.hope, 'rd-on-time')).status).toBe(200);
    expect((await saved('rd-on-time')).expiresOn).toBe(day(3));
    // Withdrawn after its last day: no grace, it's expired.
    await seed('rd-withdrawn', 't-member', 'use_requested', { expiresOn: day(-2), useRequestedAt: STAMP });
    expect((await withdraw(by.mia, 'rd-withdrawn')).status).toBe(200);
    expect((await saved('rd-withdrawn')).expiresOn).toBe(day(-2));
    expect(await use(by.mia, 'rd-withdrawn')).toEqual({ status: 409, body: { message: `This reward expired on ${DAY_TEXT(day(-2))}.` } });
  });

  it('accepts a reward’s “use within” of 1 to 3,650 days or none, and refuses 0, 3,651 and a part day with its words', async () => {
    for (const useWithinDays of [1, 3650, null]) {
      const r = await by.hope.call('PATCH', '/api/points/rewards/r-leave', { useWithinDays });
      expect([r.status, r.body.useWithinDays], String(useWithinDays)).toEqual([200, useWithinDays]);
    }
    for (const useWithinDays of [0, 3651]) {
      const r = await by.hope.call('PATCH', '/api/points/rewards/r-leave', { useWithinDays });
      expect(r.status, String(useWithinDays)).toBe(400);
      expect(r.body.errors.map((e: { message: string }) => e.message)).toEqual(['Use within is 1 to 3,650 days.']);
    }
    expect((await by.hope.call('PATCH', '/api/points/rewards/r-leave', { useWithinDays: 2.5 })).status).toBe(400);
    expect((await db.select().from(pointsRewardItems).where(eq(pointsRewardItems.id, 'r-leave')))[0].useWithinDays).toBeNull();
  });
});
