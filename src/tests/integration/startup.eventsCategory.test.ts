import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { TEST_DATABASE_URL, assertTestDatabase } from './testDb.js';
import { NOTICE_CATEGORY as CAT, noticeCategoryRows } from '../fixtures/staffNoticeCategories.js';

// Events becomes the third built-in notice category, for school events (staff-noticeboard.md BR-NB-62, AC-NB-59;
// school-events.md BR-EV-25, AC-EV-18; ADR 0022), on the real server start-up: `src/server.ts` is run as the app runs it,
// against a scratch database shaped like the release before (v1.224.0: the category marker knows only DEFAULT and
// SCHOOL_NEWS, the seen table only NOTICE and SCHOOL_NEWS, no school-events tables, and Events an ordinary category).
//   • the enums gain EVENTS / EVENT and the two new tables are made — once;
//   • the school's own "Events" (capitals and spaces don't count) gets the marker and keeps everything;
//   • with none, one is made at the end — star, pink or a far-apart free colour — named Events, or the first free of
//     "School events", "School events 2"… when a built-in already has the name; a restart never makes a second;
//   • the repair moves notices out of New students only — a notice in Events stays.
// Its own database (`…_startup_events_test`), so the shared test database is never touched; dropped at the end.

const base = new URL(TEST_DATABASE_URL);
const DB = `${base.pathname.slice(1).replace(/_test$/, '')}_startup_events_test`;
assertTestDatabase(DB);
const scratch = new URL(TEST_DATABASE_URL);
scratch.pathname = `/${DB}`;
const ROOT = resolve(process.cwd());
const STARTS = 180_000;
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
const categories = () => rows<Category>('SELECT `id`, `name`, `icon`, `color`, `builtIn`, `newNoticesAskConfirm`, `newNoticesNoEnd`, `sortOrder` FROM `StaffNoticeCategory` ORDER BY `sortOrder`, `createdAt`');
const marked = async (builtIn: string) => (await categories()).filter(c => c.builtIn === builtIn);
const noticeCategory = () => rows<{ id: string; categoryId: string }>('SELECT `id`, `categoryId` FROM `StaffNotice` ORDER BY `id`');
const columnType = async (table: string, column: string) => (await rows<{ t: string }>(
  'SELECT `COLUMN_TYPE` AS t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?', [DB, table, column],
))[0]?.t;
const tableExists = async (table: string) => (await rows<{ n: number }>(
  'SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?', [DB, table],
))[0].n === 1;

/** The list as v1.224.0 made it — Events ordinary — changed by `over` (by id; null drops the row). */
type Over = Partial<Omit<Category, 'id'>> | null;
async function listBefore(over: Record<string, Over> = {}, extra: Category[] = []) {
  await conn.query('DELETE FROM `StaffNotice`');
  await conn.query('DELETE FROM `StaffNoticeCategory`');
  const now = new Date('2026-12-01T00:00:00Z');
  const list: Category[] = noticeCategoryRows.map(r => ({
    id: r.id!, name: r.name!, icon: r.icon!, color: r.color!, builtIn: r.builtIn === 'EVENTS' ? null : r.builtIn ?? null,
    newNoticesAskConfirm: r.newNoticesAskConfirm ? 1 : 0, newNoticesNoEnd: r.newNoticesNoEnd ? 1 : 0, sortOrder: r.sortOrder!,
  }));
  const kept = list.flatMap(c => (over[c.id] === null ? [] : [{ ...c, ...over[c.id] }]));
  await conn.query('INSERT INTO `StaffNoticeCategory` (`id`, `name`, `icon`, `color`, `builtIn`, `newNoticesAskConfirm`, `newNoticesNoEnd`, `sortOrder`, `createdAt`, `updatedAt`) VALUES ?', [
    [...kept, ...extra].map(c => [c.id, c.name, c.icon, c.color, c.builtIn, c.newNoticesAskConfirm, c.newNoticesNoEnd, c.sortOrder, now, now]),
  ]);
}
async function notices(list: [id: string, categoryId: string][]) {
  const now = new Date('2026-12-01T00:00:00Z');
  await conn.query('INSERT INTO `StaffNotice` (`id`, `status`, `title`, `body`, `categoryId`, `createdByUserId`, `createdAt`, `updatedAt`) VALUES ?', [
    list.map(([id, categoryId]) => [id, 'POSTED', id, 'Text.', categoryId, 'u-pat', now, now]),
  ]);
}
const ordinary = (id: string, name: string, color: string, sortOrder: number): Category =>
  ({ id, name, icon: 'faStar', color, builtIn: null, newNoticesAskConfirm: 0, newNoticesNoEnd: 0, sortOrder });

beforeAll(async () => {
  const server = new URL(TEST_DATABASE_URL);
  server.pathname = '/';
  conn = await mysql.createConnection({ uri: server.toString(), multipleStatements: true });
  await conn.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn.query(`CREATE DATABASE \`${DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${DB}\``);
  await conn.query(readFileSync(resolve(ROOT, 'src/tests/integration/schema.sql'), 'utf8'));
  // Back to the release before (v1.224.0): the old enums, no school-events tables.
  await conn.query("ALTER TABLE `StaffNoticeCategory` MODIFY `builtIn` ENUM('DEFAULT','SCHOOL_NEWS') NULL");
  await conn.query("ALTER TABLE `StaffNoticeSeen` MODIFY `itemKind` ENUM('NOTICE','SCHOOL_NEWS') NOT NULL");
  await conn.query('DROP TABLE `SchoolEvent`, `SchoolEventHistory`');
}, 120_000);

afterAll(async () => {
  await conn?.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn?.end();
});

describe('Start-up — Events becomes built in for school events', () => {
  it('from the release before, lets the marker and the seen table take the new values and makes the school-events tables', async () => {
    await listBefore();
    expect(await columnType('StaffNoticeCategory', 'builtIn')).toBe("enum('DEFAULT','SCHOOL_NEWS')");
    const log = await startServer();
    expect(await columnType('StaffNoticeCategory', 'builtIn')).toBe("enum('DEFAULT','SCHOOL_NEWS','EVENTS')");
    expect(await columnType('StaffNoticeSeen', 'itemKind')).toBe("enum('NOTICE','SCHOOL_NEWS','EVENT')");
    expect([await tableExists('SchoolEvent'), await tableExists('SchoolEventHistory')]).toEqual([true, true]);
    expect(log).toContain('[migrate] StaffNoticeCategory.builtIn gained EVENTS');
    expect(log).toContain('[migrate] StaffNoticeSeen.itemKind gained EVENT');
    // The starting list's Events got the marker, where it was.
    expect((await marked('EVENTS')).map(c => [c.id, c.name, c.sortOrder])).toEqual([[CAT.events, 'Events', 4]]);
  }, STARTS);

  it('gives the school’s own “ events ” the marker, keeping its name, icon, colour, place, starting values and its 2 notices — and moves a notice out of New students only (AC-EV-18, AC-NB-59)', async () => {
    await listBefore({ [CAT.events]: { name: ' events ', icon: 'faMusic', color: '#d946ef', sortOrder: 2, newNoticesAskConfirm: 1, newNoticesNoEnd: 1 } });
    await notices([['n-concert', CAT.events], ['n-costumes', CAT.events], ['n-general', CAT.general], ['n-in-news', CAT.newStudents]]);
    const log = await startServer();
    expect(await marked('EVENTS')).toEqual([
      { id: CAT.events, name: ' events ', icon: 'faMusic', color: '#d946ef', builtIn: 'EVENTS', newNoticesAskConfirm: 1, newNoticesNoEnd: 1, sortOrder: 2 },
    ]);
    expect(await categories()).toHaveLength(8);
    expect(await noticeCategory()).toEqual([
      { id: 'n-concert', categoryId: CAT.events }, { id: 'n-costumes', categoryId: CAT.events },
      { id: 'n-general', categoryId: CAT.general }, { id: 'n-in-news', categoryId: CAT.general },
    ]);
    expect(log).toContain('[migrate] Notice category " events " is now the built-in Events');
    expect(log).toContain('[migrate] 1 notice(s) had no usable category — given the default');
  }, STARTS);

  it('on a restart changes nothing — no second Events, the enums not altered again, no notice moved', async () => {
    const before = await categories();
    const log = await startServer();
    expect(await categories()).toEqual(before);
    expect(await noticeCategory()).toContainEqual({ id: 'n-concert', categoryId: CAT.events });
    expect(log).not.toContain('gained');
    expect(log).not.toContain('school events');
    expect(log).not.toContain('is now the built-in Events');
    expect(log).not.toContain('had no usable category');
  }, STARTS);

  it('with no category named Events (renamed “School events” earlier), makes a built-in Events at the end with the star and pink; “School events” stays ordinary, and a restart makes no second (AC-EV-18, AC-NB-59)', async () => {
    await listBefore({ [CAT.events]: { name: 'School events', icon: 'faMusic', color: '#d946ef' } });
    await notices([['n-picnic', CAT.events]]);
    const log = await startServer();
    const list = await categories();
    expect(list.at(-1)).toMatchObject({ name: 'Events', icon: 'faStar', color: '#ec4899', builtIn: 'EVENTS', newNoticesAskConfirm: 0, newNoticesNoEnd: 0, sortOrder: 8 });
    expect(list.find(c => c.id === CAT.events)).toMatchObject({ name: 'School events', builtIn: null });
    expect(await noticeCategory()).toEqual([{ id: 'n-picnic', categoryId: CAT.events }]);
    expect(log).toContain('[migrate] Notice category "Events" made (built in for school events)');
    const again = await startServer();
    expect(await categories()).toEqual(list);
    expect(await marked('EVENTS')).toHaveLength(1);
    expect(again).not.toContain('built in for school events');
  }, 2 * STARTS);

  it('with pink taken by another category — capitals or not — gives the new Events the first free far-apart colour, not rose (BR-NB-62)', async () => {
    await listBefore({ [CAT.events]: null }, [ordinary('ncat-fair', 'Book fair', '#EC4899', 8), ordinary('ncat-swim', 'Swimming', '#06b6d4', 9)]);
    await startServer();
    expect(await marked('EVENTS')).toEqual([expect.objectContaining({ name: 'Events', icon: 'faStar', color: '#eab308', sortOrder: 10 })]);
  }, STARTS);

  it('with New students renamed “Events” and no ordinary Events, names the new built-in “School events”; New students keeps “Events” and its marker (AC-NB-59, AC-EV-18)', async () => {
    await listBefore({ [CAT.events]: null, [CAT.newStudents]: { name: 'Events' } });
    await startServer();
    expect((await marked('EVENTS')).map(c => [c.name, c.icon])).toEqual([['School events', 'faStar']]);
    expect((await marked('SCHOOL_NEWS')).map(c => [c.id, c.name])).toEqual([[CAT.newStudents, 'Events']]);
    expect((await marked('DEFAULT')).map(c => c.id)).toEqual([CAT.general]);
  }, STARTS);

  it('with General renamed “Events” and an ordinary “ school EVENTS ”, names the new built-in “School events 2” — never two categories with one name (AC-EV-18)', async () => {
    await listBefore({ [CAT.events]: null, [CAT.general]: { name: 'Events' } }, [ordinary('ncat-school-events', ' school EVENTS ', '#0ea5e9', 8)]);
    await startServer();
    const list = await categories();
    expect((await marked('EVENTS')).map(c => c.name)).toEqual(['School events 2']);
    expect(list.find(c => c.id === CAT.general)).toMatchObject({ name: 'Events', builtIn: 'DEFAULT' });
    expect(list.find(c => c.id === 'ncat-school-events')).toMatchObject({ name: ' school EVENTS ', builtIn: null });
    const keys = list.map(c => c.name.trim().toLowerCase());
    expect(new Set(keys).size).toBe(keys.length);
  }, STARTS);

  it('puts Events back at the end when the marked one is missing (only possible outside the app) — its orphaned notices go to the default (BR-NB-62)', async () => {
    await listBefore();
    await conn.query("ALTER TABLE `StaffNoticeCategory` MODIFY `builtIn` ENUM('DEFAULT','SCHOOL_NEWS','EVENTS') NULL");
    await conn.query("UPDATE `StaffNoticeCategory` SET `builtIn` = 'EVENTS' WHERE `id` = ?", [CAT.events]);
    await notices([['n-sports', CAT.events]]);
    await conn.query('DELETE FROM `StaffNoticeCategory` WHERE `id` = ?', [CAT.events]);
    const log = await startServer();
    expect(await marked('EVENTS')).toEqual([expect.objectContaining({ name: 'Events', icon: 'faStar', color: '#ec4899', sortOrder: 8 })]);
    expect(await noticeCategory()).toEqual([{ id: 'n-sports', categoryId: CAT.general }]);
    expect(log).toContain('[migrate] Notice category "Events" made (built in for school events)');
  }, STARTS);
});
