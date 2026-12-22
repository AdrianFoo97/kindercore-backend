import { describe, it, expect, beforeAll, afterAll, afterEach } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createServer, type Socket } from 'node:net';
import { resolve } from 'node:path';
import mysql from 'mysql2/promise';
import { TEST_DATABASE_URL, assertTestDatabase } from './testDb.js';

// The server listens at once and holds requests until start-up has finished (Hostinger logs an error when an app hasn't
// called listen() within 3 seconds, and the migrations take longer; SECURITY.md, ARCHITECTURE.md). On the real start-up:
// `src/server.ts` is run as the app runs it, against a scratch database built from schema.sql. To keep start-up from
// finishing until the test says so, the test holds a write lock on the `User` table, which the migrations wait for.
//   • "Listening…" is logged while the migrations are still waiting; a request sent then waits, and once the lock goes
//     and start-up finishes, gets its normal answer (GET /api/health → 200).
//   • a start-up that fails answers the waiting request 503, and the process exits with 1, as before. For this one the
//     server is pointed at a stand-in “database” that accepts the connection and says nothing, then hangs up when the
//     test says so — so start-up is waiting, then fails, at moments the test chooses.
// Its own database (`…_startup_listen_test`), so the shared test database is never touched; dropped at the end.

const base = new URL(TEST_DATABASE_URL);
const DB = `${base.pathname.slice(1).replace(/_test$/, '')}_startup_listen_test`;
assertTestDatabase(DB);
const scratch = new URL(TEST_DATABASE_URL);
scratch.pathname = `/${DB}`;
const ROOT = resolve(process.cwd());
let admin: mysql.Connection;
let holder: mysql.Connection | null = null;
let child: ChildProcess | null = null;

/** A port nobody is using now. */
const freePort = () => new Promise<number>((done, fail) => {
  const s = createServer().once('error', fail).listen(0, '127.0.0.1', () => {
    const { port } = s.address() as { port: number };
    s.close(() => done(port));
  });
});

/** Starts the real server; `log()` is what it has written so far, `exited` its exit code. */
function startServer(port: number, databaseUrl = scratch.toString()) {
  const proc = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    cwd: ROOT, env: { ...process.env, DATABASE_URL: databaseUrl, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  child = proc;
  let out = '';
  proc.stdout!.on('data', (c: Buffer) => { out += c.toString(); });
  proc.stderr!.on('data', (c: Buffer) => { out += c.toString(); });
  const exited = new Promise<number | null>(done => proc.on('exit', code => done(code)));
  return { log: () => out, exited };
}

/** Waits until `check` is true, or fails with what was logged. */
async function until(check: () => boolean | Promise<boolean>, what: string, log: () => string, ms = 120_000) {
  const end = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}:\n${log()}`);
    await new Promise(r => setTimeout(r, 50));
  }
}

/** The server's query waiting for the `User` lock, if it has got that far. */
const waitingQuery = async () => {
  const [rows] = await admin.query(
    'SELECT `ID` AS id FROM information_schema.PROCESSLIST WHERE `DB` = ? AND `STATE` LIKE ? AND `ID` <> ?',
    [DB, '%lock%', holder?.threadId ?? 0],
  ) as unknown as [{ id: number }[]];
  return rows[0]?.id ?? null;
};

/** Holds a write lock on `User` from a connection of the test's own. */
async function holdUserTable() {
  holder = await mysql.createConnection({ uri: scratch.toString() });
  await holder.query('LOCK TABLES `User` WRITE');
}
async function releaseUserTable() {
  if (!holder) return;
  await holder.query('UNLOCK TABLES').catch(() => {});
  await holder.end().catch(() => {});
  holder = null;
}

/** A request sent now; resolves with its status (0 when the connection breaks) and the log at the moment it was answered. */
const request = (port: number, log: () => string) =>
  fetch(`http://127.0.0.1:${port}/api/health`).then(r => ({ status: r.status, logThen: log() }), () => ({ status: 0, logThen: log() }));

beforeAll(async () => {
  const server = new URL(TEST_DATABASE_URL);
  server.pathname = '/';
  admin = await mysql.createConnection({ uri: server.toString(), multipleStatements: true });
  await admin.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await admin.query(`CREATE DATABASE \`${DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await admin.query(`USE \`${DB}\``);
  await admin.query(readFileSync(resolve(ROOT, 'src/tests/integration/schema.sql'), 'utf8'));
}, 120_000);
afterEach(async () => {
  await releaseUserTable();
  child?.kill();
  child = null;
});
afterAll(async () => {
  await admin?.query(`DROP DATABASE IF EXISTS \`${DB}\``);
  await admin?.end();
});

describe('Start-up — the server listens at once and holds requests until it is ready', () => {
  it('logs “Listening…” while the migrations still wait, holds a request sent then, and answers it normally once start-up has finished', async () => {
    await holdUserTable();
    const port = await freePort();
    const { log } = startServer(port);
    await until(() => log().includes('[backend] Listening on port'), '“Listening on port”', log);
    // Listening, and the migrations haven't got past their first table.
    await until(async () => (await waitingQuery()) !== null, 'the migration waiting on the User table', log);
    expect(log()).not.toContain('Server running');

    let answered: { status: number; logThen: string } | null = null;
    const pending = request(port, log).then(r => { answered = r; return r; });
    // Held: no answer while start-up hasn't finished.
    await new Promise(r => setTimeout(r, 1500));
    expect(answered).toBeNull();

    await releaseUserTable();
    const r = await pending;
    expect(r.status).toBe(200);
    // Answered only after start-up had finished.
    expect(r.logThen).toContain('Server running');
    expect(log().indexOf('[backend] Listening on port')).toBeLessThan(log().indexOf('Server running'));
  }, 180_000);

  it('answers a request held during a start-up that fails with 503, and exits with 1 as before', async () => {
    // A stand-in database: takes the connection, never answers, and hangs up when told.
    const sockets: Socket[] = [];
    const silent = createServer(sock => { sockets.push(sock); sock.on('error', () => {}); });
    const dbPort = await new Promise<number>(done => silent.listen(0, '127.0.0.1', () => done((silent.address() as { port: number }).port)));
    try {
      const port = await freePort();
      const { log, exited } = startServer(port, `mysql://root:root@127.0.0.1:${dbPort}/${DB}`);
      await until(() => log().includes('[backend] Listening on port'), '“Listening on port”', log);
      await until(() => sockets.length > 0, 'the server connecting to its database', log);

      let answered = false;
      const pending = request(port, log).then(r => { answered = true; return r; });
      await new Promise(r => setTimeout(r, 1000));
      expect(answered).toBe(false);
      // Start-up fails: the database hangs up.
      for (const sock of sockets) sock.destroy();
      const r = await pending;
      expect(r.status).toBe(503);
      expect(await exited).toBe(1);
      expect(log()).toContain('[migrate] Failed to run migrations');
      expect(log()).not.toContain('Server running');
    } finally {
      for (const sock of sockets) sock.destroy();
      await new Promise(done => silent.close(() => done(null)));
    }
  }, 180_000);
});
