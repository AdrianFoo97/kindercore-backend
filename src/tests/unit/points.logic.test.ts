import { describe, it, expect } from 'vitest';
import {
  COST_MAX, GRANT_MAX, LEDGER_KINDS, RULE_MAX, RULE_MIN, isAdjustment, isEarned, kindForAdjustment, totalBalance,
} from '../../services/points.logic.js';

// The points ledger's rules (points-rewards.md BR-PTS-9, 35; ADR 0037): which rows count as "earned", which HR may correct,
// what kind a manual grant or deduction is saved as, and how a person's balance is totalled for the Malaysian month.

describe('Points ledger — kinds of row', () => {
  it('knows exactly five kinds of ledger row: earned, redeemed, deducted, refunded and lapsed', () => {
    expect([...LEDGER_KINDS]).toEqual(['earned', 'redeemed', 'deducted', 'refunded', 'lapsed']);
  });

  it('saves a manual grant as “earned” and a manual deduction as “deducted”', () => {
    expect(kindForAdjustment(30)).toBe('earned');
    expect(kindForAdjustment(1)).toBe('earned');
    expect(kindForAdjustment(-1)).toBe('deducted');
    expect(kindForAdjustment(-30)).toBe('deducted');
  });

  it('counts only a grant as points earned — never a deduction, a spend, a refund or a lapse', () => {
    expect(LEDGER_KINDS.filter(isEarned)).toEqual(['earned']);
  });

  it('lets HR correct or remove only a grant or a deduction — never a spend, a refund or a lapse', () => {
    expect(LEDGER_KINDS.filter(isAdjustment)).toEqual(['earned', 'deducted']);
  });

  it('keeps the limits: 10,000 points either way per grant, a rule worth 1 to 10,000, a reward costing up to 100,000', () => {
    expect({ GRANT_MAX, RULE_MIN, RULE_MAX, COST_MAX }).toEqual({ GRANT_MAX: 10_000, RULE_MIN: 1, RULE_MAX: 10_000, COST_MAX: 100_000 });
  });
});

describe('Points ledger — totalling a balance', () => {
  const row = (kind: string, delta: number, date: string) => ({ kind, delta, date });

  it('adds every kind to the current balance, but only grants to this month’s and the lifetime earned figures', () => {
    const rows = [
      row('earned', 100, '2026-03-02'),   // granted this month
      row('earned', 40, '2026-02-20'),    // granted last month
      row('deducted', -10, '2026-03-05'), // taken off this month
      row('redeemed', -80, '2026-03-06'), // spent on a reward
      row('refunded', 80, '2026-03-07'),  // a cancelled redemption's points back
      row('lapsed', -20, '2026-03-08'),   // lapsed when they left
    ];
    expect(totalBalance(rows, '2026-03')).toEqual({ current: 110, earnedThisMonth: 100, lifetimeEarned: 140 });
  });

  it('puts a grant in the month of its own date, so last month’s grant isn’t counted as this month’s', () => {
    const rows = [row('earned', 5, '2026-01-31'), row('earned', 7, '2026-02-01'), row('earned', 11, '2025-02-15')];
    expect(totalBalance(rows, '2026-02')).toEqual({ current: 23, earnedThisMonth: 7, lifetimeEarned: 23 });
    expect(totalBalance(rows, '2026-01').earnedThisMonth).toBe(5);
    expect(totalBalance(rows, '2025-12').earnedThisMonth).toBe(0); // December: nothing, even with grants either side
  });

  it('gives all zeros for someone with no ledger rows', () => {
    expect(totalBalance([], '2026-03')).toEqual({ current: 0, earnedThisMonth: 0, lifetimeEarned: 0 });
  });
});
