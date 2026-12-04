import { describe, it, expect } from 'vitest';
import { ACCESS_FUNCTIONS, ACCESS_FUNCTION_KEYS, BUILT_IN_ROLES, BUILT_IN_ROLE_PREFIX, FUNCTION_INCLUDES, MODULE_INCLUDES, withIncluded } from '../../constants/accessRoles.js';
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
