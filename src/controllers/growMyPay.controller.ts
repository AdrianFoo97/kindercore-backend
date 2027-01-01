import type { Request, Response } from 'express';
import { z } from 'zod';
import { GROW_LIMITS, growCardProblem, isGrowCardKey, type GrowCardKey, type GrowCards } from '../services/growMyPay.logic.js';
import { readGrowMyPay, saveGrowCard, type GrowMyPay } from '../services/growMyPay.service.js';

// Settings → Grow my pay. Any signed-in person reads the cards (My pay draws them); HR with "See pay & salaries" saves
// one card at a time (hrWithPay on the route). Each card is sent whole.

/** Room for text typed a little long, so the checks in growMyPay.logic can say what's wrong instead of zod's words. */
const LOOSE = 2000;
const text = z.string().max(LOOSE).nullable();
const lines = z.array(z.string().max(LOOSE)).max(GROW_LIMITS.conditions * 5).nullable();
const sen = (error: string) => z.number({ error }).int({ error });

const base = {
  enabled: z.boolean({ error: 'Choose whether the card shows.' }),
  description: text,
  note: text,
};

// Typed loosely: zod's nullable reads as optional without strict null checks; the shapes below are GrowCards' own.
const schemas: Record<GrowCardKey, z.ZodType> = {
  promotion: z.object({
    ...base,
    appraisalRequired: z.number({ error: 'Enter the average appraisal needed.' }),
    needsSupervisorApproval: z.boolean({ error: 'Choose whether a supervisor must approve.' }),
  }),
  level: z.object(base),
  trainingDay: z.object({
    ...base,
    driveBonusSen: sen('Enter the drive bonus, or 0 for none.'),
    conditions: lines,
  }),
  enrolment: z.object({
    ...base,
    tiers: z.array(z.object({
      enrolments: z.number({ error: 'Enrolments must be a whole number from 1.' }),
      ratePct: z.number({ error: 'Commission must be more than 0% and at most 100%.' }),
    })).max(GROW_LIMITS.tiers * 5, `Up to ${GROW_LIMITS.tiers} tiers.`),
    conditions: lines,
  }),
  requiredTraining: z.object(base),
  qualification: z.object(base),
};

export async function getGrowMyPay(_req: Request, res: Response): Promise<void> {
  res.json(shown(await readGrowMyPay()));
}

/** What the screens get: the old allowance a day stays in the stored row but is sent nowhere (BR-GMP-10). */
function shown(g: GrowMyPay): GrowMyPay {
  const { perDaySen: _kept, ...trainingDay } = g.cards.trainingDay;
  return { ...g, cards: { ...g.cards, trainingDay } };
}

export async function putGrowCard(req: Request, res: Response): Promise<void> {
  const key = req.params.card;
  if (!isGrowCardKey(key)) { res.status(404).json({ message: 'That card doesn’t exist.' }); return; }
  const parsed = schemas[key].safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Check the card and try again.' }); return; }
  const card = parsed.data as GrowCards[typeof key];
  const problem = growCardProblem(key, card);
  if (problem) { res.status(400).json({ message: problem }); return; }
  res.json(shown(await saveGrowCard(key, card)));
}
