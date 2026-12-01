import { and, eq, isNotNull, type SQL } from 'drizzle-orm';
import { db } from '../db/client.js';
import { positions, teachers, users } from '../db/schema.js';
import { parseList } from '../utils/jsonList.js';
import { hasLeft } from './staffAccess.service.js';
import { inAudience, type AudiencePerson, type NoticeAudience } from './staffNotices.logic.js';

// The people on the staff right now — who staff notices and school news reach (ADR 0018). The one copy: an activated
// account linked to an active staff record whose last working day hasn't passed, with the branches they work at and
// their position's department (worked out live, so moving branch or position moves them in or out of an audience).

export interface StaffMember extends AudiencePerson {
  /** Staff record id (Teacher.id) — what seen / confirmed records are kept by. */
  id: string;
  userId: string;
  name: string;
  positionName: string | null;
}

async function staffWhere(now: Date, extra?: SQL): Promise<StaffMember[]> {
  const rows = await db.select({
    userId: users.id, teacherId: users.teacherId, name: teachers.name, branchIds: teachers.branchIds,
    resignedAt: teachers.resignedAt, departmentId: positions.departmentId, positionName: positions.name,
  }).from(users)
    .innerJoin(teachers, eq(teachers.id, users.teacherId))
    .leftJoin(positions, eq(positions.positionId, teachers.positionId))
    .where(and(eq(users.activated, true), isNotNull(users.teacherId), eq(teachers.isActive, true), extra));
  return rows
    .filter(r => !hasLeft(r.resignedAt, now))
    .map(r => ({
      id: r.teacherId!, userId: r.userId, name: r.name, positionName: r.positionName ?? null,
      branchIds: parseList(r.branchIds), departmentId: r.departmentId ?? null,
    }));
}

export const currentStaff = (now = new Date()) => staffWhere(now);

/** The audience a row holds in its three `audience*` columns — notices and school events alike (ADR 0018, 0022). */
export interface AudienceColumns { audienceEveryone: boolean; audienceBranchIds: unknown; audienceDepartmentIds: unknown }
export const audienceOf = (row: AudienceColumns): NoticeAudience => ({
  everyone: row.audienceEveryone, branchIds: parseList(row.audienceBranchIds), departmentIds: parseList(row.audienceDepartmentIds),
});

/** The staff members in an audience now. */
export const audienceMembers = (staff: StaffMember[], a: NoticeAudience) => staff.filter(p => inAudience(p, a));

/** The staff member signed in as `userId`, or null (an account with no staff record, or one who has left). */
export async function staffMemberFor(userId: string, now = new Date()): Promise<StaffMember | null> {
  return (await staffWhere(now, eq(users.id, userId)))[0] ?? null;
}
