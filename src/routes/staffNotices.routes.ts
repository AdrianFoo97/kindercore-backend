import { Router } from 'express';
import {
  getAttachment, getBoard, getNotice, getPast, getSummary, postConfirm, postNewsSeen, postSeen,
} from '../controllers/staffNotices.controller.js';
import {
  getAudienceCount, getDrafts, getHistory, getManage, getReadList, patchNotice, postNotice, postPin, postPostDraft, postRemind,
  postRestore, postWithdraw, removeNotice,
} from '../controllers/staffNoticesManage.controller.js';
import {
  createNoticeCategory, deleteNoticeCategory, listNoticeCategories, reorderNoticeCategories, updateNoticeCategory,
} from '../controllers/staffNoticeCategories.controller.js';
import { authMiddleware, requireView } from '../middlewares/auth.middleware.js';
import { noticeAttachmentsUpload } from '../services/staffNoticeAttachments.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const staffNoticesRouter = Router();

// Staff noticeboard (requirement staff-noticeboard.md, ADR 0018 / 0019). Two levels:
//  - every staff member reads the board, opens notices, confirms them and sees their attachments — open to any
//    signed-in account and filtered to the caller on the server (only notices whose audience includes them now, only
//    their own state; see securityPolicy);
//  - those who may post (HR_NOTICES_POST, an HR function; admins always) write, manage and see read lists and history.
// Literal paths before /:id. The gate is written on each route (not an alias) — arch:gen and the security checks read it.

// Notice categories (ADR 0020): everyone reads the list (the board filter); those who may post keep it.
staffNoticesRouter.get('/staff-notice-categories', authMiddleware, asyncHandler(listNoticeCategories));
staffNoticesRouter.post('/staff-notice-categories/reorder', authMiddleware, requireView('HR_NOTICES_POST'), asyncHandler(reorderNoticeCategories));
staffNoticesRouter.post('/staff-notice-categories', authMiddleware, requireView('HR_NOTICES_POST'), asyncHandler(createNoticeCategory));
staffNoticesRouter.patch('/staff-notice-categories/:id', authMiddleware, requireView('HR_NOTICES_POST'), asyncHandler(updateNoticeCategory));
staffNoticesRouter.delete('/staff-notice-categories/:id', authMiddleware, requireView('HR_NOTICES_POST'), asyncHandler(deleteNoticeCategory));

staffNoticesRouter.get('/staff-notices', authMiddleware, asyncHandler(getBoard));
staffNoticesRouter.get('/staff-notices/summary', authMiddleware, asyncHandler(getSummary));
staffNoticesRouter.get('/staff-notices/past', authMiddleware, asyncHandler(getPast));
staffNoticesRouter.get('/staff-notices/manage', authMiddleware, requireView('HR_NOTICES_POST'), asyncHandler(getManage));
staffNoticesRouter.get('/staff-notices/drafts', authMiddleware, requireView('HR_NOTICES_POST'), asyncHandler(getDrafts));
staffNoticesRouter.get('/staff-notices/audience-count', authMiddleware, requireView('HR_NOTICES_POST'), asyncHandler(getAudienceCount));
staffNoticesRouter.post('/staff-notices', authMiddleware, requireView('HR_NOTICES_POST'), noticeAttachmentsUpload, asyncHandler(postNotice));
staffNoticesRouter.post('/school-news/seen', authMiddleware, asyncHandler(postNewsSeen));

staffNoticesRouter.get('/staff-notices/:id', authMiddleware, asyncHandler(getNotice));
staffNoticesRouter.post('/staff-notices/:id/seen', authMiddleware, asyncHandler(postSeen));
staffNoticesRouter.post('/staff-notices/:id/confirm', authMiddleware, asyncHandler(postConfirm));
staffNoticesRouter.get('/staff-notices/:id/attachments/:fileId', authMiddleware, asyncHandler(getAttachment));

staffNoticesRouter.patch('/staff-notices/:id', authMiddleware, requireView('HR_NOTICES_POST'), noticeAttachmentsUpload, asyncHandler(patchNotice));
staffNoticesRouter.delete('/staff-notices/:id', authMiddleware, requireView('HR_NOTICES_POST'), asyncHandler(removeNotice));
staffNoticesRouter.post('/staff-notices/:id/post', authMiddleware, requireView('HR_NOTICES_POST'), asyncHandler(postPostDraft));
staffNoticesRouter.post('/staff-notices/:id/pin', authMiddleware, requireView('HR_NOTICES_POST'), asyncHandler(postPin));
staffNoticesRouter.post('/staff-notices/:id/withdraw', authMiddleware, requireView('HR_NOTICES_POST'), asyncHandler(postWithdraw));
staffNoticesRouter.post('/staff-notices/:id/restore', authMiddleware, requireView('HR_NOTICES_POST'), asyncHandler(postRestore));
staffNoticesRouter.post('/staff-notices/:id/remind', authMiddleware, requireView('HR_NOTICES_POST'), asyncHandler(postRemind));
staffNoticesRouter.get('/staff-notices/:id/read-list', authMiddleware, requireView('HR_NOTICES_POST'), asyncHandler(getReadList));
staffNoticesRouter.get('/staff-notices/:id/history', authMiddleware, requireView('HR_NOTICES_POST'), asyncHandler(getHistory));
