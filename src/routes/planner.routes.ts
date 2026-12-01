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
import { createTaskCategory, deleteTaskCategory, listTaskCategories, reorderTaskCategories, updateTaskCategory } from '../controllers/task-categories.controller.js';
import { authMiddleware, requireModule, requireAnyModule } from '../middlewares/auth.middleware.js';
import { MODULES } from '../constants/authModules.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { wholeSchoolHr } from '../middlewares/teamAccess.middleware.js';

import { createPlaceholder, deletePlaceholder, getPlaceholders, replacePlaceholder, updatePlaceholder } from '../controllers/placeholders.controller.js';

export const plannerRouter = Router();

// Teachers
plannerRouter.get('/teachers', authMiddleware, asyncHandler(getTeachers));
// Placeholder teachers — planning ahead; whoever plans the timetable.
plannerRouter.get('/placeholders', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(getPlaceholders));
plannerRouter.post('/placeholders', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(createPlaceholder));
plannerRouter.post('/placeholders/:id/replace', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(replacePlaceholder));
plannerRouter.put('/placeholders/:id', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(updatePlaceholder));
plannerRouter.delete('/placeholders/:id', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(deletePlaceholder));
plannerRouter.post('/teachers', authMiddleware, wholeSchoolHr(), asyncHandler(createTeacher));
plannerRouter.put('/teachers/:id', authMiddleware, requireAnyModule(MODULES.HR, MODULES.TOOLS), asyncHandler(updateTeacher));
plannerRouter.delete('/teachers/:id', authMiddleware, wholeSchoolHr(), asyncHandler(deleteTeacher));

// Classrooms
plannerRouter.get('/classrooms', authMiddleware, requireAnyModule(MODULES.TOOLS, MODULES.HR), asyncHandler(getClassrooms));
plannerRouter.post('/classrooms', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(createClassroom));
plannerRouter.put('/classrooms/:id', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(updateClassroom));
plannerRouter.delete('/classrooms/:id', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(deleteClassroom));

// Subjects
plannerRouter.get('/subjects', authMiddleware, requireAnyModule(MODULES.TOOLS, MODULES.HR), asyncHandler(getSubjects));
plannerRouter.post('/subjects', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(createSubject));
plannerRouter.put('/subjects/:id', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(updateSubject));
plannerRouter.delete('/subjects/:id', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(deleteSubject));
// Copy every class and subject of one branch to another (adds only what's missing there).
plannerRouter.post('/branches/copy', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(postCopyBranch));

// Tasks
plannerRouter.get('/tasks', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(getTasks));
plannerRouter.post('/tasks', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(createTask));
plannerRouter.get('/tasks/:id/planned-where', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(getTaskPlannedWhere));
plannerRouter.put('/tasks/:id', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(updateTask));
plannerRouter.delete('/tasks/:id', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(deleteTask));

// Task categories (Settings → Task categories — FB-16). Literal paths before :id.
plannerRouter.get('/task-categories', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(listTaskCategories));
plannerRouter.post('/task-categories/reorder', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(reorderTaskCategories));
plannerRouter.post('/task-categories', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(createTaskCategory));
plannerRouter.put('/task-categories/:id', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(updateTaskCategory));
plannerRouter.delete('/task-categories/:id', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(deleteTaskCategory));

// Schedule Blocks
// Before /blocks/:id, so "replace" isn't read as a block id.
// One branch's week in one step (undo / redo / clear all), and Auto-plan.
plannerRouter.put('/blocks/replace', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(replaceBlocks));
plannerRouter.post('/blocks/apply', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(postApplyBlockChanges));
plannerRouter.post('/blocks/swap', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(postSwapBlocks));
plannerRouter.post('/blocks/auto-plan', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(postAutoPlan));
plannerRouter.get('/blocks', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(getBlocks));
plannerRouter.post('/blocks', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(createBlock));
plannerRouter.put('/blocks/:id', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(updateBlock));
plannerRouter.delete('/blocks/:id', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(deleteBlock));
plannerRouter.post('/blocks/duplicate', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(duplicateBlock));
plannerRouter.post('/blocks/copy-week', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(copyWeek));
plannerRouter.post('/blocks/check-conflicts', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(checkConflicts));

// Saved Timetables
plannerRouter.get('/timetables', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(getSavedTimetables));
plannerRouter.post('/timetables', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(saveTimetable));
plannerRouter.post('/timetables/:id/load', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(loadTimetable));
plannerRouter.post('/timetables/:id/publish', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(publishTimetable));
plannerRouter.post('/timetables/:id/unpublish', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(unpublishTimetable));
plannerRouter.delete('/timetables/:id', authMiddleware, requireModule(MODULES.TOOLS), asyncHandler(deleteSavedTimetable));
