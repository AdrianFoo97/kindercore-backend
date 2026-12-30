import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { TEST_DATABASE_URL, assertTestDatabase } from './testDb.js';

// What start-up adds for a colleague's points request (ADR 0045 piece 2, ADR 0049), on the real server start-up:
// `src/server.ts` is run as the app runs it, against a scratch database shaped like the release before — no `PointsRequest`
// table, no `PointsEarningRule.staffCanRequest` and no `PointsEarningRule.requestLimit` — with two rules already in it.
//   • first start — the table, with its plain counting index (no unique key), and both columns are added; every rule starts
//     switched off, with a request limit of 1 (AC-PTS-254);
//   • a second start — nothing is added again and nothing changes: a switch, a limit and a request saved since included.
// Its own database (`…_startup_preq_test`), so the shared test database is never touched; dropped at the end.

const base = new URL(TEST_DATABASE_URL);
const DB = `${base.pathname.slice(1).replace(/_test$/, '')}_startup_preq_test`;
assertTestDatabase(DB);
const scratch = new URL(TEST_DATABASE_URL);
scratch.pathname = `/${DB}`;
const ROOT = resolve(process.cwd());
const NOW = new Date('2026-12-21T00:00:00Z');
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
const ruleColumn = async (name: string) => (await rows<{ type: string; nullable: string; dflt: string | null }>(
  'SELECT `COLUMN_TYPE` AS type, `IS_NULLABLE` AS nullable, `COLUMN_DEFAULT` AS dflt FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?',
  [DB, 'PointsEarningRule', name],
))[0];
const switchColumn = () => ruleColumn('staffCanRequest');
const limitColumn = () => ruleColumn('requestLimit');
const requestTable = async () => (await rows<{ name: string }>(
  'SELECT `TABLE_NAME` AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?', [DB, 'PointsRequest'],
)).length === 1;
/** Each index of the request table: its columns in order, and whether it's unique. */
const requestIndexes = async () => {
  const found = await rows<{ idx: string; col: string; nonUnique: number }>(
    'SELECT `INDEX_NAME` AS idx, `COLUMN_NAME` AS col, `NON_UNIQUE` AS nonUnique FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? ORDER BY `INDEX_NAME`, `SEQ_IN_INDEX`',
    [DB, 'PointsRequest'],
  );
  const out: Record<string, { unique: boolean; columns: string[] }> = {};
  for (const r of found) (out[r.idx] ??= { unique: Number(r.nonUnique) === 0, columns: [] }).columns.push(r.col);
  return out;
};
const INDEXES = {
  PRIMARY: { unique: true, columns: ['id'] },
  PointsRequest_count_idx: { unique: false, columns: ['requesterTeacherId', 'teacherId', 'ruleId', 'sentMonth'] },
  PointsRequest_requester_idx: { unique: false, columns: ['requesterTeacherId', 'createdAt'] },
  PointsRequest_status_idx: { unique: false, columns: ['status', 'createdAt'] },
  // Finding a request by its moment, for whoever reads moments (ADR 0080) — added through the start-up ALTER list.
  PointsRequest_transaction_idx: { unique: false, columns: ['transactionId'] },
};
const everything = async () => ({
  rules: await rows('SELECT * FROM `PointsEarningRule` ORDER BY `id`'),
  requests: await rows('SELECT * FROM `PointsRequest`'),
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
  await conn.query('DROP TABLE `PointsRequest`');
  await conn.query('ALTER TABLE `PointsEarningRule` DROP COLUMN `staffCanRequest`');
  await conn.query('ALTER TABLE `PointsEarningRule` DROP COLUMN `requestLimit`');
  for (const [id, label, active] of [['rule-on', 'Love children', 1], ['rule-off', 'Old rule', 0]] as const) {
    await conn.query(
      'INSERT INTO `PointsEarningRule` (`id`, `icon`, `label`, `amount`, `active`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, 'star', label, 20, active, NOW, NOW],
    );
  }
}, 120_000);

afterAll(async () => {
  await conn?.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn?.end();
});

describe('Start-up — what a colleague’s points request needs, added to the release before', () => {
  it('adds the request table with its counting index, the switch on every rule, off, and the request limit on every rule, 1 — and changes nothing that was there (AC-PTS-254)', async () => {
    expect(await requestTable()).toBe(false);
    expect(await switchColumn()).toBeUndefined();
    expect(await limitColumn()).toBeUndefined();
    const rulesBefore = await rows('SELECT * FROM `PointsEarningRule` ORDER BY `id`');
    const log = await startServer();
    expect(log).toContain('Added column: staffCanRequest');
    expect(log).toContain('Added column: requestLimit');
    expect(await requestTable()).toBe(true);
    expect(await requestIndexes()).toEqual(INDEXES);
    expect(await switchColumn()).toEqual({ type: 'tinyint(1)', nullable: 'NO', dflt: '0' });
    // Null is no limit; a rule saved without one gets 1.
    expect(await limitColumn()).toEqual({ type: 'int', nullable: 'YES', dflt: '1' });
    expect(await everything()).toEqual({
      rules: rulesBefore.map(r => ({ ...(r as object), staffCanRequest: 0, requestLimit: 1 })),
      requests: [],
    });
  }, 180_000);

  it('adds nothing the second time, and keeps a switch, a limit (a number or none) and a request saved since', async () => {
    await conn.query('UPDATE `PointsEarningRule` SET `staffCanRequest` = 1, `requestLimit` = 10 WHERE `id` = ?', ['rule-on']);
    await conn.query('UPDATE `PointsEarningRule` SET `requestLimit` = NULL WHERE `id` = ?', ['rule-off']);
    await conn.query(
      'INSERT INTO `PointsRequest` (`id`, `requesterUserId`, `requesterTeacherId`, `requesterName`, `teacherId`, `ruleId`, `ruleLabel`, `note`, `sentMonth`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ['req-1', 'u-mei', 't-mei', 'Mei Ling', 't-ai', 'rule-on', 'Love children', 'Stayed late with a child.', '2026-12', NOW, NOW],
    );
    const before = await everything();
    const log = await startServer();
    expect(log).not.toContain('Added column: staffCanRequest');
    expect(log).not.toContain('Added column: requestLimit');
    expect(await requestIndexes()).toEqual(INDEXES);
    expect(await everything()).toEqual(before);
    expect(before.rules).toEqual([
      expect.objectContaining({ id: 'rule-off', staffCanRequest: 0, requestLimit: null }), expect.objectContaining({ id: 'rule-on', staffCanRequest: 1, requestLimit: 10 }),
    ]);
    expect(before.requests).toEqual([expect.objectContaining({ id: 'req-1', status: 'WAITING', sentMonth: '2026-12' })]);
  }, 180_000);

  it('leaves the limit to the server, not a unique key: the same requester, colleague, rule and month can be stored again, and every request must have its month (ADR 0049)', async () => {
    const insert = (id: string, sentMonth: string | null) => conn.query(
      'INSERT INTO `PointsRequest` (`id`, `requesterUserId`, `requesterTeacherId`, `requesterName`, `teacherId`, `ruleId`, `ruleLabel`, `note`, `sentMonth`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [id, 'u-mei', 't-mei', 'Mei Ling', 't-ai', 'rule-on', 'Love children', 'Again.', sentMonth, NOW, NOW],
    );
    await insert('req-2', '2026-12');
    await insert('req-3', '2026-12');
    await insert('req-4', '2027-01');
    await expect(insert('req-5', null)).rejects.toMatchObject({ code: 'ER_BAD_NULL_ERROR' });
    expect((await rows<{ id: string }>('SELECT `id` FROM `PointsRequest` ORDER BY `id`')).map(r => r.id)).toEqual(['req-1', 'req-2', 'req-3', 'req-4']);
  });
});
