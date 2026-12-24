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

// The earning rules and rewards HR sets up in Settings, with how often each is used (points-rewards.md §6.13, 6.16; ADR
// 0044, 0046), and the earning rules staff read on How to earn. Staff are never sent the uses, so their list is its own.

// A rule as it's sent to anyone: named one by one, so a column added later stays private until someone adds it here.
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
};
const withLinks = { ...ruleColumns, coreValueIds: pointsEarningRules.coreValueIds };
// HR's Settings also gets the request limits; staff's How to earn doesn't (ADR 0049, 0055).
const managedColumns = { ...withLinks, requestLimit: pointsEarningRules.requestLimit, selfRequestLimit: pointsEarningRules.selfRequestLimit };

/** The live rules as staff get them, newest first, with the names of their core values. */
export async function staffRules() {
  const [rows, values] = await Promise.all([
    db.select(withLinks).from(pointsEarningRules)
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
  const [rows, uses] = await Promise.all([
    db.select(getTableColumns(pointsRewardItems)).from(pointsRewardItems)
      .where(id ? eq(pointsRewardItems.id, id) : undefined).orderBy(desc(pointsRewardItems.createdAt)),
    rewardUses(id),
  ]);
  return rows.map(r => ({ ...r, usage: usageOf(uses.get(r.id)), waiting: Number(uses.get(r.id)?.waiting ?? 0) }));
}

/** The live rewards as staff get them, newest first — never the RM value, the uses or what's waiting (BR-PTS-26, 217). */
export const staffRewards = () => db.select(staffRewardColumns).from(pointsRewardItems)
  .where(eq(pointsRewardItems.active, true)).orderBy(desc(pointsRewardItems.createdAt));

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
  staffCanRequest?: boolean;
  /** Null = no limit (ADR 0049). */
  requestLimit?: number | null;
  /** For themselves, with its own limit; null = no limit (ADR 0055). */
  staffCanRequestSelf?: boolean;
  selfRequestLimit?: number | null;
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

export interface MissingRmValue { id: string; rmValue: string }

/** What happened to each value sent: saved; not needed, as the reward had one by then (its own is kept); or no such reward. */
export interface MissingRmValuesSave { set: string[]; kept: { id: string; label: string; rmValue: string }[]; gone: string[] }

/**
 * Set the RM value of rewards that have none, all together or not at all. One that someone else valued or deleted
 * meanwhile is left alone and reported. Past redemptions keep what was recorded (BR-PTS-213, 214).
 */
export async function setMissingRmValues(values: MissingRmValue[], now = new Date()): Promise<MissingRmValuesSave> {
  return lockedTransaction(async tx => {
    const rewards = await tx.select({ id: pointsRewardItems.id, label: pointsRewardItems.label, rmValue: pointsRewardItems.rmValue })
      .from(pointsRewardItems).where(inArray(pointsRewardItems.id, values.map(v => v.id)))
      .orderBy(asc(pointsRewardItems.id)).for('update');
    const byId = new Map(rewards.map(r => [r.id, r]));
    const result: MissingRmValuesSave = { set: [], kept: [], gone: [] };
    for (const { id, rmValue } of values) {
      const reward = byId.get(id);
      if (!reward) { result.gone.push(id); continue; }
      if (reward.rmValue !== null) { result.kept.push({ id, label: reward.label, rmValue: reward.rmValue }); continue; }
      await tx.update(pointsRewardItems).set({ rmValue, updatedAt: now }).where(eq(pointsRewardItems.id, id));
      result.set.push(id);
    }
    return result;
  });
}
