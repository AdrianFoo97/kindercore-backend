# 0051. A teacher's planning set-up (what they may teach, their lunch break) is the planners': only "Plan the timetable" or an admin sees or sets it

- **Status:** Accepted (user, 2026-12-22: "Approve", relayed by the main session; design by the architect). **Built:** backend `179edce`, frontend `620950c` (1.264.0), committed, not yet on the test site.
  Built with BR-PLAN-95 (user, question 37): when none of the subjects is taught at the new branches, the list is kept and the
  Planner flags it. FB-123, `requirements/operations-planner.md` BR-PLAN-90 to 94,
  AC-PLAN-114 to 118; it changes BR-PLAN-55 and 87. User (2026-12-22): "planners only can see prefereed day. hr should not be
  able see subject list, that is under operation"; "Operation manager is the one who can tick which subjects each teacher may
  teach, hr only responsible for HR related stuff". Questions answered by the user
  the same day: 35 (a), the lunch break is set by Operation only, in the Planner; 36 (a), by everyone with "Plan the timetable".
  **Supersedes 0034 in part:** `GET /classrooms` and `GET /subjects` leave `plannerOrHr()`, and HR no longer receives or
  changes `allowedSubjectIds`, `allowedClassroomIds` or `lunchBreakMinutes`. Follows 0002 (by function, never by job title).
  **Superseded in part by 0053** (Accepted 2026-12-22, FB-126): the lunch break's length goes back to HR, and planners keep how
  it is split (`lunchParts`). Subjects and classes stay as decided here.
- **Recorded:** 2026-12-22

## Context
0034 made three planner routes shared with HR through `plannerOrHr()` (the function or the HR module):

- `GET /classrooms`;
- `GET /subjects`, which since 0048 also carries each class's preferred days;
- `PUT /teachers/:id`.

That was because the staff record, `pages/settings/EditTeacherPage.tsx`, has Subjects and Classes sections and a lunch break. The user now
wants what a teacher may teach, and their lunch break, set only in the Planner, by whoever plans.

## Decision
- **The planning set-up is three fields:** `lunchBreakMinutes`, `allowedSubjectIds` and `allowedClassroomIds`. Their one list is
  the existing `PLANNER_EDIT_FIELDS` in `controllers/staffRecordAccess.ts`, which already holds exactly these three.
  - Only a caller with `view.planner` (the function, or an admin) **receives** them. No HR screen shows them once the staff form
    loses them, and the server sends only what the screen shows. `asSeenBy` drops them from every other row.
    That covers full rows for HR, Finance and Analysis, and a person's own row.
  - Only such a caller **changes** them. `updateTeacher` refuses a change to them from anyone else with 403 before its other
    checks, whatever their HR scope. A value sent again unchanged still passes (`comparable`).
- **`GET /classrooms` and `GET /subjects`** become `requireView('OPERATION_TIMETABLE_PLAN')`, like the rest of the Planner.
  `plannerOrHr()` stays only on `PUT /teachers/:id`, for HR's own fields.
- **HR keeps its fields on `PUT /teachers/:id`:** working days and hours, branches and every HR-only and pay field, as today.
  HR who also plans may change both sets.
- **`POST /teachers`** no longer accepts the three fields. A new staff member starts with Any subject and class (BR-PLAN-93)
  and the school's default lunch break. Its reply goes
  through `asSeenBy` like every other reply. It sends the whole row today, pay included, even to whole-school HR without pay
  access.
- **HR changing a teacher's branches keeps today's re-match of allowed subjects** (user, 2026-12-22). The staff form used to do
  it with `allowedToSave`, which keeps a subject's name and moves it to the same-name subject at each new branch. That rule
  moves into a pure server rule in `services/planner/` (a `*.logic.ts`). `updateTeacher` runs it in the same save when
  `branchIds` changes and the teacher has allowed subjects, whoever the caller is. HR doesn't see the result.
  - The Planner's Details → Teachers keeps a browser copy, held in step by a parity test.
  - Allowed classes are left as they are on a branch change, as today.
- **No data change.** Existing values stay as they are (BR-PLAN-93), so this needs no migration.

## Consequences
- The staff record loses its Subjects and Classes sections and its lunch break for everyone, admins included (BR-PLAN-91,
  question 35). It stops loading the subject and class lists and the lunch setting, and its save never sends the three fields.
- A Principal with HR and planning sets them in the Planner, not on the staff record.
- A branch change by HR is the one way HR's save touches the teaching set-up. It is derived by the rule above, never chosen by
  HR, so a teacher with "Only these" subjects still has them at the new branch.
- `plannerOrHr()` now admits HR for one route only. The security check's list of gates keeps it.

## Alternatives rejected
- **Hide the sections on the screen but keep the server as it is.** HR would still receive the lists, the ids and the preferred
  days, which BR-PLAN-91 forbids.
- **Lunch break with HR as well (question 35, c) or HR only (b).** The user chose Operation only: the break decides only where a
  teacher's free hour falls in the timetable.
- **A separate "Set what teachers may teach" function.** That is question 36, option b. The user chose the existing function. A new one can be added later without changing this design.
