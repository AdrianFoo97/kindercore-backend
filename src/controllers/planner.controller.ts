import { randomUUID } from 'crypto';
import { Request, Response } from 'express';
import { z } from 'zod';
import { and, eq, desc, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { isAdminRole, resolveGrants } from '../middlewares/auth.middleware.js';
import { ALL_STAFF, OUTSIDE_TEAM, SEE_PAY_VIEW, inStaffScope, staffScopeFor } from '../services/performanceScope.service.js';
import { teachers, classrooms, subjects, plannerTasks, plannerTaskCategories, scheduleBlocks, savedTimetables, careerRecords, positions, departments } from '../db/schema.js';
import { FALLBACK_TASK_COLOR, selectTasks } from '../services/planner/taskCategories.service.js';
import { freshStaffChecklists } from '../services/staffOnboarding.service.js';
import { managerChainOf } from '../services/appraisalScoring.service.js';
import { copyBranch, readBranches } from '../services/branches.service.js';
import { WeekClashError, applyBlockChanges, checkBlock, replaceBranchWeek, runAutoPlan, swapBlocks, toPlanBlock, weekBlocks, type BlockData } from '../services/planner/planner.service.js';
import { activateDueTimetables, publishTimetable as publishTimetableNow, unpublishTimetable as unpublishTimetableNow } from '../services/planner/publishing.service.js';
import { MAX_AT_ONCE, MAX_LESSONS_PER_DAY, MAX_LUNCH_MINUTES, MAX_TIME_WINDOWS, MAX_TASKS_PER_DAY, MAX_TASKS_PER_WEEK } from '../services/planner/rules.logic.js';
import { overlaps, teachersOn } from '../services/planner/rules.logic.js';
import { personReportsToProblem } from '../services/orgStructure.logic.js';
import { savedFingerprint, weekFingerprint } from '../services/planner/workingCopyMatch.logic.js';

// ══════════════════════════════════════════════════════════════════════════════
// TEACHERS
// ══════════════════════════════════════════════════════════════════════════════

// ── Who may see / change what on a staff record ───────────────────────────
// The Teacher row carries pay (salary, rate, EPF…) and personal data
// (phone, date of birth). The teacher app and the Tools planner both read
// and write this resource, so access is narrowed here, field by field:
//  • full rows   → Admin, Tools / Finance / Analysis staff, and HR for their
//    team (everyone with Whole-school HR); everyone else gets colleagues'
//    name + colour only, plus their own full row.
//  • pay fields  → only Admin, Finance, Analysis or "See pay & salaries".
//  • personal edits → HR for their team; pay edits also need "See pay & salaries".
const FULL_ROW_MODULES = ['TOOLS', 'FINANCE', 'ANALYSIS'];
const PAY_MODULES = ['FINANCE', 'ANALYSIS'];
/** Pay on the staff record — hidden from anyone who can't see pay. */
export const PAY_TEACHER_FIELDS = [
  'isFixedSalary', 'fixedSalaryAmount', 'salaryType', 'hourlyRate',
  'excludeFromProfitShare', 'excludeFromStaffCost', 'overrideProfitShareWeight', 'customProfitShareWeight',
  'hasEpf', 'hasSocso', 'hasEis',
] as const;
/** Changing these changes someone's pay (position and level set the salary). */
const PAY_EDIT_FIELDS: readonly string[] = [...PAY_TEACHER_FIELDS, 'positionId', 'level'];
/** A teacher's working days and hours. */
export const WORK_HOURS_FIELDS = ['workStartMinute', 'workEndMinute', 'workDays'] as const;

export const HR_ONLY_TEACHER_FIELDS = [
  'positionId', 'level', 'isFixedSalary', 'fixedSalaryAmount', 'salaryType', 'hourlyRate',
  'excludeFromProfitShare', 'excludeFromStaffCost', 'overrideProfitShareWeight', 'customProfitShareWeight',
  'hasEpf', 'hasSocso', 'hasEis', 'isActive', 'resignedAt', 'createdAt', 'phone', 'dob',
  // Who they report to decides who may appraise them — HR's call.
  'reportsToTeacherId',
  // Full- / part-time is their contract — and part-time weights profit share (payroll.service), so it changes pay.
  'employmentType',
  // Working days and hours are their contract and set hourly pay (payroll.service) — HR only, never the Planner (BR-PLAN-31).
  ...WORK_HOURS_FIELDS,
] as const;

/** What this person may see across staff records. */
async function staffViewOf(req: Request) {
  const user = { id: req.user!.id, role: req.user!.role, teacherId: req.user!.teacherId ?? null };
  if (isAdminRole(user.role)) return { fullRow: () => true, pay: true, hr: true, scope: ALL_STAFF };
  const grants = await resolveGrants(user.id);
  const has = (m: string) => grants.modules.has(m);
  const hr = has('HR');
  const scope = hr ? await staffScopeFor(user) : { all: false, teacherIds: new Set<string>() };
  const wide = FULL_ROW_MODULES.some(has);
  return {
    fullRow: (id: string) => wide || id === user.teacherId || (hr && inStaffScope(scope, id)),
    pay: PAY_MODULES.some(has) || grants.views.has(SEE_PAY_VIEW),
    hr,
    scope,
  };
}

function withoutPay<T extends Record<string, unknown>>(row: T): T {
  const copy: Record<string, unknown> = { ...row };
  for (const f of PAY_TEACHER_FIELDS) delete copy[f];
  return copy as T;
}

/** A list as a set: order doesn't matter, and empty is the same as none. Stored lists may come back as JSON text. */
function comparableList(v: unknown): string | null | undefined {
  let x = v;
  if (typeof x === 'string' && x.startsWith('[')) { try { x = JSON.parse(x); } catch { return undefined; } }
  if (!Array.isArray(x)) return undefined;
  return x.length ? JSON.stringify([...x].map(String).sort()) : null;
}

/** Comparable form: dates by calendar day, lists by their contents (a re-sent unchanged list isn't a change), everything else as-is. */
function comparable(v: unknown): unknown {
  if (v === undefined || v === null || v === '') return null;
  const list = comparableList(v);
  if (list !== undefined) return list;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  return v;
}

// mysql2 occasionally returns `json(...)` columns as raw strings (driver/version
// dependent). Normalize at the API boundary so the frontend always gets arrays.
const parseJson = (v: unknown) => (typeof v === 'string' ? JSON.parse(v) : v);
function normalizeTeacher<T extends Record<string, any>>(row: T): T {
  return {
    ...row,
    workDays: parseJson(row.workDays),
    allowedSubjectIds: parseJson(row.allowedSubjectIds),
    allowedClassroomIds: parseJson(row.allowedClassroomIds),
    branchIds: parseJson(row.branchIds),
  };
}

export async function getTeachers(req: Request, res: Response): Promise<void> {
  const rows = (await db.select().from(teachers).orderBy(teachers.name)).map(normalizeTeacher);
  const view = await staffViewOf(req);
  const own = req.user?.teacherId;
  // Colleagues someone can't see in full: name/colour only — never their
  // salary, rate, phone or date of birth. `outsideTeam` lets HRMS list just
  // the team (the teacher app ignores it).
  res.json(rows.map(r => {
    if (!view.fullRow(r.id)) return { id: r.id, name: r.name, color: r.color, isActive: r.isActive, ...(view.hr ? { outsideTeam: true } : {}) };
    return view.pay || r.id === own ? r : withoutPay(r);
  }));
}

const createTeacherSchema = z.object({
  name: z.string().min(1),
  color: z.string().min(1).max(7),
  phone: z.string().nullable().optional(),
  dob: z.string().nullable().optional(),
  employmentType: z.string().nullable().optional(),
  allowedSubjectIds: z.array(z.string()).optional(),
  allowedClassroomIds: z.array(z.string()).optional(),
  branchIds: z.array(z.string()).optional(),
  workStartMinute: z.number().int().min(0).max(1440).optional(),
  workEndMinute: z.number().int().min(0).max(1440).optional(),
  workDays: z.array(z.number().int().min(0).max(4)).optional(),
  lunchBreakMinutes: z.number().int().min(0).max(MAX_LUNCH_MINUTES).nullable().optional(),
  positionId: z.string().max(10).nullable().optional(),
  level: z.number().int().min(0).max(10).nullable().optional(),
  isFixedSalary: z.boolean().optional(),
  fixedSalaryAmount: z.number().min(0).nullable().optional(),
  salaryType: z.enum(['formula', 'fixed', 'hourly']).optional(),
  hourlyRate: z.number().min(0).nullable().optional(),
  excludeFromProfitShare: z.boolean().optional(),
  excludeFromStaffCost: z.boolean().optional(),
  hasEpf: z.boolean().optional(),
  hasSocso: z.boolean().optional(),
  hasEis: z.boolean().optional(),
  // Join date — reuses the same field `updateTeacher` already exposes for
  // editing it later. Defaults to "now" (record creation time) when
  // omitted, same as before this field existed.
  createdAt: z.string().nullable().optional(),
});

export async function createTeacher(req: Request, res: Response): Promise<void> {
  const parsed = createTeacherSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const now = new Date();
  const joinDate = parsed.data.createdAt ? new Date(parsed.data.createdAt) : now;
  const id = randomUUID();
  // Added by hand on the Staff page — still a new joiner, so onboard them.
  const checklists = await freshStaffChecklists();
  await db.insert(teachers).values({
    id, name: parsed.data.name, color: parsed.data.color,
    phone: parsed.data.phone ?? null,
    dob: parsed.data.dob ? new Date(parsed.data.dob) : null,
    employmentType: parsed.data.employmentType ?? 'full-time',
    allowedSubjectIds: parsed.data.allowedSubjectIds || null,
    allowedClassroomIds: parsed.data.allowedClassroomIds || null,
    branchIds: (parsed.data.branchIds ?? (await readBranches()).slice(0, 1).map(b => b.id)) as never,
    workStartMinute: parsed.data.workStartMinute ?? null,
    workEndMinute: parsed.data.workEndMinute ?? null,
    workDays: parsed.data.workDays || null,
    lunchBreakMinutes: parsed.data.lunchBreakMinutes ?? null,
    positionId: parsed.data.positionId ?? null,
    level: parsed.data.level ?? 0,
    isFixedSalary: parsed.data.isFixedSalary ?? false,
    fixedSalaryAmount: parsed.data.fixedSalaryAmount ?? null,
    salaryType: parsed.data.salaryType ?? 'formula',
    hourlyRate: parsed.data.hourlyRate ?? null,
    excludeFromProfitShare: parsed.data.excludeFromProfitShare ?? false,
    excludeFromStaffCost: parsed.data.excludeFromStaffCost ?? false,
    hasEpf: parsed.data.hasEpf ?? true,
    hasSocso: parsed.data.hasSocso ?? true,
    hasEis: parsed.data.hasEis ?? true,
    onboardingProgress: checklists.hr,
    selfOnboardingProgress: checklists.self,
    onboardingCompleted: false,
    createdAt: joinDate, updatedAt: now,
  });
  // Seed an initial career record so the teacher's position history starts at
  // their join date. Without this, payroll for pre-first-record months falls
  // back to the Teacher row's current position — a data-integrity gap.
  if (parsed.data.positionId) {
    await db.insert(careerRecords).values({
      id: randomUUID(),
      teacherId: id,
      positionId: parsed.data.positionId,
      level: parsed.data.level ?? 0,
      effectiveDate: joinDate,
      notes: null,
      createdAt: now,
    });
  }
  const [created] = await db.select().from(teachers).where(eq(teachers.id, id));
  res.status(201).json(normalizeTeacher(created));
}

const updateTeacherSchema = z.object({
  name: z.string().min(1).optional(),
  color: z.string().min(1).max(7).optional(),
  phone: z.string().nullable().optional(),
  dob: z.string().nullable().optional(),
  employmentType: z.string().nullable().optional(),
  allowedSubjectIds: z.array(z.string()).nullable().optional(),
  allowedClassroomIds: z.array(z.string()).nullable().optional(),
  branchIds: z.array(z.string()).optional(),
  workStartMinute: z.number().int().min(0).max(1440).nullable().optional(),
  workEndMinute: z.number().int().min(0).max(1440).nullable().optional(),
  workDays: z.array(z.number().int().min(0).max(4)).nullable().optional(),
  lunchBreakMinutes: z.number().int().min(0).max(MAX_LUNCH_MINUTES).nullable().optional(),
  positionId: z.string().max(10).nullable().optional(),
  level: z.number().int().min(0).max(10).nullable().optional(),
  isFixedSalary: z.boolean().optional(),
  fixedSalaryAmount: z.number().min(0).nullable().optional(),
  salaryType: z.enum(['formula', 'fixed', 'hourly']).optional(),
  hourlyRate: z.number().min(0).nullable().optional(),
  excludeFromProfitShare: z.boolean().optional(),
  excludeFromStaffCost: z.boolean().optional(),
  overrideProfitShareWeight: z.boolean().optional(),
  customProfitShareWeight: z.number().nullable().optional(),
  hasEpf: z.boolean().optional(),
  hasSocso: z.boolean().optional(),
  hasEis: z.boolean().optional(),
  isActive: z.boolean().optional(),
  resignedAt: z.string().nullable().optional(),
  createdAt: z.string().nullable().optional(),
  reportsToTeacherId: z.string().max(36).nullable().optional(),
});

/**
 * Why `teacherId` can't report to `managerId` — not themselves, a real staff
 * member, and no loop (their manager can't, somewhere up the line, report to
 * them). null when it's fine.
 */
async function reportsToProblem(teacherId: string, managerId: string): Promise<string | null> {
  if (managerId === teacherId) return 'Someone can’t report to themselves';
  const all = await db.select({ id: teachers.id, reportsTo: teachers.reportsToTeacherId }).from(teachers);
  if (!all.some(t => t.id === managerId)) return 'That staff member doesn’t exist';
  const reportsTo = new Map(all.map(t => [t.id, t.id === teacherId ? managerId : t.reportsTo]));
  // With the change in place, walking up from the manager must never reach this person.
  return managerChainOf(managerId, reportsTo).includes(teacherId)
    ? 'That would make a loop — they already report (directly or further up) to this person'
    : null;
}

export async function updateTeacher(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const parsed = updateTeacherSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const [existing] = await db.select().from(teachers).where(eq(teachers.id, id));
  if (!existing) { res.status(404).json({ message: 'Teacher not found' }); return; }

  // The route admits HR or Tools. Personal fields: HR, for their team. Pay:
  // also "See pay & salaries". Unchanged values re-sent by a form are fine.
  const view = await staffViewOf(req);
  const changed = (fields: readonly string[]) => fields.filter(f =>
    f in parsed.data && comparable((parsed.data as Record<string, unknown>)[f]) !== comparable((existing as Record<string, unknown>)[f]));
  const personal = changed(HR_ONLY_TEACHER_FIELDS);
  if (personal.length && !(view.hr && inStaffScope(view.scope, id))) {
    const hoursOnly = personal.every(f => (WORK_HOURS_FIELDS as readonly string[]).includes(f));
    res.status(403).json({ message: view.hr ? OUTSIDE_TEAM : hoursOnly ? 'Only HR can change working days and hours.' : `Only HR can change: ${personal.join(', ')}` });
    return;
  }
  const pay = changed(PAY_EDIT_FIELDS);
  if (pay.length && !view.pay) {
    res.status(403).json({ message: `Pay isn’t part of your access: ${pay.join(', ')}` });
    return;
  }

  if (parsed.data.reportsToTeacherId) {
    const problem = await reportsToProblem(id, parsed.data.reportsToTeacherId);
    if (problem) { res.status(400).json({ message: problem }); return; }
  }
  // Reports to: someone higher in their own department or anyone in Management — and filled in
  // (only Management staff report to nobody). Checked whenever it's sent, against their position as saved.
  if ('reportsToTeacherId' in parsed.data) {
    const managerId = parsed.data.reportsToTeacherId ?? null;
    const [mgr] = managerId ? await db.select({ positionId: teachers.positionId }).from(teachers).where(eq(teachers.id, managerId)) : [];
    const [allPositions, depts] = await Promise.all([
      db.select({ positionId: positions.positionId, name: positions.name, departmentId: positions.departmentId, titleWeight: positions.titleWeight, reportsToPositionId: positions.reportsToPositionId }).from(positions),
      db.select({ id: departments.departmentId, m: departments.isManagement }).from(departments),
    ]);
    const management = new Set(depts.filter(d => d.m).map(d => d.id));
    const problem = personReportsToProblem(parsed.data.positionId ?? existing.positionId ?? null, mgr?.positionId ?? null, !!managerId, allPositions, management);
    if (problem) { res.status(400).json({ message: problem }); return; }
  }

  const { resignedAt, createdAt, dob, ...rest } = parsed.data;
  const setData: any = { ...rest, updatedAt: new Date() };
  if (resignedAt !== undefined) setData.resignedAt = resignedAt ? new Date(resignedAt) : null;
  if (createdAt !== undefined && createdAt) setData.createdAt = new Date(createdAt);
  if (dob !== undefined) setData.dob = dob ? new Date(dob) : null;
  await db.update(teachers).set(setData).where(eq(teachers.id, id));
  const [updated] = await db.select().from(teachers).where(eq(teachers.id, id));
  res.json(normalizeTeacher(updated));
}

export async function deleteTeacher(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const [existing] = await db.select().from(teachers).where(eq(teachers.id, id));
  if (!existing) { res.status(404).json({ message: 'Teacher not found' }); return; }

  const now = new Date();
  // Also stamp resignedAt so past-month payroll stops including this teacher.
  // Only set it if not already set (preserve a real resignation date).
  await db.update(teachers).set({
    isActive: false,
    resignedAt: existing.resignedAt ?? now,
    updatedAt: now,
  }).where(eq(teachers.id, id));
  res.status(204).end();
}

// ══════════════════════════════════════════════════════════════════════════════
// CLASSROOMS
// ══════════════════════════════════════════════════════════════════════════════

export async function getClassrooms(_req: Request, res: Response): Promise<void> {
  const rows = await db.select().from(classrooms).where(eq(classrooms.isActive, true)).orderBy(classrooms.name);
  res.json(rows);
}

const createClassroomSchema = z.object({
  name: z.string().min(1),
  branchId: z.string().min(1).max(36).nullable().optional(),
  capacity: z.number().int().positive().optional(),
  startMinute: z.number().int().min(0).max(1440).optional(),
  endMinute: z.number().int().min(0).max(1440).optional(),
  daysOfWeek: z.array(z.number().int().min(0).max(4)).optional(),
});

export async function createClassroom(req: Request, res: Response): Promise<void> {
  const parsed = createClassroomSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const now = new Date();
  const id = randomUUID();
  await db.insert(classrooms).values({
    id, name: parsed.data.name, capacity: parsed.data.capacity ?? null,
    startMinute: parsed.data.startMinute ?? null, endMinute: parsed.data.endMinute ?? null,
    daysOfWeek: parsed.data.daysOfWeek ?? null, branchId: parsed.data.branchId ?? null,
    createdAt: now, updatedAt: now,
  });
  const [created] = await db.select().from(classrooms).where(eq(classrooms.id, id));
  res.status(201).json(created);
}

const updateClassroomSchema = z.object({
  name: z.string().min(1).optional(),
  branchId: z.string().min(1).max(36).nullable().optional(),
  capacity: z.number().int().positive().nullable().optional(),
  startMinute: z.number().int().min(0).max(1440).nullable().optional(),
  endMinute: z.number().int().min(0).max(1440).nullable().optional(),
  daysOfWeek: z.array(z.number().int().min(0).max(4)).nullable().optional(),
});

export async function updateClassroom(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const parsed = updateClassroomSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const [existing] = await db.select().from(classrooms).where(eq(classrooms.id, id));
  if (!existing) { res.status(404).json({ message: 'Classroom not found' }); return; }

  await db.update(classrooms).set({ ...parsed.data, updatedAt: new Date() }).where(eq(classrooms.id, id));
  const [updated] = await db.select().from(classrooms).where(eq(classrooms.id, id));
  res.json(updated);
}

export async function deleteClassroom(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const [existing] = await db.select().from(classrooms).where(eq(classrooms.id, id));
  if (!existing) { res.status(404).json({ message: 'Classroom not found' }); return; }

  await db.update(classrooms).set({ isActive: false, updatedAt: new Date() }).where(eq(classrooms.id, id));
  res.status(204).end();
}

// ══════════════════════════════════════════════════════════════════════════════
// SUBJECTS
// ══════════════════════════════════════════════════════════════════════════════

export async function getSubjects(_req: Request, res: Response): Promise<void> {
  const rows = await db.select().from(subjects).orderBy(subjects.name);
  res.json(rows);
}

const createSubjectSchema = z.object({
  name: z.string().min(1),
  branchId: z.string().min(1).max(36).nullable().optional(),
  color: z.string().min(1).max(7),
  lessonsPerWeek: z.number().int().positive().optional(),
  defaultDuration: z.number().int().min(15).optional(),
  classLessons: z.record(z.string(), z.number().int().min(0)).optional(),
  maxPerDay: z.number().int().min(1).max(MAX_LESSONS_PER_DAY).nullable().optional(),
});

export async function createSubject(req: Request, res: Response): Promise<void> {
  const parsed = createSubjectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const id = randomUUID();
  await db.insert(subjects).values({ id, name: parsed.data.name, color: parsed.data.color, lessonsPerWeek: parsed.data.lessonsPerWeek ?? null, defaultDuration: parsed.data.defaultDuration ?? 60, classLessons: parsed.data.classLessons ?? null, maxPerDay: parsed.data.maxPerDay ?? null, branchId: parsed.data.branchId ?? null, createdAt: new Date() });
  const [created] = await db.select().from(subjects).where(eq(subjects.id, id));
  res.status(201).json(created);
}

const updateSubjectSchema = z.object({
  name: z.string().min(1).optional(),
  branchId: z.string().min(1).max(36).nullable().optional(),
  color: z.string().min(1).max(7).optional(),
  lessonsPerWeek: z.number().int().positive().nullable().optional(),
  defaultDuration: z.number().int().min(15).nullable().optional(),
  classLessons: z.record(z.string(), z.number().int().min(0)).nullable().optional(),
  maxPerDay: z.number().int().min(1).max(MAX_LESSONS_PER_DAY).nullable().optional(),
});

export async function updateSubject(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const parsed = updateSubjectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const [existing] = await db.select().from(subjects).where(eq(subjects.id, id));
  if (!existing) { res.status(404).json({ message: 'Subject not found' }); return; }

  await db.update(subjects).set(parsed.data).where(eq(subjects.id, id));
  const [updated] = await db.select().from(subjects).where(eq(subjects.id, id));
  res.json(updated);
}

export async function deleteSubject(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const [existing] = await db.select().from(subjects).where(eq(subjects.id, id));
  if (!existing) { res.status(404).json({ message: 'Subject not found' }); return; }

  await db.delete(subjects).where(eq(subjects.id, id));
  res.status(204).end();
}

// ══════════════════════════════════════════════════════════════════════════════
// BRANCHES — copy every class and subject of one branch to another
// ══════════════════════════════════════════════════════════════════════════════

const copyBranchSchema = z.object({
  fromBranchId: z.string().min(1),
  toBranchId: z.string().min(1),
  // Only these (from Settings' ticked rows); left out = all of them.
  classIds: z.array(z.string()).optional(),
  subjectIds: z.array(z.string()).optional(),
});

export async function postCopyBranch(req: Request, res: Response): Promise<void> {
  const parsed = copyBranchSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Pick the branch to copy from and the one to copy to.' }); return; }
  const { fromBranchId, toBranchId, classIds, subjectIds } = parsed.data;
  if (fromBranchId === toBranchId) { res.status(400).json({ message: 'Pick a different branch to copy to.' }); return; }
  const ids = new Set((await readBranches()).map(b => b.id));
  if (!ids.has(fromBranchId) || !ids.has(toBranchId)) { res.status(404).json({ message: 'That branch doesn’t exist.' }); return; }
  res.json(await copyBranch(fromBranchId, toBranchId, { classIds, subjectIds }));
}

// ══════════════════════════════════════════════════════════════════════════════
// PLANNER TASKS
// ══════════════════════════════════════════════════════════════════════════════

/** A task as sent: its colour is its category's (BR-TCAT-5). */
const taskOut = (r: Awaited<ReturnType<typeof selectTasks>>[number]) => ({
  ...r, color: r.color ?? FALLBACK_TASK_COLOR, daysOfWeek: parseJson(r.daysOfWeek) ?? null, timeWindows: parseJson(r.timeWindows) ?? null,
  requiredForAll: !!r.requiredForAll, usesWorkTime: !!r.usesWorkTime, autoPlanned: !!r.autoPlanned,
});

export async function getTasks(_req: Request, res: Response): Promise<void> {
  res.json((await selectTasks()).map(taskOut));
}

async function sendTask(res: Response, id: string, status = 200): Promise<void> {
  const [row] = await selectTasks().where(eq(plannerTasks.id, id));
  res.status(status).json(row ? taskOut(row) : null);
}

/** The category a task is being saved into — locked so it can't be deleted while the task is written; null when it's gone. */
async function categoryFor(tx: Pick<typeof db, 'select'>, id: string) {
  const [row] = await tx.select().from(plannerTaskCategories).where(eq(plannerTaskCategories.id, id)).for('share');
  return row ?? null;
}
const NO_CATEGORY = 'That category no longer exists — pick another.';

/** How often and when a task is done — and whether every teacher needs it. */
const taskPlanFields = {
  timesPerWeek: z.number().int().min(1).max(MAX_TASKS_PER_WEEK).nullable().optional(),
  daysOfWeek: z.array(z.number().int().min(0).max(4)).max(5).nullable().optional(),
  requiredForAll: z.boolean().optional(),
  usesWorkTime: z.boolean().optional(),
  autoPlanned: z.boolean().optional(),
  timesPerDay: z.number().int().min(1).max(MAX_TASKS_PER_DAY).nullable().optional(),
  icon: z.string().max(32).nullable().optional(),
  maxAtOnce: z.number().int().min(1).max(MAX_AT_ONCE).nullable().optional(),
  timeWindows: z.array(z.object({ start: z.number().int().min(0).max(1440), end: z.number().int().min(0).max(1440) }).refine(w => w.end > w.start, { message: 'A time window must end after it starts.' })).max(MAX_TIME_WINDOWS).nullable().optional(),
};

/** The column is VARCHAR(191) — a longer name is refused with a reason, not a server error. */
const MAX_TASK_NAME = 191;
// A task has no colour of its own and no fixed category code: it names a category (BR-TCAT-5, ADR 0017).
const createTaskSchema = z.object({
  name: z.string().min(1).max(MAX_TASK_NAME),
  categoryId: z.string().min(1).max(36),
  defaultDuration: z.number().int().min(1).optional().default(30),
  ...taskPlanFields,
}).strict();

export async function createTask(req: Request, res: Response): Promise<void> {
  const parsed = createTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const id = randomUUID();
  const d = parsed.data;
  const ok = await db.transaction(async tx => {
    const category = await categoryFor(tx, d.categoryId);
    if (!category) return false;
    await tx.insert(plannerTasks).values({
      id, name: d.name, categoryId: d.categoryId, defaultDuration: d.defaultDuration,
      timesPerWeek: d.timesPerWeek ?? null, daysOfWeek: d.daysOfWeek?.length ? d.daysOfWeek : null, requiredForAll: d.requiredForAll ?? false,
      // Not said → the category's starting value (e.g. a new Break doesn't count as working time — BR-TCAT-10).
      usesWorkTime: d.usesWorkTime ?? !!category.newTasksUseWorkTime,
      autoPlanned: d.autoPlanned ?? true,
      timesPerDay: d.timesPerDay ?? null, icon: d.icon ?? null, timeWindows: d.timeWindows?.length ? d.timeWindows : null, maxAtOnce: d.maxAtOnce ?? null,
      createdAt: new Date(),
    });
    return true;
  });
  if (!ok) { res.status(400).json({ message: NO_CATEGORY }); return; }
  await sendTask(res, id, 201);
}

const updateTaskSchema = z.object({
  name: z.string().min(1).max(MAX_TASK_NAME).optional(),
  categoryId: z.string().min(1).max(36).optional(),
  defaultDuration: z.number().int().min(1).optional(),
  ...taskPlanFields,
}).strict();

export async function updateTask(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const parsed = updateTaskSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const [existing] = await db.select({ id: plannerTasks.id }).from(plannerTasks).where(eq(plannerTasks.id, id));
  if (!existing) { res.status(404).json({ message: 'Task not found' }); return; }

  const { daysOfWeek, timeWindows, ...rest } = parsed.data;
  const ok = await db.transaction(async tx => {
    // Moving it to another category changes only its colour — its own "counts as working time" stays (BR-TCAT-10).
    if (rest.categoryId && !(await categoryFor(tx, rest.categoryId))) return false;
    await tx.update(plannerTasks).set({
      ...rest,
      ...(daysOfWeek !== undefined ? { daysOfWeek: daysOfWeek?.length ? daysOfWeek : null } : {}),
      ...(timeWindows !== undefined ? { timeWindows: timeWindows?.length ? timeWindows : null } : {}),
    }).where(eq(plannerTasks.id, id));
    return true;
  });
  if (!ok) { res.status(400).json({ message: NO_CATEGORY }); return; }
  await sendTask(res, id);
}

export async function deleteTask(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const [existing] = await db.select().from(plannerTasks).where(eq(plannerTasks.id, id));
  if (!existing) { res.status(404).json({ message: 'Task not found' }); return; }

  await db.delete(plannerTasks).where(eq(plannerTasks.id, id));
  res.status(204).end();
}

// ══════════════════════════════════════════════════════════════════════════════
// SCHEDULE BLOCKS — helpers
// ══════════════════════════════════════════════════════════════════════════════

const blockSelect = {
  id: scheduleBlocks.id,
  weekDate: scheduleBlocks.weekDate,
  dayOfWeek: scheduleBlocks.dayOfWeek,
  startMinute: scheduleBlocks.startMinute,
  durationMinutes: scheduleBlocks.durationMinutes,
  teacherId: scheduleBlocks.teacherId,
  subjectId: scheduleBlocks.subjectId,
  taskId: scheduleBlocks.taskId,
  classroomId: scheduleBlocks.classroomId,
  assignedTeacherIds: scheduleBlocks.assignedTeacherIds,
  notes: scheduleBlocks.notes,
  isLocked: scheduleBlocks.isLocked,
  branchId: scheduleBlocks.branchId,
  createdAt: scheduleBlocks.createdAt,
  updatedAt: scheduleBlocks.updatedAt,
  teacherName: teachers.name,
  teacherColor: teachers.color,
  subjectName: subjects.name,
  subjectColor: subjects.color,
  taskName: plannerTasks.name,
  taskUsesWorkTime: plannerTasks.usesWorkTime,
  taskIcon: plannerTasks.icon,
  // A task's colour is its category's (BR-TCAT-5).
  taskColor: plannerTaskCategories.color,
  classroomName: classrooms.name,
  classroomCapacity: classrooms.capacity,
};

function queryBlocks() {
  return db
    .select(blockSelect)
    .from(scheduleBlocks)
    .leftJoin(teachers, eq(scheduleBlocks.teacherId, teachers.id))
    .leftJoin(subjects, eq(scheduleBlocks.subjectId, subjects.id))
    .leftJoin(plannerTasks, eq(scheduleBlocks.taskId, plannerTasks.id))
    .leftJoin(plannerTaskCategories, eq(plannerTasks.categoryId, plannerTaskCategories.id))
    .leftJoin(classrooms, eq(scheduleBlocks.classroomId, classrooms.id));
}

function reshapeBlock(row: any) {
  return {
    id: row.id,
    weekDate: row.weekDate,
    dayOfWeek: row.dayOfWeek,
    startMinute: row.startMinute,
    durationMinutes: row.durationMinutes,
    teacherId: row.teacherId,
    subjectId: row.subjectId,
    taskId: row.taskId,
    classroomId: row.classroomId,
    assignedTeacherIds: parseJson(row.assignedTeacherIds),
    notes: row.notes,
    isLocked: !!row.isLocked,
    branchId: row.branchId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    teacher: row.teacherName ? { name: row.teacherName, color: row.teacherColor } : null,
    subject: row.subjectName ? { name: row.subjectName, color: row.subjectColor } : null,
    task: row.taskName ? { name: row.taskName, color: row.taskColor ?? FALLBACK_TASK_COLOR, usesWorkTime: row.taskUsesWorkTime !== false && (row.taskUsesWorkTime as unknown) !== 0, icon: row.taskIcon ?? null } : null,
    classroom: row.classroomName ? { name: row.classroomName, capacity: row.classroomCapacity } : null,
  };
}

/** A refused block: every problem in plain words; the first is the message. */
function refuse(res: Response, problems: string[]): void {
  res.status(409).json({ message: problems[0], problems });
}

/** The branch a block belongs to: given, else its class's, else the first branch. */
async function branchFor(given: string | null | undefined, classroomId: string | null | undefined): Promise<string | null> {
  if (given) return given;
  if (classroomId) {
    const [c] = await db.select({ branchId: classrooms.branchId }).from(classrooms).where(eq(classrooms.id, classroomId));
    if (c?.branchId) return c.branchId;
  }
  return (await readBranches())[0]?.id ?? null;
}

// ══════════════════════════════════════════════════════════════════════════════
// SCHEDULE BLOCKS — endpoints
// ══════════════════════════════════════════════════════════════════════════════

export async function getBlocks(req: Request, res: Response): Promise<void> {
  const weekDateStr = req.query.weekDate as string | undefined;
  if (!weekDateStr) {
    res.status(400).json({ message: 'weekDate query parameter is required' });
    return;
  }
  const weekDate = new Date(weekDateStr);
  // One branch at a time (the Planner's branch picker); without one, every branch.
  const branchId = typeof req.query.branchId === 'string' && req.query.branchId ? req.query.branchId : null;
  const rows = await queryBlocks().where(branchId
    ? and(eq(scheduleBlocks.weekDate, weekDate), eq(scheduleBlocks.branchId, branchId))
    : eq(scheduleBlocks.weekDate, weekDate));
  res.json(rows.map(reshapeBlock));
}

const createBlockSchema = z.object({
  weekDate: z.string().min(1),
  dayOfWeek: z.number().int().min(0).max(6),
  startMinute: z.number().int().min(0),
  durationMinutes: z.number().int().min(1).default(30),
  teacherId: z.string().optional().nullable(),
  subjectId: z.string().optional().nullable(),
  taskId: z.string().optional().nullable(),
  classroomId: z.string().optional().nullable(),
  assignedTeacherIds: z.array(z.string()).optional().nullable(),
  notes: z.string().optional().nullable(),
  branchId: z.string().max(36).optional().nullable(),
  skipConflictCheck: z.boolean().optional(),
});

export async function createBlock(req: Request, res: Response): Promise<void> {
  const parsed = createBlockSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const { weekDate: weekDateStr, dayOfWeek, startMinute, durationMinutes, teacherId, subjectId, taskId, classroomId, assignedTeacherIds, notes, skipConflictCheck } = parsed.data;
  const weekDate = new Date(weekDateStr);
  const branchId = await branchFor(parsed.data.branchId, classroomId);

  // A teacher's own rules and the branch always apply; "skip" only lets a drag pass through a brief clash in this branch.
  const problems = await checkBlock({
    branchId, dayOfWeek, startMinute, durationMinutes, teacherId: teacherId ?? null, assignedTeacherIds: assignedTeacherIds ?? [],
    subjectId: subjectId ?? null, taskId: taskId ?? null, classroomId: classroomId ?? null,
  }, weekDate, { sameBranchToo: !skipConflictCheck });
  if (problems.length) { refuse(res, problems); return; }

  const now = new Date();
  const id = randomUUID();
  await db.insert(scheduleBlocks).values({
    id,
    weekDate,
    dayOfWeek,
    startMinute,
    durationMinutes,
    teacherId: teacherId ?? null,
    subjectId: subjectId ?? null,
    taskId: taskId ?? null,
    classroomId: classroomId ?? null,
    assignedTeacherIds: assignedTeacherIds ?? null,
    notes: notes ?? null,
    branchId,
    createdAt: now,
    updatedAt: now,
  });

  const [row] = await queryBlocks().where(eq(scheduleBlocks.id, id));
  res.status(201).json(reshapeBlock(row));
}

const updateBlockSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6).optional(),
  startMinute: z.number().int().min(0).optional(),
  durationMinutes: z.number().int().min(1).optional(),
  teacherId: z.string().nullable().optional(),
  subjectId: z.string().nullable().optional(),
  taskId: z.string().nullable().optional(),
  classroomId: z.string().nullable().optional(),
  assignedTeacherIds: z.array(z.string()).nullable().optional(),
  notes: z.string().nullable().optional(),
  isLocked: z.boolean().optional(),
  skipConflictCheck: z.boolean().optional(),
});

export async function updateBlock(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const parsed = updateBlockSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }

  const [existing] = await db.select().from(scheduleBlocks).where(eq(scheduleBlocks.id, id));
  if (!existing) { res.status(404).json({ message: 'Block not found' }); return; }

  // The block as it would be after the change, checked against the rules.
  const d = parsed.data;
  const merged = { ...toPlanBlock(existing) };
  for (const k of ['dayOfWeek', 'startMinute', 'durationMinutes', 'teacherId', 'subjectId', 'taskId', 'classroomId'] as const) {
    if (d[k] !== undefined) (merged as Record<string, unknown>)[k] = d[k];
  }
  if (d.assignedTeacherIds !== undefined) merged.assignedTeacherIds = d.assignedTeacherIds ?? [];
  const problems = await checkBlock(merged, existing.weekDate, { sameBranchToo: !d.skipConflictCheck });
  if (problems.length) { refuse(res, problems); return; }

  const { skipConflictCheck, ...updateData } = parsed.data;
  await db.update(scheduleBlocks).set({ ...updateData, updatedAt: new Date() }).where(eq(scheduleBlocks.id, id));
  const [row] = await queryBlocks().where(eq(scheduleBlocks.id, id));
  res.json(reshapeBlock(row));
}

export async function deleteBlock(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const [existing] = await db.select().from(scheduleBlocks).where(eq(scheduleBlocks.id, id));
  if (!existing) { res.status(404).json({ message: 'Block not found' }); return; }

  await db.delete(scheduleBlocks).where(eq(scheduleBlocks.id, id));
  res.status(204).end();
}

const duplicateBlockSchema = z.object({
  blockId: z.string().min(1),
  dayOfWeek: z.number().int().min(0).max(6).optional(),
  startMinute: z.number().int().min(0).optional(),
});

export async function duplicateBlock(req: Request, res: Response): Promise<void> {
  const parsed = duplicateBlockSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const { blockId, dayOfWeek, startMinute } = parsed.data;

  const [source] = await db.select().from(scheduleBlocks).where(eq(scheduleBlocks.id, blockId));
  if (!source) { res.status(404).json({ message: 'Source block not found' }); return; }

  const newDayOfWeek = dayOfWeek ?? source.dayOfWeek;
  const newStartMinute = startMinute ?? source.startMinute;

  const problems = await checkBlock({ ...toPlanBlock(source), id: undefined, dayOfWeek: newDayOfWeek, startMinute: newStartMinute }, source.weekDate);
  if (problems.length) { refuse(res, problems); return; }

  const now = new Date();
  const id = randomUUID();
  await db.insert(scheduleBlocks).values({
    id,
    weekDate: source.weekDate,
    dayOfWeek: newDayOfWeek,
    startMinute: newStartMinute,
    durationMinutes: source.durationMinutes,
    teacherId: source.teacherId,
    subjectId: source.subjectId,
    taskId: source.taskId,
    classroomId: source.classroomId,
    assignedTeacherIds: source.assignedTeacherIds,
    notes: source.notes,
    branchId: source.branchId,
    createdAt: now,
    updatedAt: now,
  });

  const [row] = await queryBlocks().where(eq(scheduleBlocks.id, id));
  res.status(201).json(reshapeBlock(row));
}

const copyWeekSchema = z.object({
  sourceWeekDate: z.string().min(1),
  targetWeekDate: z.string().min(1),
});

export async function copyWeek(req: Request, res: Response): Promise<void> {
  const parsed = copyWeekSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const sourceWeekDate = new Date(parsed.data.sourceWeekDate);
  const targetWeekDate = new Date(parsed.data.targetWeekDate);

  const sourceBlocks = await db.select().from(scheduleBlocks).where(eq(scheduleBlocks.weekDate, sourceWeekDate));
  if (sourceBlocks.length === 0) {
    res.status(404).json({ message: 'No blocks found for source week' });
    return;
  }

  const now = new Date();
  const newBlocks = sourceBlocks.map((block) => ({
    id: randomUUID(),
    weekDate: targetWeekDate,
    dayOfWeek: block.dayOfWeek,
    startMinute: block.startMinute,
    durationMinutes: block.durationMinutes,
    teacherId: block.teacherId,
    subjectId: block.subjectId,
    taskId: block.taskId,
    classroomId: block.classroomId,
    assignedTeacherIds: block.assignedTeacherIds,
    notes: block.notes,
    branchId: block.branchId,
    createdAt: now,
    updatedAt: now,
  }));

  await db.insert(scheduleBlocks).values(newBlocks);

  const rows = await queryBlocks().where(eq(scheduleBlocks.weekDate, targetWeekDate));
  res.status(201).json(rows.map(reshapeBlock));
}

const checkConflictsSchema = z.object({
  branchId: z.string().max(36).optional().nullable(),
  teacherId: z.string().optional().nullable(),
  classroomId: z.string().optional().nullable(),
  dayOfWeek: z.number().int().min(0).max(6),
  startMinute: z.number().int().min(0),
  durationMinutes: z.number().int().min(1),
  weekDate: z.string().min(1),
  excludeBlockId: z.string().optional(),
});

export async function checkConflicts(req: Request, res: Response): Promise<void> {
  const parsed = checkConflictsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const { teacherId, classroomId, dayOfWeek, startMinute, durationMinutes, weekDate, excludeBlockId } = parsed.data;
  // The blocks this one would clash with: the same teacher (on any branch, main or added to a task) or the same class, at an overlapping time.
  const slot = { dayOfWeek, startMinute, durationMinutes };
  const clashes = (await weekBlocks(new Date(weekDate))).filter(o =>
    o.id !== excludeBlockId && overlaps(slot, o)
    && ((!!teacherId && teachersOn(o).includes(teacherId)) || (!!classroomId && o.classroomId === classroomId)));
  res.json(clashes);
}

// ══════════════════════════════════════════════════════════════════════════════
// ONE BRANCH'S WEEK AT ONCE — undo / redo / clear all, and Auto-plan
// ══════════════════════════════════════════════════════════════════════════════

const blockDataSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  startMinute: z.number().int().min(0).max(1440),
  durationMinutes: z.number().int().min(1).max(1440),
  teacherId: z.string().nullable().optional(),
  subjectId: z.string().nullable().optional(),
  taskId: z.string().nullable().optional(),
  classroomId: z.string().nullable().optional(),
  assignedTeacherIds: z.array(z.string()).nullable().optional(),
  notes: z.string().nullable().optional(),
  isLocked: z.boolean().optional(),
});
/** At most this many blocks in one branch's week (a sanity limit for one request). */
const MAX_WEEK_BLOCKS = 2000;
const replaceSchema = z.object({ weekDate: z.string().min(1), branchId: z.string().min(1), blocks: z.array(blockDataSchema).max(MAX_WEEK_BLOCKS) });

/** Put one branch's week back to exactly these blocks — undo / redo / clear all, in one step instead of one request per block. */
const swapSchema = z.object({ aId: z.string().min(1), bId: z.string().min(1) });

/** Two blocks change places (dropped one on the other) — one step, the result checked against every rule. */
export async function postSwapBlocks(req: Request, res: Response): Promise<void> {
  const parsed = swapSchema.safeParse(req.body);
  if (!parsed.success || parsed.data.aId === parsed.data.bId) { res.status(400).json({ message: 'Pick two different blocks to swap.' }); return; }
  const problem = await swapBlocks(parsed.data.aId, parsed.data.bId);
  if (problem) { res.status(409).json({ message: problem }); return; }
  res.json({ ok: true });
}

const applySchema = z.object({
  weekDate: z.string().min(1), branchId: z.string().min(1),
  deletes: z.array(z.string().min(1)).max(MAX_WEEK_BLOCKS),
  updates: z.array(z.object({ id: z.string().min(1), data: blockDataSchema })).max(MAX_WEEK_BLOCKS),
  creates: z.array(blockDataSchema).max(MAX_WEEK_BLOCKS),
});
const fullData = (b: z.infer<typeof blockDataSchema>) => ({
  dayOfWeek: b.dayOfWeek, startMinute: b.startMinute, durationMinutes: b.durationMinutes,
  teacherId: b.teacherId ?? null, subjectId: b.subjectId ?? null, taskId: b.taskId ?? null, classroomId: b.classroomId ?? null,
  assignedTeacherIds: b.assignedTeacherIds ?? null, notes: b.notes ?? null, isLocked: b.isLocked ?? false,
});

/** Undo / redo one change: only the blocks it touched, in one checked step. */
export async function postApplyBlockChanges(req: Request, res: Response): Promise<void> {
  const parsed = applySchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Validation error', errors: parsed.error.issues }); return; }
  const { weekDate, branchId, deletes, updates, creates } = parsed.data;
  const r = await applyBlockChanges(new Date(weekDate), branchId, { deletes, updates: updates.map(u => ({ id: u.id, data: fullData(u.data) })), creates: creates.map(fullData) });
  if ('problem' in r) { res.status(409).json({ message: r.problem }); return; }
  res.json(r);
}

export async function replaceBlocks(req: Request, res: Response): Promise<void> {
  const parsed = replaceSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Validation error', errors: parsed.error.issues }); return; }
  const { weekDate, branchId, blocks } = parsed.data;
  const count = await replaceOrRefuse(res, () => replaceBranchWeek(new Date(weekDate), branchId, blocks.map(b => ({
    dayOfWeek: b.dayOfWeek, startMinute: b.startMinute, durationMinutes: b.durationMinutes,
    teacherId: b.teacherId ?? null, subjectId: b.subjectId ?? null, taskId: b.taskId ?? null, classroomId: b.classroomId ?? null,
    assignedTeacherIds: b.assignedTeacherIds ?? null, notes: b.notes ?? null, isLocked: b.isLocked ?? false,
  }))));
  if (count !== null) res.json({ blockCount: count });
}


/** Write a branch's week — or answer 409 with the double-booking that stops it. Null when refused. */
async function replaceOrRefuse(res: Response, write: () => Promise<number>): Promise<number | null> {
  try { return await write(); }
  catch (e) {
    if (e instanceof WeekClashError) { res.status(409).json({ message: e.message }); return null; }
    throw e;
  }
}

const autoPlanSchema = z.object({ weekDate: z.string().min(1), branchId: z.string().min(1) });

/** Auto-plan: add the lessons this branch still needs, each with an allowed, free teacher. */
export async function postAutoPlan(req: Request, res: Response): Promise<void> {
  const parsed = autoPlanSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Pick the branch to plan.' }); return; }
  res.json(await runAutoPlan(new Date(parsed.data.weekDate), parsed.data.branchId));
}

// ══════════════════════════════════════════════════════════════════════════════
// SAVED TIMETABLES
// ══════════════════════════════════════════════════════════════════════════════

export async function getSavedTimetables(req: Request, res: Response): Promise<void> {
  await activateDueTimetables(); // a scheduled one whose day has come is live before anyone looks
  const branchId = typeof req.query.branchId === 'string' && req.query.branchId ? req.query.branchId : null;
  const rows = await db.select({
    id: savedTimetables.id,
    name: savedTimetables.name,
    branchId: savedTimetables.branchId,
    status: savedTimetables.status,
    publishedAt: savedTimetables.publishedAt,
    publishAt: savedTimetables.publishAt,
    blockCount: sql<number>`JSON_LENGTH(${savedTimetables.blocks})`,
    createdAt: savedTimetables.createdAt,
    updatedAt: savedTimetables.updatedAt,
  }).from(savedTimetables).where(branchId ? eq(savedTimetables.branchId, branchId) : undefined).orderBy(desc(savedTimetables.updatedAt));
  // With a branch and its working week: say which saved timetables the working copy is exactly — so the Planner
  // home never asks "replace the working copy?" when nothing would be lost (the copy is shared; only the server knows).
  const weekDate = typeof req.query.weekDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.weekDate) ? req.query.weekDate : null;
  if (!branchId || !weekDate) { res.json(rows); return; }
  const workingBlocks = await db.select().from(scheduleBlocks).where(and(eq(scheduleBlocks.weekDate, new Date(weekDate)), eq(scheduleBlocks.branchId, branchId)));
  const working = weekFingerprint(workingBlocks);
  // Only a timetable with the same number of blocks can match — read just those snapshots (they're large, and past
  // timetables pile up), never the whole list's.
  const candidates = rows.filter(r => Number(r.blockCount) === workingBlocks.length).map(r => r.id);
  const snapshots = candidates.length
    ? await db.select({ id: savedTimetables.id, blocks: savedTimetables.blocks }).from(savedTimetables).where(inArray(savedTimetables.id, candidates))
    : [];
  const matches = new Set(snapshots.filter(s => savedFingerprint(s.blocks) === working).map(s => s.id));
  res.json(rows.map(r => ({ ...r, matchesWorkingCopy: matches.has(r.id) })));
}

export async function saveTimetable(req: Request, res: Response): Promise<void> {
  // With `id`: save over that timetable (same branch); without: a new draft.
  const schema = z.object({ name: z.string().min(1).max(191), weekDate: z.string(), branchId: z.string().max(36).optional(), id: z.string().max(36).optional() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const { name, weekDate } = parsed.data;
  const branchId = parsed.data.branchId ?? (await readBranches())[0]?.id ?? null;
  // This branch's blocks of the week.
  const weekDateObj = new Date(weekDate);
  const blocks = await db.select().from(scheduleBlocks).where(branchId
    ? and(eq(scheduleBlocks.weekDate, weekDateObj), eq(scheduleBlocks.branchId, branchId))
    : eq(scheduleBlocks.weekDate, weekDateObj));
  // Strip ids, weekDate, timestamps — save only the block data
  const blockData = blocks.map(b => ({
    dayOfWeek: b.dayOfWeek,
    startMinute: b.startMinute,
    durationMinutes: b.durationMinutes,
    teacherId: b.teacherId,
    subjectId: b.subjectId,
    taskId: b.taskId,
    classroomId: b.classroomId,
    assignedTeacherIds: b.assignedTeacherIds,
    notes: b.notes,
    isLocked: b.isLocked,
  }));

  const now = new Date();
  if (parsed.data.id) {
    const [existing] = await db.select({ id: savedTimetables.id, branchId: savedTimetables.branchId, status: savedTimetables.status }).from(savedTimetables).where(eq(savedTimetables.id, parsed.data.id));
    if (!existing || existing.branchId !== branchId) { res.status(404).json({ message: 'That timetable isn’t there any more.' }); return; }
    await db.update(savedTimetables).set({ name, blocks: blockData, updatedAt: now }).where(eq(savedTimetables.id, existing.id));
    res.json({ id: existing.id, name, status: existing.status, blockCount: blockData.length });
    return;
  }
  // At most MAX_DRAFTS drafts per branch — so the list stays something people can manage.
  const [{ drafts }] = await db.select({ drafts: sql<number>`COUNT(*)` }).from(savedTimetables)
    .where(and(branchId ? eq(savedTimetables.branchId, branchId) : isNull(savedTimetables.branchId), eq(savedTimetables.status, 'draft')));
  if (Number(drafts) >= MAX_DRAFTS) { res.status(409).json({ message: `This branch already has ${MAX_DRAFTS} drafts — delete one first.` }); return; }
  const id = randomUUID();
  await db.insert(savedTimetables).values({
    id, name, blocks: blockData, branchId, status: 'draft', createdAt: now, updatedAt: now,
  });
  res.status(201).json({ id, name, status: 'draft', blockCount: blockData.length, createdAt: now });
}

export async function loadTimetable(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const weekDate = req.query.weekDate as string;
  if (!weekDate) {
    res.status(400).json({ message: 'weekDate query parameter required' });
    return;
  }
  const [saved] = await db.select().from(savedTimetables).where(eq(savedTimetables.id, id));
  if (!saved) {
    res.status(404).json({ message: 'Saved timetable not found' });
    return;
  }
  // Replaces only this timetable's branch's week — in one step, so a failure leaves the week as it was.
  const branchId = saved.branchId ?? (await readBranches())[0]?.id;
  if (!branchId) { res.status(400).json({ message: 'Set up a branch first (Settings → Company).' }); return; }
  const blockData = parseJson(saved.blocks) as BlockData[] ?? [];
  const count = await replaceOrRefuse(res, () => replaceBranchWeek(new Date(weekDate), branchId, blockData.map(b => ({ ...b, assignedTeacherIds: b.assignedTeacherIds ?? null }))));
  if (count !== null) res.json({ message: 'Timetable loaded', blockCount: count });
}

/** Each branch keeps at most this many drafts. */
export const MAX_DRAFTS = 10;

/** Publish now, or schedule for a date ({ at }) — e.g. next year's timetable from 1 Jan; the current one stays until then. */
const publishSchema = z.object({ at: z.string().datetime({ offset: true }).nullable().optional() });
export async function publishTimetable(req: Request, res: Response): Promise<void> {
  const parsed = publishSchema.safeParse(req.body ?? {});
  if (!parsed.success) { res.status(400).json({ message: 'Pick a valid date to publish on.' }); return; }
  const r = await publishTimetableNow(req.params.id, parsed.data.at ? new Date(parsed.data.at) : null);
  if (!r) { res.status(404).json({ message: 'That timetable isn’t there any more.' }); return; }
  res.json({ id: req.params.id, ...r });
}

/** Back to a draft: unpublish, or cancel a schedule. */
export async function unpublishTimetable(req: Request, res: Response): Promise<void> {
  if (!(await unpublishTimetableNow(req.params.id))) { res.status(404).json({ message: 'That timetable isn’t there any more.' }); return; }
  res.json({ id: req.params.id, status: 'draft' });
}

export async function deleteSavedTimetable(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  await db.delete(savedTimetables).where(eq(savedTimetables.id, id));
  res.json({ message: 'Deleted' });
}
