import { Router } from 'express';
import {
  listCategories, listCategoryPositions, createCategory, updateCategory, deleteCategory, reorderCategories,
} from '../controllers/sop-categories.controller.js';
import { authMiddleware, requireView } from '../middlewares/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const sopCategoriesRouter = Router();

// Anyone authenticated reads the categories their position may see (ADR 0076); guide managers read them all, with
// who sees each, and keep them.
sopCategoriesRouter.get('/sop-categories', authMiddleware, asyncHandler(listCategories));
// The "Who can see it" picker: position names and departments only, no pay (ADR 0076).
sopCategoriesRouter.get('/sop-categories/positions', authMiddleware, requireView('OPERATION_SOP_APPROVE'), asyncHandler(listCategoryPositions));
sopCategoriesRouter.post('/sop-categories', authMiddleware, requireView('OPERATION_SOP_APPROVE'), asyncHandler(createCategory));
sopCategoriesRouter.patch('/sop-categories/:id', authMiddleware, requireView('OPERATION_SOP_APPROVE'), asyncHandler(updateCategory));
sopCategoriesRouter.delete('/sop-categories/:id', authMiddleware, requireView('OPERATION_SOP_APPROVE'), asyncHandler(deleteCategory));
sopCategoriesRouter.post('/sop-categories/reorder', authMiddleware, requireView('OPERATION_SOP_APPROVE'), asyncHandler(reorderCategories));
