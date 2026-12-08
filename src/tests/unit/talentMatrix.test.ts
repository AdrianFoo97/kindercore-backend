import { describe, it, expect } from 'vitest';
import {
  axisScores, bandOf, boxOf, byTeacher, countedRows, countsForPeriod, knownTags, matrixPoints, matrixSettingOf, monthParam, notPlacedReason,
  notSetUpReason, parseFormTags, parseMatrixGrid, parseMatrixQuery, periodParam, periodRange, prunedTo, resolveForms, sectionNames, setUpForms,
  withFormTags, withGrid, type AxisRow, type TalentMatrixSetting,
} from '../../services/talentMatrix.logic.js';
import { weightedSectionTotal } from '../../services/appraisalScoring.service.js';

// HRMS → Appraisal analysis → Talent matrix (appraisal-analysis.md Part B, ADR 0028, 0029, 0030): what HR may save — the
// cut-offs and box names on one page, each form's section tags on its own page (two saves that never undo each other) —
// how one appraisal becomes a Performance and a Values score, which box a person lands in, and how the page's address
// (ticked forms and period — a month included) is read. Pure rules — no database.

const END = { year: 2026, month: 10 }; // November 2026 (months are 0–11)
const CUTS = { performance: { low: 60, high: 80 }, values: { low: 60, high: 80 } };
const NINE = ['Wild dog', 'Top middle', '明星', 'Middle low', 'Bull', 'Middle high', 'Dog', 'Bottom middle', 'Rabbit'];
const valid = (over: Record<string, unknown> = {}) => ({ ...CUTS, boxes: [...NINE], ...over });
const problemOf = (over: Record<string, unknown>) => parseMatrixGrid(valid(over)).problem;
const row = (teacherId: string, year: number, month: number, performance: number | null, values: number | null, familyId = 'form-a'): AxisRow =>
  ({ teacherId, familyId, appraisalId: `${teacherId}-${familyId}-${year}-${month}`, year, month, performance, values });
const NOW = new Date('2026-12-06T02:00:00.000Z');
/** A saved setting: cut-offs, names, Form A and Form B tagged, each stamped. */
const SAVED = (): TalentMatrixSetting => ({
  ...CUTS, boxes: [...NINE],
  sections: { 'form-a': { KPI: 'PERFORMANCE', 'Core Values': 'VALUES' }, 'form-b': { Results: 'PERFORMANCE', Kindness: 'VALUES' } },
  changedByName: 'Hana', changedAt: '2026-12-01T00:00:00.000Z',
  formChanges: { 'form-a': { changedByName: 'Hana', changedAt: '2026-12-02T00:00:00.000Z' }, 'form-b': { changedByName: 'Ada', changedAt: '2026-12-03T00:00:00.000Z' } },
});

describe('Talent matrix — the cut-offs and box names HR may save', () => {
  it('accepts complete cut-offs and box names and keeps exactly what was typed, Chinese box names included', () => {
    const r = parseMatrixGrid(valid({ boxes: ['Star ', ...NINE.slice(1)] }));
    expect(r.problem).toBeUndefined();
    expect(r.data?.boxes).toEqual(['Star ', ...NINE.slice(1)]);
    expect(r.data?.boxes[2]).toBe('明星');
    expect(r.data?.performance).toEqual({ low: 60, high: 80 });
  });

  it('refuses a cut-off outside 0 to 100, missing or not a number — saying which axis, never clamping it', () => {
    expect(problemOf({ performance: { low: -1, high: 80 } })).toBe('Performance: enter cut-offs from 0 to 100.');
    expect(problemOf({ values: { low: 60, high: 100.5 } })).toBe('Values: enter cut-offs from 0 to 100.');
    expect(problemOf({ performance: { low: 60 } })).toBe('Performance: enter cut-offs from 0 to 100.');
    expect(problemOf({ values: { low: '60', high: 80 } })).toBe('Values: enter cut-offs from 0 to 100.');
    expect(problemOf({ performance: undefined })).toBe('Performance: enter cut-offs from 0 to 100.');
    expect(problemOf({ performance: { low: 0, high: 100 } })).toBeUndefined();
  });

  it('refuses a cut-off that isn’t a whole number, saying which axis, and accepts whole numbers (AC-AA-6, AC-AA-34)', () => {
    expect(problemOf({ performance: { low: 62.5, high: 80 } })).toBe('Performance: use whole numbers.');
    expect(problemOf({ performance: { low: 60, high: 79.9 } })).toBe('Performance: use whole numbers.');
    expect(problemOf({ values: { low: 60.1, high: 80 } })).toBe('Values: use whole numbers.');
    expect(problemOf({ performance: { low: 62, high: 80 } })).toBeUndefined();
    expect(problemOf({ values: { low: 0, high: 1 } })).toBeUndefined();
  });

  it('refuses a low cut-off that isn’t below the high one (AC-AA-6)', () => {
    expect(problemOf({ performance: { low: 85, high: 80 } })).toBe('Performance: Middle must start below High.');
    expect(problemOf({ values: { low: 80, high: 80 } })).toBe('Values: Middle must start below High.');
  });

  it('refuses until all nine boxes are named, and names over 40 characters (AC-AA-5, AC-AA-6)', () => {
    expect(problemOf({ boxes: NINE.slice(0, 8) })).toBe('Name all nine boxes.');
    expect(problemOf({ boxes: [...NINE.slice(0, 8), '   '] })).toBe('Name all nine boxes.');
    expect(problemOf({ boxes: [...NINE.slice(0, 8), ''] })).toBe('Name all nine boxes.');
    expect(problemOf({ boxes: undefined })).toBe('Name all nine boxes.');
    expect(problemOf({ boxes: [...NINE.slice(0, 8), 'x'.repeat(41)] })).toBe('Box names are at most 40 characters.');
    expect(problemOf({ boxes: [...NINE.slice(0, 8), 'x'.repeat(40)] })).toBeUndefined();
  });

  it('refuses anything but the cut-offs and box names — section tags included — in plain words (ADR 0030)', () => {
    expect(problemOf({ sections: { 'form-a': { KPI: 'PERFORMANCE' } } })).toBe('Send only the cut-offs and box names.');
    expect(problemOf({ extra: true })).toBe('Send only the cut-offs and box names.');
    for (const nonsense of [null, 'grid', 42, [1, 2]]) expect(parseMatrixGrid(nonsense).problem, String(nonsense)).toBe('Couldn’t read the cut-offs and box names.');
  });
});

describe('Talent matrix — one form’s section tags HR may save (ADR 0030)', () => {
  const NAMES = ['KPI', 'Core Values', 'Teamwork'];

  it('accepts exactly the form’s section names, each tagged Performance, Values or Not counted', () => {
    const tags = { KPI: 'PERFORMANCE', 'Core Values': 'VALUES', Teamwork: 'NOT_COUNTED' };
    expect(parseFormTags({ tags }, NAMES)).toEqual({ data: tags });
  });

  it('says the form has changed — saving nothing — when the names aren’t exactly the form’s: one missing, one extra or one renamed', () => {
    expect(parseFormTags({ tags: { KPI: 'PERFORMANCE', 'Core Values': 'VALUES' } }, NAMES)).toEqual({ stale: true });
    expect(parseFormTags({ tags: { KPI: 'PERFORMANCE', 'Core Values': 'VALUES', Teamwork: 'VALUES', Gone: 'VALUES' } }, NAMES)).toEqual({ stale: true });
    expect(parseFormTags({ tags: { KPI: 'PERFORMANCE', 'Core values': 'VALUES', Teamwork: 'VALUES' } }, NAMES)).toEqual({ stale: true });
    expect(parseFormTags({ tags: {} }, NAMES)).toEqual({ stale: true });
    // A section named like a built-in property is just a name.
    expect(parseFormTags({ tags: { constructor: 'VALUES' } }, ['constructor'])).toEqual({ data: { constructor: 'VALUES' } });
    expect(parseFormTags({ tags: { KPI: 'VALUES' } }, ['KPI', 'constructor'])).toEqual({ stale: true });
    expect(parseFormTags({ tags: { KPI: 'VALUES', Other: 'VALUES' } }, ['KPI', 'constructor'])).toEqual({ stale: true });
  });

  it('refuses a body it can’t use, in plain words: a wrong tag, an over-long name, anything extra, or no tags', () => {
    expect(parseFormTags({ tags: { KPI: 'BOTH', 'Core Values': 'VALUES', Teamwork: 'VALUES' } }, NAMES)).toEqual({ problem: 'Tag each section Performance, Values or Not counted.' });
    expect(parseFormTags({ tags: { ['x'.repeat(192)]: 'VALUES' } }, ['x'.repeat(192)])).toEqual({ problem: 'Section names are at most 191 characters.' });
    expect(parseFormTags({ tags: { ['x'.repeat(191)]: 'VALUES' } }, ['x'.repeat(191)])).toEqual({ data: { ['x'.repeat(191)]: 'VALUES' } });
    expect(parseFormTags({ tags: { KPI: 'VALUES' }, boxes: NINE }, ['KPI'])).toEqual({ problem: 'Send only the section tags.' });
    for (const nonsense of [null, {}, { tags: 'all' }, { tags: ['KPI'] }, 'tags']) {
      expect(parseFormTags(nonsense, ['KPI']), JSON.stringify(nonsense)).toEqual({ problem: 'Couldn’t read the section tags.' });
    }
  });
});

describe('Talent matrix — the saved setting', () => {
  it('starts at cut-offs 60 and 80 with all nine boxes blank — the app never names a box (AC-AA-5)', () => {
    for (const nothing of [undefined, null, 'garbage', {}]) {
      const s = matrixSettingOf(nothing);
      expect(s.performance).toEqual({ low: 60, high: 80 });
      expect(s.values).toEqual({ low: 60, high: 80 });
      expect(s.boxes).toEqual(Array(9).fill(''));
      expect(s.sections).toEqual({});
      expect(s.changedByName).toBeNull();
      expect(s.changedAt).toBeNull();
      expect(s.formChanges).toEqual({});
    }
  });

  it('reads back what was saved — who changed it and when, per form too — and drops a tag or stamp it doesn’t recognise', () => {
    const s = matrixSettingOf({
      performance: { low: 50, high: 75 }, values: { low: 55, high: 85 }, boxes: NINE,
      sections: { 'form-a': { KPI: 'PERFORMANCE', Teamwork: 'BOTH' } }, changedByName: 'Hana', changedAt: '2026-12-06T02:00:00.000Z',
      formChanges: { 'form-a': { changedByName: 'Ada', changedAt: '2026-12-05T01:00:00.000Z' }, 'form-b': { changedByName: 'Ada' }, 'form-c': 'yesterday' },
    });
    expect(s.performance).toEqual({ low: 50, high: 75 });
    expect(s.values).toEqual({ low: 55, high: 85 });
    expect(s.boxes).toEqual(NINE);
    expect(s.sections).toEqual({ 'form-a': { KPI: 'PERFORMANCE' } });
    expect([s.changedByName, s.changedAt]).toEqual(['Hana', '2026-12-06T02:00:00.000Z']);
    expect(s.formChanges).toEqual({ 'form-a': { changedByName: 'Ada', changedAt: '2026-12-05T01:00:00.000Z' } });
  });

  it('keeps tags only for forms and section names that exist', () => {
    const forms = [{ familyId: 'form-a', sections: ['KPI', 'Core Values'] }];
    expect(knownTags({ 'form-a': { KPI: 'PERFORMANCE', Gone: 'VALUES' }, 'form-gone': { KPI: 'PERFORMANCE' } }, forms))
      .toEqual({ 'form-a': { KPI: 'PERFORMANCE' } });
  });

  it('saves the cut-offs and box names — trimmed, stamped — without touching any form’s tags (ADR 0030)', () => {
    const before = SAVED();
    const after = withGrid(before, { performance: { low: 50, high: 70 }, values: { low: 55, high: 75 }, boxes: [' Star ', ...NINE.slice(1)] }, 'Ada', NOW);
    expect([after.performance, after.values, after.boxes[0], after.changedByName, after.changedAt])
      .toEqual([{ low: 50, high: 70 }, { low: 55, high: 75 }, 'Star', 'Ada', NOW.toISOString()]);
    expect([after.sections, after.formChanges]).toEqual([before.sections, before.formChanges]);
  });

  it('saves one form’s tags, stamped for that form — the cut-offs, names, setting stamp and other forms untouched (ADR 0030)', () => {
    const before = SAVED();
    const after = withFormTags(before, 'form-a', { KPI: 'VALUES', 'Core Values': 'PERFORMANCE', Teamwork: 'NOT_COUNTED' }, 'Ada', NOW);
    expect(after.sections).toEqual({ 'form-a': { KPI: 'VALUES', 'Core Values': 'PERFORMANCE', Teamwork: 'NOT_COUNTED' }, 'form-b': before.sections['form-b'] });
    expect(after.formChanges).toEqual({ 'form-a': { changedByName: 'Ada', changedAt: NOW.toISOString() }, 'form-b': before.formChanges['form-b'] });
    expect([after.performance, after.values, after.boxes, after.changedByName, after.changedAt]).toEqual([before.performance, before.values, before.boxes, 'Hana', before.changedAt]);
    // A form tagged for the first time, on a school with no box names yet.
    const fresh = withFormTags(matrixSettingOf(null), 'form-c', { Hygiene: 'PERFORMANCE' }, 'Ada', NOW);
    expect([fresh.sections, fresh.boxes]).toEqual([{ 'form-c': { Hygiene: 'PERFORMANCE' } }, Array(9).fill('')]);
  });

  it('drops the tags and stamp of a form or section name that no longer exists when saving (BR-AA-44)', () => {
    const pruned = prunedTo(SAVED(), [{ familyId: 'form-a', sections: ['KPI'] }]);
    expect(pruned.sections).toEqual({ 'form-a': { KPI: 'PERFORMANCE' } });
    expect(pruned.formChanges).toEqual({ 'form-a': SAVED().formChanges['form-a'] });
    expect([pruned.boxes, pruned.changedByName]).toEqual([NINE, 'Hana']);
  });

  it('lists a form’s section names — the latest version’s order first, older names after', () => {
    expect(sectionNames([
      { version: 1, sections: [{ name: 'Teaching', sortOrder: 0 }, { name: 'Punctuality', sortOrder: 1 }] },
      { version: 2, sections: [{ name: 'Teamwork', sortOrder: 1 }, { name: 'Teaching', sortOrder: 0 }] },
    ])).toEqual(['Teaching', 'Teamwork', 'Punctuality']);
  });

  it('is set up only once all nine boxes are named and a form is listed — saying which is missing, or both (AC-AA-19, BR-AA-34)', () => {
    expect(notSetUpReason(Array(9).fill(''), 0)).toBe('NO_NAMES_OR_FORM');
    expect(notSetUpReason(Array(9).fill(''), 1)).toBe('NO_NAMES');
    expect(notSetUpReason([...NINE.slice(0, 8), ' '], 2)).toBe('NO_NAMES');
    expect(notSetUpReason(NINE.slice(0, 8), 1)).toBe('NO_NAMES');
    expect(notSetUpReason(NINE, 0)).toBe('NO_FORM_BOTH_AXES');
    expect(notSetUpReason(NINE, 1)).toBeNull();
  });

  it('counts a form as set up only when it has a Performance and a Values section (AC-AA-4)', () => {
    expect(setUpForms({ sections: {
      both: { KPI: 'PERFORMANCE', 'Core Values': 'VALUES' },
      performanceOnly: { KPI: 'PERFORMANCE' },
      valuesOnly: { 'Core Values': 'VALUES', Teamwork: 'NOT_COUNTED' },
    } })).toEqual(['both']);
  });
});

describe('Talent matrix — scores and boxes', () => {
  it('puts 59 in Low, 60 and 79 in Middle, 80 in High — at a cut-off goes up a band (AC-AA-14)', () => {
    const c = { low: 60, high: 80 };
    expect([0, 59, 60, 79, 80, 100].map(s => bandOf(s, c))).toEqual([0, 0, 1, 1, 2, 2]);
  });

  it('puts each Performance / Values pair in its own one of the nine boxes — Performance up, Values across (AC-AA-15)', () => {
    const cells: number[] = [];
    for (const performance of [85, 70, 50]) for (const values of [50, 70, 85]) cells.push(boxOf(performance, values, CUTS));
    expect(cells).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    // AC-AA-15: "Box A" top left, "Box B" bottom right, "Box C" centre.
    expect(boxOf(85, 50, CUTS)).toBe(0);
    expect(boxOf(50, 85, CUTS)).toBe(8);
    expect(boxOf(70, 70, CUTS)).toBe(4);
  });

  it('moves a person up a row when HR lowers the high cut-off (AC-AA-22)', () => {
    expect(boxOf(77, 70, CUTS)).toBe(4);
    expect(boxOf(77, 70, { ...CUTS, performance: { low: 60, high: 75 } })).toBe(1);
  });

  it('weights the sections tagged with each axis by their weight — 90 × 40 and 60 × 20 make Values 80 (AC-AA-10)', () => {
    const tags = { KPI: 'PERFORMANCE', 'Core Values': 'VALUES', Teamwork: 'VALUES', Punctuality: 'NOT_COUNTED' } as const;
    expect(axisScores([
      { name: 'KPI', weight: 40, score: 70 },
      { name: 'Core Values', weight: 40, score: 90 },
      { name: 'Teamwork', weight: 20, score: 60 },
      { name: 'Punctuality', weight: 10, score: 0 },
      { name: 'Untagged', weight: 10, score: 0 },
    ], tags)).toEqual({ performance: 70, values: 80 });
  });

  it('leaves out an unscored or weight-0 section and re-weights the rest; none scored is no score, never a guess (AC-AA-11)', () => {
    const tags = { KPI: 'PERFORMANCE', 'Core Values': 'VALUES', Teamwork: 'VALUES' } as const;
    expect(axisScores([{ name: 'KPI', weight: 40, score: 70 }, { name: 'Core Values', weight: 40, score: 90 }, { name: 'Teamwork', weight: 20, score: null }], tags))
      .toEqual({ performance: 70, values: 90 });
    expect(axisScores([{ name: 'KPI', weight: 40, score: 70 }, { name: 'Core Values', weight: 40, score: 90 }, { name: 'Teamwork', weight: 0, score: 10 }], tags))
      .toEqual({ performance: 70, values: 90 });
    expect(axisScores([{ name: 'KPI', weight: 40, score: 70 }, { name: 'Core Values', weight: 40, score: null }, { name: 'Teamwork', weight: 20, score: null }], tags))
      .toEqual({ performance: 70, values: null });
    expect(axisScores([{ name: 'KPI', weight: 40, score: 70 }], undefined)).toEqual({ performance: null, values: null });
  });

  it('combines section scores unrounded, the same way the appraisal total does', () => {
    expect(weightedSectionTotal([{ weight: 1, score: 80 }, { weight: 2, score: 79.9 }])).toBeCloseTo(79.9333333, 6);
    expect(weightedSectionTotal([{ weight: 50, score: null }, { weight: 0, score: 90 }])).toBeNull();
    expect(weightedSectionTotal([])).toBeNull();
  });
});

describe('Talent matrix — which appraisals place each person', () => {
  it('counts only appraisals in the 12 months ending this month — the newest for “Latest”, all of them newest first for the average', () => {
    // An old one and next month's never count, in either period.
    const outside = [{ id: 'old', year: 2025, month: 4 }, { id: 'future', year: 2026, month: 11 }];
    expect(countedRows(outside, 'latest', END)).toEqual([]);
    expect(countedRows(outside, 'year', END)).toEqual([]);
    // December 2025 is the oldest month in the window ending November 2026; November 2025 is one month too old.
    const rows = [{ id: 'dec', year: 2025, month: 11 }, { id: 'nov', year: 2026, month: 10 }, { id: 'nov-last-year', year: 2025, month: 10 }];
    expect(countedRows(rows, 'latest', END).map(r => r.id)).toEqual(['nov']);
    expect(countedRows(rows, 'year', END).map(r => r.id)).toEqual(['nov', 'dec']);
  });

  it('counts only the picked month’s appraisals for a month — any month back, never the one before or after (AC-AA-46, BR-AA-50)', () => {
    const rows = [{ id: 'oct', year: 2026, month: 9 }, { id: 'nov', year: 2026, month: 10 }, { id: 'nov-2024', year: 2024, month: 10 }, { id: 'mar-2025', year: 2025, month: 2 }];
    expect(countedRows(rows, { year: 2026, month: 10 }, END).map(r => r.id)).toEqual(['nov']);
    expect(countedRows(rows, { year: 2026, month: 9 }, END).map(r => r.id)).toEqual(['oct']);
    // 20 months back: no 12-month limit on a picked month (BR-AA-52).
    expect(countedRows(rows, { year: 2025, month: 2 }, END).map(r => r.id)).toEqual(['mar-2025']);
    expect(countedRows(rows, { year: 2026, month: 8 }, END)).toEqual([]);
  });

  it('files a quarterly appraisal under its first month only, the month it’s for (AC-AA-47)', () => {
    // A quarterly appraisal for October to December 2026 is stored under October.
    const quarter = [{ id: 'q4', year: 2026, month: 9 }];
    expect(countedRows(quarter, { year: 2026, month: 9 }, END).map(r => r.id)).toEqual(['q4']);
    expect(countedRows(quarter, { year: 2026, month: 10 }, END)).toEqual([]);
    expect(countedRows(quarter, { year: 2026, month: 11 }, END)).toEqual([]);
  });

  it('looks at the 12 months ending this month for Latest and the average, and at just the one month for a month — across a new year', () => {
    const n = (year: number, month: number) => year * 12 + month;
    expect(periodRange('latest', END)).toEqual({ from: n(2025, 11), to: n(2026, 10) });
    expect(periodRange('year', END)).toEqual({ from: n(2025, 11), to: n(2026, 10) });
    // This month January 2027: the window starts February 2026.
    expect(periodRange('year', { year: 2027, month: 0 })).toEqual({ from: n(2026, 1), to: n(2027, 0) });
    expect(periodRange({ year: 2025, month: 0 }, END)).toEqual({ from: n(2025, 0), to: n(2025, 0) });
    expect(periodRange({ year: 2026, month: 11 }, END)).toEqual({ from: n(2026, 11), to: n(2026, 11) });
  });

  it('groups appraisals by staff member, keeping each person’s in order', () => {
    const grouped = byTeacher([{ teacherId: 'a', n: 1 }, { teacherId: 'b', n: 2 }, { teacherId: 'a', n: 3 }]);
    expect([...grouped.entries()]).toEqual([['a', [{ teacherId: 'a', n: 1 }, { teacherId: 'a', n: 3 }]], ['b', [{ teacherId: 'b', n: 2 }]]]);
  });

  it('uses the newest appraisal for “Latest” and the plain average for “12-month average” (AC-AA-12)', () => {
    const rows = [row('tina', 2026, 2, 70, 90), row('tina', 2026, 8, 90, 70)];
    expect(matrixPoints(rows, 'latest', END)).toEqual([{ teacherId: 'tina', familyId: 'form-a', performance: 90, values: 70, appraisalId: 'tina-form-a-2026-8', year: 2026, month: 8, count: 1 }]);
    expect(matrixPoints(rows, 'year', END)).toEqual([{ teacherId: 'tina', familyId: 'form-a', performance: 80, values: 80, appraisalId: 'tina-form-a-2026-8', year: 2026, month: 8, count: 2 }]);
  });

  it('places someone for a month only from that month’s appraisal — never an earlier one when it can’t be placed (AC-AA-46)', () => {
    // Oct 2026: 85 / 50; Nov 2026: 70 / 70; Staff B only October; Staff D's November has no Values.
    const rows = [
      row('staff-a', 2026, 9, 85, 50), row('staff-a', 2026, 10, 70, 70), row('staff-b', 2026, 9, 60, 60),
      row('staff-d', 2026, 9, 90, 90), row('staff-d', 2026, 10, 90, null),
    ];
    expect(matrixPoints(rows, { year: 2026, month: 10 }, END).map(p => [p.teacherId, p.performance, p.values, p.appraisalId, p.month, p.count]))
      .toEqual([['staff-a', 70, 70, 'staff-a-form-a-2026-10', 10, 1]]);
    expect(matrixPoints(rows, { year: 2026, month: 9 }, END).map(p => [p.teacherId, p.performance, p.values]))
      .toEqual([['staff-a', 85, 50], ['staff-b', 60, 60], ['staff-d', 90, 90]]);
    // "Latest" would have placed Staff D from October; the month never does.
    expect(matrixPoints(rows, 'latest', END).find(p => p.teacherId === 'staff-d')?.month).toBe(9);
  });

  it('places someone from a month more than 12 months back when that month is picked (BR-AA-52)', () => {
    const rows = [row('olga', 2024, 11, 90, 85)];
    expect(matrixPoints(rows, 'latest', END)).toEqual([]);
    expect(matrixPoints(rows, { year: 2024, month: 11 }, END).map(p => [p.teacherId, p.performance, p.values])).toEqual([['olga', 90, 85]]);
  });

  it('never places someone from an appraisal older than 12 months, nor from a future month (AC-AA-25)', () => {
    const old = [row('olga', 2025, 9, 90, 90)]; // 13 months before November 2026
    expect(matrixPoints(old, 'latest', END)).toEqual([]);
    expect(matrixPoints(old, 'year', END)).toEqual([]);
    expect(matrixPoints([row('olga', 2025, 11, 90, 90)], 'latest', END).map(p => p.month)).toEqual([11]); // the oldest month in the window still counts
    expect(matrixPoints([row('fay', 2026, 11, 90, 90)], 'latest', END)).toEqual([]);
  });

  it('places someone from an older appraisal in the window when the newest can’t be placed, showing that month (AC-AA-25)', () => {
    const rows = [row('ben', 2026, 10, 90, null), row('ben', 2026, 4, 70, 65)];
    expect(matrixPoints(rows, 'latest', END)).toEqual([{ teacherId: 'ben', familyId: 'form-a', performance: 70, values: 65, appraisalId: 'ben-form-a-2026-4', year: 2026, month: 4, count: 1 }]);
  });

  it('rounds once, at the end, to a whole number — Values 79.25, 79.25 and 80 average 79.5, shown as 80 and in High (BR-AA-28)', () => {
    // Rounding each first would give 79, 79, 80 → 79 (Middle); rounding the average once gives 80 (High).
    const rows = [row('rae', 2026, 8, 70, 79.25), row('rae', 2026, 9, 70, 79.25), row('rae', 2026, 10, 70, 80)];
    const [p] = matrixPoints(rows, 'year', END);
    expect(p.values).toBe(80);
    expect(bandOf(p.values, CUTS.values)).toBe(2);
  });

  it('shows whole-number scores — 79.5 becomes 80 and is High, 79.4 becomes 79 and is Middle, 72.6 becomes 73 (AC-AA-14)', () => {
    const shown = (performance: number, values: number) => {
      const [p] = matrixPoints([row('ivy', 2026, 10, performance, values)], 'latest', END);
      return [p.performance, p.values, boxOf(p.performance, p.values, CUTS)];
    };
    expect(shown(79.5, 70)).toEqual([80, 70, 1]); // Performance High row
    expect(shown(79.4, 70)).toEqual([79, 70, 4]); // Performance Middle row
    expect(shown(70, 79.5)).toEqual([70, 80, 5]); // Values High column
    expect(shown(72.6, 67.5)).toEqual([73, 68, 4]);
    expect(shown(59.5, 59.4)).toEqual([60, 59, 3]);
    for (const [performance, values] of [[73.04, 67.51], [0.4, 99.6]]) {
      const [p] = matrixPoints([row('kai', 2026, 10, performance, values)], 'latest', END);
      expect([Number.isInteger(p.performance), Number.isInteger(p.values)]).toEqual([true, true]);
    }
  });

  it('gives a person on two forms one place per form, each from that form only — never averaged together (AC-AA-13, AC-AA-54)', () => {
    // Max: Form B in February (60 / 60), Form A in August (80 / 100). Zoe: Form A only.
    const rows = [row('max', 2026, 1, 60, 60, 'form-b'), row('max', 2026, 7, 80, 100, 'form-a'), row('zoe', 2026, 10, 50, 50, 'form-a')];
    const points = (period: Parameters<typeof matrixPoints>[1]) =>
      matrixPoints(rows, period, END).map(p => [p.teacherId, p.familyId, p.performance, p.values, p.count]).sort((a, b) => String(a).localeCompare(String(b)));
    expect(points('year')).toEqual([['max', 'form-a', 80, 100, 1], ['max', 'form-b', 60, 60, 1], ['zoe', 'form-a', 50, 50, 1]]);
    expect(points('latest')).toEqual([['max', 'form-a', 80, 100, 1], ['max', 'form-b', 60, 60, 1], ['zoe', 'form-a', 50, 50, 1]]);
    // Each form's place is in its own box: High–High from Form A, Middle–Middle from Form B.
    const max = matrixPoints(rows, 'year', END).filter(p => p.teacherId === 'max');
    expect(max.map(p => [p.familyId, boxOf(p.performance, p.values, CUTS)]).sort()).toEqual([['form-a', 2], ['form-b', 4]]);
    // Only the ticked form's rows go in: Form A alone gives just August's.
    expect(matrixPoints(rows.filter(r => r.familyId === 'form-a'), 'year', END).find(p => p.teacherId === 'max'))
      .toMatchObject({ familyId: 'form-a', performance: 80, values: 100, count: 1 });
  });

  it('averages two appraisals on one form for the same month, should two ever exist (ADR 0029)', () => {
    const rows = [row('kim', 2026, 10, 80, 60), { ...row('kim', 2026, 10, 60, 80), appraisalId: 'kim-second' }];
    expect(matrixPoints(rows, { year: 2026, month: 10 }, END).map(p => [p.performance, p.values, p.count])).toEqual([[70, 70, 2]]);
  });

  it('gives one reason for anyone on the ticked forms who isn’t placed — not scored when they were appraised in the period, else not appraised (BR-AA-33)', () => {
    expect(notPlacedReason(0)).toBe('NOT_APPRAISED');
    expect(notPlacedReason(1)).toBe('NOT_SCORED');
    expect(notPlacedReason(2)).toBe('NOT_SCORED');
  });

  it('leaves out of a month anyone who joined after it, unless they were appraised for it; Latest and the average count everyone (BR-AA-55, AC-AA-50)', () => {
    const joinedJune = { year: 2026, month: 5 };
    expect(countsForPeriod(joinedJune, { year: 2026, month: 2 }, false)).toBe(false); // March: before they joined
    expect(countsForPeriod(joinedJune, { year: 2026, month: 2 }, true)).toBe(true); // …unless appraised for March
    expect(countsForPeriod(joinedJune, { year: 2026, month: 5 }, false)).toBe(true); // the month they joined counts
    expect(countsForPeriod(joinedJune, { year: 2026, month: 6 }, false)).toBe(true);
    expect(countsForPeriod(joinedJune, 'latest', false)).toBe(true);
    expect(countsForPeriod(joinedJune, 'year', false)).toBe(true);
    // Across a new year: joined January 2027 is after December 2026; joined December 2025 is before January 2026.
    expect(countsForPeriod({ year: 2027, month: 0 }, { year: 2026, month: 11 }, false)).toBe(false);
    expect(countsForPeriod({ year: 2025, month: 11 }, { year: 2026, month: 0 }, false)).toBe(true);
  });
});

describe('Talent matrix — the forms and period in the page address', () => {
  it('reads Latest appraisal when no period is given, and keeps 12-month average and a month as asked', () => {
    expect(parseMatrixQuery({}).data).toEqual({ forms: null, period: 'latest' });
    expect(parseMatrixQuery({ period: 'latest' }).data?.period).toBe('latest');
    expect(parseMatrixQuery({ period: 'year' }).data?.period).toBe('year');
    expect(parseMatrixQuery({ period: '2026-11' }).data?.period).toEqual({ year: 2026, month: 10 });
  });

  it('reads January as month 0 and December as month 11 (months are 0–11 inside, 01–12 in the address)', () => {
    expect(parseMatrixQuery({ period: '2026-01' }).data?.period).toEqual({ year: 2026, month: 0 });
    expect(parseMatrixQuery({ period: '2026-12' }).data?.period).toEqual({ year: 2026, month: 11 });
  });

  it('falls back to Latest appraisal for anything that isn’t a period — never an error (AC-AA-52, BR-AA-53)', () => {
    for (const period of ['2026-13', '2026-00', '2026-1', '26-11', ' 2026-11', '2026-11-01', '2026/11', 'forever', 'YEAR', '']) {
      const r = parseMatrixQuery({ period });
      expect([period, r.problem, r.data?.period]).toEqual([period, undefined, 'latest']);
    }
  });

  it('reads the ticked forms from a comma list — trimmed, each once, empty ones dropped', () => {
    expect(parseMatrixQuery({ forms: 'form-a' }).data?.forms).toEqual(['form-a']);
    expect(parseMatrixQuery({ forms: ' form-b , form-a,,form-b, ' }).data?.forms).toEqual(['form-b', 'form-a']);
  });

  it('tells “no forms asked” from “none ticked”: no forms → not chosen yet, exactly empty → none, only unusable ids → not chosen yet (BR-AA-58)', () => {
    // Not chosen yet (null) means the first form; none ticked ([]) means nothing is shown — never the same thing.
    expect(parseMatrixQuery({ period: 'year' }).data?.forms).toBeNull();
    expect(parseMatrixQuery({ forms: '' }).data?.forms).toEqual([]);
    expect(parseMatrixQuery({ forms: '', period: '2026-11' }).data).toEqual({ forms: [], period: { year: 2026, month: 10 } });
    // A link whose ids were all unusable reads as if none was asked — the first form — not as none ticked.
    for (const forms of [',,', ' , ', 'y'.repeat(37), `${'y'.repeat(37)},,${'z'.repeat(40)}`]) {
      const r = parseMatrixQuery({ forms });
      expect([forms, r.problem, r.data?.forms]).toEqual([forms, undefined, null]);
    }
  });

  it('drops an id over 36 characters, and reads only the first 50 ids (BR-AA-58)', () => {
    const id36 = 'x'.repeat(36);
    expect(parseMatrixQuery({ forms: `${id36},${'y'.repeat(37)},form-a` }).data?.forms).toEqual([id36, 'form-a']);
    const fifty = Array.from({ length: 50 }, (_, i) => `f${i}`);
    expect(parseMatrixQuery({ forms: [...fifty, 'form-a'].join(',') }).data?.forms).toEqual(fifty);
    expect(parseMatrixQuery({ forms: [...fifty.slice(0, 49), 'form-a'].join(',') }).data?.forms).toEqual([...fifty.slice(0, 49), 'form-a']);
  });

  it('refuses only a value that isn’t a single piece of text — such as a repeated period or forms (400)', () => {
    expect(parseMatrixQuery({ period: ['latest', 'year'] }).problem).toBe('Couldn’t read the period or forms.');
    expect(parseMatrixQuery({ forms: ['form-a', 'form-b'] }).problem).toBe('Couldn’t read the period or forms.');
    expect(parseMatrixQuery({ period: { a: 1 } }).problem).toBe('Couldn’t read the period or forms.');
    expect(parseMatrixQuery({ forms: 5 }).problem).toBe('Couldn’t read the period or forms.');
    expect(parseMatrixQuery({ period: '2026-11', forms: 'form-a', other: 'ignored' }).problem).toBeUndefined();
  });

  it('writes a month back as the address writes it — 2026-01 to 2026-12 — and Latest / 12-month average as words', () => {
    expect(monthParam({ year: 2026, month: 0 })).toBe('2026-01');
    expect(monthParam({ year: 2026, month: 10 })).toBe('2026-11');
    expect(monthParam({ year: 2026, month: 11 })).toBe('2026-12');
    expect(periodParam('latest')).toBe('latest');
    expect(periodParam('year')).toBe('year');
    expect(periodParam({ year: 2025, month: 2 })).toBe('2025-03');
    // What is written back reads back the same.
    for (let month = 0; month < 12; month++) expect(parseMatrixQuery({ period: periodParam({ year: 2026, month }) }).data?.period).toEqual({ year: 2026, month });
  });

  it('shows the ticked forms that are listed, in the list’s order; none left → the first listed form (AC-AA-53, BR-AA-58)', () => {
    const listed = ['assistant', 'teacher', 'teacher-2025'];
    expect(resolveForms(['teacher', 'assistant'], listed)).toEqual(['assistant', 'teacher']);
    expect(resolveForms(['teacher', 'no-such-form'], listed)).toEqual(['teacher']);
    expect(resolveForms(['no-such-form', 'legacy'], listed)).toEqual(['assistant']);
    expect(resolveForms(null, listed)).toEqual(['assistant']);
    expect(resolveForms(['teacher'], [])).toEqual([]);
    expect(resolveForms(null, [])).toEqual([]);
  });

  it('keeps none ticked as none — it never ticks the first form by itself (BR-AA-57, BR-AA-58)', () => {
    expect(resolveForms([], ['assistant', 'teacher'])).toEqual([]);
    expect(resolveForms([], [])).toEqual([]);
    // Not chosen yet is different: the first listed form.
    expect(resolveForms(null, ['assistant', 'teacher'])).toEqual(['assistant']);
  });
});
