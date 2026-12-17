import { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client.js';
import { pointsRewardItems, pointsTransactions, rewardRedemptions, teachers } from '../db/schema.js';
import { notifyOwner } from '../services/notifications.service.js';
import { myRewardCancelledMessage, myRewardMessage } from '../services/notifications.logic.js';
import { mayReadRecordOf } from '../middlewares/teamAccess.middleware.js';
import { nameOf } from '../services/userNames.service.js';
import {
  computeBalance, ensureTeacher, lockTeacherLedger, reasonField, refuse, todayISO, type Refusal,
} from './pointsShared.js';

// Rewards redeemed: the person's own list and one redemption, redeeming (the owner only), and HR moving one forward or
// cancelling it (BR-PTS-14, 25, 39, 40; ADR 0037). Split from points.controller.ts at B9.

export async function listRedemptions(req: Request, res: Response): Promise<void> {
  const { teacherId } = req.params;
  if (!(await ensureTeacher(teacherId, res))) return;
  const rows = await db.select().from(rewardRedemptions)
    .where(eq(rewardRedemptions.teacherId, teacherId))
    .orderBy(desc(rewardRedemptions.redeemedDate), desc(rewardRedemptions.createdAt));
  res.json(rows.map(r => staffRedemptionView(req, r)));
}

// Admin workbench — every redemption across all teachers, newest
// first, each carrying the teacher's name so HR can fulfil without a
// per-teacher drill-down.
export async function listAllRedemptions(_req: Request, res: Response): Promise<void> {
  const rows = await db.select({
    id: rewardRedemptions.id,
    teacherId: rewardRedemptions.teacherId,
    teacherName: teachers.name,
    rewardId: rewardRedemptions.rewardId,
    label: rewardRedemptions.label,
    icon: rewardRedemptions.icon,
    pointsSpent: rewardRedemptions.pointsSpent,
    status: rewardRedemptions.status,
    voucherCode: rewardRedemptions.voucherCode,
    redemptionCode: rewardRedemptions.redemptionCode,
    instructions: rewardRedemptions.instructions,
    redeemedDate: rewardRedemptions.redeemedDate,
  })
    .from(rewardRedemptions)
    .leftJoin(teachers, eq(rewardRedemptions.teacherId, teachers.id))
    .orderBy(desc(rewardRedemptions.redeemedDate), desc(rewardRedemptions.createdAt));
  res.json(rows);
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
  res.json(staffRedemptionView(req, row));
}

type RedemptionRow = typeof rewardRedemptions.$inferSelect;

/**
 * A redemption as the staff pages get it — the owner, a manager in the line, HR or an admin reading the person's
 * Rewards (BR-PTS-26, 30, 66; ADR 0037). Never its RM value, who delivered or cancelled it, or their account; the
 * voucher code and HR's instructions only to its owner (BR-PTS-70), and to nobody once it's cancelled, as the code can
 * be spent. The dates stay: Past rewards
 * shows and orders by them. HR's own screens (moving one forward, cancelling) get the rest.
 */
function staffRedemptionView(req: Request, row: RedemptionRow) {
  const {
    rmValue: _rm, deliveredByName: _dn, cancelledByName: _cn, deliveredByUserId: _du, cancelledByUserId: _cu, ...rest
  } = row;
  return row.teacherId === req.user?.teacherId && row.status !== 'cancelled'
    ? rest
    : { ...rest, voucherCode: null, instructions: null };
}

/** Whose account delivered or cancelled a reward stays on the server — HR's answers included. */
function withoutUserIds<T extends { deliveredByUserId?: string | null; cancelledByUserId?: string | null }>(row: T): Omit<T, 'deliveredByUserId' | 'cancelledByUserId'> {
  const { deliveredByUserId: _d, cancelledByUserId: _c, ...rest } = row;
  return rest;
}

const redeemSchema = z.object({ rewardId: z.string().min(1).max(36) });

export async function redeemReward(req: Request, res: Response): Promise<void> {
  const { teacherId } = req.params;
  if (!(await ensureTeacher(teacherId, res))) return;
  const parsed = redeemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const [item] = await db.select().from(pointsRewardItems)
    .where(eq(pointsRewardItems.id, parsed.data.rewardId));
  if (!item || !item.active) { res.status(404).json({ message: 'Reward not available' }); return; }
  if (item.stock === 'out') { res.status(409).json({ message: 'Reward is out of stock' }); return; }

  const now = new Date();
  const today = todayISO();
  const redemptionId = randomUUID();
  // No voucher code or instructions yet: HR types the real ones when it's delivered (BR-PTS-40).
  const redemptionCode = `RDM-${today.replace(/-/g, '').slice(2)}-${redemptionId.slice(0, 4).toUpperCase()}`;
  // The person themselves wrote this row (only the owner redeems): a name or nothing, never their email.
  const createdByName = (await nameOf(req.user!.id, '')) || null;

  const ok = await db.transaction(async (tx) => {
    await lockTeacherLedger(tx, teacherId);
    const { current } = await computeBalance(teacherId, tx);
    if (current < item.cost) return false;

    await tx.insert(rewardRedemptions).values({
      id: redemptionId,
      teacherId,
      rewardId: item.id,
      label: item.label,
      icon: item.icon,
      pointsSpent: item.cost,
      // Its value today, or none if HR hasn't set one yet (BR-PTS-15, 26).
      rmValue: item.rmValue,
      status: 'redeemed',
      voucherCode: null,
      redemptionCode,
      instructions: null,
      redeemedDate: today,
      createdAt: now,
      updatedAt: now,
    });

    await tx.insert(pointsTransactions).values({
      id: randomUUID(),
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
    return true;
  });
  if (!ok) { res.status(409).json({ message: 'Not enough points' }); return; }

  const [created] = await db.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, redemptionId));
  res.status(201).json(staffRedemptionView(req, created));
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
    if (r.status === 'delivered') {
      return refuse(409, 'This reward was already delivered.', { deliveredByName: r.deliveredByName, deliveredAt: r.deliveredAt });
    }
    if (r.status === 'cancelled') return refuse(409, 'This reward was cancelled.', { cancelledByName: r.cancelledByName, cancelledAt: r.cancelledAt });
    if (next === r.status) return refuse(409, `This reward is already ${STATUS_WORD[next]}.`);
    if (next !== undefined && STATUS_ORDER.indexOf(next) < STATUS_ORDER.indexOf(r.status)) {
      return refuse(400, 'A redemption can only move forward (redeemed → pending → delivered).');
    }
    const now = new Date();
    await tx.update(rewardRedemptions).set({
      ...(next !== undefined ? { status: next } : {}),
      ...(parsed.data.voucherCode !== undefined ? { voucherCode: parsed.data.voucherCode ?? null } : {}),
      ...(parsed.data.instructions !== undefined ? { instructions: parsed.data.instructions ?? null } : {}),
      ...(next === 'delivered' ? { deliveredAt: now, deliveredByName, deliveredByUserId: req.user!.id } : {}),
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
 * Cancel a redemption that is In wallet or Pending (BR-PTS-25): whole-school HR, never their own (BR-PTS-39). The
 * cancel and its "Redemption cancelled" ledger row are one transaction under the person's ledger lock, then the
 * redemption's row lock (the order redeem and grants use), so two cancels at once refund once and a deliver at the same
 * moment leaves one outcome.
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

  const outcome = await db.transaction(async (tx): Promise<Refusal | { label: string; points: number }> => {
    await lockTeacherLedger(tx, found.teacherId);
    const [r] = await tx.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, id)).for('update');
    if (!r) return refuse(404, 'Redemption not found');
    if (r.status === 'delivered') {
      return refuse(409, 'This reward was already delivered, so it can’t be cancelled.', { deliveredByName: r.deliveredByName, deliveredAt: r.deliveredAt });
    }
    if (r.status === 'cancelled') {
      return refuse(409, 'This reward was already cancelled.', { cancelledByName: r.cancelledByName, cancelledAt: r.cancelledAt });
    }
    const now = new Date();
    const { current } = await computeBalance(found.teacherId, tx);
    await tx.update(rewardRedemptions).set({
      // Its voucher code is void now — cleared, so it's never sent as if it could still be used.
      status: 'cancelled', voucherCode: null, cancelReason: reason, cancelledAt: now, cancelledByName, cancelledByUserId: req.user!.id, updatedAt: now,
    }).where(eq(rewardRedemptions.id, id));
    // Its cost back, as its own kind — never a grant, so not "earned" and not on the board (BR-PTS-9, 25).
    await tx.insert(pointsTransactions).values({
      id: randomUUID(),
      teacherId: found.teacherId,
      kind: 'refunded',
      label: r.label,
      delta: r.pointsSpent,
      balanceAfter: current + r.pointsSpent,
      date: todayISO(),
      ruleId: null,
      redemptionId: id,
      note: null,
      createdBy: req.user?.email ?? null,
      createdByName: cancelledByName,
      createdAt: now,
    });
    return { label: r.label, points: r.pointsSpent };
  });
  if ('status' in outcome) { res.status(outcome.status).json({ message: outcome.message, ...outcome.extra }); return; }

  await notifyOwner(teacherId => myRewardCancelledMessage({ teacherId, redemptionId: id, label: outcome.label, points: outcome.points, reason }),
    { teacherId: found.teacherId }, { actorUserId: req.user?.id ?? null });
  const [updated] = await db.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, id));
  res.json(withoutUserIds(updated));
}
