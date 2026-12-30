import { describe, it, expect } from 'vitest';
import {
  dummyPointsMessage, openingTopUp, planDummyPoints, seededRandom, type DummyReward, type DummyRule,
} from '../../services/pointsDummy.logic.js';

// Settings → Test → Seed dummy points (FB-102, dev and the test site only): what the dummy run plans — grants over last
// month and this month up to today, a few deductions, up to four redemptions — and the "Opening points" top-up that
// keeps a ledger from going below zero once earlier dummy points are taken away (points-rewards.md BR-PTS-3).

const always = (value: number) => () => value;
const RULE: DummyRule = { id: 'rule-1', label: 'Tidy classroom', amount: 5 };
const reward = (id: string, cost: number): DummyReward => ({ id, label: id, icon: 'gift', cost, rmValue: null });
const plan = (over: Partial<Parameters<typeof planDummyPoints>[0]> = {}) => planDummyPoints({
  people: ['t-a'], rules: [RULE], rewards: [], balances: new Map(), today: '2026-06-15', rand: always(0.5), ...over,
});
/** The first day of the month before `today`'s. */
const firstOfLastMonth = (today: string) => {
  const [y, m] = today.split('-').map(Number);
  return m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, '0')}-01`;
};
const isRealDate = (date: string) => new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) === date;

describe('Dummy points — which days the grants fall on', () => {
  it('reaches back from January to December of the year before', () => {
    // 0.999 every time: the most grants a month (three) on the last day it can be.
    const { grants } = plan({ today: '2027-01-15', rand: always(0.999) });
    expect(grants.map(g => g.date)).toEqual(['2026-12-31', '2026-12-31', '2026-12-31', '2027-01-15', '2027-01-15', '2027-01-15']);
  });

  it('puts this month’s grants only on the 1st when today is the 1st', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { grants } = plan({ today: '2027-03-01', people: ['t-a', 't-b', 't-c'], rand: seededRandom(seed) });
      for (const g of grants) expect(g.date === '2027-03-01' || (g.date >= '2027-02-01' && g.date <= '2027-02-28'), g.date).toBe(true);
    }
    expect(plan({ today: '2027-03-01', rand: always(0.999) }).grants.map(g => g.date))
      .toEqual(['2027-02-28', '2027-02-28', '2027-02-28', '2027-03-01', '2027-03-01', '2027-03-01']);
  });

  it('uses 29 February in a leap year, and never in another year', () => {
    expect(plan({ today: '2028-03-05', rand: always(0.999) }).grants[0].date).toBe('2028-02-29');
    expect(plan({ today: '2027-03-05', rand: always(0.999) }).grants[0].date).toBe('2027-02-28');
  });

  it('never dates anything after today, or before the 1st of last month, and every date is a real day', () => {
    for (const today of ['2026-01-01', '2026-01-31', '2026-02-28', '2026-03-31', '2026-12-17', '2028-02-29', '2028-03-01']) {
      for (let seed = 1; seed <= 100; seed++) {
        const p = plan({
          today, people: ['t-a', 't-b', 't-c', 't-d'], balances: new Map([['t-a', 500]]),
          rewards: [reward('cheap', 5)], rand: seededRandom(seed),
        });
        for (const date of [...p.grants.map(g => g.date), ...p.redemptions.map(r => r.date)]) {
          expect(date <= today, `${today}: ${date}`).toBe(true);
          expect(date >= firstOfLastMonth(today), `${today}: ${date}`).toBe(true);
          expect(isRealDate(date), date).toBe(true);
        }
      }
    }
  });

  it('gives each person no more than three grants a month, and sometimes none', () => {
    expect(plan({ rand: always(0.999) }).grants).toHaveLength(6);
    expect(plan({ rand: always(0) }).grants.filter(g => g.kind === 'earned')).toHaveLength(0);
  });
});

describe('Dummy points — deductions', () => {
  it('takes 10 points off only when the person has them, never taking them below zero', () => {
    // 0.16 every time: no grants (0.16 × 4 rounds down to 0) and a deduction is due (0.16 is under 1 in 6).
    expect(plan({ rand: always(0.16), balances: new Map([['t-a', 9]]) }).grants).toEqual([]);
    expect(plan({ rand: always(0.16), balances: new Map([['t-a', 10]]) }).grants).toEqual([
      { teacherId: 't-a', ruleId: null, label: 'Late without notice', delta: -10, date: '2026-06-15', kind: 'deducted' },
    ]);
  });

  it('takes points off about one person in six — none when the draw is exactly one in six', () => {
    expect(plan({ rand: always(1 / 6), balances: new Map([['t-a', 100]]) }).grants).toEqual([]);
  });

  it('counts the grants made this run towards what a deduction may take', () => {
    // Starting from 0: three 5-point grants last month (0.8 → three; rule and day draws 0), none this month (0), then a
    // deduction draw of 0.1 — due, and the 15 just granted cover it.
    const draws = [0.8, 0, 0, 0, 0, 0, 0, 0, 0.1];
    let i = 0;
    const { grants } = plan({ rand: () => draws[i++] });
    expect(grants.map(g => g.delta)).toEqual([5, 5, 5, -10]);
  });
});

describe('Dummy points — redemptions', () => {
  const people = ['t-a', 't-b', 't-c', 't-d', 't-e', 't-f'];
  const balances = new Map([['t-a', 1000], ['t-b', 500], ['t-c', 0], ['t-d', 40], ['t-e', 200], ['t-f', 300]]);

  it('makes at most four, for the people with the most points, each the cheapest reward they can afford, one in each state: in the wallet, pending, delivered and cancelled', () => {
    // 0.5 every time: two 5-point grants a month each (+20), no deductions.
    const { redemptions } = plan({ people, balances, rewards: [reward('big', 100), reward('small', 50), reward('huge', 10_000)], rand: always(0.5) });
    expect(redemptions.map(r => [r.teacherId, r.reward.id, r.status, r.date])).toEqual([
      ['t-a', 'small', 'redeemed', '2026-06-15'],
      ['t-b', 'small', 'pending', '2026-06-15'],
      ['t-f', 'small', 'delivered', '2026-06-15'],
      ['t-e', 'small', 'cancelled', '2026-06-15'],
    ]);
  });

  it('only redeems what the person can afford — exactly enough counts, a point short doesn’t', () => {
    // t-b: 30 + 20 granted = 50, exactly the cost; t-c: 29 + 20 = 49, one short.
    const { redemptions } = plan({
      people: ['t-a', 't-b', 't-c'], balances: new Map([['t-a', 1000], ['t-b', 30], ['t-c', 29]]),
      rewards: [reward('small', 50)], rand: always(0.5),
    });
    expect(redemptions.map(r => r.teacherId)).toEqual(['t-a', 't-b']);
  });

  it('makes none when no reward is on offer', () => {
    expect(plan({ people, balances, rewards: [], rand: always(0.5) }).redemptions).toEqual([]);
  });

  it('never leaves anyone below zero, whatever the draw', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const start = new Map([['t-a', 0], ['t-b', 12], ['t-c', 60]]);
      const p = plan({ people: ['t-a', 't-b', 't-c'], balances: start, rewards: [reward('a', 15), reward('b', 40)], rand: seededRandom(seed) });
      for (const id of ['t-a', 't-b', 't-c']) {
        const end = start.get(id)! + p.grants.filter(g => g.teacherId === id).reduce((s, g) => s + g.delta, 0)
          - p.redemptions.filter(r => r.teacherId === id && r.status !== 'cancelled').reduce((s, r) => s + r.reward.cost, 0);
        expect(end, `seed ${seed}, ${id}`).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

describe('Dummy points — earning rules and repeat runs', () => {
  it('uses the school’s live earning rules when there are some', () => {
    const rules: DummyRule[] = [RULE, { id: 'rule-2', label: 'Open day helper', amount: 20 }];
    const { grants } = plan({ people: ['t-a', 't-b', 't-c'], rules, rand: seededRandom(7) });
    expect(grants.length).toBeGreaterThan(0);
    for (const g of grants.filter(x => x.kind === 'earned')) expect(rules).toContainEqual({ id: g.ruleId, label: g.label, amount: g.delta });
  });

  it('falls back to four made-up reasons, linked to no rule, when the school has no live earning rules', () => {
    const fallback = new Map([['Perfect monthly attendance', 30], ['Helped at the open day', 20], ['Parent compliment', 15], ['Mentored a new teacher', 25]]);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 50; seed++) {
      for (const g of plan({ people: ['t-a', 't-b'], rules: [], rand: seededRandom(seed) }).grants.filter(x => x.kind === 'earned')) {
        expect(g.ruleId).toBeNull();
        expect(fallback.get(g.label), g.label).toBe(g.delta);
        seen.add(g.label);
      }
    }
    expect([...seen].sort()).toEqual([...fallback.keys()].sort());
  });

  it('plans exactly the same points for the same seed, and different ones for another', () => {
    const args = { people: ['t-a', 't-b', 't-c', 't-d'], balances: new Map([['t-a', 100]]), rewards: [reward('cheap', 10)], today: '2026-12-17' };
    expect(plan({ ...args, rand: seededRandom(20261217) })).toEqual(plan({ ...args, rand: seededRandom(20261217) }));
    expect(plan({ ...args, rand: seededRandom(20261217) })).not.toEqual(plan({ ...args, rand: seededRandom(20261218) }));
  });

  it('draws numbers from 0 up to (not including) 1, the same ones for the same seed', () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    const draws = Array.from({ length: 1000 }, () => a());
    expect(Array.from({ length: 1000 }, () => b())).toEqual(draws);
    for (const d of draws) { expect(d).toBeGreaterThanOrEqual(0); expect(d).toBeLessThan(1); }
    expect(new Set(draws).size).toBeGreaterThan(990);
  });
});

describe('Dummy points — opening points (BR-PTS-3)', () => {
  const at = (iso: string) => new Date(iso);

  it('needs none when the ledger never goes below zero', () => {
    expect(openingTopUp([])).toBeNull();
    expect(openingTopUp([
      { delta: 50, date: '2026-11-02', createdAt: at('2026-11-02T02:00:00Z') },
      { delta: -50, date: '2026-11-03', createdAt: at('2026-11-03T02:00:00Z') },
    ])).toBeNull();
  });

  it('adds exactly the lowest dip, dated on the first row’s day, one millisecond before it', () => {
    expect(openingTopUp([
      { delta: -80, date: '2026-11-05', createdAt: at('2026-11-05T03:00:00Z') },
      { delta: 30, date: '2026-11-06', createdAt: at('2026-11-06T03:00:00Z') },
      { delta: -70, date: '2026-11-07', createdAt: at('2026-11-07T03:00:00Z') },
      { delta: 200, date: '2026-11-08', createdAt: at('2026-11-08T03:00:00Z') },
    ])).toEqual({ amount: 120, date: '2026-11-05', createdAt: at('2026-11-05T02:59:59.999Z') });
  });

  it('reads the ledger by date, then by when each row was written — whatever order the rows come in', () => {
    // In date order: +100 (1 Nov), then on 2 Nov −150 written before +40 → lowest −50 (in the order given it would be −110).
    const rows = [
      { delta: 40, date: '2026-11-02', createdAt: at('2026-11-02T09:00:00Z') },
      { delta: -150, date: '2026-11-02', createdAt: at('2026-11-02T08:00:00Z') },
      { delta: 100, date: '2026-11-01', createdAt: at('2026-11-01T09:00:00Z') },
    ];
    expect(openingTopUp(rows)).toEqual({ amount: 50, date: '2026-11-01', createdAt: at('2026-11-01T08:59:59.999Z') });
    // A later-dated row written earlier still counts by its date.
    expect(openingTopUp([
      { delta: 10, date: '2026-11-03', createdAt: at('2026-11-01T00:00:00Z') },
      { delta: -10, date: '2026-11-02', createdAt: at('2026-11-02T00:00:00Z') },
    ])).toEqual({ amount: 10, date: '2026-11-02', createdAt: at('2026-11-01T23:59:59.999Z') });
  });

  it('leaves the rows it is given in their order', () => {
    const rows = [
      { delta: 5, date: '2026-11-02', createdAt: at('2026-11-02T00:00:00Z') },
      { delta: -9, date: '2026-11-01', createdAt: at('2026-11-01T00:00:00Z') },
    ];
    const copy = rows.map(r => ({ ...r }));
    openingTopUp(rows);
    expect(rows).toEqual(copy);
  });
});

describe('Dummy points — what Settings → Test says', () => {
  it('counts each kind, one without an s and the rest with one', () => {
    expect(dummyPointsMessage({ people: 1, grants: 1, deductions: 1, redemptions: 1, openings: 0 })).toBe(
      'Dummy happiness points for 1 staff: 1 grant, 1 deduction, 1 redemption.');
    expect(dummyPointsMessage({ people: 12, grants: 30, deductions: 0, redemptions: 4, openings: 0 })).toBe(
      'Dummy happiness points for 12 staff: 30 grants, 0 deductions, 4 redemptions.');
  });

  it('says how many people were given opening points, only when some were', () => {
    expect(dummyPointsMessage({ people: 3, grants: 2, deductions: 2, redemptions: 0, openings: 2 })).toBe(
      'Dummy happiness points for 3 staff: 2 grants, 2 deductions, 0 redemptions. Opening happiness points added for 2 staff, so no balance goes below zero.');
    expect(dummyPointsMessage({ people: 3, grants: 2, deductions: 2, redemptions: 0, openings: 1 })).toMatch(/Opening happiness points added for 1 staff,/);
  });
});
