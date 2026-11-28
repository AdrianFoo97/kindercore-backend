import { Router } from 'express';
import { getClassTimetable, getStaffTimetable, getStaffTimetableTeam, getTimetableClasses } from '../controllers/staff-timetable.controller.js';
import { authMiddleware } from '../middlewares/auth.middleware.js';
import { selfOrLineManager } from '../middlewares/teamAccess.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const staffTimetableRouter = Router();

// Your own timetable, or someone below you in the reporting line (your team).
staffTimetableRouter.get('/teachers/:teacherId/timetable', authMiddleware, selfOrLineManager(), asyncHandler(getStaffTimetable));
staffTimetableRouter.get('/teachers/:teacherId/timetable/team', authMiddleware, selfOrLineManager(), asyncHandler(getStaffTimetableTeam));
// Class timetables are shared with every staff member (subjects, times and who teaches).
staffTimetableRouter.get('/timetable/classes', authMiddleware, asyncHandler(getTimetableClasses));
staffTimetableRouter.get('/timetable/classes/:classId', authMiddleware, asyncHandler(getClassTimetable));
