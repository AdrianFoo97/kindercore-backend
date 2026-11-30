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
| FB-5 | **Print / offline staff timetable** | Low | Idea | Open question 2 in `operations-planner.md`. The staff timetable is now a day grid (FB-95), so a print would follow that layout |
| FB-8 | **Working days and hours HR-only, with a change log.** Removed from the Planner's Details and refused by the server for non-HR users (built, not released, 2026-11-30); still to do: the change log, which also records employment-type changes (`staff-records.md` BR-STAFF-3) | Unset | **Agreed 2026-11-30 — next** | `operations-planner.md` BR-PLAN-31, 33, AC-PLAN-25 to 28, 38. Log readable by HR and admins only; kept as long as payroll records (7 years ⚠). Still open: placeholders (Q11), effective date (Q16) |
| FB-9 | **A planned task can't be deleted.** Refused while it's planned in any working copy, draft, scheduled or published timetable; the dialog says where | Unset | **Agreed 2026-11-30 — next** | BR-PLAN-34, 35, AC-PLAN-29 to 31, 39, 47. Past timetables don't block deletion; the task's name and colour are copied into them on delete |
| FB-10 | **Re-check after a detail change.** Say how many planned blocks a change breaks, mark them in the editor, refuse Publish until fixed | Unset | **Agreed 2026-11-30 — next** | BR-PLAN-36 to 39, 41, 42, AC-PLAN-32 to 35, 40 to 42. The warning shows on every screen that saves a planning detail; a live timetable keeps running with a warning; a scheduled one doesn't go live. Also BR-PLAN-44 (AC-PLAN-45): a lesson with no teacher stops Publish. The count leaves drafts out (AC-PLAN-46). Tasks with no one on them, and lessons on placeholders, don't stop Publish (user 2026-11-30) |
| FB-11 | **Setup flags on the editor's chips.** A quiet warning on a teacher (no working hours) or class (no hours / no subjects), reason on hover, a way into Details | Unset | **Agreed 2026-11-30 — next** | BR-PLAN-40, AC-PLAN-36, 37. Replaces the removed "Before you plan" |
| FB-13 | **Lessons a week of 0 means "none"**: the class doesn't have that subject (today 0 means no limit when placing by hand) | Unset | **Agreed 2026-11-30 — next** | `operations-planner.md` BR-PLAN-43, AC-PLAN-43, 44 |
| FB-14 | **School-wide subjects, classes and tasks, assigned to branches**; the branch-removal warning. User, 2026-11-30: "remove the branch in subject. the subject stands for all the subjects taught by the whole school. add another function to assign subject to branch" / "same for classes" / "same for task" | Unset | **Agreed 2026-11-30 — not built** | [school-lists.md](school-lists.md) BR-LIST-1 to 40, AC-LIST-1 to 37. **Delivery order** (user, 2026-11-30, on the architect's plan, ADRs 0013–0016): BR-PLAN-34 to 44 (FB-9 to 13) first; then tasks per branch and teachers' choices per branch, moved by themselves at start-up with no view-only time; the subject and class merge last, the only step with the view-only time until the planner runs the move. Also agreed on the plan: a timetable or draft holding an unassigned item opens with those blocks flagged; the same name twice at one branch can only be split; names differing only in capitals take the spelling the planner picks (default, user may change). User's answers 2026-11-30: a class is a school-wide name and each branch runs its own copy; class days and hours a school-wide default a branch may override, capacity per branch; subject settings school-wide except lessons a week per class (per-branch override); task days and time windows per branch; teachers' allowed subjects and classes **per branch**; unassigning refused while planned in that branch's working copy, scheduled or published timetable; removing a branch ends its published timetable, cancels a scheduled one, deletes working copy and drafts, keeps past ones, and is recorded; deleting a subject or class refused while planned anywhere. Today's data moves through a preview the planner confirms or splits. Follow-ups 10–13 answered 2026-11-30: planning viewable but not editable until the move is run (rehearsed on the test site first); task days and windows are a school-wide default each branch may override; a teacher given a new branch has **nothing allowed there until set** (shown as "Nothing allowed yet" with a warning in the Planner); the Planner changes only the branch being planned, and defaults are edited in Settings → Timetable. No open questions. Later, not asked for: "Merge into…" for two names of one subject ("Chinese" / "Mandarin") |
| FB-15 | **Branch opening hours set on the branch.** User, 2026-11-30: opening hours (working days and hours) are set when adding a branch (Settings → Company → Branches) and changed with its edit (pencil); the "Opening hours" section on Settings → Working day is removed (Working day keeps only the lunch break) | Unset | **Agreed 2026-11-30 — next** | [branches.md](branches.md) BR-BRANCH-1 to 15, AC-BRANCH-1 to 14. The pre-save warning (BR-BRANCH-10) ships with BR-PLAN-36 (FB-10). Different hours per day: not asked for, later if needed |
| FB-12 | **Archive a task** instead of deleting it: hidden from new planning, kept by name where it's planned | Unset | Idea 2026-11-30 | The user: "Archive stays a later idea" (open question 4 in `operations-planner.md`) |
| FB-7 | **Friendly wording for validation errors** — zod 4 words its default messages technically ("Invalid input: expected string…"); the app adds them to error toasts. A global zod message map in plain words | Low | Idea 2026-11-30 | Rare in practice: forms keep Save disabled until valid |

## 3. Recently released
| ID | Feature | Version | Requirement |
|---|---|---|---|
| FB-94 | Operations Planner: **Details menu** (Classes… / Subjects… / Teachers… planning details), timetable named in place (naming a new one saves a draft), Planner home asks less and loses "Before you plan", day filter in the corner, whole-week time left on hover, task delete confirmation | **Pending**: built 2026-11-30, uncommitted, not released | [operations-planner.md](operations-planner.md) (BR-PLAN-18 to 27, 30; open questions 3 to 6, 9, 10) |
| FB-95 | Staff app: timetable as a **day grid** (opening hours, grey non-working time, overlaps side by side, now line) and the **Next up** card on Home | **Pending**: built 2026-11-30, uncommitted, not released | [operations-planner.md](operations-planner.md) (BR-PLAN-28, 29; open questions 1, 7, 8) |
| FB-6 | Security upgrade: 0 vulnerable packages (zod 4, drizzle-orm 0.45, nodemailer 10, vite 6, vitest 3, SheetJS 0.20.3, qs override); edit requests via `patchOf` | v1.216.2 | — |
| FB-90 | Appraisal analysis (X–Y grid of two appraisal sections) | v1.216.0 | — |
| FB-91 | Staff timetable: Mine / By class / My team + "new timetable" notification | v1.216.0 | [operations-planner.md](operations-planner.md) |
| FB-92 | Operations Planner: home, publishing & scheduling, tasks, placeholders, branch opening hours | v1.215.0 | [operations-planner.md](operations-planner.md) |
| FB-93 | Request a feature (staff app) · Manager view · Publish profit sharing · School news (enrolments) | v1.20x | — |

## How to add an item
Record the user's words, the date, any decision already made, and what's still open. Don't design it here — when it's picked up,
it gets a requirement (Mode 1). A hidden feature always records the exact switch that hides it.
