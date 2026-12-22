// Task categories → "a task's colour is its category's colour" (BR-TCAT-5, ADR 0017): the task list (selectTasks)
// and the fallback colour. The other two places that send a task's colour join the category the same way in their
// own queries — a block's task (planner.controller `queryBlocks`) and the staff timetable (staffTimetable.service
// `lookups`) — so a recoloured category shows everywhere at once and a task never carries a colour of its own.

import { asc, eq } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { plannerTaskCategories, plannerTasks } from '../../db/schema.js';

/** Only if a task's category is somehow missing (the start-up repair gives every task one). */
export const FALLBACK_TASK_COLOR = '#6b7280';

/** The task columns to send, with its colour from its category (join `plannerTaskCategories` on `plannerTasks.categoryId`). */
export const taskColumns = {
  id: plannerTasks.id, name: plannerTasks.name, categoryId: plannerTasks.categoryId,
  color: plannerTaskCategories.color,
  defaultDuration: plannerTasks.defaultDuration, timesPerWeek: plannerTasks.timesPerWeek, daysOfWeek: plannerTasks.daysOfWeek,
  requiredForAll: plannerTasks.requiredForAll, usesWorkTime: plannerTasks.usesWorkTime, autoPlanned: plannerTasks.autoPlanned,
  timesPerDay: plannerTasks.timesPerDay, icon: plannerTasks.icon, timeWindows: plannerTasks.timeWindows, maxAtOnce: plannerTasks.maxAtOnce,
  isLunch: plannerTasks.isLunch,
  createdAt: plannerTasks.createdAt,
};

/** Every task (A–Z), each with its category's colour. */
export function selectTasks() {
  return db.select(taskColumns).from(plannerTasks)
    .leftJoin(plannerTaskCategories, eq(plannerTasks.categoryId, plannerTaskCategories.id))
    .orderBy(asc(plannerTasks.name));
}

/** The categories in the school's order. */
export const selectCategories = () => db.select().from(plannerTaskCategories).orderBy(asc(plannerTaskCategories.sortOrder), asc(plannerTaskCategories.createdAt));
