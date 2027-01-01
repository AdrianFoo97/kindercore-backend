import { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { and, asc, desc, eq, getTableColumns } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client.js';
import { isOwnTeacher } from '../middlewares/auth.middleware.js';
import {
  pointsEarningRules, pointsRewardItems, pointsTransactionChanges, pointsTransactions, positions, teachers, users,
} from '../db/schema.js';
import { standingsFor } from '../services/pointsStandings.service.js';
import { boardPhoto, withBoardPhotos } from '../services/boardPhotos.service.js';
import { knownForOf } from '../services/strengths.service.js';
import { readCoreValues } from '../services/coreValues.service.js';
import { grantValuesWithIcons } from '../services/coreValues.logic.js';
import {
  createEarningRule, createRewardItem, managedRewards, managedRules, setMissingRmValues, setSuggestedCosts, staffRewards, staffRules, updateEarningRule,
  updateRewardItem, type MissingRmValue, type ShownCost, type RewardFields, type RuleSave,
} from '../services/pointsSettings.service.js';
import { staffPointsFor } from '../services/pointsStaff.service.js';
import { notifyOwner } from '../services/notifications.service.js';
import { myPointsCorrectedMessage, myPointsDeductedMessage, myPointsMessage } from '../services/notifications.logic.js';
import { isCurrentStaff, lastWorkingDayOf } from '../services/staffAccess.service.js';
import { isWholeSchoolHr } from '../middlewares/teamAccess.middleware.js';
import { pointsActorOf, pointsTargetOf } from '../services/pointsAccess.service.js';
import { readBranches } from '../services/branches.service.js';
import { parseList } from '../utils/jsonList.js';
import {
  COST_MAX, GRANT_MAX, RULE_MAX, RULE_MIN, firstVersions, isAdjustment, isRmValue, kindForAdjustment, pointsChangeRefusal,
  pointsRefusalOf, replayBalances,
} from '../services/points.logic.js';
import { REQUEST_ID, computeBalance, lockTeacherLedger, type Refusal } from '../services/pointsLedger.service.js';
import { receivedOfRule, receivedThisMonth, writeGrant } from '../services/pointsGrant.service.js';
import { freedCount } from '../services/rewardUse.service.js';
import { ensureTeacher, reasonField } from './pointsShared.js';
import { nameOf } from '../services/userNames.service.js';
import { patchOf } from '../validators/patchOf.js';
import { REQUEST_LIMIT_MAX, REQUEST_LIMIT_MIN } from '../services/pointsRequests.logic.js';

// ─────────────────────────────────────────────────────────────────────────────
// Points & Rewards. Points only ever move via a manual supervisor grant
// (inflow) or a reward redemption (outflow); there is no auto-earn.
// Earning rules are an admin-curated reference / grant-template list.
// ─────────────────────────────────────────────────────────────────────────────

// ── Earning rules (admin global CRUD) ────────────────────────────────────────

// Staff read only what's live; Settings reads everything through the Whole-school HR "manage" routes (ADR 0037).
export async function listRules(_req: Request, res: Response): Promise<void> {
  res.json(await staffRules());
}

export async function listAllRules(_req: Request, res: Response): Promise<void> {
  res.json(await managedRules());
}

// A request limit: 1 to 31 a month, or null for no limit (ADR 0049).
const requestLimitField = z.number().int().min(REQUEST_LIMIT_MIN).max(REQUEST_LIMIT_MAX).nullable().optional();

const ruleSchema = z.object({
  icon: z.string().min(1).max(40),
  label: z.string().min(1).max(191),
  // Optional Chinese name (ADR 0099 §1); blank is stored as none.
  labelZh: z.string().max(191, 'Keep the Chinese name to 191 characters.').nullable().optional()
    .transform(v => (v === undefined ? undefined : v?.trim() || null)),
  description: z.string().max(2000).nullable().optional(),
  amount: z.number().int().min(RULE_MIN).max(RULE_MAX),
  coreValueIds: z.array(z.string().min(1).max(36)).max(100).optional(),
  staffCanRequest: z.boolean().optional(),
  requestLimit: requestLimitField,
  // For themselves, with its own limit (ADR 0055).
  staffCanRequestSelf: z.boolean().optional(),
  selfRequestLimit: requestLimitField,
  // The most times one person may be given it in a Malaysian month, however it happens (ADR 0071).
  receiveLimit: requestLimitField,
  // A nomination under it needs a file (ADR 0081).
  evidenceRequired: z.boolean().optional(),
  active: z.boolean().optional(),
});

export async function createRule(req: Request, res: Response): Promise<void> {
  const parsed = ruleSchema.safeParse(req.body);
  if (!parsed.success) { sendRuleInvalid(res, parsed.error.issues); return; }
  sendSavedRule(res, await createEarningRule(parsed.data), 201);
}

export async function updateRule(req: Request, res: Response): Promise<void> {
  const parsed = patchOf(ruleSchema).safeParse(req.body);
  if (!parsed.success) { sendRuleInvalid(res, parsed.error.issues); return; }
  sendSavedRule(res, await updateEarningRule(req.params.id, parsed.data), 200);
}

/** A rule that can't be saved. The Chinese name's limit says so in words (ADR 0099 §1); the rest as before. */
function sendRuleInvalid(res: Response, issues: z.core.$ZodIssue[]): void {
  const zh = issues.find(i => i.path[0] === 'labelZh');
  if (zh) { res.status(400).json({ message: zh.message }); return; }
  res.status(400).json({ message: 'Validation error', errors: issues });
}

function sendSavedRule(res: Response, result: RuleSave, status: 200 | 201): void {
  if (!result) { res.status(404).json({ message: 'Rule not found' }); return; }
  if ('goneCoreValueIds' in result) {
    res.status(409).json({
      code: 'CORE_VALUES_GONE', coreValueIds: result.goneCoreValueIds,
      message: 'A core value you chose was removed. Choose again. Nothing was saved.',
    });
    return;
  }
  res.status(status).json(result.rule);
}

export async function deleteRule(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  await db.delete(pointsEarningRules).where(eq(pointsEarningRules.id, id));
  res.json({ ok: true });
}

// ── Reward catalog (admin global CRUD) ───────────────────────────────────────

export async function listRewards(_req: Request, res: Response): Promise<void> {
  res.json(await staffRewards());
}

export async function listAllRewards(_req: Request, res: Response): Promise<void> {
  res.json(await managedRewards());
}

const rewardSchema = z.object({
  icon: z.string().min(1).max(40),
  label: z.string().min(1).max(191),
  sub: z.string().max(191).nullable().optional(),
  cost: z.number().int().min(0).max(COST_MAX),
  stock: z.enum(['in', 'limited', 'out']).optional(),
  category: z.string().min(1).max(20).optional(),
  active: z.boolean().optional(),
  /** Days a received one may be used within, from delivery; null = no limit. */
  useWithinDays: z.number().int().min(1, 'Use within is 1 to 3,650 days.').max(3650, 'Use within is 1 to 3,650 days.').nullable().optional(),
  // The three switches (ADR 0073): HR's OK to use (on when left out on a new reward), ready at once, needs a receipt.
  needsUseApproval: z.boolean().optional(),
  readyAtOnce: z.boolean().optional(),
  needsReceipt: z.boolean().optional(),
});
// The RM value as typed ("15", "15.5") or a number: kept as typed, refused when it isn't RM 0.00 or more with 2 decimals at most.
const rmValueField = z.union([z.string(), z.number()]).transform(v => String(v).trim())
  .refine(isRmValue, 'Give the RM value as RM 0.00 or more, with at most 2 decimals.');
// On an edit, null (a cleared RM value) is only taken with "No money value" ticked in the same save; alone it's refused (never blanked).
const clearedOnlyWithTick = (r: { rmValue?: string | null; noMoneyValue?: boolean }) => r.rmValue !== null || r.noMoneyValue === true;
const CLEARED_ISSUE = { message: 'Give the RM value as RM 0.00 or more, with at most 2 decimals.', path: ['rmValue'] };
// A new reward needs one unless ticked "No money value" (ADR 0098 §5); an edit may leave it out (a reward made before B9
// saves without one). Only the tick clears it.
const newRewardSchema = rewardSchema.extend({ rmValue: rmValueField.nullable().optional(), noMoneyValue: z.boolean().optional() })
  // One reason only: this check also refuses a cleared RM value without the tick.
  .refine(r => r.noMoneyValue || r.rmValue != null, { message: 'Give the RM value, or tick No money value.', path: ['rmValue'] });
// Switching HR's OK off carries the number of redeemed ones it frees, as confirmed (ADR 0073 §2).
const rewardPatchSchema = patchOf(rewardSchema).extend({ rmValue: rmValueField.nullable().optional(), noMoneyValue: z.boolean().optional(), expectedFreed: z.number().int().min(0).max(1_000_000).optional() })
  .refine(clearedOnlyWithTick, CLEARED_ISSUE);

export async function createReward(req: Request, res: Response): Promise<void> {
  const parsed = newRewardSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const saved = await createRewardItem(parsed.data as RewardFields);
  if ('message' in saved) { res.status(saved.status).json({ message: saved.message, ...saved.extra }); return; }
  const [created] = await managedRewards(saved.id);
  res.status(201).json(created);
}

export async function updateReward(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const parsed = rewardPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const { expectedFreed, ...patch } = parsed.data;
  const refused = await updateRewardItem(id, { ...patch, ...(patch.sub !== undefined ? { sub: patch.sub ?? null } : {}) } as Partial<RewardFields>, expectedFreed);
  if (refused) { res.status(refused.status).json({ message: refused.message, ...refused.extra }); return; }
  const [updated] = await managedRewards(id);
  if (!updated) { res.status(404).json({ message: 'Reward not found' }); return; }
  res.json(updated);
}

const missingRmValuesSchema = z.object({
  values: z.array(z.object({ id: z.string().min(1).max(36), rmValue: rmValueField })).min(1).max(500)
    .refine(list => new Set(list.map(v => v.id)).size === list.length, 'Each reward can be listed only once.'),
});

/** Settings → Rewards → Set RM values: only for rewards that have none yet; `kept` and `gone` say which weren't saved. */
export async function setRmValues(req: Request, res: Response): Promise<void> {
  const parsed = missingRmValuesSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  // Zod types a transformed field as optional while the project isn't in strict mode; the schema does require it.
  res.json(await setMissingRmValues(parsed.data.values as MissingRmValue[]));
}

const suggestedCostsSchema = z.object({
  rewards: z.array(z.object({ id: z.string().min(1).max(36), cost: z.number().int().min(0).max(10_000_000), suggested: z.number().int().min(0).max(10_000_000) })).min(1).max(500)
    .refine(list => new Set(list.map(v => v.id)).size === list.length, 'Each reward can be listed only once.'),
});

/** Settings → Rewards → Update costs: moves only the costs HR confirmed, while each is still the one HR saw. */
export async function setSuggestedRewardCosts(req: Request, res: Response): Promise<void> {
  const parsed = suggestedCostsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  res.json(await setSuggestedCosts(parsed.data.rewards as ShownCost[]));
}

/** How many redeemed ones switching this reward's HR's OK off would free now, for the confirm (ADR 0073 §2). */
export async function getFreedByUseApprovalOff(req: Request, res: Response): Promise<void> {
  const count = await freedCount(req.params.id);
  if (count === null) { res.status(404).json({ message: 'Reward not found' }); return; }
  res.json({ count });
}

export async function deleteReward(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  await db.delete(pointsRewardItems).where(eq(pointsRewardItems.id, id));
  res.json({ ok: true });
}

// ── The Leaderboard (points-rewards.md §6.5; ADR 0037) ───────────────────────
// This Malaysian month or all time, as the person at :teacherId sees it. The rules live in pointsStandings.logic; only
// the top 4, the person’s own place and rises are sent. A drop shows only when the person themselves is looking.
export async function getStandings(req: Request, res: Response): Promise<void> {
  const { teacherId } = req.params;
  if (!(await ensureTeacher(teacherId, res))) return;
  const period = req.query.period === 'all' ? 'all' : 'current';
  const board = await standingsFor(teacherId, period, req.user!.teacherId === teacherId);
  const withPhotos = await withBoardPhotos(board, req.user!.id);
  // "Known for ⟨value⟩" on the podium, the rows and Your place — never on climbers (BR-PTS-196). Only the people the
  // board shows; knownForOf leaves out anyone who has left (BR-PTS-197, 198). The ranking never reads it.
  const knownFor = await knownForOf([...new Set([...withPhotos.rows, ...(withPhotos.me ? [withPhotos.me] : [])].map(p => p.teacherId))]);
  const tag = <T extends { teacherId: string }>(p: T) => ({ ...p, knownFor: knownFor.get(p.teacherId) ?? null });
  res.json({ ...withPhotos, rows: withPhotos.rows.map(tag), me: withPhotos.me && tag(withPhotos.me) });
}

/** One person's photo, by the link the board gave this viewer (boardPhotoLink checks it; ADR 0038). */
export async function getBoardPhoto(req: Request, res: Response): Promise<void> {
  const { teacherId, photoId } = req.params;
  const photo = await boardPhoto(teacherId, photoId);
  if (!photo) { res.status(404).json({ message: 'No photo' }); return; }
  res.setHeader('Content-Type', photo.mimeType);
  res.setHeader('Cache-Control', 'private, no-cache');
  res.setHeader('ETag', `"${photoId}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(photo.data);
}

// ── Teacher: balance ───────────────────────────────────────────────────────────

export async function getTeacherPoints(req: Request, res: Response): Promise<void> {
  const { teacherId } = req.params;
  if (!(await ensureTeacher(teacherId, res))) return;
  const balance = await computeBalance(teacherId);
  // pointsLastSeenAt drives the "new grants" banner on the Rewards
  // hub — earned transactions newer than this timestamp are "new".
  // Their name as the app calls them (My Profile's display name on their sign-in), else their full name.
  const [[teacher], branches, actor] = await Promise.all([
    db.select({
      pointsLastSeenAt: teachers.pointsLastSeenAt, name: teachers.name, displayName: users.displayName,
      positionName: positions.name, resignedAt: teachers.resignedAt, isActive: teachers.isActive, branchIds: teachers.branchIds,
      reportsTo: teachers.reportsToTeacherId,
    }).from(teachers).leftJoin(users, eq(users.teacherId, teachers.id))
      .leftJoin(positions, eq(positions.positionId, teachers.positionId))
      .where(eq(teachers.id, teacherId)).limit(1),
    readBranches(),
    pointsActorOf(req.user!),
  ]);
  // Left = no longer current staff: their Last Working Day has passed, or their record was removed — the one rule.
  const left = !!teacher && !isCurrentStaff(teacher);
  const branchIds = new Set(parseList(teacher?.branchIds));
  res.json({
    balance,
    pointsLastSeenAt: teacher?.pointsLastSeenAt ?? null,
    // Whose points — the view-only band names them when a manager or HR looks.
    name: teacher?.displayName || teacher?.name || null,
    // For HR's page of one person (B10): their real name, position, branches and Last Working Day (Malaysian date).
    fullName: teacher?.name ?? null,
    positionName: teacher?.positionName ?? null,
    branchNames: branches.filter(b => b.id && branchIds.has(b.id)).map(b => b.name),
    lastWorkingDay: lastWorkingDayOf(teacher?.resignedAt),
    hasLeft: left,
    // Why this reader may not grant, deduct or correct here — or null: the one rule's answer, worded by the page
    // (BR-PTS-121, 123; ADR 0042).
    viewer: {
      changeRefusal: teacher
        ? pointsRefusalOf(actor, { teacherId, name: teacher.name, current: !left, hasManager: !!teacher.reportsTo })
        : null,
    },
  });
}

/** HR's staff points list (B10): `?left=1` for those who have left; the count of leavers comes either way. */
export async function listStaffPoints(req: Request, res: Response): Promise<void> {
  const actor = await pointsActorOf(req.user!);
  const { scope, ...list } = await staffPointsFor(req.user!, { left: req.query.left === '1', actor });
  // canGrant = holds "Grant points" (the list's view-only line); each row carries its own changeRefusal (BR-PTS-123).
  res.json({ ...list, viewer: { canGrant: actor.holdsGrant, scope, onStaff: !!req.user!.teacherId } });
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

// A history row as it's sent: who wrote it by name only — the email and the account id are never sent.
const { createdBy: _writerEmail, createdByUserId: _writerId, suggestedByUserId: _suggesterId, ...ledgerColumns } = getTableColumns(pointsTransactions);

/** History rows as sent: each value a grant names keeps its name as given, with its icon now (ADR 0056). */
async function withValueIcons<T extends { coreValues: unknown }>(rows: T[]): Promise<T[]> {
  if (!rows.some(r => r.coreValues !== null)) return rows;
  const company = await readCoreValues();
  return rows.map(r => ({ ...r, coreValues: grantValuesWithIcons(r.coreValues, company) }));
}

export async function listTransactions(req: Request, res: Response): Promise<void> {
  const { teacherId } = req.params;
  if (!(await ensureTeacher(teacherId, res))) return;
  const rows = await withValueIcons(await db.select(ledgerColumns).from(pointsTransactions)
    .where(eq(pointsTransactions.teacherId, teacherId))
    .orderBy(desc(pointsTransactions.date), desc(pointsTransactions.createdAt)));
  // The person sees the reason, not who wrote it, HR's internal note or what a corrected row said before (ADR 0037,
  // BR-PTS-73).
  if (isOwnTeacher(req)) { res.json(rows.map(r => ({ ...r, note: null, createdByName: null, was: null }))); return; }
  // A manager in the line keeps who and the note; what a corrected row said before is whole-school HR's and admins'
  // only, like the correction log it comes from (BR-PTS-36).
  const was = (await isWholeSchoolHr(req))
    ? firstVersions(await db.select({
      transactionId: pointsTransactionChanges.transactionId,
      oldDelta: pointsTransactionChanges.oldDelta,
      oldLabel: pointsTransactionChanges.oldLabel,
    }).from(pointsTransactionChanges)
      .where(and(eq(pointsTransactionChanges.teacherId, teacherId), eq(pointsTransactionChanges.action, 'corrected')))
      .orderBy(asc(pointsTransactionChanges.changedAt)), rows)
    : new Map();
  res.json(rows.map(r => ({ ...r, was: was.get(r.id) ?? null })));
}

// Manual supervisor grant / adjustment. A negative `amount` is a deduction — its own ledger kind, never counted as
// earned (BR-PTS-35). This is the only inflow path.
const adjustmentAmount = z.number().int().min(-GRANT_MAX).max(GRANT_MAX).refine(n => n !== 0, 'Amount cannot be zero');
const grantSchema = z.object({
  amount: adjustmentAmount,
  /** What for. With a rule, the rule's own name is used instead (BR-PTS-161). */
  label: z.string().min(1).max(191),
  ruleId: z.string().min(1).max(36).nullable().optional(),
  note: z.string().max(2000).nullable().optional(),
  /** The screen's id for this grant (ADR 0047): sent again, it gives this one back instead of a second. */
  requestId: z.string().regex(REQUEST_ID, 'Not a valid request id.').optional(),
});

export async function grantPoints(req: Request, res: Response): Promise<void> {
  const { teacherId } = req.params;
  // Who may grant — the line, never their own or a leaver's — is the route's pointsGranter() (ADR 0042).
  const parsed = grantSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const { amount, label, ruleId = null, note = null, requestId } = parsed.data;
  // A name or nothing — never their email: HR's history shows it.
  const granter = { id: req.user!.id, email: req.user!.email, name: (await nameOf(req.user!.id, '')) || null };
  const result = await db.transaction(tx => writeGrant(tx, { teacherId, amount, ruleId, label, note, requestId }, granter));
  if ('status' in result) { res.status(result.status).json({ message: result.message, ...result.extra }); return; }
  const [created] = await withValueIcons(await db.select(ledgerColumns).from(pointsTransactions).where(eq(pointsTransactions.id, result.id)));
  // Sent again: the row as it is now, and no second bell (ADR 0047).
  if (result.repeated) { res.json({ ...created, repeated: true }); return; }
  await notifyOwner(tid => (amount > 0
    ? myPointsMessage({ teacherId: tid, amount, label: result.label, coreValues: result.coreValues.map(v => v.name) })
    : myPointsDeductedMessage({ teacherId: tid, amount: -amount, label: result.label })), { teacherId }, { actorUserId: req.user!.id });
  res.status(201).json(created);
}

/**
 * How many times this person has been given each rule with a received limit this month, and the limit (ADR 0071): for
 * the Grant points pop-up and an approver. The route lets through only those who may grant them points.
 */
export async function getReceivedThisMonth(req: Request, res: Response): Promise<void> {
  res.json(await receivedThisMonth(req.params.teacherId));
}

const receivedQuery = z.object({ ruleId: z.string().min(1).max(36) });

/**
 * One rule's received limit and this month's counts for everyone the caller may grant points to (ADR 0071): the Grant
 * points pop-up's one request. The route lets through only holders of "Grant points"; the line is checked per person.
 */
export async function getReceivedOfRule(req: Request, res: Response): Promise<void> {
  const parsed = receivedQuery.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ message: 'Validation error', errors: parsed.error.issues }); return; }
  const result = await receivedOfRule(await pointsActorOf(req.user!), parsed.data.ruleId);
  if (!result) { res.status(404).json({ message: 'Earning rule not found' }); return; }
  res.json(result);
}

// ── Correcting a grant or deduction (BR-PTS-8, 36) ──────────────────────────
// The same people as granting (BR-PTS-119; ADR 0042): pointsChangeRefusal on whose row it is. A reason is required; the
// change, its log row and every running balance it moves are one transaction under the person's ledger lock, so a
// redeem at the same moment can't spend points the correction takes away.

const updateTxSchema = z.object({
  amount: adjustmentAmount.optional(),
  label: z.string().min(1).max(191).optional(),
  note: z.string().max(2000).nullable().optional(),
  reason: reasonField,
});
const removeTxSchema = z.object({ reason: reasonField });

type LedgerRow = typeof pointsTransactions.$inferSelect;
type Edit = { amount?: number; label?: string; note?: string | null };
type Changed = { before: LedgerRow; after: LedgerRow | null; changed: boolean };

async function changeAdjustment(req: Request, id: string, edit: Edit | 'remove', reason: string): Promise<Refusal | Changed> {
  const removing = edit === 'remove';
  const [found] = await db.select({ teacherId: pointsTransactions.teacherId }).from(pointsTransactions)
    .where(eq(pointsTransactions.id, id));
  if (!found) return { status: 404, message: 'Transaction not found' };
  const [actor, target] = await Promise.all([pointsActorOf(req.user!), pointsTargetOf(found.teacherId)]);
  if (!target) return { status: 404, message: 'Teacher not found' };
  const refusal = pointsChangeRefusal(actor, target);
  if (refusal) return { status: 403, message: refusal };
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
        ? 'A deduction stays a deduction. Remove it and grant happiness points instead.'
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
  const [updated] = await withValueIcons(await db.select(ledgerColumns).from(pointsTransactions).where(eq(pointsTransactions.id, req.params.id)));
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
