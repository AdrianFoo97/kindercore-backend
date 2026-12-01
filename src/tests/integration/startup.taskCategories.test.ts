import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { TEST_DATABASE_URL, assertTestDatabase } from './testDb.js';

// The move to task categories when this release first starts (task-categories.md BR-TCAT-15, ADR 0017), on the
// real server start-up: `src/server.ts` is run as the app runs it, against a scratch database shaped like the
// release before (tasks with a fixed category code and a colour of their own, no category list).
//   • first start — the list is made with today's five, every task lands in the category its code named, and a task
//     whose own colour differed is named in the log;
//   • a later start — nothing is created again (a category the planner deleted doesn't come back), and a task whose
//     category is unknown is given the first one in the list.
// Its own database (`…_startup_test`), so the shared test database is never touched; dropped at the end.

const base = new URL(TEST_DATABASE_URL);
const DB = `${base.pathname.slice(1).replace(/_test$/, '')}_startup_test`;
assertTestDatabase(DB);
const scratch = new URL(TEST_DATABASE_URL);
scratch.pathname = `/${DB}`;
const ROOT = resolve(process.cwd());
let conn: mysql.Connection;

/** Starts the real server against the scratch database until it's listening; returns what it logged. */
function startServer(): Promise<string> {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
      cwd: ROOT, env: { ...process.env, DATABASE_URL: scratch.toString(), PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let log = '';
    const finish = (error?: Error) => { clearTimeout(timer); child.kill(); if (error) fail(error); else done(log); };
    const timer = setTimeout(() => finish(new Error(`The server didn't start in time:\n${log}`)), 150_000);
    const read = (chunk: Buffer) => {
      log += chunk.toString();
      if (log.includes('Server running')) finish();
      else if (log.includes('Failed to run migrations')) finish(new Error(`Migrations failed:\n${log}`));
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.on('exit', code => { if (!log.includes('Server running')) finish(new Error(`The server stopped (${code}):\n${log}`)); });
  });
}

const rows = async <T>(sql: string, args: unknown[] = []) => (await conn.query(sql, args))[0] as T[];
const categories = () => rows<{ id: string; name: string; color: string; newTasksUseWorkTime: number; sortOrder: number }>('SELECT * FROM `PlannerTaskCategory` ORDER BY `sortOrder`, `createdAt`');
const taskCategory = () => rows<{ name: string; category: string | null }>('SELECT t.`name`, c.`name` AS category FROM `PlannerTask` t LEFT JOIN `PlannerTaskCategory` c ON c.`id` = t.`categoryId` ORDER BY t.`name`');

beforeAll(async () => {
  const server = new URL(TEST_DATABASE_URL);
  server.pathname = '/';
  conn = await mysql.createConnection({ uri: server.toString(), multipleStatements: true });
  await conn.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn.query(`CREATE DATABASE \`${DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${DB}\``);
  await conn.query(readFileSync(resolve(ROOT, 'src/tests/integration/schema.sql'), 'utf8'));
  // Back to the release before: no category list; each task has a fixed code and its own colour.
  await conn.query('DROP TABLE `PlannerTaskCategory`');
  await conn.query("ALTER TABLE `PlannerTask` DROP INDEX `PlannerTask_categoryId_idx`, DROP COLUMN `categoryId`, MODIFY `category` ENUM('TEACHING','ADMIN','DUTY','BREAK','OTHER') NOT NULL, MODIFY `color` VARCHAR(7) NOT NULL");
  const now = new Date('2026-01-01T00:00:00Z');
  await conn.query('INSERT INTO `PlannerTask` (`id`, `name`, `category`, `color`, `createdAt`) VALUES ?', [[
    ['lunch', 'Lunch Break', 'BREAK', '#22c55e', now],
    ['gate', 'Gate duty', 'DUTY', '#f97316', now],
    ['daycare', 'Day Care', 'DUTY', '#a855f7', now], // its own purple, set in the old Settings → Tasks
    ['meeting', 'Staff meeting', 'ADMIN', '#3b82f6', now],
    ['phonics', 'Phonics prep', 'TEACHING', '#ef4444', now],
    ['misc', 'Tidy up', 'OTHER', '#6b7280', now],
  ]]);
}, 120_000);

afterAll(async () => {
  await conn?.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn?.end();
});

describe('Start-up — moving tasks into the task category list', () => {
  let firstLog = '';

  it('on the first start, makes Teaching, Admin, Duty, Break and Other (Break’s new tasks not counting as working time) and puts every task in the category its old code named', async () => {
    firstLog = await startServer();
    expect((await categories()).map(c => [c.name, c.color, !!c.newTasksUseWorkTime, c.sortOrder])).toEqual([
      ['Teaching', '#ef4444', true, 0], ['Admin', '#3b82f6', true, 1], ['Duty', '#f97316', true, 2], ['Break', '#22c55e', false, 3], ['Other', '#6b7280', true, 4],
    ]);
    expect(await taskCategory()).toEqual([
      { name: 'Day Care', category: 'Duty' }, { name: 'Gate duty', category: 'Duty' }, { name: 'Lunch Break', category: 'Break' },
      { name: 'Phonics prep', category: 'Teaching' }, { name: 'Staff meeting', category: 'Admin' }, { name: 'Tidy up', category: 'Other' },
    ]);
    expect(firstLog).toContain('[migrate] Task categories created: Teaching, Admin, Duty, Break, Other');
  }, 180_000);

  it('names, in the start-up log, only the tasks whose own colour differed from their category’s — they now show the category’s', async () => {
    expect(firstLog).toContain('[migrate] Task "Day Care" now shows its category\'s colour (Duty #f97316, was #a855f7)');
    expect(firstLog.match(/now shows its category's colour/g)).toHaveLength(1);
  });

  it('afterwards every task must have a category, and the old code and colour columns are optional (never written)', async () => {
    const cols = await rows<{ name: string; nullable: string; type: string }>(
      'SELECT `COLUMN_NAME` AS name, `IS_NULLABLE` AS nullable, `DATA_TYPE` AS type FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND `COLUMN_NAME` IN (?) ORDER BY `COLUMN_NAME`',
      [DB, 'PlannerTask', ['categoryId', 'category', 'color']],
    );
    expect(cols.map(c => [c.name, c.nullable, c.type])).toEqual([['category', 'YES', 'varchar'], ['categoryId', 'NO', 'varchar'], ['color', 'YES', 'varchar']]);
  });

  it('on a later start creates nothing again — a deleted “Other” doesn’t come back — and gives a task with an unknown category the first one in the list', async () => {
    const list = await categories();
    const id = (name: string) => list.find(c => c.name === name)!.id;
    // The planner deletes Other (its task moved to Teaching) and moves Break to the top; a task points at a category that's gone.
    await conn.query('UPDATE `PlannerTask` SET `categoryId` = ? WHERE `id` = ?', [id('Teaching'), 'misc']);
    await conn.query('DELETE FROM `PlannerTaskCategory` WHERE `id` = ?', [id('Other')]);
    await conn.query('UPDATE `PlannerTaskCategory` SET `sortOrder` = CASE `name` WHEN \'Break\' THEN 0 WHEN \'Teaching\' THEN 1 WHEN \'Admin\' THEN 2 ELSE 3 END');
    await conn.query('UPDATE `PlannerTask` SET `categoryId` = ? WHERE `id` = ?', ['cat-gone', 'meeting']);

    const log = await startServer();
    expect((await categories()).map(c => c.name)).toEqual(['Break', 'Teaching', 'Admin', 'Duty']);
    expect(await taskCategory()).toEqual([
      { name: 'Day Care', category: 'Duty' }, { name: 'Gate duty', category: 'Duty' }, { name: 'Lunch Break', category: 'Break' },
      { name: 'Phonics prep', category: 'Teaching' }, { name: 'Staff meeting', category: 'Break' }, { name: 'Tidy up', category: 'Teaching' },
    ]);
    expect(log).not.toContain('Task categories created');
    expect(log).toContain('[migrate] 1 task(s) had no category — given the first one');
  }, 180_000);
});
