# 0011. Detail changes may break planned blocks: flag them, refuse to publish them

- **Status:** Accepted (extends 0010 and amends its load / replace part). **Partly amended by 0039** (planned, not
  built): whole-week replace also refuses blocks on someone not planned, and load keeps those blocks, marked.
- **Recorded:** 2026-11-30

## Context
Decision 0010 checks a block when it *enters* the week. The rule inputs change elsewhere afterwards: a teacher's days, hours,
lunch, subjects, classes or branches (Edit Teacher, the Planner's Details menu); a class's days and hours, a subject's length,
daily limit or lessons a week (Settings → Timetable, Details); branch opening hours (Settings → Working day); a task's rules; a
teacher deactivated; a task deleted. Blocks already placed then break a rule without anyone seeing it, and `publishTimetable`
doesn't re-check, so an impossible timetable can reach staff. Also, unlike what 0010 says, load and whole-week replace
(`replaceBranchWeek`) check only double-booking. The user agreed BR-PLAN-34 to 39 (`requirements/operations-planner.md`), and
on 2026-11-30 approved this design and decided its open points.

## Decision
- **A detail change is never refused because of planned blocks.** Before saving, the person is told how many blocks it would
  *newly* break, and where (`POST /api/planner/impact`, a dry run with the change applied to a copy of the plan context). They
  can then save anyway or cancel. This happens on every screen that saves a planning detail.
- **`blockProblems` is the one definition of "breaks a rule".** A block breaks a rule when `blockProblems(block, rest of the
  week across every branch's working copy, the details as they are now)` isn't empty. A pure `weekProblems` in
  `services/planner/rules.logic.ts` runs it over a whole week.
- **Lessons a week: not set and 0 both mean "none".** A class whose lessons a week of a subject is 0, or not set, doesn't have
  that subject. Placing a lesson of it there is refused, and a lesson already there breaks a rule. There's no "no limit" value.
- **A lesson with no teacher can't be published, but can be planned.** It isn't part of `blockProblems`, because a lesson often
  gets its subject first and its teacher later, so every write path must still accept it. A separate pure check in
  `rules.logic.ts` (`readinessProblems`: "Needs a teacher.") covers it. It covers lessons only: a task with no teacher never
  blocks publish. A lesson on a placeholder teacher has a teacher, and publishes as before (user, 2026-11-30).
- **`publishBlockers` = `weekProblems` + `readinessProblems`.** It's the one answer to "what stops this going out". It drives:
  - each block's `problems` on `GET /api/planner/blocks?branchId=`, in the same words as a refusal;
  - `breakCount` on every saved timetable that isn't past;
  - the publish and schedule refusal;
  - the hourly go-live and live checks;
  - the `/impact` count.

  **The server works it out, and the editor shows what it sends.** The two repos share no code, so the browser never runs it
  itself. The browser mirror (`plannerRules.ts`, `dropCheck.ts`, `missingIn`) stays for instant feedback while dragging. The
  browser's own clash marker (`clashesIn`) folds into the server's problems.
- **The impact dry run counts every branch's working copy, plus the published and scheduled snapshots.** Drafts aren't counted:
  there can be ten per branch, they're often stale, and they're checked anyway when opened and at publish.
- **Publish and schedule are refused on the server** while the timetable's snapshot has any blocker. The snapshot is checked
  against the other branches' working copies, the same way the editor's problems are worked out, so the editor's count and the
  refusal always agree. The refusal carries the count and the first blocker (earliest day, then time, then class name) with
  its reason. Snapshot blocks have no ids, so the first block is given by its day, start and class.
- **A scheduled timetable is checked again when its date comes.** If it has a blocker, it doesn't go live: it stays scheduled
  and the current one stays live. It goes live at the first hourly check after it's fixed.
- **A live timetable that starts breaking keeps running**, with a red warning on the Planner home and in the editor.
- **Tools users are notified** when a live timetable starts breaking, or a due scheduled one is held. The hourly job checks every
  published timetable, and every scheduled one that's due. `SavedTimetable.breakNotifiedAt` makes sure each timetable is
  reported once, until it's clean again.
- **A deleted task can't come back.** "That task no longer exists." is part of `blockProblems`, so every write path refuses it.
  Load leaves such blocks out and names them. `replaceBranchWeek` refuses them.
- **Past timetables don't stop a task being deleted, and keep its name.** When a task is deleted, its name and colour are
  written into the blocks of past snapshots that use it (`stampDeletedTask`).
- **Load and whole-week replace still refuse only double-booking and deleted tasks.** Any other rule a loaded week breaks is
  flagged, not refused. This is what the code does today. 0010 claimed more.

## Consequences
- An impossible or teacher-less week can sit in the working copy or in a draft, flagged, but no new publish can put it in front
  of staff.
- A live timetable can still start to break after a detail change. It's shown loudly but isn't taken down. Planners hear
  about it within an hour (the hourly job). Whoever saves the change has already been warned before saving.
- A scheduled timetable whose date has passed while it was held goes live when it's fixed. That can be days late, so the
  Planner home must show it as waiting.
- A breaking block can only be moved, shortened, have its teacher taken off, or be deleted. Any other edit (lock, notes)
  re-checks it and is refused with the reason (BR-PLAN-1).
- With "not set = none", lessons placed by hand in a class with no lessons a week of that subject break a rule from release
  day. Count them before release.
- The server runs whole-week checks on `GET /blocks` (one branch), `GET /timetables`, publish, the hourly job and `/impact`. Each
  is O(n²) in blocks per week. That's fine at kindergarten scale (hundreds of blocks); measure it if weeks grow much larger.
- The editor's problems lag one request behind a change. Every save of a planning detail must invalidate `['planner-blocks']`
  as well as its own `planner-*` key. A change made by someone else shows on refetch, not live.
- The working week's date (frontend `PLANNER_WEEK`) must also be known to the server (`WORKING_WEEK`). Keep the two equal.

## Alternatives rejected
- **Refuse the detail change while it would break blocks.** HR couldn't change contract hours until a planner moved lessons,
  which gates the owner of the data on the wrong person.
- **Move or remove broken blocks automatically.** That changes a timetable silently, and would move locked blocks.
- **Warn only, and publish anyway.** A class could end up without a workable teacher on the live timetable, which is a
  child-safety and ratio risk.
- **Put "needs a teacher" into `blockProblems`.** Every drag of a subject into a class would then be refused.
- **Work out the problems in the browser with the mirror.** That's two copies of the rule set: the editor would say 0 while the
  server refused to publish.
- **Keep "not set / 0" as "no limit".** It contradicts "exactly the set number" (BR-PLAN-9), and the two can't be told apart in
  storage (both screens drop zeros when saving).
- **Take a live timetable down when it starts breaking.** Staff would be left with no timetable at all (open question 14 (c)).
