# 0013. Subjects, classes and tasks are school-wide lists, assigned to branches; a branch's own values live on the assignment

- **Status:** Accepted 2026-11-30 (FB-14, `requirements/school-lists.md`; the user approved the plan)
- **Recorded:** 2026-11-30

## Context
Today `Subject.branchId` and `Classroom.branchId` put each subject and class at one branch, so a two-branch school has every
name twice and "Copy to branch…" duplicates them. Tasks have no branch. The user agreed (BR-LIST-1 to 37) that each is one
school-wide item, **assigned** to branches, and that some values may differ per branch: a class's days and hours (a default a
branch may override), its capacity (per branch only), a subject's lessons a week per class (default + override), a task's days
and time windows (default + override). Each branch runs its own copy of a class (BR-LIST-10).

## Decision
- **Assignment = a row per (item, branch):** `SubjectBranch`, `ClassroomBranch`, `PlannerTaskBranch`. No row = not assigned =
  can't be planned there. The branch's own values are columns **on that row**, so unassigning (deleting the row) takes them with
  it (BR-LIST-23) and re-assigning starts from the defaults.
  - `ClassroomBranch`: `capacity` (per branch only), `ownHours` flag + `daysOfWeek` / `startMinute` / `endMinute`.
  - `SubjectBranch`: `classLessons` JSON holding **only the overriding entries** (class id → lessons a week; 0 = none there,
    BR-PLAN-43). A missing key follows `Subject.classLessons`, the school-wide value.
  - `PlannerTaskBranch`: `ownTimes` flag + `daysOfWeek` / `timeWindows`.
  - An explicit `own…` flag, not "null = follow the default", because for tasks and classes null already means "any day /
    any time / not set". Clearing an override sets the flag off.
- **School-wide values stay where they are:** `Subject` (name, colour, length, daily limit, `classLessons`), `Classroom`
  (name, default days / hours), `PlannerTask` (everything, its days / windows being the default).
- **One copy of "the value at a branch":** pure `services/planner/schoolLists.logic.ts` (`classAt`, `lessonsAt`, `taskAt`).
  The server builds the plan context with values already resolved per branch, and the list endpoints send each item's
  `branches: [{ branchId, own, effective }]`. The browser shows `effective` and `own`; it never resolves a default itself (the
  same rule as decision 0011: the server works it out).
- **"Is it assigned here?" is a planner rule** inside `blockProblems` (`eligibilityProblems`), replacing today's "is at another
  branch" check. So every write path refuses an unassigned item (decision 0010). Load / whole-week replace follow decision
  0011's split: a **deleted** subject or class is left out and named (as a deleted task); an **unassigned** one is loaded and
  flagged, so a draft opened after an unassign shows its broken blocks (UC-LIST-6, AC-LIST-19). Those flagged blocks are
  refused by drag, undo / redo (`/blocks/apply`), Auto-plan and publish, like any other broken block (user, 2026-11-30).
- **One copy of "where is it planned":** `plannedWhere(ref, scope)` (built first for BR-PLAN-34) counts an item's blocks in
  each branch's working copy (every `ScheduleBlock` row of the branch) and in saved snapshots by status. Unassign uses scope
  "this branch: working copy, scheduled, published" (BR-LIST-22); delete uses "everywhere but past" (BR-LIST-26, BR-PLAN-34).
  *Clarified 2026-12-01 (user, P1 plan):* "working copy" means the branch's rows in the **working week** only (server
  `WORKING_WEEK` = frontend `PLANNER_WEEK`, `2000-01-03`). Rows in any other week can't be opened in the editor, so they don't
  count.
- **Deleting is for good**, after `plannedWhere` says nowhere: one `stampDeletedItem` (generalising 0011's `stampDeletedTask`)
  writes the name (and a subject's / task's colour) into past snapshots first; then the item, its assignment rows, its
  lessons-a-week keys and its place in teachers' choices go, in one transaction. A class is no longer only switched off.
- **Names are unique among active items** (trimmed, case- and space-insensitive): one `nameKey` (today's `key` in
  `branches.logic.ts`, moved) and one check in the list service on create and rename.

## Consequences
- Planning at a branch reads three more small tables. `planContext()` stays one load per request.
- A class id no longer identifies one timetable row: everything that keyed on "class" alone keys on (branch, class) — the
  staff "By class" endpoint and its React Query key, the block list's class capacity.
- Legacy `Subject.branchId` / `Classroom.branchId` / `Classroom.capacity` stay until every environment has run the move
  (decision 0015), then a later release drops them.
- "Copy to branch…" (`copyBranch`, `planBranchCopy`, `POST /planner/branches/copy`) goes.

## Alternatives rejected
- **One generic `BranchAssignment(kind, itemId, branchId, overrides JSON)` table.** Fewer tables, but untyped overrides and
  every query filters on `kind`. Three typed tables are clearer at this size.
- **Overrides in a JSON map on the item** (`Classroom.branchHours = { branchId: … }`). Unassigning would have to edit JSON
  on several rows, and "is it assigned" would be a JSON lookup.
- **Keep per-branch rows and link same-named ones.** The user asked for one item (BR-LIST-1, 2).
- **Resolve defaults in the browser.** A second copy of planner logic; the editor and the server would disagree.
