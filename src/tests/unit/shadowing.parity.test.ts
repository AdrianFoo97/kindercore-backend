import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { MAX_SHADOWED } from '../../services/planner/shadowing.logic.js';

// Shadowing (ADR 0079; operations-planner.md BR-PLAN-133): the server refuses a list that adds a fourth colleague
// (shadowing.logic.ts MAX_SHADOWED), and the picker stops at the same number (api/staffTimetable.ts MAX_SHADOWED, its
// `max`). If they drifted, the picker would offer a choice the server refuses, or stop short of one it allows. This reads
// the browser's number from its source. Skipped where the frontend source isn't present (e.g. the test server).

// Tests run from the kindercore-backend folder.
const API = path.resolve('../kindercore-frontend/src/api/staffTimetable.ts');

describe.skipIf(!existsSync(API))('Shadowing — the picker stops where the server does', () => {
  it('caps whom one person shadows at the same number on both sides: 3', () => {
    const browser = readFileSync(API, 'utf8').match(/export const MAX_SHADOWED = (\d+);/)?.[1];
    expect(browser, 'MAX_SHADOWED not found in api/staffTimetable.ts').toBeDefined();
    expect(Number(browser)).toBe(MAX_SHADOWED);
    expect(MAX_SHADOWED).toBe(3);
  });
});
