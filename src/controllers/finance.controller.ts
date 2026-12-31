import { Request, Response } from 'express';
import { computeFinanceMonths, type FinanceMonth } from '../services/finance.service.js';
import {
  firstPublishedYear, periodAskedFor, poolPeriodPick, quartersShownOn, quartersWithShown, teacherPayPools,
} from '../services/payPools.service.js';
import { malaysiaDate } from '../services/staffAccess.service.js';

export type { FinanceMonth };

/**
 * A teacher's own team-pool and annual-bonus progress (their Pay pages).
 * Only the team pool figures and whether they're in the split — no personal
 * share, no weights, never the school's finance numbers. Staff may look at the
 * last four quarters (Malaysia time, ADR 0064) and any quarter or year from the
 * first year anything was published (ADR 0092; poolPeriodPick). With nothing
 * asked for, it's this quarter (BR-POOL-14, 21): the cards move to the new
 * quarter on its first day, before anything in it is published.
 */
export async function getTeacherPayPools(req: Request, res: Response): Promise<void> {
  const today = malaysiaDate(new Date());
  const quarters = quartersShownOn(today);
  const thisYear = quarters[quarters.length - 1].year;
  // The first published year only bounds a period asked for; this quarter needs no lookup.
  const firstYear = periodAskedFor(req.query) ? await firstPublishedYear(thisYear) : thisYear;
  const pick = poolPeriodPick(req.query, today, firstYear);
  if (pick.kind === 'refused') {
    res.status(400).json({ message: pick.message });
    return;
  }
  res.json({ ...(await teacherPayPools(req.params.teacherId, pick.year, pick.quarterIdx)), quarters: quartersWithShown(quarters, pick) });
}

/** The school's finance summary for a year — Finance / Analysis only (see finance.routes). */
export async function getFinanceSummary(req: Request, res: Response): Promise<void> {
  const year = Number(req.query.year) || new Date().getFullYear();
  const { currentMonthIdx, months } = await computeFinanceMonths(year);

  const sum = (pick: (m: FinanceMonth) => number, filter?: (m: FinanceMonth) => boolean) =>
    months.filter(filter ?? (() => true)).reduce((s, m) => s + pick(m), 0);

  const totals = {
    revenue: sum(m => m.revenue),
    staffCost: sum(m => m.staffCost),
    operatingCost: sum(m => m.operatingCost),
    profit: sum(m => m.profit),
    excludedOperatingCost: sum(m => m.excludedOperatingCost),
    excludedStaffCost: sum(m => m.excludedStaffCost),
    actual: {
      revenue: sum(m => m.revenue, m => !m.isForecast),
      staffCost: sum(m => m.staffCost, m => !m.isForecast),
      operatingCost: sum(m => m.operatingCost, m => !m.isForecast),
      profit: sum(m => m.profit, m => !m.isForecast),
      excludedOperatingCost: sum(m => m.excludedOperatingCost, m => !m.isForecast),
      excludedStaffCost: sum(m => m.excludedStaffCost, m => !m.isForecast),
    },
    forecast: {
      revenue: sum(m => m.revenue, m => m.isForecast),
      staffCost: sum(m => m.staffCost, m => m.isForecast),
      operatingCost: sum(m => m.operatingCost, m => m.isForecast),
      profit: sum(m => m.profit, m => m.isForecast),
      excludedOperatingCost: sum(m => m.excludedOperatingCost, m => m.isForecast),
      excludedStaffCost: sum(m => m.excludedStaffCost, m => m.isForecast),
    },
  };

  res.json({ year, currentMonthIdx, months, totals });
}
