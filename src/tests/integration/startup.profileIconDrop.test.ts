import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { TEST_DATABASE_URL, assertTestDatabase } from './testDb.js';

// No personal Home icon (ADR 0087; staff-records.md BR-STAFF-73): the favourite icons staff picked are deleted with the
// feature — `User.profileIcon` is dropped on the real server start-up, `src/server.ts` run as the app runs it, against a
// scratch database shaped like the release before (the column there, one account with a pick in it).
//   • first start — the column is gone, the accounts are otherwise as they were, and the start is clean;
//   • a later start — the column is already gone: the server still starts, says nothing about it, and never adds it back.
// Its own database (`…_startup_icon_test`), so the shared test database is never touched; dropped at the end.

const base = new URL(TEST_DATABASE_URL);
const DB = `${base.pathname.slice(1).replace(/_test$/, '')}_startup_icon_test`;
assertTestDatabase(DB);
const scratch = new URL(TEST_DATABASE_URL);
scratch.pathname = `/${DB}`;
const ROOT = resolve(process.cwd());
const STARTS = 180_000;
const NOW = new Date('2026-12-20T00:00:00Z');
let conn: mysql.Connection;

/** Starts the real server against the scratch database until it's listening; returns what it logged. */
function startServer(): Promise<string> {
  return new Promise<string>((done, fail) => {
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
const hasIconColumn = async () => (await rows<{ n: number }>(
  'SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?', [DB, 'User', 'profileIcon']))[0].n > 0;
const accounts = async () => rows<{ id: string; email: string; name: string; displayName: string | null; activated: number }>(
  'SELECT `id`, `email`, `name`, `displayName`, `activated` FROM `User` ORDER BY `id`');

const ACCOUNTS = [
  { id: 'u-cat', email: 'cat@kindertech.test', name: 'Cathy Cat', displayName: 'Cathy', activated: 1 },
  { id: 'u-none', email: 'none@kindertech.test', name: 'Nora None', displayName: null, activated: 1 },
];

beforeAll(async () => {
  const server = new URL(TEST_DATABASE_URL);
  server.pathname = '/';
  conn = await mysql.createConnection({ uri: server.toString(), multipleStatements: true });
  await conn.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn.query(`CREATE DATABASE \`${DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${DB}\``);
  await conn.query(readFileSync(resolve(ROOT, 'src/tests/integration/schema.sql'), 'utf8'));
  // Back to the release before (1.269.x, ADR 0078): the column there, whatever the dumped schema holds.
  if (!(await hasIconColumn())) await conn.query('ALTER TABLE `User` ADD COLUMN `profileIcon` VARCHAR(40) NULL AFTER `displayName`');
  for (const a of ACCOUNTS) {
    await conn.query('INSERT INTO `User` (`id`, `email`, `name`, `passwordHash`, `role`, `activated`, `displayName`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [a.id, a.email, a.name, 'not-a-real-hash', 'USER', a.activated, a.displayName, NOW, NOW]);
  }
  await conn.query('UPDATE `User` SET `profileIcon` = ? WHERE `id` = ?', ['cat', 'u-cat']);
}, 120_000);

afterAll(async () => {
  await conn?.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn?.end();
});

describe('Start-up — the favourite Home icon dropped with the feature (ADR 0087)', () => {
  it('deletes every favourite icon staff picked — the column is gone after the first start — and leaves the accounts otherwise as they were (BR-STAFF-73)', async () => {
    expect(await hasIconColumn()).toBe(true);
    const log = await startServer();
    expect(await hasIconColumn()).toBe(false);
    expect(await accounts()).toEqual(ACCOUNTS);
    expect(log).not.toMatch(/profileIcon drop skipped/);
  }, STARTS);

  it('starts cleanly again once the column is gone — saying nothing about it, and never adding it back', async () => {
    const log = await startServer();
    expect(await hasIconColumn()).toBe(false);
    expect(log).not.toMatch(/profileIcon/);
    expect(await accounts()).toEqual(ACCOUNTS);
  }, STARTS);
});
