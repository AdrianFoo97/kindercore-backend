# KinderCore — Business requirements

> Maintained by the **`business-analyst` agent** (`.claude/agents/business-analyst.md`). One document per business area: what
> the business needs, the rules it runs by, and how we know it's done. The *how* (design) is in `../ARCHITECTURE.md` and
> `../decisions/`; the *proof* is the tests (each acceptance criterion should have one).

## Index

| Area | Document | Status |
|---|---|---|
| **Product backlog** — ideas, planned features, built-but-hidden features, recent releases | [BACKLOG.md](BACKLOG.md) | Living |
| Operations Planner & staff timetable | [operations-planner.md](operations-planner.md) | Built (v1.216.2). 2026-11-30 additions built but not released. BR-PLAN-31 to 44 agreed, not built. BR-PLAN-45, 46 (task setup in one place) built v1.218.0, on test, not yet production. Open questions 7–11, 16 |
| School-wide subjects, classes and tasks, assigned to branches | [school-lists.md](school-lists.md) | Agreed, not built (2026-11-30); no open questions |
| Branches and their opening hours (Settings → Company → Branches) | [branches.md](branches.md) | Agreed, not built (2026-11-30); no open questions |
| Task categories kept in Settings (name, colour; a task takes its category's colour) | [task-categories.md](task-categories.md) | Built (v1.218.0), on test, not yet production; BR-TCAT-18 stripes on the staff app built 2026-12-01, not yet committed |
| Colours set by the system (subjects, task categories, teachers and placeholders; notice categories added 2026-12-01), with a Change colour button | [item-colours.md](item-colours.md) | Agreed; task categories part built (v1.218.0, on test, not yet production); notice categories part built (v1.223.0, on `dev`, not yet on test); subjects, teachers, placeholders not built. Q6 (edit form) a working default |
| Organisational structure: who each position reports to (Settings → Positions); a department with no head may report into Management | [org-structure.md](org-structure.md) | Agreed 2026-12-02 (main session on the user's "yes"; edge cases decided, user may revise); BR-ORG-1 to 5, 11 as built; BR-ORG-6 to 10 not built. Open questions 6, 7 (not needed to build) |
| Staff records: who may change contract fields; who a new staff member reports to (asked on every way of adding staff); confirmation date and Career History durations; seniority wages increment due date; Seniority wages (allowance) | [staff-records.md](staff-records.md) | Part A agreed; BR-STAFF-1 built, not released; BR-STAFF-3 not built. Part B (BR-STAFF-4 to 18, reporting line on new staff): Agreed 2026-12-04, not built; no open questions (BR-STAFF-18 logging built later with FB-8). Part C (§14, confirmation date; durations in Career History, BR-STAFF-19 to 28): Agreed 2026-12-04, not built. §14.6 seniority wages increment due date (BR-STAFF-29 to 37): Agreed 2026-12-04, not built. §15 Seniority wages, an allowance raised by each increment, basic never changes (BR-STAFF-38 to 50): Agreed 2026-12-04, not built; no open questions |
| Staff noticeboard (Notices tab in the staff app, in Career's place; posting by access function; school news shown on it too) | [staff-noticeboard.md](staff-noticeboard.md) | Built (v1.221.0), committed on `dev`, not yet on test. §14 Notice categories and the board filter: Built (v1.222.0 to v1.224.0; staff screens in review), ships to test with the board; two differences reported (§14.11). BR-NB-62 (Events becomes built in, for school events) Built (on dev, not yet on test) 2026-12-01 |
| School events for staff (Planning → Confirmed → Completed, Cancel; changed 2026-12-03, was Postponed; on the Notices board in a built-in Events category; Home "Coming up"; reminders) | [school-events.md](school-events.md) | Built 2026-12-01 (v1.225.0 to v1.228.0), on the test site 2026-12-03, not yet on production; agreed by the main session on the user's standing instruction, the user may revise. §15 yearly event planning (month-only placeholders, stages, Upcoming / Planning tabs, copy plan, notes) and §15.1 statuses simplified (Tentative and Postponed removed): Agreed 2026-12-03 by the user, not built; open questions 13, 14. §15.1 built on dev 2026-12-03 (not yet committed). §15.2 two pages (Event Planning, Upcoming Events) with two access functions, Set date / Confirm pop-ups: Agreed 2026-12-03, not built |
| Appraisal analysis: the **Talent matrix** (Performance × Values, nine named boxes; Settings → Talent matrix), the page's only view | [appraisal-analysis.md](appraisal-analysis.md) | Part A (two sections on an X–Y grid, v1.216.0): **Retired** 2026-12-06 at the user's request; removed in the build, not yet released (page and menu now "Talent matrix"). Part B Talent matrix: **Built** 2026-12-06 (built, reviewed and tested, not yet committed; the only view, no switch, built, not yet released; no default box names; open questions 1 to 9 closed on the recommended answers, the user may change them; BR-AA-11 to 48, AC-AA-1 to 43; ADR 0028). Staff filter (BR-AA-45 to 48): built 2026-12-06, not yet released; open question 11 answered: several people. No settings link in the page header (BR-AA-49, AC-AA-44): built 2026-12-06, not yet released. **Month period and the Form dropdown** (one Period dropdown with months; a Form dropdown, several forms tickable, no "All forms", one place per person per form; BR-AA-50 to 53, 55 to 60, AC-AA-45 to 56; BR-AA-27 and 54 retired): agreed 2026-12-06, not built. Open questions: none (10 overtaken, 12 answered 2026-12-06) |
| The ECE business and its rules — sector, money, children, staff, data, how KinderCore models it | [DOMAIN.md](DOMAIN.md) | Living |
| Terms used across the app | [GLOSSARY.md](GLOSSARY.md) | Living |

Statuses: **Draft** (open questions remain) → **Agreed** (user confirmed; ready to build) → **Built (vX.Y.Z)** (matches what
shipped) → **Superseded** (replaced by another document).

## Conventions
- File per area: `requirements/<area>.md` (kebab-case). Add it to the index above.
- Business rules are numbered `BR-<AREA>-<n>` (e.g. `BR-PLAN-7`) and never renumbered — a removed rule is struck through and
  marked removed, so references stay valid. Acceptance criteria are `AC-<AREA>-<n>`.
- Each rule says where it came from: *User (date)*, *As built*, or *Law / practice* (named).
- Actors are access roles, functions or the reporting line — never a job title or a named person.
- No real personal data in examples.

## Template

```md
# <Area> — Requirements

- **Status:** Draft | Agreed | Built (vX.Y.Z) | Superseded by <doc>
- **Owner (business):** <role who decides, e.g. Principal / HR>
- **Last updated:** YYYY-MM-DD

## 1. Business context and goal
The problem, who has it, what it costs today, what success looks like (measurable where possible).

## 2. Actors
| Actor (access role / function / reporting line) | What they do here |

## 3. Scope
**In:** … **Out / later:** …

## 4. User stories
- As a <actor>, I want <need> so that <benefit>.

## 5. Use cases
### UC-<AREA>-1 <name>
Actor · Preconditions · Main flow (numbered) · Alternative / error flows · Result

## 6. Business rules
| ID | Rule | Source |

## 7. Acceptance criteria
| ID | Given / When / Then | Rules |

## 8. Data, privacy and audit
What's recorded, who may see it, retention, PDPA notes, what's logged.

## 9. Notifications and reports

## 10. Non-functional needs
Access, volume, performance, availability, accessibility.

## 11. Edge cases

## 12. Open questions
| # | Question | Options | Recommendation | Answer (date) |

## 13. Implementation notes (for developers)
Pointers to code / endpoints / decision records — the only section with technical detail.

## Change log
| Date | Change |
```
