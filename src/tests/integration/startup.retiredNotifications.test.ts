import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { TEST_DATABASE_URL, assertTestDatabase } from './testDb.js';

// Medical claims are for HR only (medical-claims.md BR-MED-35, 36; AC-MED-25; ADR 0063): the "claim recorded" and
// "claim paid" notifications already in staff bells — read or not — and anyone's "off" choice for them are deleted at
// start-up, on the real server start-up (`src/server.ts` run as the app runs it) against a scratch database holding
// them. Every other notification and "off" choice stays; a later start finds nothing and logs nothing.
// Its own database (`…_startup_rnk_test`), so the shared test database is never touched; dropped at the end.

const base = new URL(TEST_DATABASE_URL);
const DB = `${base.pathname.slice(1).replace(/_test$/, '')}_startup_rnk_test`;
assertTestDatabase(DB);
const scratch = new URL(TEST_DATABASE_URL);
scratch.pathname = `/${DB}`;
const ROOT = resolve(process.cwd());
// Recent, so the start-up's clean-up of old notifications never takes them.
const NOW = new Date();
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
const bellIds = async () => (await rows<{ id: string }>('SELECT `id` FROM `Notification` ORDER BY `id`')).map(r => r.id);
const mutes = async () => (await rows<{ id: string }>('SELECT `id` FROM `NotificationMute` ORDER BY `id`')).map(r => r.id);
const REMOVED_LOG = /\[migrate\] Removed (\d+) medical claim notification\(s\) from staff bells/g;
const removedCounts = (log: string) => [...log.matchAll(REMOVED_LOG)].map(m => Number(m[1]));
const bell = (id: string, userId: string, kind: string, readAt: Date | null) => conn.query(
  'INSERT INTO `Notification` (`id`, `userId`, `kind`, `title`, `body`, `link`, `createdAt`, `readAt`) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  [id, userId, kind, `${kind} title`, null, '/teachers/t-ann', NOW, readAt],
);
const mute = (id: string, userId: string, kind: string) => conn.query(
  'INSERT INTO `NotificationMute` (`id`, `userId`, `kind`, `createdAt`) VALUES (?, ?, ?, ?)', [id, userId, kind, NOW],
);

beforeAll(async () => {
  const server = new URL(TEST_DATABASE_URL);
  server.pathname = '/';
  conn = await mysql.createConnection({ uri: server.toString(), multipleStatements: true });
  await conn.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn.query(`CREATE DATABASE \`${DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${DB}\``);
  await conn.query(readFileSync(resolve(ROOT, 'src/tests/integration/schema.sql'), 'utf8'));
  // As the release before left them: Ann's two medical bells (one read, one not), Bob's unread one, and other bells.
  await bell('n-ann-recorded', 'u-ann', 'MEDICAL_CLAIM_RECORDED', NOW);
  await bell('n-ann-paid', 'u-ann', 'MEDICAL_CLAIM_PAID', null);
  await bell('n-bob-paid', 'u-bob', 'MEDICAL_CLAIM_PAID', null);
  await bell('n-ann-points', 'u-ann', 'MY_POINTS', null);
  await bell('n-bob-notice', 'u-bob', 'STAFF_NOTICE', NOW);
  // Bob had turned "claim paid" off, and "school news" off.
  await mute('m-bob-paid', 'u-bob', 'MEDICAL_CLAIM_PAID');
  await mute('m-bob-news', 'u-bob', 'SCHOOL_NEWS');
}, 120_000);

afterAll(async () => {
  await conn?.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn?.end();
});

describe('Start-up — medical claim notifications already sent are removed from every bell (AC-MED-25)', () => {
  it('on the first start, deletes every “claim recorded” and “claim paid” bell, read or not, and the “off” choice for them — every other bell stays', async () => {
    const log = await startServer();
    expect(await bellIds()).toEqual(['n-ann-points', 'n-bob-notice']);
    expect(await mutes()).toEqual(['m-bob-news']);
    expect(removedCounts(log)).toEqual([3]);
  }, 180_000);

  it('on a later start finds nothing to remove and logs nothing', async () => {
    const log = await startServer();
    expect(removedCounts(log)).toEqual([]);
    expect(log).not.toContain('Retired notification clean-up skipped');
    expect(await bellIds()).toEqual(['n-ann-points', 'n-bob-notice']);
  }, 180_000);
});
