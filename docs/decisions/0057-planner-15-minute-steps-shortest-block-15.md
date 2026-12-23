# 0057. The planner works in 15-minute steps; a block placed is at least 15 minutes; the grid is never a server rule

- **Status:** Proposed (design by the architect, 2026-12-23; not built). The requirement is `requirements/operations-planner.md`
  BR-PLAN-112 to 116 (FB-134), **Agreed 2026-12-23**; the user asked "allow minimum duration to be 15 mins" and answered
  "15-min steps everywhere". Q43 working answer (a): HR's working hours and branch opening hours pick quarter hours too.
  Extends 0010 (one new placing rule, in both copies); follows 0053 (lunch parts keep their own length; placing rules vs
  broken-block rules).
- **Recorded:** 2026-12-23

## Context
Drops snap to the half hour (`SNAP_MINUTES = 30`, frontend `pages/planner/timeline.ts`); Auto-plan tries starts every 30 minutes
(`SLOT_MINUTES = 30`, `services/planner/autoPlan.logic.ts`, three loops plus the preferred-day probe). Edit duration already
offers 15 to 240 in 15-minute steps (`durationChoices`, local to `PlannerPage.tsx`), but the task and subject length pickers
offer 30 / 60 / 90 / 120 (`DURATION_OPTIONS` in `plannerStyle.ts`; hard-coded options in `TimetableSettingsPage.tsx`). Every
hours picker uses one half-hour list, `TIME_CHOICES` (`utils/timeChoices.ts`), shared by the Planner, Settings → Timetable,
Edit Teacher and hiring; branch opening hours use their own (`pages/branches/`). The export's rows are every 30 minutes
(`exportTimetable.ts` `SLOT_MINUTES`), so a 9:15–9:30 block would be missing. The server checks no grid: block schemas take any
whole `startMinute` and `durationMinutes >= 1`; a task's length is `min(1)`, a subject's `min(15)`. Lunch parts may be 20 or
25 minutes (0053).

## Decision
- **The step is 15 minutes** wherever time is placed or picked for planning: drops (`SNAP_MINUTES = 15`); Auto-plan's starts
  (`SLOT_MINUTES = 15`, lessons, tasks, lunch parts and the preferred-day probe); every length picker; every hours picker.
- **One list of lengths:** 15 to 240 in 15-minute steps with one label function, in `plannerStyle.ts`, used by the task
  editor, the Details pop-up, Edit duration and Settings → Timetable (their own copies go). A stored length off the list
  stays choosable.
- **One list of times:** `TIME_CHOICES` moves to 15-minute steps for every picker that uses it, and branch opening hours use
  the same list (Q43 (a)). `timeChoicesWith` keeps an off-grid stored value choosable, never rounded (BR-PLAN-114).
- **The grid is how the editor and Auto-plan place blocks, never a rule a block can break** (BR-PLAN-115). The server never
  checks `startMinute % 15`; an off-grid block is never marked.
- **A block placed is at least 15 minutes** (`MIN_BLOCK_MINUTES = 15`): a placing rule in `placementProblems` (0053's set:
  refused where a block is placed, moved or resized, Auto-plan included; never a broken-block flag, so nothing already planned
  is marked). The marked lunch task's blocks are exempt: their length is HR's split. Mirrored in `dropCheck.ts`.
- **Lengths on the server:** a task's `defaultDuration` is 15 to 240 on create and edit (`planner-tasks.controller.ts`), a
  subject's 15 to 240 (today `min(15)` only).
- **Defaults don't change:** a teacher dropped on empty time still makes a 30-minute block; a new task still starts at 30.
- **Export:** each sheet steps 30 minutes when every start and end on it is on the half hour, otherwise 15, so no block is
  missing and today's printouts don't double.

## Consequences
- Auto-plan may start a lesson at :15 or :45 (after a 15-minute task or a 45-minute lunch part). It still takes the earliest
  free time and tries twice as many starts, in memory.
- A 15-minute block is narrow on the week grid, the staff timetable and Next up; it shows a shortened name, never none
  (BR-PLAN-116, the designer's).
- HR's working-hours and hiring pickers get twice as many options (61 from 6 AM to 9 PM).

## Alternatives rejected
- **15 minutes for tasks only.** The user chose everywhere.
- **The grid on the server.** It would refuse 0053's 20- and 25-minute lunch parts and old data, for no safety gain.
- **The minimum in `blockProblems` or the zod schemas.** It would mark or refuse blocks already planned (BR-PLAN-114, 115),
  and a zod 400 isn't a reason in words.
- **A separate quarter-hour list for planning pickers only.** The working hours bound what can be planned; two lists would let
  HR set what the Planner can't show, and the other way round.
