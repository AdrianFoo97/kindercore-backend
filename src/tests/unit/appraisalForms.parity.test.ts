import { describe, it, expect } from 'vitest';
import { existsSync } from 'fs';
import path from 'path';
import * as server from '../../services/appraisalForms.logic.js';

// A clash between appraisal forms is said twice: by the server (the Basics problem from loadTemplate and the Make-live
// refusal — appraisalForms.logic `clashProblem`) and by the editor as positions are ticked, before anything is saved
// (formSteps.ts `positionClashProblems`; appraisal-forms.md BR-AF-3; ADR 0040). If the two drift, HR reads one sentence on
// the Basics step and another when Make live is refused. This runs the browser's own code next to the server's. Skipped
// where the frontend source isn't present (e.g. the test server).

// Tests run from the kindercore-backend folder.
const BROWSER = path.resolve('../kindercore-frontend/src/pages/settings/appraisalForms/formSteps.ts');
interface BrowserWords {
  joinNames(names: string[]): string;
  clashProblem(group: { form: string; names: string[] }): string;
  positionClashProblems(picked: string[], held: Map<string, string>, positions: { positionId: string; name: string }[]): string[];
}
// A plain path: a file URL would encode the space in the folder name, which the test runner can't load.
const loadBrowser = async () => (await import(/* @vite-ignore */ BROWSER.split(path.sep).join('/'))) as BrowserWords;

const POSITIONS = [
  { id: 'P-CT', name: 'Class Teacher' }, { id: 'P-SEN', name: 'Senior EI' }, { id: 'P-JUN', name: 'Junior EI' }, { id: 'P-ASST', name: 'Assistant EI' },
];

describe.skipIf(!existsSync(BROWSER))('Appraisal forms — the editor and the server say the same about a clash', () => {
  it('joins names and words a clash the same, word for word, for one position and for several', async () => {
    const browser = await loadBrowser();
    for (const names of [[], ['Junior EI'], ['Senior EI', 'Junior EI'], ['Class Teacher', 'Senior EI', 'Junior EI'], ['O’Brien Lead']]) {
      expect(browser.joinNames(names)).toBe(server.joinNames(names));
      if (names.length) expect(browser.clashProblem({ form: 'Junior “Teacher” Appraisal', names })).toBe(server.clashProblem({ form: 'Junior “Teacher” Appraisal', names }));
    }
  });

  it('gives the same problem lines, in the same order, for the same positions held by live forms', async () => {
    const browser = await loadBrowser();
    const taken = [
      { positionId: 'P-JUN', templateName: 'EI Appraisal' }, { positionId: 'P-CT', templateName: 'Class Teacher Appraisal' },
      { positionId: 'P-SEN', templateName: 'EI Appraisal' },
    ];
    // The server is given only the picked positions other live forms hold; the editor, every held position and what's picked.
    const held = new Map([...taken.map(t => [t.positionId, t.templateName] as [string, string]), ['P-ASST', 'Not picked']]);
    const picked = ['P-SEN', 'P-JUN', 'P-CT'];
    const onScreen = browser.positionClashProblems(picked, held, POSITIONS.map(p => ({ positionId: p.id, name: p.name })));
    expect(onScreen).toEqual(server.clashGroups(taken, POSITIONS).map(server.clashProblem));
    expect(onScreen).toHaveLength(2);
  });
});
