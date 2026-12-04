// School event stages (school-events.md BR-EV-39, 40; ADR 0024): the school's ordered list of preparation stages, kept in
// Settings → Event stages by whoever may manage school events (the routes check it). Every write locks the whole (tiny)
// list, so "at least one", unique names and the order stay right with two people at once. Deleting a stage that live
// events are on moves them to the chosen one — recorded in each event's history — and deletes it in ONE transaction;
// past and cancelled events on it are left with none (they show Completed / no stage). Lock order: stage rows, then events.

import { randomUUID } from 'crypto';
import { Request, Response } from 'express';
import { and, count, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client.js';
import { retryOnDeadlock } from '../db/deadlockRetry.js';
import { schoolEventHistory, schoolEventStages, schoolEvents } from '../db/schema.js';
import { nextSortOrder, reorderIssue } from '../services/listOrder.logic.js';
import { STAGE_NAME_MAX, stageDeleteRefusal, stageNameRefusal } from '../services/schoolEventStages.logic.js';
import { malaysiaDate } from '../services/staffAccess.service.js';
import { STAGE_ORDER, eventsAccessOf, onAStageSql } from '../services/schoolEvents.service.js';
import { nameOf } from '../services/userNames.service.js';

// The length is checked with the rule's own words (stageNameRefusal); this cap only stops absurd requests.
const stageSchema = z.object({ name: z.string().max(STAGE_NAME_MAX * 10) }).strict();
const reorderSchema = z.object({ orderedIds: z.array(z.string().min(1).max(36)).min(1).max(100) }).strict();

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const badRequest = (res: Response, error: z.ZodError) => res.status(400).json({ message: error.issues[0]?.message ?? 'Couldn’t read the stage.' });

/** The whole list, locked for this transaction (writes only). */
const lockedList = (tx: Tx) => tx.select().from(schoolEventStages).orderBy(...STAGE_ORDER).for('update');


/**
 * GET — the list in the school's order, each with how many live events are on it. The counts go to planners only — they
 * count Planning events, which a tracker never sees (BR-EV-52).
 */
export async function listEventStages(req: Request, res: Response): Promise<void> {
  const today = malaysiaDate(new Date());
  const rows = await db.select().from(schoolEventStages).orderBy(...STAGE_ORDER);
  if ((await eventsAccessOf(req.user!)) !== 'plan') { res.json({ stages: rows.map(r => ({ id: r.id, name: r.name, sortOrder: r.sortOrder })) }); return; }
  const used = rows.length ? await db.select({ stageId: schoolEvents.stageId, n: count() }).from(schoolEvents)
    .where(and(inArray(schoolEvents.stageId, rows.map(r => r.id)), onAStageSql(today))).groupBy(schoolEvents.stageId) : [];
  const counts = new Map(used.map(u => [u.stageId, Number(u.n)]));
  res.json({ stages: rows.map(r => ({ id: r.id, name: r.name, sortOrder: r.sortOrder, eventCount: counts.get(r.id) ?? 0 })) });
}

/** POST — a new stage, at the end of the list. */
export async function createEventStage(req: Request, res: Response): Promise<void> {
  const parsed = stageSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  const id = randomUUID();
  // Two people adding at once can deadlock (lock the list, then insert) — run again, it sees the other's row.
  const refusal = await retryOnDeadlock(() => db.transaction(async tx => {
    const list = await lockedList(tx);
    const problem = stageNameRefusal(parsed.data.name, list, null);
    if (problem) return problem;
    const now = new Date();
    await tx.insert(schoolEventStages).values({ id, name: parsed.data.name.trim(), sortOrder: nextSortOrder(list), createdAt: now, updatedAt: now });
    return null;
  }));
  if (refusal) { res.status(refusal.status).json({ message: refusal.message }); return; }
  res.status(201).json({ id });
}

/** PUT /:id — rename. The new name shows everywhere at once; the history keeps the name used at the time (BR-EV-39). */
export async function renameEventStage(req: Request, res: Response): Promise<void> {
  const parsed = stageSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  const id = String(req.params.id);
  const refusal = await retryOnDeadlock(() => db.transaction(async tx => {
    const list = await lockedList(tx);
    if (!list.some(s => s.id === id)) return { status: 404 as const, message: 'That stage no longer exists.' };
    const problem = stageNameRefusal(parsed.data.name, list, id);
    if (problem) return problem;
    await tx.update(schoolEventStages).set({ name: parsed.data.name.trim(), updatedAt: new Date() }).where(eq(schoolEventStages.id, id));
    return null;
  }));
  if (refusal) { res.status(refusal.status).json({ message: refusal.message }); return; }
  res.json({ ok: true });
}

/** POST /reorder — the whole list in its new order (refused if the list changed meanwhile). */
export async function reorderEventStages(req: Request, res: Response): Promise<void> {
  const parsed = reorderSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  const issue = await retryOnDeadlock(() => db.transaction(async tx => {
    const list = await lockedList(tx);
    const problem = reorderIssue(parsed.data.orderedIds, list);
    if (problem) return problem;
    for (const [i, id] of parsed.data.orderedIds.entries()) await tx.update(schoolEventStages).set({ sortOrder: i }).where(eq(schoolEventStages.id, id));
    return null;
  }));
  if (issue) { res.status(409).json({ message: issue }); return; }
  res.json({ ok: true });
}

/**
 * DELETE /:id?moveTo=<id> — its live events move to `moveTo` (each event's history records it) and it's deleted, together
 * or not at all; past and cancelled events on it keep no stage (BR-EV-39, 40).
 */
export async function deleteEventStage(req: Request, res: Response): Promise<void> {
  const id = String(req.params.id);
  const moveTo = typeof req.query.moveTo === 'string' && req.query.moveTo ? req.query.moveTo : undefined;
  const today = malaysiaDate(new Date());
  const by = { userId: req.user!.id, name: await nameOf(req.user!.id, req.user!.email) };
  const result = await retryOnDeadlock(() => db.transaction(async tx => {
    const list = await lockedList(tx);
    const live = await tx.select({ id: schoolEvents.id }).from(schoolEvents).where(and(eq(schoolEvents.stageId, id), onAStageSql(today))).for('update');
    const refusal = stageDeleteRefusal(id, moveTo, list, live.length);
    if (refusal) return refusal;
    const now = new Date();
    const from = list.find(s => s.id === id)!.name;
    const to = list.find(s => s.id === moveTo)?.name ?? null;
    if (live.length && moveTo) {
      await tx.update(schoolEvents).set({ stageId: moveTo }).where(inArray(schoolEvents.id, live.map(e => e.id)));
      await tx.insert(schoolEventHistory).values(live.map(e => ({
        id: randomUUID(), eventId: e.id, kind: 'STAGE', byUserId: by.userId, byName: by.name, at: now, detail: { from, to, byDelete: true },
      })));
    }
    await tx.update(schoolEvents).set({ stageId: null }).where(eq(schoolEvents.stageId, id));
    await tx.delete(schoolEventStages).where(eq(schoolEventStages.id, id));
    return { moved: live.length };
  }));
  if ('status' in result) { res.status(result.status).json({ message: result.message }); return; }
  res.json(result);
}
