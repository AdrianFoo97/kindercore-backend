import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'fs';
import path from 'path';

// Test and production run MariaDB; dev and these tests run MySQL 8. Drizzle's `.for('share')` writes `FOR SHARE`, which
// MySQL accepts and MariaDB refuses as a syntax error (ER_PARSE_ERROR 1064) — so a shared lock passes every test here and
// fails on the test site. Every locked read uses `.for('update')` instead (ADR 0040). Nothing else in the suite reaches
// MariaDB, so this reads the source.

// Tests run from the kindercore-backend folder.
const SRC = path.resolve('src');
const sourceFiles = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(e => {
  const full = path.join(dir, e.name);
  if (e.isDirectory()) return e.name === 'tests' ? [] : sourceFiles(full);
  return /\.(ts|js|mjs|cjs)$/.test(e.name) ? [full] : [];
});

describe('Database locks — only what MariaDB (test and production) understands', () => {
  it('never takes a shared lock (`.for(\'share\')`), which MariaDB refuses', () => {
    const files = sourceFiles(SRC);
    expect(files.length).toBeGreaterThan(50); // it really read the app
    const found = files.flatMap(f => readFileSync(f, 'utf8').split('\n')
      .map((line, i) => (/\.for\(\s*['"`]share['"`]/.test(line) ? `${path.relative(SRC, f)}:${i + 1}` : null))
      .filter((x): x is string => x !== null));
    expect(found).toEqual([]);
  });

  // ADR 0050: the hosting's MariaDB defaults to READ COMMITTED, where "lock, check, then insert" takes no gap locks. Only
  // `lockedTransaction` asks for REPEATABLE READ — a transaction that calls the deadlock retry by hand would pass every test
  // here (MySQL 8 defaults to REPEATABLE READ) and let two at once through on the test site.
  it('runs every "lock, check, then insert" transaction through lockedTransaction — the deadlock retry is called nowhere else', () => {
    const files = sourceFiles(SRC);
    expect(files.length).toBeGreaterThan(50); // it really read the app
    const allowed = new Set(['db/lockedTransaction.ts', 'db/deadlockRetry.ts']);
    const callers = files.flatMap(f => readFileSync(f, 'utf8').split('\n')
      .map((line, i) => (/\bretryOnDeadlock\s*(<[^>]*>)?\s*\(/.test(line) ? path.relative(SRC, f).split(path.sep).join('/') + `:${i + 1}` : null))
      .filter((x): x is string => x !== null));
    expect(callers.some(c => c.startsWith('db/lockedTransaction.ts:'))).toBe(true); // the helper itself is found
    expect(callers.filter(c => !allowed.has(c.slice(0, c.lastIndexOf(':'))))).toEqual([]);
  });
});
