import { and, eq, inArray, min } from 'drizzle-orm';
import { db } from '../db/client.js';
import { annualBonusPublications, profitSharePublications, systemSettings, teacherAppraisals, teachers } from '../db/schema.js';
import { periodAverages } from './appraisal.service.js';
import { malaysiaDate } from './staffAccess.service.js';
import { poolPublicationRow, publishedMonths, type PublishedMonth } from './profitSharePublish.logic.js';
import { computeTeacherWeightsByMonth } from './payroll.service.js';
import {
  DEFAULT_ANNUAL_BONUS_PERCENT, DEFAULT_EXPENSE_RATIO_TARGET, DEFAULT_PROFIT_SHARE_PERCENT,
  poolWeight, settingNum, type WeightMonth,
  ANNUAL_BONUS_MIN_APPRAISAL_SETTING, PROFIT_SHARE_MIN_APPRAISAL_SETTING, appraisalCheck, storedMinAppraisal,
} from './poolMath.service.js';

// A teacher's profit-share and annual-bonus progress, worked out on the
// server. The response carries ONLY what the teacher's Pay pages show — each
// month hit / missed / upcoming, the TEAM pool so far, and whether they're in
// the split — never the school's revenue, costs or profit, anyone's weight,
// or a personal share: the split isn't final until payout (months not worked
// yet, people left out, HR corrections), so staff see the team pool only.
// (Before this, every teacher's phone downloaded the full finance summary and
// every colleague's position and weight to do this maths itself.)

export const MONTHS_IN_QUARTER = 3;
export const YEAR_MONTHS = Array.from({ length: 12 }, (_, i) => i);
export const quarterMonths = (quarterIdx: number) =>
  Array.from({ length: MONTHS_IN_QUARTER }, (_, i) => quarterIdx * MONTHS_IN_QUARTER + i);

export interface PoolMonthStatus {
  monthIdx: number;
  hit: boolean;
  isForecast: boolean;
  /** Team pool only: false = not published yet, so its pool isn't shown or counted. */
  published?: boolean;
}

/**
 * Whether the teacher is in a pool's split. `excluded` = left out of profit
 * sharing on their staff record (`excludeFromProfitShare`, both pools);
 * `notThisPeriod` = no weight in the period (not employed then, no weighted
 * position). Only the reason is sent, never the weight.
 */
export type PoolEligibility = 'eligible' | 'notThisPeriod' | 'excluded';

/** The teacher a pool is shown to. */
export interface PoolViewer {
  teacherId: string;
  /** `excludeFromProfitShare` on their staff record. */
  excluded: boolean;
}

export interface PoolProgress {
  months: PoolMonthStatus[];
  /** RM paid into the team pool so far (confirmed months only). */
  poolAmount: number;
  hitsCount: number;
  elapsedCount: number;
  eligibility: PoolEligibility;
}

type TeamWeights = { teacherId: string; months: (WeightMonth | undefined)[] }[];

/**
 * A quarter's team pool as staff see it: ONLY the published months, at the
 * amount frozen when each was published. A month not published yet shows no
 * pool and adds nothing — pure, so it's unit-tested.
 */
export function publishedPoolProgress(
  published: Map<number, { poolAmount: number; hit: boolean }>,
  team: TeamWeights,
  monthIdxs: number[],
  viewer: PoolViewer,
): PoolProgress {
  const months = monthIdxs.map(mi => {
    const p = published.get(mi);
    return { monthIdx: mi, hit: !!p?.hit, isForecast: !p, published: !!p };
  });
  const poolAmount = monthIdxs.reduce((s, mi) => s + (published.get(mi)?.poolAmount ?? 0), 0);
  return {
    months,
    poolAmount,
    hitsCount: months.filter(m => m.hit).length,
    elapsedCount: months.filter(m => m.published).length,
    eligibility: eligibilityOf(team, monthIdxs, viewer),
  };
}

/** In the period's split or not — by the same weight the admin Profit Sharing / Annual Bonus pages split by. */
function eligibilityOf(team: TeamWeights, monthIdxs: number[], viewer: PoolViewer): PoolEligibility {
  if (viewer.excluded) return 'excluded';
  const mine = team.find(t => t.teacherId === viewer.teacherId);
  return mine && poolWeight(mine.months, monthIdxs) > 0 ? 'eligible' : 'notThisPeriod';
}

const POOL_SETTING_KEYS = ['expense_ratio_target', 'profit_share_percent', 'annual_bonus_percent'];

export async function poolSettings() {
  const rows = await db.select().from(systemSettings).where(inArray(systemSettings.key, POOL_SETTING_KEYS));
  const raw = (key: string) => {
    const v = rows.find(r => r.key === key)?.value;
    if (typeof v !== 'string') return v;
    try { return JSON.parse(v); } catch { return v; }
  };
  return {
    expenseTarget: settingNum(raw('expense_ratio_target'), 0, 2, DEFAULT_EXPENSE_RATIO_TARGET),
    profitSharePct: settingNum(raw('profit_share_percent'), 0, 1, DEFAULT_PROFIT_SHARE_PERCENT),
    annualBonusPct: settingNum(raw('annual_bonus_percent'), 0, 1, DEFAULT_ANNUAL_BONUS_PERCENT),
  };
}

/** What staff see of each published month: its frozen amount, and hit or missed. */
const amountsOf = (published: Map<number, PublishedMonth>) =>
  new Map([...published].map(([mi, p]) => [mi, { poolAmount: p.amount, hit: p.hit }]));

/** This quarter's team pool and this year's annual bonus, as one teacher sees them. */
export async function teacherPayPools(teacherId: string, year: number, quarterIdx: number) {
  const [weights, poolRows, bonusRows, [me], scores, minRows] = await Promise.all([
    computeTeacherWeightsByMonth(year),
    db.select().from(profitSharePublications).where(eq(profitSharePublications.year, year)),
    db.select().from(annualBonusPublications).where(eq(annualBonusPublications.year, year)),
    db.select({ excluded: teachers.excludeFromProfitShare }).from(teachers).where(eq(teachers.id, teacherId)),
    db.select({ year: teacherAppraisals.year, month: teacherAppraisals.month, score: teacherAppraisals.score })
      .from(teacherAppraisals).where(and(eq(teacherAppraisals.teacherId, teacherId), eq(teacherAppraisals.year, year))),
    db.select().from(systemSettings)
      .where(inArray(systemSettings.key, [PROFIT_SHARE_MIN_APPRAISAL_SETTING, ANNUAL_BONUS_MIN_APPRAISAL_SETTING])),
  ]);
  const minOf = (key: string) => storedMinAppraisal(parseSetting(minRows.find(r => r.key === key)?.value));
  // Each period's average runs to its last month, or this Malaysian month if that's earlier (ADR 0066).
  const today = malaysiaDate(new Date());
  const lastMonth = (periodEnd: number) =>
    Number(today.slice(0, 4)) === year ? Math.min(periodEnd, Number(today.slice(5, 7)) - 1) : periodEnd;
  const quarterAvg = periodAverages(scores, { year, month: lastMonth(quarterIdx * MONTHS_IN_QUARTER + MONTHS_IN_QUARTER - 1) }).quarter;
  const yearAvg = periodAverages(scores, { year, month: lastMonth(11) }).year;
  const team = weights.teachers.map(t => ({ teacherId: t.teacherId, months: t.months }));
  const viewer: PoolViewer = { teacherId, excluded: !!me?.excluded };
  // Each from its own publish (ADR 0090): the team pool on Analysis → Profit Sharing, the bonus on Analysis → Annual Bonus.
  const teamPublished = amountsOf(publishedMonths(poolRows.map(poolPublicationRow), year));
  const bonusPublished = amountsOf(publishedMonths(bonusRows, year));
  return {
    year,
    quarterIdx,
    // Only what Finance has published — never a live estimate.
    teamPool: {
      ...publishedPoolProgress(teamPublished, team, quarterMonths(quarterIdx), viewer),
      appraisal: appraisalCheck(minOf(PROFIT_SHARE_MIN_APPRAISAL_SETTING), roundScore(quarterAvg)),
    },
    annualBonus: {
      ...publishedPoolProgress(bonusPublished, team, YEAR_MONTHS, viewer),
      appraisal: appraisalCheck(minOf(ANNUAL_BONUS_MIN_APPRAISAL_SETTING), roundScore(yearAvg)),
    },
  };
}

const QUARTERS_SHOWN = 4;

/** The last four quarters ending with this one, oldest first (what staff may pick on the Profit Sharing Pool page). */
export function lastQuarters(year: number, quarterIdx: number): { year: number; quarterIdx: number }[] {
  const out: { year: number; quarterIdx: number }[] = [];
  for (let back = QUARTERS_SHOWN - 1; back >= 0; back--) {
    const n = year * 4 + quarterIdx - back;
    out.push({ year: Math.floor(n / 4), quarterIdx: n % 4 });
  }
  return out;
}

export interface PoolQuarter { year: number; quarterIdx: number }

/** Which period a staff pool read answers: a period (this quarter, or the one asked for), or a refusal. */
export type PoolPeriodPick = ({ kind: 'period' } & PoolQuarter) | { kind: 'refused'; message: string };

/** Refusal for a period after this quarter, or before the first year anything was published (BR-POOL-53). */
export const PERIOD_OUT_OF_RANGE = 'Nothing is published for that period. Pick another one.';
/** Refusal for a year or quarter that can't be read. */
export const PERIOD_UNREADABLE = 'Pick a valid year and quarter.';

const QUARTERS_IN_YEAR = 4;
const LAST_QUARTER_IDX = QUARTERS_IN_YEAR - 1;
const quarterNumber = (q: PoolQuarter) => q.year * QUARTERS_IN_YEAR + q.quarterIdx;
const quarterOfNumber = (n: number): PoolQuarter => ({ year: Math.floor(n / QUARTERS_IN_YEAR), quarterIdx: n % QUARTERS_IN_YEAR });
const quarterOfDay = (today: string): PoolQuarter => ({ year: Number(today.slice(0, 4)), quarterIdx: Math.floor((Number(today.slice(5, 7)) - 1) / 3) });

/** The four quarters staff may pick on a Malaysian day ('YYYY-MM-DD'): the last four, ending with that day's quarter. */
export const quartersShownOn = (today: string) => { const q = quarterOfDay(today); return lastQuarters(q.year, q.quarterIdx); };

/** Whether a staff pool read names a year or a quarter (else it opens this quarter). */
export const periodAskedFor = (query: { year?: unknown; quarter?: unknown }) => query.year !== undefined || query.quarter !== undefined;

/** A query value as a whole number of digits, else null — so '', '1.5', '-1', a list (a name sent twice) can't be read. */
const wholeNumber = (v: unknown): number | null => (typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : null);

/**
 * The period a staff member's pool read answers (ADR 0092; BR-POOL-19, 53), from the query as Express gives it, Malaysia's
 * today ('YYYY-MM-DD') and the first year anything was published. Nothing asked for: this quarter, always (BR-POOL-14,
 * 21). Allowed: the last four quarters always, and any quarter from Q1 of `firstYear` up to this one. A year alone opens
 * its last quarter — Q4, or this quarter for this year — so the server, not the phone's clock, decides "now".
 */
export function poolPeriodPick(query: { year?: unknown; quarter?: unknown }, today: string, firstYear: number): PoolPeriodPick {
  if (!periodAskedFor(query)) return { kind: 'period', ...quarterOfDay(today) };
  const year = wholeNumber(query.year);
  const quarterIdx = query.quarter === undefined ? undefined : wholeNumber(query.quarter);
  if (year === null || quarterIdx === null || (quarterIdx !== undefined && quarterIdx > LAST_QUARTER_IDX)) {
    return { kind: 'refused', message: PERIOD_UNREADABLE };
  }
  const thisQuarter = quarterOfDay(today);
  const now = quarterNumber(thisQuarter);
  const yearAloneIdx = year === thisQuarter.year ? thisQuarter.quarterIdx : LAST_QUARTER_IDX;
  const asked = year * QUARTERS_IN_YEAR + (quarterIdx ?? yearAloneIdx);
  const earliest = Math.min(firstYear * QUARTERS_IN_YEAR, now - (QUARTERS_SHOWN - 1));
  if (asked > now || asked < earliest) return { kind: 'refused', message: PERIOD_OUT_OF_RANGE };
  return { kind: 'period', ...quarterOfNumber(asked) };
}

/** The earliest year with a team pool or annual bonus publish row, or `thisYear` when there are none (ADR 0092). */
export async function firstPublishedYear(thisYear: number): Promise<number> {
  const [[pool], [bonus]] = await Promise.all([
    db.select({ year: min(profitSharePublications.year) }).from(profitSharePublications),
    db.select({ year: min(annualBonusPublications.year) }).from(annualBonusPublications),
  ]);
  return Math.min(thisYear, pool?.year ?? thisYear, bonus?.year ?? thisYear);
}

/** The picker's quarters: the last four, with the quarter shown added first when it's older than them (ADR 0092). */
export const quartersWithShown = (quarters: PoolQuarter[], shown: PoolQuarter): PoolQuarter[] =>
  quarters.some(q => quarterNumber(q) === quarterNumber(shown)) ? quarters : [{ year: shown.year, quarterIdx: shown.quarterIdx }, ...quarters];

/** A stored setting value: JSON when it parses, else as stored. */
function parseSetting(v: unknown): unknown {
  if (typeof v !== 'string') return v;
  try { return JSON.parse(v); } catch { return v; }
}

/** An appraisal average as a whole score, as HRMS → Appraisals shows it. */
const roundScore = (avg: number | null) => (avg === null ? null : Math.round(avg));
