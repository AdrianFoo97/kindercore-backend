import type { Request, Response } from 'express';
import { publicationOverview, publishMonth, unpublishMonth } from '../services/profitSharePublish.service.js';
import { PublishError } from '../services/profitSharePublish.logic.js';
import { AMOUNT, monthFrom, publishSchemaFor, refuse, unpublishSchema, yearFrom } from './monthPublishShared.js';

// Analysis → Profit Sharing → publish a month's team pool for staff (Finance Manager). The annual bonus has its own
// page and routes since ADR 0090 (annualBonusPublish.controller).

export async function getPublications(req: Request, res: Response): Promise<void> {
  const year = yearFrom(req);
  if (year === null) { res.status(400).json({ message: 'Pick a valid year.' }); return; }
  res.json(await publicationOverview(year));
}

/** The team pool's figures: the amount is `pool`. */
const publishSchema = publishSchemaFor('pool');

/** A page open from before the split still sends the bonus with the pool: refused, so the bonus is never quietly dropped. */
const RELOAD = 'Reload: the annual bonus is now published on its own page';
function carriesBonus(body: unknown): boolean {
  const has = (o: unknown) => typeof o === 'object' && o !== null && 'bonus' in o;
  return has(body) || has((body as { seen?: unknown } | null)?.seen);
}

export async function postPublish(req: Request, res: Response): Promise<void> {
  const at = monthFrom(req);
  if (!at) { res.status(400).json({ message: 'Pick a valid month.' }); return; }
  if (carriesBonus(req.body)) { res.status(409).json({ message: RELOAD }); return; }
  const parsed = publishSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: parsed.error.issues[0]?.message ?? AMOUNT }); return; }
  const { pool, seen, ...rest } = parsed.data;
  try {
    await publishMonth(at.year, at.month, { ...rest, amount: pool, seen: { hit: seen.hit, amount: seen.pool } }, req.user!);
  } catch (e) {
    if (e instanceof PublishError) { refuse(res, e); return; }
    throw e;
  }
  res.json(await publicationOverview(at.year));
}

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
