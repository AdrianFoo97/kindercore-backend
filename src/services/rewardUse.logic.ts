import { addDays } from './schoolEvents.logic.js';
import { MAX_SEN, REFERENCE_MAX, receiptsProblem } from './medicalClaims.logic.js';
import { isRealDay } from '../utils/dateKey.js';
import { rmText } from '../utils/bellText.js';

// Using a received reward and its expiry (points-rewards.md §6.21 to 6.24; ADR 0073): pure rules, one copy for the
// services, the controller and their tests; the screens mirror them. A delivered reward is asked to use by its owner
// (use_requested), then HR approves (used) or declines (back to delivered). Three switches, copied onto each redemption
// at redeem, decide its path: HR's OK to use, ready at once, and needs a receipt.

/** Delivered, whether or not it's been used since: what HR's Delivered list shows. */
export const DELIVERED_STATUSES = ['delivered', 'use_requested', 'used'] as const;

/** A reward's three switches, as on the reward and as copied onto a redemption (ADR 0073 §1). */
export interface RewardSwitches { needsUseApproval: boolean; readyAtOnce: boolean; needsReceipt: boolean; noMoneyValue?: boolean }

export const SWITCH_NEEDS_OK = 'Turn on Needs HR’s OK to use first.';
export const RECEIPT_NEEDS_RM = 'Set an RM value above RM 0.00 to need a receipt.';
/** A receipt is paid back up to the RM value, so a reward with none can't take one (BR-PTS-405). */
export const NO_MONEY_NO_RECEIPT = 'A reward with no money value can’t need a receipt. Turn off Needs a receipt, or give it an RM value.';

/** "15", "15.50" → whole sen; null when there's no RM value (or it isn't one). The one conversion (ADR 0073 §4). */
export function rmToSen(rm: string | number | null | undefined): number | null {
  if (rm === null || rm === undefined) return null;
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(rm).trim());
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : null;
}

/**
 * Why these switches can't be saved together (BR-PTS-312, 331), or null: ready at once and a receipt each need HR's OK
 * on, and a receipt needs an RM value above 0. Nothing ever switches itself.
 */
export function rewardSwitchProblem(s: RewardSwitches, rmValue: string | number | null | undefined): string | null {
  if (!s.needsUseApproval && (s.readyAtOnce || s.needsReceipt)) return SWITCH_NEEDS_OK;
  if (s.noMoneyValue && s.needsReceipt) return NO_MONEY_NO_RECEIPT;
  if (s.needsReceipt && !((rmToSen(rmValue) ?? 0) > 0)) return RECEIPT_NEEDS_RM;
  return null;
}

/** What a receipt pays: what was spent, up to the redemption's RM value (BR-PTS-316). */
export const payableSen = (spentSen: number, rmValue: string | number | null | undefined): number =>
  Math.min(spentSen, rmToSen(rmValue) ?? 0);

/**
 * The last day it may be asked to use: the day it became theirs plus the reward's days; null = no limit. Callers pass
 * null days for a reward that doesn't need HR's OK (BR-PTS-332): it has no last day.
 */
export function expiresOnFor(deliveredDay: string, useWithinDays: number | null | undefined): string | null {
  return useWithinDays ? addDays(deliveredDay, useWithinDays) : null;
}

type ExpiryFacts = { status: string; expiresOn: string | null; needsUseApproval?: boolean };

/**
 * Past its last day and still unused: worked out from the date, never stored. One already asked to use stays approvable
 * (it was asked in time), so only a plain delivered one expires — and never one that doesn't need HR's OK (BR-PTS-333).
 * `needsUseApproval` left out counts as on (every redemption before ADR 0073).
 */
export function isExpired(r: ExpiryFacts, today: string): boolean {
  return r.needsUseApproval !== false && r.status === 'delivered' && !!r.expiresOn && today > r.expiresOn;
}

/** Days to ask again after HR declines an ask on a day after the reward's last day — it was asked in time. */
export const DECLINE_GRACE_DAYS = 7;

/**
 * Its last day after HR declines an ask: the decline day plus DECLINE_GRACE_DAYS when that day is past the current last day
 * (each later decline the same way); otherwise unchanged. No limit stays no limit.
 */
export function expiresAfterDecline(currentExpiresOn: string | null, declineDay: string): string | null {
  return currentExpiresOn && declineDay > currentExpiresOn ? addDays(declineDay, DECLINE_GRACE_DAYS) : currentExpiresOn;
}

/** '2027-03-12' → '12 Mar 2027', for a server-written sentence. */
export const dateText = (iso: string): string =>
  new Date(`${iso}T00:00:00Z`).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export const NO_OK_NEEDED = 'This reward doesn’t need HR’s OK to use.';

/** Why the owner can't ask to use it now, or null when they can (the day they asked for, if any, already checked as a date). */
export function askToUseRefusal(r: ExpiryFacts, useOn: string | null, today: string): string | null {
  if (r.needsUseApproval === false) return NO_OK_NEEDED;
  if (r.status === 'use_requested') return 'You’ve already asked to use this reward.';
  if (r.status === 'used') return 'This reward was already used.';
  if (r.status === 'cancelled') return 'This reward was cancelled.';
  if (r.status !== 'delivered') return 'This reward hasn’t been delivered yet.';
  if (isExpired(r, today)) return `This reward expired on ${dateText(r.expiresOn!)}.`;
  if (useOn && useOn < today) return 'Choose today or a later day.';
  if (useOn && r.expiresOn && useOn > r.expiresOn) return `Choose a day by ${dateText(r.expiresOn)}, when this reward expires.`;
  return null;
}

/** Why HR can't approve or decline the ask now, or null when they can. */
export function answerUseRefusal(status: string): string | null {
  if (status === 'use_requested') return null;
  if (status === 'used') return 'This reward was already used.';
  if (status === 'cancelled') return 'This reward was cancelled.';
  return 'This reward isn’t waiting for approval to use any more.';
}

// ── Receipts (BR-PTS-312 to 328) ─────────────────────────────────────────────

export type ReceiptStatus = 'SUBMITTED' | 'APPROVED' | 'DECLINED';
export type ReceiptState = 'sent' | 'approved' | 'paid' | 'declined';

/**
 * Where a receipt redemption's money stands, from its latest receipt (ADR 0073 §3): sent (waiting for HR), approved (to
 * pay), paid, or declined (back to Received, the reason shown). Null with no receipt, or one that no longer applies.
 */
export function receiptStateOf(r: { status: string }, receipt: { status: ReceiptStatus; paidOn: string | null } | null): ReceiptState | null {
  if (!receipt) return null;
  if (r.status === 'use_requested' && receipt.status === 'SUBMITTED') return 'sent';
  if (r.status === 'used' && receipt.status === 'APPROVED') return receipt.paidOn ? 'paid' : 'approved';
  if (r.status === 'delivered' && receipt.status === 'DECLINED') return 'declined';
  return null;
}

export const NO_RECEIPT_FILE = 'Add a photo or PDF of the receipt.';
export const NOT_A_RECEIPT_REWARD = 'This reward doesn’t take a receipt.';

/** "12.50" as typed → whole sen, or null when it isn't digits with one decimal point and at most 2 decimals. */
export function spentSenOf(spent: string): number | null {
  return /^\d+(\.\d{1,2})?$/.test(spent.trim()) ? rmToSen(spent) : null;
}

export interface ReceiptInput { spent: string; receiptDate: string; files: readonly { mimetype: string; size: number }[] }
/** The days a receipt's date is checked against, all Malaysian: when it became theirs, its last day (null: none), today. */
export interface ReceiptFacts { theirsSince: string; expiresOn: string | null; today: string }

/**
 * Why this receipt can't be sent to use the reward (BR-PTS-314, 315), or null. Refused with the reason, never clamped;
 * the amount spent is kept exactly as typed. No extra time after the last day: an expired reward is refused before this.
 */
export function receiptProblem(c: ReceiptInput, f: ReceiptFacts): string | null {
  if (!c.files.length) return NO_RECEIPT_FILE;
  const files = receiptsProblem(c.files);
  if (files) return files;
  if (!c.spent.trim()) return 'Enter the amount spent.';
  const sen = spentSenOf(c.spent);
  if (sen === null) return 'Enter the amount spent in ringgit, with at most 2 decimals.';
  if (sen < 1) return 'The amount spent must be more than RM 0.00.';
  if (sen > MAX_SEN) return 'The amount spent can be at most RM 99,999.99.';
  if (!isRealDay(c.receiptDate)) return 'Add the date on the receipt.';
  if (c.receiptDate < f.theirsSince) return `The receipt must be dated from ${dateText(f.theirsSince)}, when this reward became yours.`;
  if (c.receiptDate > f.today) return 'The date on the receipt can’t be in the future.';
  if (f.expiresOn && c.receiptDate > f.expiresOn) return `The receipt must be dated by ${dateText(f.expiresOn)}, this reward’s last day.`;
  return null;
}

/** Why an approved receipt reward can't be marked paid (BR-PTS-320), or null. As medical claims' paidProblem (ADR 0059). */
export function markPaidProblem(p: { paidOn: string; reference: string }, c: { approvedDay: string; paidOn: string | null }, today: string): string | null {
  if (c.paidOn) return 'This reward is already marked paid.';
  if (!isRealDay(p.paidOn)) return 'Add the date paid.';
  if (p.paidOn > today) return 'The date paid can’t be in the future.';
  if (p.paidOn < c.approvedDay) return `The date paid can’t be before ${dateText(c.approvedDay)}, when it was approved.`;
  if (p.reference.trim().length > REFERENCE_MAX) return `Use ${REFERENCE_MAX} characters or fewer for the reference.`;
  return null;
}

/** "RM 12.00" from whole sen, for a server-written sentence. */
export const senText = rmText;

// ── Cancelling and the switch-off ────────────────────────────────────────────

type CancelFacts = ExpiryFacts & { readyAtOnce?: boolean };

/**
 * Why HR can't cancel this redemption, or null (BR-PTS-25, 302, 311, 323): In wallet or Pending as before; a delivered one
 * only when it is ready at once, needs HR's OK and isn't expired (a mistaken redeem). Never once asked, used (approved
 * to pay included) or cancelled.
 */
export function cancelRefusal(r: CancelFacts, today: string): string | null {
  if (r.status === 'redeemed' || r.status === 'pending') return null;
  if (r.status === 'cancelled') return 'This reward was already cancelled.';
  if (r.status === 'use_requested') return 'They’ve asked to use this reward. Answer the ask first.';
  if (r.status === 'used') return 'This reward was already used, so it can’t be cancelled.';
  if (r.status === 'delivered' && r.readyAtOnce && r.needsUseApproval !== false) {
    return isExpired(r, today) ? `This reward expired on ${dateText(r.expiresOn!)}, so it can’t be cancelled.` : null;
  }
  return 'This reward was already delivered, so it can’t be cancelled.';
}

/**
 * Whether switching HR's OK off on its reward frees this redemption (BR-PTS-335; ADR 0073 §2): it needs the OK, takes no
 * receipt, and is still to deliver or Received and not expired. A waiting ask, used, expired and cancelled ones stay.
 */
export function freedBySwitchOff(r: CancelFacts & { needsReceipt?: boolean }, today: string): boolean {
  if (r.needsUseApproval === false || r.needsReceipt) return false;
  if (r.status === 'redeemed' || r.status === 'pending') return true;
  return r.status === 'delivered' && !isExpired(r, today);
}
