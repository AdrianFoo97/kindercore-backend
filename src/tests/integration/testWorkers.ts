// Backend test files run side by side in several worker processes. Each worker gets a test database of its own
// (`kindercore_w1_test` …, made by globalSetup.ts) and upload folders of its own (set by workerSetup.ts), so a file
// running in one worker can never see, or delete, another's data. vitest.config.ts runs at most testWorkerCount() at once.
// With ONE worker (the default; the test-server runner and CI) everything keeps its original name — `kindercore_test`
// and the run's own upload folders — so those run exactly as before workers existed.
// No imports from the app here: vitest.config.ts reads this file too.

type Env = Record<string, string | undefined>;
export interface UploadRoots { public: string; private: string }

/** How many test files run at once: TEST_WORKERS (opt-in), or 1 — one at a time on kindercore_test, as before workers. */
export function testWorkerCount(env: Env): number {
  const raw = env.TEST_WORKERS;
  if (raw === undefined) return 1;
  const count = Number(raw);
  if (raw.trim() === '' || !Number.isInteger(count) || count < 1) {
    throw new Error(`TEST_WORKERS must be a whole number of at least 1 — it is "${raw}".`);
  }
  return count;
}

/** `kindercore_test` → `kindercore_w2_test`; the name itself with one worker. Only a `_test` database may be emptied. */
export function workerDatabaseName(baseName: string, worker: number, workers: number): string {
  if (!baseName.endsWith('_test')) {
    throw new Error(`Refusing to reset database "${baseName}" — test databases must end in "_test".`);
  }
  return workers === 1 ? baseName : `${baseName.slice(0, -'_test'.length)}_w${worker}_test`;
}

/** The base test URL with the worker's database: same server, login and options. */
export function workerDatabaseUrl(baseUrl: string, worker: number, workers: number): string {
  const url = new URL(baseUrl);
  url.pathname = `/${workerDatabaseName(url.pathname.slice(1), worker, workers)}`;
  return url.toString();
}

/** The worker's own public and private upload folders, beside the run's; the run's own with one worker. */
export function workerUploadRoots(roots: UploadRoots, worker: number, workers: number): UploadRoots {
  if (workers === 1) return roots;
  const inWorker = (root: string) => root.replace(/[\\/]([^\\/]+)$/, `/w${worker}/$1`);
  return { public: inWorker(roots.public), private: inWorker(roots.private) };
}

/** Which worker this process is (Vitest's VITEST_POOL_ID, 1 to `workers`); 1 outside Vitest. */
export function workerNumber(env: Env, workers: number): number {
  const worker = Number(env.VITEST_POOL_ID ?? 1);
  if (!Number.isInteger(worker) || worker < 1 || worker > workers) {
    throw new Error(`Test worker ${env.VITEST_POOL_ID} has no test database: only ${workers} are made (testWorkers.ts, TEST_WORKERS).`);
  }
  return worker;
}
