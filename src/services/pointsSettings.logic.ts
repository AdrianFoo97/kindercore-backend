import { addMonthsClamped } from './seniority.logic.js';

// How often an earning rule or a reward is used, for HR's Settings only — never sent to staff (points-rewards.md §6.16,
// BR-PTS-208, 217). Pure rules, unit-tested — no database here.

/** Times given or redeemed: `total` is ever. A cancelled redemption or a removed grant isn't a use. Never used: `lastOn` is null. */
export interface Usage { last12Months: number; total: number; lastOn: string | null }

/** One counted row as the database gives it: sums come back as text, and there is no row at all for an unused item. */
export interface CountedUses { last12Months: unknown; total: unknown; lastOn: string | null }

export const usageOf = (row: CountedUses | undefined): Usage => ({
  last12Months: Number(row?.last12Months ?? 0), total: Number(row?.total ?? 0), lastOn: row?.lastOn ?? null,
});

/** The last 12 months are the days after this one (`today` is the Malaysian day). */
export const usageSince = (today: string): string => addMonthsClamped(today, -12);
