// Planner tasks (Planner → Details → Tasks…): list, add, edit, and delete — refused while the task is planned
// anywhere but the past (BR-PLAN-34); past timetables keep its name, colour and icon (BR-PLAN-35). Moved out of
// planner.controller (over its size limit — KNOWN-DEBT).

import { randomUUID } from 'crypto';
import { Request, Response } from 'express';
import { and, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client.js';
import { plannerTaskCategories, plannerTasks } from '../db/schema.js';
import { FALLBACK_TASK_COLOR, selectTasks } from '../services/planner/taskCategories.service.js';
import { MAX_AT_ONCE, MAX_BLOCK_MINUTES, MAX_TIME_WINDOWS, MAX_TASKS_PER_DAY, MAX_TASKS_PER_WEEK, MIN_BLOCK_MINUTES } from '../services/planner/rules.logic.js';
import { EVERYWHERE_BUT_PAST } from '../services/planner/plannedWhere.logic.js';
import { deleteTaskForGood, findPlanned, usedInPast } from '../services/planner/plannedWhere.service.js';

const parseJson = (v: unknown) => (typeof v === 'string' ? JSON.parse(v) : v);
const GONE = 'That task isn’t there any more.';

/** A task as sent: its colour is its category's (BR-TCAT-5). */
const taskOut = (r: Awaited<ReturnType<typeof selectTasks>>[number]) => ({
  ...r, color: r.color ?? FALLBACK_TASK_COLOR, daysOfWeek: parseJson(r.daysOfWeek) ?? null, timeWindows: parseJson(r.timeWindows) ?? null,
  requiredForAll: !!r.requiredForAll, usesWorkTime: !!r.usesWorkTime, autoPlanned: !!r.autoPlanned, isLunch: !!r.isLunch,
});

export async function getTasks(_req: Request, res: Response): Promise<void> {
  res.json((await selectTasks()).map(taskOut));
}

async function sendTask(res: Response, id: string, status = 200): Promise<void> {
  const [row] = await selectTasks().where(eq(plannerTasks.id, id));
  res.status(status).json(row ? taskOut(row) : null);
}

/** The category a task is being saved into — locked so it can't be deleted while the task is written; null when it's gone. */
async function categoryFor(tx: Pick<typeof db, 'select'>, id: string) {
  const [row] = await tx.select().from(plannerTaskCategories).where(eq(plannerTaskCategories.id, id)).for('update');
  return row ?? null;
}
const NO_CATEGORY = 'That category no longer exists — pick another.';

/** How often and when a task is done — and whether every teacher needs it. */
const taskPlanFields = {
  timesPerWeek: z.number().int().min(1).max(MAX_TASKS_PER_WEEK).nullable().optional(),
  daysOfWeek: z.array(z.number().int().min(0).max(4)).max(5).nullable().optional(),
  requiredForAll: z.boolean().optional(),
  usesWorkTime: z.boolean().optional(),
  autoPlanned: z.boolean().optional(),
  timesPerDay: z.number().int().min(1).max(MAX_TASKS_PER_DAY).nullable().optional(),
  icon: z.string().max(32).nullable().optional(),
  maxAtOnce: z.number().int().min(1).max(MAX_AT_ONCE).nullable().optional(),
  timeWindows: z.array(z.object({ start: z.number().int().min(0).max(1440), end: z.number().int().min(0).max(1440) }).refine(w => w.end > w.start, { message: 'A time window must end after it starts.' })).max(MAX_TIME_WINDOWS).nullable().optional(),
  // The lunch break (ADR 0053): at most one task — marking this one unmarks any other, in the same save.
  isLunch: z.boolean().optional(),
};

/**
 * Marking a task as the lunch break: no other task stays marked, and it never counts as working time (ADR 0053). Run
 * inside the save's transaction, after locking every task row, so two planners marking two tasks can't leave both marked.
 */
async function markOnlyLunch(tx: Pick<typeof db, 'select' | 'update'>, id: string): Promise<void> {
  await tx.select({ id: plannerTasks.id }).from(plannerTasks).for('update');
  await tx.update(plannerTasks).set({ isLunch: false }).where(and(eq(plannerTasks.isLunch, true), ne(plannerTasks.id, id)));
}

/** The column is VARCHAR(191) — a longer name is refused with a reason, not a server error. */
const MAX_TASK_NAME = 191;
// A task has no colour of its own and no fixed category code: it names a category (BR-TCAT-5, ADR 0017).
const createTaskSchema = z.object({
  name: z.string().min(1).max(MAX_TASK_NAME),
  categoryId: z.string().min(1).max(36),
  // 15 min to 4 h (BR-PLAN-113; ADR 0057); a new task still starts at 30.
  defaultDuration: z.number().int().min(MIN_BLOCK_MINUTES).max(MAX_BLOCK_MINUTES).optional().default(30),
  ...taskPlanFields,
}).strict();

export async function createTask(req: Request, res: Response): Promise<void> {
  const parsed = createTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const id = randomUUID();
  const d = parsed.data;
  const ok = await db.transaction(async tx => {
    const category = await categoryFor(tx, d.categoryId);
    if (!category) return false;
    if (d.isLunch) await markOnlyLunch(tx, id);
    await tx.insert(plannerTasks).values({
      id, name: d.name, categoryId: d.categoryId, defaultDuration: d.defaultDuration,
      timesPerWeek: d.timesPerWeek ?? null, daysOfWeek: d.daysOfWeek?.length ? d.daysOfWeek : null, requiredForAll: d.requiredForAll ?? false,
      // Not said → the category's starting value (e.g. a new Break doesn't count as working time — BR-TCAT-10).
      usesWorkTime: d.isLunch ? false : d.usesWorkTime ?? !!category.newTasksUseWorkTime,
      autoPlanned: d.autoPlanned ?? true,
      isLunch: d.isLunch ?? false,
      timesPerDay: d.timesPerDay ?? null, icon: d.icon ?? null, timeWindows: d.timeWindows?.length ? d.timeWindows : null, maxAtOnce: d.maxAtOnce ?? null,
      createdAt: new Date(),
    });
    return true;
  });
  if (!ok) { res.status(400).json({ message: NO_CATEGORY }); return; }
  await sendTask(res, id, 201);
}

const updateTaskSchema = z.object({
  name: z.string().min(1).max(MAX_TASK_NAME).optional(),
  categoryId: z.string().min(1).max(36).optional(),
  // Checked below: 15 min to 4 h, or the length it already has (one saved before stays saveable — BR-PLAN-114).
  defaultDuration: z.number().int().min(1).max(24 * 60).optional(),
  ...taskPlanFields,
}).strict();

export async function updateTask(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const parsed = updateTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const [existing] = await db.select({ id: plannerTasks.id, defaultDuration: plannerTasks.defaultDuration }).from(plannerTasks).where(eq(plannerTasks.id, id));
  if (!existing) { res.status(404).json({ message: 'Task not found' }); return; }
  const length = parsed.data.defaultDuration;
  if (length !== undefined && length !== existing.defaultDuration && (length < MIN_BLOCK_MINUTES || length > MAX_BLOCK_MINUTES)) {
    res.status(400).json({ message: `A task is ${MIN_BLOCK_MINUTES} min to ${MAX_BLOCK_MINUTES / 60} h long.` }); return;
  }

  const { daysOfWeek, timeWindows, ...rest } = parsed.data;
  const ok = await db.transaction(async tx => {
    // Moving it to another category changes only its colour — its own "counts as working time" stays (BR-TCAT-10).
    if (rest.categoryId && !(await categoryFor(tx, rest.categoryId))) return false;
    if (rest.isLunch) await markOnlyLunch(tx, id);
    // A lunch break never counts as working time (ADR 0053) — whether this save marks it or it already is the lunch task.
    const [now] = await tx.select({ isLunch: plannerTasks.isLunch }).from(plannerTasks).where(eq(plannerTasks.id, id)).for('update');
    const staysLunch = rest.isLunch ?? !!now?.isLunch;
    await tx.update(plannerTasks).set({
      ...rest,
      ...(staysLunch ? { usesWorkTime: false } : {}),
      ...(daysOfWeek !== undefined ? { daysOfWeek: daysOfWeek?.length ? daysOfWeek : null } : {}),
      ...(timeWindows !== undefined ? { timeWindows: timeWindows?.length ? timeWindows : null } : {}),
    }).where(eq(plannerTasks.id, id));
    return true;
  });
  if (!ok) { res.status(400).json({ message: NO_CATEGORY }); return; }
  await sendTask(res, id);
}

/** Where the task is planned (not counting the past) — so the delete dialog opens in the right state (BR-PLAN-34). */
export async function getTaskPlannedWhere(req: Request, res: Response): Promise<void> {
  const [task] = await db.select({ name: plannerTasks.name }).from(plannerTasks).where(eq(plannerTasks.id, req.params.id));
  if (!task) { res.status(404).json({ message: GONE }); return; }
  const ref = { kind: 'task', id: req.params.id } as const;
  const [places, past] = await Promise.all([findPlanned(ref, EVERYWHERE_BUT_PAST), usedInPast(ref)]);
  res.json({ taskName: task.name, places, usedInPast: past });
}

/** Delete for good — refused (409, with where) while it's planned anywhere but the past (BR-PLAN-34 / 35). */
export async function deleteTask(req: Request, res: Response): Promise<void> {
  const r = await deleteTaskForGood(req.params.id);
  if (r.status === 'missing') { res.status(404).json({ message: GONE }); return; }
  if (r.status === 'planned') {
    const n = r.places.length;
    res.status(409).json({ message: `“${r.name}” is planned in ${n} ${n === 1 ? 'place' : 'places'} — take it out of ${n === 1 ? 'it' : 'each'} first.`, places: r.places });
    return;
  }
  res.status(204).end();
}
