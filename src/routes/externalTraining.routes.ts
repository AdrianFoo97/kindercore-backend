import { Router } from 'express';
import { getTrainingCourses, putTrainingCourses } from '../controllers/externalTraining.controller.js';
import { authMiddleware } from '../middlewares/auth.middleware.js';
import { logSensitiveAccess } from '../middlewares/accessLog.middleware.js';
import { deleteProof, getProofFile, postApprove, postProof, postReject } from '../controllers/trainingProofs.controller.js';
import { OWN_PROOFS_ONLY, OWN_TRAINING_ONLY, OWN_WITHDRAW_ONLY } from '../services/externalTraining.logic.js';
import { getStaffCourse, getStaffTraining } from '../controllers/staffTraining.controller.js';
import { trainingProofFilesUpload } from '../services/trainingProofs.service.js';
import { getTrainingRecords, putTrainingRecords } from '../controllers/trainingRecords.controller.js';
import { storedTeacherParam } from '../middlewares/storedTeacherParam.middleware.js';
import { ownTeacher, selfOrTrainingRecorder, trainingListAccess, trainingRecorder } from '../middlewares/teamAccess.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

// External training (external-training.md; ADR 0095). The course list: admins, and the HR module with "Manage the
// training list" or "See pay & salaries" — each part of a save checked against which (trainingChangeRefusal). A
// person's Done records: read by them or whoever may record their training, ticked only by the latter (trainingRecorder —
// never their own; no pay needed). A proof of a course done: sent and withdrawn by the person only (ownTeacher,
// checked before the upload is read), approved or rejected by whoever may record their training, a file opened by either
// and logged (Training proofs). File addresses carry no extension (the CDN answers .jpg/.pdf itself). The staff's own
// pages (ADR 0095 §8): read by the person only, never logged.

export const externalTrainingRouter = Router();

externalTrainingRouter.get('/training/courses', authMiddleware, trainingListAccess(), asyncHandler(getTrainingCourses));
externalTrainingRouter.put('/training/courses', authMiddleware, trainingListAccess(), asyncHandler(putTrainingCourses));

externalTrainingRouter.get('/teachers/:teacherId/training/records', authMiddleware, storedTeacherParam(), selfOrTrainingRecorder(), asyncHandler(getTrainingRecords));
externalTrainingRouter.put('/teachers/:teacherId/training/records', authMiddleware, storedTeacherParam(), trainingRecorder(), asyncHandler(putTrainingRecords));

externalTrainingRouter.post('/teachers/:teacherId/training/proofs', authMiddleware, storedTeacherParam(), ownTeacher('teacherId', OWN_PROOFS_ONLY), trainingProofFilesUpload, asyncHandler(postProof));
externalTrainingRouter.delete('/teachers/:teacherId/training/proofs/:proofId', authMiddleware, storedTeacherParam(), ownTeacher('teacherId', OWN_WITHDRAW_ONLY), asyncHandler(deleteProof));
externalTrainingRouter.post('/teachers/:teacherId/training/proofs/:proofId/approve', authMiddleware, storedTeacherParam(), trainingRecorder(), asyncHandler(postApprove));
externalTrainingRouter.post('/teachers/:teacherId/training/proofs/:proofId/reject', authMiddleware, storedTeacherParam(), trainingRecorder(), asyncHandler(postReject));
externalTrainingRouter.get('/teachers/:teacherId/training/proofs/:proofId/files/:fileId', authMiddleware, storedTeacherParam(), selfOrTrainingRecorder(), logSensitiveAccess('TRAINING_PROOFS'), asyncHandler(getProofFile));

externalTrainingRouter.get('/teachers/:teacherId/training/external', authMiddleware, storedTeacherParam(), ownTeacher('teacherId', OWN_TRAINING_ONLY), asyncHandler(getStaffTraining));
externalTrainingRouter.get('/teachers/:teacherId/training/external/:courseId', authMiddleware, storedTeacherParam(), ownTeacher('teacherId', OWN_TRAINING_ONLY), asyncHandler(getStaffCourse));
