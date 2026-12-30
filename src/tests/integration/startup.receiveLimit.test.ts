import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { TEST_DATABASE_URL, assertTestDatabase } from './testDb.js';

// What start-up adds for an earning rule's monthly limit per person received (ADR 0071; points-rewards.md BR-PTS-286;
// AC-PTS-325), on the real server start-up: `src/server.ts` is run as the app runs it, against a scratch database shaped
// like the release before — no `PointsEarningRule.receiveLimit` — with two rules and a grant already in it.
//   • first start — the column is added, taking NULL with no default, and every rule from before has no limit; nothing
//     else changes;
//   • a second start — nothing is added again, and a limit saved since (a number, or none) is kept.
// Its own database (`…_startup_rlim_test`), so the shared test database is never touched; dropped at the end.

const base = new URL(TEST_DATABASE_URL);
const DB = `${base.pathname.slice(1).replace(/_test$/, '')}_startup_rlim_test`;
assertTestDatabase(DB);
const scratch = new URL(TEST_DATABASE_URL);
scratch.pathname = `/${DB}`;
const ROOT = resolve(process.cwd());
const NOW = new Date('2026-12-30T00:00:00Z');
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
const limitColumn = async () => (await rows<{ type: string; nullable: string; dflt: string | null }>(
  'SELECT `COLUMN_TYPE` AS type, `IS_NULLABLE` AS nullable, `COLUMN_DEFAULT` AS dflt FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?',
  [DB, 'PointsEarningRule', 'receiveLimit'],
))[0];
const everything = async () => ({
  rules: await rows('SELECT * FROM `PointsEarningRule` ORDER BY `id`'),
  ledger: await rows('SELECT * FROM `PointsTransaction`'),
});

beforeAll(async () => {
  const server = new URL(TEST_DATABASE_URL);
  server.pathname = '/';
  conn = await mysql.createConnection({ uri: server.toString(), multipleStatements: true });
  await conn.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn.query(`CREATE DATABASE \`${DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${DB}\``);
  await conn.query(readFileSync(resolve(ROOT, 'src/tests/integration/schema.sql'), 'utf8'));
  // Shaped like the release before.
  await conn.query('ALTER TABLE `PointsEarningRule` DROP COLUMN `receiveLimit`');
  for (const [id, label, active] of [['rule-on', 'Helped a colleague', 1], ['rule-off', 'Old rule', 0]] as const) {
    await conn.query(
      'INSERT INTO `PointsEarningRule` (`id`, `icon`, `label`, `amount`, `active`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, 'star', label, 20, active, NOW, NOW],
    );
  }
  await conn.query(
    'INSERT INTO `PointsTransaction` (`id`, `teacherId`, `kind`, `label`, `delta`, `balanceAfter`, `date`, `ruleId`, `createdAt`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['tx-old', 't-1', 'earned', 'Helped a colleague', 20, 20, '2026-12-01', 'rule-on', NOW],
  );
}, 120_000);

afterAll(async () => {
  await conn?.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn?.end();
});

describe('Start-up — a rule’s limit per person received, added to the release before (ADR 0071; AC-PTS-325)', () => {
  it('adds the limit column, taking no limit by default, gives every rule from before no limit, and changes nothing else', async () => {
    expect(await limitColumn()).toBeUndefined();
    const before = await everything();
    const log = await startServer();
    expect(log).toContain('Added column: receiveLimit');
    expect(await limitColumn()).toEqual({ type: 'int', nullable: 'YES', dflt: null });
    expect(await everything()).toEqual({ ...before, rules: before.rules.map(r => ({ ...(r as object), receiveLimit: null })) });
  }, 180_000);

  it('adds nothing the second time, and keeps a limit saved since — a number, or none', async () => {
    await conn.query('UPDATE `PointsEarningRule` SET `receiveLimit` = 4 WHERE `id` = ?', ['rule-on']);
    const before = await everything();
    const log = await startServer();
    expect(log).not.toContain('Added column: receiveLimit');
    expect(await everything()).toEqual(before);
    expect(before.rules).toEqual([
      expect.objectContaining({ id: 'rule-off', receiveLimit: null }), expect.objectContaining({ id: 'rule-on', receiveLimit: 4 }),
    ]);
  }, 180_000);
});
