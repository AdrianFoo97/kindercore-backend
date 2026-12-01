import { plannerTaskCategories } from '../../db/schema.js';
import { DEFAULT_TASK_CATEGORIES } from '../../services/planner/taskCategories.logic.js';

// The school's task categories as the app creates them at its first start (Teaching, Admin, Duty, Break, Other —
// in that order, with their colours; new tasks in Break don't count as working time), with fixed ids so a test can
// put a task in one. Every task needs a category (PlannerTask.categoryId is NOT NULL), so any test that inserts a
// task loads these first.

const NOW = new Date('2026-01-01T00:00:00Z');

/** Fixed ids: CATEGORY.break is "Break", and so on. */
export const CATEGORY = { teaching: 'cat-teaching', admin: 'cat-admin', duty: 'cat-duty', break: 'cat-break', other: 'cat-other' } as const;

export const taskCategoryRows: (typeof plannerTaskCategories.$inferInsert)[] = DEFAULT_TASK_CATEGORIES.map((c, i) => ({
  id: CATEGORY[c.code.toLowerCase() as keyof typeof CATEGORY],
  name: c.name, color: c.color, newTasksUseWorkTime: c.newTasksUseWorkTime, sortOrder: i, createdAt: NOW, updatedAt: NOW,
}));
