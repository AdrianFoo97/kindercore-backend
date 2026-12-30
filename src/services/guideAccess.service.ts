import { and, eq, inArray, isNull, or } from 'drizzle-orm';
import { db } from '../db/client.js';
import { sopCategories, sopCategoryPositions, sopObservations, sopTemplateCategories, sopTemplates, teachers } from '../db/schema.js';
import { isAdminRole, resolveGrants, type AuthUser } from '../middlewares/auth.middleware.js';
import { SEES_EVERYTHING, visibleCategories, type GuideAccess } from './guideAccess.logic.js';

// The one copy of who may see which how-to guide (ADR 0076). Every guide and category read asks these; none works it
// out itself. View Staff App needs nothing here: req.user is already the person (ADR 0067).

type Reader = Pick<AuthUser, 'id' | 'role' | 'teacherId'>;
export interface GuideCategory { id: string; name: string; color: string }

/** Guide managers see and keep every category and guide: admins, and whoever holds "Approve How-To Guide changes". */
export async function isGuideManager(user: Pick<AuthUser, 'id' | 'role'>): Promise<boolean> {
  return isAdminRole(user.role) || (await resolveGrants(user.id)).views.has('OPERATION_SOP_APPROVE');
}

/**
 * What the reader may see now. Their categories are those set to all positions plus those listing their position, read
 * live from their staff record. No staff record or no position: none, all-positions ones included (BR-GUIDE-20).
 */
export async function guideAccessOf(user: Reader): Promise<GuideAccess> {
  if (await isGuideManager(user)) return SEES_EVERYTHING;
  const none: GuideAccess = { all: false, categoryIds: new Set() };
  if (!user.teacherId) return none;
  const [me] = await db.select({ positionId: teachers.positionId }).from(teachers).where(eq(teachers.id, user.teacherId));
  if (!me?.positionId) return none;
  const listed = db.select({ categoryId: sopCategoryPositions.categoryId }).from(sopCategoryPositions)
    .where(eq(sopCategoryPositions.positionId, me.positionId));
  const open = await db.select({ id: sopCategories.id }).from(sopCategories)
    .where(and(isNull(sopCategories.deletedAt), or(eq(sopCategories.allPositions, true), inArray(sopCategories.id, listed))));
  return { all: false, categoryIds: new Set(open.map(c => c.id)) };
}

/** Whether the reader is the trainee or the trainer on any practice observation of this guide, at any stage. */
export async function inTrainingOn(user: Reader, guideId: string): Promise<boolean> {
  if (!user.teacherId) return false;
  const [row] = await db.select({ id: sopObservations.id }).from(sopObservations)
    .where(and(eq(sopObservations.sopTemplateId, guideId),
      or(eq(sopObservations.teacherId, user.teacherId), eq(sopObservations.trainerId, user.teacherId))))
    .limit(1);
  return !!row;
}

/** Each guide's live categories (soft-deleted ones left out), in the categories' order. All guides when no ids. */
export async function liveCategoriesOf(guideIds?: string[]): Promise<Map<string, GuideCategory[]>> {
  const byGuide = new Map<string, GuideCategory[]>();
  if (guideIds && !guideIds.length) return byGuide;
  const links = await db.select({
    sopTemplateId: sopTemplateCategories.sopTemplateId, id: sopCategories.id, name: sopCategories.name, color: sopCategories.color,
  })
    .from(sopTemplateCategories)
    .innerJoin(sopCategories, eq(sopTemplateCategories.categoryId, sopCategories.id))
    .where(guideIds
      ? and(isNull(sopCategories.deletedAt), inArray(sopTemplateCategories.sopTemplateId, guideIds))
      : isNull(sopCategories.deletedAt))
    .orderBy(sopCategories.displayOrder);
  for (const { sopTemplateId, ...category } of links) {
    const list = byGuide.get(sopTemplateId) ?? [];
    if (!list.some(c => c.id === category.id)) list.push(category);
    byGuide.set(sopTemplateId, list);
  }
  return byGuide;
}

/** The guide ids among `guideIds` the reader may see in lists (training alone doesn't count). */
export async function visibleGuideIds(user: Reader, guideIds: string[]): Promise<Set<string>> {
  const access = await guideAccessOf(user);
  if (access.all) return new Set(guideIds);
  const categories = await liveCategoriesOf(guideIds);
  return new Set(guideIds.filter(id => visibleCategories(access, categories.get(id) ?? []) !== null));
}

export interface ReadableGuide {
  guide: typeof sopTemplates.$inferSelect;
  /** The guide's categories the reader may see. */
  categories: GuideCategory[];
  /** Open to them only because they're the trainee or trainer on it: kept out of lists, search and favourites. */
  trainingOnly: boolean;
}

/** One live guide as the reader may read it, or null when it's missing or hidden from them (both answer 404). */
export async function readableGuide(user: Reader, guideId: string): Promise<ReadableGuide | null> {
  const [guide] = await db.select().from(sopTemplates).where(and(eq(sopTemplates.id, guideId), isNull(sopTemplates.deletedAt)));
  if (!guide) return null;
  const access = await guideAccessOf(user);
  const live = (await liveCategoriesOf([guideId])).get(guideId) ?? [];
  const open = visibleCategories(access, live);
  if (open) return { guide, categories: open, trainingOnly: false };
  if (await inTrainingOn(user, guideId)) return { guide, categories: [], trainingOnly: true };
  return null;
}

/** Whether the reader may open this guide, its steps and its poster: visible to them, or in their training. */
export async function mayReadGuide(user: Reader, guideId: string): Promise<boolean> {
  return (await readableGuide(user, guideId)) !== null;
}
