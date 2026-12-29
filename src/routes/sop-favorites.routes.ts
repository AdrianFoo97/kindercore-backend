import { Router } from 'express';
import { addFavorite, listMyFavorites, removeFavorite } from '../controllers/sop-favorites.controller.js';
import { authMiddleware, guidesReader } from '../middlewares/auth.middleware.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const sopFavoritesRouter = Router();

// Your own favourite guides — anyone who can open Guides: every staff member, or the Operation module (guidesReader).
// The handlers only ever touch the signed-in person's own favourites.
sopFavoritesRouter.get('/sop-favorites', authMiddleware, guidesReader(), asyncHandler(listMyFavorites));
sopFavoritesRouter.put('/sop-favorites/:sopTemplateId', authMiddleware, guidesReader(), asyncHandler(addFavorite));
sopFavoritesRouter.delete('/sop-favorites/:sopTemplateId', authMiddleware, guidesReader(), asyncHandler(removeFavorite));
