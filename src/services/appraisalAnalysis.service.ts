import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import { appraisalScores, appraisalSections, appraisalTemplates, appraisals, positions, teachers } from '../db/schema.js';
import { currentMalaysiaMonth } from './appraisal.service.js';
import { scoreRun } from './appraisalRun.logic.js';
import { scorable } from './appraisalRuns.service.js';
import { loadTemplate, type TemplateDetail } from './appraisalTemplates.service.js';
import { sectionNames, xyPoints, type AnalysisPeriod, type SectionRow } from './appraisalAnalysis.logic.js';
import { inStaffScope, type StaffScope } from './performanceScope.service.js';

// HRMS → Appraisal analysis (see appraisalAnalysis.logic.ts). Only COMPLETED
// appraisals count (signed off and confirmed), only for the staff the asker may
// see in Performance Management (their team, or everyone with whole-school HR).

const parseList = (v: unknown): string[] => {
  let x = v;
  if (typeof x === 'string') { try { x = JSON.parse(x); } catch { return []; } }
  return Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : [];
};

/** The forms that have completed appraisals, each with the section names that can go on an axis. */
export async function analysisForms(scope: StaffScope) {
  const done = await db.select({ templateId: appraisals.templateId, teacherId: appraisals.teacherId }).from(appraisals).where(eq(appraisals.status, 'COMPLETED'));
  const usedTemplates = [...new Set(done.filter(a => inStaffScope(scope, a.teacherId)).map(a => a.templateId))];
  if (!usedTemplates.length) return [];
  const used = await db.select().from(appraisalTemplates).where(and(inArray(appraisalTemplates.id, usedTemplates), eq(appraisalTemplates.isLegacy, false)));
  const families = [...new Set(used.map(t => t.familyId))];
  if (!families.length) return [];
  const versions = await db.select().from(appraisalTemplates).where(inArray(appraisalTemplates.familyId, families));
  const sections = await db.select({ templateId: appraisalSections.templateId, name: appraisalSections.name, sortOrder: appraisalSections.sortOrder })
    .from(appraisalSections).where(inArray(appraisalSections.templateId, versions.map(v => v.id)));
  return families.map(familyId => {
    const mine = versions.filter(v => v.familyId === familyId);
    const latest = [...mine].sort((a, b) => b.version - a.version)[0];
    return {
      familyId, name: latest.name,
      sections: sectionNames(mine.map(v => ({ version: v.version, sections: sections.filter(s => s.templateId === v.id) }))),
    };
  }).filter(f => f.sections.length >= 2).sort((a, b) => a.name.localeCompare(b.name));
}

export interface AnalysisQuery { familyId: string; x: string; y: string; period: AnalysisPeriod }

/** Each staff member the asker may see, as a dot: X = one section's score, Y = another's. */
export async function appraisalXY(scope: StaffScope, q: AnalysisQuery, now: Date = new Date()) {
  const versions = await db.select({ id: appraisalTemplates.id }).from(appraisalTemplates).where(eq(appraisalTemplates.familyId, q.familyId));
  const runs = versions.length
    ? (await db.select().from(appraisals).where(and(inArray(appraisals.templateId, versions.map(v => v.id)), eq(appraisals.status, 'COMPLETED'))))
      .filter(a => inStaffScope(scope, a.teacherId))
    : [];

  // Each appraisal's section scores, worked out the one way the app scores appraisals.
  const templates = new Map<string, TemplateDetail | null>();
  for (const id of new Set(runs.map(r => r.templateId))) templates.set(id, await loadTemplate(id));
  const scores = runs.length ? await db.select().from(appraisalScores).where(inArray(appraisalScores.appraisalId, runs.map(r => r.id))) : [];
  const rows: SectionRow[] = [];
  for (const r of runs) {
    const t = templates.get(r.templateId);
    if (!t) continue;
    const result = scoreRun(scorable(t), scores.filter(s => s.appraisalId === r.id));
    const nameOf = new Map(t.sections.map(s => [s.id, s.name]));
    const sections: Record<string, number | null> = {};
    for (const s of result.bySection) { const n = nameOf.get(s.sectionId); if (n) sections[n] = s.score; }
    rows.push({ teacherId: r.teacherId, appraisalId: r.id, year: r.periodYear, month: r.periodMonth, sections });
  }

  const points = xyPoints(rows, q.x, q.y, q.period, currentMalaysiaMonth(now));
  const ids = points.map(p => p.teacherId);
  const people = ids.length
    ? await db.select({ id: teachers.id, name: teachers.name, positionId: teachers.positionId, branchIds: teachers.branchIds }).from(teachers).where(inArray(teachers.id, ids))
    : [];
  const positionRows = await db.select({ id: positions.positionId, name: positions.name }).from(positions);
  const positionName = new Map(positionRows.map(p => [p.id, p.name]));
  const person = new Map(people.map(p => [p.id, p]));
  return {
    // Staff who have appraisals on this form but not both sections in the period can't be placed — counted so the page can say so.
    notPlaced: new Set(runs.map(r => r.teacherId)).size - points.length,
    points: points.map(p => {
      const who = person.get(p.teacherId);
      return {
        ...p,
        name: who?.name ?? 'Staff member',
        position: who?.positionId ? positionName.get(who.positionId) ?? null : null,
        branchIds: parseList(who?.branchIds),
      };
    }).sort((a, b) => a.name.localeCompare(b.name)),
  };
}
