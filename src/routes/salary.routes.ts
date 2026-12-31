import { deleteSeniority, getSeniority, postSeniority, putSeniority } from '../controllers/seniority.controller.js';
import { Router } from 'express';
import {
  getDepartments, upsertDepartment, deleteDepartment,
  getPositions, upsertPosition, deletePosition, setPositionReportsTo,
  getLevelIncentives, upsertLevelIncentives,
  getTeachersWithSalary, getTeacherSalary, getPayrollByMonth, getTeacherWeightsByMonth,
  getEmployerContributions,
} from '../controllers/salary.controller.js';
import { authMiddleware, adminMiddleware } from '../middlewares/auth.middleware.js';
import { storedTeacherParam } from '../middlewares/storedTeacherParam.middleware.js';
import { logSensitiveAccess } from '../middlewares/accessLog.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { payrollAccess, selfOrTeamPay, hrWithPay, teamPay, wholeSchoolHr } from '../middlewares/teamAccess.middleware.js';

export const salaryRouter = Router();

salaryRouter.get('/departments', authMiddleware, asyncHandler(getDepartments));
salaryRouter.put('/departments/:departmentId', authMiddleware, adminMiddleware, asyncHandler(upsertDepartment));
salaryRouter.delete('/departments/:departmentId', authMiddleware, adminMiddleware, asyncHandler(deleteDepartment));
salaryRouter.get('/positions', authMiddleware, asyncHandler(getPositions));
salaryRouter.put('/positions/:positionId', authMiddleware, hrWithPay(), asyncHandler(upsertPosition));
// Organisational structure: who a position reports to (Settings → HR Planning).
salaryRouter.put('/positions/:positionId/reports-to', authMiddleware, hrWithPay(), asyncHandler(setPositionReportsTo));
salaryRouter.delete('/positions/:positionId', authMiddleware, hrWithPay(), asyncHandler(deletePosition));
salaryRouter.get('/level-incentives', authMiddleware, asyncHandler(getLevelIncentives));
salaryRouter.put('/level-incentives', authMiddleware, hrWithPay(), asyncHandler(upsertLevelIncentives));
salaryRouter.get('/teachers', authMiddleware, payrollAccess(), logSensitiveAccess('PAYROLL'), asyncHandler(getTeachersWithSalary));
// A staff member's own pay (their Pay tab), or HR's view of it.
salaryRouter.get('/teachers/:teacherId', authMiddleware, storedTeacherParam(), selfOrTeamPay(), logSensitiveAccess('STAFF_PAY'), asyncHandler(getTeacherSalary));
salaryRouter.get('/payroll-by-month', authMiddleware, payrollAccess(), logSensitiveAccess('PAYROLL'), asyncHandler(getPayrollByMonth));
// Every staff member's profit-share weight, position, level and days worked —
// HR / Finance / Analysis. Teachers see only the team pools (no weight, no share) via /teachers/:id/pay-pools.
salaryRouter.get('/teacher-weights-by-month', authMiddleware, payrollAccess(), logSensitiveAccess('PAYROLL'), asyncHandler(getTeacherWeightsByMonth));
// Seniority wages (staff-records.md §15): a person's increments + next due date (HR with pay for them); add (same); change /
// delete (whole-school HR with pay); the monthly "Increments due" list (pay access).
salaryRouter.get('/teachers/:teacherId/seniority', authMiddleware, storedTeacherParam(), teamPay(), logSensitiveAccess('STAFF_PAY'), asyncHandler(getSeniority));
salaryRouter.post('/teachers/:teacherId/seniority', authMiddleware, storedTeacherParam(), teamPay(), asyncHandler(postSeniority));
salaryRouter.put('/seniority/:id', authMiddleware, wholeSchoolHr(), payrollAccess(), asyncHandler(putSeniority));
salaryRouter.delete('/seniority/:id', authMiddleware, wholeSchoolHr(), payrollAccess(), asyncHandler(deleteSeniority));
salaryRouter.get('/employer-contributions', authMiddleware, payrollAccess(), logSensitiveAccess('PAYROLL'), asyncHandler(getEmployerContributions));
