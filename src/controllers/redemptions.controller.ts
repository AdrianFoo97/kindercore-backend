import { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { and, asc, count, desc, eq, inArray, isNotNull, min } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client.js';
import { pointsRewardItems, pointsTransactions, rewardRedemptions, teachers } from '../db/schema.js';
import { notify, notifyOwner } from '../services/notifications.service.js';
import {
  myRewardCancelledMessage, myRewardMessage, myRewardUseAnsweredMessage, rewardRedeemedMessage, rewardUseRequestedMessage,
} from '../services/notifications.logic.js';
import { DELIVERED_STATUSES, answerUseRefusal, askToUseRefusal, expiresAfterDecline, expiresOnFor, isExpired } from '../services/rewardUse.logic.js';
import { isCurrentStaff, lastWorkingDayOf } from '../services/staffAccess.service.js';
import { mayReadRecordOf } from '../middlewares/teamAccess.middleware.js';
import { nameOf } from '../services/userNames.service.js';
import { ensureTeacher, reasonField } from './pointsShared.js';
import { REQUEST_ID, computeBalance, lockTeacherLedger, refuse, requestIdUsed, sentBefore, todayISO, type Refusal } from '../services/pointsLedger.service.js';

// Rewards redeemed: the person's own list and one redemption, redeeming (the owner only), and HR moving one forward or
// cancelling it (BR-PTS-14, 25, 39, 40; ADR 0037). Split from points.controller.ts at B9.

export async function listRedemptions(req: Request, res: Response): Promise<void> {
  const { teacherId } = req.params;
  if (!(await ensureTeacher(teacherId, res))) return;
  const rows = await db.select().from(rewardRedemptions)
    .where(eq(rewardRedemptions.teacherId, teacherId))
    .orderBy(desc(rewardRedemptions.redeemedDate), desc(rewardRedemptions.createdAt));
  const today = todayISO();
  res.json(rows.map(r => staffRedemptionView(req, r, today)));
}

/** Not yet delivered or cancelled: what whole-school HR still has to deliver (BR-PTS-24). */
const OPEN_STATUSES = ['redeemed', 'pending'] as const;
/** Delivered and Cancelled come this many at a time, newest first. */
export const REDEMPTION_PAGE = 50;

const listQuery = z.object({
  // use: asked to use, waiting for HR's answer — all of it, oldest ask first, like open.
  view: z.enum(['open', 'use', 'delivered', 'cancelled']).default('open'),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
});

/**
 * Whole-school HR's redemptions list (B11; BR-PTS-24, 26 f, 37). Open: everything not yet delivered, oldest first, all
 * of it. Delivered / Cancelled: newest first, REDEMPTION_PAGE at a time (`nextOffset` null at the end). Each row names
 * the person, carries the RM value and their Last Working Day (the "Leaving on" flag), and says whether it's the
 * reader's own — which they may not move or cancel (BR-PTS-39). Never whose account delivered or cancelled it.
 */
export async function listAllRedemptions(req: Request, res: Response): Promise<void> {
  const parsed = listQuery.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ message: 'Validation error', errors: parsed.error.issues }); return; }
  const { view, offset } = parsed.data;
  const r = rewardRedemptions;
  const base = db.select({
    id: r.id, teacherId: r.teacherId, teacherName: teachers.name, resignedAt: teachers.resignedAt, isActive: teachers.isActive,
    rewardId: r.rewardId, label: r.label, icon: r.icon, pointsSpent: r.pointsSpent, rmValue: r.rmValue,
    status: r.status, voucherCode: r.voucherCode, redemptionCode: r.redemptionCode, instructions: r.instructions,
    redeemedDate: r.redeemedDate, createdAt: r.createdAt,
    deliveredAt: r.deliveredAt, deliveredByName: r.deliveredByName,
    cancelledAt: r.cancelledAt, cancelledByName: r.cancelledByName, cancelReason: r.cancelReason,
    expiresOn: r.expiresOn, useOn: r.useOn, useNote: r.useNote, useRequestedAt: r.useRequestedAt,
    useDeclineReason: r.useDeclineReason, usedAt: r.usedAt, usedByName: r.usedByName,
  }).from(r).leftJoin(teachers, eq(r.teacherId, teachers.id));

  const whole = view === 'open' || view === 'use';
  const rows = view === 'open'
    ? await base.where(inArray(r.status, [...OPEN_STATUSES])).orderBy(asc(r.redeemedDate), asc(r.createdAt), asc(r.id))
    : view === 'use'
      ? await base.where(eq(r.status, 'use_requested')).orderBy(asc(r.useRequestedAt), asc(r.id))
      // The id last: rows written in the same instant keep one order, so no page repeats or skips one. Delivered keeps
      // the ones asked to use or used since, so the list stays whole.
      : await base.where(view === 'delivered' ? inArray(r.status, [...DELIVERED_STATUSES]) : eq(r.status, view))
        .orderBy(...(view === 'delivered' ? [desc(r.deliveredAt)] : [desc(r.cancelledAt)]), desc(r.createdAt), desc(r.id))
        .limit(REDEMPTION_PAGE + 1).offset(offset);
  const more = !whole && rows.length > REDEMPTION_PAGE;
  const me = req.user?.teacherId ?? null;
  const today = todayISO();
  res.json({
    rows: rows.slice(0, whole ? rows.length : REDEMPTION_PAGE).map(({ resignedAt, isActive, ...row }) => ({
      ...row,
      expired: isExpired(row, today),
      // A cancelled reward's instructions go to nobody (AC-PTS-69), as its voucher code is cleared.
      instructions: row.status === 'cancelled' ? null : row.instructions,
      lastWorkingDay: lastWorkingDayOf(resignedAt),
      // No longer current staff (a removed record counts) — the one rule.
      hasLeft: !isCurrentStaff({ isActive: isActive ?? false, resignedAt }),
      isOwn: !!me && row.teacherId === me,
    })),
    nextOffset: more ? offset + REDEMPTION_PAGE : null,
  });
}

/**
 * What HR has to deliver, for the "To deliver" card (B11): how many, the oldest one's redeemed day, and how many belong to
 * someone with a Last Working Day saved — leaving or already left (BR-PTS-37, 111); and how many were asked to use.
 */
export async function redemptionSummary(_req: Request, res: Response): Promise<void> {
  const r = rewardRedemptions;
  const open = inArray(r.status, [...OPEN_STATUSES]);
  const [[all], [leavers], [asked]] = await Promise.all([
    db.select({ toDeliver: count(), oldest: min(r.redeemedDate) }).from(r).where(open),
    db.select({ forLeavers: count() }).from(r).innerJoin(teachers, eq(r.teacherId, teachers.id))
      .where(and(open, isNotNull(teachers.resignedAt))),
    db.select({ askedToUse: count() }).from(r).where(eq(r.status, 'use_requested')),
  ]);
  res.json({
    toDeliver: all?.toDeliver ?? 0, oldestRedeemedDate: all?.oldest ?? null, forLeavers: leavers?.forLeavers ?? 0,
    askedToUse: asked?.askedToUse ?? 0,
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
  res.json(staffRedemptionView(req, row, todayISO()));
}

type RedemptionRow = typeof rewardRedemptions.$inferSelect;

/**
 * A redemption as the staff pages get it — the owner, a manager in the line, HR or an admin reading the person's
 * Rewards (BR-PTS-26, 30, 66; ADR 0037). Never its RM value, who delivered or cancelled it, or their account; the
 * voucher code and HR's instructions only to its owner (BR-PTS-70), and to nobody once it's cancelled, as the code can
 * be spent. Never who approved its use either. The dates stay: Past rewards
 * shows and orders by them; `expired` is worked out from today. HR's own screens (moving one forward, cancelling) get the rest.
 */
function staffRedemptionView(req: Request, row: RedemptionRow, today: string) {
  const {
    rmValue: _rm, deliveredByName: _dn, cancelledByName: _cn, deliveredByUserId: _du, cancelledByUserId: _cu,
    usedByName: _un, usedByUserId: _uu, ...rest
  } = row;
  const view = { ...rest, expired: isExpired(row, today) };
  return row.teacherId === req.user?.teacherId && row.status !== 'cancelled'
    ? view
    : { ...view, voucherCode: null, instructions: null };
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

  const outcome = await db.transaction(async (tx): Promise<Refusal | Redeemed> => {
    await lockTeacherLedger(tx, teacherId);
    // Before every refusal below: a second send of a redeem that went through gets it back, as it is now (ADR 0047).
    const before = requestId ? await sentBefore(tx, requestId, teacherId) : null;
    if (before) {
      const row = 'row' in before ? before.row : null;
      if (!row || row.teacherId !== teacherId || row.kind !== 'redeemed' || !row.redemptionId) return requestIdUsed();
      const [earlier] = await tx.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, row.redemptionId));
      return earlier && earlier.rewardId === rewardId ? { repeated: true, redemption: earlier } : requestIdUsed();
    }
    // The reward's checks are under the lock too, so a send that waited here sees what the one before it did.
    const [item] = await tx.select().from(pointsRewardItems).where(eq(pointsRewardItems.id, rewardId));
    if (!item || !item.active) return refuse(404, 'It was taken off the list. Nothing was spent.');
    if (item.stock === 'out') return refuse(409, 'It has just sold out. Nothing was spent.');
    // Nobody pays a price they didn't see (BR-PTS-204), and it isn't reported as too few points.
    if (cost === undefined) return refuse(409, 'This page is out of date. Reload it and try again.');
    if (cost !== item.cost) {
      return refuse(409, `The price changed to ${item.cost.toLocaleString('en-MY')} pts. Nothing was spent.`, { code: 'PRICE_CHANGED' });
    }
    const { current } = await computeBalance(teacherId, tx);
    if (current < item.cost) return refuse(409, 'Your balance has changed. Nothing was spent.');
    // Read here, under the lock, so nothing after the commit can fail a redemption that was saved.
    const [person] = await tx.select({ name: teachers.name, resignedAt: teachers.resignedAt, isActive: teachers.isActive })
      .from(teachers).where(eq(teachers.id, teacherId));

    const redemption: RedemptionRow = {
      id: redemptionId, teacherId, rewardId: item.id, label: item.label, icon: item.icon, pointsSpent: item.cost,
      // Its value today, or none if HR hasn't set one yet (BR-PTS-15, 26).
      rmValue: item.rmValue,
      status: 'redeemed', voucherCode: null, redemptionCode, instructions: null, redeemedDate: today, createdAt: now, updatedAt: now,
      cancelReason: null, cancelledAt: null, cancelledByName: null, cancelledByUserId: null,
      deliveredAt: null, deliveredByName: null, deliveredByUserId: null,
      expiresOn: null, useOn: null, useNote: null, useRequestedAt: null, useDeclineReason: null, usedAt: null, usedByName: null, usedByUserId: null,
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
  if (!('who' in outcome)) { res.json({ ...staffRedemptionView(req, outcome.redemption, today), repeated: true }); return; }

  const { redemption, who } = outcome;
  // Whole-school HR is told, to deliver it — never the person who redeemed it (BR-PTS-24). notify never throws.
  await notify(rewardRedeemedMessage({
    redemptionId, name: who.name ?? 'A staff member', label: redemption.label, points: redemption.pointsSpent,
    lastWorkingDay: lastWorkingDayOf(who.resignedAt), hasLeft: !isCurrentStaff(who),
  }), { actorUserId: req.user!.id });
  // The reply is built from what was written, not read back, so a failed re-read can't turn a saved redemption into a 500.
  res.status(201).json(staffRedemptionView(req, redemption, today));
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
    // Its last day to use, copied now from the reward as it is today, so a later change to the reward never moves it.
    const useWithinDays = next === 'delivered'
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
    if (r.status === 'delivered' || r.status === 'use_requested' || r.status === 'used') {
      return refuse(409, 'This reward was already delivered, so it can’t be cancelled.', { deliveredByName: r.deliveredByName, deliveredAt: r.deliveredAt });
    }
    if (r.status === 'cancelled') {
      return refuse(409, 'This reward was already cancelled.', { cancelledByName: r.cancelledByName, cancelledAt: r.cancelledAt });
    }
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

// ── Using a received reward: the owner asks, whole-school HR approves or declines (points-rewards.md) ──────────────────
// No points move. Each step locks the row, so two answers at once leave one outcome.

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const askToUseSchema = z.object({
  /** The day they want to use it (e.g. the leave day), Malaysian; optional. */
  useOn: z.string().regex(DAY, 'Give the day as YYYY-MM-DD.')
    .refine(d => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d), 'Give a real day.')
    .nullable().optional(),
  note: z.string().trim().max(500, 'Keep the note to 500 characters.').nullable().optional(),
});

/** Nobody approves or declines their own ask, admins included. */
const OWN_USE = 'You can’t approve or decline your own reward — someone else in HR does.';
const NOT_FOUND = 'Redemption not found';

/** The owner asks to use a delivered reward, by a day (optional) with a note (optional). HR is told. */
export async function askToUseReward(req: Request, res: Response): Promise<void> {
  const { teacherId, id } = req.params;
  const parsed = askToUseSchema.safeParse(req.body ?? {});
  if (!parsed.success) { res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Validation error', errors: parsed.error.issues }); return; }
  const useOn = parsed.data.useOn ?? null;
  const note = parsed.data.note || null;
  const today = todayISO();
  const outcome = await db.transaction(async (tx): Promise<Refusal | RedemptionRow> => {
    const [r] = await tx.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, id)).for('update');
    // Someone else's reward answers as a missing one, so an id can't be probed.
    if (!r || r.teacherId !== teacherId) return refuse(404, NOT_FOUND);
    const refusal = askToUseRefusal(r, useOn, today);
    if (refusal) return refuse(r.status === 'delivered' && !isExpired(r, today) ? 400 : 409, refusal);
    const now = new Date();
    const next = { status: 'use_requested' as const, useOn, useNote: note, useRequestedAt: now, useDeclineReason: null, updatedAt: now };
    await tx.update(rewardRedemptions).set(next).where(eq(rewardRedemptions.id, id));
    return { ...r, ...next };
  });
  if ('message' in outcome) { res.status(outcome.status).json({ message: outcome.message, ...outcome.extra }); return; }
  const [who] = await db.select({ name: teachers.name }).from(teachers).where(eq(teachers.id, teacherId));
  await notify(rewardUseRequestedMessage({ redemptionId: id, name: who?.name ?? 'A staff member', label: outcome.label, useOn }),
    { actorUserId: req.user!.id });
  res.json(staffRedemptionView(req, outcome, today));
}

/** The owner takes back their ask while it waits: it's theirs to use again — by its last day as before (no grace: their choice). */
export async function withdrawUseRequest(req: Request, res: Response): Promise<void> {
  const { teacherId, id } = req.params;
  const outcome = await db.transaction(async (tx): Promise<Refusal | RedemptionRow> => {
    const [r] = await tx.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, id)).for('update');
    if (!r || r.teacherId !== teacherId) return refuse(404, NOT_FOUND);
    const refusal = answerUseRefusal(r.status);
    if (refusal) return refuse(409, refusal);
    const now = new Date();
    const next = { status: 'delivered' as const, useOn: null, useNote: null, useRequestedAt: null, updatedAt: now };
    await tx.update(rewardRedemptions).set(next).where(eq(rewardRedemptions.id, id));
    return { ...r, ...next };
  });
  if ('message' in outcome) { res.status(outcome.status).json({ message: outcome.message, ...outcome.extra }); return; }
  res.json(staffRedemptionView(req, outcome, todayISO()));
}

/** Whole-school HR approves the ask: it's used (final). The owner is told. Never one's own. */
export async function approveRewardUse(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const usedByName = (await nameOf(req.user!.id, '')) || null;
  const outcome = await db.transaction(async (tx): Promise<Refusal | RedemptionRow> => {
    const [r] = await tx.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, id)).for('update');
    if (!r) return refuse(404, NOT_FOUND);
    if (r.teacherId === req.user?.teacherId) return refuse(403, OWN_USE);
    const refusal = answerUseRefusal(r.status);
    if (refusal) return refuse(409, refusal, r.status === 'used' ? { usedByName: r.usedByName, usedAt: r.usedAt } : undefined);
    const now = new Date();
    const next = { status: 'used' as const, usedAt: now, usedByName, usedByUserId: req.user!.id, updatedAt: now };
    await tx.update(rewardRedemptions).set(next).where(eq(rewardRedemptions.id, id));
    return { ...r, ...next };
  });
  if ('message' in outcome) { res.status(outcome.status).json({ message: outcome.message, ...outcome.extra }); return; }
  await notifyOwner(teacherId => myRewardUseAnsweredMessage({ teacherId, redemptionId: id, label: outcome.label, approved: true }),
    { teacherId: outcome.teacherId }, { actorUserId: req.user?.id ?? null });
  res.json(withoutUserIds(outcome));
}

const declineUseSchema = z.object({ reason: reasonField });

/**
 * Whole-school HR declines the ask, with why: it goes back to delivered, the reason kept on it. The owner is told. Declined
 * after its last day, it was still asked in time: they get DECLINE_GRACE_DAYS from today to ask again.
 */
export async function declineRewardUse(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const parsed = declineUseSchema.safeParse(req.body ?? {});
  if (!parsed.success) { res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Validation error', errors: parsed.error.issues }); return; }
  const reason = parsed.data.reason;
  const outcome = await db.transaction(async (tx): Promise<Refusal | RedemptionRow> => {
    const [r] = await tx.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, id)).for('update');
    if (!r) return refuse(404, NOT_FOUND);
    if (r.teacherId === req.user?.teacherId) return refuse(403, OWN_USE);
    const refusal = answerUseRefusal(r.status);
    if (refusal) return refuse(409, refusal);
    const now = new Date();
    const next = {
      status: 'delivered' as const, useOn: null, useNote: null, useRequestedAt: null, useDeclineReason: reason,
      expiresOn: expiresAfterDecline(r.expiresOn, todayISO()), updatedAt: now,
    };
    await tx.update(rewardRedemptions).set(next).where(eq(rewardRedemptions.id, id));
    return { ...r, ...next };
  });
  if ('message' in outcome) { res.status(outcome.status).json({ message: outcome.message, ...outcome.extra }); return; }
  await notifyOwner(teacherId => myRewardUseAnsweredMessage({ teacherId, redemptionId: id, label: outcome.label, approved: false, reason }),
    { teacherId: outcome.teacherId }, { actorUserId: req.user?.id ?? null });
  res.json(withoutUserIds(outcome));
}
