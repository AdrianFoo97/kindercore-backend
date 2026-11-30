// Start-up migrations → the "ADD COLUMN … AFTER `x`" steps. AFTER only sets where the column sits in the table
// (cosmetic). On an older database `x` may not exist yet — it's added by a later step — and MySQL then refuses
// the whole step ("Unknown column 'x'"), which stopped production starting (2026-11-30). Such a step is retried
// without its position: the column is still added, just at the end. Pure, unit-tested.

const AFTER = /\s+AFTER\s+`\w+`\s*$/i;

/** The step without its "AFTER `x`" position, or null when it has none. */
export function withoutPosition(sql: string): string | null {
  return AFTER.test(sql) ? sql.replace(AFTER, '') : null;
}

/** MySQL's "Unknown column" error (ER_BAD_FIELD_ERROR, 1054). */
export const isUnknownColumn = (e: { code?: string; errno?: number } | null | undefined): boolean =>
  !!e && (e.code === 'ER_BAD_FIELD_ERROR' || e.errno === 1054);
