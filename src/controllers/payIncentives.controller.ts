import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  MAX_TIERS, ownIncentiveRefusal, semesterOn, semesterProblem, tiersProblem,
} from '../services/payIncentives.logic.js';
import {
  incentiveSettings, personIncentives, saveTier, saveTiers, type WriteRefusal,
} from '../services/payIncentives.service.js';

// Pay incentives (Settings → Training & qualification; the staff record's Salary section; the Earn more cards). The
// settings are HR's with "See pay & salaries" (hrWithPay); a person's record is read by them or HR on their team
// (selfOrTeamPay) and changed only by HR on their team (teamPay) — never by the person themselves.

/** Room for a name typed a little long, so the check below can say what's wrong instead of zod's words. */
const LOOSE = 1000;
const id = z.string().min(1).max(60);

const tiersSchema = z.object({
  tiers: z.array(z.object({ id: id.optional(), name: z.string().max(LOOSE), condition: z.string().max(LOOSE).default(''), amountSen: z.number({ error: 'Enter the amount.' }) }))
    .max(MAX_TIERS, `List at most ${MAX_TIERS} tiers.`),
});
const tierSchema = z.object({ tierId: id.nullable() });

const OUT_OF_DATE = 'This page is out of date. Reload it and try again.';

const badRequest = (res: Response, error: z.ZodError) => res.status(400).json({ message: error.issues[0]?.message ?? 'Check the form and try again.' });
const refuse = (res: Response, r: WriteRefusal) => res.status(r.status).json({ message: r.message });

/** 403 when it's the caller's own record — the first check of every write, before the body is read. */
function refusedAsOwn(req: Request, res: Response): boolean {
  const refusal = ownIncentiveRefusal(req.user?.teacherId, req.params.teacherId);
  if (refusal) res.status(403).json({ message: refusal });
  return !!refusal;
}

export async function getSettings(_req: Request, res: Response): Promise<void> {
  res.json(await incentiveSettings());
}

/**
 * The course list’s save from before external training: it can’t say who may change which part, so it is refused — the
 * list has one save, PUT /api/training/courses (ADR 0095 §1). A page still open from before is told to reload.
 */
export async function putTraining(_req: Request, res: Response): Promise<void> {
  res.status(409).json({ message: OUT_OF_DATE });
}

export async function putTiers(req: Request, res: Response): Promise<void> {
  const parsed = tiersSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  const problem = tiersProblem(parsed.data.tiers);
  if (problem) { res.status(400).json({ message: problem }); return; }
  const result = await saveTiers(parsed.data.tiers);
  if ('refusal' in result) { res.status(409).json({ message: result.refusal }); return; }
  res.json(result);
}

/** `?semester=2026-S1` picks a past semester; anything else is refused, not guessed at. */
export async function getPerson(req: Request, res: Response): Promise<void> {
  const asked = typeof req.query.semester === 'string' ? req.query.semester : null;
  if (asked !== null) {
    const problem = semesterProblem(asked, semesterOn());
    if (problem) { res.status(400).json({ message: problem }); return; }
  }
  const person = await personIncentives(req.params.teacherId, asked);
  if (!person) { res.status(404).json({ message: 'This staff member no longer exists.' }); return; }
  res.json(person);
}

/**
 * The Salary section's training ticks from before external training: ticking moved to the Training section
 * (PUT /api/teachers/:teacherId/training/records; ADR 0095 §6). A page still open from before is told to reload.
 */
export async function putCompletions(_req: Request, res: Response): Promise<void> {
  res.status(409).json({ message: OUT_OF_DATE });
}

export async function putTier(req: Request, res: Response): Promise<void> {
  if (refusedAsOwn(req, res)) return;
  const parsed = tierSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  const refusal = await saveTier(req.params.teacherId, parsed.data.tierId, req.user!.id);
  if (refusal) { refuse(res, refusal); return; }
  res.json(await personIncentives(req.params.teacherId, null));
}
