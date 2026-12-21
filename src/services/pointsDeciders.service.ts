import { inArray, or } from 'drizzle-orm';
import { db } from '../db/client.js';
import { teachers, users } from '../db/schema.js';
import { isAdminRole } from '../middlewares/auth.middleware.js';
import { holdsGrantPoints } from './pointsAccess.service.js';
import { hasLeft, isCurrentStaff } from './staffAccess.service.js';
import { decidersFor, managersOf, type DeciderAccount, type Deciders, type StaffFact } from './pointsDeciders.logic.js';

// Who decides a colleague's points request (ADR 0045, piece 1): the facts decidersFor needs, read once for any number of
// colleagues. Two reads, then "Grant points" once for each manager who could be the one.

/** How many people's access roles are looked up at once: below the database pool's 5 connections. */
const LOOKUPS_AT_ONCE = 3;

/** Who may decide a request from `requesterUserId` for each of these colleagues — null when nobody can. */
export async function decidersOf(colleagueIds: readonly string[], requesterUserId: string): Promise<Map<string, Deciders | null>> {
  const result = new Map<string, Deciders | null>();
  if (colleagueIds.length === 0) return result;
  const staffRows = await db.select({
    id: teachers.id, reportsTo: teachers.reportsToTeacherId, isActive: teachers.isActive, resignedAt: teachers.resignedAt,
  }).from(teachers);
  const staff = new Map<string, StaffFact>(staffRows.map(t => [t.id, {
    reportsTo: t.reportsTo ?? null, current: isCurrentStaff(t), left: hasLeft(t.resignedAt),
  }]));
  const managers = managersOf(colleagueIds, staff);

  // The managers' sign-ins, and every admin's.
  const accountRows = await db.select({ id: users.id, role: users.role, teacherId: users.teacherId, activated: users.activated })
    .from(users)
    .where(or(inArray(users.role, ['ADMIN', 'SUPERADMIN']), managers.size ? inArray(users.teacherId, [...managers]) : undefined));
  const accounts = accountRows.map(u => ({
    ...u, admin: isAdminRole(u.role), managed: !!u.teacherId && managers.has(u.teacherId),
    canSignIn: u.activated && !(u.teacherId && staff.get(u.teacherId)?.left),
  }));
  // "Grant points" only for someone who could be the one: an admin holds it; a manager who can sign in and is current staff
  // is looked up — a few at a time, as each is several reads and the pool is small.
  const holds: boolean[] = [];
  for (let i = 0; i < accounts.length; i += LOOKUPS_AT_ONCE) {
    holds.push(...await Promise.all(accounts.slice(i, i + LOOKUPS_AT_ONCE).map(async u =>
      u.admin || (u.managed && u.canSignIn && !!staff.get(u.teacherId!)?.current && await holdsGrantPoints(u)))));
  }

  const accountOf = new Map<string, DeciderAccount>();
  const admins: DeciderAccount[] = [];
  accounts.forEach((u, i) => {
    const account: DeciderAccount = { userId: u.id, teacherId: u.teacherId ?? null, admin: u.admin, canSignIn: u.canSignIn, holdsGrant: !!holds[i] };
    if (u.managed) accountOf.set(u.teacherId!, account);
    if (u.admin) admins.push(account);
  });
  for (const id of colleagueIds) result.set(id, decidersFor(id, requesterUserId, { staff, accountOf, admins }));
  return result;
}
