import { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, min } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client.js';
import { lockedTransaction } from '../db/lockedTransaction.js';
import { pointsRewardItems, pointsTransactions, rewardReceipts, rewardRedemptions, teachers } from '../db/schema.js';
import { notify, notifyOwner } from '../services/notifications.service.js';
import { myRewardCancelledMessage, myRewardMessage, rewardRedeemedMessage } from '../services/notifications.logic.js';
import {
  DELIVERED_STATUSES, cancelRefusal, expiresOnFor, isExpired, receiptStateOf, rmToSen,
} from '../services/rewardUse.logic.js';
import {
  approveUse, askToUse, declineUse, markNotPaid, markPaid, paymentsOf, withdrawUse, type Actor, type RedemptionRow,
} from '../services/rewardUse.service.js';
import {
  REWARD_RECEIPTS_DIR, deleteReceipts, latestReceiptsOf, openableReceiptFile, removeReceiptFiles, type ListedReceiptFile, type ReceiptRow,
} from '../services/rewardReceipts.service.js';
import { discardUploads, filesOf, formData, sendPrivateFile } from '../services/privateUploads.service.js';
import { isCurrentStaff, lastWorkingDayOf } from '../services/staffAccess.service.js';
import { mayReadRecordOf } from '../middlewares/teamAccess.middleware.js';
import { nameOf } from '../services/userNames.service.js';
import { isRealDay } from '../utils/dateKey.js';
import { ensureTeacher, reasonField } from './pointsShared.js';
import { REQUEST_ID, computeBalance, lockTeacherLedger, refuse, requestIdUsed, sentBefore, todayISO, type Refusal } from '../services/pointsLedger.service.js';

// Rewards redeemed: the person's own list and one redemption, redeeming (the owner only), HR moving one forward or
// cancelling it (BR-PTS-14, 25, 39, 40; ADR 0037), and using a received reward — with a receipt on a receipt reward, paid
// outside payroll (ADR 0073). Asking, answering and paying are rewardUse.service; this checks the input and shapes replies.

type Receipt = ReceiptRow & { files: ListedReceiptFile[] };

/** A declined receipt opens for nobody (BR-PTS-319): its files aren't listed. */
const filesShown = (receipt: Receipt) => (receipt.status === 'DECLINED' ? [] : receipt.files);

/** Each receipt redemption's latest receipt. */
const receiptsFor = (rows: readonly { id: string; needsReceipt: boolean }[]) =>
  latestReceiptsOf(rows.filter(r => r.needsReceipt).map(r => r.id));

export async function listRedemptions(req: Request, res: Response): Promise<void> {
  const { teacherId } = req.params;
  if (!(await ensureTeacher(teacherId, res))) return;
  const rows = await db.select().from(rewardRedemptions)
    .where(eq(rewardRedemptions.teacherId, teacherId))
    .orderBy(desc(rewardRedemptions.redeemedDate), desc(rewardRedemptions.createdAt));
  const today = todayISO();
  const receipts = await receiptsFor(rows);
  res.json(rows.map(r => staffRedemptionView(req, r, today, receipts.get(r.id) ?? null)));
}

/** Not yet delivered or cancelled: what whole-school HR still has to deliver (BR-PTS-24). */
const OPEN_STATUSES = ['redeemed', 'pending'] as const;
/** Delivered, Cancelled and Paid come this many at a time, newest first. */
export const REDEMPTION_PAGE = 50;

const listQuery = z.object({
  // use: asked to use, waiting for HR's answer — all of it, oldest ask first, like open. pay: approved receipt rewards,
  // unpaid (all of it, oldest approval first, with the total) or paid (newest first, paged) (ADR 0073).
  view: z.enum(['open', 'use', 'pay', 'delivered', 'cancelled']).default('open'),
  paid: z.enum(['0', '1']).default('0'),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
});

/** A receipt as HR's lists get it (ADR 0073 §8): the payment reference included, never a user id. */
function hrReceipt(receipt: Receipt) {
  return {
    id: receipt.id, status: receipt.status, spentSen: receipt.spentSen, receiptDate: receipt.receiptDate, payableSen: receipt.payableSen,
    note: receipt.note, declineReason: receipt.declineReason, decidedAt: receipt.decidedAt, decidedByName: receipt.decidedByName,
    paidOn: receipt.paidOn, paidReference: receipt.paidReference, paidAt: receipt.paidAt, paidByName: receipt.paidByName,
    files: filesShown(receipt),
  };
}

/**
 * Whole-school HR's redemptions list (B11; BR-PTS-24, 26 f, 37, 323). Open and Asked to use: all of it, oldest first. To
 * pay, unpaid: every approved receipt reward not yet paid, oldest approval first, with `totalSen`. Delivered, Cancelled and
 * To pay, paid: newest first, REDEMPTION_PAGE at a time (`nextOffset` null at the end). Each row names the person, carries
 * the RM value, the switches, a receipt reward's receipt and their Last Working Day, and says whether it's the reader's
 * own — which they may not move, answer or pay (BR-PTS-39). Never whose account delivered, cancelled or paid it.
 */
export async function listAllRedemptions(req: Request, res: Response): Promise<void> {
  const parsed = listQuery.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ message: 'Validation error', errors: parsed.error.issues }); return; }
  const { view, paid, offset } = parsed.data;
  const r = rewardRedemptions;
  const columns = {
    id: r.id, teacherId: r.teacherId, teacherName: teachers.name, resignedAt: teachers.resignedAt, isActive: teachers.isActive,
    rewardId: r.rewardId, label: r.label, icon: r.icon, pointsSpent: r.pointsSpent, rmValue: r.rmValue,
    status: r.status, voucherCode: r.voucherCode, redemptionCode: r.redemptionCode, instructions: r.instructions,
    redeemedDate: r.redeemedDate, createdAt: r.createdAt,
    deliveredAt: r.deliveredAt, deliveredByName: r.deliveredByName,
    cancelledAt: r.cancelledAt, cancelledByName: r.cancelledByName, cancelReason: r.cancelReason,
    expiresOn: r.expiresOn, useOn: r.useOn, useNote: r.useNote, useRequestedAt: r.useRequestedAt,
    useDeclineReason: r.useDeclineReason, usedAt: r.usedAt, usedByName: r.usedByName,
    needsUseApproval: r.needsUseApproval, readyAtOnce: r.readyAtOnce, needsReceipt: r.needsReceipt,
  };
  const base = db.select(columns).from(r).leftJoin(teachers, eq(r.teacherId, teachers.id));
  const paidList = view === 'pay' && paid === '1';
  const whole = view === 'open' || view === 'use' || (view === 'pay' && !paidList);
  const rc = rewardReceipts;
  const toPay = () => db.select(columns).from(r).leftJoin(teachers, eq(r.teacherId, teachers.id))
    .innerJoin(rc, and(eq(rc.redemptionId, r.id), eq(rc.status, 'APPROVED')))
    .where(and(eq(r.status, 'used'), eq(r.needsReceipt, true), paidList ? isNotNull(rc.paidOn) : isNull(rc.paidOn)));
  const rows = view === 'open'
    ? await base.where(inArray(r.status, [...OPEN_STATUSES])).orderBy(asc(r.redeemedDate), asc(r.createdAt), asc(r.id))
    : view === 'use'
      ? await base.where(eq(r.status, 'use_requested')).orderBy(asc(r.useRequestedAt), asc(r.id))
      : view === 'pay'
        ? paidList
          ? await toPay().orderBy(desc(rc.paidAt), desc(r.id)).limit(REDEMPTION_PAGE + 1).offset(offset)
          : await toPay().orderBy(asc(rc.decidedAt), asc(r.id))
        // The id last: rows written in the same instant keep one order, so no page repeats or skips one. Delivered keeps
        // the ones asked to use or used since, so the list stays whole.
        : await base.where(view === 'delivered' ? inArray(r.status, [...DELIVERED_STATUSES]) : eq(r.status, view))
          .orderBy(...(view === 'delivered' ? [desc(r.deliveredAt)] : [desc(r.cancelledAt)]), desc(r.createdAt), desc(r.id))
          .limit(REDEMPTION_PAGE + 1).offset(offset);
  const more = !whole && rows.length > REDEMPTION_PAGE;
  const shown = rows.slice(0, whole ? rows.length : REDEMPTION_PAGE);
  const receipts = await receiptsFor(shown);
  const me = req.user?.teacherId ?? null;
  const today = todayISO();
  res.json({
    rows: shown.map(({ resignedAt, isActive, ...row }) => {
      const receipt = receipts.get(row.id) ?? null;
      return {
        ...row,
        expired: isExpired(row, today),
        // A cancelled reward's instructions go to nobody (AC-PTS-69), as its voucher code is cleared.
        instructions: row.status === 'cancelled' ? null : row.instructions,
        receiptState: receiptStateOf(row, receipt),
        receipt: receipt ? hrReceipt(receipt) : null,
        lastWorkingDay: lastWorkingDayOf(resignedAt),
        // No longer current staff (a removed record counts) — the one rule.
        hasLeft: !isCurrentStaff({ isActive: isActive ?? false, resignedAt }),
        isOwn: !!me && row.teacherId === me,
      };
    }),
    nextOffset: more ? offset + REDEMPTION_PAGE : null,
    ...(view === 'pay' && !paidList ? { totalSen: shown.reduce((s, row) => s + (receipts.get(row.id)?.payableSen ?? 0), 0) } : {}),
  });
}

/**
 * What HR has to deliver, for the "To deliver" card (B11): how many, the oldest one's redeemed day, and how many belong to
 * someone with a Last Working Day saved — leaving or already left (BR-PTS-37, 111); how many were asked to use; and how
 * many approved receipt rewards wait to be paid (a count, never an amount; ADR 0073).
 */
export async function redemptionSummary(_req: Request, res: Response): Promise<void> {
  const r = rewardRedemptions;
  const open = inArray(r.status, [...OPEN_STATUSES]);
  const [[all], [leavers], [asked], [unpaid]] = await Promise.all([
    db.select({ toDeliver: count(), oldest: min(r.redeemedDate) }).from(r).where(open),
    db.select({ forLeavers: count() }).from(r).innerJoin(teachers, eq(r.teacherId, teachers.id))
      .where(and(open, isNotNull(teachers.resignedAt))),
    db.select({ askedToUse: count() }).from(r).where(eq(r.status, 'use_requested')),
    db.select({ toPay: count() }).from(r)
      .innerJoin(rewardReceipts, and(eq(rewardReceipts.redemptionId, r.id), eq(rewardReceipts.status, 'APPROVED')))
      .where(and(eq(r.status, 'used'), eq(r.needsReceipt, true), isNull(rewardReceipts.paidOn))),
  ]);
  res.json({
    toDeliver: all?.toDeliver ?? 0, oldestRedeemedDate: all?.oldest ?? null, forLeavers: leavers?.forLeavers ?? 0,
    askedToUse: asked?.askedToUse ?? 0, toPay: unpaid?.toPay ?? 0,
  });
}

// Lookup by internal id OR human redemption code (the teacher detail
// page may navigate with either).
export async function getRedemption(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const [byId] = await db.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, id));
  const row = byId
    ?? (await db.select().from(rewardRedemptions).where(eq(rewardRedemptions.redemptionCode, id)))[0];
  // The same people who read the person's rewards list (selfOrTeam): themselves, admins, or HR for someone in their
  // team. Anyone else gets the same 404 as a missing one, so a code can't be probed.
  if (!row || !(await mayReadRecordOf(req, row.teacherId))) {
    res.status(404).json({ message: 'Redemption not found' });
    return;
  }
  const receipts = await receiptsFor([row]);
  res.json(staffRedemptionView(req, row, todayISO(), receipts.get(row.id) ?? null));
}

/**
 * A redemption as the staff pages get it — the owner, a manager in the line, HR or an admin reading the person's
 * Rewards (BR-PTS-26, 30, 66, 313, 320, 325; ADR 0037, 0073). Everyone gets its status, switches, dates, `expired` and
 * `receiptState`. Only its owner gets the voucher code and HR's instructions (BR-PTS-70) — to nobody once it's cancelled,
 * as the code can be spent — and, on a receipt reward, `upToRm` (the copied RM value) and their latest receipt. Never
 * any other RM value, the payment reference, who delivered, cancelled, approved or paid it, or any account.
 */
function staffRedemptionView(req: Request, row: RedemptionRow, today: string, receipt: Receipt | null) {
  const {
    rmValue, deliveredByName: _dn, cancelledByName: _cn, deliveredByUserId: _du, cancelledByUserId: _cu,
    usedByName: _un, usedByUserId: _uu, ...rest
  } = row;
  const view = { ...rest, expired: isExpired(row, today), receiptState: receiptStateOf(row, receipt) };
  const owner = row.teacherId === req.user?.teacherId;
  const withCode = owner && row.status !== 'cancelled' ? {} : { voucherCode: null, instructions: null };
  const money = owner && row.needsReceipt
    ? {
      upToRm: rmValue,
      receipt: receipt ? {
        id: receipt.id, spentSen: receipt.spentSen, receiptDate: receipt.receiptDate, payableSen: receipt.payableSen,
        paidOn: receipt.paidOn, declineReason: receipt.declineReason, files: filesShown(receipt),
      } : null,
    }
    : { upToRm: null, receipt: null };
  return { ...view, ...withCode, ...money };
}

/** Whose account delivered, cancelled or approved the use of a reward stays on the server — HR's answers included. */
function withoutUserIds<T extends { deliveredByUserId?: string | null; cancelledByUserId?: string | null; usedByUserId?: string | null }>(row: T): Omit<T, 'deliveredByUserId' | 'cancelledByUserId' | 'usedByUserId'> {
  const { deliveredByUserId: _d, cancelledByUserId: _c, usedByUserId: _u, ...rest } = row;
  return rest;
}

const redeemSchema = z.object({
  rewardId: z.string().min(1).max(36),
  /** The cost in the question they confirmed. Optional only so a page opened before this gets its own message. */
  cost: z.number().int().optional(),
  /** The screen's id for this redeem's ledger row (ADR 0047): sent again, it gives this redemption back instead of a second. */
  requestId: z.string().regex(REQUEST_ID, 'Not a valid request id.').optional(),
});

type Redeemed = { repeated: true; redemption: RedemptionRow }
  | { repeated: false; redemption: RedemptionRow; who: { name: string | null; resignedAt: Date | null; isActive: boolean } };

export async function redeemReward(req: Request, res: Response): Promise<void> {
  const { teacherId } = req.params;
  if (!(await ensureTeacher(teacherId, res))) return;
  const parsed = redeemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const { rewardId, cost, requestId } = parsed.data;
  const now = new Date();
  const today = todayISO();
  const redemptionId = randomUUID();
  // No voucher code or instructions yet: HR types the real ones when it's delivered (BR-PTS-40).
  const redemptionCode = `RDM-${today.replace(/-/g, '').slice(2)}-${redemptionId.slice(0, 4).toUpperCase()}`;
  // The person themselves wrote this row (only the owner redeems): a name or nothing, never their email.
  const createdByName = (await nameOf(req.user!.id, '')) || null;

  const outcome = await lockedTransaction(async (tx): Promise<Refusal | Redeemed> => {
    await lockTeacherLedger(tx, teacherId);
    // Before every refusal below: a second send of a redeem that went through gets it back, as it is now (ADR 0047).
    const before = requestId ? await sentBefore(tx, requestId, teacherId) : null;
    if (before) {
      const row = 'row' in before ? before.row : null;
      if (!row || row.teacherId !== teacherId || row.kind !== 'redeemed' || !row.redemptionId) return requestIdUsed();
      const [earlier] = await tx.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, row.redemptionId));
      return earlier && earlier.rewardId === rewardId ? { repeated: true, redemption: earlier } : requestIdUsed();
    }
    // The reward's checks are under the lock too, so a send that waited here sees what the one before it did. Read FOR
    // UPDATE (MariaDB refuses FOR SHARE, ADR 0040), so a switch-off of its HR's OK can't commit between this copy and the insert.
    const [item] = await tx.select().from(pointsRewardItems).where(eq(pointsRewardItems.id, rewardId)).for('update');
    if (!item || !item.active) return refuse(404, 'It was taken off the list. Nothing was spent.');
    if (item.stock === 'out') return refuse(409, 'It has just sold out. Nothing was spent.');
    // Nobody pays a price they didn't see (BR-PTS-204), and it isn't reported as too few points.
    if (cost === undefined) return refuse(409, 'This page is out of date. Reload it and try again.');
    if (cost !== item.cost) {
      return refuse(409, `The price changed to ${item.cost.toLocaleString('en-MY')} pts. Nothing was spent.`, { code: 'PRICE_CHANGED' });
    }
    if (item.needsReceipt && !((rmToSen(item.rmValue) ?? 0) > 0)) return refuse(409, 'This reward isn’t set up yet. Nothing was spent.');
    const { current } = await computeBalance(teacherId, tx);
    if (current < item.cost) return refuse(409, 'Your balance has changed. Nothing was spent.');
    // Read here, under the lock, so nothing after the commit can fail a redemption that was saved.
    const [person] = await tx.select({ name: teachers.name, resignedAt: teachers.resignedAt, isActive: teachers.isActive })
      .from(teachers).where(eq(teachers.id, teacherId));

    // Ready at once (BR-PTS-305, 306): Received now, theirs since today — nobody delivers it, so no deliverer.
    const theirsNow = item.readyAtOnce;
    const redemption: RedemptionRow = {
      id: redemptionId, teacherId, rewardId: item.id, label: item.label, icon: item.icon, pointsSpent: item.cost,
      // Its value today, or none if HR hasn't set one yet (BR-PTS-15, 26).
      rmValue: item.rmValue,
      status: theirsNow ? 'delivered' : 'redeemed', voucherCode: null, redemptionCode, instructions: null, redeemedDate: today,
      createdAt: now, updatedAt: now,
      cancelReason: null, cancelledAt: null, cancelledByName: null, cancelledByUserId: null,
      deliveredAt: theirsNow ? now : null, deliveredByName: null, deliveredByUserId: null,
      expiresOn: theirsNow ? expiresOnFor(today, item.needsUseApproval ? item.useWithinDays : null) : null,
      useOn: null, useNote: null, useRequestedAt: null, useDeclineReason: null, usedAt: null, usedByName: null, usedByUserId: null,
      // Copied now: they decide its path from here, whatever later happens to the reward (BR-PTS-307).
      needsUseApproval: item.needsUseApproval, readyAtOnce: item.readyAtOnce, needsReceipt: item.needsReceipt,
    };
    await tx.insert(rewardRedemptions).values(redemption);

    await tx.insert(pointsTransactions).values({
      id: requestId ?? randomUUID(),
      teacherId,
      kind: 'redeemed',
      label: item.label,
      delta: -item.cost,
      balanceAfter: current - item.cost,
      date: today,
      ruleId: null,
      redemptionId,
      note: null,
      createdBy: req.user?.email ?? null,
      createdByName,
      createdAt: now,
    });
    return { repeated: false, redemption, who: person ?? { name: null, resignedAt: null, isActive: true } };
  });
  if ('status' in outcome) { res.status(outcome.status).json({ message: outcome.message, ...outcome.extra }); return; }
  // Sent again: the redemption as it is now (cancelled stays cancelled), and HR isn't told twice (ADR 0047).
  if (!('who' in outcome)) {
    const receipts = await receiptsFor([outcome.redemption]);
    res.json({ ...staffRedemptionView(req, outcome.redemption, today, receipts.get(outcome.redemption.id) ?? null), repeated: true });
    return;
  }

  const { redemption, who } = outcome;
  // Whole-school HR is told, to deliver it — never the person who redeemed it (BR-PTS-24). A ready-at-once one has nothing
  // to deliver: HR hears when it's asked to use (BR-PTS-309). notify never throws.
  if (!redemption.readyAtOnce) {
    await notify(rewardRedeemedMessage({
      redemptionId, name: who.name ?? 'A staff member', label: redemption.label, points: redemption.pointsSpent,
      lastWorkingDay: lastWorkingDayOf(who.resignedAt), hasLeft: !isCurrentStaff(who),
    }), { actorUserId: req.user!.id });
  }
  // The reply is built from what was written, not read back, so a failed re-read can't turn a saved redemption into a 500.
  res.status(201).json(staffRedemptionView(req, redemption, today, null));
}

// HR fulfilment — move a redemption forward and attach the real voucher code / instructions (BR-PTS-14, 40).
const fulfilSchema = z.object({
  status: z.enum(['redeemed', 'pending', 'delivered']).optional(),
  voucherCode: z.string().max(60).nullable().optional(),
  instructions: z.string().max(2000).nullable().optional(),
});

/** Nobody moves or cancels their own redemption, admins included (BR-PTS-39). */
const OWN_REDEMPTION = 'You can’t deliver or cancel your own reward — someone else in HR does.';
/** Forward only; Delivered and Cancelled are final (BR-PTS-14). */
const STATUS_ORDER = ['redeemed', 'pending', 'delivered'] as const;
const STATUS_WORD: Record<(typeof STATUS_ORDER)[number], string> = { redeemed: 'in the wallet', pending: 'pending', delivered: 'delivered' };

export async function updateRedemption(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const parsed = fulfilSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const next = parsed.data.status;
  // A name or nothing — never their email. Only HR's own screens get it; staff are never sent it (BR-PTS-84).
  const deliveredByName = next === 'delivered' ? (await nameOf(req.user!.id, '')) || null : null;
  // The row is locked while it moves, so a cancel at the same moment waits and then finds it delivered (or the reverse).
  const outcome = await db.transaction(async (tx): Promise<Refusal | { delivered: boolean }> => {
    const [r] = await tx.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, id)).for('update');
    if (!r) return refuse(404, 'Redemption not found');
    if (r.teacherId === req.user?.teacherId) return refuse(403, OWN_REDEMPTION);
    if (r.status === 'delivered' || r.status === 'use_requested' || r.status === 'used') {
      return refuse(409, 'This reward was already delivered.', { deliveredByName: r.deliveredByName, deliveredAt: r.deliveredAt });
    }
    if (r.status === 'cancelled') return refuse(409, 'This reward was cancelled.', { cancelledByName: r.cancelledByName, cancelledAt: r.cancelledAt });
    if (next === r.status) return refuse(409, `This reward is already ${STATUS_WORD[next]}.`);
    if (next !== undefined && STATUS_ORDER.indexOf(next) < STATUS_ORDER.indexOf(r.status)) {
      return refuse(400, 'A redemption can only move forward (redeemed → pending → delivered).');
    }
    const now = new Date();
    // Its last day to use, copied now from the reward as it is today, so a later change to the reward never moves it —
    // and none when its own copy of HR's OK is off: it is simply theirs (BR-PTS-332, 333).
    const useWithinDays = next === 'delivered' && r.needsUseApproval
      ? (await tx.select({ days: pointsRewardItems.useWithinDays }).from(pointsRewardItems).where(eq(pointsRewardItems.id, r.rewardId)))[0]?.days ?? null
      : null;
    await tx.update(rewardRedemptions).set({
      ...(next !== undefined ? { status: next } : {}),
      ...(parsed.data.voucherCode !== undefined ? { voucherCode: parsed.data.voucherCode ?? null } : {}),
      ...(parsed.data.instructions !== undefined ? { instructions: parsed.data.instructions ?? null } : {}),
      ...(next === 'delivered' ? { deliveredAt: now, deliveredByName, deliveredByUserId: req.user!.id, expiresOn: expiresOnFor(todayISO(), useWithinDays) } : {}),
      updatedAt: now,
    }).where(eq(rewardRedemptions.id, id));
    return { delivered: next === 'delivered' };
  });
  if ('status' in outcome) { res.status(outcome.status).json({ message: outcome.message, ...outcome.extra }); return; }
  const [updated] = await db.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, id));
  if (outcome.delivered) {
    await notifyOwner(teacherId => myRewardMessage({ teacherId, redemptionId: id, label: updated.label }), { teacherId: updated.teacherId }, { actorUserId: req.user?.id ?? null });
  }
  res.json(withoutUserIds(updated));
}

const cancelSchema = z.object({ reason: reasonField });

/**
 * Cancel a redemption (BR-PTS-25, 311; cancelRefusal): In wallet or Pending, or a ready-at-once one that is Received and
 * not expired. Whole-school HR, never their own (BR-PTS-39). The cancel and its "Redemption cancelled" ledger row are one
 * transaction under the person's ledger lock, then the redemption's row lock (the order redeem and grants use), so two
 * cancels at once refund once and a deliver at the same moment leaves one outcome. A declined receipt it still has goes
 * with it, its files after the commit.
 */
export async function cancelRedemption(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const parsed = cancelSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const [found] = await db.select({ teacherId: rewardRedemptions.teacherId }).from(rewardRedemptions)
    .where(eq(rewardRedemptions.id, id));
  if (!found) { res.status(404).json({ message: 'Redemption not found' }); return; }
  if (found.teacherId === req.user?.teacherId) { res.status(403).json({ message: OWN_REDEMPTION }); return; }
  // A name or nothing — never their email. Only HR's own screens get it; staff are never sent it (BR-PTS-84).
  const cancelledByName = (await nameOf(req.user!.id, '')) || null;
  const reason = parsed.data.reason;
  const today = todayISO();

  const outcome = await lockedTransaction(async (tx): Promise<Refusal | { label: string; points: number; files: string[] }> => {
    await lockTeacherLedger(tx, found.teacherId);
    const [r] = await tx.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, id)).for('update');
    if (!r) return refuse(404, 'Redemption not found');
    const refusal = cancelRefusal(r, today);
    if (refusal) {
      return refuse(409, refusal, r.status === 'cancelled'
        ? { cancelledByName: r.cancelledByName, cancelledAt: r.cancelledAt }
        : { deliveredByName: r.deliveredByName, deliveredAt: r.deliveredAt });
    }
    const declined = r.needsReceipt
      ? await tx.select({ id: rewardReceipts.id }).from(rewardReceipts).where(eq(rewardReceipts.redemptionId, id)).for('update')
      : [];
    const files = await deleteReceipts(tx, declined.map(d => d.id));
    const now = new Date();
    const { current } = await computeBalance(found.teacherId, tx);
    await tx.update(rewardRedemptions).set({
      // Its voucher code and instructions are void now — cleared, so they're never sent as if they could still be used.
      status: 'cancelled', voucherCode: null, instructions: null, cancelReason: reason, cancelledAt: now, cancelledByName, cancelledByUserId: req.user!.id, updatedAt: now,
    }).where(eq(rewardRedemptions.id, id));
    // Its cost back, as its own kind — never a grant, so not "earned" and not on the board (BR-PTS-9, 25).
    await tx.insert(pointsTransactions).values({
      id: randomUUID(),
      teacherId: found.teacherId,
      kind: 'refunded',
      label: r.label,
      delta: r.pointsSpent,
      balanceAfter: current + r.pointsSpent,
      date: today,
      ruleId: null,
      redemptionId: id,
      note: null,
      createdBy: req.user?.email ?? null,
      createdByName: cancelledByName,
      createdAt: now,
    });
    return { label: r.label, points: r.pointsSpent, files };
  });
  if ('status' in outcome) { res.status(outcome.status).json({ message: outcome.message, ...outcome.extra }); return; }
  removeReceiptFiles(outcome.files);

  await notifyOwner(teacherId => myRewardCancelledMessage({ teacherId, redemptionId: id, label: outcome.label, points: outcome.points, reason }),
    { teacherId: found.teacherId }, { actorUserId: req.user?.id ?? null });
  const [updated] = await db.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, id));
  res.json(withoutUserIds(updated));
}

// ── Using a received reward: the owner asks, whole-school HR approves or declines (points-rewards.md §6.21 to 6.24) ──────

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const askToUseSchema = z.object({
  /** The day they want to use it (e.g. the leave day), Malaysian; optional. Never on a receipt reward. */
  useOn: z.string().regex(DAY, 'Give the day as YYYY-MM-DD.')
    .refine(isRealDay, 'Give a real day.')
    .nullable().optional(),
  note: z.string().trim().max(500, 'Keep the note to 500 characters.').nullable().optional(),
  /** A receipt reward: the amount spent as typed ("12.50") and the date on the receipt; receiptProblem checks both. */
  spent: z.union([z.string().max(20), z.number()]).transform(v => String(v)).optional(),
  receiptDate: z.string().max(10).optional(),
});

/** Who acts, for the services: their sign-in, staff record and name or nothing — never their email. */
const actorOf = async (req: Request): Promise<Actor> =>
  ({ userId: req.user!.id, teacherId: req.user!.teacherId ?? null, name: (await nameOf(req.user!.id, '')) || null });

const send = (res: Response, r: Refusal) => res.status(r.status).json({ message: r.message, ...r.extra });

/**
 * The owner asks to use a delivered reward, by a day (optional) with a note (optional); a receipt reward as multipart, its
 * form in a `data` field and 1 to 3 files under `files`. HR is told.
 */
export async function askToUseReward(req: Request, res: Response): Promise<void> {
  const { teacherId, id } = req.params;
  const files = filesOf(req);
  const parsed = askToUseSchema.safeParse(formData(req) ?? {});
  if (!parsed.success) {
    discardUploads(files);
    res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Validation error', errors: parsed.error.issues });
    return;
  }
  const outcome = await askToUse(teacherId, id, {
    useOn: parsed.data.useOn ?? null, note: parsed.data.note || null, spent: parsed.data.spent, receiptDate: parsed.data.receiptDate,
  }, files, await actorOf(req));
  if ('message' in outcome) { send(res, outcome); return; }
  const receipts = await receiptsFor([outcome.redemption]);
  res.json(staffRedemptionView(req, outcome.redemption, todayISO(), receipts.get(id) ?? null));
}

/** The owner takes back their ask while it waits: it's theirs to use again — by its last day as before (no grace: their choice). */
export async function withdrawUseRequest(req: Request, res: Response): Promise<void> {
  const { teacherId, id } = req.params;
  const outcome = await withdrawUse(teacherId, id);
  if ('message' in outcome) { send(res, outcome); return; }
  const receipts = await receiptsFor([outcome]);
  res.json(staffRedemptionView(req, outcome, todayISO(), receipts.get(id) ?? null));
}

/** Whole-school HR approves the ask: it's used (final), a receipt reward's payment fixed. The owner is told. Never one's own. */
export async function approveRewardUse(req: Request, res: Response): Promise<void> {
  const outcome = await approveUse(await actorOf(req), req.params.id);
  if ('message' in outcome) { send(res, outcome); return; }
  res.json(withoutUserIds(outcome));
}

const declineUseSchema = z.object({ reason: reasonField });

/** Whole-school HR declines the ask, with why: back to delivered (ADR 0073 §7). The owner is told. Never one's own. */
export async function declineRewardUse(req: Request, res: Response): Promise<void> {
  const parsed = declineUseSchema.safeParse(req.body ?? {});
  if (!parsed.success) { res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Validation error', errors: parsed.error.issues }); return; }
  const outcome = await declineUse(await actorOf(req), req.params.id, parsed.data.reason);
  if ('message' in outcome) { send(res, outcome); return; }
  res.json(withoutUserIds(outcome));
}

// ── Paying a receipt reward, outside payroll (BR-PTS-320 to 323) ───────────────

const markPaidSchema = z.object({
  paidOn: z.string({ error: 'Add the date paid.' }).max(10),
  reference: z.string().max(200).nullable().optional(),
});

/** Whole-school HR marks an approved receipt reward paid: the date paid and an optional reference. Never one's own. */
export async function markRewardPaid(req: Request, res: Response): Promise<void> {
  const parsed = markPaidSchema.safeParse(req.body ?? {});
  if (!parsed.success) { res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Validation error', errors: parsed.error.issues }); return; }
  const outcome = await markPaid(await actorOf(req), req.params.id, { paidOn: parsed.data.paidOn, reference: parsed.data.reference ?? '' });
  if ('message' in outcome) { send(res, outcome); return; }
  res.json(withoutUserIds(outcome));
}

const markNotPaidSchema = z.object({ reason: reasonField });

/** Marked paid by mistake: whole-school HR marks it not paid, with why. The owner is told. Never one's own. */
export async function markRewardNotPaid(req: Request, res: Response): Promise<void> {
  const parsed = markNotPaidSchema.safeParse(req.body ?? {});
  if (!parsed.success) { res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Validation error', errors: parsed.error.issues }); return; }
  const outcome = await markNotPaid(await actorOf(req), req.params.id, parsed.data.reason);
  if ('message' in outcome) { send(res, outcome); return; }
  res.json(withoutUserIds(outcome));
}

/** A receipt reward's payment record, oldest first: kind, amount, paid on, reference, reason, by name, at. */
export async function listRewardPayments(req: Request, res: Response): Promise<void> {
  const rows = await paymentsOf(req.params.id);
  if (!rows) { res.status(404).json({ message: 'Redemption not found' }); return; }
  res.json(rows);
}

/**
 * One file of a reward receipt: the owner, whole-school HR or an admin (the route's selfOrWholeSchoolHr). The receipt must
 * be this person's and this redemption's, and still open (BR-PTS-319, 325); one 404 for every refusal.
 */
export async function getReceiptFile(req: Request, res: Response): Promise<void> {
  const { teacherId, id, receiptId, fileId } = req.params;
  const file = await openableReceiptFile(teacherId, id, receiptId, fileId);
  if (!file) { res.status(404).json({ message: 'File not found' }); return; }
  sendPrivateFile(res, REWARD_RECEIPTS_DIR, file.fileName, file.mime);
}

