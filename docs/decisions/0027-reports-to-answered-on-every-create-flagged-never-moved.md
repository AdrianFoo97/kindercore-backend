# 0027. Every staff record is made with Reports to answered, checked by one server function; a broken line is flagged on read, never moved

- **Status:** Proposed
- **Recorded:** 2026-12-04
- **Note, 2026-12-18:** "Current" below is now one function, `isCurrentStaff` (`services/staffAccess.service.ts`), which
  `reportsTo.service.ts` uses. "The same rule as sign-in" holds only for the date: sign-in and the session check still
  test `hasLeft` alone, not `isActive` (`KNOWN-DEBT.md`, "Sign-in still decides 'left' by the Last Working Day alone").

## Context
A person's team is the reporting line (0003), so `Teacher.reportsToTeacherId` decides who sees their records. Three routes
make a staff record (`POST /api/planner/teachers`, `POST /api/candidates/:id/hire`, `POST /api/staff-joins/:id/approve`), and
none asked for a manager: new joiners started in nobody's team. The person rule (`personReportsToProblem`, BR-ORG-11) was
checked on edit only, the self / loop / exists check lived in the controller, and "the manager is still here" was checked
only in the browser. `requirements/staff-records.md` Part B (BR-STAFF-4 to 17).

## Decision
- **One server check** for a person's Reports to: pure `reportsToProblem()` in `services/orgStructure.logic.ts` (who may be
  chosen for the position, Nobody, current, exists, self, loop), fed by one loader in a service (`checkReportsTo`). Every
  write of `reportsToTeacherId` calls it: the three create routes (two of them through `createStaffRecord()`) and
  `PUT /api/planner/teachers/:id`. The browser keeps a mirror in `pages/settings/orgStructure.ts` for instant feedback only
  (as 0004 allows), with the same test cases.
- **Three answers on the wire:** key missing = not answered (refused on create), `null` = Nobody — top of the organisation
  (allowed only for someone in a Management department; never a default), a staff id = that person.
- **Current** = `isActive` and not `hasLeft(resignedAt)` (`services/staffAccess.service.ts`, Malaysian day): the same rule as
  sign-in. A person who hasn't started yet counts as current.
- **Refused = nothing made:** the check runs inside the create transaction before any insert, so a refusal leaves the
  candidate at Offer sent and the join request pending.
- **A broken line is never changed by the system.** "Needs a manager" (no manager outside Management, or the manager has
  left) is worked out on read by pure `managerIssue()` and sent on `GET /api/planner/teachers` to HR, for rows they see in
  full — never stored. A leaver's reports keep their saved line (they stay in the leaver's manager's team through the chain).

## Consequences
- Any new way of making a staff record or changing the line (bulk import, "move team to…") must call `checkReportsTo` — a
  route that skips it lets someone in with no team.
- Until the browser sends an answer, the server refuses to add staff: the create-route change and the screens ship together.
- `GET /api/planner/teachers` reads positions and departments as well, for HR callers only.
- Changes to the line aren't logged until the staff change log (FB-8, BR-STAFF-3).

## Alternatives rejected
- **Fill the manager in from the position's line** — a silent guess gets accepted unseen; two Supervisors need different teams.
- **Move a leaver's reports to the leaver's manager automatically** — changes who sees personal data without anyone deciding.
- **A stored "needs a manager" flag** — a second copy of the line that goes stale when a date passes.
- **An endpoint that returns the allowed managers** (no browser mirror) — one round trip per position change for a rule
  that already has a tested mirror; kept as the fallback if the two copies ever drift.
