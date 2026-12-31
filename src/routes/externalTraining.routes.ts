import { Router } from 'express';
import { getTrainingCourses, putTrainingCourses } from '../controllers/externalTraining.controller.js';
import { authMiddleware } from '../middlewares/auth.middleware.js';
import { getTrainingRecords, putTrainingRecords } from '../controllers/trainingRecords.controller.js';
import { storedTeacherParam } from '../middlewares/storedTeacherParam.middleware.js';
import { selfOrTrainingRecorder, trainingListAccess, trainingRecorder } from '../middlewares/teamAccess.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

// External training (external-training.md; ADR 0095). The course list: admins, and the HR module with "Manage the
// training list" or "See pay & salaries" — each part of a save checked against which (trainingChangeRefusal). A
// person's Done records: read by them or whoever may record their training, ticked only by the latter (trainingRecorder —
// never their own; no pay needed).

export const externalTrainingRouter = Router();

externalTrainingRouter.get('/training/courses', authMiddleware, trainingListAccess(), asyncHandler(getTrainingCourses));
externalTrainingRouter.put('/training/courses', authMiddleware, trainingListAccess(), asyncHandler(putTrainingCourses));

externalTrainingRouter.get('/teachers/:teacherId/training/records', authMiddleware, storedTeacherParam(), selfOrTrainingRecorder(), asyncHandler(getTrainingRecords));
externalTrainingRouter.put('/teachers/:teacherId/training/records', authMiddleware, storedTeacherParam(), trainingRecorder(), asyncHandler(putTrainingRecords));
