import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { testWorkerCount, workerDatabaseUrl, workerNumber, workerUploadRoots } from './testWorkers.js';

// Runs before each test file (vitest.config.ts → setupFiles), before the file's own imports: db/client.ts and the upload
// routes read these when loaded (so nothing here imports testDb.ts, which reads TEST_DATABASE_URL once).
// Test files may run side by side, one per worker (testWorkers.ts, TEST_WORKERS), so each file:
//  - uses its worker's own test database and upload folders, never another worker's; and
//  - starts on an EMPTY database, exactly as when it runs alone. A file never sees what an earlier file in the same
//    worker left behind, so a test that passes alone passes in the full run, whatever order the files run in.

const workers = testWorkerCount(process.env);
const worker = workerNumber(process.env, workers);
// The run's own settings (vitest.config.ts → env), kept aside the first time so a process that runs several files
// never derives a worker's name from one already derived.
process.env.KC_TEST_BASE_URL ??= process.env.TEST_DATABASE_URL!;
process.env.KC_TEST_UPLOAD_ROOT ??= process.env.UPLOAD_ROOT!;
process.env.KC_TEST_PRIVATE_UPLOAD_ROOT ??= process.env.PRIVATE_UPLOAD_ROOT!;
const url = workerDatabaseUrl(process.env.KC_TEST_BASE_URL, worker, workers);
process.env.TEST_DATABASE_URL = url;
process.env.DATABASE_URL = url;
const uploads = workerUploadRoots({ public: process.env.KC_TEST_UPLOAD_ROOT, private: process.env.KC_TEST_PRIVATE_UPLOAD_ROOT }, worker, workers);
process.env.UPLOAD_ROOT = uploads.public;
process.env.PRIVATE_UPLOAD_ROOT = uploads.private;

// Emptied in a process of its own, waited for here: it must finish before the test file loads (emptyTestDatabase.mjs).
execFileSync(process.execPath, [resolve(process.cwd(), 'src/tests/integration/emptyTestDatabase.mjs'), url], { stdio: ['ignore', 'ignore', 'inherit'] });
