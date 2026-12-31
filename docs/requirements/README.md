# KinderCore — Business requirements

> Maintained by the **`business-analyst` agent** (`.claude/agents/business-analyst.md`). One document per business area: what
> the business needs, the rules it runs by, and how we know it's done. The *how* (design) is in `../ARCHITECTURE.md` and
> `../decisions/`; the *proof* is the tests (each acceptance criterion should have one).

## Index

| Area | Document | Status |
|---|---|---|
| **Product backlog** — ideas, planned features, built-but-hidden features, recent releases | [BACKLOG.md](BACKLOG.md) | Living |
| Operations Planner & staff timetable | [operations-planner.md](operations-planner.md) |**Built; in production** (v1.265.x, since 2026-12-23): the Planner and staff timetable, the Details menu, task set-up, a planned task can't be deleted, who may plan (BR-PLAN-47 to 59), leavers out of the Planner, Staff to plan per person and by branch (FB-127), preferred days (FB-121), the teaching set-up is Operation's (FB-123), working days and hours HR's (FB-124), the lunch break (FB-126). **On the test site since 2026-12-24 (v1.267.0), not in production:** 15-minute steps (FB-134), a subject's allowed period (FB-135), pop-ups stay open after Save (FB-136). **Built on dev 2026-12-24, not committed:** the Details → Subjects and Teachers redesign (two columns). **Built on dev 2026-12-27, not released:** on a phone the staff Timetable shows the Schedule, a calendar day (BR-PLAN-28, AC-PLAN-167); Home's Next up had no "Then …" line (BR-PLAN-29, 2026-12-28); the card itself is removed on dev 2026-12-31 at the user's request, not released (BR-PLAN-29 retired). **Agreed, not built:** BR-PLAN-33, 36, 41 to 44, 63 (3) and (4), 70, 72 and the planners' notice of 71; 37 to 40 partly (FB-111). **Shadowing (§14, BR-PLAN-130 to 148, AC-PLAN-168 to 183, FB-157): agreed 2026-12-30; built on dev 2026-12-30, not released (next push to test, 1.269.x); changed 2026-12-30 to a Shadowing choice in the Timetable's dropdown showing the colleague's lessons alone (Q47 answered), designed, not built.** Non-negotiables box added 2026-12-30. Open questions 7 to 10, 16, 32, 40 to 43 and 45 (40 to 43 and 45 with working answers; 44 and 46 answered 2026-12-30) |
| Personal tasks on the staff timetable: staff add their own plans to Mine; clashes shown side by side; never changes the school's timetable | [personal-tasks.md](personal-tasks.md) | **Built (v1.234.0), in production since 2026-12-14.** A weekday and a time, shown every week (no dates); inside working hours only; managers in the reporting line see them read-only. *Changed 2026-12-27 and 2026-12-28 (user), built on dev, not released:* on a phone, your own Mine has a Schedule \| Planner switch (Schedule: a calendar day, no Add; Planner: free time and "+ Add task"); no floating "+"; the task form is a centred pop-up (BR-PTASK-21, AC-PTASK-33 to 38) |
| School-wide subjects, classes and tasks, assigned to branches | [school-lists.md](school-lists.md) | Agreed, not built (2026-11-30); no open questions |
| Branches and their opening hours (Settings → Company → Branches) | [branches.md](branches.md) | **Built (v1.217.4), in production**, except the warning before saving (BR-BRANCH-10, 11; waits for BR-PLAN-36). No open questions |
| Task categories kept in Settings (name, colour; a task takes its category's colour) | [task-categories.md](task-categories.md) | **Built (v1.218.0; stripes on the staff app v1.219.0), in production** |
| Colours set by the system (subjects, task categories, teachers and placeholders; notice categories added 2026-12-01), with a Change colour button | [item-colours.md](item-colours.md) | **Partly built, in production:** task categories (v1.218.0) and notice categories (v1.223.0). Not built: subjects, the staff record, Change colour for placeholders. Q6 (edit form) a working default |
| Organisational structure: who each position reports to (Settings → Positions); a department with no head may report into Management | [org-structure.md](org-structure.md) | Built (v1.226.1), on production 2026-12-08. Open questions 6, 7 (not needed) |
| Staff records: who may change contract fields; who a new staff member reports to (asked on every way of adding staff); confirmation date and Career History durations; seniority wages increment due date; Seniority wages (allowance) | [staff-records.md](staff-records.md) | **Built (v1.232.0), on production 2026-12-08**; *View Staff App for admins (§18, BR-STAFF-54 to 61; ADR 0067): read-only, as the person, every view logged; committed on dev in v1.268.2, not released; open: V1*; with gaps (§16): no Seniority wages due list (BR-STAFF-35); no change log (BR-STAFF-3, 18, 47, with FB-8); two bugs fixed 2026-12-08, in production (v1.234.0). No open questions. **One Edit page, Personal and Operations together, one Save (§17, FB-143): agreed 2026-12-24; released in the 1.268.0 batch (on the production branch, checked 2026-12-30).** **My icon on the Home identity card (§19, FB-156): Retired 2026-12-31 by the user (had been released in 1.269.0, on test and production).** BR-STAFF-63 to 70, AC-STAFF-50 to 55 retired; now BR-STAFF-71 to 73, AC-STAFF-56, 57 (no icon row on My Profile, no personal or decorative icon on Home), not built yet |
| Staff onboarding: when each task is due (first day, weeks, months, a day number), a page for each joiner, My onboarding, overdue and reminders | [staff-onboarding.md](staff-onboarding.md) | **Part 1 built (v1.265.0), in production since 2026-12-23**: due times, HR's page per joiner, My onboarding; student onboarding keeps its pop-up. **Part 2, reminders: agreed, not built.** **Onboarding as a tab of My training (FB-142): agreed 2026-12-24, not built.** **Flexible due times, a unit and a number (FB-141): agreed 2026-12-24, not built.** No open questions |
| Staff noticeboard (Notices tab in the staff app, in Career's place; posting by access function; school news shown on it too) | [staff-noticeboard.md](staff-noticeboard.md) |Built, on production: board and categories 2026-12-02 (v1.224.0); Events built-in category and board length 2026-12-08 (v1.233.1). Enrolment forms' first day and Announce to staff (BR-NB-70, 72 to 75) 2026-12-14 (v1.234.0). How long school news shows (§16) and the month's total (§17) 2026-12-15 (v1.237.0). **On the test site since 2026-12-24 (v1.267.0), not in production:** booked school visits on the board, date and time only (§18, BR-NB-88 to 96, FB-138); Q29, Q30 with working answers. Differences: §14.11. **Agreed 2026-12-30; built on dev 2026-12-30, not released:** new enrolments pinned 3 days then kept in Latest, the next 2 events pinned after HR's pinned notices, Home's Upcoming events card gone (§19, FB-153); system-only categories (HR's notices all "Announcement"), a Settings switch per kind of system notice, and a Team pool row for the latest published month (§20, §21, FB-154): **built on dev 2026-12-30, not released**; how long things stay in Latest, then Past notices, Team pool rows in Past included (§22): **built on dev 2026-12-30, not released**; an optional "Effective from" date on HR notices (§23): **built on dev, not released**; Q32, Q33 answered |
| School events for staff (Planning → Confirmed → Completed, Cancel; changed 2026-12-03, was Postponed; on the Notices board in a built-in Events category; Home "Coming up"; reminders) | [school-events.md](school-events.md) | **Built (v1.225.0 to v1.231.0), on production 2026-12-08.** No screen yet for Copy plan, managers' notes, or the stage in the staff app (§16). Open questions 13, 14 |
| Appraisal analysis: the **Talent matrix** (Performance × Values, nine named boxes; Settings → Talent matrix), the page's only view | [appraisal-analysis.md](appraisal-analysis.md) | **Built (v1.233.1), on production 2026-12-08** (Part B; ADR 0028). Part A (two sections on an X–Y grid, v1.216.0): **Retired** 2026-12-06, removed in v1.233.1. **Box numbers** (a ranking, 1 the best; BR-AA-65, AC-AA-61, 62) and the **move to the Analysis menu** (BR-AA-1, AC-AA-63): in production since 2026-12-14 (v1.234.0). No open questions |
| Appraisal forms: who a form is for. One live form per position; a draft holds nothing; a retired form keeps who it was for (Settings → Appraisal forms) | [appraisal-forms.md](appraisal-forms.md) | **Built (v1.244.0), in production since 2026-12-18.** BR-AF-1 to 11, AC-AF-1 to 8; no open questions. Moving appraisal schedules with a position is later (FB-107) |
| Promotion set-aside: money set aside for someone ready for promotion while there's no opening, paid in instalments once promoted | [promotion-set-aside.md](promotion-set-aside.md) | **Agreed (2026-12-08), not built.** No open questions; written terms to be checked before production (§14) |
| Subscriptions: selling KinderCore to other kindergarten owners by module (account → kindergartens → branches; core and add-ons; pricing; payment; grace, read-only, cancel and delete; PDPA; the user's school as customer number 1) | [subscriptions.md](subscriptions.md) | **Draft** (2026-12-14). Q1 to Q19 open; packaging, prices and payment are the BA's proposal; hosting is the architect's |
| Points, rewards and the Leaderboard for staff: hand grants, the reward catalogue, redeeming and delivering, monthly standings; a Rewards tile on Home and a Leaderboard tab ("Ranking") in the staff app | [points-rewards.md](points-rewards.md) |**Built; in production since 2026-12-23 (v1.265.1)**: everything up to v1.265.1, i.e. the staff pages, granting and correcting through Reports-to, the Leaderboard and its tick, photos, HR's Staff points and Rewards to deliver, RM values, the Rewards page and catalogue cards, core values on earning rules and grants, points requests for a colleague and deciding them, one confirm counts once, My strengths. **On the test site, not in production:** the Home strengths row (v1.265.2); two lines off the request form, no "more to", the Home request shortcut FB-129 (v1.265.3); photos, videos and PDFs on a request FB-130, requests for yourself FB-131, core value icons FB-132 (v1.266.0; the larger set of 62 agreed 2026-12-28, being built). Not built: points lapsing on the Last Working Day (BR-PTS-23). Open: Q6 (accountant; overdue), Q11, Q18 to Q24, Q26 to Q34, Q36, Q40, Q44, each with a working default except Q24 (Q46 and Q47 answered 2026-12-28); Q45 (stop sending `knownFor` to the Leaderboard) for the architect. **On the test site, not in production (v1.268.0):** the Leaderboard's top 4 and "N more pts to move up" (BR-PTS-42, 280). **Built on dev, not released (2026-12-27):** the Leaderboard shows no core value, a crown on 1st (BR-PTS-279, AC-PTS-313). **Using a received reward (§6.21, FB-3): built, in production (the 1.268.0 batch), written up 2026-12-30.** **Agreed 2026-12-30, not built (FB-152):** ready to use at once, rewards that need a receipt (paid back up to their RM value, HR's To pay list) and Needs HR's OK to use (§6.22 to 6.24, BR-PTS-304 to 337, AC-PTS-333 to 370; Q48, Q49 answered) |
| In-house staff competitions: announce, staff vote, HR confirms the winners, points granted | [competitions.md](competitions.md) | **Draft (outline agreed 2026-12-30), not built.** BR-COMP-1 to 23, AC-COMP-1 to 15. Board category Competitions, under a Settings switch (`staff-noticeboard.md` BR-NB-117) |
| Company profile: the vision, missions and core values on Settings → Company, with Chinese text, mission titles and icons | [company-profile.md](company-profile.md) | **Agreed 2026-12-29, being built (1.268.9).** BR-CO-1 to 7, AC-CO-1 to 5; core values in `points-rewards.md` §6.13b. **§14, the staff "Our culture" page (from Home's Around school) and the banner photo uploaded in Settings → Company: agreed 2026-12-30; built on dev 2026-12-30, not released (FB-148).** BR-CO-8 to 21, AC-CO-6 to 13; Q6 with a working answer |
| Grow my pay: Settings → Grow my pay shows / hides and sets the words and numbers of the six "Ways your earnings can grow" cards on staff Pay | [grow-my-pay.md](grow-my-pay.md) | **Agreed 2026-12-28, being built.** BR-GMP-1 to 23, AC-GMP-1 to 18 (20 to 23 added 2026-12-29, built on dev). Q1 and Q2 answered 2026-12-28 (supervisor approval switch starts off) |
| Profit sharing and annual bonus on staff Pay: the team's published pool for the quarter and the year on Pay → Pay Breakdown, and whether the person is included; no personal share; weight only | [pay-pools.md](pay-pools.md) |**Built, on the test site since 2026-12-23 (v1.266.1), not in production (FB-101).** BR-POOL-1 to 41 (§6.3 publishing, agreed 2026-12-29, not built), AC-POOL-1 to 31; a minimum average appraisal shown on the pool pages, display only (FB-145, agreed 2026-12-24, not built). Home cards and the Benefits block stay hidden (FB-133). Before production: Finance publishes the ended 2026 months (§11). **Switching quarter, the last 4 (FB-144): agreed 2026-12-24, not built**; Q1 with a working answer |
| Staff view and Manager view: where a linked account opens after signing in (phone: the staff app; computer: the manager view if it manages something); on a computer one top bar with two views and a "Staff view ▾ / Manager view ▾" dropdown; ⋯ → Manager view on a phone; which view a page and a link open in | [staff-app-views.md](staff-app-views.md) | **Agreed 2026-12-31, not built (FB-162, with FB-104 taken in).** BR-VIEW-1 to 23 (8 removed), AC-VIEW-1 to 19. No open questions (Q10 left to the main session by the user) |
| External training: the Training & qualification course list extended (positions; once a semester, a year or once only; counts toward the training allowance), the External training card on My training, photo proofs approved by HR, team leads or admins | [external-training.md](external-training.md) | **Agreed 2026-12-31, not built (FB-163).** BR-TRN-1 to 29, AC-TRN-1 to 22; no open questions (D1 to D3 decided by the user 2026-12-31: any course may count toward the allowance; the card opens a list page; recording separate from pay) |
| Medical claims: HR records each staff member's claims against a limit (monthly, quarterly or yearly) in Settings, with an own limit per person; pay up to the limit; paid separately; for HR only (staff see nothing, since 2026-12-24) | [medical-claims.md](medical-claims.md) |**Agreed (2026-12-23); on the test site since 2026-12-24 (v1.267.0), not in production** (FB-137), still with the staff page. **HR only since 2026-12-24 (the user), being built on dev:** nothing in the staff app but their own used, limit and left on the Benefits & Perks card (Q9, the user), no notifications. BR-MED-1 to 41, AC-MED-1 to 34. Q1 to Q4 and Q7 have working answers; Q1 (PDPA consent) and Q7 (accountant) ⚠ before production |
| How-to guides (SOPs): who sees each guide category, by position (Settings → How-to guides → Categories); training guides always open | [how-to-guides.md](how-to-guides.md) | **§6 category access: Agreed 2026-12-30; built on dev 2026-12-30, not released (FB-155)**, except BR-GUIDE-28 (later, FB-158); duplicate names refused only in the pop-up (BR-GUIDE-31). BR-GUIDE-1 to 31, AC-GUIDE-1 to 25; no open questions (Q1 to Q4 answered 2026-12-30). At release the existing categories are hidden from staff until positions are picked. The rest of How-to guides is built; only §1.1 is written up. **The redesigned guide page** (reading one guide, `UI-CONVENTIONS.md` §5; no category labels on the phone, BR-GUIDE-7): **built on dev 2026-12-30, not released** |
| Keeping a half-written staff app form when going Back: kept in the app's memory until a refresh, never on the phone; every staff app form (was FB-160) | [staff-form-drafts.md](staff-form-drafts.md) | **Agreed 2026-12-31, not built.** BR-DRAFT-1 to 11, AC-DRAFT-1 to 12; no open questions |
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
