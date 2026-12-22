# 0034. Planning the timetable is an Operation function (`OPERATION_TIMETABLE_PLAN`), no longer the Tools module; a planner sees a planning row of colleagues and changes only planning fields

- **Status:** Accepted (built 2026-12-14, `6baa9e6`, in production; proposed 2026-12-14 from
  `requirements/operations-planner.md` BR-PLAN-47 to 59, AC-PLAN-54 to 72; the user asked "supervisor should be able to plan
  the timetable"). The one-time grant is **not built**: it waits on the user's check of test and production (Choice 2).
  **Extends 0002** (a new function, a module losing a meaning), follows **0026** (one function per gate, no "either-or"
  gates) and **0012** (working days and hours stay HR's).
  **Superseded in part by 0051** (FB-123): the class and subject lists leave `plannerOrHr()`, and only planners see
  or change a teacher's lunch break and allowed subjects and classes.
- **Recorded:** 2026-12-14

## Context
The Planner and every `/api/planner/*` write are gated by the **Tools** module (`requireModule(MODULES.TOOLS)`, 39 routes in
`routes/planner.routes.ts`; three more admit HR or Tools). Tools also opens WhatsApp and message templates, the enquiry and
job application forms, bug reports and feature requests, which a Supervisor must not get. Only the built-in Principal holds
Tools. Tools also counts as "planner" in three other places: full staff rows (`FULL_ROW_MODULES` in
`controllers/planner.controller.ts`), any staff member's published timetable (`selfOrLineManager` in
`middlewares/teamAccess.middleware.ts`) and the `planner_lunch_minutes` setting (`constants/settingKeyAccess.ts`). A Tools
caller may also rename staff and change their branches through `PUT /api/planner/teachers/:id` (`KNOWN-DEBT.md`).

## Decision
- **One function, `OPERATION_TIMETABLE_PLAN`, "Plan the timetable", in the Operation module** (`ACCESS_FUNCTIONS`). Operation,
  not Tools: the Supervisor role holds Operation, the Planner link already sits in Operation → Planning, and a Tools function
  would make every holder open the Tools menu. Built-in holders: Supervisor, Operations Manager, Principal (every function).
  Admins pass every check, as today.
- **The function is the only way to plan.** Tools no longer means "planner" anywhere: not on the routes, not for full staff
  rows, not for other people's timetables, not for the lunch setting, and `MODULE_INCLUDES.TOOLS` stops listing the Planner.
  The 39 Tools routes become `requireView('OPERATION_TIMETABLE_PLAN')`. The three shared with HR (`GET /classrooms`,
  `GET /subjects`, `PUT /teachers/:id`) use one named gate, `plannerOrHr()` (`teamAccess.middleware.ts`): the function or the
  HR module. `selfOrLineManager` accepts the function where it accepted Tools.
- **Nobody who plans today loses it:** each school-built role holding Tools is given the function (and the Operation module,
  which the role editor needs to show it) **once**, at the release. Never on every start-up: an admin who later unticks it
  must stay unticked. If the test and production databases have no such role, there is nothing to migrate (see the open
  choices).
- **A planner sees a planning row of colleagues.** In `GET /api/planner/teachers`, the function gives, for colleagues it
  doesn't already see in full (HR in scope, Finance, Analysis, own record): name, colour, active, branches, working days and
  hours, lunch break, allowed subjects and classes (`PLANNING_FIELDS`). Never phone, date of birth, other HR-only fields or
  pay (BR-PLAN-53). The `PUT /teachers/:id` answer goes through the same shaping for every caller, so it never hands back
  what the caller couldn't read (before, it returned the whole row, pay included).
  - Built as `controllers/staffRecordAccess.ts`: `staffViewOf` (what the caller may see), `asSeenBy` (the one place a staff
    row is shaped: full, planning row, or name and colour) and the field lists (`PLANNING_FIELDS`, `PLANNER_EDIT_FIELDS`,
    `HR_ONLY_TEACHER_FIELDS`, `PAY_EDIT_FIELDS`, `WORK_HOURS_FIELDS`…), moved out of `planner.controller.ts`, which
    re-exports `HR_ONLY_TEACHER_FIELDS`, `PAY_TEACHER_FIELDS` and `WORK_HOURS_FIELDS` for older importers.
- **A planner changes only planning fields of a staff record**: lunch break and allowed subjects and classes
  (`PLANNER_EDIT_FIELDS`; BR-PLAN-48, 18). A caller who isn't HR for that person may change those only if they hold the
  function; any other field that actually changes is refused with its name. HR for another team without the function changes
  nothing (403, outside the team). This is an allow-list, so a field added to `Teacher` later is refused to planners until
  someone decides otherwise.
- **Whole school.** No branch scope on planning (BR-PLAN-49). Publishing goes with planning (BR-PLAN-54).
- **Personal tasks and school events are untouched**: `selfOrLineAbove` has no planner shortcut (ADR 0033), and event planning
  is its own function (ADR 0026).

- **Who changed a timetable's status is recorded and shown** (the user, 2026-12-14; with more planners, the home must say who
  did it). `SavedTimetable` gets **one last-action group**, not a pair of columns per action: `lastActionKind`
  (`PUBLISHED` | `SCHEDULED` | `UNPUBLISHED` | `UNSCHEDULED`), `lastActionByUserId`, `lastActionByName`, `lastActionAt`.
  - Written only by `publishing.service.ts` `publishTimetable` (publish now / schedule) and `unpublishTimetable`, with the
    caller passed in from the controller. Unpublish changes the row only from the status it names, one conditional update
    each: from `scheduled` → `UNSCHEDULED`; from `published` or `past` → `UNPUBLISHED`; one already a draft is left as it
    is, with nothing recorded (still 200, 404 only when it isn't there). So a double click, a second tab or the hourly
    go-live in between never records the wrong action. A scheduled timetable going live by itself
    (`activateDueTimetables`) and a published one becoming past leave it alone, so a live one says "Scheduled by X" with
    its `publishedAt`, and a past one keeps who published it.
  - The name is a **snapshot** taken at the time with `nameOf` (`userNames.service.ts`, the one copy), as notices and events
    keep `postedByName` / `updatedByName`. It's never joined to `User` on read, so it survives the account being deleted or
    renamed. The user id is kept for audit, never sent.
  - Only the list (`GET /api/planner/timetables`) carries `lastAction: { kind, byName, at } | null` (`lastActionOf`); rows
    from before the change have `null`. The publish / unpublish answers don't: they stay `{ id, status, publishAt }` /
    `{ id, status }`, and the Planner home refetches the list after each (`refreshSaved`), so the list is the one source.

## Consequences
- A role can now open Tools for templates and forms without planning or seeing staff records, and plan without Tools.
- One gate per route, the plain `requireView`, so the static security check and the generated Backend Architecture page
  read it as written; only `plannerOrHr()` is new to the security check's list of gates.
- Every built-in Supervisor and Operations Manager plans every branch from the deploy, including those who get the role
  through their position. More people may edit the same branch's working copy at once, and its whole-week writes are last
  write wins (`KNOWN-DEBT.md`).
- The one-time grant needs a way to run once. Start-up migrations so far are only "harmless to rerun" (ADR 0009), so if one
  is needed it brings a small marker table, which §9 of `ARCHITECTURE.md` then names.
- A rollback after release leaves roles holding a function key the old code doesn't know. The old code refuses to save such a
  role until the key is removed. This is the same as for any new function.
- Future "people with Planner access" audiences (BR-PLAN-41, 42 notifications, not built) are `{ module: OPERATION, fn:
  OPERATION_TIMETABLE_PLAN }`, never Tools.

## Choices (answered 2026-12-14, relayed by the main session)
1. **Move or keep:** planning moves to the function only (BR-PLAN-52).
2. **The one-time grant:** the user checks Settings → Access roles on test and production for school-built roles with
   Tools. The run-once step (a `DataMigration(key, ranAt)` marker table + `runOnce` in `server.ts`) is built **only if some
   exist**. Otherwise nothing is migrated and §9 of `ARCHITECTURE.md` doesn't change. **Not built yet** (2026-12-14): the
   check is still the user's.
3. **Tools-only callers stop getting full staff rows:** yes. BR-PLAN-53 must drop Tools from its list (the BA's).
4. **Settings → Working day** is open to planners, as the server already lets the setting be changed.
5. **Concurrent edits** of one branch's working copy: the risk is accepted for now (`KNOWN-DEBT.md`).

## Alternatives rejected
- **Keep Tools and add the function, behind a "Tools or the function" gate.** No migration, but two grants mean the same
  thing for good. Unticking the function wouldn't stop a Tools holder from planning, and a forms-only role would still plan
  and see staff records. Every planner check (routes, rows, timetables, settings, menus, tiles) would repeat the "either",
  which is what ADR 0026 rejected for events.
- **Give the Supervisor role the Tools module.** It brings templates and forms, which the user ruled out.
- **A function in the Tools module.** Holders would have to open the Tools menu, the same problem again.
- **Per-branch planning rights.** Not asked for, and they would need a branch scope on every planner read and write (BR-PLAN-49).
- **A grant on every start-up for roles with Tools.** It would undo an admin's choice at the next restart.
- **A by / at pair for each action (published, scheduled, unpublished).** Up to nine columns, and after unpublish → publish
  again the screen has to work out which pair is current. The list shows a timetable's current state, so the last action
  answers it.
- **A history table of every status change.** Not asked for. Add one if the user later wants the full trail.
- **Looking the name up from `User` on read.** A deleted account would show no name, and a renamed one would rewrite
  history.
