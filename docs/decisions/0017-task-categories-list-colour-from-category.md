# 0017. Task categories are a school-wide list; a task's colour is its category's, worked out on the server

- **Status:** Accepted, superseded in part by 0083 (2026-12-31: tasks on the staff Timetable are flat with a category bar; only the sentence on stripes in Consequences). Accepted 2026-11-30 (FB-16, `requirements/task-categories.md`; the user approved the plan: built with the single
  task editor, released together, before BR-PLAN-34 to 44; the legacy columns dropped in the next release)
- **Recorded:** 2026-11-30

## Context
`PlannerTask.category` is a MySQL enum of five fixed codes, and `PlannerTask.color` is stored on each task. The two editors
disagree: the Planner's task pop-up overwrites the colour with a fixed map (`TASK_COLORS_GLOBAL`) on every save, while
Settings → Tasks lets a colour be picked separately. Two behaviours hang on the code `BREAK`: the pop-up's and the server's
starting value of "counts as working time". The user wants the categories kept in Settings and every task block to take its
category's colour (BR-TCAT-1 to 18), with deleting a used category moving its tasks to another one in the same step.

## Decision
- **One table, `PlannerTaskCategory`:** `id` (UUID), `name`, `color`, `newTasksUseWorkTime`, `sortOrder`, timestamps. School-wide,
  no branch. `PlannerTask.categoryId` (indexed) points at it. **Seeded rows get UUIDs too**: no code can match a fixed id, so
  nothing can come to depend on "Break" (BR-TCAT-11).
- **No database foreign key.** The reference is checked in code, the house practice (`server.ts` creates no foreign keys; e.g.
  `CareerMission.category`): the list endpoints in `controllers/task-categories.controller.ts` (rules in pure
  `services/planner/taskCategories.logic.ts`), and task create / update in `planner.controller.ts`. Both columns declare
  `utf8mb4_unicode_ci` explicitly, so the join can't fail on a database whose default collation differs.
- **A task has no colour of its own.** The server works out a task's colour from its category and sends it as `color` on every
  payload that carries a task: `GET /planner/tasks` (`selectTasks` in `services/planner/taskCategories.service.ts`), each block's
  `task` on `GET /planner/blocks` (`queryBlocks` in `planner.controller.ts`), and the staff timetable lookups in
  `staffTimetable.service.ts` (Mine, By class, My team, Next up). The browser never maps a category to a colour. A missing
  category falls back to one neutral grey (`FALLBACK_TASK_COLOR`, defensive only). When a task is deleted, the colour copied into past snapshots (BR-PLAN-34,
  `stampDeletedTask`) is its category's colour at that moment.
- **A category is never behaviour.** The plan context (`planContext` → `PlanTask`) doesn't carry the category. The category's
  only effects are the colour and, **on create only**, the starting value of `usesWorkTime` when the request leaves it out.
  Changing a task's category, or a category's setting, never changes an existing task's `usesWorkTime`.
- **Every change to the list locks the whole list** (`SELECT … FOR UPDATE` on the few category rows) in one transaction, so
  "at least one category", "unique name" (one `nameKey`, as decision 0013), "reorder names every category" and delete hold under
  two planners at once. Creating or re-categorising a task locks its category row `FOR SHARE`, so a task can't land in a
  category that's being deleted.
- **Deleting a used category = move then delete, in one transaction.** `DELETE /api/planner/task-categories/:id?moveTo=<id>`.
  Without `moveTo`, a used category is refused (409, naming the tasks) and nothing changes. The move changes only `categoryId`.
- **The move, at start-up (decision 0009):** when `PlannerTaskCategory` is empty (the app never lets it become empty again), one
  transaction inserts today's five (names, order, colours, Break off) and sets each task's `categoryId` from its old code. Every
  start then gives any task with no or an unknown category the first category, and logs it. `PlannerTask.category` and `color`
  become nullable and unused in that release, and are **dropped in a later release**, so the previous release can still start
  and read its tasks. Before release, the tasks whose colour will change are listed from the test and production data (read-only).
- **Rolling back to the previous release is not free.** `categoryId` is NOT NULL with no default, and the old code doesn't set it,
  so creating a task there fails (500). **Before starting the previous release:**
  `ALTER TABLE PlannerTask MODIFY categoryId VARCHAR(36) NULL`. That is a hand change to a deployed database, which ARCHITECTURE
  §9 otherwise forbids, so it's for an emergency rollback only, and it must be recorded. Tasks created on the new release have no
  old code or colour: the old screens show them with no category and a fallback colour (grey, or the teacher's) until edited. Rolling forward again repairs them (the start-up step gives a category to any task without one).
- **One task editor.** The task pop-up in the Planner (Details → Tasks…) is the only place a task is set up; Settings keeps only
  the category list (Settings → Task categories, Tools module through access roles, decision 0002).

## Consequences
- Recolouring a category recolours every timetable at once (working copy, drafts, published, past), because timetables read a
  task's colour live. Only deleted tasks keep a copied colour.
- Every reader of a task's colour gets it from the server, so the frontend's colour readers (blocks, chips, lanes, icons, the
  staff app) don't change; only the writers (`color` in the task pop-up and Settings) go.
- A recolour or delete-with-move must invalidate `['planner-task-categories']`, `['planner-tasks']` and `['planner-blocks']`.
- The task's school-wide defaults no longer have a Settings screen. When tasks per branch lands (FB-14 F2, decision 0013), the
  pop-up's When tab changes the branch's own values, and "Use for every branch" saves them as the default (BR-LIST-41).
- Task blocks are striped with their icon in every view where lessons also show, the staff app's day grid and Next up included
  (BR-TCAT-18), from one shared fill helper, so a category may share a subject's colour.
- The Drizzle schema leaves out the two legacy columns for one release while the database still has them.

## Alternatives rejected
- **Keep the codes as ids** (`'BREAK'`). Simpler backfill and readable fixtures, but it invites `if (categoryId === 'BREAK')`,
  which BR-TCAT-11 forbids.
- **Keep a colour on each task and copy the category's on change.** Two sources of one fact: bulk updates on every recolour, and
  any path that forgets drifts (it already has: the two editors disagree today).
- **A database foreign key.** It would give the locking for free, but it's a new practice here, the dev and test databases already
  carry Prisma-era foreign keys that `server.ts` doesn't create (environments behave differently, see `KNOWN-DEBT.md`), and a
  collation mismatch on production would fail the step.
- **Refuse deleting a used category** (requirement Q2 a). The user chose move-then-delete in one step.
- **The list as a JSON setting** (`SystemSetting`). No task counts, no row locks, and renames and deletes would rewrite JSON.
- **Map category to colour in the browser.** A second copy; the staff app (server-shaped) and the Planner could disagree.
