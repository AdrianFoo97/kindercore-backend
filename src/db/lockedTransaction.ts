import { db } from './client.js';
import { retryOnDeadlock } from './deadlockRetry.js';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * A transaction that locks rows to check them before it writes ("lock the list, then insert"; a count under a range
 * lock). It asks for REPEATABLE READ itself, whatever the server's default: Hostinger's MariaDB runs READ COMMITTED, which
 * takes none of the gap locks these checks rely on. Run again on a deadlock or MariaDB's snapshot refusal (ADR 0021).
 */
export const lockedTransaction = <T>(work: (tx: Tx) => Promise<T>): Promise<T> =>
  retryOnDeadlock(() => db.transaction(work, { isolationLevel: 'repeatable read' }));
