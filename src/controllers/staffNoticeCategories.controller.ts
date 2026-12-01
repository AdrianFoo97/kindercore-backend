// Notice categories (staff-noticeboard.md §14; ADR 0020): the school's list, kept in Settings → HRMS → Employee
// Relations → Notice categories by whoever may post notices (HR_NOTICES_POST — the routes check; admins always). Every
// staff member reads the list (the board's filter needs names, icons and colours — nothing else). Every write locks the
// whole (tiny) list. Renaming or recolouring never touches the notices; deleting one in use moves its notices to the
// chosen category and deletes it in ONE transaction — changing only their category: not Edited, no history line, no
// version, nobody told (BR-NB-48 / 49).

import { randomUUID } from 'crypto';
import { Request, Response } from 'express';
import { count, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client.js';
import { retryOnDeadlock } from '../db/deadlockRetry.js';
import { staffNoticeCategories, staffNotices } from '../db/schema.js';
import { nextSortOrder, reorderIssue } from '../services/listOrder.logic.js';
import { categoryList } from '../services/staffNoticeCategories.service.js';
import {
  NOTICE_CATEGORY_ICONS, NOTICE_CATEGORY_NAME_MAX, builtInPatchProblem, noticeCategoryDeleteRefusal, noticeCategoryIconProblem,
  nameProblemStatus, noticeCategoryNameProblem,
} from '../services/staffNoticeCategories.logic.js';
import { mayPost } from '../services/staffNotices.service.js';
import { patchOf } from '../validators/patchOf.js';

const HEX = /^#[0-9a-f]{6}$/i;
const categorySchema = z.object({
  name: z.string().min(1).max(NOTICE_CATEGORY_NAME_MAX * 4),
  icon: z.string().max(40),
  color: z.string().regex(HEX, 'Colour must be a 6-digit hex like #22c55e'),
  newNoticesAskConfirm: z.boolean(),
  newNoticesNoEnd: z.boolean(),
}).strict();
const patchSchema = patchOf(categorySchema);
const reorderSchema = z.object({ orderedIds: z.array(z.string().min(1).max(36)).min(1) }).strict();

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
/** The whole list, locked for this transaction (writes only) — the first lock, before any notice (ADR 0020 lock order). */
const lockedList = (tx: Tx) => tx.select().from(staffNoticeCategories).for('update');

/** GET /staff-notice-categories — the list in order; posters also get counts, starting values and the icon set. */
export async function listNoticeCategories(req: Request, res: Response): Promise<void> {
  const [rows, poster] = await Promise.all([categoryList(), mayPost(req.user!)]);
  if (!poster) {
    res.json({ categories: rows.map(r => ({ id: r.id, name: r.name, icon: r.icon, color: r.color, sortOrder: r.sortOrder, builtIn: r.builtIn })) });
    return;
  }
  const used = await db.select({ categoryId: staffNotices.categoryId, n: count() }).from(staffNotices).groupBy(staffNotices.categoryId);
  const counts = new Map(used.map(u => [u.categoryId, Number(u.n)]));
  res.json({
    categories: rows.map(r => ({
      id: r.id, name: r.name, icon: r.icon, color: r.color, sortOrder: r.sortOrder, builtIn: r.builtIn,
      noticeCount: r.builtIn === 'SCHOOL_NEWS' ? null : counts.get(r.id) ?? 0,
      newNoticesAskConfirm: r.builtIn === 'SCHOOL_NEWS' ? null : !!r.newNoticesAskConfirm,
      newNoticesNoEnd: r.builtIn === 'SCHOOL_NEWS' ? null : !!r.newNoticesNoEnd,
    })),
    icons: NOTICE_CATEGORY_ICONS,
  });
}

/** POST — a new category, at the end of the list. */
export async function createNoticeCategory(req: Request, res: Response): Promise<void> {
  const parsed = categorySchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Validation error', errors: parsed.error.issues }); return; }
  const d = parsed.data;
  const iconProblem = noticeCategoryIconProblem(d.icon);
  if (iconProblem) { res.status(400).json({ message: iconProblem }); return; }
  const id = randomUUID();
  // Two people adding at once can deadlock (lock the list, then insert) — run again, it sees the other's row.
  const result = await retryOnDeadlock(() => db.transaction(async tx => {
    const list = await lockedList(tx);
    const problem = noticeCategoryNameProblem(d.name, list);
    if (problem) return { status: nameProblemStatus(d.name), message: problem };
    const now = new Date();
    await tx.insert(staffNoticeCategories).values({
      id, name: d.name.trim(), icon: d.icon, color: d.color.toLowerCase(), builtIn: null,
      newNoticesAskConfirm: d.newNoticesAskConfirm, newNoticesNoEnd: d.newNoticesNoEnd,
      sortOrder: nextSortOrder(list), createdAt: now, updatedAt: now,
    });
    return null;
  }));
  if (result) { res.status(result.status).json({ message: result.message }); return; }
  res.status(201).json({ id });
}

/** PATCH /:id — rename, recolour, another icon, starting values. Never touches the notices (BR-NB-48). */
export async function updateNoticeCategory(req: Request, res: Response): Promise<void> {
  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Validation error', errors: parsed.error.issues }); return; }
  const d = parsed.data;
  if (d.icon !== undefined) {
    const iconProblem = noticeCategoryIconProblem(d.icon);
    if (iconProblem) { res.status(400).json({ message: iconProblem }); return; }
  }
  const result = await db.transaction(async tx => {
    const list = await lockedList(tx);
    const row = list.find(c => c.id === req.params.id);
    if (!row) return { status: 404, message: 'That category no longer exists.' };
    const fixed = builtInPatchProblem(row, d);
    if (fixed) return { status: 400, message: fixed };
    if (d.name !== undefined) {
      const problem = noticeCategoryNameProblem(d.name, list, row.id);
      if (problem) return { status: nameProblemStatus(d.name), message: problem };
    }
    await tx.update(staffNoticeCategories).set({
      ...(d.name !== undefined ? { name: d.name.trim() } : {}),
      ...(d.icon !== undefined ? { icon: d.icon } : {}),
      ...(d.color !== undefined ? { color: d.color.toLowerCase() } : {}),
      ...(d.newNoticesAskConfirm !== undefined ? { newNoticesAskConfirm: d.newNoticesAskConfirm } : {}),
      ...(d.newNoticesNoEnd !== undefined ? { newNoticesNoEnd: d.newNoticesNoEnd } : {}),
      updatedAt: new Date(),
    }).where(eq(staffNoticeCategories.id, row.id));
    return null;
  });
  if (result) { res.status(result.status).json({ message: result.message }); return; }
  res.json({ ok: true });
}

/** POST /reorder — the whole list in its new order (refused if the list changed meanwhile). */
export async function reorderNoticeCategories(req: Request, res: Response): Promise<void> {
  const parsed = reorderSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Validation error', errors: parsed.error.issues }); return; }
  const issue = await db.transaction(async tx => {
    const list = await lockedList(tx);
    const problem = reorderIssue(parsed.data.orderedIds, list);
    if (problem) return problem;
    for (const [i, id] of parsed.data.orderedIds.entries()) await tx.update(staffNoticeCategories).set({ sortOrder: i }).where(eq(staffNoticeCategories.id, id));
    return null;
  });
  if (issue) { res.status(409).json({ message: issue }); return; }
  res.json({ ok: true });
}

/** DELETE /:id?moveTo=<id> — its notices move to `moveTo` and it's deleted, together or not at all (BR-NB-49). */
export async function deleteNoticeCategory(req: Request, res: Response): Promise<void> {
  const moveTo = typeof req.query.moveTo === 'string' && req.query.moveTo ? req.query.moveTo : undefined;
  const result = await db.transaction(async tx => {
    const list = await lockedList(tx);
    const using = await tx.select({ id: staffNotices.id }).from(staffNotices).where(eq(staffNotices.categoryId, req.params.id)).for('update');
    const refusal = noticeCategoryDeleteRefusal(req.params.id, moveTo, list, using.length);
    if (refusal) return refusal;
    // Only the category changes on each notice — no version, Edited, history, seen records or notifications.
    if (using.length && moveTo) await tx.update(staffNotices).set({ categoryId: moveTo }).where(eq(staffNotices.categoryId, req.params.id));
    await tx.delete(staffNoticeCategories).where(eq(staffNoticeCategories.id, req.params.id));
    return { moved: using.length };
  });
  if ('status' in result) { res.status(result.status).json({ message: result.message }); return; }
  res.json(result);
}
