import { and, eq, gte, lte, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { departments, pointsTransactions, positions, teachers, users } from '../db/schema.js';
import { entryTiers } from './orgStructure.logic.js';
import { hasLeft, malaysiaDate } from './staffAccess.service.js';
import { buildStandings, monthBefore, monthBounds, type BoardPerson, type Standings } from './pointsStandings.logic.js';
import { EARNED_KIND } from './points.logic.js';

/** The board compares staff on each department's first few career steps only (seniors aren't in the same race). */
export const LEADERBOARD_ENTRY_TIERS = 3;

/** This Malaysian month, or every point ever granted (BR-PTS-18, 52). */
export type BoardPeriod = 'current' | 'all';

export interface StandingsResponse extends Standings {
  /** All time has no start; `end` is today. */
  period: { start: string | null; end: string; label: string; kind: BoardPeriod };
}

/**
 * The Leaderboard for this Malaysian month or all time, as `viewerId` sees it (BR-PTS-18, 19, 22, 42 to 54). Points
 * are summed in SQL; only `earned` rows count (no deduction, refund or lapse). This month compares with last month's
 * own board; All time ranks today's board by every grant and compares with nothing (BR-PTS-52 to 54).
 * `viewerIsSelf`: a manager or HR looking at someone's board never sees that person's drop (BR-PTS-45).
 */
export async function standingsFor(
  viewerId: string, kind: BoardPeriod, viewerIsSelf: boolean, now = new Date(),
): Promise<StandingsResponse> {
  const today = malaysiaDate(now);
  const month = today.slice(0, 7);
  if (kind === 'all') {
    const [board, pts] = await Promise.all([boardPeople(now), earnedIn(null)]);
    return {
      period: { start: null, end: today, label: 'All time', kind },
      ...buildStandings(board.today(), pts, null, new Map(), viewerId, viewerIsSelf),
    };
  }
  const before = monthBefore(month);
  const shown = monthBounds(month);
  const [board, pts, prevPts] = await Promise.all([boardPeople(now), earnedIn(month), earnedIn(before)]);
  const [y, m] = month.split('-').map(Number);
  const label = new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-MY', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return {
    period: { start: shown.start, end: shown.end, label, kind },
    ...buildStandings(board.inMonth(month), pts, board.inMonth(before), prevPts, viewerId, viewerIsSelf),
  };
}

/** Points granted per person — in one month, or ever (`null`) — one grouped query. */
async function earnedIn(ym: string | null): Promise<Map<string, number>> {
  const bounds = ym ? monthBounds(ym) : null;
  const inMonth = bounds ? [gte(pointsTransactions.date, bounds.start), lte(pointsTransactions.date, bounds.end)] : [];
  const rows = await db.select({ teacherId: pointsTransactions.teacherId, pts: sql<string>`SUM(${pointsTransactions.delta})` })
    .from(pointsTransactions)
    .where(and(eq(pointsTransactions.kind, EARNED_KIND), ...inMonth))
    .groupBy(pointsTransactions.teacherId);
  return new Map(rows.map(r => [r.teacherId, Number(r.pts)]));
}

/**
 * Who's on the board (BR-PTS-19), read once and asked per month or for today: a position in the first three steps of
 * its department's career path, never a Management department. Named by display name, with the real name (BR-PTS-49).
 */
async function boardPeople(now: Date): Promise<{ inMonth: (ym: string) => BoardPerson[]; today: () => BoardPerson[] }> {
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

  const person = (t: (typeof onBoard)[number], isNew: boolean): BoardPerson => ({
    teacherId: t.id, displayName: t.displayName || t.name, realName: t.name, color: t.color, isNew,
  });
  return {
    // A month's board: someone who left stays on the months they worked (up to their last working day).
    inMonth: (ym: string) => {
      const monthStart = monthBounds(ym).start;
      return onBoard
        .filter(t => !t.resignedAt || malaysiaDate(t.resignedAt) >= monthStart)
        .map(t => person(t, malaysiaDate(t.createdAt).slice(0, 7) === ym));
    },
    // Today's board (All time): nobody who has left (BR-PTS-53).
    today: () => onBoard.filter(t => !hasLeft(t.resignedAt, now)).map(t => person(t, false)),
  };
}
