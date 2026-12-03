import { Router } from 'express';
import {
  getComingUp, getEvent, getEventCheck, getEventHistory, getEvents, getInChargeOptions, getShareCheck, patchEvent, postCancelEvent, postConfirmEvent, postEvent,
  postEventSeen, postEventStage, postPostponeEvent, postShareEvents, removeEvent, getCopyPlan, postCopyPlan, putEventNotes,
} from '../controllers/schoolEvents.controller.js';
import { authMiddleware, requireView } from '../middlewares/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const schoolEventsRouter = Router();

// School events (school-events.md; ADR 0022). Two levels:
//  - every staff member reads Home's Coming up, opens an event meant for them and records that they've seen it — open to
//    any signed-in account and filtered to the caller on the server (see securityPolicy);
//  - managers (OPERATION_EVENTS_MANAGE, an Operation function; admins always) list, check, add, change, confirm, postpone,
//    cancel and delete events, share them (one or a plan), copy a year's plan, keep their notes and read their history.
// Literal paths before /:id. The gate is written on each route — arch:gen and the security checks read it.

schoolEventsRouter.get('/coming-up', authMiddleware, asyncHandler(getComingUp));
schoolEventsRouter.get('/check', authMiddleware, requireView('OPERATION_EVENTS_MANAGE'), asyncHandler(getEventCheck));
schoolEventsRouter.get('/staff', authMiddleware, requireView('OPERATION_EVENTS_MANAGE'), asyncHandler(getInChargeOptions));
schoolEventsRouter.get('/share-check', authMiddleware, requireView('OPERATION_EVENTS_MANAGE'), asyncHandler(getShareCheck));
schoolEventsRouter.post('/share', authMiddleware, requireView('OPERATION_EVENTS_MANAGE'), asyncHandler(postShareEvents));
schoolEventsRouter.get('/copy-plan', authMiddleware, requireView('OPERATION_EVENTS_MANAGE'), asyncHandler(getCopyPlan));
schoolEventsRouter.post('/copy-plan', authMiddleware, requireView('OPERATION_EVENTS_MANAGE'), asyncHandler(postCopyPlan));
schoolEventsRouter.get('/', authMiddleware, requireView('OPERATION_EVENTS_MANAGE'), asyncHandler(getEvents));
schoolEventsRouter.post('/', authMiddleware, requireView('OPERATION_EVENTS_MANAGE'), asyncHandler(postEvent));
schoolEventsRouter.get('/:id', authMiddleware, asyncHandler(getEvent));
schoolEventsRouter.post('/:id/seen', authMiddleware, asyncHandler(postEventSeen));
// Managers, or the event's person in charge while the Settings switch allows — checked in the service (BR-EV-41).
schoolEventsRouter.post('/:id/stage', authMiddleware, asyncHandler(postEventStage));
schoolEventsRouter.patch('/:id', authMiddleware, requireView('OPERATION_EVENTS_MANAGE'), asyncHandler(patchEvent));
schoolEventsRouter.delete('/:id', authMiddleware, requireView('OPERATION_EVENTS_MANAGE'), asyncHandler(removeEvent));
schoolEventsRouter.post('/:id/confirm', authMiddleware, requireView('OPERATION_EVENTS_MANAGE'), asyncHandler(postConfirmEvent));
schoolEventsRouter.post('/:id/postpone', authMiddleware, requireView('OPERATION_EVENTS_MANAGE'), asyncHandler(postPostponeEvent));
schoolEventsRouter.post('/:id/cancel', authMiddleware, requireView('OPERATION_EVENTS_MANAGE'), asyncHandler(postCancelEvent));
schoolEventsRouter.get('/:id/history', authMiddleware, requireView('OPERATION_EVENTS_MANAGE'), asyncHandler(getEventHistory));
schoolEventsRouter.put('/:id/notes', authMiddleware, requireView('OPERATION_EVENTS_MANAGE'), asyncHandler(putEventNotes));
