import { randomUUID } from 'crypto';
import { eq, isNotNull, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { lockedTransaction } from '../db/lockedTransaction.js';
import { pointsEarningRules, systemSettings } from '../db/schema.js';
import {
  CORE_VALUES_SETTING, coreValueZhNamesProblem, coreValuesOf, isUnreadable, nextCoreValues, removalFromRules, withCoreValueIds,
  type BeforeValue, type CoreValue, type CoreValueInUse, type SentValue,
} from './coreValues.logic.js';

// The company's core values in the database (ADR 0044): one SystemSetting row, always read and written under its lock, so
// a rename and a removal by two admins never undo each other. Lock order: this row first, then the earning rules.

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function lockedSetting(tx: Tx): Promise<unknown> {
  const [row] = await tx.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, CORE_VALUES_SETTING)).for('update');
  return row?.value;
}

const store = (tx: Tx, values: unknown[], now: Date) =>
  tx.update(systemSettings).set({ value: values, updatedAt: now }).where(eq(systemSettings.key, CORE_VALUES_SETTING));

/** The core values as they are now. */
export async function readCoreValues(exec: Pick<Tx, 'select'> = db): Promise<CoreValue[]> {
  const [row] = await exec.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, CORE_VALUES_SETTING));
  return coreValuesOf(row?.value);
}

/** The core values, locked until the transaction ends: none can be removed while a rule is being linked to it. */
export const lockCoreValues = async (tx: Tx): Promise<CoreValue[]> => coreValuesOf(await lockedSetting(tx));

/** Start-up: give every core value saved as a plain name a lasting id. Safe to run again. Returns how many got one. */
export async function ensureCoreValueIds(now = new Date()): Promise<number> {
  return lockedTransaction(async tx => {
    const raw = await lockedSetting(tx);
    const values = withCoreValueIds(raw, randomUUID);
    if (!values) return 0;
    await store(tx, values, now);
    return values.length - coreValuesOf(raw).length;
  });
}

/**
 * Saved; or nothing saved, because the list had changed, rules still use a removed value the admin hasn't confirmed, or
 * the Chinese names (as they'd be, a kept one included) clash or run long (`problem`).
 */
export type CoreValuesSave = { saved: CoreValue[] } | { changed: true } | { inUse: CoreValueInUse[] } | { problem: string };

/**
 * Save the whole list, unless it isn't the list the screen loaded. Names and icons are already checked. A removed value that rules
 * use comes off them only when it's in `takeOffRules` — otherwise the save is refused with how many use it. Plain names an
 * older server stored meanwhile get their ids here, so the screen's refresh can show them.
 */
export async function saveCoreValues(
  { values, before, takeOffRules = [] }: { values: SentValue[]; before: BeforeValue[]; takeOffRules?: string[] },
  now = new Date(),
): Promise<CoreValuesSave> {
  return lockedTransaction(async tx => {
    // The row must be there to lock (a school that has never saved any).
    await tx.insert(systemSettings).values({ id: randomUUID(), key: CORE_VALUES_SETTING, value: [], updatedAt: now })
      .onDuplicateKeyUpdate({ set: { key: sql`${systemSettings.key}` } });
    const raw = await lockedSetting(tx);
    if (isUnreadable(raw)) return { changed: true };
    const withIds = withCoreValueIds(raw, randomUUID);
    if (withIds) { await store(tx, withIds, now); return { changed: true }; }
    const stored = coreValuesOf(raw);
    const next = nextCoreValues(stored, before, values, randomUUID);
    if (!next) return { changed: true };
    const zhProblem = coreValueZhNamesProblem(next);
    if (zhProblem) return { problem: zhProblem };
    const kept = new Set(next.map(v => v.id));
    const inUse = await takeOffRemoved(tx, stored.filter(v => !kept.has(v.id)), takeOffRules, now);
    if (inUse.length) return { inUse };
    await store(tx, next, now);
    return { saved: next };
  });
}

/** Take removed values off the rules linked to them; writes nothing and returns those in use when any isn't confirmed. */
async function takeOffRemoved(tx: Tx, removed: CoreValue[], confirmed: string[], now: Date): Promise<CoreValueInUse[]> {
  if (!removed.length) return [];
  const rules = await tx.select({ id: pointsEarningRules.id, coreValueIds: pointsEarningRules.coreValueIds })
    .from(pointsEarningRules).where(isNotNull(pointsEarningRules.coreValueIds)).for('update');
  const { inUse, changed } = removalFromRules(removed, rules, confirmed);
  if (inUse.length) return inUse;
  for (const { id, coreValueIds } of changed) {
    await tx.update(pointsEarningRules).set({ coreValueIds, updatedAt: now }).where(eq(pointsEarningRules.id, id));
  }
  return [];
}
