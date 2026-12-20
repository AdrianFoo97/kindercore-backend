import { entryTiers, type CareerPosition } from '../services/orgStructure.logic.js';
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

/** The default reason for a Postponed event moved to Cancelled that had none (ADR 0025). */
export const POSTPONED_REASON = 'Postponed — new date to come.';

/**
 * A Postponed event, moved to Cancelled when the statuses were simplified (school-events.md §15.1; ADR 0025): its reason
 * kept (the default when it had none), its when and where back to what staff were told (`announced`), on the board as
 * any cancelled event — until its told last day (BR-EV-19), or today when that has already passed. A missing or
 * unreadable `announced` keeps the stored dates rather than stopping the start-up.
 */
export function postponedAsCancelled(row: { reason: string | null; announced: unknown; lastDay: string }, today: string): {
  reason: string; boardUntil: string;
  told: { firstDay: string; lastDay: string; startMinute: number | null; endMinute: number | null; place: string | null; monthOnly: boolean } | null;
} {
  let a: any = row.announced;
  if (typeof a === 'string') { try { a = JSON.parse(a); } catch { a = null; } }
  const told = a && typeof a === 'object' && typeof a.firstDay === 'string' && typeof a.lastDay === 'string'
    ? { firstDay: a.firstDay, lastDay: a.lastDay, startMinute: a.startMinute ?? null, endMinute: a.endMinute ?? null, place: a.place ?? null, monthOnly: !!a.monthOnly }
    : null;
  const lastDay = told?.lastDay ?? row.lastDay;
  return { reason: String(row.reason ?? '').trim() || POSTPONED_REASON, boardUntil: lastDay > today ? lastDay : today, told };
}

/**
 * The names of the foreign keys on `teacherId` in a SHOW CREATE TABLE text (one column only; a name may hold a backtick,
 * written doubled). Read from the table's own definition because on the production host information_schema lists no
 * constraints for the app's user (2026-12-17) — a lookup there finds nothing.
 */
export function teacherForeignKeysIn(createTable: string): string[] {
  return [...createTable.matchAll(/CONSTRAINT `((?:[^`]|``)+)` FOREIGN KEY \(`teacherId`\)/g)].map(m => m[1].replace(/``/g, '`'));
}

// ── Staff to plan: positions → people (ADR 0041) ──
// Before 0041 the Planner's "Staff to plan" was a setting of unticked positions. On start-up that setting is moved
// onto each staff record (`excludeFromPlanner`) once, so nobody's planned status changes, and the row is deleted —
// its absence is what marks the move done. This is the last copy of the old position rule.

/** The old setting's key — read once by the start-up move, and still skipped by the settings list until it's gone. */
export const LEGACY_STAFF_TO_PLAN_SETTING = 'planner_staff_to_plan';

/**
 * The staff to switch off: everyone (leavers and removed records too) whose position was unticked — or who had no
 * position (or a deleted one) while "No position" was unticked. A value stored as a string (MariaDB) or an object
 * (MySQL) both read; an unreadable one switches nobody off.
 */
export function excludedByPositionSetting(
  stored: unknown,
  staff: { id: string; positionId: string | null }[],
  knownPositionIds: Set<string>,
): string[] {
  let v = stored;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return []; } }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return [];
  const { unplannedPositionIds: ids, noPositionPlanned: none } = v as Record<string, unknown>;
  if (!Array.isArray(ids) || !ids.every(x => typeof x === 'string') || typeof none !== 'boolean') return [];
  const off = new Set(ids as string[]);
  return staff
    .filter(t => (t.positionId && knownPositionIds.has(t.positionId) ? off.has(t.positionId) : !none))
    .map(t => t.id);
}

// Before 0042 the Leaderboard took everyone whose position was in the first three steps of its department's career
// path, never a Management department. On start-up each staff record is ticked by that rule once (`onLeaderboard`), so
// the board shows the same people on day one; after that only HR's tick decides. This is the last copy of the old rule.

/** How many career steps the old Leaderboard rule took from each department. */
export const LEGACY_LEADERBOARD_ENTRY_TIERS = 3;

/**
 * The staff the old rule put on the Leaderboard: a position in the first three steps of its department's career path,
 * in no Management department (a position with no department counts as not Management). No position, or a deleted
 * one, is off. Leavers are ticked by the same rule.
 */
export function onLeaderboardByCareerStep(
  staff: { id: string; positionId: string | null }[],
  positions: (CareerPosition & { departmentId: string | null })[],
  managementIds: Set<string>,
): string[] {
  const eligible = entryTiers(positions.filter(p => !p.departmentId || !managementIds.has(p.departmentId)), LEGACY_LEADERBOARD_ENTRY_TIERS);
  return staff.filter(t => t.positionId !== null && eligible.has(t.positionId)).map(t => t.id);
}
