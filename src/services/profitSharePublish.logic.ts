// Publishing a month — the rules, with no database (unit-tested). One copy for both kinds: the team pool (Analysis →
// Profit Sharing) and the annual bonus (Analysis → Annual Bonus), each a month's { hit, amount } (ADR 0090). Each service
// maps its own table's columns in and out. Each publish / unpublish of a month is a row; the latest row for a month is
// its state. Staff see a month only while it's published, and only the amount frozen when it was published. Finance
// picks hit or missed and may change the suggested amount, giving a reason; the suggestion is kept beside what was
// published (ADR 0069).

import { malaysiaDate } from './staffAccess.service.js';

export type PublishAction = 'PUBLISHED' | 'UNPUBLISHED';

/** A publish or take-back of one kind, its amount column mapped to `amount` by its service. */
export interface PublicationRow {
  year: number;
  month: number;
  action: PublishAction;
  amount: string | number | null;
  hit: boolean | null;
  /** The suggestion shown at publish time; null on an unpublish and on rows from before ADR 0069. */
  suggestedHit?: boolean | null;
  suggestedAmount?: string | number | null;
  reason: string | null;
  byName: string;
  createdAt: Date;
}

/**
 * A ProfitSharePublication row as these rules take it: its team pool columns as `amount` and `suggestedAmount`. Its
 * annual bonus columns are left out: the bonus is read from its own table since the split (ADR 0090).
 */
export function poolPublicationRow<T extends { poolAmount: string | null; suggestedPoolAmount: string | null }>(r: T): T & Pick<PublicationRow, 'amount' | 'suggestedAmount'> {
  return { ...r, amount: r.poolAmount, suggestedAmount: r.suggestedPoolAmount };
}

/** Refused: `status` 409 (the month's state, or the suggestion moved — `code`) or 400 (what was sent). */
export class PublishError extends Error {
  constructor(message: string, readonly status: 400 | 409 = 409, readonly code?: 'SUGGESTION_CHANGED') { super(message); }
}

const SUGGESTION_CHANGED = 'The figures changed while you were publishing. Check the new suggestion.';

/** A month's outcome: whether it hit the target, and the amount it puts in (RM). */
export interface PublishFigures { hit: boolean; amount: number }

export interface PublishedMonth {
  monthIdx: number; amount: number; hit: boolean; publishedAt: Date; byName: string;
  reason: string | null;
  /** What the server suggested when it was published (an old row: what was published). */
  suggested: PublishFigures;
  /** Finance chose something other than the suggestion. */
  overridden: boolean;
}

export const MONTHS_IN_YEAR = 12;
/** Longest reason kept — for taking a month back, and for changing the suggestion. */
export const MAX_REASON = 500;
/** The most a month's pool or bonus can be published at (RM) — stops a typo of many zeros. */
export const MAX_PUBLISH_AMOUNT = 1_000_000;

/** RM to the sen — what's frozen when a month is published. */
export const toSen = (amount: number): number => Math.round(amount * 100) / 100;

const sameSen = (a: number, b: number) => Math.round(a * 100) === Math.round(b * 100);

/** Hit and amount the same, the amount to the sen. */
export const sameFigures = (a: PublishFigures, b: PublishFigures): boolean => a.hit === b.hit && sameSen(a.amount, b.amount);

/** What a row published: its hit and amount. */
export const chosenOf = (r: Pick<PublicationRow, 'hit' | 'amount'>): PublishFigures => ({ hit: !!r.hit, amount: Number(r.amount ?? 0) });

/** A row's suggestion: its stored one, or — on a row from before ADR 0069 — what it published, which was the suggestion then. */
export function suggestionOf(r: PublicationRow): PublishFigures | null {
  if (r.action !== 'PUBLISHED') return null;
  const published = chosenOf(r);
  if (r.suggestedHit === null || r.suggestedHit === undefined) return published;
  return {
    hit: !!r.suggestedHit,
    amount: r.suggestedAmount === null || r.suggestedAmount === undefined ? published.amount : Number(r.suggestedAmount),
  };
}

/** Each month's latest row — its state now (a later take-back or publish wins). One per year and month. */
export function latestPerMonth<T extends Pick<PublicationRow, 'year' | 'month' | 'createdAt'>>(rows: T[]): T[] {
  const latest = new Map<string, T>();
  for (const r of [...rows].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())) latest.set(`${r.year}-${r.month}`, r);
  return [...latest.values()];
}

/** The months of a year that are published right now (the latest row per month says PUBLISHED). */
export function publishedMonths(rows: PublicationRow[], year: number): Map<number, PublishedMonth> {
  const out = new Map<number, PublishedMonth>();
  for (const r of latestPerMonth(rows.filter(r => r.year === year))) {
    const monthIdx = r.month;
    if (r.action !== 'PUBLISHED') continue;
    const chosen = chosenOf(r);
    const suggested = suggestionOf(r) ?? chosen;
    out.set(monthIdx, {
      monthIdx, amount: chosen.amount, hit: chosen.hit, publishedAt: r.createdAt, byName: r.byName,
      reason: r.reason, suggested, overridden: !sameFigures(chosen, suggested),
    });
  }
  return out;
}

const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * The notice board's line for a published month (BR-NB-119, 153): "July’s team pool is published" — the month in full,
 * with its year only when that isn't the Malaysian year it was published in. Never an amount, hit or missed, or a reason.
 */
function publishedText(what: string, year: number, monthIdx: number, publishedAt: Date): string {
  const sameYear = Number(malaysiaDate(publishedAt).slice(0, 4)) === year;
  return `${FULL_MONTHS[monthIdx]}${sameYear ? '' : ` ${year}`}’s ${what} is published`;
}

export const poolPublishedText = (year: number, monthIdx: number, publishedAt: Date) => publishedText('team pool', year, monthIdx, publishedAt);

/** The annual bonus's board line (ADR 0090): "July’s annual bonus is published". */
export const bonusPublishedText = (year: number, monthIdx: number, publishedAt: Date) => publishedText('annual bonus', year, monthIdx, publishedAt);

/** The line under it on the board. */
export const POOL_PUBLISHED_BODY = 'See My Pay.';

/** The quarter a month is in, as the pool page takes it: '2026-Q3'. */
export const quarterOf = (year: number, monthIdx: number): string => `${year}-Q${Math.floor(monthIdx / 3) + 1}`;

/**
 * The months published now (ADR 0075; BR-NB-136): of these rows, each calendar month whose latest row is PUBLISHED, with
 * that row (its id and time), the latest calendar month first. `inWindow` says which months count (the pool page's four
 * quarters). The first is the one the board shows; Past notices has the rest.
 */
export function publishedPerMonth<T extends Pick<PublicationRow, 'year' | 'month' | 'action' | 'createdAt'>>(rows: T[], inWindow: (year: number, monthIdx: number) => boolean): T[] {
  const live = latestPerMonth(rows).filter(r => r.action === 'PUBLISHED' && inWindow(r.year, r.month));
  return live.sort((a, b) => b.year * 12 + b.month - (a.year * 12 + a.month));
}

/** Why a month can't be published now, or null. A month is publishable once it has ended (its figures are actuals, not forecast). */
export function publishProblem(isPublished: boolean, isForecast: boolean): string | null {
  if (isPublished) return 'This month is already published.';
  if (isForecast) return 'This month hasn’t finished yet — publish it once its figures are in.';
  return null;
}

/** An amount Finance may publish: a number of RM from 0 to MAX_PUBLISH_AMOUNT, at most two decimals. Never rounded here. */
export function amountProblem(amount: number): string | null {
  if (!Number.isFinite(amount) || amount < 0 || Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-6) return 'Enter an amount like 1500.00.';
  if (amount > MAX_PUBLISH_AMOUNT) return `Up to RM ${MAX_PUBLISH_AMOUNT.toLocaleString('en-US', { minimumFractionDigits: 2 })}.`;
  return null;
}

/** Why what Finance chose can't be published at all, or null: the amount, and a miss puts nothing in (never forced to 0 quietly). */
export function chosenProblem(chosen: PublishFigures): string | null {
  const amount = amountProblem(chosen.amount);
  if (amount) return amount;
  if (!chosen.hit && chosen.amount > 0) return 'A missed month puts nothing in the pool.';
  return null;
}

/**
 * Why what Finance chose can't be published against this suggestion, or null: chosenProblem first, then any difference
 * from the suggestion needs a reason of 1 to MAX_REASON characters (a reason given anyway is kept).
 */
export function publishOverrideProblem(chosen: PublishFigures, suggestion: PublishFigures, reason: string | null | undefined): string | null {
  const wrong = chosenProblem(chosen);
  if (wrong) return wrong;
  const why = (reason ?? '').trim();
  if (why.length > MAX_REASON) return `Keep the reason to ${MAX_REASON} characters.`;
  if (!sameFigures(chosen, suggestion) && !why) return 'Give a reason for the change.';
  return null;
}

/** A publish as the month's lock sees it: its state now, what Finance chose, the suggestion their panel showed, and the server's. */
export interface PublishAttempt {
  isPublished: boolean;
  isForecast: boolean;
  chosen: PublishFigures;
  seen: PublishFigures;
  suggestion: PublishFigures;
  reason?: string | null;
}

/**
 * Why this publish is refused, or null — in order: the month's state (409), what was chosen (400), the suggestion moved
 * since the panel showed it (409 SUGGESTION_CHANGED), a change from the suggestion with no reason (400). ADR 0069.
 */
export function publishRefusal(a: PublishAttempt): PublishError | null {
  const state = publishProblem(a.isPublished, a.isForecast);
  if (state) return new PublishError(state);
  const wrong = chosenProblem(a.chosen);
  if (wrong) return new PublishError(wrong, 400);
  if (!sameFigures(a.seen, a.suggestion)) return new PublishError(SUGGESTION_CHANGED, 409, 'SUGGESTION_CHANGED');
  const override = publishOverrideProblem(a.chosen, a.suggestion, a.reason);
  return override ? new PublishError(override, 400) : null;
}

/** Why a month can't be taken back, or null. */
export function unpublishProblem(isPublished: boolean, reason: string): string | null {
  if (!isPublished) return 'This month isn’t published.';
  if (!reason.trim()) return 'Say why it’s being taken back.';
  if (reason.trim().length > MAX_REASON) return `Keep the reason to ${MAX_REASON} characters.`;
  return null;
}
