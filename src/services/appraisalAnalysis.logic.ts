// HRMS → Performance Management → Appraisal analysis: each staff member as a
// dot on an X–Y grid, one appraisal section per axis (e.g. "Teaching" across,
// "Teamwork" up) — to spot who is strong on one and weak on the other.
// Section scores come from the one scoring copy (appraisalRun.logic `scoreRun`);
// this only picks which appraisals count and puts them on the grid. Pure, unit-tested.

import { isInAverageWindow, type YearMonth } from './appraisal.service.js';

/** One completed appraisal: its month and each section's 0–100 score, by section NAME (stable across form versions). */
export interface SectionRow extends YearMonth {
  teacherId: string;
  appraisalId: string;
  sections: Record<string, number | null>;
}

/** latest = their most recent appraisal; year = the average over the 12 months ending this month (the same window as everywhere else). */
export type AnalysisPeriod = 'latest' | 'year';

export interface XYPoint {
  teacherId: string;
  x: number; y: number;
  /** The appraisal a click opens — their most recent one counted. */
  appraisalId: string;
  /** How many appraisals went into the dot. */
  count: number;
}

const monthNumber = (ym: YearMonth) => ym.year * 12 + ym.month;
const round1 = (n: number) => Math.round(n * 10) / 10;
const average = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * One dot per staff member who has BOTH sections scored in the period —
 * someone with only one of them can't be placed, so they're left out (never guessed).
 */
export function xyPoints(rows: SectionRow[], xSection: string, ySection: string, period: AnalysisPeriod, end: YearMonth): XYPoint[] {
  const byTeacher = new Map<string, SectionRow[]>();
  for (const r of rows) byTeacher.set(r.teacherId, [...(byTeacher.get(r.teacherId) ?? []), r]);
  const out: XYPoint[] = [];
  for (const [teacherId, all] of byTeacher) {
    const usable = all
      .filter(r => r.sections[xSection] != null && r.sections[ySection] != null)
      .filter(r => period === 'latest' ? monthNumber(r) <= monthNumber(end) : isInAverageWindow(r, end))
      .sort((a, b) => monthNumber(b) - monthNumber(a));
    if (!usable.length) continue;
    const counted = period === 'latest' ? [usable[0]] : usable;
    out.push({
      teacherId,
      x: round1(average(counted.map(r => r.sections[xSection] as number))),
      y: round1(average(counted.map(r => r.sections[ySection] as number))),
      appraisalId: counted[0].appraisalId,
      count: counted.length,
    });
  }
  return out;
}

/** The section names a form has had, in its latest version's order first (older versions' extra names after). */
export function sectionNames(versions: { version: number; sections: { name: string; sortOrder: number }[] }[]): string[] {
  const names: string[] = [];
  for (const v of [...versions].sort((a, b) => b.version - a.version)) {
    for (const s of [...v.sections].sort((a, b) => a.sortOrder - b.sortOrder)) if (!names.includes(s.name)) names.push(s.name);
  }
  return names;
}
