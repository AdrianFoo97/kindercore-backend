import { describe, it, expect } from 'vitest';
import {
  DECLINE_GRACE_DAYS, DELIVERED_STATUSES, NO_OK_NEEDED, NO_RECEIPT_FILE, RECEIPT_NEEDS_RM, SWITCH_NEEDS_OK, answerUseRefusal, askToUseRefusal,
  cancelRefusal, dateText, expiresAfterDecline, expiresOnFor, freedBySwitchOff, isExpired, markPaidProblem, payableSen, receiptProblem,
  receiptStateOf, rewardSwitchProblem, rmToSen, spentSenOf,
} from '../../services/rewardUse.logic.js';
import { RECEIPTS_TOO_MANY, RECEIPT_TOO_BIG, RECEIPT_TYPE_MESSAGE } from '../../services/medicalClaims.logic.js';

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

describe('Reward switches — which go together (ADR 0073 §1; AC-PTS-338, 363, 364)', () => {
  const on = { needsUseApproval: true, readyAtOnce: false, needsReceipt: false };
  it('allows the five flows — HR’s OK alone or off alone, with ready at once, with a receipt, or both', () => {
    for (const s of [
      { ...on, needsUseApproval: false }, on, { ...on, readyAtOnce: true }, { ...on, needsReceipt: true }, { ...on, readyAtOnce: true, needsReceipt: true },
    ]) expect(rewardSwitchProblem(s, '15.00'), JSON.stringify(s)).toBeNull();
  });

  it('refuses ready at once or a receipt without HR’s OK, and a receipt without an RM value above RM 0.00 — never switching anything itself', () => {
    expect(rewardSwitchProblem({ needsUseApproval: false, readyAtOnce: true, needsReceipt: false }, '15')).toBe(SWITCH_NEEDS_OK);
    expect(rewardSwitchProblem({ needsUseApproval: false, readyAtOnce: false, needsReceipt: true }, '15')).toBe(SWITCH_NEEDS_OK);
    expect(SWITCH_NEEDS_OK).toBe('Turn on Needs HR’s OK to use first.');
    for (const rm of [null, undefined, '0', '0.00', 0, 'abc']) expect(rewardSwitchProblem({ ...on, needsReceipt: true }, rm), String(rm)).toBe(RECEIPT_NEEDS_RM);
    expect(RECEIPT_NEEDS_RM).toBe('Set an RM value above RM 0.00 to need a receipt.');
    expect(rewardSwitchProblem({ ...on, needsReceipt: true }, '0.01')).toBeNull();
    // No receipt: an RM value of 0 is fine.
    expect(rewardSwitchProblem(on, '0.00')).toBeNull();
  });
});

describe('Reward receipts — money in whole sen (ADR 0073 §4, 5; AC-PTS-343)', () => {
  it('turns an RM value into whole sen — “15”, “15.5”, “15.50” — and gives none for no value or one that isn’t RM', () => {
    expect([rmToSen('15'), rmToSen('15.5'), rmToSen('15.50'), rmToSen(15), rmToSen(' 0.01 ')]).toEqual([1500, 1550, 1550, 1500, 1]);
    for (const v of [null, undefined, '', '-1', '1.234', 'RM15', '1,500']) expect(rmToSen(v as never), String(v)).toBeNull();
  });

  it('pays what was spent, up to the RM value — RM 12.00 of RM 15.00 pays RM 12.00, RM 18.00 pays RM 15.00, exactly RM 15.00 pays it all — and nothing with no value', () => {
    expect(payableSen(1200, '15.00')).toBe(1200);
    expect(payableSen(1800, '15.00')).toBe(1500);
    expect(payableSen(1500, '15')).toBe(1500);
    expect(payableSen(1200, null)).toBe(0);
  });

  it('reads the amount spent only as ringgit with at most 2 decimals, kept as typed — “RM12”, “-1”, “12.345” and “1,200” aren’t amounts', () => {
    expect([spentSenOf('12'), spentSenOf('12.5'), spentSenOf('12.50'), spentSenOf(' 12.50 ')]).toEqual([1200, 1250, 1250, 1250]);
    for (const v of ['RM12', '-1', '12.345', '1,200', '', '.5', '12.']) expect(spentSenOf(v), v).toBeNull();
  });
});

describe('Reward receipts — what can be sent (BR-PTS-314, 315; AC-PTS-340 to 344)', () => {
  const PNG = { mimetype: 'image/png', size: 1000 };
  const ok = { spent: '12.50', receiptDate: '2027-01-12', files: [PNG] };
  const facts = { theirsSince: '2027-01-10', expiresOn: '2027-02-09', today: '2027-01-15' };
  it('takes 1 to 3 photos or PDFs, an amount above 0 and a date from the day it became theirs to today and its last day — its first and last days included', () => {
    expect(receiptProblem(ok, facts)).toBeNull();
    expect(receiptProblem({ ...ok, receiptDate: '2027-01-10' }, facts)).toBeNull();
    expect(receiptProblem({ ...ok, receiptDate: '2027-01-15' }, facts)).toBeNull();
    expect(receiptProblem({ ...ok, files: [PNG, { mimetype: 'application/pdf', size: 1000 }, PNG] }, facts)).toBeNull();
    expect(receiptProblem({ ...ok, receiptDate: '2027-01-15' }, { ...facts, expiresOn: null })).toBeNull();
  });

  it('refuses each problem with its reason — no file, too many, the wrong kind, too big, no or a bad amount, no date, before it was theirs, in the future, after its last day', () => {
    const cases: [Partial<typeof ok>, Partial<typeof facts>, string][] = [
      [{ files: [] }, {}, NO_RECEIPT_FILE],
      [{ files: [PNG, PNG, PNG, PNG] }, {}, RECEIPTS_TOO_MANY],
      [{ files: [{ mimetype: 'video/mp4', size: 1000 }] }, {}, RECEIPT_TYPE_MESSAGE],
      [{ files: [{ mimetype: 'application/msword', size: 1000 }] }, {}, RECEIPT_TYPE_MESSAGE],
      [{ files: [{ mimetype: 'application/pdf', size: 10 * 1024 * 1024 + 1 }] }, {}, RECEIPT_TOO_BIG],
      [{ spent: '  ' }, {}, 'Enter the amount spent.'],
      [{ spent: '12.345' }, {}, 'Enter the amount spent in ringgit, with at most 2 decimals.'],
      [{ spent: '0' }, {}, 'The amount spent must be more than RM 0.00.'],
      [{ spent: '100000' }, {}, 'The amount spent can be at most RM 99,999.99.'],
      [{ receiptDate: '' }, {}, 'Add the date on the receipt.'],
      [{ receiptDate: '2027-02-30' }, {}, 'Add the date on the receipt.'],
      [{ receiptDate: '2027-01-09' }, {}, 'The receipt must be dated from 10 Jan 2027, when this reward became yours.'],
      [{ receiptDate: '2027-01-16' }, {}, 'The date on the receipt can’t be in the future.'],
      [{ receiptDate: '2027-01-15' }, { expiresOn: '2027-01-14' }, 'The receipt must be dated by 14 Jan 2027, this reward’s last day.'],
    ];
    for (const [input, fact, message] of cases) expect(receiptProblem({ ...ok, ...input }, { ...facts, ...fact }), message).toBe(message);
    expect(receiptProblem({ ...ok, spent: '99999.99' }, facts)).toBeNull();
  });
});

describe('Reward receipts — marking paid (BR-PTS-320; AC-PTS-349)', () => {
  const approved = { approvedDay: '2027-01-12', paidOn: null };
  it('takes a real day from the approval day to today, and a reference of up to 60 characters or none', () => {
    for (const day of ['2027-01-12', '2027-01-14', '2027-01-15']) expect(markPaidProblem({ paidOn: day, reference: '' }, approved, '2027-01-15'), day).toBeNull();
    expect(markPaidProblem({ paidOn: '2027-01-15', reference: 'x'.repeat(60) }, approved, '2027-01-15')).toBeNull();
  });

  it('refuses one already paid, no or a bad day, a day in the future or before it was approved, and a reference over 60', () => {
    expect(markPaidProblem({ paidOn: '2027-01-15', reference: '' }, { ...approved, paidOn: '2027-01-13' }, '2027-01-15')).toBe('This reward is already marked paid.');
    for (const d of ['', '2027-02-30', '15/01/2027']) expect(markPaidProblem({ paidOn: d, reference: '' }, approved, '2027-01-15'), d).toBe('Add the date paid.');
    expect(markPaidProblem({ paidOn: '2027-01-16', reference: '' }, approved, '2027-01-15')).toBe('The date paid can’t be in the future.');
    expect(markPaidProblem({ paidOn: '2027-01-11', reference: '' }, approved, '2027-01-15')).toBe('The date paid can’t be before 12 Jan 2027, when it was approved.');
    expect(markPaidProblem({ paidOn: '2027-01-15', reference: 'x'.repeat(61) }, approved, '2027-01-15')).toBe('Use 60 characters or fewer for the reference.');
  });
});

describe('Reward receipts — where the money stands (ADR 0073 §3)', () => {
  it('reads sent, approved, paid or declined from the redemption and its latest receipt — and nothing when they don’t fit together or there’s no receipt', () => {
    expect(receiptStateOf({ status: 'use_requested' }, { status: 'SUBMITTED', paidOn: null })).toBe('sent');
    expect(receiptStateOf({ status: 'used' }, { status: 'APPROVED', paidOn: null })).toBe('approved');
    expect(receiptStateOf({ status: 'used' }, { status: 'APPROVED', paidOn: '2027-01-15' })).toBe('paid');
    expect(receiptStateOf({ status: 'delivered' }, { status: 'DECLINED', paidOn: null })).toBe('declined');
    expect(receiptStateOf({ status: 'delivered' }, null)).toBeNull();
    expect(receiptStateOf({ status: 'delivered' }, { status: 'SUBMITTED', paidOn: null })).toBeNull();
    expect(receiptStateOf({ status: 'cancelled' }, { status: 'DECLINED', paidOn: null })).toBeNull();
  });
});

describe('Reward use — when HR’s OK is off (BR-PTS-332, 333; AC-PTS-362)', () => {
  it('never expires a reward that doesn’t need HR’s OK, and refuses an ask to use it before anything else', () => {
    expect(isExpired({ status: 'delivered', expiresOn: '2026-12-01', needsUseApproval: false }, '2027-06-01')).toBe(false);
    expect(isExpired({ status: 'delivered', expiresOn: '2026-12-01', needsUseApproval: true }, '2027-06-01')).toBe(true);
    // Whatever else is true of it, the switch comes first.
    for (const status of ['delivered', 'use_requested', 'used', 'cancelled', 'redeemed']) {
      expect(askToUseRefusal({ status, expiresOn: '2026-12-01', needsUseApproval: false }, null, '2027-06-01'), status).toBe(NO_OK_NEEDED);
    }
    expect(NO_OK_NEEDED).toBe('This reward doesn’t need HR’s OK to use.');
  });
});

describe('Reward use — when HR may cancel (BR-PTS-25, 311; AC-PTS-337, 351, 370)', () => {
  const TODAY = '2027-01-15';
  it('cancels one still to deliver, and a ready-at-once one Received, needing HR’s OK and not expired', () => {
    for (const status of ['redeemed', 'pending']) expect(cancelRefusal({ status, expiresOn: null }, TODAY), status).toBeNull();
    expect(cancelRefusal({ status: 'delivered', expiresOn: '2027-01-15', readyAtOnce: true, needsUseApproval: true }, TODAY)).toBeNull();
    expect(cancelRefusal({ status: 'delivered', expiresOn: null, readyAtOnce: true }, TODAY)).toBeNull();
  });

  it('refuses the rest, each with its reason: cancelled, asked, used (approved to pay included), expired, a plain delivered one and one with HR’s OK off', () => {
    expect(cancelRefusal({ status: 'cancelled', expiresOn: null }, TODAY)).toBe('This reward was already cancelled.');
    expect(cancelRefusal({ status: 'use_requested', expiresOn: null, readyAtOnce: true }, TODAY)).toBe('They’ve asked to use this reward. Answer the ask first.');
    expect(cancelRefusal({ status: 'used', expiresOn: null, readyAtOnce: true }, TODAY)).toBe('This reward was already used, so it can’t be cancelled.');
    expect(cancelRefusal({ status: 'delivered', expiresOn: '2027-01-14', readyAtOnce: true }, TODAY)).toBe('This reward expired on 14 Jan 2027, so it can’t be cancelled.');
    const delivered = 'This reward was already delivered, so it can’t be cancelled.';
    expect(cancelRefusal({ status: 'delivered', expiresOn: null, readyAtOnce: false }, TODAY)).toBe(delivered);
    expect(cancelRefusal({ status: 'delivered', expiresOn: null, readyAtOnce: true, needsUseApproval: false }, TODAY)).toBe(delivered);
  });
});

describe('Reward use — what switching HR’s OK off frees (BR-PTS-335; AC-PTS-366)', () => {
  const TODAY = '2027-01-15';
  const r = (status: string, over: Record<string, unknown> = {}) => ({ status, expiresOn: '2027-01-20', needsUseApproval: true, needsReceipt: false, ...over });
  it('frees one still to deliver or Received and not expired — never a waiting ask, used, expired, cancelled, a receipt one or one already free', () => {
    expect(['redeemed', 'pending', 'delivered'].map(s => freedBySwitchOff(r(s), TODAY))).toEqual([true, true, true]);
    expect(freedBySwitchOff(r('delivered', { expiresOn: '2027-01-15' }), TODAY)).toBe(true); // its last day: still usable
    for (const [why, row] of [
      ['asked', r('use_requested')], ['used', r('used')], ['cancelled', r('cancelled')], ['expired', r('delivered', { expiresOn: '2027-01-14' })],
      ['receipt', r('delivered', { needsReceipt: true })], ['receipt, to deliver', r('redeemed', { needsReceipt: true })], ['already free', r('delivered', { needsUseApproval: false })],
    ] as const) expect(freedBySwitchOff(row, TODAY), why).toBe(false);
  });
});
