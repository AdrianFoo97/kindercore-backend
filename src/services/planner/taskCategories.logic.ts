// Task categories (FB-16, task-categories.md; ADR 0017): a school-wide list the school keeps in Settings → Task
// categories. A category is a name, a colour (every task in it shows that colour) and whether new tasks in it count as
// working time (only a starting value — the task's own switch decides). Nothing in planning reads a category
// (BR-TCAT-11). Pure, unit-tested.

import { nameKey } from '../branches.logic.js';

export interface TaskCategoryRow { id: string; name: string; color: string; newTasksUseWorkTime: boolean; sortOrder: number }

/** Today's five, created once at the first start of this version (BR-TCAT-15) — with the codes the old column held. */
export const DEFAULT_TASK_CATEGORIES: { code: string; name: string; color: string; newTasksUseWorkTime: boolean }[] = [
  { code: 'TEACHING', name: 'Teaching', color: '#ef4444', newTasksUseWorkTime: true },
  { code: 'ADMIN', name: 'Admin', color: '#3b82f6', newTasksUseWorkTime: true },
  { code: 'DUTY', name: 'Duty', color: '#f97316', newTasksUseWorkTime: true },
  { code: 'BREAK', name: 'Break', color: '#22c55e', newTasksUseWorkTime: false },
  { code: 'OTHER', name: 'Other', color: '#6b7280', newTasksUseWorkTime: true },
];

export const MAX_CATEGORY_NAME = 60;

/** Why this name can't be used (blank, too long, or another category already has it — case and spaces don't count), or null. */
export function categoryNameIssue(name: string, others: Pick<TaskCategoryRow, 'id' | 'name'>[], selfId?: string): string | null {
  if (!name.trim()) return 'Give the category a name.';
  if (name.trim().length > MAX_CATEGORY_NAME) return `Keep the name to ${MAX_CATEGORY_NAME} characters.`;
  if (others.some(o => o.id !== selfId && nameKey(o.name) === nameKey(name))) return `There's already a category called “${name.trim()}”.`;
  return null;
}

/**
 * Why this category can't be deleted as asked, or null. The last one can't go (a task always has one); one that tasks
 * use needs somewhere for them to move (BR-TCAT-13) — another category that exists.
 */
export function deleteRefusal(id: string, moveTo: string | undefined, categories: Pick<TaskCategoryRow, 'id'>[], usedBy: string[]): { status: 400 | 404 | 409; message: string } | null {
  if (!categories.some(c => c.id === id)) return { status: 404, message: 'That category no longer exists.' };
  if (categories.length <= 1) return { status: 409, message: 'Keep at least one category — every task needs one.' };
  if (!usedBy.length) return null;
  if (!moveTo) return { status: 409, message: `${usedBy.length === 1 ? '1 task uses' : `${usedBy.length} tasks use`} it (${usedBy.join(', ')}) — pick a category to move ${usedBy.length === 1 ? 'it' : 'them'} to.` };
  if (moveTo === id || !categories.some(c => c.id === moveTo)) return { status: 400, message: 'Pick another category to move its tasks to.' };
  return null;
}

/** A new order must list exactly the categories there are now — else someone changed the list meanwhile. */
export const reorderIssue = (orderedIds: string[], current: Pick<TaskCategoryRow, 'id'>[]): string | null =>
  orderedIds.length === current.length && new Set(orderedIds).size === orderedIds.length && current.every(c => orderedIds.includes(c.id))
    ? null
    : 'The list changed — reload and try again.';
