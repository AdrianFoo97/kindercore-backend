import type { Request } from 'express';
import { isAdminRole, resolveGrants } from '../middlewares/auth.middleware.js';
import { PLAN_TIMETABLE_VIEW } from '../constants/accessRoles.js';
import type { teachers } from '../db/schema.js';
import { ALL_STAFF, SEE_PAY_VIEW, inStaffScope, staffScopeFor } from '../services/performanceScope.service.js';

// Staff records (/api/planner/teachers): who sees and changes which fields — moved out of planner.controller as is.
// asSeenBy is the one place a staff row is shaped for the person asking.

// ── Who may see / change what on a staff record ───────────────────────────
// The Teacher row carries pay (salary, rate, EPF…) and personal data
// (phone, date of birth). The teacher app and the planner both read
// and write this resource, so access is narrowed here, field by field:
//  • full rows   → Admin, Finance / Analysis staff, and HR for their
//    team (everyone with Whole-school HR), plus their own full row.
//  • planning rows → whoever may plan the timetable (BR-PLAN-53): the fields
//    planning needs (PLANNING_FIELDS) — never phone, date of birth or pay.
//  • everyone else gets colleagues' name + colour only.
//  • teaching set-up (PLANNER_EDIT_FIELDS: subjects, classes, how lunch is split) → only planners and admins, on any row,
//    their own included (ADR 0051, 0053). The lunch break's length is HR's, with working days and hours (ADR 0053).
//  • pay fields  → only Admin, Finance, Analysis or "See pay & salaries".
//  • personal edits → HR for their team; pay edits also need "See pay & salaries".
export const FULL_ROW_MODULES = ['FINANCE', 'ANALYSIS'];
/** What a planner sees of a colleague they can't see in full (BR-PLAN-53). */
export const PLANNING_FIELDS = [
  'id', 'name', 'color', 'isActive', 'branchIds', 'allowedSubjectIds', 'allowedClassroomIds',
  'workStartMinute', 'workEndMinute', 'workDays', 'lunchBreakMinutes', 'lunchParts',
] as const;
/**
 * A teacher's teaching set-up: only a planner (or admin) sees or changes it, whoever else may read the record (BR-PLAN-90;
 * ADR 0051). How their lunch is split is here; its length is HR's (ADR 0053).
 */
export const PLANNER_EDIT_FIELDS: readonly string[] = ['lunchParts', 'allowedSubjectIds', 'allowedClassroomIds'];
export const PAY_MODULES = ['FINANCE', 'ANALYSIS'];
/** Pay on the staff record — hidden from anyone who can't see pay. */
export const PAY_TEACHER_FIELDS = [
  'isFixedSalary', 'fixedSalaryAmount', 'salaryType', 'hourlyRate',
  'excludeFromProfitShare', 'excludeFromStaffCost', 'overrideProfitShareWeight', 'customProfitShareWeight',
  'hasEpf', 'hasSocso', 'hasEis',
] as const;
/** Changing these changes someone's pay (position and level set the salary). */
export const PAY_EDIT_FIELDS: readonly string[] = [...PAY_TEACHER_FIELDS, 'positionId', 'level'];
/** A teacher's working days and hours. */
export const WORK_HOURS_FIELDS = ['workStartMinute', 'workEndMinute', 'workDays'] as const;
/** Their work terms: working days, hours and the lunch break's length — HR's, never the Planner's (BR-PLAN-31, 100; ADR 0053). */
export const WORK_TERMS_FIELDS = [...WORK_HOURS_FIELDS, 'lunchBreakMinutes'] as const;

export const HR_ONLY_TEACHER_FIELDS = [
  'positionId', 'level', 'isFixedSalary', 'fixedSalaryAmount', 'salaryType', 'hourlyRate',
  'excludeFromProfitShare', 'excludeFromStaffCost', 'overrideProfitShareWeight', 'customProfitShareWeight',
  'hasEpf', 'hasSocso', 'hasEis', 'isActive', 'resignedAt', 'createdAt', 'phone', 'dob',
  // The confirmation date — the same people as the join date (BR-STAFF-20).
  'confirmedAt',
  // Who they report to decides who may appraise them — HR's call.
  'reportsToTeacherId',
  // Full- / part-time is their contract — and part-time weights profit share (payroll.service), so it changes pay.
  'employmentType',
  // Working days and hours are their contract and set hourly pay (payroll.service) — HR only, never the Planner (BR-PLAN-31);
  // so is the lunch break's length (ADR 0053).
  ...WORK_TERMS_FIELDS,
  // On the Leaderboard (ADR 0042) — and then only whole-school HR (planner.controller's updateTeacher).
  'onLeaderboard',
] as const;

/**
 * May this reader change this person's staff record — working days and hours included? HR with them in scope, or an
 * admin (BR-PLAN-31, 97). The one rule: updateTeacher's refusal and the Planner's "Set working hours" both ask it.
 */
export const hrFor = (view: { hr: boolean; scope: Parameters<typeof inStaffScope>[0] }, teacherId: string) =>
  view.hr && inStaffScope(view.scope, teacherId);

/** What this person may see across staff records. */
export async function staffViewOf(req: Request) {
  const user = { id: req.user!.id, role: req.user!.role, teacherId: req.user!.teacherId ?? null };
  if (isAdminRole(user.role)) return { fullRow: () => true, pay: true, hr: true, planner: true, scope: ALL_STAFF };
  const grants = await resolveGrants(user.id);
  const has = (m: string) => grants.modules.has(m);
  const hr = has('HR');
  const scope = hr ? await staffScopeFor(user) : { all: false, teacherIds: new Set<string>() };
  const wide = FULL_ROW_MODULES.some(has);
  return {
    fullRow: (id: string) => wide || id === user.teacherId || (hr && inStaffScope(scope, id)),
    pay: PAY_MODULES.some(has) || grants.views.has(SEE_PAY_VIEW),
    hr,
    planner: grants.views.has(PLAN_TIMETABLE_VIEW),
    scope,
  };
}

export type StaffView = Awaited<ReturnType<typeof staffViewOf>>;

/** One staff record as this person may see it: in full (pay only if they may), a planning row, or name + colour. */
export function asSeenBy<T extends Record<string, any>>(view: StaffView, row: T, own: string | null | undefined): Record<string, unknown> {
  if (view.fullRow(row.id)) {
    const full = view.pay || row.id === own ? row : withoutPay(row);
    return view.planner ? full : withoutTeachingSetUp(full);
  }
  if (view.planner) return Object.fromEntries(PLANNING_FIELDS.map(f => [f, row[f] ?? null]));
  return { id: row.id, name: row.name, color: row.color, isActive: row.isActive };
}

export function withoutTeachingSetUp<T extends Record<string, unknown>>(row: T): T {
  const copy: Record<string, unknown> = { ...row };
  for (const f of PLANNER_EDIT_FIELDS) delete copy[f];
  return copy as T;
}

export function withoutPay<T extends Record<string, unknown>>(row: T): T {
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
export function comparable(v: unknown): unknown {
  if (v === undefined || v === null || v === '') return null;
  const list = comparableList(v);
  if (list !== undefined) return list;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  return v;
}

/**
 * A staff row without its two onboarding checklists. HR's list is never sent to the new joiner it's about, so no staff
 * row carries either: Staff Onboarding and "My onboarding" have their own requests (ADR 0043). `onboardingCompleted` stays.
 */
export function withoutOnboardingLists<T extends {
  onboardingProgress?: unknown; selfOnboardingProgress?: unknown; onboardingTasksCreatedOn?: unknown; onboardingRemindedOn?: unknown;
}>(row: T) {
  // The lists, and the two onboarding dates that only the onboarding pages and reminders use.
  const { onboardingProgress: _hr, selfOnboardingProgress: _own, onboardingTasksCreatedOn: _made, onboardingRemindedOn: _told, ...rest } = row;
  return rest;
}

// mysql2 occasionally returns `json(...)` columns as raw strings (driver/version
// dependent). Normalize at the API boundary so the frontend always gets arrays.
export const parseJson = (v: unknown) => (typeof v === 'string' ? JSON.parse(v) : v);
export function normalizeTeacher(row: typeof teachers.$inferSelect) {
  return {
    ...withoutOnboardingLists(row),
    workDays: parseJson(row.workDays),
    allowedSubjectIds: parseJson(row.allowedSubjectIds),
    allowedClassroomIds: parseJson(row.allowedClassroomIds),
    branchIds: parseJson(row.branchIds),
  };
}

/**
 * A position carries an access role, and only an Admin grants access (invariant I6): nobody else moves their own staff
 * record onto another position — whoever they may move otherwise. Why not, or null. Unsent (undefined) or unchanged isn't a move.
 */
export function ownPositionRefusal(req: Request, teacherId: string, current: string | null, next: string | null | undefined): string | null {
  const moves = next !== undefined && next !== current;
  const own = !!req.user?.teacherId && req.user.teacherId === teacherId;
  return moves && own && !isAdminRole(req.user?.role) ? 'Only an Admin can change your own position.' : null;
}
