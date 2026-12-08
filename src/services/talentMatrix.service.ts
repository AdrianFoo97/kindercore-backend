import { randomUUID } from 'crypto';
import { and, between, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { retryOnDeadlock } from '../db/deadlockRetry.js';
import { appraisalSchedules, appraisalScores, appraisalSections, appraisalTemplates, appraisals, positions, systemSettings, teachers } from '../db/schema.js';
import { currentMalaysiaMonth, type YearMonth } from './appraisal.service.js';
import { scoreRun } from './appraisalRun.logic.js';
import { scorable } from './appraisalRuns.service.js';
import { loadTemplate, type TemplateDetail } from './appraisalTemplates.service.js';
import { parseList } from '../utils/jsonList.js';
import { inStaffScope, type StaffScope } from './performanceScope.service.js';
import { hasLeft } from './staffAccess.service.js';
import {
  DEFAULT_CUT_OFFS, TALENT_MATRIX_SETTING, axisScores, boxOf, byTeacher, countsForPeriod, isMonth, knownTags, matrixPoints, matrixSettingOf, monthParam,
  notPlacedReason, notSetUpReason, parseFormTags, parseMatrixGrid, periodParam, prunedTo, withFormTags, withGrid, periodRange, resolveForms, sectionNames, setUpForms,
  type AnalysisPeriod, type AxisRow, type TalentMatrixSetting,
} from './talentMatrix.logic.js';

// HRMS → Appraisal analysis → Talent matrix (appraisal-analysis.md Part B; ADR 0028). The setting lives in its own
// SystemSetting row but is never sent by GET /api/settings (staff could work out their own box from it) — it's read
// and saved only here, by whole-school HR. Boxes are worked out on every read, never stored.

type TemplateRow = typeof appraisalTemplates.$inferSelect;
type AppraisalRow = typeof appraisals.$inferSelect;

/** Form families from their versions: each with its latest name, whether it's retired, and the section names it has had. */
export async function formSections(versions: TemplateRow[]) {
  if (!versions.length) return [];
  const sections = await db.select({ templateId: appraisalSections.templateId, name: appraisalSections.name, sortOrder: appraisalSections.sortOrder, weight: appraisalSections.weight })
    .from(appraisalSections).where(inArray(appraisalSections.templateId, versions.map(v => v.id)));
  return [...new Set(versions.map(v => v.familyId))].map(familyId => {
    const mine = versions.filter(v => v.familyId === familyId);
    const latest = [...mine].sort((a, b) => b.version - a.version)[0];
    const names = sectionNames(mine.map(v => ({ version: v.version, sections: sections.filter(s => s.templateId === v.id) })));
    const inLatest = new Set(sections.filter(s => s.templateId === latest.id).map(s => s.name));
    // Each name's weight in the newest version that has it — what Settings shows beside the name.
    const weights: Record<string, number> = {};
    for (const v of [...mine].sort((a, b) => b.version - a.version)) {
      for (const sec of sections.filter(x => x.templateId === v.id)) if (!Object.hasOwn(weights, sec.name)) weights[sec.name] = sec.weight;
    }
    return {
      familyId, name: latest.name, status: latest.status,
      sections: names,
      /** Names the newest version no longer has — "Only in older versions" on the settings page. */
      olderOnly: names.filter(n => !inLatest.has(n)),
      /** Section name → its weight (%) in the newest version that has it. Older appraisals keep their own version's weights. */
      weights,
    };
  });
}

/** One scored appraisal: its month and each section's name, weight and 0–100 score. */
export interface ScoredAppraisal {
  teacherId: string; appraisalId: string; templateId: string; year: number; month: number;
  sections: { name: string; weight: number; score: number | null }[];
}

/** Each appraisal's section scores, worked out the one way the app scores appraisals (scoreRun). */
export async function scoredAppraisals(runs: AppraisalRow[]): Promise<ScoredAppraisal[]> {
  if (!runs.length) return [];
  const templates = new Map<string, TemplateDetail | null>();
  for (const id of new Set(runs.map(r => r.templateId))) templates.set(id, await loadTemplate(id));
  const scoresBy = new Map<string, (typeof appraisalScores.$inferSelect)[]>();
  for (const s of await db.select().from(appraisalScores).where(inArray(appraisalScores.appraisalId, runs.map(r => r.id)))) {
    scoresBy.set(s.appraisalId, [...(scoresBy.get(s.appraisalId) ?? []), s]);
  }
  const out: ScoredAppraisal[] = [];
  for (const r of runs) {
    const t = templates.get(r.templateId);
    if (!t) continue;
    const result = scoreRun(scorable(t), scoresBy.get(r.id) ?? []);
    const def = new Map(t.sections.map(s => [s.id, s]));
    out.push({
      teacherId: r.teacherId, appraisalId: r.id, templateId: r.templateId, year: r.periodYear, month: r.periodMonth,
      sections: result.bySection.flatMap(s => {
        const d = def.get(s.sectionId);
        return d ? [{ name: d.name, weight: d.weight, score: s.score }] : [];
      }),
    });
  }
  return out;
}

/** Name, position and branches of everyone on the grid or not placed — for the matrix, the list and the filters. */
export async function peopleById(ids: string[]) {
  const people = ids.length
    ? await db.select({ id: teachers.id, name: teachers.name, positionId: teachers.positionId, branchIds: teachers.branchIds }).from(teachers).where(inArray(teachers.id, ids))
    : [];
  const positionName = new Map((await db.select({ id: positions.positionId, name: positions.name }).from(positions)).map(p => [p.id, p.name]));
  const person = new Map(people.map(p => [p.id, p]));
  return (id: string) => {
    const who = person.get(id);
    return {
      name: who?.name ?? 'Staff member',
      position: who?.positionId ? positionName.get(who.positionId) ?? null : null,
      branchIds: parseList(who?.branchIds),
    };
  };
}

const parseJson = (v: unknown) => (typeof v === 'string' ? (() => { try { return JSON.parse(v); } catch { return null; } })() : v);

/** The saved setting (or nothing saved yet: cut-offs 60 / 80, nine blank boxes, nothing tagged). */
export async function talentMatrixSetting() {
  const [row] = await db.select().from(systemSettings).where(eq(systemSettings.key, TALENT_MATRIX_SETTING));
  return matrixSettingOf(parseJson(row?.value));
}

/** Every appraisal form (not the legacy one), retired ones last — what Settings → Talent matrix lists. */
async function matrixForms() {
  const versions = await db.select().from(appraisalTemplates).where(eq(appraisalTemplates.isLegacy, false));
  return (await formSections(versions))
    .filter(f => f.sections.length > 0)
    .sort((a, b) => Number(a.status === 'RETIRED') - Number(b.status === 'RETIRED') || a.name.localeCompare(b.name));
}

/** GET for the settings page: the setting, the starting cut-offs, and the forms with their section names. */
export async function matrixSettingView() {
  const [setting, forms] = await Promise.all([talentMatrixSetting(), matrixForms()]);
  return { setting, defaults: { performance: DEFAULT_CUT_OFFS, values: DEFAULT_CUT_OFFS }, forms };
}

/** A save refused, with the HTTP status the page acts on (400 the reason, 404 no such form, 409 the form changed). */
export class MatrixSettingError extends Error {
  constructor(message: string, readonly status: 400 | 404 | 409 = 400) { super(message); }
}

/**
 * One read → merge → write of the setting row, locked for the transaction (ADR 0030): a save changes only its own part
 * — cut-offs and box names, or one form's tags — so two people saving different parts never undo each other. Tags of
 * forms and names that no longer exist are dropped on the way.
 */
async function changeSetting(change: (s: TalentMatrixSetting) => TalentMatrixSetting, now: Date) {
  const forms = await matrixForms();
  await retryOnDeadlock(() => db.transaction(async tx => {
    await tx.insert(systemSettings).values({ id: randomUUID(), key: TALENT_MATRIX_SETTING, value: {}, updatedAt: now })
      .onDuplicateKeyUpdate({ set: { key: sql`${systemSettings.key}` } });
    const [row] = await tx.select().from(systemSettings).where(eq(systemSettings.key, TALENT_MATRIX_SETTING)).for('update');
    const value = prunedTo(change(matrixSettingOf(parseJson(row?.value))), forms);
    await tx.update(systemSettings).set({ value, updatedAt: now }).where(eq(systemSettings.key, TALENT_MATRIX_SETTING));
  }));
  return matrixSettingView();
}

/** Save the cut-offs and box names (whole-school HR): refused with the reason if invalid (all nine names, BR-AA-21). */
export async function saveMatrixGrid(input: unknown, byName: string, now = new Date()) {
  const parsed = parseMatrixGrid(input);
  if (parsed.problem !== undefined) throw new MatrixSettingError(parsed.problem);
  return changeSetting(s => withGrid(s, parsed.data, byName, now), now);
}

/** Save one form's tags (whole-school HR) — no box names needed, so a form can be tagged on a new school (ADR 0030). */
export async function saveFormTags(familyId: string, input: unknown, byName: string, now = new Date()) {
  const form = (await matrixForms()).find(f => f.familyId === familyId);
  if (!form) throw new MatrixSettingError('This form isn’t on the Talent matrix.', 404);
  const parsed = parseFormTags(input, form.sections);
  if (parsed.stale) throw new MatrixSettingError('This form has changed since you opened it.', 409);
  if (parsed.problem !== undefined) throw new MatrixSettingError(parsed.problem);
  return changeSetting(s => withFormTags(s, familyId, parsed.data, byName, now), now);
}

/**
 * The forms the matrix can show (BR-AA-57): set up on both axes, never the legacy one. Live ones (with an ACTIVE
 * version) first, then retired ones that have a completed appraisal, each A–Z; a form never made live isn't listed.
 * The same for every viewer.
 */
async function matrixFormList(setting: TalentMatrixSetting) {
  const setUp = setUpForms(setting);
  if (!setUp.length) return [];
  const versions = await db.select({ id: appraisalTemplates.id, familyId: appraisalTemplates.familyId, name: appraisalTemplates.name, status: appraisalTemplates.status, version: appraisalTemplates.version })
    .from(appraisalTemplates).where(and(inArray(appraisalTemplates.familyId, setUp), eq(appraisalTemplates.isLegacy, false)));
  const retiredIds = versions.filter(v => v.status === 'RETIRED').map(v => v.id);
  const used = new Set(retiredIds.length
    ? (await db.selectDistinct({ templateId: appraisals.templateId }).from(appraisals)
      .where(and(eq(appraisals.status, 'COMPLETED'), inArray(appraisals.templateId, retiredIds)))).map(r => r.templateId)
    : []);
  const out: { familyId: string; name: string; retired: boolean; versionIds: string[] }[] = [];
  for (const familyId of setUp) {
    const mine = versions.filter(v => v.familyId === familyId);
    const live = mine.find(v => v.status === 'ACTIVE');
    const retired = !live && mine.some(v => used.has(v.id));
    if (!live && !retired) continue;
    const named = live ?? [...mine].sort((a, b) => b.version - a.version)[0];
    out.push({ familyId, name: named.name, retired, versionIds: mine.map(v => v.id) });
  }
  return out.sort((a, b) => Number(a.retired) - Number(b.retired) || a.name.localeCompare(b.name));
}

/** Months (newest first, up to `end`) with a completed appraisal on these form versions for these people (BR-AA-52). */
async function appraisedMonths(ids: string[], versionIds: string[], end: YearMonth): Promise<YearMonth[]> {
  if (!ids.length || !versionIds.length) return [];
  const rows = await db.selectDistinct({ year: appraisals.periodYear, month: appraisals.periodMonth }).from(appraisals).where(and(
    eq(appraisals.status, 'COMPLETED'), inArray(appraisals.teacherId, ids), inArray(appraisals.templateId, versionIds),
    sql`${appraisals.periodYear} * 12 + ${appraisals.periodMonth} <= ${end.year * 12 + end.month}`,
  ));
  return rows.sort((a, b) => b.year * 12 + b.month - (a.year * 12 + a.month));
}

/** Of these people, who is on the ticked forms: scheduled for one, or with any appraisal on one (BR-AA-45, 59). */
async function onForms(ids: string[], familyIds: string[], versionIds: string[]): Promise<Set<string>> {
  if (!ids.length || !familyIds.length || !versionIds.length) return new Set();
  const [scheduled, appraised] = await Promise.all([
    db.select({ teacherId: appraisalSchedules.teacherId }).from(appraisalSchedules)
      .where(and(inArray(appraisalSchedules.teacherId, ids), inArray(appraisalSchedules.templateFamilyId, familyIds))),
    db.selectDistinct({ teacherId: appraisals.teacherId }).from(appraisals)
      .where(and(inArray(appraisals.teacherId, ids), inArray(appraisals.templateId, versionIds))),
  ]);
  return new Set([...scheduled, ...appraised].map(r => r.teacherId));
}

/**
 * The grid for the asker (BR-AA-31..59; ADR 0029): current staff they may see, without themselves, placed by
 * Performance and Values from completed appraisals on the ticked forms — one place per person per form, never mixed —
 * for the latest appraisal / 12-month average / one month. Everyone else on those forms who couldn't be placed comes
 * with one reason, plus their id and name for the staff filter. What was actually shown (forms, period) is echoed:
 * unknown forms fall back to the first listed, an unlisted month to Latest appraisal (BR-AA-53, 58).
 */
export async function talentMatrix(scope: StaffScope, viewerTeacherId: string | null, asked: { forms: string[] | null; period: AnalysisPeriod }, now: Date = new Date()) {
  const setting = await talentMatrixSetting();
  const shown = { performance: setting.performance, values: setting.values, boxes: setting.boxes };
  // Whole-school HR (or an admin) may open Settings → Talent matrix; the matrix route already requires the HR module.
  const canEditSettings = scope.all;
  const current = (await db.select({ id: teachers.id, resignedAt: teachers.resignedAt, createdAt: teachers.createdAt }).from(teachers).where(eq(teachers.isActive, true)))
    .filter(t => !hasLeft(t.resignedAt, now) && inStaffScope(scope, t.id));
  const formList = await matrixFormList(setting);
  const notSetUp = notSetUpReason(setting.boxes, formList.length);
  const lists = { formList: formList.map(({ familyId, name, retired }) => ({ familyId, name, retired })) };
  if (notSetUp) return { setting: shown, configured: false, notSetUp, canEditSettings, selfExcluded: false, ...lists, forms: [], period: 'latest', months: [], points: [], notPlaced: [] };

  const people = current.filter(t => t.id !== viewerTeacherId);
  const ids = people.map(t => t.id);
  const end = currentMalaysiaMonth(now);
  const forms = resolveForms(asked.forms, formList.map(f => f.familyId));
  const ticked = formList.filter(f => forms.includes(f.familyId));
  const versionIds = ticked.flatMap(f => f.versionIds);
  const familyOf = new Map(ticked.flatMap(f => f.versionIds.map(id => [id, f.familyId] as const)));

  // The viewer is never on their own matrix (BR-AA-36) — said so only when they'd otherwise be on it: current staff in
  // their own scope and on the ticked forms. Asking about them returns only that yes / no.
  const viewerInScope = !!viewerTeacherId && current.some(t => t.id === viewerTeacherId);
  const [months, onWithViewer] = await Promise.all([
    appraisedMonths(ids, versionIds, end),
    onForms(viewerInScope ? [...ids, viewerTeacherId!] : ids, forms, versionIds),
  ]);
  const selfExcluded = viewerInScope && onWithViewer.has(viewerTeacherId!);
  const on = new Set([...onWithViewer].filter(id => id !== viewerTeacherId));
  const askedMonth = isMonth(asked.period) ? monthParam(asked.period) : null;
  const period: AnalysisPeriod = askedMonth && !months.some(m => monthParam(m) === askedMonth) ? 'latest' : asked.period;
  const { from, to } = periodRange(period, end);
  const runs = ids.length && versionIds.length
    ? await db.select().from(appraisals).where(and(
      eq(appraisals.status, 'COMPLETED'), inArray(appraisals.teacherId, ids), inArray(appraisals.templateId, versionIds),
      between(sql`${appraisals.periodYear} * 12 + ${appraisals.periodMonth}`, from, to),
    ))
    : [];

  const rows: AxisRow[] = (await scoredAppraisals(runs)).map(a => {
    const familyId = familyOf.get(a.templateId)!;
    return { teacherId: a.teacherId, familyId, appraisalId: a.appraisalId, year: a.year, month: a.month, ...axisScores(a.sections, setting.sections[familyId]) };
  });
  const points = matrixPoints(rows, period, end);
  const placed = new Set(points.map(p => p.teacherId));
  const completed = byTeacher(runs);
  const unplaced = people
    .filter(t => on.has(t.id) && !placed.has(t.id) && countsForPeriod(currentMalaysiaMonth(t.createdAt), period, completed.has(t.id)))
    .map(t => t.id);
  const who = await peopleById([...placed, ...unplaced]);
  const formOrder = new Map(forms.map((id, i) => [id, i]));

  return {
    setting: shown,
    configured: true,
    notSetUp: null,
    canEditSettings,
    selfExcluded,
    ...lists,
    forms,
    period: periodParam(period),
    months: months.map(monthParam),
    points: points.map(p => ({ ...p, box: boxOf(p.performance, p.values, setting), ...who(p.teacherId) }))
      .sort((a, b) => a.name.localeCompare(b.name) || formOrder.get(a.familyId)! - formOrder.get(b.familyId)!),
    notPlaced: unplaced.map(id => {
      const { name, position, branchIds } = who(id);
      return { reason: notPlacedReason(completed.get(id)?.length ?? 0), teacherId: id, name, position, branchIds };
    }),
  };
}

