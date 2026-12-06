import { db } from '../db/client.js';
import { departments, positions, teachers } from '../db/schema.js';
import { hasLeft } from './staffAccess.service.js';
import { reportsToProblem, type LinePerson, type RankedPosition } from './orgStructure.logic.js';

// The one loader for "who reports to whom" (staff-records.md Part B; ADR 0027): every staff member (who has left
// worked out by the Malaysian day, as sign-in does), positions and the Management departments — then the one rule.
// Used by all three ways of adding staff, the staff-record edit and the staff list's "Needs a manager".

type Q = Pick<typeof db, 'select'>;

export async function lineInputs(q: Q = db, now = new Date()): Promise<{ staff: LinePerson[]; positions: RankedPosition[]; management: Set<string> }> {
  const [rows, allPositions, depts] = await Promise.all([
    q.select({ id: teachers.id, name: teachers.name, positionId: teachers.positionId, reportsToTeacherId: teachers.reportsToTeacherId, resignedAt: teachers.resignedAt, isActive: teachers.isActive }).from(teachers),
    q.select({ positionId: positions.positionId, name: positions.name, departmentId: positions.departmentId, titleWeight: positions.titleWeight, reportsToPositionId: positions.reportsToPositionId }).from(positions),
    q.select({ id: departments.departmentId, m: departments.isManagement }).from(departments),
  ]);
  return {
    staff: rows.map(r => ({ id: r.id, name: r.name, positionId: r.positionId, reportsToTeacherId: r.reportsToTeacherId, left: !r.isActive || hasLeft(r.resignedAt, now) })),
    positions: allPositions,
    management: new Set(depts.filter(d => d.m).map(d => d.id)),
  };
}

/** Why this answer can't be saved for this person (or a new one: id null), or null. Pass a transaction to read inside it. */
export async function checkReportsTo(q: Q, self: { id: string | null; positionId: string | null }, answer: string | null | undefined, now = new Date()): Promise<string | null> {
  const i = await lineInputs(q, now);
  return reportsToProblem(self, answer, i.staff, i.positions, i.management);
}
