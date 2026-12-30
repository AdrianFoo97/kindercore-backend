import { Router } from 'express';
import { getSettings, putCoreValues, updateSetting } from '../controllers/settings.controller.js';
import { deleteVisionBanner, getVisionBanner, putVisionBanner } from '../controllers/visionBanner.controller.js';
import { COMPANY_VISION_SETTING } from '../services/companyProfile.logic.js';
import { photoUpload } from '../services/storedImage.service.js';
import { adminMiddleware, authMiddleware } from '../middlewares/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { settingKeyOwner } from '../middlewares/settingsAccess.middleware.js';

export const settingsRouter = Router();

settingsRouter.get('/', authMiddleware, asyncHandler(getSettings));
settingsRouter.put('/company_core_values', authMiddleware, adminMiddleware, asyncHandler(putCoreValues));
// The vision banner photo (ADR 0077): set and removed by whoever may change the vision; every signed-in person may load
// the current one (the Our culture page).
settingsRouter.put('/vision-banner', authMiddleware, settingKeyOwner(COMPANY_VISION_SETTING), photoUpload, asyncHandler(putVisionBanner));
settingsRouter.delete('/vision-banner', authMiddleware, settingKeyOwner(COMPANY_VISION_SETTING), asyncHandler(deleteVisionBanner));
settingsRouter.get('/vision-banner/:imageId', authMiddleware, asyncHandler(getVisionBanner));
settingsRouter.patch('/:key', authMiddleware, settingKeyOwner(), asyncHandler(updateSetting));
