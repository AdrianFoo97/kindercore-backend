# 0015. Moving to school-wide lists: tasks and choices move by themselves; subjects and classes merge only after a person confirms a preview, in one checked transaction

- **Status:** Accepted 2026-11-30 (FB-14, BR-LIST-28 to 35; the user approved the plan). Extends 0009.
- **Recorded:** 2026-11-30

## Context
Decision 0009: migrations run at start-up, by themselves, safe to run again. The subject / class merge can't: the user chose a
preview where the planner confirms or splits each same-named group and picks school-wide values (BR-LIST-28 to 31). Between
installing and running it, planning is view-only (BR-LIST-35). The move rewrites ids in every saved timetable, the past ones
included, and nothing staff see may change (BR-LIST-6). It must happen fully or not at all, and be rehearsed on the test site.

## Decision
- **Split the move by whether it needs a person.**
  - *Tasks → assigned to every branch* (no own values), and *teachers' choices → per branch* (decision 0014; carried over
    exactly, BR-LIST-32) need no decisions. Each is a start-up data step under 0009, shipped **early, in its own release**
    (tasks first, then choices), with **no view-only window** (user, 2026-11-30).
  - Only the **subject / class merge** waits for the planner. The view-only window below applies to it alone.
- **One row tracks it:** `SchoolListMove` (a single row) — `tasksMovedAt`, `choicesMovedAt`, `listsStatus`
  (`pending | done`), `decisions` (JSON), `listsMovedAt`, who ran it (user id + name), and a `summary`. It's a table, not a
  `SystemSetting`, so the generic settings route can't flip it. Start-up sets `listsStatus` once: `pending` if any `Subject` or
  `Classroom` row exists, else `done` (a fresh install never sees the gate). Each one-time step runs only while its marker is
  empty, so a restart never redoes it. Re-running would undo legitimate changes, such as a task unassigned from every branch.
- **The gate is one middleware**, `requireListsMoved` (`middlewares/schoolListsGate.middleware.ts`). It goes on every planner
  write route (blocks, Auto-plan, timetables save / load / publish / unpublish / delete, tasks, subjects, classes,
  placeholders, teachers' choices) and answers 409 "Run the move to school-wide lists first." GETs, the hourly publisher, the
  staff app and the rest of the staff record carry on. Branch **removal** is refused while pending; adding a branch and
  changing hours aren't. The browser reads the status (`['school-lists-move']`) and shows view-only; it never decides.
- **The preview is worked out on the server from live data**, by pure `services/planner/listMove.logic.ts`:
  - `proposeMerges`: active items grouped by `nameKey`, with every difference between them.
  - `planMove(decisions)`: the re-point map, school-wide values, assignments and own values.
  - **Two same-named items at the same branch** (possible today) are never merged: the preview requires the planner to split
    them, by renaming, and the move makes no other change for them (user, 2026-11-30).
  - **Names differing only in capitals or spacing** form one group, and the planner picks the spelling in the preview.
    *Working default, not asked of the user; they can still change it.*

  Decisions are saved as they're made (`PUT …/move/decisions/:groupKey`), so leaving part-way loses nothing. For each pick of a
  school-wide-only value, the preview shows how many blocks it would break, using decision 0011's impact count on a
  hypothetical context.
- **The run is one database transaction** (`POST …/move/run`). It locks the `SchoolListMove` row (`FOR UPDATE`) and re-checks
  `pending`, that every group is decided, that no two names clash, and that the groups still match the decisions. Then it:
  1. keeps the first branch's item of each merged group (by branch-list order, so that branch's timetables keep their ids) and
     re-points the others everywhere: `ScheduleBlock`, every `SavedTimetable.blocks` (past included), `Subject.classLessons` keys,
     and `StaffBranchChoiceItem`;
  2. writes the school-wide values (the first branch's, or the planner's pick). Each other branch whose class days / hours or
     lessons a week differ gets them as its **own**. Capacity goes to `ClassroomBranch`;
  3. renames split items;
  4. writes the assignments from each item's legacy `branchId`. Switched-off classes aren't merged or assigned (BR-LIST-34);
  5. **verifies BR-LIST-6 inside the transaction:** every saved timetable and working copy, rendered the way staff see it
     (day, time, length, subject name and colour, class name, teachers, task), is equal before and after. The only allowed
     differences are the planner's own picks: split names, picked colours, picked spelling. Any other difference rolls
     everything back and names the first one;
  6. sets `listsStatus = done` with who and when.
- **`?dryRun=1` runs the same transaction and always rolls back**, returning the summary. The release runbook: rehearse on the
  test site; on production, take a Hostinger database backup **right before** the dry run, dry-run, then run. The backup step
  is written into the release runbook. *Working default, not asked of the user; they can still change it.*
- After `done`, `ensureBranchIds` stops touching `Subject` / `Classroom`. Their legacy columns are dropped by a later release
  whose drop step first checks `done`. The move code stays until every environment has run it.

## Consequences
- There's a window, from install until someone runs the move, where nobody can plan. The Planner and Settings → Timetable
  must say why and link to the preview.
- No start-up step can be "the merge". A database restored from before the move simply shows `pending` again.
- The verification makes the move refuse rather than silently change a timetable. A bug shows up as a refusal on the dry run,
  not as wrong timetables for staff.
- The transaction rewrites every snapshot. At this school's size that's hundreds of rows, well within one transaction. The
  hourly publisher waits on the row locks.

## Alternatives rejected
- **Merge automatically at start-up** (same name = same item). The user chose a preview (question 4 (b)).
- **Old and new models side by side until the move** (question 10 (b)). Two rule sets, and changes made meanwhile would need
  merging too.
- **A move status in `SystemSetting`.** The generic `PATCH /api/settings/:key` could set it to `done` and skip the merge.
- **Trust the transaction alone, with no verification.** Rollback guards against a crash, not against a wrong re-point map.
  The staff-view comparison is the check that matches BR-LIST-6.
