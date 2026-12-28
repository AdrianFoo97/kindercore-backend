// The Leaderboard's rules (points-rewards.md §6.5, BR-PTS-42 to 46; ADR 0037), kept apart from the database so they're
// tested on their own. The board never shames: only the top 4 with points, the viewer's own place, and rises — never
// anyone else's 0 or drop.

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
   * Places moved since the month before (+ = up). Someone else's row only ever carries a rise; the viewer's own row
   * carries a drop too. Null with no comparison: new, 0 points either month, or a drop on someone else's row.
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

/**
 * The board for one period: `people` and `pts` are who is on it and their points granted in it; `prevPeople` and
 * `prevPts` the same for the month before — its own board, so a move compares with the ranks people saw then (someone
 * who left that month is still counted there; who is on it is today's ticks). `prevPeople` null = nothing to compare with
 * (All time, BR-PTS-54): no movement, no "New", no climbers, no team total. `viewerId` is whose place to show.
 * The caller decides who is on each board (BR-PTS-19, 53).
 */
export function buildStandings(
  people: BoardPerson[], pts: Map<string, number>, prevPeople: BoardPerson[] | null, prevPts: Map<string, number>, viewerId: string,
  /** The person whose board it is is the one looking — only then does their own row show a drop (BR-PTS-45). */
  viewerIsSelf: boolean,
): Standings {
  const ranks = rankByPoints(people, pts);
  const compare = prevPeople !== null;
  const prevRanks = rankByPoints(prevPeople ?? [], prevPts);
  const byName = (a: BoardRow, b: BoardRow) => a.rank - b.rank || a.displayName.localeCompare(b.displayName);

  const rowFor = (p: BoardPerson): BoardRow => {
    const rank = ranks.get(p.teacherId) ?? 0;
    const before = prevRanks.get(p.teacherId);
    const isMe = p.teacherId === viewerId;
    // Movement only between two months with points: no comparison for "new", and none from or to 0 (BR-PTS-45).
    const isNew = compare && p.isNew;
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
    team: prevPeople ? { totalPts, vsPrevious: totalPts - total(prevPeople, prevPts) } : null,
  };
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
