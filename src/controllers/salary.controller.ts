import { incrementsByTeacher } from '../services/seniority.service.js';
import { SENIORITY_LABEL, monthlyHoursOf, seniorityPay } from '../services/seniority.logic.js';
import { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db, pool } from '../db/client.js';
import { positions, departments, levelIncentives, teachers, teacherAllowances, allowanceTypes, careerRecords, careerMissions, systemSettings, sopCategoryPositions } from '../db/schema.js';
import { computeMonthlyPayroll, computeTeacherWeightsByMonth, isTeacherActiveInMonth } from '../services/payroll.service.js';
import { reportingProblem, type DepartmentHeads } from '../services/orgStructure.logic.js';
import { payRangeProblem } from '../services/payRange.logic.js';
import { accessRoleProblem } from '../services/accessRoles.service.js';
import { isAdminRole } from '../middlewares/auth.middleware.js';
import { seesPayroll } from '../middlewares/teamAccess.middleware.js';
import { positionWithoutPay } from '../services/positionPay.logic.js';
import { withoutOnboardingLists, withoutTeachingSetUp } from './staffRecordAccess.js';

/** Every position's place in the organisation (for the reporting-line rules). */
const orgPositions = () => db.select({ positionId: positions.positionId, reportsToPositionId: positions.reportsToPositionId, departmentId: positions.departmentId, titleWeight: positions.titleWeight }).from(positions);
/** Each department's head position. */
const departmentHeads = async (): Promise<DepartmentHeads> => new Map((await db.select({ id: departments.departmentId, head: departments.headPositionId }).from(departments)).map(d => [d.id, d.head]));
/** The management departments (other departments' heads report into them). */
const managementDepartments = async () => new Set((await db.select({ id: departments.departmentId, m: departments.isManagement }).from(departments)).filter(d => d.m).map(d => d.id));

// Snapshot helper — "is the teacher active this calendar month?"
function isTeacherActiveNow(t: { isActive: boolean; createdAt: Date | string | null; resignedAt: Date | string | null }): boolean {
  const now = new Date();
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
  const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
  return isTeacherActiveInMonth(t, startOfMonth, endOfMonth);
}

// ── Departments ──────────────────────────────────────────────────────────────

export async function getDepartments(_req: Request, res: Response): Promise<void> {
  const rows = await db.select().from(departments).orderBy(departments.sortOrder);
  res.json(rows);
}

const upsertDepartmentSchema = z.object({
  name: z.string().min(1),
  sortOrder: z.number().int().min(0).optional(),
  hasCareerPath: z.boolean().optional(),
  // Organisational structure: the department's head position (reports outside the department).
  headPositionId: z.string().max(10).nullable().optional(),
  // Management department: other departments' heads report into it.
  isManagement: z.boolean().optional(),
});

export async function upsertDepartment(req: Request, res: Response): Promise<void> {
  const { departmentId } = req.params;
  if (!departmentId || departmentId.length > 20) {
    res.status(400).json({ message: 'Invalid departmentId' });
    return;
  }
  const parsed = upsertDepartmentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  if (parsed.data.headPositionId) {
    const [head] = await db.select({ departmentId: positions.departmentId }).from(positions).where(eq(positions.positionId, parsed.data.headPositionId));
    if (!head || head.departmentId !== departmentId) { res.status(400).json({ message: 'The head has to be a position in this department.' }); return; }
  }
  const now = new Date();
  const [existing] = await db.select().from(departments).where(eq(departments.departmentId, departmentId));
  if (existing) {
    await db.update(departments).set({ ...parsed.data, updatedAt: now }).where(eq(departments.departmentId, departmentId));
  } else {
    await db.insert(departments).values({
      departmentId,
      name: parsed.data.name,
      sortOrder: parsed.data.sortOrder ?? 0,
      hasCareerPath: parsed.data.hasCareerPath ?? true,
      createdAt: now,
      updatedAt: now,
    });
  }
  const [updated] = await db.select().from(departments).where(eq(departments.departmentId, departmentId));
  res.json(updated);
}

export async function deleteDepartment(req: Request, res: Response): Promise<void> {
  const { departmentId } = req.params;
  const [usage] = await db.select({ count: sql<number>`COUNT(*)` }).from(positions).where(eq(positions.departmentId, departmentId));
  if (usage && usage.count > 0) {
    res.status(409).json({ message: `Cannot delete — ${usage.count} position(s) assigned to this department` });
    return;
  }
  await db.delete(departments).where(eq(departments.departmentId, departmentId));
  res.json({ ok: true });
}

// ── Positions ────────────────────────────────────────────────────────────────

/**
 * Every position, for every signed-in person (pickers, recruitment, career). The salary, pay range and access role only
 * for whoever may read school-wide pay (seesPayroll); everyone else gets the rest of each row.
 */
export async function getPositions(req: Request, res: Response): Promise<void> {
  // positionId breaks ties, so lists and messages name positions in one order (appraisal clash words match the server).
  const rows = await db.select().from(positions).orderBy(positions.sortOrder, positions.positionId);
  res.json(await seesPayroll(req) ? rows : rows.map(positionWithoutPay));
}

const upsertPositionSchema = z.object({
  name: z.string().min(1),
  // Up to 2 decimals, e.g. 1.25.
  titleWeight: z.number().min(0).refine(n => Math.round(n * 100) === n * 100 || Math.abs(Math.round(n * 100) - n * 100) < 1e-9, 'Title weight can have at most 2 decimals.'),
  basicSalary: z.number().min(0),
  // Total pay range (basic + allowances + incentives); both or neither.
  payRangeMin: z.number().min(0).nullable().optional(),
  payRangeMax: z.number().min(0).nullable().optional(),
  maxLevel: z.number().int().min(0).max(10),
  sortOrder: z.number().int().min(0).optional(),
  inCareerProgression: z.boolean().optional(),
  badgeUrl: z.string().max(500).nullable().optional(),
  starColor: z.string().max(20).nullable().optional(),
  description: z.string().nullable().optional(),
  roleFocus: z.string().max(191).nullable().optional(),
  departmentId: z.string().max(20).nullable().optional(),
  authRoleId: z.string().max(36).nullable().optional(),
  reportsToPositionId: z.string().max(10).nullable().optional(),
});

/** A position's access role grants app access, so changing it is an Admin's call; leaving it out or as it is isn't a change. */
function changesAccessRole(sent: string | null | undefined, current: string | null | undefined): boolean {
  return sent !== undefined && sent !== (current ?? null);
}

export async function upsertPosition(req: Request, res: Response): Promise<void> {
  const { positionId } = req.params;
  if (!positionId || positionId.length > 10) {
    res.status(400).json({ message: 'Invalid positionId' });
    return;
  }
  const parsed = upsertPositionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const [existing] = await db.select().from(positions).where(eq(positions.positionId, positionId));
  if (changesAccessRole(parsed.data.authRoleId, existing?.authRoleId) && !isAdminRole(req.user?.role)) {
    res.status(403).json({ message: 'Only an Admin can change which access role a position gives.' });
    return;
  }
  const roleProblem = await accessRoleProblem(parsed.data.authRoleId);
  if (roleProblem) { res.status(400).json({ message: roleProblem }); return; }
  if (parsed.data.payRangeMin !== undefined || parsed.data.payRangeMax !== undefined) {
    const problem = payRangeProblem(parsed.data.payRangeMin ?? null, parsed.data.payRangeMax ?? null);
    if (problem) { res.status(400).json({ message: problem }); return; }
  }
  if (parsed.data.reportsToPositionId !== undefined) {
    const self = { positionId, departmentId: parsed.data.departmentId ?? null, titleWeight: parsed.data.titleWeight };
    const problem = reportingProblem(await orgPositions(), await departmentHeads(), self, parsed.data.reportsToPositionId ?? null, await managementDepartments());
    if (problem) { res.status(400).json({ message: problem }); return; }
  }
  const now = new Date();
  if (existing) {
    await db.update(positions).set({ ...parsed.data, updatedAt: now }).where(eq(positions.positionId, positionId));
  } else {
    await db.insert(positions).values({
      positionId,
      name: parsed.data.name,
      titleWeight: parsed.data.titleWeight,
      basicSalary: parsed.data.basicSalary,
      payRangeMin: parsed.data.payRangeMin ?? null,
      payRangeMax: parsed.data.payRangeMax ?? null,
      maxLevel: parsed.data.maxLevel,
      sortOrder: parsed.data.sortOrder ?? 0,
      inCareerProgression: parsed.data.inCareerProgression ?? true,
      badgeUrl: parsed.data.badgeUrl ?? null,
      starColor: parsed.data.starColor ?? null,
      description: parsed.data.description ?? null,
      roleFocus: parsed.data.roleFocus ?? null,
      departmentId: parsed.data.departmentId ?? null,
      authRoleId: parsed.data.authRoleId ?? null,
      reportsToPositionId: parsed.data.reportsToPositionId ?? null,
      createdAt: now,
      updatedAt: now,
    });
  }
  const [updated] = await db.select().from(positions).where(eq(positions.positionId, positionId));
  res.json(updated);
}

export async function deletePosition(req: Request, res: Response): Promise<void> {
  const { positionId } = req.params;
  // Check if any teachers use this position
  const [usage] = await db.select({ count: sql<number>`COUNT(*)` }).from(teachers).where(eq(teachers.positionId, positionId));
  if (usage && usage.count > 0) {
    res.status(409).json({ message: `Cannot delete — ${usage.count} teacher(s) assigned to this position` });
    return;
  }
  await db.delete(levelIncentives).where(eq(levelIncentives.positionId, positionId));
  // It drops off every guide category's "who can see it" (ADR 0076).
  await db.delete(sopCategoryPositions).where(eq(sopCategoryPositions.positionId, positionId));
  // Soft-delete career missions for this position so historical teacher
  // progress rows can still resolve the mission name. New listings filter
  // out missions where deletedAt is set.
  await db.update(careerMissions)
    .set({ deletedAt: new Date(), updatedAt: new Date() })
    .where(eq(careerMissions.positionId, positionId));
  await db.delete(positions).where(eq(positions.positionId, positionId));
  res.json({ ok: true });
}

// ── Level Incentives ─────────────────────────────────────────────────────────

export async function getLevelIncentives(_req: Request, res: Response): Promise<void> {
  const rows = await db.select().from(levelIncentives);
  res.json(rows);
}

const upsertMatrixSchema = z.object({
  matrix: z.array(z.object({
    positionId: z.string().min(1),
    level: z.number().int().min(0).max(10),
    amount: z.number().min(0),
  })),
});

export async function upsertLevelIncentives(req: Request, res: Response): Promise<void> {
  const parsed = upsertMatrixSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const now = new Date();
  // Fetch existing to decide insert vs update
  const existing = await db.select().from(levelIncentives);
  const existingMap = new Map(existing.map(r => [`${r.positionId}|${r.level}`, r]));

  for (const entry of parsed.data.matrix) {
    const key = `${entry.positionId}|${entry.level}`;
    const ex = existingMap.get(key);
    if (ex) {
      if (ex.amount !== entry.amount) {
        await db.update(levelIncentives).set({ amount: entry.amount, updatedAt: now }).where(eq(levelIncentives.id, ex.id));
      }
    } else {
      await db.insert(levelIncentives).values({
        id: randomUUID(),
        positionId: entry.positionId,
        level: entry.level,
        amount: entry.amount,
        updatedAt: now,
      });
    }
  }
  const updated = await db.select().from(levelIncentives);
  res.json(updated);
}

// ── Teachers with salary calculation ─────────────────────────────────────────

// ── Payroll by month ─────────────────────────────────────────────────────────

export async function getPayrollByMonth(req: Request, res: Response): Promise<void> {
  const year = Number(req.query.year) || new Date().getFullYear();
  const result = await computeMonthlyPayroll(year);
  const months = result.months.map(m => ({
    month: m.month,
    total: Math.round(m.staffCost),
    teacherCount: m.teacherCount,
    isForecast: m.isForecast,
    byDepartment: m.byDepartment.map(d => ({ ...d, staffCost: Math.round(d.staffCost) })),
  }));
  const annualTotal = months.reduce((sum, m) => sum + m.total, 0);
  const actualTotal = months.filter(m => !m.isForecast).reduce((sum, m) => sum + m.total, 0);
  const forecastTotal = months.filter(m => m.isForecast).reduce((sum, m) => sum + m.total, 0);
  res.json({ year: result.year, months, annualTotal, actualTotal, forecastTotal, currentMonthIdx: result.currentMonthIdx });
}

// ── Employer Contributions ───────────────────────────────────────────────────

export async function getEmployerContributions(_req: Request, res: Response): Promise<void> {
  const settingRows = await db.select().from(systemSettings);
  const settingMap = new Map(settingRows.map(r => [r.key, r.value]));
  const get = (key: string, def: number | boolean) => { const v = settingMap.get(key); return (v !== undefined && v !== null ? v : def) as any; };

  const epfEnabled   = get('epf_enabled', true) as boolean;
  const epfRateBelow = get('epf_rate_below', 13) as number;
  const epfRateAbove = get('epf_rate_above', 12) as number;
  const epfThreshold = get('epf_threshold', 5000) as number;
  const socsoEnabled = get('socso_enabled', true) as boolean;
  const socsoRate    = get('socso_rate', 1.75) as number;
  const socsoCeiling = get('socso_ceiling', 4000) as number;
  const eisEnabled   = get('eis_enabled', true) as boolean;
  const eisRate      = get('eis_rate', 0.4) as number;
  const eisCeiling   = get('eis_ceiling', 4000) as number;

  // Fetch teachers — fall back to safe raw query if new columns don't exist yet in DB
  let allTeachers: (typeof teachers.$inferSelect)[];
  try {
    allTeachers = await db.select().from(teachers).then(rows => rows.filter(isTeacherActiveNow));
  } catch (e: any) {
    if (e.code === 'ER_BAD_FIELD_ERROR') {
      const [rows] = await pool.execute<any[]>(
        `SELECT id, name, positionId, level, isActive, isFixedSalary, fixedSalaryAmount,
                salaryType, hourlyRate, workStartMinute, workEndMinute, workDays,
                createdAt, resignedAt
         FROM Teacher`
      );
      allTeachers = rows
        .map((r: any) => ({
          ...r,
          isActive: !!r.isActive,
          isFixedSalary: !!r.isFixedSalary,
          workDays: typeof r.workDays === 'string' ? JSON.parse(r.workDays) : r.workDays,
          hasEpf: true,
          hasSocso: true,
          hasEis: true,
        }))
        .filter(isTeacherActiveNow);
    } else {
      throw e;
    }
  }

  const seniority = await incrementsByTeacher();
  const [allPositions, allIncentives, allAllowances, allCareerRecords] = await Promise.all([
    db.select().from(positions),
    db.select().from(levelIncentives),
    db.select().from(teacherAllowances),
    db.select().from(careerRecords),
  ]);

  const posMap = new Map(allPositions.map(p => [p.positionId, p]));
  const incMap = new Map(allIncentives.map(i => [`${i.positionId}|${i.level}`, i.amount]));
  const allowMap = new Map<string, number>();
  for (const a of allAllowances) allowMap.set(a.teacherId, (allowMap.get(a.teacherId) ?? 0) + a.amount);

  const careerByTeacher = new Map<string, typeof allCareerRecords>();
  for (const rec of allCareerRecords) {
    const list = careerByTeacher.get(rec.teacherId) ?? [];
    list.push(rec);
    careerByTeacher.set(rec.teacherId, list);
  }
  for (const list of careerByTeacher.values()) list.sort((a, b) => new Date(b.effectiveDate).getTime() - new Date(a.effectiveDate).getTime());

  const now = new Date();
  const getCareer = (id: string) => {
    for (const rec of (careerByTeacher.get(id) ?? [])) if (new Date(rec.effectiveDate) <= now) return rec;
    return null;
  };

  let totalEpf = 0, totalSocso = 0, totalEis = 0;
  for (const t of allTeachers) {
    const totalAllowances = (allowMap.get(t.id) ?? 0) + seniorityPay(t as never, seniority.get(t.id) ?? [], now);
    const salaryType = t.salaryType ?? (t.isFixedSalary ? 'fixed' : 'formula');
    let salary = 0;
    if (salaryType === 'hourly' && t.hourlyRate != null) {
      salary = t.hourlyRate * monthlyHoursOf(t as never) + totalAllowances;
    } else if (salaryType === 'fixed' && t.fixedSalaryAmount != null) {
      salary = t.fixedSalaryAmount + totalAllowances;
    } else {
      const career = getCareer(t.id);
      const posId = career?.positionId ?? t.positionId;
      const level = career?.level ?? t.level ?? 0;
      if (posId) salary = (posMap.get(posId)?.basicSalary ?? 0) + (incMap.get(`${posId}|${level}`) ?? 0) + totalAllowances;
    }
    if (epfEnabled   && t.hasEpf)   totalEpf   += salary <= epfThreshold ? salary * epfRateBelow / 100 : salary * epfRateAbove / 100;
    if (socsoEnabled && t.hasSocso) totalSocso += Math.min(salary, socsoCeiling) * socsoRate / 100;
    if (eisEnabled   && t.hasEis)   totalEis   += Math.min(salary, eisCeiling) * eisRate / 100;
  }

  res.json({
    total: Math.round((totalEpf + totalSocso + totalEis) * 100) / 100,
    epf:   Math.round(totalEpf   * 100) / 100,
    socso: Math.round(totalSocso * 100) / 100,
    eis:   Math.round(totalEis   * 100) / 100,
  });
}

// ── Teacher title weight by month ────────────────────────────────────────────

export async function getTeacherWeightsByMonth(req: Request, res: Response): Promise<void> {
  const year = Number(req.query.year) || new Date().getFullYear();
  const result = await computeTeacherWeightsByMonth(year);
  res.json(result);
}

/** Each staff member's pay as configured (basic, level incentive, allowances) — everyone, or just one. */
async function teachersWithSalary(onlyTeacherId?: string) {
  const seniority = await incrementsByTeacher();
  const [allTeachers, allPositions, allIncentives, allAllowances, allTypes, allCareerRecords] = await Promise.all([
    db.select().from(teachers),
    db.select().from(positions),
    db.select().from(levelIncentives),
    db.select().from(teacherAllowances),
    db.select().from(allowanceTypes).orderBy(allowanceTypes.sortOrder),
    db.select().from(careerRecords),
  ]);

  const posMap = new Map(allPositions.map(p => [p.positionId, p]));
  const incMap = new Map(allIncentives.map(i => [`${i.positionId}|${i.level}`, i.amount]));
  const typeMap = new Map(allTypes.map(t => [t.id, t]));

  // Build career record map for current effective position lookup
  const careerByTeacher = new Map<string, typeof allCareerRecords>();
  for (const rec of allCareerRecords) {
    const list = careerByTeacher.get(rec.teacherId) ?? [];
    list.push(rec);
    careerByTeacher.set(rec.teacherId, list);
  }
  for (const list of careerByTeacher.values()) {
    list.sort((a, b) => new Date(b.effectiveDate).getTime() - new Date(a.effectiveDate).getTime());
  }
  const now = new Date();
  const getEffectiveCareer = (teacherId: string) => {
    const records = careerByTeacher.get(teacherId);
    if (!records) return null;
    for (const rec of records) {
      if (new Date(rec.effectiveDate) <= now) return rec;
    }
    return null;
  };

  // Group allowances by teacher. Carry icon + isGuaranteed + parentId
  // through so the Compensation page can render each card using the
  // admin-configured visuals and roll children up under their parent
  // category.
  const teacherAllowanceMap = new Map<string, Array<{ typeId: string; typeName: string; amount: number; icon: string; isGuaranteed: boolean; parentId: string | null }>>();
  for (const a of allAllowances) {
    const list = teacherAllowanceMap.get(a.teacherId) ?? [];
    const type = typeMap.get(a.allowanceTypeId);
    list.push({
      typeId: a.allowanceTypeId,
      typeName: type?.name ?? 'Unknown',
      amount: a.amount,
      icon: type?.icon ?? 'gift',
      isGuaranteed: type?.isGuaranteed ?? true,
      parentId: type?.parentId ?? null,
    });
    teacherAllowanceMap.set(a.teacherId, list);
  }

  const result = allTeachers
    // Visible = currently employed or scheduled to resign in the future.
    // Deliberately broader than isTeacherActiveNow: a teacher hired with a
    // future join date should still show their configured salary (so the
    // admin can see the hire went through correctly) — they're just not
    // counted in *this month's* payroll cost yet, which is what
    // `activeThisMonth` below is for.
    .filter(t => t.isActive || !!t.resignedAt)
    .filter(t => !onlyTeacherId || t.id === onlyTeacherId)
    .map(t => {
      // Seniority wages this month (BR-STAFF-38..50): its own named line — for HR and for the person themselves.
      const senior = seniorityPay(t, seniority.get(t.id) ?? [], new Date());
      const allowances = [
        ...(teacherAllowanceMap.get(t.id) ?? []),
        ...(senior > 0 ? [{ typeId: 'seniority-wages', typeName: SENIORITY_LABEL, amount: senior, icon: 'medal', isGuaranteed: true, parentId: null }] : []),
      ];
      const totalAllowances = allowances.reduce((s, a) => s + a.amount, 0);

      let calculatedSalary = 0;
      let breakdown: { basic: number; levelIncentive: number; allowances: typeof allowances; totalAllowances: number } | null = null;

      const salaryType = t.salaryType ?? (t.isFixedSalary ? 'fixed' : 'formula');

      // Resolve career-record-aware position/level (used for formula salary and position display)
      const career = getEffectiveCareer(t.id);
      const effectivePositionId = career?.positionId ?? t.positionId ?? null;
      const effectiveLevel = career?.level ?? t.level ?? 0;

      if (salaryType === 'hourly' && t.hourlyRate != null) {
        // Calculate monthly hours from schedule (minus 1 hour lunch break if 6+ hour day)
        const basic = t.hourlyRate * monthlyHoursOf(t);
        calculatedSalary = basic + totalAllowances;
        breakdown = { basic, levelIncentive: 0, allowances, totalAllowances };
      } else if (salaryType === 'fixed' && t.fixedSalaryAmount != null) {
        calculatedSalary = t.fixedSalaryAmount + totalAllowances;
        breakdown = { basic: t.fixedSalaryAmount, levelIncentive: 0, allowances, totalAllowances };
      } else if (effectivePositionId) {
        const pos = posMap.get(effectivePositionId);
        const basic = pos?.basicSalary ?? 0;
        const levelInc = incMap.get(`${effectivePositionId}|${effectiveLevel}`) ?? 0;
        calculatedSalary = basic + levelInc + totalAllowances;
        breakdown = { basic, levelIncentive: levelInc, allowances, totalAllowances };
      }

      // Not the teaching set-up: that's planners' only (ADR 0051), and pay doesn't use it — nor the lunch break (ADR 0053).
      const { lunchBreakMinutes: _lunch, ...payRow } = withoutTeachingSetUp(withoutOnboardingLists(t));
      return {
        ...payRow,
        level: effectiveLevel,
        positionId: effectivePositionId,
        position: effectivePositionId ? posMap.get(effectivePositionId) ?? null : null,
        calculatedSalary,
        breakdown,
        // Whether this teacher counts toward *this* calendar month's actual
        // payroll (join date has arrived, resignation hasn't). Consumers
        // that sum calculatedSalary into a real cost total must filter on
        // this first — calculatedSalary itself is just "what's configured".
        activeThisMonth: isTeacherActiveNow(t),
      };
    });
  return result;
}

export async function getTeachersWithSalary(_req: Request, res: Response): Promise<void> {
  res.json(await teachersWithSalary());
}

/**
 * One staff member's own pay record — for their Pay tab (the whole staff list
 * is HR / Finance / Analysis only). Their own, or HR: see the route.
 */
export async function getTeacherSalary(req: Request, res: Response): Promise<void> {
  const [one] = await teachersWithSalary(req.params.teacherId);
  if (!one) { res.status(404).json({ message: 'Staff member not found' }); return; }
  res.json(one);
}


const reportsToSchema = z.object({ reportsToPositionId: z.string().max(10).nullable() });

/** Settings → HR Planning: set only who a position reports to (the org chart's lines). Admins only. */
export async function setPositionReportsTo(req: Request, res: Response): Promise<void> {
  const parsed = reportsToSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Validation error', errors: parsed.error.issues }); return; }
  const { positionId } = req.params;
  const all = await orgPositions();
  const self = all.find(p => p.positionId === positionId);
  if (!self) { res.status(404).json({ message: 'Position not found' }); return; }
  const parentId = parsed.data.reportsToPositionId ?? null;
  const problem = reportingProblem(all, await departmentHeads(), self, parentId, await managementDepartments());
  if (problem) { res.status(400).json({ message: problem }); return; }
  await db.update(positions).set({ reportsToPositionId: parentId, updatedAt: new Date() }).where(eq(positions.positionId, positionId));
  const [updated] = await db.select().from(positions).where(eq(positions.positionId, positionId));
  res.json(updated);
}
