import { asc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { careerRecords, departments, positions, teachers } from '../db/schema.js';
import { careerLadder, type DepartmentHeads } from './orgStructure.logic.js';
import { careerRecordInEffect } from './careerRecord.logic.js';

// A person's career ladder (ADR 0096): the one place it is read from the database, for the career page and for the pay
// a person may see by position (their own ladder's level incentives).

/** Each department's head position. */
export const departmentHeads = async (): Promise<DepartmentHeads> =>
  new Map((await db.select({ id: departments.departmentId, head: departments.headPositionId }).from(departments)).map(d => [d.id, d.head]));

/** Every position by rank, and the career ladder of the given position, lowest step first — none without a position. */
export async function careerLadderOf(positionId: string | null) {
  const all = await db.select().from(positions).orderBy(asc(positions.titleWeight));
  const ladder = positionId ? careerLadder(all, await departmentHeads(), positionId) : [];
  return { all, ladder };
}

/**
 * The positions whose pay a staff member may see as their own: the career ladder of their position, that position itself
 * (it may be off every path), and the position their pay uses today (a move recorded for a later date has not started yet).
 * None with no staff record or no position.
 */
export async function ownLadderPositionIds(teacherId: string | null | undefined): Promise<Set<string>> {
  if (!teacherId) return new Set();
  const [[teacher], records] = await Promise.all([
    db.select({ positionId: teachers.positionId }).from(teachers).where(eq(teachers.id, teacherId)),
    db.select({ positionId: careerRecords.positionId, effectiveDate: careerRecords.effectiveDate }).from(careerRecords).where(eq(careerRecords.teacherId, teacherId)),
  ]);
  const paidOnToday = careerRecordInEffect(records, new Date())?.positionId;
  const own = [teacher?.positionId, paidOnToday].filter((id): id is string => !!id);
  if (own.length === 0) return new Set();
  const { ladder } = await careerLadderOf(teacher?.positionId ?? null);
  return new Set([...ladder.map(p => p.positionId), ...own]);
}
