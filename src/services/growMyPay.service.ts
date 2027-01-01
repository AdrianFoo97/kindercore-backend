import { randomUUID } from 'crypto';
import { eq, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { lockedTransaction } from '../db/lockedTransaction.js';
import { systemSettings } from '../db/schema.js';
import {
  GROW_DEFAULTS, GROW_MY_PAY_SETTING, growCardsOf, storedGrowCard, type GrowCardKey, type GrowCards, type GrowDefaults,
} from './growMyPay.logic.js';

// Settings → Grow my pay, stored as one system setting (`grow_my_pay`). Staff read the cards (My pay); HR with "See pay &
// salaries" saves them one card at a time. The promotion card's numbers are also what the promotion check uses
// (career-missions) — one source.

export interface GrowMyPay { cards: GrowCards; defaults: GrowDefaults }

async function readValue(): Promise<unknown> {
  const [row] = await db.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, GROW_MY_PAY_SETTING));
  return row?.value ?? null;
}

export async function readGrowMyPay(): Promise<GrowMyPay> {
  return { cards: growCardsOf(await readValue()), defaults: GROW_DEFAULTS };
}

/** What a promotion needs besides the missions: the average appraisal, and whether a supervisor must approve. */
export async function promotionRules(): Promise<{ appraisalRequired: number; needsSupervisorApproval: boolean }> {
  const { appraisalRequired, needsSupervisorApproval } = growCardsOf(await readValue()).promotion;
  return { appraisalRequired, needsSupervisorApproval };
}

/** Saves one card whole (already checked); the other five stay as they are. Two saves at once run one after the other. */
export async function saveGrowCard<K extends GrowCardKey>(key: K, card: GrowCards[K], now = new Date()): Promise<GrowMyPay> {
  return lockedTransaction(async tx => {
    await tx.insert(systemSettings).values({ id: randomUUID(), key: GROW_MY_PAY_SETTING, value: {}, updatedAt: now })
      .onDuplicateKeyUpdate({ set: { key: sql`${systemSettings.key}` } });
    const [row] = await tx.select({ value: systemSettings.value }).from(systemSettings)
      .where(eq(systemSettings.key, GROW_MY_PAY_SETTING)).for('update');
    const before = growCardsOf(row?.value ?? null);
    // The old allowance a day is never sent any more; whatever was saved before stays as it was.
    const sent = key === 'trainingDay' ? { ...card, perDaySen: before.trainingDay.perDaySen } : card;
    const cards: GrowCards = { ...before, [key]: storedGrowCard(key, sent as GrowCards[K]) };
    await tx.update(systemSettings).set({ value: cards, updatedAt: now }).where(eq(systemSettings.key, GROW_MY_PAY_SETTING));
    return { cards, defaults: GROW_DEFAULTS };
  });
}
