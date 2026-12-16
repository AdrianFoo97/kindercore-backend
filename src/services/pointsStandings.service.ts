import { and, eq, gte, lte, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { departments, pointsTransactions, positions, teachers, users } from '../db/schema.js';
import { entryTiers } from './orgStructure.logic.js';
import { malaysiaDate } from './staffAccess.service.js';
import { buildStandings, monthBefore, monthBounds, type BoardPerson, type Standings } from './pointsStandings.logic.js';

/** The board compares staff on each department's first few career steps only (seniors aren't in the same race). */
export const LEADERBOARD_ENTRY_TIERS = 3;

export interface StandingsResponse extends Standings {
  period: { start: string; end: string; label: string; kind: 'current' | 'previous' };
}

/**
 * The Leaderboard for this or last Malaysian month, as `viewerId` sees it (BR-PTS-18, 19, 22, 42 to 49). Points are
 * summed in SQL for just the two months it compares; only `earned` rows count (no deduction, refund or lapse).
 * `viewerIsSelf`: a manager or HR looking at someone's board never sees that person's drop (BR-PTS-45).
 */
export async function standingsFor(
  viewerId: string, kind: 'current' | 'previous', viewerIsSelf: boolean, now = new Date(),
): Promise<StandingsResponse> {
  const thisMonth = malaysiaDate(now).slice(0, 7);
  const month = kind === 'current' ? thisMonth : monthBefore(thisMonth);
  const before = monthBefore(month);
  const shown = monthBounds(month);

  const [onBoardIn, pts, prevPts] = await Promise.all([boardPeople(), earnedIn(month), earnedIn(before)]);

  const [y, m] = month.split('-').map(Number);
  const label = new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-MY', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return { period: { start: shown.start, end: shown.end, label, kind }, ...buildStandings(onBoardIn(month), pts, onBoardIn(before), prevPts, viewerId, viewerIsSelf) };
}

/** Points granted in one month, per person — one grouped query. */
async function earnedIn(ym: string): Promise<Map<string, number>> {
  const { start, end } = monthBounds(ym);
  const rows = await db.select({ teacherId: pointsTransactions.teacherId, pts: sql<string>`SUM(${pointsTransactions.delta})` })
    .from(pointsTransactions)
    .where(and(eq(pointsTransactions.kind, 'earned'), gte(pointsTransactions.date, start), lte(pointsTransactions.date, end)))
    .groupBy(pointsTransactions.teacherId);
  return new Map(rows.map(r => [r.teacherId, Number(r.pts)]));
}

/**
 * Who's on the board (BR-PTS-19), read once and asked per month: a position in the first three steps of its
 * department's career path, never a Management department. Named by display name (BR-PTS-49).
 */
async function boardPeople(): Promise<(ym: string) => BoardPerson[]> {
  const [staff, allPositions, depts] = await Promise.all([
    db.select({
      id: teachers.id, name: teachers.name, color: teachers.color, positionId: teachers.positionId,
      resignedAt: teachers.resignedAt, createdAt: teachers.createdAt, displayName: users.displayName,
    }).from(teachers).leftJoin(users, eq(users.teacherId, teachers.id)),
    db.select().from(positions),
    db.select({ id: departments.departmentId, isManagement: departments.isManagement }).from(departments),
  ]);
  const management = new Set(depts.filter(d => d.isManagement).map(d => d.id));
  const eligible = entryTiers(allPositions.filter(p => !p.departmentId || !management.has(p.departmentId)), LEADERBOARD_ENTRY_TIERS);

  // A staff member may have more than one sign-in row: one entry each, keeping a display name if any row has one.
  const byId = new Map<string, (typeof staff)[number]>();
  for (const t of staff) {
    const kept = byId.get(t.id);
    if (!kept || (!kept.displayName && t.displayName)) byId.set(t.id, t);
  }
  const onBoard = [...byId.values()].filter(t => t.positionId !== null && eligible.has(t.positionId));

  // A month's board: someone who left stays on the months they worked (up to their last working day).
  return (ym: string) => {
    const monthStart = monthBounds(ym).start;
    return onBoard
      .filter(t => !t.resignedAt || malaysiaDate(t.resignedAt) >= monthStart)
      .map(t => ({
        teacherId: t.id, displayName: t.displayName || t.name, color: t.color,
        isNew: malaysiaDate(t.createdAt).slice(0, 7) === ym,
      }));
  };
}
