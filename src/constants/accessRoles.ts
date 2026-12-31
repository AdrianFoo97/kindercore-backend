// Access roles: built-in roles (defined here, can't be edited) + roles an
// admin builds in Settings → Access roles (AuthRole rows). Both grant
// modules (whole areas of the app) and functions (finer actions inside a
// module, checked with requireView/hasView).
//
// Only list a function here once a requireView(...)/hasView(...) check for it
// exists — a role must never promise access the app doesn't enforce. A
// built-in role is added once what makes it different is really checked.
//
// Mirrored for the screens by GET /api/auth-roles (+ /auth-roles/catalog).
import { MODULES, type ModuleKey } from './authModules.js';

export interface AccessFunction { key: string; module: ModuleKey; label: string; description: string }

export const ACCESS_FUNCTIONS: AccessFunction[] = [
  { key: 'OPERATION_SOP_APPROVE', module: MODULES.OPERATION, label: 'Approve How-To Guide changes',
    description: 'Review and decide on How-To Guide changes staff submit.' },
  { key: 'OPERATION_INCIDENT_MANAGE', module: MODULES.OPERATION, label: 'Manage the incident log',
    description: 'See every incident report (not just your own), correct it, change its status and add to the follow-up log.' },
  { key: 'OPERATION_FACILITY_MANAGE', module: MODULES.OPERATION, label: 'Manage facility issues',
    description: 'See every facility issue staff report and mark it In progress or Resolved.' },
  { key: 'OPERATION_PURCHASE_MANAGE', module: MODULES.OPERATION, label: 'Manage the shopping list',
    description: 'See everything staff asked to be bought and tick items Bought (with cost and receipt) or Not buying.' },
  // School events (school-events.md BR-EV-2, 48–50; ADR 0022, 0026). Planning includes tracking (FUNCTION_INCLUDES).
  { key: 'OPERATION_EVENTS_MANAGE', module: MODULES.OPERATION, label: 'Plan school events',
    description: 'Plan the year’s school events: add them by month or date, confirm them to staff, change, cancel or delete them, copy a year’s plan, and keep the stage list.' },
  { key: 'OPERATION_EVENTS_TRACK', module: MODULES.OPERATION, label: 'Track upcoming school events',
    description: 'See the confirmed school events, coming up and past, move their stage as preparation goes, and read their history and managers’ notes. Never sees events still in planning.' },
  // The school timetable (operations-planner.md BR-PLAN-47 to 58; ADR 0034) — an Operation function, so a Supervisor plans
  // without the rest of Tools (templates, forms).
  { key: 'OPERATION_TIMETABLE_PLAN', module: MODULES.OPERATION, label: 'Plan the timetable',
    description: 'Open the Operations Planner for every branch: plan the week, Auto-plan, keep drafts, publish, schedule or unpublish timetables, and keep classes, subjects, tasks and the working day. Sees colleagues’ planning details only — never phone, date of birth or pay.' },
  { key: 'HR_SEE_ALL_STAFF', module: MODULES.HR, label: 'Whole-school HR — every staff member',
    description: 'Every staff record, appraisal, observation and points balance — not just the people who report to you — plus recruitment, new staff, onboarding and the reward workbench.' },
  { key: 'ANALYSIS_PROFIT_PUBLISH', module: MODULES.ANALYSIS, label: 'Publish profit sharing',
    description: 'Publish a month’s profit-sharing pool so staff see it on Pay, or take it back with a reason. Staff see no month until it’s published.' },
  // Its own function since the annual bonus is published apart from profit sharing (ADR 0090; pay-pools.md BR-POOL-42, 44).
  { key: 'ANALYSIS_BONUS_PUBLISH', module: MODULES.ANALYSIS, label: 'Publish the annual bonus',
    description: 'Publish a month’s annual bonus pool so staff see it on Pay, or take it back with a reason. Staff see no month until it’s published.' },
  { key: 'HR_SEE_PAY', module: MODULES.HR, label: 'See pay & salaries',
    description: 'Salaries, allowances, pay settings, payroll and medical claims for the staff they can see. Without it, HRMS shows no pay at all.' },
  // User, 2026-12-16 (ADR 0037) and 2026-12-18 (ADR 0042; points-rewards BR-PTS-113): granting points is its own function,
  // for the people below you in the reporting line only — checked by pointsChangeRefusal().
  { key: 'HR_POINTS_GRANT', module: MODULES.HR, label: 'Grant happiness points',
    description: 'Give happiness points to, take them off, or correct them for the people below them in the reporting line — directly or further down. Never their own; Whole-school HR doesn’t widen it.' },
  // An HR function (user, 2026-12-01; ADR 0019): it comes with the HR module, which also opens their team's staff records.
  { key: 'HR_NOTICES_POST', module: MODULES.HR, label: 'Post staff notices',
    description: 'Post notices to staff (everyone, or chosen branches / departments), ask them to confirm, see who has read them, and edit, withdraw or delete any notice. Comes with the HR module.' },
  // External training (external-training.md BR-TRN-10 to 12; ADR 0095 §5). Neither needs "See pay & salaries"; the
  // allowance fields of the list stay with it. Given once on release day to roles with HR and pay (externalTrainingGrant).
  { key: 'HR_TRAINING_LIST_MANAGE', module: MODULES.HR, label: 'Manage the training list',
    description: 'Add, rename, reorder and remove the external training courses, and set each one’s positions, how often it’s needed and whether it’s mandatory. The training allowance stays with “See pay & salaries”.' },
  { key: 'HR_TRAINING_RECORD', module: MODULES.HR, label: 'Record staff training',
    description: 'Tick external training done, and approve or reject the proofs staff send, for the people below them in the reporting line — everyone with Whole-school HR. Never their own. Shows no pay.' },
];
export const ACCESS_FUNCTION_KEYS = ACCESS_FUNCTIONS.map(f => f.key);
/** Manage the external-training list (ADR 0095 §5): checked by trainingListAccess(). */
export const TRAINING_LIST_FUNCTION = 'HR_TRAINING_LIST_MANAGE';
/** Record staff training — ticks and proof decisions for the people in their scope (ADR 0095 §5). */
export const TRAINING_RECORD_FUNCTION = 'HR_TRAINING_RECORD';
/** Plan the timetable (BR-PLAN-47): every planner gate checks this function, never the Tools module. */
export const PLAN_TIMETABLE_VIEW = 'OPERATION_TIMETABLE_PLAN';
/** Grant, deduct or correct points (BR-PTS-31, 113): checked by pointsChangeRefusal(), never the HR module alone. */
export const POINTS_GRANT_VIEW = 'HR_POINTS_GRANT';

/**
 * A function that brings others with it (ADR 0026): planning school events includes tracking them. One level only, in
 * the same module. Expanded once, where a person's roles are worked out (rolesHeldBy), so every check agrees.
 */
export const FUNCTION_INCLUDES: Record<string, string[]> = {
  OPERATION_EVENTS_MANAGE: ['OPERATION_EVENTS_TRACK'],
};

/** The functions with what they include added (no duplicates). */
export const withIncluded = (functions: readonly string[]): string[] =>
  [...new Set(functions.flatMap(f => [f, ...(FUNCTION_INCLUDES[f] ?? [])]))];

/** Publishing profit sharing — decided to be the Finance Manager's alone, so the Principal (otherwise every function) doesn't get it. */
export const PROFIT_PUBLISH_FUNCTION = 'ANALYSIS_PROFIT_PUBLISH';
/** Publishing the annual bonus (ADR 0090) — like profit sharing, the Finance Manager's, never the Principal's. */
export const BONUS_PUBLISH_FUNCTION = 'ANALYSIS_BONUS_PUBLISH';

/** What each module opens on its own (before any functions) — shown on every role so it's clear what it allows. Keep in step with the Navbar. */
export const MODULE_INCLUDES: Record<ModuleKey, string[]> = {
  MARKETING: ['Leads — add, update status, book visits, WhatsApp parents, delete and restore', 'Campaigns'],
  STUDENTS: ['Students — records, enrolment, withdraw and reactivate', 'Student onboarding'],
  HR: ['Staff records of their team (everyone below them in the reporting line) — no pay', 'Appraisals, appraisal schedule and practice observations — for their team', 'Career, training and points of their team'],
  FINANCE: ['Operating costs'],
  OPERATION: ['How-To Guides — use them and suggest changes', 'Report incidents and facility issues (their own)', 'Ask for items to be bought', 'Score appraisals they’re asked to do'],
  ANALYSIS: ['Reports — sales & marketing, sales, revenue, staff cost, operating cost, finance, profit sharing, annual bonus'],
  TOOLS: ['WhatsApp and message templates', 'Enquiry and job application forms, form links'],
};

export const BUILT_IN_ROLE_PREFIX = 'builtin:';

export interface BuiltInRole {
  id: string;
  /** The area it's listed under on Settings → Access roles. */
  area: string;
  name: string;
  description: string;
  modules: ModuleKey[];
  functions: string[];
}

const ALL_MODULES = Object.values(MODULES) as ModuleKey[];
const role = (key: string, area: string, name: string, description: string, modules: ModuleKey[], functions: string[] = []): BuiltInRole =>
  ({ id: BUILT_IN_ROLE_PREFIX + key, area, name, description, modules, functions });

export const BUILT_IN_ROLES: BuiltInRole[] = [
  role('MARKETING_EXECUTIVE', 'Marketing', 'Marketing Executive',
    'Leads, campaigns and the enquiry pipeline.', [MODULES.MARKETING]),
  role('FRONT_DESK_OFFICER', 'Admissions & Students', 'Front Desk Officer',
    'Students: records, enrolment, onboarding and attendance.', [MODULES.STUDENTS]),
  role('TEAM_LEAD', 'HRMS', 'Team Lead',
    'HRMS for the people under them in the reporting line — their records, appraisals, recording their training and granting points. No pay.', [MODULES.HR], [POINTS_GRANT_VIEW, TRAINING_RECORD_FUNCTION]),
  role('HR_MANAGER', 'HRMS', 'HR Manager',
    'All of HRMS for every staff member — recruitment, staff records, appraisals, staff notices, the training list and recording training — and granting points to the people below them. No pay.', [MODULES.HR],
    ['HR_SEE_ALL_STAFF', POINTS_GRANT_VIEW, 'HR_NOTICES_POST', TRAINING_LIST_FUNCTION, TRAINING_RECORD_FUNCTION]),
  role('HR_DIRECTOR', 'HRMS', 'HR Director',
    'Everything an HR Manager can, plus salaries, allowances, pay settings and payroll.', [MODULES.HR],
    ['HR_SEE_ALL_STAFF', 'HR_SEE_PAY', POINTS_GRANT_VIEW, 'HR_NOTICES_POST', TRAINING_LIST_FUNCTION, TRAINING_RECORD_FUNCTION]),
  role('ACCOUNTS_EXECUTIVE', 'Finance', 'Accounts Executive',
    'Finance: operating costs.', [MODULES.FINANCE]),
  role('FINANCE_MANAGER', 'Finance', 'Finance Manager',
    'Everything an Accounts Executive can, plus the Analysis reports and publishing profit sharing and the annual bonus.', [MODULES.FINANCE, MODULES.ANALYSIS], [PROFIT_PUBLISH_FUNCTION, BONUS_PUBLISH_FUNCTION]),
  role('TEACHER', 'Operation', 'Teacher',
    'Use guides, suggest improvements, report incidents and facility issues, request items. Their own appraisals, training and pay.', [MODULES.OPERATION]),
  role('SUPERVISOR', 'Operation', 'Supervisor',
    'Everything a Teacher can, plus approving guide changes, the incident log, the shopping list, following upcoming school events and planning the timetable. Scores appraisals for their team.',
    [MODULES.OPERATION], ['OPERATION_SOP_APPROVE', 'OPERATION_INCIDENT_MANAGE', 'OPERATION_PURCHASE_MANAGE', 'OPERATION_EVENTS_TRACK', 'OPERATION_TIMETABLE_PLAN']),
  role('OPERATIONS_MANAGER', 'Operation', 'Operations Manager',
    'Everything a Supervisor can, plus facility issues. Planning the year’s events is the Principal’s (BR-EV-50).',
    [MODULES.OPERATION], ['OPERATION_SOP_APPROVE', 'OPERATION_INCIDENT_MANAGE', 'OPERATION_PURCHASE_MANAGE', 'OPERATION_FACILITY_MANAGE', 'OPERATION_EVENTS_TRACK', 'OPERATION_TIMETABLE_PLAN']),
  role('PRINCIPAL', 'Management', 'Principal',
    'Every module and every function, for all staff — except publishing profit sharing and the annual bonus (the Finance Manager’s).', ALL_MODULES,
    ACCESS_FUNCTION_KEYS.filter(k => k !== PROFIT_PUBLISH_FUNCTION && k !== BONUS_PUBLISH_FUNCTION)),
  role('ANALYST', 'Management', 'Analyst',
    'The Analysis reports only.', [MODULES.ANALYSIS]),
];

export function isBuiltInRoleId(id: string | null | undefined): boolean {
  return !!id && id.startsWith(BUILT_IN_ROLE_PREFIX);
}

export function builtInRole(id: string | null | undefined): BuiltInRole | null {
  return BUILT_IN_ROLES.find(r => r.id === id) ?? null;
}

/** The old seeded roles (by name) and the built-in role that replaces each. */
export const REPLACED_ROLE_NAMES: Record<string, string> = {
  Teacher: BUILT_IN_ROLE_PREFIX + 'TEACHER',
  Supervisor: BUILT_IN_ROLE_PREFIX + 'SUPERVISOR',
  Principal: BUILT_IN_ROLE_PREFIX + 'PRINCIPAL',
};
