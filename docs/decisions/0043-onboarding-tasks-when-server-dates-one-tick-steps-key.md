# 0043. Onboarding tasks store a When; the server works out the dates; a tick saves one task and is refused if the steps changed

- **Status:** Accepted (user 2026-12-20: due times, pages for HR and for staff, the pop-up kept for students, "Before
  start"; technical design by the architect). **Being built:** piece 1 built and
  committed 2026-12-20 (backend `c891425`), the rest not yet. FB-109, `requirements/staff-onboarding.md` (BR-ONB-1 to 47).
  Follows 0003, 0004 and 0009. The reminders follow 0023. **Superseded in part by 0062** (FB-141): the When type and the
  fixed periods. A When is now a unit and a number, old values are kept as stored, and Month 1 starts on day 1.
- **Recorded:** 2026-12-20

## Context
A new joiner has two flat lists, copied from Settings onto their Teacher row: HR's (`onboardingProgress`) and their own
(`selfOnboardingProgress`). The user wants each task due at a time ("week 1, week 2, or second month"). Today's code can't
carry that safely:
- **Both copies of the checklist rules drop fields they don't know** (`services/checklist.logic.ts`, the frontend's
  `pages/checklistItems.ts`). Student onboarding shares them and must not change.
- **The own list is saved as one true/false per position**, refused only when the number of steps differs. After a reorder,
  a tick lands on the wrong task.
- **HR's list is saved whole**, so two HR users undo each other.
- **Saving a list sets `onboardingCompleted` to false**, so it puts a completed person back on the list.
- **The server completes someone whose HR list is empty.** Only the screen stops it.

## Decision

### When is stored; dates are not
- A task has `when?: 'beforeStart' | 'firstDay' | 'week1' | 'week2' | 'month1' | 'month2' | 'month3' | number`. Missing means
  Any time. A number is the day, a whole number from 1 to 365. Anything else is refused with the reason.
- `checklist.logic.ts` keeps `when` only for a caller that passes `{ timed: true }`, and only staff code does. Student lists
  come out exactly as before. `checklistProgressItemSchema` becomes student-only.
- **The server works out every date**, in one pure file, `services/onboardingDates.logic.ts`: each period's start and due
  date, its state and order, the current period, the next due date and what is overdue. It reuses `malaysiaDate`,
  `addMonthsClamped` and `addDays`. Screens get days as `YYYY-MM-DD` and only put them into words.
- **Day 1** is the start date (`Teacher.createdAt` as a Malaysian day) or, when later, `Teacher.onboardingTasksCreatedOn`
  (new, `DATE NULL`). Only "Create Onboarding Tasks" sets that column. It stays empty for a normal joiner, so someone added to
  the app late still counts from their start date.

### Before start
- It is offered on **HR's list only** and is due the day before day 1. The server refuses it on the joiner's own list
  (`staff_self_onboarding_tasks`), and student lists have no When at all.
- It counts as Any time only when `onboardingTasksCreatedOn` is set and the person had started by that day. Someone added to
  the app late has no such date, so theirs is overdue at once.

### A tick saves one task
- The server sends a **steps key** with each list: a fingerprint of its steps in order (wording, description, link, When),
  without the ticks. It is worked out on read and never stored.
- A tick sends `{ index, done, stepsKey }`. In one transaction the server reads the Teacher row `FOR UPDATE`, compares the
  key, changes that one task and writes that one list. A different key gets 409 `STEPS_CHANGED`, and nothing is saved.
- Ticks aren't in the key, so two people ticking at once both succeed. Neither is the start date, so moving it refuses nothing.
- Once onboarding is completed a tick gets 409 `COMPLETED`. For someone who has left, been removed or has a Last Working Day
  saved, it gets 409 `LEFT`.
- "Mark all done" and "Update to latest steps" run on the server under the same lock. An update keeps the tick on a step whose
  wording still matches. When the same wording appears twice, the one with the same When is matched first.

### Completing
- Only `POST …/onboarding/complete` sets `onboardingCompleted`, and only `…/onboarding/start` clears it. No tick or list save
  touches it.
- It is refused while HR's list is empty or either list has an unticked task. An empty own list counts as done.
- "Complete All Tasks" (`?force=true`) ticks both lists and completes. It fills an empty HR list from Settings, as before.
- For someone already completed it answers OK and writes nothing.

### Endpoints and who may call them
No new gate. Every route starts with `authMiddleware`.

| Endpoint | Who | What |
|---|---|---|
| `GET /staff-onboarding` | `wholeSchoolHr()` | A summary per person: counts, overdue, period, next due date. No task lists |
| `GET /staff-onboarding/:teacherId` | `wholeSchoolHr()` | One set of periods with both lists inside, each task marked `hr` or `own`; status; both steps keys; what an update would change |
| `GET /teachers/:teacherId/my-onboarding` | `selfOrTeam()` | The own list only. **Never an HR task** |
| `PUT /teachers/:teacherId/onboarding/tick` | `wholeSchoolHr()` | One HR task |
| `PUT /teachers/:teacherId/my-onboarding/tick` | `selfOrTeam()` | One own task (HR's page uses it too) |
| `POST /teachers/:teacherId/onboarding/mark-all` `{ list }` | `wholeSchoolHr()` | Tick one list |
| `POST /teachers/:teacherId/onboarding/update-steps` `{ lists }` | `wholeSchoolHr()` | Bring in the latest steps; also sets up an empty HR list |
| `POST /teachers/:teacherId/onboarding/complete`, `…/start` | `wholeSchoolHr()` | As above |

### Reminders (part 2)
- `runOnboardingReminders(now)` runs at start-up and every 5 minutes, and does nothing before 07:00 Malaysia time (as 0023).
- **At most one message a day about each joiner:** `Teacher.onboardingRemindedOn` (new, `DATE NULL`) is set to today in the same
  transaction as the bells. A change after 07:00 waits until the next morning.
- **Overdue:** the task keeps `toldDue`, the due date already told, and is told again only for a different one. It never
  leaves the server.
- **A period starting** is told only on the day it starts, so nothing is remembered for it.
- HR's message about a joiner never goes to that joiner, even when they are whole-school HR themselves.

## Build order
Each piece is built, reviewed, tested and committed alone.

| # | Piece |
|---|---|
| 1 | **Built 2026-12-20.** Stop sending the onboarding lists on staff rows (`withoutOnboardingLists`), and HR's checklist in `GET /api/settings` to anyone but admins and whole-school HR |
| 2 | When and the date rules; Settings saves accept When for the two staff lists, with Before start on HR's only |
| 3 | Steps key and one-task ticks; the two page reads; `onboardingTasksCreatedOn` |
| 4 | Mark all, update steps, completing; the list summary (old fields kept for now); "finished their checklist" opens the person's page |
| 5 | Screen: `PeriodList`, My onboarding, the Home card |
| 6 | Screen: HR's page for one person and the new Staff onboarding list; the staff pop-up goes |
| 7 | Screen: When in Settings (`ChecklistEditor` `timed`) |
| 8 | Remove the old endpoints and fields (`PATCH …/onboarding`, `PUT …/own-steps`, whole-list `PUT …/my-onboarding`) |
| 9 | Reminders: the job, the two notification kinds, `onboardingRemindedOn` |
| 10 | Reminders on the screens: icons, groups, refresh |

- **7 comes after 6:** the old staff pop-up saves the whole list and would wipe every When.
- **4 goes live with 6** (the bell opens the new page), and **9 with 10**.
- In piece 7, both "Remove button" and `finish()` in `StepDialog` rebuild the step field by field, so each would drop When.

## Consequences
- **No list data is migrated.** Old tasks read as Any time, so nothing becomes overdue on release. The only schema change is
  two `DATE NULL` columns, the same on MySQL and MariaDB.
- A moved start date moves every due date with nothing to rewrite. Saving a staff record must refresh the onboarding queries.
- A tick made just after HR updated the steps is refused, even when that step survived. The person sees the latest list and
  ticks again.
- For someone already onboarding when this goes live, we don't know when their tasks were created. Updating them to steps with
  timings can make many tasks overdue at once. The confirmation gives the number first.
- A period's reminder is missed if the server is down all that day, as 0023 accepts. Moving a start date away and back can
  repeat one overdue reminder.

## Alternatives rejected
- **An id on each task.** It also stops wrong ticks, but old lists would need ids, and a tick on a step that survived an update
  would save without telling the person the list had changed.
- **Dates worked out in the browser.** A second copy of the month and Malaysia-time rules, which could disagree with the
  reminders.
- **Due dates stored on each task.** They would go wrong whenever the start date moves.
- **A table of onboarding tasks.** The lists are short, read whole, and belong to one person. A row lock already gives safe
  one-task saves.
- **A table of reminders sent.** One date and one marker on the task do the same.
