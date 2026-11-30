// Start-up migrations → the "ADD COLUMN … AFTER `x`" steps. AFTER only sets where the column sits in the table
// (cosmetic). On an older database `x` may not exist yet — it's added by a later step — and MySQL then refuses
// the whole step ("Unknown column 'x'"), which stopped production starting (2026-11-30). Such a step is retried
// without its position: the column is still added, just at the end. Pure, unit-tested.

const AFTER = /\s+AFTER\s+`\w+`\s*$/i;

/** The step without its "AFTER `x`" position, or null when it has none. */
export function withoutPosition(sql: string): string | null {
  return AFTER.test(sql) ? sql.replace(AFTER, '') : null;
}

/**
 * A SavedTimetable table made outside this code (found on production, 2026-11-30) holds its blocks in `data`
 * (LONGTEXT NOT NULL) instead of `blocks` (JSON). The steps that bring it in line — none when it already has
 * `blocks`. Anything valid in `data` is copied; `data` is kept but made optional (the app never fills it).
 */
export function savedTimetableRepair(columns: string[]): string[] {
  const has = new Set(columns.map(c => c.toLowerCase()));
  if (!has.has('data')) return [];
  const steps: string[] = [];
  if (!has.has('blocks')) {
    steps.push(
      'ALTER TABLE `SavedTimetable` ADD COLUMN `blocks` JSON NULL AFTER `name`',
      'UPDATE `SavedTimetable` SET `blocks` = `data` WHERE JSON_VALID(`data`)',
      'UPDATE `SavedTimetable` SET `blocks` = JSON_ARRAY() WHERE `blocks` IS NULL',
      'ALTER TABLE `SavedTimetable` MODIFY `blocks` JSON NOT NULL',
    );
  }
  steps.push('ALTER TABLE `SavedTimetable` MODIFY `data` LONGTEXT NULL');
  return steps;
}

/** MySQL's "Unknown column" error (ER_BAD_FIELD_ERROR, 1054). */
export const isUnknownColumn = (e: { code?: string; errno?: number } | null | undefined): boolean =>
  !!e && (e.code === 'ER_BAD_FIELD_ERROR' || e.errno === 1054);
