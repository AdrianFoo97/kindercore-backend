// Where an item is planned (reads), and deleting a task for good (BR-PLAN-34 / 35): refused while it's planned
// anywhere but in the past; otherwise past timetables get its name, colour and icon written onto its blocks, then it's
// deleted — all in one transaction. The pure rules are in plannedWhere.logic.

import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { plannerTaskCategories, plannerTasks, savedTimetables, scheduleBlocks } from '../../db/schema.js';
import { readBranches } from '../branches.service.js';
import { FALLBACK_TASK_COLOR } from './taskCategories.service.js';
import { EVERYWHERE_BUT_PAST, plannedWhere, stampDeletedItem, usedIn, type ItemRef, type PlannedPlace, type PlannedScope } from './plannedWhere.logic.js';

/** The Planner's working week — the only week the editor shows (= the frontend's PLANNER_WEEK; ADR 0011, 0013). */
export const WORKING_WEEK = new Date('2000-01-03T00:00:00.000Z');

type Reader = Pick<typeof db, 'select'>;

const ID_COLUMN = { task: scheduleBlocks.taskId, subject: scheduleBlocks.subjectId, classroom: scheduleBlocks.classroomId } as const;

/** Every place `ref` is planned within `scope` (see plannedWhere). */
export async function findPlanned(ref: ItemRef, scope: PlannedScope, tx: Reader = db): Promise<PlannedPlace[]> {
  const [working, snapshots, branches] = await Promise.all([
    scope.workingCopy
      ? tx.select({ branchId: scheduleBlocks.branchId, taskId: scheduleBlocks.taskId, subjectId: scheduleBlocks.subjectId, classroomId: scheduleBlocks.classroomId })
        .from(scheduleBlocks).where(and(eq(ID_COLUMN[ref.kind], ref.id), eq(scheduleBlocks.weekDate, WORKING_WEEK)))
      : Promise.resolve([]),
    scope.statuses.length
      ? tx.select({ id: savedTimetables.id, name: savedTimetables.name, branchId: savedTimetables.branchId, status: savedTimetables.status, publishAt: savedTimetables.publishAt, savedAt: savedTimetables.updatedAt, blocks: savedTimetables.blocks })
        .from(savedTimetables).where(inArray(savedTimetables.status, scope.statuses))
      : Promise.resolve([]),
    readBranches(),
  ]);
  return plannedWhere(ref, scope, { working, snapshots, branchNames: new Map(branches.flatMap(b => (b.id ? [[b.id, b.name] as const] : []))) });
}

/** Whether any past timetable uses `ref` (it doesn't block a delete — the dialog says its name is kept). */
export async function usedInPast(ref: ItemRef): Promise<boolean> {
  const past = await db.select({ blocks: savedTimetables.blocks }).from(savedTimetables).where(eq(savedTimetables.status, 'past'));
  return usedIn(ref, past);
}

export type DeleteTaskResult = { status: 'deleted' } | { status: 'planned'; name: string; places: PlannedPlace[] } | { status: 'missing' };

/**
 * Deletes a task — unless it's planned somewhere other than the past (then nothing changes and the places are
 * returned). Past timetables keep its name, its category's colour at this moment and its icon (BR-PLAN-35); their
 * "last changed" time isn't touched (this isn't an edit — the past list is ordered by it).
 */
export async function deleteTaskForGood(id: string): Promise<DeleteTaskResult> {
  // Locks in one order everywhere, the parent first (category, then task) — as the category delete and task save do,
  // so two people deleting at once never deadlock. Which category to lock is read OUTSIDE the transaction: a plain read
  // inside it would fix its snapshot before the locks, and the places check could then miss a block added meanwhile.
  const [peek] = await db.select({ categoryId: plannerTasks.categoryId }).from(plannerTasks).where(eq(plannerTasks.id, id));
  if (!peek) return { status: 'missing' };
  return db.transaction(async tx => {
    const [category] = await tx.select({ color: plannerTaskCategories.color }).from(plannerTaskCategories)
      .where(eq(plannerTaskCategories.id, peek.categoryId)).for('update');
    const [task] = await tx.select({ id: plannerTasks.id, name: plannerTasks.name, icon: plannerTasks.icon, categoryId: plannerTasks.categoryId })
      .from(plannerTasks).where(eq(plannerTasks.id, id)).for('update');
    if (!task) return { status: 'missing' } as const;
    const ref: ItemRef = { kind: 'task', id };
    const places = await findPlanned(ref, EVERYWHERE_BUT_PAST, tx);
    if (places.length) return { status: 'planned', name: task.name, places } as const;
    // The colour at this moment (if it moved category meanwhile, the stamp's colour is a moment stale — harmless).
    const stamp = { name: task.name, color: category?.color ?? FALLBACK_TASK_COLOR, icon: task.icon ?? null };
    const past = await tx.select({ id: savedTimetables.id, blocks: savedTimetables.blocks }).from(savedTimetables)
      .where(eq(savedTimetables.status, 'past')).for('update');
    for (const s of past) {
      const r = stampDeletedItem(s.blocks, ref, stamp);
      if (r.stamped) await tx.update(savedTimetables).set({ blocks: r.blocks as never }).where(eq(savedTimetables.id, s.id));
    }
    await tx.delete(plannerTasks).where(eq(plannerTasks.id, id));
    return { status: 'deleted' } as const;
  });
}
