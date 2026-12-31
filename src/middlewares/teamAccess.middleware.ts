import type { Request, Response, NextFunction } from 'express';
import { asyncMiddleware } from '../utils/asyncHandler.js';
import { MODULES } from '../constants/authModules.js';
import { PLAN_TIMETABLE_VIEW, POINTS_GRANT_VIEW, TRAINING_LIST_FUNCTION, TRAINING_RECORD_FUNCTION } from '../constants/accessRoles.js';
import {
  NO_RECORD_REFUSAL, trainingRecordRefusal, type TrainingListAccess, type TrainingRecordRefusal, type TrainingRecorderActor,
} from '../services/externalTraining.logic.js';
import { OWN_INCENTIVE_REFUSAL } from '../services/payIncentives.logic.js';
import { isAdminRole, isOwnTeacher, resolveGrants } from './auth.middleware.js';
import { OUTSIDE_TEAM, SEE_ALL_STAFF_VIEW, SEE_PAY_VIEW, inStaffScope, lineBelow, staffScopeFor } from '../services/performanceScope.service.js';
import { holdsGrantPoints, pointsActorOf, pointsTargetOf } from '../services/pointsAccess.service.js';
import { pointsChangeRefusal } from '../services/points.logic.js';
import { boardPhotoLinkIsValid } from '../services/boardPhotoLink.logic.js';

// HRMS access to one staff member's record (/teachers/:teacherId/…), by
// reporting line and by pay:
//  • the HR module alone = the people below you in the reporting line, no pay
//    (a Team Lead);
//  • "Whole-school HR" (HR_SEE_ALL_STAFF) = every staff member, plus the
//    school-wide HR desks (recruitment, new staff, onboarding, rewards);
//  • "See pay & salaries" (HR_SEE_PAY) = pay, for whoever you can see;
//  • "Grant points" (HR_POINTS_GRANT) = grant, deduct, correct or remove points
//    for the people below you in the Reports-to chain — never your own or a
//    leaver's, admins included; admins for anyone else (pointsChangeRefusal,
//    ADR 0042). Whole-school HR alone sees everyone's points but changes none.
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
  return asyncMiddleware(async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const refusal = await teamRefusal(rule, req, req.params[param]);
    if (refusal) { res.status(403).json({ message: refusal }); return; }
    next();
  });
}

/**
 * selfOrTeam's rule as a check, for a record found by its own id rather than a `:teacherId` in the path (one
 * redemption): themselves, an admin, or HR for someone in their team.
 */
export const mayReadRecordOf = async (req: Request, teacherId: string): Promise<boolean> =>
  (await teamRefusal({ self: true, pay: false }, req, teacherId)) === null;

/**
 * teamPay's rule as a check, for a pay field sent on a route with another gate (the medical own limit on the staff
 * record's PUT; ADR 0061): why the caller may not change this person's pay, or null.
 */
export const payChangeRefusal = (req: Request, teacherId: string): Promise<string | null> =>
  teamRefusal({ self: false, pay: true }, req, teacherId);

/** Read a staff member's record: themselves, or HR for someone in their team (everyone with Whole-school HR). */
export const selfOrTeam = (param = 'teacherId') => teamRule({ self: true, pay: false }, param);
/** Change a staff member's record: HR for someone in their team (not the person themselves). */
export const teamMember = (param = 'teacherId') => teamRule({ self: false, pay: false }, param);
/** Read someone's pay: themselves, or HR with "See pay & salaries" for someone in their team. */
export const selfOrTeamPay = (param = 'teacherId') => teamRule({ self: true, pay: true }, param);
/** Change someone's pay: HR with "See pay & salaries", for someone in their team. */
export const teamPay = (param = 'teacherId') => teamRule({ self: false, pay: true }, param);

/**
 * Whether this user may read school-wide pay figures (payroll, staff cost, salary bands): admins, Finance and Analysis
 * for their reports, and in HR only those with "See pay & salaries". The one copy behind payrollAccess() and the replies
 * that leave pay out for everyone else (positions).
 */
export async function seesPayroll(req: Request): Promise<boolean> {
  if (isAdminRole(req.user?.role)) return true;
  const { modules, views } = await resolveGrants(req.user!.id);
  return modules.has(MODULES.FINANCE) || modules.has(MODULES.ANALYSIS) || (modules.has(MODULES.HR) && views.has(SEE_PAY_VIEW));
}

/** School-wide pay figures (payroll, staff cost): whoever seesPayroll. */
export function payrollAccess() {
  return asyncMiddleware(async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (await seesPayroll(req)) { next(); return; }
    res.status(403).json({ message: NO_PAY });
  });
}

/** HR with Whole-school HR, or an admin: what wholeSchoolHr() lets through, for a part of a reply that only they get. */
export async function isWholeSchoolHr(req: Request): Promise<boolean> {
  if (isAdminRole(req.user?.role)) return true;
  const { modules, views } = await resolveGrants(req.user!.id);
  return modules.has(MODULES.HR) && views.has(SEE_ALL_STAFF_VIEW);
}

/**
 * Someone's strengths (FB-116; BR-PTS-195; ADR 0052): the person; and, view-only, those who may see their points — anyone
 * above them in the reporting line, whole-school HR and admins. Not planners, not colleagues.
 */
export function strengthsReader(param = 'teacherId') {
  return asyncMiddleware(async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (isOwnTeacher(req, param) || (await isWholeSchoolHr(req))) { next(); return; }
    const me = req.user?.teacherId;
    if (me && (await lineBelow(me)).has(req.params[param])) { next(); return; }
    res.status(403).json({ message: OUTSIDE_TEAM });
  });
}

/**
 * A reward receipt (ADR 0073; BR-PTS-325): its owner, or whole-school HR and admins. Never a manager in the line, team-scoped
 * HR or a colleague. The handler then checks the receipt is this person's, with one 404 for every refusal.
 */
export function selfOrWholeSchoolHr(param = 'teacherId') {
  return asyncMiddleware(async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (isOwnTeacher(req, param) || (await isWholeSchoolHr(req))) { next(); return; }
    res.status(404).json({ message: 'File not found' });
  });
}

/** The school-wide HR desks (recruitment, new staff, onboarding, the reward workbench): HR with Whole-school HR. */
export function wholeSchoolHr() {
  return asyncMiddleware(async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (await isWholeSchoolHr(req)) { next(); return; }
    res.status(403).json({ message: 'That’s for whole-school HR.' });
  });
}

/** School-wide pay set-up (positions and their salaries, level incentives, allowance types): HR with "See pay & salaries". */
export function hrWithPay() {
  return asyncMiddleware(async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (isAdminRole(req.user?.role)) { next(); return; }
    const { modules, views } = await resolveGrants(req.user!.id);
    if (modules.has(MODULES.HR) && views.has(SEE_PAY_VIEW)) { next(); return; }
    res.status(403).json({ message: NO_PAY });
  });
}

/**
 * Which parts of the external-training list this user may change (ADR 0095 §5): the courses with "Manage the training
 * list", the allowance with "See pay & salaries" — both in the HR module — and everything for an admin.
 */
export async function trainingListAccessOf(req: Request): Promise<TrainingListAccess> {
  if (isAdminRole(req.user?.role)) return { manageList: true, seePay: true };
  const { modules, views } = await resolveGrants(req.user!.id);
  const hr = modules.has(MODULES.HR);
  return { manageList: hr && views.has(TRAINING_LIST_FUNCTION), seePay: hr && views.has(SEE_PAY_VIEW) };
}

/**
 * Settings → External training: admins, and the HR module with "Manage the training list" or "See pay & salaries". The
 * caller's access is left in `res.locals.trainingAccess`; each part of a save is checked against it (trainingChangeRefusal).
 */
export function trainingListAccess() {
  return asyncMiddleware(async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const access = await trainingListAccessOf(req);
    if (!access.manageList && !access.seePay) { res.status(403).json({ message: 'The training list isn’t part of your access.' }); return; }
    res.locals.trainingAccess = access;
    next();
  });
}

/** The recorder as trainingRecordRefusal needs them; the staff scope is read only when the rule gets that far. */
async function trainingRecorderOf(req: Request): Promise<TrainingRecorderActor> {
  const teacherId = req.user?.teacherId ?? null;
  if (isAdminRole(req.user?.role)) return { isAdmin: true, teacherId, holdsRecordFunction: true, inScope: () => true };
  const { modules, views } = await resolveGrants(req.user!.id);
  const holdsRecordFunction = modules.has(MODULES.HR) && views.has(TRAINING_RECORD_FUNCTION);
  const scope = holdsRecordFunction ? await staffScopeFor({ id: req.user!.id, role: req.user!.role, teacherId }) : null;
  return { isAdmin: false, teacherId, holdsRecordFunction, inScope: id => !!scope && inStaffScope(scope, id) };
}

const RECORD_REFUSAL_WORDS: Record<TrainingRecordRefusal, string> = {
  own: OWN_INCENTIVE_REFUSAL, noFunction: NO_RECORD_REFUSAL, outsideTeam: OUTSIDE_TEAM,
};

/** Recording someone's training (tick; later approve and reject): trainingRecordRefusal, with its reason as a 403. */
export function trainingRecorder(param = 'teacherId') {
  return asyncMiddleware(async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const refusal = trainingRecordRefusal(await trainingRecorderOf(req), req.params[param]);
    if (refusal) { res.status(403).json({ message: RECORD_REFUSAL_WORDS[refusal] }); return; }
    next();
  });
}

/** Reading someone's training record: the person themselves, or whoever may record it (trainingRecordRefusal). */
export function selfOrTrainingRecorder(param = 'teacherId') {
  return asyncMiddleware(async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (isOwnTeacher(req, param)) { next(); return; }
    const refusal = trainingRecordRefusal(await trainingRecorderOf(req), req.params[param]);
    if (refusal) { res.status(403).json({ message: RECORD_REFUSAL_WORDS[refusal] }); return; }
    next();
  });
}

/**
 * Someone's published timetable (not an HR record): themselves; anyone above
 * them in the reporting line (their supervisor, and theirs); whoever may plan the
 * timetable (BR-PLAN-48) and whole-school HR; admins. Set by the reporting line — never by job title.
 */
export function selfOrLineManager(param = 'teacherId') {
  return asyncMiddleware(async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (isAdminRole(req.user?.role) || isOwnTeacher(req, param)) { next(); return; }
    const grants = await resolveGrants(req.user!.id);
    if (grants.views.has(PLAN_TIMETABLE_VIEW) || (grants.modules.has(MODULES.HR) && grants.views.has(SEE_ALL_STAFF_VIEW))) { next(); return; }
    const me = req.user!.teacherId;
    if (me && (await lineBelow(me)).has(req.params[param])) { next(); return; }
    res.status(403).json({ message: OUTSIDE_TEAM });
  });
}

/**
 * Saving a staff record (PUT /teachers/:id), which planning and HR share: whoever may plan the timetable (BR-PLAN-48),
 * anyone with the HR module, admins. Which fields each may change is the controller's (updateTeacher) — the teaching
 * set-up is planners' only (ADR 0051); classes and subjects are read by planners only.
 */
export function plannerOrHr() {
  return asyncMiddleware(async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (isAdminRole(req.user?.role)) { next(); return; }
    const { modules, views } = await resolveGrants(req.user!.id);
    if (views.has(PLAN_TIMETABLE_VIEW) || modules.has(MODULES.HR)) { next(); return; }
    res.status(403).json({ message: 'Forbidden: module not permitted' });
  });
}

/**
 * Who shadows whom (ADR 0079; BR-PLAN-131): set — and listed — by admins, whoever may plan the timetable, and whole-school
 * HR. The user's explicit either-or for this one case (it supersedes 0026 here only): team-only HR, managers and the two
 * people themselves never get in.
 */
export function shadowingSetter() {
  return asyncMiddleware(async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (await isWholeSchoolHr(req)) { next(); return; }
    const { views } = await resolveGrants(req.user!.id);
    if (views.has(PLAN_TIMETABLE_VIEW)) { next(); return; }
    res.status(403).json({ message: 'Only HR or someone who plans the timetable can set who shadows whom.' });
  });
}

/**
 * Grant or deduct someone's points (BR-PTS-113 to 118; ADR 0042): someone above them in their Reports-to chain holding
 * "Grant points", or an admin — never your own or a leaver's points (pointsChangeRefusal, the one rule).
 */
export function pointsGranter(param = 'teacherId') {
  return asyncMiddleware(async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const [actor, target] = await Promise.all([pointsActorOf(req.user!), pointsTargetOf(req.params[param])]);
    if (!target) { res.status(404).json({ message: 'Teacher not found' }); return; }
    const refusal = pointsChangeRefusal(actor, target);
    if (refusal) { res.status(403).json({ message: refusal }); return; }
    next();
  });
}

/**
 * HR's staff points list (B10): admins, or the HR module with "Grant points" or Whole-school HR. Whose points they see
 * is their staff scope (staffPointsFor) — their team, or everyone with Whole-school HR.
 */
export function pointsReader() {
  return asyncMiddleware(async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (isAdminRole(req.user?.role)) { next(); return; }
    const { modules, views } = await resolveGrants(req.user!.id);
    if (modules.has(MODULES.HR) && (views.has(POINTS_GRANT_VIEW) || views.has(SEE_ALL_STAFF_VIEW))) { next(); return; }
    res.status(403).json({ message: 'Staff happiness points are for HR with “Grant happiness points” or whole-school HR.' });
  });
}

/**
 * Correct or remove a grant or deduction (BR-PTS-8, 119): a first gate on "Grant points" (admins pass). The row names
 * whose points they are, so the line rule (pointsChangeRefusal) is the controller's.
 */
export function pointsCorrector() {
  return asyncMiddleware(async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (await holdsGrantPoints(req.user!)) { next(); return; }
    res.status(403).json({ message: 'Granting happiness points isn’t part of your access.' });
  });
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
  return asyncMiddleware(async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (isOwnTeacher(req, param)) { next(); return; }
    const me = req.user?.teacherId;
    if (me && (await lineBelow(me)).has(req.params[param])) { next(); return; }
    res.status(403).json({ message: OUTSIDE_TEAM });
  });
}

/** A photo on the Leaderboard: only by the link the board gave this same signed-in account (BR-PTS-58; ADR 0038). */
export function boardPhotoLink() {
  return (req: Request, res: Response, next: NextFunction): void => {
    const { teacherId, photoId, exp, sig } = req.params;
    if (boardPhotoLinkIsValid(req.user!.id, { teacherId, photoId, exp, sig })) { next(); return; }
    res.status(403).json({ message: 'This link has expired or isn’t valid.' });
  };
}
