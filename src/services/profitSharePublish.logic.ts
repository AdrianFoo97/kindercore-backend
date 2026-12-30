// Profit-sharing publishing — the rules, with no database (unit-tested).
// Each publish / unpublish of a month is a row; the latest row for a month is
// its state. Staff see a month's team pool and annual-bonus contribution only
// while it's published, and only the amounts frozen when it was published.
// Finance picks hit or missed and may change the suggested amounts, giving a
// reason; the suggestion is kept beside what was published (ADR 0069).

import { malaysiaDate } from './staffAccess.service.js';

export type PublishAction = 'PUBLISHED' | 'UNPUBLISHED';

export interface PublicationRow {
  year: number;
  month: number;
  action: PublishAction;
  poolAmount: string | number | null;
  annualBonusAmount: string | number | null;
  hit: boolean | null;
  /** The suggestion shown at publish time; null on an unpublish and on rows from before ADR 0069. */
  suggestedHit?: boolean | null;
  suggestedPoolAmount?: string | number | null;
  suggestedAnnualBonusAmount?: string | number | null;
  reason: string | null;
  byName: string;
  createdAt: Date;
}

/** A month's outcome: whether it hit the target, the pool and the annual-bonus contribution (RM). */
export interface PublishFigures { hit: boolean; pool: number; bonus: number }

export interface PublishedMonth {
  monthIdx: number; poolAmount: number; annualBonusAmount: number; hit: boolean; publishedAt: Date; byName: string;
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

/** Hit, pool and bonus all the same, the amounts to the sen. */
export const sameFigures = (a: PublishFigures, b: PublishFigures): boolean =>
  a.hit === b.hit && sameSen(a.pool, b.pool) && sameSen(a.bonus, b.bonus);

/** A row's suggestion: its stored one, or — on a row from before ADR 0069 — what it published, which was the suggestion then. */
export function suggestionOf(r: PublicationRow): PublishFigures | null {
  if (r.action !== 'PUBLISHED') return null;
  const published = { hit: !!r.hit, pool: Number(r.poolAmount ?? 0), bonus: Number(r.annualBonusAmount ?? 0) };
  if (r.suggestedHit === null || r.suggestedHit === undefined) return published;
  return {
    hit: !!r.suggestedHit,
    pool: r.suggestedPoolAmount === null || r.suggestedPoolAmount === undefined ? published.pool : Number(r.suggestedPoolAmount),
    bonus: r.suggestedAnnualBonusAmount === null || r.suggestedAnnualBonusAmount === undefined ? published.bonus : Number(r.suggestedAnnualBonusAmount),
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
    const chosen = { hit: !!r.hit, pool: Number(r.poolAmount ?? 0), bonus: Number(r.annualBonusAmount ?? 0) };
    const suggested = suggestionOf(r) ?? chosen;
    out.set(monthIdx, {
      monthIdx, poolAmount: chosen.pool, annualBonusAmount: chosen.bonus, hit: chosen.hit, publishedAt: r.createdAt, byName: r.byName,
      reason: r.reason, suggested, overridden: !sameFigures(chosen, suggested),
    });
  }
  return out;
}

const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * The notice board's line for a published month (BR-NB-119): "July’s team pool is published" — the month in full, with
 * its year only when that isn't the Malaysian year it was published in. Never an amount, hit or missed, or a reason.
 */
export function poolPublishedText(year: number, monthIdx: number, publishedAt: Date): string {
  const sameYear = Number(malaysiaDate(publishedAt).slice(0, 4)) === year;
  return `${FULL_MONTHS[monthIdx]}${sameYear ? '' : ` ${year}`}’s team pool is published`;
}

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

/** Why what Finance chose can't be published at all, or null: the amounts, and a miss puts nothing in (never forced to 0 quietly). */
export function chosenProblem(chosen: PublishFigures): string | null {
  const amounts = amountProblem(chosen.pool) ?? amountProblem(chosen.bonus);
  if (amounts) return amounts;
  if (!chosen.hit && (chosen.pool > 0 || chosen.bonus > 0)) return 'A missed month puts nothing in the pool.';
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

/** Why a month can't be taken back, or null. */
export function unpublishProblem(isPublished: boolean, reason: string): string | null {
  if (!isPublished) return 'This month isn’t published.';
  if (!reason.trim()) return 'Say why it’s being taken back.';
  if (reason.trim().length > MAX_REASON) return `Keep the reason to ${MAX_REASON} characters.`;
  return null;
}
