import { Router } from 'express';
import {
  completeStaffOnboarding, getMyOnboardingPage, getStaffOnboardingPage, listStaffOnboarding, markAllDone,
  startStaffOnboarding, tickHrTask, tickOwnTask, updateToLatestSteps,
} from '../controllers/staff-onboarding.controller.js';
import { authMiddleware } from '../middlewares/auth.middleware.js';
import { storedTeacherParam } from '../middlewares/storedTeacherParam.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { selfOrTeam, wholeSchoolHr } from '../middlewares/teamAccess.middleware.js';

export const staffOnboardingRouter = Router();

// HR's checklist — ticked by HR, never the staff member themselves.
staffOnboardingRouter.get('/staff-onboarding', authMiddleware, wholeSchoolHr(), asyncHandler(listStaffOnboarding));
// One joiner's page, both lists by period (BR-ONB-21; ADR 0043).
staffOnboardingRouter.get('/staff-onboarding/:teacherId', authMiddleware, storedTeacherParam(), wholeSchoolHr(), asyncHandler(getStaffOnboardingPage));
// One task at a time, refused when the steps changed (BR-ONB-23).
staffOnboardingRouter.put('/teachers/:teacherId/onboarding/tick', authMiddleware, storedTeacherParam(), wholeSchoolHr(), asyncHandler(tickHrTask));
staffOnboardingRouter.put('/teachers/:teacherId/my-onboarding/tick', authMiddleware, storedTeacherParam(), selfOrTeam(), asyncHandler(tickOwnTask));
staffOnboardingRouter.post('/teachers/:teacherId/onboarding/mark-all', authMiddleware, storedTeacherParam(), wholeSchoolHr(), asyncHandler(markAllDone));
staffOnboardingRouter.post('/teachers/:teacherId/onboarding/update-steps', authMiddleware, storedTeacherParam(), wholeSchoolHr(), asyncHandler(updateToLatestSteps));
staffOnboardingRouter.post('/teachers/:teacherId/onboarding/complete', authMiddleware, storedTeacherParam(), wholeSchoolHr(), asyncHandler(completeStaffOnboarding));
// Put an existing staff member onto onboarding (Staff page → ⋯ → Create Onboarding Tasks).
staffOnboardingRouter.post('/teachers/:teacherId/onboarding/start', authMiddleware, storedTeacherParam(), wholeSchoolHr(), asyncHandler(startStaffOnboarding));

// The new joiner's own checklist — the teacher themselves, or HR on their behalf.
staffOnboardingRouter.get('/teachers/:teacherId/my-onboarding', authMiddleware, storedTeacherParam(), selfOrTeam(), asyncHandler(getMyOnboardingPage));
