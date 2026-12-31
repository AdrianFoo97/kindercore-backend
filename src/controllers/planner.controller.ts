import { cleanPreferredDays } from '../services/planner/preferredDays.logic.js';
import { rematchSubjects } from '../services/planner/teacherPlanning.logic.js';
import { checkReportsTo, lineInputs } from '../services/reportsTo.service.js';
import { managerIssue } from '../services/orgStructure.logic.js';
import { malaysiaDate } from '../services/staffAccess.service.js';
import { confirmationProblem, dayOf } from '../services/staffDates.logic.js';
import { randomUUID } from 'crypto';
import { Request, Response } from 'express';
import { z } from 'zod';
import { and, eq, desc, inArray, isNull, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { OUTSIDE_TEAM } from '../services/performanceScope.service.js';
import { isWholeSchoolHr, payChangeRefusal } from '../middlewares/teamAccess.middleware.js';
import { lockedTransaction } from '../db/lockedTransaction.js';
import { medicalActorOf, writeOwnLimit } from '../services/medicalClaimLimits.service.js';
import { ownClaimRefusal, ownLimitProblem } from '../services/medicalClaims.logic.js';
import { teachers, classrooms, subjects, plannerTasks, plannerTaskCategories, scheduleBlocks, savedTimetables, careerRecords, positions, departments } from '../db/schema.js';
import { FALLBACK_TASK_COLOR } from '../services/planner/taskCategories.service.js';
import { blocksOf, deletedTasksIn } from '../services/planner/plannedWhere.logic.js';
import { NotPlannedError, notPlannedBody, notPlannedOn } from '../services/planner/plannerStaff.service.js';
import { freshStaffChecklists } from '../services/staffOnboarding.service.js';
import { copyBranch, readBranches } from '../services/branches.service.js';
import { WeekClashError, idList, applyBlockChanges, checkBlock, movesBlock, replaceBranchWeek, runAutoPlan, swapBlocks, toPlanBlock, weekBlocks, type BlockData } from '../services/planner/planner.service.js';
import { activateDueTimetables, lastActionOf, publishTimetable as publishTimetableNow, unpublishTimetable as unpublishTimetableNow, type ActionBy } from '../services/planner/publishing.service.js';
import { nameOf } from '../services/userNames.service.js';
import { DEFAULT_LESSON_MINUTES, MAX_BLOCK_MINUTES, MAX_LESSONS_PER_DAY, MAX_LUNCH_MINUTES, MIN_BLOCK_MINUTES, OUTSIDE_SUBJECT_TIME, outsideSubjectTime, outsideSubjectTimeMessage, subjectWindowProblem } from '../services/planner/rules.logic.js';
import { MAX_LUNCH_PARTS, lunchPartsProblem, lunchPlanOf } from '../services/planner/lunchParts.logic.js';
import { defaultLunchMinutes, planContext } from '../services/planner/planner.service.js';
import { overlaps, teachersOn } from '../services/planner/rules.logic.js';
import { savedFingerprint, weekFingerprint } from '../services/planner/workingCopyMatch.logic.js';

// ══════════════════════════════════════════════════════════════════════════════
// TEACHERS
// ══════════════════════════════════════════════════════════════════════════════

import {
  HR_ONLY_TEACHER_FIELDS, PAY_EDIT_FIELDS, hrFor, PAY_TEACHER_FIELDS, PLANNER_EDIT_FIELDS, WORK_TERMS_FIELDS, asSeenBy, comparable, normalizeTeacher, ownPositionRefusal, parseJson, staffViewOf,
} from './staffRecordAccess.js';
// Kept here too for older importers (tests, httpMatrix).
export { HR_ONLY_TEACHER_FIELDS, PAY_TEACHER_FIELDS, WORK_HOURS_FIELDS } from './staffRecordAccess.js';

export async function getTeachers(req: Request, res: Response): Promise<void> {
  const rows = (await db.select().from(teachers).orderBy(teachers.name)).map(normalizeTeacher);
  const view = await staffViewOf(req);
  const own = req.user?.teacherId;
  // Colleagues someone can't see in full: name/colour only — never their
  // salary, rate, phone or date of birth. `outsideTeam` lets HRMS list just
  // the team (the teacher app ignores it).
  const [line, wholeSchool, lunch] = await Promise.all([view.hr ? lineInputs(db) : null, isWholeSchoolHr(req), defaultLunchMinutes()]);
  const lineById = line ? new Map(line.staff.map(p => [p.id, p])) : null;
  // How their lunch is planned — for planners only, who choose the split (ADR 0053; BR-PLAN-103): the length used (their
  // own, else the school's default), the parts, and whether a saved split no longer fits HR's length.
  const lunchOf = (r: (typeof rows)[number]) => view.planner
    ? { lunchPlan: { minutes: r.lunchBreakMinutes ?? lunch, usesDefault: r.lunchBreakMinutes == null, ...lunchPlanOf({ lunchMinutes: r.lunchBreakMinutes ?? lunch, lunchParts: r.lunchParts }) } }
    : {};
  res.json(rows.map(r => {
    // canEditRecord: may change this person's record, working hours included — the Planner's "Set working hours" (BR-PLAN-98).
    if (!view.fullRow(r.id)) return { ...asSeenBy(view, r, own), ...lunchOf(r), canEditRecord: false, ...(view.hr ? { outsideTeam: true } : {}) };
    // Why this reader may not change the Leaderboard tick, or null — the record's switch only words it (ADR 0042).
    const row = { ...asSeenBy(view, r, own), ...lunchOf(r), canEditRecord: hrFor(view, r.id), onLeaderboardRefusal: tickRefusalOf(r.id, own, wholeSchool) };
    // "Needs a manager" — worked out on read, for HR only (never stored).
    const person = lineById?.get(r.id);
    const issue = line && person ? managerIssue(person, lineById!, line.positions, line.management) : null;
    return issue ? { ...row, managerIssue: issue } : row;
  }));
}

const createTeacherSchema = z.object({
  name: z.string().min(1),
  color: z.string().min(1).max(7),
  phone: z.string().nullable().optional(),
  dob: z.string().nullable().optional(),
  employmentType: z.string().nullable().optional(),
  // No teaching set-up here: a new teacher starts with any subject and class, and lunch as one break (BR-PLAN-93).
  branchIds: z.array(z.string()).optional(),
  workStartMinute: z.number().int().min(0).max(1440).optional(),
  workEndMinute: z.number().int().min(0).max(1440).optional(),
  workDays: z.array(z.number().int().min(0).max(4)).optional(),
  // Their lunch break's length — HR's, with their hours (ADR 0053); null / left out = the school's default.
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
  // Join date — reuses the same field `updateTeacher` already exposes for
  // editing it later. Defaults to "now" (record creation time) when
  // omitted, same as before this field existed.
  createdAt: z.string().nullable().optional(),
  // Who they report to (BR-STAFF-4): a staff id, or null = Nobody (Management only). Missing = not answered → refused.
  reportsToTeacherId: z.string().max(36).nullable().optional(),
  // The confirmation date (BR-STAFF-19), if they were confirmed already.
  confirmedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}/, 'Choose a date.').nullable().optional(),
  // On the Leaderboard (ADR 0042); left out = the record's default (on).
  onLeaderboard: z.boolean().optional(),
});

/** What a new record gets when a pay field isn't sent — the insert below uses it, and sending one of these isn't setting pay. */
const PAY_DEFAULTS: Record<(typeof PAY_TEACHER_FIELDS)[number], unknown> = {
  isFixedSalary: false, fixedSalaryAmount: null, salaryType: 'formula', hourlyRate: null,
  excludeFromProfitShare: false, excludeFromStaffCost: false, overrideProfitShareWeight: false, customProfitShareWeight: null,
  hasEpf: true, hasSocso: true, hasEis: true,
};

export async function createTeacher(req: Request, res: Response): Promise<void> {
  const parsed = createTeacherSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  // Pay set by hand needs "See pay & salaries", as on a save (updateTeacher). Position and level are allowed: HR picks
  // them to onboard someone (user, 2026-12-22). A field sent at its default isn't pay set by hand.
  const view = await staffViewOf(req);
  const payGiven = PAY_TEACHER_FIELDS.filter(f => f in parsed.data && (parsed.data as Record<string, unknown>)[f] !== PAY_DEFAULTS[f]);
  if (payGiven.length && !view.pay) {
    res.status(403).json({ message: `Pay isn’t part of your access: ${payGiven.join(', ')}` });
    return;
  }
  const now = new Date();
  const joinDate = parsed.data.createdAt ? new Date(parsed.data.createdAt) : now;
  const confirmProblem = confirmationProblem(dayOf(parsed.data.confirmedAt ?? null), dayOf(joinDate), null, malaysiaDate(now));
  if (confirmProblem) { res.status(400).json({ message: confirmProblem }); return; }
  const reportsProblem = await checkReportsTo(db, { id: null, positionId: parsed.data.positionId ?? null }, parsed.data.reportsToTeacherId);
  if (reportsProblem) { res.status(400).json({ message: reportsProblem }); return; }
  const id = randomUUID();
  // Added by hand on the Staff page — still a new joiner, so onboard them.
  const checklists = await freshStaffChecklists();
  await db.insert(teachers).values({
    id, name: parsed.data.name, color: parsed.data.color,
    phone: parsed.data.phone ?? null,
    dob: parsed.data.dob ? new Date(parsed.data.dob) : null,
    confirmedAt: parsed.data.confirmedAt ? new Date(parsed.data.confirmedAt.slice(0, 10)) : null,
    reportsToTeacherId: parsed.data.reportsToTeacherId ?? null,
    employmentType: parsed.data.employmentType ?? 'full-time',
    allowedSubjectIds: null,
    allowedClassroomIds: null,
    branchIds: (parsed.data.branchIds ?? (await readBranches()).slice(0, 1).map(b => b.id)) as never,
    workStartMinute: parsed.data.workStartMinute ?? null,
    workEndMinute: parsed.data.workEndMinute ?? null,
    workDays: parsed.data.workDays || null,
    lunchBreakMinutes: parsed.data.lunchBreakMinutes ?? null,
    positionId: parsed.data.positionId ?? null,
    level: parsed.data.level ?? 0,
    // Pay: what was sent, else the defaults (PAY_DEFAULTS — the one copy the pay check above reads too).
    ...(Object.fromEntries(PAY_TEACHER_FIELDS.map(f => [f, parsed.data[f] ?? PAY_DEFAULTS[f]])) as Pick<typeof teachers.$inferInsert, (typeof PAY_TEACHER_FIELDS)[number]>),
    onLeaderboard: parsed.data.onLeaderboard,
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
  // Back as they may see it — never pay they can't see, nor the teaching set-up unless they plan (ADR 0051).
  res.status(201).json(asSeenBy(view, normalizeTeacher(created), req.user?.teacherId));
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
  // How many equal parts their lunch is planned in — the planners' (ADR 0053); null = one break.
  lunchParts: z.number().int().min(1).max(MAX_LUNCH_PARTS).nullable().optional(),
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
  confirmedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}/, 'Choose a date.').nullable().optional(),
  reportsToTeacherId: z.string().max(36).nullable().optional(),
  onLeaderboard: z.boolean().optional(),
  // Their own medical claim limit in sen, null = the school's (ADR 0061). Not a Teacher column: saved by writeOwnLimit.
  medicalOwnLimitSen: z.number().nullable().optional(),
});

/** Why a reader may not change whether someone is on the Leaderboard (BR-PTS-125; ADR 0042): their own record, or not whole-school HR. */
type TickRefusal = 'own' | 'notWholeSchool';
const tickRefusalOf = (id: string, own: string | null | undefined, wholeSchool: boolean): TickRefusal | null =>
  id === own ? 'own' : wholeSchool ? null : 'notWholeSchool';
const TICK_REFUSAL: Record<TickRefusal, string> = {
  own: 'You can’t change whether you’re on the Leaderboard.',
  notWholeSchool: 'Only whole-school HR can change who’s on the Leaderboard.',
};

export async function updateTeacher(req: Request, res: Response): Promise<void> {
  const parsed = updateTeacherSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const [existing] = await db.select().from(teachers).where(eq(teachers.id, req.params.id));
  if (!existing) { res.status(404).json({ message: 'Teacher not found' }); return; }
  // From here on, the id as stored: the address may spell it in capitals or with a trailing space (see storedTeacherId).
  const { id } = existing;
  // The medical own limit isn't a Teacher column: taken out first, so the field lists and `comparable` never see it.
  const { medicalOwnLimitSen, ...fields } = parsed.data;
  // Sent at all: refused unless a pay holder for this person, whatever the value — an equal value must not test a guess.
  if (medicalOwnLimitSen !== undefined) {
    const refusal = ownClaimRefusal(req.user?.teacherId, id) ?? await payChangeRefusal(req, id);
    if (refusal) { res.status(403).json({ message: refusal }); return; }
    const problem = ownLimitProblem(medicalOwnLimitSen);
    if (problem) { res.status(400).json({ message: problem }); return; }
  }

  // The route admits HR or a planner. Personal fields: HR, for their team. Pay:
  // also "See pay & salaries". A planner who isn't their HR changes only the planning fields (BR-PLAN-48).
  // Unchanged values re-sent by a form are fine.
  const view = await staffViewOf(req);
  // A split sent as null is one break (the column's 1), so re-sending null for 1 isn't a change.
  if (fields.lunchParts === null) fields.lunchParts = 1;
  const changed = (names: readonly string[]) => names.filter(f =>
    f in fields && comparable((fields as Record<string, unknown>)[f]) !== comparable((existing as Record<string, unknown>)[f]));
  const ownMove = ownPositionRefusal(req, id, existing.positionId, fields.positionId);
  if (ownMove) { res.status(403).json({ message: ownMove }); return; }
  // The teaching set-up is Operation's: only a planner changes it, whatever their HR scope (BR-PLAN-91; ADR 0051).
  if (changed(PLANNER_EDIT_FIELDS).length && !view.planner) {
    res.status(403).json({ message: 'Only someone who plans the timetable can change what a teacher may teach or how their lunch is split.' });
    return;
  }
  const personal = changed(HR_ONLY_TEACHER_FIELDS);
  if (personal.length && !hrFor(view, id)) {
    const termsOnly = personal.every(f => (WORK_TERMS_FIELDS as readonly string[]).includes(f));
    // HR for another team who also plans is a planner here, so the planner's message (BR-PLAN-55(3), AC-PLAN-73).
    res.status(403).json({ message: view.hr && !view.planner ? OUTSIDE_TEAM : termsOnly ? 'Only HR can change working days, hours and the lunch break.' : `Only HR can change: ${personal.join(', ')}` });
    return;
  }
  if (!hrFor(view, id)) {
    // Not their HR: only a planner, and only the planning fields (BR-PLAN-48). HR for another team changes nothing here.
    const anything = changed(Object.keys(fields));
    const notPlanning = anything.filter(f => !PLANNER_EDIT_FIELDS.includes(f));
    if (anything.length && !view.planner) { res.status(403).json({ message: OUTSIDE_TEAM }); return; }
    if (notPlanning.length) { res.status(403).json({ message: `Only HR can change: ${notPlanning.join(', ')}` }); return; }
  }
  if (changed(['onLeaderboard']).length) {
    const refusal = tickRefusalOf(id, req.user?.teacherId, await isWholeSchoolHr(req));
    if (refusal) { res.status(403).json({ message: TICK_REFUSAL[refusal] }); return; }
  }
  const pay = changed(PAY_EDIT_FIELDS);
  if (pay.length && !view.pay) {
    res.status(403).json({ message: `Pay isn’t part of your access: ${pay.join(', ')}` });
    return;
  }

  // The lunch split must fit the length as it will be — HR may have changed it while the pop-up was open (ADR 0053).
  // Checked only when the split changes, so another save never fails on a split that HR's new length no longer fits.
  if (changed(['lunchParts']).length) {
    const minutes = ('lunchBreakMinutes' in fields ? fields.lunchBreakMinutes : existing.lunchBreakMinutes) ?? await defaultLunchMinutes();
    const problem = lunchPartsProblem(minutes, fields.lunchParts ?? 1);
    if (problem) { res.status(400).json({ message: problem }); return; }
  }

  // Reports to (staff-records.md Part B; ADR 0027) — the one rule, whenever it's sent, against their position as it will be.
  if ('reportsToTeacherId' in fields) {
    const problem = await checkReportsTo(db, { id, positionId: fields.positionId ?? existing.positionId ?? null }, fields.reportsToTeacherId ?? null);
    if (problem) { res.status(400).json({ message: problem }); return; }
  }

  // The confirmation date sits between the join date and the last working day, never in the future (BR-STAFF-21, 22) —
  // checked whenever any of the three is sent, against the others as saved, so a join date moved past it is refused too.
  if ('confirmedAt' in fields || 'createdAt' in fields || 'resignedAt' in fields) {
    const pick = (k: 'confirmedAt' | 'createdAt' | 'resignedAt') => (k in fields ? dayOf(fields[k] ?? null) : dayOf(existing[k]));
    const problem = confirmationProblem(pick('confirmedAt'), pick('createdAt'), pick('resignedAt'), malaysiaDate(new Date()));
    if (problem) { res.status(400).json({ message: problem }); return; }
  }

  const { resignedAt, createdAt, dob, confirmedAt, ...rest } = fields;
  const setData: any = { ...rest, updatedAt: new Date() };
  // New branches: their subjects follow them by name to the same subject at each branch (ADR 0051) — HR no longer sees them.
  if (changed(['branchIds']).length) {
    const allowed = (('allowedSubjectIds' in fields ? fields.allowedSubjectIds : parseJson(existing.allowedSubjectIds)) ?? []) as string[];
    if (allowed.length) {
      const all = await db.select({ id: subjects.id, name: subjects.name, branchId: subjects.branchId }).from(subjects);
      setData.allowedSubjectIds = rematchSubjects(allowed, all, fields.branchIds ?? []);
    }
  }
  if (confirmedAt !== undefined) setData.confirmedAt = confirmedAt ? new Date(confirmedAt.slice(0, 10)) : null;
  if (resignedAt !== undefined) setData.resignedAt = resignedAt ? new Date(resignedAt) : null;
  if (createdAt !== undefined && createdAt) setData.createdAt = new Date(createdAt);
  if (dob !== undefined) setData.dob = dob ? new Date(dob) : null;
  if (medicalOwnLimitSen === undefined) await db.update(teachers).set(setData).where(eq(teachers.id, id));
  else {
    // One save, all or nothing (ADR 0061). The limit first: it takes the person's row lock, the one claims are saved under.
    const actor = await medicalActorOf(req.user!);
    // Removed since the read above: writeOwnLimit found no row to lock and wrote nothing, so nothing is saved.
    const found = await lockedTransaction(async tx => {
      if (!(await writeOwnLimit(tx, actor, id, medicalOwnLimitSen))) return false;
      await tx.update(teachers).set(setData).where(eq(teachers.id, id));
      return true;
    });
    if (!found) { res.status(404).json({ message: 'Teacher not found' }); return; }
  }
  const [updated] = await db.select().from(teachers).where(eq(teachers.id, id));
  if (!updated) { res.status(404).json({ message: 'Teacher not found' }); return; }
  // Back as they may see it — never pay or personal data they couldn't read (a planner, a Team Lead without pay).
  res.json(asSeenBy(view, normalizeTeacher(updated), req.user?.teacherId));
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

/** Each class's preferred days: Monday (0) to Friday (4), each once (FB-121; BR-PLAN-78); a bounded number of classes. */
export const MAX_PREFERRED_CLASSES = 200;
const preferredDaysSchema = z.record(z.string().min(1).max(36),
  z.array(z.number().int().min(0).max(4)).max(5).refine(days => new Set(days).size === days.length, 'Each day once.'))
  .refine(m => Object.keys(m).length <= MAX_PREFERRED_CLASSES, `At most ${MAX_PREFERRED_CLASSES} classes.`);

/** A time of day, minutes from midnight (1440 = midnight at the day's end). */
const minuteOfDay = z.number().int().min(0).max(1440);

const createSubjectSchema = z.object({
  name: z.string().min(1),
  branchId: z.string().min(1).max(36).nullable().optional(),
  color: z.string().min(1).max(7),
  lessonsPerWeek: z.number().int().positive().optional(),
  // A lesson is 15 min to 4 h (BR-PLAN-113; ADR 0057).
  defaultDuration: z.number().int().min(MIN_BLOCK_MINUTES).max(MAX_BLOCK_MINUTES).optional(),
  classLessons: z.record(z.string(), z.number().int().min(0)).optional(),
  maxPerDay: z.number().int().min(1).max(MAX_LESSONS_PER_DAY).nullable().optional(),
  classPreferredDays: preferredDaysSchema.nullable().optional(),
  // Its allowed time (ADR 0058): both or neither, checked with the lesson length below.
  allowedStartMinute: minuteOfDay.nullable().optional(),
  allowedEndMinute: minuteOfDay.nullable().optional(),
});

export async function createSubject(req: Request, res: Response): Promise<void> {
  const parsed = createSubjectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const defaultDuration = parsed.data.defaultDuration ?? DEFAULT_LESSON_MINUTES;
  const allowedStartMinute = parsed.data.allowedStartMinute ?? null, allowedEndMinute = parsed.data.allowedEndMinute ?? null;
  const windowProblem = subjectWindowProblem(allowedStartMinute, allowedEndMinute, defaultDuration);
  if (windowProblem) { res.status(400).json({ message: windowProblem }); return; }
  const id = randomUUID();
  await db.insert(subjects).values({ id, name: parsed.data.name, color: parsed.data.color, lessonsPerWeek: parsed.data.lessonsPerWeek ?? null, defaultDuration, classLessons: parsed.data.classLessons ?? null, maxPerDay: parsed.data.maxPerDay ?? null, classPreferredDays: cleanPreferredDays(parsed.data.classPreferredDays), allowedStartMinute, allowedEndMinute, branchId: parsed.data.branchId ?? null, createdAt: new Date() });
  const [created] = await db.select().from(subjects).where(eq(subjects.id, id));
  res.status(201).json(created);
}

const updateSubjectSchema = z.object({
  name: z.string().min(1).optional(),
  branchId: z.string().min(1).max(36).nullable().optional(),
  color: z.string().min(1).max(7).optional(),
  lessonsPerWeek: z.number().int().positive().nullable().optional(),
  // Up to MAX_BLOCK_MINUTES — a longer length saved before stays saveable as it is (BR-PLAN-114), checked below.
  defaultDuration: z.number().int().min(MIN_BLOCK_MINUTES).max(24 * 60).nullable().optional(),
  classLessons: z.record(z.string(), z.number().int().min(0)).nullable().optional(),
  maxPerDay: z.number().int().min(1).max(MAX_LESSONS_PER_DAY).nullable().optional(),
  classPreferredDays: preferredDaysSchema.nullable().optional(),
  allowedStartMinute: minuteOfDay.nullable().optional(),
  allowedEndMinute: minuteOfDay.nullable().optional(),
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

  const d = parsed.data;
  if (d.defaultDuration != null && d.defaultDuration > MAX_BLOCK_MINUTES && d.defaultDuration !== existing.defaultDuration) {
    res.status(400).json({ message: `A lesson is at most ${MAX_BLOCK_MINUTES / 60} h.` }); return;
  }
  // The allowed time as it would be saved, against the lesson length as it would be — a longer lesson that no longer
  // fits the window is refused too (BR-PLAN-120).
  const pick = <K extends 'allowedStartMinute' | 'allowedEndMinute' | 'defaultDuration'>(k: K) => (d[k] !== undefined ? d[k] ?? null : existing[k]);
  const windowProblem = subjectWindowProblem(pick('allowedStartMinute'), pick('allowedEndMinute'), pick('defaultDuration'));
  if (windowProblem) { res.status(400).json({ message: windowProblem }); return; }

  // Preferred days are saved tidied; left out of the save, they stay as they were (an older page never sends them).
  const { classPreferredDays, ...rest } = parsed.data;
  await db.update(subjects).set({ ...rest, ...(classPreferredDays !== undefined ? { classPreferredDays: cleanPreferredDays(classPreferredDays) } : {}) }).where(eq(subjects.id, id));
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
  // Only notes or the lock changing: it isn't placed anew, so the lunch placement rules don't apply (ADR 0053); a new
  // subject on it still answers to that subject's allowed time (ADR 0058).
  const was = toPlanBlock(existing);
  const problems = await checkBlock(merged, existing.weekDate, {
    sameBranchToo: !d.skipConflictCheck, placing: movesBlock(was, merged), subjectChanged: (was.subjectId ?? null) !== (merged.subjectId ?? null),
  });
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
  // Never copy blocks onto someone who isn't planned (BR-PLAN-62).
  const off = await notPlannedOn(sourceBlocks);
  if (off) { res.status(409).json(notPlannedBody(off)); return; }
  // …nor lessons outside their subject's allowed time: copying places them anew (BR-PLAN-118; ADR 0058).
  const outside = await outsideSubjectTimeRefusal(sourceBlocks, 'copy the week');
  if (outside) { res.status(409).json(outside); return; }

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
  /** Undo / redo: puts back a week that existed (ADR 0053). */
  restore: z.boolean().optional(),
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
  const { weekDate, branchId, deletes, updates, creates, restore } = parsed.data;
  const r = await applyBlockChanges(new Date(weekDate), branchId, { deletes, updates: updates.map(u => ({ id: u.id, data: fullData(u.data) })), creates: creates.map(fullData) }, { restore });
  if ('problem' in r) { res.status(409).json({ message: r.problem }); return; }
  res.json(r);
}

export async function replaceBlocks(req: Request, res: Response): Promise<void> {
  const parsed = replaceSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Validation error', errors: parsed.error.issues }); return; }
  const { weekDate, branchId, blocks } = parsed.data;
  const done = await replaceOrRefuse(res, () => replaceBranchWeek(new Date(weekDate), branchId, blocks.map(b => ({
    dayOfWeek: b.dayOfWeek, startMinute: b.startMinute, durationMinutes: b.durationMinutes,
    teacherId: b.teacherId ?? null, subjectId: b.subjectId ?? null, taskId: b.taskId ?? null, classroomId: b.classroomId ?? null,
    assignedTeacherIds: b.assignedTeacherIds ?? null, notes: b.notes ?? null, isLocked: b.isLocked ?? false,
  }))));
  if (done) res.json({ blockCount: done.count });
}


/** Write a branch's week — or answer 409 with the double-booking that stops it. Null when refused. */
async function replaceOrRefuse<T>(res: Response, write: () => Promise<T>): Promise<T | null> {
  try { return await write(); }
  catch (e) {
    if (e instanceof WeekClashError) { res.status(409).json({ message: e.message }); return null; }
    if (e instanceof NotPlannedError) { res.status(409).json(notPlannedBody(e.result)); return null; }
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
    lastActionKind: savedTimetables.lastActionKind,
    lastActionByName: savedTimetables.lastActionByName,
    lastActionAt: savedTimetables.lastActionAt,
  }).from(savedTimetables).where(branchId ? eq(savedTimetables.branchId, branchId) : undefined).orderBy(desc(savedTimetables.updatedAt))
    // Who published / scheduled / unpublished it (BR-PLAN-59), as one field — never the user id.
    .then(list => list.map(({ lastActionKind, lastActionByName, lastActionAt, ...r }) => ({ ...r, lastAction: lastActionOf({ lastActionKind, lastActionByName, lastActionAt }) })));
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
  // Unreadable stored blocks must not empty the working week: refuse before replacing anything.
  const stored = typeof saved.blocks === 'string' ? (() => { try { return JSON.parse(saved.blocks as string); } catch { return null; } })() : saved.blocks;
  if (!Array.isArray(stored)) { res.status(400).json({ message: 'This timetable can’t be read — nothing was changed.' }); return; }
  // A deleted task can't come back (BR-PLAN-35): its blocks are left out, and named so the planner knows why.
  const live = await liveTaskIds();
  const leftOut = deletedTasksIn(stored, live);
  const blockData = (stored as BlockData[]).filter(b => !b.taskId || live.has(b.taskId));
  const week = blockData.map(b => ({ ...b, assignedTeacherIds: idList(b.assignedTeacherIds) }));
  // Someone on it who isn't planned any more: their blocks are kept, marked, and named (BR-PLAN-63 (5); ADR 0039).
  const done = await replaceOrRefuse(res, () => replaceBranchWeek(new Date(weekDate), branchId, week, { keepNotPlanned: true }));
  if (done) res.json({ message: 'Timetable loaded', blockCount: done.count, leftOut, notPlanned: done.notPlanned });
}

const liveTaskIds = async () => new Set((await db.select({ id: plannerTasks.id }).from(plannerTasks)).map(t => t.id));

/** Each branch keeps at most this many drafts. */
export const MAX_DRAFTS = 10;

/** Publish now, or schedule for a date ({ at }) — e.g. next year's timetable from 1 Jan; the current one stays until then. */
const publishSchema = z.object({ at: z.string().datetime({ offset: true }).nullable().optional() });
export async function publishTimetable(req: Request, res: Response): Promise<void> {
  const parsed = publishSchema.safeParse(req.body ?? {});
  if (!parsed.success) { res.status(400).json({ message: 'Pick a valid date to publish on.' }); return; }
  // Staff never get a timetable holding a deleted task (BR-PLAN-35) — open it and save it first (Load leaves it out).
  const [saved] = await db.select({ blocks: savedTimetables.blocks }).from(savedTimetables).where(eq(savedTimetables.id, req.params.id));
  const gone = saved ? deletedTasksIn(saved.blocks, await liveTaskIds()) : [];
  if (gone.length) {
    res.status(409).json({ message: `This timetable still has “${gone[0].name}”, which was deleted. Open it and save it before publishing.` });
    return;
  }
  // Staff never get a timetable with blocks on someone who isn't planned (left, position unticked) — BR-PLAN-63.
  const off = saved ? await notPlannedOn(blocksOf(saved.blocks)) : null;
  if (off) { res.status(409).json(notPlannedBody(off)); return; }
  // …nor one with lessons outside their subject's allowed time (BR-PLAN-121 (3); ADR 0058).
  const outside = saved ? await outsideSubjectTimeRefusal(blocksOf(saved.blocks) as BlockData[], parsed.data.at ? 'schedule' : 'publish') : null;
  if (outside) { res.status(409).json(outside); return; }
  const r = await publishTimetableNow(req.params.id, parsed.data.at ? new Date(parsed.data.at) : null, await actionBy(req));
  if (!r) { res.status(404).json({ message: 'That timetable isn’t there any more.' }); return; }
  res.json({ id: req.params.id, ...r });
}

/**
 * The 409 body when lessons of `blocks` are outside their subject's allowed time — how many, of which subjects (the
 * screen names the subject when there is one), and the first (earliest day, then time, then class) for "Go to the
 * first" — or null (ADR 0058). `to`: what they stop, in the message.
 */
async function outsideSubjectTimeRefusal(blocks: Pick<BlockData, 'dayOfWeek' | 'startMinute' | 'durationMinutes' | 'subjectId' | 'taskId' | 'classroomId'>[], to: string) {
  const ctx = await planContext();
  const r = outsideSubjectTime(blocks.map(b => ({ ...b, subjectId: b.subjectId ?? null, taskId: b.taskId ?? null, classroomId: b.classroomId ?? null })), ctx);
  return r.count ? { code: OUTSIDE_SUBJECT_TIME, count: r.count, subjectIds: r.subjectIds, first: r.first, message: outsideSubjectTimeMessage(r, ctx, to) } : null;
}

/** The signed-in person, as a timetable records who published it (BR-PLAN-59). */
async function actionBy(req: Request): Promise<ActionBy> {
  return { userId: req.user!.id, name: await nameOf(req.user!.id, req.user!.email) };
}

/** Back to a draft: unpublish, or cancel a schedule. */
export async function unpublishTimetable(req: Request, res: Response): Promise<void> {
  if (!(await unpublishTimetableNow(req.params.id, await actionBy(req)))) { res.status(404).json({ message: 'That timetable isn’t there any more.' }); return; }
  res.json({ id: req.params.id, status: 'draft' });
}

export async function deleteSavedTimetable(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  await db.delete(savedTimetables).where(eq(savedTimetables.id, id));
  res.json({ message: 'Deleted' });
}
