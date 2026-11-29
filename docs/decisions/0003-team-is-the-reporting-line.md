# 0003. A "team" is the reporting line

- **Status:** Accepted
- **Recorded:** 2026-11-29

## Context
Supervisors and team leads need to see and act on *their* people's records (appraisals, training, points,
timetables) — but not everyone's. "Their people" needs one definition the whole app shares.

## Decision
- Each staff member may report to someone: `Teacher.reportsToTeacherId` (suggested from the position's
  `reportsToPositionId`, editable per person by HR).
- **Someone's team = everyone below them in the reporting line, directly or further down** —
  `teamOf()` in `services/appraisalScoring.service.ts` (one copy; it stops on loops).
- HR records: `selfOrTeam()` / `teamMember()` (HR module, scoped to the team); the function `HR_SEE_ALL_STAFF`
  widens it to everyone (`staffScopeFor()`).
- Non-HR views of a team member (e.g. their published timetable): `selfOrLineManager()` — yourself, anyone
  above in the line, planners (Tools), whole-school HR, admins. No HR module needed.
- Seeing *upwards* (your own manager's records) is never allowed by the line.

## Consequences
- One reporting change in HR updates every team view at once.
- Wrong or missing "reports to" data means a supervisor sees nobody — HR must keep it current.
- `teamOf()` reads all staff each time; fine at this size, worth caching if staff numbers grow a lot.

## Alternatives rejected
- **Team by position or department** — doesn't match how people are actually managed.
- **Separately maintained team lists** — a second source of truth that drifts from the reporting line.
