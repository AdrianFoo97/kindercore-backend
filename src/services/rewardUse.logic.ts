import { addDays } from './schoolEvents.logic.js';

// Using a received reward and its expiry (points-rewards.md): pure rules, one copy for the controller and its tests.
// A delivered reward is asked to use by its owner (use_requested), then HR approves (used) or declines (back to delivered).

/** Delivered, whether or not it's been used since: what HR's Delivered list shows. */
export const DELIVERED_STATUSES = ['delivered', 'use_requested', 'used'] as const;

/** The last day it may be asked to use: the delivered day plus the reward's days; null = no limit. */
export function expiresOnFor(deliveredDay: string, useWithinDays: number | null | undefined): string | null {
  return useWithinDays ? addDays(deliveredDay, useWithinDays) : null;
}

/**
 * Past its last day and still unused: worked out from the date, never stored. One already asked to use stays approvable
 * (it was asked in time), so only a plain delivered one expires.
 */
export function isExpired(r: { status: string; expiresOn: string | null }, today: string): boolean {
  return r.status === 'delivered' && !!r.expiresOn && today > r.expiresOn;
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

/** Why the owner can't ask to use it now, or null when they can (the day they asked for, if any, already checked as a date). */
export function askToUseRefusal(r: { status: string; expiresOn: string | null }, useOn: string | null, today: string): string | null {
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
