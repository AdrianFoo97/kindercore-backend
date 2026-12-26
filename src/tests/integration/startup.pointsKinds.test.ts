import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { TEST_DATABASE_URL, assertTestDatabase } from './testDb.js';
import { DUMMY_BY_NAME, DUMMY_CREATED_BY } from '../../services/pointsDummy.logic.js';

// The points ledger's new kinds, on the real server start-up (points-rewards.md BR-PTS-35; ADR 0037): `src/server.ts`
// run as the app runs it, against a scratch database shaped like the release before — the ledger knows only “earned”
// and “redeemed”, and a deduction was saved as a negative “earned” row.
//   • first start — the kind gains deducted, refunded and lapsed, and each old negative “earned” row with no
//     redemption becomes “deducted”; grants, spends and a negative row tied to a redemption are left alone;
//   • a later start — the kind isn't changed again, and a negative “earned” row still there is moved then (so a start
//     that stopped between the two steps still finishes the move).
//   • every start — on rewards not yet delivered, the voucher code and the stock instructions line the app used to make
//     up are cleared, only where they're exactly what it made (BR-PTS-40, AC-PTS-32);
//   • the ledger gains the Leaderboard's index (kind, date, teacherId, delta) on the first start; later starts run with it
//     already there;
//   • the reward goal table, and every goal saved in it, is dropped on the first start (BR-PTS-76, AC-PTS-74); later
//     starts run without it.
//   • a redemption can be cancelled (B7): its status gains 'cancelled' once, the who / when / why columns and the status
//     index are added, and a reward delivered before then takes its last change as its delivery day (AC-PTS-83).
//   • who wrote each history row is kept by name (B8): the column is added once, and every start names the rows still
//     without one from the account behind their email — dummy rows "Dummy data"; no account or no name stays empty; a
//     name already there is never changed.
//   • a reward's RM value (B9): rewards and redemptions gain the column once, empty on what was saved before.
// Its own database (`…_startup_points_test`), so the shared test database is never touched; dropped at the end.

const base = new URL(TEST_DATABASE_URL);
const DB = `${base.pathname.slice(1).replace(/_test$/, '')}_startup_points_test`;
assertTestDatabase(DB);
const scratch = new URL(TEST_DATABASE_URL);
scratch.pathname = `/${DB}`;
const ROOT = resolve(process.cwd());
const STARTS = 180_000;
const NOW = new Date('2026-01-01T00:00:00Z');
let conn: mysql.Connection;
/** What each start logged, in order. */
const startLogs: string[] = [];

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
  }).then(log => { startLogs.push(log); return log; });
}

const rows = async <T>(sql: string, args: unknown[] = []) => (await conn.query(sql, args))[0] as T[];
const kindType = async () => (await rows<{ t: string }>(
  "SELECT `COLUMN_TYPE` AS t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'PointsTransaction' AND COLUMN_NAME = 'kind'", [DB],
))[0]?.t;
/** Each ledger row as 'id kind delta' — the kinds' rows only (the 'w-' rows are the writer-name backfill's). */
const ledger = async () => (await rows<{ id: string; kind: string; delta: number }>("SELECT `id`, `kind`, `delta` FROM `PointsTransaction` WHERE `id` NOT LIKE 'w-%' ORDER BY `id`"))
  .map(r => `${r.id} ${r.kind} ${r.delta}`);
const row = (id: string, kind: string, delta: number, redemptionId: string | null = null) => conn.query(
  'INSERT INTO `PointsTransaction` (`id`, `teacherId`, `kind`, `label`, `delta`, `balanceAfter`, `date`, `redemptionId`, `createdAt`) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)',
  [id, 't-tina', kind, id, delta, '2026-01-05', redemptionId, NOW]);
/** A 10-point grant to Tina written by `email` (B8's backfill reads who wrote it from this). */
const writtenBy = (id: string, email: string | null) => conn.query(
  'INSERT INTO `PointsTransaction` (`id`, `teacherId`, `kind`, `label`, `delta`, `balanceAfter`, `date`, `createdBy`, `createdAt`) VALUES (?, ?, ?, ?, 10, 0, ?, ?, ?)',
  [id, 't-tina', 'earned', id, '2026-01-05', email, NOW]);
/** Each writer-name row as [id, createdBy, createdByName]. */
const writers = async () => (await rows<{ id: string; createdBy: string | null; createdByName: string | null }>(
  "SELECT `id`, `createdBy`, `createdByName` FROM `PointsTransaction` WHERE `id` LIKE 'w-%' ORDER BY `id`"))
  .map(r => [r.id, r.createdBy, r.createdByName]);

beforeAll(async () => {
  const server = new URL(TEST_DATABASE_URL);
  server.pathname = '/';
  conn = await mysql.createConnection({ uri: server.toString(), multipleStatements: true });
  await conn.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn.query(`CREATE DATABASE \`${DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${DB}\``);
  await conn.query(readFileSync(resolve(ROOT, 'src/tests/integration/schema.sql'), 'utf8'));
  // Back to the release before: only "earned" and "redeemed".
  await conn.query("ALTER TABLE `PointsTransaction` MODIFY `kind` ENUM('earned','redeemed') NOT NULL");
  // …and without the Leaderboard's index.
  await conn.query('ALTER TABLE `PointsTransaction` DROP INDEX `PointsTransaction_kind_date_idx`');
  await row('a-grant', 'earned', 50);
  await row('b-deduction', 'earned', -10);              // a deduction, saved the old way
  await row('c-spend', 'redeemed', -30, 'rd-1');        // points spent on a reward
  await row('d-tied', 'earned', -5, 'rd-2');            // negative, but tied to a redemption — not a deduction
  // …and with the reward goal (removed by BR-PTS-76): its table as the release before made it, with a goal saved.
  await conn.query(`CREATE TABLE \`TeacherRewardGoal\` (
    \`teacherId\` VARCHAR(36) NOT NULL, \`rewardId\` VARCHAR(36) NOT NULL, \`setAt\` VARCHAR(10) NOT NULL,
    \`updatedAt\` DATETIME(3) NOT NULL, PRIMARY KEY (\`teacherId\`))`);
  await conn.query('INSERT INTO `TeacherRewardGoal` VALUES (?, ?, ?, ?)', ['t-tina', 'r-1', '2026-01-02', NOW]);
  // …and with redemptions that can't be cancelled and keep no who or when (B7): three states, no stamps, no status index.
  await conn.query(`ALTER TABLE \`RewardRedemption\` DROP INDEX \`RewardRedemption_status_idx\`, ${
    ['cancelReason', 'cancelledAt', 'cancelledByName', 'cancelledByUserId', 'deliveredAt', 'deliveredByName', 'deliveredByUserId']
      .map(c => `DROP COLUMN \`${c}\``).join(', ')}`);
  await conn.query("ALTER TABLE `RewardRedemption` MODIFY `status` ENUM('redeemed','pending','delivered') NOT NULL DEFAULT 'redeemed'");
  for (const [id, status, lastChange] of [['old-delivered', 'delivered', '2026-12-03T02:15:00.000Z'], ['old-pending', 'pending', '2026-12-04T02:15:00.000Z']]) {
    await conn.query(
      'INSERT INTO `RewardRedemption` (`id`, `teacherId`, `rewardId`, `label`, `icon`, `pointsSpent`, `status`, `redemptionCode`, `redeemedDate`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?, 80, ?, ?, ?, ?, ?)',
      [id, 't-tina', 'r-1', 'Lunch voucher', 'gift', status, `RDM-${id}`, '2026-12-01', NOW, new Date(lastChange)]);
  }
  // …and with history rows that keep who wrote them by email only (B8): no name column. Their writers' accounts: one
  // named, one with no name, one whose name is only spaces; and an email with no account at all.
  await conn.query('ALTER TABLE `PointsTransaction` DROP COLUMN `createdByName`');
  for (const [id, email, name] of [['u-hope', 'hope@kindertech.test', 'Hope HR'], ['u-blank', 'blank@kindertech.test', ''], ['u-spaces', 'spaces@kindertech.test', '   ']]) {
    await conn.query('INSERT INTO `User` (`id`, `email`, `name`, `passwordHash`, `updatedAt`) VALUES (?, ?, ?, ?, ?)', [id, email, name, 'x', NOW]);
  }
  await writtenBy('w-1-hope', 'hope@kindertech.test');
  await writtenBy('w-2-hope', 'hope@kindertech.test');
  await writtenBy('w-3-blank', 'blank@kindertech.test');
  await writtenBy('w-4-spaces', 'spaces@kindertech.test');
  await writtenBy('w-5-gone', 'gone@kindertech.test');
  await writtenBy('w-6-dummy', DUMMY_CREATED_BY);
  await writtenBy('w-7-nobody', null); // e.g. a lapse: nobody wrote it
  // …and with rewards and redemptions that have no RM value (B9): no column on either table, and a reward saved then.
  await conn.query('ALTER TABLE `PointsRewardItem` DROP COLUMN `rmValue`');
  await conn.query('ALTER TABLE `RewardRedemption` DROP COLUMN `rmValue`');
  await conn.query('INSERT INTO `PointsRewardItem` (`id`, `icon`, `label`, `cost`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, 80, ?, ?)',
    ['r-before', 'mug', 'Coffee voucher', NOW, NOW]);
}, 120_000);

afterAll(async () => {
  await conn?.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn?.end();
});

describe('Start-up — points ledger kinds (ADR 0037)', () => {
  it('adds the deducted, refunded and lapsed kinds, and turns an old negative “earned” row with no redemption into a deduction', async () => {
    const log = await startServer();
    expect(await kindType()).toBe("enum('earned','redeemed','deducted','refunded','lapsed')");
    expect(await ledger()).toEqual(['a-grant earned 50', 'b-deduction deducted -10', 'c-spend redeemed -30', 'd-tied earned -5']);
    expect(log).toContain('[migrate] PointsTransaction.kind gained deducted, refunded, lapsed');
    expect(log).toContain('[migrate] 1 points deduction(s) no longer counted as earned');
  }, STARTS);

  it('lets a reward be cancelled and keeps who and when, and dates a reward delivered before then by its last change — a reward not delivered gets no delivery day (AC-PTS-83)', async () => {
    // The first start (above) ran on redemptions with three states and no stamps. It widens the status in one step to
    // every state there is now — cancelled, and asked to use / used (a received reward is used, 1.268.0).
    const statusType = await rows<{ t: string }>(
      "SELECT `COLUMN_TYPE` AS t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'RewardRedemption' AND COLUMN_NAME = 'status'", [DB]);
    expect(statusType[0].t).toBe("enum('redeemed','pending','delivered','use_requested','used','cancelled')");
    const cols = (await rows<{ c: string }>(
      "SELECT `COLUMN_NAME` AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'RewardRedemption'", [DB])).map(r => r.c);
    expect(cols).toEqual(expect.arrayContaining(['cancelReason', 'cancelledAt', 'cancelledByName', 'cancelledByUserId', 'deliveredAt', 'deliveredByName', 'deliveredByUserId']));
    const idx = await rows<{ c: string }>(
      "SELECT `COLUMN_NAME` AS c FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'RewardRedemption' AND INDEX_NAME = 'RewardRedemption_status_idx' ORDER BY `SEQ_IN_INDEX`", [DB]);
    expect(idx.map(r => r.c)).toEqual(['status', 'redeemedDate']);
    const dated = await rows<{ id: string; status: string; deliveredAt: Date | null; deliveredByName: string | null }>(
      "SELECT `id`, `status`, `deliveredAt`, `deliveredByName` FROM `RewardRedemption` WHERE `id` LIKE 'old-%' ORDER BY `id`");
    expect(dated).toEqual([
      { id: 'old-delivered', status: 'delivered', deliveredAt: new Date('2026-12-03T02:15:00.000Z'), deliveredByName: null },
      { id: 'old-pending', status: 'pending', deliveredAt: null, deliveredByName: null },
    ]);
    expect(startLogs[0]).toContain('[migrate] RewardRedemption.status gained cancelled');
    expect(startLogs[0]).toContain('[migrate] 1 delivered reward(s) given their delivery date');
    // A cancelled reward can be saved now.
    await conn.query("UPDATE `RewardRedemption` SET `status` = 'cancelled' WHERE `id` = 'old-pending'");
    // Out of the way of the later starts' checks on every redemption.
    await conn.query("DELETE FROM `RewardRedemption` WHERE `id` LIKE 'old-%'");
  });

  it('names who wrote each history row on the first start — from their account by email, “Dummy data” for dummy rows — and leaves it empty for an account with no name or no account at all, never the email', async () => {
    const col = await rows<{ t: string; n: string }>(
      "SELECT `COLUMN_TYPE` AS t, `IS_NULLABLE` AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'PointsTransaction' AND COLUMN_NAME = 'createdByName'", [DB]);
    expect(col).toEqual([{ t: 'varchar(191)', n: 'YES' }]);
    expect(await writers()).toEqual([
      ['w-1-hope', 'hope@kindertech.test', 'Hope HR'],
      ['w-2-hope', 'hope@kindertech.test', 'Hope HR'],
      ['w-3-blank', 'blank@kindertech.test', null],
      ['w-4-spaces', 'spaces@kindertech.test', null],
      ['w-5-gone', 'gone@kindertech.test', null],
      ['w-6-dummy', DUMMY_CREATED_BY, DUMMY_BY_NAME],
      ['w-7-nobody', null, null],
    ]);
    expect(startLogs[0]).toContain('[migrate] 2 points history row(s) given who wrote them, by name');
    // For the later starts: Hope is renamed (her named rows must keep the name they have), writes a new row, and the
    // nameless account gets a name.
    await conn.query("UPDATE `User` SET `name` = 'Hope Harris' WHERE `id` = 'u-hope'");
    await conn.query("UPDATE `User` SET `name` = 'Bea Blank' WHERE `id` = 'u-blank'");
    await conn.query("INSERT INTO `PointsTransaction` (`id`, `teacherId`, `kind`, `label`, `delta`, `balanceAfter`, `date`, `createdBy`, `createdAt`) VALUES ('w-8-hope-new', 't-tina', 'earned', 'w-8', 10, 0, '2026-01-06', 'hope@kindertech.test', ?)", [NOW]);
  });

  it('gives rewards and redemptions an RM value on the first start — empty on a reward saved before then — and the later starts run with it already there (BR-PTS-15, 26 c)', async () => {
    // The first start (above) ran on tables without it; the later starts below must still start.
    const col = (table: string) => rows<{ t: string; n: string; after: string }>(
      `SELECT c.\`COLUMN_TYPE\` AS t, c.\`IS_NULLABLE\` AS n, p.\`COLUMN_NAME\` AS after FROM information_schema.COLUMNS c
         JOIN information_schema.COLUMNS p ON p.\`TABLE_SCHEMA\` = c.\`TABLE_SCHEMA\` AND p.\`TABLE_NAME\` = c.\`TABLE_NAME\` AND p.\`ORDINAL_POSITION\` = c.\`ORDINAL_POSITION\` - 1
       WHERE c.\`TABLE_SCHEMA\` = ? AND c.\`TABLE_NAME\` = ? AND c.\`COLUMN_NAME\` = 'rmValue'`, [DB, table]);
    expect(await col('PointsRewardItem')).toEqual([{ t: 'decimal(10,2)', n: 'YES', after: 'cost' }]);
    expect(await col('RewardRedemption')).toEqual([{ t: 'decimal(10,2)', n: 'YES', after: 'pointsSpent' }]);
    expect(await rows("SELECT `id`, `rmValue` FROM `PointsRewardItem` WHERE `id` = 'r-before'")).toEqual([{ id: 'r-before', rmValue: null }]);
  });

  it('on a later start, leaves the kinds as they are but still moves a negative “earned” row left behind', async () => {
    await row('e-late', 'earned', -7);
    const log = await startServer();
    expect(await kindType()).toBe("enum('earned','redeemed','deducted','refunded','lapsed')");
    expect(log).not.toContain('PointsTransaction.kind gained');
    expect(log).not.toContain('RewardRedemption.status gained');
    expect(await ledger()).toEqual([
      'a-grant earned 50', 'b-deduction deducted -10', 'c-spend redeemed -30', 'd-tied earned -5', 'e-late deducted -7',
    ]);
    expect(log).toContain('[migrate] 1 points deduction(s) no longer counted as earned');
  }, STARTS);

  it('clears the voucher codes and the stock “Submitted for approval” line the app used to make up, on rewards not yet delivered — never what HR typed or a delivered reward (BR-PTS-40)', async () => {
    const STOCK = 'Submitted for approval. HR will follow up to issue or schedule this reward — check your email for next steps.';
    // The code the app made before this release, exactly as it made it.
    const madeUp = (id: string, label: string) => `${label.split(' ')[0].toUpperCase()}-${id.replace(/-/g, '').slice(-7).toUpperCase()}`;
    const redemption = (id: string, label: string, status: string, voucherCode: string | null, instructions: string | null) => conn.query(
      'INSERT INTO `RewardRedemption` (`id`, `teacherId`, `rewardId`, `label`, `icon`, `pointsSpent`, `status`, `voucherCode`, `redemptionCode`, `instructions`, `redeemedDate`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?, 80, ?, ?, ?, ?, ?, ?, ?)',
      [id, 't-tina', 'r-1', label, 'gift', status, voucherCode, `RDM-${id.slice(0, 8)}`, instructions, '2026-01-05', NOW, NOW]);
    const A = '1a2b3c4d-0000-4000-8000-00000000a1b2'; // requested — made-up code and stock line
    const B = '2b3c4d5e-0000-4000-8000-00000000b2c3'; // being arranged — made-up code, HR's own note
    const C = '3c4d5e6f-0000-4000-8000-00000000c3d4'; // received — the person was given these, so they stay
    const D = '4d5e6f70-0000-4000-8000-00000000d4e5'; // being arranged — a code HR typed, and the stock line
    await redemption(A, 'Coffee voucher', 'redeemed', madeUp(A, 'Coffee voucher'), STOCK);
    await redemption(B, 'Movie ticket', 'pending', madeUp(B, 'Movie ticket'), 'HR will hand it to you on Monday — bring your staff card.');
    await redemption(C, 'Lunch voucher', 'delivered', madeUp(C, 'Lunch voucher'), STOCK);
    await redemption(D, 'Coffee voucher', 'pending', 'KC-LUNCH-9F4M', STOCK);

    const log = await startServer();
    const after = await rows<{ id: string; voucherCode: string | null; instructions: string | null }>(
      'SELECT `id`, `voucherCode`, `instructions` FROM `RewardRedemption` ORDER BY `id`');
    expect(after).toEqual([
      { id: A, voucherCode: null, instructions: null },
      { id: B, voucherCode: null, instructions: 'HR will hand it to you on Monday — bring your staff card.' },
      { id: C, voucherCode: madeUp(C, 'Lunch voucher'), instructions: STOCK },
      { id: D, voucherCode: 'KC-LUNCH-9F4M', instructions: null },
    ]);
    expect(log).toContain('[migrate] made-up voucher codes cleared on 2 redemption(s), stock instructions on 2');
  }, STARTS);

  it('gives the ledger the Leaderboard’s index on the first start, and the later starts run with it already there', async () => {
    // Three starts have run above, from a database without it; the second and third found it there and still started.
    const cols = await rows<{ c: string }>(
      "SELECT `COLUMN_NAME` AS c FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'PointsTransaction' AND INDEX_NAME = 'PointsTransaction_kind_date_idx' ORDER BY `SEQ_IN_INDEX`", [DB]);
    expect(cols.map(r => r.c)).toEqual(['kind', 'date', 'teacherId', 'delta']);
  });

  it('deletes the saved reward goals with their table on the first start, and the later starts run without it (BR-PTS-76)', async () => {
    // Three starts have run above, from a database that still had the goal table with a goal in it.
    const goalTable = await rows<{ n: number }>(
      "SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'TeacherRewardGoal'", [DB]);
    expect(goalTable[0].n).toBe(0);
    const dropped = '[migrate] Dropped TeacherRewardGoal (reward goal removed, BR-PTS-76)';
    expect(startLogs.map(log => log.includes(dropped))).toEqual([true, false, false]);
  });

  it('on later starts, names only rows still without a name — a name already there is never changed — and once all are named it changes and logs nothing', async () => {
    // Before the second start Hope was renamed and wrote w-8; the nameless account got a name.
    expect(await writers()).toEqual([
      ['w-1-hope', 'hope@kindertech.test', 'Hope HR'],
      ['w-2-hope', 'hope@kindertech.test', 'Hope HR'],
      ['w-3-blank', 'blank@kindertech.test', 'Bea Blank'],
      ['w-4-spaces', 'spaces@kindertech.test', null],
      ['w-5-gone', 'gone@kindertech.test', null],
      ['w-6-dummy', DUMMY_CREATED_BY, DUMMY_BY_NAME],
      ['w-7-nobody', null, null],
      ['w-8-hope-new', 'hope@kindertech.test', 'Hope Harris'],
    ]);
    const named = startLogs.map(log => log.match(/\[migrate\] (\d+) points history row\(s\) given who wrote them, by name/)?.[1] ?? null);
    expect(named).toEqual(['2', '2', null]);
  });
});
