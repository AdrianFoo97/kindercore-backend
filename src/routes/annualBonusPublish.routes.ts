import { Router } from 'express';
import { getBonusPublications, postBonusPublish, postBonusUnpublish } from '../controllers/annualBonusPublish.controller.js';
import { authMiddleware, requireModule, requireView } from '../middlewares/auth.middleware.js';
import { MODULES } from '../constants/authModules.js';
import { BONUS_PUBLISH_FUNCTION } from '../constants/accessRoles.js';
import { logSensitiveAccess } from '../middlewares/accessLog.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const annualBonusPublishRouter = Router();

// Analysis → Annual Bonus (ADR 0090): each month's bonus and whether it's published (the page's own module), and
// publishing / taking back ("Publish the annual bonus" — the Finance Manager's, never the Principal's).
annualBonusPublishRouter.get('/annual-bonus/publications', authMiddleware, requireModule(MODULES.ANALYSIS), logSensitiveAccess('FINANCE'), asyncHandler(getBonusPublications));
annualBonusPublishRouter.post('/annual-bonus/publications/:year/:month/publish', authMiddleware, requireView(BONUS_PUBLISH_FUNCTION), asyncHandler(postBonusPublish));
annualBonusPublishRouter.post('/annual-bonus/publications/:year/:month/unpublish', authMiddleware, requireView(BONUS_PUBLISH_FUNCTION), asyncHandler(postBonusUnpublish));
