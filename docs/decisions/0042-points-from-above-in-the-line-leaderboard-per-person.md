# 0042. Points are changed only from above in the reporting line (or by an admin); who is on the Leaderboard is a per-person flag on the staff record

- **Status:** Accepted (the user's decisions of 2026-12-18 for FB-102, relayed by the main session). **Built 2026-12-18**
  in both repos (backend `9d26557`, 2026-12-20), on the test site, not in production; the requirement is `requirements/points-rewards.md` §6.10,
  BR-PTS-113 to 131. The parts marked *(architect's default)* below are still the user's to change. A few details were settled in
  the build; they are written in below and listed under "As built" at the end.
  **Supersedes 0037 in part:**
  - who grants: no longer "the holder's staff scope";
  - who corrects or removes a grant: no longer whole-school HR alone;
  - who is on the board: no longer "each department's first three career steps except Management".

  The rest of 0037 stands. Follows 0002 (never a job title), 0003 (team = reporting line), 0004 (one copy), 0009
  (start-up migrations) and 0027 (the line is answered on every record and never moved by the system).
- **Recorded:** 2026-12-18

## Context
0037 let anyone holding "Grant points" (`HR_POINTS_GRANT`) grant or deduct for their whole staff scope. That is
everyone, for whole-school HR. Correcting or removing a grant was whole-school HR's alone. On 2026-12-18 the user
said:

- "for each person, their superior only can approve points, e.g. principal can approve supervisor";
- a superior is **anyone above them** in Reports to, not only the direct manager;
- holders of the function and whole-school HR keep **"Superior + admin"**, and lose their reach outside their own line.

The Leaderboard put people on by position: the first three steps of each department's career path, never Management
(`LEADERBOARD_ENTRY_TIERS`, `entryTiers`, `pointsStandings.service.ts`). The user said "who is eligible should be done
in the settings for each person", and "on each staff record". Production already has staff, so the switch must keep
today's board.

## Decision
**Who may change someone's points.** This covers grant, deduct, correct and remove (BR-PTS-8, 31, 32 and 50 as
re-ruled). One pure rule, `pointsRefusalOf(actor, target)` in `services/points.logic.ts`, returns the reason as a kind
(`'own' | 'left' | 'noGrant' | 'noManager' | 'notInLine'`), or null when allowed. `pointsChangeRefusal` is the same rule
as the 403 message. The first reason that applies is the one given:
  1. **their own points** (`own`) — refused, admins included;
  2. **the person has left** (`left`, `isCurrentStaff`) — refused, admins included;
  3. **an admin** — allowed;
  4. **no "Grant points"** (`noGrant`; the HR module with the function) — refused *(architect's default: the function
     stays a precondition; see Alternatives)*;
  5. **not above them in the line** — refused: `noManager` when nobody is set in the person's Reports to (only an admin
     can), otherwise `notInLine`. "Above" means the person is in the actor's `teamOf`, which is the same as the actor
     being in the person's `managerChainOf`. The actor must be current staff themselves. An actor with no staff record
     is above nobody.

The facts the rule decides on are read once per request by `services/pointsAccess.service.ts`: `holdsGrantPoints(user)`,
`pointsActorOf(user)` (its `below` set is empty unless they hold the function, have a staff record and are current) and
`pointsTargetOf(teacherId)` (null = no such record → 404).

**The walk is today's, unchanged:** `teamOf` / `managerChainOf` (`appraisalScoring.service.ts`) over every `Teacher`
row, leavers included:
  - a leaver in the middle of a chain is walked through, so their manager stays above their reports (0027);
  - a missing or unknown Reports to ends the chain, so only an admin can change that person's points;
  - a legacy loop ends at the first repeat, as every other line rule does. New loops are refused on write (0027).

There is one loader for "everyone below me", `lineBelow(teacherId)` in `services/performanceScope.service.ts`. It does
one read of `Teacher` (id, reportsTo) and one `teamOf` in memory. `staffScopeFor` and teamAccess's `selfOrLineAbove` /
`selfOrLineManager` use it too (the middleware's own `lineReportsOf` copy is deleted). Each request walks once and
checks each row with a Set lookup, so nothing is walked per row.

**Server-enforced everywhere it can change.**
  - `POST …/points/grant` (grant and deduct): `pointsGranter()` loads the actor and the target and applies the rule.
  - `PATCH /transactions/:id` and `POST /transactions/:id/remove`: `pointsCorrector()` stays on the route as a pre-gate
    on the function only (`holdsGrantPoints`; admins pass). The same rule is then applied to the row's owner inside
    `changeAdjustment`, before the ledger lock.
  - `holdsPointsCorrect` goes. `holdsGrantPoints` moves from `teamAccess.middleware.ts` to `pointsAccess.service.ts`.

**Sent, not re-derived.** The screens get the rule's answer, never its inputs to recombine (clean-code skill §2b):
  - each `GET /api/points/staff` row carries `changeRefusal` (the kind, or null). The list's `viewer` is
    `{ canGrant, scope, onStaff }`, where `canGrant` only means "holds Grant points" (the list's view-only line);
  - `GET /teachers/:id/points` carries `viewer: { changeRefusal }`;
  - `viewer.canCorrect` goes, because it is the same rule.
  - The browser words the kind in one place, `refusalText` (frontend `pages/hr/points/pointsHrUi.tsx`).

**Who is on the Leaderboard:** `Teacher.onLeaderboard`, `TINYINT(1) NOT NULL DEFAULT 1`.
  - **New staff start on the board** *(architect's default)*.
  - It is changed on the staff record, `PUT /api/planner/teachers/:id`. It is in `HR_ONLY_TEACHER_FIELDS`, and then
    `leaderboardTickRefusal` (`planner.controller.ts`) applies: one's own record is refused; otherwise only whole-school
    HR or an admin (`isWholeSchoolHr`). `POST /api/planner/teachers` (whole-school HR) may send it; hiring a candidate
    and approving a New Staff request (`createStaffRecord`) don't, so the default applies there.
  - It is read on the full staff row only (never on the planning row) and isn't logged.
  - The board takes everyone flagged (`pointsStandings.service.ts`; `LEADERBOARD_ENTRY_TIERS` is gone). Leavers follow
    the existing month and All time rules.
  - It decides only who is **shown**. Who may be granted points is the line rule above.

**Today's board is carried over once at start-up, and the step can be repeated safely:**
  1. The column is added as `NULL`. `NULL` means "not carried over yet".
  2. Inside one transaction, the rows still `NULL` are read `FOR UPDATE`.
  3. Each row is set by the old rule, kept only in the pure `onLeaderboardByCareerStep` (`db/migrationSql.logic.ts`), in
     one `CASE` update.
  4. After the commit, the column is made `NOT NULL DEFAULT 1`.

  `information_schema.COLUMNS.IS_NULLABLE` = `NO` marks it done. That view works on production (`SECURITY.md`). A failed
  step is logged and tried again on the next start. Until it succeeds, nobody is on the board. Success logs
  `[migrate] Leaderboard moved to a per-person setting: N on, M off` (dev, 2026-12-18: 30 on, 11 off). The old rule's
  last copy is `onLeaderboardByCareerStep` / `LEGACY_LEADERBOARD_ENTRY_TIERS` in `db/migrationSql.logic.ts`.

**The All time board sends no team total** (`team: null`). The screen shows the total on This month only (user,
2026-12-18).

## Consequences
- Whole-school HR (HR Manager, HR Director) can no longer grant or correct outside their own line. A mistaken grant is
  fixed by whoever made it (they are above the person), by anyone above them, or by an admin.
- An HR account with no staff record grants to nobody unless it is an admin.
- The top of the organisation (Reports to = Nobody) can only be granted points by an admin.
- Who may grant now depends on the line being right. A "Needs a manager" record (0027) has nobody to grant to them but
  admins, which is one more reason to fix it.
- A whole-school HR reader sees everyone on Staff Points but can change only some rows. The screen needs a fourth "why
  it's off" reason besides BR-PTS-98's three: built as `notInLine`, and `noManager` when nobody is set above them.
- The board's comparison month uses today's flags, as it used today's positions before. Someone switched off today
  also drops out of last month's comparison.
- `entryTiers` stays in `orgStructure.logic.ts`. Its only points use is the one-time carry-over.
- **Reports to can be bent for a moment (code review, 2026-12-18; left as is for now).** Reports to is an HR-only field,
  and `checkReportsTo` lets any Management-department person be someone's manager. So whole-school HR in a Management
  department could point someone's Reports to at themselves, grant, and point it back. Only the grant row records who
  did it; the Reports-to changes leave no trace. Whether Reports to gets a history or a notification is for the user and
  the business analyst (`KNOWN-DEBT.md`).
- **The window if the carry-over fails.** The column stays nullable with a database default of NULL until a start
  succeeds. Staff added in that window get NULL (Drizzle sends `DEFAULT`), so they are off the board and are later
  ticked by the old position rule, not by "new staff start on". Rare, and closed by the next good start.
- The release adds a column and a data step. The tester's `check-migrations.cjs` proves the column. Read the backend log
  for the carry-over line on test and production (`ARCHITECTURE.md` §9).
- **Frontend and backend ship together.** The old screens read `viewer.canCorrect`, which the
  new server no longer sends; the new screens read `changeRefusal`, which the old server never sent.

## Alternatives rejected
- **Drop "Grant points" and let any superior grant.** This is closer to the user's words, and is still open with them.
  It wasn't taken as the default because:
  - granting was made a function at the user's request (0037);
  - Staff Points is in HRMS, so a superior without the HR module has no screen to grant from;
  - the built-in roles of everyone who leads people (Team Lead, Principal) already hold it.

  If the user wants it, step 4 of the rule goes, and `pointsReader` has to open to "anyone with someone below them".
- **Only the direct manager.** The user chose "anyone above them".
- **Keep whole-school HR's reach for corrections.** It contradicts "Superior + admin". An admin covers the rare fix
  outside every line.
- **Keep the position rule as the default for new staff.** That keeps two rules for one thing. Most new staff are
  entry-level, and a new teacher silently missing from the board is the worse mistake.
- **Carry over with a marker row, or by "column missing → add and fill".** The `ADD COLUMN` commits on its own, so a
  failure between the add and the fill would lose the carry-over. A nullable column is its own marker and survives a
  failed start.
- **A per-branch flag** (as for Staff to plan, 0041). The board is school-wide.

## As built (2026-12-18)
What the build settled that the record first said otherwise (the decision itself is unchanged):
- The rule returns a reason **kind** (`pointsRefusalOf`) and the screens get that, not a per-row `canGrant`; the 403 words
  are `pointsChangeRefusal`, the screen's words `refusalText`. "Not in the line" is split into `noManager` and `notInLine`.
- `pointsCorrector` **stays**, as a pre-gate on the function only; it was first written as going.
- Who ticks "On the Leaderboard" is narrower than "HR for that person": whole-school HR or an admin, never on one's own
  record (`leaderboardTickRefusal`). Only `POST /api/planner/teachers` takes it on create, not three create routes.
