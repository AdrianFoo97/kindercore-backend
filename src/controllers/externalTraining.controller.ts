import type { Request, Response } from 'express';
import { z } from 'zod';
import { MAX_COURSES, type RequiredTraining } from '../services/payIncentives.logic.js';
import { readRequiredTraining, saveTrainingCourses } from '../services/payIncentives.service.js';
import { positionNames, unknownPositionIds } from '../services/positions.service.js';
import type { SentCourse, SentList, TrainingListAccess } from '../services/externalTraining.logic.js';

// Settings → External training (external-training.md BR-TRN-1 to 10; ADR 0095 §1, §5): the one course list, read and
// saved whole. Gate trainingListAccess(), which leaves the caller's access in res.locals: the courses themselves need
// "Manage the training list", the allowance amount, the minimum and each course's tick need "See pay & salaries" (admins
// both). A caller without pay is never sent those three, and each part of a save is checked against what they may change.

/** Room for a name typed a little long, so the check can say what's wrong instead of zod's words. */
const LOOSE = 1000;
const id = z.string().min(1).max(60);
const positionIds = z.union([z.literal('ALL'), z.array(z.string().min(1).max(60)).max(200)], { error: 'Choose the positions, or All positions.' });

const listSchema = z.object({
  allowanceSen: z.number({ error: 'Enter the allowance.' }).optional(),
  minOptional: z.number({ error: 'Enter how many optional courses are needed.' }).optional(),
  courses: z.array(z.object({
    id: id.optional(),
    name: z.string().max(LOOSE),
    mandatory: z.boolean(),
    frequency: z.enum(['SEMESTER', 'YEAR', 'ONCE'], { error: 'Choose how often each course is needed.' }),
    positionIds,
    countsToAllowance: z.boolean().optional(),
  }), { error: 'Add the courses.' }).max(MAX_COURSES, `List at most ${MAX_COURSES} courses.`),
});

/**
 * The list as this caller sees it: the courses still listed, with the allowance parts only for someone with pay, and the
 * positions to pick from — names only, so a keeper without pay never reads the positions endpoint and its salaries.
 */
async function listFor(training: RequiredTraining, access: TrainingListAccess) {
  const positions = await positionNames();
  const courses = training.courses.filter(c => !c.removed).map(({ removed: _removed, countsToAllowance, ...c }) => (
    access.seePay ? { ...c, countsToAllowance } : c
  ));
  return access.seePay
    ? { allowanceSen: training.allowanceSen, minOptional: training.minOptional, courses, positions, access }
    : { courses, positions, access };
}

/** Positions sent that no longer exist — leaving out the ones a course already had, which a save keeps as they are. */
async function newUnknownPositions(courses: SentCourse[], stored: RequiredTraining): Promise<string[]> {
  const had = (courseId: string | undefined) => {
    const was = stored.courses.find(c => c.id === courseId)?.positionIds;
    return new Set(Array.isArray(was) ? was : []);
  };
  const added = courses.flatMap(c => (Array.isArray(c.positionIds) ? c.positionIds.filter(p => !had(c.id).has(p)) : []));
  return unknownPositionIds(added);
}

const accessOf = (res: Response) => res.locals.trainingAccess as TrainingListAccess;

export async function getTrainingCourses(_req: Request, res: Response): Promise<void> {
  res.json(await listFor(await readRequiredTraining(), accessOf(res)));
}

export async function putTrainingCourses(req: Request, res: Response): Promise<void> {
  const parsed = listSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Check the form and try again.' }); return; }
  // zod types a union field as optional; it is required (a course without positions is refused above).
  const sent = parsed.data as SentList;
  if ((await newUnknownPositions(sent.courses, await readRequiredTraining())).length > 0) {
    res.status(400).json({ message: 'A position no longer exists — pick again.' });
    return;
  }
  const result = await saveTrainingCourses(sent, accessOf(res));
  if ('status' in result) { res.status(result.status).json({ message: result.message }); return; }
  res.json(await listFor(result.training, accessOf(res)));
}
