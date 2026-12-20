import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { TEST_DATABASE_URL, assertTestDatabase } from './testDb.js';

// The Leaderboard moved from career steps to a tick on each staff record at start-up (ADR 0042; points-rewards.md
// BR-PTS-127, 128; AC-PTS-142), on the real server start-up: `src/server.ts` is run as the app runs it, against a scratch
// database shaped like the release before — no `Teacher.onLeaderboard` column.
//   • first start — the column is added; everyone the old rule put on the board (the first three career steps of a
//     department that isn't Management; leavers and removed records too) is ticked on, everyone else off; the column
//     becomes NOT NULL DEFAULT 1; one log line says how many;
//   • a later start — nothing moves, nothing is logged; HR's ticks made since are kept; a new record starts on;
//   • a failed carry-over ticks nobody, warns, and the server still starts; the next start tries again.
// Its own database (`…_startup_lbf_test`), so the shared test database is never touched; dropped at the end.
//
// Academic: A1–A4 (career path), STAFF (outside it). Management: M1. NODEPT: a career position in no department.
//   a1 (A1), c (A2), kai (A1, left in January), rex (A1, record removed), nd (NODEPT) → on
//   d (STAFF), e (M1), f (A4), g (no position), gus (a deleted position) → off

const base = new URL(TEST_DATABASE_URL);
const DB = `${base.pathname.slice(1).replace(/_test$/, '')}_startup_lbf_test`;
assertTestDatabase(DB);
const scratch = new URL(TEST_DATABASE_URL);
scratch.pathname = `/${DB}`;
const ROOT = resolve(process.cwd());
const NOW = new Date('2026-12-18T00:00:00Z');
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
/** Who is ticked on, A–Z by id. */
const ticked = async () => (await rows<{ id: string }>('SELECT `id` FROM `Teacher` WHERE `onLeaderboard` = 1 ORDER BY `id`')).map(r => r.id);
/** Who is still waiting to be carried over (NULL), A–Z by id. */
const notCarried = async () => (await rows<{ id: string }>('SELECT `id` FROM `Teacher` WHERE `onLeaderboard` IS NULL ORDER BY `id`')).map(r => r.id);
/** The column as the database describes it: whether it takes NULL, and its default. */
const column = async () => (await rows<{ nullable: string; dflt: string | null }>(
  'SELECT `IS_NULLABLE` AS nullable, `COLUMN_DEFAULT` AS dflt FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?',
  [DB, 'Teacher', 'onLeaderboard'],
))[0];
const MOVED_LOG = /\[migrate\] Leaderboard moved to a per-person setting: (\d+) on, (\d+) off/g;
const movedCounts = (log: string) => [...log.matchAll(MOVED_LOG)].map(m => [Number(m[1]), Number(m[2])]);
const WARNING = '[migrate] The Leaderboard couldn’t be moved to a per-person setting — trying again on the next start';
const ON_BY_OLD_RULE = ['a1', 'c', 'kai', 'nd', 'rex'];
const addStaff = (id: string, positionId: string | null, isActive = 1, resignedAt: Date | null = null) => conn.query(
  'INSERT INTO `Teacher` (`id`, `name`, `color`, `positionId`, `isActive`, `resignedAt`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  [id, id.toUpperCase(), '#7c3aed', positionId, isActive, resignedAt, NOW, NOW],
);

beforeAll(async () => {
  const server = new URL(TEST_DATABASE_URL);
  server.pathname = '/';
  conn = await mysql.createConnection({ uri: server.toString(), multipleStatements: true });
  await conn.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn.query(`CREATE DATABASE \`${DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${DB}\``);
  await conn.query(readFileSync(resolve(ROOT, 'src/tests/integration/schema.sql'), 'utf8'));
  // Shaped like the release before ADR 0042: no per-person column — the board went by career steps.
  await conn.query('ALTER TABLE `Teacher` DROP COLUMN `onLeaderboard`');
  await conn.query(
    'INSERT INTO `Department` (`departmentId`, `name`, `isManagement`, `createdAt`, `updatedAt`) VALUES (?, ?, 0, ?, ?), (?, ?, 1, ?, ?)',
    ['ACADEMIC', 'Academic', NOW, NOW, 'MGMT', 'Management', NOW, NOW],
  );
  const positions: [string, string | null, number, number][] = [
    ['A1', 'ACADEMIC', 1, 1], ['A2', 'ACADEMIC', 2, 1], ['A3', 'ACADEMIC', 3, 1], ['A4', 'ACADEMIC', 4, 1],
    ['STAFF', 'ACADEMIC', 0.5, 0], ['M1', 'MGMT', 10, 1], ['NODEPT', null, 1, 1],
  ];
  for (const [positionId, departmentId, titleWeight, inCareerProgression] of positions) {
    await conn.query(
      'INSERT INTO `Position` (`positionId`, `name`, `departmentId`, `titleWeight`, `inCareerProgression`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [positionId, positionId, departmentId, titleWeight, inCareerProgression, NOW, NOW],
    );
  }
  await addStaff('a1', 'A1');
  await addStaff('c', 'A2');
  await addStaff('kai', 'A1', 1, new Date('2026-01-15T02:00:00Z'));
  await addStaff('rex', 'A1', 0);
  await addStaff('nd', 'NODEPT');
  await addStaff('d', 'STAFF');
  await addStaff('e', 'M1');
  await addStaff('f', 'A4');
  await addStaff('g', null);
  await addStaff('gus', 'P-GONE');
}, 120_000);

afterAll(async () => {
  await conn?.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn?.end();
});

describe('Start-up — the Leaderboard moves from career steps to a tick on each staff record, once', () => {
  it('on the first start, ticks on exactly the staff the old rule put on the board — leavers and removed records too — and everyone else off (AC-PTS-142)', async () => {
    const log = await startServer();
    expect(await ticked()).toEqual(ON_BY_OLD_RULE);
    expect(await notCarried()).toEqual([]);
    expect(movedCounts(log)).toEqual([[5, 5]]);
    expect(log).toContain('[migrate] Leaderboard moved to a per-person setting: 5 on, 5 off');
  }, 180_000);

  it('then makes the tick required, with new staff on by default — that is what marks the move done', async () => {
    expect(await column()).toEqual({ nullable: 'NO', dflt: '1' });
    await addStaff('new', 'M1');
    expect(await ticked()).toContain('new');
    await conn.query('DELETE FROM `Teacher` WHERE `id` = ?', ['new']);
  });

  it('on a later start moves nothing and logs nothing — HR’s ticks made since are kept (BR-PTS-127)', async () => {
    // HR takes C off the board and puts F (fourth step) and E (Management) on.
    await conn.query('UPDATE `Teacher` SET `onLeaderboard` = 0 WHERE `id` = ?', ['c']);
    await conn.query('UPDATE `Teacher` SET `onLeaderboard` = 1 WHERE `id` IN (?, ?)', ['e', 'f']);
    const log = await startServer();
    expect(movedCounts(log)).toEqual([]);
    expect(log).not.toContain(WARNING);
    expect(await ticked()).toEqual(['a1', 'e', 'f', 'kai', 'nd', 'rex']);
  }, 180_000);

  it('when the carry-over fails, ticks nobody, warns — and the server still starts; the next start carries it over', async () => {
    // Back to a column added but not yet carried over, and a database that refuses any tick.
    await conn.query('ALTER TABLE `Teacher` MODIFY `onLeaderboard` TINYINT(1) NULL');
    await conn.query('UPDATE `Teacher` SET `onLeaderboard` = NULL');
    await conn.query('ALTER TABLE `Teacher` ADD CONSTRAINT `test_lbf_refuse` CHECK (`onLeaderboard` IS NULL)');
    try {
      const log = await startServer();
      expect(log).toContain('Server running');
      expect(log).toContain(WARNING);
      expect(movedCounts(log)).toEqual([]);
      expect(await notCarried()).toEqual(['a1', 'c', 'd', 'e', 'f', 'g', 'gus', 'kai', 'nd', 'rex']);
      expect((await column()).nullable).toBe('YES');
    } finally {
      await conn.query('ALTER TABLE `Teacher` DROP CHECK `test_lbf_refuse`');
    }
    // The next start tries again, and carries it over by the old rule.
    const retry = await startServer();
    expect(movedCounts(retry)).toEqual([[5, 5]]);
    expect(await ticked()).toEqual(ON_BY_OLD_RULE);
    expect(await column()).toEqual({ nullable: 'NO', dflt: '1' });
  }, 360_000);

  it('carries over only the records not yet ticked — one HR ticked during a half-finished move keeps HR’s answer', async () => {
    await conn.query('ALTER TABLE `Teacher` MODIFY `onLeaderboard` TINYINT(1) NULL');
    await conn.query('UPDATE `Teacher` SET `onLeaderboard` = NULL');
    // F (fourth step, off by the old rule) was already ticked on; C (on by the old rule) already ticked off.
    await conn.query('UPDATE `Teacher` SET `onLeaderboard` = 1 WHERE `id` = ?', ['f']);
    await conn.query('UPDATE `Teacher` SET `onLeaderboard` = 0 WHERE `id` = ?', ['c']);
    const log = await startServer();
    // Eight carried over: a1, kai, nd and rex on; d, e, g and gus off.
    expect(movedCounts(log)).toEqual([[4, 4]]);
    expect(await ticked()).toEqual(['a1', 'f', 'kai', 'nd', 'rex']);
  }, 180_000);
});
