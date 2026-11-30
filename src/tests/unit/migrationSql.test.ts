import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { isUnknownColumn, savedTimetableRepair, withoutPosition } from '../../db/migrationSql.logic.js';

// Start-up migrations → "ADD COLUMN … AFTER `x`" on an older database where `x` doesn't exist yet
// (production 2026-11-30: "Unknown column 'photoImageId' in 'User'" — the server wouldn't start).

/** Every "ADD COLUMN" step in server.ts, in order: table, column, and the column it's placed after. */
function addColumnSteps() {
  const src = readFileSync(resolve(process.cwd(), 'src/server.ts'), 'utf8').replace(/\\`/g, '`');
  const steps: { table: string; column: string; after: string | null; sql: string }[] = [];
  for (const m of src.matchAll(/`(ALTER TABLE `(\w+)` ADD COLUMN `(\w+)`[^\n]*?)`,/g)) {
    steps.push({ table: m[2], column: m[3], after: m[1].match(/AFTER `(\w+)`\s*$/)?.[1] ?? null, sql: m[1] });
  }
  return steps;
}

describe('Start-up migrations — a column placed after one that isn’t there yet', () => {
  it('can take the position off a step, leaving the column itself unchanged', () => {
    expect(withoutPosition('ALTER TABLE `User` ADD COLUMN `displayName` VARCHAR(60) NULL AFTER `photoImageId`'))
      .toBe('ALTER TABLE `User` ADD COLUMN `displayName` VARCHAR(60) NULL');
    expect(withoutPosition('ALTER TABLE `User` ADD COLUMN `x` INT NULL after `y`  ')).toBe('ALTER TABLE `User` ADD COLUMN `x` INT NULL');
    // No position, or "AFTER" only inside a default / comment: nothing to take off
    expect(withoutPosition('ALTER TABLE `Subject` ADD COLUMN `branchId` VARCHAR(36) NULL')).toBeNull();
    expect(withoutPosition("ALTER TABLE `T` ADD COLUMN `note` VARCHAR(20) DEFAULT 'AFTER `x` is fine' NOT NULL")).toBeNull();
  });

  it('retries only for MySQL’s “Unknown column” error — never for anything else', () => {
    expect(isUnknownColumn({ code: 'ER_BAD_FIELD_ERROR', errno: 1054 })).toBe(true);
    expect(isUnknownColumn({ errno: 1054 })).toBe(true);
    expect(isUnknownColumn({ code: 'ER_BAD_FIELD_ERROR' })).toBe(true);
    expect(isUnknownColumn({ code: 'ER_DUP_FIELDNAME', errno: 1060 })).toBe(false); // already there — skipped elsewhere
    expect(isUnknownColumn({ code: 'ER_NO_SUCH_TABLE', errno: 1146 })).toBe(false);
    expect(isUnknownColumn(null)).toBe(false);
    expect(isUnknownColumn(undefined)).toBe(false);
  });

  it('adds a user’s photo before the display name that is placed after it (the production failure)', () => {
    const steps = addColumnSteps();
    const at = (t: string, c: string) => steps.findIndex(s => s.table === t && s.column === c);
    expect(steps.length).toBeGreaterThan(100); // the list was really read
    expect(at('User', 'photoImageId')).toBeGreaterThanOrEqual(0);
    expect(at('User', 'photoImageId')).toBeLessThan(at('User', 'displayName'));
  });

  it('every step placed after a column added only later can still run — the runner retries it without its position', () => {
    const steps = addColumnSteps();
    expect(steps.filter(s => s.after).length).toBeGreaterThan(10); // the positions were really read
    const relyOnLater = steps.filter((s, i) => s.after && steps.some((l, j) => j > i && l.table === s.table && l.column === s.after));
    for (const s of relyOnLater) {
      const plain = withoutPosition(s.sql);
      expect(plain, s.sql).not.toBeNull();
      expect(plain, s.sql).not.toMatch(/AFTER/i);
      expect(plain, s.sql).toContain(`ADD COLUMN \`${s.column}\``);
    }
    // …and the runner in server.ts really does that retry
    const src = readFileSync(resolve(process.cwd(), 'src/server.ts'), 'utf8');
    expect(src).toMatch(/isUnknownColumn\(e\)\s*\?\s*withoutPosition\(sql\)/);
  });
});

describe('Start-up migrations — a SavedTimetable table that keeps its blocks in `data`', () => {
  // Production's table (2026-11-30): made outside this code, blocks in `data` LONGTEXT NOT NULL, no `blocks`.
  const production = ['id', 'name', 'data', 'createdAt', 'updatedAt', 'status', 'publishedAt', 'publishAt', 'branchId'];

  it('adds `blocks`, copies whatever in `data` is valid, fills the rest with an empty list, then requires it — and makes `data` optional', () => {
    expect(savedTimetableRepair(production)).toEqual([
      'ALTER TABLE `SavedTimetable` ADD COLUMN `blocks` JSON NULL AFTER `name`',
      'UPDATE `SavedTimetable` SET `blocks` = `data` WHERE JSON_VALID(`data`)',
      'UPDATE `SavedTimetable` SET `blocks` = JSON_ARRAY() WHERE `blocks` IS NULL',
      'ALTER TABLE `SavedTimetable` MODIFY `blocks` JSON NOT NULL',
      'ALTER TABLE `SavedTimetable` MODIFY `data` LONGTEXT NULL',
    ]);
    expect(savedTimetableRepair(production.map(c => c.toUpperCase()))).toHaveLength(5); // column names in any case
  });

  it('once `blocks` is there, only keeps `data` optional; a table without `data` (ours) is left alone', () => {
    expect(savedTimetableRepair([...production, 'blocks'])).toEqual(['ALTER TABLE `SavedTimetable` MODIFY `data` LONGTEXT NULL']);
    expect(savedTimetableRepair(['id', 'name', 'blocks', 'status', 'branchId'])).toEqual([]);
    expect(savedTimetableRepair([])).toEqual([]); // no table at all
  });
});
