import { describe, it, expect } from 'vitest';
import { levelIncentivesSeen } from '../../services/positionPay.logic.js';

// Level incentives (ADR 0096): whoever may read school-wide pay gets the whole matrix; anyone else only the rows for the
// positions on their own career ladder; someone with no position, or no staff record, none.

const ROWS = [
  { id: 'li-1', positionId: 'P-JT', level: 1, amount: 50 },
  { id: 'li-2', positionId: 'P-JT', level: 2, amount: 100 },
  { id: 'li-3', positionId: 'P-ST', level: 1, amount: 150 },
  { id: 'li-4', positionId: 'P-OA', level: 1, amount: 40 },
  { id: 'li-5', positionId: 'P-PR', level: 1, amount: 500 },
];

describe('Level incentives — which rows a reader gets', () => {
  it('gives whoever may read school-wide pay every row, as stored', () => {
    expect(levelIncentivesSeen(ROWS, 'ALL')).toEqual(ROWS);
  });

  it('gives anyone else only the rows for the positions on their own ladder, in the stored order', () => {
    expect(levelIncentivesSeen(ROWS, new Set(['P-JT', 'P-ST'])).map(r => r.id)).toEqual(['li-1', 'li-2', 'li-3']);
  });

  it('gives none to someone with no ladder — no position, or no staff record', () => {
    expect(levelIncentivesSeen(ROWS, new Set())).toEqual([]);
  });
});
