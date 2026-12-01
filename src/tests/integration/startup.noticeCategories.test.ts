import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { TEST_DATABASE_URL, assertTestDatabase } from './testDb.js';

// The notice categories when this release first starts (staff-noticeboard.md BR-NB-53, AC-NB-42; ADR 0020), on the real
// server start-up: `src/server.ts` is run as the app runs it, against a scratch database shaped like the release before
// (notices with no category, no category list).
//   • first start — the starting eight are made in order (Events already built in, BR-NB-62), every notice (draft,
//     posted, withdrawn) goes into General, and a notice's category becomes required;
//   • a later start — nothing is made again (a deleted Meetings & training doesn't come back); a notice in New students
//     or in a category that's gone is given the default, found by its marker even renamed and moved — one in Events stays;
//   • a missing built-in (New students) is put back, at the end.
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
  // Back to the release before (the board, v1.221.0): no category list, notices have no category.
  await conn.query('DROP TABLE `StaffNoticeCategory`');
  await conn.query('ALTER TABLE `StaffNotice` DROP INDEX `StaffNotice_categoryId_idx`, DROP COLUMN `categoryId`');
  const now = new Date('2026-11-30T00:00:00Z');
  await conn.query('INSERT INTO `StaffNotice` (`id`, `status`, `title`, `body`, `createdByUserId`, `createdAt`, `updatedAt`) VALUES ?', [[
    ['n-draft', 'DRAFT', 'Concert costumes', 'Draft.', 'u-pat', now, now],
    ['n-posted', 'POSTED', 'Fire drill', 'Friday 10am.', 'u-pat', now, now],
    ['n-withdrawn', 'WITHDRAWN', 'Old rota', 'Gone.', 'u-pat', now, now],
  ]]);
}, 120_000);

afterAll(async () => {
  await conn?.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn?.end();
});

describe('Start-up — the notice category list', () => {
  it('on the first start, makes General (the default) to New students (built in) in order with their icons, colours and starting values, and puts every notice in General (AC-NB-42)', async () => {
    const log = await startServer();
    expect((await categories()).map(c => [c.name, c.icon, c.color, c.builtIn, !!c.newNoticesAskConfirm, !!c.newNoticesNoEnd, c.sortOrder])).toEqual([
      ['General', 'faBullhorn', '#14b8a6', 'DEFAULT', false, false, 0],
      ['Policy & procedure', 'faFileLines', '#3b82f6', null, true, true, 1],
      ['Health & safety', 'faShieldHalved', '#ef4444', null, true, false, 2],
      ['Holidays & closures', 'faCalendarXmark', '#22c55e', null, false, false, 3],
      ['Events', 'faStar', '#ec4899', 'EVENTS', false, false, 4],
      ['Meetings & training', 'faUsers', '#a855f7', null, false, false, 5],
      ['Reminders & deadlines', 'faClock', '#f59e0b', null, false, false, 6],
      ['New students', 'faChildren', '#84cc16', 'SCHOOL_NEWS', false, false, 7],
    ]);
    expect(await noticeCategory()).toEqual([
      { id: 'n-draft', category: 'General' }, { id: 'n-posted', category: 'General' }, { id: 'n-withdrawn', category: 'General' },
    ]);
    expect(log).toContain('[migrate] Notice categories created: General, Policy & procedure, Health & safety, Holidays & closures, Events, Meetings & training, Reminders & deadlines, New students');
  }, 180_000);

  it('afterwards every notice must have a category', async () => {
    expect(await categoryIdColumn()).toBe('NO');
  });

  it('on a later start makes nothing again — a deleted Meetings & training doesn’t come back — and gives a notice in New students or in a category that’s gone the default, even renamed and moved, leaving one in Events where it is (AC-NB-42)', async () => {
    const list = await categories();
    const id = (name: string) => list.find(c => c.name === name)!.id;
    // The school deletes Meetings & training, renames General and moves it to the bottom; one notice points at New
    // students, one at a deleted category, one at Events (built in, but it holds ordinary notices).
    await conn.query('DELETE FROM `StaffNoticeCategory` WHERE `id` = ?', [id('Meetings & training')]);
    await conn.query('UPDATE `StaffNoticeCategory` SET `name` = \'Announcements\', `sortOrder` = 99 WHERE `id` = ?', [id('General')]);
    await conn.query('UPDATE `StaffNotice` SET `categoryId` = ? WHERE `id` = ?', [id('New students'), 'n-posted']);
    await conn.query('UPDATE `StaffNotice` SET `categoryId` = ? WHERE `id` = ?', ['ncat-gone', 'n-withdrawn']);
    await conn.query('UPDATE `StaffNotice` SET `categoryId` = ? WHERE `id` = ?', [id('Events'), 'n-draft']);

    const log = await startServer();
    expect((await categories()).map(c => c.name)).toEqual([
      'Policy & procedure', 'Health & safety', 'Holidays & closures', 'Events', 'Reminders & deadlines', 'New students', 'Announcements',
    ]);
    expect(await noticeCategory()).toEqual([
      { id: 'n-draft', category: 'Events' }, { id: 'n-posted', category: 'Announcements' }, { id: 'n-withdrawn', category: 'Announcements' },
    ]);
    expect(log).not.toContain('Notice categories created');
    expect(log).not.toContain('was missing');
    expect(log).not.toContain('school events');
    expect(log).toContain('[migrate] 2 notice(s) had no usable category — given the default');
    expect(await categoryIdColumn()).toBe('NO');
  }, 180_000);

  it('puts New students back, at the end of the list, when it’s missing from the list', async () => {
    await conn.query('DELETE FROM `StaffNoticeCategory` WHERE `builtIn` = \'SCHOOL_NEWS\'');
    const log = await startServer();
    const list = await categories();
    expect(list.at(-1)).toMatchObject({ name: 'New students', icon: 'faChildren', color: '#84cc16', builtIn: 'SCHOOL_NEWS', sortOrder: 100 });
    expect(list.filter(c => c.builtIn === 'DEFAULT').map(c => c.name)).toEqual(['Announcements']);
    expect(list.map(c => c.name)).not.toContain('Meetings & training');
    expect(log).toContain('[migrate] Notice category SCHOOL_NEWS was missing — put back');
  }, 180_000);
});
