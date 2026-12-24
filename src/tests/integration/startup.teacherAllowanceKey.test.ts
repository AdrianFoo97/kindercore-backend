import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { TEST_DATABASE_URL, assertTestDatabase } from './testDb.js';

// The one-row-per-person-and-allowance key (`uq_teacher_type` on TeacherAllowance) added at start-up for older databases
// that lack it (1.268.0 — a qualification tier writes that person's Qualification Allowance, so two rows for one person
// and type would pay twice). Run as the app runs it, `src/server.ts` against a scratch database:
//   • key missing, no duplicate rows — the key is added and logged; a second row for the same pair is then refused;
//   • key missing, a person has two rows of one type — nothing is deleted (they're pay rows), the key isn't added, and the
//     log names how many pairs to fix; the server still starts.
// Its own database (`…_startup_allowance_key_test`), so the shared test database is never touched; dropped at the end.

const base = new URL(TEST_DATABASE_URL);
const DB = `${base.pathname.slice(1).replace(/_test$/, '')}_startup_allowance_key_test`;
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
const hasKey = async () => (await rows('SHOW INDEX FROM `TeacherAllowance` WHERE Key_name = ?', ['uq_teacher_type'])).length > 0;
const allowance = (id: string, teacherId: string, typeId: string, amount: number) => conn.query(
  'INSERT INTO `TeacherAllowance` (`id`, `teacherId`, `allowanceTypeId`, `amount`, `updatedAt`) VALUES (?, ?, ?, ?, ?)',
  [id, teacherId, typeId, amount, new Date('2026-12-01T00:00:00Z')],
);
const amounts = async () => (await rows<{ id: string; amount: number }>('SELECT `id`, `amount` FROM `TeacherAllowance` ORDER BY `id`'))
  .map(r => `${r.id}:${r.amount}`);
const ADDED = '[migrate] Added TeacherAllowance key uq_teacher_type';

beforeAll(async () => {
  const server = new URL(TEST_DATABASE_URL);
  server.pathname = '/';
  conn = await mysql.createConnection({ uri: server.toString(), multipleStatements: true });
  await conn.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn.query(`CREATE DATABASE \`${DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${DB}\``);
  await conn.query(readFileSync(resolve(ROOT, 'src/tests/integration/schema.sql'), 'utf8'));
  // Shaped like an older database: the table without the one-row-per-person-and-type key.
  await conn.query('ALTER TABLE `TeacherAllowance` DROP INDEX `uq_teacher_type`');
}, 120_000);

afterAll(async () => {
  await conn?.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn?.end();
});

describe('Start-up — one allowance row per person and type', () => {
  it('adds the key when it is missing and nobody has two rows of one allowance, says so in the log, and then a second row for the same person and type is refused', async () => {
    expect(await hasKey()).toBe(false);
    await allowance('ta-1', 't-ann', 'at-qual', 150);
    await allowance('ta-2', 't-ann', 'at-meal', 60);
    await allowance('ta-3', 't-bob', 'at-qual', 300);
    const log = await startServer();
    expect(log).toContain(ADDED);
    expect(await hasKey()).toBe(true);
    expect(await amounts()).toEqual(['ta-1:150', 'ta-2:60', 'ta-3:300']);
    await expect(allowance('ta-4', 't-ann', 'at-qual', 150)).rejects.toMatchObject({ code: 'ER_DUP_ENTRY' });
  }, 180_000);

  it('on a later start the key is already there, so nothing is added or logged', async () => {
    const log = await startServer();
    expect(log).not.toContain(ADDED);
    expect(log).not.toContain('uq_teacher_type NOT added');
    expect(await hasKey()).toBe(true);
  }, 180_000);

  it('when someone has two rows of the same allowance, deletes nothing (they are pay), leaves the key off and logs how many pairs HR must fix — the server still starts', async () => {
    await conn.query('ALTER TABLE `TeacherAllowance` DROP INDEX `uq_teacher_type`');
    await allowance('ta-4', 't-ann', 'at-qual', 200);
    await allowance('ta-5', 't-bob', 'at-qual', 100);
    const log = await startServer();
    expect(log).toContain('[migrate] TeacherAllowance key uq_teacher_type NOT added: 2 person/type pair(s) have more than one row. Fix them in the staff records, then restart.');
    expect(log).not.toContain(ADDED);
    expect(await hasKey()).toBe(false);
    expect(await amounts()).toEqual(['ta-1:150', 'ta-2:60', 'ta-3:300', 'ta-4:200', 'ta-5:100']);
  }, 180_000);
});
