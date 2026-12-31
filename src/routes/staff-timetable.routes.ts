import { Router } from 'express';
import { getClassTimetable, getStaffTimetable, getStaffTimetableTeam, getTimetableClasses } from '../controllers/staff-timetable.controller.js';
import { authMiddleware } from '../middlewares/auth.middleware.js';
import { storedTeacherParam } from '../middlewares/storedTeacherParam.middleware.js';
import { getMyShadowing, getStaffShadowing, putStaffShadowing } from '../controllers/staff-shadowing.controller.js';
import { ownTeacher, selfOrLineManager, shadowingSetter } from '../middlewares/teamAccess.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const staffTimetableRouter = Router();

// Your own timetable, or someone below you in the reporting line (your team).
staffTimetableRouter.get('/teachers/:teacherId/timetable', authMiddleware, storedTeacherParam(), selfOrLineManager(), asyncHandler(getStaffTimetable));
staffTimetableRouter.get('/teachers/:teacherId/timetable/team', authMiddleware, storedTeacherParam(), selfOrLineManager(), asyncHandler(getStaffTimetableTeam));
// Shadowing (ADR 0079): whose lessons you see, and who shadows you — the person themselves only (never selfOrLineManager:
// managers, planners and HR see a person's own day, BR-PLAN-139). Set by planners and whole-school HR, from the Planner's
// Details → Teachers and the staff record alike.
staffTimetableRouter.get('/teachers/:teacherId/timetable/shadowing', authMiddleware, storedTeacherParam(), ownTeacher(), asyncHandler(getMyShadowing));
staffTimetableRouter.get('/staff-shadowing', authMiddleware, shadowingSetter(), asyncHandler(getStaffShadowing));
staffTimetableRouter.put('/staff-shadowing/:teacherId', authMiddleware, storedTeacherParam(), shadowingSetter(), asyncHandler(putStaffShadowing));
// Class timetables are shared with every staff member (subjects, times and who teaches).
staffTimetableRouter.get('/timetable/classes', authMiddleware, asyncHandler(getTimetableClasses));
staffTimetableRouter.get('/timetable/classes/:classId', authMiddleware, asyncHandler(getClassTimetable));
