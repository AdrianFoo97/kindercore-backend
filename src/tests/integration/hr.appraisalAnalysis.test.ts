import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  appraisalAssignments, appraisalCriteria, appraisalCriterionPoints, appraisalLogs, appraisalScores, appraisalSections, appraisalStagePositions,
  appraisalStages, appraisalTemplates, appraisals, authRoleModules, authRoleViews, authRoles, positions, teachers, users,
} from '../../db/schema.js';
import { getAnalysisForms, getAppraisalXY } from '../../controllers/appraisal-analysis.controller.js';
import { SEE_ALL_STAFF_VIEW } from '../../services/performanceScope.service.js';
import { activateTemplate, createTemplate, setFamilyPositions } from '../../services/appraisalTemplates.service.js';
import { currentMalaysiaMonth } from '../../services/appraisal.service.js';
import { resetTables } from './testDb.js';
import { reqWith, res } from './http.js';
import { activeUser } from '../fixtures/users.js';

// HRMS → Appraisal analysis with real appraisals on a real form: two sections on
// an X–Y grid, worked out the one way appraisals are scored, for only the staff
// the asker may see. Real handlers, test database.
//
// Sam (HR module, his team only) ← Tina ← Ben. Zed reports to nobody. Hana sees everyone.

const NOW = new Date('2026-11-01T00:00:00Z');
const SAM = { id: 'u-sam', email: 'sam@kindertech.test', role: 'USER', teacherId: 't-sam' };
const HANA = { id: 'u-hana', email: 'hana@kindertech.test', role: 'USER', teacherId: null };
type Caller = typeof SAM | typeof HANA;

const call = async (handler: (rq: any, rs: any) => Promise<void>, user: Caller, query: Record<string, string> = {}) => {
  const r = res();
  const req = reqWith({ user }) as any;
  req.query = query;
  await handler(req, r);
  return r;
};
const staff = (id: string, name: string, reportsToTeacherId: string | null = null) =>
  ({ id, name, color: '#7c3aed', positionId: 'EI', reportsToTeacherId, isActive: true, createdAt: NOW, updatedAt: NOW });

let templateId = '';
let teaching = '', teamwork = '';
// An appraisal `monthsAgo` before this month, COMPLETED unless said otherwise, with each section's one criterion scored (0–100).
const appraised = async (id: string, teacherId: string, monthsAgo: number, teach: number, team: number, status: 'COMPLETED' | 'IN_PROGRESS' = 'COMPLETED') => {
  const now = currentMalaysiaMonth();
  const n = now.year * 12 + now.month - monthsAgo;
  await db.insert(appraisals).values({ id, teacherId, templateId, periodYear: Math.floor(n / 12), periodMonth: n % 12, status, createdAt: NOW, updatedAt: NOW });
  await db.insert(appraisalScores).values([
    { id: `${id}-a`, appraisalId: id, criterionId: teaching, rawValue: teach },
    { id: `${id}-b`, appraisalId: id, criterionId: teamwork, rawValue: team },
  ]);
};

beforeEach(async () => {
  await resetTables(appraisalLogs, appraisalScores, appraisals, appraisalAssignments, appraisalStagePositions, appraisalStages,
    appraisalCriterionPoints, appraisalCriteria, appraisalSections, appraisalTemplates, users, authRoleViews, authRoleModules, authRoles, teachers, positions);
  await db.insert(positions).values({ positionId: 'EI', name: 'Junior EI', createdAt: NOW, updatedAt: NOW });
  await db.insert(teachers).values([staff('t-sam', 'Sam'), staff('t-tina', 'Tina', 't-sam'), staff('t-ben', 'Ben', 't-tina'), staff('t-zed', 'Zed')]);
  await db.insert(authRoles).values([{ id: 'role-sup', name: 'Supervisor', createdAt: NOW, updatedAt: NOW }, { id: 'role-hr', name: 'HR officer', createdAt: NOW, updatedAt: NOW }]);
  await db.insert(authRoleModules).values([
    { id: 'arm-sup', authRoleId: 'role-sup', module: 'HR', createdAt: NOW },
    { id: 'arm-hr', authRoleId: 'role-hr', module: 'HR', createdAt: NOW },
  ]);
  await db.insert(authRoleViews).values({ id: 'arv-hr', authRoleId: 'role-hr', view: SEE_ALL_STAFF_VIEW, createdAt: NOW });
  await db.insert(users).values([
    await activeUser({ id: SAM.id, email: SAM.email, name: 'Sam', role: 'USER', teacherId: 't-sam', authRoleId: 'role-sup' }),
    await activeUser({ id: HANA.id, email: HANA.email, name: 'Hana', role: 'USER', authRoleId: 'role-hr' }),
  ]);
  templateId = await createTemplate({
    name: 'Monthly EI appraisal', description: null, frequency: 'MONTHLY', missingPolicy: 'REQUIRE_ALL',
    sections: [
      { name: 'Teaching', weight: 50, criteria: [{ name: 'Lesson delivery', description: null, weight: 100, inputType: 'PERCENT', scaleConfig: null, points: [] }] },
      { name: 'Teamwork', weight: 50, criteria: [{ name: 'Helps others', description: null, weight: 100, inputType: 'PERCENT', scaleConfig: null, points: [] }] },
    ],
    stages: [{ name: 'Assessed by', kind: 'ASSESS', scope: 'ANYONE', positionIds: ['EI'] }],
  });
  await setFamilyPositions(templateId, ['EI']);
  await activateTemplate(templateId);
  teaching = (await db.select().from(appraisalCriteria).where(eq(appraisalCriteria.name, 'Lesson delivery')))[0].id;
  teamwork = (await db.select().from(appraisalCriteria).where(eq(appraisalCriteria.name, 'Helps others')))[0].id;
  await appraised('a-tina-1', 't-tina', 1, 60, 100);
  await appraised('a-tina-0', 't-tina', 0, 90, 30);
  await appraised('a-ben-0', 't-ben', 0, 40, 80);
  await appraised('a-zed-0', 't-zed', 0, 70, 70);
  await appraised('a-zed-open', 't-zed', -1, 0, 0, 'IN_PROGRESS'); // not finished (next month's, newest of all) — never counts
});
afterAll(async () => { await pool.end(); });

const grid = (r: { body: { points: { name: string; x: number; y: number }[] } }) => r.body.points.map(p => `${p.name} ${p.x},${p.y}`);

describe('Appraisal analysis — two sections on a grid', () => {
  it('lists the forms with completed appraisals and the sections that can go on each axis', async () => {
    const r = await call(getAnalysisForms, HANA);
    expect(r.body).toEqual([{ familyId: templateId, name: 'Monthly EI appraisal', sections: ['Teaching', 'Teamwork'] }]);
  });

  it('places everyone by their latest completed appraisal — an unfinished one never counts', async () => {
    const r = await call(getAppraisalXY, HANA, { familyId: templateId, x: 'Teaching', y: 'Teamwork', period: 'latest' });
    expect(grid(r)).toEqual(['Ben 40,80', 'Tina 90,30', 'Zed 70,70']);
    expect(r.body.points.find((p: { name: string }) => p.name === 'Tina').appraisalId).toBe('a-tina-0');
  });

  it('averages the last 12 months when asked', async () => {
    const r = await call(getAppraisalXY, HANA, { familyId: templateId, x: 'Teaching', y: 'Teamwork', period: 'year' });
    expect(grid(r)).toContain('Tina 75,65');
  });

  it('shows a team lead only their own team — never someone outside it', async () => {
    const r = await call(getAppraisalXY, SAM, { familyId: templateId, x: 'Teaching', y: 'Teamwork' });
    expect(grid(r)).toEqual(['Ben 40,80', 'Tina 90,30']);
  });

  it('refuses the same section on both axes, or no form', async () => {
    expect((await call(getAppraisalXY, HANA, { familyId: templateId, x: 'Teaching', y: 'Teaching' })).statusCode).toBe(400);
    expect((await call(getAppraisalXY, HANA, { x: 'Teaching', y: 'Teamwork' })).statusCode).toBe(400);
  });
});
