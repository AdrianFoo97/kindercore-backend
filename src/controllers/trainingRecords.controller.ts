import type { Request, Response } from 'express';
import { z } from 'zod';
import { trainingListAccessOf } from '../middlewares/teamAccess.middleware.js';
import { isOwnTeacher } from '../middlewares/auth.middleware.js';
import { MAX_COURSES, recordSemesterProblem, semesterOn, semesterProblem } from '../services/payIncentives.logic.js';
import { saveTrainingRecords, trainingRecordOf } from '../services/payIncentives.service.js';

// The staff record's Training section (external-training.md BR-TRN-11, 17; ADR 0095 §2, §5): which courses a person has
// Done for a semester, ticked by whoever may record their training (the trainingRecorder() gate — never their own, and it
// never needs pay). Every course on the list for their position can be ticked, counted toward the allowance or not. The
// person reads their own (selfOrTrainingRecorder); the allowance parts go only to a reader with pay.

const recordsSchema = z.object({
  semester: z.string({ error: 'Choose a semester.' }).max(10),
  courseIds: z.array(z.string().min(1).max(60)).max(MAX_COURSES),
  /** The Done course ids the page showed for the semester — a save from a page out of date is refused (409). */
  baseCourseIds: z.array(z.string().min(1).max(60), { error: 'Reload the page and try again.' }).max(MAX_COURSES),
});

/** Admins, and the HR module with "See pay & salaries" — the same pay the list's allowance needs (trainingListAccessOf). */
const readsPay = async (req: Request): Promise<boolean> => (await trainingListAccessOf(req)).seePay;

/** Who reads it: the person themselves is never told who recorded or decided (BR-TRN-18). */
const readerOf = async (req: Request) => ({ withPay: await readsPay(req), isPerson: isOwnTeacher(req) });

/** `?semester=2026-S1` picks a past semester; anything else is refused, not guessed at. */
export async function getTrainingRecords(req: Request, res: Response): Promise<void> {
  const asked = typeof req.query.semester === 'string' ? req.query.semester : null;
  if (asked !== null) {
    const problem = semesterProblem(asked, semesterOn());
    if (problem) { res.status(400).json({ message: problem }); return; }
  }
  const record = await trainingRecordOf(req.params.teacherId, asked, await readerOf(req));
  if (!record) { res.status(404).json({ message: 'This staff member no longer exists.' }); return; }
  res.json(record);
}

/** Saves the Done courses for a semester (a diff — only what changed is added or removed) from a page showing the record as
 *  it is stored now, then sends the record back. */
export async function putTrainingRecords(req: Request, res: Response): Promise<void> {
  const parsed = recordsSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Check the form and try again.' }); return; }
  const { semester, courseIds, baseCourseIds } = parsed.data;
  const problem = recordSemesterProblem(semester, semesterOn());
  if (problem) { res.status(400).json({ message: problem }); return; }
  const refusal = await saveTrainingRecords(req.params.teacherId, semester, courseIds, baseCourseIds, req.user!.id);
  if (refusal) { res.status(refusal.status).json({ message: refusal.message, ...(refusal.code ? { code: refusal.code } : {}) }); return; }
  res.json(await trainingRecordOf(req.params.teacherId, semester, await readerOf(req)));
}
