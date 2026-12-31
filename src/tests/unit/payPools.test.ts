import { describe, it, expect } from 'vitest';
import { monthPool, poolWeight, settingNum, splitPool } from '../../services/poolMath.service.js';
import { poolPeriodPick, publishedPoolProgress, quarterMonths, YEAR_MONTHS } from '../../services/payPools.service.js';
import { noStoreApi } from '../../middlewares/noStore.middleware.js';

// Profit-sharing / annual-bonus pools are real RM paid to staff. The server
// works out each teacher's view so their phone never receives the school's
// finance figures — and, since staff see the team pool only (pay-pools.md
// BR-POOL-6, 9), never a personal share or a weight. The pool maths are the
// same cases as the frontend's poolMath tests.

const month = (revenue: number, staffCost: number, operatingCost: number, isForecast = false) =>
  ({ revenue, staffCost, operatingCost, isForecast });

describe('Pools on the server — which months pay in', () => {
  it('pays into the pool only in a month whose costs are within the target', () => {
    expect(monthPool(0, month(50_000, 20_000, 5_000), 0.6, 0.05)).toMatchObject({ hit: true, pool: 2_500, ratio: 0.5 });
    expect(monthPool(1, month(50_000, 30_000, 5_000), 0.6, 0.05)).toMatchObject({ hit: false, pool: 0, projectedPool: 0 });
    expect(monthPool(0, month(10_000, 6_000, 0), 0.6, 0.1).pool).toBe(1_000);
  });

  it('pays nothing for a forecast month or a month with no figures', () => {
    expect(monthPool(0, month(50_000, 20_000, 5_000, true), 0.6, 0.05)).toMatchObject({ hit: false, pool: 0, projectedPool: 2_500 });
    expect(monthPool(3, undefined, 0.6, 0.05)).toMatchObject({ monthIdx: 3, pool: 0, isForecast: true });
    expect(settingNum(0, 0, 1, 0.05)).toBe(0.05);
  });

  it('splits by weight to the sen, counting only active months', () => {
    expect(poolWeight([{ isActive: true, weight: 1 }, { isActive: false, weight: 1 }, { isActive: true, weight: 0.5 }], [0, 1, 2])).toBe(1.5);
    expect(splitPool([{ weight: 1 }, { weight: 1 }, { weight: 1 }], 100).map(r => r.amount)).toEqual([33.33, 33.33, 33.34]);
  });
});

describe('Pools on the server — what a teacher is sent', () => {
  // Q4 as Finance published it: October hit (RM 2,500 frozen), November missed, December not published yet.
  const published = new Map([[9, { poolAmount: 2_500, hit: true }], [10, { poolAmount: 0, hit: false }]]);
  const active = (w: number) => Array.from({ length: 12 }, () => ({ isActive: true, weight: w }));
  const notEmployed = Array.from({ length: 12 }, () => ({ isActive: false, weight: 0 }));
  const team = [{ teacherId: 'me', months: active(1) }, { teacherId: 'colleague', months: active(3) }];
  const me = { teacherId: 'me', excluded: false };

  it('sends a teacher the team pool and one answer on whether they’re in the split — never a personal share or a weight', () => {
    const p = publishedPoolProgress(published, team, quarterMonths(3), me);
    expect(Object.keys(p).sort()).toEqual(['elapsedCount', 'eligibility', 'hitsCount', 'months', 'poolAmount']);
    expect(p).toEqual({
      poolAmount: 2_500, hitsCount: 1, elapsedCount: 2, eligibility: 'eligible',
      months: [
        { monthIdx: 9, hit: true, isForecast: false, published: true },
        { monthIdx: 10, hit: false, isForecast: false, published: true },
        { monthIdx: 11, hit: false, isForecast: true, published: false },
      ],
    });
    // Her share would be RM 625 (25 %): neither the amount, the % nor the weights travel.
    const sent = JSON.stringify(p);
    for (const secret of ['myShare', 'mySharePct', 'share', 'isEligible', 'weight', 'colleague', 'revenue', 'staffCost', 'operatingCost', 'ratio', 'projectedPool', '625']) {
      expect(sent, secret).not.toContain(secret);
    }
  });

  it('tells someone HR left out of profit sharing that they’re excluded — even with weight — and still shows them the team pool', () => {
    const p = publishedPoolProgress(published, team, quarterMonths(3), { teacherId: 'me', excluded: true });
    expect(p).toMatchObject({ eligibility: 'excluded', poolAmount: 2_500, hitsCount: 1, elapsedCount: 2 });
    // Left out is said as such, not as "no weight" — even though the weight list leaves them off.
    expect(publishedPoolProgress(published, [], YEAR_MONTHS, { teacherId: 'me', excluded: true }).eligibility).toBe('excluded');
  });

  it('shows someone with no weight in the period as not eligible this period, with the team pool still there', () => {
    // Not on the team's weight list at all …
    expect(publishedPoolProgress(published, [{ teacherId: 'colleague', months: active(1) }], quarterMonths(3), me))
      .toMatchObject({ eligibility: 'notThisPeriod', poolAmount: 2_500 });
    // … or on it, but not employed in these months, or in a position with no weight.
    expect(publishedPoolProgress(published, [{ teacherId: 'me', months: notEmployed }], quarterMonths(3), me).eligibility).toBe('notThisPeriod');
    expect(publishedPoolProgress(published, [{ teacherId: 'me', months: active(0) }], quarterMonths(3), me).eligibility).toBe('notThisPeriod');
    // Weight in one month of the quarter is enough for that quarter, and not for another.
    const octoberOnly = Array.from({ length: 12 }, (_, i) => ({ isActive: i === 9, weight: i === 9 ? 1 : 0 }));
    expect(publishedPoolProgress(published, [{ teacherId: 'me', months: octoberOnly }], quarterMonths(3), me).eligibility).toBe('eligible');
    expect(publishedPoolProgress(published, [{ teacherId: 'me', months: octoberOnly }], quarterMonths(0), me).eligibility).toBe('notThisPeriod');
    expect(publishedPoolProgress(published, [{ teacherId: 'me', months: octoberOnly }], YEAR_MONTHS, me).eligibility).toBe('eligible');
  });
});

// Which period a staff member's pool read answers (ADR 0092; pay-pools.md BR-POOL-19, 53): the query as Express gives it
// (strings, or a list when a name is sent twice), Malaysia's today ('YYYY-MM-DD') and the first year anything was published.
// The server, not the phone, decides "now". 10 February 2027 is in Q1 2027; the last four quarters are Q2 2026 to Q1 2027.
describe('Pools on the server — which period a staff member may open (ADR 0092; BR-POOL-53)', () => {
  const FEB_10 = '2027-02-10';
  const period = (year: number, quarterIdx: number) => ({ kind: 'period', year, quarterIdx });
  const OUT_OF_RANGE = { kind: 'refused', message: 'Nothing is published for that period. Pick another one.' };
  const UNREADABLE = { kind: 'refused', message: 'Pick a valid year and quarter.' };

  it('opens this quarter in Malaysia when neither a year nor a quarter is asked for — even when only an earlier quarter has a published month (BR-POOL-14; AC-POOL-41)', () => {
    expect(poolPeriodPick({}, FEB_10, 2025)).toEqual(period(2027, 0));
    // 6 January 2027, with December 2026 the last month published: the new year and quarter, not Q4 2026.
    expect(poolPeriodPick({}, '2027-01-06', 2026)).toEqual(period(2027, 0));
    // 31 December 2026 is still Q4 2026.
    expect(poolPeriodPick({}, '2026-12-31', 2026)).toEqual(period(2026, 3));
  });

  it('answers any quarter from the first year anything was published up to this one — Q1 2025 to Q1 2027 on 10 February 2027', () => {
    for (const [year, quarter] of [[2025, 0], [2025, 1], [2025, 3], [2026, 0], [2026, 3], [2027, 0]]) {
      expect(poolPeriodPick({ year: String(year), quarter: String(quarter) }, FEB_10, 2025), `${year} Q${quarter + 1}`).toEqual(period(year, quarter));
    }
  });

  it('still answers each of the last four quarters while nothing has been published — the first year is then this year (BR-POOL-19)', () => {
    for (const [year, quarter] of [[2026, 1], [2026, 2], [2026, 3], [2027, 0]]) {
      expect(poolPeriodPick({ year: String(year), quarter: String(quarter) }, FEB_10, 2027), `${year} Q${quarter + 1}`).toEqual(period(year, quarter));
    }
  });

  it('opens a year on its own on its last quarter — Q4 for an earlier year, this quarter for this year — so the phone’s clock never decides', () => {
    expect(poolPeriodPick({ year: '2026' }, FEB_10, 2025)).toEqual(period(2026, 3));
    expect(poolPeriodPick({ year: '2025' }, FEB_10, 2025)).toEqual(period(2025, 3));
    expect(poolPeriodPick({ year: '2027' }, FEB_10, 2025)).toEqual(period(2027, 0));
    // 5 August 2026 is in Q3: this year opens on Q3, not on a quarter still to come.
    expect(poolPeriodPick({ year: '2026' }, '2026-08-05', 2025)).toEqual(period(2026, 2));
  });

  it('refuses a quarter after this one, a later year and anything before the first year with “Nothing is published for that period. Pick another one.”', () => {
    for (const query of [
      { year: '2027', quarter: '1' }, { year: '2028', quarter: '0' }, { year: '2030' }, { year: '2028' }, // after this quarter
      { year: '2024', quarter: '3' }, { year: '2024' }, // before the first year anything was published
    ]) expect(poolPeriodPick(query, FEB_10, 2025), JSON.stringify(query)).toEqual(OUT_OF_RANGE);
    // With nothing published, a quarter before the last four is refused.
    expect(poolPeriodPick({ year: '2026', quarter: '0' }, FEB_10, 2027)).toEqual(OUT_OF_RANGE);
  });

  it('refuses a year or quarter it can’t read — not a whole number, a quarter outside 0–3, a quarter with no year, a name sent twice — with “Pick a valid year and quarter.”', () => {
    for (const query of [
      { year: 'abc', quarter: '1' }, { year: '2026', quarter: '4' }, { year: '2026', quarter: '-1' }, { year: '2026', quarter: '1.5' },
      { year: '2026.5' }, { year: '', quarter: '1' }, { year: '2026', quarter: '' }, { quarter: '0' },
      { year: ['2026', '2027'], quarter: '1' }, { year: '2026', quarter: ['1', '2'] },
    ]) expect(poolPeriodPick(query, FEB_10, 2025), JSON.stringify(query)).toEqual(UNREADABLE);
  });
});

describe('API responses are never stored', () => {
  it('tells browsers and proxies not to keep any API response', () => {
    const headers: Record<string, string> = {};
    let passed = false;
    noStoreApi({} as never, { setHeader: (k: string, v: string) => { headers[k] = v; } } as never, () => { passed = true; });
    expect(headers['Cache-Control']).toBe('no-store');
    expect(passed).toBe(true);
  });
});
