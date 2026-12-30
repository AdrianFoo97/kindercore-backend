import { randomUUID } from 'crypto';
import fs from 'fs';
import path from 'path';
import { and, eq, inArray, like, ne, or, sql } from 'drizzle-orm';
import { lockedTransaction } from '../db/lockedTransaction.js';
import {
  pointsEarningRules, pointsRewardItems, pointsTransactionChanges, pointsTransactions, rewardPayments, rewardReceiptFiles,
  rewardReceipts, rewardRedemptions, teachers,
} from '../db/schema.js';
import { linkedCoreValues, valuesOrNone } from './coreValues.logic.js';
import { readCoreValues } from './coreValues.service.js';
import { replayBalances } from './points.logic.js';
import {
  DUMMY_BY_NAME, DUMMY_CANCEL_REASON, DUMMY_CODE_PREFIX, DUMMY_CREATED_BY, DUMMY_RECEIPT_NAME, OPENING_LABEL, dummyReceiptPdf,
  dummySpentSen, openingTopUp, planDummyPoints, seededRandom, type DummyPointsCounts, type DummyRedemption, type LedgerRow,
} from './pointsDummy.logic.js';
import { REWARD_RECEIPTS_DIR, deleteReceipts, removeReceiptFiles } from './rewardReceipts.service.js';
import { expiresOnFor, payableSen, rmToSen } from './rewardUse.logic.js';
import { isCurrentStaff, malaysiaDate } from './staffAccess.service.js';

export interface DummyPointsResult extends DummyPointsCounts { rewardsInCatalog: number }

const NOTE = 'Dummy data (Settings → Test)';
/** Said on a dummy declined receipt. */
const DUMMY_DECLINE_REASON = 'Dummy data — declined to show how it looks.';

type ReceiptInsert = typeof rewardReceipts.$inferInsert;

/**
 * A dummy receipt reward's receipt in its state, with its placeholder PDF — written to disk now: if the transaction is
 * undone, the job's orphan sweep takes the file away a day later (ADR 0073 §11).
 */
function dummyReceipt(r: DummyRedemption, redemptionId: string, at: Date) {
  const id = randomUUID();
  const spentSen = dummySpentSen(rmToSen(r.reward.rmValue) ?? 100);
  const decided = r.receipt !== 'sent' ? { decidedAt: at, decidedByName: DUMMY_BY_NAME } : {};
  const receipt: ReceiptInsert = {
    id, redemptionId, teacherId: r.teacherId, spentSen, receiptDate: r.date, note: null, submittedAt: at, ...decided,
    status: r.receipt === 'sent' ? 'SUBMITTED' : r.receipt === 'declined' ? 'DECLINED' : 'APPROVED',
    payableSen: r.receipt === 'approved' || r.receipt === 'paid' ? payableSen(spentSen, r.reward.rmValue) : null,
    declineReason: r.receipt === 'declined' ? DUMMY_DECLINE_REASON : null,
    ...(r.receipt === 'paid' ? { paidOn: r.date, paidAt: at, paidByName: DUMMY_BY_NAME } : {}),
  };
  const pdf = dummyReceiptPdf();
  const fileId = randomUUID();
  const fileName = `${fileId}.pdf`;
  fs.mkdirSync(REWARD_RECEIPTS_DIR, { recursive: true });
  fs.writeFileSync(path.join(REWARD_RECEIPTS_DIR, fileName), pdf);
  const file: typeof rewardReceiptFiles.$inferInsert = {
    id: fileId, fileName, receiptId: id, kind: 'pdf', mime: 'application/pdf', size: pdf.length, name: DUMMY_RECEIPT_NAME, position: 0, createdAt: at,
  };
  const payment: typeof rewardPayments.$inferInsert | null = r.receipt === 'paid' ? {
    id: randomUUID(), redemptionId, receiptId: id, teacherId: r.teacherId, kind: 'PAID', amountSen: receipt.payableSen!,
    paidOn: r.date, reference: null, reason: null, byUserId: DUMMY_CREATED_BY, byName: DUMMY_BY_NAME, at,
  } : null;
  return { receipt, file, payment };
}

const groupByPerson = <T extends { teacherId: string }>(rows: T[]): Map<string, T[]> => {
  const byPerson = new Map<string, T[]>();
  for (const row of rows) {
    const list = byPerson.get(row.teacherId);
    if (list) list.push(row); else byPerson.set(row.teacherId, [row]);
  }
  return byPerson;
};

/**
 * Replaces the dummy points (Settings → Test; testEnvOnly): removes the rows an earlier run made — its ledger rows,
 * redemptions, any row HR added to one of those redemptions (a refund), and HR's corrections of them (a removed dummy
 * row's log entry can't be told apart, so it stays) — then writes a fresh set for everyone who hasn't left, and works
 * every touched running balance out again. Real rows are never removed; where one was paid with dummy points that are
 * now gone (a real redemption, an HR deduction), an "Opening happiness points" grant before the person's first row keeps the
 * ledger from going below zero (BR-PTS-3). One transaction. 'no-staff' (nothing changed) when nobody current is there.
 */
export async function replaceDummyPoints(now = new Date()): Promise<DummyPointsResult | 'no-staff'> {
  const today = malaysiaDate(now);
  // The old dummy receipts' files, taken off disk once the transaction commits (set again on a retry).
  let goneFiles: string[] = [];
  const result = await lockedTransaction(async (tx) => {
    goneFiles = [];
    // First, every ledger's lock — the Teacher rows in id order, as each real points write takes its person's — so two
    // runs, or a run and a real grant or redemption, take turns; and this transaction's snapshot is read after it.
    const staff = await tx.select({ id: teachers.id, isActive: teachers.isActive, resignedAt: teachers.resignedAt })
      .from(teachers).orderBy(teachers.id).for('update');
    const people = staff.filter(t => isCurrentStaff(t, now)).map(t => t.id).sort();
    if (!people.length) return 'no-staff' as const;
    // Every real row is written by now (they wait for the lock above).
    const lockedAt = Math.max(now.getTime(), Date.now());

    const oldRedemptions = await tx.select({ id: rewardRedemptions.id, teacherId: rewardRedemptions.teacherId })
      .from(rewardRedemptions).where(like(rewardRedemptions.redemptionCode, `${DUMMY_CODE_PREFIX}%`));
    const oldIds = oldRedemptions.map(r => r.id);
    const isDummyRow = oldIds.length
      ? or(eq(pointsTransactions.createdBy, DUMMY_CREATED_BY), inArray(pointsTransactions.redemptionId, oldIds))!
      : eq(pointsTransactions.createdBy, DUMMY_CREATED_BY);
    const oldRows = await tx.select({ id: pointsTransactions.id, teacherId: pointsTransactions.teacherId })
      .from(pointsTransactions).where(isDummyRow);
    const touched = new Set([...oldRedemptions, ...oldRows].map(r => r.teacherId));
    if (oldRows.length) {
      await tx.delete(pointsTransactionChanges).where(inArray(pointsTransactionChanges.transactionId, oldRows.map(r => r.id)));
    }
    await tx.delete(pointsTransactions).where(isDummyRow);
    if (oldIds.length) {
      // Their receipts, receipt files and payment records go with them (ADR 0073 §12).
      const oldReceipts = await tx.select({ id: rewardReceipts.id }).from(rewardReceipts).where(inArray(rewardReceipts.redemptionId, oldIds));
      goneFiles = await deleteReceipts(tx, oldReceipts.map(r => r.id));
      await tx.delete(rewardPayments).where(inArray(rewardPayments.redemptionId, oldIds));
      await tx.delete(rewardRedemptions).where(inArray(rewardRedemptions.id, oldIds));
    }

    // What's left of each touched ledger may dip below zero now (a real spend of dummy points): top it up first.
    const left = touched.size
      ? await tx.select({ teacherId: pointsTransactions.teacherId, delta: pointsTransactions.delta, date: pointsTransactions.date, createdAt: pointsTransactions.createdAt })
        .from(pointsTransactions).where(inArray(pointsTransactions.teacherId, [...touched]))
      : [];
    const openings = [...groupByPerson<LedgerRow & { teacherId: string }>(left)].flatMap(([teacherId, rows]) => {
      const topUp = openingTopUp(rows);
      return topUp ? [{ teacherId, ...topUp }] : [];
    });

    const balances = new Map((await tx.select({
      teacherId: pointsTransactions.teacherId, total: sql<string>`SUM(${pointsTransactions.delta})`,
    }).from(pointsTransactions).groupBy(pointsTransactions.teacherId)).map(r => [r.teacherId, Number(r.total)]));
    for (const o of openings) balances.set(o.teacherId, (balances.get(o.teacherId) ?? 0) + o.amount);
    const rules = await tx.select({
      id: pointsEarningRules.id, label: pointsEarningRules.label, amount: pointsEarningRules.amount, coreValueIds: pointsEarningRules.coreValueIds,
    }).from(pointsEarningRules).where(eq(pointsEarningRules.active, true));
    const companyValues = await readCoreValues(tx);
    // As a real grant keeps them (ADR 0044).
    const valuesOf = new Map(rules.map(r => [r.id, valuesOrNone(linkedCoreValues(companyValues, r.coreValueIds))]));
    const rewards = await tx.select({
      id: pointsRewardItems.id, label: pointsRewardItems.label, icon: pointsRewardItems.icon, cost: pointsRewardItems.cost,
      rmValue: pointsRewardItems.rmValue, needsUseApproval: pointsRewardItems.needsUseApproval, readyAtOnce: pointsRewardItems.readyAtOnce,
      needsReceipt: pointsRewardItems.needsReceipt, useWithinDays: pointsRewardItems.useWithinDays,
    }).from(pointsRewardItems).where(and(eq(pointsRewardItems.active, true), ne(pointsRewardItems.stock, 'out')));

    // Seeded by the day: two runs on one day give the same set, the next day a different one.
    const plan = planDummyPoints({ people, rules, rewards, balances, today, rand: seededRandom(Number(today.replace(/-/g, ''))) });

    // Earlier days at 10:00 Malaysian time; today's from the moment the lock was taken — after every real row of today,
    // so a spend planned from the closing balance never dips below zero. A millisecond apart, so rows on one day keep a
    // stable order in the history.
    let tick = 0;
    let todayTick = 0;
    const writtenAt = (date: string) => new Date(date === today
      ? lockedAt + todayTick++
      : new Date(`${date}T10:00:00+08:00`).getTime() + tick++);
    const ledger: (typeof pointsTransactions.$inferInsert)[] = openings.map(o => ({
      id: randomUUID(), teacherId: o.teacherId, kind: 'earned' as const, label: OPENING_LABEL, delta: o.amount, balanceAfter: 0,
      date: o.date, ruleId: null, redemptionId: null, note: NOTE, createdBy: DUMMY_CREATED_BY, createdByName: DUMMY_BY_NAME, createdAt: o.createdAt,
    }));
    for (const g of [...plan.grants].sort((a, b) => a.date.localeCompare(b.date))) {
      ledger.push({
        id: randomUUID(), teacherId: g.teacherId, kind: g.kind, label: g.label, delta: g.delta, balanceAfter: 0,
        date: g.date, ruleId: g.ruleId, coreValues: (g.ruleId && valuesOf.get(g.ruleId)) || null, redemptionId: null, note: NOTE, createdBy: DUMMY_CREATED_BY, createdByName: DUMMY_BY_NAME, createdAt: writtenAt(g.date),
      });
    }
    const redemptions: (typeof rewardRedemptions.$inferInsert)[] = [];
    const receipts: ReceiptInsert[] = [];
    const receiptFiles: (typeof rewardReceiptFiles.$inferInsert)[] = [];
    const payments: (typeof rewardPayments.$inferInsert)[] = [];
    for (const r of plan.redemptions) {
      const id = randomUUID();
      const at = writtenAt(r.date);
      redemptions.push({
        id, teacherId: r.teacherId, rewardId: r.reward.id, label: r.reward.label, icon: r.reward.icon,
        pointsSpent: r.reward.cost, rmValue: r.reward.rmValue, status: r.status, voucherCode: null,
        redemptionCode: `${DUMMY_CODE_PREFIX}${r.date.replace(/-/g, '').slice(2)}-${id.slice(0, 4).toUpperCase()}`,
        instructions: null, redeemedDate: r.date, createdAt: at, updatedAt: at,
        // Its switches, copied as a real redeem copies them (ADR 0073 §2).
        needsUseApproval: r.reward.needsUseApproval ?? true, readyAtOnce: r.reward.readyAtOnce ?? false, needsReceipt: r.reward.needsReceipt ?? false,
        ...(r.status !== 'redeemed' && r.status !== 'pending' && r.status !== 'cancelled' ? {
          deliveredAt: at, deliveredByName: DUMMY_BY_NAME,
          expiresOn: expiresOnFor(r.date, (r.reward.needsUseApproval ?? true) ? r.reward.useWithinDays : null),
        } : {}),
        ...(r.status === 'use_requested' ? { useRequestedAt: at } : {}),
        ...(r.status === 'used' ? { usedAt: at, usedByName: DUMMY_BY_NAME } : {}),
        ...(r.receipt === 'declined' ? { useDeclineReason: DUMMY_DECLINE_REASON } : {}),
        ...(r.status === 'cancelled' ? { cancelledAt: at, cancelledByName: DUMMY_BY_NAME, cancelReason: DUMMY_CANCEL_REASON } : {}),
      });
      if (r.receipt) {
        const made = dummyReceipt(r, id, at);
        receipts.push(made.receipt);
        receiptFiles.push(made.file);
        if (made.payment) payments.push(made.payment);
      }
      ledger.push({
        id: randomUUID(), teacherId: r.teacherId, kind: 'redeemed', label: r.reward.label, delta: -r.reward.cost,
        balanceAfter: 0, date: r.date, ruleId: null, redemptionId: id, note: null, createdBy: DUMMY_CREATED_BY, createdByName: DUMMY_BY_NAME, createdAt: at,
      });
      // A cancelled one: its cost back, as HR's cancel writes it (BR-PTS-25).
      if (r.status === 'cancelled') {
        ledger.push({
          id: randomUUID(), teacherId: r.teacherId, kind: 'refunded', label: r.reward.label, delta: r.reward.cost,
          balanceAfter: 0, date: r.date, ruleId: null, redemptionId: id, note: null, createdBy: DUMMY_CREATED_BY, createdByName: DUMMY_BY_NAME,
          createdAt: writtenAt(r.date),
        });
      }
    }
    if (redemptions.length) await tx.insert(rewardRedemptions).values(redemptions);
    if (receipts.length) await tx.insert(rewardReceipts).values(receipts);
    if (receiptFiles.length) await tx.insert(rewardReceiptFiles).values(receiptFiles);
    if (payments.length) await tx.insert(rewardPayments).values(payments);
    if (ledger.length) await tx.insert(pointsTransactions).values(ledger);
    for (const row of ledger) touched.add(row.teacherId);

    // Every touched person's running balances, worked out again over all their rows (real ones included).
    if (touched.size) {
      const rows = await tx.select().from(pointsTransactions).where(inArray(pointsTransactions.teacherId, [...touched]));
      for (const personLedger of groupByPerson(rows).values()) {
        for (const fix of replayBalances(personLedger)) {
          await tx.update(pointsTransactions).set({ balanceAfter: fix.balanceAfter }).where(eq(pointsTransactions.id, fix.id));
        }
      }
    }
    return {
      people: people.length,
      grants: plan.grants.filter(g => g.kind === 'earned').length,
      deductions: plan.grants.filter(g => g.kind === 'deducted').length,
      redemptions: plan.redemptions.length,
      openings: openings.length,
      rewardsInCatalog: rewards.length,
    };
  });
  removeReceiptFiles(goneFiles);
  return result;
}
