// The Leaderboard's rules (points-rewards.md §6.5, BR-PTS-42 to 46; ADR 0037), kept apart from the database so they're
// tested on their own. The board never shames: only the top 4 with points, the viewer's own place, and rises — never
// anyone else's 0 or drop.

import { dayBefore, mondayOf } from './staffAccess.service.js';

/** How many places the list shows (more when people tie at the last one). */
export const BOARD_TOP = 4; // 1st to 4th (user, 2026-12-24)
/** How many biggest climbers the page shows: just the one (user, 2026-12-28). */
export const BOARD_CLIMBERS = 1;

export interface BoardPerson {
  teacherId: string;
  /** The name they set on My Profile, or their real name when they set none (BR-PTS-49). */
  displayName: string;
  /** Their real (full) name — shown smaller under a display name that differs. */
  realName: string;
  color: string;
  /** Joined in the month being shown: "New", no movement. */
  isNew: boolean;
}

export interface BoardRow {
  teacherId: string;
  displayName: string;
  realName: string;
  color: string;
  pts: number;
  rank: number;
  /** "New" this month (joined in it). */
  isNew: boolean;
  /**
   * Places moved since the comparison board (+ = up; ADR 0082: This month since last Sunday, All time since last month's
   * end). Someone else's row only ever carries a rise; the viewer's own row carries a drop too. Null with no comparison:
   * new, 0 points then or now, or a drop on someone else's row.
   */
  movement: number | null;
  isMe: boolean;
}

export interface Standings {
  rows: BoardRow[];
  /** The viewer's own place when it isn't in `rows` (null when it is, or when they aren't on the board). */
  me: BoardRow | null;
  /** Whether the viewer is on the board at all (BR-PTS-47: the page says so when they aren't). */
  onBoard: boolean;
  /**
   * How far the viewer is from the place above: `pts` more points puts them ahead of everyone at `rank` (user, 2026-12-24).
   * Null when they're 1st, have no points or aren't on the board. Only a gap is sent, never anyone else's points outside the top.
   */
  toNext: { pts: number; rank: number } | null;
  /** The biggest rise since the comparison board — the same window as the rows' movement (ADR 0082). */
  climbers: { teacherId: string; displayName: string; realName: string; color: string; movement: number }[];
  /** The team's month total and the change on last month — null on All time, whose total only grows (BR-PTS-46, 54). */
  team: { totalPts: number; vsPrevious: number } | null;
}

/**
 * Standard competition ranks over everyone with more than 0 points: equal points share a rank and the next one skips
 * (50, 40, 40, 30 → 1, 2, 2, 4). People sharing a rank are in name order. 0 points have no rank.
 */
export function rankByPoints(people: BoardPerson[], pts: Map<string, number>): Map<string, number> {
  const scored = people
    .map(p => ({ p, pts: pts.get(p.teacherId) ?? 0 }))
    .filter(x => x.pts > 0)
    .sort((a, b) => b.pts - a.pts || a.p.displayName.localeCompare(b.p.displayName));
  const ranks = new Map<string, number>();
  scored.forEach((x, i) => {
    const rank = i > 0 && scored[i - 1].pts === x.pts ? ranks.get(scored[i - 1].p.teacherId)! : i + 1;
    ranks.set(x.p.teacherId, rank);
  });
  return ranks;
}

/** A board at another time: who was on it and their points then. */
export interface EarlierBoard { people: BoardPerson[]; pts: Map<string, number> }

/** What a board is compared with (ADR 0082) — kept apart, as each drives its own part. */
export interface Comparisons {
  /** The same board at an earlier day: the rows' movement and the biggest climber. Null = nothing to compare with yet. */
  baseline: EarlierBoard | null;
  /** Last month's own board: the team total's change (This month only; null on All time, BR-PTS-46, 54). */
  previousMonth: EarlierBoard | null;
  /** Mark who joined in the month shown as "New" (This month). */
  markNew: boolean;
}

/**
 * The board for one period: `people` and `pts` are who is on it and their points granted in it, compared as `compare`
 * says — each earlier board its own (a move compares with the ranks people saw then; someone who left since is still
 * counted there; who is on it is today's ticks). `viewerId` is whose place to show. The caller decides who is on each
 * board (BR-PTS-19, 53).
 */
export function buildStandings(
  people: BoardPerson[], pts: Map<string, number>, compare: Comparisons, viewerId: string,
  /** The person whose board it is is the one looking — only then does their own row show a drop (BR-PTS-45). */
  viewerIsSelf: boolean,
): Standings {
  const ranks = rankByPoints(people, pts);
  const { baseline, previousMonth } = compare;
  const prevRanks = baseline ? rankByPoints(baseline.people, baseline.pts) : new Map<string, number>();
  const byName = (a: BoardRow, b: BoardRow) => a.rank - b.rank || a.displayName.localeCompare(b.displayName);

  const rowFor = (p: BoardPerson): BoardRow => {
    const rank = ranks.get(p.teacherId) ?? 0;
    const before = prevRanks.get(p.teacherId);
    const isMe = p.teacherId === viewerId;
    // Movement only between two boards with points: none for "new", and none from or to 0 (BR-PTS-45).
    const isNew = compare.markNew && p.isNew;
    const moved = !isNew && rank > 0 && before !== undefined ? before - rank : null;
    return {
      teacherId: p.teacherId, displayName: p.displayName, realName: p.realName, color: p.color, pts: pts.get(p.teacherId) ?? 0, rank,
      isNew, movement: moved === null || moved === 0 ? null : moved > 0 || (isMe && viewerIsSelf) ? moved : null, isMe,
    };
  };

  const all = people.map(rowFor);
  const rows = all.filter(r => r.rank > 0 && r.rank <= BOARD_TOP).sort(byName);
  const mine = all.find(r => r.isMe) ?? null;

  const climbers = all
    .filter(r => r.movement !== null && r.movement > 0)
    .sort((a, b) => b.movement! - a.movement! || byName(a, b))
    .slice(0, BOARD_CLIMBERS)
    .map(r => ({ teacherId: r.teacherId, displayName: r.displayName, realName: r.realName, color: r.color, movement: r.movement! }));

  // Each month's total over its own board, so the comparison matches the total last month's board showed.
  const total = (ps: BoardPerson[], m: Map<string, number>) => ps.reduce((s, p) => s + (m.get(p.teacherId) ?? 0), 0);
  const totalPts = total(people, pts);

  // The nearest place above the viewer: the fewest points that are still more than theirs.
  const above = mine && mine.rank > 1 ? all.filter(r => r.rank > 0 && r.pts > mine.pts).sort((a, b) => a.pts - b.pts)[0] ?? null : null;

  return {
    rows,
    me: mine && !rows.some(r => r.isMe) ? mine : null,
    onBoard: !!mine,
    toNext: mine && above ? { pts: above.pts - mine.pts + 1, rank: above.rank } : null,
    climbers,
    team: previousMonth ? { totalPts, vsPrevious: totalPts - total(previousMonth.people, previousMonth.pts) } : null,
  };
}

/** The last day All time's comparison board covers (ADR 0082): the end of last month. `today` is a Malaysian 'YYYY-MM-DD'. */
export const lastMonthEnd = (today: string): string => monthBounds(monthBefore(today.slice(0, 7))).end;

/**
 * The last day This month's comparison board covers (ADR 0082): the month as it stood at the end of last week — the
 * Sunday before this week's Monday — or null when that falls before the 1st (no board yet). `today` is a Malaysian 'YYYY-MM-DD'.
 */
export function lastWeekEndInMonth(today: string): string | null {
  const lastSunday = dayBefore(mondayOf(today));
  return lastSunday >= monthBounds(today.slice(0, 7)).start ? lastSunday : null;
}

/** 'YYYY-MM' of the month before. */
export function monthBefore(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

/** The first and last day ('YYYY-MM-DD') of a 'YYYY-MM' month. */
export function monthBounds(ym: string): { start: string; end: string } {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { start: `${ym}-01`, end: `${ym}-${String(last).padStart(2, '0')}` };
}
