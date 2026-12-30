import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { TEST_DATABASE_URL, assertTestDatabase } from './testDb.js';

// The old notice category list at start-up, now that notice kinds are fixed in code (ADR 0075, which retires the list of
// staff-noticeboard.md BR-NB-53 / AC-NB-42), on the real server start-up: `src/server.ts` is run as the app runs it,
// against a scratch database shaped like the release before (1.268: a category list in use, every notice in one, and a
// notice's category required).
//   • first start — a notice's category becomes optional (NULL-able), and nothing else is touched: the list, its rows and
//     every notice's category stay as they were (left unused for one release, then dropped — so a rollback costs nothing);
//   • a later start — nothing is made or repaired again: no list re-made, no default given, no built-in put back;
//   • a database without the list — the empty table is made again, so a fresh database still matches the release before.
// Its own database (`…_startup_notices_test`), so the shared test database is never touched; dropped at the end.

const base = new URL(TEST_DATABASE_URL);
const DB = `${base.pathname.slice(1).replace(/_test$/, '')}_startup_notices_test`;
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
type Category = { id: string; name: string; icon: string; color: string; builtIn: string | null; newNoticesAskConfirm: number; newNoticesNoEnd: number; sortOrder: number };
const categories = () => rows<Category>('SELECT * FROM `StaffNoticeCategory` ORDER BY `sortOrder`, `createdAt`');
const noticeCategory = () => rows<{ id: string; category: string | null }>('SELECT n.`id`, c.`name` AS category FROM `StaffNotice` n LEFT JOIN `StaffNoticeCategory` c ON c.`id` = n.`categoryId` ORDER BY n.`id`');
const categoryIdColumn = async () => (await rows<{ nullable: string }>(
  'SELECT `IS_NULLABLE` AS nullable FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = \'StaffNotice\' AND COLUMN_NAME = \'categoryId\'', [DB],
))[0]?.nullable;

beforeAll(async () => {
  const server = new URL(TEST_DATABASE_URL);
  server.pathname = '/';
  conn = await mysql.createConnection({ uri: server.toString(), multipleStatements: true });
  await conn.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn.query(`CREATE DATABASE \`${DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${DB}\``);
  await conn.query(readFileSync(resolve(ROOT, 'src/tests/integration/schema.sql'), 'utf8'));
  // The release before (1.268): the list in use, every notice in a category, and the category required.
  const now = new Date('2026-11-30T00:00:00Z');
  await conn.query('INSERT INTO `StaffNoticeCategory` (`id`, `name`, `icon`, `color`, `builtIn`, `newNoticesAskConfirm`, `newNoticesNoEnd`, `sortOrder`, `createdAt`, `updatedAt`) VALUES ?', [[
    ['ncat-general', 'General', 'faBullhorn', '#14b8a6', 'DEFAULT', 0, 0, 0, now, now],
    ['ncat-policy', 'Policy & procedure', 'faFileLines', '#3b82f6', null, 1, 1, 1, now, now],
    ['ncat-events', 'Events', 'faStar', '#ec4899', 'EVENTS', 0, 0, 2, now, now],
    ['ncat-news', 'New students', 'faChildren', '#84cc16', 'SCHOOL_NEWS', 0, 0, 3, now, now],
  ]]);
  await conn.query('INSERT INTO `StaffNotice` (`id`, `status`, `title`, `body`, `categoryId`, `createdByUserId`, `createdAt`, `updatedAt`) VALUES ?', [[
    ['n-draft', 'DRAFT', 'Concert costumes', 'Draft.', 'ncat-events', 'u-pat', now, now],
    ['n-posted', 'POSTED', 'Fire drill', 'Friday 10am.', 'ncat-policy', 'u-pat', now, now],
    ['n-withdrawn', 'WITHDRAWN', 'Old rota', 'Gone.', 'ncat-general', 'u-pat', now, now],
  ]]);
  await conn.query('ALTER TABLE `StaffNotice` MODIFY `categoryId` VARCHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci NOT NULL');
}, 120_000);

afterAll(async () => {
  await conn?.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn?.end();
});

/** Everything about the old list and the notices' categories, to compare before and after a start. */
const snapshot = async () => ({ list: await categories(), notices: await noticeCategory() });
/** What the release before's start-up wrote about the list; this release's start-up writes none of it. */
const OLD_LIST_LINES = ['Notice categories created', 'had no usable category', 'was missing', 'school events'];

describe('Start-up — the old notice category list, left unused (ADR 0075)', () => {
  it('on the first start, lets a notice have no category — and leaves the old list and every notice’s category exactly as they were', async () => {
    expect(await categoryIdColumn()).toBe('NO'); // the release before: required
    const before = await snapshot();
    const log = await startServer();
    expect(await categoryIdColumn()).toBe('YES');
    expect(await snapshot()).toEqual(before);
    expect(before.notices).toEqual([
      { id: 'n-draft', category: 'Events' }, { id: 'n-posted', category: 'Policy & procedure' }, { id: 'n-withdrawn', category: 'General' },
    ]);
    for (const line of OLD_LIST_LINES) expect(log).not.toContain(line);
  }, 180_000);

  it('on a later start makes and repairs nothing — the list stays empty once emptied, and a notice with no category keeps none', async () => {
    await conn.query('UPDATE `StaffNotice` SET `categoryId` = NULL WHERE `id` = ?', ['n-posted']);
    await conn.query('UPDATE `StaffNotice` SET `categoryId` = ? WHERE `id` = ?', ['ncat-gone', 'n-withdrawn']);
    await conn.query('DELETE FROM `StaffNoticeCategory`');
    const log = await startServer();
    expect(await categories()).toEqual([]);
    expect(await rows<{ id: string; categoryId: string | null }>('SELECT `id`, `categoryId` FROM `StaffNotice` ORDER BY `id`')).toEqual([
      { id: 'n-draft', categoryId: 'ncat-events' }, { id: 'n-posted', categoryId: null }, { id: 'n-withdrawn', categoryId: 'ncat-gone' },
    ]);
    expect(await categoryIdColumn()).toBe('YES');
    for (const line of OLD_LIST_LINES) expect(log).not.toContain(line);
  }, 180_000);

  it('on a database without the old list, makes the table again, empty — so a fresh database still matches the release before', async () => {
    await conn.query('DROP TABLE `StaffNoticeCategory`');
    await startServer();
    expect(await rows('SHOW TABLES LIKE \'StaffNoticeCategory\'')).toHaveLength(1);
    expect(await categories()).toEqual([]);
  }, 180_000);
});
