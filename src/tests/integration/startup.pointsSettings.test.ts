import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { TEST_DATABASE_URL, assertTestDatabase } from './testDb.js';

// What start-up adds for core values on earning rules and on grants, and for the settings' counts (ADR 0044 pieces 2 and 4,
// ADR 0046), on the real server start-up: `src/server.ts` is run as the app runs it, against a scratch database shaped like
// the release before them — no `PointsEarningRule.coreValueIds`, no `PointsTransaction.createdByUserId` or `coreValues`, and
// neither count index, with a rule, a grant and a redemption already in it.
//   • first start — the columns and both indexes are added; what was there is unchanged, with nothing in the new columns;
//   • a second start — nothing is added again and nothing changes, links and values saved since included;
//   • the old `category` column stays, and still has a default: an older server running during a deploy reads it.
// Its own database (`…_startup_pset_test`), so the shared test database is never touched; dropped at the end.

const base = new URL(TEST_DATABASE_URL);
const DB = `${base.pathname.slice(1).replace(/_test$/, '')}_startup_pset_test`;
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
/** A column as the database describes it: its type, whether it takes NULL, and its default. */
const column = async (name: string, table = 'PointsEarningRule') => (await rows<{ type: string; nullable: string; dflt: string | null }>(
  'SELECT `DATA_TYPE` AS type, `IS_NULLABLE` AS nullable, `COLUMN_DEFAULT` AS dflt FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?',
  [DB, table, name],
))[0];
/** The columns of an index, in order. */
const indexOf = async (table: string, index: string) => (await rows<{ col: string }>(
  'SELECT `COLUMN_NAME` AS col FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND INDEX_NAME = ? ORDER BY `SEQ_IN_INDEX`',
  [DB, table, index],
)).map(r => r.col);
const everything = async () => ({
  rules: await rows('SELECT * FROM `PointsEarningRule`'),
  ledger: await rows('SELECT * FROM `PointsTransaction`'),
  redemptions: await rows('SELECT * FROM `RewardRedemption`'),
});
const ADDED = ['Added column: coreValueIds', 'Added column: createdByUserId', 'Added column: coreValues', 'Added index: PointsTransaction_rule_idx', 'Added index: RewardRedemption_reward_idx'];
const expectAdded = async () => {
  expect(await column('coreValueIds')).toEqual({ type: 'json', nullable: 'YES', dflt: null });
  expect(await column('coreValues', 'PointsTransaction')).toEqual({ type: 'json', nullable: 'YES', dflt: null });
  expect(await column('createdByUserId', 'PointsTransaction')).toEqual({ type: 'varchar', nullable: 'YES', dflt: null });
  expect(await indexOf('PointsTransaction', 'PointsTransaction_rule_idx')).toEqual(['ruleId', 'kind', 'date']);
  expect(await indexOf('RewardRedemption', 'RewardRedemption_reward_idx')).toEqual(['rewardId', 'status', 'redeemedDate']);
};

beforeAll(async () => {
  const server = new URL(TEST_DATABASE_URL);
  server.pathname = '/';
  conn = await mysql.createConnection({ uri: server.toString(), multipleStatements: true });
  await conn.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn.query(`CREATE DATABASE \`${DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${DB}\``);
  await conn.query(readFileSync(resolve(ROOT, 'src/tests/integration/schema.sql'), 'utf8'));
  // Shaped like the release before.
  await conn.query('ALTER TABLE `PointsEarningRule` DROP COLUMN `coreValueIds`');
  await conn.query('ALTER TABLE `PointsTransaction` DROP COLUMN `createdByUserId`, DROP COLUMN `coreValues`, DROP INDEX `PointsTransaction_rule_idx`');
  await conn.query('ALTER TABLE `RewardRedemption` DROP INDEX `RewardRedemption_reward_idx`');
  await conn.query(
    'INSERT INTO `PointsEarningRule` (`id`, `icon`, `label`, `amount`, `category`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ['rule-old', 'star', 'Attend approved training', 50, 'training', NOW, NOW],
  );
  await conn.query(
    'INSERT INTO `PointsTransaction` (`id`, `teacherId`, `kind`, `label`, `delta`, `balanceAfter`, `date`, `ruleId`, `createdAt`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['tx-old', 't-1', 'earned', 'Attend approved training', 50, 50, '2026-12-01', 'rule-old', NOW],
  );
  await conn.query(
    'INSERT INTO `RewardRedemption` (`id`, `teacherId`, `rewardId`, `label`, `icon`, `pointsSpent`, `redemptionCode`, `redeemedDate`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['rd-old', 't-1', 'r-old', 'Coffee voucher', 'mug', 20, 'RDM-261202-AAAA', '2026-12-02', NOW, NOW],
  );
}, 120_000);

afterAll(async () => {
  await conn?.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn?.end();
});

describe('Start-up — what the Earning rules and Rewards settings need, added to the release before', () => {
  it('adds the columns for a rule’s core values, a grant’s values and who granted it, and the two indexes for the counts, and changes nothing that was there', async () => {
    expect(await column('coreValueIds')).toBeUndefined();
    for (const name of ['coreValues', 'createdByUserId']) expect(await column(name, 'PointsTransaction'), name).toBeUndefined();
    expect(await indexOf('PointsTransaction', 'PointsTransaction_rule_idx')).toEqual([]);
    expect(await indexOf('RewardRedemption', 'RewardRedemption_reward_idx')).toEqual([]);
    const before = await everything();
    const log = await startServer();
    for (const line of ADDED) expect(log).toContain(line);
    await expectAdded();
    // The rule from before is linked to no core value (its category isn't converted) and the grant has none; both keep the rest.
    expect(await everything()).toEqual({
      ...before,
      rules: before.rules.map(r => ({ ...(r as object), coreValueIds: null })),
      ledger: before.ledger.map(r => ({ ...(r as object), coreValues: null, createdByUserId: null })),
    });
  }, 180_000);

  it('adds nothing the second time, and keeps a link, and a grant’s values and granter, saved since', async () => {
    await conn.query('UPDATE `PointsEarningRule` SET `coreValueIds` = ? WHERE `id` = ?', ['["cv-1"]', 'rule-old']);
    await conn.query('UPDATE `PointsTransaction` SET `coreValues` = ?, `createdByUserId` = ? WHERE `id` = ?', ['[{"id":"cv-1","name":"Integrity"}]', 'u-hope', 'tx-old']);
    const before = await everything();
    const log = await startServer();
    for (const line of ADDED) expect(log).not.toContain(line);
    await expectAdded();
    expect(await everything()).toEqual(before);
    expect(before.rules).toEqual([expect.objectContaining({ coreValueIds: ['cv-1'] })]);
    expect(before.ledger).toEqual([expect.objectContaining({ coreValues: [{ id: 'cv-1', name: 'Integrity' }], createdByUserId: 'u-hope' })]);
  }, 180_000);

  it('keeps the old category column, with its default — an older server still running during a deploy reads it', async () => {
    expect(await column('category')).toEqual({ type: 'varchar', nullable: 'NO', dflt: 'other' });
    expect(await rows('SELECT `category` FROM `PointsEarningRule`')).toEqual([{ category: 'training' }]);
  });
});
