import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import {
  LEGACY_LEADERBOARD_ENTRY_TIERS, LEGACY_STAFF_TO_PLAN_SETTING, POSTPONED_REASON, excludedByPositionSetting, isUnknownColumn,
  onLeaderboardByCareerStep, postponedAsCancelled, savedTimetableRepair, teacherForeignKeysIn, withoutPosition,
} from '../../db/migrationSql.logic.js';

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

describe('Start-up migrations — a Postponed school event moved to Cancelled (school-events.md §15.1; ADR 0025)', () => {
  const TODAY = '2026-12-03';
  /** What staff were told: Sports day on 12 December, 9 AM to noon, in the hall. */
  const told = { firstDay: '2026-12-12', lastDay: '2026-12-12', startMinute: 540, endMinute: 720, place: 'Hall' };

  it('keeps the stored dates when staff were never told any — on the board until its last day, or today when that has passed', () => {
    expect(postponedAsCancelled({ reason: 'Haze', announced: null, lastDay: '2026-12-20' }, TODAY)).toEqual({ reason: 'Haze', boardUntil: '2026-12-20', told: null });
    expect(postponedAsCancelled({ reason: 'Haze', announced: undefined, lastDay: '2026-11-20' }, TODAY)).toEqual({ reason: 'Haze', boardUntil: TODAY, told: null });
  });

  it('puts the dates, times and place back to what staff were told, read from the stored JSON text', () => {
    expect(postponedAsCancelled({ reason: 'Haze', announced: JSON.stringify(told), lastDay: '2027-01-09' }, TODAY))
      .toEqual({ reason: 'Haze', boardUntil: '2026-12-12', told: { ...told, monthOnly: false } });
  });

  it('reads the told dates from an object too — a month-only one kept as its month, missing times and place as none', () => {
    const november = { firstDay: '2027-11-01', lastDay: '2027-11-30', monthOnly: true };
    expect(postponedAsCancelled({ reason: 'Rain', announced: november, lastDay: '2027-12-31' }, TODAY))
      .toEqual({ reason: 'Rain', boardUntil: '2027-11-30', told: { firstDay: '2027-11-01', lastDay: '2027-11-30', startMinute: null, endMinute: null, place: null, monthOnly: true } });
  });

  it('keeps the stored dates when the told dates can’t be read — never stopping the start-up', () => {
    for (const announced of ['{not json', '"2026-12-12"', '42', 42, { firstDay: '2026-12-12' }, { lastDay: '2026-12-12' }, { firstDay: 20261212, lastDay: '2026-12-12' }, []]) {
      expect(postponedAsCancelled({ reason: 'Haze', announced, lastDay: '2026-12-20' }, TODAY), JSON.stringify(announced)).toEqual({ reason: 'Haze', boardUntil: '2026-12-20', told: null });
    }
  });

  it('gives a Postponed event with no reason, or only spaces, “Postponed — new date to come.” — and keeps a real one, trimmed', () => {
    expect(POSTPONED_REASON).toBe('Postponed — new date to come.');
    for (const reason of [null, '', '   ']) {
      expect(postponedAsCancelled({ reason, announced: null, lastDay: '2026-12-20' }, TODAY).reason, String(reason)).toBe(POSTPONED_REASON);
    }
    expect(postponedAsCancelled({ reason: '  Haze  ', announced: null, lastDay: '2026-12-20' }, TODAY).reason).toBe('Haze');
  });

  it('keeps it on the board until the told last day when that’s still ahead, and only today when it has passed — judged by the told day, not the stored one', () => {
    const at = (lastDay: string, stored = '2027-03-01') => postponedAsCancelled({ reason: 'Haze', announced: { ...told, firstDay: lastDay, lastDay }, lastDay: stored }, TODAY).boardUntil;
    expect(at('2026-12-12')).toBe('2026-12-12'); // ahead
    expect(at(TODAY)).toBe(TODAY); // today itself
    expect(at('2026-12-02')).toBe(TODAY); // yesterday: on the board for the day of the move only
    expect(at('2025-06-01')).toBe(TODAY);
    // Across the new year
    expect(postponedAsCancelled({ reason: 'Haze', announced: { ...told, firstDay: '2027-01-02', lastDay: '2027-01-02' }, lastDay: '2027-01-09' }, '2026-12-31').boardUntil).toBe('2027-01-02');
  });
});

describe('Start-up migrations — the old ScheduleBlock teacher foreign key, found in the table’s own definition (FB-106; ADR 0039)', () => {
  // As MySQL 8 prints SHOW CREATE TABLE — read here, because on the production host information_schema lists no constraints
  // for the app's user (2026-12-17), so a lookup there found nothing to drop.
  const table = (...keys: string[]) => [
    'CREATE TABLE `ScheduleBlock` (',
    '  `id` varchar(191) NOT NULL,',
    '  `teacherId` varchar(191) DEFAULT NULL,',
    '  `subjectId` varchar(191) DEFAULT NULL,',
    '  PRIMARY KEY (`id`),',
    '  KEY `ScheduleBlock_teacherId_idx` (`teacherId`),',
    ...keys.map((k, i) => `  ${k}${i < keys.length - 1 ? ',' : ''}`),
    ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci',
  ].join('\n');
  const LEGACY = 'CONSTRAINT `ScheduleBlock_teacherId_fkey` FOREIGN KEY (`teacherId`) REFERENCES `Teacher` (`id`) ON DELETE SET NULL ON UPDATE CASCADE';
  const SUBJECT = 'CONSTRAINT `ScheduleBlock_subjectId_fkey` FOREIGN KEY (`subjectId`) REFERENCES `Subject` (`id`) ON DELETE SET NULL';

  it('finds the old teacher key from setup_full.sql — and only it, never the subject key next to it', () => {
    expect(teacherForeignKeysIn(table(SUBJECT, LEGACY))).toEqual(['ScheduleBlock_teacherId_fkey']);
  });

  it('reads a key name with a backtick in it (written doubled), so the drop names it exactly', () => {
    expect(teacherForeignKeysIn(table('CONSTRAINT `fk``odd` FOREIGN KEY (`teacherId`) REFERENCES `Teacher` (`id`)'))).toEqual(['fk`odd']);
  });

  it('finds a teacher key under any name, and leaves a key over two columns that include the teacher alone', () => {
    expect(teacherForeignKeysIn(table(LEGACY, 'CONSTRAINT `fk_block_teacher_legacy` FOREIGN KEY (`teacherId`) REFERENCES `Teacher` (`id`)')))
      .toEqual(['ScheduleBlock_teacherId_fkey', 'fk_block_teacher_legacy']);
    expect(teacherForeignKeysIn(table('CONSTRAINT `fk_pair` FOREIGN KEY (`teacherId`,`subjectId`) REFERENCES `TeacherSubject` (`teacherId`,`subjectId`)'))).toEqual([]);
  });

  it('finds nothing in a table with no foreign keys (a database already fixed, or a new one) — and nothing in an empty answer', () => {
    expect(teacherForeignKeysIn(table())).toEqual([]);
    expect(teacherForeignKeysIn(table(SUBJECT))).toEqual([]);
    expect(teacherForeignKeysIn('')).toEqual([]);
  });
});

describe('Start-up migrations — Staff to plan moved from positions to people (FB-106; ADR 0041; AC-PLAN-82)', () => {
  // Cook unticked, Admin ticked; a teacher position too. Leavers and removed records are switched off like anyone, so one
  // who comes back keeps the old answer (AC-PLAN-82: "given A left with Not planned, A comes back Not planned").
  const KNOWN = new Set(['P-TCH', 'P-COOK', 'P-ADMIN']);
  const STAFF = [
    { id: 'amy', positionId: 'P-TCH' }, { id: 'kim', positionId: 'P-COOK' }, { id: 'lim', positionId: 'P-ADMIN' },
    { id: 'nur', positionId: null }, { id: 'gus', positionId: 'P-GONE' }, { id: 'kai-left', positionId: 'P-COOK' },
  ];
  const off = (stored: unknown, known = KNOWN) => excludedByPositionSetting(stored, STAFF, known);

  it('reads the old setting under its own key', () => {
    expect(LEGACY_STAFF_TO_PLAN_SETTING).toBe('planner_staff_to_plan');
  });

  it('switches off everyone in an unticked position — leavers too — and nobody in a ticked one or with no position while “No position” is ticked', () => {
    expect(off({ unplannedPositionIds: ['P-COOK'], noPositionPlanned: true })).toEqual(['kim', 'kai-left']);
    expect(off({ unplannedPositionIds: ['P-COOK', 'P-ADMIN'], noPositionPlanned: true })).toEqual(['kim', 'lim', 'kai-left']);
    expect(off({ unplannedPositionIds: [], noPositionPlanned: true })).toEqual([]);
  });

  it('switches off staff with no position, or a deleted one, while “No position” is unticked — even if the deleted id is still listed', () => {
    expect(off({ unplannedPositionIds: [], noPositionPlanned: false })).toEqual(['nur', 'gus']);
    // A deleted position follows the “No position” tick, never its stale id.
    expect(off({ unplannedPositionIds: ['P-GONE'], noPositionPlanned: true })).toEqual([]);
    expect(off({ unplannedPositionIds: ['P-COOK'], noPositionPlanned: false })).toEqual(['kim', 'nur', 'gus', 'kai-left']);
  });

  it('reads the setting stored as JSON text (MariaDB) the same as an object (MySQL), with the extra “who changed it” fields ignored', () => {
    const v = { unplannedPositionIds: ['P-COOK'], noPositionPlanned: false, changedByName: 'Aisyah', changedAt: '2026-12-17T04:00:00.000Z' };
    expect(off(JSON.stringify(v))).toEqual(off(v));
    expect(off(JSON.stringify(v))).toEqual(['kim', 'nur', 'gus', 'kai-left']);
  });

  it('switches nobody off when the setting is missing or can’t be read — nobody disappears from the Planner by accident', () => {
    for (const bad of [undefined, null, '', 'not json', '[]', [], 42, true, {}, '{"unplannedPositionIds":["P-COOK"]}',
      { unplannedPositionIds: 'P-COOK', noPositionPlanned: false }, { unplannedPositionIds: [7], noPositionPlanned: false },
      { unplannedPositionIds: ['P-COOK'], noPositionPlanned: 'no' }, { unplannedPositionIds: ['P-COOK'] }, { noPositionPlanned: false }]) {
      expect(off(bad), JSON.stringify(bad) ?? 'undefined').toEqual([]);
    }
  });

  it('switches nobody off when there are no staff', () => {
    expect(excludedByPositionSetting({ unplannedPositionIds: ['P-COOK'], noPositionPlanned: false }, [], KNOWN)).toEqual([]);
  });
});

describe('Start-up migrations — the Leaderboard carried over from career steps to a tick per person (ADR 0042; BR-PTS-128; AC-PTS-142)', () => {
  // Academic's career path A1–A4 plus STAFF (outside the path); Management's M1 and M2; NODEPT, a career position in no
  // department. The old board took each department's first three steps, never a Management department.
  const pos = (positionId: string, departmentId: string | null, titleWeight: number, inCareerProgression = true) =>
    ({ positionId, departmentId, titleWeight, inCareerProgression, reportsToPositionId: null });
  const POSITIONS = [
    pos('A1', 'ACADEMIC', 1), pos('A2', 'ACADEMIC', 2), pos('A3', 'ACADEMIC', 3), pos('A4', 'ACADEMIC', 4),
    pos('STAFF', 'ACADEMIC', 0.5, false), pos('M1', 'MGMT', 10), pos('M2', 'MGMT', 11), pos('NODEPT', null, 1),
  ];
  const MANAGEMENT = new Set(['MGMT']);
  const ticked = (staff: { id: string; positionId: string | null }[], positions = POSITIONS, management = MANAGEMENT) =>
    onLeaderboardByCareerStep(staff, positions, management);

  it('takes the first three career steps of each department, as the old Leaderboard did', () => {
    expect(LEGACY_LEADERBOARD_ENTRY_TIERS).toBe(3);
  });

  it('ticks on C (second step, not Management) and off D (outside any career path), E (Management), F (fourth step) and G (no position) (AC-PTS-142)', () => {
    const staff = [
      { id: 'c', positionId: 'A2' }, { id: 'd', positionId: 'STAFF' }, { id: 'e', positionId: 'M1' },
      { id: 'f', positionId: 'A4' }, { id: 'g', positionId: null },
    ];
    expect(ticked(staff)).toEqual(['c']);
  });

  it('ticks on each of the first three steps, and off someone whose position was deleted', () => {
    const staff = [
      { id: 'a1', positionId: 'A1' }, { id: 'a2', positionId: 'A2' }, { id: 'a3', positionId: 'A3' }, { id: 'gone', positionId: 'P-GONE' },
    ];
    expect(ticked(staff)).toEqual(['a1', 'a2', 'a3']);
  });

  it('counts a career position with no department as not Management — its staff are ticked on', () => {
    expect(ticked([{ id: 'nd', positionId: 'NODEPT' }])).toEqual(['nd']);
  });

  it('keeps a Management department off even at its own first step — the same positions in any other department are on', () => {
    const managers = [{ id: 'm1', positionId: 'M1' }, { id: 'm2', positionId: 'M2' }];
    expect(ticked(managers)).toEqual([]);
    expect(ticked(managers, POSITIONS, new Set())).toEqual(['m1', 'm2']);
  });

  it('ticks nobody when there are no staff, or no positions', () => {
    expect(ticked([])).toEqual([]);
    expect(ticked([{ id: 'c', positionId: 'A2' }], [])).toEqual([]);
  });
});
