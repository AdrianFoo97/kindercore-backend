import { Request, Response } from 'express';
import { ensureTeacher } from './pointsShared.js';
import { momentFor, momentsFor, strengthsFor } from '../services/strengths.service.js';
import { isOwnTeacher } from '../middlewares/auth.middleware.js';
import { isWholeSchoolHr } from '../middlewares/teamAccess.middleware.js';
import { POINTS_REQUEST_FILES_DIR, grantFileFor } from '../services/pointsRequestFiles.service.js';
import { fileStem, sendPrivateFile } from '../services/privateUploads.service.js';

// My strengths (FB-116; BR-PTS-183 to 199). Who may read is the route's strengthsReader(). The replies carry no points, no
// granter or approver and no account ids (BR-PTS-193); the nominator's words come only with a moment's sheet, to those
// mayReadMomentNote allows (ADR 0080, 0089). Not an appraisal, so not logged as sensitive (BR-PTS-199).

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

/**
 * One moment's sheet (ADR 0080): 404 unless it's this person's moment from an approved nomination. In View Staff App the
 * reader is the person (ADR 0067), so it sees what they see.
 */
export async function getMoment(req: Request, res: Response): Promise<void> {
  const { teacherId, momentId } = req.params;
  const moment = await momentFor(teacherId, momentId, { userId: req.user!.id, isOwner: isOwnTeacher(req), isWholeSchoolHr: await isWholeSchoolHr(req) });
  if (!moment) { res.status(404).json({ message: 'Moment not found' }); return; }
  res.json(moment);
}

/** A photo or video on one of the person's moments (BR-PTS-241; ADR 0054): the route's strengthsReader() is who may open it. */
export async function getMomentFile(req: Request, res: Response): Promise<void> {
  const file = await grantFileFor(req.params.teacherId, req.params.momentId, fileStem(req.params.fileId));
  if (!file) { res.status(404).json({ message: 'File not found' }); return; }
  sendPrivateFile(res, POINTS_REQUEST_FILES_DIR, file.fileName, file.mime);
}
