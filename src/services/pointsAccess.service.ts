import { eq } from 'drizzle-orm';
import { MODULES } from '../constants/authModules.js';
import { POINTS_GRANT_VIEW } from '../constants/accessRoles.js';
import { db } from '../db/client.js';
import { teachers } from '../db/schema.js';
import { isAdminRole, resolveGrants } from '../middlewares/auth.middleware.js';
import { lineBelow } from './performanceScope.service.js';
import { isCurrentStaff } from './staffAccess.service.js';
import type { PointsActor, PointsTarget } from './points.logic.js';

// Who may change whose points (ADR 0042): the facts pointsChangeRefusal (points.logic) decides on, read once per request.

type User = { id: string; role: string; teacherId?: string | null };

/** Holds "Grant points" (BR-PTS-31): admins, or the HR module with it. Whose points is the line's (pointsChangeRefusal). */
export async function holdsGrantPoints(user: User): Promise<boolean> {
  if (isAdminRole(user.role)) return true;
  const { modules, views } = await resolveGrants(user.id);
  return modules.has(MODULES.HR) && views.has(POINTS_GRANT_VIEW);
}

/**
 * The reader as a points changer: everyone below them in the Reports-to chain counts only when they hold "Grant points",
 * have a staff record and are still current staff — a superior who has left changes nothing (BR-PTS-118). Two reads.
 */
export async function pointsActorOf(user: User): Promise<PointsActor> {
  const teacherId = user.teacherId ?? null;
  const admin = isAdminRole(user.role);
  const holdsGrant = await holdsGrantPoints(user);
  if (admin || !holdsGrant || !teacherId) return { teacherId, admin, holdsGrant, below: new Set() };
  const [me] = await db.select({ isActive: teachers.isActive, resignedAt: teachers.resignedAt })
    .from(teachers).where(eq(teachers.id, teacherId));
  const below = me && isCurrentStaff(me) ? await lineBelow(teacherId) : new Set<string>();
  return { teacherId, admin, holdsGrant, below };
}

/** Whose points — or null when there's no such staff record. */
export async function pointsTargetOf(teacherId: string): Promise<PointsTarget | null> {
  const [t] = await db.select({
    name: teachers.name, isActive: teachers.isActive, resignedAt: teachers.resignedAt, reportsTo: teachers.reportsToTeacherId,
  }).from(teachers).where(eq(teachers.id, teacherId));
  return t ? { teacherId, name: t.name, current: isCurrentStaff(t), hasManager: !!t.reportsTo } : null;
}
