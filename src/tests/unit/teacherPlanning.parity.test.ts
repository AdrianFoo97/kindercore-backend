import { describe, it, expect } from 'vitest';
import { existsSync } from 'fs';
import path from 'path';
import { rematchSubjects, type BranchSubject } from '../../services/planner/teacherPlanning.logic.js';

// Moving a teacher's subjects to their branches by name has two copies (ADR 0051): the server's, run when HR changes a
// teacher's branches (services/planner/teacherPlanning.logic.ts), and the Planner's Details → Teachers
// (kindercore-frontend pages/planner/teacherPlanning.ts allowedToSave). They must pick the same subjects, or a teacher's
// subjects would differ by where their branches were changed. The one difference is by design: when nothing matches, the
// server keeps the old list (an empty one would mean "any subject"), and the Planner's save keeps what was ticked
// (planningDetails.ts teacherPatch) — allowedToSave itself gives an empty list then. This loads the screen's own file.
// Skipped where the frontend source isn't present (e.g. the test server).

// Tests run from the kindercore-backend folder.
const SCREEN = path.resolve('../kindercore-frontend/src/pages/planner/teacherPlanning.ts');
interface Screen { allowedToSave: (allowed: string[], subjects: (BranchSubject & { color: string })[], branchIds: string[]) => string[] }
// A plain path: a file URL would encode the space in the folder name, which the test runner can't load.
const loadScreen = async () => (await import(/* @vite-ignore */ SCREEN.split(path.sep).join('/'))) as Screen;

const A = 'branch-a', B = 'branch-b', C = 'branch-c';
const SUBJECTS = [
  { id: 'a-chinese', name: 'Chinese', branchId: A }, { id: 'a-math', name: 'Math', branchId: A }, { id: 'a-art', name: 'Art', branchId: A },
  { id: 'b-chinese', name: ' CHINESE', branchId: B }, { id: 'b-art', name: 'Art', branchId: B }, { id: 'b-math', name: 'Mathematics', branchId: B },
  { id: 'c-music', name: 'Music', branchId: C }, { id: 'x-moral', name: 'Moral', branchId: null },
].map(s => ({ ...s, color: '#ef4444' }));
const ALLOWED = [[], ['a-chinese'], ['a-chinese', 'a-math'], ['a-math'], ['b-art', 'c-music'], ['x-moral'], ['gone-1'], ['a-chinese', 'gone-1'], SUBJECTS.map(s => s.id)];
const BRANCHES = [[], [A], [B], [C], [A, B], [B, C], [A, B, C], ['branch-gone']];

describe.skipIf(!existsSync(SCREEN))('Subjects by name across branches — the Planner picks as the server re-matches', () => {
  it('picks the same subjects for every allowed list and set of branches; where nothing matches, the server keeps the old list and the Planner gives none', async () => {
    const { allowedToSave } = await loadScreen();
    let compared = 0;
    for (const allowed of ALLOWED) {
      for (const branchIds of BRANCHES) {
        const screen = allowedToSave(allowed, SUBJECTS, branchIds);
        const server = rematchSubjects(allowed, SUBJECTS, branchIds);
        expect(server, `${JSON.stringify(allowed)} at ${JSON.stringify(branchIds)}`).toEqual(screen.length ? screen : allowed);
        compared++;
      }
    }
    expect(compared).toBe(ALLOWED.length * BRANCHES.length);
  });
});
