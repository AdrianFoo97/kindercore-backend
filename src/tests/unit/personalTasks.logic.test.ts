import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'fs';
import path from 'path';
import {
  DEFAULT_DAY, MAX_PER_DAY, MIN_TASK_MINUTES, MINUTE_STEP, TITLE_MAX, allowedHours, clock, fieldsProblem, hoursSet, overDayLimit, overLimitText,
  type TaskFields, type WorkHours,
} from '../../services/personalTasks.logic.js';

// Personal tasks on the staff timetable (requirements/personal-tasks.md, ADR 0033) — the server's rules, with no database:
// what may be saved (AC-PTASK-2), inside the person's working hours on a day they work (AC-PTASK-7, 30, 31), the day's limit
// (AC-PTASK-14), and — from the source — that nothing but the personal-task files ever reads them (AC-PTASK-9, 10).
// Days are 0 = Monday … 4 = Friday; times are minutes from midnight.

const TWO_PM = 14 * 60;
/** 8 AM–5 PM, Monday to Friday (AC-PTASK-1). */
const NINE_TO_FIVE: WorkHours = { startMinute: 8 * 60, endMinute: 17 * 60, days: [0, 1, 2, 3, 4] };
/** Nothing set on the staff record. */
const NOTHING_SET: WorkHours = { startMinute: null, endMinute: null, days: [] };

/** "Prepare art materials", Wednesday 2–3 PM. */
const fields = (over: Partial<TaskFields> = {}): TaskFields => ({
  title: 'Prepare art materials', dayOfWeek: 2, startMinute: TWO_PM, durationMinutes: 60, ...over,
});
const at = (h: number, m = 0) => h * 60 + m;

describe('Personal tasks — the rules’ fixed numbers', () => {
  it('keeps titles to 80 characters, tasks at least 15 minutes long, times in 5-minute steps, 20 tasks a day and 7 AM–7 PM when no hours are set', () => {
    expect([TITLE_MAX, MIN_TASK_MINUTES, MINUTE_STEP, MAX_PER_DAY]).toEqual([80, 15, 5, 20]);
    expect(DEFAULT_DAY).toEqual({ startMinute: 420, endMinute: 1140 });
  });
});

describe('Personal tasks — how a time is written', () => {
  it('writes times the way the reasons say them: 8 AM, 8:30 AM, 12 PM, 5:05 PM, midnight as 12 AM', () => {
    expect(clock(at(8))).toBe('8 AM');
    expect(clock(at(8, 30))).toBe('8:30 AM');
    expect(clock(at(12))).toBe('12 PM');
    expect(clock(at(17, 5))).toBe('5:05 PM');
    expect(clock(0)).toBe('12 AM');
    expect(clock(24 * 60)).toBe('12 AM');
  });
});

describe('Personal tasks — whose working hours count (BR-PTASK-11 a)', () => {
  it('uses the staff record’s hours only when both a start and a later end are set — otherwise any time 7 AM–7 PM', () => {
    expect(hoursSet(NINE_TO_FIVE)).toBe(true);
    expect(allowedHours(NINE_TO_FIVE)).toEqual({ startMinute: 480, endMinute: 1020 });
    for (const work of [NOTHING_SET, { ...NINE_TO_FIVE, startMinute: null }, { ...NINE_TO_FIVE, endMinute: null }, { ...NINE_TO_FIVE, endMinute: 480 }, { ...NINE_TO_FIVE, endMinute: 400 }]) {
      expect(hoursSet(work), JSON.stringify(work)).toBe(false);
      expect(allowedHours(work), JSON.stringify(work)).toEqual({ startMinute: 420, endMinute: 1140 });
    }
  });
});

describe('Personal tasks — what can be saved (AC-PTASK-2)', () => {
  it('accepts a title, a weekday Monday to Friday, and a start and end in 5-minute steps inside their hours', () => {
    expect(fieldsProblem(fields(), NINE_TO_FIVE)).toBeNull();
    expect(fieldsProblem(fields({ durationMinutes: 15 }), NINE_TO_FIVE)).toBeNull(); // the shortest (user, 2026-12-30)
    expect(fieldsProblem(fields({ title: 'x'.repeat(80) }), NINE_TO_FIVE)).toBeNull();
    expect(fieldsProblem(fields({ title: `  ${'x'.repeat(80)}  ` }), NINE_TO_FIVE)).toBeNull(); // spaces around don't count
    for (const day of [0, 1, 2, 3, 4]) expect(fieldsProblem(fields({ dayOfWeek: day }), NINE_TO_FIVE), `day ${day}`).toBeNull();
  });

  it('refuses a blank title or one of 81 characters, with the reason', () => {
    expect(fieldsProblem(fields({ title: '' }), NINE_TO_FIVE)).toBe('Add a title.');
    expect(fieldsProblem(fields({ title: '   ' }), NINE_TO_FIVE)).toBe('Add a title.');
    expect(fieldsProblem(fields({ title: 'x'.repeat(81) }), NINE_TO_FIVE)).toBe('Keep the title to 80 characters — it\'s 81.');
  });

  it('refuses an end at or before the start, a task under 15 minutes, and times off the 5-minute steps', () => {
    expect(fieldsProblem(fields({ durationMinutes: 0 }), NINE_TO_FIVE)).toBe('Ends when it starts.');
    expect(fieldsProblem(fields({ durationMinutes: -30 }), NINE_TO_FIVE)).toBe('Ends before it starts.');
    expect(fieldsProblem(fields({ durationMinutes: 4 }), NINE_TO_FIVE)).toBe('Make it at least 15 minutes.');
    expect(fieldsProblem(fields({ durationMinutes: 10 }), NINE_TO_FIVE)).toBe('Make it at least 15 minutes.');
    expect(fieldsProblem(fields({ startMinute: TWO_PM + 2 }), NINE_TO_FIVE)).toBe('Use 5-minute steps, like 10:00 or 10:05.');
    expect(fieldsProblem(fields({ durationMinutes: 62 }), NINE_TO_FIVE)).toBe('Use 5-minute steps, like 10:00 or 10:05.');
  });

  it('draws the shortest task at 15 minutes — 14 minutes is refused, 15 minutes saves (user, 2026-12-30)', () => {
    expect(fieldsProblem(fields({ durationMinutes: 14 }), NINE_TO_FIVE)).toBe('Make it at least 15 minutes.');
    expect(fieldsProblem(fields({ durationMinutes: 15 }), NINE_TO_FIVE)).toBeNull();
    expect(fieldsProblem(fields({ durationMinutes: 20 }), NINE_TO_FIVE)).toBeNull();
    expect(fieldsProblem(fields({ durationMinutes: 17 }), NINE_TO_FIVE)).toBe('Use 5-minute steps, like 10:00 or 10:05.'); // the 5-minute step still applies above it
  });

  it('refuses a weekend or any day that isn’t Monday to Friday, and times that aren’t whole minutes', () => {
    for (const day of [5, 6, -1, 1.5]) expect(fieldsProblem(fields({ dayOfWeek: day }), NOTHING_SET), `day ${day}`).toBe('Choose a day, Monday to Friday.');
    expect(fieldsProblem(fields({ startMinute: 840.5 }), NOTHING_SET)).toBe('Choose a start and an end time.');
    expect(fieldsProblem(fields({ durationMinutes: Number.NaN }), NOTHING_SET)).toBe('Choose a start and an end time.');
  });

  it('never changes what was typed — a refused task is left exactly as it was', () => {
    const typed = fields({ title: `  ${'x'.repeat(81)}`, dayOfWeek: 4, durationMinutes: 3 });
    const copy = structuredClone(typed);
    expect(fieldsProblem(typed, { ...NINE_TO_FIVE, days: [0, 1, 2, 3] })).not.toBeNull();
    expect(typed).toEqual(copy);
  });
});

describe('Personal tasks — inside working hours, on a working day (AC-PTASK-7, 30)', () => {
  const MON_TO_THU: WorkHours = { startMinute: at(8), endMinute: at(17), days: [0, 1, 2, 3] };

  it('with 8 AM–5 PM Monday to Thursday, refuses 4:30–5:30 PM and 7:30–8:30 AM naming the hours, and Friday naming the day; 4–5 PM on Thursday saves', () => {
    const outside = 'Outside your working hours (8 AM–5 PM).';
    expect(fieldsProblem(fields({ dayOfWeek: 3, startMinute: at(16, 30), durationMinutes: 60 }), MON_TO_THU)).toBe(outside);
    expect(fieldsProblem(fields({ dayOfWeek: 3, startMinute: at(7, 30), durationMinutes: 60 }), MON_TO_THU)).toBe(outside);
    expect(fieldsProblem(fields({ dayOfWeek: 4, startMinute: at(10), durationMinutes: 60 }), MON_TO_THU)).toBe('You don\'t work on Fridays. Choose a day you work.');
    expect(fieldsProblem(fields({ dayOfWeek: 3, startMinute: at(16), durationMinutes: 60 }), MON_TO_THU)).toBeNull();
  });

  it('lets a task start exactly when work starts and end exactly when it ends — a minute-step either side is refused', () => {
    expect(fieldsProblem(fields({ startMinute: at(8), durationMinutes: 9 * 60 }), NINE_TO_FIVE)).toBeNull();
    expect(fieldsProblem(fields({ startMinute: at(7, 55), durationMinutes: 60 }), NINE_TO_FIVE)).toBe('Outside your working hours (8 AM–5 PM).');
    expect(fieldsProblem(fields({ startMinute: at(16), durationMinutes: 65 }), NINE_TO_FIVE)).toBe('Outside your working hours (8 AM–5 PM).');
  });

  it('names half-hour working hours as they are (8:30 AM–5:30 PM)', () => {
    expect(fieldsProblem(fields({ startMinute: at(8) }), { startMinute: at(8, 30), endMinute: at(17, 30), days: [] }))
      .toBe('Outside your working hours (8:30 AM–5:30 PM).');
  });

  it('with no start or end time set, saves 7 AM–7 PM and refuses 6:30 AM or ending 7:30 PM, naming 7 AM and 7 PM', () => {
    expect(fieldsProblem(fields({ startMinute: at(7), durationMinutes: 12 * 60 }), NOTHING_SET)).toBeNull();
    const between = 'Keep it between 7 AM and 7 PM.';
    expect(fieldsProblem(fields({ startMinute: at(6, 30), durationMinutes: 60 }), NOTHING_SET)).toBe(between);
    expect(fieldsProblem(fields({ startMinute: at(18, 30), durationMinutes: 60 }), NOTHING_SET)).toBe(between);
    // Only one of the two set counts as not set.
    expect(fieldsProblem(fields({ startMinute: at(18), durationMinutes: 60 }), { startMinute: at(8), endMinute: null, days: [] })).toBeNull();
  });

  it('with working days Monday to Wednesday and no times, saves 9 AM on Monday and refuses Thursday; with no days set, any weekday is allowed', () => {
    const monToWed: WorkHours = { startMinute: null, endMinute: null, days: [0, 1, 2] };
    expect(fieldsProblem(fields({ dayOfWeek: 0, startMinute: at(9) }), monToWed)).toBeNull();
    expect(fieldsProblem(fields({ dayOfWeek: 3, startMinute: at(9) }), monToWed)).toBe('You don\'t work on Thursdays. Choose a day you work.');
    const noDays: WorkHours = { startMinute: at(8), endMinute: at(17), days: [] };
    for (const day of [0, 1, 2, 3, 4]) expect(fieldsProblem(fields({ dayOfWeek: day }), noDays), `day ${day}`).toBeNull();
  });

  it('after HR ends the day at 3 PM, refuses the saved 4–5 PM task naming 3 PM, and saves it moved to 2–3 PM (AC-PTASK-31)', () => {
    const shortened: WorkHours = { startMinute: at(8), endMinute: at(15), days: [] };
    expect(fieldsProblem(fields({ startMinute: at(16) }), shortened)).toBe('Outside your working hours (8 AM–3 PM).');
    expect(fieldsProblem(fields({ startMinute: at(14) }), shortened)).toBeNull();
    // …or after HR takes Wednesday off.
    expect(fieldsProblem(fields(), { ...NINE_TO_FIVE, days: [0, 1, 3, 4] })).toBe('You don\'t work on Wednesdays. Choose a day you work.');
  });
});

describe('Personal tasks — at most 20 a day (AC-PTASK-14)', () => {
  const on = (day: number, n: number) => Array.from({ length: n }, () => ({ dayOfWeek: day }));

  it('stops a 21st task on a Tuesday with 20, and lets one go on Wednesday', () => {
    const twentyOnTuesday = on(1, 20);
    expect(overDayLimit(twentyOnTuesday, 1)).toBe(true);
    expect(overDayLimit(twentyOnTuesday, 2)).toBe(false);
    expect(overLimitText(1)).toBe('Tuesday already has 20 tasks, the most for one day.');
  });

  it('lets the 20th go on a day with 19, and counts only that day', () => {
    expect(overDayLimit(on(1, 19), 1)).toBe(false);
    expect(overDayLimit([...on(1, 19), ...on(0, 20), ...on(2, 20)], 1)).toBe(false);
    expect(overDayLimit([], 4)).toBe(false);
  });
});

describe('Personal tasks — the planner and pay never read them (AC-PTASK-6, 9, 10)', () => {
  // Tests run from the kindercore-backend folder.
  const SRC = path.resolve('src');
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === 'tests' ? [] : files(p);
    return /\.ts$/.test(e.name) ? [p] : [];
  });

  it('is mentioned only by its own files, the table, the routes list, the hourly clean-up and the generated map — no planner, timetable, hours, attendance, appraisal or pay code', () => {
    const mentions = files(SRC)
      .filter(f => /personalTask|PersonalTask|personal-tasks/.test(readFileSync(f, 'utf8')))
      .map(f => path.relative(SRC, f).split(path.sep).join('/'))
      .sort();
    expect(mentions).toEqual([
      'architecture/architecture.generated.ts',
      'controllers/personal-tasks.controller.ts',
      'db/schema.ts',
      'routes/index.ts',
      'routes/personalTasks.routes.ts',
      'server.ts',
      'services/personalTasks.logic.ts',
      'services/personalTasks.service.ts',
    ]);
  });
});
