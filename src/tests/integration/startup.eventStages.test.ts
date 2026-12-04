import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { TEST_DATABASE_URL, assertTestDatabase } from './testDb.js';

// Yearly event planning on the real server start-up (school-events.md BR-EV-34, 39, 40, §15.1; ADR 0024, 0025): `src/server.ts`
// run as the app runs it, against a scratch database shaped like v1.228.0 (the event status still has POSTPONED, the event
// has no month flag, stage, notes or copied-from, and there's no stage list).
//   • the new columns are added and the status is narrowed to Planning / Confirmed / Cancelled (a Postponed event moved to
//     Cancelled first — the move itself is startup.eventStatuses) — once, a restart changes nothing;
//   • the starting stages are made once, only when the list is empty — never again after the school deletes down to one;
//   • every live event (Planning, or Confirmed and not ended) with no stage or an unknown one goes on the first stage; past
//     and cancelled ones are left alone.
// The server runs on the real clock: "past" events are in 2020 and "upcoming" ones in 2099. Its own database
// (`…_startup_stages_test`), dropped at the end.

const base = new URL(TEST_DATABASE_URL);
const DB = `${base.pathname.slice(1).replace(/_test$/, '')}_startup_stages_test`;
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
const columnType = async (table: string, column: string) => (await rows<{ t: string }>(
  'SELECT `COLUMN_TYPE` AS t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?', [DB, table, column],
))[0]?.t;
const stageList = () => rows<{ id: string; name: string; sortOrder: number }>('SELECT `id`, `name`, `sortOrder` FROM `SchoolEventStage` ORDER BY `sortOrder`, `createdAt`');
const stageOf = async () => Object.fromEntries((await rows<{ id: string; stageId: string | null }>('SELECT `id`, `stageId` FROM `SchoolEvent`')).map(e => [e.id, e.stageId]));

/** Events in each state, as v1.228.0 (or a later start) left them. */
async function events(list: [id: string, status: string, day: string, stageId?: string | null][], withStage = true) {
  await conn.query('DELETE FROM `SchoolEvent`');
  const now = new Date('2026-12-01T00:00:00Z');
  for (const [id, status, day, stageId] of list) {
    const cols = ['id', 'status', 'title', 'firstDay', 'lastDay', 'audienceEveryone', 'createdByUserId', 'createdAt', 'updatedAt', ...(withStage ? ['stageId'] : [])];
    const vals = [id, status, id, day, day, 1, 'u-pat', now, now, ...(withStage ? [stageId ?? null] : [])];
    await conn.query(`INSERT INTO \`SchoolEvent\` (${cols.map(c => `\`${c}\``).join(', ')}) VALUES (?)`, [vals]);
  }
}

beforeAll(async () => {
  const server = new URL(TEST_DATABASE_URL);
  server.pathname = '/';
  conn = await mysql.createConnection({ uri: server.toString(), multipleStatements: true });
  await conn.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn.query(`CREATE DATABASE \`${DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${DB}\``);
  await conn.query(readFileSync(resolve(ROOT, 'src/tests/integration/schema.sql'), 'utf8'));
  // Back to the release before (v1.228.0).
  await conn.query("ALTER TABLE `SchoolEvent` MODIFY `status` ENUM('PLANNING','CONFIRMED','POSTPONED','CANCELLED') NOT NULL");
  await conn.query('ALTER TABLE `SchoolEvent` DROP COLUMN `monthOnly`, DROP COLUMN `stageId`, DROP COLUMN `notes`, DROP COLUMN `notesUpdatedAt`, DROP COLUMN `notesUpdatedByName`, DROP COLUMN `copiedFromId`');
  await conn.query('DROP TABLE `SchoolEventStage`');
}, 120_000);

afterAll(async () => {
  await conn?.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn?.end();
});

describe('Start-up — yearly event planning', () => {
  it('from v1.228.0, adds the new columns, narrows the status to three, makes the four starting stages and puts every live event on the first — past and cancelled ones (a Postponed one now Cancelled) left alone (BR-EV-39, 40)', async () => {
    await events([
      ['planning', 'PLANNING', '2099-01-10'], ['postponed', 'POSTPONED', '2020-01-10'], ['upcoming', 'CONFIRMED', '2099-01-10'],
      ['ended', 'CONFIRMED', '2020-01-10'], ['cancelled', 'CANCELLED', '2099-01-10'],
    ], false);
    const log = await startServer();
    expect(await columnType('SchoolEvent', 'status')).toBe("enum('PLANNING','CONFIRMED','CANCELLED')");
    for (const [column, type] of [['monthOnly', 'tinyint(1)'], ['stageId', 'varchar(36)'], ['notes', 'text'], ['notesUpdatedAt', 'datetime(3)'], ['notesUpdatedByName', 'varchar(191)'], ['copiedFromId', 'varchar(36)']]) {
      expect(await columnType('SchoolEvent', column), column).toBe(type);
    }
    const list = await stageList();
    expect(list.map(s => [s.name, s.sortOrder])).toEqual([
      ['Initial planning', 0], ['Program design', 1], ['Student preparation & material readiness', 2], ['Venue preparation', 3],
    ]);
    const first = list[0].id;
    expect(await stageOf()).toEqual({ planning: first, postponed: null, upcoming: first, ended: null, cancelled: null });
    expect((await rows<{ status: string }>("SELECT `status` FROM `SchoolEvent` WHERE `id` = 'postponed'"))[0].status).toBe('CANCELLED');
    expect(log).not.toContain('gained TENTATIVE');
    expect(log).toContain('[migrate] 1 Tentative / Postponed event(s) moved to Planning / Cancelled');
    expect(log).toContain('[migrate] SchoolEvent.status is now Planning / Confirmed / Cancelled');
    expect(log).toContain('[migrate] Event stages created: Initial planning, Program design, Student preparation & material readiness, Venue preparation');
    expect(log).toContain('[migrate] 2 event(s) had no stage — given the first one');
  }, STARTS);

  it('on a restart changes nothing — the status not altered again, no second list, no event moved', async () => {
    const [before, stagesBefore] = [await stageOf(), await stageList()];
    const log = await startServer();
    expect(await stageOf()).toEqual(before);
    expect(await stageList()).toEqual(stagesBefore);
    expect(await columnType('SchoolEvent', 'status')).toBe("enum('PLANNING','CONFIRMED','CANCELLED')");
    expect(log).not.toContain('moved to Planning / Cancelled');
    expect(log).not.toContain('SchoolEvent.status is now');
    expect(log).not.toContain('Event stages created');
    expect(log).not.toContain('had no stage');
  }, STARTS);

  it('never brings back the starting stages after the school deleted down to one, and puts a live event with no stage or a deleted one on that one — leaving past and cancelled ones as they are (BR-EV-39, 40)', async () => {
    const venue = (await stageList()).find(s => s.name === 'Venue preparation')!.id;
    await conn.query('DELETE FROM `SchoolEventStage` WHERE `id` <> ?', [venue]);
    await events([
      ['planning-none', 'PLANNING', '2099-03-01', null], ['planning-deleted', 'PLANNING', '2099-03-01', 'stage-deleted'],
      ['upcoming-kept', 'CONFIRMED', '2099-03-01', venue], ['ended-deleted', 'CONFIRMED', '2020-03-01', 'stage-deleted'],
      ['cancelled-none', 'CANCELLED', '2099-03-01', null], ['overdue-none', 'PLANNING', '2020-03-01', null],
    ]);
    const log = await startServer();
    expect((await stageList()).map(s => s.name)).toEqual(['Venue preparation']);
    expect(await stageOf()).toEqual({
      'planning-none': venue, 'planning-deleted': venue, 'upcoming-kept': venue, 'overdue-none': venue,
      'ended-deleted': 'stage-deleted', 'cancelled-none': null,
    });
    expect(log).not.toContain('Event stages created');
    expect(log).toContain('[migrate] 3 event(s) had no stage — given the first one');
  }, STARTS);

  it('makes the starting list again only if the list is empty (outside the app), on a start', async () => {
    await conn.query('DELETE FROM `SchoolEventStage`');
    const log = await startServer();
    expect((await stageList()).map(s => s.name)).toEqual(['Initial planning', 'Program design', 'Student preparation & material readiness', 'Venue preparation']);
    expect(log).toContain('Event stages created');
  }, STARTS);
});
