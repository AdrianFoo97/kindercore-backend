import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { monthlyGapSen, toSen } from '../../services/promotionGap.logic.js';

// A promotion set-aside's monthly amount is the same sum as Grow My Pay's “Get promoted” in the staff app (BR-PSA-8). That
// page works it out in the browser and must not be edited, so the sum lives twice (ADR 0032): this fails if the page's
// code changes, or if the two ever give different amounts. Skipped where the frontend isn't present (the test server).

// Tests run from the kindercore-backend folder.
const GROW_MY_PAY = path.resolve('../kindercore-frontend/src/pages/TeacherCompensationPage.tsx');

/** The sum as it stands on the page. */
const SUM = [
  'const cur = careerData.currentPosition;',
  'const next = careerData.nextPosition;',
  'const currentTotalBasic = (cur?.basicSalary ?? 0) + compensationData.levelIncentive;',
  'compensationData.basicSalaryUplift = next ? Math.max(0, (next.basicSalary ?? 0) - currentTotalBasic) : 0;',
];
/** Every statement on the page that begins like this, on one line each. */
const statements = (source: string, begins: string) =>
  source.split(begins).slice(1).map(rest => `${begins}${rest.slice(0, rest.indexOf(';') + 1)}`.replace(/\s+/g, ' '));

describe.skipIf(!existsSync(GROW_MY_PAY))('Promotion set-aside — the same sum as Grow My Pay', () => {
  const page = existsSync(GROW_MY_PAY) ? readFileSync(GROW_MY_PAY, 'utf8') : '';

  it('finds Grow My Pay’s sum unchanged — if this fails, the page’s code was edited: check the set-aside’s sum still matches it', () => {
    for (const line of SUM) expect(statements(page, line.slice(0, line.indexOf('=') + 1))).toEqual([line]);
    // The level pay it takes off: none for fixed pay, else what the server says theirs is.
    expect(statements(page, 'compensationData.levelIncentive =')).toEqual([
      'compensationData.levelIncentive = 0;', 'compensationData.levelIncentive = breakdown.levelIncentive ?? 0;',
    ]);
  });

  it('gives the same amount as Grow My Pay for every pay — running the page’s own code', () => {
    const code = SUM.map(line => statements(page, line.slice(0, line.indexOf('=') + 1))[0]).join('\n');
    const browserSum = new Function('careerData', 'compensationData', `${code}\nreturn compensationData.basicSalaryUplift;`) as
      (career: object, pay: object) => number;
    const basics = [0, 1700, 2000, 2399.99, 2400, 2400.35, 2900, 2900.1];
    let checked = 0;
    for (const targetBasic of basics) for (const ownBasic of basics) for (const ownLevelPay of [0, 60, 250.5]) {
      const shown = browserSum({ currentPosition: { basicSalary: ownBasic }, nextPosition: { basicSalary: targetBasic } }, { levelIncentive: ownLevelPay });
      expect(monthlyGapSen({ targetBasic, ownBasic, ownLevelPay }), `${targetBasic} over ${ownBasic} + ${ownLevelPay}`).toBe(toSen(shown));
      checked += 1;
    }
    expect(checked).toBe(192);
    expect(browserSum({ currentPosition: { basicSalary: 2400 }, nextPosition: { basicSalary: 2900 } }, { levelIncentive: 0 })).toBe(500);
  });
});
