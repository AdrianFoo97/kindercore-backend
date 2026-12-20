import { randomUUID } from 'crypto';
import { eq, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { retryOnDeadlock } from '../db/deadlockRetry.js';
import { systemSettings } from '../db/schema.js';
import { CORE_VALUES_SETTING, coreValuesOf, isUnreadable, nextCoreValues, withCoreValueIds, type CoreValue } from './coreValues.logic.js';

// The company's core values in the database (ADR 0044): one SystemSetting row, always read and written under its lock, so
// a rename and a removal by two admins never undo each other.

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function lockedSetting(tx: Tx): Promise<unknown> {
  const [row] = await tx.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, CORE_VALUES_SETTING)).for('update');
  return row?.value;
}

const store = (tx: Tx, values: CoreValue[], now: Date) =>
  tx.update(systemSettings).set({ value: values, updatedAt: now }).where(eq(systemSettings.key, CORE_VALUES_SETTING));

/** Start-up: give every core value saved as a plain name a lasting id. Safe to run again. Returns how many got one. */
export async function ensureCoreValueIds(now = new Date()): Promise<number> {
  return retryOnDeadlock(() => db.transaction(async tx => {
    const raw = await lockedSetting(tx);
    const values = withCoreValueIds(raw, randomUUID);
    if (!values) return 0;
    await store(tx, values, now);
    return values.length - coreValuesOf(raw).length;
  }));
}

/**
 * Save the whole list; null when it isn't the list the screen loaded (nothing of theirs is saved). Names are already
 * checked. Plain names an older server stored meanwhile get their ids here, so the screen's refresh can show them.
 */
export async function saveCoreValues(
  { values, before }: { values: { id?: string; name: string }[]; before: CoreValue[] }, now = new Date(),
): Promise<CoreValue[] | null> {
  return retryOnDeadlock(() => db.transaction(async tx => {
    // The row must be there to lock (a school that has never saved any).
    await tx.insert(systemSettings).values({ id: randomUUID(), key: CORE_VALUES_SETTING, value: [], updatedAt: now })
      .onDuplicateKeyUpdate({ set: { key: sql`${systemSettings.key}` } });
    const raw = await lockedSetting(tx);
    if (isUnreadable(raw)) return null;
    const withIds = withCoreValueIds(raw, randomUUID);
    if (withIds) { await store(tx, withIds, now); return null; }
    const next = nextCoreValues(coreValuesOf(raw), before, values, randomUUID);
    if (next) await store(tx, next, now);
    return next;
  }));
}
