import { Router } from 'express';
import { createEventStage, deleteEventStage, listEventStages, renameEventStage, reorderEventStages } from '../controllers/schoolEventStages.controller.js';
import { authMiddleware, requireView } from '../middlewares/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const schoolEventStagesRouter = Router();

// Settings → Event stages (school-events.md BR-EV-39; ADR 0024): whoever may manage school events (an Operation function;
// admins always). Literal paths before /:id. The gate is written on each route — arch:gen and the security checks read it.

// Read by trackers too, to move a stage (BR-EV-51); kept by planners.
schoolEventStagesRouter.get('/', authMiddleware, requireView('OPERATION_EVENTS_TRACK'), asyncHandler(listEventStages));
schoolEventStagesRouter.post('/', authMiddleware, requireView('OPERATION_EVENTS_MANAGE'), asyncHandler(createEventStage));
schoolEventStagesRouter.post('/reorder', authMiddleware, requireView('OPERATION_EVENTS_MANAGE'), asyncHandler(reorderEventStages));
schoolEventStagesRouter.put('/:id', authMiddleware, requireView('OPERATION_EVENTS_MANAGE'), asyncHandler(renameEventStage));
schoolEventStagesRouter.delete('/:id', authMiddleware, requireView('OPERATION_EVENTS_MANAGE'), asyncHandler(deleteEventStage));
