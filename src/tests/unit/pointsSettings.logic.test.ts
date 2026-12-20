import { describe, it, expect } from 'vitest';
import { usageOf, usageSince } from '../../services/pointsSettings.logic.js';

// How often an earning rule or a reward is used, for HR's Settings: the rules on their own, no database (ADR 0046;
// points-rewards.md BR-PTS-208). The counts themselves are in hr.pointsUsage.

describe('Earning rules and Rewards settings — how often something is used', () => {
  it('reads the database’s counts, which come as text, as numbers', () => {
    expect(usageOf({ last12Months: '12', total: 16, lastOn: '2026-12-01' })).toEqual({ last12Months: 12, total: 16, lastOn: '2026-12-01' });
    expect(usageOf({ last12Months: '0', total: '4', lastOn: '2025-03-03' })).toEqual({ last12Months: 0, total: 4, lastOn: '2025-03-03' });
  });

  it('says 0 times and no last day for something never used', () => {
    expect(usageOf(undefined)).toEqual({ last12Months: 0, total: 0, lastOn: null });
  });

  it('starts the last 12 months from the same day a year ago — on 1 January too, and on 29 February from 28 February', () => {
    expect(usageSince('2026-12-21')).toBe('2025-12-21');
    expect(usageSince('2027-01-01')).toBe('2026-01-01');
    expect(usageSince('2026-12-31')).toBe('2025-12-31');
    expect(usageSince('2028-02-29')).toBe('2027-02-28');
  });
});
