import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { TEST_DATABASE_URL, assertTestDatabase } from './testDb.js';

// The lunch break's start-up step (FB-126; ADR 0053; operations-planner.md BR-PLAN-106; AC-PLAN-131, 138), on the real
// server start-up: `src/server.ts` is run as the app runs it, against a scratch database shaped like the release before —
// no `PlannerTask.isLunch`, `Teacher.lunchParts` or `PlaceholderTeacher.lunchParts`.
//   • first start — the one task that looks like lunch (doesn't use working time, every teacher needs it) is marked; each
//     teacher and placeholder keeps today's split when the task's times a day × its length is their lunch length;
//     everyone keeps their own length; both columns then become NOT NULL DEFAULT 1 (which marks it done);
//   • a later start — nothing is redone and a planner's later choice is kept;
//   • zero or two lookalikes — nothing is marked and everyone starts as one break.
// Its own database (`…_startup_lunch_test`), so the shared test database is never touched; dropped at the end.

const base = new URL(TEST_DATABASE_URL);
const DB = `${base.pathname.slice(1).replace(/_test$/, '')}_startup_lunch_test`;
assertTestDatabase(DB);
const scratch = new URL(TEST_DATABASE_URL);
scratch.pathname = `/${DB}`;
const ROOT = resolve(process.cwd());
const NOW = new Date('2026-12-22T00:00:00Z');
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
const splits = async (table: 'Teacher' | 'PlaceholderTeacher') =>
  Object.fromEntries((await rows<{ id: string; lunchParts: number; lunchBreakMinutes: number | null }>(`SELECT \`id\`, \`lunchParts\`, \`lunchBreakMinutes\` FROM \`${table}\``))
    .map(r => [r.id, [r.lunchParts, r.lunchBreakMinutes]]));
const marked = async () => (await rows<{ id: string }>('SELECT `id` FROM `PlannerTask` WHERE `isLunch` = 1 ORDER BY `id`')).map(r => r.id);
const nullable = async (table: string) => (await rows<{ n: string; d: string | null }>(
  'SELECT `IS_NULLABLE` AS n, `COLUMN_DEFAULT` AS d FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?', [table, 'lunchParts']))[0];

/** The release before: no lunch columns at all. */
async function asReleaseBefore() {
  for (const [table, col] of [['PlannerTask', 'isLunch'], ['Teacher', 'lunchParts'], ['PlaceholderTeacher', 'lunchParts']]) {
    await conn.query(`ALTER TABLE \`${table}\` DROP COLUMN \`${col}\``);
  }
}
const task = (id: string, name: string, usesWorkTime: number, requiredForAll: number, timesPerDay: number | null, defaultDuration: number) => conn.query(
  'INSERT INTO `PlannerTask` (`id`, `name`, `categoryId`, `defaultDuration`, `usesWorkTime`, `requiredForAll`, `timesPerDay`, `createdAt`) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  [id, name, 'cat-break', defaultDuration, usesWorkTime, requiredForAll, timesPerDay, NOW],
);

beforeAll(async () => {
  const server = new URL(TEST_DATABASE_URL);
  server.pathname = '/';
  conn = await mysql.createConnection({ uri: server.toString(), multipleStatements: true });
  await conn.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn.query(`CREATE DATABASE \`${DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${DB}\``);
  await conn.query(readFileSync(resolve(ROOT, 'src/tests/integration/schema.sql'), 'utf8'));
  await asReleaseBefore();
  // The school's default lunch is 60 min. The lunch task: 30 min, twice a day, every teacher, not working time.
  await conn.query('INSERT INTO `SystemSetting` (`id`, `key`, `value`, `updatedAt`) VALUES (?, ?, CAST(? AS JSON), ?)', ['set-lunch', 'planner_lunch_minutes', '60', NOW]);
  await task('k-lunch', 'Lunch', 0, 1, 2, 30);
  await task('k-gate', 'Gate duty', 1, 1, 1, 30);
  await task('k-tea', 'Tea break', 0, 0, 1, 15);
  // amy — the default (60); bob — 45 of his own; cat — 60 of her own; dan — 90 (2 × 30 isn't 90).
  for (const [id, minutes] of [['amy', null], ['bob', 45], ['cat', 60], ['dan', 90]] as const) {
    await conn.query('INSERT INTO `Teacher` (`id`, `name`, `color`, `lunchBreakMinutes`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?, ?)', [id, id, '#7c3aed', minutes, NOW, NOW]);
  }
  for (const [id, minutes] of [['ph-60', 60], ['ph-30', 30]] as const) {
    await conn.query(
      'INSERT INTO `PlaceholderTeacher` (`id`, `name`, `color`, `branchIds`, `workStartMinute`, `workEndMinute`, `workDays`, `lunchBreakMinutes`, `createdAt`) VALUES (?, ?, ?, CAST(? AS JSON), ?, ?, CAST(? AS JSON), ?, ?)',
      [id, id, '#64748b', '["branch-a"]', 480, 1020, '[0,1,2,3,4]', minutes, NOW],
    );
  }
}, 120_000);

afterAll(async () => {
  await conn?.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn?.end();
});

describe('Start-up — the lunch break, once (AC-PLAN-131, 138)', () => {
  it('marks the one task that looks like lunch, and starts each teacher and placeholder with today’s split where it matches their length, else one break', async () => {
    const log = await startServer();
    expect(await marked()).toEqual(['k-lunch']);
    // Everyone keeps their own length (AC-PLAN-131); 60 min (theirs or the default) starts as 2 × 30, 45 and 90 as one break.
    expect(await splits('Teacher')).toEqual({ amy: [2, null], bob: [1, 45], cat: [2, 60], dan: [1, 90] });
    expect(await splits('PlaceholderTeacher')).toEqual({ 'ph-60': [2, 60], 'ph-30': [1, 30] });
    expect(log).toContain('[migrate] Lunch task marked: Lunch');
    expect(log).toContain('[migrate] Lunch split carried over: 2 staff and 1 placeholders in parts, the rest one break');
  }, 180_000);

  it('leaves both split columns NOT NULL with a default of one break — which marks the step done', async () => {
    for (const table of ['Teacher', 'PlaceholderTeacher']) expect(await nullable(table), table).toEqual({ n: 'NO', d: '1' });
  });

  it('on a later start redoes nothing and keeps a planner’s later choice', async () => {
    await conn.query('UPDATE `Teacher` SET `lunchParts` = 3 WHERE `id` = ?', ['amy']);
    await conn.query('UPDATE `PlannerTask` SET `isLunch` = 0 WHERE `id` = ?', ['k-lunch']);
    await conn.query('UPDATE `PlannerTask` SET `isLunch` = 1 WHERE `id` = ?', ['k-tea']);
    const log = await startServer();
    expect(log).not.toContain('[migrate] Lunch');
    expect((await splits('Teacher')).amy).toEqual([3, null]);
    expect(await marked()).toEqual(['k-tea']);
  }, 180_000);

  it('marks nothing when two tasks look like lunch, and everyone starts as one break', async () => {
    await asReleaseBefore();
    await conn.query('UPDATE `PlannerTask` SET `requiredForAll` = 1 WHERE `id` = ?', ['k-tea']);
    const log = await startServer();
    expect(await marked()).toEqual([]);
    expect(Object.values(await splits('Teacher')).map(([parts]) => parts)).toEqual([1, 1, 1, 1]);
    expect(Object.values(await splits('PlaceholderTeacher')).map(([parts]) => parts)).toEqual([1, 1]);
    expect(log).toMatch(/\[migrate\] Lunch task: none marked \(2 candidates: (Lunch, Tea break|Tea break, Lunch)\) — mark one in Planner → Tasks/);
  }, 180_000);

  it('marks nothing when no task looks like lunch', async () => {
    await asReleaseBefore();
    await conn.query('UPDATE `PlannerTask` SET `requiredForAll` = 0');
    const log = await startServer();
    expect(await marked()).toEqual([]);
    expect(log).toContain('[migrate] Lunch task: none marked (0 candidates) — mark one in Planner → Tasks');
  }, 180_000);

  it('starts a 60-minute teacher as one break where the lunch task is 60 min once a day', async () => {
    await asReleaseBefore();
    await conn.query('UPDATE `PlannerTask` SET `requiredForAll` = 1, `timesPerDay` = 1, `defaultDuration` = 60 WHERE `id` = ?', ['k-lunch']);
    await startServer();
    expect(await marked()).toEqual(['k-lunch']);
    expect(await splits('Teacher')).toEqual({ amy: [1, null], bob: [1, 45], cat: [1, 60], dan: [1, 90] });
  }, 180_000);
});
