import { Router } from 'express';
import { getGrowMyPay, putGrowCard } from '../controllers/growMyPay.controller.js';
import { authMiddleware } from '../middlewares/auth.middleware.js';
import { hrWithPay } from '../middlewares/teamAccess.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

// Settings → Grow my pay: the "Ways your earnings can grow" cards in My pay. Read by any signed-in person (staff draw the
// cards from it); each card saved by HR with "See pay & salaries" (and admins), as Training & qualification.

export const growMyPayRouter = Router();

growMyPayRouter.get('/grow-my-pay', authMiddleware, asyncHandler(getGrowMyPay));
growMyPayRouter.put('/grow-my-pay/:card', authMiddleware, hrWithPay(), asyncHandler(putGrowCard));
