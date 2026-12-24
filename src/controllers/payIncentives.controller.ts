import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  MAX_COURSES, MAX_TIERS, ownIncentiveRefusal, recordSemesterProblem, requiredTrainingProblem, semesterOn, semesterProblem, tiersProblem,
} from '../services/payIncentives.logic.js';
import {
  incentiveSettings, personIncentives, saveCompletions, saveRequiredTraining, saveTier, saveTiers, type WriteRefusal,
} from '../services/payIncentives.service.js';

// Pay incentives (Settings → Training & qualification; the staff record's Salary section; the Earn more cards). The
// settings are HR's with "See pay & salaries" (hrWithPay); a person's record is read by them or HR on their team
// (selfOrTeamPay) and changed only by HR on their team (teamPay) — never by the person themselves.

/** Room for a name typed a little long, so the check below can say what's wrong instead of zod's words. */
const LOOSE = 1000;
const id = z.string().min(1).max(60);

const trainingSchema = z.object({
  allowanceSen: z.number({ error: 'Enter the allowance.' }),
  minOptional: z.number({ error: 'Enter how many optional courses are needed.' }),
  courses: z.array(z.object({ id: id.optional(), name: z.string().max(LOOSE), mandatory: z.boolean() }), { error: 'Add the courses.' })
    .max(MAX_COURSES, `List at most ${MAX_COURSES} courses.`),
});
const tiersSchema = z.object({
  tiers: z.array(z.object({ id: id.optional(), name: z.string().max(LOOSE), condition: z.string().max(LOOSE).default(''), amountSen: z.number({ error: 'Enter the amount.' }) }))
    .max(MAX_TIERS, `List at most ${MAX_TIERS} tiers.`),
});
const completionsSchema = z.object({ semester: z.string({ error: 'Choose a semester.' }).max(10), courseIds: z.array(id).max(MAX_COURSES) });
const tierSchema = z.object({ tierId: id.nullable() });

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

export async function putTraining(req: Request, res: Response): Promise<void> {
  const parsed = trainingSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  const problem = requiredTrainingProblem(parsed.data);
  if (problem) { res.status(400).json({ message: problem }); return; }
  const training = await saveRequiredTraining(parsed.data);
  res.json({ training });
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

export async function putCompletions(req: Request, res: Response): Promise<void> {
  if (refusedAsOwn(req, res)) return;
  const parsed = completionsSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  const problem = recordSemesterProblem(parsed.data.semester, semesterOn());
  if (problem) { res.status(400).json({ message: problem }); return; }
  const refusal = await saveCompletions(req.params.teacherId, parsed.data.semester, parsed.data.courseIds, req.user!.id);
  if (refusal) { refuse(res, refusal); return; }
  res.json(await personIncentives(req.params.teacherId, parsed.data.semester));
}

export async function putTier(req: Request, res: Response): Promise<void> {
  if (refusedAsOwn(req, res)) return;
  const parsed = tierSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  const refusal = await saveTier(req.params.teacherId, parsed.data.tierId, req.user!.id);
  if (refusal) { refuse(res, refusal); return; }
  res.json(await personIncentives(req.params.teacherId, null));
}
