import { describe, it, expect } from 'vitest';
import {
  MAX_PUBLISH_AMOUNT, POOL_PUBLISHED_BODY, amountProblem, bonusPublishedText, chosenProblem, poolPublishedText, publishedPerMonth, publishOverrideProblem, publishProblem, publishedMonths,
  quarterOf, suggestionOf, toSen, unpublishProblem,
  type PublicationRow,
} from '../../services/profitSharePublish.logic.js';
import { publishedPoolProgress } from '../../services/payPools.service.js';

// Publishing a month — the rules on their own (no database). Since the annual bonus is published on its own (ADR 0090;
// pay-pools.md BR-POOL-42 to 52) the same rules serve both kinds — the team pool and the annual bonus — each a month's
// { hit, amount }: each service maps its own table's columns (poolAmount, or the bonus table's amount) in and out.

const row = (month: number, action: PublicationRow['action'], at: string, amount: number | null = null, hit: boolean | null = null): PublicationRow =>
  ({ year: 2026, month, action, amount, hit, reason: action === 'UNPUBLISHED' ? 'Wrong costs' : null, byName: 'Fiona', createdAt: new Date(at) });

describe('Profit sharing — publishing a month', () => {
  it('counts a month as published only while its latest action is a publish, at the amount frozen then', () => {
    const rows = [
      row(0, 'PUBLISHED', '2026-02-02', 1200, true),
      row(1, 'PUBLISHED', '2026-03-02', 900, true), row(1, 'UNPUBLISHED', '2026-03-05'),
      row(2, 'PUBLISHED', '2026-04-02', 500, true), row(2, 'UNPUBLISHED', '2026-04-03'), row(2, 'PUBLISHED', '2026-04-04', 650, true),
    ];
    const p = publishedMonths(rows, 2026);
    expect([...p.keys()].sort()).toEqual([0, 2]);
    expect(p.get(2)).toMatchObject({ amount: 650, hit: true });
    expect(publishedMonths(rows, 2025).size).toBe(0);
  });

  it('publishes only a finished month that isn’t already published, and takes one back only with a reason', () => {
    expect(publishProblem(false, false)).toBeNull();
    expect(publishProblem(true, false)).toMatch(/already published/);
    expect(publishProblem(false, true)).toMatch(/hasn’t finished/);
    expect(unpublishProblem(true, 'Costs were entered twice')).toBeNull();
    expect(unpublishProblem(true, '   ')).toMatch(/why/);
    expect(unpublishProblem(false, 'x')).toMatch(/isn’t published/);
    expect(toSen(123.456)).toBe(123.46);
  });

  it('shows staff only the published months of a quarter — a month not published yet adds nothing to the pool', () => {
    const team = [
      { teacherId: 't1', months: [{ isActive: true, weight: 3 }, { isActive: true, weight: 3 }, { isActive: true, weight: 3 }] },
      { teacherId: 't2', months: [{ isActive: true, weight: 1 }, { isActive: true, weight: 1 }, { isActive: true, weight: 1 }] },
    ];
    const t1 = { teacherId: 't1', excluded: false };
    const p = publishedPoolProgress(new Map([[0, { poolAmount: 1000, hit: true }]]), team, [0, 1, 2], t1);
    expect(p.months).toEqual([
      { monthIdx: 0, hit: true, isForecast: false, published: true },
      { monthIdx: 1, hit: false, isForecast: true, published: false },
      { monthIdx: 2, hit: false, isForecast: true, published: false },
    ]);
    // The team pool only — t1's 75 % (RM 750) is not sent (BR-POOL-6).
    expect(p).toEqual({ months: p.months, poolAmount: 1000, hitsCount: 1, elapsedCount: 1, eligibility: 'eligible' });
    expect(publishedPoolProgress(new Map(), team, [0, 1, 2], t1)).toEqual({
      months: p.months.map(m => ({ ...m, hit: false, isForecast: true, published: false })), poolAmount: 0, hitsCount: 0, elapsedCount: 0, eligibility: 'eligible',
    });
  });
});

describe('Publishing a month with a chosen target and amount — the team pool or the annual bonus (ADR 0069, 0090; BR-POOL-34 to 41, 45, 46)', () => {
  const SUGGESTION = { hit: true, amount: 1500 };

  it('needs no reason for publishing exactly the suggestion — to the sen — but keeps one given anyway', () => {
    expect(publishOverrideProblem({ ...SUGGESTION }, SUGGESTION, null)).toBeNull();
    expect(publishOverrideProblem({ ...SUGGESTION }, SUGGESTION, undefined)).toBeNull();
    expect(publishOverrideProblem({ hit: true, amount: 1500.001 }, SUGGESTION, null)).toBe('Enter an amount like 1500.00.');
    expect(publishOverrideProblem({ ...SUGGESTION }, SUGGESTION, 'Checked with the owner')).toBeNull();
  });

  it('refuses a different target or amount without a reason — “Give a reason for the change.” — and takes it with one', () => {
    const missed = { hit: false, amount: 0 };
    for (const [chosen, suggestion] of [
      [{ hit: true, amount: 1500 }, missed], // a missed month published as hit
      [{ ...SUGGESTION, amount: 1400 }, SUGGESTION],
      [{ ...SUGGESTION, amount: 1500.01 }, SUGGESTION], // a sen differs
      [missed, SUGGESTION], // a hit month published as missed
    ] as const) {
      expect(publishOverrideProblem(chosen, suggestion, null), JSON.stringify(chosen)).toBe('Give a reason for the change.');
      expect(publishOverrideProblem(chosen, suggestion, '   '), JSON.stringify(chosen)).toBe('Give a reason for the change.');
      expect(publishOverrideProblem(chosen, suggestion, 'Late invoice counted'), JSON.stringify(chosen)).toBeNull();
    }
  });

  it('keeps a reason to 500 characters — 501 is refused, even when the figures match', () => {
    const changed = { ...SUGGESTION, amount: 1000 };
    expect(publishOverrideProblem(changed, SUGGESTION, 'x'.repeat(500))).toBeNull();
    expect(publishOverrideProblem(changed, SUGGESTION, 'x'.repeat(501))).toBe('Keep the reason to 500 characters.');
    expect(publishOverrideProblem(SUGGESTION, SUGGESTION, 'x'.repeat(501))).toBe('Keep the reason to 500 characters.');
  });

  it('takes amounts from RM 0 to RM 1,000,000.00 with up to two decimals — refusing negative, three decimals, not a number, and more', () => {
    for (const ok of [0, 0.01, 1500.5, 1500.25, MAX_PUBLISH_AMOUNT]) expect(amountProblem(ok), String(ok)).toBeNull();
    for (const bad of [-0.01, -5, 1500.001, Number.NaN, Number.POSITIVE_INFINITY]) expect(amountProblem(bad), String(bad)).toBe('Enter an amount like 1500.00.');
    expect(amountProblem(MAX_PUBLISH_AMOUNT + 0.01)).toBe('Up to RM 1,000,000.00.');
    expect(amountProblem(10_000_000)).toBe('Up to RM 1,000,000.00.');
  });

  it('refuses a missed month with any amount in it — never set to 0 quietly — and a wrong amount on a hit month', () => {
    expect(chosenProblem({ hit: false, amount: 0 })).toBeNull();
    expect(chosenProblem({ hit: false, amount: 50 })).toBe('A missed month puts nothing in the pool.');
    expect(chosenProblem({ hit: false, amount: 0.01 })).toBe('A missed month puts nothing in the pool.');
    expect(chosenProblem({ hit: true, amount: -1 })).toBe('Enter an amount like 1500.00.');
    expect(publishOverrideProblem({ hit: false, amount: 50 }, SUGGESTION, 'Owner said so')).toBe('A missed month puts nothing in the pool.');
  });

  it('reads an old row’s suggestion as what it published, and a new row’s as stored — marking it changed only when they differ', () => {
    const base = { year: 2026, month: 3, action: 'PUBLISHED' as const, byName: 'Fiona', createdAt: new Date('2026-05-02'), reason: null };
    const old: PublicationRow = { ...base, amount: '1200.00', hit: true };
    expect(suggestionOf(old)).toEqual({ hit: true, amount: 1200 });
    expect(publishedMonths([old], 2026).get(3)).toMatchObject({ suggested: { hit: true, amount: 1200 }, overridden: false });
    const chosen: PublicationRow = {
      ...base, amount: '1500.00', hit: true, reason: 'Late invoice counted', suggestedHit: false, suggestedAmount: '0.00',
    };
    expect(publishedMonths([chosen], 2026).get(3)).toMatchObject({
      amount: 1500, hit: true, suggested: { hit: false, amount: 0 }, overridden: true, reason: 'Late invoice counted',
    });
    // A stored suggestion with no amount kept: the amount published stands in for it.
    expect(suggestionOf({ ...base, amount: '900.00', hit: true, suggestedHit: true, suggestedAmount: null })).toEqual({ hit: true, amount: 900 });
    // A take-back has no suggestion.
    expect(suggestionOf({ ...base, action: 'UNPUBLISHED', amount: null, hit: null })).toBeNull();
  });
});

describe('The Team pool row on the notice board (ADR 0075; BR-NB-118 to 122; AC-NB-118 to 121)', () => {
  const pub = (year: number, month: number, action: PublicationRow['action'], at: string) => ({ ...row(month, action, at, action === 'PUBLISHED' ? 900 : null, true), year });

  it('lists each month still published once, the latest calendar month first — not the latest publish: republishing an older month doesn’t put it first (AC-NB-120; BR-NB-136)', () => {
    const rows = [pub(2026, 8, 'PUBLISHED', '2026-10-02T02:00:00Z'), pub(2026, 9, 'PUBLISHED', '2026-11-03T02:00:00Z'), pub(2026, 8, 'PUBLISHED', '2026-11-20T02:00:00Z')];
    const months = publishedPerMonth(rows);
    expect(months.map(r => [r.month, r.createdAt.toISOString()])).toEqual([[9, '2026-11-03T02:00:00.000Z'], [8, '2026-11-20T02:00:00.000Z']]);
    // Across a year end, December 2026 comes after January 2027.
    expect(publishedPerMonth([pub(2026, 11, 'PUBLISHED', '2027-01-05T02:00:00Z'), pub(2027, 0, 'PUBLISHED', '2027-02-03T02:00:00Z')]).map(r => [r.year, r.month])).toEqual([[2027, 0], [2026, 11]]);
  });

  it('falls back to the month before when the latest is taken back, and shows nothing when none is published (AC-NB-121)', () => {
    const rows = [pub(2026, 8, 'PUBLISHED', '2026-10-02T02:00:00Z'), pub(2026, 9, 'PUBLISHED', '2026-11-03T02:00:00Z'), pub(2026, 9, 'UNPUBLISHED', '2026-11-05T02:00:00Z')];
    expect(publishedPerMonth(rows).map(r => r.month)).toEqual([8]);
    expect(publishedPerMonth([pub(2026, 9, 'PUBLISHED', '2026-11-03T02:00:00Z'), pub(2026, 9, 'UNPUBLISHED', '2026-11-05T02:00:00Z')])).toEqual([]);
    expect(publishedPerMonth([])).toEqual([]);
  });

  it('names the month only — with its year only when it isn’t this year where the reader is (Malaysia time) — and points to My Pay, never an amount (BR-NB-119, 153; ADR 0092)', () => {
    // The last argument is when the board is read, not when the month was published: a line gains its year on 1 January.
    expect(poolPublishedText(2026, 6, new Date('2026-08-04T02:00:00Z'))).toBe('July’s team pool is published');
    expect(poolPublishedText(2026, 4, new Date('2027-02-10T02:00:00Z'))).toBe('May 2026’s team pool is published'); // AC-NB-119
    expect(poolPublishedText(2025, 4, new Date('2027-02-10T02:00:00Z'))).toBe('May 2025’s team pool is published'); // AC-NB-153
    // 23:30 on 31 December in Malaysia is still 2026 there; at 00:30 on 1 January it is 2027, though UTC is still on 31 December.
    expect(poolPublishedText(2026, 10, new Date('2026-12-31T15:30:00Z'))).toBe('November’s team pool is published');
    expect(poolPublishedText(2026, 10, new Date('2026-12-31T16:30:00Z'))).toBe('November 2026’s team pool is published');
    // The annual bonus's line follows the same rule, in any later year (AC-NB-151).
    expect(bonusPublishedText(2026, 11, new Date('2027-01-06T02:00:00Z'))).toBe('December 2026’s annual bonus is published');
    expect(bonusPublishedText(2026, 11, new Date('2028-03-01T02:00:00Z'))).toBe('December 2026’s annual bonus is published');
    expect(bonusPublishedText(2027, 6, new Date('2027-08-05T04:00:00Z'))).toBe('July’s annual bonus is published');
    expect(POOL_PUBLISHED_BODY).toBe('See My Pay.');
    expect(`${poolPublishedText(2026, 6, new Date())} ${POOL_PUBLISHED_BODY}`).not.toMatch(/RM|\d+\.\d\d|hit|miss|share/i);
  });

  it('opens the pay pool page on the month’s quarter: January–March is Q1, December Q4', () => {
    expect([quarterOf(2026, 0), quarterOf(2026, 2), quarterOf(2026, 3), quarterOf(2026, 11)]).toEqual(['2026-Q1', '2026-Q1', '2026-Q2', '2026-Q4']);
  });
});
