import { randomUUID } from 'crypto';
import { eq, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { lockedTransaction } from '../db/lockedTransaction.js';
import { systemSettings } from '../db/schema.js';
import { POINTS_VALUE_SETTING, pointsValueOf, type PointsValue } from './pointsValue.logic.js';

/** The point value and monthly budget as HR set them (ADR 0098 §1). */
export async function readPointsValue(): Promise<PointsValue> {
  const [row] = await db.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, POINTS_VALUE_SETTING));
  return pointsValueOf(row?.value ?? null);
}

/**
 * Saves the pair (checked first: pointValueProblem), under the setting's row lock, stamped with who and when. It applies
 * to the next grant at once (BR-PTS-404). Both null clears it: no cap and no suggested cost.
 */
export async function savePointsValue(pointValueSen: number | null, budgetSen: number | null, changedByName: string | null, now = new Date()): Promise<PointsValue> {
  return lockedTransaction(async tx => {
    await tx.insert(systemSettings).values({ id: randomUUID(), key: POINTS_VALUE_SETTING, value: {}, updatedAt: now })
      .onDuplicateKeyUpdate({ set: { key: sql`${systemSettings.key}` } });
    await tx.select({ id: systemSettings.id }).from(systemSettings).where(eq(systemSettings.key, POINTS_VALUE_SETTING)).for('update');
    const value: PointsValue = pointValueSen === null
      ? { pointValueSen: null, budgetSen: null, changedByName, changedAt: now.toISOString() }
      : { pointValueSen, budgetSen, changedByName, changedAt: now.toISOString() };
    await tx.update(systemSettings).set({ value, updatedAt: now }).where(eq(systemSettings.key, POINTS_VALUE_SETTING));
    return value;
  });
}
