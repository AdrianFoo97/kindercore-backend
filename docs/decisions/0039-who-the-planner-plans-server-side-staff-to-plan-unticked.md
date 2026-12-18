# 0039. Who the Planner plans is worked out once on the server; Staff to plan stores only the unticked positions; a saved timetable holding someone not planned opens with their blocks marked, and publish / schedule refuse it

- **Status:** Accepted. The user decided how a saved timetable opens on 2026-12-17. The rest follows the agreed requirement
  (`requirements/operations-planner.md` BR-PLAN-60 to 68, BR-PLAN-71's chip note, and the publish / schedule part of
  BR-PLAN-63). **Built 2026-12-17** (FB-106 first slice; backend `009a61c`, frontend `941f5c3`). **Partly amends 0011** (its load / whole-week replace clause).
  Follows 0004, 0010 and 0034. **Superseded in part by 0041** (user, 2026-12-18; built 2026-12-18). Staff to plan becomes a
  per-person choice in the Planner, stored as `Teacher.excludeFromPlanner`. The position setting goes, and so do the
  shapes of its endpoints, the `position` reason and its refusal text. "Never sends a position" gains one exception: the
  Staff to plan list sends position names. The rest of this record stands.
- **Recorded:** 2026-12-17

## Context
The Planner offers every active staff record. `planContext()` (`services/planner/planner.service.ts`) reads every
`Teacher` with `isActive`, so it includes:
- staff whose Last Working Day has passed;
- staff who are never on a timetable (a cook, the office).

Auto-plan puts lessons and "for each teacher" tasks on them. The user asked that leavers not show, and that the school can
choose which positions are planned (BR-PLAN-60 to 72).

Three things shape the design:
- **Planners mustn't read positions or HR dates.** BR-PLAN-53 and AC-PLAN-90 say so, and the Planner's staff list
  (`GET /api/planner/teachers`, `PLANNING_FIELDS`, ADR 0034) carries neither.
- **Positions are HR- and pay-owned.** They're written behind `hrWithPay()`.
- **The marking isn't built yet.** BR-PLAN-63's full answer, "their blocks break a rule", needs 0011's server-side marking
  and publish check (BR-PLAN-37 to 42), and those aren't built. The first slice has to stand without them.

The open question was a saved timetable (published or scheduled) that still holds someone not planned. AC-PLAN-75 as first
written refused to load it. The user decided it **opens**, with those blocks kept and marked.

## Decision
- **One rule, "planner staff", on the server**:
  - **Pure part:** `services/planner/plannerStaff.logic.ts` holds `notPlannedReason`, `notPlannedPeople`, `notPlannedMessage`,
    `parseStaffToPlan` and `upcomingLastDay`.
  - **Database part:** `plannerStaff.service.ts` (`plannerStaff()`) reads the Teacher rows, the Position ids and the
    setting once.
  - **Who isn't planner staff, and why.** The reason is one of:
    - `removed`: not `isActive`. This comes first.
    - `left`: `hasLeft(resignedAt, now)` from `services/staffAccess.service.ts`. It's the same test as signing in, so
      they're still planned on their Last Working Day, and out from the next Malaysian day.
    - `position`: their position is unticked, or they have no position (or one that no longer exists) while No position is
      unticked.
  - Placeholder teachers are always planner staff.
  - **`planContext()` builds `ctx.teachers` from it.** Every write path, the checks and Auto-plan then drop those people at
    once, with no change of their own:
    - create, edit, duplicate, swap and undo / redo (`applyBlockChanges`);
    - placeholder hand-over;
    - Auto-plan, for lessons and for "for each teacher" tasks.
  - **The refusal names the reason.** `eligibilityProblems` (`rules.logic.ts`) reads it from `ctx.notPlanned`:
    - "⟨name⟩ has left."
    - "⟨name⟩’s position isn’t planned (Settings → Operations → Staff to plan)."
    - "That teacher isn’t available any more."
- **Staff to plan is one SystemSetting, `planner_staff_to_plan`, that stores only what's unticked.** Its value is
  `{ unplannedPositionIds, noPositionPlanned, changedByName, changedAt }`.
  - **Missing or unreadable means everything is ticked** (with a `console.warn`). So the release needs no migration, a
    position added later starts ticked, and a bad value never makes anyone disappear (BR-PLAN-67).
  - **Saving.** An unknown id is refused with a 400, never dropped silently. A deleted position's id is pruned on the next
    save.
  - **Its own endpoints:** `GET` / `PUT /api/planner/staff-to-plan`, behind `requireView('OPERATION_TIMETABLE_PLAN')`.
    - It stays out of `SETTING_KEY_ACCESS`, so `PATCH /api/settings/:key` stays admin-only for it, and `GET /api/settings`
      leaves it out (`settings.controller.ts`), so it reaches only planners.
    - The page's staff numbers are counts of current staff per position, worked out on the server (`staffToPlanView`). It sends no staff rows and no pay columns, and never reuses
      `GET /api/salary/positions`.
- **What the browser gets** is `GET /api/planner/staff` (planner-only):
  - `plannedIds`, real staff only;
  - `lastDays`: only for planned staff whose Last Working Day is today or later, as a Malaysian `YYYY-MM-DD`
    (BR-PLAN-71, Q24 (a));
  - `notPlanned`: id and reason, only for people on a block in a branch's working copy.

  **It never sends a position, or anyone else's last day.** `GET /api/planner/teachers` and `PLANNING_FIELDS` are
  unchanged. **Fail-closed:** the editor shows only `plannedIds`. If the call fails it shows an error with Retry, never
  everyone.
- **Opening (load) a saved timetable keeps the blocks of people who aren't planned** (user, 2026-12-17).
  - Load alone passes `{ keepNotPlanned: true }` to `replaceBranchWeek`.
  - The answer carries `notPlanned: { count, people: [{ id, name, reason, count }] } | null`, beside `leftOut`. The editor
    marks those blocks and names the people in a toast.
  - Deleted-task blocks are still left out, as 0011 says.
- **Publish now and schedule refuse a snapshot that holds anyone not planned.** The answer is a **structured 409**:
  `{ message, code: 'NOT_PLANNED', count, people: [{ id, name, reason, count }] }`.
  - It's checked after `deletedTasksIn`.
  - Names come from the current Teacher row, never the snapshot.
  - `code` lets the browser tell it from a clash or deleted-task 409.
  - Whole-week replace (`PUT /blocks/replace`) and `POST /blocks/copy-week` refuse with the same body, through a
    `NotPlannedError` beside `WeekClashError`.
  - Unpublish and cancel-schedule are unaffected.
- **How it fits 0011 later.** This check stands in for 0011's `publishBlockers` until BR-PLAN-37 to 42 are built. A
  not-planned block already fails `blockProblems` (through `eligibilityProblems`), so when `weekProblems` is built it counts
  these blocks too. The `NOT_PLANNED` refusal should then become part of that one answer, keeping its people list, not
  stay as a second check.

### What this amends in 0011
0011 says "Load and whole-week replace still refuse only double-booking and deleted tasks; any other rule a loaded week
breaks is flagged, not refused". It now reads:
- **Whole-week replace** also refuses blocks on someone not planned.
- **Load** still doesn't refuse them. It keeps them, and the editor marks them from the server's `notPlanned` before 0011's
  server-side marking exists.

## Consequences
- One place decides who is planned, so a new path that goes through `planContext()` is covered by itself. A path that
  doesn't (a new whole-week write) must call `notPlannedPeople`.
- **Cost.** Every planner write reads all Teacher rows, the Position ids and one setting: three small queries.
- **A planner learns a resignation as soon as HR enters the date** (the trade-off Q24 named), so HR controls the timing.
  After the day passes, only "has left" remains, with no date.
- **Opened blocks stay.** An opened timetable puts the not-planned blocks into the working copy, and auto-save keeps them in
  the draft. They stay marked, and Publish stays refused, until someone reassigns or deletes them. Moving one is refused,
  because it puts the person at a new time. An undo that would put a leaver back is refused too.
- **Not covered until the rest of BR-PLAN-63, 69, 70 and 72 land** (`KNOWN-DEBT.md`):
  - A timetable already scheduled still goes live on its date after someone on it has left.
  - A live timetable shows no red warning.
  - Nobody is warned before unticking, or when HR saves a last day.
- **Two people saving Staff to plan:** the last save wins. `changedByName` shows who.
- **This depends on a migration.** A database with the legacy `ScheduleBlock_teacherId_fkey` rejects every placeholder block
  (the production Auto-plan 500). The start-up drop (`ARCHITECTURE.md` §9) has to ship before or with this.

## Alternatives rejected
- **A `Position.planned` column.** Positions are written behind `hrWithPay()`, and planners mustn't read them. "No position"
  would still need a setting.
- **Store the ticked ids.** A position added later would start unticked, and release would need a migration to tick
  everything.
- **Refuse to load a timetable holding someone not planned** (AC-PLAN-75 as first written). The planner couldn't open the
  live timetable to fix it in the editor. The user chose to open it and mark the blocks.
- **Drop their blocks on load.** That changes a timetable silently, which the house rule forbids (BR-PLAN-63).
- **Work out who is planned in the browser from positions and dates.** It would send planners what BR-PLAN-53 forbids, and
  it would be a second copy of the rule (0004, 0010).
- **Send the reason and last day on `GET /api/planner/teachers`.** That list also feeds Edit Teacher, the org chart and
  access, so a planner-only exception there would spread.
- **An unstructured 409 message.** The browser couldn't tell it from other refusals, or show who and how many without
  parsing words.
