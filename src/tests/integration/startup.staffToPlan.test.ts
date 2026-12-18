import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { TEST_DATABASE_URL, assertTestDatabase } from './testDb.js';

// Staff to plan moved from positions to people at start-up (FB-106; ADR 0041; operations-planner.md BR-PLAN-67 (2),
// AC-PLAN-82), on the real server start-up: `src/server.ts` is run as the app runs it, against a scratch database shaped
// like the release before — no `Teacher.excludeFromPlanner` column, and the old `planner_staff_to_plan` setting with
// Cook and "No position" unticked.
//   • first start — the column is added; everyone the old ticks left out (leavers and removed records too) is switched
//     off, nobody else; the old row is deleted; one log line says how many;
//   • a later start — nothing to move, nothing logged; a planner's change made since is kept;
//   • an unreadable old row switches nobody off and is still cleared;
//   • a failed move changes nothing, keeps the row for the next start, warns, and the server still starts.
// Its own database (`…_startup_stp_test`), so the shared test database is never touched; dropped at the end.

const base = new URL(TEST_DATABASE_URL);
const DB = `${base.pathname.slice(1).replace(/_test$/, '')}_startup_stp_test`;
assertTestDatabase(DB);
const scratch = new URL(TEST_DATABASE_URL);
scratch.pathname = `/${DB}`;
const ROOT = resolve(process.cwd());
const KEY = 'planner_staff_to_plan';
const NOW = new Date('2026-12-17T00:00:00Z');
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
/** Who is switched off, A–Z by id. */
const switchedOff = async () => (await rows<{ id: string }>('SELECT `id` FROM `Teacher` WHERE `excludeFromPlanner` = 1 ORDER BY `id`')).map(r => r.id);
const oldRowCount = async () => (await rows<{ n: number }>('SELECT COUNT(*) AS n FROM `SystemSetting` WHERE `key` = ?', [KEY]))[0].n;
const putOldRow = (value: unknown) => conn.query(
  'INSERT INTO `SystemSetting` (`id`, `key`, `value`, `updatedAt`) VALUES (?, ?, CAST(? AS JSON), ?)',
  [`set-${Math.random().toString(36).slice(2)}`, KEY, JSON.stringify(value), NOW],
);
const MOVED_LOG = /\[migrate\] Staff to plan moved from positions to people: (\d+) staff not planned/g;
const movedCounts = (log: string) => [...log.matchAll(MOVED_LOG)].map(m => Number(m[1]));
const COOK_AND_NONE_OFF = { unplannedPositionIds: ['P-COOK'], noPositionPlanned: false, changedByName: 'Aisyah', changedAt: '2026-12-17T02:42:00.000Z' };

beforeAll(async () => {
  const server = new URL(TEST_DATABASE_URL);
  server.pathname = '/';
  conn = await mysql.createConnection({ uri: server.toString(), multipleStatements: true });
  await conn.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn.query(`CREATE DATABASE \`${DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${DB}\``);
  await conn.query(readFileSync(resolve(ROOT, 'src/tests/integration/schema.sql'), 'utf8'));
  // Shaped like the release before ADR 0041: no per-person column, the ticks kept by position.
  await conn.query('ALTER TABLE `Teacher` DROP COLUMN `excludeFromPlanner`');
  await conn.query(
    'INSERT INTO `Position` (`positionId`, `name`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?), (?, ?, ?, ?), (?, ?, ?, ?)',
    ['P-TCH', 'Teacher', NOW, NOW, 'P-COOK', 'Cook', NOW, NOW, 'P-ADMIN', 'Admin', NOW, NOW],
  );
  // amy — teacher; lim — admin (ticked); kim — cook; kai — a cook who left; rex — a cook whose record was removed;
  // noa — no position; gus — a position that was deleted (follows "No position").
  const staff: [string, string, string | null, number, Date | null][] = [
    ['amy', 'Amy', 'P-TCH', 1, null], ['lim', 'Lim', 'P-ADMIN', 1, null], ['kim', 'Kim', 'P-COOK', 1, null],
    ['kai', 'Kai', 'P-COOK', 1, new Date('2026-01-15T02:00:00Z')], ['rex', 'Rex', 'P-COOK', 0, null],
    ['noa', 'Noa', null, 1, null], ['gus', 'Gus', 'P-GONE', 1, null],
  ];
  for (const [id, name, positionId, isActive, resignedAt] of staff) {
    await conn.query(
      'INSERT INTO `Teacher` (`id`, `name`, `color`, `positionId`, `isActive`, `resignedAt`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [id, name, '#7c3aed', positionId, isActive, resignedAt, NOW, NOW],
    );
  }
  await putOldRow(COOK_AND_NONE_OFF);
}, 120_000);

afterAll(async () => {
  await conn?.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn?.end();
});

describe('Start-up — Staff to plan moves from positions to people, once', () => {
  it('on the first start, switches off exactly the staff the old position ticks left out — leavers and removed records too — and nobody else', async () => {
    const log = await startServer();
    expect(await switchedOff()).toEqual(['gus', 'kai', 'kim', 'noa', 'rex']);
    expect(movedCounts(log)).toEqual([5]);
    expect(log).toContain('[migrate] Staff to plan moved from positions to people: 5 staff not planned');
  }, 180_000);

  it('deletes the old position setting once it has moved — its absence marks the move done', async () => {
    expect(await oldRowCount()).toBe(0);
  });

  it('on a later start moves nothing and logs nothing — and a planner’s change made since is kept', async () => {
    // A planner ticks Kim back on in the Planner.
    await conn.query('UPDATE `Teacher` SET `excludeFromPlanner` = 0 WHERE `id` = ?', ['kim']);
    const log = await startServer();
    expect(movedCounts(log)).toEqual([]);
    expect(log).not.toContain('Staff to plan couldn’t be moved');
    expect(await switchedOff()).toEqual(['gus', 'kai', 'noa', 'rex']);
  }, 180_000);

  it('clears an old setting it can’t read without switching anyone off — nobody disappears from the Planner by accident', async () => {
    await conn.query('UPDATE `Teacher` SET `excludeFromPlanner` = 0');
    await putOldRow({ unplannedPositionIds: 'P-COOK', noPositionPlanned: false });
    const log = await startServer();
    expect(movedCounts(log)).toEqual([0]);
    expect(await switchedOff()).toEqual([]);
    expect(await oldRowCount()).toBe(0);
  }, 180_000);

  it('only ever switches off, never on — someone a planner switched off stays off when a move runs', async () => {
    await conn.query('UPDATE `Teacher` SET `excludeFromPlanner` = 1 WHERE `id` = ?', ['amy']);
    await putOldRow({ unplannedPositionIds: ['P-COOK'], noPositionPlanned: true });
    const log = await startServer();
    expect(movedCounts(log)).toEqual([3]);
    expect(await switchedOff()).toEqual(['amy', 'kai', 'kim', 'rex']);
  }, 180_000);

  it('when the move fails, changes nobody, keeps the old setting for the next start, warns — and the server still starts', async () => {
    await conn.query('UPDATE `Teacher` SET `excludeFromPlanner` = 0');
    await putOldRow(COOK_AND_NONE_OFF);
    // Make the database refuse the switch-off, as a failure mid-move would.
    await conn.query('ALTER TABLE `Teacher` ADD CONSTRAINT `test_stp_refuse` CHECK (`excludeFromPlanner` = 0)');
    try {
      const log = await startServer();
      expect(log).toContain('Server running');
      expect(log).toContain('[migrate] Staff to plan couldn’t be moved to people — trying again on the next start');
      expect(movedCounts(log)).toEqual([]);
      expect(await switchedOff()).toEqual([]);
      expect(await oldRowCount()).toBe(1);
    } finally {
      await conn.query('ALTER TABLE `Teacher` DROP CHECK `test_stp_refuse`');
    }
    // The next start tries again, and moves it.
    const retry = await startServer();
    expect(movedCounts(retry)).toEqual([5]);
    expect(await switchedOff()).toEqual(['gus', 'kai', 'kim', 'noa', 'rex']);
    expect(await oldRowCount()).toBe(0);
  }, 360_000);
});
