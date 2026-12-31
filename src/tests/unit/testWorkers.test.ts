import { describe, it, expect } from 'vitest';
import { testWorkerCount, workerDatabaseName, workerDatabaseUrl, workerNumber, workerUploadRoots } from '../integration/testWorkers.js';

// Backend test files run side by side, each worker on a test database of its own (kindercore_w1_test …), so one file's
// data can never reach a file running at the same time. These are the names and addresses each worker is given.
// With one worker (the test-server runner and CI) everything keeps its original name, as before workers existed.

const BASE = 'mysql://root:root@127.0.0.1:3307/kindercore_test?allowPublicKeyRetrieval=true';
const ROOTS = { public: '/tmp/kc-uploads/public', private: '/tmp/kc-uploads/private' };

describe('Test workers — a test database for each', () => {
  it('runs one file at a time unless TEST_WORKERS asks for more — side by side is opt-in', () => {
    expect(testWorkerCount({})).toBe(1);
    expect(testWorkerCount({ TEST_WORKERS: '4' })).toBe(4);
    expect(testWorkerCount({ TEST_WORKERS: '1' })).toBe(1);
    expect(testWorkerCount({ TEST_WORKERS: '6' })).toBe(6);
  });

  it('refuses a TEST_WORKERS that isn’t a whole number of at least 1, saying what it was', () => {
    for (const bad of ['0', '-2', '2.5', 'four', '']) {
      expect(() => testWorkerCount({ TEST_WORKERS: bad }), bad).toThrow(`TEST_WORKERS must be a whole number of at least 1 — it is "${bad}".`);
    }
  });

  it('names each worker’s database after the test database, still ending in “_test” so it may be emptied', () => {
    expect(workerDatabaseName('kindercore_test', 1, 4)).toBe('kindercore_w1_test');
    expect(workerDatabaseName('kindercore_test', 4, 4)).toBe('kindercore_w4_test');
    expect(workerDatabaseName('kindercore_nbtester_test', 2, 4)).toBe('kindercore_nbtester_w2_test');
  });

  it('keeps the test database’s own name with one worker, so the runner and CI need no new databases', () => {
    expect(workerDatabaseName('kindercore_test', 1, 1)).toBe('kindercore_test');
    expect(workerDatabaseUrl(BASE, 1, 1)).toBe(BASE);
  });

  it('refuses a base database that isn’t a test database — so no worker ever empties dev or production data', () => {
    expect(() => workerDatabaseName('kindercore', 1, 4)).toThrow('Refusing to reset database "kindercore"');
    expect(() => workerDatabaseName('kindercore', 1, 1)).toThrow('Refusing to reset database "kindercore"');
  });

  it('gives each worker the same server, login and options — only the database name changes', () => {
    expect(workerDatabaseUrl(BASE, 3, 4)).toBe('mysql://root:root@127.0.0.1:3307/kindercore_w3_test?allowPublicKeyRetrieval=true');
  });

  it('gives each worker its own upload folders, so one file’s clean-up never deletes another’s photos — and keeps the original ones with one worker', () => {
    expect(workerUploadRoots(ROOTS, 2, 4)).toEqual({ public: '/tmp/kc-uploads/w2/public', private: '/tmp/kc-uploads/w2/private' });
    expect(workerUploadRoots(ROOTS, 1, 1)).toEqual(ROOTS);
  });

  it('reads which worker it is from Vitest, as the first when run outside one — and refuses one with no database made for it', () => {
    expect(workerNumber({ VITEST_POOL_ID: '3' }, 4)).toBe(3);
    expect(workerNumber({}, 4)).toBe(1);
    expect(() => workerNumber({ VITEST_POOL_ID: '5' }, 4)).toThrow('Test worker 5 has no test database: only 4 are made');
  });
});
