# 0053. The lunch break: HR owns its length, the planner splits it into 1 to 3 equal parts, and each part is a block of the one lunch task

- **Status:** Accepted (user 2026-12-22: "Approve", relayed by the main session; design by the architect). With it the user
  answered:
  - **the split at release:** "Keep today's split". Each teacher starts with the lunch task's own split when it matches their
    HR length, otherwise one break (as under "Start-up, once");
  - **the rest-break warning:** "Lunch ≥ 30 min; over 5 h". Only lunch parts of 30 minutes or more count as a break, and free
    time on site doesn't. It warns above 5 hours in a row; exactly 5 is fine.

  Marking the lunch task at start-up only when exactly one task looks like a lunch break (otherwise a planner picks it in the
  task editor) is the architect's default, kept. FB-126, `requirements/operations-planner.md` BR-PLAN-100 to 106 and the rest-break
  warning (to be written up by the business-analyst). The user's answers on 2026-12-22:
  - "HR set the duration, planner set how to plan the duration e.g. HR say default break is 1 hour. planner can choose to plan
    1 hour break or 2 30mins break";
  - the split is chosen per teacher (Q38 a);
  - the rest-break rule is a quiet warning;
  - placeholders keep Planner-set hours (Q11 a).

  **Supersedes 0051 in part:** `lunchBreakMinutes` leaves the planners' teaching set-up and goes back to HR. Subjects and classes
  stay as 0051 has them. Extends 0010 (new hard rules on every path) and follows 0011, 0020 (found by a marker, never by name),
  0034 and 0039. Not built.
- **Recorded:** 2026-12-22

## Context
- **Today a teacher's lunch is two unlinked things.**
  - `lunchBreakMinutes` (theirs, or `planner_lunch_minutes`, else 60) is only a budget. `teachableMinutes` takes it off their
    day, and `lunchProblems` refuses a booking that would leave less.
  - Where lunch falls is a school-made task. On dev it is "Lunch Break": `usesWorkTime = 0`, `requiredForAll`, 30 min × 2 a day,
    12–2 PM, at most 2 at once. Auto-plan places it like any per-teacher task, at the task's own length.
- **Nothing ties the two together.** A teacher with 45 minutes still gets 2 × 30.
- **Ownership is changing.** 0051 made the length the planners', and the user now gives it back to HR. The planner keeps the
  choice of how it's laid out.

## Decision

### Who owns what
- **Length:** `Teacher.lunchBreakMinutes` (0 to 240, null = the default) is HR's again.
  - It joins the HR work-terms fields, beside `WORK_HOURS_FIELDS`, in `controllers/staffRecordAccess.ts`.
  - It leaves `PLANNER_EDIT_FIELDS` and `withoutTeachingSetUp`, so HR gets it on the full row.
  - It stays in `PLANNING_FIELDS`, so planners see it read-only.
  - `updateTeacher` refuses it unless `hrFor(view, id)`, with "Only HR can change working days, hours and the lunch break."
  - Payroll rows leave it out (pay doesn't use it).
- **School default:** `planner_lunch_minutes` is HR's. In `constants/settingKeyAccess.ts` it moves from the planning function
  to `HR` + `HR_SEE_ALL_STAFF` (admins as always). Everyone still reads it through `GET /api/settings`. Where HR edits it is
  the designer's call.
- **Split:** new `Teacher.lunchParts` `TINYINT NULL` (null = 1). It is planners' only: it goes into `PLANNER_EDIT_FIELDS` and
  `withoutTeachingSetUp` (0051's rule, so HR neither sees nor sets it).
- **Placeholders:** `PlaceholderTeacher` gets the same `lunchParts`. A placeholder's length stays the planner's (BR-PLAN-99).

### The one rule for parts: `services/planner/lunchParts.logic.ts` (pure)
- `lunchSplitsFor(minutes)`: the part counts n in {1, 2, 3} where `minutes % n === 0` and `minutes / n >= 15`. Zero minutes
  means no lunch and no parts.
- `lunchPlanOf(t)`: `{ parts, partMinutes, fellBack }`. The saved `lunchParts` is used while it's still offered. Otherwise the
  plan is one part with `fellBack: true` (BR-PLAN-103).
  - The saved value is **never rewritten**, so if HR changes the length back, the split comes back.
  - The browser says "Planned as one break: HR changed the lunch break to 45 min."
- A planner's save of `lunchParts` that isn't offered for the current length gets 400 with the reason. That includes HR having
  changed the length while the pop-up was open.
- `PlanTeacher` gains `lunchParts` / `lunchPartMinutes`, filled once in `planContext()` (`planner.service.ts`).
- **Browser mirror:** `pages/planner/lunchParts.ts`, kept in step by a parity test (ADR 0010).

### A part is a block of the one lunch task
- `PlannerTask.isLunch` (`TINYINT NOT NULL DEFAULT 0`), at most one task. It is a marker, never matched by name (as 0020).
  The task keeps what only the school decides: name, category, icon, days, **time windows** and **at most N at once**. Those
  are the "lunch window" and the "at once" limit of BR-PLAN-104.
- **Overridden per teacher:**
  - the length of a block is the teacher's `partMinutes`;
  - the times a day are their `parts`, on each of their working days;
  - it never counts as working time;
  - the task's own `defaultDuration`, `timesPerDay`, `timesPerWeek` and `requiredForAll` are ignored. The task editor shows them
    as "Set per teacher" (the designer's).
- **The split is a placement rule, not a broken-block rule** (user 2026-12-22: lunch blocks that no longer match a teacher's
  split get "Quiet flag only", and Publish still works). Two new checks in `rules.logic.ts`, gathered as `lunchPlacementProblems`:
  - `lunchPartProblems` (a block of the lunch task):
    - one teacher only;
    - its length equals their part;
    - at most `parts` on that day, counting every branch.
    - `taskProblems` keeps the windows and the at-once check for it, and skips its per-day and per-week counts.
  - `lunchFitProblems` (any working-time block): after it, the teacher's still-unplaced parts must each fit a free stretch of
    their working hours **inside the lunch task's windows**, counting every branch (BR-PLAN-105).
- **Where they apply:**
  - **Hard, where a block is placed or moved.** A new `placementProblems(b, others, ctx)` is `blockProblems` plus
    `lunchPlacementProblems`. It replaces `blockProblems` wherever a block is placed or moved:
    - `checkBlock`;
    - each touched block in `/blocks/apply` (`planner.service.ts`) for a create, a duplicate, a move or resize, and bulk
      actions;
    - the drag-swap pair;
    - every placement in `autoPlan.logic.ts`;
    - the browser's `dropCheck.ts` / `plannerRules.ts`.

    So every path, Auto-plan included, places parts correctly, and a block being moved must take the right shape.
  - **Amended 2026-12-22 (code review of L3): two writes check with `blockProblems`, not `placementProblems`.** Both put back
    or keep blocks that already existed, so they count as saved blocks:
    - **Undo / redo** send `restore: true` to `/blocks/apply`, and the server checks their touched blocks with
      `blockProblems`. Otherwise undoing an Auto-plan after HR changed a length (2 × 30 restored against 45 min) would be
      refused, and the earlier week couldn't be reached.
    - **An edit that keeps the block where and what it is** (the same day, start, length, teacher or teachers and task; only
      the notes or the lock change) is checked with `blockProblems` too.
    - `restore` is not a way round the rules: the restored blocks still pass every `blockProblems` rule, and the lunch
      checks only show as the quiet `lunchMismatch` flag.
  - **Quiet for blocks already in the week.** `lunchPlacementProblems` is **not** in `blockProblems`, so it never marks a
    saved block as breaking a rule. Opening or loading a saved timetable, whole-week replace and copy-week, and publish and
    schedule (0011's refusal) are not affected by it.
  - A lunch block that no longer matches (wrong length, or too many that day) gets the quiet flag `lunchMismatch` beside
    `missingLunchParts` (below).
  - The old budget check (`lunchProblems` / `teachableMinutes`) stays in `blockProblems`, as today.
- **Auto-plan** (`autoPlan.logic.ts`, step 2): the lunch task is placed per teacher, with `parts` and `partMinutes`, on their
  working days at the branch. `placeTask` takes the length as an argument. It is staggered as today, and skips parts already
  placed at another branch that day.
- **Quiet flags** (never refused; BR-PLAN-40's style):
  - `missingLunchParts`: a working day with fewer parts placed than planned. One copy in `lunchParts.logic.ts`, mirrored; it
    also goes into Auto-plan's report.
  - `lunchMismatch`: a placed lunch block that no longer fits the teacher's split (its length, or one too many that day),
    e.g. after HR changes the length. One copy in `lunchParts.logic.ts`, mirrored. Publish still works (user 2026-12-22).
  - The **rest-break warning**: **more than** 5 hours of working time in a row (exactly 5 is fine) without a break of at least
    30 minutes (Employment Act s.60A, to be confirmed with JTK; the user, 2026-12-22). Only lunch-task blocks of 30 minutes or more count as a break; free time on site
    doesn't. It is worked out in the browser only (`pages/planner/restBreak.ts`), like 0048's preferred-day marker, and never
    on the server or in a rule.
- **With no lunch task marked**, lunch is planned as today: the budget only, no parts placed. The Planner says once: "Mark
  which task is the lunch break" (the designer's).

### Start-up, once (`server.ts`, after the `ADD COLUMN` steps)
- Add `Teacher.lunchParts`, `PlaceholderTeacher.lunchParts` and `PlannerTask.isLunch`. All are nullable or have a default, and
  none uses `AFTER`.
- **Mark the lunch task:** only if no task is marked yet and exactly one task has `usesWorkTime = 0` and `requiredForAll = 1`.
  Log `[migrate] Lunch task marked: <name>`, or `… none marked: N candidates`.
- **Carry the split over** (BR-PLAN-106: "plan as before"). For each teacher and placeholder with `lunchParts IS NULL`: if the
  marked task's `timesPerDay × defaultDuration` equals their length and that count is offered, set it (dev: 60 = 2 × 30, so
  2); otherwise 1. Done in one transaction under `FOR UPDATE`, and only on NULL rows, so it is idempotent. Log the counts.
- Then re-dump `schema.sql` and run `arch:gen`. There is no new table.

## Consequences
- Lunch blocks look and publish as they do today (a task block), so the staff timetable, the published snapshot and the
  frontend's block drawing don't change.
- A teacher whose existing lunch blocks don't match their split (own length ≠ the task's total, or HR changed it later) gets
  only a quiet flag on the working copy. Publish and schedule still work, and the published timetable shows the blocks as
  they are until a planner moves or replaces them (user 2026-12-22, "Quiet flag only"). Moving such a block means giving it
  the right length. Before release, count such teachers on test and production so planners know what to tidy.
- There are now two rule sets: `blockProblems` (is a block broken, used by flags and 0011) and `placementProblems` (may this
  block be written). A new rule says which one it belongs to; the browser mirror has the same split.
- **Known limitation (Auto-plan):** Auto-plan places the lunch parts before the lessons and never moves a part it has placed.
  If a lesson's only slot overlaps a teacher's lunch part, that lesson can be left unplaced, even when the part could have
  moved elsewhere in its window. The follow-up: when a lesson can't be placed, retry by moving that teacher's unlocked lunch
  part within its window. It is for the business-analyst's backlog (BACKLOG.md); not built.
- A second break task (e.g. a tea break) stays an ordinary task.
- Moving the length back to HR before FB-123 reaches production means only the field lists change; no data moves.
- 0012's change log (not built yet) should take `lunchBreakMinutes` with working days and hours when it is built.

## Alternatives rejected
- **A new block kind for lunch** (no task). Cleaner on paper, but every view, the snapshot, the browser rules and the saved
  timetables would change, and the existing lunch blocks would need moving.
- **One split for the whole branch, through the task as today** (Q38 b). It can't plan a 45-minute teacher with 2 × 30.
- **The lunch window and limit in Settings → Working day.** They already live on the task, where planners set them.
- **Finding the lunch task by name, or by "the break task".** A school may have more than one break task (0020: by marker).
- **Re-splitting automatically when HR changes the length.** That would change a planner's choice silently.
