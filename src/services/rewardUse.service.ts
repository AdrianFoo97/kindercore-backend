import { randomUUID } from 'crypto';
import { and, asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import { lockedTransaction } from '../db/lockedTransaction.js';
import { pointsRewardItems, rewardPayments, rewardReceiptFiles, rewardReceipts, rewardRedemptions, teachers } from '../db/schema.js';
import { notify, notifyOwner } from './notifications.service.js';
import {
  myRewardNotPaidMessage, myRewardPaidMessage, myRewardUseAnsweredMessage, rewardUseRequestedMessage,
} from './notifications.logic.js';
import { refuse, todayISO, type Refusal } from './pointsLedger.service.js';
import { keepFilesOnlyIfSaved } from './privateUploads.service.js';
import { malaysiaDate } from './staffAccess.service.js';
import { deleteReceipts, receiptFileRows, removeReceiptFiles, type ReceiptRow } from './rewardReceipts.service.js';
import { receiptsProblem } from './medicalClaims.logic.js';
import {
  NOT_A_RECEIPT_REWARD, NO_RECEIPT_FILE, answerUseRefusal, askToUseRefusal, expiresAfterDecline, freedBySwitchOff,
  isExpired, markPaidProblem, payableSen, receiptProblem, senText, spentSenOf,
} from './rewardUse.logic.js';

// Using a received reward (points-rewards.md §6.21 to 6.24; ADR 0073 §6): the owner asks (with a receipt on a receipt
// reward) or withdraws; whole-school HR approves or declines, and marks a receipt reward paid or not paid; and switching a
// reward's HR's OK off frees its open redemptions. No points move. Each step locks the redemption, then its receipt, so two
// answers at once leave one outcome; bells go after the commit.

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type RedemptionRow = typeof rewardRedemptions.$inferSelect;
/** Who acts: their sign-in, their staff record (never their own reward) and their name or nothing — never their email. */
export interface Actor { userId: string; teacherId: string | null; name: string | null }

const NOT_FOUND = 'Redemption not found';
/** Nobody approves, declines or pays their own, admins included (BR-PTS-39, 296, 320). */
const OWN_USE = 'You can’t approve or decline your own reward — someone else in HR does.';
const OWN_PAY = 'You can’t mark your own reward paid or not paid — someone else in HR does.';
const NOTHING_TO_PAY = 'This reward has nothing to pay.';

const lockRedemption = async (tx: Tx, id: string) =>
  (await tx.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, id)).for('update'))[0];

/** The redemption's receipt in this state, newest first, locked (after the redemption: the one order). */
const lockReceipt = async (tx: Tx, redemptionId: string, status: ReceiptRow['status']) =>
  (await tx.select().from(rewardReceipts)
    .where(and(eq(rewardReceipts.redemptionId, redemptionId), eq(rewardReceipts.status, status)))
    .orderBy(desc(rewardReceipts.submittedAt)).limit(1).for('update'))[0];

export interface AskInput { useOn: string | null; note: string | null; spent?: string; receiptDate?: string }

export type Asked = { status: 'ok'; redemption: RedemptionRow };

/**
 * The owner asks to use a delivered reward: a day (optional) and a note; on a receipt reward, the receipt (1 to 3 files),
 * the amount spent as typed and the date on it instead of a day. All or nothing: the files are thrown away unless it saved
 * (ADR 0054). HR is told after the commit.
 */
export async function askToUse(teacherId: string, id: string, input: AskInput, files: Express.Multer.File[], by: Actor): Promise<Refusal | Asked> {
  const today = todayISO();
  const saved = await keepFilesOnlyIfSaved(files, async () => {
    const r = await askInTransaction(teacherId, id, input, files, today);
    return 'message' in r ? { status: 'refused' as const, refusal: r } : r;
  });
  if (saved.status === 'refused') return saved.refusal;
  const { redemption } = saved;
  const [who] = await db.select({ name: teachers.name }).from(teachers).where(eq(teachers.id, teacherId));
  await notify(rewardUseRequestedMessage({
    redemptionId: id, name: who?.name ?? 'A staff member', label: redemption.label, useOn: input.useOn, receipt: redemption.needsReceipt,
  }), { actorUserId: by.userId });
  return saved;
}

/** The ask itself: the redemption locked, then checked, then the receipt and its files written with it. */
function askInTransaction(teacherId: string, id: string, input: AskInput, files: Express.Multer.File[], today: string): Promise<Refusal | Asked> {
  return lockedTransaction(async (tx): Promise<Refusal | Asked> => {
    const r = await lockRedemption(tx, id);
    // Someone else's reward answers as a missing one, so an id can't be probed.
    if (!r || r.teacherId !== teacherId) return refuse(404, NOT_FOUND);
    if (!r.needsReceipt && files.length) return refuse(400, NOT_A_RECEIPT_REWARD, { code: 'FILE_PROBLEM' });
    const refusal = askToUseRefusal(r, input.useOn, today);
    if (refusal) return refuse(r.status === 'delivered' && !isExpired(r, today) && r.needsUseApproval ? 400 : 409, refusal);
    const now = new Date();
    if (r.needsReceipt) {
      if (input.useOn) return refuse(400, 'A receipt reward takes the date on the receipt, not a day to use it.');
      const fileIssue = !files.length ? NO_RECEIPT_FILE : receiptsProblem(files);
      if (fileIssue) return refuse(400, fileIssue, { code: 'FILE_PROBLEM' });
      const problem = receiptProblem(
        { spent: input.spent ?? '', receiptDate: input.receiptDate ?? '', files },
        { theirsSince: malaysiaDate(r.deliveredAt ?? r.createdAt), expiresOn: r.expiresOn, today },
      );
      if (problem) return refuse(400, problem);
      const receiptId = randomUUID();
      await tx.insert(rewardReceipts).values({
        id: receiptId, redemptionId: id, teacherId, status: 'SUBMITTED', spentSen: spentSenOf(input.spent!)!,
        receiptDate: input.receiptDate!, payableSen: null, note: input.note, submittedAt: now,
      });
      await tx.insert(rewardReceiptFiles).values(receiptFileRows(receiptId, files, now));
    }
    const next = { status: 'use_requested' as const, useOn: input.useOn, useNote: input.note, useRequestedAt: now, useDeclineReason: null, updatedAt: now };
    await tx.update(rewardRedemptions).set(next).where(eq(rewardRedemptions.id, id));
    return { status: 'ok', redemption: { ...r, ...next } };
  });
}

/**
 * The owner takes back their ask while it waits: theirs to use again, by its last day as before (no grace: their choice).
 * A receipt sent with it is deleted at once (BR-PTS-319), its files after the commit.
 */
export async function withdrawUse(teacherId: string, id: string): Promise<Refusal | RedemptionRow> {
  const outcome = await lockedTransaction(async (tx): Promise<Refusal | { redemption: RedemptionRow; files: string[] }> => {
    const r = await lockRedemption(tx, id);
    if (!r || r.teacherId !== teacherId) return refuse(404, NOT_FOUND);
    const refusal = answerUseRefusal(r.status);
    if (refusal) return refuse(409, refusal);
    const sent = r.needsReceipt
      ? await tx.select({ id: rewardReceipts.id }).from(rewardReceipts)
        .where(and(eq(rewardReceipts.redemptionId, id), eq(rewardReceipts.status, 'SUBMITTED'))).for('update')
      : [];
    const files = await deleteReceipts(tx, sent.map(s => s.id));
    const now = new Date();
    const next = { status: 'delivered' as const, useOn: null, useNote: null, useRequestedAt: null, updatedAt: now };
    await tx.update(rewardRedemptions).set(next).where(eq(rewardRedemptions.id, id));
    return { redemption: { ...r, ...next }, files };
  });
  if ('message' in outcome) return outcome;
  removeReceiptFiles(outcome.files);
  return outcome.redemption;
}

/**
 * Whole-school HR approves the ask: it's used (final). On a receipt reward, what it pays is fixed now — what was spent, up
 * to the redemption's RM value (BR-PTS-316, 318). The owner is told. Never one's own.
 */
export async function approveUse(by: Actor, id: string): Promise<Refusal | RedemptionRow> {
  const outcome = await lockedTransaction(async (tx): Promise<Refusal | { redemption: RedemptionRow; payable: number | null }> => {
    const r = await lockRedemption(tx, id);
    if (!r) return refuse(404, NOT_FOUND);
    if (r.teacherId === by.teacherId) return refuse(403, OWN_USE);
    const refusal = answerUseRefusal(r.status);
    if (refusal) return refuse(409, refusal, r.status === 'used' ? { usedByName: r.usedByName, usedAt: r.usedAt } : undefined);
    const now = new Date();
    let payable: number | null = null;
    if (r.needsReceipt) {
      const receipt = await lockReceipt(tx, id, 'SUBMITTED');
      if (!receipt) return refuse(409, 'This reward isn’t waiting for approval to use any more.');
      payable = payableSen(receipt.spentSen, r.rmValue);
      await tx.update(rewardReceipts).set({
        status: 'APPROVED', payableSen: payable, decidedAt: now, decidedByUserId: by.userId, decidedByName: by.name,
      }).where(eq(rewardReceipts.id, receipt.id));
    }
    const next = { status: 'used' as const, usedAt: now, usedByName: by.name, usedByUserId: by.userId, updatedAt: now };
    await tx.update(rewardRedemptions).set(next).where(eq(rewardRedemptions.id, id));
    return { redemption: { ...r, ...next }, payable };
  });
  if ('message' in outcome) return outcome;
  const { redemption, payable } = outcome;
  await notifyOwner(teacherId => myRewardUseAnsweredMessage({
    teacherId, redemptionId: id, label: redemption.label, approved: true, ...(payable !== null ? { payable: senText(payable) } : {}),
  }), { teacherId: redemption.teacherId }, { actorUserId: by.userId });
  return redemption;
}

/**
 * Whole-school HR declines the ask, with why: back to delivered, the reason kept on it; a receipt sent with it is declined
 * (opens for nobody from now on, deleted after 30 days; BR-PTS-319). Declined after its last day, it was still asked in
 * time: they get DECLINE_GRACE_DAYS from today to ask again. The owner is told. Never one's own.
 */
export async function declineUse(by: Actor, id: string, reason: string): Promise<Refusal | RedemptionRow> {
  const outcome = await lockedTransaction(async (tx): Promise<Refusal | RedemptionRow> => {
    const r = await lockRedemption(tx, id);
    if (!r) return refuse(404, NOT_FOUND);
    if (r.teacherId === by.teacherId) return refuse(403, OWN_USE);
    const refusal = answerUseRefusal(r.status);
    if (refusal) return refuse(409, refusal);
    const now = new Date();
    if (r.needsReceipt) {
      const receipt = await lockReceipt(tx, id, 'SUBMITTED');
      if (receipt) {
        await tx.update(rewardReceipts).set({
          status: 'DECLINED', declineReason: reason, decidedAt: now, decidedByUserId: by.userId, decidedByName: by.name,
        }).where(eq(rewardReceipts.id, receipt.id));
      }
    }
    const next = {
      status: 'delivered' as const, useOn: null, useNote: null, useRequestedAt: null, useDeclineReason: reason,
      expiresOn: expiresAfterDecline(r.expiresOn, todayISO()), updatedAt: now,
    };
    await tx.update(rewardRedemptions).set(next).where(eq(rewardRedemptions.id, id));
    return { ...r, ...next };
  });
  if ('message' in outcome) return outcome;
  await notifyOwner(teacherId => myRewardUseAnsweredMessage({ teacherId, redemptionId: id, label: outcome.label, approved: false, reason }),
    { teacherId: outcome.teacherId }, { actorUserId: by.userId });
  return outcome;
}

/** The approved receipt of a used receipt reward, locked after it — or why there's nothing to pay. */
async function approvedReceipt(tx: Tx, id: string, by: Actor): Promise<Refusal | { r: RedemptionRow; receipt: ReceiptRow }> {
  const r = await lockRedemption(tx, id);
  if (!r) return refuse(404, NOT_FOUND);
  if (r.teacherId === by.teacherId) return refuse(403, OWN_PAY);
  if (!r.needsReceipt || r.status !== 'used') return refuse(409, NOTHING_TO_PAY);
  const receipt = await lockReceipt(tx, id, 'APPROVED');
  return receipt ? { r, receipt } : refuse(409, NOTHING_TO_PAY);
}

/**
 * Whole-school HR marks an approved receipt reward paid, outside payroll (BR-PTS-320, 322): the date paid and an optional
 * reference (HR's screens only). Written with its PAID line in the append-only record. A leaver is still paid. The owner
 * is told.
 */
export async function markPaid(by: Actor, id: string, input: { paidOn: string; reference: string }): Promise<Refusal | RedemptionRow> {
  const today = todayISO();
  const outcome = await lockedTransaction(async (tx): Promise<Refusal | { r: RedemptionRow; amount: number }> => {
    const found = await approvedReceipt(tx, id, by);
    if ('message' in found) return found;
    const { r, receipt } = found;
    if (receipt.paidOn) {
      return refuse(409, 'This reward is already marked paid.', { paidOn: receipt.paidOn, paidByName: receipt.paidByName, paidAt: receipt.paidAt });
    }
    const problem = markPaidProblem(input, { approvedDay: malaysiaDate(receipt.decidedAt ?? receipt.submittedAt), paidOn: null }, today);
    if (problem) return refuse(400, problem);
    const now = new Date();
    const reference = input.reference.trim() || null;
    await tx.update(rewardReceipts).set({
      paidOn: input.paidOn, paidReference: reference, paidAt: now, paidByUserId: by.userId, paidByName: by.name,
    }).where(eq(rewardReceipts.id, receipt.id));
    const amount = receipt.payableSen ?? 0;
    await tx.insert(rewardPayments).values({
      id: randomUUID(), redemptionId: id, receiptId: receipt.id, teacherId: r.teacherId, kind: 'PAID', amountSen: amount,
      paidOn: input.paidOn, reference, reason: null, byUserId: by.userId, byName: by.name, at: now,
    });
    return { r, amount };
  });
  if ('message' in outcome) return outcome;
  const { r, amount } = outcome;
  await notifyOwner(teacherId => myRewardPaidMessage({ teacherId, redemptionId: id, label: r.label, amount: senText(amount), paidOn: input.paidOn }),
    { teacherId: r.teacherId }, { actorUserId: by.userId });
  return r;
}

/**
 * Marked paid by mistake: whole-school HR marks it not paid, with why (BR-PTS-321). It is Approved and on To pay again;
 * the NOT_PAID line keeps the date undone. The owner is told, because they were told it was paid.
 */
export async function markNotPaid(by: Actor, id: string, reason: string): Promise<Refusal | RedemptionRow> {
  const outcome = await lockedTransaction(async (tx): Promise<Refusal | { r: RedemptionRow; amount: number }> => {
    const found = await approvedReceipt(tx, id, by);
    if ('message' in found) return found;
    const { r, receipt } = found;
    if (!receipt.paidOn) return refuse(409, 'This reward isn’t marked paid.');
    const now = new Date();
    await tx.update(rewardReceipts).set({ paidOn: null, paidReference: null, paidAt: null, paidByUserId: null, paidByName: null })
      .where(eq(rewardReceipts.id, receipt.id));
    const amount = receipt.payableSen ?? 0;
    await tx.insert(rewardPayments).values({
      id: randomUUID(), redemptionId: id, receiptId: receipt.id, teacherId: r.teacherId, kind: 'NOT_PAID', amountSen: amount,
      paidOn: receipt.paidOn, reference: null, reason, byUserId: by.userId, byName: by.name, at: now,
    });
    return { r, amount };
  });
  if ('message' in outcome) return outcome;
  const { r, amount } = outcome;
  await notifyOwner(teacherId => myRewardNotPaidMessage({ teacherId, redemptionId: id, label: r.label, amount: senText(amount), reason }),
    { teacherId: r.teacherId }, { actorUserId: by.userId });
  return r;
}

/** A redemption's payment record, oldest first — never a user id. Null when there's no such redemption. */
export async function paymentsOf(id: string) {
  const [r] = await db.select({ id: rewardRedemptions.id }).from(rewardRedemptions).where(eq(rewardRedemptions.id, id));
  if (!r) return null;
  return db.select({
    id: rewardPayments.id, kind: rewardPayments.kind, amountSen: rewardPayments.amountSen, paidOn: rewardPayments.paidOn,
    reference: rewardPayments.reference, reason: rewardPayments.reason, byName: rewardPayments.byName, at: rewardPayments.at,
  }).from(rewardPayments).where(eq(rewardPayments.redemptionId, id)).orderBy(asc(rewardPayments.at), asc(rewardPayments.id));
}

// ── Switching HR's OK off (BR-PTS-335; ADR 0073 §2) ──────────────────────────

const OPEN_FOR_FREEING = ['redeemed', 'pending', 'delivered'] as const;
const candidatesWhere = (rewardId: string) => and(
  eq(rewardRedemptions.rewardId, rewardId), eq(rewardRedemptions.needsUseApproval, true), eq(rewardRedemptions.needsReceipt, false),
  inArray(rewardRedemptions.status, [...OPEN_FOR_FREEING]),
);

/** How many of this reward's redemptions switching its HR's OK off would free now; null when there's no such reward. */
export async function freedCount(rewardId: string, today = todayISO()): Promise<number | null> {
  const [item] = await db.select({ id: pointsRewardItems.id }).from(pointsRewardItems).where(eq(pointsRewardItems.id, rewardId));
  if (!item) return null;
  const rows = await db.select({
    status: rewardRedemptions.status, expiresOn: rewardRedemptions.expiresOn, needsUseApproval: rewardRedemptions.needsUseApproval,
    needsReceipt: rewardRedemptions.needsReceipt,
  }).from(rewardRedemptions).where(candidatesWhere(rewardId));
  return rows.filter(r => freedBySwitchOff(r, today)).length;
}

/**
 * Frees the reward's open redemptions as its HR's OK goes off, in the caller's transaction, after the reward's own row lock:
 * locked in id order, then counted. The count must be what HR confirmed (`expected`), or nothing is changed and the live
 * count comes back — nobody is freed by a number they didn't see. Freed owners aren't told (the user).
 */
export async function freeOnSwitchOff(tx: Tx, rewardId: string, expected: number, today = todayISO()): Promise<{ freed: number } | { count: number }> {
  const rows = await tx.select({
    id: rewardRedemptions.id, status: rewardRedemptions.status, expiresOn: rewardRedemptions.expiresOn,
    needsUseApproval: rewardRedemptions.needsUseApproval, needsReceipt: rewardRedemptions.needsReceipt,
  }).from(rewardRedemptions).where(candidatesWhere(rewardId)).orderBy(asc(rewardRedemptions.id)).for('update');
  const ids = rows.filter(r => freedBySwitchOff(r, today)).map(r => r.id);
  if (ids.length !== expected) return { count: ids.length };
  if (ids.length) {
    await tx.update(rewardRedemptions).set({ needsUseApproval: false, expiresOn: null, updatedAt: new Date() })
      .where(inArray(rewardRedemptions.id, ids));
  }
  return { freed: ids.length };
}
