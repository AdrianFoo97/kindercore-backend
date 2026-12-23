# KinderCore — Business requirements

> Maintained by the **`business-analyst` agent** (`.claude/agents/business-analyst.md`). One document per business area: what
> the business needs, the rules it runs by, and how we know it's done. The *how* (design) is in `../ARCHITECTURE.md` and
> `../decisions/`; the *proof* is the tests (each acceptance criterion should have one).

## Index

| Area | Document | Status |
|---|---|---|
| **Product backlog** — ideas, planned features, built-but-hidden features, recent releases | [BACKLOG.md](BACKLOG.md) | Living |
| Operations Planner & staff timetable | [operations-planner.md](operations-planner.md) | **Built; in production**: the Planner and staff timetable, the Details menu, task set-up, a planned task can't be deleted, who may plan (BR-PLAN-47 to 59), leavers out of the Planner. **On the test site (v1.250.0), not in production:** Staff to plan per person. **Agreed, not built:** BR-PLAN-33, 36, 41 to 44, 63 (3) and (4), 70, 72 and the planners' notice of 71; 37 to 40 partly (FB-111). **On the test site since 2026-12-22 (v1.263.0), not in production:** preferred days for a subject (BR-PLAN-78 to 89, FB-121). **Built on dev 2026-12-22, not committed or released:** what a teacher may teach and their lunch break are Operation's; HR doesn't see subjects (BR-PLAN-90 to 95, FB-123). **Built on dev 2026-12-22, not committed or released:** working days and hours shown read-only in the Planner; only HR sets them (BR-PLAN-96 to 99, FB-124); no Staff to plan button on the side bar. **Agreed 2026-12-22, not built:** the lunch break's length is HR's, its plan the planner's (BR-PLAN-100 to 106 and 111, FB-126). **Agreed 2026-12-22, not built:** Staff to plan lists the branch being planned (BR-PLAN-107 to 110, FB-127). **Agreed 2026-12-23, not built:** 15-minute steps everywhere (BR-PLAN-112 to 116, FB-134); a subject's allowed period, a hard rule (BR-PLAN-117 to 124, FB-135); pop-ups stay open after Save (BR-PLAN-125 to 128, FB-136). Open questions 7 to 10, 16, 32, 40 to 43 (40 to 43 with working answers) |
| Personal tasks on the staff timetable: staff add their own plans to Mine; clashes shown side by side; never changes the school's timetable | [personal-tasks.md](personal-tasks.md) | **Built (v1.234.0), in production since 2026-12-14.** A weekday and a time, shown every week (no dates); inside working hours only; managers in the reporting line see them read-only |
| School-wide subjects, classes and tasks, assigned to branches | [school-lists.md](school-lists.md) | Agreed, not built (2026-11-30); no open questions |
| Branches and their opening hours (Settings → Company → Branches) | [branches.md](branches.md) | **Built (v1.217.4), in production**, except the warning before saving (BR-BRANCH-10, 11; waits for BR-PLAN-36). No open questions |
| Task categories kept in Settings (name, colour; a task takes its category's colour) | [task-categories.md](task-categories.md) | **Built (v1.218.0; stripes on the staff app v1.219.0), in production** |
| Colours set by the system (subjects, task categories, teachers and placeholders; notice categories added 2026-12-01), with a Change colour button | [item-colours.md](item-colours.md) | **Partly built, in production:** task categories (v1.218.0) and notice categories (v1.223.0). Not built: subjects, the staff record, Change colour for placeholders. Q6 (edit form) a working default |
| Organisational structure: who each position reports to (Settings → Positions); a department with no head may report into Management | [org-structure.md](org-structure.md) | Built (v1.226.1), on production 2026-12-08. Open questions 6, 7 (not needed) |
| Staff records: who may change contract fields; who a new staff member reports to (asked on every way of adding staff); confirmation date and Career History durations; seniority wages increment due date; Seniority wages (allowance) | [staff-records.md](staff-records.md) | **Built (v1.232.0), on production 2026-12-08**, with gaps (§16): no Seniority wages due list (BR-STAFF-35); no change log (BR-STAFF-3, 18, 47, with FB-8); two bugs fixed 2026-12-08, in production (v1.234.0). No open questions |
| Staff onboarding: when each task is due (first day, weeks, months, a day number), a page for each joiner, My onboarding, overdue and reminders | [staff-onboarding.md](staff-onboarding.md) | **Agreed (2026-12-20), not built.** Pages for staff; student onboarding keeps its pop-up. Part 1: due times and pages. Part 2: reminders. HR's list also has "Before start" |
| Staff noticeboard (Notices tab in the staff app, in Career's place; posting by access function; school news shown on it too) | [staff-noticeboard.md](staff-noticeboard.md) | Built, on production: board and categories 2026-12-02 (v1.224.0); Events built-in category and board length 2026-12-08 (v1.233.1). Enrolment forms' first day and Announce to staff (BR-NB-70, 72 to 75) 2026-12-14 (v1.234.0). How long school news shows (§16) and the month's total (§17) 2026-12-15 (v1.237.0). **Agreed 2026-12-23, not built:** booked school visits on the board, date and time only (§18, BR-NB-88 to 96, FB-138); Q29, Q30 with working answers. Differences: §14.11 |
| School events for staff (Planning → Confirmed → Completed, Cancel; changed 2026-12-03, was Postponed; on the Notices board in a built-in Events category; Home "Coming up"; reminders) | [school-events.md](school-events.md) | **Built (v1.225.0 to v1.231.0), on production 2026-12-08.** No screen yet for Copy plan, managers' notes, or the stage in the staff app (§16). Open questions 13, 14 |
| Appraisal analysis: the **Talent matrix** (Performance × Values, nine named boxes; Settings → Talent matrix), the page's only view | [appraisal-analysis.md](appraisal-analysis.md) | **Built (v1.233.1), on production 2026-12-08** (Part B; ADR 0028). Part A (two sections on an X–Y grid, v1.216.0): **Retired** 2026-12-06, removed in v1.233.1. **Box numbers** (a ranking, 1 the best; BR-AA-65, AC-AA-61, 62) and the **move to the Analysis menu** (BR-AA-1, AC-AA-63): in production since 2026-12-14 (v1.234.0). No open questions |
| Appraisal forms: who a form is for. One live form per position; a draft holds nothing; a retired form keeps who it was for (Settings → Appraisal forms) | [appraisal-forms.md](appraisal-forms.md) | **Built (v1.244.0), in production since 2026-12-18.** BR-AF-1 to 11, AC-AF-1 to 8; no open questions. Moving appraisal schedules with a position is later (FB-107) |
| Promotion set-aside: money set aside for someone ready for promotion while there's no opening, paid in instalments once promoted | [promotion-set-aside.md](promotion-set-aside.md) | **Agreed (2026-12-08), not built.** No open questions; written terms to be checked before production (§14) |
| Subscriptions: selling KinderCore to other kindergarten owners by module (account → kindergartens → branches; core and add-ons; pricing; payment; grace, read-only, cancel and delete; PDPA; the user's school as customer number 1) | [subscriptions.md](subscriptions.md) | **Draft** (2026-12-14). Q1 to Q19 open; packaging, prices and payment are the BA's proposal; hosting is the architect's |
| Points, rewards and the Leaderboard for staff: hand grants, the reward catalogue, redeeming and delivering, monthly standings; a Rewards tile on Home and a Leaderboard tab ("Ranking") in the staff app | [points-rewards.md](points-rewards.md) | **Built; in production since 2026-12-18 (v1.249.0)**: the staff pages, granting and correcting, HR's Staff points and Rewards to deliver, RM values. **On the test site (v1.251.0), not in production:** only someone above a person in Reports-to, or an admin, changes their points; the Leaderboard tick on each staff record; Rewards as a card with four links. **Also on the test site since 2026-12-21, not in production:** photos on the Leaderboard (v1.252.0); earning rules and rewards on their own Settings pages (v1.253.0, §6.11); the Rewards page with what is waiting and received, and catalogue cards with Redeem (v1.254.0, §6.12); the list of core values (v1.255.0). **Built in v1.257.0, pushed to the test site 2026-12-21, not in production:** core values on earning rules and on How to earn, replacing Category (§6.13), and the two Settings lists redesigned (§6.16). **Also on the test site since 2026-12-21, not in production:** core values on a grant (v1.258.0, §6.13); a redeem at a price the person didn't see is refused (v1.259.0, BR-PTS-204). **Points requests for a colleague (§6.14):** sending and the request limit on the test site since 2026-12-21, not in production; deciding v1.263.0, on the test site since 2026-12-22, not in production. **Agreed 2026-12-20, not built:** My strengths (§6.15). Not built: points lapsing on the Last Working Day (BR-PTS-23). **Requests for yourself, where the earning rule allows it, with their own limit (§6.18, FB-131): Agreed 2026-12-23**, Q43 answered (b): a moment on My strengths. Open: Q6 (accountant; was due before production), Q11, Q18 to Q24, Q26 to Q34, Q36, Q40, Q44, each with a working default except Q24 |
| Profit sharing and annual bonus on staff Pay: the team's published pool for the quarter and the year on Pay → Pay Breakdown, and whether the person is included; no personal share; weight only | [pay-pools.md](pay-pools.md) | **Built on dev (v1.266.1), not released (FB-101).** BR-POOL-1 to 18, AC-POOL-1 to 12; no open questions. Home cards and the Benefits block stay hidden (FB-133). Before production: Finance publishes the ended 2026 months (§11) |
| Medical claims: HR records each staff member's claims against a limit (monthly, quarterly or yearly) in Settings, with an own limit per person; pay up to the limit; paid separately; staff see their own and what's left | [medical-claims.md](medical-claims.md) | **Agreed (2026-12-23), not built** (FB-137). BR-MED-1 to 33, AC-MED-1 to 24. Q1 to Q7 have working answers; Q1 (PDPA consent) and Q7 (accountant) ⚠ before production |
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
- **No advice or policy lines under form fields** (the user, 2026-12-23: "please don't use this kind of description"). A requirement may give a field its label and the reason it is off or can't be saved, never a line telling people what to write or what the policy is; limits show only as refusals; advice belongs with whoever decides. Exceptions only where the user chose one (e.g. the consent line, `points-rewards.md` BR-PTS-232; see BR-PTS-261).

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
