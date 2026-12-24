import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { WHEN_UNITS, parseWhen, OWN_LIST } from '../../services/checklist.logic.js';

// Flexible due times (FB-141; ADR 0062; staff-onboarding.md BR-ONB-50, 51): Settings' checklist editor keeps Save off with
// the reason before anything is sent, using its own copy of the units and their highest numbers (kindercore-frontend
// pages/checklistItems.ts WHEN_UNITS) and the same words (pages/staffOnboarding/periods.ts). If they drifted, HR would see
// Save on and be refused, or Save off for a value the server takes. This reads the frontend's source (it imports the
// browser's code, so it isn't loaded) and checks it against the server's. Skipped where the frontend source isn't present
// (e.g. the test server).

// Tests run from the kindercore-backend folder.
const ITEMS = path.resolve('../kindercore-frontend/src/pages/checklistItems.ts');
const PERIODS = path.resolve('../kindercore-frontend/src/pages/staffOnboarding/periods.ts');

/** WHEN_UNITS as written in the editor's source, worked out. */
function formUnits(): Record<string, unknown> {
  const body = readFileSync(ITEMS, 'utf8').match(/export const WHEN_UNITS = \{([^}]*)\} as const;/)?.[1];
  if (!body) throw new Error('WHEN_UNITS not found in pages/checklistItems.ts');
  return new Function(`return {${body}};`)() as Record<string, unknown>;
}

describe.skipIf(!existsSync(ITEMS) || !existsSync(PERIODS))('Staff onboarding — the checklist editor’s When limits are the server’s', () => {
  it('has the server’s units and highest numbers: Day 365, Week 52, Month 12', () => {
    expect(formUnits()).toEqual({ ...WHEN_UNITS });
  });

  it('words a missing or wrong number the way the server refuses it', () => {
    const editor = readFileSync(PERIODS, 'utf8');
    expect(parseWhen('week', OWN_LIST).problem).toBe('Enter a number.');
    expect(editor).toContain('Enter a number.');
    expect(parseWhen('week53', OWN_LIST).problem).toBe(`Use a whole number from 1 to ${WHEN_UNITS.week}.`);
    expect(editor).toContain('`Use a whole number from 1 to ${WHEN_UNITS[unit]}.`');
  });
});
