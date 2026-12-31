import { Router } from 'express';
import { getTrainingCourses, putTrainingCourses } from '../controllers/externalTraining.controller.js';
import { authMiddleware } from '../middlewares/auth.middleware.js';
import { trainingListAccess } from '../middlewares/teamAccess.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

// External training (external-training.md; ADR 0095). The course list: admins, and the HR module with "Manage the
// training list" or "See pay & salaries" — each part of a save checked against which (trainingChangeRefusal).

export const externalTrainingRouter = Router();

externalTrainingRouter.get('/training/courses', authMiddleware, trainingListAccess(), asyncHandler(getTrainingCourses));
externalTrainingRouter.put('/training/courses', authMiddleware, trainingListAccess(), asyncHandler(putTrainingCourses));
