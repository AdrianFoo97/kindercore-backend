import type { Request, Response } from 'express';
import { bonusPublicationOverview, publishBonusMonth, unpublishBonusMonth } from '../services/annualBonusPublish.service.js';
import { PublishError } from '../services/profitSharePublish.logic.js';
import { AMOUNT, monthFrom, publishSchemaFor, refuse, unpublishSchema, yearFrom } from './monthPublishShared.js';

// Analysis → Annual Bonus → publish a month's annual bonus for staff, on its own since ADR 0090 (whoever holds
// "Publish the annual bonus"). The same body and refusals as the team pool's publish, the amount as `amount`.

export async function getBonusPublications(req: Request, res: Response): Promise<void> {
  const year = yearFrom(req);
  if (year === null) { res.status(400).json({ message: 'Pick a valid year.' }); return; }
  res.json(await bonusPublicationOverview(year));
}

const publishSchema = publishSchemaFor('amount');

export async function postBonusPublish(req: Request, res: Response): Promise<void> {
  const at = monthFrom(req);
  if (!at) { res.status(400).json({ message: 'Pick a valid month.' }); return; }
  const parsed = publishSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: parsed.error.issues[0]?.message ?? AMOUNT }); return; }
  try {
    await publishBonusMonth(at.year, at.month, parsed.data, req.user!);
  } catch (e) {
    if (e instanceof PublishError) { refuse(res, e); return; }
    throw e;
  }
  res.json(await bonusPublicationOverview(at.year));
}

export async function postBonusUnpublish(req: Request, res: Response): Promise<void> {
  const at = monthFrom(req);
  if (!at) { res.status(400).json({ message: 'Pick a valid month.' }); return; }
  const parsed = unpublishSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Say why it’s being taken back.' }); return; }
  try {
    await unpublishBonusMonth(at.year, at.month, parsed.data.reason, req.user!);
  } catch (e) {
    if (e instanceof PublishError) { refuse(res, e); return; }
    throw e;
  }
  res.json(await bonusPublicationOverview(at.year));
}
