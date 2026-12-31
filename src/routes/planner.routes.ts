import { Router } from 'express';
import {
  getTeachers, createTeacher, updateTeacher, deleteTeacher,
  getClassrooms, createClassroom, updateClassroom, deleteClassroom,
  getSubjects, createSubject, updateSubject, deleteSubject, postCopyBranch, replaceBlocks, postAutoPlan, postSwapBlocks, postApplyBlockChanges,
  getBlocks, createBlock, updateBlock, deleteBlock,
  duplicateBlock, copyWeek, checkConflicts,
  getSavedTimetables, saveTimetable, loadTimetable, deleteSavedTimetable, publishTimetable, unpublishTimetable,
} from '../controllers/planner.controller.js';
import { createTask, deleteTask, getTaskPlannedWhere, getTasks, updateTask } from '../controllers/planner-tasks.controller.js';
import { postSubjectPeriodCheck } from '../controllers/planner-subject-time.controller.js';
import { createTaskCategory, deleteTaskCategory, listTaskCategories, reorderTaskCategories, updateTaskCategory } from '../controllers/task-categories.controller.js';
import { authMiddleware, requireView } from '../middlewares/auth.middleware.js';
import { storedTeacherParam } from '../middlewares/storedTeacherParam.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { plannerOrHr, wholeSchoolHr } from '../middlewares/teamAccess.middleware.js';

import { getPlannerStaff, getStaffToPlan, putStaffToPlan } from '../controllers/planner-staff.controller.js';
import { createPlaceholder, deletePlaceholder, getPlaceholders, replacePlaceholder, updatePlaceholder } from '../controllers/placeholders.controller.js';

export const plannerRouter = Router();
// Planning is the "Plan the timetable" function (BR-PLAN-47; ADR 0034) — never the Tools module.

// Teachers
plannerRouter.get('/teachers', authMiddleware, asyncHandler(getTeachers));
// Who is planned — leavers and staff switched off in Staff to plan out (BR-PLAN-60–68; ADR 0041).
plannerRouter.get('/staff', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(getPlannerStaff));
// Staff to plan — who is planned, person by person (BR-PLAN-64–68; ADR 0041).
plannerRouter.get('/staff-to-plan', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(getStaffToPlan));
plannerRouter.put('/staff-to-plan', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(putStaffToPlan));
// Placeholder teachers — planning ahead; whoever plans the timetable.
plannerRouter.get('/placeholders', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(getPlaceholders));
plannerRouter.post('/placeholders', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(createPlaceholder));
plannerRouter.post('/placeholders/:id/replace', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(replacePlaceholder));
plannerRouter.put('/placeholders/:id', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(updatePlaceholder));
plannerRouter.delete('/placeholders/:id', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(deletePlaceholder));
plannerRouter.post('/teachers', authMiddleware, wholeSchoolHr(), asyncHandler(createTeacher));
plannerRouter.put('/teachers/:id', authMiddleware, storedTeacherParam('id'), plannerOrHr(), asyncHandler(updateTeacher));
plannerRouter.delete('/teachers/:id', authMiddleware, storedTeacherParam('id'), wholeSchoolHr(), asyncHandler(deleteTeacher));

// Classrooms
plannerRouter.get('/classrooms', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(getClassrooms));
plannerRouter.post('/classrooms', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(createClassroom));
plannerRouter.put('/classrooms/:id', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(updateClassroom));
plannerRouter.delete('/classrooms/:id', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(deleteClassroom));

// Subjects
plannerRouter.get('/subjects', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(getSubjects));
plannerRouter.post('/subjects', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(createSubject));
plannerRouter.put('/subjects/:id', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(updateSubject));
// Before saving a subject's allowed time: how many planned lessons it would put outside (ADR 0058).
plannerRouter.post('/subjects/:id/period-check', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(postSubjectPeriodCheck));
plannerRouter.delete('/subjects/:id', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(deleteSubject));
// Copy every class and subject of one branch to another (adds only what's missing there).
plannerRouter.post('/branches/copy', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(postCopyBranch));

// Tasks
plannerRouter.get('/tasks', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(getTasks));
plannerRouter.post('/tasks', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(createTask));
plannerRouter.get('/tasks/:id/planned-where', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(getTaskPlannedWhere));
plannerRouter.put('/tasks/:id', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(updateTask));
plannerRouter.delete('/tasks/:id', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(deleteTask));

// Task categories (Settings → Task categories — FB-16). Literal paths before :id.
plannerRouter.get('/task-categories', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(listTaskCategories));
plannerRouter.post('/task-categories/reorder', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(reorderTaskCategories));
plannerRouter.post('/task-categories', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(createTaskCategory));
plannerRouter.put('/task-categories/:id', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(updateTaskCategory));
plannerRouter.delete('/task-categories/:id', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(deleteTaskCategory));

// Schedule Blocks
// Before /blocks/:id, so "replace" isn't read as a block id.
// One branch's week in one step (undo / redo / clear all), and Auto-plan.
plannerRouter.put('/blocks/replace', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(replaceBlocks));
plannerRouter.post('/blocks/apply', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(postApplyBlockChanges));
plannerRouter.post('/blocks/swap', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(postSwapBlocks));
plannerRouter.post('/blocks/auto-plan', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(postAutoPlan));
plannerRouter.get('/blocks', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(getBlocks));
plannerRouter.post('/blocks', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(createBlock));
plannerRouter.put('/blocks/:id', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(updateBlock));
plannerRouter.delete('/blocks/:id', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(deleteBlock));
plannerRouter.post('/blocks/duplicate', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(duplicateBlock));
plannerRouter.post('/blocks/copy-week', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(copyWeek));
plannerRouter.post('/blocks/check-conflicts', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(checkConflicts));

// Saved Timetables
plannerRouter.get('/timetables', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(getSavedTimetables));
plannerRouter.post('/timetables', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(saveTimetable));
plannerRouter.post('/timetables/:id/load', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(loadTimetable));
plannerRouter.post('/timetables/:id/publish', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(publishTimetable));
plannerRouter.post('/timetables/:id/unpublish', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(unpublishTimetable));
plannerRouter.delete('/timetables/:id', authMiddleware, requireView('OPERATION_TIMETABLE_PLAN'), asyncHandler(deleteSavedTimetable));
