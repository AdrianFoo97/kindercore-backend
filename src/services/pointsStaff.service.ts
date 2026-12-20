import { and, eq, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import { db } from '../db/client.js';
import { pointsTransactions, positions, teachers } from '../db/schema.js';
import { inStaffScope, staffScopeFor } from './performanceScope.service.js';
import { malaysiaDate } from './staffAccess.service.js';
import {
  EARNED_KIND, latestGrantByPerson, pointsStaffRows, type LastGrant, type PointsActor, type StaffPointsRow,
  type StaffPointsSums,
} from './points.logic.js';

type Reader = { id: string; role: string; teacherId?: string | null };

/**
 * HR's staff points list (B10): everyone the reader may see in HRMS (their team, or everyone with Whole-school HR or as an
 * admin), never themselves — current staff, or those who have left — and whether that's their team or everyone. Each
 * row carries why `actor` may not change their points, or null (ADR 0042). Four reads at once; the ledger is summed in SQL.
 */
export async function staffPointsFor(
  reader: Reader, opts: { left: boolean; actor: PointsActor; now?: Date },
): Promise<{ staff: StaffPointsRow[]; leftCount: number; scope: 'team' | 'all' }> {
  const now = opts.now ?? new Date();
  const [scope, people, sums, grants] = await Promise.all([
    staffScopeFor({ id: reader.id, role: reader.role, teacherId: reader.teacherId ?? null }),
    db.select({
      teacherId: teachers.id, name: teachers.name, positionName: positions.name,
      isActive: teachers.isActive, resignedAt: teachers.resignedAt, reportsTo: teachers.reportsToTeacherId,
    }).from(teachers).leftJoin(positions, eq(positions.positionId, teachers.positionId)),
    ledgerSums(malaysiaDate(now).slice(0, 7)),
    lastGrants(),
  ]);
  const rows = pointsStaffRows(people, sums, grants, {
    inScope: id => inStaffScope(scope, id), actor: opts.actor, viewerTeacherId: reader.teacherId ?? null, left: opts.left, now,
  });
  return { ...rows, scope: scope.all ? 'all' : 'team' };
}

/** Each person's balance and what they earned in `month` ('YYYY-MM', Malaysian) — one grouped read. */
async function ledgerSums(month: string): Promise<Map<string, StaffPointsSums>> {
  const t = pointsTransactions;
  const rows = await db.select({
    teacherId: t.teacherId,
    balance: sql<string>`SUM(${t.delta})`,
    earnedThisMonth: sql<string>`SUM(CASE WHEN ${t.kind} = ${EARNED_KIND} AND LEFT(${t.date}, 7) = ${month} THEN ${t.delta} ELSE 0 END)`,
  }).from(t).groupBy(t.teacherId);
  return new Map(rows.map(r => [r.teacherId, { balance: Number(r.balance), earnedThisMonth: Number(r.earnedThisMonth) }]));
}

/**
 * Each person's latest grant — the grant rows on their latest grant day, the last written one kept. The latest day per
 * person is one grouped read (the kind–date–teacher index), joined once — never a subquery per row.
 */
async function lastGrants(): Promise<Map<string, LastGrant>> {
  const t = pointsTransactions;
  const g = alias(pointsTransactions, 'g');
  const latest = db.select({ teacherId: g.teacherId, day: sql<string>`MAX(${g.date})`.as('day') })
    .from(g).where(eq(g.kind, EARNED_KIND)).groupBy(g.teacherId).as('latest');
  const rows = await db.select({ teacherId: t.teacherId, date: t.date, label: t.label, createdAt: t.createdAt }).from(t)
    .innerJoin(latest, and(eq(latest.teacherId, t.teacherId), eq(latest.day, t.date)))
    .where(eq(t.kind, EARNED_KIND));
  return latestGrantByPerson(rows);
}
