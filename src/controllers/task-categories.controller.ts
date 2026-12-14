// Task categories (FB-16, task-categories.md; ADR 0017): the school's own list, kept in Settings → Task categories.
// Every write locks the whole (tiny) list, so "at least one", unique names and the order stay right with two people
// at once. Deleting a category its tasks use moves them to the chosen one and deletes it in ONE transaction
// (BR-TCAT-13). Who may: "Plan the timetable" (route; ADR 0034), as for tasks.

import { randomUUID } from 'crypto';
import { Request, Response } from 'express';
import { asc, count, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client.js';
import { retryOnDeadlock } from '../db/deadlockRetry.js';
import { plannerTaskCategories, plannerTasks } from '../db/schema.js';
import { patchOf } from '../validators/patchOf.js';
import { MAX_CATEGORY_NAME, categoryNameIssue, deleteRefusal } from '../services/planner/taskCategories.logic.js';
import { nextSortOrder, reorderIssue } from '../services/listOrder.logic.js';

const HEX = /^#[0-9a-f]{6}$/i;
const categorySchema = z.object({
  name: z.string().min(1).max(MAX_CATEGORY_NAME),
  color: z.string().regex(HEX, 'Colour must be a 6-digit hex like #22c55e'),
  newTasksUseWorkTime: z.boolean(),
}).strict();
const patchSchema = patchOf(categorySchema);

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** The whole list, locked for this transaction (writes only). */
const lockedList = (tx: Tx) => tx.select().from(plannerTaskCategories).orderBy(asc(plannerTaskCategories.sortOrder), asc(plannerTaskCategories.createdAt)).for('update');

/** GET — the list in the school's order, each with how many tasks use it. */
export async function listTaskCategories(_req: Request, res: Response): Promise<void> {
  const [rows, used] = await Promise.all([
    db.select().from(plannerTaskCategories).orderBy(asc(plannerTaskCategories.sortOrder), asc(plannerTaskCategories.createdAt)),
    db.select({ categoryId: plannerTasks.categoryId, n: count() }).from(plannerTasks).groupBy(plannerTasks.categoryId),
  ]);
  const counts = new Map(used.map(u => [u.categoryId, Number(u.n)]));
  res.json(rows.map(r => ({ id: r.id, name: r.name, color: r.color, newTasksUseWorkTime: !!r.newTasksUseWorkTime, sortOrder: r.sortOrder, taskCount: counts.get(r.id) ?? 0 })));
}

/** POST — a new category, at the end of the list. */
export async function createTaskCategory(req: Request, res: Response): Promise<void> {
  const parsed = categorySchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Validation error', errors: parsed.error.issues }); return; }
  const d = parsed.data;
  const id = randomUUID();
  // Two people adding at once can deadlock (lock the list, then insert) — run again, it sees the other's row.
  const issue = await retryOnDeadlock(() => db.transaction(async tx => {
    const list = await lockedList(tx);
    const problem = categoryNameIssue(d.name, list);
    if (problem) return problem;
    const now = new Date();
    await tx.insert(plannerTaskCategories).values({ id, name: d.name.trim(), color: d.color.toLowerCase(), newTasksUseWorkTime: d.newTasksUseWorkTime, sortOrder: nextSortOrder(list), createdAt: now, updatedAt: now });
    return null;
  }));
  if (issue) { res.status(409).json({ message: issue }); return; }
  res.status(201).json({ id });
}

/** PUT — rename / recolour / change its working-time starting value. Its tasks show the new colour everywhere at once. */
export async function updateTaskCategory(req: Request, res: Response): Promise<void> {
  const parsed = patchSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Validation error', errors: parsed.error.issues }); return; }
  const d = parsed.data;
  const result = await db.transaction(async tx => {
    const list = await lockedList(tx);
    if (!list.some(c => c.id === req.params.id)) return { status: 404, message: 'That category no longer exists.' };
    if (d.name !== undefined) {
      const problem = categoryNameIssue(d.name, list, req.params.id);
      if (problem) return { status: 409, message: problem };
    }
    await tx.update(plannerTaskCategories).set({
      ...(d.name !== undefined ? { name: d.name.trim() } : {}),
      ...(d.color !== undefined ? { color: d.color.toLowerCase() } : {}),
      ...(d.newTasksUseWorkTime !== undefined ? { newTasksUseWorkTime: d.newTasksUseWorkTime } : {}),
      updatedAt: new Date(),
    }).where(eq(plannerTaskCategories.id, req.params.id));
    return null;
  });
  if (result) { res.status(result.status).json({ message: result.message }); return; }
  res.json({ ok: true });
}

const reorderSchema = z.object({ orderedIds: z.array(z.string().min(1).max(36)).min(1) }).strict();

/** POST /reorder — the whole list in its new order (refused if the list changed meanwhile). */
export async function reorderTaskCategories(req: Request, res: Response): Promise<void> {
  const parsed = reorderSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Validation error', errors: parsed.error.issues }); return; }
  const issue = await db.transaction(async tx => {
    const list = await lockedList(tx);
    const problem = reorderIssue(parsed.data.orderedIds, list);
    if (problem) return problem;
    for (const [i, id] of parsed.data.orderedIds.entries()) await tx.update(plannerTaskCategories).set({ sortOrder: i }).where(eq(plannerTaskCategories.id, id));
    return null;
  });
  if (issue) { res.status(409).json({ message: issue }); return; }
  res.json({ ok: true });
}

/** DELETE /:id?moveTo=<id> — its tasks move to `moveTo` and it's deleted, together or not at all (BR-TCAT-13). */
export async function deleteTaskCategory(req: Request, res: Response): Promise<void> {
  const moveTo = typeof req.query.moveTo === 'string' && req.query.moveTo ? req.query.moveTo : undefined;
  const result = await db.transaction(async tx => {
    const list = await lockedList(tx);
    const tasks = await tx.select({ id: plannerTasks.id, name: plannerTasks.name }).from(plannerTasks).where(eq(plannerTasks.categoryId, req.params.id)).for('update');
    const refusal = deleteRefusal(req.params.id, moveTo, list, tasks.map(t => t.name));
    if (refusal) return refusal;
    if (tasks.length && moveTo) await tx.update(plannerTasks).set({ categoryId: moveTo }).where(eq(plannerTasks.categoryId, req.params.id));
    await tx.delete(plannerTaskCategories).where(eq(plannerTaskCategories.id, req.params.id));
    return { moved: tasks.length };
  });
  if ('status' in result) { res.status(result.status).json({ message: result.message }); return; }
  res.json(result);
}
