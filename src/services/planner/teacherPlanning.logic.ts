// A teacher's allowed subjects, kept in step with the branches they work at (ADR 0051).
// Each branch has its own subject records, so the same subject (e.g. Chinese) has a different id at each
// branch. When HR changes a teacher's branches the server re-matches their subjects by NAME to the new
// branches — HR never sees the subject list, so the staff form can't do it any more. Pure, unit-tested.

export interface BranchSubject { id: string; name: string; branchId: string | null }

const key = (name: string) => name.trim().toLowerCase();
/** Is this record at one of their branches? (No branches set → every branch.) */
const atTheirBranches = (branchId: string | null, branchIds: string[]) => !branchIds.length || !branchId || branchIds.includes(branchId);

/**
 * Each subject they may teach, at every branch they work at now; subjects not offered there drop out.
 * None offered there at all → their list is kept as it was: an empty list means "any subject", and a restriction must
 * never quietly widen. The Planner then shows those subjects as not at their branches, for a planner to change.
 */
export function rematchSubjects(allowedSubjectIds: string[], subjects: BranchSubject[], branchIds: string[]): string[] {
  const picked = new Set(subjects.filter(s => allowedSubjectIds.includes(s.id)).map(s => key(s.name)));
  const matched = subjects.filter(s => picked.has(key(s.name)) && atTheirBranches(s.branchId, branchIds)).map(s => s.id);
  return matched.length ? matched : allowedSubjectIds;
}
