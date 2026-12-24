import bcrypt from 'bcryptjs';
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';
import { and, eq, inArray } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  appraisalAssignments, appraisalCriteria, appraisalCriterionPoints, appraisalLogs, appraisalSchedules, appraisalScores, appraisalSections,
  appraisalStagePositions, appraisalStages, appraisalTemplates, appraisals, authRoleModules, authRoleViews, authRoles, positions,
  sensitiveAccessLogs, systemSettings, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { SEE_ALL_STAFF_VIEW } from '../../services/performanceScope.service.js';
import {
  activateTemplate, createTemplate, retireTemplate, saveDraft, setFamilyPositions, startNewVersion, type SectionInput,
} from '../../services/appraisalTemplates.service.js';
import { currentMalaysiaMonth } from '../../services/appraisal.service.js';
import { createRun } from '../../services/appraisalRuns.service.js';
import { resetAccessDedupe } from '../../services/accessLog.service.js';
import { TALENT_MATRIX_SETTING } from '../../services/talentMatrix.logic.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';

// Analysis → Talent matrix (appraisal-analysis.md Part B, ADR 0028, 0029), over real HTTP with real forms
// and completed appraisals in the test database: which forms can be ticked, who is placed in which box (one place per
// person per ticked form), for which period (Latest, 12-month average or one month), who is counted as not placed and
// why, who may see it, and who may read or change Settings → Talent matrix.
//
// Hana — whole-school HR (HR + "See every staff member"), appraised herself. Sam — HR module only, leads a team:
// Tina, Nora, Nia, Lee (left), Ina (inactive) report to him; Ben and Prog report to Tina. Everyone else reports to nobody.
// Ada — an Admin. Tina — no modules at all. Everyone joined in 2020 except Newt, who joined three months ago.
//
// Forms: A (Monthly EI, two versions, live), N (Nursery, live, nobody on it), B (Assistant, retired, used), R (retired,
// never used), C (Kitchen, Performance only), D (a draft), and the legacy one. Schedules: Nora, Nia and Newt on Form A;
// Rita and Zed on Form B.

// Each test builds forms and completed appraisals over HTTP; 5 s ran out with the batch’s other test files running.
vi.setConfig({ testTimeout: 30_000 });

const PASSWORD = 'Matrix-Pass-42';
const NOW = new Date();
const JOINED_2020 = new Date(Date.UTC(2020, 0, 15, 4));
const HANA = { id: 'u-tm-hana', email: 'hana.tm@kindertech.test', name: 'Hana HR' };
const SAM = { id: 'u-tm-sam', email: 'sam.tm@kindertech.test', name: 'Sam Lead' };
const ADA = { id: 'u-tm-ada', email: 'ada.tm@kindertech.test', name: 'Ada Admin' };
const TINA = { id: 'u-tm-tina', email: 'tina.tm@kindertech.test', name: 'Tina Teacher' };
const BOXES = ['Wild dog', 'Top middle', '明星', 'Middle low', 'Bull', 'Middle high', 'Dog', 'Bottom middle', 'Rabbit'];

const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const staff = (id: string, name: string, positionId: string, reportsToTeacherId: string | null = null, extra: Partial<typeof teachers.$inferInsert> = {}) =>
  ({ id, name, color: '#7c3aed', positionId, reportsToTeacherId, isActive: true, createdAt: JOINED_2020, updatedAt: NOW, ...extra });
const criterion = (name: string) => ({ name, description: null, weight: 100, inputType: 'PERCENT' as const, scaleConfig: null, points: [] });
const section = (name: string, weight: number, criterionName: string): SectionInput => ({ name, weight, criteria: [criterion(criterionName)] });
const form = (name: string, positionId: string, sections: SectionInput[]) => ({
  name, description: null, frequency: 'MONTHLY' as const, missingPolicy: 'REQUIRE_ALL' as const, sections,
  stages: [{ name: 'Assessed by', kind: 'ASSESS' as const, scope: 'ANYONE' as const, positionIds: [positionId] }],
});

let server: LiveServer;
let hana: Caller, sam: Caller, ada: Caller, tina: Caller;
/**
 * Form A (Monthly EI): version 1 (now retired) and version 2 (live). Form B (Assistant): retired, with completed appraisals.
 * Form C (Kitchen): never tagged on both axes. Form D: a draft. Form N (Nursery): live, nobody on it. Form R: retired, never used.
 */
let formA = '', formA2 = '', formB = '', formC = '', formD = '', formN = '', formR = '', formO = '';
const LEGACY = 'tpl-tm-legacy';

/** criterion name → id, on one form version. */
async function criteriaOf(templateId: string): Promise<Map<string, string>> {
  const rows = await db.select({ id: appraisalCriteria.id, name: appraisalCriteria.name })
    .from(appraisalCriteria).innerJoin(appraisalSections, eq(appraisalCriteria.sectionId, appraisalSections.id))
    .where(eq(appraisalSections.templateId, templateId));
  return new Map(rows.map(r => [r.name, r.id]));
}

/** An appraisal `monthsAgo` before this month (Malaysia time; negative = a future month), with the named criteria scored 0–100. */
async function appraised(id: string, teacherId: string, templateId: string, monthsAgo: number, scores: Record<string, number>, status: 'COMPLETED' | 'IN_PROGRESS' = 'COMPLETED') {
  const now = currentMalaysiaMonth();
  const n = now.year * 12 + now.month - monthsAgo;
  await db.insert(appraisals).values({ id, teacherId, templateId, periodYear: Math.floor(n / 12), periodMonth: n % 12, status, createdAt: NOW, updatedAt: NOW });
  const ids = templateId === LEGACY ? new Map<string, string>() : await criteriaOf(templateId);
  const entries = Object.entries(scores).map(([name, rawValue], i) => ({ id: `${id}-${i}`, appraisalId: id, criterionId: ids.get(name) ?? name, rawValue }));
  if (entries.length) await db.insert(appraisalScores).values(entries);
}
const monthsAgo = (m: number) => { const now = currentMalaysiaMonth(); const n = now.year * 12 + now.month - m; return { year: Math.floor(n / 12), month: n % 12 }; };
/** A month as the page address writes it ('2026-11'), worked out here independently of the app. */
const ym = (m: number) => { const { year, month } = monthsAgo(m); return `${year}-${String(month + 1).padStart(2, '0')}`; };
const schedule = (id: string, teacherId: string, templateFamilyId: string) =>
  ({ id, teacherId, templateFamilyId, repeatEvery: 'MONTHLY' as const, dayOfMonth: 1, startsOn: '2020-01-01', createdAt: NOW, updatedAt: NOW });

/** A complete setting: Forms A, N, B (retired, used), R (retired, unused) and the draft D tagged on both axes; Form C on Performance only. */
const goodSetting = () => ({
  performance: { low: 60, high: 80 },
  values: { low: 60, high: 80 },
  boxes: [...BOXES],
  sections: {
    [formA]: { KPI: 'PERFORMANCE', 'Core Values': 'VALUES', Teamwork: 'VALUES', 'Old habits': 'NOT_COUNTED' },
    [formB]: { Results: 'PERFORMANCE', 'Core Values': 'VALUES' },
    [formC]: { Hygiene: 'PERFORMANCE' },
    [formD]: { Safety: 'PERFORMANCE', Attitude: 'VALUES' },
    [formN]: { KPI: 'PERFORMANCE', 'Core Values': 'VALUES' },
    [formR]: { KPI: 'PERFORMANCE', 'Core Values': 'VALUES' },
  },
});
/** Just the cut-offs and box names — what Settings → Talent matrix itself saves. */
const CUTS_AND_NAMES = () => ({ performance: { low: 60, high: 80 }, values: { low: 60, high: 80 }, boxes: [...BOXES] });
const settingRows = () => db.select().from(systemSettings).where(eq(systemSettings.key, TALENT_MATRIX_SETTING));
type Point = { teacherId: string; familyId: string; name: string; position: string | null; branchIds: string[]; performance: number; values: number; box: number; appraisalId: string; year: number; month: number; count: number };
type NotPlaced = { reason: string; teacherId: string; name: string; position: string | null; branchIds: string[] };
type Body = { points: Point[]; notPlaced: NotPlaced[] };
const placed = (body: { points: Point[] }) => body.points.map(p => `${p.name} ${p.performance}/${p.values} box ${p.box}`);
const reasons = (body: { notPlaced: NotPlaced[] }) => body.notPlaced.map(n => n.reason).sort();
const notPlacedBy = (body: { notPlaced: NotPlaced[] }) => Object.fromEntries(body.notPlaced.map(n => [n.name, n.reason]));
/** Every teacher id anywhere in a reply — placed or not. */
const everyone = (body: Body) => [...body.points.map(p => p.teacherId), ...body.notPlaced.map(n => n.teacherId)];

beforeAll(async () => {
  await resetTables(sensitiveAccessLogs, appraisalLogs, appraisalScores, appraisals, appraisalSchedules, appraisalAssignments, appraisalStagePositions, appraisalStages,
    appraisalCriterionPoints, appraisalCriteria, appraisalSections, appraisalTemplates, userAuthRoles, users, authRoleViews, authRoleModules, authRoles, teachers, positions);
  await db.delete(systemSettings).where(eq(systemSettings.key, TALENT_MATRIX_SETTING));
  await db.insert(positions).values([
    { positionId: 'EI', name: 'Junior EI', createdAt: NOW, updatedAt: NOW },
    { positionId: 'AS', name: 'Assistant', createdAt: NOW, updatedAt: NOW },
    { positionId: 'CK', name: 'Cook', createdAt: NOW, updatedAt: NOW },
    { positionId: 'DR', name: 'Driver', createdAt: NOW, updatedAt: NOW },
    { positionId: 'NU', name: 'Nursery teacher', createdAt: NOW, updatedAt: NOW },
    { positionId: 'RT', name: 'Retired role', createdAt: NOW, updatedAt: NOW },
  ]);
  // Newt joined at 04:00 on the 1st of the month three months ago, Malaysia time — still the month before in UTC.
  const m3 = monthsAgo(3);
  const newtJoined = new Date(Date.UTC(m3.year, m3.month, 1) - 4 * HOUR);
  await db.insert(teachers).values([
    staff('t-hana', 'Hana', 'EI'),
    staff('t-sam', 'Sam', 'EI'),
    staff('t-tina', 'Tina', 'EI', 't-sam'),
    staff('t-ben', 'Ben', 'EI', 't-tina'),
    staff('t-prog', 'Prog', 'EI', 't-tina'),
    staff('t-nora', 'Nora', 'EI', 't-sam', { branchIds: ['br-x'] }),
    staff('t-nia', 'Nia', 'EI', 't-sam', { branchIds: ['br-y'] }),
    staff('t-lee', 'Lee', 'EI', 't-sam', { resignedAt: new Date(Date.now() - 40 * DAY) }),
    staff('t-ina', 'Ina', 'EI', 't-sam', { isActive: false }),
    staff('t-zed', 'Zed', 'EI'),
    staff('t-rita', 'Rita', 'AS'),
    staff('t-max', 'Max', 'EI'),
    staff('t-cook', 'Cook', 'CK'),
    staff('t-chef', 'Chef', 'CK'),
    staff('t-leg', 'Leg', 'EI'),
    staff('t-nos', 'Nos', 'EI'),
    staff('t-old', 'Old', 'EI'),
    staff('t-late', 'Late', 'EI'),
    staff('t-newt', 'Newt', 'EI', null, { createdAt: newtJoined }),
  ]);
  await db.insert(authRoles).values([
    { id: 'role-tm-lead', name: 'Team lead', createdAt: NOW, updatedAt: NOW },
    { id: 'role-tm-hr', name: 'HR officer', createdAt: NOW, updatedAt: NOW },
  ]);
  await db.insert(authRoleModules).values([
    { id: 'arm-tm-lead', authRoleId: 'role-tm-lead', module: 'HR', createdAt: NOW },
    { id: 'arm-tm-hr', authRoleId: 'role-tm-hr', module: 'HR', createdAt: NOW },
  ]);
  await db.insert(authRoleViews).values({ id: 'arv-tm-hr', authRoleId: 'role-tm-hr', view: SEE_ALL_STAFF_VIEW, createdAt: NOW });
  const passwordHash = await bcrypt.hash(PASSWORD, 4);
  const user = (u: { id: string; email: string; name: string }, extra: Partial<typeof users.$inferInsert>): typeof users.$inferInsert =>
    ({ ...u, passwordHash, role: 'USER', activated: true, createdAt: NOW, updatedAt: NOW, ...extra });
  await db.insert(users).values([
    user(HANA, { teacherId: 't-hana', authRoleId: 'role-tm-hr' }),
    user(SAM, { teacherId: 't-sam', authRoleId: 'role-tm-lead' }),
    user(ADA, { role: 'ADMIN' }),
    user(TINA, { teacherId: 't-tina' }),
  ]);

  // Form A: version 1 had KPI, Core Values and Old habits; version 2 drops Old habits and adds Teamwork and Punctuality.
  formA = await createTemplate(form('Monthly EI appraisal', 'EI', [section('KPI', 40, 'Hits targets'), section('Core Values', 40, 'Child first'), section('Old habits', 20, 'Tidy desk')]));
  await setFamilyPositions(formA, ['EI']);
  await activateTemplate(formA);
  formA2 = (await startNewVersion(formA))!;
  await saveDraft(formA2, form('Monthly EI appraisal', 'EI', [
    section('KPI', 30, 'Hits targets'), section('Core Values', 40, 'Child first'), section('Teamwork', 20, 'Helps others'), section('Punctuality', 10, 'On time'),
  ]));
  expect(await activateTemplate(formA2)).toBe('ok');
  // Form B: the assistants' form, retired since.
  formB = await createTemplate(form('Assistant appraisal', 'AS', [section('Results', 50, 'Tasks done'), section('Core Values', 50, 'Kind words')]));
  await setFamilyPositions(formB, ['AS']);
  await activateTemplate(formB);
  // Form C: the kitchen's — its "Core Values" is a different form's section from Form A's.
  formC = await createTemplate(form('Kitchen appraisal', 'CK', [section('Core Values', 50, 'Clean hands'), section('Hygiene', 50, 'Food safe')]));
  await setFamilyPositions(formC, ['CK']);
  await activateTemplate(formC);
  // Form D: a draft nobody has used — set up on both axes, but never made live.
  formD = await createTemplate(form('Drivers draft', 'DR', [section('Safety', 50, 'Seat belts'), section('Attitude', 50, 'Polite')]));
  // Form N: live, set up, nobody scheduled or appraised on it.
  formN = await createTemplate(form('Nursery appraisal', 'NU', [section('KPI', 50, 'Naps on time'), section('Core Values', 50, 'Gentle')]));
  await setFamilyPositions(formN, ['NU']);
  expect(await activateTemplate(formN)).toBe('ok');
  // Form R: made live and retired without a single appraisal.
  formR = await createTemplate(form('Retired unused', 'RT', [section('KPI', 50, 'Unused target'), section('Core Values', 50, 'Unused value')]));
  await setFamilyPositions(formR, ['RT']);
  expect(await activateTemplate(formR)).toBe('ok');
  expect(await retireTemplate(formR)).toBe('ok');
  // Form O: a draft whose sections are named like built-in properties — still just names.
  formO = await createTemplate(form('Odd names draft', 'DR', [section('constructor', 70, 'Proto'), section('toString', 30, 'Text')]));
  // The one-score form from before appraisal forms.
  await db.insert(appraisalTemplates).values({ id: LEGACY, familyId: LEGACY, name: 'Legacy appraisal', status: 'ACTIVE', version: 1, isLegacy: true, createdAt: NOW, updatedAt: NOW });

  await appraised('a-hana', 't-hana', formA2, 0, { 'Hits targets': 95, 'Child first': 95, 'Helps others': 95, 'On time': 95 });
  // A month only Hana herself was appraised in.
  await appraised('a-hana-old', 't-hana', formA2, 7, { 'Hits targets': 95, 'Child first': 95, 'Helps others': 95, 'On time': 95 });
  await appraised('a-sam', 't-sam', formA2, 0, { 'Hits targets': 65, 'Child first': 65, 'Helps others': 65, 'On time': 65 });
  // Tina: version 1 two months ago (Old habits isn't counted), version 2 this month (Punctuality is new — not counted).
  await appraised('a-tina-v1', 't-tina', formA, 2, { 'Hits targets': 70, 'Child first': 90, 'Tidy desk': 0 });
  await appraised('a-tina-v2', 't-tina', formA2, 0, { 'Hits targets': 90, 'Child first': 70, 'Helps others': 70, 'On time': 0 });
  // Ben: Core Values 90 (weight 40) and Teamwork 60 (weight 20) make Values 80; this month's is still in progress.
  await appraised('a-ben', 't-ben', formA2, 1, { 'Hits targets': 50, 'Child first': 90, 'Helps others': 60, 'On time': 50 });
  await appraised('a-ben-open', 't-ben', formA2, 0, { 'Hits targets': 100, 'Child first': 100, 'Helps others': 100, 'On time': 100 }, 'IN_PROGRESS');
  await appraised('a-prog-open', 't-prog', formA2, 0, { 'Hits targets': 100, 'Child first': 100, 'Helps others': 100, 'On time': 100 }, 'IN_PROGRESS');
  await appraised('a-lee', 't-lee', formA2, 1, { 'Hits targets': 90, 'Child first': 90, 'Helps others': 90, 'On time': 90 });
  // A month only Lee (who has left) was appraised in.
  await appraised('a-lee-old', 't-lee', formA2, 8, { 'Hits targets': 90, 'Child first': 90, 'Helps others': 90, 'On time': 90 });
  await appraised('a-ina', 't-ina', formA2, 1, { 'Hits targets': 90, 'Child first': 90, 'Helps others': 90, 'On time': 90 });
  await appraised('a-zed', 't-zed', formA2, 0, { 'Hits targets': 85, 'Child first': 50, 'Helps others': 50, 'On time': 50 });
  // Next month's, already completed — a future month is never listed nor counted.
  await appraised('a-zed-next', 't-zed', formA2, -1, { 'Hits targets': 10, 'Child first': 10, 'Helps others': 10, 'On time': 10 });
  await appraised('a-rita', 't-rita', formB, 3, { 'Tasks done': 75, 'Kind words': 85 });
  // Max changed position: the assistants' form six months ago, the EI form last month.
  await appraised('a-max-b', 't-max', formB, 6, { 'Tasks done': 60, 'Kind words': 60 });
  await appraised('a-max-a', 't-max', formA2, 1, { 'Hits targets': 80, 'Child first': 100, 'Helps others': 100, 'On time': 100 });
  await appraised('a-cook', 't-cook', formC, 0, { 'Clean hands': 90, 'Food safe': 90 });
  await appraised('a-chef', 't-chef', formC, 2, { 'Clean hands': 90, 'Food safe': 90 });
  await appraised('a-leg', 't-leg', LEGACY, 1, {});
  // Nos: Values never scored on Form A, twice — and a kitchen-form appraisal, which no ticked form ever sees.
  await appraised('a-nos-a', 't-nos', formA2, 0, { 'Hits targets': 80, 'On time': 80 });
  await appraised('a-nos-a2', 't-nos', formA2, 2, { 'Hits targets': 75, 'On time': 75 });
  await appraised('a-nos-c', 't-nos', formC, 1, { 'Clean hands': 90, 'Food safe': 90 });
  await appraised('a-old', 't-old', formA, 14, { 'Hits targets': 90, 'Child first': 90, 'Tidy desk': 90 });
  // Late: this month's can't be placed (no Values), four months ago's can.
  await appraised('a-late-new', 't-late', formA2, 0, { 'Hits targets': 90 });
  await appraised('a-late-old', 't-late', formA, 4, { 'Hits targets': 65, 'Child first': 65, 'Tidy desk': 0 });
  expect(await retireTemplate(formB)).toBe('ok');
  await db.insert(appraisalSchedules).values([
    schedule('s-nora', 't-nora', formA), schedule('s-nia', 't-nia', formA), schedule('s-newt', 't-newt', formA),
    schedule('s-rita', 't-rita', formB), schedule('s-zed', 't-zed', formB),
  ]);

  server = await startLiveServer();
  [hana, sam, ada, tina] = await Promise.all([HANA, SAM, ADA, TINA].map(u => signIn(server.base, u.email, PASSWORD)));
}, 60_000);

beforeEach(async () => {
  await db.delete(systemSettings).where(eq(systemSettings.key, TALENT_MATRIX_SETTING));
});

afterAll(async () => {
  await db.delete(systemSettings).where(eq(systemSettings.key, TALENT_MATRIX_SETTING));
  await server?.close();
  await pool.end();
});

/** PUT one form's tags (Settings → Talent matrix → the form's own page). */
const saveForm = (who: Caller, familyId: string, tags: unknown) => who.call('PUT', `/api/appraisal-analysis/matrix-setting/forms/${encodeURIComponent(familyId)}`, { tags });
/**
 * Saves a whole setting the way the two pages do (ADR 0030): the cut-offs and box names, then each form given in
 * `sections` on its own — every section name of the form sent, untagged ones as Not counted. Returns the first refusal,
 * else the last answer.
 */
async function save(who: Caller, value: { performance: unknown; values: unknown; boxes: unknown; sections?: Record<string, Record<string, string>> } = goodSetting()) {
  const { sections = {}, ...grid } = value;
  let last = await who.call('PUT', '/api/appraisal-analysis/matrix-setting', grid);
  if (last.status !== 200) return last;
  const names = new Map<string, string[]>(last.body.forms.map((f: { familyId: string; sections: string[] }) => [f.familyId, f.sections]));
  for (const [familyId, tags] of Object.entries(sections)) {
    last = await saveForm(who, familyId, Object.fromEntries((names.get(familyId) ?? Object.keys(tags)).map(n => [n, tags[n] ?? 'NOT_COUNTED'])));
    if (last.status !== 200) return last;
  }
  return last;
}
/** GET the matrix; `forms` and `period` go in the address as the page writes them (left out when not given). */
const matrix = (who: Caller, ask: { period?: string; forms?: string[] | string } = {}) => {
  const q = new URLSearchParams();
  if (ask.forms !== undefined) q.set('forms', Array.isArray(ask.forms) ? ask.forms.join(',') : ask.forms);
  if (ask.period !== undefined) q.set('period', ask.period);
  const s = q.toString();
  return who.call('GET', `/api/appraisal-analysis/matrix${s ? `?${s}` : ''}`);
};
/** Hana's own Form A appraisals made unfinished for one check, then put back. */
async function withHanaUnfinished(check: () => Promise<void>) {
  const hers = inArray(appraisals.id, ['a-hana', 'a-hana-old']);
  await db.update(appraisals).set({ status: 'IN_PROGRESS' }).where(hers);
  try { await check(); } finally { await db.update(appraisals).set({ status: 'COMPLETED' }).where(hers); }
}

describe('Talent matrix — who is placed where', () => {
  it('places everyone on the first form whom whole-school HR may see by their latest completed appraisal in the last 12 months, with its month', async () => {
    expect((await save(hana)).status).toBe(200);
    const r = await matrix(hana);
    expect(r.status).toBe(200);
    expect(r.body.configured).toBe(true);
    expect(r.body.notSetUp).toBeNull();
    expect([r.body.forms, r.body.period]).toEqual([[formA], 'latest']);
    expect(r.body.setting).toEqual({ performance: { low: 60, high: 80 }, values: { low: 60, high: 80 }, boxes: BOXES });
    expect(placed(r.body)).toEqual([
      'Ben 50/80 box 8', 'Late 65/65 box 4', 'Max 80/100 box 2', 'Sam 65/65 box 4', 'Tina 90/70 box 1', 'Zed 85/50 box 0',
    ]);
    const tinaPoint = r.body.points.find((p: Point) => p.name === 'Tina');
    expect([tinaPoint.appraisalId, tinaPoint.familyId, tinaPoint.year, tinaPoint.month, tinaPoint.count, tinaPoint.position])
      .toEqual(['a-tina-v2', formA, monthsAgo(0).year, monthsAgo(0).month, 1, 'Junior EI']);
    // AC-AA-25: Late's newest can't be placed, so the one four months ago places them — and its month is the one shown.
    const latePoint = r.body.points.find((p: Point) => p.name === 'Late');
    expect([latePoint.appraisalId, latePoint.year, latePoint.month]).toEqual(['a-late-old', monthsAgo(4).year, monthsAgo(4).month]);
    // Zed's completed appraisal for next month never counts: his place is this month's.
    expect(r.body.points.find((p: Point) => p.name === 'Zed').appraisalId).toBe('a-zed');
    // Nothing about a previous box or movement (AC-AA-20).
    expect(Object.keys(tinaPoint).sort()).toEqual(['appraisalId', 'box', 'branchIds', 'count', 'familyId', 'month', 'name', 'performance', 'position', 'teacherId', 'values', 'year']);
  });

  it('averages each person’s counting appraisals on the ticked form over the 12 months, across its versions (AC-AA-12)', async () => {
    await save(hana);
    const r = await matrix(hana, { period: 'year' });
    expect(r.status).toBe(200);
    expect(r.body.period).toBe('year');
    expect(placed(r.body)).toEqual([
      'Ben 50/80 box 8', 'Late 65/65 box 4', 'Max 80/100 box 2', 'Sam 65/65 box 4', 'Tina 80/80 box 2', 'Zed 85/50 box 0',
    ]);
    expect(r.body.points.find((p: Point) => p.name === 'Tina').count).toBe(2);
    expect(r.body.points.find((p: Point) => p.name === 'Zed').count).toBe(1);
  });

  it('uses only the ticked form’s appraisals, and places someone on two ticked forms once per form — never averaged together (AC-AA-13, AC-AA-54)', async () => {
    await save(hana);
    const maxOf = (body: Body) => body.points.filter(p => p.name === 'Max').map(p => [p.familyId, p.performance, p.values, p.box, p.appraisalId, p.count]);
    // Form A alone: only last month's EI appraisal. Form B alone: only the assistants' one six months ago.
    expect(maxOf((await matrix(hana, { period: 'year', forms: [formA] })).body)).toEqual([[formA, 80, 100, 2, 'a-max-a', 1]]);
    expect(maxOf((await matrix(hana, { period: 'year', forms: [formB] })).body)).toEqual([[formB, 60, 60, 4, 'a-max-b', 1]]);
    // Both ticked: two places, each from its own form, in two boxes — listed in the Form list's order, whatever the address order.
    for (const period of ['year', 'latest']) {
      const both = await matrix(hana, { period, forms: [formB, formA] });
      expect(both.body.forms).toEqual([formA, formB]);
      expect(maxOf(both.body)).toEqual([[formA, 80, 100, 2, 'a-max-a', 1], [formB, 60, 60, 4, 'a-max-b', 1]]);
      expect(both.body.notPlaced.map((n: NotPlaced) => n.name)).not.toContain('Max');
    }
  });

  it('places people from a retired form’s completed appraisals when that form is ticked (AC-AA-29)', async () => {
    await save(hana);
    const r = await matrix(hana, { forms: [formB] });
    expect(r.body.forms).toEqual([formB]);
    expect(placed(r.body)).toEqual(['Max 60/60 box 4', 'Rita 75/85 box 5']);
    expect(r.body.points.every((p: Point) => p.familyId === formB)).toBe(true);
    // Zed is scheduled on Form B but never appraised on it.
    expect(notPlacedBy(r.body)).toEqual({ Zed: 'NOT_APPRAISED' });
  });

  it('counts only people on the ticked form who aren’t placed, once each, with the first reason that applies (AC-AA-18, 25, 26, 27)', async () => {
    await save(hana);
    const r = await matrix(hana);
    // Not appraised on Form A in the window: Nora, Nia and Newt (scheduled, never appraised), Prog (only an unfinished one),
    // Old (only one 14 months ago). Not scored: Nos (two appraisals, Values unscored on both) — counted once.
    expect(notPlacedBy(r.body)).toEqual({
      Nora: 'NOT_APPRAISED', Nia: 'NOT_APPRAISED', Newt: 'NOT_APPRAISED', Prog: 'NOT_APPRAISED', Old: 'NOT_APPRAISED', Nos: 'NOT_SCORED',
    });
    expect(reasons(r.body)).toEqual(['NOT_APPRAISED', 'NOT_APPRAISED', 'NOT_APPRAISED', 'NOT_APPRAISED', 'NOT_APPRAISED', 'NOT_SCORED']);
    // Cook and Chef (kitchen form, no Values tag), Leg (legacy only) and Rita (only Form B, not ticked) are nowhere.
    const ids = everyone(r.body);
    for (const id of ['t-cook', 't-chef', 't-leg', 't-rita']) expect(ids).not.toContain(id);
    expect(r.body.notPlaced.find((n: NotPlaced) => n.name === 'Nos').teacherId).toBe('t-nos');
    // Each is named with their own reason, for the staff filter (AC-AA-41) — and nothing else is sent: no score, box or appraisal.
    for (const n of r.body.notPlaced) expect(Object.keys(n).sort()).toEqual(['branchIds', 'name', 'position', 'reason', 'teacherId']);
    expect(JSON.stringify(r.body)).not.toContain('FORM_NOT_SET_UP');
  });

  it('never counts someone appraised only on a form that isn’t set up — that form can’t be ticked (AC-AA-18)', async () => {
    await save(hana);
    for (const forms of [[formA], [formB], [formN], [formA, formB, formN], [formC]]) {
      const r = await matrix(hana, { forms });
      expect(r.status).toBe(200);
      expect(r.body.formList.map((f: { familyId: string }) => f.familyId)).not.toContain(formC);
      expect(everyone(r.body)).not.toContain('t-cook');
      expect(everyone(r.body)).not.toContain('t-chef');
    }
    // Asking for the kitchen form shows the first listed form instead.
    expect((await matrix(hana, { forms: [formC] })).body.forms).toEqual([formA]);
  });

  it('never counts someone with only legacy appraisals — until they are scheduled on the ticked form (AC-AA-24)', async () => {
    await save(hana);
    for (const forms of [[formA], [formB], [formN], [formA, formB, formN]]) {
      const r = await matrix(hana, { forms });
      expect(everyone(r.body)).not.toContain('t-leg');
      expect(r.body.formList.map((f: { familyId: string }) => f.familyId)).not.toContain(LEGACY);
    }
    expect((await matrix(hana, { forms: [LEGACY] })).body.forms).toEqual([formA]);
    await db.insert(appraisalSchedules).values(schedule('s-leg', 't-leg', formA));
    try {
      expect(notPlacedBy((await matrix(hana, { forms: [formA] })).body).Leg).toBe('NOT_APPRAISED');
      expect(everyone((await matrix(hana, { forms: [formB] })).body)).not.toContain('t-leg');
    } finally {
      await db.delete(appraisalSchedules).where(eq(appraisalSchedules.id, 's-leg'));
    }
  });

  it('counts people on the ticked forms by a schedule or any appraisal on them; two forms add their people (AC-AA-55)', async () => {
    await save(hana);
    const a = await matrix(hana, { forms: [formA] });
    // Nora: a Form A schedule, no appraisal. Old: a Form A appraisal 14 months ago, no schedule. Both "not appraised".
    expect([notPlacedBy(a.body).Nora, notPlacedBy(a.body).Old]).toEqual(['NOT_APPRAISED', 'NOT_APPRAISED']);
    // Rita (Form B only) and Leg (legacy only) are neither placed nor counted.
    expect(everyone(a.body)).not.toContain('t-rita');
    expect(everyone(a.body)).not.toContain('t-leg');
    // With Form B ticked too, Rita is on the matrix — placed from Form B.
    const both = await matrix(hana, { forms: [formA, formB] });
    expect(both.body.points.filter((p: Point) => p.name === 'Rita').map((p: Point) => [p.familyId, p.performance, p.values])).toEqual([[formB, 75, 85]]);
  });

  it('counts someone placed on one ticked form but not another as placed — once — and still counts the not scored (AC-AA-56)', async () => {
    await save(hana);
    const r = await matrix(hana, { forms: [formA, formB] });
    // Zed is scheduled on Form B, never appraised on it, and placed from Form A.
    expect(r.body.points.filter((p: Point) => p.name === 'Zed').map((p: Point) => p.familyId)).toEqual([formA]);
    expect(r.body.notPlaced.map((n: NotPlaced) => n.name)).not.toContain('Zed');
    // Nos: a Form A appraisal with Values unscored and nothing on Form B — not scored.
    expect(notPlacedBy(r.body)).toEqual({
      Nora: 'NOT_APPRAISED', Nia: 'NOT_APPRAISED', Newt: 'NOT_APPRAISED', Prog: 'NOT_APPRAISED', Old: 'NOT_APPRAISED', Nos: 'NOT_SCORED',
    });
    // Places, not people: Max twice, everyone else once.
    expect(placed(r.body)).toEqual([
      'Ben 50/80 box 8', 'Late 65/65 box 4', 'Max 80/100 box 2', 'Max 60/60 box 4', 'Rita 75/85 box 5', 'Sam 65/65 box 4', 'Tina 90/70 box 1', 'Zed 85/50 box 0',
    ]);
  });

  it('never shows staff who have left or are inactive — not placed, not counted (AC-AA-28)', async () => {
    await save(hana);
    for (const period of ['latest', 'year', ym(1)]) {
      for (const forms of [[formA], [formA, formB]]) {
        const r = await matrix(hana, { period, forms });
        expect(everyone(r.body)).not.toContain('t-lee');
        expect(everyone(r.body)).not.toContain('t-ina');
      }
    }
    const r = await matrix(hana);
    expect(r.body.points.length + r.body.notPlaced.length).toBe(12);
  });

  it('never shows the viewer themselves — not on the grid nor in any count — and says so (AC-AA-21)', async () => {
    await save(hana);
    const r = await matrix(hana);
    expect(r.body.selfExcluded).toBe(true);
    expect(everyone(r.body)).not.toContain('t-hana');
    expect(r.body.points.length + r.body.notPlaced.length).toBe(12); // the 13 current staff on Form A, minus Hana herself
    const admin = await matrix(ada);
    expect(admin.body.selfExcluded).toBe(false);
    expect(admin.body.points.map((p: Point) => p.teacherId)).toContain('t-hana');
    expect(admin.body.points.length + admin.body.notPlaced.length).toBe(13);
  });

  it('says the viewer is left out only when they are on the ticked forms — by an appraisal or a schedule (BR-AA-36, BR-AA-60)', async () => {
    await save(hana);
    expect((await matrix(hana, { forms: [formA] })).body.selfExcluded).toBe(true);
    expect((await matrix(hana, { forms: [formB] })).body.selfExcluded).toBe(false);
    expect((await matrix(hana, { forms: [formN] })).body.selfExcluded).toBe(false);
    await db.insert(appraisalSchedules).values(schedule('s-hana-n', 't-hana', formN));
    try {
      const r = await matrix(hana, { forms: [formN] });
      expect(r.body.selfExcluded).toBe(true);
      expect([r.body.points, r.body.notPlaced]).toEqual([[], []]);
      // The admin sees her on Form N, by her schedule, not appraised.
      expect((await matrix(ada, { forms: [formN] })).body.notPlaced).toEqual([{ reason: 'NOT_APPRAISED', teacherId: 't-hana', name: 'Hana', position: 'Junior EI', branchIds: [] }]);
    } finally {
      await db.delete(appraisalSchedules).where(eq(appraisalSchedules.id, 's-hana-n'));
    }
    // A team lead is never in their own team, so is never told they are left out.
    expect((await matrix(sam, { forms: [formA] })).body.selfExcluded).toBe(false);
  });

  it('leaves a whole-school viewer with no appraisal out of “not appraised” too (AC-AA-31)', async () => {
    await save(hana);
    await withHanaUnfinished(async () => {
      const r = await matrix(hana);
      expect(r.body.selfExcluded).toBe(true);
      expect(reasons(r.body).filter(x => x === 'NOT_APPRAISED')).toHaveLength(5);
      const admin = await matrix(ada);
      expect(reasons(admin.body).filter(x => x === 'NOT_APPRAISED')).toHaveLength(6);
    });
  });

  it('shows a team lead only their own team, and logs the read as an appraisal-records read (AC-AA-16, AC-AA-26)', async () => {
    await save(hana);
    resetAccessDedupe();
    await resetTables(sensitiveAccessLogs);
    const r = await matrix(sam);
    expect(r.status).toBe(200);
    expect(placed(r.body)).toEqual(['Ben 50/80 box 8', 'Tina 90/70 box 1']);
    // Nora (Branch X) and Nia (Branch Y), scheduled on Form A, and Prog — three not appraised, each named, with their branches for the filters.
    expect(r.body.notPlaced).toEqual(expect.arrayContaining([
      { reason: 'NOT_APPRAISED', teacherId: 't-nora', name: 'Nora', position: 'Junior EI', branchIds: ['br-x'] },
      { reason: 'NOT_APPRAISED', teacherId: 't-nia', name: 'Nia', position: 'Junior EI', branchIds: ['br-y'] },
    ]));
    expect(reasons(r.body)).toEqual(['NOT_APPRAISED', 'NOT_APPRAISED', 'NOT_APPRAISED']);
    expect(r.body.notPlaced.filter((n: NotPlaced) => n.branchIds.includes('br-x'))).toHaveLength(1);
    expect(r.body.selfExcluded).toBe(false);
    expect(r.body.canEditSettings).toBe(false);
    // The log is written after the answer goes out: wait for it, however busy the machine is (not a fixed moment).
    await vi.waitFor(async () => {
      const log = await db.select().from(sensitiveAccessLogs).where(eq(sensitiveAccessLogs.userId, SAM.id));
      expect(log.map(e => [e.userId, e.area, e.action])).toEqual([[SAM.id, 'APPRAISALS', 'GET /api/appraisal-analysis/matrix']]);
    }, { timeout: 4000, interval: 50 });
  });

  it('never names the viewer among the not placed, even with no finished appraisal of their own (BR-AA-45)', async () => {
    await save(hana);
    await withHanaUnfinished(async () => {
      const r = await matrix(hana);
      expect(r.body.notPlaced.map((n: NotPlaced) => n.teacherId)).not.toContain('t-hana');
      expect(r.body.notPlaced.map((n: NotPlaced) => n.name)).not.toContain('Hana');
      // The admin, who has no staff record, does see her — named, with her reason.
      const admin = await matrix(ada);
      expect(admin.body.notPlaced).toContainEqual({ reason: 'NOT_APPRAISED', teacherId: 't-hana', name: 'Hana', position: 'Junior EI', branchIds: [] });
    });
  });

  it('names to a team lead only their own current team on the ticked forms, placed or not — never themselves, a leaver, an inactive person or anyone outside (AC-AA-38, AC-AA-43)', async () => {
    await save(hana);
    for (const ask of [{}, { forms: [formA, formB] }, { period: ym(1) }]) {
      const r = await matrix(sam, ask);
      expect(r.status).toBe(200);
      expect([...new Set(everyone(r.body))].sort()).toEqual(['t-ben', 't-nia', 't-nora', 't-prog', 't-tina']);
      // Nothing about anyone else is in the reply at all — not Sam himself, not Lee (left), Ina (inactive) or staff outside his team.
      const sent = JSON.stringify(r.body);
      for (const id of ['t-sam', 't-lee', 't-ina', 't-hana', 't-zed', 't-rita', 't-max', 't-cook', 't-chef', 't-leg', 't-nos', 't-old', 't-late', 't-newt']) {
        expect(sent).not.toContain(`"${id}"`);
      }
    }
  });

  it('sends whole-number scores and judges the box on them — Values 79.5 is 80 and High, 79.4 is 79 and Middle (AC-AA-14, BR-AA-28)', async () => {
    await save(hana);
    const teamwork = and(eq(appraisalScores.appraisalId, 'a-ben'), eq(appraisalScores.id, 'a-ben-2'));
    // Ben: Core Values 90 (weight 40) and Teamwork (weight 20) — Teamwork 58.5 makes Values 79.5, 58.2 makes 79.4.
    try {
      await db.update(appraisalScores).set({ rawValue: 58.5 }).where(teamwork);
      expect(placed((await matrix(hana)).body)).toContain('Ben 50/80 box 8');
      await db.update(appraisalScores).set({ rawValue: 58.2 }).where(teamwork);
      expect(placed((await matrix(hana)).body)).toContain('Ben 50/79 box 7');
    } finally {
      await db.update(appraisalScores).set({ rawValue: 60 }).where(teamwork);
    }
  });

  it('re-places everyone at once when HR moves a cut-off, keeping nothing about where they were (AC-AA-22)', async () => {
    await save(hana);
    expect(placed((await matrix(hana)).body)).toContain('Sam 65/65 box 4');
    await save(hana, { ...goodSetting(), performance: { low: 60, high: 65 } });
    expect(placed((await matrix(hana)).body)).toContain('Sam 65/65 box 1');
    const [row] = await settingRows();
    const stored = (typeof row.value === 'string' ? JSON.parse(row.value) : row.value) as Record<string, unknown>;
    expect(Object.keys(stored).sort()).toEqual(['boxes', 'changedAt', 'changedByName', 'formChanges', 'performance', 'sections', 'values']);
    expect(JSON.stringify(stored)).not.toMatch(/t-sam|a-sam/);
  });

  it('refuses only a period or forms given twice in the address, with the reason', async () => {
    for (const q of ['period=latest&period=year', `forms=${formA}&forms=${formB}`]) {
      const r = await hana.call('GET', `/api/appraisal-analysis/matrix?${q}`);
      expect([r.status, r.body.message]).toEqual([400, 'Couldn’t read the period or forms.']);
    }
  });
});

describe('Talent matrix — the Form list (ticked forms)', () => {
  const LIST = () => [
    { familyId: formA, name: 'Monthly EI appraisal', retired: false },
    { familyId: formN, name: 'Nursery appraisal', retired: false },
    { familyId: formB, name: 'Assistant appraisal', retired: true },
  ];

  it('lists the set-up forms — live ones A–Z, then retired ones with a completed appraisal — never a draft, an unused retired form, a one-axis form or the legacy one (AC-AA-53)', async () => {
    await save(hana);
    const r = await matrix(hana);
    expect(r.body.formList).toEqual(LIST());
    // The list is the same for a team lead (none of whose team was on Form B) and for the admin.
    expect((await matrix(sam)).body.formList).toEqual(LIST());
    expect((await matrix(ada)).body.formList).toEqual(LIST());
  });

  it('opens on the first listed form only, and keeps the ticked forms that are listed in the list’s order (AC-AA-53, BR-AA-58)', async () => {
    await save(hana);
    expect((await matrix(hana)).body.forms).toEqual([formA]);
    expect((await matrix(hana, { forms: [formN] })).body.forms).toEqual([formN]);
    expect((await matrix(hana, { forms: [formN, formA] })).body.forms).toEqual([formA, formN]);
    expect((await matrix(hana, { forms: ` ${formN} ,${formN}` })).body.forms).toEqual([formN]);
  });

  it('drops a form in the address that isn’t listed — the same way for every kind, with no error (AC-AA-53, BR-AA-58)', async () => {
    await save(hana);
    // Beside a listed one, the listed one alone is kept.
    for (const bad of ['no-such-form', formC, formD, formR, LEGACY, 'x'.repeat(37)]) {
      const r = await matrix(hana, { forms: [formN, bad] });
      expect([bad, r.status, r.body.forms]).toEqual([bad, 200, [formN]]);
    }
    // Only unlisted ones: the first listed form, exactly as if none was asked for.
    const plain = (await matrix(hana)).body;
    for (const forms of [['no-such-form'], [formC], [formD], [formR], [LEGACY], ['x'.repeat(37)], [formC, formD, formR, LEGACY], ',,']) {
      const r = await matrix(hana, { forms });
      expect(r.status).toBe(200);
      expect(r.body).toEqual(plain);
    }
  });

  it('reads only the first 50 forms in the address — a form listed after them is not ticked', async () => {
    await save(hana);
    const junk = Array.from({ length: 50 }, (_, i) => `junk-${i}`);
    expect((await matrix(hana, { forms: [...junk, formN] })).body.forms).toEqual([formA]);
    expect((await matrix(hana, { forms: [...junk.slice(0, 49), formN] })).body.forms).toEqual([formN]);
  });

  it('shows nothing with no form ticked — no places, no not placed, no months — but still lists every form to tick (AC-AA-53, BR-AA-57)', async () => {
    await save(hana);
    for (const who of [hana, sam, ada]) {
      for (const period of [undefined, 'latest', ym(0)]) {
        const r = await matrix(who, { forms: '', period });
        expect(r.status).toBe(200);
        expect([r.body.configured, r.body.notSetUp, r.body.forms, r.body.months, r.body.points, r.body.notPlaced, r.body.period])
          .toEqual([true, null, [], [], [], [], 'latest']);
        // The Form list stays, so the page can still offer every form; nothing is ticked by itself.
        expect(r.body.formList).toEqual(LIST());
        expect(r.body.selfExcluded).toBe(false);
        // Not a single person is sent.
        expect(JSON.stringify(r.body)).not.toMatch(/"t-/);
      }
    }
    // The 12-month average is kept as asked; only a month has nothing to be listed against.
    expect((await matrix(hana, { forms: '', period: 'year' })).body.period).toBe('year');
    // None ticked is not the same as nothing asked: no forms in the address shows the first form.
    expect((await matrix(hana)).body.forms).toEqual([formA]);
  });

  it('places nobody and counts nobody on a ticked form nobody is on (AC-AA-48)', async () => {
    await save(hana);
    const r = await matrix(hana, { forms: [formN] });
    expect([r.body.configured, r.body.forms, r.body.months, r.body.points, r.body.notPlaced, r.body.period]).toEqual([true, [formN], [], [], [], 'latest']);
  });
});

describe('Talent matrix — one month', () => {
  it('lists the months with a completed appraisal on the ticked forms, newest first, any distance back (AC-AA-45, AC-AA-48)', async () => {
    await save(hana);
    // Form A for Hana: this month, 1, 2, 4 and 14 months ago. Never next month (Zed's, completed early), 7 months ago (only
    // Hana herself), or 8 months ago (only Lee, who has left).
    expect((await matrix(hana)).body.months).toEqual([ym(0), ym(1), ym(2), ym(4), ym(14)]);
    expect((await matrix(hana, { forms: [formB] })).body.months).toEqual([ym(3), ym(6)]);
    expect((await matrix(hana, { forms: [formA, formB] })).body.months).toEqual([ym(0), ym(1), ym(2), ym(3), ym(4), ym(6), ym(14)]);
    // The admin isn't appraised, so Hana's own month is listed for them; Lee's still isn't.
    expect((await matrix(ada)).body.months).toEqual([ym(0), ym(1), ym(2), ym(4), ym(7), ym(14)]);
  });

  it('lists a team lead only the months their own current team was appraised (AC-AA-48)', async () => {
    await save(hana);
    // Tina (this month and 2 months ago) and Ben (last month); never Sam's own, Old's (14), Late's (4) or Lee's (left).
    expect((await matrix(sam)).body.months).toEqual([ym(0), ym(1), ym(2)]);
    // Rita and Max (Form B) aren't in his team: Form B has no month for him.
    expect((await matrix(sam, { forms: [formB] })).body.months).toEqual([]);
  });

  it('places people for a month from that month’s appraisals only — never last month’s, never an unfinished one (AC-AA-46, AC-AA-47)', async () => {
    await save(hana);
    const r = await matrix(hana, { period: ym(0) });
    expect(r.status).toBe(200);
    expect(r.body.period).toBe(ym(0));
    expect(placed(r.body)).toEqual(['Sam 65/65 box 4', 'Tina 90/70 box 1', 'Zed 85/50 box 0']);
    expect(r.body.points.map((p: Point) => p.appraisalId).sort()).toEqual(['a-sam', 'a-tina-v2', 'a-zed']);
    // Late's this month can't be placed and last-but-three's isn't used: not scored. Ben's this month is unfinished and
    // last month's (made today, for last month) belongs to last month: not appraised. Prog: only an unfinished one.
    expect(notPlacedBy(r.body)).toEqual({
      Late: 'NOT_SCORED', Nos: 'NOT_SCORED',
      Ben: 'NOT_APPRAISED', Prog: 'NOT_APPRAISED', Max: 'NOT_APPRAISED', Nora: 'NOT_APPRAISED', Nia: 'NOT_APPRAISED', Old: 'NOT_APPRAISED', Newt: 'NOT_APPRAISED',
    });
    // Last month: Ben and Max are placed from it; Late, Tina, Sam and the rest aren't appraised for it.
    const last = await matrix(hana, { period: ym(1) });
    expect(last.body.period).toBe(ym(1));
    expect(placed(last.body)).toEqual(['Ben 50/80 box 8', 'Max 80/100 box 2']);
    expect(last.body.points.map((p: Point) => [p.appraisalId, p.year, p.month, p.count])).toEqual([
      ['a-ben', monthsAgo(1).year, monthsAgo(1).month, 1], ['a-max-a', monthsAgo(1).year, monthsAgo(1).month, 1],
    ]);
    expect(reasons(last.body)).toEqual(Array(10).fill('NOT_APPRAISED'));
  });

  it('places someone from a month more than 12 months back when it’s picked (BR-AA-52)', async () => {
    await save(hana);
    expect(notPlacedBy((await matrix(hana)).body).Old).toBe('NOT_APPRAISED');
    const r = await matrix(hana, { period: ym(14) });
    expect(r.body.period).toBe(ym(14));
    expect(placed(r.body)).toEqual(['Old 90/90 box 2']);
  });

  it('places a month by today’s cut-offs (AC-AA-50)', async () => {
    await save(hana);
    expect(placed((await matrix(hana, { period: ym(2) })).body)).toEqual(['Tina 70/90 box 5']);
    await save(hana, { ...goodSetting(), performance: { low: 60, high: 65 } });
    expect(placed((await matrix(hana, { period: ym(2) })).body)).toEqual(['Tina 70/90 box 2']);
  });

  it('never places or counts someone who has since left, in a month they were appraised (AC-AA-50)', async () => {
    await save(hana);
    const r = await matrix(hana, { period: ym(1) });
    expect(r.body.period).toBe(ym(1));
    expect(JSON.stringify(r.body)).not.toContain('"t-lee"');
    expect(JSON.stringify(r.body)).not.toContain('"t-ina"');
  });

  it('leaves out of a month anyone who joined after it — their join month in Malaysia time (AC-AA-50, BR-AA-55)', async () => {
    await save(hana);
    // Newt joined on the 1st of the month three months ago, Malaysia time (still the month before in UTC).
    expect(notPlacedBy((await matrix(hana)).body).Newt).toBe('NOT_APPRAISED');
    expect(notPlacedBy((await matrix(hana, { period: ym(2) })).body).Newt).toBe('NOT_APPRAISED');
    expect(notPlacedBy((await matrix(hana, { period: ym(3), forms: [formA, formB] })).body).Newt).toBe('NOT_APPRAISED'); // the month they joined
    const before = await matrix(hana, { period: ym(4) });
    expect(before.body.period).toBe(ym(4));
    expect(everyone(before.body)).not.toContain('t-newt');
    expect(everyone((await matrix(hana, { period: ym(14) })).body)).not.toContain('t-newt');
  });

  it('still counts someone who joined after a month when they were appraised for it (BR-AA-55)', async () => {
    await save(hana);
    // Nos and Nora "joined" this month: Nos has a completed Form A appraisal two months ago (Values unscored), Nora none.
    await db.update(teachers).set({ createdAt: NOW }).where(inArray(teachers.id, ['t-nos', 't-nora']));
    try {
      const r = await matrix(hana, { period: ym(2) });
      expect(notPlacedBy(r.body).Nos).toBe('NOT_SCORED');
      expect(everyone(r.body)).not.toContain('t-nora');
    } finally {
      await db.update(teachers).set({ createdAt: JOINED_2020 }).where(inArray(teachers.id, ['t-nos', 't-nora']));
    }
  });

  it('shows Latest appraisal, with nothing about the month asked for, when the month isn’t listed — every case the same (AC-AA-52, BR-AA-53)', async () => {
    await save(hana);
    const latest = (await matrix(hana)).body;
    // No appraisals; next month (Zed's completed early); Hana's own only; Lee's (left) only; not a month; not a period.
    for (const period of [ym(5), ym(-1), ym(7), ym(8), '2026-13', `${monthsAgo(0).year}-00`, 'forever', '']) {
      const r = await matrix(hana, { period });
      expect([period, r.status]).toEqual([period, 200]);
      expect(r.body).toEqual(latest);
    }
    // A team lead asking for a month only people outside their team were appraised in.
    const lead = (await matrix(sam)).body;
    for (const period of [ym(4), ym(14), ym(3)]) expect((await matrix(sam, { period })).body).toEqual(lead);
  });

  it('falls back to Latest appraisal when the month isn’t listed for the newly ticked forms (AC-AA-52)', async () => {
    await save(hana);
    expect((await matrix(hana, { period: ym(0), forms: [formA] })).body.period).toBe(ym(0));
    const onlyB = await matrix(hana, { period: ym(0), forms: [formB] });
    expect([onlyB.body.forms, onlyB.body.period]).toEqual([[formB], 'latest']);
    expect(onlyB.body).toEqual((await matrix(hana, { forms: [formB] })).body);
  });

  it('refuses a second appraisal on the same form for the same person and month, whatever its version, so a month has one per form (AC-AA-49)', async () => {
    const author = { userId: HANA.id, name: HANA.name };
    const count = async () => (await db.select({ id: appraisals.id }).from(appraisals).where(eq(appraisals.teacherId, 't-tina'))).length;
    const before = await count();
    // Tina's appraisal two months ago is on version 1; the live version is 2 — still the same form.
    const r = await createRun('t-tina', formA, 'MONTHLY', monthsAgo(2), author) as { status: number; error: string };
    expect(r.status).toBe(409);
    expect(r.error).toContain('Tina already has a Monthly EI appraisal');
    const again = await createRun('t-tina', formA, 'MONTHLY', monthsAgo(0), author) as { status: number };
    expect(again.status).toBe(409);
    expect(await count()).toBe(before);
    expect(await db.select().from(appraisals).where(and(eq(appraisals.teacherId, 't-tina'), eq(appraisals.status, 'IN_PROGRESS')))).toEqual([]);
  });
});

describe('Appraisal analysis — the retired Two sections view', () => {
  it('no longer answers the Two sections (X–Y) analysis — both its addresses are gone, even for whole-school HR and admins', async () => {
    for (const who of [hana, ada]) {
      expect((await who.call('GET', '/api/appraisal-analysis/forms')).status).toBe(404);
      expect((await who.call('GET', `/api/appraisal-analysis?familyId=${formA}&x=KPI&y=Teamwork`)).status).toBe(404);
    }
  });
});

describe('Talent matrix — until it is set up', () => {
  it('says it isn’t set up and places nobody until nine boxes are named and a form is tagged — saying both are missing; only whole-school HR may go to the settings (AC-AA-19)', async () => {
    const r = await matrix(hana);
    expect(r.status).toBe(200);
    expect([r.body.configured, r.body.notSetUp, r.body.canEditSettings]).toEqual([false, 'NO_NAMES_OR_FORM', true]);
    expect([r.body.points, r.body.notPlaced, r.body.formList, r.body.forms, r.body.months, r.body.period]).toEqual([[], [], [], [], [], 'latest']);
    expect(r.body.selfExcluded).toBe(false);
    expect(r.body.setting.boxes).toEqual(Array(9).fill(''));
    const lead = await matrix(sam);
    expect([lead.body.configured, lead.body.notSetUp, lead.body.canEditSettings]).toEqual([false, 'NO_NAMES_OR_FORM', false]);
    expect((await matrix(ada)).body.canEditSettings).toBe(true);
  });

  it('says only the box names are missing once a form is tagged on a school with no names — and still places nobody (BR-AA-34, ADR 0030)', async () => {
    expect((await saveForm(hana, formA, { KPI: 'PERFORMANCE', 'Core Values': 'VALUES', Teamwork: 'VALUES', Punctuality: 'NOT_COUNTED', 'Old habits': 'NOT_COUNTED' })).status).toBe(200);
    for (const who of [hana, sam]) {
      const r = await matrix(who);
      expect([r.body.configured, r.body.notSetUp, r.body.points, r.body.notPlaced, r.body.forms, r.body.months]).toEqual([false, 'NO_NAMES', [], [], [], []]);
      // The Form list is worked out all the same — the form is ready the moment the boxes are named.
      expect(r.body.formList).toEqual([{ familyId: formA, name: 'Monthly EI appraisal', retired: false }]);
      expect(JSON.stringify(r.body)).not.toMatch(/"t-/);
    }
  });

  it('says it isn’t set up while no form is tagged on both axes, even with all nine names (AC-AA-19)', async () => {
    await save(hana, { ...goodSetting(), sections: { [formA]: { KPI: 'PERFORMANCE' }, [formC]: { 'Core Values': 'VALUES' } } });
    const r = await matrix(hana);
    expect([r.body.configured, r.body.notSetUp]).toEqual([false, 'NO_FORM_BOTH_AXES']);
    expect([r.body.points, r.body.notPlaced]).toEqual([[], []]);
  });

  it('says it isn’t set up when the only forms on both axes can’t be listed — a draft and an unused retired form (AC-AA-53, BR-AA-34)', async () => {
    const s = goodSetting();
    await save(hana, { ...s, sections: { [formD]: s.sections[formD], [formR]: s.sections[formR], [formC]: s.sections[formC] } });
    const r = await matrix(hana, { forms: [formD, formR], period: ym(0) });
    expect(r.status).toBe(200);
    expect([r.body.configured, r.body.notSetUp, r.body.formList, r.body.forms, r.body.months, r.body.period]).toEqual([false, 'NO_FORM_BOTH_AXES', [], [], [], 'latest']);
    expect([r.body.points, r.body.notPlaced]).toEqual([[], []]);
  });

  it('keeps a section name’s tag to its own form — Core Values on the kitchen form stays not counted (AC-AA-3)', async () => {
    await save(hana);
    const r = await matrix(hana);
    expect(r.body.points.map((p: Point) => p.name)).not.toContain('Cook');
    const s = await hana.call('GET', '/api/appraisal-analysis/matrix-setting');
    expect(s.body.setting.sections[formC]).toEqual({ 'Core Values': 'NOT_COUNTED', Hygiene: 'PERFORMANCE' });
    expect(s.body.setting.sections[formA]['Core Values']).toBe('VALUES');
  });
});

describe('Settings → Talent matrix', () => {
  it('lists every form but the legacy one — drafts and retired ones too — with every section name each has had and its weight in the newest version that has it (AC-AA-2, AC-AA-58)', async () => {
    const r = await hana.call('GET', '/api/appraisal-analysis/matrix-setting');
    expect(r.status).toBe(200);
    expect(r.body.defaults).toEqual({ performance: { low: 60, high: 80 }, values: { low: 60, high: 80 } });
    const fifty = (a: string, b: string) => ({ [a]: 50, [b]: 50 });
    expect(r.body.forms).toEqual([
      { familyId: formD, name: 'Drivers draft', status: 'DRAFT', sections: ['Safety', 'Attitude'], olderOnly: [], weights: fifty('Safety', 'Attitude') },
      { familyId: formC, name: 'Kitchen appraisal', status: 'ACTIVE', sections: ['Core Values', 'Hygiene'], olderOnly: [], weights: fifty('Core Values', 'Hygiene') },
      // Version 2 weighs KPI 30 (version 1: 40); "Old habits" is only in version 1, so it keeps version 1's 20.
      { familyId: formA, name: 'Monthly EI appraisal', status: 'ACTIVE', sections: ['KPI', 'Core Values', 'Teamwork', 'Punctuality', 'Old habits'], olderOnly: ['Old habits'],
        weights: { KPI: 30, 'Core Values': 40, Teamwork: 20, Punctuality: 10, 'Old habits': 20 } },
      { familyId: formN, name: 'Nursery appraisal', status: 'ACTIVE', sections: ['KPI', 'Core Values'], olderOnly: [], weights: fifty('KPI', 'Core Values') },
      // Sections named like built-in properties are just names, with their own weights.
      { familyId: formO, name: 'Odd names draft', status: 'DRAFT', sections: ['constructor', 'toString'], olderOnly: [], weights: { constructor: 70, toString: 30 } },
      { familyId: formB, name: 'Assistant appraisal', status: 'RETIRED', sections: ['Results', 'Core Values'], olderOnly: [], weights: fifty('Results', 'Core Values') },
      { familyId: formR, name: 'Retired unused', status: 'RETIRED', sections: ['KPI', 'Core Values'], olderOnly: [], weights: fifty('KPI', 'Core Values') },
    ]);
  });

  it('starts at 60 and 80 with nine blank boxes, nothing tagged and no “last changed” (AC-AA-5, AC-AA-30)', async () => {
    const r = await hana.call('GET', '/api/appraisal-analysis/matrix-setting');
    expect(r.body.setting).toEqual({
      performance: { low: 60, high: 80 }, values: { low: 60, high: 80 }, boxes: Array(9).fill(''), sections: {}, changedByName: null, changedAt: null, formChanges: {},
    });
  });

  it('saves the cut-offs and box names, Chinese box names as typed, with who changed them and when (AC-AA-8, AC-AA-30)', async () => {
    const before = Date.now();
    const r = await hana.call('PUT', '/api/appraisal-analysis/matrix-setting', { performance: { low: 55, high: 75 }, values: { low: 60, high: 85 }, boxes: [...BOXES] });
    expect(r.status).toBe(200);
    expect(r.body.setting.boxes).toEqual(BOXES);
    expect(r.body.setting.boxes[2]).toBe('明星');
    expect([r.body.setting.performance, r.body.setting.values]).toEqual([{ low: 55, high: 75 }, { low: 60, high: 85 }]);
    expect(r.body.setting.changedByName).toBe(HANA.name);
    const at = Date.parse(r.body.setting.changedAt);
    expect(at).toBeGreaterThanOrEqual(before - 1000);
    expect(at).toBeLessThanOrEqual(Date.now() + 1000);
    expect([r.body.setting.sections, r.body.setting.formChanges]).toEqual([{}, {}]);
    const again = await hana.call('GET', '/api/appraisal-analysis/matrix-setting');
    expect(again.body.setting).toEqual(r.body.setting);
  });

  it('saves one form’s tags on its own — no box names needed — stamped for that form, leaving the cut-offs, names and other forms alone (ADR 0030, AC-AA-30)', async () => {
    const before = Date.now();
    const r = await saveForm(ada, formN, { KPI: 'PERFORMANCE', 'Core Values': 'VALUES' });
    expect(r.status).toBe(200);
    expect(r.body.setting.sections).toEqual({ [formN]: { KPI: 'PERFORMANCE', 'Core Values': 'VALUES' } });
    expect(r.body.setting.formChanges[formN].changedByName).toBe(ADA.name);
    expect(Date.parse(r.body.setting.formChanges[formN].changedAt)).toBeGreaterThanOrEqual(before - 1000);
    // The cut-offs and names weren't saved, so their own "last changed" stays empty.
    expect([r.body.setting.boxes, r.body.setting.changedByName, r.body.setting.changedAt]).toEqual([Array(9).fill(''), null, null]);
    // Another form saved later leaves Form N and its stamp exactly as they were; Not counted is kept as a choice.
    const b = await saveForm(hana, formB, { Results: 'NOT_COUNTED', 'Core Values': 'VALUES' });
    expect(b.body.setting.sections).toEqual({ [formN]: { KPI: 'PERFORMANCE', 'Core Values': 'VALUES' }, [formB]: { Results: 'NOT_COUNTED', 'Core Values': 'VALUES' } });
    expect(b.body.setting.formChanges[formN]).toEqual(r.body.setting.formChanges[formN]);
    expect(b.body.setting.formChanges[formB].changedByName).toBe(HANA.name);
    // Saving the grid afterwards keeps every form's tags and stamps.
    const g = await hana.call('PUT', '/api/appraisal-analysis/matrix-setting', { ...CUTS_AND_NAMES() });
    expect([g.body.setting.sections, g.body.setting.formChanges]).toEqual([b.body.setting.sections, b.body.setting.formChanges]);
    // A draft form, and sections named like built-in properties.
    const o = await saveForm(hana, formO, { constructor: 'PERFORMANCE', toString: 'VALUES' });
    expect([o.status, o.body.setting.sections[formO]]).toEqual([200, { constructor: 'PERFORMANCE', toString: 'VALUES' }]);
    expect(await settingRows()).toHaveLength(1);
  });

  it('refuses a form that isn’t on the settings page (404), a form that changed since it was opened (409), and tags it can’t use (400) — changing nothing', async () => {
    await save(hana);
    const kept = (await hana.call('GET', '/api/appraisal-analysis/matrix-setting')).body.setting;
    const a = { KPI: 'PERFORMANCE', 'Core Values': 'VALUES', Teamwork: 'VALUES', Punctuality: 'NOT_COUNTED', 'Old habits': 'NOT_COUNTED' };
    const cases: [string, unknown, number, string][] = [
      ['no-such-form', { KPI: 'PERFORMANCE' }, 404, 'This form isn’t on the Talent matrix.'],
      [LEGACY, {}, 404, 'This form isn’t on the Talent matrix.'],
      // A name missing (added to the form since), a made-up one, or one renamed: the page is out of date.
      [formA, { KPI: 'PERFORMANCE', 'Core Values': 'VALUES', Teamwork: 'VALUES', Punctuality: 'NOT_COUNTED' }, 409, 'This form has changed since you opened it.'],
      [formA, { ...a, 'Made up': 'VALUES' }, 409, 'This form has changed since you opened it.'],
      [formA, { ...a, Teamwork: undefined, teamwork: 'VALUES' }, 409, 'This form has changed since you opened it.'],
      [formA, { ...a, KPI: 'BOTH' }, 400, 'Tag each section Performance, Values or Not counted.'],
      [formA, 'everything', 400, 'Couldn’t read the section tags.'],
    ];
    for (const [familyId, tags, status, message] of cases) {
      const r = await saveForm(hana, familyId, tags);
      expect([familyId, r.status, r.body.message]).toEqual([familyId, status, message]);
    }
    const extra = await hana.call('PUT', `/api/appraisal-analysis/matrix-setting/forms/${formA}`, { tags: a, boxes: BOXES });
    expect([extra.status, extra.body.message]).toEqual([400, 'Send only the section tags.']);
    expect((await hana.call('GET', '/api/appraisal-analysis/matrix-setting')).body.setting).toEqual(kept);
  });

  it('keeps every part when the cut-offs and two forms’ tags are saved at the same moment — no save undoes another (ADR 0030)', async () => {
    for (let round = 0; round < 3; round++) {
      await db.delete(systemSettings).where(eq(systemSettings.key, TALENT_MATRIX_SETTING));
      const replies = await Promise.all([
        hana.call('PUT', '/api/appraisal-analysis/matrix-setting', { ...CUTS_AND_NAMES(), performance: { low: 50, high: 70 } }),
        saveForm(ada, formN, { KPI: 'PERFORMANCE', 'Core Values': 'VALUES' }),
        saveForm(hana, formB, { Results: 'PERFORMANCE', 'Core Values': 'VALUES' }),
        saveForm(ada, formD, { Safety: 'VALUES', Attitude: 'PERFORMANCE' }),
      ]);
      expect(replies.map(r => r.status)).toEqual([200, 200, 200, 200]);
      const s = (await hana.call('GET', '/api/appraisal-analysis/matrix-setting')).body.setting;
      expect([round, s.performance, s.boxes, s.changedByName]).toEqual([round, { low: 50, high: 70 }, BOXES, HANA.name]);
      expect([round, s.sections]).toEqual([round, {
        [formN]: { KPI: 'PERFORMANCE', 'Core Values': 'VALUES' }, [formB]: { Results: 'PERFORMANCE', 'Core Values': 'VALUES' }, [formD]: { Safety: 'VALUES', Attitude: 'PERFORMANCE' },
      }]);
      expect([round, Object.keys(s.formChanges).sort()]).toEqual([round, [formB, formD, formN].sort()]);
      expect(await settingRows()).toHaveLength(1);
    }
  });

  it('refuses each invalid set of cut-offs and box names with its reason — and section tags sent with them — changing nothing (AC-AA-6)', async () => {
    await save(hana);
    const kept = (await hana.call('GET', '/api/appraisal-analysis/matrix-setting')).body.setting;
    const cases: [unknown, string][] = [
      [{ ...CUTS_AND_NAMES(), performance: { low: 85, high: 80 } }, 'Performance: Middle must start below High.'],
      [{ ...CUTS_AND_NAMES(), values: { low: -5, high: 80 } }, 'Values: enter cut-offs from 0 to 100.'],
      [{ ...CUTS_AND_NAMES(), performance: { low: 62.5, high: 80 } }, 'Performance: use whole numbers.'],
      [{ ...CUTS_AND_NAMES(), boxes: BOXES.slice(0, 8) }, 'Name all nine boxes.'],
      [{ ...CUTS_AND_NAMES(), boxes: [...BOXES.slice(0, 8), ''] }, 'Name all nine boxes.'],
      [{ ...CUTS_AND_NAMES(), boxes: [...BOXES.slice(0, 8), 'x'.repeat(41)] }, 'Box names are at most 40 characters.'],
      [{ ...CUTS_AND_NAMES(), sections: goodSetting().sections }, 'Send only the cut-offs and box names.'],
    ];
    for (const [value, message] of cases) {
      const r = await hana.call('PUT', '/api/appraisal-analysis/matrix-setting', value);
      expect([r.status, r.body.message]).toEqual([400, message]);
    }
    expect((await hana.call('GET', '/api/appraisal-analysis/matrix-setting')).body.setting).toEqual(kept);
  });

  it('drops the tags of a section name a form no longer has the next time anything is saved, and keeps one setting however often it’s saved (BR-AA-44)', async () => {
    await save(hana);
    // An old setting holding a name Form A never had and a form that no longer exists.
    const [row] = await settingRows();
    const stored = (typeof row.value === 'string' ? JSON.parse(row.value) : row.value) as { sections: Record<string, Record<string, string>>; formChanges: Record<string, unknown> };
    stored.sections[formA]['Made up'] = 'VALUES';
    stored.sections['gone-form'] = { KPI: 'PERFORMANCE' };
    stored.formChanges['gone-form'] = { changedByName: 'Old', changedAt: '2026-01-01T00:00:00.000Z' };
    await db.update(systemSettings).set({ value: stored }).where(eq(systemSettings.key, TALENT_MATRIX_SETTING));
    expect((await ada.call('PUT', '/api/appraisal-analysis/matrix-setting', CUTS_AND_NAMES())).status).toBe(200);
    const later = (await hana.call('GET', '/api/appraisal-analysis/matrix-setting')).body.setting;
    expect(later.sections[formA]).not.toHaveProperty('Made up');
    expect(later.sections[formA].KPI).toBe('PERFORMANCE');
    expect(later.sections).not.toHaveProperty('gone-form');
    expect(later.formChanges).not.toHaveProperty('gone-form');
    expect(later.changedByName).toBe(ADA.name);
    expect(await settingRows()).toHaveLength(1);
  });

  it('lets only whole-school HR and admins read or save it — the cut-offs or a form’s tags — a team lead and a teacher are refused (AC-AA-1)', async () => {
    for (const who of [sam, tina]) {
      expect((await who.call('GET', '/api/appraisal-analysis/matrix-setting')).status).toBe(403);
      expect((await who.call('PUT', '/api/appraisal-analysis/matrix-setting', CUTS_AND_NAMES())).status).toBe(403);
      expect((await saveForm(who, formN, { KPI: 'PERFORMANCE', 'Core Values': 'VALUES' })).status).toBe(403);
    }
    expect(await settingRows()).toHaveLength(0);
    expect((await ada.call('GET', '/api/appraisal-analysis/matrix-setting')).status).toBe(200);
    expect((await save(ada)).status).toBe(200);
  });

  it('keeps the Talent matrix itself from anyone without the HR module', async () => {
    expect((await matrix(tina)).status).toBe(403);
  });

  it('never returns the setting through the school settings, to anyone, and refuses changing it there (AC-AA-9)', async () => {
    await save(hana);
    for (const who of [tina, sam, hana, ada]) {
      const r = await who.call('GET', '/api/settings');
      expect(r.status).toBe(200);
      expect(Object.keys(r.body)).not.toContain(TALENT_MATRIX_SETTING);
      expect(JSON.stringify(r.body)).not.toContain('Wild dog');
    }
    for (const who of [ada, hana]) {
      const r = await who.call('PATCH', `/api/settings/${TALENT_MATRIX_SETTING}`, { value: 'hacked' });
      expect(r.status).toBe(403);
    }
    const rows = await settingRows();
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows[0].value)).toContain('Wild dog');
  });
});
