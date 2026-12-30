# 0072. Staff competitions: own tables, one secret vote per voter, a board item of their own, and prizes written through `writeGrant` in one publish that can be taken back

- **Status:** Proposed (the user, 2026-12-30: "i need a function to 'announce' and can grant points for that
  compeititon". On the follow-up questions: a separate card; one prize for the winner by default, more places allowed;
  "staff votes, but only hr/admin grant marks"; "notifce board and notification. no banner on home". Design by the
  architect. The business analyst's rules and the designer's screens are still to land; open points are marked
  *(BA)*). Follows 0018 / 0022 (board items, audience as a rule, seen rows), 0044 / 0047 (one grant write, one confirm
  counts once), 0002 (a function, never a title). Leaves 0071 untouched.
  **Amended by 0075** (proposed 2026-12-30): its category is the fixed kind `COMPETITIONS` in code, shown only while
  `notice_board_competitions` is on, not a `builtIn 'COMPETITIONS'` row.
- **Recorded:** 2026-12-30

## Context
The school runs in-house competitions, e.g. "Best costume". HR announces one, staff vote, HR confirms the winners, and
the winners get points. The pieces already exist:
- the board shows items from their own tables (school events, 0022), with one seen table;
- the audience is a rule, worked out live (0018);
- bells come from one function per event (`notifications.logic.ts`);
- every grant goes through `writeGrant` (0044), under the receiver's ledger lock, idempotent by `requestId` (0047);
- the moments (strengths, 0052) read a grant's stored core values.

## Decision

### Data: four new tables
- **`Competition`:**
  - `id`, `title` (191), `description` (TEXT, nullable);
  - the audience columns as `StaffNotice` has them (`audienceEveryone`, `audienceBranchIds`, `audienceDepartmentIds`),
    read through `audienceOf` / `inAudience`;
  - `coreValueIds` (JSON, nullable; values by id, 0044);
  - `opensAt`, `closesAt` (datetime, the voting window);
  - `status` ENUM `DRAFT`, `ANNOUNCED`, `PUBLISHED`. Voting open / closed is worked out from the clock on read and never
    stored, as an event's "past" is (0022). A take-back sets `ANNOUNCED` again;
  - `version` (int, 409 on a stale save);
  - `announcedAt`, `publishedAt`, and `createdBy…` / `updatedBy…` names, as notices keep them.
- **`CompetitionPrize`:** `id`, `competitionId`, `place` (1…), `points` (> 0). Unique (`competitionId`, `place`). A new
  competition gets one place. The school's default number of places (a setting, or per competition only) is *(BA)*.
- **`CompetitionVote`:** `id`, `competitionId`, `voterTeacherId`, `nomineeTeacherId`, `createdAt`, `updatedAt`.
  - **Unique (`competitionId`, `voterTeacherId`): one row per voter.** Changing a vote while voting is open updates the
    row *(BA: whether it can be changed)*.
  - Index (`competitionId`, `nomineeTeacherId`) for the tally.
- **`CompetitionAward`:**
  - `id` (a UUID; also the ledger row's id and `writeGrant`'s `requestId`), `competitionId`, `place`, `teacherId`, `points`;
  - `status` ENUM `ACTIVE` / `TAKEN_BACK`, `publishedAt`, `publishedByName`, `takenBackAt`, `takenBackByName`,
    `takenBackReason` (500).
  - Rows are never deleted, so a take-back and a later publish both stay in the history.
  - A place may have more than one award: HR picks the winners, ties included *(BA)*.
- **`StaffNoticeSeen.itemKind`** gains `COMPETITION`, added through the existing enum-widening list in `server.ts`, as
  `EVENT` was.
- Migrations: `CREATE TABLE IF NOT EXISTS` in `server.ts`, re-dump `schema.sql` and `tests/integration/schema.sql`, add one
  `dbTableNotes.ts` line per table, and run `npm run arch:gen`.

### A secret ballot
- **No reply ever says who voted for whom.**
  - A voter reads only their own vote.
  - Managers read only the tally: `[{ teacherId, name, votes }]`, plus how many voted.
  - Staff never see counts. They see the results: the winners and their places.
- The voter's id is stored because it enforces one vote each and lets a voter see their own vote. It is never sent, never
  in a bell and never in a log line.
- A vote is a staff-only write. In View Staff App (0067) it is refused as a write, and a view-as read of "my vote" answers
  as the person.

### The voting window and its race safety
- **Who can vote:** a current staff member (`staffMemberFor`, not left) in the competition's audience, while
  `opensAt ≤ now < closesAt` on the server's clock and the status is `ANNOUNCED`. Who can be voted for: a current staff
  member in the audience; voting for yourself is *(BA)*.
- **The vote is one transaction:**
  1. lock the `Competition` row `FOR SHARE`;
  2. check the status and window in that transaction;
  3. insert, or with `ON DUPLICATE KEY UPDATE` change the vote.
- HR's changes to the window (close early, extend) and publishing take the row `FOR UPDATE`. A vote and a close at the
  same moment are therefore in order, so no vote lands after the close or after a publish.
- Two votes from one voter at once meet the unique key. The second one updates the vote, or is refused with 409 if
  changing is off. Run it in `retryOnDeadlock(lockedTransaction(…))` (0021, 0050).
- **Refusals:** 409 `VOTING_CLOSED` / `VOTING_NOT_OPEN`, 403 `NOT_IN_AUDIENCE`, 400 for a nominee outside the audience.

### Publish and take-back: one transaction each
- **Publish:** `POST /api/competitions/:id/publish` with `{ version, winners: [{ place, teacherId }] }`.
  1. Lock the `Competition` row `FOR UPDATE`. It must be `ANNOUNCED`, voting must be closed and `version` must match,
     else 409. Every winner must be a current staff member in the audience, and every place must exist.
  2. For each winner, **sorted by `teacherId`**, so two publishes never lock ledgers in opposite orders: make the
     `CompetitionAward` id, then call `writeGrant(tx, { teacherId, amount: place.points, ruleId: null, label,
     note: null, requestId: awardId }, by, now, { competition: { coreValueIds } })`.
     - The label is e.g. "1st place · Best costume".
     - Then insert the award row.
  3. Set `PUBLISHED`, bump `version`, and delete the competition's `StaffNoticeSeen` rows, so the results come back
     unread (the "telling change" of 0022).
  4. After the commit, send the bells.
  - **Idempotent:** a second Publish finds `PUBLISHED` and gets 409. A retry after a deadlock repeats the same award ids
    through `writeGrant`'s `requestId` (0047), so nothing is written twice.
  - **The whole publish succeeds or fails together:** one winner refused (e.g. they have left) means nothing is written.
- **`writeGrant` gains one option for a no-rule award:** `{ competition: { coreValueIds } }`.
  - The core values are linked through `linkedCoreValues(readCoreValues(tx), coreValueIds)` and stored on the ledger row
    as `valuesOrNone`, as a rule's are.
  - So **the moments, My strengths and the Leaderboard's "known for" pick them up with no change**, and they are looked up
    by id with today's icon and name (0056, 0070).
  - `ruleId` stays null, so **prizes never count toward an earning rule's limit (0071)** and there is no rule check.
- **Take back:** `POST /api/competitions/:id/take-back` with `{ version, reason }`. The reason is required, up to 500.
  1. Lock the `Competition` row.
  2. For each `ACTIVE` award, sorted by `teacherId`: lock the ledger and remove the grant row through the **same removal
     as the points corrections**, which writes the append-only change log with the reason. Today that removal is inside
     `changeAdjustment` in `controllers/points.controller.ts`. Move the shared part into a service (e.g.
     `services/pointsCorrect.service.ts` `removeGrantRow(tx, id, reason, by)`), so there is one copy.
  3. Mark the awards `TAKEN_BACK`, set the status to `ANNOUNCED` (closed), and bump `version`.
  - **If removing a prize would take any winner's balance below 0** (they already spent it), refuse the whole take-back:
    409 `PRIZE_SPENT`, with the names. *(BA / user: refuse, or allow a negative balance.)*
  - A take-back's bell is *(BA)*.

### The board and the bells
- **The board shows a competition as its own item** (`type: 'COMPETITION'`), from its own table, like events.
  - A new `boardCompetitionsFor(me, now)` sits beside `boardEventsFor` in `noticeItemsFor`, filtered by `inAudience`.
  - While voting it shows a Vote action and "You voted". After publishing it shows the results.
  - Seen rows use `itemKind 'COMPETITION'`. No `StaffNotice` row is made, so editing the competition edits what the
    board shows.
  - Its category is a built-in "Competitions", found by marker (`builtIn 'COMPETITIONS'`, 0020), or the existing
    General *(designer / BA)*.
  - How long results stay on the board, and the past list, are *(BA)*.
  - No Home banner.
- **Bells** (`notifications.logic.ts`, one function per event, mutable like every event):
  - `COMPETITION_ANNOUNCED` goes to the audience's accounts when it is announced.
  - `COMPETITION_WON` goes to each winner after publish ("You won 1st place in Best costume: 50 points").
  - A "voting closes soon" reminder is not in version 1.
  - Bells are sent only after the commit, and never name voters or counts.

### Routes and access
- **Managing** (create, edit, announce, close or extend, tally, publish, take back): **a new HR function
  `HR_COMPETITIONS_MANAGE` ("Run staff competitions")**, through `requireView`. Admins pass, as always.
  - Not `pointsGranter()`: that gate is per person and limited to the reporting line, while a competition is school-wide
    and its winners can be anyone.
  - Add it to the HR Manager and HR Director built-in roles *(user: or reuse whole-school HR `wholeSchoolHr()`)*.
  - The tally read is a manager read and needs no access log (not one of the sensitive areas).
- **Staff:**
  - `GET /api/competitions/:id`: `authMiddleware`, the person in the audience, else 404.
  - `PUT /api/competitions/:id/my-vote`: `authMiddleware`, a staff record, in the audience.
  - Both are worked out from `req.user`, never from a teacher id in the address.
- **Pages:** HR in HRMS (`/hr/competitions`, a queue and workflow); staff from the board item. No Settings page, unless
  the BA puts the default number of places there (`/settings/…`, `settingsNav.ts`).

## Consequences
- A prize is an ordinary grant: it shows in the person's point history, balance, moments and Leaderboard with no new
  code there.
- `writeGrant` grows one option. Its exact-keys and shape tests must hold: no new top-level reply key.
- Moving the removal out of the controller touches the points-corrections tests (`hr.pointsCorrections`,
  `security.pointsCorrect`). Behaviour must not change.
- Votes are stored with the voter, so the database itself is not anonymous. Anyone with database access (phpMyAdmin)
  can read them. That is accepted for a staff costume contest. Never add an endpoint that sends them.
- A publish locks several ledgers at once, in `teacherId` order. Any later code that locks several ledgers must use
  the same order.

## Alternatives rejected
- **A `StaffNotice` row made by the competition:** two copies to keep in step. The board already reads events from their
  own table.
- **Granting each winner with the normal Grant points pop-up:** not one transaction, no link to the competition, and
  nothing to take back together.
- **A fake earning rule per competition:** it would count toward 0071's limits, clutter How to earn, and leave rules
  behind.
- **Anonymous votes (a hash instead of the voter's id):** it would stop a voter seeing or changing their own vote, and
  protect little in a small school.
