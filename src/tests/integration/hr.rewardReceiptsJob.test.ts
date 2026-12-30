import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { db, pool } from '../../db/client.js';
import { rewardPayments, rewardReceiptFiles, rewardReceipts, rewardRedemptions } from '../../db/schema.js';
import { endRewardReceipts } from '../../services/rewardReceiptsJob.service.js';
import { resetTables } from './testDb.js';

// The hourly reward-receipts job (ADR 0073 §11; BR-PTS-319, 326; AC-PTS-353), on the real test database and a folder of
// its own: a declined receipt goes 30 days after the decline; a paid one, with its payment record, from 1 January of the
// paid year + 8 (paid in 2026, kept through 31 December 2033) — the redemption stays; one whose redemption was cancelled
// or is gone goes at once; an approved one not yet paid is never removed; a file with no row goes once it's a day old.

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-reward-receipts-job-'));
const STAMP = new Date('2026-01-01T00:00:00Z');
/** Midday in Malaysia on this day. */
const midday = (iso: string) => new Date(`${iso}T04:00:00Z`);

async function redemption(id: string, status: 'delivered' | 'used' | 'cancelled') {
  await db.insert(rewardRedemptions).values({
    id, teacherId: 't-member', rewardId: 'r-treat', label: 'RM 15 treat', icon: 'mug', pointsSpent: 100, rmValue: '15.00', status,
    redemptionCode: `RDM-${id.toUpperCase()}`, redeemedDate: '2026-01-02', createdAt: STAMP, updatedAt: STAMP,
    needsUseApproval: true, readyAtOnce: false, needsReceipt: true, deliveredAt: STAMP,
  });
}
/** A receipt with one file on disk (and, when paid, its PAID line). */
async function receipt(id: string, redemptionId: string, over: Partial<typeof rewardReceipts.$inferInsert>) {
  await db.insert(rewardReceipts).values({
    id, redemptionId, teacherId: 't-member', status: 'SUBMITTED', spentSen: 1250, receiptDate: '2026-01-03', submittedAt: STAMP, ...over,
  });
  await db.insert(rewardReceiptFiles).values({ id: `${id}-f`, fileName: `${id}-f.png`, receiptId: id, kind: 'image', mime: 'image/png', size: 3, name: 'r.png', position: 0, createdAt: STAMP });
  fs.writeFileSync(path.join(DIR, `${id}-f.png`), 'png');
  if (over.paidOn) {
    await db.insert(rewardPayments).values({
      id: `${id}-paid`, redemptionId, receiptId: id, teacherId: 't-member', kind: 'PAID', amountSen: 1250, paidOn: over.paidOn, byUserId: 'u-hope', byName: 'Hope HR', at: STAMP,
    });
  }
}
const receiptIds = async () => (await db.select().from(rewardReceipts)).map(r => r.id).sort();
const onDisk = () => fs.readdirSync(DIR).sort();

beforeEach(async () => {
  await resetTables(rewardPayments, rewardReceiptFiles, rewardReceipts, rewardRedemptions);
  for (const name of fs.readdirSync(DIR)) fs.rmSync(path.join(DIR, name), { force: true });
});
afterAll(async () => { fs.rmSync(DIR, { recursive: true, force: true }); await pool.end(); });

describe('Reward receipts — the hourly clean-up (AC-PTS-353)', () => {
  it('deletes a declined receipt and its file 30 days after the decline — kept on the 29th day', async () => {
    await redemption('rd-back', 'delivered');
    await receipt('rc-back', 'rd-back', { status: 'DECLINED', declineReason: 'Unreadable', decidedAt: midday('2026-11-01') });
    expect(await endRewardReceipts(midday('2026-11-30'), DIR)).toEqual({ declined: 0, cancelled: 0, paid: 0, orphans: 0 });
    expect(await receiptIds()).toEqual(['rc-back']);
    expect(onDisk()).toEqual(['rc-back-f.png']);
    expect(await endRewardReceipts(midday('2026-12-01'), DIR)).toEqual({ declined: 1, cancelled: 0, paid: 0, orphans: 0 });
    expect(await receiptIds()).toEqual([]);
    expect(await db.select().from(rewardReceiptFiles)).toEqual([]);
    await vi.waitFor(() => expect(onDisk()).toEqual([]));
    expect(await db.select().from(rewardRedemptions)).toHaveLength(1); // the redemption itself stays
  });

  it('keeps a paid receipt, its file and its payment record through 31 December of the paid year + 7, and deletes them all from 1 January after — the redemption stays', async () => {
    await redemption('rd-paid', 'used');
    await receipt('rc-paid', 'rd-paid', { status: 'APPROVED', payableSen: 1250, decidedAt: midday('2026-03-01'), paidOn: '2026-03-02', paidAt: midday('2026-03-02') });
    expect((await endRewardReceipts(midday('2033-12-31'), DIR)).paid).toBe(0);
    expect(await receiptIds()).toEqual(['rc-paid']);
    expect(await db.select().from(rewardPayments)).toHaveLength(1);
    expect((await endRewardReceipts(midday('2034-01-01'), DIR)).paid).toBe(1);
    expect(await receiptIds()).toEqual([]);
    expect(await db.select().from(rewardPayments)).toEqual([]);
    await vi.waitFor(() => expect(onDisk()).toEqual([]));
    expect((await db.select().from(rewardRedemptions)).map(r => [r.id, r.status])).toEqual([['rd-paid', 'used']]);
  });

  it('never deletes an approved receipt that hasn’t been paid, however long ago — nor one still waiting for HR', async () => {
    await redemption('rd-owed', 'used');
    await receipt('rc-owed', 'rd-owed', { status: 'APPROVED', payableSen: 1250, decidedAt: midday('2026-01-05') });
    await redemption('rd-wait', 'delivered');
    await receipt('rc-wait', 'rd-wait', { status: 'SUBMITTED' });
    expect(await endRewardReceipts(midday('2040-06-01'), DIR)).toEqual({ declined: 0, cancelled: 0, paid: 0, orphans: 0 });
    expect(await receiptIds()).toEqual(['rc-owed', 'rc-wait']);
    expect(onDisk()).toEqual(['rc-owed-f.png', 'rc-wait-f.png']);
  });

  it('deletes at once a receipt whose redemption was cancelled or is gone — the backstop to cancelling’s own clean-up', async () => {
    await redemption('rd-off', 'cancelled');
    await receipt('rc-off', 'rd-off', { status: 'DECLINED', declineReason: 'Unreadable', decidedAt: midday('2026-11-30') });
    await receipt('rc-lost', 'rd-no-such', { status: 'SUBMITTED' });
    expect((await endRewardReceipts(midday('2026-12-01'), DIR)).cancelled).toBe(2);
    expect(await receiptIds()).toEqual([]);
    await vi.waitFor(() => expect(onDisk()).toEqual([]));
  });

  it('sweeps a file with no row once it’s more than a day old — a newer one, and one with a row, stay', async () => {
    const now = midday('2026-12-01');
    await redemption('rd-wait', 'delivered');
    await receipt('rc-wait', 'rd-wait', { status: 'SUBMITTED' });
    for (const [name, hoursOld] of [['stray-old.png', 25], ['stray-new.png', 23]] as const) {
      const full = path.join(DIR, name);
      fs.writeFileSync(full, 'png');
      const at = new Date(now.getTime() - hoursOld * 3600_000);
      fs.utimesSync(full, at, at);
    }
    const old = new Date(now.getTime() - 48 * 3600_000);
    fs.utimesSync(path.join(DIR, 'rc-wait-f.png'), old, old);
    expect((await endRewardReceipts(now, DIR)).orphans).toBe(1);
    expect(onDisk()).toEqual(['rc-wait-f.png', 'stray-new.png']);
  });
});
