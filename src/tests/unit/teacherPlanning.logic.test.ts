import { describe, it, expect } from 'vitest';
import { rematchSubjects, type BranchSubject } from '../../services/planner/teacherPlanning.logic.js';

// HR changing a teacher's branches moves the subjects they may teach to the same-name subjects at the new branches
// (ADR 0051): each branch has its own subject records, so "Chinese" has a different id at each. HR never sees the list,
// so the server does it. A restriction never quietly widens: when nothing is offered at the new branches, the old list stays.

const A = 'branch-a', B = 'branch-b', C = 'branch-c';
const SUBJECTS: BranchSubject[] = [
  { id: 'a-chinese', name: 'Chinese', branchId: A }, { id: 'a-math', name: 'Math', branchId: A }, { id: 'a-art', name: 'Art', branchId: A },
  { id: 'b-chinese', name: '  chinese ', branchId: B }, { id: 'b-art', name: 'Art', branchId: B },
  { id: 'c-music', name: 'Music', branchId: C },
  // An old subject with no branch: it counts as at every branch.
  { id: 'x-moral', name: 'Moral', branchId: null },
];
const sorted = (ids: string[]) => [...ids].sort();

describe('Re-matching a teacher’s subjects to their new branches (ADR 0051)', () => {
  it('moves each subject to the same-name subject at the new branch, matching names whatever their case and spaces', () => {
    expect(rematchSubjects(['a-chinese'], SUBJECTS, [B])).toEqual(['b-chinese']);
    expect(sorted(rematchSubjects(['a-chinese', 'a-art'], SUBJECTS, [B]))).toEqual(['b-art', 'b-chinese']);
  });

  it('keeps a subject at every branch they now work at — the old branch’s record too when they stay there', () => {
    expect(sorted(rematchSubjects(['a-chinese'], SUBJECTS, [A, B]))).toEqual(['a-chinese', 'b-chinese']);
  });

  it('drops a subject not offered at the new branches while the others still match', () => {
    expect(sorted(rematchSubjects(['a-chinese', 'a-math'], SUBJECTS, [B]))).toEqual(['b-chinese']);
  });

  it('keeps the old ids as they were when none of their subjects is offered at the new branches — never “any subject”', () => {
    expect(rematchSubjects(['a-chinese', 'a-math'], SUBJECTS, [C])).toEqual(['a-chinese', 'a-math']);
    // Ids whose subjects are gone match nothing either: kept, never emptied.
    expect(rematchSubjects(['gone-1'], SUBJECTS, [B])).toEqual(['gone-1']);
  });

  it('with no branches set, takes the same-name subject at every branch', () => {
    expect(sorted(rematchSubjects(['b-art'], SUBJECTS, []))).toEqual(['a-art', 'b-art']);
  });

  it('counts a subject with no branch as at every branch, and leaves out ids whose subject is gone once others match', () => {
    expect(sorted(rematchSubjects(['x-moral', 'a-chinese', 'gone-1'], SUBJECTS, [C]))).toEqual(['x-moral']);
    expect(sorted(rematchSubjects(['a-chinese', 'gone-1'], SUBJECTS, [B]))).toEqual(['b-chinese']);
  });

  it('gives nothing for nothing allowed — an empty list stays “any subject”', () => {
    expect(rematchSubjects([], SUBJECTS, [B])).toEqual([]);
  });
});
