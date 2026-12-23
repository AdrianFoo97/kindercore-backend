import { Router } from 'express';
import {
  removeClaim, getClaimHistory, getClaimRoom, getMyClaims, getPersonClaims, getReceipt, getSchoolLimit, listClaims,
  listStaffOptions, patchClaim, postClaim, postNotPaid, postPaid, putOwnLimit, putSchoolLimit,
} from '../controllers/medicalClaims.controller.js';
import { authMiddleware } from '../middlewares/auth.middleware.js';
import { logSensitiveAccess } from '../middlewares/accessLog.middleware.js';
import { hrWithPay, ownTeacher, teamPay } from '../middlewares/teamAccess.middleware.js';
import { medicalClaimFilesUpload } from '../services/medicalClaimFiles.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

// Medical claims (medical-claims.md; ADR 0059) — HR with "See pay & salaries" (and admins), on their staff scope; the staff
// member reads their own only. Literal paths before :id paths; no file extension at the end of a path (the CDN).

export const medicalClaimsRouter = Router();

// HR: the list, the school's limit and the people a claim may be recorded for.
medicalClaimsRouter.get('/medical-claims', authMiddleware, hrWithPay(), logSensitiveAccess('MEDICAL'), asyncHandler(listClaims));
medicalClaimsRouter.get('/medical-claims/settings', authMiddleware, hrWithPay(), asyncHandler(getSchoolLimit));
medicalClaimsRouter.put('/medical-claims/settings', authMiddleware, hrWithPay(), asyncHandler(putSchoolLimit));
medicalClaimsRouter.get('/medical-claims/staff', authMiddleware, hrWithPay(), asyncHandler(listStaffOptions));

// HR: one person's claims, limit and receipts — teamPay: the HR module, "See pay & salaries", and the person in their scope.
medicalClaimsRouter.get('/medical-claims/staff/:teacherId', authMiddleware, teamPay(), logSensitiveAccess('MEDICAL'), asyncHandler(getPersonClaims));
medicalClaimsRouter.get('/medical-claims/staff/:teacherId/room', authMiddleware, teamPay(), logSensitiveAccess('MEDICAL'), asyncHandler(getClaimRoom));
medicalClaimsRouter.put('/medical-claims/staff/:teacherId/limit', authMiddleware, teamPay(), asyncHandler(putOwnLimit));
medicalClaimsRouter.post('/medical-claims/staff/:teacherId/claims', authMiddleware, teamPay(), medicalClaimFilesUpload, asyncHandler(postClaim));
medicalClaimsRouter.patch('/medical-claims/staff/:teacherId/claims/:claimId', authMiddleware, teamPay(), medicalClaimFilesUpload, asyncHandler(patchClaim));
medicalClaimsRouter.delete('/medical-claims/staff/:teacherId/claims/:claimId', authMiddleware, teamPay(), asyncHandler(removeClaim));
medicalClaimsRouter.post('/medical-claims/staff/:teacherId/claims/:claimId/paid', authMiddleware, teamPay(), asyncHandler(postPaid));
medicalClaimsRouter.post('/medical-claims/staff/:teacherId/claims/:claimId/not-paid', authMiddleware, teamPay(), asyncHandler(postNotPaid));
medicalClaimsRouter.get('/medical-claims/staff/:teacherId/claims/:claimId/history', authMiddleware, teamPay(), logSensitiveAccess('MEDICAL'), asyncHandler(getClaimHistory));
medicalClaimsRouter.get('/medical-claims/staff/:teacherId/claims/:claimId/files/:fileId', authMiddleware, teamPay(), logSensitiveAccess('MEDICAL'), asyncHandler(getReceipt));

// The staff member's own (BR-MED-22): the person only — no admin, manager or HR shortcut (HR reads through the routes above).
medicalClaimsRouter.get('/teachers/:teacherId/medical-claims', authMiddleware, ownTeacher(), asyncHandler(getMyClaims));
medicalClaimsRouter.get('/teachers/:teacherId/medical-claims/:claimId/files/:fileId', authMiddleware, ownTeacher(), asyncHandler(getReceipt));
