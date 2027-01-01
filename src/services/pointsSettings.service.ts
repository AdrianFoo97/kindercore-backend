import { randomUUID } from 'crypto';
import { and, asc, desc, eq, getTableColumns, inArray, isNotNull, ne, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { lockedTransaction } from '../db/lockedTransaction.js';
import { pointsEarningRules, pointsRewardItems, pointsTransactions, rewardRedemptions } from '../db/schema.js';
import { idsOrNone, linkedCoreValues, type CoreValue } from './coreValues.logic.js';
import { lockCoreValues, readCoreValues, type Tx } from './coreValues.service.js';
import { EARNED_KIND } from './points.logic.js';
import { usageOf, usageSince } from './pointsSettings.logic.js';
import { malaysiaDate } from './staffAccess.service.js';
import { refuse, type Refusal } from './pointsLedger.service.js';
import { rewardSwitchProblem, rmToSen } from './rewardUse.logic.js';
import { suggestedCost, type PointsValue } from './pointsValue.logic.js';
import { readPointsValue } from './pointsValue.service.js';
import { freeOnSwitchOff } from './rewardUse.service.js';

// The earning rules and rewards HR sets up in Settings, with how often each is used (points-rewards.md §6.13, 6.16; ADR
// 0044, 0046), and the earning rules staff read on How to earn. Staff are never sent the uses, so their list is its own.

// A rule as it's sent to anyone: named one by one, so a column added later stays private until someone adds it here.
/** Refusal when an RM value comes with "No money value" ticked (ADR 0098 §5): the value is never dropped quietly. */
export const NO_MONEY_WITH_RM = 'A reward with No money value can’t have an RM value. Untick No money value, or clear the RM value.';

const ruleColumns = {
  id: pointsEarningRules.id, icon: pointsEarningRules.icon, label: pointsEarningRules.label,
  description: pointsEarningRules.description, amount: pointsEarningRules.amount, active: pointsEarningRules.active,
  staffCanRequest: pointsEarningRules.staffCanRequest, staffCanRequestSelf: pointsEarningRules.staffCanRequestSelf,
  createdAt: pointsEarningRules.createdAt, updatedAt: pointsEarningRules.updatedAt,
};
// The same for a reward: no RM value.
const staffRewardColumns = {
  id: pointsRewardItems.id, icon: pointsRewardItems.icon, label: pointsRewardItems.label, sub: pointsRewardItems.sub,
  cost: pointsRewardItems.cost, stock: pointsRewardItems.stock, category: pointsRewardItems.category,
  useWithinDays: pointsRewardItems.useWithinDays, active: pointsRewardItems.active, createdAt: pointsRewardItems.createdAt, updatedAt: pointsRewardItems.updatedAt,
  // The switches (ADR 0073): staff see whether it's ready at once, takes a receipt or needs HR's OK.
  needsUseApproval: pointsRewardItems.needsUseApproval, readyAtOnce: pointsRewardItems.readyAtOnce, needsReceipt: pointsRewardItems.needsReceipt,
};
const withLinks = { ...ruleColumns, coreValueIds: pointsEarningRules.coreValueIds };
// Staff's How to earn also gets the received limit ("Earn it up to 3 times a month"; ADR 0071).
const staffColumns = { ...withLinks, receiveLimit: pointsEarningRules.receiveLimit };
// HR's Settings also gets the request limits and whether evidence is required; staff's How to earn doesn't (ADR 0049, 0055).
const managedColumns = {
  ...staffColumns, requestLimit: pointsEarningRules.requestLimit, selfRequestLimit: pointsEarningRules.selfRequestLimit,
  evidenceRequired: pointsEarningRules.evidenceRequired,
  // Its Chinese name is HR's only for now: staff see the English name everywhere (ADR 0099 §1).
  labelZh: pointsEarningRules.labelZh,
};

/** The live rules as staff get them, newest first, with the names of their core values and the monthly limit. */
export async function staffRules() {
  const [rows, values] = await Promise.all([
    db.select(staffColumns).from(pointsEarningRules)
      .where(eq(pointsEarningRules.active, true)).orderBy(desc(pointsEarningRules.createdAt)),
    readCoreValues(),
  ]);
  return rows.map(r => namedRule(r, values));
}

/** Every rule, on or off, as HR's Settings gets it: newest first, with its uses. Only `id`, when given. */
export async function managedRules(id?: string) {
  const [rows, values, uses] = await Promise.all([
    db.select(managedColumns).from(pointsEarningRules)
      .where(id ? eq(pointsEarningRules.id, id) : undefined).orderBy(desc(pointsEarningRules.createdAt)),
    readCoreValues(),
    ruleUses(id),
  ]);
  return rows.map(r => ({ ...namedRule(r, values), usage: usageOf(uses.get(r.id)) }));
}

/** Every reward, on or off, as HR's Settings gets it: newest first, with its uses and how many wait to be delivered. */
export async function managedRewards(id?: string) {
  const [rows, uses, value] = await Promise.all([
    db.select(getTableColumns(pointsRewardItems)).from(pointsRewardItems)
      .where(id ? eq(pointsRewardItems.id, id) : undefined).orderBy(desc(pointsRewardItems.createdAt)),
    rewardUses(id),
    readPointsValue(),
  ]);
  return rows.map(r => ({
    ...r, usage: usageOf(uses.get(r.id)), waiting: Number(uses.get(r.id)?.waiting ?? 0),
    // What it would cost at today's point value (ADR 0098 §4–5): HR's only, never staff's. Null until both are set.
    suggestedCost: suggestedFor(r.rmValue, value),
  }));
}

const suggestedFor = (rmValue: string | number | null | undefined, v: PointsValue): number | null =>
  suggestedCost(rmToSen(rmValue), v.pointValueSen, v.budgetSen);

/** True when a suggestion exists and the cost saved isn't it (ADR 0098 §5) — set by the server on every save. */
const costByHandFor = (cost: number, rmValue: string | number | null | undefined, v: PointsValue): boolean => {
  const suggested = suggestedFor(rmValue, v);
  return suggested !== null && cost !== suggested;
};

/**
 * The live rewards as staff get them, newest first — never the uses or what's waiting (BR-PTS-26, 217), and the RM value
 * only as a receipt reward's `upToRm`, the most it pays (BR-PTS-313); null on every other reward.
 */
export async function staffRewards() {
  const rows = await db.select({ ...staffRewardColumns, rmValue: pointsRewardItems.rmValue }).from(pointsRewardItems)
    .where(eq(pointsRewardItems.active, true)).orderBy(desc(pointsRewardItems.createdAt));
  return rows.map(({ rmValue, ...r }) => ({ ...r, upToRm: r.needsReceipt ? rmValue : null }));
}

// Counted by id, so a renamed item keeps its uses; a grant for "Other reason" has no rule and belongs to none.
async function ruleUses(id?: string) {
  const t = pointsTransactions;
  const since = usageSince(malaysiaDate(new Date()));
  const rows = await db.select({
    id: t.ruleId, total: sql`COUNT(*)`, lastOn: sql<string | null>`MAX(${t.date})`,
    last12Months: sql`SUM(CASE WHEN ${t.date} > ${since} THEN 1 ELSE 0 END)`,
  }).from(t).where(and(eq(t.kind, EARNED_KIND), id ? eq(t.ruleId, id) : isNotNull(t.ruleId))).groupBy(t.ruleId);
  return new Map(rows.map(r => [r.id, r]));
}

async function rewardUses(id?: string) {
  const r = rewardRedemptions;
  const since = usageSince(malaysiaDate(new Date()));
  const rows = await db.select({
    id: r.rewardId, total: sql`COUNT(*)`,
    lastOn: sql<string | null>`MAX(${r.redeemedDate})`,
    last12Months: sql`SUM(CASE WHEN ${r.redeemedDate} > ${since} THEN 1 ELSE 0 END)`,
    waiting: sql`SUM(CASE WHEN ${r.status} IN ('redeemed', 'pending') THEN 1 ELSE 0 END)`,
  }).from(r).where(and(ne(r.status, 'cancelled'), id ? eq(r.rewardId, id) : undefined)).groupBy(r.rewardId);
  return new Map(rows.map(x => [x.id, x]));
}

const namedRule = <T extends { coreValueIds: unknown }>({ coreValueIds, ...rule }: T, values: CoreValue[]) =>
  ({ ...rule, coreValues: linkedCoreValues(values, coreValueIds) });

export interface RuleFields {
  icon: string; label: string; description?: string | null; amount: number; active?: boolean; coreValueIds?: string[];
  /** Its optional Chinese name; null = none (ADR 0099 §1). */
  labelZh?: string | null;
  staffCanRequest?: boolean;
  /** Null = no limit (ADR 0049). */
  requestLimit?: number | null;
  /** For themselves, with its own limit; null = no limit (ADR 0055). */
  staffCanRequestSelf?: boolean;
  selfRequestLimit?: number | null;
  /** The most times one person may be given it in a Malaysian month; null = no limit (ADR 0071). Left out on a new rule: null. */
  receiveLimit?: number | null;
  /** A nomination under it needs a file (ADR 0081). Left out on a new rule: Optional. */
  evidenceRequired?: boolean;
}

/** The rule as saved; or the ids of chosen core values removed meanwhile — nothing is saved then. Null: no such rule. */
export type RuleSave = { rule: Awaited<ReturnType<typeof managedRules>>[number] } | { goneCoreValueIds: string[] } | null;

export async function createEarningRule({ coreValueIds, ...fields }: RuleFields, now = new Date()): Promise<RuleSave> {
  const id = randomUUID();
  return saveRule(id, coreValueIds, tx => tx.insert(pointsEarningRules).values({
    ...fields, id, coreValueIds: idsOrNone(coreValueIds ?? []), createdAt: now, updatedAt: now,
  }));
}

/** Only the fields given change; leaving out `coreValueIds` keeps the rule's links. */
export async function updateEarningRule(
  id: string, { coreValueIds, ...fields }: Partial<RuleFields>, now = new Date(),
): Promise<RuleSave> {
  return saveRule(id, coreValueIds, tx => tx.update(pointsEarningRules).set({
    ...fields, ...(coreValueIds ? { coreValueIds: idsOrNone(coreValueIds) } : {}), updatedAt: now,
  }).where(eq(pointsEarningRules.id, id)));
}

async function saveRule(id: string, coreValueIds: string[] | undefined, write: (tx: Tx) => Promise<unknown>): Promise<RuleSave> {
  const gone = await lockedTransaction(async tx => {
    // Locked before the rule (the core values' own save takes the same order), so none is removed while it's being linked.
    const missing = coreValueIds?.length ? missingFrom(await lockCoreValues(tx), coreValueIds) : [];
    if (!missing.length) await write(tx);
    return missing;
  });
  if (gone.length) return { goneCoreValueIds: gone };
  const [rule] = await managedRules(id);
  return rule ? { rule } : null;
}

function missingFrom(values: CoreValue[], ids: string[]): string[] {
  const known = new Set(values.map(v => v.id));
  return [...new Set(ids)].filter(id => !known.has(id));
}

/** A reward as Settings saves it (ADR 0073 §1): the switches checked together with the RM value. */
export interface RewardFields {
  icon: string; label: string; sub?: string | null; cost: number; rmValue?: string; stock?: 'in' | 'limited' | 'out';
  category?: string; active?: boolean; useWithinDays?: number | null;
  needsUseApproval?: boolean; readyAtOnce?: boolean; needsReceipt?: boolean;
  /** No RM value; the cost typed by hand (ADR 0098 §5). Ticking it clears the RM value. */
  noMoneyValue?: boolean;
}

/** Makes a reward; refused with the reason when its switches don't go together (rewardSwitchProblem). HR's OK starts on. */
export async function createRewardItem(f: RewardFields, now = new Date()): Promise<Refusal | { id: string }> {
  const noMoneyValue = f.noMoneyValue ?? false;
  if (noMoneyValue && f.rmValue != null) return refuse(400, NO_MONEY_WITH_RM);
  const rmValue = noMoneyValue ? null : f.rmValue ?? null;
  const switches = { needsUseApproval: f.needsUseApproval ?? true, readyAtOnce: f.readyAtOnce ?? false, needsReceipt: f.needsReceipt ?? false };
  const problem = rewardSwitchProblem({ ...switches, noMoneyValue }, rmValue);
  if (problem) return refuse(400, problem);
  const id = randomUUID();
  const costByHand = costByHandFor(f.cost, rmValue, await readPointsValue());
  await db.insert(pointsRewardItems).values({
    id, icon: f.icon, label: f.label, sub: f.sub ?? null, cost: f.cost, rmValue, noMoneyValue, costByHand, stock: f.stock ?? 'in',
    category: f.category ?? 'other', useWithinDays: f.useWithinDays ?? null, active: f.active ?? true, ...switches,
    createdAt: now, updatedAt: now,
  });
  return { id };
}

/**
 * Changes a reward: only the fields given. Under the reward's row lock, the switches are checked on what's stored merged
 * with the change, so an RM value set to 0 on a receipt reward is caught too. Switching HR's OK off frees its open
 * redemptions in the same transaction (freeOnSwitchOff), only when `expectedFreed` is the number HR confirmed: missing,
 * 400; another live number, 409 FREED_COUNT_CHANGED with it. Null: no such reward.
 */
export async function updateRewardItem(id: string, patch: Partial<RewardFields>, expectedFreed?: number, now = new Date()): Promise<Refusal | null> {
  return lockedTransaction(async (tx): Promise<Refusal | null> => {
    const [item] = await tx.select().from(pointsRewardItems).where(eq(pointsRewardItems.id, id)).for('update');
    if (!item) return refuse(404, 'Reward not found');
    const switches = {
      needsUseApproval: patch.needsUseApproval ?? item.needsUseApproval,
      readyAtOnce: patch.readyAtOnce ?? item.readyAtOnce,
      needsReceipt: patch.needsReceipt ?? item.needsReceipt,
    };
    // Ticking "No money value" clears the RM value (ADR 0098 §5); unticking needs one in the same save.
    const noMoneyValue = patch.noMoneyValue ?? item.noMoneyValue;
    if (item.noMoneyValue && !noMoneyValue && patch.rmValue === undefined) return refuse(400, 'Give the RM value to untick No money value.');
    // A typed RM value is never dropped quietly: with the tick on, it's refused with the reason.
    if (noMoneyValue && patch.rmValue != null) return refuse(400, NO_MONEY_WITH_RM);
    const rmValue = noMoneyValue ? null : patch.rmValue ?? item.rmValue;
    const problem = rewardSwitchProblem({ ...switches, noMoneyValue }, rmValue);
    if (problem) return refuse(400, problem);
    if (noMoneyValue) patch = { ...patch, rmValue: undefined };
    if (item.needsUseApproval && !switches.needsUseApproval) {
      if (expectedFreed === undefined) {
        return refuse(400, 'Confirm how many redeemed rewards this frees, then save again.', { code: 'FREED_COUNT_REQUIRED' });
      }
      const freed = await freeOnSwitchOff(tx, id, expectedFreed);
      if ('count' in freed) {
        return refuse(409, 'The number of redeemed rewards this frees has changed. Check it and save again.',
          { code: 'FREED_COUNT_CHANGED', count: freed.count });
      }
    }
    const fields = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    const priceChanged = patch.cost !== undefined || patch.rmValue !== undefined || noMoneyValue !== item.noMoneyValue;
    const price = priceChanged ? { rmValue, costByHand: costByHandFor(patch.cost ?? item.cost, rmValue, await readPointsValue()) } : {};
    await tx.update(pointsRewardItems).set({ ...fields, ...price, updatedAt: now }).where(eq(pointsRewardItems.id, id));
    return null;
  });
}

/** A cost HR confirmed: the cost and the suggestion they saw. */
export interface ShownCost { id: string; cost: number; suggested: number }

/**
 * What happened to each cost HR confirmed: moved to its suggestion; kept, with today's cost and suggestion, when either
 * changed since HR saw them (or there is no suggestion now); or no such reward.
 */
export interface SuggestedCostsSave { set: string[]; kept: { id: string; label: string; cost: number; suggestedCost: number | null }[]; gone: string[] }

/**
 * Settings → Rewards → Update costs (ADR 0098 §5, AC-PTS-439, 453): moves each reward HR confirmed to the suggested cost,
 * only while both its cost and its suggestion are still the ones HR saw, so nobody sets a cost they didn't see. Nothing
 * moves by itself; past redemptions and balances keep what they were.
 */
export async function setSuggestedCosts(shown: ShownCost[], now = new Date()): Promise<SuggestedCostsSave> {
  return lockedTransaction(async tx => {
    const rewards = await tx.select({ id: pointsRewardItems.id, label: pointsRewardItems.label, cost: pointsRewardItems.cost, rmValue: pointsRewardItems.rmValue })
      .from(pointsRewardItems).where(inArray(pointsRewardItems.id, shown.map(v => v.id)))
      .orderBy(asc(pointsRewardItems.id)).for('update');
    const byId = new Map(rewards.map(r => [r.id, r]));
    const value = await readPointsValue();
    const result: SuggestedCostsSave = { set: [], kept: [], gone: [] };
    for (const { id, cost, suggested: seen } of shown) {
      const reward = byId.get(id);
      if (!reward) { result.gone.push(id); continue; }
      const suggested = suggestedFor(reward.rmValue, value);
      if (reward.cost !== cost || suggested === null || suggested !== seen) {
        result.kept.push({ id, label: reward.label, cost: reward.cost, suggestedCost: suggested });
        continue;
      }
      await tx.update(pointsRewardItems).set({ cost: suggested, costByHand: false, updatedAt: now }).where(eq(pointsRewardItems.id, id));
      result.set.push(id);
    }
    return result;
  });
}

export interface MissingRmValue { id: string; rmValue: string }

/** What happened to each value sent: saved; not needed, as the reward had one by then (its own is kept); or no such reward. */
export interface MissingRmValuesSave { set: string[]; kept: { id: string; label: string; rmValue: string | null }[]; gone: string[] }

/**
 * Set the RM value of rewards that have none, all together or not at all. One that someone else valued or deleted
 * meanwhile is left alone and reported. Past redemptions keep what was recorded (BR-PTS-213, 214).
 */
export async function setMissingRmValues(values: MissingRmValue[], now = new Date()): Promise<MissingRmValuesSave> {
  return lockedTransaction(async tx => {
    const rewards = await tx.select({ id: pointsRewardItems.id, label: pointsRewardItems.label, rmValue: pointsRewardItems.rmValue, noMoneyValue: pointsRewardItems.noMoneyValue })
      .from(pointsRewardItems).where(inArray(pointsRewardItems.id, values.map(v => v.id)))
      .orderBy(asc(pointsRewardItems.id)).for('update');
    const byId = new Map(rewards.map(r => [r.id, r]));
    const result: MissingRmValuesSave = { set: [], kept: [], gone: [] };
    for (const { id, rmValue } of values) {
      const reward = byId.get(id);
      if (!reward) { result.gone.push(id); continue; }
      // A receipt reward always has an RM value above 0 (rewardSwitchProblem), so it is always kept here, never set.
      if (reward.rmValue !== null) { result.kept.push({ id, label: reward.label, rmValue: reward.rmValue }); continue; }
      // Ticked "No money value" (ADR 0098 §5): it has none on purpose, so it's kept as it is, never given one here.
      if (reward.noMoneyValue) { result.kept.push({ id, label: reward.label, rmValue: null }); continue; }
      await tx.update(pointsRewardItems).set({ rmValue, updatedAt: now }).where(eq(pointsRewardItems.id, id));
      result.set.push(id);
    }
    return result;
  });
}
