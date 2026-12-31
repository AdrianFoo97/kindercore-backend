import type { Request, Response } from 'express';
import { z } from 'zod';
import { MAX_REASON, MONTHS_IN_YEAR, type PublishError } from '../services/profitSharePublish.logic.js';

// What the two month-publish pages share over HTTP — Analysis → Profit Sharing (the team pool) and Analysis → Annual
// Bonus (ADR 0090): the month in the address, the body's shape, and how a refusal is sent.

const MIN_YEAR = 2000;
const MAX_YEAR = 2100;

const isYear = (year: number) => Number.isInteger(year) && year >= MIN_YEAR && year <= MAX_YEAR;

/** The year in the query, or null when it isn't a real one. */
export function yearFrom(req: Request): number | null {
  const year = Number(req.query.year);
  return isYear(year) ? year : null;
}

/** The year + month in the address, or null when they aren't a real month. */
export function monthFrom(req: Request): { year: number; month: number } | null {
  const year = Number(req.params.year);
  const month = Number(req.params.month);
  if (!isYear(year) || !Number.isInteger(month) || month < 0 || month >= MONTHS_IN_YEAR) return null;
  return { year, month };
}

/** Room for a reason typed long, so the service can say "Keep the reason to 500 characters." instead of zod's words. */
const LOOSE_REASON = 5000;
export const AMOUNT = 'Enter an amount like 1500.00.';

/**
 * What Finance chose, and the suggestion their panel showed (`seen`) — checked in the service (ADR 0069). Each is hit or
 * missed and an amount, under the page's own name for it (`pool` on Profit Sharing, `amount` on Annual Bonus).
 */
export function publishSchemaFor<K extends string>(amountKey: K) {
  const figures = {
    hit: z.boolean({ error: 'Pick whether the target was hit or missed.' }),
    [amountKey]: z.number({ error: AMOUNT }),
  } as { hit: z.ZodBoolean } & Record<K, z.ZodNumber>;
  return z.object({
    ...figures,
    reason: z.string().max(LOOSE_REASON).nullable().optional(),
    seen: z.object(figures, { error: 'The page is out of date. Reload it and try again.' }),
  });
}

export const unpublishSchema = z.object({ reason: z.string().max(MAX_REASON) });

/** A refusal from the service: its status, and the code when the suggestion moved. */
export function refuse(res: Response, e: PublishError): void {
  res.status(e.status).json(e.code ? { code: e.code, message: e.message } : { message: e.message });
}
