// HRMS → Appraisal analysis → Talent matrix (appraisal-analysis.md Part B; ADR 0028): each current staff member placed
// on a 3 × 3 grid — Values across, Performance up — from their completed appraisals. Settings → Talent matrix says which
// appraisal sections count as Performance and which as Values (per form family, by section NAME — stable across form
// versions), two cut-offs per axis, and the nine box names (no defaults — HR names them; names may repeat).
// Pure, unit-tested. Section scores come from the one scoring copy (appraisalScoring.service).

import { z } from 'zod';
import { APPRAISAL_AVG_WINDOW, type YearMonth } from './appraisal.service.js';
import { weightedSectionTotal } from './appraisalScoring.service.js';

/**
 * latest = their most recent appraisal in the last 12 months; year = the average over the 12 months ending this month;
 * a month = their appraisals for exactly that month (ADR 0029, BR-AA-50).
 */
export type AnalysisPeriod = 'latest' | 'year' | YearMonth;
export const isMonth = (p: AnalysisPeriod): p is YearMonth => typeof p === 'object';

const monthNumber = (ym: YearMonth) => ym.year * 12 + ym.month;

/** A month as the page and the address write it: '2026-11' (month 1–12; YearMonth's is 0–11). */
export const monthParam = (ym: YearMonth) => `${ym.year}-${String(ym.month + 1).padStart(2, '0')}`;
/** The period as the page and the address write it: 'latest', 'year' or '2026-11'. */
export const periodParam = (p: AnalysisPeriod) => (isMonth(p) ? monthParam(p) : p);

/** The months (year × 12 + month) a period looks at: the 12 ending `end`, or the one month. The one copy of the window. */
export function periodRange(period: AnalysisPeriod, end: YearMonth): { from: number; to: number } {
  if (isMonth(period)) { const n = monthNumber(period); return { from: n, to: n }; }
  const to = monthNumber(end);
  return { from: to - (APPRAISAL_AVG_WINDOW - 1), to };
}

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const FORM_ID_MAX = 36;
const FORMS_READ_MAX = 50;
const matrixQuerySchema = z.object({ period: z.string().optional(), forms: z.string().optional() });

/**
 * GET /matrix's query — the ticked forms (ids, comma-separated; `forms=` empty = none ticked, no `forms` at all = not
 * chosen yet) and the period. They come from the page address, so what can't be used is dropped, never refused (BR-AA-53, 58): a period that isn't latest / year / YYYY-MM reads as
 * latest, ids that can't be forms are left out — the echoed forms and period put the address right. Only a value
 * that isn't a single string (e.g. a repeated parameter) is a 400.
 */
export function parseMatrixQuery(query: unknown): { data: { forms: string[] | null; period: AnalysisPeriod }; problem?: undefined } | { data?: undefined; problem: string } {
  const r = matrixQuerySchema.safeParse(query);
  if (!r.success) return { problem: 'Couldn’t read the period or forms.' };
  const p = r.data.period ?? 'latest';
  const m = MONTH.exec(p);
  const raw = r.data.forms;
  const ids = raw === undefined ? [] : [...new Set(raw.split(',').map(x => x.trim()).filter(x => x && x.length <= FORM_ID_MAX))].slice(0, FORMS_READ_MAX);
  // Exactly empty = deliberately none; ids that were all unusable = as if none were asked (the first form).
  const forms = raw === undefined ? null : raw === '' ? [] : ids.length ? ids : null;
  return { data: { forms, period: m ? { year: Number(m[1]), month: Number(m[2]) - 1 } : p === 'year' ? 'year' : 'latest' } };
}

/**
 * Does someone belong in a period's not-placed count? A month before they joined says nothing about them — unless
 * they were appraised for it (BR-AA-55). Latest and 12-month average: always.
 */
export const countsForPeriod = (joined: YearMonth, period: AnalysisPeriod, appraisedInPeriod: boolean): boolean =>
  !isMonth(period) || appraisedInPeriod || monthNumber(joined) <= monthNumber(period);

/**
 * The ticked forms that are listed, in the list's order (BR-AA-57, 58): not chosen yet (null) → the first listed form;
 * deliberately none ([]) → none, so nothing is shown; only ids that aren't listed (e.g. a stale link) → the first form.
 */
export function resolveForms(asked: string[] | null, listed: string[]): string[] {
  if (asked === null) return listed.slice(0, 1);
  if (!asked.length) return [];
  const kept = listed.filter(id => asked.includes(id));
  return kept.length ? kept : listed.slice(0, 1);
}

/** Rows grouped by staff member. */
export function byTeacher<R extends { teacherId: string }>(rows: R[]): Map<string, R[]> {
  const out = new Map<string, R[]>();
  for (const r of rows) out.set(r.teacherId, [...(out.get(r.teacherId) ?? []), r]);
  return out;
}

/**
 * Which of one person's appraisals (on one form) count for the period, newest first — only ones in its range (an old
 * appraisal never places someone). `latest` = the newest one in the 12 months; `year` = all of them; a month = that
 * month's (one per form — createRun refuses a second).
 */
export function countedRows<R extends YearMonth>(rows: R[], period: AnalysisPeriod, end: YearMonth): R[] {
  const { from, to } = periodRange(period, end);
  const inRange = rows.filter(r => monthNumber(r) >= from && monthNumber(r) <= to).sort((a, b) => monthNumber(b) - monthNumber(a));
  return period === 'latest' ? inRange.slice(0, 1) : inRange;
}

/** The section names a form has had, in its latest version's order first (older versions' extra names after). */
export function sectionNames(versions: { version: number; sections: { name: string; sortOrder: number }[] }[]): string[] {
  const names: string[] = [];
  for (const v of [...versions].sort((a, b) => b.version - a.version)) {
    for (const s of [...v.sections].sort((a, b) => a.sortOrder - b.sortOrder)) if (!names.includes(s.name)) names.push(s.name);
  }
  return names;
}

export const TALENT_MATRIX_SETTING = 'talent_matrix';
/** A section's tag. Not counted is saved too, so a name with no entry at all is new (BR-AA-15). */
export type Axis = 'PERFORMANCE' | 'VALUES' | 'NOT_COUNTED';
export interface CutOffs { low: number; high: number }
export const BOX_COUNT = 9;
export const BOX_NAME_MAX = 40;
export const DEFAULT_CUT_OFFS: CutOffs = { low: 60, high: 80 };

/** What's saved (BR-AA-12..21, 38). `boxes` run row by row from the top (high Performance), each row low → high Values. */
export interface TalentMatrixSetting {
  performance: CutOffs;
  values: CutOffs;
  boxes: string[];
  /** familyId → section name → its tag (absent = new, not counted yet). */
  sections: Record<string, Record<string, Axis>>;
  /** Who last saved the cut-offs and box names, and when. */
  changedByName: string | null;
  changedAt: string | null;
  /** Who last saved each form's tags, and when (familyId →) — each form page shows its own (ADR 0030). */
  formChanges: Record<string, { changedByName: string; changedAt: string }>;
}

const cutOffs = (label: string) => {
  const range = `${label}: enter cut-offs from 0 to 100.`;
  const cut = z.number({ error: range }).min(0, range).max(100, range)
    .refine(n => Number.isInteger(n), `${label}: use whole numbers.`);
  return z.object({ low: cut, high: cut }, { error: range }).strict()
    .refine(c => c.low < c.high, { message: `${label}: Middle must start below High.` });
};

/** The cut-offs and box names HR may save — refused with the reason, never clamped or filled in (BR-AA-21). */
export const matrixGridSchema = z.object({
  performance: cutOffs('Performance'),
  values: cutOffs('Values'),
  boxes: z.array(z.string({ error: 'Name all nine boxes.' }), { error: 'Name all nine boxes.' })
    .length(BOX_COUNT, 'Name all nine boxes.')
    .refine(bs => bs.every(b => b.trim().length > 0), 'Name all nine boxes.')
    .refine(bs => bs.every(b => b.trim().length <= BOX_NAME_MAX), `Box names are at most ${BOX_NAME_MAX} characters.`),
}).strict();
export type MatrixGridInput = z.infer<typeof matrixGridSchema>;

/** The cut-offs and box names HR sent, or the first reason they can't be saved (a body with tags is refused too). */
export function parseMatrixGrid(input: unknown): { data: MatrixGridInput; problem?: undefined } | { data?: undefined; problem: string } {
  const r = matrixGridSchema.safeParse(input);
  if (r.success) return { data: r.data };
  const i = r.error.issues[0];
  return { problem: i?.code === 'unrecognized_keys' ? 'Send only the cut-offs and box names.' : i?.code === 'invalid_type' && !i.path.length ? 'Couldn’t read the cut-offs and box names.' : i?.message ?? 'Couldn’t read the cut-offs and box names.' };
}

const formTagsSchema = z.object({
  tags: z.record(z.string().max(191), z.enum(['PERFORMANCE', 'VALUES', 'NOT_COUNTED'], { error: 'Tag each section Performance, Values or Not counted.' })),
}, { error: 'Couldn’t read the section tags.' }).strict();

/**
 * One form's tags (ADR 0030): exactly the form's section names, each tagged — Not counted is stored too, so a name
 * with no entry is new. `stale` when the names aren't exactly the form's (it changed since the page was opened):
 * nothing is saved, never half a form.
 */
export function parseFormTags(input: unknown, names: string[]):
  { data: Record<string, Axis>; problem?: undefined; stale?: undefined } | { data?: undefined; problem: string; stale?: undefined } | { data?: undefined; problem?: undefined; stale: true } {
  const r = formTagsSchema.safeParse(input);
  if (!r.success) {
    const i = r.error.issues[0];
    const problem = i?.code === 'unrecognized_keys' ? 'Send only the section tags.'
      : i?.code === 'invalid_key' ? 'Section names are at most 191 characters.'
        : i?.code === 'invalid_value' ? 'Tag each section Performance, Values or Not counted.'
          : 'Couldn’t read the section tags.';
    return { problem };
  }
  const keys = Object.keys(r.data.tags);
  if (keys.length !== names.length || !names.every(n => Object.prototype.hasOwnProperty.call(r.data.tags, n))) return { stale: true };
  return { data: r.data.tags };
}

/** The setting with new cut-offs and box names, stamped — the tags untouched. */
export const withGrid = (s: TalentMatrixSetting, g: MatrixGridInput, by: string, now: Date): TalentMatrixSetting => ({
  ...s, performance: g.performance, values: g.values, boxes: g.boxes.map(b => b.trim()), changedByName: by, changedAt: now.toISOString(),
});

/** The setting with one form's tags replaced, that form stamped — the cut-offs, names and other forms untouched. */
export const withFormTags = (s: TalentMatrixSetting, familyId: string, tags: Record<string, Axis>, by: string, now: Date): TalentMatrixSetting => ({
  ...s,
  sections: { ...s.sections, [familyId]: tags },
  formChanges: { ...s.formChanges, [familyId]: { changedByName: by, changedAt: now.toISOString() } },
});

/** Only forms and section names that exist (BR-AA-14) — a removed form or name is dropped on save, with its stamp. */
export const prunedTo = (s: TalentMatrixSetting, forms: { familyId: string; sections: string[] }[]): TalentMatrixSetting => ({
  ...s,
  sections: knownTags(s.sections, forms),
  formChanges: Object.fromEntries(Object.entries(s.formChanges).filter(([id]) => forms.some(f => f.familyId === id))),
});

/** The saved setting, read leniently (it was checked when saved): nothing saved yet → cut-offs 60 / 80 and nine blank boxes. */
export function matrixSettingOf(raw: unknown): TalentMatrixSetting {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const cut = (v: unknown): CutOffs => {
    const c = (v ?? {}) as Record<string, unknown>;
    return typeof c.low === 'number' && typeof c.high === 'number' && c.low >= 0 && c.high <= 100 && c.low < c.high ? { low: c.low, high: c.high } : { ...DEFAULT_CUT_OFFS };
  };
  const boxes = Array.isArray(o.boxes) && o.boxes.length === BOX_COUNT ? o.boxes.map(b => (typeof b === 'string' ? b.trim() : '')) : Array<string>(BOX_COUNT).fill('');
  const sections: TalentMatrixSetting['sections'] = {};
  if (o.sections && typeof o.sections === 'object') {
    for (const [familyId, tags] of Object.entries(o.sections as Record<string, unknown>)) {
      if (!tags || typeof tags !== 'object') continue;
      const kept: Record<string, Axis> = {};
      for (const [name, axis] of Object.entries(tags as Record<string, unknown>)) if (axis === 'PERFORMANCE' || axis === 'VALUES' || axis === 'NOT_COUNTED') kept[name] = axis;
      if (Object.keys(kept).length) sections[familyId] = kept;
    }
  }
  const formChanges: TalentMatrixSetting['formChanges'] = {};
  if (o.formChanges && typeof o.formChanges === 'object') {
    for (const [familyId, c] of Object.entries(o.formChanges as Record<string, unknown>)) {
      const x = (c ?? {}) as Record<string, unknown>;
      if (typeof x.changedByName === 'string' && typeof x.changedAt === 'string') formChanges[familyId] = { changedByName: x.changedByName, changedAt: x.changedAt };
    }
  }
  return {
    performance: cut(o.performance), values: cut(o.values), boxes, sections,
    changedByName: typeof o.changedByName === 'string' ? o.changedByName : null,
    changedAt: typeof o.changedAt === 'string' ? o.changedAt : null,
    formChanges,
  };
}

/** Tags only for forms and section names that exist (BR-AA-14) — a removed form or name is dropped on save. */
export function knownTags(sections: TalentMatrixSetting['sections'], forms: { familyId: string; sections: string[] }[]): TalentMatrixSetting['sections'] {
  const out: TalentMatrixSetting['sections'] = {};
  for (const f of forms) {
    const kept = Object.fromEntries(Object.entries(sections[f.familyId] ?? {}).filter(([name]) => f.sections.includes(name)));
    if (Object.keys(kept).length) out[f.familyId] = kept;
  }
  return out;
}

/** A form family tagged on both axes — staff on it can be placed. */
export const setUpForms = (s: Pick<TalentMatrixSetting, 'sections'>): string[] =>
  Object.entries(s.sections).filter(([, tags]) => {
    const axes = Object.values(tags);
    return axes.includes('PERFORMANCE') && axes.includes('VALUES');
  }).map(([familyId]) => familyId);

export type NotSetUp = 'NO_NAMES' | 'NO_FORM_BOTH_AXES' | 'NO_NAMES_OR_FORM';

/**
 * Ready to place people (BR-AA-34): all nine boxes named AND at least one form listed (tagged on both axes) — judged
 * apart, since a form can be tagged long before the boxes are named (ADR 0030).
 */
export function notSetUpReason(boxes: string[], listedForms: number): NotSetUp | null {
  const named = boxes.length === BOX_COUNT && boxes.every(b => b.trim());
  if (!named && !listedForms) return 'NO_NAMES_OR_FORM';
  if (!named) return 'NO_NAMES';
  return listedForms ? null : 'NO_FORM_BOTH_AXES';
}

/** 0 = Low (below the low cut-off), 1 = Middle (low up to under high), 2 = High (at or above high). Judged on the shown score. */
export const bandOf = (score: number, c: CutOffs): 0 | 1 | 2 => (score >= c.high ? 2 : score >= c.low ? 1 : 0);

/** The box (0–8, row by row from the top) a Performance / Values pair falls in. */
export const boxOf = (performance: number, values: number, s: Pick<TalentMatrixSetting, 'performance' | 'values'>): number =>
  (2 - bandOf(performance, s.performance)) * 3 + bandOf(values, s.values);


/**
 * One appraisal's Performance and Values scores (BR-AA-23..25): the weighted average, by section weight, of its scored
 * sections tagged with that axis — combined the one way section scores combine. Null when none was scored.
 * Unrounded: matrixPoints rounds once, at the end (the band is judged on that shown score).
 */
export function axisScores(sections: { name: string; weight: number; score: number | null }[], tags: Record<string, Axis> | undefined) {
  const of = (axis: Axis) => {
    return weightedSectionTotal(sections.filter(s => tags?.[s.name] === axis));
  };
  return { performance: of('PERFORMANCE'), values: of('VALUES') };
}

export interface AxisRow extends YearMonth { teacherId: string; familyId: string; appraisalId: string; performance: number | null; values: number | null }
export interface MatrixPoint extends YearMonth { teacherId: string; familyId: string; performance: number; values: number; appraisalId: string; count: number }

const average = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * One point per staff member per form with BOTH axes scored on the same appraisal (BR-AA-26, 59): the newest such
 * appraisal in the 12 months ending `end`, the average over those 12 months, or that month's. Forms are never mixed —
 * someone on two ticked forms gets two points. `year` / `month` = the newest appraisal counted (shown in the list).
 */
export function matrixPoints(rows: AxisRow[], period: AnalysisPeriod, end: YearMonth): MatrixPoint[] {
  const groups = new Map<string, AxisRow[]>();
  for (const r of rows) { const k = `${r.teacherId}|${r.familyId}`; groups.set(k, [...(groups.get(k) ?? []), r]); }
  const out: MatrixPoint[] = [];
  for (const all of groups.values()) {
    const counted = countedRows(all.filter(r => r.performance != null && r.values != null), period, end);
    if (!counted.length) continue;
    out.push({
      teacherId: counted[0].teacherId, familyId: counted[0].familyId,
      performance: Math.round(average(counted.map(r => r.performance as number))),
      values: Math.round(average(counted.map(r => r.values as number))),
      appraisalId: counted[0].appraisalId,
      year: counted[0].year, month: counted[0].month,
      count: counted.length,
    });
  }
  return out;
}

export type NotPlacedReason = 'NOT_APPRAISED' | 'NOT_SCORED';

/**
 * Why someone on the ticked forms has no place — one reason each (BR-AA-33): no completed appraisal on them in the
 * period, or some but none with both Performance and Values scored.
 */
export const notPlacedReason = (completedInPeriod: number): NotPlacedReason => (completedInPeriod > 0 ? 'NOT_SCORED' : 'NOT_APPRAISED');
