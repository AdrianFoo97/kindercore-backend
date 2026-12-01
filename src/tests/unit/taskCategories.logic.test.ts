import { describe, it, expect } from 'vitest';
import { DEFAULT_TASK_CATEGORIES, MAX_CATEGORY_NAME, categoryNameIssue, deleteRefusal } from '../../services/planner/taskCategories.logic.js';
import { reorderIssue } from '../../services/listOrder.logic.js';

// Task categories (task-categories.md): the server's rules for the school's own list — the starting five, a name that
// is unique (capitals and spaces don't count), never deleting the last one, and moving a category's tasks when it goes.

const list = [{ id: 'teaching', name: 'Teaching' }, { id: 'duty', name: 'Duty' }, { id: 'break', name: 'Break' }];

describe('Task categories — the rules the server keeps', () => {
  it('starts the school on Teaching, Admin, Duty, Break and Other, in red, blue, orange, green and grey — only Break’s new tasks don’t count as working time', () => {
    expect(DEFAULT_TASK_CATEGORIES.map(c => [c.code, c.name, c.color, c.newTasksUseWorkTime])).toEqual([
      ['TEACHING', 'Teaching', '#ef4444', true],
      ['ADMIN', 'Admin', '#3b82f6', true],
      ['DUTY', 'Duty', '#f97316', true],
      ['BREAK', 'Break', '#22c55e', false],
      ['OTHER', 'Other', '#6b7280', true],
    ]);
  });

  it('refuses a blank name, one that’s too long, and one another category already has — ignoring capitals and extra spaces', () => {
    expect(categoryNameIssue('   ', list)).toBe('Give the category a name.');
    expect(categoryNameIssue('x'.repeat(MAX_CATEGORY_NAME + 1), list)).toBe(`Keep the name to ${MAX_CATEGORY_NAME} characters.`);
    expect(categoryNameIssue('x'.repeat(MAX_CATEGORY_NAME), list)).toBeNull();
    expect(categoryNameIssue(' break ', list)).toBe('There\'s already a category called “break”.');
    expect(categoryNameIssue('BREAK', list)).toBe('There\'s already a category called “BREAK”.');
    expect(categoryNameIssue('Gate  duty', [{ id: 'g', name: 'gate duty' }])).toBe('There\'s already a category called “Gate  duty”.');
    expect(categoryNameIssue('Training', list)).toBeNull();
  });

  it('lets a category keep its own name when it’s saved again (or re-cased), but not take another’s', () => {
    expect(categoryNameIssue('Break', list, 'break')).toBeNull();
    expect(categoryNameIssue('break', list, 'break')).toBeNull();
    expect(categoryNameIssue('Duty', list, 'break')).toBe('There\'s already a category called “Duty”.');
  });

  it('deletes a category no task uses; one tasks use needs another category to move them to', () => {
    expect(deleteRefusal('break', undefined, list, [])).toBeNull();
    expect(deleteRefusal('duty', undefined, list, ['Gate duty'])).toEqual({ status: 409, message: '1 task uses it (Gate duty) — pick a category to move it to.' });
    expect(deleteRefusal('duty', undefined, list, ['Gate duty', 'Nap watch'])).toEqual({ status: 409, message: '2 tasks use it (Gate duty, Nap watch) — pick a category to move them to.' });
    expect(deleteRefusal('duty', 'teaching', list, ['Gate duty', 'Nap watch'])).toBeNull();
  });

  it('refuses moving the tasks into the category being deleted, or into one that doesn’t exist', () => {
    expect(deleteRefusal('duty', 'duty', list, ['Gate duty'])).toEqual({ status: 400, message: 'Pick another category to move its tasks to.' });
    expect(deleteRefusal('duty', 'gone', list, ['Gate duty'])).toEqual({ status: 400, message: 'Pick another category to move its tasks to.' });
  });

  it('never deletes the last category (every task needs one), and says when the category is already gone', () => {
    expect(deleteRefusal('only', undefined, [{ id: 'only' }], [])).toEqual({ status: 409, message: 'Keep at least one category — every task needs one.' });
    expect(deleteRefusal('gone', undefined, list, [])).toEqual({ status: 404, message: 'That category no longer exists.' });
  });

  it('takes a new order only when it lists exactly the categories there are now — each once', () => {
    expect(reorderIssue(['break', 'teaching', 'duty'], list)).toBeNull();
    const stale = 'The list changed — reload and try again.';
    expect(reorderIssue(['break', 'teaching'], list)).toBe(stale); // one missing
    expect(reorderIssue(['break', 'teaching', 'duty', 'new'], list)).toBe(stale); // one added meanwhile
    expect(reorderIssue(['break', 'break', 'duty'], list)).toBe(stale); // twice
    expect(reorderIssue(['break', 'teaching', 'other'], list)).toBe(stale); // a different one
  });
});
