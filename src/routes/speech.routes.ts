import { Router } from 'express';
import { generateStudentSpeech, getStudentSpeech, getStudentSpeechAudio } from '../controllers/speech.controller.js';
import { authMiddleware, adminMiddleware, requireModule } from '../middlewares/auth.middleware.js';
import { MODULES } from '../constants/authModules.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const speechRouter = Router();

// Admin-triggered generation — not exposed to hardware. Clips are private files: staff play them here, signed in;
// the physical reader gets a short-lived signed link from the attendance scan (attendance.routes.ts).
speechRouter.post('/students/:id/speech', authMiddleware, adminMiddleware, asyncHandler(generateStudentSpeech));
// Literal sub-path before any broader /students/:id/speech route.
speechRouter.get('/students/:id/speech/audio', authMiddleware, requireModule(MODULES.STUDENTS), asyncHandler(getStudentSpeechAudio));
speechRouter.get('/students/:id/speech', authMiddleware, requireModule(MODULES.STUDENTS), asyncHandler(getStudentSpeech));
