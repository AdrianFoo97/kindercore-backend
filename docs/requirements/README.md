# KinderCore — Business requirements

> Maintained by the **`business-analyst` agent** (`.claude/agents/business-analyst.md`). One document per business area: what
> the business needs, the rules it runs by, and how we know it's done. The *how* (design) is in `../ARCHITECTURE.md` and
> `../decisions/`; the *proof* is the tests (each acceptance criterion should have one).

## Index

| Area | Document | Status |
|---|---|---|
| **Product backlog** — ideas, planned features, built-but-hidden features, recent releases | [BACKLOG.md](BACKLOG.md) | Living |
| Operations Planner & staff timetable | [operations-planner.md](operations-planner.md) | Built (v1.216.2). 2026-11-30 additions built but not released. BR-PLAN-31 to 44 agreed, not built. BR-PLAN-45, 46 (task setup in one place) built v1.218.0, on test, not yet production. Open questions 7–11, 16. **Who may plan (BR-PLAN-47 to 59): Agreed 2026-12-14, not built**, a "Plan the timetable" function for the Supervisor, Operations Manager and Principal roles, and who published is recorded and shown; open question 21 has a working answer. **Who is planned (BR-PLAN-60 to 76): Agreed 2026-12-17; first slice built (v1.243.0), on test and in production** (BR-PLAN-69, 70, 72 and the planners' last-day notice not built): leavers out of the Planner and Auto-plan (Q24 answered by the user 2026-12-17: (a) "Show it", planners see a future leaver's last day). **Changing 2026-12-18 (Agreed, not built):** Staff to plan becomes a Planned / Not planned tick per person, in a pop-up in the Planner editor, replacing the position ticks in Settings; Q28 and Q31 answered by the user, Q29 and Q30 working answers |
| Personal tasks on the staff timetable: staff add their own plans to Mine; clashes shown side by side; never changes the school's timetable | [personal-tasks.md](personal-tasks.md) | **Agreed** (2026-12-09, changed by the user the same day), not built. A weekday and a time, shown every week (no dates); inside working hours only; managers in the reporting line see them read-only |
| School-wide subjects, classes and tasks, assigned to branches | [school-lists.md](school-lists.md) | Agreed, not built (2026-11-30); no open questions |
| Branches and their opening hours (Settings → Company → Branches) | [branches.md](branches.md) | Agreed, not built (2026-11-30); no open questions |
| Task categories kept in Settings (name, colour; a task takes its category's colour) | [task-categories.md](task-categories.md) | Built (v1.218.0), on test, not yet production; BR-TCAT-18 stripes on the staff app built 2026-12-01, not yet committed |
| Colours set by the system (subjects, task categories, teachers and placeholders; notice categories added 2026-12-01), with a Change colour button | [item-colours.md](item-colours.md) | Agreed; task categories part built (v1.218.0, on test, not yet production); notice categories part built (v1.223.0, on `dev`, not yet on test); subjects, teachers, placeholders not built. Q6 (edit form) a working default |
| Organisational structure: who each position reports to (Settings → Positions); a department with no head may report into Management | [org-structure.md](org-structure.md) | Built (v1.226.1), on production 2026-12-08. Open questions 6, 7 (not needed) |
| Staff records: who may change contract fields; who a new staff member reports to (asked on every way of adding staff); confirmation date and Career History durations; seniority wages increment due date; Seniority wages (allowance) | [staff-records.md](staff-records.md) | **Built (v1.232.0), on production 2026-12-08**, with gaps (§16): no Seniority wages due list (BR-STAFF-35); no change log (BR-STAFF-3, 18, 47, with FB-8); two bugs fixed 2026-12-08, not released. No open questions |
| Staff noticeboard (Notices tab in the staff app, in Career's place; posting by access function; school news shown on it too) | [staff-noticeboard.md](staff-noticeboard.md) | Built, on production: board and categories 2026-12-02 (v1.224.0); Events built-in category and board length 2026-12-08 (v1.233.1). Enrolment forms' first day and Announce to staff (BR-NB-70, 72 to 75): in the build. How long school news shows, set in Settings (§16): Agreed, built 2026-12-15, in review, not released. The month's total on enrolment posts (§17): Agreed 2026-12-15, being built. No open questions. Differences: §14.11 |
| School events for staff (Planning → Confirmed → Completed, Cancel; changed 2026-12-03, was Postponed; on the Notices board in a built-in Events category; Home "Coming up"; reminders) | [school-events.md](school-events.md) | **Built (v1.225.0 to v1.231.0), on production 2026-12-08.** No screen yet for Copy plan, managers' notes, or the stage in the staff app (§16). Open questions 13, 14 |
| Appraisal analysis: the **Talent matrix** (Performance × Values, nine named boxes; Settings → Talent matrix), the page's only view | [appraisal-analysis.md](appraisal-analysis.md) | **Built (v1.233.1), on production 2026-12-08** (Part B; ADR 0028). Part A (two sections on an X–Y grid, v1.216.0): **Retired** 2026-12-06, removed in v1.233.1. **Box numbers** (a ranking, 1 the best; BR-AA-65, AC-AA-61, 62) and the **move to the Analysis menu** (BR-AA-1, AC-AA-63): built 2026-12-08, not yet released. No open questions |
| Appraisal forms: who a form is for. One live form per position; a draft holds nothing; a retired form keeps who it was for (Settings → Appraisal forms) | [appraisal-forms.md](appraisal-forms.md) | **Agreed (2026-12-17), being built.** BR-AF-1 to 11, AC-AF-1 to 8; no open questions. Moving appraisal schedules with a position is later (FB-107) |
| Promotion set-aside: money set aside for someone ready for promotion while there's no opening, paid in instalments once promoted | [promotion-set-aside.md](promotion-set-aside.md) | **Agreed (2026-12-08), not built.** No open questions; written terms to be checked before production (§14) |
| Subscriptions: selling KinderCore to other kindergarten owners by module (account → kindergartens → branches; core and add-ons; pricing; payment; grace, read-only, cancel and delete; PDPA; the user's school as customer number 1) | [subscriptions.md](subscriptions.md) | **Draft** (2026-12-14). Q1 to Q19 open; packaging, prices and payment are the BA's proposal; hosting is the architect's |
| Points, rewards and the Leaderboard for staff: hand grants, the reward catalogue, redeeming and delivering, monthly standings; a Rewards tile on Home and a Leaderboard tab in the staff app | [points-rewards.md](points-rewards.md) | **Agreed** (2026-12-16). Built (v1.158.0) but hidden; release in progress (FB-102). Rewards a Home tile, Leaderboard a tab; top 5 + own place; "Grant points" function; only the owner spends; HR cancels undelivered redemptions; Rewards page: active rewards above [All rewards \| Past rewards \| Point history]. Released only with the grant screen and HR's redemptions list. Open: Q6 (accountant, before production), Q11 (doesn't block), Q18 (who reads a cancel reason), Q19, and Q20 to Q25 (2026-12-18: HR screens' naming, menu count, Delivered filter, leaver toggle, whether removing a record ends sign-in at once, release order of HR's screens), each with a working default except Q24 and Q25. Reward goal removed (2026-12-16). Being built in pieces: dummy points, B7 cancelling, B8 who wrote each history row, the Rewards page layout and B9 RM value committed; **HR's screens (B10, B11, F1 Staff points, F2 Rewards to deliver, F3 the "To deliver" card) built 2026-12-18, not yet committed**. **Changed 2026-12-18 (Agreed; built 2026-12-18, not yet committed, tests pending; §6.10, BR-PTS-113 to 131):** only someone above a person in their Reports-to chain, or an admin, grants, deducts or corrects their points; who is on the Leaderboard is a tick on each staff record (whole-school HR), with a one-time carry-over; no "who is included" note; the team total on This month only. Open Q26 to Q31, each with a working default |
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
