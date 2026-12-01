// A transaction that MySQL may pick as a deadlock victim, run again. Two people adding to a short list at the same moment
// (lock the whole list FOR UPDATE, then insert) can deadlock under REPEATABLE READ: each holds a gap lock the other's
// insert needs. MySQL rolls one back; run again, it sees the other's row and answers as the rules say (e.g. a duplicate
// name → 409). Kept at REPEATABLE READ on purpose: under READ COMMITTED a waiting scan can miss a row whose random UUID
// lands before where the scan resumed, and a duplicate name would get through.

const DEADLOCK = 'ER_LOCK_DEADLOCK';
const TRIES = 3;

/** MySQL's deadlock error — straight from mysql2 or wrapped by Drizzle (`cause`). */
export const isDeadlock = (e: unknown): boolean => {
  const err = e as { code?: string; cause?: { code?: string } } | null;
  return err?.code === DEADLOCK || err?.cause?.code === DEADLOCK;
};

/** Runs `transaction`; on a deadlock, runs it again (up to TRIES times in all). Any other error goes straight through. */
export async function retryOnDeadlock<T>(transaction: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await transaction();
    } catch (e) {
      if (attempt >= TRIES || !isDeadlock(e)) throw e;
    }
  }
}
