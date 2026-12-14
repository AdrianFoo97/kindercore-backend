# Architecture decision records

One short file per important decision: what was decided, why, what it costs, and what was rejected.
They stop a decision being undone by someone who doesn't know why it was made.

**Before changing anything a record covers, read it.** To change a decision, add a new record that
supersedes the old one (and mark the old one "Superseded by NNNN") — don't edit history.

| # | Decision | Status |
|---|---|---|
| [0001](0001-session-cookie.md) | Session in an httpOnly cookie; the account is re-read on every request | Accepted |
| [0002](0002-access-by-roles-not-titles.md) | Access = modules + functions through access roles — never by job title | Accepted |
| [0003](0003-team-is-the-reporting-line.md) | A "team" is the reporting line | Accepted |
| [0004](0004-one-copy-of-business-logic.md) | One copy of each business rule, in pure `*.logic.ts`; the server is the authority | Accepted |
| [0005](0005-real-database-tests.md) | Tests use a real MySQL test database and live HTTP, not mocks | Accepted |
| [0006](0006-points-by-manual-grant.md) | Points only by a supervisor's manual grant; three redemption states | Accepted |
| [0007](0007-honest-money-server-side.md) | Pay screens show real money only, worked out on the server | Accepted (exception proposed: 0031) |
| [0008](0008-one-ai-layer.md) | All AI goes through one layer, and its output is checked in code | Accepted |
| [0009](0009-migrations-at-startup.md) | Database migrations run at start-up, idempotently | Accepted (with known costs) |
| [0010](0010-planner-rules-everywhere.md) | Planner rules are enforced on every write path; staff read the published snapshot | Accepted (extended by 0011) |
| [0011](0011-flag-broken-blocks-refuse-publish.md) | Detail changes may break planned blocks: flag them (server-side `blockProblems`), refuse to publish them or lessons with no teacher, hold a due scheduled one | Accepted |
| [0012](0012-working-hours-hr-only-logged.md) | Working days and hours belong to HR; every change to them or to employment type is logged append-only (`StaffChangeLog`) | Accepted |
| [0013](0013-school-wide-lists-assigned-to-branches.md) | Subjects, classes and tasks are school-wide, assigned to branches; a branch's own values live on the assignment row; the server resolves "the value at a branch" | Accepted (FB-14, not built) |
| [0014](0014-teacher-choices-per-branch.md) | What a teacher may teach is per branch; "Any" is stored, "Nothing allowed yet" is derived and never means "Any" | Accepted (FB-14, not built) |
| [0015](0015-school-lists-move-by-preview.md) | The move: tasks and choices at start-up; subjects / classes merged after a confirmed preview, planning view-only until then, one verified transaction | Accepted (FB-14, not built; extends 0009; two working defaults the user can still change) |
| [0016](0016-branch-removal-warned-atomic-recorded.md) | Removing a branch: warned, one transaction, recorded append-only (`BranchRemoval`); own admin endpoints | Accepted (FB-14, not built) |
| [0017](0017-task-categories-list-colour-from-category.md) | Task categories are a school-wide list (UUID ids, no DB foreign key, list-wide locks, delete = move + delete in one transaction); a task's colour is its category's, worked out on the server; a category is never behaviour | Accepted (FB-16, built v1.218.0; extended by 0021) |
| [0018](0018-staff-noticeboard-live-audience-one-seen-table.md) | Staff noticeboard: audience stored as a rule and worked out live on the server; one seen table for notices and school news; hard delete leaves a separate deletion record; edits carry a version (409 on a stale save) | Accepted (FB-19, built v1.221.0; on test in v1.224.0; extended by 0022) |
| [0019](0019-post-staff-notices-function-in-hr.md) | "Post staff notices" is an HR function (`HR_NOTICES_POST`); a custom role carrying it opens HRMS for the holder's team — risk accepted by the user | Accepted (FB-19, built v1.221.0; on test in v1.224.0) |
| [0020](0020-notice-categories-built-ins-by-marker.md) | Notice categories follow 0017; General and New students found by a unique `builtIn` marker, never by name; the allowed icon set on the server (the picker's order in the client); lock order category list → notice → seen; a delete's move touches only `categoryId` | Accepted (noticeboard §14, built v1.222.0–v1.224.0; on test with the board; extended by 0022) |
| [0021](0021-list-locks-repeatable-read-retry-deadlocks.md) | "Lock the whole list, then insert" stays at REPEATABLE READ and is run again on a deadlock (`retryOnDeadlock`) — never a lower isolation level | Accepted (built v1.222.0; task + notice categories) |
| [0022](0022-school-events-own-table-told-snapshot.md) | School events: own table and statuses (Planning → Confirmed → Postponed / Cancelled; past worked out on read); staff see only what they were told (`announced` / `changedFrom`); a telling change clears the event's seen rows (`itemKind` `EVENT`); version / 409; Events is the third built-in category (`EVENTS`); `OPERATION_EVENTS_MANAGE` in Operation | Accepted (FB-20, built 2026-12-01, not released; extends 0018 and 0020; Postponed superseded by 0025) |
| [0023](0023-event-reminders-claimed-by-conditional-update.md) | Event reminders: a job every 5 minutes sends them at 07:00 Malaysia time, each claimed by a conditional update on the event (`remindedWeekFor` / `remindedDayFor` = first day) in the same transaction as its bells; a telling bell on the day counts as that day's reminder | Accepted (FB-20, built 2026-12-01, not released) |
| [0024](0024-event-planning-tentative-month-stages.md) | Yearly event planning: `TENTATIVE` is a told status whose moves are silent (Changed, unread, no bell); overdue worked out on read; a month stored as first / last day + `monthOnly` (null days on the wire); Share all-or-nothing, one bell per person; stages a school-wide list (0017 / 0021) with no "Completed" row; one stage-move endpoint gated in the handler, no version bump; managers' notes have their own write and never reach a staff payload | Proposed (school-events §15; built v1.229.0; extends 0022; superseded in part by 0025) |
| [0025](0025-event-statuses-simplified.md) | School event statuses: Planning → Confirmed → Completed (worked out), or Cancelled; no Tentative, Share or Postponed (a moved date is a Changed edit); old rows moved once at start-up (Tentative → Planning, Postponed → Cancelled — real rows on the test site), then the enum narrowed; Confirm may carry the event's fields (one transaction, one bell) | Accepted (school-events §15.1; built on dev, not committed; supersedes parts of 0022 and 0024) |
| [0026](0026-event-plan-and-track-functions.md) | School events: Plan (`OPERATION_EVENTS_MANAGE`, kept) and Track (`OPERATION_EVENTS_TRACK`); a function may include another (`FUNCTION_INCLUDES`, expanded once in `rolesHeldBy`); `eventsAccessOf` / `visibleTo` drop Planning events from a tracker's every read | Accepted (school-events §15.2; built v1.230.0, not released; role editor's "included" display not built; extends 0002, 0022, 0024) |
| [0027](0027-reports-to-answered-on-every-create-flagged-never-moved.md) | Every staff record is made with Reports to answered (missing / `null` = Nobody / a person); one server check (`reportsToProblem` via `checkReportsTo`) on every create and edit route, current = `hasLeft`; "Needs a manager" worked out on read (`managerIssue`), never stored; a broken line is never moved by the system | Proposed (staff-records Part B, not built; extends 0003, follows 0004) |
| [0028](0028-talent-matrix-tags-by-section-name-hr-only-setting.md) | Talent matrix: sections tagged Performance / Values / Not counted by name per form family in one setting (`talent_matrix`), kept off `GET /api/settings` (PATCH 403) with its own `wholeSchoolHr()` endpoints; scores worked out on read with the one scoring copy (`weightedSectionTotal`); the server picks the box | Accepted (built 2026-12-06, not released; follows 0003, 0004; extended by 0029) |
| [0029](0029-talent-matrix-month-period.md) | Talent matrix: ticked forms and a one-month period — `?forms=<id>,<id>&period=latest\|year\|YYYY-MM` (what can't be used is dropped, never refused — a malformed period = latest; 400 only for a non-string value); the server lists the set-up forms and the ticked forms' `months` (`'YYYY-MM'`, same scope, never the asker, no limit back) and echoes the `forms` / `period` shown (unknown forms dropped, none left = the first; an unlisted month = latest); one place per person per form, never averaged across forms; not placed / staff list = people on the ticked forms (schedule or appraisal), `NOT_APPRAISED` / `NOT_SCORED` (`FORM_NOT_SET_UP` goes) | Accepted (built 2026-12-06, not released; extends 0028, replaces its legacy rule) |
| [0030](0030-talent-matrix-setting-saved-in-parts.md) | Talent matrix setting saved in parts: `PUT …/matrix-setting` = cut-offs + box names (nine names still required), `PUT …/matrix-setting/forms/:familyId` = one form's tags (no box requirement; exactly the form's names, else 409; 404 for a form not listed); merged on the server under a row lock (`retryOnDeadlock` + `FOR UPDATE`); per-form `formChanges` stamps; "new" once any form's tags are saved; not set up = names and a listed form, judged independently | Accepted (built 2026-12-06, not released; amends how 0028's setting is saved) |
| [0031](0031-set-aside-shown-in-my-pay.md) | My Pay shows one kind of money that isn't pay yet, the promotion set-aside: condition always beside it, never in a pay total, own self-only endpoint; off (`promotion_set_aside_on`) until an adviser has checked the terms | Proposed (promotion set-aside, not built; exception to 0007) |
| [0032](0032-set-aside-append-only-ledger.md) | A promotion set-aside is an append-only list of entries in whole sen, replayed to get its status and balance; ended months are recorded once, hourly and before any pay change; position read by effective date; nobody acts on their own | Proposed (promotion set-aside, not built; follows 0004, 0009) |
| [0033](0033-personal-tasks-own-table-line-above-reads-clashes-in-browser.md) | Personal tasks: own `PersonalTask` table outside the planner, a weekly pattern like a block (weekday + time, no dates), only inside the person's working hours (checked on every write), 20 a weekday; owner-only writes (`ownTeacher`), reads by self or anyone above in the line (`selfOrLineAbove`), never on the timetable response; clashes display-only, in the browser, against the published timetable; deleted when the person leaves | Accepted (built 2026-12-14, weekday version, not committed or released; follows 0003, 0009, 0010) |
| [0034](0034-plan-the-timetable-function.md) | Planning the timetable is the Operation function `OPERATION_TIMETABLE_PLAN` (Supervisor, Operations Manager, Principal), no longer the Tools module: `requireView` on the planner routes, `plannerOrHr()` where HR shares them; school-built Tools roles get it once; a planner gets a planning row of colleagues and changes only lunch, subjects and classes; who last published / scheduled / unpublished a timetable kept as one last-action group with a name snapshot | Accepted (built 2026-12-14, not committed or released; the one-time grant waits on the user's check of test / production; operations-planner BR-PLAN-47 to 59; extends 0002, follows 0026) |

## Template

```md
# NNNN. Title

- **Status:** Proposed | Accepted | Superseded by NNNN
- **Recorded:** YYYY-MM-DD

## Context
What problem or pressure led to this.

## Decision
What we do — specific enough to check code against.

## Consequences
What this makes easy, what it costs, what to watch for.

## Alternatives rejected
What else was considered, and why not.
```
