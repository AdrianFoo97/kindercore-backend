import { describe, it, expect } from 'vitest';
import {
  COST_MAX, GRANT_MAX, LEDGER_KINDS, REASON_MAX, RULE_MAX, RULE_MIN, isAdjustment, isEarned, kindForAdjustment, replayBalances,
  totalBalance,
} from '../../services/points.logic.js';

// The points ledger's rules (points-rewards.md BR-PTS-9, 35; ADR 0037): which rows count as "earned", which HR may correct,
// what kind a manual grant or deduction is saved as, how a person's balance is totalled for the Malaysian month, and how
// the running balances are worked out again after a correction (BR-PTS-8).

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

describe('Points ledger — running balances after a correction (BR-PTS-8)', () => {
  const at = (minute: number) => new Date(Date.UTC(2026, 11, 5, 9, minute));
  const row = (id: string, delta: number, balanceAfter: number, date: string, minute = 0) => ({ id, delta, balanceAfter, date, createdAt: at(minute) });

  it('works the running balance out in date order, and by when each row was written on the same day — whatever order the rows come in', () => {
    const rows = [
      row('dec-10', 5, 0, '2026-12-10'),
      row('dec-03-later', 20, 0, '2026-12-03', 30),
      row('nov-28', 100, 0, '2026-11-28'),
      row('dec-03-first', -10, 0, '2026-12-03', 1),
    ];
    expect(replayBalances(rows)).toEqual([
      { id: 'nov-28', balanceAfter: 100 },
      { id: 'dec-03-first', balanceAfter: 90 },
      { id: 'dec-03-later', balanceAfter: 110 },
      { id: 'dec-10', balanceAfter: 115 },
    ]);
  });

  it('returns only the rows whose stored running balance is now wrong — the rows before the change stay as they are', () => {
    // A 30-point grant on the 3rd was corrected to 20: the row before it is still right; it and the one after are 10 out.
    const rows = [row('g1', 50, 50, '2026-12-01'), row('g2', 20, 80, '2026-12-03'), row('g3', 10, 90, '2026-12-04')];
    expect(replayBalances(rows)).toEqual([{ id: 'g2', balanceAfter: 70 }, { id: 'g3', balanceAfter: 80 }]);
    expect(replayBalances([row('g1', 50, 50, '2026-12-01'), row('g2', 30, 80, '2026-12-03')])).toEqual([]);
  });

  it('has nothing to change for an empty ledger — after the only grant is removed', () => {
    expect(replayBalances([])).toEqual([]);
  });

  it('leaves the rows it is given exactly as they were, order included', () => {
    const rows = [row('b', 5, 0, '2026-12-10'), row('a', 7, 0, '2026-12-01')];
    const copy = structuredClone(rows);
    replayBalances(rows);
    expect(rows).toEqual(copy);
  });

  it('takes a reason of up to 500 characters for a correction, a removal or a cancellation', () => {
    expect(REASON_MAX).toBe(500);
  });
});
