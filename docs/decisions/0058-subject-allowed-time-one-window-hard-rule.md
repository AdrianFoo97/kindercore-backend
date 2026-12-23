# 0058. A subject's allowed period is one window for every class and day: hard wherever a lesson is placed, a broken rule (never moved, never refused on undo) for lessons already there, and publish is refused by a narrow check until 0011's blockers exist

- **Status:** Proposed (design by the architect, 2026-12-23; not built). The requirement is `requirements/operations-planner.md`
  BR-PLAN-117 to 124 (FB-135), **Agreed 2026-12-23**. The user asked: "for each subject, allow user to set allowed period, e.g.
  only allowed between 8am -10am", then answered "Hard rule" and "Per subject, all classes". Extends 0010 (a rule on every
  placing path, in both copies) and follows 0011 (flag, never move; refuse publish) and 0053 (the split between
  `blockProblems` and `placementProblems`). Unlike 0048's preferred days, this is a rule.
- **Recorded:** 2026-12-23

## Context
A subject has a length, lessons a week per class, a daily limit and soft preferred days (`Subject`; `PlanSubject` in
`services/planner/rules.logic.ts`). The nearest rule is a class's own hours (`Classroom.startMinute` / `endMinute`, in
`eligibilityProblems` and the browser's `classTimeProblem`). Since 0053 there are two rule sets: `blockProblems` (is a block
broken: also used by undo / redo's `restore` and by edits that only change notes or the lock) and `placementProblems` (may
this block be written where it is going: every placement, Auto-plan included). The requirement wants the window hard on every
placing path **and** copy-week, lessons already outside it marked as breaking and stopping publish, but undo / redo and opening
a timetable never refused (BR-PLAN-121 (4), (6)). 0011's server-side flags and blockers (`weekProblems`, `publishBlockers`, the
`/impact` dry run) are **not built** (`KNOWN-DEBT.md`); publish today refuses only a deleted task and someone not planned.

## Decision

### Stored as one window on the subject
- **`Subject.allowedStartMinute`, `Subject.allowedEndMinute`**: `INT NULL`, minutes from midnight; both null = any time. One
  window, every class, every day. Columns, like a class's hours, not a JSON list.
- **The save checks it, never clamps it** (subject create and update, `planner.controller.ts`): both or neither; 0 to 1440; end
  after start; at least the subject's lesson length (`defaultDuration`, else 60) — including a later length change that no
  longer fits. Refused with 400 and the reason.
- It is the subject's. Copy to branch copies it (`planBranchCopy`, BR-PLAN-124). When subjects become school-wide (0013), the
  requirement's Q40 decides where it lives.

### Hard wherever a lesson is placed
- **`subjectTimeProblems(b, ctx)`** in `rules.logic.ts`: a block with a subject and no task must start at or after the window's
  start and end by its end — "⟨Music⟩ is taught only ⟨8 AM⟩ to ⟨10 AM⟩." It applies to a lesson with no teacher or class
  too, and never to a task or a lunch part (BR-PLAN-119).
- **It goes in `placementProblems`, not `blockProblems`.** So drop, move, swap, assign, merge, duplicate, Edit duration and bulk
  changes (`/blocks/apply` without `restore`), `checkBlock` and every Auto-plan placement refuse it, and undo / redo
  (`restore: true`) and a notes-or-lock edit don't (BR-PLAN-121 (6)).
- **Browser mirror:** `subjectTimeProblem(subject, start, duration)` in `pages/planner/plannerRules.ts`, in `dropCheck.ts`
  after the class's hours, same words (parity test). While a lesson of the subject is dragged, time outside the window is
  greyed like class hours.
- **Auto-plan** tries starts only inside the window ∩ the class's hours, and re-plans unlocked lessons there (it already
  replaces them). When that can't hold a lesson it is unplaced with the new code `SUBJECT_TIME`; a preferred day it misses
  because of the window gets the reason code `SUBJECT_TIME` (0048's table gains a row). A locked lesson outside stays, marked.

### Lessons already outside: a broken rule, never moved
This is a third kind of rule. Unlike 0053's lunch rules (quiet), a lesson outside its subject's window **breaks a rule**:
- **Marked in the editor** with the reason, counted in the red "N break a rule" chip and stepped to (BR-PLAN-37, 74) —
  worked out in the browser by the mirror until 0011's server `problems` exist.
- **Publish and schedule are refused** (409 `OUTSIDE_SUBJECT_TIME`, with the count and the first: earliest day, then time,
  then class) and so is **copy-week** (BR-PLAN-118), by one pure check `outsideSubjectTime(week, ctx)` in `rules.logic.ts`,
  beside the deleted-task and not-planned checks.
- **Kept, never refused:** opening a saved timetable, whole-week replace (undo / redo / clear), `restore`, a notes or lock edit,
  auto-save.
- **When 0011 is built**, `weekProblems` must include `outsideSubjectTime` (it isn't in `blockProblems`), the browser marker
  goes, and the narrow publish check folds into `publishBlockers`.

### Before Save: how many fall outside
`POST /api/planner/subjects/:id/period-check` `{ start, end }` (gate `requireView(PLAN_TIMETABLE_VIEW)`) answers how many of
that subject's lessons fall outside, in each branch's working copy and in the published and scheduled timetables
(BR-PLAN-121 (1), counted as BR-PLAN-36 counts; drafts are checked when opened). Pure counting over `outsideSubjectTime`; no
names, no blocks. Both subject forms call it before saving a changed window. It is 0011's dry run cut to one field.

### Where it never goes
Not in the staff timetable, the published snapshot's staff reply, the export or anything staff get (BR-PLAN-123).
`GET /api/planner/subjects` is already planners and admins only (0051).

## Consequences
- A live timetable that holds such a lesson shows no warning, and a scheduled one still goes live on its date, until 0011's
  live and held-scheduled rules are built (BR-PLAN-121 (7)).
- Three kinds of planner rule now: broken (`blockProblems`), quiet placement (0053's lunch rules) and broken-but-placement
  (this). A new rule says which kind it is.
- A narrow window with many lessons a week can leave lessons unplaced; Auto-plan says why.

## Alternatives rejected
- **In `blockProblems`, like class hours.** Undo across a window change and a notes edit on such a lesson would be refused,
  which BR-PLAN-121 (6) rules out.
- **Quiet, like 0053's lunch rules.** The user chose a hard rule, and Publish is one of the paths it must hold on.
- **A JSON list of windows, or per class.** One window per subject was asked for.
- **Building all of 0011 now.** Much larger; the narrow check and the one-field dry run give the same safety for this rule.
