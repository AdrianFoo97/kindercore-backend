# 0012. Working days and hours belong to HR, and every change is logged append-only (employment type too)

- **Status:** Accepted
- **Recorded:** 2026-11-30
- **Progress (2026-11-30):** the gate has landed. `WORK_HOURS_FIELDS` are in `HR_ONLY_TEACHER_FIELDS` (`planner.controller.ts`),
  so Tools-only users get 403, and lists are compared by content, so a re-sent unchanged list isn't refused. The Details menu no
  longer edits these fields. **Still to come:** the `canSetHours` flag, read-only hours on Edit Teacher / Settings → Timetable,
  and the `StaffChangeLog` (table, service, history endpoint), which logs working hours and employment type.
- **Amended (2026-11-30, user):** employment-type changes go in the same log (below). `employmentType` has been HR-only since
  2026-11-30.

## Context
A staff member's working days and hours (`Teacher.workDays`, `workStartMinute`, `workEndMinute`) are contract terms. They also
set hourly pay (`payroll.service.ts` `computeTeacherSalary`), and with it EPF / SOCSO / EIS. Today `PUT
/api/planner/teachers/:id` admits HR **or** Tools, and these fields aren't in `HR_ONLY_TEACHER_FIELDS`, so anyone who can plan
can change them. Nothing records changes to staff fields. The access log records reads only, and its old rows are cleaned up
at start-up. The user agreed BR-PLAN-31 to 33.

## Decision
- **Only someone with HR access to that person may change their working days or hours.** That means the HR module with the
  person in their `staffScopeFor` scope (admins pass). The one check lives in `updateTeacher`. It compares by value
  (normalised days, start, end), so a form that re-sends unchanged values isn't refused. The create paths (`POST
  /planner/teachers`, Recruitment → Hire, HR → New Staff → Approve) are already Whole-school HR. Placeholder teachers aren't
  covered: they aren't employees (open question 11 (a)).
- **The server tells the browser whether the caller may set them** (`canSetHours` on each full row of `GET
  /api/planner/teachers`). Every screen (Details menu, Edit Teacher, Settings → Timetable) shows them read-only from that flag.
  The browser has no copy of the scope rule.
- **Every change is logged, the first value included.** Each change adds one row to `StaffChangeLog`, in the same transaction
  as the change. The row holds:
  - whose record (`teacherId`) and what changed (`what`): `'work_hours'` or `'employment_type'`;
  - the value before and after, as JSON: `{ days, start, end }` for working hours, the type (e.g. `"part-time"`) for
    employment type (`before` is null for the first value);
  - who changed it (user id, plus their name at the time) and from where (`source`);
  - when (`changedAt`, stored in UTC and shown in Malaysia time).

  One service writes it (`services/staffChangeLog.service.ts`). Every path that sets working hours or employment type calls
  it: `updateTeacher`, `createTeacher` and `createStaffRecord` (used by hire and join).
- **Employment type is logged the same way** (user, 2026-11-30; BR-PLAN-33, `staff-records.md` BR-STAFF-3). It's HR-only
  (`HR_ONLY_TEACHER_FIELDS`), because part-time changes profit-share weighting (`payroll.service.ts`). Same table, same
  append-only rule and keep-period, same readers (HR with access to that person, and admins). The history endpoint returns
  both kinds.
- **The log is append-only.** No endpoint updates or deletes a row, and no foreign key cascades onto the table. Staff are
  soft-deleted, so their history stays. Reading it is `GET /api/teachers/:teacherId/work-hours-history` behind `teamMember()`:
  HR with access to that person, and admins. **The person themselves can't read it** (user, open question 12). It's shown on
  the staff record (Edit Teacher) only.
- **It's kept as long as payroll records** (user, open question 12). There's no purge job: rows are kept until the period is
  confirmed (commonly 7 years for tax, LHDN ⚠). A purge, when added, deletes only rows older than that period. It's the one
  allowed exception to "never deleted", and must be recorded here.

## Consequences
- A planner with Tools access but no HR access can't fix a teacher with no working hours any more. The Planner sends them to HR.
- **Any new code path that writes working hours or employment type must call the log.** An integration test covers every known path. Review checks
  new ones.
- The log adds a write to each hours change. A failed log write fails the change, so the two never disagree.
- `what` lets another HR-only field be logged later without a new table. Adding one is a decision: update this record.
- The log holds staff personal data (PDPA). It's read only through the gated endpoint and never sent in staff lists, nor to
  the staff app.
- An HR user whose scope doesn't include themselves can't read their own log (`teamMember()` has no self rule). That's
  intended.

## Alternatives rejected
- **MySQL triggers on `Teacher`.** They log every column (noise), can't record *who* made a change, and get in the way of the
  test database rebuild (`schema.sql`) and the test wipe tools.
- **Use the access log.** It's for reads, and its old rows are deleted at start-up, so it isn't append-only.
- **Gate hourly-paid staff only, or give the Planner its own "available for planning" window.** The user chose HR-only for
  everyone (open question 3, options (c) and (d) rejected).
- **Work the HR scope out in the browser.** That would be a second copy of `staffScopeFor`. The server sends the answer instead.
