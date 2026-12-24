import { Request, Response } from 'express';
import { computeFinanceMonths, type FinanceMonth } from '../services/finance.service.js';
import { teacherPayPools, lastQuarters, latestPublishedQuarter } from '../services/payPools.service.js';
import { malaysiaDate } from '../services/staffAccess.service.js';

export type { FinanceMonth };

/**
 * A teacher's own team-pool and annual-bonus progress (their Pay pages).
 * Only the team pool figures and whether they're in the split — no personal
 * share, no weights, never the school's finance numbers. Staff may look at the
 * last four quarters (Malaysia time, ADR 0064); with no quarter asked for, it's
 * the latest of them with a published month, else this quarter.
 */
export async function getTeacherPayPools(req: Request, res: Response): Promise<void> {
  const today = malaysiaDate(new Date());
  const quarters = lastQuarters(Number(today.slice(0, 4)), Math.floor((Number(today.slice(5, 7)) - 1) / 3));
  let pick: { year: number; quarterIdx: number } | undefined;
  if (req.query.year === undefined && req.query.quarter === undefined) {
    pick = await latestPublishedQuarter(quarters) ?? quarters[quarters.length - 1];
  } else {
    const year = Number(req.query.year);
    const quarter = Number(req.query.quarter);
    pick = quarters.find(q => q.year === year && q.quarterIdx === quarter);
  }
  if (!pick) {
    res.status(400).json({ message: 'Pick one of the last four quarters.' });
    return;
  }
  res.json({ ...(await teacherPayPools(req.params.teacherId, pick.year, pick.quarterIdx)), quarters });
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
