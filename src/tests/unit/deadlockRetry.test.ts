import { describe, it, expect, vi } from 'vitest';
import { isDeadlock, retryOnDeadlock } from '../../db/deadlockRetry.js';

// Running a transaction again when MySQL picks it as a deadlock victim (two people adding to a short list at the same
// moment): a deadlock is retried — up to 3 runs in all — whether mysql2 reports it or Drizzle wraps it; any other error
// goes straight through, never retried.

const deadlock = () => Object.assign(new Error('Deadlock found when trying to get lock'), { code: 'ER_LOCK_DEADLOCK' });
/** As Drizzle throws it: "Failed query: …" with the MySQL error on `cause`. */
const wrappedDeadlock = () => Object.assign(new Error('Failed query: select … for update'), { cause: deadlock() });

describe('Running a transaction again after a deadlock', () => {
  it('runs a transaction again when it lost a deadlock, and returns what the second run gives', async () => {
    const run = vi.fn().mockRejectedValueOnce(deadlock()).mockResolvedValueOnce('saved');
    await expect(retryOnDeadlock(run)).resolves.toBe('saved');
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('recognises a deadlock Drizzle wrapped (the MySQL error only on its cause) and runs again', async () => {
    const run = vi.fn().mockRejectedValueOnce(wrappedDeadlock()).mockResolvedValueOnce('saved');
    await expect(retryOnDeadlock(run)).resolves.toBe('saved');
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('gives up after 3 runs that all deadlock, passing the deadlock on', async () => {
    const run = vi.fn().mockRejectedValue(deadlock());
    await expect(retryOnDeadlock(run)).rejects.toMatchObject({ code: 'ER_LOCK_DEADLOCK' });
    expect(run).toHaveBeenCalledTimes(3);
  });

  it('never runs again after any other error — it goes straight through', async () => {
    const other = Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' });
    const run = vi.fn().mockRejectedValue(other);
    await expect(retryOnDeadlock(run)).rejects.toBe(other);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('runs again when MariaDB refuses a locking read of a row changed since the transaction began (ER_CHECKREAD), straight or wrapped (ADR 0049)', async () => {
    const checkRead = () => Object.assign(new Error('Record has changed since last read'), { code: 'ER_CHECKREAD' });
    for (const refused of [checkRead(), Object.assign(new Error('Failed query: select … for update'), { cause: checkRead() })]) {
      const run = vi.fn().mockRejectedValueOnce(refused).mockResolvedValueOnce('saved');
      await expect(retryOnDeadlock(run)).resolves.toBe('saved');
      expect(run).toHaveBeenCalledTimes(2);
    }
  });

  it('tells a deadlock from anything else — nothing thrown, a plain error or another MySQL code isn’t one', () => {
    expect(isDeadlock(deadlock())).toBe(true);
    expect(isDeadlock(wrappedDeadlock())).toBe(true);
    for (const e of [null, undefined, new Error('boom'), { code: 'ER_LOCK_WAIT_TIMEOUT' }, { cause: null }, 'ER_LOCK_DEADLOCK']) expect(isDeadlock(e), String(e)).toBe(false);
  });
});
