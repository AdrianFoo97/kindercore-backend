import { sql } from 'drizzle-orm';
import { db } from '../../db/client.js';

// For tests of two people acting at the same moment: the test holds a row's lock in its own transaction, sends the other
// person's request, and lets go only once that request is really waiting — so the order is certain, not a matter of luck.

/** Resolves once `request` waits for a lock in the test database — or has finished without ever waiting. */
export async function waitingOrDone(request: Promise<unknown>): Promise<void> {
  let done = false;
  const ended = () => { done = true; };
  request.then(ended, ended);
  for (let i = 0; i < 400 && !done; i++) {
    const [rows] = await db.execute(sql`
      SELECT COUNT(*) AS n FROM performance_schema.data_locks WHERE OBJECT_SCHEMA = DATABASE() AND LOCK_STATUS = 'WAITING'`) as unknown as [{ n: number }[]];
    if (Number(rows[0].n) > 0) return;
    await new Promise(r => setTimeout(r, 25));
  }
  if (!done) throw new Error('The request neither waited for the lock nor finished.');
}
