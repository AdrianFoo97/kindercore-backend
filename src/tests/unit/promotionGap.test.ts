import { describe, it, expect } from 'vitest';
import { monthlyGapSen, partMonthSen, toSen } from '../../services/promotionGap.logic.js';

// Promotion set-aside — the monthly amount and a part month's share (promotion-set-aside.md BR-PSA-8, 9, 11). Whole sen.

const gap = (targetBasic: number, ownBasic: number, ownLevelPay = 0) => monthlyGapSen({ targetBasic, ownBasic, ownLevelPay });

describe('Promotion set-aside — the monthly amount', () => {
  it('is the next position’s basic pay less the person’s basic pay — RM 2,900 over RM 2,400 is RM 500 (AC-PSA-2)', () => {
    expect(gap(2900, 2400)).toBe(50_000);
  });

  it('takes off level pay too, which isn’t kept on promotion — RM 2,400 over RM 2,000 + RM 250 is RM 150 (BR-PSA-8)', () => {
    expect(gap(2400, 2000, 250)).toBe(15_000);
    expect(gap(2900, 2400, 60)).toBe(44_000);
  });

  it('is never below RM 0, when the person already earns as much or more (BR-PSA-9)', () => {
    expect(gap(2900, 2900)).toBe(0);
    expect(gap(2900, 2700, 200)).toBe(0);
    expect(gap(2900, 2800, 300)).toBe(0);
    expect(gap(0, 2400)).toBe(0); // the next position has no basic pay set yet
  });

  it('is right to the sen, whatever fractions a computer keeps — RM 2,900.10 over RM 2,400.35 is RM 499.75', () => {
    expect(gap(2900.1, 2400.35)).toBe(49_975);
    expect(gap(0.3, 0.1, 0.2)).toBe(0); // 0.1 + 0.2 is a hair over 0.3 to a computer
    expect(gap(1000.03, 1000.02)).toBe(1);
    expect([toSen(4.35), toSen(1.1), toSen(2400), toSen(0)]).toEqual([435, 110, 240_000, 0]); // 4.35 × 100 comes out as 434.99…
    expect(Number.isInteger(gap(2999.99, 2345.67, 12.34))).toBe(true);
  });
});

describe('Promotion set-aside — part of a month', () => {
  it('counts calendar days — promoted on 16 June, 15 of 30 days of RM 500 is RM 250 (BR-PSA-11)', () => {
    expect(partMonthSen(50_000, 15, 30)).toBe(25_000);
  });

  it('rounds to the nearest sen, and gives a whole month in full and no days nothing', () => {
    expect(partMonthSen(50_000, 15, 31)).toBe(24_194); // RM 241.935…
    expect(partMonthSen(50_000, 10, 31)).toBe(16_129); // RM 161.290…
    expect(partMonthSen(1, 1, 2)).toBe(1); // half a sen goes up
    for (const days of [28, 29, 30, 31]) {
      expect(partMonthSen(49_975, days, days)).toBe(49_975);
      expect(partMonthSen(49_975, 0, days)).toBe(0);
    }
    expect(partMonthSen(0, 15, 30)).toBe(0);
  });
});
