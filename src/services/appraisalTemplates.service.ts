import { randomUUID } from 'crypto';
import { and, asc, eq, inArray, isNotNull, ne } from 'drizzle-orm';
import { db } from '../db/client.js';
import { retryOnDeadlock } from '../db/deadlockRetry.js';
import {
  appraisalAssignments, appraisalCriteria, appraisalCriterionPoints, appraisalSections, appraisalStagePositions, appraisalStages, appraisalTemplates, positions,
} from '../db/schema.js';
import { checkStages, checkTemplate, type InputType, type MissingPolicy, type StageKind } from './appraisalScoring.service.js';
import { clashGroups, clashProblem, clashRefusal, type LiveHolder } from './appraisalForms.logic.js';

// Appraisal templates (Settings → HR & Payroll → Appraisal templates).
// A template family is one appraisal form over time: at most one ACTIVE
// version (used for new appraisals) and at most one DRAFT (being edited).
// Live versions are never edited in place — "Edit" copies them into a new
// draft, so finished appraisals keep the exact version they were scored on.
// Which positions use a form is set per family, so it carries across versions. Only a family with a LIVE version
// holds its positions (appraisal-forms.md BR-AF-2; ADR 0040): drafts may share a position with anything, retired forms
// keep their list as a record and hold nothing. Checked at Make live and when a live form's positions change.

/** MANUAL = no schedule: started by hand when needed. */
export type Frequency = 'MONTHLY' | 'QUARTERLY' | 'YEARLY' | 'MANUAL';
export type Scope = 'ANYONE' | 'OWN_TEAM';

export interface CriterionInput {
  name: string;
  description: string | null;
  weight: number;
  inputType: InputType;
  scaleConfig: Record<string, unknown> | null;
  /** Optional points it's judged on — each scored its own way, then averaged. Empty = scored directly. */
  points: PointInput[];
}
export interface PointInput { name: string; inputType: ManualInputType; scaleConfig: Record<string, unknown> | null }
type ManualInputType = Exclude<InputType, 'AUTO' | 'POINTS' | 'FORM'>;
export interface SectionInput { name: string; weight: number; criteria: CriterionInput[] }
export interface StageInput { name: string; kind: StageKind; scope: Scope; positionIds: string[] }
export interface TemplateInput {
  name: string;
  description: string | null;
  frequency: Frequency;
  missingPolicy: MissingPolicy;
  sections: SectionInput[];
  stages: StageInput[];
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Exec = typeof db | Tx;

/** The usual chain for a new form: assessed by their manager, signed off, acknowledged. */
export const STARTER_STAGES: StageInput[] = [
  { name: 'Assessed by', kind: 'ASSESS', scope: 'OWN_TEAM', positionIds: [] },
  { name: 'Signed off by', kind: 'SIGN_OFF', scope: 'ANYONE', positionIds: [] },
  { name: 'Acknowledged by the staff member', kind: 'ACKNOWLEDGE', scope: 'ANYONE', positionIds: [] },
];

// ── Reading ──────────────────────────────────────────────────────────────────

async function stagesOf(exec: Exec, templateId: string) {
  const stages = await exec.select().from(appraisalStages).where(eq(appraisalStages.templateId, templateId)).orderBy(asc(appraisalStages.sortOrder));
  const links = stages.length
    ? await exec.select().from(appraisalStagePositions).where(inArray(appraisalStagePositions.stageId, stages.map(s => s.id)))
    : [];
  return stages.map(s => ({
    id: s.id, name: s.name, kind: s.kind, scope: s.scope,
    positionIds: links.filter(l => l.stageId === s.id).map(l => l.positionId),
  }));
}

async function sectionsOf(exec: Exec, templateId: string) {
  const sections = await exec.select().from(appraisalSections).where(eq(appraisalSections.templateId, templateId)).orderBy(asc(appraisalSections.sortOrder));
  const criteria = sections.length
    ? await exec.select().from(appraisalCriteria).where(inArray(appraisalCriteria.sectionId, sections.map(s => s.id))).orderBy(asc(appraisalCriteria.sortOrder))
    : [];
  const points = criteria.length
    ? await exec.select().from(appraisalCriterionPoints).where(inArray(appraisalCriterionPoints.criterionId, criteria.map(c => c.id))).orderBy(asc(appraisalCriterionPoints.sortOrder))
    : [];
  return sections.map(s => ({
    id: s.id, name: s.name, weight: s.weight,
    criteria: criteria.filter(c => c.sectionId === s.id).map(c => ({
      id: c.id, name: c.name, description: c.description, weight: c.weight,
      inputType: c.inputType, scaleConfig: (c.scaleConfig ?? null) as Record<string, unknown> | null, metricSource: c.metricSource,
      // A point saved before points had their own scoring is scored the criterion's way.
      points: points.filter(p => p.criterionId === c.id).map(p => ({
        id: p.id, name: p.name,
        inputType: (p.inputType ?? (c.inputType === 'POINTS' ? 'RATING' : c.inputType)) as ManualInputType,
        scaleConfig: ((p.inputType ? p.scaleConfig : c.scaleConfig) ?? null) as Record<string, unknown> | null,
      })),
    })),
  }));
}

/** A family's positions. With `lock`, read locked — the latest list, held until the transaction ends (a locked check's
 *  inputs are read locked; the first lock taken in each write, so links → templates is the one lock order). */
async function familyPositionIds(exec: Exec, familyId: string, lock = false): Promise<string[]> {
  const query = exec.select({ positionId: appraisalAssignments.positionId }).from(appraisalAssignments)
    .where(and(eq(appraisalAssignments.templateFamilyId, familyId), isNotNull(appraisalAssignments.positionId)));
  return (lock ? await query.for('update') : await query).map(r => r.positionId!);
}

/** A family's id, read outside any transaction (it never changes) — so a transaction's first read can be a locked one. */
async function familyOf(id: string): Promise<string | null> {
  const [t] = await db.select({ familyId: appraisalTemplates.familyId }).from(appraisalTemplates).where(eq(appraisalTemplates.id, id));
  return t?.familyId ?? null;
}

export const NO_POSITIONS = 'Pick who it’s for — at least one position.';

/** Every position, in the position list's order — the order clash messages name them in. */
async function positionsInOrder(exec: Exec): Promise<{ id: string; name: string }[]> {
  return exec.select({ id: positions.positionId, name: positions.name }).from(positions).orderBy(asc(positions.sortOrder), asc(positions.positionId));
}

/**
 * Which of these positions another LIVE form holds, with that form's name. With `lock` (Make live, a live form's
 * positions): the positions' links — this family's too — are locked first, then the holders' statuses read locked, so
 * two forms going live with the same position at once can't both pass (lock order: links, then templates).
 */
async function heldByLiveForms(exec: Exec, familyId: string, positionIds: string[], lock = false): Promise<LiveHolder[]> {
  const wanted = [...new Set(positionIds)];
  if (!wanted.length) return [];
  const linksQuery = exec.select({ familyId: appraisalAssignments.templateFamilyId, positionId: appraisalAssignments.positionId })
    .from(appraisalAssignments).where(inArray(appraisalAssignments.positionId, wanted));
  const links = (lock ? await linksQuery.for('update') : await linksQuery).filter(l => l.familyId !== familyId);
  const others = [...new Set(links.map(l => l.familyId))];
  if (!others.length) return [];
  // FOR UPDATE, not FOR SHARE: MariaDB (production) has no FOR SHARE.
  const liveQuery = exec.select({ familyId: appraisalTemplates.familyId, name: appraisalTemplates.name }).from(appraisalTemplates)
    .where(and(inArray(appraisalTemplates.familyId, others), eq(appraisalTemplates.status, 'ACTIVE'), eq(appraisalTemplates.isLegacy, false)));
  const nameOf = new Map((lock ? await liveQuery.for('update') : await liveQuery).map(t => [t.familyId, t.name]));
  return links.filter(l => nameOf.has(l.familyId)).map(l => ({ positionId: l.positionId!, templateName: nameOf.get(l.familyId)! }));
}

/** The Basics problems for positions another live form holds — one per form (the Make-live refusal's words too). */
async function clashWords(exec: Exec, taken: LiveHolder[]): Promise<string[]> {
  return taken.length ? clashGroups(taken, await positionsInOrder(exec)).map(clashProblem) : [];
}

/** A form is for staff in some position — without one, nobody would be appraised with it. */
const checkPositions = (positionIds: string[]) => (positionIds.length ? [] : [NO_POSITIONS]);

/** Everything that stops a template going live, in plain words. */
export function templateProblems(t: {
  missingPolicy: MissingPolicy; sections: Awaited<ReturnType<typeof sectionsOf>>; stages: Awaited<ReturnType<typeof stagesOf>>; positionIds: string[];
  /** Positions another live form holds (clashWords). */
  clashes: string[];
}): string[] {
  return [...checkPositions(t.positionIds), ...t.clashes, ...checkTemplate(t), ...checkStages(t.stages)];
}

/** One template version in full, with what stops it going live and its family's other versions. */
export async function loadTemplate(id: string, exec: Exec = db) {
  const [t] = await exec.select().from(appraisalTemplates).where(eq(appraisalTemplates.id, id));
  if (!t || t.isLegacy) return null;
  const [sections, stages, positionIds, family] = await Promise.all([
    sectionsOf(exec, id), stagesOf(exec, id), familyPositionIds(exec, t.familyId),
    exec.select({ id: appraisalTemplates.id, status: appraisalTemplates.status, version: appraisalTemplates.version })
      .from(appraisalTemplates).where(eq(appraisalTemplates.familyId, t.familyId)),
  ]);
  const clashes = await clashWords(exec, await heldByLiveForms(exec, t.familyId, positionIds));
  return {
    id: t.id, familyId: t.familyId, name: t.name, description: t.description, frequency: t.frequency,
    status: t.status, version: t.version, missingPolicy: t.missingPolicy, updatedAt: t.updatedAt,
    sections, stages, positionIds,
    problems: templateProblems({ missingPolicy: t.missingPolicy, sections, stages, positionIds, clashes }),
    // The same problems, by the editor step they belong to, so each step can show its own.
    problemsByArea: {
      basics: [...checkPositions(positionIds), ...clashes],
      scoring: checkTemplate({ missingPolicy: t.missingPolicy, sections }),
      approval: checkStages(stages),
    },
    draftId: family.find(v => v.status === 'DRAFT' && v.id !== t.id)?.id ?? null,
    activeId: family.find(v => v.status === 'ACTIVE' && v.id !== t.id)?.id ?? null,
  };
}
export type TemplateDetail = NonNullable<Awaited<ReturnType<typeof loadTemplate>>>;

const STATUS_ORDER = { ACTIVE: 0, DRAFT: 1, RETIRED: 2 } as const;

/** One row per form: its live version (else its draft, else its latest), with counts and positions. */
export async function listTemplateFamilies() {
  const all = await db.select().from(appraisalTemplates).where(eq(appraisalTemplates.isLegacy, false));
  const byFamily = new Map<string, typeof all>();
  for (const t of all) byFamily.set(t.familyId, [...(byFamily.get(t.familyId) ?? []), t]);

  const current = [...byFamily.values()].map(vs =>
    vs.find(v => v.status === 'ACTIVE') ?? vs.find(v => v.status === 'DRAFT') ?? [...vs].sort((a, b) => b.version - a.version)[0]);
  const ids = current.map(c => c.id);
  const sections = ids.length ? await db.select({ id: appraisalSections.id, templateId: appraisalSections.templateId }).from(appraisalSections).where(inArray(appraisalSections.templateId, ids)) : [];
  const criteria = sections.length ? await db.select({ sectionId: appraisalCriteria.sectionId }).from(appraisalCriteria).where(inArray(appraisalCriteria.sectionId, sections.map(s => s.id))) : [];
  const assignments = await db.select().from(appraisalAssignments).where(isNotNull(appraisalAssignments.positionId));

  return current.map(c => {
    const sectionIds = new Set(sections.filter(s => s.templateId === c.id).map(s => s.id));
    const draft = byFamily.get(c.familyId)!.find(v => v.status === 'DRAFT');
    return {
      id: c.id, familyId: c.familyId, name: c.name, description: c.description, frequency: c.frequency,
      status: c.status, version: c.version, updatedAt: c.updatedAt,
      draftId: draft && draft.id !== c.id ? draft.id : null,
      sectionCount: sectionIds.size,
      criterionCount: criteria.filter(x => sectionIds.has(x.sectionId)).length,
      positionIds: assignments.filter(a => a.templateFamilyId === c.familyId).map(a => a.positionId!),
    };
  }).sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.name.localeCompare(b.name));
}

// ── Writing ──────────────────────────────────────────────────────────────────

/** Positions in the input that don't exist (so nothing points at a deleted position). */
export async function unknownPositionIds(ids: string[]): Promise<string[]> {
  const unique = [...new Set(ids)];
  if (!unique.length) return [];
  const found = await db.select({ id: positions.positionId }).from(positions).where(inArray(positions.positionId, unique));
  const known = new Set(found.map(f => f.id));
  return unique.filter(id => !known.has(id));
}

/** Replace a draft's sections, criteria and steps with the input's. */
async function writeContents(tx: Tx, templateId: string, input: Pick<TemplateInput, 'sections' | 'stages'>) {
  const oldSections = await tx.select({ id: appraisalSections.id }).from(appraisalSections).where(eq(appraisalSections.templateId, templateId));
  if (oldSections.length) {
    const oldCriteria = await tx.select({ id: appraisalCriteria.id }).from(appraisalCriteria).where(inArray(appraisalCriteria.sectionId, oldSections.map(s => s.id)));
    if (oldCriteria.length) await tx.delete(appraisalCriterionPoints).where(inArray(appraisalCriterionPoints.criterionId, oldCriteria.map(c => c.id)));
    await tx.delete(appraisalCriteria).where(inArray(appraisalCriteria.sectionId, oldSections.map(s => s.id)));
  }
  await tx.delete(appraisalSections).where(eq(appraisalSections.templateId, templateId));
  const oldStages = await tx.select({ id: appraisalStages.id }).from(appraisalStages).where(eq(appraisalStages.templateId, templateId));
  if (oldStages.length) await tx.delete(appraisalStagePositions).where(inArray(appraisalStagePositions.stageId, oldStages.map(s => s.id)));
  await tx.delete(appraisalStages).where(eq(appraisalStages.templateId, templateId));

  for (const [i, s] of input.sections.entries()) {
    const sectionId = randomUUID();
    await tx.insert(appraisalSections).values({ id: sectionId, templateId, name: s.name, weight: s.weight, sortOrder: i });
    for (const [j, c] of s.criteria.entries()) {
      const criterionId = randomUUID();
      await tx.insert(appraisalCriteria).values({
        id: criterionId, sectionId, name: c.name, description: c.description, weight: c.weight,
        inputType: c.inputType, scaleConfig: c.scaleConfig, metricSource: null, sortOrder: j,
      });
      if (c.points.length) {
        await tx.insert(appraisalCriterionPoints).values(c.points.map((p, k) => ({ id: randomUUID(), criterionId, name: p.name, inputType: p.inputType, scaleConfig: p.scaleConfig, sortOrder: k })));
      }
    }
  }
  for (const [i, st] of input.stages.entries()) {
    const stageId = randomUUID();
    await tx.insert(appraisalStages).values({ id: stageId, templateId, name: st.name, kind: st.kind, scope: st.scope, sortOrder: i });
    // Acknowledging is always the staff member themselves — no positions.
    const positionIds = st.kind === 'ACKNOWLEDGE' ? [] : [...new Set(st.positionIds)];
    if (positionIds.length) {
      await tx.insert(appraisalStagePositions).values(positionIds.map(positionId => ({ id: randomUUID(), stageId, positionId })));
    }
  }
}

/**
 * A new form, as version 1 draft — with its content and who it's for in one go, so a refused or failed save never
 * leaves a form behind (BR-AF-7). A new form isn't live, so its positions are never checked against other forms.
 */
export async function createTemplate(input: TemplateInput, positionIds: string[] = []): Promise<string> {
  const id = randomUUID();
  const now = new Date();
  // Retried on a deadlock (its link insert can wait behind a Make live's locks) — nothing is kept from a rolled-back try.
  await retryOnDeadlock(() => db.transaction(async tx => {
    await tx.insert(appraisalTemplates).values({
      id, familyId: id, name: input.name, description: input.description, frequency: input.frequency,
      missingPolicy: input.missingPolicy, status: 'DRAFT', version: 1, isLegacy: false, createdAt: now, updatedAt: now,
    });
    await writeContents(tx, id, input);
    await insertFamilyPositions(tx, id, positionIds); // a new family has no links to replace
  }));
  return id;
}

async function insertFamilyPositions(tx: Tx, familyId: string, positionIds: string[]) {
  const wanted = [...new Set(positionIds)];
  if (!wanted.length) return;
  const now = new Date();
  await tx.insert(appraisalAssignments).values(wanted.map(positionId => ({ id: randomUUID(), templateFamilyId: familyId, positionId, teacherId: null, createdAt: now })));
}

/** Replace a family's positions with these. */
async function writeFamilyPositions(tx: Tx, familyId: string, positionIds: string[]) {
  await tx.delete(appraisalAssignments).where(and(eq(appraisalAssignments.templateFamilyId, familyId), isNotNull(appraisalAssignments.positionId)));
  await insertFamilyPositions(tx, familyId, positionIds);
}

type WriteResult = 'ok' | 'not-found' | 'not-draft';

async function lockTemplate(tx: Tx, id: string) {
  const [t] = await tx.select().from(appraisalTemplates).where(eq(appraisalTemplates.id, id)).for('update');
  return t && !t.isLegacy ? t : null;
}

/** Save a draft's whole content. Live and retired versions can't be changed. */
export async function saveDraft(id: string, input: TemplateInput): Promise<WriteResult> {
  return db.transaction(async tx => {
    const t = await lockTemplate(tx, id);
    if (!t) return 'not-found';
    if (t.status !== 'DRAFT') return 'not-draft';
    await tx.update(appraisalTemplates).set({
      name: input.name, description: input.description, frequency: input.frequency,
      missingPolicy: input.missingPolicy, updatedAt: new Date(),
    }).where(eq(appraisalTemplates.id, id));
    await writeContents(tx, id, input);
    return 'ok';
  });
}

/** The draft to edit for this form: its existing draft, or a new one copied from this version. */
export async function startNewVersion(id: string): Promise<string | null> {
  return db.transaction(async tx => {
    const t = await lockTemplate(tx, id);
    if (!t) return null;
    if (t.status === 'DRAFT') return t.id;
    const family = await tx.select().from(appraisalTemplates).where(eq(appraisalTemplates.familyId, t.familyId));
    const existing = family.find(v => v.status === 'DRAFT');
    if (existing) return existing.id;

    const [sections, stages] = await Promise.all([sectionsOf(tx, id), stagesOf(tx, id)]);
    const draftId = randomUUID();
    const now = new Date();
    await tx.insert(appraisalTemplates).values({
      id: draftId, familyId: t.familyId, name: t.name, description: t.description, frequency: t.frequency,
      missingPolicy: t.missingPolicy, status: 'DRAFT', version: Math.max(...family.map(v => v.version)) + 1,
      isLegacy: false, createdAt: now, updatedAt: now,
    });
    await writeContents(tx, draftId, { sections, stages });
    return draftId;
  });
}

/**
 * Put a draft live (if nothing is wrong with it); the form's previous live version retires. Refused while another live
 * form holds one of its positions (BR-AF-4) — checked locked, so two forms can't both go live with the same position.
 */
export async function activateTemplate(id: string): Promise<WriteResult | { problems: string[] }> {
  const familyId = await familyOf(id);
  if (!familyId) return 'not-found';
  return retryOnDeadlock(() => db.transaction(async tx => {
    // Only locked reads until the template is locked — so this checks the latest positions, and the content read after
    // the lock is the latest too (a plain read would fix the transaction's snapshot early). Lock order: this form's
    // links, the positions' links, the live holders, then the template — as everywhere that changes positions.
    const positionIds = await familyPositionIds(tx, familyId, true);
    const taken = await heldByLiveForms(tx, familyId, positionIds, true);
    const t = await lockTemplate(tx, id);
    if (!t) return 'not-found';
    if (t.status !== 'DRAFT') return 'not-draft';
    const [sections, stages, clashes] = await Promise.all([sectionsOf(tx, id), stagesOf(tx, id), clashWords(tx, taken)]);
    const problems = templateProblems({ missingPolicy: t.missingPolicy, sections, stages, positionIds, clashes });
    if (problems.length) return { problems };
    const now = new Date();
    await tx.update(appraisalTemplates).set({ status: 'RETIRED', updatedAt: now })
      .where(and(eq(appraisalTemplates.familyId, t.familyId), eq(appraisalTemplates.status, 'ACTIVE')));
    await tx.update(appraisalTemplates).set({ status: 'ACTIVE', updatedAt: now }).where(eq(appraisalTemplates.id, id));
    return 'ok' as const;
  }));
}

/** Stop using a live form for new appraisals (finished ones keep it). */
export async function retireTemplate(id: string): Promise<WriteResult> {
  return db.transaction(async tx => {
    const t = await lockTemplate(tx, id);
    if (!t) return 'not-found';
    if (t.status !== 'ACTIVE') return 'not-draft';
    await tx.update(appraisalTemplates).set({ status: 'RETIRED', updatedAt: new Date() }).where(eq(appraisalTemplates.id, id));
    return 'ok';
  });
}

/** Throw away a draft. A form that was only ever this draft also loses its positions. */
export async function deleteDraft(id: string): Promise<WriteResult> {
  const familyId = await familyOf(id);
  if (!familyId) return 'not-found';
  return retryOnDeadlock(() => db.transaction(async tx => {
    await familyPositionIds(tx, familyId, true); // the same lock order as Make live: links, then the template
    const t = await lockTemplate(tx, id);
    if (!t) return 'not-found';
    if (t.status !== 'DRAFT') return 'not-draft';
    await writeContents(tx, id, { sections: [], stages: [] });
    await tx.delete(appraisalTemplates).where(eq(appraisalTemplates.id, id));
    const [other] = await tx.select({ id: appraisalTemplates.id }).from(appraisalTemplates).where(eq(appraisalTemplates.familyId, t.familyId));
    if (!other) await tx.delete(appraisalAssignments).where(eq(appraisalAssignments.templateFamilyId, t.familyId));
    return 'ok' as const;
  }));
}

/**
 * Which positions use this form. A draft-only form may list any position (BR-AF-1). A form with a live version (or
 * its next draft — positions are per form) is refused a position another live form holds, with words naming it
 * (BR-AF-2, 5). Only this form's own links change: a retired form keeps its list as a record (ADR 0040).
 */
export async function setFamilyPositions(familyId: string, positionIds: string[]): Promise<'not-found' | 'retired' | { taken: LiveHolder[]; message: string } | 'ok'> {
  return retryOnDeadlock(() => db.transaction(async tx => {
    // Every input read locked, in the one lock order (this form's links, the positions' links, the live holders, then
    // this form's versions) — so a form going live meanwhile can't let a clash through.
    await familyPositionIds(tx, familyId, true);
    const taken = await heldByLiveForms(tx, familyId, positionIds, true);
    const family = await tx.select({ status: appraisalTemplates.status }).from(appraisalTemplates)
      .where(and(eq(appraisalTemplates.familyId, familyId), eq(appraisalTemplates.isLegacy, false))).for('update');
    if (!family.length) return 'not-found' as const;
    // A retired form keeps its list as a record of who it was for (BR-AF-9).
    if (!family.some(t => t.status === 'ACTIVE' || t.status === 'DRAFT')) return 'retired' as const;
    if (family.some(t => t.status === 'ACTIVE') && taken.length) {
      return { taken, message: clashRefusal(clashGroups(taken, await positionsInOrder(tx))[0]) };
    }
    await writeFamilyPositions(tx, familyId, positionIds);
    return 'ok' as const;
  }));
}

/**
 * A new live version of a live form — the same, with some criteria's settings
 * replaced (e.g. a fresh copy of an SOP that was edited) — and the old version
 * retires. Appraisals already created keep the version they were made with; a
 * draft someone is editing is left alone. Null when the form is no longer live.
 */
export async function publishRevision(liveId: string, scaleConfigs: Map<string, Record<string, unknown>>): Promise<string | null> {
  return db.transaction(async tx => {
    const t = await lockTemplate(tx, liveId);
    if (!t || t.status !== 'ACTIVE') return null;
    const family = await tx.select({ version: appraisalTemplates.version }).from(appraisalTemplates).where(eq(appraisalTemplates.familyId, t.familyId));
    const [sections, stages] = await Promise.all([sectionsOf(tx, liveId), stagesOf(tx, liveId)]);
    const revised = sections.map(s => ({ ...s, criteria: s.criteria.map(c => (scaleConfigs.has(c.id) ? { ...c, scaleConfig: scaleConfigs.get(c.id)! } : c)) }));
    const id = randomUUID();
    const now = new Date();
    await tx.insert(appraisalTemplates).values({
      id, familyId: t.familyId, name: t.name, description: t.description, frequency: t.frequency,
      missingPolicy: t.missingPolicy, status: 'ACTIVE', version: Math.max(...family.map(v => v.version)) + 1,
      isLegacy: false, createdAt: now, updatedAt: now,
    });
    await writeContents(tx, id, { sections: revised, stages } as never);
    await tx.update(appraisalTemplates).set({ status: 'RETIRED', updatedAt: now }).where(eq(appraisalTemplates.id, liveId));
    return id;
  });
}
