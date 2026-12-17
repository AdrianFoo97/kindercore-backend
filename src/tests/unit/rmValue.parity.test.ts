import { describe, it, expect } from 'vitest';
import { existsSync } from 'fs';
import path from 'path';
import { RM_VALUE_MAX, isRmValue } from '../../services/points.logic.js';

// A reward's RM value is checked twice (points-rewards.md BR-PTS-26): the Settings form keeps Save off while what was
// typed is wrong (kindercore-frontend api/points.ts rmValueProblem), and the server refuses what it can't keep
// (points.logic isRmValue). If the two ever differ, HR sees Save on and gets refused, or Save off for a value the server
// would take. This runs the form's own code next to the server's over the same list. Skipped where the frontend source
// isn't present (e.g. the test server).

// Tests run from the kindercore-backend folder.
const FORM = path.resolve('../kindercore-frontend/src/api/points.ts');

/** What the test uses from the form's checks (typed here: the backend can't type-check the frontend's files). */
interface FormChecks { RM_VALUE_MAX: number; rmValueProblem(text: string): string | null }
// A plain path: a file URL would encode the space in the folder name, which the test runner can't load.
const loadForm = async () => (await import(/* @vite-ignore */ FORM.split(path.sep).join('/'))) as FormChecks;

/** Values HR might type: whole, decimals, zero, the most the column holds, and every kind of mistake. */
const TYPED = [
  '0', '0.0', '0.00', '1', '15', '15.5', '15.50', '007', '1200', '1200.75', '99999999.99', '99999999.9', '99999999',
  '100000000', '100000000.00', '123456789', '-1', '-0', '-15.50', '1.234', '0.001', '15.', '.5', '.50', '1,200', '1,200.00',
  'RM15', 'RM 15', '15RM', 'abc', '1e3', '1E3', '0x10', '15.5.5', '15..5', '+15', '١٥', '１５', 'Infinity', 'NaN',
];

describe.skipIf(!existsSync(FORM))('A reward’s RM value — the form and the server agree', () => {
  it('has the same largest RM value on both sides: RM 99,999,999.99', async () => {
    const form = await loadForm();
    expect(form.RM_VALUE_MAX).toBe(RM_VALUE_MAX);
    expect(RM_VALUE_MAX).toBe(99_999_999.99);
  });

  it('takes and refuses exactly the same typed values — whole, cents, zero, the largest, and every kind of mistake', async () => {
    const form = await loadForm();
    const disagree = TYPED.filter(text => (form.rmValueProblem(text) === null) !== isRmValue(text));
    expect(disagree, 'typed values the form and the server disagree on').toEqual([]);
    // Both sides really do take some and refuse some (a check that passed everything would agree too).
    expect(TYPED.filter(isRmValue)).toEqual(['0', '0.0', '0.00', '1', '15', '15.5', '15.50', '007', '1200', '1200.75', '99999999.99', '99999999.9', '99999999']);
  });

  it('agrees on every value from 0 to 20 in steps of a tenth of a cent — 2 decimals taken, a third refused', async () => {
    const form = await loadForm();
    const disagree: string[] = [];
    for (let milli = 0; milli <= 20_000; milli++) {
      for (const text of [(milli / 1000).toFixed(3), (milli / 1000).toFixed(2), (milli / 1000).toFixed(1), String(Math.floor(milli / 1000))]) {
        if ((form.rmValueProblem(text) === null) !== isRmValue(text)) disagree.push(text);
      }
    }
    expect(disagree).toEqual([]);
  });
});
