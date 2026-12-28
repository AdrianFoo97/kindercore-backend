# 0033. Personal tasks: a weekly pattern in its own table; the owner writes, the line above reads; clashes worked out in the browser

- **Status:** Accepted (built 2026-12-14, the weekday version; `6baa9e6`, in production). **Superseded in part by 0067**
  (2026-12-28): an admin's View Staff App window reads the person's personal tasks, read-only and logged, despite the
  "no admin shortcut" below. Everywhere else the rule stands. Requirement `requirements/personal-tasks.md`, changed by the user on 2026-12-09: no dates,
  only inside working hours. The defaults for working hours that aren't set, or that change later, are the BA's.
- **Recorded:** 2026-12-09 (revised the same day, before anything was built or committed)

## Context
Staff want to put their own plans (preparation, marking, a parent call) on their staff-app timetable, next to their lessons,
and see clashes. The user decided on 2026-12-09:
- a personal task never changes the school's timetable;
- clashes are shown side by side and never blocked;
- a task sits on a **weekday** at a time and shows **every week**, like a lesson, until deleted. There are no dates, no week
  stepper and no repeat options;
- a task must sit **inside the person's working hours**;
- the person's line managers can see their tasks, titles included;
- school events stay off the timetable.

The staff timetable is the published **weekly pattern**, read through `GET /api/teachers/:teacherId/timetable` behind
`selfOrLineManager()`. That rule also lets in admins, planners (Tools then; "Plan the timetable" since ADR 0034) and
whole-school HR. That is right for the school
timetable and too wide for someone's own plans.

## Decision
- **Own table, outside the planner.** Personal tasks are stored in `PersonalTask`, created at start-up (ADR 0009):
  - columns: `id`, `teacherId`, `title` (VARCHAR 80), `dayOfWeek` (0 = Monday to 4 = Friday), `startMinute`, `durationMinutes`,
    `createdAt`, `updatedAt`;
  - an index on (`teacherId`, `dayOfWeek`).

  It has the same shape as a timetable block, with no date. The code lives in `services/personalTasks.*`, never in
  `services/planner/`. Nothing in the planner reads the table: not `blockProblems`, Auto-plan, publishing, the Excel export,
  `SavedTimetable` or Next up.
- **Checked on every write, in a pure `services/personalTasks.logic.ts`:**
  - title 1 to 80 characters;
  - Monday to Friday;
  - end after start, at least 5 minutes, on 5-minute steps;
  - inside the person's working days and hours (`Teacher.workDays` / `workStartMinute` / `workEndMinute`, read when the task
    is saved);
  - at most 20 on that weekday.

  A problem is refused with the plain reason. The browser mirrors these checks so Save stays off until the form is valid;
  the server decides. Writes run in one transaction that locks the person's rows (`FOR UPDATE`), inside `retryOnDeadlock`
  (ADR 0021).
- **Not a planner rule.** The working-hours check has its own wording and its own behaviour for hours that aren't set (the
  BA's). So it isn't a copy of the planner's `teacherProblems`, which judges blocks and is never called for this.
- **Who.**
  - **Write** (`POST`, `PATCH /:taskId`, `DELETE /:taskId` under `/api/teachers/:teacherId/personal-tasks`): `ownTeacher()`,
    the person themselves only. Admins are not let in.
  - **Read** (`GET`, returns `{ managersCanSee, tasks: [{ id, dayOfWeek, startMinute, durationMinutes, title }] }`):
    `selfOrLineAbove()`, the person or anyone above them in the reporting line (`teamOf`, ADR 0003). Admins, Tools and
    whole-school HR are let in only when they are also above the person in the line.

  Both rules sit in `middlewares/teamAccess.middleware.ts`, next to `selfOrLineManager()`, which stays as it is. Personal tasks
  are **never** added to the timetable response. Managers' reads aren't access-logged (requirement Q13, the same as My team's
  school timetable). Another person's `taskId` gives 404.
- **Clashes are display-only, worked out in the browser and never stored.** A pure `clashLabels` in the staff timetable's
  helpers (the frontend's `pages/timetable/timetableView.ts`) compares a task with:
  - that weekday's blocks in the **published** timetable as it is now;
  - the person's other personal tasks on that weekday.

  It uses the same overlap test as `sideBySide`, so touching isn't a clash. The server neither computes nor checks clashes,
  because nothing is ever blocked by one.
- **Clean-up.** A job runs at start-up and then hourly. It deletes every task of a person who has left (`hasLeft`, the one
  rule for "left") or whose staff record is gone. Reads also return nothing for a person who has left. There is no other
  time limit: a task lasts until it is deleted.

## Consequences
- The planner can't be affected: no planner file changes, and the table is in no planner query.
- The Timetable tab stays a weekday view (`?day=0–4`), with no dates. Personal tasks sit on the same grid as the school blocks.
- A separate read rule means the line can see personal tasks while admins and planners outside the line can't. The timetable
  route stays as it is.
- Working hours can change after a task is saved, or be set late. What happens to tasks that end up outside them is the BA's
  call. The server's check applies only when a task is saved.
- Clashes follow every new published timetable straight away. Nobody is told when one appears.
- The browser's clash check is the only copy, because there is no server rule for it to mirror. If the server ever needs
  clashes (for example for reminders), move the check to a shared pure module then.

## Alternatives rejected
- **Adding personal tasks to `GET /teachers/:id/timetable`.** That would show them to admins, Tools and whole-school HR.
- **Personal tasks as `ScheduleBlock`s, or inside the planner's services.** That puts them in rule checks, Auto-plan and
  publishing, which the user ruled out.
- **Dated tasks with a weekly repeat** (the first version of this record). The user chose the simpler weekly pattern, the
  same as the timetable itself. That also removed the week stepper, splitting a repeat, skipped dates and the 30-day
  retention.
- **Clashes on the server.** That is a second copy of the grid's overlap test for something that is never enforced.
- **A hook on "mark as left".** "Left" depends on the date (`resignedAt` may be in the future), so a timed job using
  `hasLeft` catches it on the right day without a hook.
