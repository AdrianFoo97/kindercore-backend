import { describe, it, expect } from 'vitest';
import {
  BOARD_CLIMBERS, BOARD_TOP, buildStandings, monthBefore, monthBounds, rankByPoints, type BoardPerson,
} from '../../services/pointsStandings.logic.js';

// The Leaderboard's rules on their own (points-rewards.md §6.5, BR-PTS-42 to 46, 49, 54; AC-PTS-36 to 38, 40, 48, 49; ADR 0037).
// The board never shames: only the top 4 with points (user, 2026-12-24), the viewer's own place, rises and "New" — never anyone else's 0 or
// drop. All time (no earlier board to compare with) has no movement, "New", climbers or team total (BR-PTS-131).

const person = (teacherId: string, displayName = teacherId, isNew = false, realName = `${teacherId} Real`): BoardPerson =>
  ({ teacherId, displayName, realName, color: `#${teacherId.padEnd(6, '0').slice(0, 6)}`, isNew });
const pts = (entries: Record<string, number>) => new Map(Object.entries(entries));
/** Each listed row as 'rank name pts'. */
const listed = (rows: { rank: number; displayName: string; pts: number }[]) => rows.map(r => `${r.rank} ${r.displayName} ${r.pts}`);

// AC-PTS-36's nine staff on the board: 50, 40, 40, 30, 20, 20, 10, 0 and 0 points.
const NINE = ['Ann', 'Ben', 'Cal', 'Dee', 'Eve', 'Fay', 'Gus', 'Hal', 'Ivy'].map(n => person(n));
const NINE_PTS = pts({ Ann: 50, Ben: 40, Cal: 40, Dee: 30, Eve: 20, Fay: 20, Gus: 10, Hal: 0 });

describe('Leaderboard — ranks', () => {
  it('lists only 1st to 4th — four rows ranked 1st, 2nd, 2nd, 4th from 50, 40, 40, 30 — not the 20-point 5ths, the 10-point or the 0-point staff (AC-PTS-36; user, 2026-12-24: “show only 1, 2, 3 and 4th place”)', () => {
    const s = buildStandings(NINE, NINE_PTS, [], pts({}), 'Ann', true);
    expect(listed(s.rows)).toEqual(['1 Ann 50', '2 Ben 40', '2 Cal 40', '4 Dee 30']);
    expect(BOARD_TOP).toBe(4);
  });

  it('lists everyone tied at 4th, however many, and puts people sharing a rank in name order', () => {
    const people = ['Zed', 'Amy', 'Bob', 'Di', 'Ed', 'Flo', 'Gil'].map(n => person(n));
    const s = buildStandings(people, pts({ Zed: 90, Amy: 80, Bob: 70, Flo: 10, Ed: 10, Di: 10, Gil: 5 }), [], pts({}), 'Zed', true);
    expect(listed(s.rows)).toEqual(['1 Zed 90', '2 Amy 80', '3 Bob 70', '4 Di 10', '4 Ed 10', '4 Flo 10']);
  });

  it('gives no rank to someone with 0 points, and skips the next rank after a tie', () => {
    const ranks = rankByPoints(NINE, NINE_PTS);
    expect(Object.fromEntries(ranks)).toEqual({ Ann: 1, Ben: 2, Cal: 2, Dee: 4, Eve: 5, Fay: 5, Gus: 7 });
    expect(ranks.has('Hal')).toBe(false);
    expect(ranks.has('Ivy')).toBe(false);
  });
});

describe('Leaderboard — your own place', () => {
  it('gives the 10-point viewer their own place, 7th with 10 points, under the list (AC-PTS-37)', () => {
    const s = buildStandings(NINE, NINE_PTS, [], pts({}), 'Gus', true);
    expect(s.me).toMatchObject({ teacherId: 'Gus', rank: 7, pts: 10, isMe: true });
    expect(s.rows.some(r => r.isMe)).toBe(false);
    expect(s.onBoard).toBe(true);
  });

  it('gives a 0-point viewer their place with no rank and no movement, even if they had points the month before (AC-PTS-37)', () => {
    const s = buildStandings(NINE, NINE_PTS, NINE, pts({ Hal: 100 }), 'Hal', true);
    expect(s.me).toMatchObject({ teacherId: 'Hal', rank: 0, pts: 0, movement: null });
  });

  it('has no separate place for a viewer already in the list, and none for someone not on the board', () => {
    const inList = buildStandings(NINE, NINE_PTS, [], pts({}), 'Cal', true);
    expect(inList.me).toBeNull();
    expect(inList.rows.find(r => r.isMe)?.teacherId).toBe('Cal');
    const off = buildStandings(NINE, NINE_PTS, [], pts({}), 'not-on-board', true);
    expect(off).toMatchObject({ me: null, onBoard: false });
    expect(off.rows.some(r => r.isMe)).toBe(false);
  });
});

describe('Leaderboard — movement', () => {
  // Last month: Ann 1st, Ben 2nd, Cal 3rd. This month Cal leads and Ann has dropped to 3rd.
  const THREE = [person('Ann'), person('Ben'), person('Cal')];
  const LAST = pts({ Ann: 90, Ben: 80, Cal: 70 });
  const NOW = pts({ Cal: 50, Ben: 40, Ann: 30 });

  it('hides a listed colleague’s drop from everyone else, but shows the drop on their own row when they look (AC-PTS-38)', () => {
    const asBen = buildStandings(THREE, NOW, THREE, LAST, 'Ben', true);
    expect(asBen.rows.find(r => r.teacherId === 'Ann')?.movement).toBeNull();
    const asAnn = buildStandings(THREE, NOW, THREE, LAST, 'Ann', true);
    expect(asAnn.rows.find(r => r.teacherId === 'Ann')).toMatchObject({ isMe: true, movement: -2 });
  });

  it('hides the person’s own drop when someone else is looking at their board (a manager or HR)', () => {
    const asManager = buildStandings(THREE, NOW, THREE, LAST, 'Ann', false);
    expect(asManager.rows.find(r => r.teacherId === 'Ann')).toMatchObject({ isMe: true, movement: null });
  });

  it('shows rises to everyone, and no movement when nothing changed', () => {
    const s = buildStandings(THREE, NOW, THREE, LAST, 'Ben', true);
    expect(s.rows.map(r => [r.teacherId, r.movement])).toEqual([['Cal', 2], ['Ben', null], ['Ann', null]]);
  });

  it('gives “New” no movement, and someone with 0 points last month none either', () => {
    // Nia (joined this month) and Zero (0 last month) both lead Ann now; Ann, looking, sees her own drop — they show none.
    const people = [person('Ann'), person('Nia', 'Nia', true), person('Zero')];
    const s = buildStandings(people, pts({ Nia: 90, Zero: 80, Ann: 70 }), people, pts({ Ann: 50, Nia: 10 }), 'Ann', true);
    expect(s.rows.map(r => [r.teacherId, r.isNew, r.movement])).toEqual([['Nia', true, null], ['Zero', false, null], ['Ann', false, -2]]);
    expect(s.climbers).toEqual([]);
  });

  it('compares with last month’s own board: when last month’s 1st has since left, the one who was 2nd and leads now is “up 1” and a climber', () => {
    const lastBoard = [person('Gone'), person('Ben'), person('Cal')];
    const thisBoard = [person('Ben'), person('Cal')];
    const s = buildStandings(thisBoard, pts({ Ben: 40, Cal: 30 }), lastBoard, pts({ Gone: 99, Ben: 80, Cal: 70 }), 'Cal', true);
    expect(s.rows.find(r => r.teacherId === 'Ben')).toMatchObject({ rank: 1, movement: 1 });
    expect(s.climbers.map(c => [c.teacherId, c.movement])).toEqual([['Ben', 1], ['Cal', 1]]);
  });
});

describe('Leaderboard — climbers and the team total', () => {
  it('shows at most three climbers, rises only, the biggest first and name order on a tie, each with their colour and real name', () => {
    const people = ['Ann', 'Ben', 'Cal', 'Dee', 'Eve', 'Fay'].map(n => person(n));
    // Last month: Fay 1st … Ann 6th. This month reversed, so Ann +5, Ben +3, Cal +1, Dee −1, Eve −3, Fay −5.
    const last = pts({ Fay: 60, Eve: 50, Dee: 40, Cal: 30, Ben: 20, Ann: 10 });
    const now = pts({ Ann: 60, Ben: 50, Cal: 40, Dee: 30, Eve: 20, Fay: 10 });
    const s = buildStandings(people, now, people, last, 'Fay', true);
    expect(s.climbers).toEqual([
      { teacherId: 'Ann', displayName: 'Ann', realName: 'Ann Real', color: '#Ann000', movement: 5 },
      { teacherId: 'Ben', displayName: 'Ben', realName: 'Ben Real', color: '#Ben000', movement: 3 },
      { teacherId: 'Cal', displayName: 'Cal', realName: 'Cal Real', color: '#Cal000', movement: 1 },
    ]);
    expect(BOARD_CLIMBERS).toBe(3);

    // Two rising by the same amount: name order.
    const tie = [person('Zoe'), person('Abe'), person('Top')];
    const t = buildStandings(tie, pts({ Zoe: 50, Abe: 50, Top: 10 }), tie, pts({ Top: 90, Zoe: 20, Abe: 20 }), 'Top', true);
    expect(t.climbers.map(c => c.teacherId)).toEqual(['Abe', 'Zoe']);
  });

  it('counts the team total over the people on the board only, against the month before (AC-PTS-40)', () => {
    const board = [person('Ann'), person('Ben')];
    // 'Boss' was granted points but isn't on the board (Management, say): never counted.
    const s = buildStandings(board, pts({ Ann: 30, Ben: 20, Boss: 500 }), board, pts({ Ann: 10, Ben: 15, Boss: 400 }), 'Ann', true);
    expect(s.team).toEqual({ totalPts: 50, vsPrevious: 25 });
  });

  it('compares the team total with last month’s own board: someone who has left since counts in last month’s, someone new this month doesn’t', () => {
    const thisBoard = [person('Ann'), person('Ben'), person('Nia', 'Nia', true)];
    const lastBoard = [person('Ann'), person('Ben'), person('Gone')];
    // This month 30 + 20 + 40 = 90. Last month's board: 10 + 15 + Gone's 60 = 85 — Nia's 100 was before she was on it.
    const s = buildStandings(thisBoard, pts({ Ann: 30, Ben: 20, Nia: 40 }), lastBoard, pts({ Ann: 10, Ben: 15, Gone: 60, Nia: 100 }), 'Ann', true);
    expect(s.team).toEqual({ totalPts: 90, vsPrevious: 5 });
  });
});

describe('Leaderboard — All time (nothing to compare with)', () => {
  // All time: the caller passes no earlier board (null). Last month's figures, if any are passed, change nothing.
  const THREE = [person('Ann'), person('Ben', 'Ben', true), person('Cal')];
  const EVER = pts({ Cal: 500, Ben: 400, Ann: 300 });

  it('shows no rise, drop or “New” on any row on All time, the viewer’s own included, and no climbers (AC-PTS-48)', () => {
    // Ben joined this month and Ann led last month; on All time neither is marked, and Ann sees no drop of her own.
    const s = buildStandings(THREE, EVER, null, pts({ Ann: 90, Ben: 10, Cal: 5 }), 'Ann', true);
    expect(s.rows.map(r => [r.teacherId, r.rank, r.isNew, r.movement])).toEqual([
      ['Cal', 1, false, null], ['Ben', 2, false, null], ['Ann', 3, false, null],
    ]);
    expect(s.climbers).toEqual([]);
  });

  it('sends no team total on All time — the team card is This month only (BR-PTS-131, AC-PTS-146)', () => {
    const s = buildStandings(THREE, pts({ Cal: 500, Ben: 400, Ann: 300, Boss: 9000 }), null, pts({ Ann: 999 }), 'Ann', true);
    expect(s.team).toBeNull();
    // The people are still ranked.
    expect(s.rows.map(r => r.teacherId)).toEqual(['Cal', 'Ben', 'Ann']);
  });

  it('lists four of nine staff with 50, 40, 40, 30, 20, 20, 10, 0 and 0 points all time — the 10-point one is 7th in their own place, a 0-point one has no rank (AC-PTS-49)', () => {
    const s = buildStandings(NINE, NINE_PTS, null, pts({}), 'Gus', true);
    expect(listed(s.rows)).toEqual(['1 Ann 50', '2 Ben 40', '2 Cal 40', '4 Dee 30']);
    expect(s.me).toMatchObject({ teacherId: 'Gus', rank: 7, pts: 10, movement: null });
    const zero = buildStandings(NINE, NINE_PTS, null, pts({}), 'Hal', true);
    expect(zero.me).toMatchObject({ teacherId: 'Hal', rank: 0, pts: 0, movement: null, isNew: false });
    expect(zero.rows.some(r => r.pts === 0)).toBe(false);
  });

  it('carries each person’s real name beside their display name, on the list and in their own place', () => {
    const people = [person('Ann', 'Annie', false, 'Ann Tan'), person('Ben', 'Ben Lim', false, 'Ben Lim'), person('Gus', 'Gus', false, 'Gus Goh')];
    const s = buildStandings(people, pts({ Ann: 50, Ben: 40, Gus: 0 }), null, pts({}), 'Gus', true);
    expect(s.rows.map(r => [r.displayName, r.realName])).toEqual([['Annie', 'Ann Tan'], ['Ben Lim', 'Ben Lim']]);
    expect(s.me).toMatchObject({ displayName: 'Gus', realName: 'Gus Goh' });
  });

  it('still marks “New” and compares the team total on This month, even when last month’s board was empty', () => {
    // The same people with an empty last-month board (not null): Ben is still “New”, and the team compares with 0.
    const s = buildStandings(THREE, EVER, [], pts({}), 'Ann', true);
    expect(s.rows.find(r => r.teacherId === 'Ben')?.isNew).toBe(true);
    expect(s.team).toEqual({ totalPts: 1200, vsPrevious: 1200 });
  });
});

describe('Leaderboard — how many points to move up a place (user, 2026-12-24)', () => {
  it('tells the viewer the points to pass the nearest place above — 1 more than the gap — and which place that is', () => {
    // Gus has 10 (7th); the nearest above is the 20-point pair tied at 5th: 11 more puts him ahead of both.
    expect(buildStandings(NINE, NINE_PTS, [], pts({}), 'Gus', true).toNext).toEqual({ pts: 11, rank: 5 });
    // Cal, 2nd on 40 in the list itself: 11 more passes Ann, 1st on 50.
    expect(buildStandings(NINE, NINE_PTS, [], pts({}), 'Cal', true).toNext).toEqual({ pts: 11, rank: 1 });
  });

  it('counts from the people tied above, not someone tied with the viewer — 4ths on 200 and the viewer on 130 (6th) is 71 to 4th', () => {
    const people = ['Ali', 'Bea', 'Cho', 'Dan', 'Eli', 'Me'].map(n => person(n));
    const s = buildStandings(people, pts({ Ali: 300, Bea: 250, Cho: 220, Dan: 200, Eli: 200, Me: 130 }), [], pts({}), 'Me', true);
    expect(s.me).toMatchObject({ rank: 6, pts: 130 });
    expect(s.toNext).toEqual({ pts: 71, rank: 4 });
    // Fay, tied 5th with Eve on 20: the place above is Dee's 4th on 30, not Eve.
    expect(buildStandings(NINE, NINE_PTS, [], pts({}), 'Fay', true).toNext).toEqual({ pts: 11, rank: 4 });
  });

  it('sends nothing to move up for the viewer in 1st, one on 0 points, or someone not on the board', () => {
    expect(buildStandings(NINE, NINE_PTS, [], pts({}), 'Ann', true).toNext).toBeNull();
    expect(buildStandings(NINE, NINE_PTS, [], pts({}), 'Hal', true).toNext).toBeNull();
    expect(buildStandings(NINE, NINE_PTS, [], pts({}), 'not-on-board', true).toNext).toBeNull();
    // Two tied at 1st: neither has a place above.
    const tied = [person('Ann'), person('Ben')];
    expect(buildStandings(tied, pts({ Ann: 40, Ben: 40 }), [], pts({}), 'Ben', true).toNext).toBeNull();
  });
});

describe('Leaderboard — months', () => {
  it('gives the month before, across January into December of the year before', () => {
    expect(monthBefore('2027-01')).toBe('2026-12');
    expect(monthBefore('2026-12')).toBe('2026-11');
    expect(monthBefore('2026-10')).toBe('2026-09');
  });

  it('gives a month’s first and last day — February 2028 has 29, February 2027 has 28', () => {
    expect(monthBounds('2028-02')).toEqual({ start: '2028-02-01', end: '2028-02-29' });
    expect(monthBounds('2027-02')).toEqual({ start: '2027-02-01', end: '2027-02-28' });
    expect(monthBounds('2026-12')).toEqual({ start: '2026-12-01', end: '2026-12-31' });
  });
});
