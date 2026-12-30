# 0052. My strengths are counted on read from the grants, by one pure rule; their own read gate; the board gets the name only

- **Status:** Accepted 2026-12-31, superseded in part by 0054 and 0080 (built in `fcdbc76`, in production; the main session, with the user's go-ahead to decide overnight). Was Proposed (architect 2026-12-22; FB-116, `requirements/points-rewards.md` §6.15, BR-PTS-183 to 199; the rules are
  agreed, this is the technical design). **Built** in `fcdbc76` (both steps), on the test site and in production (v1.265.1,
  per the requirement); acceptance of the technical design isn't recorded. **Amended 2026-12-23** (B, below: the levels are
  sent; C: a moment's time `at`, and the icons of 0056). **Superseded in part by 0054** (a moment carries its grant's files). **Amended in part by 0055** (user 2026-12-23, Q43 b): a grant
  from the person's own request is a moment like any other, with the person as its recogniser (`selfRequested`). Follows 0004, 0037, 0042, 0044 and 0045.
- **Recorded:** 2026-12-22

## Context
The user wants each person to see the core value they are most recognised for (FB-116). Since ADR 0044 piece 4, a grant from
a rule keeps its core values (`PointsTransaction.coreValues`, `[{ id, name }]`) and its granter's account id
(`createdByUserId`); since 0045 a grant from a colleague's request also keeps `suggestedByUserId` / `suggestedByName`. A removed
grant is deleted from `PointsTransaction` (its log stays in `PointsTransactionChange`); a corrected one keeps its core values.
So the ledger already holds every fact a count needs.

Who may see someone's strengths (BR-PTS-195) is the person, anyone above them in Reports-to (with or without the HR module),
whole-school HR and admins. No existing gate is that set: `selfOrTeam()` needs the HR module, so it misses a Team Lead without
it; `selfOrLineManager()` also lets in "Plan the timetable"; `selfOrLineAbove()` leaves out whole-school HR and admins.

## Decision

### Counted on read, never stored
- A **moment** is a `PointsTransaction` row with `kind = 'earned'` and a non-empty `coreValues`. Deductions, "Other reason",
  grants from before 0044 piece 4 and redemptions have none, so they never count (BR-PTS-183, 186). A removed grant is gone from
  the table, so its moment goes with it (BR-PTS-187). Nothing is written when a grant is made, corrected or removed.
- **One pure copy of the rules:** `services/strengths.logic.ts`.
  - `STRENGTH_LEVELS` (Starter 3, Role Model 8, Champion 15). The only copy of the numbers; the browser never holds them, it
    gets each value's `level` and `next` (`{ level, more } | null`) from the server.
  - `strengthsOf(rows, companyValues)`: per value id, the count, at most one per **recogniser**, value and day (BR-PTS-185).
    The recogniser is `suggestedByUserId`, else `createdByUserId`, else `createdBy` (dummy rows), else the row's id. The day
    is the row's `date`. A value in the company list shows its name **now** (a rename keeps the count, BR-PTS-190); one no
    longer in the list shows the name from its latest moment and is marked `removed`. **Order:** values still in the company
    list first, removed ones last; then the most moments; ties by the latest moment (`date`, then `createdAt`), then the
    company order.
  - `topValueOf(values)`: the first value in that order that isn't removed and has a count of 3 or more (BR-PTS-188, 190).
  - `momentsOf(rows, companyValues)`: one row per grant, newest first (BR-PTS-184; the designer's "one grant = one row"). A
    same-day repeat from the same recogniser is listed, but counted once.
- **Service:** `services/strengths.service.ts` reads only the columns the rules need (never `ledgerColumns`, never `select()`
  of the whole row): `id`, `date`, `createdAt`, `label`, `coreValues`, `createdByUserId`, `createdBy`, `suggestedByUserId`,
  `suggestedByName`, by `teacherId` (index `idx_pt_teacher`).

### What leaves the server
- `GET /api/teachers/:teacherId/strengths`: `{ coreValuesSetUp, top, values }`. Each value is
  `{ id, name, count, level, next, removed }`, in the order above. `top` is the whole value object, or null, so the screen
  uses it as it is. Used by Home's row and the page's two cards.
- `GET /api/teachers/:teacherId/strengths/moments`: `[{ id, date, rule, values, suggestedByName }]`, the whole list (the page
  shows 20 at a time, as Point history does). `rule` is the row's `label`; `values` are names.
- **Never sent:** the points, who granted or approved it, the note, any account id or email (BR-PTS-193), a value with no
  moment, or anything comparing people (BR-PTS-194). The same shape for every viewer.
- No access-log entry: strengths are recognition, not appraisal or pay (BR-PTS-199), like the points history today.

### Who may read: `strengthsReader()`
A new gate in `middlewares/teamAccess.middleware.ts`, on both reads: the person themselves; an admin; whole-school HR
(`isWholeSchoolHr`); or anyone above them in the line (`lineBelow(me).has(teacherId)`). Nobody else, the planner function
included. It covers HR with team scope too, because that scope is the same line. Being a "who" gate, it isn't in
`src/tests/securityPolicy.ts` (that lists public and any-signed-in routes only); it goes on the `GATES` list of
`src/tests/unit/security.accessRules.test.ts`.

### The Leaderboard badge (step 2)
- `getStandings` adds `knownFor: string | null` (the top value's **name** only, no count or level, BR-PTS-196) to each person
  the board shows on the podium, in the rows and in Your place; not on climbers (the designer's). Worked out by the same
  `strengthsOf` / `topValueOf` over one query for the shown people (`inArray(teacherId, …)`), in
  `strengths.service.ts` `knownForOf`. Null for someone who has left (BR-PTS-198). The ranking is never read from it.
- Off the board means not shown, so no badge (BR-PTS-197). Strengths are never used by pay, appraisal, pools or the talent matrix
  (BR-PTS-199): nothing outside `strengths.service.ts` and `getStandings` imports it.

### Amended 2026-12-23: the levels are sent (B)
Decided by the user on 2026-12-23 (option B, on the designer's question about the legend line on My strengths), relayed by the
main session.
- `GET /api/teachers/:teacherId/strengths` also sends `levels: [{ name, from }]`, straight from `STRENGTH_LEVELS` (today
  Starter 3, Role Model 8, Champion 15), in that order. The page's legend line is built from it.
- `STRENGTH_LEVELS` stays the only copy of the numbers. The browser still never holds them in code: it shows what it is sent,
  and each value's `level` and `next` are still worked out on the server.
- It is the same for every viewer, like the rest of the reply: it is the school's scale, nothing about the person.
- The reply is now `{ name, coreValuesSetUp, top, values, levels }`. `name` (whose strengths, for the view-only band) was
  already sent by the code and was missing from "What leaves the server" above.
- The exact-keys test of the strengths reply gains `levels`.

### Amended 2026-12-23: a moment's time, and each value's icon (C)
The user asked for the moments list as a timeline ("make it like a timestamp"; the designer's question answered "Timeline"),
and for an icon on each core value (0056).
- Each moment gains **`at`**: the grant's `PointsTransaction.createdAt` as an ISO string, for the time of day on the
  timeline. `date` stays the day. A grant's `date` is the Malaysian day it was written (`todayISO()` in `pointsGrant.service.ts`),
  so the screen must show `at` in Malaysian time (`Asia/Kuala_Lumpur`), never the device's zone, or the time could fall on
  another day than `date`. A correction keeps `createdAt`, so the time is when it was given, not when it was corrected. For
  an approved request it is the approval, not the asking. The order is unchanged (`date`, then `createdAt`).
- A moment's `values` become `[{ name, icon }]` (the name still as now); `top` and each strength gain `icon`; the
  Leaderboard's `knownFor` becomes `{ name, icon } | null`, still with no count or level. The icon comes from 0056's one
  look-up.
- The moments reply is now `[{ id, date, at, rule, values, suggestedByName, selfRequested }]`, plus `files` and
  `canRemoveFiles` on a moment with files (0054). Its exact-keys test follows.

## Consequences
- Every number follows the ledger at once: a removal lowers a level, a rename keeps it, with nothing to keep in step.
- Each read scans one person's earned rows. A school has at most a few thousand; if that grows, the next step is an index
  `(teacherId, kind)` rather than a stored count.
- An account deleted and invited again counts as a new recogniser (0044 already accepts this).
- Dummy points (test tools) carry core values and no account id, so all of them count as one recogniser: at most one moment a
  day for each value. Fine for test data.
- Screens add `['points-strengths', teacherId]` and `['points-strengths', teacherId, 'moments']`; `invalidatePoints` refreshes
  them, and the dummy-points seed's "every `points-` key" already does.

## Alternatives rejected
- **A table of counts, kept up by every grant, correction and removal.** A second copy of the ledger that each of five write
  paths would have to keep in step, and a removal would have to undo exactly the right moment.
- **Counting in the browser.** A second copy of the rules, and the browser would need the recogniser ids, which never leave the
  server.
- **`selfOrTeam()`**: refuses a Team Lead without the HR module, whom BR-PTS-195 lets in. **`selfOrLineManager()`**: lets in
  anyone who plans the timetable.
- **Counting points instead of times.** The user's wording and BR-PTS-183: times, not points.
