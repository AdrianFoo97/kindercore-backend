import { describe, it, expect } from 'vitest';
import { sectionNames, xyPoints, type SectionRow } from '../../services/appraisalAnalysis.logic.js';

// HRMS → Appraisal analysis: which appraisals put each person where on the X–Y grid.

const END = { year: 2026, month: 10 }; // November 2026 (months are 0–11)
const row = (teacherId: string, month: number, teaching: number | null, teamwork: number | null, year = 2026): SectionRow =>
  ({ teacherId, appraisalId: `${teacherId}-${year}-${month}`, year, month, sections: { Teaching: teaching, Teamwork: teamwork } });

describe('Appraisal analysis — placing staff on the grid', () => {
  it('places each person by their most recent appraisal, opening that one when clicked', () => {
    const rows = [row('tina', 9, 50, 100), row('tina', 10, 100, 0), row('ben', 8, 80, 60)];
    expect(xyPoints(rows, 'Teaching', 'Teamwork', 'latest', END)).toEqual([
      { teacherId: 'tina', x: 100, y: 0, appraisalId: 'tina-2026-10', count: 1 },
      { teacherId: 'ben', x: 80, y: 60, appraisalId: 'ben-2026-8', count: 1 },
    ]);
  });

  it('averages the 12 months ending this month — older appraisals and future months don’t count', () => {
    const rows = [row('tina', 9, 50, 100), row('tina', 10, 100, 0), row('tina', 10, 0, 0, 2025), row('tina', 11, 0, 0)];
    expect(xyPoints(rows, 'Teaching', 'Teamwork', 'year', END)).toEqual([{ teacherId: 'tina', x: 75, y: 50, appraisalId: 'tina-2026-10', count: 2 }]);
  });

  it('leaves out anyone missing either section — never guesses a score', () => {
    expect(xyPoints([row('tina', 10, 90, null), row('ben', 10, null, 70)], 'Teaching', 'Teamwork', 'latest', END)).toEqual([]);
  });

  it('lists a form’s section names — the latest version’s order first, older names after', () => {
    expect(sectionNames([
      { version: 1, sections: [{ name: 'Teaching', sortOrder: 0 }, { name: 'Punctuality', sortOrder: 1 }] },
      { version: 2, sections: [{ name: 'Teamwork', sortOrder: 1 }, { name: 'Teaching', sortOrder: 0 }] },
    ])).toEqual(['Teaching', 'Teamwork', 'Punctuality']);
  });
});
