import { describe, it, expect } from 'vitest';
import {
  hasLeft, isCurrentStaff, lastWorkingDayOf, malaysiaDate, malaysiaMonthIndex, malaysiaMonthStart, STAFF_LEFT_MESSAGE,
} from '../../services/staffAccess.service.js';

// Staff can't use the app once their Last Working Day has passed. The date
// picker saves the day as midnight UTC; the cut-off is midnight in Malaysia.

const LAST_DAY = new Date('2026-11-10T00:00:00Z'); // "Last Working Day: 10 Nov 2026"

describe('Staff access — locked out after the last working day', () => {
  it('still lets them in on their last working day, right up to midnight in Malaysia', () => {
    expect(hasLeft(LAST_DAY, new Date('2026-11-10T01:00:00Z'))).toBe(false); // 9am on the 10th
    expect(hasLeft(LAST_DAY, new Date('2026-11-10T15:59:00Z'))).toBe(false); // 11:59pm on the 10th
  });

  it('locks them out from the day after', () => {
    expect(hasLeft(LAST_DAY, new Date('2026-11-10T16:00:00Z'))).toBe(true); // midnight, the 11th
    expect(hasLeft(LAST_DAY, new Date('2027-01-01T00:00:00Z'))).toBe(true);
  });

  it('never locks out someone with no last working day, or one still in the future', () => {
    expect(hasLeft(null, new Date('2026-11-10T00:00:00Z'))).toBe(false);
    expect(hasLeft(LAST_DAY, new Date('2026-11-01T00:00:00Z'))).toBe(false);
  });

  it('reads days on the Malaysian calendar, not UTC', () => {
    expect(malaysiaDate(new Date('2026-11-10T16:30:00Z'))).toBe('2026-11-11');
    expect(malaysiaDate(new Date('2026-11-10T15:30:00Z'))).toBe('2026-11-10');
  });

  it('tells them only that the account is inactive, and who to contact — not their dates', () => {
    expect(STAFF_LEFT_MESSAGE).toBe('This account is inactive. Please contact the office if this is a mistake.');
  });
});

describe('The Malaysian month (school news’ monthly total, §17 BR-NB-85)', () => {
  it('turns to January at midnight on 1 January in Malaysia — 4 PM on 31 December in UTC', () => {
    const halfPastMidnight = new Date('2026-12-31T16:30:00Z'); // 12:30 AM, 1 Jan 2027 in Malaysia
    expect(malaysiaMonthIndex(halfPastMidnight)).toBe(0);
    expect(malaysiaMonthStart(halfPastMidnight).toISOString()).toBe('2026-12-31T16:00:00.000Z');
    const lastSecond = new Date('2026-12-31T15:59:59Z'); // 11:59:59 PM, 31 Dec in Malaysia
    expect(malaysiaMonthIndex(lastSecond)).toBe(11);
    expect(malaysiaMonthStart(lastSecond).toISOString()).toBe('2026-11-30T16:00:00.000Z');
  });

  it('starts each month at midnight Malaysia time, whatever the day or hour', () => {
    expect(malaysiaMonthStart(new Date('2026-12-03T02:00:00Z')).toISOString()).toBe('2026-11-30T16:00:00.000Z');
    expect(malaysiaMonthStart(new Date('2027-03-01T00:30:00Z')).toISOString()).toBe('2027-02-28T16:00:00.000Z'); // 8:30 AM, 1 Mar
    expect(malaysiaMonthIndex(new Date('2027-02-28T16:00:00Z'))).toBe(2);
  });
});

describe('Current staff and the Last Working Day (one rule for the Planner, the points list and the reporting line)', () => {
  it('counts someone as current staff up to midnight in Malaysia on their Last Working Day, and not from the day after', () => {
    const leaving = { isActive: true, resignedAt: LAST_DAY };
    expect(isCurrentStaff(leaving, new Date('2026-11-10T15:59:00Z'))).toBe(true); // 11:59pm on the 10th
    expect(isCurrentStaff(leaving, new Date('2026-11-10T16:00:00Z'))).toBe(false); // midnight, the 11th
  });

  it('counts someone with no Last Working Day, or one still to come, as current staff', () => {
    const now = new Date('2026-11-01T00:00:00Z');
    expect(isCurrentStaff({ isActive: true, resignedAt: null }, now)).toBe(true);
    expect(isCurrentStaff({ isActive: true, resignedAt: undefined }, now)).toBe(true);
    expect(isCurrentStaff({ isActive: true, resignedAt: LAST_DAY }, now)).toBe(true);
  });

  it('never counts a removed staff record as current staff, even with no Last Working Day', () => {
    const now = new Date('2026-11-01T00:00:00Z');
    expect(isCurrentStaff({ isActive: false, resignedAt: null }, now)).toBe(false);
    expect(isCurrentStaff({ isActive: false, resignedAt: LAST_DAY }, now)).toBe(false);
  });

  it('gives the Last Working Day as a Malaysian date, or nothing when none is saved', () => {
    expect(lastWorkingDayOf(LAST_DAY)).toBe('2026-11-10');
    // 12:30am on the 11th in Malaysia is still the 10th in UTC — the Malaysian day is the one shown.
    expect(lastWorkingDayOf(new Date('2026-11-10T16:30:00Z'))).toBe('2026-11-11');
    expect(lastWorkingDayOf(null)).toBeNull();
    expect(lastWorkingDayOf(undefined)).toBeNull();
  });
});
