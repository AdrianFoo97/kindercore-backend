import { Router } from 'express';
import { getPerson, getSettings, putCompletions, putTier, putTiers, putTraining } from '../controllers/payIncentives.controller.js';
import { authMiddleware } from '../middlewares/auth.middleware.js';
import { storedTeacherParam } from '../middlewares/storedTeacherParam.middleware.js';
import { logSensitiveAccess } from '../middlewares/accessLog.middleware.js';
import { hrWithPay, selfOrTeamPay, teamPay } from '../middlewares/teamAccess.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

// Pay incentives: required training (per-semester allowance) and qualification tiers. Settings: HR with "See pay &
// salaries" (and admins). A person's record: read by them or HR on their team; changed only by HR on their team, never
// by the person themselves (admins included — refusedAsOwn in the controller).

export const payIncentivesRouter = Router();

payIncentivesRouter.get('/pay-incentives/settings', authMiddleware, hrWithPay(), asyncHandler(getSettings));
payIncentivesRouter.put('/pay-incentives/settings/training', authMiddleware, hrWithPay(), asyncHandler(putTraining));
payIncentivesRouter.put('/pay-incentives/settings/tiers', authMiddleware, hrWithPay(), asyncHandler(putTiers));

payIncentivesRouter.get('/teachers/:teacherId/pay-incentives', authMiddleware, storedTeacherParam(), selfOrTeamPay(), logSensitiveAccess('STAFF_PAY'), asyncHandler(getPerson));
// Gone — ticking moved to the Training section: answers 409, so a Salary section open from before reloads. Its gate stays
// (only pay holders had that section), so nothing new opens to every signed-in user.
payIncentivesRouter.put('/teachers/:teacherId/pay-incentives/training', authMiddleware, storedTeacherParam(), teamPay(), asyncHandler(putCompletions));
payIncentivesRouter.put('/teachers/:teacherId/pay-incentives/tier', authMiddleware, storedTeacherParam(), teamPay(), asyncHandler(putTier));
