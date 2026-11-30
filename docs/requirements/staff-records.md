# Staff records — Requirements

- **Status:** Agreed. Only the "who may change contract fields" rules are written so far. BR-STAFF-1 is **built, not yet
  released** (2026-11-30); BR-STAFF-3 (logging) is agreed, not built.
- **Owner (business):** HR
- **Last updated:** 2026-11-30

## 1. Business context and goal
A staff record holds the person's contract terms: position and level, full- or part-time, working days and hours, and how
they're paid. These terms set pay, statutory contributions and profit share. **Goal:** only HR changes contract terms, so pay
can't be changed from a screen meant for something else (e.g. timetable planning).

## 2. Actors
| Actor | What they do here |
|---|---|
| HR (HR module, for the staff they look after) | Changes contract fields on the staff record |
| Admin | The same as HR |
| Planner (Tools module) | Plans timetables; may change only planning fields (see `operations-planner.md` BR-PLAN-18), never contract fields |

## 6. Business rules
| ID | Rule | Source |
|---|---|---|
| BR-STAFF-1 | A staff member's **employment type (full- or part-time)** can be changed only by HR with that person in scope, or an admin. It's a contract term, and part-time weights profit share, so changing it changes pay. Anyone else is refused, and nothing changes. **Built, not released.** | Security fix found in architecture review, recorded at the user's request 2026-11-30 |
| BR-STAFF-2 | A staff member's **working days and hours** follow the same rule (`operations-planner.md` BR-PLAN-31). | User 2026-11-30 |
| BR-STAFF-3 | **Every change to a staff member's employment type is logged** in the same change log as working days and hours (`operations-planner.md` BR-PLAN-33): whose record, who changed it, when (Malaysia time), and the value before and after. Entries can't be edited or deleted. Only HR and admins can read the log. **Agreed, not built** (built with the log, FB-8). | User 2026-11-30 |

## 7. Acceptance criteria
| ID | Given / When / Then | Rules |
|---|---|---|
| AC-STAFF-1 | Given a user without HR access to a staff member (e.g. Tools only), when they send a change to that person's employment type by any route, then it's refused with the reason and nothing changes. | 1 |
| AC-STAFF-2 | Given HR with that person in scope, or an admin, when they change the employment type, then it's saved. Re-sending the unchanged value is never refused. | 1 |
| AC-STAFF-3 | Given HR changes a staff member from full-time to part-time, then one log entry records the person, the HR user, the date and time, "full-time" before and "part-time" after. HR and admins can read it; the staff member and anyone else can't. | 3 |

## 8. Data, privacy and audit
Contract fields are staff personal data (PDPA ⚠) and some set pay. Changes to working days, hours and employment type go to
one change log (BR-PLAN-33, BR-STAFF-3; agreed, not built). Only HR and admins can read it.

## 12. Open questions
| # | Question | Options | Recommendation | Answer |
|---|---|---|---|---|
| 1 | Should changes to employment type (and other pay-setting contract fields) be logged like working hours (BR-PLAN-33)? | Yes · no | Yes, using the same log, readable by HR and admins only | **Yes**, same log — user, 2026-11-30 → BR-STAFF-3 |

## 13. Implementation notes (for developers)
`HR_ONLY_TEACHER_FIELDS` in `controllers/planner.controller.ts` (`employmentType`, and the working-hours fields); the check is
in `PUT /api/planner/teachers/:id`. Part-time weighting: `services/payroll.service.ts`.

## Change log
| Date | Change |
|---|---|
| 2026-11-30 | First version: employment type is HR-only (BR-STAFF-1, built, not released). |
| 2026-11-30 | The user agreed: employment-type changes are logged in the working-hours change log (BR-STAFF-3, AC-STAFF-3; agreed, not built). Open question 1 answered. |
