import { Router } from 'express';
import { getSettings, putCoreValues, updateSetting } from '../controllers/settings.controller.js';
import { adminMiddleware, authMiddleware } from '../middlewares/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { settingKeyOwner } from '../middlewares/settingsAccess.middleware.js';

export const settingsRouter = Router();

settingsRouter.get('/', authMiddleware, asyncHandler(getSettings));
settingsRouter.put('/company_core_values', authMiddleware, adminMiddleware, asyncHandler(putCoreValues));
settingsRouter.patch('/:key', authMiddleware, settingKeyOwner(), asyncHandler(updateSetting));
