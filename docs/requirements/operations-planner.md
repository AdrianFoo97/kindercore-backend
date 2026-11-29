# Operations Planner & staff timetable — Requirements

- **Status:** Built (v1.216.0)
- **Owner (business):** Principal / whoever plans the timetable (Tools module)
- **Last updated:** 2026-11-30

## 1. Business context and goal
Each branch needs a weekly timetable: which teacher teaches which subject to which class, when, plus non-teaching tasks
(lunch break, day care duty, training). Planning by hand produced impossible timetables — a teacher in two places, lessons in
closed time, a teacher given a class they can't teach. **Goal:** a planner where an impossible timetable *cannot* be made, that
can plan a valid week automatically, and that publishes one clear timetable per branch for staff to follow on their phones.

## 2. Actors
| Actor | What they do here |
|---|---|
| Planner (Tools module) | Plans, saves, publishes and schedules timetables; manages tasks and placeholder teachers |
| Admin | Everything a planner can; sets classes, subjects, branches, opening hours, lunch default |
| Staff member (any) | Sees their own published timetable and any class's timetable |
| Line manager (anyone with people below them in the reporting line) | Also sees the timetables of their team |

## 3. Scope
**In:** weekly planning per branch (Class / Teacher / Task views), Auto-plan, drafts / scheduled / published / past timetables,
tasks, placeholder teachers, branch opening hours, the staff timetable (Mine / By class / My team), notification on publish.
**Out / later:** printing / offline staff timetable; term calendars and holidays; substitute (cover) planning for absences.

## 4. User stories
- As a planner, I want the planner to refuse anything impossible, so the published timetable is always workable.
- As a planner, I want Auto-plan to fill the week around what I fixed by hand, so I only plan the exceptions.
- As a planner, I want to prepare next year's timetable now and have it go live on 1 January, while today's stays in use.
- As a teacher, I want to see only my own lessons and tasks on my phone, so I know where to be.
- As a line manager, I want to see my team's timetables, so I can check cover.

## 5. Use cases
### UC-PLAN-1 Plan a week by hand
Planner opens the editor for a branch → drags a subject, teacher or task onto the grid → the system checks every rule and
either places the block or refuses with the reason. *Alt:* dropping onto an existing block merges or swaps, under the same rules.
Every change saves automatically as a draft.

### UC-PLAN-2 Auto-plan
Planner presses Auto-plan → the system re-plans all unlocked lessons and auto-planned tasks of the branch around locked blocks,
other branches' bookings and the rules → reports anything it couldn't place and why. Each run may give a different valid week.

### UC-PLAN-3 Publish or schedule
Planner publishes now, or picks a date → on that date the timetable goes live; the previously published one becomes past. Staff
at that branch are notified.

### UC-PLAN-4 Staff sees their timetable
Staff member opens Timetable from Home → sees their own published lessons and tasks for the chosen day, across every branch they
work at. *Alt:* By class → picks a class → its lessons with teacher names. *Alt:* My team (line managers only) → picks a person.

## 6. Business rules
| ID | Rule | Source |
|---|---|---|
| BR-PLAN-1 | Every way a block enters the week (drag, swap, edit length, undo / redo, load, Auto-plan) obeys every rule below. Refused with the reason, never silently. | User 2026-11-27 |
| BR-PLAN-2 | A teacher with no working hours can't be planned; every staff member must have working hours. | User 2026-11-27 |
| BR-PLAN-3 | A teacher is planned only at branches they work at, for subjects and classes they're allowed, on their working days, within their working hours. | User 2026-11-27 |
| BR-PLAN-4 | A teacher is never double-booked — checked across every branch. | User 2026-11-27 |
| BR-PLAN-5 | A teacher's day leaves their lunch break free (their own length, else the default in Settings → Working day, 60 min if unset). Tasks that don't count as working time don't use it up. | User 2026-11-27 |
| BR-PLAN-6 | Nothing is planned in a class outside its days and hours; one thing at a time per class. | User 2026-11-27 |
| BR-PLAN-7 | Nothing is planned while the branch is closed (its opening days and hours), when set. | User 2026-11-28 |
| BR-PLAN-8 | A lesson is always its subject's set length. | User 2026-11-27 |
| BR-PLAN-9 | A class gets exactly the set number of lessons of a subject per week — never more. | User 2026-11-27 |
| BR-PLAN-10 | A subject appears at most its "most per day" times per class per day (default 1). | User 2026-11-27 |
| BR-PLAN-11 | A task is done only on its days, within its allowed time windows, at most N people at once (if set), and as often as set: times a day × days a week (per teacher when required for all). | User 2026-11-27 |
| BR-PLAN-12 | Locked blocks are never moved by Auto-plan; a locked block missing its subject or teacher gets just that filled. | User 2026-11-27 |
| BR-PLAN-13 | Placeholder teachers are planned under the same rules, used by Auto-plan after real teachers, and handed to a real teacher in one checked step. They are never shown by name to staff. | User 2026-11-27 |
| BR-PLAN-14 | Each branch has at most one published timetable; publishing (now or on its date) makes the previous one past. | User 2026-11-27 |
| BR-PLAN-15 | At most 10 drafts per branch. Changes to a published timetable are saved as a new draft, never to the live one. | User 2026-11-27 |
| BR-PLAN-16 | Staff see only the published timetable — their own blocks only; a class timetable to every staff member; a team's timetables only to people above them in the reporting line (and planners / whole-school HR / admins). | User 2026-11-27 / 28 |
| BR-PLAN-17 | Staff at a branch are told when its timetable goes live; each can switch this notification off. | User 2026-11-27 |

## 7. Acceptance criteria
| ID | Given / When / Then | Rules |
|---|---|---|
| AC-PLAN-1 | Given a teacher booked 9–10 AM at branch A, when anyone places them 9–10 AM at branch B, then it's refused with "already booked". | 1, 4 |
| AC-PLAN-2 | Given a branch open 9 AM–12 PM Mon–Thu, when a lesson is placed at 8 AM or on Friday, then it's refused with the opening hours. | 7 |
| AC-PLAN-3 | Given locked blocks, when Auto-plan runs, then the locked blocks are unchanged and every placed block passes every rule. | 1, 12 |
| AC-PLAN-4 | Given a timetable scheduled for 1 January, when that date comes, then it becomes published, the old one past, and the branch's staff are notified. | 14, 17 |
| AC-PLAN-5 | Given a teacher at two branches, when they open My timetable, then they see their own blocks from both and no colleague's. | 16 |
| AC-PLAN-6 | Given a lesson on a placeholder teacher, when anyone opens that class's timetable, then the lesson shows with no teacher name. | 13, 16 |
| AC-PLAN-7 | Given a staff member outside someone's reporting line, when they ask for that person's timetable, then it's refused. | 16 |

## 8. Data, privacy and audit
Timetables are stored per branch with their status and dates. Staff receive only their own blocks (and class timetables); colleagues'
timetables are not sent to them. No pay or personal data is part of a timetable.

## 9. Notifications and reports
"New timetable" notification (category School, switch-off-able) to the branch's staff on go-live; opens their Timetable. Export
of the week (Excel) with a class sheet per class (subject only).

## 10. Non-functional needs
Rules are checked in the browser for instant feedback (grey closed time, "can't drop" cursor) **and** on the server, which is the
authority. Scheduled timetables go live within an hour of their date.

## 11. Edge cases
A teacher removed from a branch after planning; a deleted subject or class; two timetables scheduled for the same date (the later
due one wins); a branch with no opening hours set (no branch limit — class and staff hours apply).

## 12. Open questions
| # | Question | Options | Recommendation | Answer |
|---|---|---|---|---|
| 1 | Staff timetable layout on a phone | Day tabs · one long list | Day tabs (built) | Built as day tabs — confirm |
| 2 | Print / offline staff timetable | Yes · later | Later | — |

## 13. Implementation notes (for developers)
Rules: `services/planner/rules.logic.ts` (server) + `pages/planner/plannerRules.ts`, `taskRules.ts`, `dropCheck.ts` (browser) —
decision record 0010; `ARCHITECTURE.md` §10. Staff timetable: `services/planner/staffTimetable.*`, `/api/teachers/:id/timetable`.

## Change log
| Date | Change |
|---|---|
| 2026-11-30 | First version, written from the rules agreed 2026-11-27 / 28 and the code as built (v1.216.0). |
