import { managerChainOf } from './appraisalScoring.service.js';

// Who decides a colleague's points request (ADR 0045; points-rewards.md §6.14): the rules on their own, no database.
// Deciding is the grant rule (pointsRefusalOf, ADR 0042) plus "not the one who asked"; this answers it the other way
// round — not "may this person decide?" but "who may decide for this colleague?".

/** A staff record: who it reports to; current staff (isCurrentStaff); past its Last Working Day (hasLeft), so no sign-in. */
export interface StaffFact { reportsTo: string | null; current: boolean; left: boolean }

/**
 * A sign-in that might decide: its staff record, if any; an admin; whether it can sign in at all (activated, and its staff
 * record not past its Last Working Day, as authMiddleware checks); and whether it holds "Grant points".
 */
export interface DeciderAccount { userId: string; teacherId: string | null; admin: boolean; canSignIn: boolean; holdsGrant: boolean }

/**
 * Who is told of a request, and may decide it. `line`: the nearest in the colleague's Reports-to chain who may grant them.
 * `admins`: nobody in the line can, so every admin may. The rule is checked again when someone decides, so this is only
 * who gets the bell — and, when it's null, why the colleague can't be picked.
 */
export type Deciders = { via: 'line'; userIds: [string] } | { via: 'admins'; userIds: string[] };

/**
 * For one colleague, first that applies: nobody for someone who isn't current staff (or no staff record); the nearest
 * manager who can sign in, is current staff, holds "Grant points" and didn't ask; else every admin who can sign in, except
 * the one who asked and the colleague; else nobody (null).
 */
export function decidersFor(colleagueId: string, requesterUserId: string, facts: {
  staff: ReadonlyMap<string, StaffFact>;
  /** By staff record: the one sign-in linked to it (unique in the database). */
  accountOf: ReadonlyMap<string, DeciderAccount>;
  admins: readonly DeciderAccount[];
}): Deciders | null {
  if (!facts.staff.get(colleagueId)?.current) return null;
  const reportsTo = new Map([...facts.staff].map(([id, s]) => [id, s.reportsTo]));
  for (const managerId of managerChainOf(colleagueId, reportsTo)) {
    const account = facts.accountOf.get(managerId);
    if (account && account.userId !== requesterUserId && account.canSignIn && account.holdsGrant && facts.staff.get(managerId)?.current) {
      return { via: 'line', userIds: [account.userId] };
    }
  }
  const admins = facts.admins
    .filter(a => a.admin && a.canSignIn && a.userId !== requesterUserId && a.teacherId !== colleagueId)
    .map(a => a.userId);
  return admins.length ? { via: 'admins', userIds: admins } : null;
}

/** The managers whose "Grant points" matters for these colleagues: each looked up once, however many share them. */
export function managersOf(colleagueIds: Iterable<string>, staff: ReadonlyMap<string, StaffFact>): Set<string> {
  const reportsTo = new Map([...staff].map(([id, s]) => [id, s.reportsTo]));
  const managers = new Set<string>();
  for (const id of colleagueIds) for (const m of managerChainOf(id, reportsTo)) managers.add(m);
  return managers;
}
