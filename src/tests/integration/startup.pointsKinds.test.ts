import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { TEST_DATABASE_URL, assertTestDatabase } from './testDb.js';

// The points ledger's new kinds, on the real server start-up (points-rewards.md BR-PTS-35; ADR 0037): `src/server.ts`
// run as the app runs it, against a scratch database shaped like the release before — the ledger knows only “earned”
// and “redeemed”, and a deduction was saved as a negative “earned” row.
//   • first start — the kind gains deducted, refunded and lapsed, and each old negative “earned” row with no
//     redemption becomes “deducted”; grants, spends and a negative row tied to a redemption are left alone;
//   • a later start — the kind isn't changed again, and a negative “earned” row still there is moved then (so a start
//     that stopped between the two steps still finishes the move).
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
const kindType = async () => (await rows<{ t: string }>(
  "SELECT `COLUMN_TYPE` AS t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'PointsTransaction' AND COLUMN_NAME = 'kind'", [DB],
))[0]?.t;
/** Each ledger row as 'id kind delta'. */
const ledger = async () => (await rows<{ id: string; kind: string; delta: number }>('SELECT `id`, `kind`, `delta` FROM `PointsTransaction` ORDER BY `id`'))
  .map(r => `${r.id} ${r.kind} ${r.delta}`);
const row = (id: string, kind: string, delta: number, redemptionId: string | null = null) => conn.query(
  'INSERT INTO `PointsTransaction` (`id`, `teacherId`, `kind`, `label`, `delta`, `balanceAfter`, `date`, `redemptionId`, `createdAt`) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)',
  [id, 't-tina', kind, id, delta, '2026-01-05', redemptionId, NOW]);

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
  await row('a-grant', 'earned', 50);
  await row('b-deduction', 'earned', -10);              // a deduction, saved the old way
  await row('c-spend', 'redeemed', -30, 'rd-1');        // points spent on a reward
  await row('d-tied', 'earned', -5, 'rd-2');            // negative, but tied to a redemption — not a deduction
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

  it('on a later start, leaves the kinds as they are but still moves a negative “earned” row left behind', async () => {
    await row('e-late', 'earned', -7);
    const log = await startServer();
    expect(await kindType()).toBe("enum('earned','redeemed','deducted','refunded','lapsed')");
    expect(log).not.toContain('PointsTransaction.kind gained');
    expect(await ledger()).toEqual([
      'a-grant earned 50', 'b-deduction deducted -10', 'c-spend redeemed -30', 'd-tied earned -5', 'e-late deducted -7',
    ]);
    expect(log).toContain('[migrate] 1 points deduction(s) no longer counted as earned');
  }, STARTS);
});
