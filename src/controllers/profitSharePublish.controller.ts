import type { Request, Response } from 'express';
import { z } from 'zod';
import { PublishError, publicationOverview, publishMonth, unpublishMonth } from '../services/profitSharePublish.service.js';
import { MAX_REASON, MONTHS_IN_YEAR } from '../services/profitSharePublish.logic.js';

// Analysis → Profit Sharing → publish a month's pool for staff (Finance Manager).

const MIN_YEAR = 2000;
const MAX_YEAR = 2100;

/** The year + month in the address, or null when they aren't a real month. */
function monthFrom(req: Request): { year: number; month: number } | null {
  const year = Number(req.params.year);
  const month = Number(req.params.month);
  if (!Number.isInteger(year) || year < MIN_YEAR || year > MAX_YEAR || !Number.isInteger(month) || month < 0 || month >= MONTHS_IN_YEAR) return null;
  return { year, month };
}

export async function getPublications(req: Request, res: Response): Promise<void> {
  const year = Number(req.query.year);
  if (!Number.isInteger(year) || year < MIN_YEAR || year > MAX_YEAR) { res.status(400).json({ message: 'Pick a valid year.' }); return; }
  res.json(await publicationOverview(year));
}

/** Room for a reason typed long, so the service can say "Keep the reason to 500 characters." instead of zod's words. */
const LOOSE_REASON = 5000;
const AMOUNT = 'Enter an amount like 1500.00.';
const figures = {
  hit: z.boolean({ error: 'Pick whether the target was hit or missed.' }),
  pool: z.number({ error: AMOUNT }),
  bonus: z.number({ error: AMOUNT }),
};
/** What Finance chose, and the suggestion their panel showed (`seen`) — checked in the service (ADR 0069). */
const publishSchema = z.object({
  ...figures,
  reason: z.string().max(LOOSE_REASON).nullable().optional(),
  seen: z.object(figures, { error: 'The page is out of date. Reload it and try again.' }),
});

/** A refusal from the service: its status, and the code when the suggestion moved. */
function refuse(res: Response, e: PublishError): void {
  res.status(e.status).json(e.code ? { code: e.code, message: e.message } : { message: e.message });
}

export async function postPublish(req: Request, res: Response): Promise<void> {
  const at = monthFrom(req);
  if (!at) { res.status(400).json({ message: 'Pick a valid month.' }); return; }
  const parsed = publishSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: parsed.error.issues[0]?.message ?? AMOUNT }); return; }
  try {
    await publishMonth(at.year, at.month, parsed.data, req.user!);
  } catch (e) {
    if (e instanceof PublishError) { refuse(res, e); return; }
    throw e;
  }
  res.json(await publicationOverview(at.year));
}

const unpublishSchema = z.object({ reason: z.string().max(MAX_REASON) });

export async function postUnpublish(req: Request, res: Response): Promise<void> {
  const at = monthFrom(req);
  if (!at) { res.status(400).json({ message: 'Pick a valid month.' }); return; }
  const parsed = unpublishSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Say why it’s being taken back.' }); return; }
  try {
    await unpublishMonth(at.year, at.month, parsed.data.reason, req.user!);
  } catch (e) {
    if (e instanceof PublishError) { refuse(res, e); return; }
    throw e;
  }
  res.json(await publicationOverview(at.year));
}
