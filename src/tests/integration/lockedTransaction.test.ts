import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { sql } from 'drizzle-orm';
import { pool } from '../../db/client.js';
import { lockedTransaction } from '../../db/lockedTransaction.js';
import { pointsRequests } from '../../db/schema.js';
import { resetTables } from './testDb.js';

// ADR 0050: the test site's MariaDB (and probably production's) runs READ COMMITTED, which takes no gap locks — so "lock
// the list, then insert" and a request limit counted under a range lock (ADR 0021, 0049) would let two at once both
// through. `lockedTransaction` asks for REPEATABLE READ for its own transaction, whatever the session's default.
//
// Dev and this test database run MySQL 8 at REPEATABLE READ, so every connection in the app's pool is switched to READ
// COMMITTED here first — as on the hosting — and switched back afterwards.
//
// Inside a transaction MySQL 8's @@transaction_isolation shows the session's default, not the running transaction's level,
// so the level is read from performance_schema.events_transactions_current, and the gap lock itself from data_locks.

type Row = Record<string, unknown>;
const rowsOf = async (q: Promise<unknown>) => ((await q) as [Row[]])[0];

/**
 * Every connection the pool can hold — its id and session default — after setting that default to `level`, if given.
 * Taking all of them at once reaches each one, as the pool has no more.
 */
async function pooledConnections(level?: 'READ COMMITTED' | 'REPEATABLE READ') {
  const limit = (pool as unknown as { pool: { config: { connectionLimit: number } } }).pool.config.connectionLimit;
  const conns = await Promise.all(Array.from({ length: limit }, () => pool.getConnection()));
  try {
    if (level) for (const c of conns) await c.query(`SET SESSION TRANSACTION ISOLATION LEVEL ${level}`);
    return await Promise.all(conns.map(async c => {
      const [rows] = await c.query('SELECT CONNECTION_ID() AS id, @@SESSION.transaction_isolation AS level') as unknown as [Row[]];
      return { id: Number(rows[0].id), level: String(rows[0].level) };
    }));
  } finally {
    for (const c of conns) c.release();
  }
}

const NOW = new Date('2026-12-22T02:00:00Z');
const request = (id: string) => ({
  id, requesterUserId: 'u-mei', requesterTeacherId: 't-mei', requesterName: 'Mei Ling', teacherId: 't-ai', ruleId: 'rule-love',
  ruleLabel: 'Love children', note: 'Stayed with a crying child.', status: 'WAITING' as const, sentMonth: '2026-12', createdAt: NOW, updatedAt: NOW,
});
const theRange = sql`SELECT id FROM PointsRequest
  WHERE requesterTeacherId = 't-mei' AND teacherId = 't-ai' AND ruleId = 'rule-love' AND sentMonth = '2026-12' FOR UPDATE`;

beforeEach(async () => {
  await resetTables(pointsRequests);
  const defaults = await pooledConnections('READ COMMITTED');
  expect(defaults.map(d => d.level)).toEqual(defaults.map(() => 'READ-COMMITTED'));
});
afterAll(async () => {
  await resetTables(pointsRequests);
  await pooledConnections('REPEATABLE READ');
  await pool.end();
});

describe('A locked transaction runs at REPEATABLE READ even where the database defaults to READ COMMITTED (ADR 0050)', () => {
  it('runs at REPEATABLE READ and takes the gap lock on an empty range, on a connection whose default is READ COMMITTED — and leaves that connection at READ COMMITTED afterwards', async () => {
    const seen = await lockedTransaction(async tx => {
      await tx.execute(theRange);
      const [me] = await rowsOf(tx.execute(sql`SELECT CONNECTION_ID() AS id, @@SESSION.transaction_isolation AS sessionLevel`));
      const [running] = await rowsOf(tx.execute(sql`
        SELECT ISOLATION_LEVEL AS level FROM performance_schema.events_transactions_current WHERE THREAD_ID = PS_CURRENT_THREAD_ID()`));
      const gapLocks = await rowsOf(tx.execute(sql`
        SELECT LOCK_DATA AS data FROM performance_schema.data_locks
        WHERE OBJECT_SCHEMA = DATABASE() AND OBJECT_NAME = 'PointsRequest' AND LOCK_TYPE = 'RECORD'
          AND THREAD_ID = PS_CURRENT_THREAD_ID() AND LOCK_MODE NOT LIKE '%REC_NOT_GAP%'`));
      return { id: Number(me.id), sessionLevel: String(me.sessionLevel), level: String(running.level), gapLocks: gapLocks.length };
    });
    expect(seen.sessionLevel).toBe('READ-COMMITTED'); // the connection it ran on really defaults to READ COMMITTED
    expect(seen.level).toBe('REPEATABLE READ');
    expect(seen.gapLocks).toBeGreaterThan(0); // the empty range is locked against inserts — READ COMMITTED takes none
    const after = (await pooledConnections()).find(d => d.id === seen.id);
    expect(after?.level).toBe('READ-COMMITTED'); // only that one transaction: the connection went back to its default
  });

  it('lets only one of two sends at the same moment through a limit of 1 when the database defaults to READ COMMITTED — the other is refused, never one too many', async () => {
    // Both read the (empty) range before either inserts, so the order is certain, not luck: under READ COMMITTED both
    // would see 0 and both insert. Here their gap locks block each other's insert; the database rolls one back, it runs
    // again (retryOnDeadlock), finds the other's request and refuses.
    let arrived = 0;
    let open!: () => void;
    const bothRead = new Promise<void>(r => { open = r; });
    const timeOut = new Promise<void>(r => setTimeout(r, 5_000)); // never wait for ever if one is blocked on its read
    const send = (id: string) => lockedTransaction(async tx => {
      const mine = await rowsOf(tx.execute(theRange));
      if (++arrived === 2) open();
      await Promise.race([bothRead, timeOut]);
      if (mine.length >= 1) return 'refused';
      await tx.insert(pointsRequests).values(request(id));
      return 'sent';
    });
    const answers = await Promise.all([send('req-a'), send('req-b')]);
    expect(answers.sort()).toEqual(['refused', 'sent']);
    expect(await rowsOf(pool.query('SELECT id FROM PointsRequest'))).toHaveLength(1);
  }, 30_000);
});
