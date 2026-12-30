import { and, eq, gte, lte, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { pointsTransactions, teachers, users } from '../db/schema.js';
import { hasLeft, malaysiaDate } from './staffAccess.service.js';
import { buildStandings, lastMonthEnd, lastWeekEndInMonth, monthBefore, monthBounds, type BoardPerson, type Standings } from './pointsStandings.logic.js';
import { EARNED_KIND } from './points.logic.js';

/** This Malaysian month, or every point ever granted (BR-PTS-18, 52). */
export type BoardPeriod = 'current' | 'all';

export interface StandingsResponse extends Standings {
  /** All time has no start; `end` is today. */
  period: { start: string | null; end: string; label: string; kind: BoardPeriod };
  /**
   * What movement and the biggest climber compare with (ADR 0082): this month since the end of last week ('week'), All
   * time since the end of last month ('month'). `since` is the last day that board covers, null when there's none yet.
   */
  climbWindow: { kind: 'week' | 'month'; since: string | null };
}

/**
 * The Leaderboard for this Malaysian month or all time, as `viewerId` sees it (BR-PTS-18, 19, 22, 42 to 54). Points
 * are summed in SQL; only `earned` rows count (no deduction, refund or lapse). Movement and the biggest climber compare
 * the same board with itself at an earlier day (ADR 0082): This month with the month up to last Sunday, All time with
 * every grant up to last month's end. The team total compares this month with last month's own board (This month only).
 * `viewerIsSelf`: a manager or HR looking at someone's board never sees that person's drop (BR-PTS-45).
 */
export async function standingsFor(
  viewerId: string, kind: BoardPeriod, viewerIsSelf: boolean, now = new Date(),
): Promise<StandingsResponse> {
  const today = malaysiaDate(now);
  const month = today.slice(0, 7);
  if (kind === 'all') {
    const monthEnd = lastMonthEnd(today);
    const [board, pts, thenPts] = await Promise.all([
      boardPeople(now), earnedBetween(null, null), earnedBetween(null, monthEnd),
    ]);
    const people = board.today();
    // Nobody now on the board had points by last month's end: no earlier board to compare with.
    const since = people.some(p => (thenPts.get(p.teacherId) ?? 0) > 0) ? monthEnd : null;
    return {
      period: { start: null, end: today, label: 'All time', kind },
      climbWindow: { kind: 'month', since },
      ...buildStandings(people, pts, {
        baseline: since ? { people, pts: thenPts } : null, previousMonth: null, markNew: false,
      }, viewerId, viewerIsSelf),
    };
  }
  const before = monthBounds(monthBefore(month));
  const shown = monthBounds(month);
  const weekEnd = lastWeekEndInMonth(today);
  const [board, pts, thenPts, prevPts] = await Promise.all([
    boardPeople(now), earnedBetween(shown.start, shown.end), weekEnd ? earnedBetween(shown.start, weekEnd) : null,
    earnedBetween(before.start, before.end),
  ]);
  const people = board.inMonth(month);
  // Nobody now on the board had points by last week's end: no earlier board to compare with.
  const since = weekEnd && thenPts && people.some(p => (thenPts.get(p.teacherId) ?? 0) > 0) ? weekEnd : null;
  const [y, m] = month.split('-').map(Number);
  const label = new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-MY', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return {
    period: { start: shown.start, end: shown.end, label, kind },
    climbWindow: { kind: 'week', since },
    ...buildStandings(people, pts, {
      baseline: since && thenPts ? { people, pts: thenPts } : null,
      previousMonth: { people: board.inMonth(monthBefore(month)), pts: prevPts },
      markNew: true,
    }, viewerId, viewerIsSelf),
  };
}

/** Points granted per person dated from `start` to `end` ('YYYY-MM-DD', each null = no bound) — one grouped query. */
async function earnedBetween(start: string | null, end: string | null): Promise<Map<string, number>> {
  const bounds = [...(start ? [gte(pointsTransactions.date, start)] : []), ...(end ? [lte(pointsTransactions.date, end)] : [])];
  const rows = await db.select({ teacherId: pointsTransactions.teacherId, pts: sql<string>`SUM(${pointsTransactions.delta})` })
    .from(pointsTransactions)
    .where(and(eq(pointsTransactions.kind, EARNED_KIND), ...bounds))
    .groupBy(pointsTransactions.teacherId);
  return new Map(rows.map(r => [r.teacherId, Number(r.pts)]));
}

/**
 * Who's on the board (BR-PTS-124; ADR 0042), read once and asked per month or for today: everyone ticked "On the
 * Leaderboard" on their staff record — last month's board goes by today's ticks too. Named by display name, with the
 * real name (BR-PTS-49).
 */
async function boardPeople(now: Date): Promise<{ inMonth: (ym: string) => BoardPerson[]; today: () => BoardPerson[] }> {
  const staff = await db.select({
    id: teachers.id, name: teachers.name, color: teachers.color,
    resignedAt: teachers.resignedAt, createdAt: teachers.createdAt, displayName: users.displayName,
  }).from(teachers).leftJoin(users, eq(users.teacherId, teachers.id)).where(eq(teachers.onLeaderboard, true));

  // A staff member may have more than one sign-in row: one entry each, keeping a display name if any row has one.
  const byId = new Map<string, (typeof staff)[number]>();
  for (const t of staff) {
    const kept = byId.get(t.id);
    if (!kept || (!kept.displayName && t.displayName)) byId.set(t.id, t);
  }
  const onBoard = [...byId.values()];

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
