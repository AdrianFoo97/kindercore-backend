import type { Request, Response, NextFunction } from 'express';
import { MODULES } from '../constants/authModules.js';
import { PLAN_TIMETABLE_VIEW, POINTS_GRANT_VIEW } from '../constants/accessRoles.js';
import { isAdminRole, isOwnTeacher, resolveGrants } from './auth.middleware.js';
import { db } from '../db/client.js';
import { teachers } from '../db/schema.js';
import { teamOf } from '../services/appraisalScoring.service.js';
import { OUTSIDE_TEAM, SEE_ALL_STAFF_VIEW, SEE_PAY_VIEW, inStaffScope, staffScopeFor } from '../services/performanceScope.service.js';

// HRMS access to one staff member's record (/teachers/:teacherId/…), by
// reporting line and by pay:
//  • the HR module alone = the people below you in the reporting line, no pay
//    (a Team Lead);
//  • "Whole-school HR" (HR_SEE_ALL_STAFF) = every staff member, plus the
//    school-wide HR desks (recruitment, new staff, onboarding, rewards);
//  • "See pay & salaries" (HR_SEE_PAY) = pay, for whoever you can see;
//  • "Grant points" (HR_POINTS_GRANT) = grant or deduct points for whoever you
//    can see — never your own, admins included (pointsGranter); with
//    Whole-school HR too, correct or remove a grant (pointsCorrector).
// Admins pass everything else; a teacher always reaches their own record.
// Assigned per access role in Settings — never by job title.

const NO_PAY = 'Pay isn’t part of your access.';

type Rule = { self: boolean; pay: boolean };

/** Why this user may not reach `teacherId`'s record under the rule — or null when they may. The one copy of the rule. */
async function teamRefusal({ self, pay }: Rule, req: Request, teacherId: string): Promise<string | null> {
  if (isAdminRole(req.user?.role) || (self && !!req.user?.teacherId && req.user.teacherId === teacherId)) return null;
  const grants = await resolveGrants(req.user!.id);
  if (!grants.modules.has(MODULES.HR)) return 'Forbidden: not your record';
  if (pay && !grants.views.has(SEE_PAY_VIEW)) return NO_PAY;
  const scope = await staffScopeFor({ id: req.user!.id, role: req.user!.role, teacherId: req.user!.teacherId ?? null });
  return inStaffScope(scope, teacherId) ? null : OUTSIDE_TEAM;
}

function teamRule(rule: Rule, param: string) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const refusal = await teamRefusal(rule, req, req.params[param]);
    if (refusal) { res.status(403).json({ message: refusal }); return; }
    next();
  };
}

/**
 * selfOrTeam's rule as a check, for a record found by its own id rather than a `:teacherId` in the path (one
 * redemption): themselves, an admin, or HR for someone in their team.
 */
export const mayReadRecordOf = async (req: Request, teacherId: string): Promise<boolean> =>
  (await teamRefusal({ self: true, pay: false }, req, teacherId)) === null;

/** Read a staff member's record: themselves, or HR for someone in their team (everyone with Whole-school HR). */
export const selfOrTeam = (param = 'teacherId') => teamRule({ self: true, pay: false }, param);
/** Change a staff member's record: HR for someone in their team (not the person themselves). */
export const teamMember = (param = 'teacherId') => teamRule({ self: false, pay: false }, param);
/** Read someone's pay: themselves, or HR with "See pay & salaries" for someone in their team. */
export const selfOrTeamPay = (param = 'teacherId') => teamRule({ self: true, pay: true }, param);
/** Change someone's pay: HR with "See pay & salaries", for someone in their team. */
export const teamPay = (param = 'teacherId') => teamRule({ self: false, pay: true }, param);

/**
 * School-wide pay figures (payroll, staff cost): Finance and Analysis read
 * them for their reports; in HR only those with "See pay & salaries".
 */
export function payrollAccess() {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (isAdminRole(req.user?.role)) { next(); return; }
    const { modules, views } = await resolveGrants(req.user!.id);
    if (modules.has(MODULES.FINANCE) || modules.has(MODULES.ANALYSIS) || (modules.has(MODULES.HR) && views.has(SEE_PAY_VIEW))) { next(); return; }
    res.status(403).json({ message: NO_PAY });
  };
}

/** HR with Whole-school HR, or an admin: what wholeSchoolHr() lets through, for a part of a reply that only they get. */
export async function isWholeSchoolHr(req: Request): Promise<boolean> {
  if (isAdminRole(req.user?.role)) return true;
  const { modules, views } = await resolveGrants(req.user!.id);
  return modules.has(MODULES.HR) && views.has(SEE_ALL_STAFF_VIEW);
}

/** The school-wide HR desks (recruitment, new staff, onboarding, the reward workbench): HR with Whole-school HR. */
export function wholeSchoolHr() {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (await isWholeSchoolHr(req)) { next(); return; }
    res.status(403).json({ message: 'That’s for whole-school HR.' });
  };
}

/** School-wide pay set-up (positions and their salaries, level incentives, allowance types): HR with "See pay & salaries". */
export function hrWithPay() {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (isAdminRole(req.user?.role)) { next(); return; }
    const { modules, views } = await resolveGrants(req.user!.id);
    if (modules.has(MODULES.HR) && views.has(SEE_PAY_VIEW)) { next(); return; }
    res.status(403).json({ message: NO_PAY });
  };
}

/**
 * Someone's published timetable (not an HR record): themselves; anyone above
 * them in the reporting line (their supervisor, and theirs); whoever may plan the
 * timetable (BR-PLAN-48) and whole-school HR; admins. Set by the reporting line — never by job title.
 */
export function selfOrLineManager(param = 'teacherId') {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (isAdminRole(req.user?.role) || isOwnTeacher(req, param)) { next(); return; }
    const grants = await resolveGrants(req.user!.id);
    if (grants.views.has(PLAN_TIMETABLE_VIEW) || (grants.modules.has(MODULES.HR) && grants.views.has(SEE_ALL_STAFF_VIEW))) { next(); return; }
    const me = req.user!.teacherId;
    if (me && (await lineReportsOf(me)).has(req.params[param])) { next(); return; }
    res.status(403).json({ message: OUTSIDE_TEAM });
  };
}

/**
 * What planning and HR share (the staff list's planning fields, classes and subjects): whoever may plan the timetable
 * (BR-PLAN-48), anyone with the HR module, admins. Which fields each may change is the controller's (updateTeacher).
 */
export function plannerOrHr() {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (isAdminRole(req.user?.role)) { next(); return; }
    const { modules, views } = await resolveGrants(req.user!.id);
    if (views.has(PLAN_TIMETABLE_VIEW) || modules.has(MODULES.HR)) { next(); return; }
    res.status(403).json({ message: 'Forbidden: module not permitted' });
  };
}

/**
 * Grant or deduct someone's points (BR-PTS-31, 32; ADR 0037): the "Grant points" function, for the people in your team
 * (everyone, with Whole-school HR); admins for anyone. Never your own points — admins included.
 */
export function pointsGranter(param = 'teacherId') {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (isOwnTeacher(req, param)) { res.status(403).json({ message: 'You can’t grant points to yourself.' }); return; }
    if (isAdminRole(req.user?.role)) { next(); return; }
    if (!(await holdsGrantPoints(req))) {
      res.status(403).json({ message: 'Granting points isn’t part of your access.' }); return;
    }
    const scope = await staffScopeFor({ id: req.user!.id, role: req.user!.role, teacherId: req.user!.teacherId ?? null });
    if (!inStaffScope(scope, req.params[param])) { res.status(403).json({ message: OUTSIDE_TEAM }); return; }
    next();
  };
}

/** Holds "Grant points" (BR-PTS-31): admins, or the HR module with it. Whose points is the scope's; never one's own. */
export async function holdsGrantPoints(req: Request): Promise<boolean> {
  if (isAdminRole(req.user?.role)) return true;
  const { modules, views } = await resolveGrants(req.user!.id);
  return modules.has(MODULES.HR) && views.has(POINTS_GRANT_VIEW);
}

/** May correct or remove a grant or deduction (BR-PTS-8): admins, or whole-school HR holding "Grant points". */
export async function holdsPointsCorrect(req: Request): Promise<boolean> {
  if (isAdminRole(req.user?.role)) return true;
  const { modules, views } = await resolveGrants(req.user!.id);
  return modules.has(MODULES.HR) && views.has(SEE_ALL_STAFF_VIEW) && views.has(POINTS_GRANT_VIEW);
}

/**
 * HR's staff points list (B10): admins, or the HR module with "Grant points" or Whole-school HR. Whose points they see
 * is their staff scope (staffPointsFor) — their team, or everyone with Whole-school HR.
 */
export function pointsReader() {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (isAdminRole(req.user?.role)) { next(); return; }
    const { modules, views } = await resolveGrants(req.user!.id);
    if (modules.has(MODULES.HR) && (views.has(POINTS_GRANT_VIEW) || views.has(SEE_ALL_STAFF_VIEW))) { next(); return; }
    res.status(403).json({ message: 'Staff points are for HR with “Grant points” or whole-school HR.' });
  };
}

/**
 * Correct or remove a grant or deduction (BR-PTS-8): Whole-school HR holding "Grant points"; admins. The row names
 * whose points they are, so "never your own" is the controller's.
 */
export function pointsCorrector() {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (await holdsPointsCorrect(req)) { next(); return; }
    res.status(403).json({ message: 'Correcting points is for whole-school HR with “Grant points”.' });
  };
}

/**
 * Something only the person themselves may change (their personal tasks, ADR 0033; spending their points — redeem,
 * seen — ADR 0037). Nobody else — not their manager, HR, the Tools module or an admin.
 */
export function ownTeacher(param = 'teacherId') {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (isOwnTeacher(req, param)) { next(); return; }
    res.status(403).json({ message: 'Only the person themselves can change this.' });
  };
}

/**
 * Something private to the person that their managers may read (their personal tasks, ADR 0033): themselves, or anyone
 * above them in the reporting line. Unlike selfOrLineManager there's no shortcut for admins, Tools or whole-school HR —
 * they get in only when they're above the person in the line.
 */
export function selfOrLineAbove(param = 'teacherId') {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (isOwnTeacher(req, param)) { next(); return; }
    const me = req.user?.teacherId;
    if (me && (await lineReportsOf(me)).has(req.params[param])) { next(); return; }
    res.status(403).json({ message: OUTSIDE_TEAM });
  };
}

/** Everyone below this person in the reporting line. */
async function lineReportsOf(teacherId: string): Promise<Set<string>> {
  const rows = await db.select({ id: teachers.id, reportsTo: teachers.reportsToTeacherId }).from(teachers);
  return teamOf(teacherId, new Map(rows.map(r => [r.id, r.reportsTo ?? null])));
}
