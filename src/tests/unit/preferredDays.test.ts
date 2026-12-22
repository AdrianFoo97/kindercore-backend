import { describe, it, expect } from 'vitest';
import { PREFERRED_DAYS, cleanPreferredDays, readPreferredDays } from '../../services/planner/preferredDays.logic.js';
import { activePreferredDays } from '../../services/planner/autoPlan.logic.js';
import type { PlanSubject } from '../../services/planner/rules.logic.js';

// A subject's preferred days per class (FB-121; BR-PLAN-78 to 89; ADR 0048), on the server: how they're saved, how
// they're read back from MySQL (an object) or MariaDB (text), and which ones Auto-plan acts on. 0 = Monday … 4 = Friday.

describe('Preferred days — saved and read back by the server', () => {
  it('saves each class’s days sorted and once each, drops classes with none and weekend days, and saves nothing as null', () => {
    expect(cleanPreferredDays({ n1: [3, 0, 3], n2: [], n3: [5, 6], n4: [4, 1] })).toEqual({ n1: [0, 3], n4: [1, 4] });
    expect(cleanPreferredDays({ n1: [] })).toBeNull();
    expect(cleanPreferredDays({})).toBeNull();
    expect(cleanPreferredDays(null)).toBeNull();
    expect(cleanPreferredDays(undefined)).toBeNull();
    expect(cleanPreferredDays({ n1: [4, 3, 2, 1, 0] })).toEqual({ n1: [0, 1, 2, 3, 4] });
    expect([...PREFERRED_DAYS]).toEqual([0, 1, 2, 3, 4]);
  });

  it('reads what the database gives — an object, or JSON text — cleaned the same way, and anything unreadable as no preference', () => {
    expect(readPreferredDays({ n1: [3, 0, 0], n2: [] })).toEqual({ n1: [0, 3] });
    expect(readPreferredDays('{"n1":[4,1]}')).toEqual({ n1: [1, 4] });
    // Not whole numbers, or not a list: dropped, never guessed at.
    expect(readPreferredDays({ n1: [1, 2.5, '3', null], n2: 'Monday', n3: [7] })).toEqual({ n1: [1] });
    for (const bad of [null, undefined, '', 'not json', '[1,2]', [0, 1], 42, true]) expect(readPreferredDays(bad), String(bad)).toEqual({});
  });
});

describe('Preferred days — which ones Auto-plan acts on', () => {
  const music = (classPreferredDays?: Record<string, number[]>): PlanSubject =>
    ({ id: 'music', name: 'Music', branchId: 'b1', defaultDuration: 60, classLessons: { n1: 2 }, classPreferredDays });

  it('acts on one to four weekdays, sorted and once each', () => {
    expect(activePreferredDays(music({ n1: [3, 0, 3] }), 'n1')).toEqual([0, 3]);
    expect(activePreferredDays(music({ n1: [0, 1, 2, 3] }), 'n1')).toEqual([0, 1, 2, 3]);
  });

  it('treats none, all five, weekend days only, or a class not listed as any day (BR-PLAN-79)', () => {
    expect(activePreferredDays(music({ n1: [0, 1, 2, 3, 4] }), 'n1')).toEqual([]);
    expect(activePreferredDays(music({ n1: [] }), 'n1')).toEqual([]);
    expect(activePreferredDays(music({ n1: [5, 6] }), 'n1')).toEqual([]);
    expect(activePreferredDays(music({ n2: [0] }), 'n1')).toEqual([]);
    expect(activePreferredDays(music(undefined), 'n1')).toEqual([]);
  });
});
