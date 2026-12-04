import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { TEST_DATABASE_URL, assertTestDatabase } from './testDb.js';
import { POSTPONED_REASON } from '../../db/migrationSql.logic.js';

// Event statuses simplified, on the real server start-up (school-events.md §15.1; ADR 0025): `src/server.ts` run as the
// app runs it, against a scratch database shaped like v1.229.0 — the status still lists TENTATIVE and POSTPONED, with
// events in both and staff's seen rows for them.
//   • a Tentative event goes back to Planning: what staff were told (announced, changedFrom, lastToldAt) and its seen rows
//     go — staff no longer see it;
//   • a Postponed event becomes Cancelled: its reason kept (none → "Postponed — new date to come."), its dates, times and
//     place back to what staff were told when that can be read, cancelled now, on the board until its told last day or
//     today when that has passed;
//   • each gets one STATUS_SIMPLIFIED history line with no actor, and a version step; other events are left alone;
//   • then the status is narrowed to Planning / Confirmed / Cancelled — once: a second start changes nothing.
// The server runs on the real clock: "past" told days are in 2020, "future" ones in 2099. Its own database
// (`…_startup_statuses_test`), dropped at the end.

const base = new URL(TEST_DATABASE_URL);
const DB = `${base.pathname.slice(1).replace(/_test$/, '')}_startup_statuses_test`;
assertTestDatabase(DB);
const scratch = new URL(TEST_DATABASE_URL);
scratch.pathname = `/${DB}`;
const ROOT = resolve(process.cwd());
const STARTS = 180_000;
const V1_229_STATUS = "ENUM('PLANNING','CONFIRMED','POSTPONED','CANCELLED','TENTATIVE')";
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
const statusType = async () => (await rows<{ t: string }>(
  "SELECT `COLUMN_TYPE` AS t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'SchoolEvent' AND COLUMN_NAME = 'status'", [DB],
))[0]?.t;
/** Malaysia's date now ('YYYY-MM-DD'). */
const malaysiaToday = () => new Date(Date.now() + 8 * 3_600_000).toISOString().slice(0, 10);

type EventRow = {
  id: string; status: string; firstDay: string; lastDay: string; startMinute: number | null; endMinute: number | null; place: string | null;
  monthOnly: number; announced: unknown; changedFrom: unknown; lastToldAt: Date | null; reason: string | null; cancelledAt: Date | null;
  boardUntil: string | null; version: number; stageId: string | null;
};
const eventRows = async () => Object.fromEntries((await rows<EventRow>(
  "SELECT `id`, `status`, DATE_FORMAT(`firstDay`, '%Y-%m-%d') AS firstDay, DATE_FORMAT(`lastDay`, '%Y-%m-%d') AS lastDay, `startMinute`, `endMinute`, `place`, `monthOnly`, `announced`, `changedFrom`, `lastToldAt`, `reason`, `cancelledAt`, DATE_FORMAT(`boardUntil`, '%Y-%m-%d') AS boardUntil, `version`, `stageId` FROM `SchoolEvent`",
)).map(e => [e.id, e]));
const historyRows = () => rows<{ eventId: string; kind: string; byUserId: string | null; byName: string | null; detail: any }>(
  'SELECT `eventId`, `kind`, `byUserId`, `byName`, `detail` FROM `SchoolEventHistory` ORDER BY `eventId`, `at`');
const seenRows = async () => (await rows<{ itemId: string; teacherId: string }>(
  "SELECT `itemId`, `teacherId` FROM `StaffNoticeSeen` WHERE `itemKind` = 'EVENT' ORDER BY `itemId`, `teacherId`")).map(s => `${s.itemId} ${s.teacherId}`);

const NOW = new Date('2026-11-20T02:00:00Z');
const VENUE = 'stage-venue';
/** What staff were told of a dated event (ADR 0022 `announced`). */
const told = (firstDay: string, lastDay = firstDay, over: object = {}) => ({ firstDay, lastDay, startMinute: 540, endMinute: 720, place: 'Hall', ...over });

/** One event as v1.229.0 left it; `announced` / `changedFrom` given as JSON text (or raw SQL text for a non-object). */
async function event(id: string, status: string, over: Record<string, unknown> = {}) {
  const row: Record<string, unknown> = {
    id, status, title: id, firstDay: '2099-03-01', lastDay: '2099-03-01', startMinute: null, endMinute: null, place: null, monthOnly: 0,
    audienceEveryone: 1, announced: null, changedFrom: null, lastToldAt: null, reason: null, confirmedAt: null, cancelledAt: null, boardUntil: null,
    version: 3, createdByUserId: 'u-pat', createdAt: NOW, updatedAt: NOW, stageId: VENUE, ...over,
  };
  for (const k of ['announced', 'changedFrom']) if (row[k] && typeof row[k] === 'object') row[k] = JSON.stringify(row[k]);
  const cols = Object.keys(row);
  await conn.query(`INSERT INTO \`SchoolEvent\` (${cols.map(c => `\`${c}\``).join(', ')}) VALUES (?)`, [cols.map(c => row[c])]);
}
const seen = (itemId: string, teacherId: string) => conn.query(
  "INSERT INTO `StaffNoticeSeen` (`id`, `itemKind`, `itemId`, `teacherId`, `seenAt`) VALUES (?, 'EVENT', ?, ?, ?)", [`seen-${itemId}-${teacherId}`, itemId, teacherId, NOW]);

beforeAll(async () => {
  const server = new URL(TEST_DATABASE_URL);
  server.pathname = '/';
  // Times read and written as UTC, as the app's own pool does (db/client.ts) — so the move's cancelledAt can be compared.
  conn = await mysql.createConnection({ uri: server.toString(), multipleStatements: true, timezone: '+00:00' });
  await conn.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn.query(`CREATE DATABASE \`${DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${DB}\``);
  await conn.query(readFileSync(resolve(ROOT, 'src/tests/integration/schema.sql'), 'utf8'));
  // Back to v1.229.0: the status with Tentative and Postponed.
  await conn.query(`ALTER TABLE \`SchoolEvent\` MODIFY \`status\` ${V1_229_STATUS} NOT NULL`);
  // The school's own stage list (one stage), so no starting list is made and a stage name can be checked.
  await conn.query('INSERT INTO `SchoolEventStage` (`id`, `name`, `sortOrder`, `createdAt`, `updatedAt`) VALUES (?, ?, 0, ?, ?)', [VENUE, 'Venue preparation', NOW, NOW]);

  // Tentative: shown to staff as "Date to be confirmed", moved once (Changed), seen by two.
  await event('tentative', 'TENTATIVE', {
    firstDay: '2099-11-01', lastDay: '2099-11-30', monthOnly: 1, place: 'Hall',
    announced: { firstDay: '2099-11-01', lastDay: '2099-11-30', startMinute: null, endMinute: null, place: 'Hall', monthOnly: true },
    changedFrom: { firstDay: '2099-10-01', lastDay: '2099-10-31', startMinute: null, endMinute: null, place: null, monthOnly: true }, lastToldAt: NOW,
  });
  await seen('tentative', 't-anna');
  await seen('tentative', 't-ben');
  // Postponed with a reason, its new dates saved but not told: staff were told 10–11 January 2099, 9 AM, in the Hall.
  await event('postponed-told', 'POSTPONED', {
    reason: 'Haze', firstDay: '2099-02-01', lastDay: '2099-02-03', startMinute: 600, endMinute: null, place: 'Field', confirmedAt: NOW, lastToldAt: NOW,
    announced: told('2099-01-10', '2099-01-11'),
  });
  await seen('postponed-told', 't-anna');
  // Postponed with no reason, told dates long past.
  await event('postponed-past', 'POSTPONED', {
    firstDay: '2099-05-05', lastDay: '2099-05-05', confirmedAt: NOW, lastToldAt: NOW, announced: told('2020-05-01'), stageId: null,
  });
  // Postponed with nothing told to read (never possible in the app — the migration must still go on) and a blank reason.
  await event('postponed-untold', 'POSTPONED', { reason: '   ', firstDay: '2020-06-01', lastDay: '2020-06-02', place: 'Gym' });
  // Postponed whose told dates were stored as a JSON string, not an object: unreadable, so its stored dates are kept.
  await event('postponed-odd', 'POSTPONED', { reason: 'Rain', firstDay: '2099-07-07', lastDay: '2099-07-08', place: 'Gym' });
  await conn.query("UPDATE `SchoolEvent` SET `announced` = CAST('\"sometime\"' AS JSON) WHERE `id` = 'postponed-odd'");
  // Left alone: Planning, Confirmed (with a seen row), Cancelled.
  await event('planning', 'PLANNING');
  await event('confirmed', 'CONFIRMED', { place: 'Hall', confirmedAt: NOW, lastToldAt: NOW, announced: told('2099-03-01', '2099-03-01', { startMinute: null, endMinute: null }) });
  await seen('confirmed', 't-anna');
  await event('cancelled', 'CANCELLED', { reason: 'Flood', cancelledAt: NOW, boardUntil: '2099-03-01' });
}, 120_000);

afterAll(async () => {
  await conn?.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn?.end();
});

describe('Start-up — event statuses simplified (ADR 0025)', () => {
  let before: Awaited<ReturnType<typeof eventRows>>;
  let log = '';
  /** Malaysia's date just before and just after the start — the migration's 'today' is one of them. */
  let days: string[] = [];

  it('from v1.229.0, moves a Tentative event back to Planning — what staff were told and its seen rows gone, nothing else changed (§15.1)', async () => {
    before = await eventRows();
    const dayBefore = malaysiaToday();
    log = await startServer();
    days = [dayBefore, malaysiaToday()];
    const after = await eventRows();
    expect(after.tentative).toMatchObject({
      status: 'PLANNING', announced: null, changedFrom: null, lastToldAt: null, version: 4,
      firstDay: '2099-11-01', lastDay: '2099-11-30', monthOnly: 1, place: 'Hall', stageId: VENUE, reason: null, cancelledAt: null, boardUntil: null,
    });
    expect(await seenRows()).toEqual(['confirmed t-anna', 'postponed-told t-anna']);
    expect(log).toContain('[migrate] 5 Tentative / Postponed event(s) moved to Planning / Cancelled');
  }, STARTS);

  it('moves a Postponed event to Cancelled with its reason, its dates, times and place back to what staff were told, on the board until its told last day (§15.1)', async () => {
    const e = (await eventRows())['postponed-told'];
    expect(e).toMatchObject({
      status: 'CANCELLED', reason: 'Haze', firstDay: '2099-01-10', lastDay: '2099-01-11', startMinute: 540, endMinute: 720, place: 'Hall', monthOnly: 0,
      boardUntil: '2099-01-11', version: 4, stageId: VENUE,
    });
    expect(e.cancelledAt).toBeInstanceOf(Date);
    expect(Math.abs(e.cancelledAt!.getTime() - Date.now())).toBeLessThan(STARTS);
    // What staff were told is kept as it was — the board shows it as told.
    expect(e.announced).toEqual(told('2099-01-10', '2099-01-11'));
  });

  it('gives a Postponed event with no reason “Postponed — new date to come.”, and keeps one whose told last day has passed on the board only until the end of today (§15.1)', async () => {
    const after = await eventRows();
    expect(after['postponed-past']).toMatchObject({ status: 'CANCELLED', reason: POSTPONED_REASON, firstDay: '2020-05-01', lastDay: '2020-05-01', place: 'Hall' });
    expect(after['postponed-untold']).toMatchObject({
      status: 'CANCELLED', reason: POSTPONED_REASON, firstDay: '2020-06-01', lastDay: '2020-06-02', place: 'Gym', startMinute: null, announced: null,
    });
    for (const id of ['postponed-past', 'postponed-untold']) expect(days, id).toContain(after[id].boardUntil);
  });

  it('keeps the stored dates of a Postponed event whose told dates can’t be read — and still starts (§15.1)', async () => {
    expect((await eventRows())['postponed-odd']).toMatchObject({
      status: 'CANCELLED', reason: 'Rain', firstDay: '2099-07-07', lastDay: '2099-07-08', place: 'Gym', boardUntil: '2099-07-08', version: 4,
    });
  });

  it('writes one “statuses simplified” history line for each moved event, with no one named — and none for the rest (§15.1)', async () => {
    const lines = await historyRows();
    expect(lines.map(h => [h.eventId, h.kind, h.byUserId, h.byName, h.detail])).toEqual([
      ['postponed-odd', 'STATUS_SIMPLIFIED', null, null, { from: 'POSTPONED', to: 'CANCELLED', reason: 'Rain', stage: 'Venue preparation' }],
      ['postponed-past', 'STATUS_SIMPLIFIED', null, null, { from: 'POSTPONED', to: 'CANCELLED', reason: POSTPONED_REASON }],
      ['postponed-told', 'STATUS_SIMPLIFIED', null, null, { from: 'POSTPONED', to: 'CANCELLED', reason: 'Haze', stage: 'Venue preparation' }],
      ['postponed-untold', 'STATUS_SIMPLIFIED', null, null, { from: 'POSTPONED', to: 'CANCELLED', reason: POSTPONED_REASON, stage: 'Venue preparation' }],
      ['tentative', 'STATUS_SIMPLIFIED', null, null, { from: 'TENTATIVE', to: 'PLANNING' }],
    ]);
  });

  it('leaves Planning, Confirmed and Cancelled events as they were, and narrows the status to Planning, Confirmed and Cancelled (§15.1)', async () => {
    const after = await eventRows();
    for (const id of ['planning', 'confirmed', 'cancelled']) expect(after[id], id).toEqual(before[id]);
    expect(await statusType()).toBe("enum('PLANNING','CONFIRMED','CANCELLED')");
    expect(log).toContain('[migrate] SchoolEvent.status is now Planning / Confirmed / Cancelled');
  });

  it('on a second start changes nothing — no event moved, no history line, no seen row taken, the status left as it is', async () => {
    const [events, lines, seenNow] = [await eventRows(), await historyRows(), await seenRows()];
    const again = await startServer();
    expect(await eventRows()).toEqual(events);
    expect(await historyRows()).toEqual(lines);
    expect(await seenRows()).toEqual(seenNow);
    expect(await statusType()).toBe("enum('PLANNING','CONFIRMED','CANCELLED')");
    expect(again).not.toContain('moved to Planning / Cancelled');
    expect(again).not.toContain('SchoolEvent.status is now');
  }, STARTS);
});
