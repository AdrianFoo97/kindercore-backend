import { describe, it, expect } from 'vitest';
import { existsSync } from 'fs';
import path from 'path';
import { PREFERRED_DAYS, cleanPreferredDays } from '../../services/planner/preferredDays.logic.js';

// Settings → Subjects decides what to send by cleaning the preferred days as the server will save them
// (kindercore-frontend pages/planner/preferredDays.ts cleanPreferred; FB-121, ADR 0048). If the two cleaned differently,
// an unchanged form would look changed, or a change would be saved as something else than the screen showed. This loads
// the screen's own file and feeds both the same maps. Skipped where the frontend source isn't present (e.g. the test server).

// Tests run from the kindercore-backend folder.
const SCREEN = path.resolve('../kindercore-frontend/src/pages/planner/preferredDays.ts');
interface ScreenDays { PREFERRED_DAYS: number[]; cleanPreferred: (m: Record<string, number[]> | null | undefined) => Record<string, number[]> | null }
// A plain path: a file URL would encode the space in the folder name, which the test runner can't load.
const loadScreen = async () => (await import(/* @vite-ignore */ SCREEN.split(path.sep).join('/'))) as ScreenDays;

const MAPS: (Record<string, number[]> | null | undefined)[] = [
  null, undefined, {}, { n1: [] }, { n1: [3, 0, 3] }, { n1: [0, 1, 2, 3, 4] }, { n1: [4, 3, 2, 1, 0, 0] },
  { n1: [5, 6] }, { n1: [-1, 7, 2] }, { n1: [2], n2: [], n3: [4, 1] }, { 'class with space': [1] },
];

describe.skipIf(!existsSync(SCREEN))('Preferred days — the Settings screen cleans them as the server saves them', () => {
  it('names the same days, Monday to Friday', async () => {
    expect((await loadScreen()).PREFERRED_DAYS).toEqual([...PREFERRED_DAYS]);
  });

  it('cleans every kind of map the same way — order, repeats, weekend days, empty classes, nothing at all', async () => {
    const { cleanPreferred } = await loadScreen();
    for (const map of MAPS) expect(cleanPreferred(map), JSON.stringify(map)).toEqual(cleanPreferredDays(map));
  });
});
