import { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client.js';
import { departments, positions, sopCategories, sopCategoryPositions } from '../db/schema.js';
import { unknownPositionIds } from '../services/positions.service.js';
import { guideAccessOf } from '../services/guideAccess.service.js';
import { categoryOpen } from '../services/guideAccess.logic.js';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Offered as swatch choices when creating/editing a category — also cycled
// as the default for a new category so it starts visually distinct without
// an admin having to pick one.
export const PALETTE = ['#5a67d8', '#0d9488', '#b45309', '#be185d', '#0369a1', '#7c3aed', '#059669', '#dc2626'];

/** Each category's picked positions, in the Settings → Positions order. */
async function positionIdsOf(categoryIds: string[]): Promise<Map<string, string[]>> {
  const byCategory = new Map<string, string[]>();
  if (!categoryIds.length) return byCategory;
  const rows = await db.select({ categoryId: sopCategoryPositions.categoryId, positionId: sopCategoryPositions.positionId })
    .from(sopCategoryPositions)
    .innerJoin(positions, eq(positions.positionId, sopCategoryPositions.positionId))
    .where(inArray(sopCategoryPositions.categoryId, categoryIds))
    .orderBy(asc(positions.sortOrder), asc(positions.positionId));
  for (const r of rows) byCategory.set(r.categoryId, [...(byCategory.get(r.categoryId) ?? []), r.positionId]);
  return byCategory;
}

/**
 * The categories the reader may see (ADR 0076). Guide managers and admins get every one, with who may see it
 * (`allPositions`, `positionIds`); nobody else learns a closed category exists, nor who sees the open ones.
 */
export async function listCategories(req: Request, res: Response): Promise<void> {
  const rows = await db.select().from(sopCategories)
    .where(isNull(sopCategories.deletedAt))
    .orderBy(asc(sopCategories.displayOrder));
  const access = await guideAccessOf(req.user!);
  if (!access.all) {
    res.json(rows.filter(r => categoryOpen(access, r.id)).map(({ allPositions: _all, ...r }) => r));
    return;
  }
  const picked = await positionIdsOf(rows.map(r => r.id));
  res.json(rows.map(r => ({ ...r, positionIds: picked.get(r.id) ?? [] })));
}

/** One category as a manager reads it. */
async function managerRow(id: string) {
  const [row] = await db.select().from(sopCategories).where(eq(sopCategories.id, id));
  return { ...row, positionIds: (await positionIdsOf([id])).get(id) ?? [] };
}

/** The positions for the "Who can see it" picker: names and departments only, never pay (ADR 0076). */
export async function listCategoryPositions(_req: Request, res: Response): Promise<void> {
  const rows = await db.select({
    positionId: positions.positionId, name: positions.name, departmentId: positions.departmentId, departmentName: departments.name,
  })
    .from(positions)
    .leftJoin(departments, eq(departments.departmentId, positions.departmentId))
    .orderBy(asc(positions.sortOrder), asc(positions.positionId));
  res.json(rows.map(r => ({ ...r, departmentName: r.departmentName ?? null })));
}

const MAX_POSITIONS = 50;
const UNKNOWN_POSITION = 'That position no longer exists — pick again.';
const whoSeesFields = {
  allPositions: z.boolean().optional(),
  positionIds: z.array(z.string().min(1).max(10)).max(MAX_POSITIONS).optional(),
};

/** Replace who may see the category, in the caller's transaction. */
async function writePositions(tx: Tx, categoryId: string, positionIds: string[], now: Date): Promise<void> {
  await tx.delete(sopCategoryPositions).where(eq(sopCategoryPositions.categoryId, categoryId));
  for (const positionId of [...new Set(positionIds)]) {
    await tx.insert(sopCategoryPositions).values({ id: randomUUID(), categoryId, positionId, createdAt: now });
  }
}

const createCategorySchema = z.object({
  name: z.string().min(1).max(100),
  color: z.string().min(1).max(20).optional(),
  ...whoSeesFields,
});

export async function createCategory(req: Request, res: Response): Promise<void> {
  const parsed = createCategorySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  if ((await unknownPositionIds(parsed.data.positionIds ?? [])).length) { res.status(400).json({ message: UNKNOWN_POSITION }); return; }
  const now = new Date();
  const [{ max }] = await db
    .select({ max: sql<number>`COALESCE(MAX(${sopCategories.displayOrder}), -1)` })
    .from(sopCategories)
    .where(isNull(sopCategories.deletedAt));
  const displayOrder = (Number(max) ?? -1) + 1;
  const id = randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(sopCategories).values({
      id,
      name: parsed.data.name.trim(),
      color: parsed.data.color ?? PALETTE[displayOrder % PALETTE.length],
      // A new category is closed to staff until positions are picked (BR-GUIDE-2).
      allPositions: parsed.data.allPositions ?? false,
      displayOrder,
      createdAt: now,
      updatedAt: now,
    });
    if (parsed.data.positionIds) await writePositions(tx, id, parsed.data.positionIds, now);
  });
  res.json(await managerRow(id));
}

const patchCategorySchema = z.object({
  name: z.string().min(1).max(100).optional(),
  color: z.string().min(1).max(20).optional(),
  ...whoSeesFields,
});

export async function updateCategory(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const parsed = patchCategorySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const [existing] = await db.select().from(sopCategories).where(eq(sopCategories.id, id));
  if (!existing || existing.deletedAt) {
    res.status(404).json({ message: 'Category not found' });
    return;
  }
  if ((await unknownPositionIds(parsed.data.positionIds ?? [])).length) { res.status(400).json({ message: UNKNOWN_POSITION }); return; }
  const update: { name?: string; color?: string; allPositions?: boolean } = {};
  if (parsed.data.name != null) update.name = parsed.data.name.trim();
  if (parsed.data.color != null) update.color = parsed.data.color;
  if (parsed.data.allPositions != null) update.allPositions = parsed.data.allPositions;
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.update(sopCategories).set({ ...update, updatedAt: now }).where(eq(sopCategories.id, id));
    if (parsed.data.positionIds) await writePositions(tx, id, parsed.data.positionIds, now);
  });
  res.json(await managerRow(id));
}

// Soft-delete only — any SopTemplateCategory (and SopCategoryPosition) rows pointing at this category
// are left dangling on purpose. listTemplates joins with
// isNull(sopCategories.deletedAt), so affected SOPs just quietly lose the
// label; nothing else needs cleaning up.
export async function deleteCategory(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const [existing] = await db.select().from(sopCategories).where(eq(sopCategories.id, id));
  if (!existing) { res.status(404).json({ message: 'Category not found' }); return; }
  await db.update(sopCategories).set({ deletedAt: new Date(), updatedAt: new Date() }).where(eq(sopCategories.id, id));
  res.json({ ok: true });
}

const reorderSchema = z.object({
  orderedIds: z.array(z.string().min(1)),
});

export async function reorderCategories(req: Request, res: Response): Promise<void> {
  const parsed = reorderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const now = new Date();
  await db.transaction(async (tx) => {
    for (let i = 0; i < parsed.data.orderedIds.length; i++) {
      await tx.update(sopCategories)
        .set({ displayOrder: i, updatedAt: now })
        .where(eq(sopCategories.id, parsed.data.orderedIds[i]));
    }
  });
  res.json({ ok: true });
}
