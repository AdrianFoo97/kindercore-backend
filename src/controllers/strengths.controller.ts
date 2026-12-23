import { Request, Response } from 'express';
import { ensureTeacher } from './pointsShared.js';
import { momentsFor, strengthsFor } from '../services/strengths.service.js';
import { isWholeSchoolHr } from '../middlewares/teamAccess.middleware.js';
import { POINTS_REQUEST_FILES_DIR, grantFileFor } from '../services/pointsRequestFiles.service.js';
import { fileStem, sendPrivateFile } from '../services/privateUploads.service.js';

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
  res.json(await momentsFor(teacherId, await isWholeSchoolHr(req)));
}

/** A photo or video on one of the person's moments (BR-PTS-241; ADR 0054): the route's strengthsReader() is who may open it. */
export async function getMomentFile(req: Request, res: Response): Promise<void> {
  const file = await grantFileFor(req.params.teacherId, req.params.momentId, fileStem(req.params.fileId));
  if (!file) { res.status(404).json({ message: 'File not found' }); return; }
  sendPrivateFile(res, POINTS_REQUEST_FILES_DIR, file.fileName, file.mime);
}
