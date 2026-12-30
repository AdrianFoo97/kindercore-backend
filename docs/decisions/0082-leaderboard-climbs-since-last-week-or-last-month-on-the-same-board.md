# 0082. Leaderboard movement and the biggest climber compare the same board with itself: This month since the end of last week, All time since the end of last month

- **Status:** Accepted 2026-12-31: built on `dev` 2026-12-30, not yet committed or released (the main session, with the user's go-ahead to decide overnight). Was Proposed until built (the user, 2026-12-30: "in the leaderboard, can show the climber by week in this month, and
  by months in all time"; asked, "One: latest week / month" and "Places moved up"; design by the architect). It changes
  `requirements/points-rewards.md` BR-PTS-45, 46 and 54 (movement compared with last month's board; none on All time). The
  business analyst rewords them. Follows 0037 and 0042 (the board, who is on it).
- **Recorded:** 2026-12-30

## Context
`buildStandings` (`services/pointsStandings.logic.ts`) takes this period's people and points, and a `prevPeople` / `prevPts`
pair, and uses that one pair for three things:
- **movement** on every row: places moved, a rise only on someone else's row, a drop too on your own;
- **the biggest climber**: `BOARD_CLIMBERS` = 1, the largest rise, then the higher rank, then the name;
- **the team total's change.**

The two tabs fill it differently:
- **This month** passes last month's own board (`board.inMonth(before)`, `earnedIn(before)`). A move compares this month's
  rank with last month's.
- **All time** passes null: no movement, no climber, no team total.

A pair is "a rank before" only when the person had more than 0 points then. Ranks are standard competition ranks
(`rankByPoints`).

## Decision
- **Movement and the climber compare the board with itself at an earlier day:**

  | Tab | Today's board | The board it compares with |
  |---|---|---|
  | This month | points earned from the 1st to today (as now) | **the same month's board as it stood at the end of last week**: points dated from the 1st to the Sunday before this week's Monday, with the same people (`board.inMonth(month)`) |
  | All time | every grant, today's board (as now) | **the All time board as it stood at the end of last month**: points dated up to the last day of last month, with the same people (`board.today()`) |

- **The week runs Monday to Sunday, in Malaysia.** Move `weekStartOf` from `purchaseWeek.service.ts` into
  `staffAccess.service.ts`, the Malaysia-time one copy (ARCHITECTURE §4), as a pure string version `mondayOf(day)`. The
  shopping list imports it from there. Never a second week rule.
- **When there's nothing to compare with yet:**
  - On the This month tab, the Sunday before this week's Monday can fall before the 1st. That happens on the 1st and in
    the rest of a week that began in last month. There is then no earlier board: no movement and no climber, and the
    page shows no climber section (BR-PTS-46: nobody rose = no section).
  - The same on All time when nothing was granted before this month.
- **Rules kept as they are:**
  - a move needs a rank both then and now (more than 0 points each time), so getting your first points isn't a climb;
  - someone else's row shows only a rise; your own shows a drop too, only when you look at your own board
    (`viewerIsSelf`);
  - ties keep standard ranks, and the climber goes to the largest rise, then the higher rank now, then the name;
  - `BOARD_CLIMBERS` stays 1.
- **The arrows on the rows use the same window as the climber,** so a row and the climber section never disagree. All time
  rows now show movement.
- **Kept as they are:**
  - **"New"** stays a This month mark (joined this month). It no longer depends on there being a comparison.
  - **The team total** keeps comparing this month with last month's own board, on This month only. All time still sends
    `team: null` (BR-PTS-46, 54).
- **The logic split.** `buildStandings` takes the two comparisons apart:
  - `baseline: { people, pts } | null` drives movement and the climber;
  - `previousMonth: { people, pts } | null` drives `team`;
  - `markNew: boolean`.

  The service adds `earnedBetween(start, end)` beside `earnedIn`, one grouped query, `start` null for "from the
  beginning". The month's two reads stay one query each.
- **The response** gains `climbWindow: { kind: 'week' | 'month'; since: string | null }`:
  - `kind` is `week` on This month and `month` on All time;
  - `since` is the last day the comparison board covers ('YYYY-MM-DD'), or null when there is nothing to compare with yet.

  `climbers` and `movement` keep their shapes. The page words the heading: **"Biggest climber this week"** on This month,
  **"Biggest climber this month"** on All time.

## Consequences
- During a month, movement shows the latest week's change, and in the first days of a month there is none.
- **The cost:** one more grouped `SUM` per read on This month (the month to last Sunday), and one on All time (up to last
  month's end). No new table, no stored snapshot. A grant later corrected, removed or back-dated changes the earlier board
  too, as it already changes last month's board today.
- The frontend's Leaderboard (`TeacherLeaderboardPage.tsx`) reads `climbWindow` for the heading and shows the climber and
  arrows on All time too. Builder 3 is editing the same page for the podium, so the climber change goes on top of it.

## Tests
- **Unit (`pointsStandings.logic`):**
  - the week baseline mid-month;
  - a baseline Sunday before the 1st, giving no movement, no climber, `since` null, and "New" still marked;
  - All time against last month's end;
  - a first-points person, giving no movement;
  - ties: equal rises go to the higher rank, then the name;
  - someone else's drop hidden, your own drop shown only with `viewerIsSelf`;
  - the team total still month against last month, and null on All time;
  - `mondayOf` on Monday, on Sunday, and across a month and a year end, in Malaysia time.
- **Integration (the standings route):**
  - grants dated last week and this week give the right climber and `climbWindow`;
  - All time movement across the month end;
  - grants on the 1st give no climber.
- The shopping list's week tests keep passing after the move.

## Alternatives rejected
- **Rolling 7 days, or a stored weekly snapshot.** The user said the latest week and month. A Monday-based week matches
  how the school talks. A snapshot would need a job and a table for something one query can work out.
- **Keeping row arrows on last month while the climber uses the week.** Two different movements on one screen.
