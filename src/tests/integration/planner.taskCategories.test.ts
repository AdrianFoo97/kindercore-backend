import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { authRoleModules, authRoles, authRoleViews, plannerTaskCategories, plannerTasks, scheduleBlocks, users } from '../../db/schema.js';
import { resetTables } from './testDb.js';
import { anonymous, signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';
import { CATEGORY, taskCategoryRows } from '../fixtures/taskCategories.js';

// Settings → Task categories (task-categories.md), over real HTTP: the school's own list of task categories —
// add, rename, recolour, reorder, delete (moving the tasks that use it) — who may change it, and how a task takes
// its colour and its starting "counts as working time" from its category.
//
// Paula plans the timetable through a custom access role with the Operation module and “Plan the timetable” (BR-PLAN-47);
// Hana's role has HR without it, and Toby's has only the Tools module, which no longer plans (BR-PLAN-52).

const NOW = new Date('2026-01-01T00:00:00Z');
const WEEK = '2000-01-03';
let server: LiveServer;
let admin: Caller, paula: Caller, hana: Caller, toby: Caller;

type Category = { id: string; name: string; color: string; newTasksUseWorkTime: boolean; sortOrder: number; taskCount: number };
type Task = { id: string; name: string; categoryId: string; color: string; usesWorkTime: boolean; [k: string]: unknown };

const task = (id: string, name: string, categoryId: string, over: Partial<typeof plannerTasks.$inferInsert> = {}) =>
  ({ id, name, categoryId, defaultDuration: 30, createdAt: NOW, ...over });
const categories = async () => (await admin.call('GET', '/api/planner/task-categories')).body as Category[];
const tasks = async () => (await admin.call('GET', '/api/planner/tasks')).body as Task[];
const taskById = async (id: string) => (await tasks()).find(t => t.id === id)!;

beforeAll(async () => {
  await resetTables(users, authRoleViews, authRoleModules, authRoles);
  await db.insert(authRoles).values([
    { id: 'role-planner', name: 'Timetable planner', createdAt: NOW, updatedAt: NOW },
    { id: 'role-office', name: 'Office (no planning)', createdAt: NOW, updatedAt: NOW },
    { id: 'role-tools', name: 'Tools only', createdAt: NOW, updatedAt: NOW },
  ]);
  await db.insert(authRoleModules).values([
    { id: 'arm-planner', authRoleId: 'role-planner', module: 'OPERATION', createdAt: NOW },
    { id: 'arm-office', authRoleId: 'role-office', module: 'HR', createdAt: NOW },
    { id: 'arm-tools', authRoleId: 'role-tools', module: 'TOOLS', createdAt: NOW },
  ]);
  await db.insert(authRoleViews).values({ id: 'arv-planner', authRoleId: 'role-planner', view: 'OPERATION_TIMETABLE_PLAN', createdAt: NOW });
  await db.insert(users).values([
    await activeUser({ id: 'u-admin', email: 'admin@kindertech.test', role: 'ADMIN' }),
    await activeUser({ id: 'u-paula', email: 'paula@kindertech.test', name: 'Paula', role: 'USER', authRoleId: 'role-planner' }),
    await activeUser({ id: 'u-hana', email: 'hana@kindertech.test', name: 'Hana', role: 'USER', authRoleId: 'role-office' }),
    await activeUser({ id: 'u-toby', email: 'toby@kindertech.test', name: 'Toby', role: 'USER', authRoleId: 'role-tools' }),
  ]);
  server = await startLiveServer();
  [admin, paula, hana, toby] = await Promise.all(['admin', 'paula', 'hana', 'toby'].map(n => signIn(server.base, `${n}@kindertech.test`, PASSWORD)));
}, 120_000);

beforeEach(async () => {
  await resetTables(scheduleBlocks, plannerTasks, plannerTaskCategories);
  await db.insert(plannerTaskCategories).values(taskCategoryRows);
});

afterAll(async () => {
  await server?.close();
  await pool.end();
});

describe('Task categories — the list', () => {
  it('lists the categories in the school’s order, each with its colour, its working-time setting and how many tasks use it', async () => {
    await db.insert(plannerTasks).values([task('lunch', 'Lunch', CATEGORY.break), task('tea', 'Tea break', CATEGORY.break), task('gate', 'Gate duty', CATEGORY.duty)]);
    expect((await categories()).map(c => [c.name, c.color, c.newTasksUseWorkTime, c.taskCount])).toEqual([
      ['Teaching', '#ef4444', true, 0], ['Admin', '#3b82f6', true, 0], ['Duty', '#f97316', true, 1], ['Break', '#22c55e', false, 2], ['Other', '#6b7280', true, 0],
    ]);
  });

  it('adds a new category at the end of the list (its colour kept in lower case)', async () => {
    const r = await admin.call('POST', '/api/planner/task-categories', { name: '  Training ', color: '#14B8A6', newTasksUseWorkTime: true });
    expect(r.status).toBe(201);
    const list = await categories();
    expect(list.at(-1)).toMatchObject({ id: r.body.id, name: 'Training', color: '#14b8a6', newTasksUseWorkTime: true, sortOrder: 5, taskCount: 0 });
  });

  it('adds a new category last even after categories in the middle were deleted (never in the middle of the list)', async () => {
    for (const id of [CATEGORY.admin, CATEGORY.duty]) expect((await admin.call('DELETE', `/api/planner/task-categories/${id}`)).status).toBe(200);
    const r = await admin.call('POST', '/api/planner/task-categories', { name: 'Training', color: '#14b8a6', newTasksUseWorkTime: true });
    expect(r.status).toBe(201);
    expect((await categories()).map(c => [c.name, c.sortOrder])).toEqual([['Teaching', 0], ['Break', 3], ['Other', 4], ['Training', 5]]);
  });

  it('adds a name only once when two people add it at the same moment — the other is told it’s taken, never a server error', async () => {
    for (let round = 0; round < 8; round++) {
      const body = { name: `Training ${round}`, color: '#14b8a6', newTasksUseWorkTime: true };
      const [a, b] = await Promise.all([admin.call('POST', '/api/planner/task-categories', body), paula.call('POST', '/api/planner/task-categories', body)]);
      expect([a.status, b.status].sort(), `round ${round}: ${JSON.stringify([a.body, b.body])}`).toEqual([201, 409]);
      expect((await categories()).filter(c => c.name === body.name)).toHaveLength(1);
    }
  });

  it('refuses a name another category has — “ break ” is Break — with the reason, and adds nothing', async () => {
    const r = await admin.call('POST', '/api/planner/task-categories', { name: ' break ', color: '#14b8a6', newTasksUseWorkTime: true });
    expect(r.status).toBe(409);
    expect(r.body.message).toBe('There\'s already a category called “break”.');
    expect(await categories()).toHaveLength(5);
  });

  it('refuses a blank or too-long name, a colour that isn’t a colour code, a missing setting and any field a category doesn’t have', async () => {
    const ok = { name: 'Training', color: '#14b8a6', newTasksUseWorkTime: true };
    for (const body of [
      { ...ok, name: '' }, { ...ok, name: 'x'.repeat(61) }, { ...ok, color: 'teal' }, { ...ok, color: '#14b8a6ff' },
      { name: 'Training', color: '#14b8a6' }, { ...ok, sortOrder: 0 }, { ...ok, id: 'cat-mine' },
    ]) expect((await admin.call('POST', '/api/planner/task-categories', body)).status, JSON.stringify(body)).toBe(400);
    expect((await admin.call('POST', '/api/planner/task-categories', { ...ok, name: 'x'.repeat(60) })).status).toBe(201);
    expect(await categories()).toHaveLength(6);
  });

  it('renames Duty to “Supervision”: its tasks stay in it and keep everything else', async () => {
    await db.insert(plannerTasks).values(task('gate', 'Gate duty', CATEGORY.duty));
    expect((await admin.call('PUT', `/api/planner/task-categories/${CATEGORY.duty}`, { name: 'Supervision' })).status).toBe(200);
    expect((await categories()).map(c => c.name)).toEqual(['Teaching', 'Admin', 'Supervision', 'Break', 'Other']);
    expect(await taskById('gate')).toMatchObject({ categoryId: CATEGORY.duty, color: '#f97316' });
  });

  it('refuses renaming a category to another one’s name, but lets it change its own capitals; an unknown category is “no longer exists”', async () => {
    const clash = await admin.call('PUT', `/api/planner/task-categories/${CATEGORY.duty}`, { name: 'BREAK' });
    expect(clash.status).toBe(409);
    expect(clash.body.message).toBe('There\'s already a category called “BREAK”.');
    expect((await admin.call('PUT', `/api/planner/task-categories/${CATEGORY.duty}`, { name: 'DUTY' })).status).toBe(200);
    const gone = await admin.call('PUT', '/api/planner/task-categories/cat-gone', { name: 'Ghost' });
    expect(gone.status).toBe(404);
    expect(gone.body.message).toBe('That category no longer exists.');
    expect((await admin.call('PUT', `/api/planner/task-categories/${CATEGORY.duty}`, { color: 'teal' })).status).toBe(400);
  });

  it('recolours Break: its tasks show the new colour at once — in the task list and on the week’s blocks', async () => {
    await db.insert(plannerTasks).values([task('lunch', 'Lunch Break', CATEGORY.break), task('gate', 'Gate duty', CATEGORY.duty)]);
    const block = await admin.call('POST', '/api/planner/blocks', { weekDate: WEEK, branchId: 'branch-a', dayOfWeek: 0, startMinute: 720, durationMinutes: 30, taskId: 'lunch' });
    expect(block.status).toBe(201);
    const blockColor = async () => ((await admin.call('GET', `/api/planner/blocks?weekDate=${WEEK}&branchId=branch-a`)).body as { task: { name: string; color: string } }[])[0].task;
    expect(await blockColor()).toMatchObject({ name: 'Lunch Break', color: '#22c55e' });

    expect((await admin.call('PUT', `/api/planner/task-categories/${CATEGORY.break}`, { color: '#14B8A6' })).status).toBe(200);
    expect((await taskById('lunch')).color).toBe('#14b8a6');
    expect(await blockColor()).toMatchObject({ name: 'Lunch Break', color: '#14b8a6' });
    expect((await taskById('gate')).color).toBe('#f97316'); // another category's task is untouched
  });

  it('changing a category’s “new tasks count as working time” changes no task that already exists', async () => {
    await db.insert(plannerTasks).values(task('lunch', 'Lunch', CATEGORY.break, { usesWorkTime: false }));
    expect((await admin.call('PUT', `/api/planner/task-categories/${CATEGORY.break}`, { newTasksUseWorkTime: true })).status).toBe(200);
    expect((await categories()).find(c => c.id === CATEGORY.break)!.newTasksUseWorkTime).toBe(true);
    expect((await taskById('lunch')).usesWorkTime).toBe(false);
  });

  it('puts the categories in a new order; a stale order (the list changed meanwhile) is refused and nothing moves', async () => {
    const order = [CATEGORY.break, CATEGORY.teaching, CATEGORY.admin, CATEGORY.duty, CATEGORY.other];
    expect((await admin.call('POST', '/api/planner/task-categories/reorder', { orderedIds: order })).status).toBe(200);
    expect((await categories()).map(c => c.name)).toEqual(['Break', 'Teaching', 'Admin', 'Duty', 'Other']);
    const stale = await admin.call('POST', '/api/planner/task-categories/reorder', { orderedIds: [CATEGORY.other, CATEGORY.break, CATEGORY.teaching, CATEGORY.admin] });
    expect(stale.status).toBe(409);
    expect(stale.body.message).toBe('The list changed — reload and try again.');
    expect((await categories()).map(c => c.name)).toEqual(['Break', 'Teaching', 'Admin', 'Duty', 'Other']);
    expect((await admin.call('POST', '/api/planner/task-categories/reorder', { orderedIds: [] })).status).toBe(400);
  });
});

describe('Task categories — deleting one', () => {
  it('deletes a category no task uses', async () => {
    const r = await admin.call('DELETE', `/api/planner/task-categories/${CATEGORY.teaching}`);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ moved: 0 });
    expect((await categories()).map(c => c.name)).toEqual(['Admin', 'Duty', 'Break', 'Other']);
  });

  it('refuses deleting Duty while tasks use it unless told where to move them — naming the tasks — and nothing changes', async () => {
    await db.insert(plannerTasks).values([task('gate', 'Gate duty', CATEGORY.duty), task('nap', 'Nap watch', CATEGORY.duty)]);
    const r = await admin.call('DELETE', `/api/planner/task-categories/${CATEGORY.duty}`);
    expect(r.status).toBe(409);
    expect(r.body.message).toBe('2 tasks use it (Gate duty, Nap watch) — pick a category to move them to.');
    expect((await categories()).find(c => c.id === CATEGORY.duty)?.taskCount).toBe(2);
    expect((await tasks()).every(t => t.categoryId === CATEGORY.duty)).toBe(true);
  });

  it('moves Duty’s tasks to Other and deletes Duty in one step — they show in grey, every other setting unchanged', async () => {
    await db.insert(plannerTasks).values([
      task('gate', 'Gate duty', CATEGORY.duty, { usesWorkTime: true, timesPerWeek: 2, requiredForAll: false, autoPlanned: false, icon: 'door', maxAtOnce: 1 }),
      task('nap', 'Nap watch', CATEGORY.duty, { usesWorkTime: false, defaultDuration: 60, daysOfWeek: [0, 2] as never }),
    ]);
    const before = await tasks();
    const r = await admin.call('DELETE', `/api/planner/task-categories/${CATEGORY.duty}?moveTo=${CATEGORY.other}`);
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ moved: 2 });
    expect((await categories()).map(c => c.name)).toEqual(['Teaching', 'Admin', 'Break', 'Other']);
    const after = await tasks();
    expect(after.map(t => [t.name, t.categoryId, t.color])).toEqual([['Gate duty', CATEGORY.other, '#6b7280'], ['Nap watch', CATEGORY.other, '#6b7280']]);
    // Only the category (and so the colour) changed
    expect(after.map(({ categoryId: _c, color: _k, ...rest }) => rest)).toEqual(before.map(({ categoryId: _c, color: _k, ...rest }) => rest));
  });

  it('refuses moving the tasks into the category being deleted, or into one that doesn’t exist — and nothing changes', async () => {
    await db.insert(plannerTasks).values(task('gate', 'Gate duty', CATEGORY.duty));
    for (const moveTo of [CATEGORY.duty, 'cat-gone']) {
      const r = await admin.call('DELETE', `/api/planner/task-categories/${CATEGORY.duty}?moveTo=${moveTo}`);
      expect(r.status).toBe(400);
      expect(r.body.message).toBe('Pick another category to move its tasks to.');
    }
    expect(await categories()).toHaveLength(5);
    expect((await taskById('gate')).categoryId).toBe(CATEGORY.duty);
    expect((await admin.call('DELETE', '/api/planner/task-categories/cat-gone')).status).toBe(404);
  });

  it('never deletes the last category — it says why', async () => {
    for (const id of [CATEGORY.teaching, CATEGORY.admin, CATEGORY.duty, CATEGORY.break]) expect((await admin.call('DELETE', `/api/planner/task-categories/${id}`)).status).toBe(200);
    const r = await admin.call('DELETE', `/api/planner/task-categories/${CATEGORY.other}`);
    expect(r.status).toBe(409);
    expect(r.body.message).toBe('Keep at least one category — every task needs one.');
    expect((await categories()).map(c => c.name)).toEqual(['Other']);
  });
});

describe('Task categories — who may change them', () => {
  it('refuses the list and every change to someone without “Plan the timetable” — HR, or the Tools module alone — and to nobody signed in; nothing changes (AC-PLAN-61, 67)', async () => {
    const calls: [string, string, unknown?][] = [
      ['GET', '/api/planner/task-categories'],
      ['POST', '/api/planner/task-categories', { name: 'Training', color: '#14b8a6', newTasksUseWorkTime: true }],
      ['PUT', `/api/planner/task-categories/${CATEGORY.duty}`, { name: 'Supervision' }],
      ['POST', '/api/planner/task-categories/reorder', { orderedIds: [CATEGORY.other, CATEGORY.break, CATEGORY.duty, CATEGORY.admin, CATEGORY.teaching] }],
      ['DELETE', `/api/planner/task-categories/${CATEGORY.teaching}`],
    ];
    const nobody = anonymous(server.base);
    for (const [method, path, body] of calls) {
      expect((await hana.call(method, path, body)).status, `${method} ${path}`).toBe(403);
      expect((await toby.call(method, path, body)).status, `Tools: ${method} ${path}`).toBe(403);
      expect((await nobody.call(method, path, body)).status, `${method} ${path}`).toBe(401);
    }
    expect((await categories()).map(c => c.name)).toEqual(['Teaching', 'Admin', 'Duty', 'Break', 'Other']);
  });

  it('lets someone whose custom access role includes “Plan the timetable” manage the list', async () => {
    expect((await paula.call('GET', '/api/planner/task-categories')).status).toBe(200);
    const added = await paula.call('POST', '/api/planner/task-categories', { name: 'Training', color: '#14b8a6', newTasksUseWorkTime: true });
    expect(added.status).toBe(201);
    expect((await paula.call('PUT', `/api/planner/task-categories/${added.body.id}`, { name: 'Staff training' })).status).toBe(200);
    expect((await paula.call('DELETE', `/api/planner/task-categories/${added.body.id}`)).status).toBe(200);
  });
});

describe('Tasks and their category', () => {
  it('a new task sent without “counts as working time” takes its category’s starting value — Break off, Duty on', async () => {
    const lunch = await admin.call('POST', '/api/planner/tasks', { name: 'Lunch', categoryId: CATEGORY.break });
    expect(lunch.status).toBe(201);
    expect(lunch.body).toMatchObject({ name: 'Lunch', categoryId: CATEGORY.break, color: '#22c55e', usesWorkTime: false });
    const gate = await admin.call('POST', '/api/planner/tasks', { name: 'Gate duty', categoryId: CATEGORY.duty });
    expect(gate.body).toMatchObject({ categoryId: CATEGORY.duty, color: '#f97316', usesWorkTime: true });
    // Said outright, it's kept
    expect((await admin.call('POST', '/api/planner/tasks', { name: 'Working lunch', categoryId: CATEGORY.break, usesWorkTime: true })).body.usesWorkTime).toBe(true);
  });

  it('follows the category’s setting, never its name: a “Meals” category with it off starts tasks off, and Break with it on starts them on', async () => {
    const meals = await admin.call('POST', '/api/planner/task-categories', { name: 'Meals', color: '#14b8a6', newTasksUseWorkTime: false });
    await admin.call('PUT', `/api/planner/task-categories/${CATEGORY.break}`, { newTasksUseWorkTime: true });
    expect((await admin.call('POST', '/api/planner/tasks', { name: 'Lunch', categoryId: meals.body.id })).body.usesWorkTime).toBe(false);
    expect((await admin.call('POST', '/api/planner/tasks', { name: 'Tea', categoryId: CATEGORY.break })).body.usesWorkTime).toBe(true);
  });

  it('moving a task to another category changes its colour and nothing else — “counts as working time” stays as it was', async () => {
    await db.insert(plannerTasks).values(task('gate', 'Gate duty', CATEGORY.duty, { usesWorkTime: true }));
    const r = await admin.call('PUT', '/api/planner/tasks/gate', { categoryId: CATEGORY.break });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ categoryId: CATEGORY.break, color: '#22c55e', usesWorkTime: true });
  });

  it('refuses a task in a category that doesn’t exist (new or changed), and leaves the task as it was', async () => {
    const added = await admin.call('POST', '/api/planner/tasks', { name: 'Ghost', categoryId: 'cat-gone' });
    expect(added.status).toBe(400);
    expect(added.body.message).toBe('That category no longer exists — pick another.');
    expect(await tasks()).toEqual([]);
    await db.insert(plannerTasks).values(task('gate', 'Gate duty', CATEGORY.duty));
    const moved = await admin.call('PUT', '/api/planner/tasks/gate', { categoryId: 'cat-gone' });
    expect(moved.status).toBe(400);
    expect(moved.body.message).toBe('That category no longer exists — pick another.');
    expect((await taskById('gate')).categoryId).toBe(CATEGORY.duty);
  });

  it('a task has no colour or category code of its own: sending one is refused, and none is sent back', async () => {
    expect((await admin.call('POST', '/api/planner/tasks', { name: 'Lunch', categoryId: CATEGORY.break, color: '#000000' })).status).toBe(400);
    expect((await admin.call('POST', '/api/planner/tasks', { name: 'Lunch', categoryId: CATEGORY.break, category: 'BREAK' })).status).toBe(400);
    expect((await admin.call('POST', '/api/planner/tasks', { name: 'Lunch', category: 'BREAK', color: '#22c55e' })).status).toBe(400);
    await db.insert(plannerTasks).values(task('gate', 'Gate duty', CATEGORY.duty));
    expect((await admin.call('PUT', '/api/planner/tasks/gate', { color: '#000000' })).status).toBe(400);
    expect((await admin.call('PUT', '/api/planner/tasks/gate', { id: 'other' })).status).toBe(400);
    const sent = await taskById('gate');
    expect(sent).not.toHaveProperty('category');
    expect(sent.color).toBe('#f97316');
  });

  it('keeps a task’s name to 191 characters — a longer one is refused with a reason, not a server error', async () => {
    expect((await admin.call('POST', '/api/planner/tasks', { name: 'x'.repeat(192), categoryId: CATEGORY.duty })).status).toBe(400);
    expect((await admin.call('POST', '/api/planner/tasks', { name: 'x'.repeat(191), categoryId: CATEGORY.duty })).status).toBe(201);
  });
});
