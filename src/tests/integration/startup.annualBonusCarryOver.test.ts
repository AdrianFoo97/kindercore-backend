import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { TEST_DATABASE_URL, assertTestDatabase } from './testDb.js';

// The annual bonus published on its own (ADR 0090; pay-pools.md BR-POOL-44, 51), on the real server start-up: `src/server.ts`
// run as the app runs it, against a scratch database shaped like the release before — one joint publish table
// (ProfitSharePublication, holding the team pool and the annual bonus together), no AnnualBonusPublication table, and an
// access catalog with "Publish profit sharing" but no "Publish the annual bonus".
//   • first start — the new table is made; every joint row, publishes and take-backs alike, is copied into it (its bonus
//     amount, hit, suggestion, reason, who and when, and the joint row it came from), so each month's bonus state is its
//     joint state on the day; every custom role holding "Publish profit sharing" also gets "Publish the annual bonus";
//     the joint rows are left exactly as they were; no bell is sent;
//   • a later start — nothing is copied again: a team pool published after the split stays the team pool's only, and a
//     role given "Publish profit sharing" after the split doesn't get the bonus (only an Admin grants it, ADR 0085).
// Its own database (`…_startup_bonus_test`), so the shared test database is never touched; dropped at the end.

const base = new URL(TEST_DATABASE_URL);
const DB = `${base.pathname.slice(1).replace(/_test$/, '')}_startup_bonus_test`;
assertTestDatabase(DB);
const scratch = new URL(TEST_DATABASE_URL);
scratch.pathname = `/${DB}`;
const ROOT = resolve(process.cwd());
const STARTS = 180_000;
const NOW = new Date('2026-12-20T00:00:00Z');
let conn: mysql.Connection;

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
  });
}

const rows = async <T>(sql: string, args: unknown[] = []) => (await conn.query(sql, args))[0] as T[];

/** A joint publish or take-back, as the release before wrote it. */
type Joint = {
  id: string; month: number; action: 'PUBLISHED' | 'UNPUBLISHED'; pool: string | null; bonus: string | null; hit: number | null;
  suggestedHit?: number | null; suggestedPool?: string | null; suggestedBonus?: string | null; reason?: string | null; at: string;
};
const joint = (r: Joint) => conn.query(
  'INSERT INTO `ProfitSharePublication` (`id`, `year`, `month`, `action`, `poolAmount`, `annualBonusAmount`, `hit`, `suggestedHit`, `suggestedPoolAmount`, `suggestedAnnualBonusAmount`, `reason`, `byUserId`, `byName`, `createdAt`) VALUES (?, 2026, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  [r.id, r.month, r.action, r.pool, r.bonus, r.hit, r.suggestedHit ?? null, r.suggestedPool ?? null, r.suggestedBonus ?? null, r.reason ?? null, 'u-fiona', 'Fiona Finance', new Date(r.at)]);
const JOINT: Joint[] = [
  // May: published together, hit, with no suggestion kept (as on dev, BR-POOL-51).
  { id: 'j-may', month: 4, action: 'PUBLISHED', pool: '2424.00', bonus: '1212.00', hit: 1, at: '2026-12-23T03:00:00Z' },
  // June: published as missed — nothing in either.
  { id: 'j-jun', month: 5, action: 'PUBLISHED', pool: '0.00', bonus: '0.00', hit: 0, suggestedHit: 0, suggestedPool: '0.00', suggestedBonus: '0.00', at: '2026-12-23T03:05:00Z' },
  // July: published, then taken back.
  { id: 'j-jul-1', month: 6, action: 'PUBLISHED', pool: '900.00', bonus: '450.00', hit: 1, suggestedHit: 1, suggestedPool: '900.00', suggestedBonus: '450.00', at: '2026-12-23T03:10:00Z' },
  { id: 'j-jul-2', month: 6, action: 'UNPUBLISHED', pool: null, bonus: null, hit: null, reason: 'Costs were entered twice', at: '2026-12-24T03:10:00Z' },
  // August: published as hit against a missed suggestion, with a reason.
  { id: 'j-aug', month: 7, action: 'PUBLISHED', pool: '1500.00', bonus: '300.00', hit: 1, suggestedHit: 0, suggestedPool: '0.00', suggestedBonus: '0.00', reason: 'Late invoice counted', at: '2026-12-26T03:00:00Z' },
];
/** The copy of a joint row, as the bonus table should hold it. */
const bonusCopyOf = (r: Joint) => ({
  id_from: r.id, year: 2026, month: r.month, action: r.action, amount: r.bonus, hit: r.hit, suggestedHit: r.suggestedHit ?? null,
  suggestedAmount: r.suggestedBonus ?? null, reason: r.reason ?? null, byUserId: 'u-fiona', byName: 'Fiona Finance', createdAt: new Date(r.at).toISOString(),
});
type BonusRow = { id: string; copiedFromId: string | null; year: number; month: number; action: string; amount: string | null; hit: number | null;
  suggestedHit: number | null; suggestedAmount: string | null; reason: string | null; byUserId: string; byName: string; createdAt: Date };
const bonusRows = async () => (await rows<BonusRow>('SELECT * FROM `AnnualBonusPublication` ORDER BY `createdAt`, `copiedFromId`'))
  .map(r => ({
    id_from: r.copiedFromId, year: r.year, month: r.month, action: r.action, amount: r.amount, hit: r.hit === null ? null : Number(r.hit),
    suggestedHit: r.suggestedHit === null ? null : Number(r.suggestedHit), suggestedAmount: r.suggestedAmount, reason: r.reason,
    byUserId: r.byUserId, byName: r.byName, createdAt: new Date(r.createdAt).toISOString(),
  }));
const jointCount = async () => (await rows<{ n: number }>('SELECT COUNT(*) AS n FROM `ProfitSharePublication`'))[0].n;
const viewsOf = async (roleId: string) => (await rows<{ view: string }>('SELECT `view` FROM `AuthRoleView` WHERE `authRoleId` = ? ORDER BY `view`', [roleId])).map(r => r.view);
const role = async (id: string, name: string, views: string[]) => {
  await conn.query('INSERT INTO `AuthRole` (`id`, `name`, `sortOrder`, `createdAt`, `updatedAt`) VALUES (?, ?, 0, ?, ?)', [id, name, NOW, NOW]);
  for (const v of views) await conn.query('INSERT INTO `AuthRoleView` (`id`, `authRoleId`, `view`, `createdAt`) VALUES (?, ?, ?, ?)', [`${id}-${v}`, id, v, NOW]);
};
const tableExists = async (name: string) => (await rows<{ n: number }>(
  'SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?', [DB, name]))[0].n > 0;

beforeAll(async () => {
  const server = new URL(TEST_DATABASE_URL);
  server.pathname = '/';
  conn = await mysql.createConnection({ uri: server.toString(), multipleStatements: true });
  await conn.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn.query(`CREATE DATABASE \`${DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${DB}\``);
  await conn.query(readFileSync(resolve(ROOT, 'src/tests/integration/schema.sql'), 'utf8'));
  // Back to the release before: no bonus table, and the access catalog with only "Publish profit sharing".
  await conn.query('DROP TABLE IF EXISTS `AnnualBonusPublication`');
  await conn.query('INSERT INTO `AuthView` (`id`, `key`, `label`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?)',
    ['v-profit', 'ANALYSIS_PROFIT_PUBLISH', 'Publish profit sharing', NOW, NOW]);
  for (const r of JOINT) await joint(r);
  // Two custom roles: one publishes profit sharing, one only reads Analysis.
  await role('r-money', 'Money team', ['ANALYSIS_PROFIT_PUBLISH']);
  await role('r-reader', 'Report reader', ['OPERATION_INCIDENT_MANAGE']);
}, 120_000);

afterAll(async () => {
  await conn?.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn?.end();
});

describe('Start-up — the annual bonus published on its own (ADR 0090)', () => {
  it('copies every joint publish and take-back into the bonus table, so each month’s bonus is as it was — May hit at RM 1,212.00, June missed, July taken back, August as chosen with its reason', async () => {
    await startServer();
    expect(await tableExists('AnnualBonusPublication')).toBe(true);
    expect(await bonusRows()).toEqual(JOINT.map(bonusCopyOf));
    // Each copy is a row of its own, not the joint row's id.
    const ids = (await rows<{ id: string }>('SELECT `id` FROM `AnnualBonusPublication`')).map(r => r.id);
    expect(ids.filter(id => JOINT.some(j => j.id === id))).toEqual([]);
    // The joint rows stay exactly as written — the team pool's history still shows their bonus.
    expect(await jointCount()).toBe(JOINT.length);
    expect((await rows<{ annualBonusAmount: string }>('SELECT `annualBonusAmount` FROM `ProfitSharePublication` WHERE `id` = ?', ['j-may']))[0].annualBonusAmount).toBe('1212.00');
  }, STARTS);

  it('gives “Publish the annual bonus” to every custom role that publishes profit sharing — and to no other — and adds it to the catalog', async () => {
    expect(await viewsOf('r-money')).toEqual(['ANALYSIS_BONUS_PUBLISH', 'ANALYSIS_PROFIT_PUBLISH']);
    expect(await viewsOf('r-reader')).toEqual(['OPERATION_INCIDENT_MANAGE']);
    expect((await rows<{ key: string }>('SELECT `key` FROM `AuthView` WHERE `key` = ?', ['ANALYSIS_BONUS_PUBLISH'])).map(r => r.key)).toEqual(['ANALYSIS_BONUS_PUBLISH']);
  });

  it('sends nobody a bell for the copied months', async () => {
    expect((await rows<{ n: number }>("SELECT COUNT(*) AS n FROM `Notification` WHERE `kind` LIKE '%BONUS%' OR `title` LIKE '%bonus%'"))[0].n).toBe(0);
  });

  it('copies nothing on a later start — a team pool published after the split stays the pool’s, and a role given “Publish profit sharing” later doesn’t get the bonus', async () => {
    await joint({ id: 'j-sep', month: 8, action: 'PUBLISHED', pool: '700.00', bonus: null, hit: 1, suggestedHit: 1, suggestedPool: '700.00', at: '2027-01-03T03:00:00Z' });
    await role('r-late', 'Late publisher', ['ANALYSIS_PROFIT_PUBLISH']);
    const before = await bonusRows();
    await startServer();
    expect(await bonusRows()).toEqual(before);
    expect(before).toHaveLength(JOINT.length);
    expect(await viewsOf('r-late')).toEqual(['ANALYSIS_PROFIT_PUBLISH']);
    expect(await viewsOf('r-money')).toEqual(['ANALYSIS_BONUS_PUBLISH', 'ANALYSIS_PROFIT_PUBLISH']);
  }, STARTS);
});
