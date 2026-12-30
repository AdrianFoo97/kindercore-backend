# 0083. Staff Timetable: school tasks flat with a category bar; stripes only in the Planner

- **Status:** Accepted 2026-12-31 (the main session, deciding for the user overnight with their go-ahead; built on `dev` with
  the staff Timetable redesign, not yet committed or released). Supersedes in part 0017: only its sentence "Task blocks are
  striped with their icon in every view where lessons also show, the staff app's day grid and Next up included".
- **Recorded:** 2026-12-31

## Context
ADR 0017 had every school task block striped in its category's colour, from one shared fill helper (`utils/blockFill.ts`),
wherever lessons also show, the staff app's day grid and Home's Next up included. With the staff Timetable redesign, a striped
task in a lesson's colour on a small phone block reads as a lesson. `requirements/task-categories.md` BR-TCAT-17 and 18 were
reworded on 2026-12-31: on the staff Timetable a task's category colour shows on its left bar and its icon, not in the fill,
and every school task shares one soft lilac-grey fill.

## Decision
- **Staff Timetable** (Mine, By class, My team; phone list and desktop grid): a school task is the flat task fill
  (`DAY_C.taskFill` in the frontend's `pages/timetable/DayCard.tsx`), a 4 px left bar in its category colour, and its icon in
  `categoryTone(color).fg` (`components/common/categoryTone.ts`: half the colour, half plum, for contrast). Its name stays in ink.
- **The Planner** keeps 0017's striped task fill from `utils/blockFill.ts`. Lessons everywhere keep their wash from the same helper.
- **Home's Next up** is not covered: the card (`teacherHome/NextUpCard.tsx`) was removed earlier at the user's request, so no
  view stripes tasks there any more.
- The rest of 0017 is unchanged: a task's colour is still its category's, worked out on the server.

## Consequences
- A task never looks like a lesson on the staff Timetable, even when its category shares a subject's colour (the reason 0017
  gave for the stripes still holds, by other means).
- The category colour stays visible (bar and icon), as BR-TCAT-17 requires.
- Two looks for a task: flat in the staff app, striped in the Planner. Where each comes from is in `ARCHITECTURE.md` §4 ("A
  block's look on the staff Timetable"). A new staff view of tasks takes the flat look; a new Planner view takes the stripes.

## Alternatives rejected
- **Stripes everywhere (0017 as it was):** a task read as a lesson on a phone-sized block.
- **The category colour as the fill:** the same problem, and the fill would no longer say "school task" at a glance.
