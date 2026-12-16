import { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client.js';
import { isOwnTeacher } from '../middlewares/auth.middleware.js';
import {
  pointsEarningRules, pointsRewardItems, pointsTransactionChanges, pointsTransactions,
  rewardRedemptions, teacherRewardGoals, teachers, users,
} from '../db/schema.js';
import { standingsFor } from '../services/pointsStandings.service.js';
import { notifyOwner } from '../services/notifications.service.js';
import { myPointsCorrectedMessage, myPointsDeductedMessage, myPointsMessage, myRewardMessage } from '../services/notifications.logic.js';
import { hasLeft, malaysiaDate } from '../services/staffAccess.service.js';
import { mayReadRecordOf } from '../middlewares/teamAccess.middleware.js';
import {
  COST_MAX, GRANT_MAX, REASON_MAX, RULE_MAX, RULE_MIN, isAdjustment, kindForAdjustment, replayBalances, totalBalance,
  type BalanceTotals,
} from '../services/points.logic.js';
import { nameOf } from '../services/userNames.service.js';
import { patchOf } from '../validators/patchOf.js';

// ─────────────────────────────────────────────────────────────────────────────
// Points & Rewards. Points only ever move via a manual supervisor grant
// (inflow) or a reward redemption (outflow); there is no auto-earn.
// Earning rules are an admin-curated reference / grant-template list.
// ─────────────────────────────────────────────────────────────────────────────

// The kindergarten's calendar day (Malaysia, UTC+8) — a grant at 7am on the
// 1st belongs to the new month, not the old one as a UTC date would say.
const todayISO = () => malaysiaDate(new Date());

type Executor = Pick<typeof db, 'select'>;

// Balance is derived from the ledger — small per-teacher row counts make
// summing in JS fine and keeps a single source of truth.
async function computeBalance(teacherId: string, exec: Executor = db): Promise<BalanceTotals> {
  const rows = await exec.select().from(pointsTransactions)
    .where(eq(pointsTransactions.teacherId, teacherId));
  return totalBalance(rows, todayISO().slice(0, 7));
}

// Lock the teacher's row for the rest of the transaction, so two balance
// changes at once (a double-tapped Redeem, two HR grants) queue up instead
// of both reading — and spending — the same balance.
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
async function lockTeacherLedger(tx: Tx, teacherId: string): Promise<void> {
  await tx.select({ id: teachers.id }).from(teachers).where(eq(teachers.id, teacherId)).for('update');
}

async function ensureTeacher(teacherId: string, res: Response): Promise<boolean> {
  const [t] = await db.select().from(teachers).where(eq(teachers.id, teacherId));
  if (!t) { res.status(404).json({ message: 'Teacher not found' }); return false; }
  return true;
}

// ── Earning rules (admin global CRUD) ────────────────────────────────────────

// Staff read only what's live; Settings reads everything through the Whole-school HR "manage" routes (ADR 0037).
export async function listRules(_req: Request, res: Response): Promise<void> {
  const rows = await db.select().from(pointsEarningRules)
    .where(eq(pointsEarningRules.active, true))
    .orderBy(desc(pointsEarningRules.createdAt));
  res.json(rows);
}

export async function listAllRules(_req: Request, res: Response): Promise<void> {
  const rows = await db.select().from(pointsEarningRules)
    .orderBy(desc(pointsEarningRules.createdAt));
  res.json(rows);
}

const ruleSchema = z.object({
  icon: z.string().min(1).max(40),
  label: z.string().min(1).max(191),
  description: z.string().max(2000).nullable().optional(),
  amount: z.number().int().min(RULE_MIN).max(RULE_MAX),
  category: z.string().min(1).max(20).optional(),
  active: z.boolean().optional(),
});

export async function createRule(req: Request, res: Response): Promise<void> {
  const parsed = ruleSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const now = new Date();
  const id = randomUUID();
  await db.insert(pointsEarningRules).values({
    id,
    icon: parsed.data.icon,
    label: parsed.data.label,
    description: parsed.data.description ?? null,
    amount: parsed.data.amount,
    category: parsed.data.category ?? 'other',
    active: parsed.data.active ?? true,
    createdAt: now,
    updatedAt: now,
  });
  const [created] = await db.select().from(pointsEarningRules).where(eq(pointsEarningRules.id, id));
  res.status(201).json(created);
}

export async function updateRule(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const parsed = patchOf(ruleSchema).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const [existing] = await db.select().from(pointsEarningRules).where(eq(pointsEarningRules.id, id));
  if (!existing) { res.status(404).json({ message: 'Rule not found' }); return; }
  await db.update(pointsEarningRules).set({
    ...(parsed.data.icon !== undefined ? { icon: parsed.data.icon } : {}),
    ...(parsed.data.label !== undefined ? { label: parsed.data.label } : {}),
    ...(parsed.data.description !== undefined ? { description: parsed.data.description ?? null } : {}),
    ...(parsed.data.amount !== undefined ? { amount: parsed.data.amount } : {}),
    ...(parsed.data.category !== undefined ? { category: parsed.data.category } : {}),
    ...(parsed.data.active !== undefined ? { active: parsed.data.active } : {}),
    updatedAt: new Date(),
  }).where(eq(pointsEarningRules.id, id));
  const [updated] = await db.select().from(pointsEarningRules).where(eq(pointsEarningRules.id, id));
  res.json(updated);
}

export async function deleteRule(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  await db.delete(pointsEarningRules).where(eq(pointsEarningRules.id, id));
  res.json({ ok: true });
}

// ── Reward catalog (admin global CRUD) ───────────────────────────────────────

export async function listRewards(_req: Request, res: Response): Promise<void> {
  const rows = await db.select().from(pointsRewardItems)
    .where(eq(pointsRewardItems.active, true))
    .orderBy(desc(pointsRewardItems.createdAt));
  res.json(rows);
}

export async function listAllRewards(_req: Request, res: Response): Promise<void> {
  const rows = await db.select().from(pointsRewardItems)
    .orderBy(desc(pointsRewardItems.createdAt));
  res.json(rows);
}

const rewardSchema = z.object({
  icon: z.string().min(1).max(40),
  label: z.string().min(1).max(191),
  sub: z.string().max(191).nullable().optional(),
  cost: z.number().int().min(0).max(COST_MAX),
  stock: z.enum(['in', 'limited', 'out']).optional(),
  category: z.string().min(1).max(20).optional(),
  active: z.boolean().optional(),
});

export async function createReward(req: Request, res: Response): Promise<void> {
  const parsed = rewardSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const now = new Date();
  const id = randomUUID();
  await db.insert(pointsRewardItems).values({
    id,
    icon: parsed.data.icon,
    label: parsed.data.label,
    sub: parsed.data.sub ?? null,
    cost: parsed.data.cost,
    stock: parsed.data.stock ?? 'in',
    category: parsed.data.category ?? 'other',
    active: parsed.data.active ?? true,
    createdAt: now,
    updatedAt: now,
  });
  const [created] = await db.select().from(pointsRewardItems).where(eq(pointsRewardItems.id, id));
  res.status(201).json(created);
}

export async function updateReward(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const parsed = patchOf(rewardSchema).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const [existing] = await db.select().from(pointsRewardItems).where(eq(pointsRewardItems.id, id));
  if (!existing) { res.status(404).json({ message: 'Reward not found' }); return; }
  await db.update(pointsRewardItems).set({
    ...(parsed.data.icon !== undefined ? { icon: parsed.data.icon } : {}),
    ...(parsed.data.label !== undefined ? { label: parsed.data.label } : {}),
    ...(parsed.data.sub !== undefined ? { sub: parsed.data.sub ?? null } : {}),
    ...(parsed.data.cost !== undefined ? { cost: parsed.data.cost } : {}),
    ...(parsed.data.stock !== undefined ? { stock: parsed.data.stock } : {}),
    ...(parsed.data.category !== undefined ? { category: parsed.data.category } : {}),
    ...(parsed.data.active !== undefined ? { active: parsed.data.active } : {}),
    updatedAt: new Date(),
  }).where(eq(pointsRewardItems.id, id));
  const [updated] = await db.select().from(pointsRewardItems).where(eq(pointsRewardItems.id, id));
  res.json(updated);
}

export async function deleteReward(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  await db.delete(pointsRewardItems).where(eq(pointsRewardItems.id, id));
  res.json({ ok: true });
}

// ── The Leaderboard (points-rewards.md §6.5; ADR 0037) ───────────────────────
// This or last Malaysian month, as the person at :teacherId sees it. The rules live in pointsStandings.logic; only
// the top 5, the person’s own place and rises are sent. A drop shows only when the person themselves is looking.
export async function getStandings(req: Request, res: Response): Promise<void> {
  const { teacherId } = req.params;
  if (!(await ensureTeacher(teacherId, res))) return;
  const period = req.query.period === 'previous' ? 'previous' : 'current';
  res.json(await standingsFor(teacherId, period, req.user?.teacherId === teacherId));
}

// ── Teacher: balance + goal ──────────────────────────────────────────────────

export async function getTeacherPoints(req: Request, res: Response): Promise<void> {
  const { teacherId } = req.params;
  if (!(await ensureTeacher(teacherId, res))) return;
  const balance = await computeBalance(teacherId);
  const [goal] = await db.select().from(teacherRewardGoals)
    .where(eq(teacherRewardGoals.teacherId, teacherId));
  // pointsLastSeenAt drives the "new grants" banner on the Rewards
  // hub — earned transactions newer than this timestamp are "new".
  // Their name as the app calls them (My Profile's display name on their sign-in), else their full name.
  const [teacher] = await db.select({
    pointsLastSeenAt: teachers.pointsLastSeenAt, name: teachers.name, displayName: users.displayName,
  }).from(teachers).leftJoin(users, eq(users.teacherId, teachers.id)).where(eq(teachers.id, teacherId)).limit(1);
  res.json({
    balance,
    goal: goal ? { rewardId: goal.rewardId, setAt: goal.setAt } : null,
    pointsLastSeenAt: teacher?.pointsLastSeenAt ?? null,
    // Whose points — the view-only band names them when a manager or HR looks.
    name: teacher?.displayName || teacher?.name || null,
  });
}

// Acknowledge the points ledger — sets pointsLastSeenAt = now. The
// teacher's Rewards hub calls this when they tap "Got it" on the
// new-grants banner.
export async function markPointsSeen(req: Request, res: Response): Promise<void> {
  const { teacherId } = req.params;
  if (!(await ensureTeacher(teacherId, res))) return;
  const now = new Date();
  await db.update(teachers)
    .set({ pointsLastSeenAt: now, updatedAt: now })
    .where(eq(teachers.id, teacherId));
  res.json({ pointsLastSeenAt: now });
}

export async function listTransactions(req: Request, res: Response): Promise<void> {
  const { teacherId } = req.params;
  if (!(await ensureTeacher(teacherId, res))) return;
  const rows = await db.select().from(pointsTransactions)
    .where(eq(pointsTransactions.teacherId, teacherId))
    .orderBy(desc(pointsTransactions.date), desc(pointsTransactions.createdAt));
  // The person sees the reason, not who granted it or HR's internal note (ADR 0037); HR reading a team member's
  // history keeps both.
  res.json(isOwnTeacher(req) ? rows.map(r => ({ ...r, note: null, createdBy: null })) : rows);
}

// Manual supervisor grant / adjustment. A negative `amount` is a deduction — its own ledger kind, never counted as
// earned (BR-PTS-35). This is the only inflow path.
const adjustmentAmount = z.number().int().min(-GRANT_MAX).max(GRANT_MAX).refine(n => n !== 0, 'Amount cannot be zero');
const grantSchema = z.object({
  amount: adjustmentAmount,
  label: z.string().min(1).max(191),
  ruleId: z.string().max(36).nullable().optional(),
  note: z.string().max(2000).nullable().optional(),
});

export async function grantPoints(req: Request, res: Response): Promise<void> {
  const { teacherId } = req.params;
  // Who may grant, and never to themselves, is the route's pointsGranter() (BR-PTS-31, 32).
  const [person] = await db.select({ name: teachers.name, resignedAt: teachers.resignedAt })
    .from(teachers).where(eq(teachers.id, teacherId));
  if (!person) { res.status(404).json({ message: 'Teacher not found' }); return; }
  // No grants or deductions once their Last Working Day has passed (BR-PTS-50).
  if (hasLeft(person.resignedAt)) {
    res.status(403).json({ message: `${person.name} has left, so their points can’t change.` });
    return;
  }
  const parsed = grantSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const now = new Date();
  const id = randomUUID();
  const ok = await db.transaction(async (tx) => {
    await lockTeacherLedger(tx, teacherId);
    const { current } = await computeBalance(teacherId, tx);
    const balanceAfter = current + parsed.data.amount;
    if (balanceAfter < 0) return false;
    await tx.insert(pointsTransactions).values({
      id,
      teacherId,
      kind: kindForAdjustment(parsed.data.amount),
      label: parsed.data.label,
      delta: parsed.data.amount,
      balanceAfter,
      date: todayISO(),
      ruleId: parsed.data.ruleId ?? null,
      redemptionId: null,
      note: parsed.data.note ?? null,
      createdBy: req.user?.email ?? null,
      createdAt: now,
    });
    return true;
  });
  if (!ok) {
    res.status(400).json({ message: 'Adjustment would make the balance negative' });
    return;
  }
  const [created] = await db.select().from(pointsTransactions).where(eq(pointsTransactions.id, id));
  const { amount, label } = parsed.data;
  await notifyOwner(tid => (amount > 0
    ? myPointsMessage({ teacherId: tid, amount, label })
    : myPointsDeductedMessage({ teacherId: tid, amount: -amount, label })), { teacherId }, { actorUserId: req.user?.id ?? null });
  res.status(201).json(created);
}

// ── Correcting a grant or deduction (BR-PTS-8, 36) ──────────────────────────
// Whole-school HR with "Grant points" (the route's pointsCorrector), never on their own points. A reason is required; the
// change, its log row and every running balance it moves are one transaction under the person's ledger lock, so a
// redeem at the same moment can't spend points the correction takes away.

const reasonField = z.string({ error: 'Give a reason.' }).trim().min(1, 'Give a reason.').max(REASON_MAX);
const updateTxSchema = z.object({
  amount: adjustmentAmount.optional(),
  label: z.string().min(1).max(191).optional(),
  note: z.string().max(2000).nullable().optional(),
  reason: reasonField,
});
const removeTxSchema = z.object({ reason: reasonField });

type LedgerRow = typeof pointsTransactions.$inferSelect;
type Edit = { amount?: number; label?: string; note?: string | null };
type Refusal = { status: number; message: string };
type Changed = { before: LedgerRow; after: LedgerRow | null; changed: boolean };

async function changeAdjustment(req: Request, id: string, edit: Edit | 'remove', reason: string): Promise<Refusal | Changed> {
  const removing = edit === 'remove';
  const [found] = await db.select({ teacherId: pointsTransactions.teacherId }).from(pointsTransactions)
    .where(eq(pointsTransactions.id, id));
  if (!found) return { status: 404, message: 'Transaction not found' };
  if (found.teacherId === req.user?.teacherId) {
    return { status: 403, message: 'You can’t change your own points.' };
  }
  const [person] = await db.select({ name: teachers.name, resignedAt: teachers.resignedAt })
    .from(teachers).where(eq(teachers.id, found.teacherId));
  if (person && hasLeft(person.resignedAt)) {
    return { status: 403, message: `${person.name} has left, so their points can’t change.` };
  }
  // A name or nothing — never their email: the log is shown on screen.
  const changedByName = (await nameOf(req.user!.id, '')) || null;

  return db.transaction(async (tx): Promise<Refusal | Changed> => {
    await lockTeacherLedger(tx, found.teacherId);
    const rows = await tx.select().from(pointsTransactions).where(eq(pointsTransactions.teacherId, found.teacherId));
    const before = rows.find(r => r.id === id);
    if (!before) return { status: 404, message: 'Transaction not found' };
    if (before.redemptionId || !isAdjustment(before.kind)) {
      return { status: 400, message: `Only a grant or a deduction can be ${removing ? 'removed' : 'corrected'} here.` };
    }
    // The row's kind follows its sign, so an edit can't turn a grant into a deduction or back — remove it and add a new one.
    if (!removing && edit.amount !== undefined && kindForAdjustment(edit.amount) !== before.kind) {
      return { status: 400, message: before.kind === 'deducted'
        ? 'A deduction stays a deduction. Remove it and grant points instead.'
        : 'A grant stays a grant. Remove it and make a deduction instead.' };
    }
    const after: LedgerRow | null = removing ? null : {
      ...before,
      delta: edit.amount ?? before.delta,
      label: edit.label ?? before.label,
      note: edit.note !== undefined ? edit.note : before.note,
    };
    if (after && after.delta === before.delta && after.label === before.label && after.note === before.note) {
      return { before, after: before, changed: false };
    }
    // The balance as a whole never goes below zero (BR-PTS-3).
    const remaining = after ? rows.map(r => (r.id === id ? after : r)) : rows.filter(r => r.id !== id);
    if (remaining.reduce((sum, r) => sum + r.delta, 0) < 0) {
      return { status: 400, message: removing
        ? 'Removing this would take the balance below zero.'
        : 'This edit would take the balance below zero.' };
    }

    if (after) {
      await tx.update(pointsTransactions).set({ delta: after.delta, label: after.label, note: after.note })
        .where(eq(pointsTransactions.id, id));
    } else {
      await tx.delete(pointsTransactions).where(eq(pointsTransactions.id, id));
    }
    await tx.insert(pointsTransactionChanges).values({
      id: randomUUID(),
      transactionId: id,
      teacherId: before.teacherId,
      action: after ? 'corrected' : 'removed',
      oldDelta: before.delta,
      newDelta: after?.delta ?? null,
      oldLabel: before.label,
      newLabel: after?.label ?? null,
      reason,
      changedByUserId: req.user?.id ?? null,
      changedByName,
      changedAt: new Date(),
    });
    // Every running balance from the change on, worked out again (BR-PTS-8).
    for (const row of replayBalances(remaining)) {
      await tx.update(pointsTransactions).set({ balanceAfter: row.balanceAfter }).where(eq(pointsTransactions.id, row.id));
    }
    return { before, after, changed: true };
  });
}

/** Tell the person what changed and why — only what they can see: the amount or the reason shown (BR-PTS-36). */
async function notifyCorrection(req: Request, { before, after }: Changed, reason: string): Promise<void> {
  if (after && after.delta === before.delta && after.label === before.label) return;
  await notifyOwner(teacherId => myPointsCorrectedMessage({
    teacherId, label: after?.label ?? before.label, before: before.delta, after: after?.delta ?? null, reason,
  }), { teacherId: before.teacherId }, { actorUserId: req.user?.id ?? null });
}

export async function updateTransaction(req: Request, res: Response): Promise<void> {
  const parsed = updateTxSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const { reason, ...edit } = parsed.data;
  const result = await changeAdjustment(req, req.params.id, edit, reason);
  if ('status' in result) { res.status(result.status).json({ message: result.message }); return; }
  if (result.changed) await notifyCorrection(req, result, reason);
  const [updated] = await db.select().from(pointsTransactions).where(eq(pointsTransactions.id, req.params.id));
  res.json(updated);
}

export async function removeTransaction(req: Request, res: Response): Promise<void> {
  const parsed = removeTxSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const result = await changeAdjustment(req, req.params.id, 'remove', parsed.data.reason);
  if ('status' in result) { res.status(result.status).json({ message: result.message }); return; }
  await notifyCorrection(req, result, parsed.data.reason);
  res.json({ ok: true });
}

/** The correction log for one person, newest first (BR-PTS-36): Whole-school HR and admins (the route). */
export async function listTransactionChanges(req: Request, res: Response): Promise<void> {
  const { teacherId } = req.params;
  if (!(await ensureTeacher(teacherId, res))) return;
  // Only what the log shows — not the ids behind it.
  const rows = await db.select({
    id: pointsTransactionChanges.id,
    action: pointsTransactionChanges.action,
    oldDelta: pointsTransactionChanges.oldDelta,
    newDelta: pointsTransactionChanges.newDelta,
    oldLabel: pointsTransactionChanges.oldLabel,
    newLabel: pointsTransactionChanges.newLabel,
    reason: pointsTransactionChanges.reason,
    changedByName: pointsTransactionChanges.changedByName,
    changedAt: pointsTransactionChanges.changedAt,
  }).from(pointsTransactionChanges)
    .where(eq(pointsTransactionChanges.teacherId, teacherId))
    .orderBy(desc(pointsTransactionChanges.changedAt));
  res.json(rows);
}

// ── Teacher: rewards / redemptions ───────────────────────────────────────────

export async function listRedemptions(req: Request, res: Response): Promise<void> {
  const { teacherId } = req.params;
  if (!(await ensureTeacher(teacherId, res))) return;
  const rows = await db.select().from(rewardRedemptions)
    .where(eq(rewardRedemptions.teacherId, teacherId))
    .orderBy(desc(rewardRedemptions.redeemedDate), desc(rewardRedemptions.createdAt));
  res.json(rows.map(r => ownView(req, r)));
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
  res.json(ownView(req, row));
}

/**
 * A voucher code can be spent, so only its owner gets it here — a manager or HR looking at the person's rewards sees
 * the rest (BR-PTS-33; ADR 0037). HR's delivery list (`listAllRedemptions`, whole-school HR) keeps it: HR types it.
 */
function ownView<T extends { teacherId: string; voucherCode: string | null }>(req: Request, row: T): T {
  return row.teacherId === req.user?.teacherId ? row : { ...row, voucherCode: null };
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
      createdAt: now,
    });
    return true;
  });
  if (!ok) { res.status(409).json({ message: 'Not enough points' }); return; }

  const [created] = await db.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, redemptionId));
  res.status(201).json(created);
}

// Admin fulfilment — move status forward, attach voucher / instructions.
const fulfilSchema = z.object({
  status: z.enum(['redeemed', 'pending', 'delivered']).optional(),
  voucherCode: z.string().max(60).nullable().optional(),
  instructions: z.string().max(2000).nullable().optional(),
});

export async function updateRedemption(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const parsed = fulfilSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const [existing] = await db.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, id));
  if (!existing) { res.status(404).json({ message: 'Redemption not found' }); return; }
  // redeemed → pending → delivered, forward only: a delivered reward was
  // handed over, so it can't quietly go back into the teacher's account.
  const ORDER = ['redeemed', 'pending', 'delivered'];
  if (parsed.data.status !== undefined && ORDER.indexOf(parsed.data.status) < ORDER.indexOf(existing.status)) {
    res.status(400).json({ message: 'A redemption can only move forward (redeemed → pending → delivered).' });
    return;
  }
  await db.update(rewardRedemptions).set({
    ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
    ...(parsed.data.voucherCode !== undefined ? { voucherCode: parsed.data.voucherCode ?? null } : {}),
    ...(parsed.data.instructions !== undefined ? { instructions: parsed.data.instructions ?? null } : {}),
    updatedAt: new Date(),
  }).where(eq(rewardRedemptions.id, id));
  const [updated] = await db.select().from(rewardRedemptions).where(eq(rewardRedemptions.id, id));
  if (updated.status === 'delivered' && existing.status !== 'delivered') {
    await notifyOwner(teacherId => myRewardMessage({ teacherId, label: updated.label }), { teacherId: updated.teacherId }, { actorUserId: req.user?.id ?? null });
  }
  res.json(updated);
}

// ── Teacher: goal ────────────────────────────────────────────────────────────

const goalSchema = z.object({ rewardId: z.string().min(1).max(36) });

export async function setGoal(req: Request, res: Response): Promise<void> {
  const { teacherId } = req.params;
  if (!(await ensureTeacher(teacherId, res))) return;
  const parsed = goalSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const [item] = await db.select().from(pointsRewardItems)
    .where(eq(pointsRewardItems.id, parsed.data.rewardId));
  if (!item || !item.active) { res.status(404).json({ message: 'Reward not available' }); return; }

  const now = new Date();
  const setAt = todayISO();
  // One statement, so a double tap (two at once) sets the goal twice instead of the second insert failing.
  await db.insert(teacherRewardGoals)
    .values({ teacherId, rewardId: parsed.data.rewardId, setAt, updatedAt: now })
    .onDuplicateKeyUpdate({ set: { rewardId: parsed.data.rewardId, setAt, updatedAt: now } });
  res.json({ rewardId: parsed.data.rewardId, setAt });
}

export async function clearGoal(req: Request, res: Response): Promise<void> {
  const { teacherId } = req.params;
  await db.delete(teacherRewardGoals).where(eq(teacherRewardGoals.teacherId, teacherId));
  res.json({ ok: true });
}
