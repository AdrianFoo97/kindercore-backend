import { describe, it, expect } from 'vitest';
import { existsSync } from 'fs';
import path from 'path';
import * as server from '../../services/planner/plannerStaff.logic.js';

// Why someone can't be on a block is said twice: by the server when it refuses a save (plannerStaff.logic `notPlannedMessage`)
// and by the Planner on the block's red marker before anyone saves (plannerStaff.ts, operations-planner.md BR-PLAN-62, 63;
// ADR 0039). If the two drift, a planner reads one reason on the block and another in the refusal. This runs the
// browser's own code next to the server's. Skipped where the frontend source isn't present (e.g. the test server).

// Tests run from the kindercore-backend folder.
const BROWSER = path.resolve('../kindercore-frontend/src/pages/planner/plannerStaff.ts');
interface BrowserWords { notPlannedMessage(name: string, reason: server.NotPlannedReason): string }
// A plain path: a file URL would encode the space in the folder name, which the test runner can't load.
const loadBrowser = async () => (await import(/* @vite-ignore */ BROWSER.split(path.sep).join('/'))) as BrowserWords;

describe.skipIf(!existsSync(BROWSER))('Planner staff — the block’s marker and the server’s refusal say the same', () => {
  it('gives the same reason, word for word, for someone who has left, whose position isn’t planned, or who was removed', async () => {
    const browser = await loadBrowser();
    const reasons: server.NotPlannedReason[] = ['left', 'position', 'removed'];
    for (const name of ['Lea', 'Nur Aisyah binti Ahmad', 'O’Brien'])
      for (const reason of reasons) expect(browser.notPlannedMessage(name, reason)).toBe(server.notPlannedMessage(name, reason));
  });
});
