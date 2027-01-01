import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  notificationMutes, notifications, pointsRewardItems, pointsTransactions, rewardPayments, rewardReceiptFiles, rewardReceipts, rewardRedemptions,
  sensitiveAccessLogs, teachers, users,
} from '../../db/schema.js';
import { resetAccessDedupe } from '../../services/accessLog.service.js';
import { todayISO } from '../../services/pointsLedger.service.js';
import { addDays } from '../../services/schoolEvents.logic.js';
import { REWARD_RECEIPTS_DIR } from '../../services/rewardReceipts.service.js';
import { APP_REQUEST_HEADER, APP_REQUEST_VALUE } from '../../services/session.service.js';
import { resetTables } from './testDb.js';
import { jsonWithoutMoments } from './jsonWithoutMoments.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Rewards that need a receipt, ready-at-once rewards and switching "Needs HR's OK to use" off (points-rewards.md §6.22 to
// 6.24; ADR 0073), over real HTTP through the real login, on the real test database and the test run's own upload folder.
// A receipt reward (an RM 15 treat) is used by sending a receipt: what was spent, the date on it and 1 to 3 photos or
// PDFs. Whole-school HR approves it — fixing what it pays, what was spent up to the RM value copied at redeem — then marks
// it paid (outside payroll) or, by mistake, not paid. Nobody answers or pays their own. A receipt opens only for its
// owner, whole-school HR and admins; staff are never sent an RM value but a receipt reward's own "Up to", nor the
// payment reference.
//
//   Mia Member (t-member) reports to Lou Lead (t-lead, built-in Team Lead); Cara Colleague (t-cara) works beside her.
//   Hope HR (t-hope, HR Manager) and Dina Director (t-dina, HR Director) are whole-school HR; Ada Admin (t-ada) is an admin.

const STAMP = new Date('2026-01-01T00:00:00Z');
const teacher = (id: string, name: string, reportsToTeacherId: string | null = null) =>
  ({ id, name, color: '#7c3aed', reportsToTeacherId, createdAt: STAMP, updatedAt: STAMP });
const OWN_USE = 'You can’t approve or decline your own reward — someone else in HR does.';
const OWN_PAY = 'You can’t mark your own reward paid or not paid — someone else in HR does.';
/** A real 1×1 PNG. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const PHOTO = { data: PNG, type: 'image/png', name: 'kopitiam-receipt.png' };
type Upload = { data: Buffer; type: string; name: string };

type Who = 'mia' | 'cara' | 'lead' | 'hope' | 'dina' | 'ada';
const USER: Record<Who, { id: string; teacherId: string; name: string; extra: Partial<typeof users.$inferInsert> }> = {
  mia: { id: 'u-mia', teacherId: 't-member', name: 'Mia Member', extra: {} },
  cara: { id: 'u-cara', teacherId: 't-cara', name: 'Cara Colleague', extra: {} },
  lead: { id: 'u-lead', teacherId: 't-lead', name: 'Lou Lead', extra: { authRoleId: 'builtin:TEAM_LEAD' } },
  hope: { id: 'u-hope', teacherId: 't-hope', name: 'Hope HR', extra: { authRoleId: 'builtin:HR_MANAGER' } },
  dina: { id: 'u-dina', teacherId: 't-dina', name: 'Dina Director', extra: { authRoleId: 'builtin:HR_DIRECTOR' } },
  ada: { id: 'u-ada', teacherId: 't-ada', name: 'Ada Admin', extra: { role: 'ADMIN' } },
};
let server: LiveServer;
const by = {} as Record<Who, Caller>;

const TODAY = todayISO();
const day = (n: number) => addDays(TODAY, n);
/** Midday in Malaysia on the day `n` days from today, as a stored moment. */
const middayOn = (n: number) => new Date(`${day(n)}T04:00:00Z`);
const DAY_TEXT = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

const clearReceiptFolder = () => {
  if (!fs.existsSync(REWARD_RECEIPTS_DIR)) return;
  for (const name of fs.readdirSync(REWARD_RECEIPTS_DIR)) fs.rmSync(path.join(REWARD_RECEIPTS_DIR, name), { force: true });
};
const filesOnDisk = () => (fs.existsSync(REWARD_RECEIPTS_DIR) ? fs.readdirSync(REWARD_RECEIPTS_DIR).sort() : []);

beforeAll(async () => {
  await resetTables(
    notifications, notificationMutes, rewardPayments, rewardReceiptFiles, rewardReceipts, rewardRedemptions, pointsTransactions, pointsRewardItems,
    sensitiveAccessLogs, users, teachers,
  );
  await db.insert(teachers).values([
    teacher('t-lead', 'Lou Lead'), teacher('t-member', 'Mia Member', 't-lead'), teacher('t-cara', 'Cara Colleague', 't-lead'),
    teacher('t-hope', 'Hope HR'), teacher('t-dina', 'Dina Director'), teacher('t-ada', 'Ada Admin'),
  ]);
  for (const [who, u] of Object.entries(USER) as [Who, typeof USER.mia][]) {
    await db.insert(users).values(await activeUser({ id: u.id, email: `${who}@kindertech.test`, name: u.name, role: 'USER', teacherId: u.teacherId, ...u.extra }));
  }
  server = await startLiveServer();
  for (const who of Object.keys(USER) as Who[]) by[who] = await signIn(server.base, `${who}@kindertech.test`, PASSWORD);
}, 120_000);

beforeEach(async () => {
  await resetTables(notifications, rewardPayments, rewardReceiptFiles, rewardReceipts, rewardRedemptions, pointsTransactions, pointsRewardItems, sensitiveAccessLogs);
  clearReceiptFolder();
  const item = (over: Partial<typeof pointsRewardItems.$inferInsert>) =>
    ({ icon: 'mug', cost: 100, createdAt: STAMP, updatedAt: STAMP, ...over }) as typeof pointsRewardItems.$inferInsert;
  await db.insert(pointsRewardItems).values([
    // The RM 15 treat: paid back against a receipt.
    item({ id: 'r-treat', label: 'RM 15 treat', rmValue: '15.00', useWithinDays: 30, needsUseApproval: true, needsReceipt: true }),
    // Half-day leave, as in 1.268.0: delivered, then Use, then HR's OK.
    item({ id: 'r-leave', label: 'Half-day leave', icon: 'umbrella-beach', cost: 300, rmValue: '12.00', useWithinDays: 7 }),
    // Ready to use at once, with HR's OK.
    item({ id: 'r-ready', label: 'Early finish', icon: 'clock', cost: 200, rmValue: '0.00', useWithinDays: 30, readyAtOnce: true }),
  ]);
  await db.insert(pointsTransactions).values((['t-member', 't-hope', 't-ada'] as const).map(teacherId => ({
    id: `start-${teacherId}`, teacherId, kind: 'earned' as const, label: 'Great term', delta: 1000, balanceAfter: 1000, date: '2026-01-02', createdAt: STAMP,
  })));
});
afterAll(async () => { clearReceiptFolder(); await server?.close(); await pool.end(); });

type Status = 'redeemed' | 'pending' | 'delivered' | 'use_requested' | 'used' | 'cancelled';
/** A redemption of the RM 15 treat (unless told otherwise), Received 5 days ago, written straight to the table. */
async function seed(id: string, teacherId: string, status: Status, over: Partial<typeof rewardRedemptions.$inferInsert> = {}) {
  const delivered = status !== 'redeemed' && status !== 'pending';
  await db.insert(rewardRedemptions).values({
    id, teacherId, rewardId: 'r-treat', label: 'RM 15 treat', icon: 'mug', pointsSpent: 100, rmValue: '15.00', status,
    redemptionCode: `RDM-${id.toUpperCase()}`, redeemedDate: day(-6), createdAt: STAMP, updatedAt: STAMP,
    needsUseApproval: true, readyAtOnce: false, needsReceipt: true,
    ...(delivered ? { deliveredAt: middayOn(-5), deliveredByName: 'Dina Director', deliveredByUserId: 'u-dina', expiresOn: day(25) } : {}),
    ...(status === 'use_requested' ? { useRequestedAt: middayOn(-1) } : {}),
    ...(status === 'used' ? { usedAt: middayOn(-1), usedByName: 'Dina Director', usedByUserId: 'u-dina' } : {}),
    ...over,
  });
}
type ReceiptStatus = 'SUBMITTED' | 'APPROVED' | 'DECLINED';
/** A receipt for a redemption, RM 12.50 spent on the day before yesterday, with one photo on disk; its file id. */
async function receipt(id: string, redemptionId: string, teacherId: string, status: ReceiptStatus, over: Partial<typeof rewardReceipts.$inferInsert> = {}) {
  await db.insert(rewardReceipts).values({
    id, redemptionId, teacherId, status, spentSen: 1250, receiptDate: day(-2), submittedAt: middayOn(-1),
    ...(status === 'APPROVED' ? { payableSen: 1250, decidedAt: middayOn(-1), decidedByUserId: 'u-dina', decidedByName: 'Dina Director' } : {}),
    ...(status === 'DECLINED' ? { declineReason: 'The receipt is unreadable', decidedAt: middayOn(-1), decidedByUserId: 'u-dina', decidedByName: 'Dina Director' } : {}),
    ...over,
  });
  const fileId = `${id}-f1`;
  await db.insert(rewardReceiptFiles).values({ id: fileId, fileName: `${fileId}.png`, receiptId: id, kind: 'image', mime: 'image/png', size: PNG.length, name: 'receipt.png', position: 0, createdAt: STAMP });
  fs.mkdirSync(REWARD_RECEIPTS_DIR, { recursive: true });
  fs.writeFileSync(path.join(REWARD_RECEIPTS_DIR, `${fileId}.png`), PNG);
  return fileId;
}
const saved = async (id: string) => (await db.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, id)))[0];
const receiptsOf = async (redemptionId: string) => db.select().from(rewardReceipts).where(eq(rewardReceipts.redemptionId, redemptionId));
const paymentsOf = async (redemptionId: string) => db.select().from(rewardPayments).where(eq(rewardPayments.redemptionId, redemptionId));
const told = async (userId: string) => (await db.select().from(notifications).where(eq(notifications.userId, userId))).map(n => n.title);
const ledger = async () => (await db.select().from(pointsTransactions)).map(r => `${r.teacherId} ${r.kind} ${r.delta}`).sort();

const approve = (who: Caller, id: string) => who.call('POST', `/api/redemptions/${id}/approve-use`);
const decline = (who: Caller, id: string) => who.call('POST', `/api/redemptions/${id}/decline-use`, { reason: 'Please send a clearer photo' });
const markPaid = (who: Caller, id: string, body: object = { paidOn: TODAY, reference: 'IBG-778812' }) => who.call('POST', `/api/redemptions/${id}/mark-paid`, body);
const markNotPaid = (who: Caller, id: string, body: object = { reason: 'Paid into the wrong account' }) => who.call('POST', `/api/redemptions/${id}/mark-not-paid`, body);
const fileAt = (teacherId: string, id: string, receiptId: string, fileId: string) => `/api/teachers/${teacherId}/rewards/${id}/receipts/${receiptId}/files/${fileId}`;
const openFile = (who: Caller, at: string) => fetch(`${server.base}${at}`, { headers: { cookie: who.cookie! } });

/** "Use" on a receipt reward, as the Use sheet sends it: the form as JSON in "data", the files under "files". */
async function sendReceipt(who: Caller, id: string, data: Record<string, unknown>, files: Upload[] = [PHOTO], teacherId = 't-member') {
  const form = new FormData();
  form.append('data', JSON.stringify(data));
  for (const f of files) form.append('files', new Blob([f.data], { type: f.type }), f.name);
  const res = await fetch(`${server.base}/api/teachers/${teacherId}/rewards/${id}/use`, {
    method: 'POST', body: form, headers: { cookie: who.cookie!, [APP_REQUEST_HEADER]: APP_REQUEST_VALUE },
  });
  return { status: res.status, body: await res.json() as Record<string, any> };
}

describe('Receipt rewards — nobody approves or pays their own (AC-PTS-356)', () => {
  it('never lets anyone approve, mark paid or mark not paid their own receipt reward — HR and an admin included — and nothing changes; someone else in HR can', async () => {
    await seed('rd-hope-ask', 't-hope', 'use_requested');
    await receipt('rc-hope-ask', 'rd-hope-ask', 't-hope', 'SUBMITTED');
    await seed('rd-hope-pay', 't-hope', 'used');
    await receipt('rc-hope-pay', 'rd-hope-pay', 't-hope', 'APPROVED');
    await seed('rd-ada-paid', 't-ada', 'used');
    await receipt('rc-ada-paid', 'rd-ada-paid', 't-ada', 'APPROVED', { paidOn: day(-1), paidAt: middayOn(-1), paidByName: 'Dina Director', paidByUserId: 'u-dina' });
    const before = await db.select().from(rewardReceipts);

    expect(await approve(by.hope, 'rd-hope-ask')).toEqual({ status: 403, body: { message: OWN_USE } });
    expect(await markPaid(by.hope, 'rd-hope-pay')).toEqual({ status: 403, body: { message: OWN_PAY } });
    expect(await markNotPaid(by.ada, 'rd-ada-paid')).toEqual({ status: 403, body: { message: OWN_PAY } });
    expect(await markPaid(by.ada, 'rd-ada-paid')).toEqual({ status: 403, body: { message: OWN_PAY } });
    expect(await db.select().from(rewardReceipts)).toEqual(before);
    expect(await db.select().from(rewardPayments)).toEqual([]);
    expect((await saved('rd-hope-ask')).status).toBe('use_requested');

    // Someone else in HR may.
    expect((await approve(by.dina, 'rd-hope-ask')).status).toBe(200);
    expect((await markPaid(by.dina, 'rd-hope-pay')).status).toBe(200);
    expect((await markNotPaid(by.dina, 'rd-ada-paid')).status).toBe(200);
  });

  it('refuses the person themselves, a colleague and their line manager approving, paying or unpaying — only whole-school HR and admins answer (403)', async () => {
    await seed('rd-ask', 't-member', 'use_requested');
    await receipt('rc-ask', 'rd-ask', 't-member', 'SUBMITTED');
    await seed('rd-pay', 't-member', 'used');
    await receipt('rc-pay', 'rd-pay', 't-member', 'APPROVED');
    for (const who of ['mia', 'cara', 'lead'] as const) {
      expect((await approve(by[who], 'rd-ask')).status, `${who} approve`).toBe(403);
      expect((await markPaid(by[who], 'rd-pay')).status, `${who} paid`).toBe(403);
      expect((await markNotPaid(by[who], 'rd-pay')).status, `${who} not paid`).toBe(403);
    }
    expect((await receiptsOf('rd-ask'))[0].status).toBe('SUBMITTED');
    expect((await receiptsOf('rd-pay'))[0].paidOn).toBeNull();
  });
});

describe('Receipt rewards — opening a receipt (AC-PTS-352, 355; BR-PTS-319, 325)', () => {
  it('opens a receipt’s file for its owner, whole-school HR and an admin — a colleague and her line manager get the same 404 as a missing file — and logs HR’s read, not the owner’s', async () => {
    await seed('rd-ask', 't-member', 'use_requested');
    const fileId = await receipt('rc-ask', 'rd-ask', 't-member', 'SUBMITTED');
    const at = fileAt('t-member', 'rd-ask', 'rc-ask', fileId);
    resetAccessDedupe();
    const answers: Record<string, number> = {};
    for (const who of Object.keys(USER) as Who[]) answers[who] = (await openFile(by[who], at)).status;
    expect(answers).toEqual({ mia: 200, cara: 404, lead: 404, hope: 200, dina: 200, ada: 200 });
    expect(Buffer.from(await (await openFile(by.mia, at)).arrayBuffer())).toEqual(PNG);
    // Signed out: not opened.
    expect((await fetch(`${server.base}${at}`)).status).toBe(401);
    await vi.waitFor(async () => {
      const rows = await db.select().from(sensitiveAccessLogs);
      expect(rows.map(r => [r.userId, r.area, r.subjectTeacherId]).sort()).toEqual([
        ['u-ada', 'REWARD_RECEIPTS', 't-member'], ['u-dina', 'REWARD_RECEIPTS', 't-member'], ['u-hope', 'REWARD_RECEIPTS', 't-member'],
      ]);
    });
  });

  it('opens a declined receipt for nobody — the owner and HR included — and a file asked for under another receipt, reward or person doesn’t open either', async () => {
    await seed('rd-back', 't-member', 'delivered', { useDeclineReason: 'The receipt is unreadable' });
    const declined = await receipt('rc-back', 'rd-back', 't-member', 'DECLINED');
    for (const who of ['mia', 'hope', 'ada'] as const) expect((await openFile(by[who], fileAt('t-member', 'rd-back', 'rc-back', declined))).status, who).toBe(404);
    // A live receipt's file, asked for through the wrong receipt, reward or person.
    await seed('rd-ask', 't-member', 'use_requested');
    const live = await receipt('rc-ask', 'rd-ask', 't-member', 'SUBMITTED');
    for (const at of [
      fileAt('t-member', 'rd-ask', 'rc-back', live), fileAt('t-member', 'rd-back', 'rc-ask', live), fileAt('t-cara', 'rd-ask', 'rc-ask', live),
      fileAt('t-member', 'rd-ask', 'rc-ask', 'no-such-file'),
    ]) expect((await openFile(by.hope, at)).status, at).toBe(404);
    expect((await openFile(by.hope, fileAt('t-member', 'rd-ask', 'rc-ask', live))).status).toBe(200);
  });
});

describe('Receipt rewards — what staff are sent (AC-PTS-339, 348, 354)', () => {
  beforeEach(async () => {
    await seed('rd-paid', 't-member', 'used');
    await receipt('rc-paid', 'rd-paid', 't-member', 'APPROVED', { paidOn: day(-1), paidReference: 'IBG-778812', paidAt: middayOn(-1), paidByName: 'Hope HR', paidByUserId: 'u-hope' });
    await seed('rd-leave', 't-member', 'delivered', { rewardId: 'r-leave', label: 'Half-day leave', rmValue: '12.00', needsReceipt: false });
  });

  it('sends the owner “Up to RM 15.00” and their receipt — what they spent, what it pays, the day paid — but never the payment reference, any other RM value or who decided or paid', async () => {
    const mine = (await by.mia.call('GET', '/api/teachers/t-member/rewards')).body as Record<string, any>[];
    const treat = mine.find(r => r.id === 'rd-paid')!;
    expect(treat).toMatchObject({ upToRm: '15.00', receiptState: 'paid', needsReceipt: true, needsUseApproval: true, readyAtOnce: false });
    expect(treat.receipt).toEqual({
      id: 'rc-paid', spentSen: 1250, receiptDate: day(-2), payableSen: 1250, paidOn: day(-1), declineReason: null,
      files: [{ id: 'rc-paid-f1', kind: 'image', name: 'receipt.png', size: PNG.length }],
    });
    expect(mine.find(r => r.id === 'rd-leave')).toMatchObject({ upToRm: null, receipt: null, receiptState: null });
    for (const r of mine) expect(r, r.id).not.toHaveProperty('rmValue');
    const text = JSON.stringify(mine);
    for (const secret of ['IBG-778812', 'paidReference', 'Hope HR', 'Dina Director', 'u-hope', 'u-dina', '12.00']) expect(text, secret).not.toContain(secret);
    // One redemption's own page says the same.
    expect((await by.mia.call('GET', '/api/redemptions/rd-paid')).body).toMatchObject({ upToRm: '15.00', receipt: { payableSen: 1250 } });
  });

  it('sends her line manager, and HR reading her Rewards, its state only — no amount, no receipt, no file', async () => {
    for (const who of ['lead', 'hope'] as const) {
      const theirs = (await by[who].call('GET', '/api/teachers/t-member/rewards')).body as Record<string, any>[];
      expect(theirs.find(r => r.id === 'rd-paid'), who).toMatchObject({ receiptState: 'paid', upToRm: null, receipt: null });
      const text = JSON.stringify(theirs);
      for (const secret of ['spentSen', 'payableSen', 'rc-paid-f1', 'IBG-778812', '15.00', '12.00']) expect(text, `${who}: ${secret}`).not.toContain(secret);
      expect((await by[who].call('GET', '/api/redemptions/rd-paid')).body, who).toMatchObject({ receiptState: 'paid', upToRm: null, receipt: null });
    }
  });

  it('lists a receipt reward with its “Up to” RM value in the staff catalogue, and sends no RM value for any other reward', async () => {
    const catalogue = (await by.mia.call('GET', '/api/points/rewards')).body as Record<string, any>[];
    expect(catalogue.map(r => [r.id, r.upToRm]).sort()).toEqual([['r-leave', null], ['r-ready', null], ['r-treat', '15.00']]);
    for (const r of catalogue) expect(r, r.id).not.toHaveProperty('rmValue');
  });

  it('gives HR’s list the receipt in full — the reference and who paid by name — but never an account', async () => {
    const paid = (await by.dina.call('GET', '/api/redemptions?view=pay&paid=1')).body as { rows: Record<string, any>[] };
    expect(paid.rows.map(r => r.id)).toEqual(['rd-paid']);
    expect(paid.rows[0].receipt).toMatchObject({ id: 'rc-paid', status: 'APPROVED', spentSen: 1250, payableSen: 1250, paidReference: 'IBG-778812', paidByName: 'Hope HR' });
    expect(JSON.stringify(paid)).not.toContain('u-hope');
    expect(JSON.stringify(paid)).not.toContain('ByUserId');
  });
});

describe('Receipt rewards — sending a receipt to use it (AC-PTS-340 to 342)', () => {
  it('takes a photo, the amount spent as typed and the date on it, waiting for HR — and tells whole-school HR “Mia Member sent a receipt to use RM 15 treat”, with no amount', async () => {
    await seed('rd-treat', 't-member', 'delivered');
    const r = await sendReceipt(by.mia, 'rd-treat', { spent: '12.50', receiptDate: day(-5), note: 'Lunch with my class helpers' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ status: 'use_requested', receiptState: 'sent', upToRm: '15.00', receipt: { spentSen: 1250, receiptDate: day(-5), payableSen: null } });
    const [sent] = await receiptsOf('rd-treat');
    expect(sent).toMatchObject({ status: 'SUBMITTED', teacherId: 't-member', spentSen: 1250, receiptDate: day(-5), payableSen: null, note: 'Lunch with my class helpers' });
    const files = await db.select().from(rewardReceiptFiles).where(eq(rewardReceiptFiles.receiptId, sent.id));
    expect(files.map(f => [f.kind, f.mime, f.name])).toEqual([['image', 'image/png', 'kopitiam-receipt.png']]);
    expect(filesOnDisk()).toEqual([files[0].fileName]);
    expect(await told('u-hope')).toEqual(['Mia Member sent a receipt to use RM 15 treat']);
    expect(jsonWithoutMoments(await db.select().from(notifications))).not.toContain('12.50');
    // She opens her own receipt.
    expect((await openFile(by.mia, fileAt('t-member', 'rd-treat', sent.id, files[0].id))).status).toBe(200);
  });

  it('refuses a receipt with no file, an amount that isn’t one, a date before the reward became hers or in the future, or a day to use it — with the reason, keeping nothing', async () => {
    await seed('rd-treat', 't-member', 'delivered');
    const ok = { spent: '12.50', receiptDate: day(-5) };
    const cases: [Record<string, unknown>, Upload[], string][] = [
      [ok, [], 'Add a photo or PDF of the receipt.'],
      [{ ...ok, spent: '' }, [PHOTO], 'Enter the amount spent.'],
      [{ ...ok, spent: '0' }, [PHOTO], 'The amount spent must be more than RM 0.00.'],
      [{ ...ok, spent: '12.345' }, [PHOTO], 'Enter the amount spent in ringgit, with at most 2 decimals.'],
      [{ ...ok, spent: 'RM12' }, [PHOTO], 'Enter the amount spent in ringgit, with at most 2 decimals.'],
      [{ ...ok, receiptDate: '' }, [PHOTO], 'Add the date on the receipt.'],
      [{ ...ok, receiptDate: day(-6) }, [PHOTO], `The receipt must be dated from ${DAY_TEXT(day(-5))}, when this reward became yours.`],
      [{ ...ok, receiptDate: day(1) }, [PHOTO], 'The date on the receipt can’t be in the future.'],
      [{ ...ok, useOn: day(1) }, [PHOTO], 'A receipt reward takes the date on the receipt, not a day to use it.'],
    ];
    for (const [data, files, message] of cases) {
      const r = await sendReceipt(by.mia, 'rd-treat', data, files);
      expect([r.status, r.body.message], message).toEqual([400, message]);
    }
    expect((await saved('rd-treat')).status).toBe('delivered');
    expect(await receiptsOf('rd-treat')).toEqual([]);
    expect(await db.select().from(rewardReceiptFiles)).toEqual([]);
    // A refused upload's file is thrown away just after the answer goes out, so wait for it to go.
    await vi.waitFor(() => expect(filesOnDisk()).toEqual([]));
    expect(await told('u-hope')).toEqual([]);
  });

  it('refuses an expired receipt reward, even with a receipt dated in time — there is no extra time after its last day (AC-PTS-342)', async () => {
    await seed('rd-old', 't-member', 'delivered', { deliveredAt: middayOn(-40), expiresOn: day(-10) });
    const r = await sendReceipt(by.mia, 'rd-old', { spent: '12.50', receiptDate: day(-20) });
    expect([r.status, r.body.message]).toEqual([409, `This reward expired on ${DAY_TEXT(day(-10))}.`]);
    expect(await receiptsOf('rd-old')).toEqual([]);
    // A refused upload's file is thrown away just after the answer goes out, so wait for it to go.
    await vi.waitFor(() => expect(filesOnDisk()).toEqual([]));
  });

  it('refuses a file on a reward that takes no receipt — “This reward doesn’t take a receipt.” — and throws the file away', async () => {
    await seed('rd-leave', 't-member', 'delivered', { rewardId: 'r-leave', label: 'Half-day leave', needsReceipt: false });
    const r = await sendReceipt(by.mia, 'rd-leave', { useOn: day(1) });
    expect([r.status, r.body.message]).toEqual([400, 'This reward doesn’t take a receipt.']);
    expect((await saved('rd-leave')).status).toBe('delivered');
    // A refused upload's file is thrown away just after the answer goes out, so wait for it to go.
    await vi.waitFor(() => expect(filesOnDisk()).toEqual([]));
  });

  it('deletes a receipt and its files at once when she takes the ask back; a declined one is kept but opens for nobody, and she may send a new one (AC-PTS-352, 353)', async () => {
    await seed('rd-treat', 't-member', 'delivered');
    expect((await sendReceipt(by.mia, 'rd-treat', { spent: '12.50', receiptDate: day(-5) })).status).toBe(200);
    expect(filesOnDisk()).toHaveLength(1);
    expect((await by.mia.call('POST', '/api/teachers/t-member/rewards/rd-treat/withdraw-use')).status).toBe(200);
    expect(await receiptsOf('rd-treat')).toEqual([]);
    expect(await db.select().from(rewardReceiptFiles)).toEqual([]);
    await vi.waitFor(() => expect(filesOnDisk()).toEqual([]));

    expect((await sendReceipt(by.mia, 'rd-treat', { spent: '12.50', receiptDate: day(-5) })).status).toBe(200);
    const declined = await decline(by.dina, 'rd-treat');
    expect(declined.status).toBe(200);
    expect(declined.body).toMatchObject({ status: 'delivered', useDeclineReason: 'Please send a clearer photo' });
    const [old] = await receiptsOf('rd-treat');
    expect(old).toMatchObject({ status: 'DECLINED', declineReason: 'Please send a clearer photo', decidedByName: 'Dina Director' });
    const [oldFile] = await db.select().from(rewardReceiptFiles).where(eq(rewardReceiptFiles.receiptId, old.id));
    for (const who of ['mia', 'dina'] as const) expect((await openFile(by[who], fileAt('t-member', 'rd-treat', old.id, oldFile.id))).status, who).toBe(404);
    // Her view: declined with the reason, no file listed.
    expect((await by.mia.call('GET', '/api/redemptions/rd-treat')).body).toMatchObject({ receiptState: 'declined', receipt: { declineReason: 'Please send a clearer photo', files: [] } });
    // A new ask needs a new receipt — and makes a new row beside the declined one.
    expect((await sendReceipt(by.mia, 'rd-treat', { spent: '13.00', receiptDate: day(-4) }, [])).body.message).toBe('Add a photo or PDF of the receipt.');
    expect((await sendReceipt(by.mia, 'rd-treat', { spent: '13.00', receiptDate: day(-4) })).status).toBe(200);
    expect((await receiptsOf('rd-treat')).map(r => r.status).sort()).toEqual(['DECLINED', 'SUBMITTED']);
  });
});

describe('Receipt rewards — approving and paying, outside payroll (AC-PTS-343, 345 to 351)', () => {
  it('approves a receipt for what was spent, up to the RM value as it was when redeemed — RM 12.50 pays RM 12.50, RM 18.00 pays RM 15.00 — even after HR lowers the reward to RM 10.00', async () => {
    await db.update(pointsRewardItems).set({ rmValue: '10.00' }).where(eq(pointsRewardItems.id, 'r-treat'));
    await seed('rd-under', 't-member', 'use_requested');
    await receipt('rc-under', 'rd-under', 't-member', 'SUBMITTED', { spentSen: 1250 });
    await seed('rd-over', 't-member', 'use_requested');
    await receipt('rc-over', 'rd-over', 't-member', 'SUBMITTED', { spentSen: 1800 });
    const under = await approve(by.dina, 'rd-under');
    expect(under.status).toBe(200);
    expect(under.body).toMatchObject({ status: 'used', usedByName: 'Dina Director' });
    expect((await approve(by.dina, 'rd-over')).status).toBe(200);
    expect((await receiptsOf('rd-under'))[0]).toMatchObject({ status: 'APPROVED', spentSen: 1250, payableSen: 1250, decidedByName: 'Dina Director' });
    // What was typed is kept; what it pays is capped at the redemption's own RM value.
    expect((await receiptsOf('rd-over'))[0]).toMatchObject({ status: 'APPROVED', spentSen: 1800, payableSen: 1500 });
    expect((await told('u-mia')).sort()).toEqual(['Your RM 15 treat was approved: RM 12.50 to be paid', 'Your RM 15 treat was approved: RM 15.00 to be paid']);
    expect((await by.mia.call('GET', '/api/redemptions/rd-over')).body).toMatchObject({ receiptState: 'approved', receipt: { payableSen: 1500, paidOn: null } });
    // No points move.
    expect(await ledger()).toEqual(['t-ada earned 1000', 't-hope earned 1000', 't-member earned 1000']);
  });

  it('lists every approved, unpaid receipt reward on To pay, oldest approval first, with the total — and the To deliver card counts them, with no amount', async () => {
    await seed('rd-new', 't-member', 'used');
    await receipt('rc-new', 'rd-new', 't-member', 'APPROVED', { payableSen: 1500, decidedAt: middayOn(-1) });
    await seed('rd-old', 't-member', 'used');
    await receipt('rc-old', 'rd-old', 't-member', 'APPROVED', { payableSen: 1250, decidedAt: middayOn(-3) });
    await seed('rd-done', 't-member', 'used');
    await receipt('rc-done', 'rd-done', 't-member', 'APPROVED', { paidOn: day(-1), paidAt: middayOn(-1), paidByName: 'Hope HR', paidByUserId: 'u-hope' });
    await seed('rd-wait', 't-member', 'use_requested');
    await receipt('rc-wait', 'rd-wait', 't-member', 'SUBMITTED');
    const toPay = (await by.hope.call('GET', '/api/redemptions?view=pay&paid=0')).body as { rows: Record<string, any>[]; totalSen: number; nextOffset: null };
    expect(toPay.rows.map(r => [r.id, r.receiptState, r.receipt.payableSen])).toEqual([['rd-old', 'approved', 1250], ['rd-new', 'approved', 1500]]);
    expect(toPay.totalSen).toBe(2750);
    expect(toPay.nextOffset).toBeNull();
    expect((await by.hope.call('GET', '/api/redemptions?view=pay&paid=1')).body.rows.map((r: { id: string }) => r.id)).toEqual(['rd-done']);
    expect((await by.hope.call('GET', '/api/redemptions/summary')).body).toMatchObject({ toPay: 2, askedToUse: 1 });
  });

  it('marks it paid once — the date and a reference — writing a PAID line and telling the owner; a second time is refused (409) with who and when, and it moves to Paid', async () => {
    await seed('rd-pay', 't-member', 'used');
    await receipt('rc-pay', 'rd-pay', 't-member', 'APPROVED', { payableSen: 1250, decidedAt: middayOn(-3) });
    const r = await markPaid(by.dina, 'rd-pay', { paidOn: day(-1), reference: 'IBG-778812' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect((await receiptsOf('rd-pay'))[0]).toMatchObject({ paidOn: day(-1), paidReference: 'IBG-778812', paidByName: 'Dina Director' });
    expect((await paymentsOf('rd-pay')).map(p => [p.kind, p.amountSen, p.paidOn, p.reference, p.byName])).toEqual([['PAID', 1250, day(-1), 'IBG-778812', 'Dina Director']]);
    expect(await told('u-mia')).toEqual(['Paid: RM 12.50 for RM 15 treat']);
    const again = await markPaid(by.hope, 'rd-pay', { paidOn: TODAY, reference: '' });
    expect(again.status).toBe(409);
    expect(again.body).toMatchObject({ message: 'This reward is already marked paid.', paidOn: day(-1), paidByName: 'Dina Director' });
    expect(await paymentsOf('rd-pay')).toHaveLength(1);
    expect((await by.hope.call('GET', '/api/redemptions?view=pay&paid=0')).body.rows).toEqual([]);
    expect((await by.mia.call('GET', '/api/redemptions/rd-pay')).body).toMatchObject({ receiptState: 'paid', receipt: { paidOn: day(-1) } });
  });

  it('refuses a date paid in the future or before the day it was approved, or a reference over 60 characters — with the reason, writing nothing', async () => {
    await seed('rd-pay', 't-member', 'used');
    await receipt('rc-pay', 'rd-pay', 't-member', 'APPROVED', { decidedAt: middayOn(-3) });
    for (const [body, message] of [
      [{ paidOn: day(1) }, 'The date paid can’t be in the future.'],
      [{ paidOn: day(-4) }, `The date paid can’t be before ${DAY_TEXT(day(-3))}, when it was approved.`],
      [{ paidOn: '2026-02-30' }, 'Add the date paid.'],
      [{ paidOn: TODAY, reference: 'x'.repeat(61) }, 'Use 60 characters or fewer for the reference.'],
    ] as [object, string][]) {
      const r = await markPaid(by.dina, 'rd-pay', body);
      expect([r.status, r.body.message], message).toEqual([400, message]);
    }
    expect((await receiptsOf('rd-pay'))[0].paidOn).toBeNull();
    expect(await paymentsOf('rd-pay')).toEqual([]);
  });

  it('marks a paid one not paid only with a reason — back on To pay, both steps in its record oldest first, by name and never an account — and tells the owner', async () => {
    await seed('rd-pay', 't-member', 'used');
    await receipt('rc-pay', 'rd-pay', 't-member', 'APPROVED', { decidedAt: middayOn(-3) });
    expect((await markPaid(by.dina, 'rd-pay', { paidOn: day(-1), reference: 'IBG-1' })).status).toBe(200);
    expect((await markNotPaid(by.hope, 'rd-pay', { reason: '' })).status).toBe(400);
    expect((await receiptsOf('rd-pay'))[0].paidOn).toBe(day(-1));
    const r = await markNotPaid(by.hope, 'rd-pay');
    expect(r.status).toBe(200);
    expect((await receiptsOf('rd-pay'))[0]).toMatchObject({ paidOn: null, paidReference: null, paidByName: null });
    expect((await by.hope.call('GET', '/api/redemptions?view=pay&paid=0')).body.rows.map((x: { id: string }) => x.id)).toEqual(['rd-pay']);
    const record = await by.hope.call('GET', '/api/redemptions/rd-pay/payments');
    expect(record.status).toBe(200);
    expect(record.body.map((p: Record<string, unknown>) => [p.kind, p.amountSen, p.paidOn, p.reference, p.reason, p.byName])).toEqual([
      ['PAID', 1250, day(-1), 'IBG-1', null, 'Dina Director'],
      ['NOT_PAID', 1250, day(-1), null, 'Paid into the wrong account', 'Hope HR'],
    ]);
    expect(JSON.stringify(record.body)).not.toMatch(/u-dina|u-hope|byUserId/);
    expect(await told('u-mia')).toContain('Your RM 12.50 for RM 15 treat is marked not paid');
    // Only a paid one can be unpaid.
    expect((await markNotPaid(by.hope, 'rd-pay')).body.message).toBe('This reward isn’t marked paid.');
  });

  it('refuses to cancel or decline an approved or paid receipt reward, and to pay one still waiting for approval (AC-PTS-351)', async () => {
    await seed('rd-approved', 't-member', 'used');
    await receipt('rc-approved', 'rd-approved', 't-member', 'APPROVED');
    await seed('rd-wait', 't-member', 'use_requested');
    await receipt('rc-wait', 'rd-wait', 't-member', 'SUBMITTED');
    expect(await by.dina.call('POST', '/api/redemptions/rd-approved/cancel', { reason: 'Mistake' })).toMatchObject({ status: 409, body: { message: 'This reward was already used, so it can’t be cancelled.' } });
    expect(await decline(by.dina, 'rd-approved')).toMatchObject({ status: 409, body: { message: 'This reward was already used.' } });
    expect(await markPaid(by.dina, 'rd-wait')).toMatchObject({ status: 409, body: { message: 'This reward has nothing to pay.' } });
    expect((await receiptsOf('rd-approved'))[0].status).toBe('APPROVED');
    expect(await ledger()).toEqual(['t-ada earned 1000', 't-hope earned 1000', 't-member earned 1000']);
  });
});

describe('Switching “Needs HR’s OK to use” off — counted, confirmed, then freed (AC-PTS-363 to 367)', () => {
  const freedCount = async () => (await by.hope.call('GET', '/api/points/rewards/r-leave/freed-by-use-approval-off')).body;
  const switchOff = (body: object) => by.hope.call('PATCH', '/api/points/rewards/r-leave', { needsUseApproval: false, ...body });
  const leave = { rewardId: 'r-leave', label: 'Half-day leave', rmValue: '12.00', needsReceipt: false };

  beforeEach(async () => {
    // 3 Received and not asked, 1 still to deliver, 1 waiting for HR, 1 used, 1 expired — and 1 that needed a receipt.
    for (const id of ['rd-got-1', 'rd-got-2', 'rd-got-3']) await seed(id, 't-member', 'delivered', { ...leave, expiresOn: day(5) });
    await seed('rd-todo', 't-member', 'redeemed', leave);
    await seed('rd-asked', 't-member', 'use_requested', { ...leave, expiresOn: day(5), useOn: day(2) });
    await seed('rd-used', 't-member', 'used', { ...leave, expiresOn: day(5) });
    await seed('rd-expired', 't-member', 'delivered', { ...leave, expiresOn: day(-1) });
    await seed('rd-receipt', 't-member', 'delivered', { ...leave, needsReceipt: true, expiresOn: day(5) });
  });
  const switches = async () => Object.fromEntries((await db.select().from(rewardRedemptions)).map(r => [r.id, [r.status, r.needsUseApproval, r.expiresOn]]));

  it('counts the 4 it would free — Received and not asked, and the one still to deliver — never the waiting ask, used, expired or receipt ones', async () => {
    expect(await freedCount()).toEqual({ count: 4 });
    expect((await by.hope.call('GET', '/api/points/rewards/no-such-reward/freed-by-use-approval-off')).status).toBe(404);
  });

  it('refuses to switch it off without the confirmed number (400) or with one that’s no longer true (409, with the live count) — changing nothing — and frees exactly those 4 once confirmed', async () => {
    const before = await switches();
    const missing = await switchOff({});
    expect([missing.status, missing.body.code]).toEqual([400, 'FREED_COUNT_REQUIRED']);
    const stale = await switchOff({ expectedFreed: 3 });
    expect(stale).toMatchObject({ status: 409, body: { code: 'FREED_COUNT_CHANGED', count: 4 } });
    expect(await switches()).toEqual(before);
    expect((await db.select().from(pointsRewardItems).where(eq(pointsRewardItems.id, 'r-leave')))[0].needsUseApproval).toBe(true);

    const r = await switchOff({ expectedFreed: 4 });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(r.body).toMatchObject({ needsUseApproval: false });
    expect(await switches()).toEqual({
      ...before,
      'rd-got-1': ['delivered', false, null], 'rd-got-2': ['delivered', false, null], 'rd-got-3': ['delivered', false, null], 'rd-todo': ['redeemed', false, null],
    });
    // A waiting ask is still answered.
    expect((await approve(by.dina, 'rd-asked')).status).toBe(200);
    // Freed owners aren't told.
    expect(await told('u-mia')).toEqual(['Your Half-day leave use was approved']);
  });

  it('saves the switch-off with a confirmed 0 when none would be freed', async () => {
    await resetTables(rewardRedemptions);
    expect(await freedCount()).toEqual({ count: 0 });
    expect((await switchOff({ expectedFreed: 0 })).status).toBe(200);
  });

  it('refuses ready at once or a receipt without HR’s OK, a receipt with no RM value above RM 0.00 — on a new reward or a change, the RM value included — and turns HR’s OK on for a new reward by default', async () => {
    const OK_FIRST = 'Turn on Needs HR’s OK to use first.';
    const RM_FIRST = 'Set an RM value above RM 0.00 to need a receipt.';
    const fresh = { icon: 'mug', label: 'Book voucher', cost: 50 };
    for (const [body, message] of [
      [{ ...fresh, rmValue: '20', needsUseApproval: false, readyAtOnce: true }, OK_FIRST],
      [{ ...fresh, rmValue: '20', needsUseApproval: false, needsReceipt: true }, OK_FIRST],
      [{ ...fresh, rmValue: '0', needsReceipt: true }, RM_FIRST],
    ] as [object, string][]) expect(await by.hope.call('POST', '/api/points/rewards', body), message).toEqual({ status: 400, body: { message } });
    const made = await by.hope.call('POST', '/api/points/rewards', { ...fresh, rmValue: '20' });
    expect(made.status).toBe(201);
    expect(made.body).toMatchObject({ needsUseApproval: true, readyAtOnce: false, needsReceipt: false });
    // A change is checked against what's stored: lowering the treat's RM value to 0, or HR's OK off under a receipt.
    expect(await by.hope.call('PATCH', '/api/points/rewards/r-treat', { rmValue: '0' })).toEqual({ status: 400, body: { message: RM_FIRST } });
    expect(await by.hope.call('PATCH', '/api/points/rewards/r-treat', { needsUseApproval: false, expectedFreed: 0 })).toEqual({ status: 400, body: { message: OK_FIRST } });
    expect(await by.hope.call('PATCH', '/api/points/rewards/r-ready', { needsUseApproval: false, expectedFreed: 0 })).toEqual({ status: 400, body: { message: OK_FIRST } });
    expect((await db.select().from(pointsRewardItems).where(eq(pointsRewardItems.id, 'r-treat')))[0]).toMatchObject({ rmValue: '15.00', needsUseApproval: true });
  });
});

describe('Ready to use at once (AC-PTS-333, 334, 337)', () => {
  it('is Received the moment it’s redeemed — its last day counted from today, nothing for HR to deliver and nobody told', async () => {
    const r = await by.mia.call('POST', '/api/teachers/t-member/rewards/redeem', { rewardId: 'r-ready', cost: 200 });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect(r.body).toMatchObject({ status: 'delivered', readyAtOnce: true, needsUseApproval: true, expiresOn: day(30), expired: false });
    const stored = await saved(r.body.id);
    expect(stored).toMatchObject({ deliveredByName: null, deliveredByUserId: null });
    expect(stored.deliveredAt).not.toBeNull();
    expect((await by.hope.call('GET', '/api/redemptions?view=open')).body.rows).toEqual([]);
    expect(await db.select().from(notifications)).toEqual([]);
    // It's used as any other: Use, then HR's OK.
    expect((await by.mia.call('POST', `/api/teachers/t-member/rewards/${r.body.id}/use`, { useOn: day(1) })).status).toBe(200);
  });

  it('lets HR cancel a ready-at-once one Received and not asked — the points back once, the owner told — and refuses once asked, used or expired, or their own', async () => {
    const ready = { rewardId: 'r-ready', label: 'Early finish', rmValue: '0.00', pointsSpent: 200, readyAtOnce: true, needsReceipt: false, deliveredByName: null, deliveredByUserId: null };
    await seed('rd-ready', 't-member', 'delivered', { ...ready, expiresOn: day(20) });
    await seed('rd-ready-asked', 't-member', 'use_requested', { ...ready, expiresOn: day(20) });
    await seed('rd-ready-used', 't-member', 'used', { ...ready, expiresOn: day(20) });
    await seed('rd-ready-old', 't-member', 'delivered', { ...ready, expiresOn: day(-1) });
    await seed('rd-ready-hope', 't-hope', 'delivered', { ...ready, expiresOn: day(20) });
    const cancel = (who: Caller, id: string) => who.call('POST', `/api/redemptions/${id}/cancel`, { reason: 'Redeemed by mistake' });
    expect((await cancel(by.dina, 'rd-ready')).status).toBe(200);
    expect(await ledger()).toEqual(['t-ada earned 1000', 't-hope earned 1000', 't-member earned 1000', 't-member refunded 200']);
    expect(await told('u-mia')).toHaveLength(1);
    expect((await cancel(by.dina, 'rd-ready')).body.message).toBe('This reward was already cancelled.');
    expect((await cancel(by.dina, 'rd-ready-asked')).body.message).toBe('They’ve asked to use this reward. Answer the ask first.');
    expect((await cancel(by.dina, 'rd-ready-used')).body.message).toBe('This reward was already used, so it can’t be cancelled.');
    expect((await cancel(by.dina, 'rd-ready-old')).body.message).toBe(`This reward expired on ${DAY_TEXT(day(-1))}, so it can’t be cancelled.`);
    expect((await cancel(by.hope, 'rd-ready-hope')).status).toBe(403);
    expect(await ledger()).toEqual(['t-ada earned 1000', 't-hope earned 1000', 't-member earned 1000', 't-member refunded 200']);
  });

  it('refuses to redeem a receipt reward with no RM value above RM 0.00 — “This reward isn’t set up yet. Nothing was spent.”', async () => {
    // Set straight in the table: the screens and the server refuse saving it so (AC-PTS-338).
    await db.update(pointsRewardItems).set({ rmValue: '0.00' }).where(eq(pointsRewardItems.id, 'r-treat'));
    expect(await by.mia.call('POST', '/api/teachers/t-member/rewards/redeem', { rewardId: 'r-treat', cost: 100 }))
      .toEqual({ status: 409, body: { message: 'This reward isn’t set up yet. Nothing was spent.' } });
    expect(await ledger()).toEqual(['t-ada earned 1000', 't-hope earned 1000', 't-member earned 1000']);
  });

  it('copies the reward’s switches onto a redemption at redeem, so a later change to the reward never moves it', async () => {
    const r = await by.mia.call('POST', '/api/teachers/t-member/rewards/redeem', { rewardId: 'r-treat', cost: 100 });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ status: 'redeemed', needsReceipt: true, needsUseApproval: true, upToRm: '15.00' });
    await db.update(pointsRewardItems).set({ needsReceipt: false, rmValue: '9.00' }).where(eq(pointsRewardItems.id, 'r-treat'));
    expect(await saved(r.body.id)).toMatchObject({ needsReceipt: true, rmValue: '15.00' });
  });
});
