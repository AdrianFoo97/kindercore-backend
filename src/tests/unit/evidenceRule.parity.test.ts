import { describe, it, expect } from 'vitest';
import { existsSync } from 'fs';
import path from 'path';
import { evidenceProblem } from '../../services/pointsRequestFiles.logic.js';

// An activity may require evidence (ADR 0081; BR-PTS-364): the Nominate form keeps Send off until a file is ready, and
// the server refuses the same. If the two rules drift, the form either sends what the server refuses or holds back what it
// would take. The form's copy (kindercore-frontend pages/rewards/evidenceRule.ts) imports nothing, so it's loaded here
// and asked the same questions. Skipped where the frontend source isn't present (e.g. the test server).

// Tests run from the kindercore-backend folder.
const FORM = path.resolve('../kindercore-frontend/src/pages/rewards/evidenceRule.ts');

describe.skipIf(!existsSync(FORM))('Evidence on a nomination — the form’s rule is the server’s', () => {
  it('asks for a file exactly when the server would refuse: Required with none, never Optional or with one', async () => {
    const { evidenceMissing } = await import(/* @vite-ignore */ FORM.replace(/\\/g, '/')) as { evidenceMissing: (r: { evidenceRequired: boolean }, n: number) => boolean };
    for (const evidenceRequired of [false, true]) {
      for (const files of [0, 1, 3]) {
        const rule = { label: 'Writing reflection', evidenceRequired };
        expect(evidenceMissing(rule, files), `${evidenceRequired ? 'Required' : 'Optional'}, ${files} files`)
          .toBe(evidenceProblem(rule, files) !== null);
      }
    }
  });
});
