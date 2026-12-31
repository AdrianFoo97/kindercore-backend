import os from 'os';
import path from 'path';
import { defineConfig } from 'vitest/config';
import { testWorkerCount } from './src/tests/integration/testWorkers';

// TEST_WORKERS=N runs N test files side by side (default 1 = one at a time, as before).
const TEST_WORKERS = testWorkerCount(process.env);

// Integration tests (src/tests/integration) run against a real MySQL test
// database — see src/tests/integration/testDb.ts. DATABASE_URL is pointed
// at it here, before any test imports db/client.ts, so app code under test
// connects to the test DB and never to the dev/production one.
const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'mysql://root:root@127.0.0.1:3307/kindercore_test?allowPublicKeyRetrieval=true';

// Tests get their own upload folders, never the app's: a clean-up that deletes files no row knows reads the TEST
// database, so pointed at the real folder it would delete real photos (ADR 0054, row 6).
const TEST_UPLOADS = path.join(os.tmpdir(), 'kindercore-test-uploads');

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    globalSetup: ['./src/tests/integration/globalSetup.ts'],
    // JWT_SECRET: login signs real tokens; tests verify them with the same key.
    env: {
      DATABASE_URL: TEST_DATABASE_URL, TEST_DATABASE_URL, JWT_SECRET: 'test-jwt-secret',
      UPLOAD_ROOT: path.join(TEST_UPLOADS, 'public'), PRIVATE_UPLOAD_ROOT: path.join(TEST_UPLOADS, 'private'),
    },
    // Default (TEST_WORKERS unset or 1): one file at a time on one database, exactly as before.
    // TEST_WORKERS > 1: files run side by side, each worker on its own database and upload folders, emptied before each
    // file (workerSetup.ts), with longer test and hook time limits for the busier machine (no check is weaker).
    fileParallelism: TEST_WORKERS > 1,
    poolOptions: { forks: { maxForks: TEST_WORKERS, minForks: 1 } },
    ...(TEST_WORKERS > 1
      ? { setupFiles: ['./src/tests/integration/workerSetup.ts'], testTimeout: 20_000, hookTimeout: 60_000 }
      : {}),
    // Each test file in its own process, not a worker thread: pdf.js (P&L
    // import) loads a native module that crashes the run when a worker
    // thread shuts down. Separate processes exit cleanly.
    pool: 'forks',
  },
});
