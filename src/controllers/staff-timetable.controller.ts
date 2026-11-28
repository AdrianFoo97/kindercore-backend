import type { Request, Response } from 'express';
import { teamMembersOf, timetableClasses, timetableOf, timetableOfClass } from '../services/planner/staffTimetable.service.js';

// Staff app → the published timetable: your own, a class's, and (for someone
// with people below them in the reporting line) their team's.

/** GET /teachers/:teacherId/timetable — that person's own lessons and tasks only. */
export async function getStaffTimetable(req: Request, res: Response): Promise<void> {
  const t = await timetableOf(req.params.teacherId);
  if (!t) { res.status(404).json({ message: 'Staff member not found' }); return; }
  res.json(t);
}

/** GET /teachers/:teacherId/timetable/team — the people below them in the reporting line. */
export async function getStaffTimetableTeam(req: Request, res: Response): Promise<void> {
  res.json(await teamMembersOf(req.params.teacherId));
}

/** GET /timetable/classes — classes that have a published timetable. */
export async function getTimetableClasses(_req: Request, res: Response): Promise<void> {
  res.json(await timetableClasses());
}

/** GET /timetable/classes/:classId — one class's published timetable. */
export async function getClassTimetable(req: Request, res: Response): Promise<void> {
  const t = await timetableOfClass(req.params.classId);
  if (!t) { res.status(404).json({ message: 'That class has no published timetable.' }); return; }
  res.json(t);
}
