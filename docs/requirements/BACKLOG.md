# Product backlog

> Maintained by the **`business-analyst` agent**. Every feature idea, planned feature, and **feature that is built but hidden /
> not released** — so nothing the user asked for is lost and nothing hidden is forgotten. When an item is picked up it gets a
> requirement doc (`requirements/<area>.md`); when it ships it moves to "Recently released".
>
> Item ids are `FB-<n>` and never reused. Priority: **High / Medium / Low / Unset** (the user decides).

## 1. Built but hidden / not released
Working code that users can't see yet. Releasing one = a decision by the user + flip the switch + check on the test site.

| ID | Feature | Where it's hidden | How to release | Notes |
|---|---|---|---|---|
| FB-101 | **Profit-sharing & annual-bonus pool cards** on the staff app (Home, Pay breakdown, Benefits) | `kindercore-frontend/src/config/releaseFlags.ts` → `SHOW_TEACHER_POOLS = false` | Set it to `true` | The pool pages stay reachable by link; months show only once Finance publishes them |
| FB-102 | **Rewards and Leaderboard tabs** in the staff app's bottom bar | Left out of `TABS` in `components/common/TeacherMobileNav.tsx` | Add the tabs back (max 5 tabs — decide which goes) | Pages work and are linked from Home / Pay — only the tabs are missing |
| FB-103 | **Redemption tracking** stat on Settings → Points & Rewards | Shown as "Coming soon" in `pages/settings/PointsRewardsSettingsPage.tsx` | Build the figure, then show it | Not built — placeholder only |

## 2. Ideas and planned features (not built)
| ID | Feature | Priority | Status | Notes / decisions so far |
|---|---|---|---|---|
| FB-1 | **Mission submission approval** — HR approves / rejects missions teachers submit for review (`UNDER_REVIEW`) | Unset | Idea | Belongs under `/hr/*`. Found in a teacher-vs-admin audit |
| FB-2 | **Promotion / supervisor approval** — the real approval behind the career-readiness blocker (today a hard-coded mock) | Unset | Idea | `/hr/*`. Until built, hide the fake gate (see `KNOWN-DEBT.md`) |
| FB-3 | **Teacher "apply to use"** a use-later reward (moves a redemption to `pending`) | Unset | Idea | Staff app → Rewards |
| FB-4 | **High Performer everywhere from the score bands** — check every screen (eligibility included) uses the top score band from the latest appraisal | Unset | Partly built | Pay tier, Benefits and the Home ring already do (v1.20x) |
| FB-5 | **Print / offline staff timetable** | Low | Idea | Open question 2 in `operations-planner.md` |
| FB-7 | **Friendly wording for validation errors** — zod 4 words its default messages technically ("Invalid input: expected string…"); the app adds them to error toasts. A global zod message map in plain words | Low | Idea 2026-11-30 | Rare in practice: forms keep Save disabled until valid |

## 3. Recently released
| ID | Feature | Version | Requirement |
|---|---|---|---|
| FB-6 | Security upgrade: 0 vulnerable packages (zod 4, drizzle-orm 0.45, nodemailer 10, vite 6, vitest 3, SheetJS 0.20.3, qs override); edit requests via `patchOf` | v1.216.2 | — |
| FB-90 | Appraisal analysis (X–Y grid of two appraisal sections) | v1.216.0 | — |
| FB-91 | Staff timetable: Mine / By class / My team + "new timetable" notification | v1.216.0 | [operations-planner.md](operations-planner.md) |
| FB-92 | Operations Planner: home, publishing & scheduling, tasks, placeholders, branch opening hours | v1.215.0 | [operations-planner.md](operations-planner.md) |
| FB-93 | Request a feature (staff app) · Manager view · Publish profit sharing · School news (enrolments) | v1.20x | — |

## How to add an item
Record the user's words, the date, any decision already made, and what's still open. Don't design it here — when it's picked up,
it gets a requirement (Mode 1). A hidden feature always records the exact switch that hides it.
