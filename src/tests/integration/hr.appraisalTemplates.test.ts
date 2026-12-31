import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  appraisalAssignments, appraisalCriteria, appraisalCriterionPoints, appraisalSections, appraisalStagePositions, appraisalStages, appraisalTemplates, positions,
} from '../../db/schema.js';
import {
  activateAppraisalTemplate, createAppraisalTemplate, deleteAppraisalTemplate, getAppraisalTemplate, listAppraisalTemplates,
  newAppraisalTemplateVersion, retireAppraisalTemplate, setAppraisalTemplatePositions, updateAppraisalTemplate,
} from '../../controllers/appraisal-templates.controller.js';
import { getPositions } from '../../controllers/salary.controller.js';
import { resetTables } from './testDb.js';
import { reqWith, res } from './http.js';
import { positionRows } from '../fixtures/permissions.js';

// Settings → Appraisal templates: building an appraisal form (weighted
// sections and criteria, who assesses and signs off by position), putting it
// live, and editing it later as a new version. Real handlers, test DB.

const call = async (handler: (rq: any, rs: any) => Promise<void>, params: Record<string, string> = {}, body: unknown = {}) => {
  const r = res();
  await handler(reqWith({ params, body }), r);
  return r;
};

// The example form: 50% core values, 50% KPI; class teachers' supervisor assesses, "helper" signs off.
const complete = (name = 'Monthly teacher appraisal') => ({
  name, description: 'Core values and KPI', frequency: 'MONTHLY', missingPolicy: 'REQUIRE_ALL',
  sections: [
    { name: 'Core values', weight: 50, criteria: [
      { name: 'Love for children', weight: 60, inputType: 'RATING', scaleConfig: { max: 5, levels: [{ value: 5, label: 'Outstanding' }] } },
      { name: 'Team spirit', weight: 40, inputType: 'YES_NO' },
    ] },
    { name: 'KPI', weight: 50, criteria: [
      { name: 'Lesson plans on time', weight: 70, inputType: 'PERCENT' },
      { name: 'Late days', weight: 30, inputType: 'NUMBER', scaleConfig: { target: 2, higherIsBetter: false } },
    ] },
  ],
  stages: [
    { name: 'Assessed by', kind: 'ASSESS', scope: 'OWN_TEAM', positionIds: ['P-CT'] },
    { name: 'Signed off by', kind: 'SIGN_OFF', scope: 'ANYONE', positionIds: ['P-NONE'] },
    { name: 'Acknowledged', kind: 'ACKNOWLEDGE', scope: 'ANYONE', positionIds: [] },
  ],
});

const newDraft = async (name?: string) => (await call(createAppraisalTemplate, {}, { name: name ?? 'Monthly teacher appraisal' })).body;
/** Who the form is for — needed before it can go live. */
const forPositions = (draft: { familyId: string }, positionIds = ['P-NONE']) =>
  call(setAppraisalTemplatePositions, { familyId: draft.familyId }, { positionIds });
const NO_POSITIONS = 'Pick who it’s for — at least one position.';

// More positions, in the Settings → Positions order (sortOrder, then id): Class Teacher and Helper (0), Senior EI (1),
// Assistant EI and Junior EI (2 — tied, so by id). By id alone Junior would come before Senior: the words follow the list.
const morePositions = [
  { positionId: 'P-SEN', name: 'Senior EI', sortOrder: 1 },
  { positionId: 'P-JUN', name: 'Junior EI', sortOrder: 2 },
  { positionId: 'P-ASST', name: 'Assistant EI', sortOrder: 2 },
].map(p => ({ ...p, createdAt: new Date('2026-01-01T00:00:00Z'), updatedAt: new Date('2026-01-01T00:00:00Z') }));

const resetForms = async () => {
  await resetTables(appraisalAssignments, appraisalStagePositions, appraisalStages, appraisalCriterionPoints, appraisalCriteria, appraisalSections, appraisalTemplates, positions);
  await db.insert(positions).values([...positionRows, ...morePositions]);
};
beforeEach(resetForms);
afterAll(async () => { await pool.end(); });

describe('Appraisal templates — building a form', () => {
  it('starts a new form as a draft with the usual assess → sign off → acknowledge chain', async () => {
    const r = await call(createAppraisalTemplate, {}, { name: 'Monthly teacher appraisal' });
    expect(r.statusCode).toBe(201);
    expect(r.body).toMatchObject({ status: 'DRAFT', version: 1, frequency: 'MONTHLY', sections: [] });
    expect(r.body.stages.map((s: any) => [s.kind, s.scope])).toEqual([['ASSESS', 'OWN_TEAM'], ['SIGN_OFF', 'ANYONE'], ['ACKNOWLEDGE', 'ANYONE']]);
    expect(r.body.problems).toContain('Add at least one section.');
  });

  it('saves a draft with every kind of input, and lists what still stops it going live', async () => {
    const draft = await newDraft();
    const body = complete();
    body.sections[1].weight = 40;
    const r = await call(updateAppraisalTemplate, { id: draft.id }, body);
    expect(r.statusCode).toBe(200);
    expect(r.body.sections[0].criteria.map((c: any) => [c.name, c.inputType, c.scaleConfig])).toEqual([
      ['Love for children', 'RATING', { max: 5, levels: [{ value: 5, label: 'Outstanding' }] }],
      ['Team spirit', 'YES_NO', null],
    ]);
    expect(r.body.stages[0].positionIds).toEqual(['P-CT']);
    expect(r.body.problems).toEqual([NO_POSITIONS, 'Section weights add up to 90% — they need to make 100%.']);
  });

  it('groups what stops it going live by the editor step it belongs to', async () => {
    const r = await call(createAppraisalTemplate, {}, { name: 'Monthly teacher appraisal' });
    expect(r.body.problemsByArea.scoring).toEqual(['Add at least one section.']);
    // The new chain's steps have no positions yet — that belongs to "who appraises".
    expect(r.body.problemsByArea.approval.length).toBeGreaterThan(0);
    expect(r.body.problemsByArea.approval.every((p: string) => /position/.test(p))).toBe(true);
    // Who it's for belongs to "basics".
    expect(r.body.problemsByArea.basics).toEqual([NO_POSITIONS]);
    expect([...r.body.problemsByArea.basics, ...r.body.problemsByArea.scoring, ...r.body.problemsByArea.approval].sort()).toEqual([...r.body.problems].sort());
  });

  it('lets a criterion be judged on its own points while others are scored directly, and keeps them in new versions', async () => {
    const v1 = await newDraft();
    const body = complete();
    (body.sections[0].criteria[0] as any).points = [{ name: 'Speaks calmly' }, { name: 'Comforts upset children' }];
    const saved = (await call(updateAppraisalTemplate, { id: v1.id }, body)).body;
    expect(saved.sections[0].criteria.map((c: any) => [c.name, c.points.map((p: any) => p.name)])).toEqual([
      ['Love for children', ['Speaks calmly', 'Comforts upset children']],
      ['Team spirit', []],
    ]);
    await call(activateAppraisalTemplate, { id: v1.id });
    const v2 = (await call(newAppraisalTemplateVersion, { id: v1.id })).body;
    expect(v2.sections[0].criteria[0].points.map((p: any) => p.name)).toEqual(['Speaks calmly', 'Comforts upset children']);
    // A point without a name is refused.
    (body.sections[0].criteria[0] as any).points = [{ name: ' ' }];
    expect((await call(updateAppraisalTemplate, { id: v2.id }, body)).statusCode).toBe(400);
  });

  it('scores each point its own way — a rating for one, yes or no for another', async () => {
    const draft = await newDraft();
    const body = complete();
    (body.sections[0].criteria[0] as any).points = [
      { name: 'Cares about the student', inputType: 'RATING', scaleConfig: { max: 4 } },
      { name: "Doesn't scold the student", inputType: 'YES_NO' },
      { name: 'Times raised voice', inputType: 'NUMBER', scaleConfig: { target: 1, higherIsBetter: false } },
      { name: 'Old-style point' },
    ];
    const r = await call(updateAppraisalTemplate, { id: draft.id }, body);
    expect(r.statusCode).toBe(200);
    expect(r.body.sections[0].criteria[0].points.map((p: any) => [p.name, p.inputType, p.scaleConfig])).toEqual([
      ['Cares about the student', 'RATING', { max: 4, levels: [] }],
      ["Doesn't scold the student", 'YES_NO', null],
      ['Times raised voice', 'NUMBER', { target: 1, higherIsBetter: false }],
      // A point with no scoring of its own is scored the criterion's way.
      ['Old-style point', 'RATING', { max: 5, levels: [{ value: 5, label: 'Outstanding' }] }],
    ]);
    // A number point needs its own target.
    (body.sections[0].criteria[0] as any).points = [{ name: 'Times raised voice', inputType: 'NUMBER' }];
    expect((await call(updateAppraisalTemplate, { id: draft.id }, body)).statusCode).toBe(400);
  });

  it('still saves an old "on several points" criterion, but says it must be changed before going live', async () => {
    const draft = await newDraft();
    const body = complete();
    body.sections[0].criteria[0] = { name: 'Love for children', weight: 60, inputType: 'POINTS', points: [] } as any;
    const r = await call(updateAppraisalTemplate, { id: draft.id }, body);
    expect(r.statusCode).toBe(200);
    expect(r.body.sections[0].criteria[0]).toMatchObject({ inputType: 'POINTS', scaleConfig: null, points: [] });
    expect(r.body.problemsByArea.scoring).toContain('"Love for children" is scored on several points, which is no longer offered — pick how it\'s scored.');
  });

  it('scores a criterion from a copy of a scoring form, and refuses one with nothing to score', async () => {
    const draft = await newDraft();
    const body = complete();
    const snapshot = {
      scoringFormId: 'sf-1', name: 'Classroom care',
      sections: [{ name: 'Care', weight: 100, criteria: [{ name: 'Patience', weight: 100, inputType: 'RATING', scaleConfig: { max: 5 } }] }],
    };
    body.sections[0].criteria[0] = { name: 'Love for children', weight: 60, inputType: 'FORM', scaleConfig: snapshot } as any;
    const r = await call(updateAppraisalTemplate, { id: draft.id }, body);
    expect(r.statusCode).toBe(200);
    expect(r.body.sections[0].criteria[0].inputType).toBe('FORM');
    expect(r.body.sections[0].criteria[0].scaleConfig).toMatchObject({ scoringFormId: 'sf-1', name: 'Classroom care' });
    expect(r.body.sections[0].criteria[0].scaleConfig.sections[0].criteria[0].name).toBe('Patience');
    (body.sections[0].criteria[0] as any).scaleConfig = { ...snapshot, sections: [] };
    expect((await call(updateAppraisalTemplate, { id: draft.id }, body)).statusCode).toBe(400);
  });

  it('can be set to "when needed" — no schedule', async () => {
    const draft = await newDraft();
    const r = await call(updateAppraisalTemplate, { id: draft.id }, { ...complete(), frequency: 'MANUAL' });
    expect(r.statusCode).toBe(200);
    expect(r.body.frequency).toBe('MANUAL');
  });

  it('refuses weights that add up to more than 100%', async () => {
    const draft = await newDraft();
    const criteriaOver = complete();
    criteriaOver.sections[0].criteria[0].weight = 80; // 80 + 40 = 120
    const r = await call(updateAppraisalTemplate, { id: draft.id }, criteriaOver);
    expect(r.statusCode).toBe(400);
    expect(r.body.message).toBe('Criteria in "Core values" add up to more than 100%.');
    const sectionsOver = complete();
    sectionsOver.sections[0].weight = 60;
    expect((await call(updateAppraisalTemplate, { id: draft.id }, sectionsOver)).body.message).toBe('Section weights add up to more than 100%.');
  });

  it('refuses a number criterion without a target, and positions that do not exist', async () => {
    const draft = await newDraft();
    const noTarget = complete();
    noTarget.sections[1].criteria[1].scaleConfig = undefined as any;
    expect((await call(updateAppraisalTemplate, { id: draft.id }, noTarget)).statusCode).toBe(400);
    const ghost = complete();
    ghost.stages[0].positionIds = ['P-GHOST'];
    expect((await call(updateAppraisalTemplate, { id: draft.id }, ghost)).statusCode).toBe(400);
  });
});

describe('Appraisal templates — going live and versions', () => {
  it('puts a complete draft live, and refuses one that still has problems', async () => {
    const draft = await newDraft();
    const refused = await call(activateAppraisalTemplate, { id: draft.id });
    expect(refused.statusCode).toBe(400);
    expect(refused.body.problems).toContain('Add at least one section.');

    await call(updateAppraisalTemplate, { id: draft.id }, complete());
    await forPositions(draft);
    const live = await call(activateAppraisalTemplate, { id: draft.id });
    expect(live.statusCode).toBe(200);
    expect(live.body.status).toBe('ACTIVE');
  });

  it('will not put a form live until it is for at least one position', async () => {
    const draft = await newDraft();
    await call(updateAppraisalTemplate, { id: draft.id }, complete());
    const refused = await call(activateAppraisalTemplate, { id: draft.id });
    expect(refused.statusCode).toBe(400);
    expect(refused.body.problems).toEqual([NO_POSITIONS]);
    await forPositions(draft, ['P-CT']);
    expect((await call(activateAppraisalTemplate, { id: draft.id })).statusCode).toBe(200);
  });

  it('never changes a live form — editing opens a new version, and putting it live retires the old one', async () => {
    const v1 = await newDraft();
    await call(updateAppraisalTemplate, { id: v1.id }, complete());
    await forPositions(v1);
    await call(activateAppraisalTemplate, { id: v1.id });
    expect((await call(updateAppraisalTemplate, { id: v1.id }, complete('Changed'))).statusCode).toBe(409);

    const v2 = (await call(newAppraisalTemplateVersion, { id: v1.id })).body;
    expect(v2).toMatchObject({ status: 'DRAFT', version: 2, familyId: v1.id, activeId: v1.id });
    expect(v2.sections.map((s: any) => s.name)).toEqual(['Core values', 'KPI']);
    // Asking again opens the same draft rather than a third version.
    expect((await call(newAppraisalTemplateVersion, { id: v1.id })).body.id).toBe(v2.id);

    await call(updateAppraisalTemplate, { id: v2.id }, complete('Monthly appraisal 2027'));
    await call(activateAppraisalTemplate, { id: v2.id });
    expect((await call(getAppraisalTemplate, { id: v1.id })).body).toMatchObject({ status: 'RETIRED', name: 'Monthly teacher appraisal' });
    const list = (await call(listAppraisalTemplates)).body;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: v2.id, status: 'ACTIVE', version: 2, sectionCount: 2, criterionCount: 4 });
  });

  it('retires only live forms, and deletes only drafts', async () => {
    const draft = await newDraft();
    expect((await call(retireAppraisalTemplate, { id: draft.id })).statusCode).toBe(409);
    await call(updateAppraisalTemplate, { id: draft.id }, complete());
    await forPositions(draft);
    await call(activateAppraisalTemplate, { id: draft.id });
    expect((await call(deleteAppraisalTemplate, { id: draft.id })).statusCode).toBe(409);
    expect((await call(retireAppraisalTemplate, { id: draft.id })).body.status).toBe('RETIRED');

    const other = await newDraft('Trial form');
    expect((await call(deleteAppraisalTemplate, { id: other.id })).statusCode).toBe(204);
    expect((await call(getAppraisalTemplate, { id: other.id })).statusCode).toBe(404);
  });
});

// ── Who each form is for: only a LIVE form holds a position (appraisal-forms.md BR-AF-1 to 11, AC-AF-1 to 8; ADR 0040) ──

type Form = { id: string; familyId: string };
const setPositions = (form: Form, positionIds: string[]) => call(setAppraisalTemplatePositions, { familyId: form.familyId }, { positionIds });
const makeLive = (form: Form) => call(activateAppraisalTemplate, { id: form.id });
/** A complete draft for these positions — nothing stops it going live but a clash. */
const readyDraft = async (name: string, positionIds: string[]): Promise<Form> => {
  const d = await newDraft(name);
  expect((await call(updateAppraisalTemplate, { id: d.id }, complete(name))).statusCode).toBe(200);
  expect((await setPositions(d, positionIds)).statusCode).toBe(200);
  return d;
};
/** A form made live for these positions. */
const liveForm = async (name: string, positionIds: string[]): Promise<Form> => {
  const d = await readyDraft(name, positionIds);
  expect((await makeLive(d)).statusCode).toBe(200);
  return d;
};
/** A family's positions as stored, sorted. */
const storedPositions = async (form: Form) =>
  (await db.select({ id: appraisalAssignments.positionId }).from(appraisalAssignments).where(eq(appraisalAssignments.templateFamilyId, form.familyId)))
    .map(r => r.id).sort();
const statusOf = async (form: Form) => (await call(getAppraisalTemplate, { id: form.id })).body.status;
/** How many rows each table of a form holds. */
const rowCounts = async () => {
  const [rows] = await pool.query(`SELECT (SELECT COUNT(*) FROM AppraisalTemplate) AS templates, (SELECT COUNT(*) FROM AppraisalAssignment) AS links,
    (SELECT COUNT(*) FROM AppraisalSection) AS sections, (SELECT COUNT(*) FROM AppraisalCriterion) AS criteria,
    (SELECT COUNT(*) FROM AppraisalStage) AS stages, (SELECT COUNT(*) FROM AppraisalStagePosition) AS stagePositions`);
  return Object.fromEntries(Object.entries((rows as Record<string, unknown>[])[0]).map(([k, v]) => [k, Number(v)]));
};

describe('Appraisal forms — who each form is for: drafts hold nothing', () => {
  it('gives each position only one live form at a time, while drafts may share it', async () => {
    const a = await newDraft('Teachers');
    const b = await newDraft('Helpers');
    // Two drafts, neither ever live, both tick Class Teacher — both save (AC-AF-2).
    expect((await setPositions(a, ['P-CT'])).statusCode).toBe(200);
    expect((await setPositions(b, ['P-CT', 'P-NONE'])).statusCode).toBe(200);
    expect(await storedPositions(a)).toEqual(['P-CT']);
    expect(await storedPositions(b)).toEqual(['P-CT', 'P-NONE']);

    // The first to go live takes it; the other can't go live while it's there (AC-AF-4).
    await call(updateAppraisalTemplate, { id: a.id }, complete('Teachers'));
    await call(updateAppraisalTemplate, { id: b.id }, complete('Helpers'));
    expect((await makeLive(a)).statusCode).toBe(200);
    const refused = await makeLive(b);
    expect(refused.statusCode).toBe(400);
    expect(refused.body.message).toBe('Fix these first');
    expect(refused.body.problems).toEqual(['Class Teacher is on the live form “Teachers” — untick it, or take it off that form first.']);
    expect(await statusOf(b)).toBe('DRAFT');
  });

  it('lets a draft take a position a live form holds, saves it, and says so on its Basics step', async () => {
    await liveForm('Junior Teacher Appraisal', ['P-JUN']);
    const d = await newDraft('Junior EI 2027');
    // Save draft: the content, then who it's for — neither is refused (AC-AF-1).
    expect((await call(updateAppraisalTemplate, { id: d.id }, complete('Junior EI 2027'))).statusCode).toBe(200);
    expect((await setPositions(d, ['P-JUN'])).statusCode).toBe(200);
    const opened = (await call(getAppraisalTemplate, { id: d.id })).body;
    const clash = 'Junior EI is on the live form “Junior Teacher Appraisal” — untick it, or take it off that form first.';
    expect(opened.positionIds).toEqual(['P-JUN']);
    expect(opened.problemsByArea.basics).toEqual([clash]);
    expect(opened.problems).toEqual([clash]);
    // The list carries the draft's positions, so it can show the clash too.
    const row = (await call(listAppraisalTemplates)).body.find((f: any) => f.id === d.id);
    expect(row).toMatchObject({ status: 'DRAFT', positionIds: ['P-JUN'] });
  });

  it('refuses Make live while a live form holds its positions, in the same words, and goes live once the clash is gone', async () => {
    const live = await liveForm('Junior Teacher Appraisal', ['P-SEN', 'P-JUN']);
    const d = await readyDraft('Teacher Appraisal 2027', ['P-JUN', 'P-CT', 'P-SEN']);
    // Several positions on one form: one line, named in the position list's order (Senior before Junior) (AC-AF-3).
    const refused = await makeLive(d);
    expect(refused.statusCode).toBe(400);
    expect(refused.body.problems).toEqual(['Senior EI and Junior EI are on the live form “Junior Teacher Appraisal” — untick them, or take them off that form first.']);
    expect((await call(getAppraisalTemplate, { id: d.id })).body.problemsByArea.basics).toEqual(refused.body.problems);
    expect(await statusOf(d)).toBe('DRAFT');

    // Taken off the live form: that one no longer clashes.
    expect((await setPositions(live, ['P-SEN'])).statusCode).toBe(200);
    expect((await makeLive(d)).body.problems).toEqual(['Senior EI is on the live form “Junior Teacher Appraisal” — untick it, or take it off that form first.']);
    // Unticked on the draft: nothing is left, and it goes live.
    expect((await setPositions(d, ['P-JUN', 'P-CT'])).statusCode).toBe(200);
    const made = await makeLive(d);
    expect(made.statusCode).toBe(200);
    expect(made.body.status).toBe('ACTIVE');
  });

  it('names each live form holding its positions on its own line, in the position list’s order', async () => {
    await liveForm('EI Appraisal', ['P-JUN', 'P-ASST']);
    await liveForm('Class Teacher Appraisal', ['P-CT']);
    const d = await readyDraft('Everyone', ['P-JUN', 'P-ASST', 'P-CT', 'P-NONE']);
    // Class Teacher comes first in the list, so its form's line does; Assistant EI ties with Junior EI and comes first by id.
    const refused = await makeLive(d);
    expect(refused.statusCode).toBe(400);
    expect(refused.body.problems).toEqual([
      'Class Teacher is on the live form “Class Teacher Appraisal” — untick it, or take it off that form first.',
      'Assistant EI and Junior EI are on the live form “EI Appraisal” — untick them, or take them off that form first.',
    ]);
  });

  it('keeps a retired form’s positions as its record when a new form takes them', async () => {
    const old = await liveForm('Old form', ['P-CT']);
    expect((await call(retireAppraisalTemplate, { id: old.id })).statusCode).toBe(200);
    // A retired form holds nothing: a new draft takes Class Teacher, and goes live with it (AC-AF-7).
    const fresh = await readyDraft('New form', ['P-CT']);
    expect((await makeLive(fresh)).statusCode).toBe(200);
    // …and the retired form still says who it was for.
    expect((await call(getAppraisalTemplate, { id: old.id })).body).toMatchObject({ status: 'RETIRED', positionIds: ['P-CT'] });
    const row = (await call(listAppraisalTemplates)).body.find((f: any) => f.id === old.id);
    expect(row).toMatchObject({ status: 'RETIRED', positionIds: ['P-CT'] });
  });
});

describe('Appraisal forms — who each form is for: a live form holds its positions', () => {
  it('refuses a live form a position another live form holds, naming it, but not one only a draft has', async () => {
    const holder = await liveForm('Junior Teacher Appraisal', ['P-SEN', 'P-JUN']);
    const other = await liveForm('Class Teacher Appraisal', ['P-CT']);
    await readyDraft('A draft', ['P-NONE']);

    // One position live elsewhere: 409, in the singular, and nothing changes (AC-AF-5).
    const one = await setPositions(other, ['P-CT', 'P-JUN']);
    expect(one.statusCode).toBe(409);
    expect(one.body.message).toBe('Junior EI is already on the live form “Junior Teacher Appraisal”. Take it off there first.');
    expect(one.body.taken).toEqual([{ positionId: 'P-JUN', templateName: 'Junior Teacher Appraisal' }]);
    // Two: one sentence, in the position list's order.
    const two = await setPositions(other, ['P-JUN', 'P-CT', 'P-SEN']);
    expect(two.statusCode).toBe(409);
    expect(two.body.message).toBe('Senior EI and Junior EI are already on the live form “Junior Teacher Appraisal”. Take them off there first.');
    expect(await storedPositions(other)).toEqual(['P-CT']);

    // A position only a draft has is free for a live form.
    expect((await setPositions(other, ['P-CT', 'P-NONE'])).statusCode).toBe(200);
    // Unticked on the holder (a live form may be left with none of them), the other can take it.
    expect((await setPositions(holder, ['P-SEN'])).statusCode).toBe(200);
    expect((await setPositions(other, ['P-CT', 'P-NONE', 'P-JUN'])).statusCode).toBe(200);
    expect(await storedPositions(other)).toEqual(['P-CT', 'P-JUN', 'P-NONE']);
    expect(await storedPositions(holder)).toEqual(['P-SEN']);
  });

  it('holds the next version’s draft of a live form to the live rules — it can’t take a position another live form holds', async () => {
    const a = await liveForm('Teachers', ['P-CT']);
    await liveForm('Junior Teacher Appraisal', ['P-JUN']);
    const v2 = (await call(newAppraisalTemplateVersion, { id: a.id })).body;
    expect(v2).toMatchObject({ status: 'DRAFT', version: 2, familyId: a.familyId });
    const refused = await setPositions(v2, ['P-CT', 'P-JUN']);
    expect(refused.statusCode).toBe(409);
    expect(refused.body.message).toBe('Junior EI is already on the live form “Junior Teacher Appraisal”. Take it off there first.');
    expect(await storedPositions(a)).toEqual(['P-CT']);
  });

  it('frees a live form’s positions the moment it retires, and the retired form keeps its list', async () => {
    const a = await liveForm('Junior Teacher Appraisal', ['P-JUN', 'P-SEN']);
    const b = await readyDraft('Junior EI 2027', ['P-JUN']);
    const live = await liveForm('Class Teacher Appraisal', ['P-CT']);
    expect((await makeLive(b)).statusCode).toBe(400);
    expect((await setPositions(live, ['P-CT', 'P-SEN'])).statusCode).toBe(409);

    expect((await call(retireAppraisalTemplate, { id: a.id })).statusCode).toBe(200);
    // Retired: the draft goes live with Junior EI, and a live form takes Senior EI (AC-AF-7).
    expect((await makeLive(b)).statusCode).toBe(200);
    expect((await setPositions(live, ['P-CT', 'P-SEN'])).statusCode).toBe(200);
    expect(await storedPositions(a)).toEqual(['P-JUN', 'P-SEN']);
    expect(await storedPositions(b)).toEqual(['P-JUN']);
  });

  it('refuses changing a retired form’s positions, and checks them again when it comes back as a new version', async () => {
    const r = await liveForm('Supervisor Appraisal', ['P-CT']);
    await call(retireAppraisalTemplate, { id: r.id });
    const refused = await setPositions(r, ['P-NONE']);
    expect(refused.statusCode).toBe(409);
    expect(refused.body.message).toBe('A retired form keeps who it was for — edit it as a new version to change that.');
    expect(await storedPositions(r)).toEqual(['P-CT']);

    // Another form goes live with Class Teacher; the retired form brought back starts with its kept list, and the clash shows (BR-AF-9).
    await liveForm('Class Teacher Appraisal', ['P-CT']);
    const back = (await call(newAppraisalTemplateVersion, { id: r.id })).body;
    expect(back).toMatchObject({ status: 'DRAFT', positionIds: ['P-CT'] });
    expect(back.problemsByArea.basics).toEqual(['Class Teacher is on the live form “Class Teacher Appraisal” — untick it, or take it off that form first.']);
    expect((await makeLive(back)).statusCode).toBe(400);
    // Its positions can be changed again, as a draft's.
    expect((await setPositions(back, ['P-NONE'])).statusCode).toBe(200);
    expect((await makeLive(back)).statusCode).toBe(200);
  });

  it('removes a never-live draft’s positions with it, but deleting a next-version draft leaves the live form’s', async () => {
    const d = await readyDraft('Trial', ['P-CT']);
    expect((await call(deleteAppraisalTemplate, { id: d.id })).statusCode).toBe(204);
    expect(await storedPositions(d)).toEqual([]);

    const live = await liveForm('Junior Teacher Appraisal', ['P-JUN']);
    const v2 = (await call(newAppraisalTemplateVersion, { id: live.id })).body;
    expect((await call(deleteAppraisalTemplate, { id: v2.id })).statusCode).toBe(204);
    expect(await storedPositions(live)).toEqual(['P-JUN']);
  });
});

describe('Appraisal forms — two people at the same moment', () => {
  it('lets only one of two drafts sharing a position go live when both are made live at once', async () => {
    for (let round = 0; round < 3; round++) {
      await resetForms();
      const one = await readyDraft('Form one', ['P-JUN']);
      const two = await readyDraft('Form two', ['P-JUN', 'P-CT']);
      const results = await Promise.all([makeLive(one), makeLive(two)]);
      expect(results.map(r => r.statusCode).sort()).toEqual([200, 400]);
      const winner = results[0].statusCode === 200 ? 'Form one' : 'Form two';
      const loser = results.find(r => r.statusCode === 400)!;
      expect(loser.body.problems).toEqual([`Junior EI is on the live form “${winner}” — untick it, or take it off that form first.`]);
      const live = await db.select({ name: appraisalTemplates.name }).from(appraisalTemplates).where(eq(appraisalTemplates.status, 'ACTIVE'));
      expect(live).toEqual([{ name: winner }]);
    }
  }, 60_000);

  it('lets only one of two live forms take a new position when both try at once — the other is refused, never an error', async () => {
    for (let round = 0; round < 3; round++) {
      await resetForms();
      const a = await liveForm('Form A', ['P-CT']);
      const b = await liveForm('Form B', ['P-NONE']);
      const [ra, rb] = await Promise.all([setPositions(a, ['P-CT', 'P-ASST']), setPositions(b, ['P-NONE', 'P-ASST'])]);
      expect([ra.statusCode, rb.statusCode].sort()).toEqual([200, 409]);
      const winner = ra.statusCode === 200 ? 'Form A' : 'Form B';
      expect((ra.statusCode === 409 ? ra : rb).body.message).toBe(`Assistant EI is already on the live form “${winner}”. Take it off there first.`);
      const links = await db.select().from(appraisalAssignments).where(eq(appraisalAssignments.positionId, 'P-ASST'));
      expect(links).toHaveLength(1);
    }
  }, 60_000);
});

describe('Appraisal forms — a new form is saved whole, or not at all', () => {
  it('creates a new form with its content and who it’s for in one call', async () => {
    await liveForm('Junior Teacher Appraisal', ['P-JUN']);
    const r = await call(createAppraisalTemplate, {}, { ...complete('Junior Teacher Appraisal (copy)'), positionIds: ['P-JUN', 'P-CT', 'P-CT'] });
    expect(r.statusCode).toBe(201);
    expect(r.body).toMatchObject({ status: 'DRAFT', version: 1, name: 'Junior Teacher Appraisal (copy)', description: 'Core values and KPI' });
    expect(r.body.sections.map((s: any) => [s.name, s.criteria.length])).toEqual([['Core values', 2], ['KPI', 2]]);
    expect(r.body.stages.map((s: any) => [s.name, s.positionIds])).toEqual([['Assessed by', ['P-CT']], ['Signed off by', ['P-NONE']], ['Acknowledged', []]]);
    // Each position once; a position live elsewhere is kept on a new form (it isn't live) and shows as its clash.
    expect([...r.body.positionIds].sort()).toEqual(['P-CT', 'P-JUN']);
    expect(r.body.problems).toEqual(['Junior EI is on the live form “Junior Teacher Appraisal” — untick it, or take it off that form first.']);
  });

  it('still starts a new form from a name alone, with the usual chain and no positions', async () => {
    const r = await call(createAppraisalTemplate, {}, { name: 'Monthly teacher appraisal', description: 'For EIs' });
    expect(r.statusCode).toBe(201);
    expect(r.body).toMatchObject({ status: 'DRAFT', description: 'For EIs', sections: [], positionIds: [] });
    expect(r.body.stages.map((s: any) => s.name)).toEqual(['Assessed by', 'Signed off by', 'Acknowledged by the staff member']);
    expect(r.body.problemsByArea.basics).toEqual([NO_POSITIONS]);
  });

  it('creates nothing when a new form’s positions or steps are refused', async () => {
    await liveForm('Existing', ['P-CT']);
    const before = await rowCounts();
    const ghostFor = await call(createAppraisalTemplate, {}, { ...complete('Copy'), positionIds: ['P-CT', 'P-GHOST'] });
    expect(ghostFor.statusCode).toBe(400);
    expect(ghostFor.body.message).toBe('A position no longer exists — pick again.');
    const ghostStep = complete('Copy');
    ghostStep.stages[1].positionIds = ['P-GHOST'];
    expect((await call(createAppraisalTemplate, {}, { ...ghostStep, positionIds: ['P-CT'] })).body.message).toBe('A position no longer exists — pick again.');
    const namelessStep = complete('Copy');
    namelessStep.stages[0].name = ' ';
    const r = await call(createAppraisalTemplate, {}, { ...namelessStep, positionIds: ['P-CT'] });
    expect(r.statusCode).toBe(400);
    expect(r.body.message).toBe('Every step needs a name');
    expect(await rowCounts()).toEqual(before);
  });

  it('leaves no part of a new form behind when its save fails half-way', async () => {
    const before = await rowCounts();
    // Make the database refuse the last write (who it's for) — after the form, its sections and steps were written.
    await pool.query("ALTER TABLE AppraisalAssignment ADD CONSTRAINT test_refuse_junior CHECK (positionId <> 'P-JUN')");
    try {
      await expect(call(createAppraisalTemplate, {}, { ...complete('Half-made'), positionIds: ['P-CT', 'P-JUN'] })).rejects.toThrow();
    } finally {
      await pool.query('ALTER TABLE AppraisalAssignment DROP CHECK test_refuse_junior');
    }
    expect(await rowCounts()).toEqual(before);
  });

  it('lists positions in the Settings → Positions order, ties by id — the order the clash words name them in', async () => {
    const r = res();
    // The list is the signed-in caller's (it carries pay only for whoever may read it): here the admin who builds the form.
    await getPositions(reqWith({ user: { id: 'u-admin', email: 'admin@kindertech.test', role: 'ADMIN' } }), r);
    expect(r.body.map((p: any) => p.positionId)).toEqual(['P-CT', 'P-NONE', 'P-SEN', 'P-ASST', 'P-JUN']);
  });
});
