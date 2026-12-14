import { Router } from 'express';
import { getPersonalTasks, patchPersonalTask, postPersonalTask, removePersonalTask } from '../controllers/personal-tasks.controller.js';
import { authMiddleware } from '../middlewares/auth.middleware.js';
import { ownTeacher, selfOrLineAbove } from '../middlewares/teamAccess.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const personalTasksRouter = Router();

// A staff member's own plans on their timetable (ADR 0033). Never selfOrLineManager: that also lets in admins, Tools and
// whole-school HR, and these titles are private to the person and the people above them in the reporting line.
personalTasksRouter.get('/teachers/:teacherId/personal-tasks', authMiddleware, selfOrLineAbove(), asyncHandler(getPersonalTasks));
personalTasksRouter.post('/teachers/:teacherId/personal-tasks', authMiddleware, ownTeacher(), asyncHandler(postPersonalTask));
personalTasksRouter.patch('/teachers/:teacherId/personal-tasks/:taskId', authMiddleware, ownTeacher(), asyncHandler(patchPersonalTask));
personalTasksRouter.delete('/teachers/:teacherId/personal-tasks/:taskId', authMiddleware, ownTeacher(), asyncHandler(removePersonalTask));
