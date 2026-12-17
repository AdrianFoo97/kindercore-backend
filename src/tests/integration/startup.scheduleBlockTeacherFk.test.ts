import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { TEST_DATABASE_URL, assertTestDatabase } from './testDb.js';

// The drop of the legacy ScheduleBlock → Teacher foreign key at start-up (FB-106 task 0), on the real server start-up:
// `src/server.ts` is run as the app runs it, against a scratch database shaped like production — built long ago from
// database/setup_full.sql, which added `ScheduleBlock_teacherId_fkey` (teacherId → Teacher.id). A block's teacherId may
// be a placeholder teacher's id (PlaceholderTeacher), so that key rejected every placeholder block: Auto-plan's 500.
//   • first start — the key is dropped and logged; the subject, task and classroom keys and the teacherId index stay;
//   • a placeholder's block, refused before, then saves;
//   • a later start — nothing to drop, nothing logged; a key on the same column under another name is dropped too.
// Its own database (`…_startup_fk_test`), so the shared test database is never touched; dropped at the end.

const base = new URL(TEST_DATABASE_URL);
const DB = `${base.pathname.slice(1).replace(/_test$/, '')}_startup_fk_test`;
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
/** Every foreign key on ScheduleBlock, as "column → table" by name. */
const blockKeys = async () => Object.fromEntries((await rows<{ name: string; col: string; ref: string }>(
  'SELECT `CONSTRAINT_NAME` AS name, `COLUMN_NAME` AS col, `REFERENCED_TABLE_NAME` AS ref FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND REFERENCED_TABLE_NAME IS NOT NULL',
  [DB, 'ScheduleBlock'],
)).map(k => [k.name, `${k.col} → ${k.ref}`]));
const indexNames = async () => (await rows<{ name: string }>(
  'SELECT DISTINCT `INDEX_NAME` AS name FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?',
  [DB, 'ScheduleBlock'],
)).map(i => i.name);
/** Saves a block on the placeholder teacher, as Auto-plan does for a placeholder. */
const savePlaceholderBlock = (id: string) => conn.query(
  'INSERT INTO `ScheduleBlock` (`id`, `weekDate`, `dayOfWeek`, `startMinute`, `durationMinutes`, `teacherId`, `updatedAt`) VALUES (?, ?, 1, 540, 30, ?, ?)',
  [id, new Date('2027-01-04T00:00:00Z'), 'ph-new-hire', new Date('2026-12-17T00:00:00Z')],
);
const DROP_LOG = /\[migrate\] Dropped ScheduleBlock foreign key/g;

beforeAll(async () => {
  const server = new URL(TEST_DATABASE_URL);
  server.pathname = '/';
  conn = await mysql.createConnection({ uri: server.toString(), multipleStatements: true });
  await conn.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn.query(`CREATE DATABASE \`${DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${DB}\``);
  await conn.query(readFileSync(resolve(ROOT, 'src/tests/integration/schema.sql'), 'utf8'));
  // Shaped like production: the key exactly as database/setup_full.sql added it before FB-106.
  await conn.query('ALTER TABLE `ScheduleBlock` ADD CONSTRAINT `ScheduleBlock_teacherId_fkey` FOREIGN KEY (`teacherId`) REFERENCES `Teacher`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE');
  await conn.query(
    'INSERT INTO `PlaceholderTeacher` (`id`, `name`, `color`, `workStartMinute`, `workEndMinute`, `createdAt`) VALUES (?, ?, ?, 480, 1080, ?)',
    ['ph-new-hire', 'New hire', '#94a3b8', new Date('2026-12-01T00:00:00Z')],
  );
}, 120_000);

afterAll(async () => {
  await conn?.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn?.end();
});

describe('Start-up — the planner can save blocks on placeholder teachers again', () => {
  let firstLog = '';

  it('before the fix runs, a database with the old Teacher key refuses a block on a placeholder teacher — the Auto-plan 500 seen on production', async () => {
    expect((await blockKeys())['ScheduleBlock_teacherId_fkey']).toBe('teacherId → Teacher');
    await expect(savePlaceholderBlock('blk-before')).rejects.toMatchObject({ code: 'ER_NO_REFERENCED_ROW_2' });
  });

  it('on the first start, removes the old Teacher key from the timetable blocks and says so in the log', async () => {
    firstLog = await startServer();
    expect(await blockKeys()).not.toHaveProperty('ScheduleBlock_teacherId_fkey');
    expect(firstLog).toContain('[migrate] Dropped ScheduleBlock foreign key ScheduleBlock_teacherId_fkey (placeholder teachers own blocks too)');
    expect(firstLog.match(DROP_LOG)).toHaveLength(1);
  }, 180_000);

  it('keeps the subject, task and class keys and the teacher lookup index — only the teacher key goes', async () => {
    expect(await blockKeys()).toEqual({
      ScheduleBlock_subjectId_fkey: 'subjectId → Subject',
      ScheduleBlock_taskId_fkey: 'taskId → PlannerTask',
      ScheduleBlock_classroomId_fkey: 'classroomId → Classroom',
    });
    expect(await indexNames()).toContain('ScheduleBlock_teacherId_idx');
  });

  it('after the first start, a block on a placeholder teacher saves', async () => {
    await savePlaceholderBlock('blk-after');
    expect(await rows<{ teacherId: string }>('SELECT `teacherId` FROM `ScheduleBlock` WHERE `id` = ?', ['blk-after'])).toEqual([{ teacherId: 'ph-new-hire' }]);
  });

  it('on a later start there is nothing left to remove, so the log says nothing about it and the server still starts', async () => {
    const log = await startServer();
    expect(log).not.toMatch(DROP_LOG);
    expect(log).not.toContain('ScheduleBlock teacher foreign key drop skipped');
    expect(Object.keys(await blockKeys())).toHaveLength(3);
  }, 180_000);

  it('also removes a teacher key saved under a different name — it is found by the column, not the name', async () => {
    await conn.query('DELETE FROM `ScheduleBlock`');
    await conn.query('ALTER TABLE `ScheduleBlock` ADD CONSTRAINT `fk_block_teacher_legacy` FOREIGN KEY (`teacherId`) REFERENCES `Teacher`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE');
    const log = await startServer();
    expect(log).toContain('[migrate] Dropped ScheduleBlock foreign key fk_block_teacher_legacy (placeholder teachers own blocks too)');
    expect(log.match(DROP_LOG)).toHaveLength(1);
    expect(await blockKeys()).not.toHaveProperty('fk_block_teacher_legacy');
    expect(Object.keys(await blockKeys())).toHaveLength(3);
    await savePlaceholderBlock('blk-renamed');
  }, 180_000);
});
