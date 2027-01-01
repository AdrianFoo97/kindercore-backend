import { and, eq, inArray, or } from 'drizzle-orm';
import { db } from '../db/client.js';
import { authRoleViews, positions, teachers, userAuthRoles, users } from '../db/schema.js';
import { MODULES } from '../constants/authModules.js';
import { BUILT_IN_ROLES, TRAINING_RECORD_FUNCTION, withIncluded } from '../constants/accessRoles.js';
import { isAdminRole, resolveGrants } from '../middlewares/auth.middleware.js';
import { inStaffScope, staffScopeFor } from './performanceScope.service.js';
import { hasLeft } from './staffAccess.service.js';
import { trainingRecordRefusal, type TrainingRecorderActor } from './externalTraining.logic.js';

// Who records a person's external training (ADR 0095 §5): the facts trainingRecordRefusal decides on, for one account —
// the gates' caller, or each account told of a sent proof. The scope is read only for a holder of the function.

export async function recorderActorFor(user: { id: string; role: string; teacherId?: string | null }): Promise<TrainingRecorderActor> {
  const teacherId = user.teacherId ?? null;
  if (isAdminRole(user.role)) return { isAdmin: true, teacherId, holdsRecordFunction: true, inScope: () => true };
  const { modules, views } = await resolveGrants(user.id);
  const holdsRecordFunction = modules.has(MODULES.HR) && views.has(TRAINING_RECORD_FUNCTION);
  const scope = holdsRecordFunction ? await staffScopeFor({ id: user.id, role: user.role, teacherId }) : null;
  return { isAdmin: false, teacherId, holdsRecordFunction, inScope: id => !!scope && inStaffScope(scope, id) };
}

/** How many accounts' roles are looked up at once: below the database pool's 5 connections (as pointsDeciders). */
const LOOKUPS_AT_ONCE = 3;

/** The access roles, built in or the school's own, that grant "Record staff training" (with what functions include). */
async function rolesGrantingRecord(): Promise<string[]> {
  const builtIn = BUILT_IN_ROLES.filter(r => withIncluded(r.functions).includes(TRAINING_RECORD_FUNCTION)).map(r => r.id);
  const rows = await db.select({ id: authRoleViews.authRoleId, view: authRoleViews.view }).from(authRoleViews);
  const byRole = new Map<string, string[]>();
  for (const r of rows) byRole.set(r.id, [...(byRole.get(r.id) ?? []), r.view]);
  const own = [...byRole].filter(([, views]) => withIncluded(views).includes(TRAINING_RECORD_FUNCTION)).map(([id]) => id);
  return [...builtIn, ...own];
}

/**
 * Every account that can sign in and may record this person's training — never the person (trainingRecordRefusal). Only
 * the few who could be one are checked in full: admins, and accounts holding a role that grants "Record staff training"
 * as their own, an extra role or their position's. Leavers' accounts are skipped.
 */
export async function trainingRecordersOf(teacherId: string): Promise<string[]> {
  const roleIds = await rolesGrantingRecord();
  const [staffRows, extraRows] = await Promise.all([
    db.select({ id: teachers.id, positionId: teachers.positionId, resignedAt: teachers.resignedAt }).from(teachers),
    roleIds.length ? db.select({ userId: userAuthRoles.userId }).from(userAuthRoles).where(inArray(userAuthRoles.authRoleId, roleIds)) : [],
  ]);
  const positionRows = roleIds.length
    ? await db.select({ positionId: positions.positionId }).from(positions).where(inArray(positions.authRoleId, roleIds)) : [];
  const recordingPositions = new Set(positionRows.map(p => p.positionId));
  const staff = new Map(staffRows.map(t => [t.id, t]));
  const byPosition = staffRows.filter(t => t.positionId && recordingPositions.has(t.positionId)).map(t => t.id);
  const extra = [...new Set(extraRows.map(r => r.userId))];

  const candidates = await db.select({ id: users.id, role: users.role, teacherId: users.teacherId }).from(users).where(and(
    eq(users.activated, true),
    or(
      inArray(users.role, ['ADMIN', 'SUPERADMIN']),
      roleIds.length ? inArray(users.authRoleId, roleIds) : undefined,
      extra.length ? inArray(users.id, extra) : undefined,
      byPosition.length ? inArray(users.teacherId, byPosition) : undefined,
    ),
  ));
  const canSignIn = candidates.filter(u => !(u.teacherId && hasLeft(staff.get(u.teacherId)?.resignedAt)));
  const recorders: string[] = [];
  for (let i = 0; i < canSignIn.length; i += LOOKUPS_AT_ONCE) {
    const batch = canSignIn.slice(i, i + LOOKUPS_AT_ONCE);
    const refusals = await Promise.all(batch.map(async u => trainingRecordRefusal(await recorderActorFor(u), teacherId)));
    batch.forEach((u, k) => { if (!refusals[k]) recorders.push(u.id); });
  }
  return recorders;
}
