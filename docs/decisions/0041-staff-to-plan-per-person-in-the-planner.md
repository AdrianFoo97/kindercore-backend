# 0041. Staff to plan is chosen per person, in the Planner: a `Teacher.excludeFromPlanner` flag; the position setting is moved onto people once at start-up and deleted

- **Status:** Accepted. The user decided on 2026-12-18:
  - "staff to plan should be in the planner, not in the settings";
  - "they choose the staff to plan, not the position";
  - one tick per person, at every branch (Q28). *Amended 2026-12-22 (FB-127): the pop-up lists only the branch being
    planned; the tick is still one per person (see `GET /api/planner/staff-to-plan`).*
  - show each person's position (Q31);
  - no "who changed it" stamp.

  The storage, API and migration below are the architect's design. **Built 2026-12-18** (commit hashes to follow). It
  differs from the design in two places, noted where they come up: the save is one statement, and the start-up move
  reads the old row under a lock. Leavers aren't listed in the pop-up; Q32 is open with the user. The requirement is
  `requirements/operations-planner.md` BR-PLAN-60 to 75 and UC-PLAN-13. The screen is in the frontend's
  `docs/UI-CONVENTIONS.md` §5, "Planner resource tray → Staff to plan".

  **Supersedes 0039 in part:**
  - the position setting;
  - the shapes of `GET` / `PUT /api/planner/staff-to-plan`;
  - the `position` reason and its refusal text;
  - "never sends a position", for this one list only.

  The rest of 0039 stands. Follows 0004, 0009, 0010 and 0034.
- **Recorded:** 2026-12-18. Revised the same day, before any build, for the user's answers and the designer's spec.

## Context
0039 decided who is planned by **position**. One SystemSetting, `planner_staff_to_plan`, held the unticked positions and
whether "No position" was planned, and Settings → Operations → Staff to plan edited it. That shipped to test and
production with FB-106's first slice (`009a61c`).

The user couldn't find it. They want the choice made in the Planner, for each person: a school has one cook among many
"Staff", or one Principal who teaches.

Everything that asks "is this person planned" must keep working:
- the editor's teacher row and Details → Teachers;
- block save refusals and Auto-plan (`planContext()`);
- the red markers;
- the `NOT_PLANNED` publish, schedule and whole-week refusals.

Leavers and removed records still drop out as before (`isCurrentStaff` / `hasLeft`).

## Decision

### Storage
- **A column on the staff record.** It is `Teacher.excludeFromPlanner TINYINT(1) NOT NULL DEFAULT 0`, named like
  `excludeFromProfitShare` and `excludeFromStaffCost`. Because of the default, a new staff record starts Planned.
- **One choice per person, for every branch.** There is no per-branch choice.
- **It belongs to the planners, with one write path.**
  - Only `PUT /api/planner/staff-to-plan` writes it.
  - It is **not** added to `createTeacherSchema` or the staff-record update schema (`planner.controller.ts`), or to
    `PLANNER_EDIT_FIELDS`. HR's Edit Teacher can't set it, and a stray key in a staff save is stripped.
  - The write sets only this column. It doesn't bump `Teacher.updatedAt`.
- **No "who changed it" stamp** (user, 2026-12-18). A person's choice is kept like their lunch or subjects edited from
  Details.
- **Not on the planning row.** `PLANNING_FIELDS` and `GET /api/planner/teachers` don't change. Full rows (admins,
  Finance / Analysis, HR for their team, your own record) carry the flag because they send the whole Teacher row. It isn't
  sensitive.

### The rule stays one copy
`notPlannedReason` (`services/planner/plannerStaff.logic.ts`) checks the reasons in this order:
1. `removed` (not `isActive`);
2. `left` (`isCurrentStaff` false);
3. `excluded` (`excludeFromPlanner` set).

The `position` reason, `positionKey`, `StaffToPlan`, `ALL_PLANNED`, `parseStaffToPlan` and `lastChangedOf` go.
`plannerStaff()` reads only the Teacher rows, with the flag added to `PLANNER_COLUMNS`.

### The refusal names the person, never a position
- **Full:** "⟨name⟩ isn’t planned (Details → Staff to plan)."
- **Short, inside a block:** "⟨name⟩ isn’t planned."
- **The fallback sentence:** "… on ⟨name⟩, who isn’t planned."

The server (`notPlannedMessage` / `notPlannedSentence`) and the browser (`pages/planner/plannerStaff.ts`) say the same
words, and `plannerStaff.parity.test.ts` checks it. The reason code `position` becomes `excluded` on both sides.

### API
**`GET /api/planner/staff` (the editor's, fetched on every Planner load) is unchanged.** It carries no positions and no
`excludedIds`.

**`GET /api/planner/staff-to-plan`** (`authMiddleware, requireView('OPERATION_TIMETABLE_PLAN')`) is the Staff to plan
pop-up's own answer. It is fetched only when the pop-up opens.
- **`people`:** every current staff member (active, not left), at every branch, sorted A to Z by name. Each person has:
  - `id` and `name`;
  - `positionName`: the name of their Position row, or `null` when they have none or it was deleted;
  - `branches`: branch names from `readBranches()`, with unknown ids dropped;
  - `planned`;
  - `lastDay`: their Last Working Day as a Malaysian date while it's today or later (`upcomingLastDay`), else `null`.
- **Amended 2026-12-22 (FB-127, BR-PLAN-107 to 110; user: "we are planning for bukit indah, should only show bukit indah
  staff"; built on dev 2026-12-22, not committed):** the pop-up **lists** only the staff who work at the branch whose editor
  opened it, **filtered by branch id in the browser**. `staffToPlanView` still sends every current staff member and now also
  sends each person's `branchIds`. The screen keeps the people whose `branchIds` include the editor's branch, and counts those with none for the "⟨n⟩ staff have no branch" line. The **tick is still one
  per person for every branch**. The `PUT` and `excludeFromPlanner` are unchanged, and nothing here is per branch on the
  server. Planners already get every colleague's branches on their planning row, so the extra ids show them nothing new.
- **No leavers.** As built, the answer is `{ people }` only. Whether leavers show while a search matches them, and with
  what, is Q32, open with the user. If it's added, a leaver would get `id` and `name` and nothing more, unless the user
  decides otherwise.
- **Never sent:** a removed record, a placeholder, `positionId`, level, grade, pay, phone or date of birth.
- **Position names reach planners only here** (BR-PLAN-64). They're read from `Position.name` alone. The endpoint never
  reuses `GET /api/salary/positions`.

**`PUT /api/planner/staff-to-plan`** (the same middleware chain) saves the choices.
- **The body** is `{ changes: [{ teacherId, planned }] }`: at least 1 and at most 500 changes, no repeated ids, and
  `.strict()` at both levels.
- **It applies final values, never a toggle**, in **one statement** with no transaction (`saveStaffToPlan`):
  `UPDATE Teacher SET excludeFromPlanner = CASE WHEN id IN (off) THEN 1 ELSE 0 END WHERE id IN (kept)`. The design had two
  updates in a transaction. Code review found that two planners could deadlock there, because each locks rows in a
  different order. One statement is atomic and locks in key order.
- **Someone who left or was removed meanwhile is skipped with a reason, and the other changes are kept** (BR-PLAN-75).
- **An id that isn't a Teacher row is a 400** (a placeholder's id, or garbage), and nothing is saved.
- **The answer** is the GET body plus `skipped: [{ id, name, reason: 'left' | 'removed' }]`.

### Two planners at once
Each change is a person's final state, written by that one statement, with no read-modify-write and no explicit lock.
- Changes to different people both stick.
- On the same person, the last write wins.

The browser keeps only this planner's changes over the latest saved copy, as the designer's spec says.

### Moving the old setting
It runs once, at start-up (0009), and the row is deleted afterwards. The step goes in `server.ts` after the Phase 2
`addColumns` loop and the SavedTimetable repair. Each database moves its own saved row.

1. If a `planner_staff_to_plan` row exists, start a transaction and read its `value` again with `SELECT … FOR UPDATE`.
   - If another starting process has already moved it, the row is gone: commit and do nothing.
   - The value is a string on MariaDB and an object on MySQL.

   Inside the same transaction, read every Teacher row's `id` and `positionId`, and the Position ids.
2. Work out who to switch off with the pure `excludedByPositionSetting(stored, staff, knownPositionIds)`, in
   `db/migrationSql.logic.ts` and unit-tested. It is the last copy of the old rule:
   - a known position that was unticked;
   - no position, or a deleted one, while No position was unticked.

   It runs over every row, leavers and removed records included (BR-PLAN-67 (3)). An unreadable value means nobody.
3. Still in that transaction, set `excludeFromPlanner = 1` for those ids, using one `?` per id. Then `DELETE` the setting
   row and commit. The step only ever sets 1.
4. Log a count only. If any step fails, roll back, warn, and start anyway. The next start tries again.

The step uses no `FOR SHARE`, `JSON_TABLE` or CTE, so it is MariaDB-safe. `getSettings` keeps skipping the legacy key until
every install has logged the move.

### The screen
The Settings page, its `settingsNav` entry and its route go. `/settings/staff-to-plan` redirects to
`/tools/operations-planner/edit?open=staff-to-plan`. The query key `['planner-staff-to-plan']` stays, for the pop-up.

## Consequences
- **A position change no longer changes who is planned** (BR-PLAN-65). The position half of BR-PLAN-70 goes, and so does
  AC-PLAN-89.
- **Planners now see colleagues' position names, in this one list.** BR-PLAN-53 and AC-PLAN-90 make it the one exception.
  `SECURITY.md` lists it.
- **Cheaper reads.** `plannerStaff()` goes from three queries to one. The pop-up's GET reads the Teacher rows, the
  Position names and the branches setting. A save is one select and one update. No index is needed.
- **A rollback is safe.** An older backend ignores the column and plans everyone current. An old-shape setting saved while
  rolled back is moved again on the next forward start. That only adds flags.
- **Deploy window.** An older browser words the new reason `excluded` as "isn't available any more" until it reloads.
- **Still from 0039:** one rule behind `planContext()`; publish, schedule, whole-week replace and copy-week refused with
  `NOT_PLANNED`; opening a saved timetable keeps not-planned blocks, marked; leavers out from the day after their Last
  Working Day; placeholders always planned; the editor's answer carries no positions.
- **Proof:**
  - `src/tests/integration/startup.staffToPlan.test.ts` runs the real start-up;
  - `migrationSql.test.ts` covers `excludedByPositionSetting`;
  - `planner.staffToPlan.test.ts` and `planner.plannerStaff.test.ts` cover the API and the rule;
  - `check-migrations.cjs`, before the production push, covers the column add.
- **Still debt** (`KNOWN-DEBT.md`): BR-PLAN-69's warning across every timetable. The pop-up only counts the open
  timetable's blocks.

## Alternatives rejected
- **Keep the setting row, holding person ids.** Every change rewrites one JSON list. Two planners would overwrite each
  other unless the row is locked, which needs an insert-first step against gap-lock deadlocks (0021). A deleted person's
  id would linger, and a damaged row would plan everyone again without a sound.
- **Positions plus per-person exceptions.** That is two rules, and the user said "not the position".
- **Read the old setting at run time as a fallback.** That is a second copy of the rule (0004) that never retires.
- **Keep the old row after the move.** It would be dead data a later reader might trust, and the move needs a marker
  anyway.
- **Let HR set it on the staff record.** The user put the choice with the planners (BR-PLAN-68).
- **Add the list to `GET /api/planner/staff`.** That answer loads with every Planner visit. Positions and leavers would
  travel on every load for a pop-up opened now and then.
- **Refuse a whole save because one person left meanwhile.** BR-PLAN-75 keeps the other changes, so the server skips
  that person and says so.
