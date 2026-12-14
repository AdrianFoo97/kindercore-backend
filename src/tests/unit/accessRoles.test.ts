import { describe, it, expect } from 'vitest';
import { ACCESS_FUNCTIONS, ACCESS_FUNCTION_KEYS, BUILT_IN_ROLES, BUILT_IN_ROLE_PREFIX, FUNCTION_INCLUDES, MODULE_INCLUDES, withIncluded, PLAN_TIMETABLE_VIEW } from '../../constants/accessRoles.js';
import { ALL_MODULE_KEYS } from '../../constants/authModules.js';

describe('Access roles — built-in roles', () => {
  it('grants only modules and functions that exist, each function inside a module the role opens', () => {
    for (const r of BUILT_IN_ROLES) {
      for (const m of r.modules) expect(ALL_MODULE_KEYS).toContain(m);
      for (const f of r.functions) {
        expect(ACCESS_FUNCTION_KEYS).toContain(f);
        expect(r.modules).toContain(ACCESS_FUNCTIONS.find(x => x.key === f)!.module);
      }
    }
  });

  it('gives every built-in role different access — no two roles that only differ by name', () => {
    const shapes = BUILT_IN_ROLES.map(r => `${[...r.modules].sort().join()}|${[...r.functions].sort().join()}`);
    expect(new Set(shapes).size).toBe(shapes.length);
  });

  it('keeps built-in ids unique, marked as built-in and short enough to store', () => {
    const ids = BUILT_IN_ROLES.map(r => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id.startsWith(BUILT_IN_ROLE_PREFIX)).toBe(true);
      expect(id.length).toBeLessThanOrEqual(36);
    }
  });

  it('says what every module opens, so a role with no extra functions still shows what it can do', () => {
    for (const m of ALL_MODULE_KEYS) expect(MODULE_INCLUDES[m]?.length ?? 0).toBeGreaterThan(0);
  });
});

describe('Access roles — planning and tracking school events (ADR 0026)', () => {
  const fns = (key: string) => withIncluded(BUILT_IN_ROLES.find(r => r.id === `${BUILT_IN_ROLE_PREFIX}${key}`)!.functions);

  it('makes “Plan school events” include “Track upcoming school events” — one level, in the same module, never twice in the list (BR-EV-49)', () => {
    expect(FUNCTION_INCLUDES.OPERATION_EVENTS_MANAGE).toEqual(['OPERATION_EVENTS_TRACK']);
    expect(withIncluded(['OPERATION_EVENTS_MANAGE'])).toEqual(['OPERATION_EVENTS_MANAGE', 'OPERATION_EVENTS_TRACK']);
    expect(withIncluded(['OPERATION_EVENTS_MANAGE', 'OPERATION_EVENTS_TRACK'])).toEqual(['OPERATION_EVENTS_MANAGE', 'OPERATION_EVENTS_TRACK']);
    expect(withIncluded(['OPERATION_EVENTS_TRACK'])).toEqual(['OPERATION_EVENTS_TRACK']);
    expect(withIncluded([])).toEqual([]);
    const moduleOf = (k: string) => ACCESS_FUNCTIONS.find(f => f.key === k)?.module;
    for (const [fn, included] of Object.entries(FUNCTION_INCLUDES)) {
      for (const inc of included) {
        expect(moduleOf(inc), `${fn} → ${inc}`).toBe(moduleOf(fn));
        expect(FUNCTION_INCLUDES[inc] ?? [], `${inc} includes nothing further`).toEqual([]);
      }
    }
  });

  it('labels the two functions as the school sees them — Plan’s description leaving “includes Track” to the editor’s Included mark (BR-EV-48)', () => {
    const plan = ACCESS_FUNCTIONS.find(f => f.key === 'OPERATION_EVENTS_MANAGE')!;
    expect(plan).toMatchObject({ label: 'Plan school events', module: 'OPERATION' });
    expect(plan.description).toMatch(/keep the stage list.$/);
    expect(plan.description).not.toMatch(/Includes Track/i);
    expect(ACCESS_FUNCTIONS.find(f => f.key === 'OPERATION_EVENTS_TRACK')).toMatchObject({ label: 'Track upcoming school events', module: 'OPERATION' });
  });

  it('gives the Principal both, the Supervisor and the Operations Manager tracking only, and no other built-in role either (BR-EV-50, AC-EV-48)', () => {
    expect(fns('PRINCIPAL')).toEqual(expect.arrayContaining(['OPERATION_EVENTS_MANAGE', 'OPERATION_EVENTS_TRACK']));
    for (const key of ['SUPERVISOR', 'OPERATIONS_MANAGER']) {
      expect(fns(key), key).toContain('OPERATION_EVENTS_TRACK');
      expect(fns(key), key).not.toContain('OPERATION_EVENTS_MANAGE');
    }
    for (const r of BUILT_IN_ROLES.filter(r => !['PRINCIPAL', 'SUPERVISOR', 'OPERATIONS_MANAGER'].some(k => r.id === `${BUILT_IN_ROLE_PREFIX}${k}`))) {
      expect(withIncluded(r.functions).filter(f => f.startsWith('OPERATION_EVENTS_')), r.id).toEqual([]);
    }
  });
});

describe('Access roles — planning the timetable (operations-planner.md BR-PLAN-47, 50, 52; ADR 0034)', () => {
  const builtIn = (key: string) => BUILT_IN_ROLES.find(r => r.id === `${BUILT_IN_ROLE_PREFIX}${key}`)!;
  const PLANS = ['SUPERVISOR', 'OPERATIONS_MANAGER', 'PRINCIPAL'];

  it('lists “Plan the timetable” under Operation with the description admins read in Settings → Access roles (BR-PLAN-47)', () => {
    expect(ACCESS_FUNCTIONS.find(f => f.key === 'OPERATION_TIMETABLE_PLAN')).toEqual({
      key: 'OPERATION_TIMETABLE_PLAN', module: 'OPERATION', label: 'Plan the timetable',
      description: 'Open the Operations Planner for every branch: plan the week, Auto-plan, keep drafts, publish, schedule or unpublish timetables, and keep classes, subjects, tasks and the working day. Sees colleagues’ planning details only — never phone, date of birth or pay.',
    });
    expect(PLAN_TIMETABLE_VIEW).toBe('OPERATION_TIMETABLE_PLAN');
  });

  it('gives it to the Supervisor, the Operations Manager and the Principal — and to no other built-in role (BR-PLAN-50, AC-PLAN-59)', () => {
    for (const key of PLANS) expect(withIncluded(builtIn(key).functions), key).toContain('OPERATION_TIMETABLE_PLAN');
    const others = BUILT_IN_ROLES.filter(r => !PLANS.some(k => r.id === `${BUILT_IN_ROLE_PREFIX}${k}`));
    expect(others.map(r => r.id)).toEqual(expect.arrayContaining(['TEACHER', 'TEAM_LEAD', 'HR_MANAGER', 'HR_DIRECTOR', 'ACCOUNTS_EXECUTIVE', 'FINANCE_MANAGER', 'MARKETING_EXECUTIVE', 'FRONT_DESK_OFFICER', 'ANALYST'].map(k => `${BUILT_IN_ROLE_PREFIX}${k}`)));
    for (const r of others) expect(withIncluded(r.functions), r.id).not.toContain('OPERATION_TIMETABLE_PLAN');
    // Nothing else brings it along.
    expect(Object.entries(FUNCTION_INCLUDES).filter(([, inc]) => inc.includes('OPERATION_TIMETABLE_PLAN'))).toEqual([]);
  });

  it('says so in the Supervisor’s and Operations Manager’s descriptions, and the Tools module no longer lists the Planner (BR-PLAN-50, 52)', () => {
    expect(builtIn('SUPERVISOR').description).toMatch(/planning the timetable/);
    expect(builtIn('OPERATIONS_MANAGER').description).toMatch(/^Everything a Supervisor can/);
    expect(MODULE_INCLUDES.TOOLS.join(' ')).not.toMatch(/planner/i);
    expect(MODULE_INCLUDES.TOOLS).toEqual(['WhatsApp and message templates', 'Enquiry and job application forms, form links']);
  });
});
