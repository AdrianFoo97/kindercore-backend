import { describe, it, expect } from 'vitest';
import { DECLINED_KEEP_DAYS, PAID_KEEP_YEARS, declinedReceiptDue, paidReceiptDue } from '../../services/rewardReceipts.logic.js';

// How long a reward receipt is kept (rewardReceipts.logic.ts; ADR 0073 §11; BR-PTS-319, 326): pure rules for the hourly job.

describe('Reward receipts — how long one is kept', () => {
  it('deletes a declined receipt from the 30th day after the decline, across a month and a year end — never before', () => {
    expect(DECLINED_KEEP_DAYS).toBe(30);
    expect(declinedReceiptDue('2026-11-01', '2026-11-30')).toBe(false);
    expect(declinedReceiptDue('2026-11-01', '2026-12-01')).toBe(true);
    expect(declinedReceiptDue('2026-12-15', '2027-01-13')).toBe(false);
    expect(declinedReceiptDue('2026-12-15', '2027-01-14')).toBe(true);
    expect(declinedReceiptDue('2026-11-01', '2026-11-01')).toBe(false);
  });

  it('keeps a paid receipt through 31 December of the paid year + 7, whatever day of the year it was paid — deleted from 1 January after', () => {
    expect(PAID_KEEP_YEARS).toBe(7);
    for (const paidOn of ['2026-01-01', '2026-12-31']) {
      expect(paidReceiptDue(paidOn, '2033-12-31'), paidOn).toBe(false);
      expect(paidReceiptDue(paidOn, '2034-01-01'), paidOn).toBe(true);
    }
    expect(paidReceiptDue('2026-06-15', '2026-06-15')).toBe(false);
  });
});
