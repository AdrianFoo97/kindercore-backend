import os from 'os';
import path from 'path';
import { defineConfig } from 'vitest/config';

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
    // Test files share one database — run them one at a time so one
    // file's resetTables() can't wipe another's fixtures mid-test.
    fileParallelism: false,
    // Each test file in its own process, not a worker thread: pdf.js (P&L
    // import) loads a native module that crashes the run when a worker
    // thread shuts down. Separate processes exit cleanly.
    pool: 'forks',
  },
});
