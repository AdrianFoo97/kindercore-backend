import type { Request, Response } from 'express';
import { semesterOn, semesterProblem } from '../services/payIncentives.logic.js';
import { NOT_ON_YOUR_LIST } from '../services/externalTraining.logic.js';
import { staffCoursePageOf, staffTrainingOf } from '../services/staffTraining.service.js';

// The staff's own training pages (ADR 0095 §8): the list (and the My training card) and one course. The person only — the
// routes' ownTeacher() gate; recorders and admins read …/training/records. Not access-logged: it is their own record.

const STAFF_GONE = 'This staff member no longer exists.';

/** `?semester=2026-S1` picks a past semester (missing: this one); anything else answers 400, never a guess. Undefined once answered. */
function askedSemester(req: Request, res: Response): string | null | undefined {
  const asked = typeof req.query.semester === 'string' ? req.query.semester : null;
  if (asked === null) return null;
  const problem = semesterProblem(asked, semesterOn());
  if (problem) { res.status(400).json({ message: problem }); return undefined; }
  return asked;
}

export async function getStaffTraining(req: Request, res: Response): Promise<void> {
  const semester = askedSemester(req, res);
  if (semester === undefined) return;
  const training = await staffTrainingOf(req.params.teacherId, semester);
  if (!training) { res.status(404).json({ message: STAFF_GONE }); return; }
  res.json(training);
}

export async function getStaffCourse(req: Request, res: Response): Promise<void> {
  const semester = askedSemester(req, res);
  if (semester === undefined) return;
  const page = await staffCoursePageOf(req.params.teacherId, req.params.courseId, semester);
  if (page === 'NO_STAFF') { res.status(404).json({ message: STAFF_GONE }); return; }
  if (page === 'NOT_ON_LIST') { res.status(404).json({ message: NOT_ON_YOUR_LIST }); return; }
  res.json(page);
}
