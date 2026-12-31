import type { Request, Response, NextFunction } from 'express';
import { asyncMiddleware } from '../utils/asyncHandler.js';
import { STAFF_GONE, storedTeacherId } from '../services/storedTeacherId.service.js';

/**
 * A teacher id in the address must be spelled exactly as stored (ADR 0093). Straight after authMiddleware on every route
 * whose address names a teacher: any other spelling ("T-HANA", "t-hana "), or an id nobody has, is 404 and no gate or
 * handler runs — so every later "is it their own?" check compares the stored id. After sign-in, so an unsigned caller
 * gets 401 and learns nothing of which ids exist.
 */
export function storedTeacherParam(name = 'teacherId') {
  return asyncMiddleware(async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const spelled = req.params[name];
    if (spelled !== undefined && (await storedTeacherId(spelled)) === spelled) { next(); return; }
    res.status(404).json({ message: STAFF_GONE });
  });
}
