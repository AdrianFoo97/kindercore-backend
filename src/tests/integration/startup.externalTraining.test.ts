import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { TEST_DATABASE_URL, assertTestDatabase } from './testDb.js';
import { signIn } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';
import { recentSemesters, semesterOn } from '../../services/payIncentives.logic.js';

// External training on release day (external-training.md BR-TRN-7, 12; AC-TRN-1, 16; ADR 0095 §1, §2, §5, §7), on the
// real server start-up: `src/server.ts` run as the app runs it, against a scratch database shaped like the release before
// — `TrainingCompletion` without `source`, `proofId` or `attendedOn`, no proof or history tables, the course list stored
// without frequency, positions or allowance tick, and an access catalog without "Manage the training list" or "Record
// staff training".
//   • first start — Ann's Grow my pay required training reads exactly as before (the same courses, Done marks and
//     minimum), every Done mark recorded before reads as ticked by the school, and the stored list isn't rewritten;
//     every custom role with the HR module and "See pay & salaries" gets both new functions, and no other role does;
//   • a later start — nothing is granted again: a role given HR and pay after the release doesn't get them.
// Its own database (`…_startup_training_test`), so the shared test database is never touched; dropped at the end.

const base = new URL(TEST_DATABASE_URL);
const DB = `${base.pathname.slice(1).replace(/_test$/, '')}_startup_training_test`;
assertTestDatabase(DB);
const scratch = new URL(TEST_DATABASE_URL);
scratch.pathname = `/${DB}`;
const ROOT = resolve(process.cwd());
const STARTS = 180_000;
const NOW = new Date('2026-12-20T00:00:00Z');
const CURRENT = semesterOn();
const [, LAST] = recentSemesters(CURRENT);
let conn: mysql.Connection;

/** The `required_training` setting exactly as the release before stores it. */
const LEGACY = {
  allowanceSen: 10000, minOptional: 1, courses: [
    { id: 'c-first-aid', name: 'First aid & CPR', mandatory: true },
    { id: 'c-phonics', name: 'Phonics', mandatory: false },
    { id: 'c-old', name: 'Old workshop', mandatory: false, removed: true },
    { id: 'c-montessori', name: 'Montessori', mandatory: false },
  ],
};
/** Done marks as the release before wrote them (no source, proof or date attended). */
const DONE = [
  { teacherId: 't-ann', courseId: 'c-first-aid', semester: CURRENT },
  { teacherId: 't-ann', courseId: 'c-old', semester: CURRENT }, // a removed course done this semester: shown as history
  { teacherId: 't-ann', courseId: 'c-phonics', semester: LAST }, // last semester's: not done this semester
  { teacherId: 't-bob', courseId: 'c-phonics', semester: CURRENT }, // someone else's
];

const freePort = () => new Promise<number>(done => {
  const s = createServer();
  s.listen(0, '127.0.0.1', () => { const { port } = s.address() as { port: number }; s.close(() => done(port)); });
});

/** Starts the real server against the scratch database; resolves once start-up has finished, with a way to stop it. */
function startServer(port: number): Promise<{ log: () => string; stop: () => Promise<void> }> {
  return new Promise((done, fail) => {
    const child: ChildProcess = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
      cwd: ROOT, env: { ...process.env, DATABASE_URL: scratch.toString(), PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let log = '';
    let settled = false;
    const stop = () => new Promise<void>(stopped => {
      if (child.exitCode !== null) return stopped();
      child.once('exit', () => stopped());
      child.kill();
    });
    const settle = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) { child.kill(); fail(error); } else done({ log: () => log, stop });
    };
    const timer = setTimeout(() => settle(new Error(`The server didn't start in time:\n${log}`)), 150_000);
    const read = (chunk: Buffer) => {
      log += chunk.toString();
      if (log.includes('Server running')) settle();
      else if (log.includes('Failed to run migrations')) settle(new Error(`Migrations failed:\n${log}`));
    };
    child.stdout!.on('data', read);
    child.stderr!.on('data', read);
    child.on('exit', code => { if (!log.includes('Server running')) settle(new Error(`The server stopped (${code}):\n${log}`)); });
  });
}

const rows = async <T>(sql: string, args: unknown[] = []) => (await conn.query(sql, args))[0] as T[];
const viewsOf = async (roleId: string) => (await rows<{ view: string }>('SELECT `view` FROM `AuthRoleView` WHERE `authRoleId` = ? ORDER BY `view`', [roleId])).map(r => r.view);
const role = async (id: string, modules: string[], views: string[]) => {
  await conn.query('INSERT INTO `AuthRole` (`id`, `name`, `sortOrder`, `createdAt`, `updatedAt`) VALUES (?, ?, 0, ?, ?)', [id, id, NOW, NOW]);
  for (const m of modules) await conn.query('INSERT INTO `AuthRoleModule` (`id`, `authRoleId`, `module`, `createdAt`) VALUES (?, ?, ?, ?)', [`${id}-${m}`, id, m, NOW]);
  for (const v of views) await conn.query('INSERT INTO `AuthRoleView` (`id`, `authRoleId`, `view`, `createdAt`) VALUES (?, ?, ?, ?)', [`${id}-${v}`, id, v, NOW]);
};
const columnExists = async (table: string, column: string) => (await rows<{ n: number }>(
  'SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?', [DB, table, column]))[0].n > 0;

beforeAll(async () => {
  const server = new URL(TEST_DATABASE_URL);
  server.pathname = '/';
  conn = await mysql.createConnection({ uri: server.toString(), multipleStatements: true });
  await conn.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn.query(`CREATE DATABASE \`${DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${DB}\``);
  await conn.query(readFileSync(resolve(ROOT, 'src/tests/integration/schema.sql'), 'utf8'));
  // Back to the release before (schema.sql may already be dumped after the release).
  for (const t of ['TrainingProof', 'TrainingProofFile', 'TrainingHistory']) await conn.query(`DROP TABLE IF EXISTS \`${t}\``);
  for (const c of ['source', 'proofId', 'attendedOn']) {
    if (await columnExists('TrainingCompletion', c)) await conn.query(`ALTER TABLE \`TrainingCompletion\` DROP COLUMN \`${c}\``);
  }
  await conn.query("DELETE FROM `AuthView` WHERE `key` IN ('HR_TRAINING_LIST_MANAGE', 'HR_TRAINING_RECORD')");

  await conn.query('INSERT INTO `Position` (`positionId`, `name`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?)', ['P-TCH', 'Teacher', NOW, NOW]);
  for (const [id, name] of [['t-ann', 'Ann Tan'], ['t-bob', 'Bob Ong']]) {
    await conn.query('INSERT INTO `Teacher` (`id`, `name`, `color`, `positionId`, `branchIds`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, name, '#7c3aed', 'P-TCH', JSON.stringify(['br-1']), NOW, NOW]);
  }
  const ann = await activeUser({ id: 'u-ann', email: 'ann@kindertech.test', name: 'Ann Tan', role: 'USER', teacherId: 't-ann' });
  await conn.query('INSERT INTO `User` (`id`, `email`, `name`, `passwordHash`, `role`, `activated`, `teacherId`, `createdAt`, `updatedAt`) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)',
    [ann.id, ann.email, ann.name, ann.passwordHash, ann.role, ann.teacherId, NOW, NOW]);
  await conn.query('INSERT INTO `SystemSetting` (`id`, `key`, `value`, `updatedAt`) VALUES (?, ?, ?, ?)', ['ss-training', 'required_training', JSON.stringify(LEGACY), NOW]);
  for (const d of DONE) {
    await conn.query('INSERT INTO `TrainingCompletion` (`teacherId`, `courseId`, `semester`, `recordedBy`, `recordedAt`) VALUES (?, ?, ?, ?, ?)',
      [d.teacherId, d.courseId, d.semester, 'u-hana', NOW]);
  }

  await role('r-hr-pay', ['HR'], ['HR_SEE_ALL_STAFF', 'HR_SEE_PAY']); // HR with pay: gets both
  await role('r-hr', ['HR'], ['HR_SEE_ALL_STAFF']); // HR without pay: gets neither
  await role('r-pay-no-hr', ['FINANCE'], ['HR_SEE_PAY']); // pay without the HR module: gets neither
  await role('r-records-already', ['HR'], ['HR_SEE_PAY', 'HR_TRAINING_RECORD']); // already records: gets the list, once
}, 120_000);

// Dropping a whole database can take longer than vitest's 10 s hook default when the machine is busy.
afterAll(async () => {
  await conn?.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await conn?.end();
}, 120_000);

describe('Start-up — external training on release day (ADR 0095)', () => {
  it('reads Ann’s required training on Grow my pay exactly as before the release — the same courses, Done marks and minimum — and every Done mark recorded before reads as ticked by the school, with the stored list left as it was', async () => {
    const port = await freePort();
    const server = await startServer(port);
    try {
      const ann = await signIn(`http://127.0.0.1:${port}`, 'ann@kindertech.test', PASSWORD);
      const res = await ann.call('GET', '/api/teachers/t-ann/pay-incentives');
      expect(res.status).toBe(200);
      expect({
        semester: res.body.semester, allowanceSen: res.body.allowanceSen, minOptional: res.body.minOptional,
        courses: (res.body.courses as { id: string; name: string; mandatory: boolean; removed: boolean }[])
          .map(({ id, name, mandatory, removed }) => ({ id, name, mandatory, removed })),
        completedCourseIds: res.body.completedCourseIds,
      }).toEqual({
        semester: CURRENT, allowanceSen: 10000, minOptional: 1,
        courses: [
          { id: 'c-first-aid', name: 'First aid & CPR', mandatory: true, removed: false },
          { id: 'c-phonics', name: 'Phonics', mandatory: false, removed: false },
          { id: 'c-old', name: 'Old workshop', mandatory: false, removed: true },
          { id: 'c-montessori', name: 'Montessori', mandatory: false, removed: false },
        ],
        completedCourseIds: ['c-first-aid', 'c-old'],
      });
    } finally {
      await server.stop();
    }
    const done = await rows<{ teacherId: string; courseId: string; semester: string; recordedBy: string; source: string; proofId: string | null; attendedOn: string | null }>(
      'SELECT `teacherId`, `courseId`, `semester`, `recordedBy`, `source`, `proofId`, `attendedOn` FROM `TrainingCompletion` ORDER BY `teacherId`, `courseId`');
    expect(done).toEqual([
      { teacherId: 't-ann', courseId: 'c-first-aid', semester: CURRENT, recordedBy: 'u-hana', source: 'TICK', proofId: null, attendedOn: null },
      { teacherId: 't-ann', courseId: 'c-old', semester: CURRENT, recordedBy: 'u-hana', source: 'TICK', proofId: null, attendedOn: null },
      { teacherId: 't-ann', courseId: 'c-phonics', semester: LAST, recordedBy: 'u-hana', source: 'TICK', proofId: null, attendedOn: null },
      { teacherId: 't-bob', courseId: 'c-phonics', semester: CURRENT, recordedBy: 'u-hana', source: 'TICK', proofId: null, attendedOn: null },
    ]);
    // Nothing is rewritten: the course list is stored exactly as it was (ADR 0095 §1).
    const [setting] = await rows<{ value: unknown }>("SELECT `value` FROM `SystemSetting` WHERE `key` = 'required_training'");
    expect(typeof setting.value === 'string' ? JSON.parse(setting.value) : setting.value).toEqual(LEGACY);
  }, STARTS);

  it('gives “Manage the training list” and “Record staff training” to every custom role with the HR module and “See pay & salaries” — and to no other — and adds both to the catalog', async () => {
    expect(await viewsOf('r-hr-pay')).toEqual(['HR_SEE_ALL_STAFF', 'HR_SEE_PAY', 'HR_TRAINING_LIST_MANAGE', 'HR_TRAINING_RECORD']);
    expect(await viewsOf('r-records-already')).toEqual(['HR_SEE_PAY', 'HR_TRAINING_LIST_MANAGE', 'HR_TRAINING_RECORD']);
    expect(await viewsOf('r-hr')).toEqual(['HR_SEE_ALL_STAFF']);
    expect(await viewsOf('r-pay-no-hr')).toEqual(['HR_SEE_PAY']);
    expect((await rows<{ key: string }>("SELECT `key` FROM `AuthView` WHERE `key` IN ('HR_TRAINING_LIST_MANAGE', 'HR_TRAINING_RECORD') ORDER BY `key`")).map(r => r.key))
      .toEqual(['HR_TRAINING_LIST_MANAGE', 'HR_TRAINING_RECORD']);
  });

  it('grants nothing on a later start — a role given HR and “See pay & salaries” after the release doesn’t get the two training functions', async () => {
    await role('r-late', ['HR'], ['HR_SEE_PAY']);
    const server = await startServer(await freePort());
    await server.stop();
    expect(await viewsOf('r-late')).toEqual(['HR_SEE_PAY']);
    expect(await viewsOf('r-hr-pay')).toEqual(['HR_SEE_ALL_STAFF', 'HR_SEE_PAY', 'HR_TRAINING_LIST_MANAGE', 'HR_TRAINING_RECORD']);
  }, STARTS);
});
