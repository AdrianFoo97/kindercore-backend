import { describe, it, expect } from 'vitest';
import {
  DECLINE_GRACE_DAYS, DELIVERED_STATUSES, answerUseRefusal, askToUseRefusal, dateText, expiresAfterDecline, expiresOnFor, isExpired,
} from '../../services/rewardUse.logic.js';

// Using a received reward and its expiry — the pure rules (rewardUse.logic.ts). A delivered reward is asked to use by its
// owner (use_requested), then whole-school HR approves (used, final) or declines (back to delivered). A reward may carry
// "use within N days" (1–3,650): the last day is the Malaysian delivered day + N, copied onto it at delivery. "Expired" is
// worked out from today, never stored, and only a plain delivered one expires — one asked in time stays approvable.

const delivered = (expiresOn: string | null) => ({ status: 'delivered', expiresOn });

describe('Reward use — the last day it may be used', () => {
  it('is the delivered day plus the reward’s days, across a month and a year end — and no last day when the reward has no limit', () => {
    expect(expiresOnFor('2026-12-15', 7)).toBe('2026-12-22');
    expect(expiresOnFor('2026-12-30', 3)).toBe('2027-01-02');
    expect(expiresOnFor('2027-02-27', 2)).toBe('2027-03-01');
    expect(expiresOnFor('2026-12-15', 1)).toBe('2026-12-16');
    expect(expiresOnFor('2026-12-15', null)).toBeNull();
    expect(expiresOnFor('2026-12-15', undefined)).toBeNull();
  });

  it('counts as expired only the day after its last day, only while it’s plainly delivered — never one already asked to use, used, or with no limit', () => {
    expect(isExpired(delivered('2026-12-22'), '2026-12-22')).toBe(false); // its last day: still usable
    expect(isExpired(delivered('2026-12-22'), '2026-12-23')).toBe(true);
    expect(isExpired({ status: 'use_requested', expiresOn: '2026-12-22' }, '2027-01-10')).toBe(false); // asked in time
    expect(isExpired({ status: 'used', expiresOn: '2026-12-22' }, '2027-01-10')).toBe(false);
    expect(isExpired(delivered(null), '2099-01-01')).toBe(false);
  });

  it('writes a day as “12 Mar 2027” for the server’s sentences', () => {
    expect(dateText('2027-03-12')).toBe('12 Mar 2027');
    expect(dateText('2026-12-01')).toBe('1 Dec 2026');
  });

  it('keeps the ones asked to use and used on HR’s Delivered list', () => {
    expect([...DELIVERED_STATUSES]).toEqual(['delivered', 'use_requested', 'used']);
  });
});

describe('Reward use — when the owner may ask to use it', () => {
  const TODAY = '2026-12-15';

  it('lets them ask for a delivered one, with no day, today, a later day, or its last day', () => {
    for (const day of [null, TODAY, '2026-12-20', '2026-12-22']) expect(askToUseRefusal(delivered('2026-12-22'), day, TODAY), String(day)).toBeNull();
    expect(askToUseRefusal(delivered(null), '2030-01-01', TODAY)).toBeNull(); // no limit
  });

  it('refuses one already asked, already used, cancelled, or not delivered yet — each with its own words', () => {
    expect(askToUseRefusal({ status: 'use_requested', expiresOn: null }, null, TODAY)).toBe('You’ve already asked to use this reward.');
    expect(askToUseRefusal({ status: 'used', expiresOn: null }, null, TODAY)).toBe('This reward was already used.');
    expect(askToUseRefusal({ status: 'cancelled', expiresOn: null }, null, TODAY)).toBe('This reward was cancelled.');
    for (const status of ['redeemed', 'pending']) expect(askToUseRefusal({ status, expiresOn: null }, null, TODAY)).toBe('This reward hasn’t been delivered yet.');
  });

  it('refuses an expired one with the day it expired, a day already past, and a day after it expires', () => {
    expect(askToUseRefusal(delivered('2026-12-14'), null, TODAY)).toBe('This reward expired on 14 Dec 2026.');
    expect(askToUseRefusal(delivered('2026-12-22'), '2026-12-14', TODAY)).toBe('Choose today or a later day.');
    expect(askToUseRefusal(delivered('2026-12-22'), '2026-12-23', TODAY)).toBe('Choose a day by 22 Dec 2026, when this reward expires.');
  });
});

describe('Reward use — when HR may answer an ask', () => {
  it('answers only one waiting to be used; one used, cancelled or no longer asked says why', () => {
    expect(answerUseRefusal('use_requested')).toBeNull();
    expect(answerUseRefusal('used')).toBe('This reward was already used.');
    expect(answerUseRefusal('cancelled')).toBe('This reward was cancelled.');
    for (const status of ['delivered', 'redeemed', 'pending']) expect(answerUseRefusal(status)).toBe('This reward isn’t waiting for approval to use any more.');
  });
});

describe('Reward use — 7 more days after a late decline (user, 2026-12-24: “7 more days to ask again”)', () => {
  it('gives 7 days from the decline day when HR declines after its last day — it was asked in time — and each later late decline the same way', () => {
    expect(DECLINE_GRACE_DAYS).toBe(7);
    expect(expiresAfterDecline('2026-12-31', '2027-01-02')).toBe('2027-01-09');
    expect(expiresAfterDecline('2027-01-09', '2027-01-12')).toBe('2027-01-19');
  });

  it('keeps its last day when HR declines on or before it, and keeps no limit as no limit', () => {
    expect(expiresAfterDecline('2026-12-31', '2026-12-30')).toBe('2026-12-31');
    expect(expiresAfterDecline('2026-12-31', '2026-12-31')).toBe('2026-12-31');
    expect(expiresAfterDecline(null, '2027-01-02')).toBeNull();
  });
});
