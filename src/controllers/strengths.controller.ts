import { Request, Response } from 'express';
import { ensureTeacher } from './pointsShared.js';
import { momentsFor, strengthsFor } from '../services/strengths.service.js';

// My strengths (FB-116; BR-PTS-183 to 199). Who may read is the route's strengthsReader(). The replies carry no points, no
// granter or approver, no note and no account ids (BR-PTS-193). Not an appraisal, so not logged as sensitive (BR-PTS-199).

export async function getStrengths(req: Request, res: Response): Promise<void> {
  const { teacherId } = req.params;
  if (!(await ensureTeacher(teacherId, res))) return;
  res.json(await strengthsFor(teacherId));
}

export async function getMoments(req: Request, res: Response): Promise<void> {
  const { teacherId } = req.params;
  if (!(await ensureTeacher(teacherId, res))) return;
  res.json(await momentsFor(teacherId));
}
