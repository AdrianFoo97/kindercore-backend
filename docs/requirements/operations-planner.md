# Operations Planner & staff timetable — Requirements

- **Status:** Built (v1.216.2), with two parts still to come:
  - **Built, not released:** the 2026-11-30 additions (Details menu, timetable naming, staff day grid, Next up, task delete
    confirmation), and BR-PLAN-31 on the server: only HR in scope and admins may change working days and hours. They ship
    with the next version.
  - **Agreed, not built:** BR-PLAN-33 to 44 (the user's answers and decisions of 2026-11-30):
    the working-hours change log, planned tasks can't be deleted, re-check after a detail change, setup flags.
    Open questions 7–11 and 16 still need the user's answer (11 and 16 have working assumptions).
  - **Built (v1.218.0), on the test site, not yet in production:** BR-PLAN-45 and 46: tasks are set up in one place, the
    Planner's Details menu ("Tasks…" to edit, "New task…" to add; the tray only lists tasks to drag; Settings → Operations →
    Tasks is retired), and the task editor's "How often" choice. Shipped with `task-categories.md`.
  - **Agreed (2026-12-14), being built on dev (not yet committed or released):** BR-PLAN-47 to 59, **who may plan the
    timetable**: a "Plan the timetable" access
    function, held by default by the Supervisor, Operations Manager and Principal roles, in place of the Tools module; who
    published is recorded and shown (BR-PLAN-59). The user answered questions 19, 20 and 22 (ADR 0034). Only question 21
    (publish separate) is open, with working answer (a) behind BR-PLAN-54. BR-PLAN-47, 55 and 59 aligned with the build
    and the designer's spec on 2026-12-14.
  - **Who is planned, first slice: Built (v1.243.0; backend 009a61c, frontend 941f5c3), on the test site, not yet in
    production.** BR-PLAN-60 to 62, 64 to 68, 73 to 76, BR-PLAN-63 (5) and the Publish / scheduling refusal of 63 (2), the
    chip note of 71 (§11). **Agreed, not built:** BR-PLAN-69, 70, 72, the planners' notice of 71 and the rest of 63.
  - **Agreed (2026-12-17):** BR-PLAN-60 to 72, **who is planned**. Staff who have left (the day after their Last
    Working Day) are no longer in the Planner or used by Auto-plan, and the school ticks which positions are planned
    (Settings → Operations → Staff to plan). The user asked for both (2026-12-17, twice). Questions 23, 25, 26 and 27 were
    decided by the main session's defaults; the user answered **question 24** (a), "Show it" (planners see a future leaver's last day),
    behind BR-PLAN-71. No open questions. **First slice** (what can ship before BR-PLAN-37 to 42 exist): see §11.
- **Owner (business):** Principal / whoever plans the timetable (the "Plan the timetable" function once BR-PLAN-47 is built;
  today the Tools module)
- **Last updated:** 2026-12-17

## 1. Business context and goal
Each branch needs a weekly timetable: which teacher teaches which subject to which class, when, plus non-teaching tasks
(lunch break, day care duty, training). Planning by hand produced impossible timetables — a teacher in two places, lessons in
closed time, a teacher given a class they can't teach. **Goal:** a planner where an impossible timetable *cannot* be made, that
can plan a valid week automatically, and that publishes one clear timetable per branch for staff to follow on their phones.

Planning often stalls on missing details (a class's hours, a subject's lessons a week). The planner can now fix those
details in place, without leaving the Planner. Staff see their day as a time grid and, on Home, what they are doing now and next.

**Who is planned (2026-12-17).** The Planner lists every active staff member at the branch. That includes people who have
resigned and whose Last Working Day has passed, and staff who never teach (an admin clerk, a cook). The user, 2026-12-17:
"resign teacher should not show here. and some staff is not a teacher, so allow user to tick what position staff to use".
Today a leaver can still be planned, or planned by Auto-plan, into a class they'll never teach. That leaves a class without a
teacher, which is a child-safety and ratio risk. Non-teaching staff also clutter the list and get "no working hours"
warnings. **Goal:** the Planner shows and plans only the people who are really planned: staff who haven't left, in the
positions the school ticks.

## 2. Actors
| Actor | What they do here |
|---|---|
| Planner (today the Tools module; **changing** to anyone whose access roles include the **"Plan the timetable"** function, BR-PLAN-47, by default the Supervisor, Operations Manager and Principal roles, BR-PLAN-50) | Plans, saves, names, publishes and schedules timetables, for every branch (BR-PLAN-49). Manages tasks and placeholder teachers. Edits the **planning details** of teachers, subjects and classes from the Planner (BR-PLAN-18). A teacher's working days and hours aren't part of it: they're set on the HR staff record. |
| Admin (Settings → Access roles) | Decides which roles may plan, by giving the function to a role or taking it away (UC-PLAN-12). Built-in roles can't be edited. |
| HR (HR module, for the staff they look after) | Keeps HR-only and pay fields of a staff record. Once BR-PLAN-31 is built, HR alone sets a staff member's working days and hours, and every change is logged. Sets a staff member's **Last Working Day** and **position**, which decide whether they're planned (BR-PLAN-60, 61); is told when a Last Working Day touches planned blocks (BR-PLAN-70). |
| Planner, for **who is planned** (agreed 2026-12-17) | Ticks which positions are planned, in Settings → Operations → Staff to plan (BR-PLAN-64, 68). Admins may too. |
| Admin | Everything a planner can do. Also sets up classes, subjects, branches and their opening hours (Settings → Company → Branches, `branches.md`), and the default lunch break. |
| Staff member (any) | Sees their own published timetable and any class's timetable. Sees "Next up" on Home. |
| Line manager (anyone with people below them in the reporting line) | Also sees the timetables of their team. |

## 3. Scope
**In:** weekly planning per branch (Class / Teacher / Task views); Auto-plan; drafts, scheduled, published and past timetables;
tasks; placeholder teachers; branch opening hours; the **Details menu** (planning details of teachers, subjects and classes); the
staff timetable as a **day grid** (Mine / By class / My team); **Next up** on staff Home; notification on publish.
**Out / later:** printing / offline staff timetable; term calendars, public and school holidays, and staff leave on the
timetable; substitute (cover) planning for absences; travel time between branches.
**Related (agreed 2026-12-09, not built):** staff adding their **own personal tasks** to Mine is in `personal-tasks.md`. Personal
tasks change nothing in this document: no planning rule, Auto-plan, count or publish check sees them (BR-PTASK-6, user
2026-12-09). They sit on a weekday at a time inside the person's working hours and show every week; BR-PLAN-28's plain Monday–Friday
tabs stay as they are (no dates; user 2026-12-09). Changing working hours (BR-PLAN-31, 36) never looks at them. Managers in the reporting line see a team member's personal tasks in My team; planners, HR and admins don't,
even though BR-PLAN-16 lets them read the school timetable (BR-PTASK-26).
**Removed (2026-11-30):** the "Before you plan" setup checklist on the Planner home (see open question 6).
**Who may plan (agreed 2026-12-14, BR-PLAN-47 to 59):** planning moves from the Tools module to its own access function, so
the Supervisor role can plan without the rest of Tools (message templates, forms). *Out / later, not asked for:* planning
rights for some branches only (BR-PLAN-49 is whole school); a sign-off step before publishing (open question 21); planning on a
phone (the Planner stays a full-screen desktop page).
**Who is planned (agreed 2026-12-17, BR-PLAN-60 to 72):** leavers out of the Planner and
Auto-plan; a school-wide tick list of positions that are planned; what happens to a leaver's or an unticked person's blocks;
future leavers; placeholders; the default on release. *Out / later, not asked for:* a per-person exception (e.g. one admin
clerk who covers gate duty while the rest of the Admin position isn't planned; question 27); a different list per branch;
someone whose Join Date is still to come (they're planned as today; see §11); who gets the "New timetable" notification
(unchanged, BR-PLAN-17).

## 4. User stories
- As a planner, I want the planner to refuse anything impossible, so the published timetable is always workable.
- As a planner, I want Auto-plan to fill the week around what I fixed by hand, so I only plan the exceptions.
- As a planner, I want to prepare next year's timetable now and have it go live on 1 January, while today's stays in use.
- As a planner, I want to fix a class's hours, a subject's lessons a week or what a teacher can teach without leaving the Planner, so I don't lose my place.
- As a planner, I want to name a new timetable the way I name a document, so it is saved under a name I recognise.
- As a teacher, I want to see my day as a time grid on my phone, so I know where to be and when I'm free.
- As a teacher, I want Home to tell me what I'm doing now and next, so I don't have to open the timetable.
- As a line manager, I want to see my team's timetables, so I can check cover.
- As HR, I want working hours changed only by HR, with a record of every change, because they're contract terms and set pay.
- As a planner, I want to be told when a change makes planned blocks impossible, and be stopped from publishing them, so staff
  never follow an impossible timetable.
- As a planner, I want a quiet warning on a teacher or class that can't be planned yet, so I fix the setup before I start.
- As someone holding the Supervisor role, I want to plan and publish the timetable myself, so the week is planned by the person
  who knows the classes and staff on the floor, without waiting for the Principal.
- As an admin, I want to choose which roles may plan the timetable, without giving them message templates and forms, so each
  person gets only the access their job needs.
- As a planner, I want staff who have left to drop out of the Planner and Auto-plan, so no class is planned on someone who
  isn't there.
- As a planner, I want to tick which positions are planned (teachers yes, cook and admin clerk no), so the Planner lists only
  the people I actually plan.
- As a planner, I want to know when someone on the live timetable is leaving, so I can plan their classes before they go.

## 5. Use cases
### UC-PLAN-1 Plan a week by hand
Planner opens the editor for a branch → drags a subject, teacher or task onto the grid → the system checks every rule and
either places the block or refuses with the reason. *Alt:* dropping onto an existing block merges or swaps, under the same rules.
Every change saves automatically as a draft. *Alt:* the planner filters which days show, using the day filter in the corner
above the day column (display only — BR-PLAN-30).

### UC-PLAN-2 Auto-plan
Planner presses Auto-plan → the system re-plans all unlocked lessons and the tasks with a set number included in Auto-plan
(BR-PLAN-46) of the branch around locked blocks,
other branches' bookings and the rules → reports anything it couldn't place and why. Each run may give a different valid week.

### UC-PLAN-3 Publish or schedule
Planner publishes now, or picks a date → on that date the timetable goes live; the previously published one becomes past. Staff
at that branch are notified.

### UC-PLAN-4 Staff sees their timetable
Staff member opens the **Timetable** tab in the staff app's bottom tab bar → picks Mine, By class or My team from the
dropdown beside the title → picks a day (Monday to Friday; today is marked) → sees the day as a time grid (BR-PLAN-28).
- *Mine:* their own published lessons and tasks, across every branch they work at. Time outside their working hours is a
  plain grey band with no visible label; a screen reader reads it as "Not working". On a day they don't work, it says
  "You don't work on Wednesdays." above the grid.
- *By class:* picks a class → its lessons with teacher names. Time outside the class's hours is a plain grey band with no
  visible label; a screen reader reads it as "Outside class hours".
- *My team (line managers only):* picks a person → that person's timetable, worded "They don't work on …".

### UC-PLAN-5 Edit planning details from the Planner
Actor: Planner. Preconditions: the editor is open for a branch.
1. Planner opens **Details → Classes… / Subjects… / Teachers…**.
2. The pop-up opens on the first item (by name) at this branch. The name at the top is a dropdown to switch item.
3. Planner changes the details (BR-PLAN-18 to BR-PLAN-23).
4. Save stays off until something changed and every value is valid; the reason shows under the field it's about.
5. Planner saves → only what changed is saved → "Saved".
- *Alt:* with unsaved changes the item can't be switched ("Save or cancel to switch teacher").
- *Alt:* the branch has no classes / subjects / teachers yet → that menu item is off, with "add them in Settings → Timetable".
- *Error:* the server refuses (e.g. no access) → the reason is shown and nothing is saved.
- *Agreed, not built:*
  - *Alt (BR-PLAN-36):* the change would break planned blocks → before saving, the pop-up says how many and at which branches →
    the planner saves anyway (the blocks are then flagged, BR-PLAN-37) or cancels.

### UC-PLAN-6 Name, open or start a timetable
- *Name:* planner clicks the timetable name in the editor, types, presses Enter or clicks away → it is renamed. For a new
  timetable that isn't saved yet, naming it saves it as a draft under that name (BR-PLAN-25). Escape puts the old name back.
- *Open / New from the Planner home:* the working copy is replaced without asking when it is already saved as a timetable;
  it asks first only when it isn't (BR-PLAN-26). Opening the timetable already in the editor just goes back to it.

### UC-PLAN-7 Delete a task
Planner opens a task (in Details → Tasks…, BR-PLAN-45) → Delete task → a confirmation names the task and says how many times it's planned this week, and that
those blocks stay on the timetable → Planner confirms → the task is deleted for good (BR-PLAN-27). *Alt:* Cancel → nothing changes.

**Agreed, not built (replaces the flow above):**
1. Planner opens the task in Details → Tasks → Delete task.
2. If the task is planned anywhere, deleting is refused (BR-PLAN-34). The dialog says where: each branch and timetable
   (working week, draft, scheduled or published; past timetables don't count), and how many times. Nothing is deleted.
3. To delete it, the planner first removes it from each of those timetables. A published one needs a new draft, published again.
4. If it's planned nowhere → confirmation → the task is deleted for good (BR-PLAN-35).

### UC-PLAN-9 Fix blocks that break a rule after a change (agreed, not built)
Actor: Planner. Preconditions: a planning detail changed after blocks were planned, here or on another screen.
1. The editor marks each block that now breaks a rule, with the reason (BR-PLAN-37), and shows how many there are.
2. The planner steps from one to the next and moves, shortens or removes each one, or changes the detail back.
3. When none are left, Publish is available again (BR-PLAN-38).
- *Alt:* the planner presses Publish (or schedules) while some still break a rule → refused, with how many and a way to the first.
- *Alt:* Auto-plan re-plans unlocked blocks under the rules. A **locked** block that breaks a rule stays where it is, still
  flagged, for the planner to fix by hand (BR-PLAN-12).

### UC-PLAN-10 See what can't be planned yet (agreed, not built)
Planner opens the editor → a teacher with no working hours, or a class with no hours or no subjects, carries a small warning
(BR-PLAN-40) → hovering shows the reason → the planner follows it to where it's fixed:
- *a class with no hours:* Details → Classes, on that class;
- *a class with no subjects:* Details → Subjects;
- *a teacher with no working hours, for someone with HR access to that teacher:* the teacher's HR staff record;
- *a teacher with no working hours, for anyone else:* there's no link; the warning says HR must set them.

### UC-PLAN-11 Set up tasks (built, v1.218.0)
Actor: Planner. Preconditions: the editor is open for a branch. Tasks are set up **only** here (BR-PLAN-45).
Creating and editing are **separate pop-ups** (BR-PLAN-45).
1. *To edit:* Planner opens **Details → Tasks…**. The pop-up opens on the first task (by name). The task picker is the
   pop-up's title: a dropdown to switch task, as in the other Details pop-ups. The planner changes the task shown, or deletes
   it with "Delete task" (UC-PLAN-7). Save stays off, with "Nothing changed yet", until something changes.
2. *To add:* Planner opens **Details → New task…**, or "Add a task" in the tray's empty Tasks tab. A separate pop-up opens,
   titled "New task" (no picker), with the button "Add task".
3. Both pop-ups open on the **Basics** tab. The task form has three tabs and one Save: **Basics**, **When** and **Planning**
   (which field sits on which tab is the designer's, `UI-CONVENTIONS.md` §5). A new task can be added from Basics alone; the
   rest start with sensible values.
4. The **Planning** tab holds **How often**: "Any number" or "A set number" (times a day, on how many days a week). Only with
   a set number does the tab show who it's for ("for each teacher" or "for the branch") and "Include in Auto-plan", which
   only works with a set number (BR-PLAN-46).
5. Before saving, a change that breaks planned blocks is counted (BR-PLAN-36). Save → only what changed is saved.
- *Alt:* with unsaved changes in Tasks…, the task can't be switched until they're saved or cancelled, as in the other Details pop-ups.
- *Alt:* no tasks yet → Details → Tasks… is off, with the hint "No tasks yet — add one with New task…"; the tray's Tasks tab
  says "No tasks yet." with "Add a task" (opens New task).
- *Alt:* "A set number" → "Any number" → back: who it's for and "Include in Auto-plan" come back as they were.
- *Later (`school-lists.md`):* the task's branches, and its days and time windows per branch, are set here too (UC-LIST-4); the default with "Use for every branch" (BR-LIST-41).

### UC-PLAN-12 Give a role the right to plan (agreed 2026-12-14)
Actor: Admin. Preconditions: a role the school built in Settings → Access roles.
1. Admin opens the role and ticks **"Plan the timetable"** under the Operation module (BR-PLAN-47).
2. Admin saves. Everyone holding that role (directly or through their position) may now plan (BR-PLAN-48): the **Planner**
   link shows in **Operation → Planning** and on the staff app's Manager view (BR-PLAN-58).
3. *Alt:* Admin unticks it → from their next request, the role's holders can't open the Planner or change a timetable,
   unless another role of theirs gives it. Timetables they made or published stay as they are.
- *Alt:* a built-in role (Supervisor, Operations Manager, Principal) holds it by default and can't be edited (BR-PLAN-50). To
  plan without it, or to stop a built-in holder planning, the admin uses a school-built role instead.

### UC-PLAN-13 Choose which positions are planned (agreed 2026-12-17; built v1.243.0 without step 4)
Actor: Planner (anyone who may plan) or admin. Preconditions: positions exist in Settings → Positions.
1. Planner opens **Settings → Operations → Staff to plan** (page name and layout: the designer's).
2. The page lists every position, and a **No position** row, each with a tick (BR-PLAN-64, 65). On release every row is ticked
   (BR-PLAN-67).
3. Planner unticks the positions that aren't planned (e.g. Cook, Admin) and presses Save.
4. If unticking takes anyone out of planning who has planned blocks, they're told first how many staff, and how many planned
   blocks would break at which branches (BR-PLAN-69). They save anyway or cancel.
5. Saved → from now on those staff aren't in the Planner and aren't used by Auto-plan (BR-PLAN-62). Their blocks stay, flagged
   (BR-PLAN-63).
- *Alt:* ticking a position back → its staff are in the Planner again; their blocks stop breaking a rule. No warning.
- *Alt:* every row unticked → allowed; the Planner's teacher row then has no staff and says where to tick positions
  (empty state: the designer's).
- *Error:* someone without the right to plan or admin access → no page; the server refuses (BR-PLAN-68).
- *As built (v1.243.0):* step 4's warning (BR-PLAN-69) isn't built: Save saves at once. The page groups positions by
  department, each row with how many current staff hold it; the No position row is "Staff with no position", under "Other";
  "N of M planned" sits above the list. With nothing ticked, a note says "Nobody will be planned." Discard drops unsaved
  changes. "Last changed by ⟨name⟩ on ⟨day, time⟩" shows under the list (BR-PLAN-75).
- *Alt (as built):* a colleague saved meanwhile, or a position was deleted meanwhile → BR-PLAN-75.

### UC-PLAN-14 A staff member leaves (agreed 2026-12-17)
Actor: HR (sets the Last Working Day), Planner. Preconditions: the staff member is planned in a working copy, scheduled or
published timetable.
1. HR saves the staff member's **Last Working Day** on the staff record (Personal → Employment).
2. HR is told how many planned blocks the person is on, at which branches (BR-PLAN-70). The save goes ahead.
3. *Question 24 (a), user 2026-12-17:* the people who may plan are notified, and the person's chip in the Planner shows their last
   day (BR-PLAN-71).
4. Until the Last Working Day has passed, the person is planned as usual. A timetable can't be scheduled to go live after it
   while it still has them on it (BR-PLAN-72).
5. From the day after the Last Working Day (Malaysia time), they're out of the Planner and Auto-plan (BR-PLAN-61, 62). Their
   blocks stay and break a rule (BR-PLAN-63): the live timetable keeps running with a red warning, and planners are notified
   (BR-PLAN-41).
6. To fix a published or scheduled timetable, the planner opens it. It opens: the leaver's blocks are kept in the working
   copy and marked, and a message names who and how many (BR-PLAN-63 (5)). Publish and scheduling are refused until no block
   is on them.
7. The planner moves those blocks to planner staff, by hand or with Auto-plan, then publishes or schedules the fixed
   timetable.
- *Alt:* HR clears the date or moves it later → the person is planned again from that moment; their blocks stop breaking.
- *Alt:* HR enters a Last Working Day that has already passed → steps 5 to 7 apply at once.
- *Alt:* the same applies to someone whose position stops being planned (UC-PLAN-13), with "whose position isn't planned" as
  the reason.

### UC-PLAN-8 Staff sees "Next up" on Home
Staff member opens Home → the "Next up" card shows, from their published timetable: what's on now (until when) and what
follows; else the next block today; else the first block of the next school day (BR-PLAN-29). Tapping it opens Timetable.
*Alt:* no published timetable, or no blocks → the card doesn't show.

## 6. Business rules
| ID | Rule | Source |
|---|---|---|
| BR-PLAN-1 | Every way a block enters the week (drag, swap, edit length, undo / redo, load, Auto-plan) obeys every rule below. Refused with the reason, never silently. One exception: opening a saved timetable keeps blocks on staff who are no longer planned, marked (BR-PLAN-63 (5)). | User 2026-11-27; the exception: user 2026-12-17 ("Open, mark them") |
| BR-PLAN-2 | A teacher with no working hours can't be planned; every staff member must have working hours. | User 2026-11-27 |
| BR-PLAN-3 | A teacher is planned only at branches they work at, for subjects and classes they're allowed, on their working days, within their working hours. | User 2026-11-27 |
| BR-PLAN-4 | A teacher is never double-booked — checked across every branch. | User 2026-11-27 |
| BR-PLAN-5 | A teacher's day leaves their lunch break free (their own length, else the default in Settings → Working day, 60 min if unset). Tasks that don't count as working time don't use it up. | User 2026-11-27 |
| BR-PLAN-6 | Nothing is planned in a class outside its days and hours; one thing at a time per class. | User 2026-11-27 |
| BR-PLAN-7 | Nothing is planned while the branch is closed (its opening days and hours), when set. Opening hours are set on the branch in Settings → Company → Branches, not on Working day (`branches.md` BR-BRANCH-3 to 6). | User 2026-11-28; where set: User 2026-11-30 |
| BR-PLAN-8 | A lesson is always its subject's set length. | User 2026-11-27 |
| BR-PLAN-9 | A class gets exactly the set number of lessons of a subject per week — never more. | User 2026-11-27 |
| BR-PLAN-10 | A subject appears at most its "most per day" times per class per day (default 1). | User 2026-11-27 |
| BR-PLAN-11 | A task is done only on its days, within its allowed time windows, at most N people at once (if set), and, when it has a set number, as often as set: times a day × days a week, for each teacher or for the branch (BR-PLAN-46). With "Any number", how often isn't limited. **Changing:** a task's days and time windows become per branch (`school-lists.md` BR-LIST-15; agreed, not built). | User 2026-11-27 |
| BR-PLAN-12 | Locked blocks are never moved by Auto-plan; a locked block missing its subject or teacher gets just that filled. | User 2026-11-27 |
| BR-PLAN-13 | Placeholder teachers are planned under the same rules, used by Auto-plan after real teachers, and handed to a real teacher in one checked step. They are never shown by name to staff. | User 2026-11-27 |
| BR-PLAN-14 | Each branch has at most one published timetable; publishing (now or on its date) makes the previous one past. | User 2026-11-27 |
| BR-PLAN-15 | At most 10 drafts per branch. Changes to a published timetable are saved as a new draft, never to the live one. | User 2026-11-27 |
| BR-PLAN-16 | Staff see only the published timetable — their own blocks only; a class timetable to every staff member; a team's timetables only to people above them in the reporting line (and planners / whole-school HR / admins). | User 2026-11-27 / 28 |
| BR-PLAN-17 | Staff at a branch are told when its timetable goes live; each can switch this notification off. | User 2026-11-27 |
| BR-PLAN-18 | Anyone with Planner access (Tools module) can change, from the Planner's Details → Teachers, a teacher's lunch break and the subjects and classes they can teach. **Working days and hours aren't shown there at all, not even read-only.** They're set only on the HR staff record. HR-only and pay fields are never part of it and stay refused to anyone without that access. The server refuses working-day and hours changes from anyone but HR in scope and admins (BR-PLAN-31, built). **Changing:** Planner access becomes the "Plan the timetable" function (BR-PLAN-47; agreed 2026-12-14), and through it only the lunch break and allowed subjects and classes can be changed (BR-PLAN-48). | As built 2026-11-30; working days and hours removed from the Planner by User 2026-11-30 |
| BR-PLAN-19 | A teacher's subjects and classes are each **"Any"** (no limit) or **"Only these"** (at least one ticked). The choice of classes covers every branch the teacher works at. **Changing:** the choice becomes **per branch**, "Any" or "Only these" at each branch the teacher works at (`school-lists.md` BR-LIST-16 to 21; agreed, not built). | As built 2026-11-30; changed by User 2026-11-30 |
| BR-PLAN-20 | A subject allowed for a teacher is allowed **by name at every branch they work at** (e.g. "Maths" at branch A and at branch B). **To be replaced** by `school-lists.md` BR-LIST-16 (agreed, not built): subjects become school-wide and are allowed per branch. Until then it works as written. | As built 2026-11-30; replaced by User 2026-11-30 |
| BR-PLAN-21 | ~~Teacher details can't be saved without at least one working day, a start and an end time, and an end after the start.~~ (Removed 2026-11-30: no working days or hours in Details. The staff record's own checks apply.) A teacher's own lunch break is a whole number of minutes, 0 to 240; otherwise they get the default. | As built 2026-11-30 |
| BR-PLAN-22 | Subject details are its lesson length (or not set), a daily limit of 1 to 6 per class, and lessons a week per class as a whole number from 0 to 20. The week's total (lessons, and hours when the length is set) is shown. **Changing:** 0 (or blank) will mean the class doesn't have that subject (BR-PLAN-43; agreed, not built). Today, 0 means no limit when placing by hand. **Changing:** lesson length and daily limit become school-wide; lessons a week per class has a school-wide value that a branch may override (`school-lists.md` BR-LIST-13, 14, 36; agreed, not built). | As built 2026-11-30; changed by User 2026-11-30 |
| BR-PLAN-23 | Class details are its days (at least one) and its hours (start and end, end after start). Start and end times are picked from 7 AM to 6 PM in half hours (a time already set outside that stays). **Changing:** a class's days and hours become a school-wide default that a branch may override (`school-lists.md` BR-LIST-11, 36; agreed, not built). | As built 2026-11-30 |
| BR-PLAN-24 | In the Details pop-ups, what was typed is kept as typed; Save stays off with the reason until it's valid, and only what changed is saved. **As built v1.243.0:** in Details → Classes, Subjects and Teachers, Save is always on when nothing changed (pressing it just closes); it's off only while a change is invalid. (Details → Tasks… still holds Save off with "Nothing changed yet", AC-PLAN-53.) | As built 2026-11-30 (app-wide rule) |
| BR-PLAN-25 | A timetable is named in place. Naming a new, unsaved timetable saves it as a draft under that name. A blank name is never saved. | As built 2026-11-30 |
| BR-PLAN-26 | Opening or starting a timetable replaces the editor's working copy. The planner is asked first **only** when the working copy has blocks and isn't saved as any timetable. | As built 2026-11-30 |
| BR-PLAN-27 | ~~Deleting a task needs confirmation that says how many times it's planned in this week's working copy. Its planned blocks stay on the timetable.~~ **To be replaced by BR-PLAN-34 and 35** (agreed, not built). Until then it works as struck through. | As built 2026-11-30; replaced by User 2026-11-30 |
| BR-PLAN-28 | The staff timetable shows one day (Monday to Friday) as a time grid. The grid spans the opening hours of every branch shown (7 AM to 7 PM for a branch with none set), stretched to fit any block outside them. Overlapping blocks sit side by side. Time outside the person's working hours, or a class's hours, is a plain grey band with no visible label; what it means ("Not working", "Outside class hours") is read to screen readers only. A whole day off is said in words above the grid ("You don't work on Fridays."). Today shows a "now" line. The staff timetable opens from its own tab in the staff app's bottom tab bar. | As built 2026-11-30; unlabelled grey band and Timetable as a tab: user 2026-12-01 |
| BR-PLAN-29 | Staff Home's "Next up" shows, from the person's own published blocks: what's on now and what follows; else the next block today; else the first block of the next school day. With nothing published, it doesn't show. | As built 2026-11-30 |
| BR-PLAN-30 | In the editor, the day filter and the teacher time-left breakdown are display only — they never change the plan. A teacher's breakdown shows each day's time left and the whole week's total, after resting the pointer on them for 1 second. | As built 2026-11-30 |

**Agreed 2026-11-30, not built yet** (the user's answers to open questions 3–6 and 12–15):

| ID | Rule | Source |
|---|---|---|
| BR-PLAN-31 | A staff member's **working days and working hours** can be set or changed only by someone with HR access to that person (the HR module, with that person among the staff they look after). This holds on every screen and on the server. It doesn't cover placeholder teachers: working assumption until open question 11 is answered. | User 2026-11-30 (Q3). **Built** (not released): the server refuses anyone but HR in scope and admins with "Only HR can change working days and hours." |
| BR-PLAN-32 | ~~In Details → Teachers, someone without HR access to that teacher sees their working days and hours read-only, with a note that HR sets them.~~ **Removed 2026-11-30:** the Planner doesn't show a teacher's working days or hours at all, for anyone (BR-PLAN-18). | User 2026-11-30 (Q3); removed by User 2026-11-30 |
| BR-PLAN-33 | **Every change** to a staff member's working days or hours, the first value included, is logged with: whose record, who changed it, when (Malaysia time), and the value before and after. A log entry can't be edited or deleted. **Only HR and admins** can read the log; the staff member can't see their own. It's kept as long as payroll records (7 years ⚠, to confirm with LHDN). The same log records employment-type changes (`staff-records.md` BR-STAFF-3). | User 2026-11-30 (Q3, Q12); no-edit is normal audit practice |
| BR-PLAN-34 | A task **can't be deleted while it's planned anywhere**: in any branch's working copy, in a draft, or in a scheduled or published timetable. (Tasks are shared by every branch.) "Working copy" means **only the Planner's working week** of each branch, not older stored weeks. The check counts every branch's working week, drafts, scheduled and published timetables, and **not past** ones. The refusal lists each branch and timetable, and how many times the task is planned there. The server enforces this too. A **past** timetable doesn't block deletion. When the task is deleted, its **name and colour are copied into every past timetable** that uses it (kept in the stored timetable). | User 2026-11-30 (Q4, Q13, and the copy decision); "scheduled" included because it becomes published on its date; "working copy" = the working week only: user 2026-12-01 |
| BR-PLAN-35 | A task planned nowhere can be deleted after confirmation. Once deleted, it can't come back onto any timetable by any path (undo, redo, load, Auto-plan). **Opening a past timetable** that holds a deleted task (Open loads it into the working copy) leaves that task's blocks **out**, and says so by name and count, e.g. "Left out: Lunch duty (2), deleted." Seeing a past timetable as it was, with the deleted task in its kept name and colour, needs a read-only View (backlog FB-18, not built). | User 2026-11-30 (Q4), with BR-PLAN-1; left out and named when opened: user 2026-12-01 |
| BR-PLAN-36 | Before a planning-detail change is saved, the person saving is told how many planned blocks it would break and at which branches. They then save anyway or cancel. This applies **everywhere a planning detail is saved**: the Details pop-ups, the task editor in the Planner (Details → Tasks), the staff record (Edit Teacher), Settings → Timetable, and branch opening hours (Settings → Company → Branches, `branches.md` BR-BRANCH-10). The count covers **every branch's working copy and the published and scheduled timetables, not drafts**. Drafts are still checked when opened and before they're published (BR-PLAN-37, 38). | User 2026-11-30 (Q5, Q15, and the count decision); the task pop-up confirmed included 2026-11-30 |
| BR-PLAN-37 | A block that **breaks a rule** (BR-PLAN-39) is marked in the editor with the reason, in the same words as a refusal. The editor shows how many blocks break a rule and lets the planner step to each one. This covers locked blocks, which Auto-plan leaves where they are. | User 2026-11-30 (Q5) |
| BR-PLAN-38 | A timetable can't be **published or scheduled** while any of its blocks breaks a rule. The refusal says how many blocks and leads to the first. The server enforces this too. For a timetable that's already live or scheduled, see BR-PLAN-41 and 42. | User 2026-11-30 (Q5); "scheduled" included because scheduling is publishing on a date |
| BR-PLAN-39 | A block **breaks a rule** when it fails any of BR-PLAN-2 to 11 against the details as they are *now*. **Adding (agreed 2026-12-17, not built):** a block on someone who isn't planner staff (they've left, or their position isn't planned) breaks a rule too (BR-PLAN-63). A class with *fewer* lessons of a subject than its lessons a week is not breaking; it shows as "still short", as today. A class with *more* is breaking. | User 2026-11-30 (Q5); "short isn't breaking" as built |
| BR-PLAN-40 | In the editor, a teacher carries a quiet warning when they have **no working hours**. A class carries one when it has **no hours**, or **no subjects** (no lessons a week of any subject). The reason shows on hover, with a way to where it's fixed. A class's hours lead to Details → Classes, and a class's subjects to Details → Subjects. A teacher's missing working hours lead to the teacher's **HR staff record** for someone with HR access to that teacher. For anyone else there's no link, and the warning says HR must set them. The warning never stops other planning. **Adding:** a teacher with "Nothing allowed yet" at the branch being planned carries the same kind of warning, leading to Details → Teachers (`school-lists.md` BR-LIST-37; agreed, not built). | User 2026-11-30 (Q6); teacher hours lead to HR, User 2026-11-30 |
| BR-PLAN-41 | When the **published** timetable starts breaking a rule (e.g. HR shortens someone's hours), it **keeps running**. It shows a red warning on the Planner home and in the editor, and the people with Planner access are notified. | User 2026-11-30 (Q14) |
| BR-PLAN-42 | A **scheduled** timetable that breaks a rule on its date **doesn't go live**. The published one stays until the scheduled one is fixed, and the people with Planner access are notified. | User 2026-11-30 (Q14) |
| BR-PLAN-43 | **Lessons a week of 0 (or blank) means the class doesn't have that subject.** A lesson of that subject can't be placed in that class by any path. Lowering it to 0 makes the class's planned lessons of that subject break a rule (BR-PLAN-39). | User 2026-11-30 |
| BR-PLAN-44 | **A lesson with no teacher stops Publish and scheduling**, the same as a block that breaks a rule (BR-PLAN-38, and BR-PLAN-41 and 42 for a live or scheduled one). No class may be left without a teacher. A task with no one on it **never** stops Publish. A lesson on a placeholder teacher counts as having a teacher (BR-PLAN-13). | User 2026-11-30 (child safety; Q17 lessons only; Q18 placeholders count) |

**Agreed 2026-11-30, built v1.218.0** (task setup; shipped with `task-categories.md`; on the test site, not yet in production):

| ID | Rule | Source |
|---|---|---|
| BR-PLAN-45 | **Tasks are set up in one place: the Planner's Details menu.** Adding, changing and deleting a task happen only there, and **creating and editing are separate**: (1) **Details → Tasks…** edits existing tasks: the task picker is the pop-up's title, "Delete task" is there, and Save stays off with "Nothing changed yet" until something changes. With no tasks it is off, with the hint "No tasks yet — add one with New task…". (2) **Details → New task…** opens a separate pop-up titled "New task", with the button "Add task". Both open on the Basics tab. The tray's Tasks tab only lists tasks to drag onto the week: no edit pencil, no "+ New task" and **no link to edit tasks**. An empty tab says "No tasks yet." with "Add a task", which opens New task. Settings has **no Tasks page** (Settings → Operations → Tasks is retired); task categories have their own Settings page (`task-categories.md` BR-TCAT-19). Who may set up tasks is unchanged: Planner access (today the Tools module, through access roles; **changing** to the "Plan the timetable" function, BR-PLAN-47). | Designer's decision, agreed by the user 2026-11-30; no tray link ("edit task no need to show here") and separate create ("separate create task … by not combining into the task popup"): user 2026-11-30 |
| BR-PLAN-46 | **How often a task is done** is either **"Any number"** (no limit: as often as wanted, on its days and in its time windows) or **"A set number"** (times a day, on all or some of its days a week). Only a task with a set number has: (1) **who the number is for**, "for each teacher" (each teacher needs their own, e.g. lunch) or "for the branch" (the branch needs it that often in total, e.g. gate duty); and (2) **"Include in Auto-plan"**. With "Any number" those two settings are hidden, **kept as they were**, and have no effect: Auto-plan places only tasks with a set number, and there's nothing to count per teacher or per branch. Choosing "A set number" again brings them back unchanged. All of this sits on the task editor's **Planning** tab (tabs Basics · When · Planning). This replaces the old "Limit how often" and "Every teacher needs it" switches in wording only; no planning behaviour changes. | Designer's spec (`UI-CONVENTIONS.md` §5), agreed by the user 2026-11-30; behaviour as built (checked in the code 2026-11-30) |

**Agreed 2026-12-14, not built: who may plan the timetable.** The user: "supervisor should be able to plan the timetable". The
main session set the working defaults below (not asked of the user). **Agreed 2026-12-14** (the user answered questions 19,
20 and 22; ADR 0034), except BR-PLAN-54, which rests on question 21's working answer. Wherever
another rule in this document says "Planner access" or "the Tools module", it means this function once it's built.

| ID | Rule | Source |
|---|---|---|
| BR-PLAN-47 | **"Plan the timetable" is an access function.** Planning the timetable is given by an access function, **"Plan the timetable"**, in the **Operation** module, listed in Settings → Access roles with the other Operation functions. A role with it also opens the Operation module. It's given to a role (built-in or school-built), never to a job title or a named person, and an admin may give it to a school-built role or take it away. Admins may always plan. The function's description shown in Settings → Access roles is exactly: "Open the Operations Planner for every branch: plan the week, Auto-plan, keep drafts, publish, schedule or unpublish timetables, and keep classes, subjects, tasks and the working day. Sees colleagues’ planning details only — never phone, date of birth or pay." That text is a summary for admins; what the function allows and never allows is BR-PLAN-48 to 57. | User 2026-12-14 ("supervisor should be able to plan the timetable"); configurable: house rule (who-can-do-what is never hard-coded) and main session working default 2026-12-14; Operation module (where the Planner link already sits, and the module the Supervisor role holds): BA working default; ADR 0002, 0026 |
| BR-PLAN-48 | **What it allows: everything about planning that the Tools module allows today, and nothing else.** (1) Open the Planner home and the editor, for every branch (BR-PLAN-49). (2) Plan by hand, lock, Auto-plan, copy a week, check clashes. (3) Save, name, open and delete drafts and saved timetables. (4) **Publish now, schedule and unpublish** (BR-PLAN-54). (5) Set up tasks (Details → Tasks…, New task…; BR-PLAN-45) and placeholder teachers. (6) Change planning details from the Details menu (BR-PLAN-18): a teacher's lunch break and allowed subjects and classes; subjects' and classes' details; add and delete classes and subjects; copy a branch's set-up. (7) The planning pages in Settings: Settings → Timetable (Classes, Subjects), Settings → Operations → Task categories (`task-categories.md` BR-TCAT-3), and **Settings → Working day** (the school's default lunch break; today an admin-only page). (8) Read any staff member's published timetable (BR-PLAN-16). (9) Receive what BR-PLAN-41 and 42 send to "the people with Planner access". It **never** allows: a staff member's working days and hours (HR, BR-PLAN-31), HR-only or pay fields (BR-PLAN-18), seeing staff personal fields (BR-PLAN-53), changing **any staff-record field other than a teacher's lunch break and allowed subjects and classes** (so not their name, colour or branches; BR-PLAN-18), adding or removing staff, anyone's personal tasks (BR-PLAN-57), or school events planning (BR-PLAN-56). | Main session working default 2026-12-14 ("the whole planner as a Tools user has it today"); list checked against the code 2026-12-14 (§13); Settings → Working day opened to planners: main session 2026-12-14, on the architect's plan (ADR 0034) |
| BR-PLAN-49 | **Whole school, as today.** Anyone who may plan, plans every branch, whichever branches they work at themselves. There's no per-branch limit. | Main session working default 2026-12-14 (as today) |
| BR-PLAN-50 | **Who has it by default.** Built-in roles: **Supervisor**, **Operations Manager** (its description is "everything a Supervisor can, plus…") and **Principal** (it holds every function but publishing profit sharing). No other built-in role: not Teacher, Team Lead, HR Manager, HR Director, Accounts Executive, Finance Manager, Marketing Executive, Front Desk Officer or Analyst. Admins always may. The built-in Supervisor and Operations Manager descriptions say they may plan the timetable. | User 2026-12-14 (Supervisor); Operations Manager, Principal, admins, no other built-in role: main session working default 2026-12-14 |
| BR-PLAN-51 | **It gives none of the rest of Tools.** Holding "Plan the timetable" doesn't open the Tools menu or anything in it: WhatsApp and message templates, the enquiry and job application forms and form links, bug reports and feature requests. Those stay with the Tools module, unchanged. | Main session working default 2026-12-14 |
| BR-PLAN-52 | **The Tools module alone no longer plans.** After release, the Planner and every planning action need "Plan the timetable" (or an admin login); the Tools module without the function opens none of it, and the Tools module's own description no longer lists the Planner. **On the release day only**, every school-built role that has the Tools module is given **both the Operation module and the function** once (the role editor shows a function only under a ticked module), so nobody who plans today loses it; after that, the two are independent. | User 2026-12-14 ("what i mean is the planner": supervisors get the Operations Planner); Tools alone no longer plans, with the one-time grant: main session decision 2026-12-14 on the architect's recommendation (ADR 0034), open question 19 (b); Operation module in the grant: ADR 0034 |
| BR-PLAN-53 | **A planner sees only what planning needs about colleagues.** Someone who may plan but has no other access to a colleague's full record (no HR access to that person, no Finance or Analysis module) gets for that colleague only what the Planner shows and uses: name, colour, active or not, branches, working days and hours (read-only), lunch break, and allowed subjects and classes. **Never** their phone number, date of birth, any other HR-only field (BR-PLAN-18) or pay. **The Tools module no longer gives full staff records either**: with the Planner gone from Tools, nothing in Tools uses them. Their own full record, and their team's through HR access, are unchanged. | User 2026-12-14 (Q20: "Planning fields only"); Tools losing full records: main session 2026-12-14 on the architect's plan (ADR 0034); data minimisation under PDPA 2010 ⚠ (General and Security Principles; to confirm with JPDP) |
| BR-PLAN-54 | **Planning and publishing go together.** Anyone who may plan may also publish now, schedule and unpublish. There's no separate publish permission and no sign-off step. Every publish and schedule still passes the checks every planner meets (BR-PLAN-38, 44 when built). | Main session working default 2026-12-14 ("publish / unpublish" included); BA (open question 21, recommendation (a)) |
| BR-PLAN-55 | **HR access to planning data is unchanged for their own team, and gives nothing outside it.** (1) Without "Plan the timetable", the HR module still lets its holders read the class and subject lists. (2) **HR for a staff member** (whole-school HR, or HR whose team that person is in) changes that person's planning details (lunch break, allowed subjects and classes) on the staff record as today, and sets their working days and hours (BR-PLAN-31). (3) **Someone who isn't that person's HR** changes only those three planning fields on that person's staff record, and only if they hold "Plan the timetable"; every other field is refused ("Only HR can change: …"). (4) **HR for one team, without the function, changes nothing** on the staff record of someone outside their team: not the lunch break, not allowed subjects or classes, not any other field; the server refuses it as outside their team. (5) Whole-school HR still reads any staff member's published timetable (BR-PLAN-16). HR access never opens the Planner or changes a timetable. | As built (checked in the code 2026-12-14); main session 2026-12-14 ("HR roles unchanged"); (3) and (4) close an older gap found in code review 2026-12-14 (HR for one team could change those three fields for anyone): main session decision 2026-12-14 |
| BR-PLAN-56 | **Planning the timetable isn't planning school events.** "Plan the timetable" gives nothing in school events, and "Plan school events" gives nothing in the Planner. The default holders of event planning are unchanged: the Principal only (`school-events.md` BR-EV-50). So a Supervisor sees **Planner** and **Upcoming Events** in Operation → Planning, but not Event Planning. | `school-events.md` BR-EV-50 (user 2026-12-03, "only principal… planning"), unchanged; BA |
| BR-PLAN-57 | **Planning never shows personal tasks.** "Plan the timetable" gives no sight of anyone's personal tasks. The Planner shows none, even to a planner who is the person's manager (`personal-tasks.md` BR-PTASK-6); a planner sees a team member's personal tasks only in My team, through the reporting line (BR-PTASK-26). A planner may place a lesson over a personal task with no warning. | `personal-tasks.md` BR-PTASK-6, 26 (user 2026-12-09), unchanged |
| BR-PLAN-58 | **Menu and pages follow the function.** The **Planner** link shows in **Operation → Planning** and as the Planner tile on the staff app's Manager view to anyone who may plan, and to no one else. The Planning heading shows when at least one of its links does (Planner, Event Planning, Upcoming Events; `school-events.md` BR-EV-54). Opening the Planner, or a planning page in Settings, without the function shows the No access page, and the server refuses every planning request. Someone whose only module is Tools no longer lands on the Planner after signing in. | BA, as built for school events (BR-EV-54); UI placement: the designer's |
| BR-PLAN-59 | **Who published is recorded and shown.** (1) Each time a timetable is **published now**, **scheduled**, **unpublished** or has its **schedule cancelled**, the person who did it and when (Malaysia time) are recorded on that timetable. Only the latest of these is kept (no history). (2) When a scheduled timetable goes live on its date by itself, the person who scheduled it **counts as its publisher**, dated the day it went live. (3) On the Planner home, the timetable's line starts with who changed its status, by status: **Published** "Published by ⟨name⟩ on 14 Dec" (the day it went live); **Scheduled** "Scheduled by ⟨name⟩", with no date in this part (the "Publishes on 1 Jan 2027" pill beside it gives the date); **Past** "Was published by ⟨name⟩ on 30 Nov" (the day it went live); **Draft** after an unpublish "Unpublished by ⟨name⟩ on 20 Dec", after a cancelled schedule "Schedule cancelled by ⟨name⟩ on 20 Dec". (4) Dates are short, in Malaysia time: day and month ("14 Dec"), with the year only when it isn't the current year in Malaysia ("30 Nov 2025"). (5) **No name when it isn't known**: a timetable never published, scheduled or unpublished since this was built, or whose latest recorded action doesn't fit its status, shows no "by" part; the line is as before. (6) It's shown to everyone who may plan; staff never see it. Who did it can't be edited. An admin login is shown by its account name. | User 2026-12-14 (Q22: "Yes, record and show it"); wording, short dates and placement: the designer's spec (`UI-CONVENTIONS.md` §5 "Who changed a timetable's status"), agreed as BA working default 2026-12-14; latest only, schedule cancelled as its own action: as built (checked in the code 2026-12-14) |

**Agreed 2026-12-17: who is planned. First slice built v1.243.0 (§11); BR-PLAN-73 to 76 added as built.** The user, 2026-12-17: "resign teacher should
not show here. and some staff is not a teacher, so allow user to tick what position staff to use"; and again: "fix the still
showing resign teacher problem, and some staff is not teacher, they shouldn't be auto plan". Both needs are agreed. Rules
marked Q23, Q25, Q26, Q27 follow the main session's defaults (decided, not asked of the user). Rules marked **Q24** follow the user's answer
(a), "Show it" (2026-12-17).

| ID | Rule | Source |
|---|---|---|
| BR-PLAN-60 | **Only planner staff are planned.** A staff member is **planner staff** when all three hold: (1) they haven't left (BR-PLAN-61); (2) their record isn't removed; (3) their position is ticked in Settings → Operations → Staff to plan, or they have no position and **No position** is ticked (BR-PLAN-64, 65). Placeholder teachers are always planner staff (BR-PLAN-66). At a branch, only planner staff who work there are offered, as today (BR-PLAN-3). | User 2026-12-17 ("resign teacher should not show here"; "allow user to tick what position staff to use"); removed records: as built |
| BR-PLAN-61 | **When someone has left.** A staff member has left from the **day after their Last Working Day**, Malaysia time. On the Last Working Day itself they're still planner staff, because they work that day. If HR clears the date or moves it later, they're planner staff again at once. A Last Working Day saved in the past counts at once. | User 2026-12-17; the day boundary is the one built for signing in ("They can sign in until the end of this day", `staff-records.md`), confirmed by the main session 2026-12-17 (the same "has left" test as signing in) |
| BR-PLAN-62 | **Everywhere in planning, by every path.** Only planner staff: (1) show in the editor's teacher row (with their time left), Teacher view, the Details → Teachers picker and the week's export; (2) can be put on a block, lesson or task (**Q27 (a)**: someone not planned does no planned tasks either, e.g. gate duty), by drag, swap, assign, undo / redo or Auto-plan (BR-PLAN-1); opening a saved timetable isn't putting them on a block: it keeps the blocks they already had, marked (BR-PLAN-63 (5)); (3) are used by Auto-plan, for lessons and for tasks **"for each teacher"** (e.g. a lunch is planned only for planner staff, BR-PLAN-46); (4) can take over a placeholder's blocks (BR-PLAN-13). Putting anyone else on a block is refused with the reason: "⟨name⟩ has left." or "⟨name⟩'s position isn't planned (Settings → Operations → Staff to plan)." The server enforces this too. | User 2026-12-17 ("they shouldn't be auto plan"); BR-PLAN-1 (every path); tasks too: Q27 (a), main session default 2026-12-17 |
| BR-PLAN-63 | **Their planned blocks are never removed by themselves.** When someone stops being planner staff (they leave, their position is unticked, their position is changed to an unticked one, or No position is unticked), their blocks stay where they are in the working copy, drafts, scheduled and published timetables. There they **break a rule** (a new case of BR-PLAN-39), so: (1) the editor marks them with the reason (BR-PLAN-37); (2) a timetable holding them can't be published or scheduled (BR-PLAN-38); (3) the live timetable keeps running with a red warning, and the people who may plan are notified (BR-PLAN-41); (4) a scheduled one doesn't go live (BR-PLAN-42); (5) **opening** a saved timetable that holds them (published, scheduled or a draft) opens it: their blocks are kept in the working copy and marked as in (1), and the planner is told who and how many (e.g. "3 blocks are on A, who has left."; wording the designer's). Publish and scheduling stay refused, as in (2), until no block is on them. Auto-plan never plans them again: lessons it re-plans go to planner staff. **Q23 (a):** a **locked** lesson on them counts as missing its teacher, so Auto-plan fills only the teacher and keeps the class and time (BR-PLAN-12). Anything Auto-plan doesn't re-plan stays marked for the planner to fix by hand. **Past** timetables keep them as they were. | BA, following the user's decisions BR-PLAN-36 to 42 (2026-11-30) and the house rule never to change data by itself; locked lessons: Q23 (a), main session default 2026-12-17; opening (5): user 2026-12-17 ("Open, mark them") |
| BR-PLAN-64 | **Staff to plan (the setting).** One school-wide list of every position in Settings → Positions, each with one tick, "Planned", plus a **No position** row. It's the same for every branch. Changing it never changes anyone's position, staff record, branches or access roles. It gives or takes away no access: who **plans** is the "Plan the timetable" function (BR-PLAN-47); this list decides who **is planned**. Positions are listed in their Settings → Positions order. | User 2026-12-17; the Planner's own setting: main session 2026-12-17 (Q26 (a)); school-wide: BA default (positions are school-wide) |
| BR-PLAN-65 | **Staff with no position** are planned only while **No position** is ticked. Not everyone has a position, so they're never left out by default. | House rule (not everyone has a position: `staff-records.md` BR-STAFF-13, user 2026-12-04); Q25 (a), main session default 2026-12-17 |
| BR-PLAN-66 | **Placeholder teachers aren't affected.** They have no position and no Last Working Day, aren't listed in Staff to plan, and are always in the Planner and used by Auto-plan after real staff (BR-PLAN-13). | BA (a placeholder stands for someone not hired yet; BR-PLAN-13) |
| BR-PLAN-67 | **Nothing disappears on release.** On release, every existing position and No position are ticked, so the Planner shows the same people as before, less only those who have left. **Q25 (a):** a position added later starts ticked; the school unticks it if it isn't planned. | Main session's brief 2026-12-17 ("nothing disappears unexpectedly"); release and new positions: Q25 (a), main session default 2026-12-17 (the safest: nobody planned today disappears) |
| BR-PLAN-68 | **Who may change it.** Anyone who may plan (the "Plan the timetable" function, BR-PLAN-47) and admins. Everyone else gets no page, and the server refuses the change. The page sits in **Settings → Operations**, with Classes, Subjects, Task categories and Working day (so it joins the planning pages of BR-PLAN-48 (7)). Its name, layout and wording are the designer's. | Main session 2026-12-17 ("the Planner's own setting"; Q26 (a)) |
| BR-PLAN-69 | **Before unticking is saved**, the person saving is told how many staff it takes out of planning (with their names) and how many planned blocks would break, at which branches. They then save anyway or cancel. The count is the one of BR-PLAN-36: every branch's working copy and the published and scheduled timetables, not drafts. Ticking never warns. A change that takes nobody out of planning, or touches no planned blocks, saves without asking. | BR-PLAN-36 (user 2026-11-30: warn wherever a planning detail is saved) |
| BR-PLAN-70 | **HR is told when a Last Working Day touches planned blocks.** When HR saves a Last Working Day (new, or earlier than before) for someone on blocks in a working copy, published or scheduled timetable, HR is told how many blocks and at which branches. The save always goes ahead: a resignation is never refused because of the timetable. The same applies when HR changes someone's position to one that isn't planned. | BA, as `staff-records.md` BR-STAFF-16 (warn HR about direct reports, user 2026-12-04) and BR-PLAN-36 |
| BR-PLAN-71 | **A future leaver is planned until they leave.** Someone whose Last Working Day is today or later stays planner staff and is planned as usual, Auto-plan included. **Q24 (a):** their chip in the editor carries a quiet note with their last day ("Last day 31 Dec"; wording the designer's), and when a Last Working Day is saved for someone on a published or scheduled timetable, the people who may plan are notified (who, their last day, and which branches' timetables they're on). | BA; the chip note and notice: user 2026-12-17 (Q24 (a), "Show it") |
| BR-PLAN-72 | **No timetable goes live with someone who will have left.** A timetable can't be **scheduled** for a date after the Last Working Day of anyone on it; it's refused with who and their last day. Publishing now is allowed (they still work today). If a Last Working Day is set or brought forward after a timetable was scheduled, the scheduled one doesn't go live on its date while it still holds them (BR-PLAN-42), and the people who may plan are notified. | BR-PLAN-38 and 42 (user 2026-11-30), applied to the go-live date; child safety (a lesson must have a teacher, BR-PLAN-44) |
| BR-PLAN-73 | **The Planner home never gives an all-clear it can't back.** The working-copy card shows, in red, "N blocks on staff who aren’t planned" while the working copy holds any. If who is planned can't be loaded, it shows, in amber, "Couldn’t check who’s planned" instead of the all-clear. The editor's Teachers tab then shows the error with Retry, never everyone. | As built v1.243.0 (added in code review) |
| BR-PLAN-74 | **Finding the blocks on staff who aren't planned.** In the editor, a red header chip, "N break(s) a rule", goes to the next such block on each tap. A refused Publish offers "Go to the first" (in the editor) or "Open in the editor" (on the Planner home). Both walk the blocks in day, time, then class-row order. If a day filter hides the block, it's cleared (every day shown again). Publish stays off, with the reason (e.g. "3 blocks are on A, who has left — give them to another teacher to publish"). Each marked block says "Give it to another teacher, or delete it." | As built v1.243.0 |
| BR-PLAN-75 | **Staff to plan keeps each person's own changes.** The page holds only the ticks this person changed, over the latest saved list: a colleague's save shows for every row not touched here. A change set back to the saved value is dropped. If a save is refused because a position was deleted meanwhile, the list refreshes, changes on that position are dropped, the rest are kept, and Save works again ("A position was deleted meanwhile — the list is updated, so save again."). Who saved last and when is kept and shown. | As built v1.243.0 |
| BR-PLAN-76 | **A future leaver's last day** shows on their chip and at the top of their Details → Teachers page: "Last day today", "Last day 31 Dec", with the year only outside the current Malaysian year. Planners get it only for planned staff whose last day is still ahead. | As built v1.243.0 (BR-PLAN-71, Q24 (a)) |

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
| AC-PLAN-8 | Given a planner changes only a teacher's lunch break in Details → Teachers, when they save, then only the lunch break is saved. No working day, working hour, HR-only or pay field is sent. | 18, 24 |
| AC-PLAN-9 | Given a user with Tools but not HR access, when they try to change a teacher's position or pay through the same save, then it's refused with the reason. | 18 |
| AC-PLAN-10 | Given teacher details with a lunch break of "abc" or 300 minutes, or "Only these" with nothing ticked, then Save is off and the reason shows under that field. | 19, 21, 24 |
| AC-PLAN-11 | Given a teacher who works at branches A and B, when the planner allows only "Maths", then Maths is allowed at both A and B. *(To be replaced by `school-lists.md` AC-LIST-15 and 17 with BR-PLAN-20.)* | 20 |
| AC-PLAN-12 | Given subject details, when a class's lessons a week is "2.5" or 21, then Save is off with that class's name. When classes have 2 and 3 lessons of 30 min, then the total reads "5 lessons · 2.5 h a week". | 22, 24 |
| AC-PLAN-13 | Given class details with no day ticked, or an end before the start, then Save is off with the reason. | 23, 24 |
| AC-PLAN-14 | Given unsaved changes in a Details pop-up, when the planner tries to switch to another teacher, subject or class, then they can't until they save or cancel. | 24 |
| AC-PLAN-15 | Given a new timetable that isn't saved yet, when the planner types a name and presses Enter, then a draft with that name is saved and opened. When the name is left blank or Escape is pressed, then nothing is saved. | 25 |
| AC-PLAN-16 | Given the working copy is saved as a draft, when the planner opens another timetable from the Planner home, then it opens without asking. Given the working copy has blocks but isn't saved as any timetable, then the planner is asked first. | 26 |
| AC-PLAN-17 | ~~Given a task planned 3 times this week, when the planner deletes it, then the confirmation says it's planned 3 times and the blocks stay. On Cancel, nothing changes.~~ To be replaced by AC-PLAN-29 to 31. | 27 |
| AC-PLAN-18 | Given a branch open 7:30 AM–6 PM and a teacher working 8 AM–5 PM on Monday to Thursday, when they open Mine for Monday, then the grid runs 7 AM–6 PM, with 7–8 AM and 5–6 PM as plain grey bands showing no text, each read to a screen reader as "Not working". On Friday, it says "You don't work on Fridays." above the grid. On a phone, Timetable is a tab in the bottom tab bar. | 28 |
| AC-PLAN-19 | Given two blocks at overlapping times on one day, when the staff timetable shows that day, then they sit side by side, and other blocks are full width. | 28 |
| AC-PLAN-20 | Given a branch with no opening hours set, when its timetable is shown, then the grid spans 7 AM–7 PM, stretched for any block outside that. | 28 |
| AC-PLAN-21 | Given it's Tuesday 9:15 AM and the teacher has blocks 9–10 AM and 10:30–11 AM, then Next up says "Now · until 10 AM" and "Then …, 10:30 AM". At 10:10 AM it says "Next · 10:30 AM". After Friday's last block, or at the weekend, it shows Monday's first block. | 29 |
| AC-PLAN-22 | Given a staff member at a branch with no published timetable, when they open Home, then no Next up card shows. | 29 |
| AC-PLAN-23 | Given the day filter set to Monday and Tuesday, then only those days show and no block changes. The teacher time-left breakdown shows each day and a "Whole week" total. | 30 |

**Agreed 2026-11-30, not built yet:**

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-PLAN-24 | Given any user (with or without HR access) opens Details → Teachers on a teacher, then no working days or hours are shown, not even read-only. The lunch break, subjects and classes can be changed and saved. *(As built 2026-11-30.)* | 18 |
| AC-PLAN-25 | Given a user with Tools access but no HR access to a teacher, when they send a change to that teacher's working days or hours to the server by any route, then it's refused with "Only HR can change working days and hours." and nothing changes. *(Built.)* | 31 |
| AC-PLAN-26 | Given a user with HR access to a teacher (with or without Tools), when they change the teacher's working hours on the staff record, then the change is saved. | 31 |
| AC-PLAN-27 | Given HR changes a teacher's hours from 8 AM–5 PM to 8 AM–3 PM, then one log entry records the teacher, the HR user, the date and time (Malaysia time), "8 AM–5 PM" before and "8 AM–3 PM" after. A change to only the lunch break, subjects or classes adds no entry. | 33 |
| AC-PLAN-28 | Given a log entry exists, when anyone tries to edit or delete it, then they can't. | 33 |
| AC-PLAN-29 | Given a task planned 2 times in branch A's working copy, 1 time in branch B's draft "Term 2", and 3 times in branch A's published timetable, when the planner deletes it, then it's refused and the dialog lists those three places and counts. The task still exists. | 34 |
| AC-PLAN-30 | Given the same task, when a delete request reaches the server directly, then it's refused too. | 34 |
| AC-PLAN-31 | Given a task planned nowhere, when the planner deletes it and confirms, then it's deleted. When they then press Undo, or load a saved timetable that held it, then no block with that task comes back and they're told why. | 35, 1 |
| AC-PLAN-32 | Given 4 lessons planned for a teacher at 3–5 PM, when HR changes the teacher's end time to 3 PM on the staff record, then before saving they're told "4 planned blocks would break a rule", with the branch. Cancel leaves everything as it was. Save saves the change. | 36 |
| AC-PLAN-33 | Given the change above was saved, when the editor shows that teacher's week, then those 4 blocks are marked with "outside their working hours", the editor shows "4 break a rule", and the planner can step through them. Locked blocks among them are marked too. | 37, 39 |
| AC-PLAN-34 | Given a draft with at least one block that breaks a rule, when the planner publishes it now, or schedules it for a date, then it's refused with the count. The same request sent straight to the server is refused too. After the blocks are fixed, it publishes. | 38 |
| AC-PLAN-35 | Given a class with 2 lessons a week of Maths and 2 planned, when Maths is changed to 3 a week, then nothing is marked as breaking (the class is "still short"). When it's changed to 1 a week, then the Maths lessons of that class are marked as over. | 39 |
| AC-PLAN-36 | Given a teacher with no working hours, a class with no hours, and a class with no lessons a week of any subject, when the planner opens the editor, then each carries a warning and the reason shows on hover. The class warnings open Details → Classes or Subjects. For a user with HR access to that teacher, the teacher warning opens the teacher's HR staff record. Planning other teachers and classes still works. | 40 |
| AC-PLAN-37 | Given a planner without HR access to a teacher who has no working hours, when they hover over the warning, then it says HR must set the working hours, and it offers no link. | 40 |
| AC-PLAN-38 | Given log entries for a teacher's hours, when HR or an admin opens them, then they see them. When the staff member themselves, or anyone else, asks for them, then it's refused. | 33 |
| AC-PLAN-39 | Given a task "Lunch duty" used only in a past timetable (2 blocks), when the planner deletes it, then it's deleted. When the planner then opens that past timetable, then the 2 blocks are left out and the Planner says "Left out: Lunch duty (2), deleted." | 34, 35 |
| AC-PLAN-40 | Given 2 lessons planned for a teacher at 4–5 PM, when HR shortens the teacher's hours to end at 3 PM on the staff record (Edit Teacher), then before saving HR is told "2 planned blocks would break a rule", with the branch. The same happens for a class's hours changed in Settings → Timetable, and for a branch's opening hours. | 36 |
| AC-PLAN-41 | Given the published timetable has blocks for a teacher at 4–5 PM, when HR shortens the teacher's hours to 3 PM, then the published timetable stays live for staff, the Planner home and editor show a red warning, and the people with Planner access are notified. | 41 |
| AC-PLAN-42 | Given a timetable scheduled for 1 January that breaks a rule on that date, when the date comes, then it doesn't go live, the current published one stays, and the people with Planner access are notified. Once it's fixed, it can go live. | 42 |
| AC-PLAN-43 | Given class N1 has Art at 0 lessons a week (or blank), when anyone places an Art lesson in N1 by drag, swap, undo, load or Auto-plan, then it's refused with the reason. | 43 |
| AC-PLAN-44 | Given N1 has 2 Art lessons planned, when Art's lessons a week for N1 is changed to 0, then before saving the person is told 2 blocks would break, and after saving both are marked as breaking a rule. | 43, 36, 37 |
| AC-PLAN-45 | Given a draft with one lesson that has no teacher, when the planner publishes or schedules it, then it's refused with the count, and the server refuses it too. Given the only block with no one on it is a task, or a lesson is on a placeholder teacher, then it publishes. | 44, 13 |
| AC-PLAN-46 | Given a teacher's lessons at 4–5 PM in branch A's working copy (2), branch B's published timetable (1) and a draft (3), when their hours are cut to end at 3 PM, then the pre-save count is 3, naming branches A and B. The draft's blocks aren't counted, but they're marked when the draft is opened. | 36 |
| AC-PLAN-47 | Given a task used only in a past timetable, when it's deleted, then the stored past timetable keeps the task's name and colour on its blocks (so the deleted task is named when the timetable is opened, AC-PLAN-39). Given a task planned only in an older stored week of the working copy (not the working week), when it's deleted, then the delete isn't refused. | 34, 35 |
| AC-PLAN-48 | Given a task planned in the working copy, when its days are narrowed in Details → Tasks so 2 planned blocks fall outside them, then before saving the planner is told 2 blocks would break. | 36 |
| AC-PLAN-49 | Given the Planner with tasks, then the tray's Tasks tab shows the tasks to drag with no pencil, no "+ New task" and no link to edit tasks. Given no tasks, the tab says "No tasks yet." and "Add a task" opens the New task pop-up, and Details → Tasks… is off with "No tasks yet — add one with New task…". Given Settings, there's no Tasks page. | 45 |
| AC-PLAN-50 | Given Details → New task…, then a pop-up titled "New task" (no task picker) opens on Basics. When the planner adds "Staff meeting" with only Basics filled in and presses "Add task", then it's saved, with "Any number" as how often. | 45, 46 |
| AC-PLAN-53 | Given Details → Tasks…, then the pop-up opens on Basics for the first task by name, with the task picker as its title and "Delete task"; Save is off with "Nothing changed yet". When the planner changes a field, Save turns on, and the task can't be switched in the picker until the change is saved or cancelled. | 45, 24 |
| AC-PLAN-51 | Given "Lunch" with a set number of 1 a day, "for each teacher" and "Include in Auto-plan" on, when the planner switches to "Any number", then those two settings are hidden. When they switch back to "A set number" before saving, both come back as they were. When they save with "Any number", then Auto-plan doesn't place Lunch, and placing Lunch by hand isn't limited by a count. | 46, 11 |
| AC-PLAN-52 | Given today's tasks, when the release with the new task editor starts, then every task plans exactly as before: a task that had "Limit how often" off shows "Any number"; one that had it on shows "A set number" with the same numbers, "for each teacher" where "Every teacher needs it" was on (else "for the branch"), and the same "Include in Auto-plan". The week Auto-plan makes follows the same rules. | 46 |

**Agreed 2026-12-14, not built: who may plan the timetable.**

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-PLAN-54 | Given a user whose only access role is the built-in **Supervisor**, when they open the Operation menu, then **Operation → Planning** shows **Planner**. When they open it, then the Planner home and the editor open for any branch, and they can place a lesson, run Auto-plan, add a task (Details → New task…), save and name a draft, **publish** it now (it goes live and that branch's staff are notified), **schedule** another for a date, and **unpublish**. The same requests sent straight to the server succeed. | 47, 48, 50, 54 |
| AC-PLAN-55 | Given the same Supervisor, then there's no **Tools** menu, and no WhatsApp, Message Templates, Enquiry Form, Job Application Form or Form Links anywhere, nor Bug Reports or Feature Requests in the account menu. When they ask the server for bug reports or feature requests, then it's refused. | 51 |
| AC-PLAN-56 | Given a user whose only access role is the built-in **Teacher**, then no Planner link shows in the Operation menu or the Manager view. When they open the Planner's address, then the No access page shows. When they send the server any planning request (place a block, run Auto-plan, add a task, publish), then it's refused and nothing changes. They still see their own timetable (Mine) and By class. | 50, 58, 16 |
| AC-PLAN-57 | Given a school-built role with the Operation module and **"Plan the timetable"** ticked, and no Tools module, when someone holding only that role plans and publishes, then it works as in AC-PLAN-54, and AC-PLAN-55 holds for them. When an admin unticks the function and saves, then their next planning request is refused, the Planner link is gone, and the timetables they made stay as they are. | 47, 48, 51, 52 |
| AC-PLAN-58 | Given a school-built role with the Operation module but **not** "Plan the timetable", then its holder sees no Planner link and every planning request is refused. | 47, 58 |
| AC-PLAN-59 | Given users holding only the built-in **Operations Manager** role, only the **Principal** role, or an **admin** login, then each can open the Planner and plan and publish as in AC-PLAN-54. In Settings → Access roles, the built-in Supervisor, Operations Manager and Principal roles show "Plan the timetable" ticked, under Operation, and no other built-in role does. | 50, 47 |
| AC-PLAN-60 | Given users holding only **Team Lead**, **HR Manager** or **HR Director**, then none sees the Planner link and every planning request is refused. HR Manager and HR Director still read the class and subject lists, still change a teacher's working hours on the staff record (HR in scope), and still read any staff member's published timetable. Team Lead still reads their team's timetables in My team. | 50, 55, 16 |
| AC-PLAN-61 | Given a school-built role with the **Tools** module and not the function, after release, when its holder opens the Planner or sends a planning request, then it's refused; the Tools menu still shows WhatsApp, templates and forms; after signing in they don't land on the Planner. Given a school-built role that had the Tools module on the release day, then after release it holds "Plan the timetable" and its holders plan as before. | 52, 58 |
| AC-PLAN-62 | Given a Supervisor with no HR, Finance, Analysis or Tools access, when the Planner loads the staff list, then the server's answer has each colleague's name, colour, branches, working days and hours, lunch break and allowed subjects and classes, and **no** phone number, date of birth, other HR-only field or pay field. Their own record comes in full. | 53 |
| AC-PLAN-63 | Given a Supervisor with the function and no HR access, when they send the server a change to a teacher's lunch break or allowed subjects and classes, then it's saved. When they send a change to that teacher's name, colour, branches, working days or hours, or any HR-only or pay field, then it's refused and nothing changes. When they try to add or remove a staff member, then it's refused. | 48, 18, 31 |
| AC-PLAN-64 | Given a Supervisor who works at branch A only, when they open branch B in the Planner and publish its timetable, then it's published and branch B's staff are notified. | 49, 17 |
| AC-PLAN-65 | Given a Supervisor who is B's manager in the reporting line, and B has a personal task on Monday 10–11 AM, when the Supervisor plans a lesson for B on Monday 10–11 AM, then it's placed with no warning and the Planner shows no personal task. In My team → B, the Supervisor sees B's personal task, read-only. Given a planner who isn't above B in the reporting line, then they never see B's personal tasks. | 57 |
| AC-PLAN-66 | Given the built-in Supervisor, when they open **Operation → Planning**, then they see **Planner** and **Upcoming Events**, not **Event Planning**; event planning requests (add, confirm, change, cancel, delete an event) are refused. Given a school-built role with "Plan school events" but not "Plan the timetable", then its holder sees Event Planning and Upcoming Events but not the Planner. | 56, 58 |
| AC-PLAN-67 | Given the Supervisor, when they open Settings, then Settings → Timetable (Classes, Subjects) and Settings → Operations → Task categories show, and they can add a class there. A Teacher, or an HR Manager without the function, doesn't see these pages and the server refuses their changes. Settings → Working day shows too, and the Supervisor can change the default lunch break. | 48, 58 |
| AC-PLAN-68 | Given a school-built role with **only the Tools module** on the release day, when the release starts, then the role has the Tools module, the **Operation module** and "Plan the timetable", and the role editor shows the function ticked under Operation. Its holders plan as before. | 52 |
| AC-PLAN-69 | Given a user whose only access is a school-built role with the Tools module (no function, no HR, Finance or Analysis), when they ask the server for the staff list, then each colleague comes as name and colour only, with no phone number, date of birth, HR-only or pay field; their own record comes in full. | 53 |
| AC-PLAN-70 | Given it's 2026 in Malaysia and a Supervisor publishes branch A's draft now at 00:30 on 14 December Malaysia time (still 13 December in UTC), then the Planner home's Published card starts "Published by ⟨their name⟩ on 14 Dec". When a newer timetable for branch A is published later, then the first one, now past, starts "Was published by ⟨their name⟩ on 14 Dec". Given another planner unpublishes a live timetable on 20 December, then the draft starts "Unpublished by ⟨that planner's name⟩ on 20 Dec". Given a past timetable that went live on 30 November 2025, then it reads "… on 30 Nov 2025" (the year shown because it isn't the current Malaysian year). | 59 |
| AC-PLAN-71 | Given a planner schedules a timetable for 1 January 2027, then its row shows "Scheduled by ⟨their name⟩", with no date in that part, beside the "Publishes on 1 Jan 2027" pill. When it goes live on 1 January by itself, then the Published card starts "Published by ⟨that planner's name⟩ on 1 Jan" (dated the day it went live, not the day it was scheduled). Given another planner instead cancels the schedule on 20 December, then the draft starts "Schedule cancelled by ⟨that planner's name⟩ on 20 Dec". Given a timetable with no recorded action, or whose latest recorded action doesn't fit its status, then its line shows no name and reads as before. | 59 |
| AC-PLAN-72 | Given a published timetable, when a staff member opens their timetable (Mine, By class, My team) or the server's staff timetable answer, then no publisher's name is in it. When anyone sends the server a change to who published, then it isn't accepted. Given a timetable published before this was built, then the Planner home shows no name for it. | 59 |
| AC-PLAN-73 | Given an HR Manager whose HR covers team X only and who doesn't hold "Plan the timetable", when they send the server a change to the lunch break, allowed subjects or allowed classes of a staff member outside team X, then it's refused as outside their team and nothing changes; the same change for a staff member in team X is saved. Given the same HR Manager also holds "Plan the timetable", then the lunch break and allowed subjects and classes of the staff member outside team X are saved, and a change to any other field of that person (name, colour, branches, working hours, an HR-only field) is refused with "Only HR can change: …" and nothing changes. (As built: if only working days or hours changed, the message is the one from BR-PLAN-31 / AC-PLAN-25, "Only HR can change working days and hours."; for any other field it's "Only HR can change: ⟨fields⟩".) | 55, 48 |

**Agreed 2026-12-17: who is planned. First slice built v1.243.0 (its ACs: §11); AC-PLAN-91 to 94 added as built.** Made-up examples. Dates are Malaysia time.
Where an AC rests on a working answer, it names the question.

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-PLAN-74 | Given staff member A at branch X with Last Working Day 16 December 2026, when a planner opens branch X's editor on 17 December, then A isn't in the teacher row, Teacher view, the Details → Teachers picker or the export. When Auto-plan runs, then no block is placed on A. Given B with Last Working Day 17 December, then on 17 December B shows and may be planned; on 18 December B doesn't show. | 60, 61, 62 |
| AC-PLAN-75 | Given A has left, when anyone puts A on a lesson or a task by drag, swap, assign, undo or redo, then it's refused with "A has left." The same request sent straight to the server is refused, and nothing changes. Given branch X's published (or scheduled) timetable still holds 3 blocks on A and 2 on K, whose position isn't planned, when a planner opens it, then it opens: all 5 blocks are kept in the working copy, each marked with its reason, and one message names who and how many (e.g. "5 blocks are on staff who aren't planned: A and K."). When the planner presses Publish or Schedule, then it's refused, saying who and how many, also when sent straight to the server. Once those 5 blocks are moved to planner staff (or deleted), it publishes and schedules. **(User 2026-12-17, "Open, mark them")** | 62, 63, 1 |
| AC-PLAN-76 | Given A has 6 lessons in branch X's working copy (2 of them locked) and 6 in X's published timetable, when A's Last Working Day passes, then no block is removed. In the editor all of A's blocks are marked with "A has left." and counted as breaking a rule; Publish and scheduling are refused with the count. X's published timetable stays live for staff with a red warning on the Planner home and in the editor, and the people who may plan are notified. Opening a past timetable that holds A shows A's blocks as they were. | 63, 37, 38, 41 |
| AC-PLAN-77 | Given AC-PLAN-76, when the planner runs Auto-plan on X's working copy, then A's 4 unlocked lessons are placed on planner staff or reported as not placed, with the reason. **(Q23 (a))** The 2 locked lessons keep their class, day and time and get another planner staff member as teacher, or stay marked if nobody fits. No block is placed on A. | 63, 12 |
| AC-PLAN-78 | Given A has left and is on blocks, when HR clears A's Last Working Day (or moves it to a later date), then A shows in the Planner again at once, and A's blocks no longer break a rule. | 61, 63 |
| AC-PLAN-79 | Given Settings → Operations → Staff to plan with **Cook** unticked, and staff member K whose position is Cook works at branch X, when a planner opens branch X's editor, then K isn't in the teacher row, Teacher view, Details → Teachers or the export, and has no "no working hours" warning. When Auto-plan runs with a lunch task "for each teacher", then no lunch is planned for K. When anyone puts K on a lesson or a task, then it's refused with "K's position isn't planned (Settings → Operations → Staff to plan)." The server refuses it too. **(Q27 (a))** | 60, 62, 64 |
| AC-PLAN-80 | Given Cook is unticked, then K's position, staff record, branches and access roles are unchanged; K still signs in and sees the staff app, Mine included. | 64 |
| AC-PLAN-81 | Given staff member N with no position at branch X, when **No position** is ticked, then N shows in the Planner and may be planned. When it's unticked and saved, then N doesn't show and is treated as in AC-PLAN-79. | 65, 60 |
| AC-PLAN-82 | Given today's positions (e.g. Supervisor, Senior EI, Junior EI, Assistant EI, Principal, Staff, Admin) and staff with no position, when the release starts, then every position and No position are ticked, and every branch's Planner shows the same staff as the day before, less only those who have left. **(Q25 (a))** Given an admin then adds a position "Cook", then it shows in Staff to plan, ticked. | 67, 65 |
| AC-PLAN-83 | Given the Admin position has 2 staff, on 5 blocks in branch X's working copy and 3 in branch Y's published timetable, when a planner unticks Admin and presses Save, then before anything is saved they're told 2 staff will no longer be planned, with their names, and that 8 planned blocks would break, at X and Y. On Cancel, nothing changes. On save anyway, the setting is saved and those 8 blocks are marked as breaking a rule. When Admin is ticked again, then there's no warning and the blocks no longer break. Given a position whose staff are on no blocks, when it's unticked, then it saves without asking. | 69, 63 |
| AC-PLAN-84 | Given a user holding only the built-in Supervisor role, when they open Settings, then Staff to plan shows under Operations, and they can change and save it. Given an admin, then the same. Given a user holding only Teacher, or HR Manager without "Plan the timetable", then the page doesn't show, its address shows the No access page, and the server refuses a change. **(Q26 (a))** | 68, 47, 58 |
| AC-PLAN-85 | Given placeholder P, then P isn't listed in Staff to plan, and P shows in the Planner and is used by Auto-plan after real staff whatever is ticked. When the planner hands P's blocks to K (position unticked) or to A (has left), then it's refused with the reason. Handing them to a planner staff member works as today. | 66, 62, 13 |
| AC-PLAN-86 | Given C at branch X with Last Working Day 31 December 2026, on 17 December, then C shows in the Planner and Auto-plan may place C. **(Q24 (a))** C's chip carries a quiet note with C's last day. When a planner publishes a timetable holding C now, then it's published. When they schedule it to go live on 1 January 2027, then it's refused, saying C's last day is 31 December. With C's blocks moved to others, it schedules. | 71, 72 |
| AC-PLAN-87 | Given C is on 12 blocks in branch X's published timetable and 3 in branch Y's working copy, when HR saves C's Last Working Day as 31 December, then HR is told C is on 15 planned blocks, at X and Y, and the save goes ahead. **(Q24 (a))** The people who may plan are notified with C's name, last day, and the branches. A staff member without HR access to C, or planner access, isn't told. | 70, 71 |
| AC-PLAN-88 | Given a timetable for branch X scheduled for 1 January 2027 holding D, when HR then sets D's Last Working Day to 30 December, then on 1 January it doesn't go live, X's current published timetable stays, and the people who may plan are notified. Once D's blocks are moved to planner staff, it can go live. | 72, 42 |
| AC-PLAN-89 | Given staff member E (position Assistant EI, ticked) on blocks, when HR changes E's position to Admin (unticked) on the staff record, then HR is told how many planned blocks E is on before the save goes ahead, and from that save E is out of the Planner and E's blocks break a rule as in AC-PLAN-76. | 60, 63, 70 |
| AC-PLAN-90 | Given a Supervisor planner with no HR, Finance or Analysis access, when the Planner loads the staff list, then the answer gives no colleague's position, Last Working Day (except as BR-PLAN-71 allows under Q24 (a)), phone number, date of birth or pay, and staff who aren't planner staff are either left out or marked as not planned. The Planner still shows the right people. | 60, 53 |
| AC-PLAN-91 | Given branch X's working copy holds 4 blocks on A, who has left, then the Planner home's working-copy card shows "4 blocks on staff who aren’t planned" in red, with no all-clear. Given who is planned fails to load, then it shows "Couldn’t check who’s planned", and the editor's Teachers tab shows the error with Retry. | 73 |
| AC-PLAN-92 | Given blocks on staff who aren't planned at Tuesday 9:00 (N1), Monday 10:00 (N1), Monday 9:00 (N2, on A) and Monday 9:00 (N1, on K), N2 drawn below N1, and the day filter shows Wednesday only, when the planner taps the red chip again and again, then every day shows again and the blocks are selected in this order: Monday 9:00 N1, Monday 9:00 N2, Monday 10:00, Tuesday 9:00. When Publish is refused, "Go to the first" selects Monday 9:00. | 74 |
| AC-PLAN-93 | Given planner P unticks Cook and, before P saves, a colleague unticks Admin and saves, when P's list refreshes, then Admin shows unticked and Cook still shows P's change. Given P's change is on a position deleted meanwhile, when P saves, then it's refused, the list refreshes without that position, P's other changes are kept, and the next Save works. "Last changed by ⟨name⟩ on ⟨day, time⟩" shows the latest save. | 75 |
| AC-PLAN-94 | Given Details → Teachers with nothing changed, then Save is on, and pressing it closes the pop-up. Given an invalid lunch break, then Save is off with the reason. | 24 |

## 8. Data, privacy and audit
- Timetables are stored per branch with their status and dates. Staff receive only their own blocks (and class timetables);
  colleagues' timetables are not sent to them. No pay or personal data is part of a timetable.
- The staff timetable now also sends the **working days and hours** of the person shown (yourself, or a team member to their
  line manager), and the class's days and hours. It sends the branch's opening hours too. None of this is pay or personal data.
- **Planning details are part of the staff record.** Working days and hours also feed payroll: for hourly-paid staff, monthly pay
  is worked out from them. Changes are **not logged** today.
- **Agreed (BR-PLAN-31, 33):** only HR with access to that person may change working days and hours, and every change is
  logged with whose record, who changed it, when, and the values before and after. The log holds staff personal data (PDPA):
  only HR and admins may read it, not the staff member (user, 2026-11-30). It's kept as long as payroll records (7 years ⚠, to
  confirm). A change to the lunch break, subjects or classes isn't logged.
- Lunch break length is used only for planning; payroll uses its own rule (an hour off when a day is 6 hours or more).
- **Who may plan (agreed 2026-12-14):** giving planning to the Supervisor role means more people can read staff data through
  the Planner. Today the Tools module gets every colleague's full staff record without pay, phone number and date of birth
  included. A planner needs none of that, so a planner gets planning fields only, and Tools loses full records too
  (BR-PLAN-53, user 2026-12-14; PDPA data minimisation ⚠, to confirm). Planners may read any staff member's published
  timetable (BR-PLAN-16), never their personal tasks (BR-PLAN-57).
- **Who published (BR-PLAN-59):** who published, scheduled or unpublished each timetable, and when, is recorded and can't be
  edited. It names a staff member, so it's shown only to those who may plan, never in staff payloads. It's kept with the
  timetable, past timetables included.
- **Who is planned (agreed 2026-12-17):** the Staff to plan list holds positions only, no personal data.
  A planner without HR access doesn't need anyone's position or Last Working Day to plan; the server decides who is planner
  staff and sends planners only the result (BR-PLAN-53's list is unchanged). **Under Q24 (a)** a planner also learns a future
  leaver's Last Working Day: it widens BR-PLAN-53 by one field, for planner staff who are leaving only. A resignation is often
  kept quiet until it's announced; the user chose to show it (question 24 (a), 2026-12-17). A leaver's past timetables keep their name, as
  the school's record. Changes to the Staff to plan list aren't logged (as with other planning settings). **As built:** who saved it last, and
  when, is kept and shown on the page (BR-PLAN-75); earlier changes aren't.

## 9. Notifications and reports
"New timetable" notification (category School, switch-off-able) to the branch's staff on go-live; opens their Timetable. Export
of the week (Excel) with a class sheet per class (subject only). Staff Home shows "Next up" (no notification).
Once BR-PLAN-47 is built, "the people with Planner access" told by BR-PLAN-41 and 42 are everyone who may plan (the function,
and admins), every branch's planners included (BR-PLAN-49). No new notification: a publish by one planner isn't announced to
the others (open question 21 (c)).
**Who is planned (agreed 2026-12-17):** when a leaver's or an unticked person's blocks make the live
timetable break a rule, or stop a scheduled one going live, the people who may plan are told through BR-PLAN-41 and 42 (no new
notification). **Q24 (a)** adds one: when HR saves a Last Working Day for someone on a published or scheduled timetable, the
people who may plan are told who, their last day and which branches (BR-PLAN-71). The "New timetable" notification still goes
to every staff member at the branch, planned or not (BR-PLAN-17, unchanged).

## 10. Non-functional needs
- Rules are checked in the browser for instant feedback (grey closed time, "can't drop" cursor) **and** on the server, which is
  the authority. Scheduled timetables go live within an hour of their date.
- Who may save planning details is checked on the server: teacher details need HR or Tools; subject and class details need Tools.
  Once BR-PLAN-47 is built, "Tools" here becomes "Plan the timetable" (BR-PLAN-52).
- **Who may plan (BR-PLAN-47 to 59):** every planning request is checked on the server against the function, never only by
  hiding the link. A role change applies from the person's next request. More people will plan at once than today (a
  Supervisor per branch as well as the Principal), on the same branch's working copy too: see §11.
- The staff day grid and Next up use the phone's clock, refreshed every minute. They must work at phone width.
- **Who is planned (BR-PLAN-60 to 72):** "has left" turns over at midnight Malaysia time, not on the server's or browser's
  clock; an editor left open overnight shows the change on its next refresh, and the server refuses a leaver from 00:00 on
  the day after their Last Working Day. Every rule is checked on the server too; hiding a chip is never the only guard.

## 11. Edge cases
- A teacher removed from a branch after planning; a deleted subject or class; two timetables scheduled for the same date (the later
  due one wins); a branch with no opening hours set (no branch limit — class and staff hours apply; `branches.md` BR-BRANCH-4).
- **Details changed after blocks are planned.** Narrowing a teacher's hours, days, subjects or classes, a class's hours, or a
  subject's lessons a week doesn't move or flag blocks already planned. Only double-bookings and missing subjects or teachers are
  flagged today, so a draft can hold blocks that now break a rule. *Agreed fix: BR-PLAN-36 to 39.*
- **Agreed, not built — cases the build must handle:**
  - *A detail changed outside the Planner* (HR on the staff record, Settings → Timetable, branch opening hours, a task's rules,
    a teacher taken off a branch): the blocks are still flagged and Publish still refused (BR-PLAN-37, 38). Telling the person
    who saves on those screens is BR-PLAN-36, the task editor (Details → Tasks) included. After BR-PLAN-31, HR is the *main* source of hour changes, and HR may not know the timetable.
  - *The published timetable starts breaking a rule* (e.g. HR shortens hours of someone staff are following on the live
    timetable). The planner can't publish a fix until every block is fixed, while the live one keeps running with a red warning (BR-PLAN-41).
  - *Lesson length changed:* every lesson of that subject is then the wrong length (BR-PLAN-8) and is flagged. The warning before
    saving (BR-PLAN-36) must make that visible.
  - *A locked block that breaks a rule:* Auto-plan doesn't move it (BR-PLAN-12). It stays flagged until fixed by hand.
  - *A Tools-only planner and a teacher with no hours:* they can't fix it themselves any more. The warning sends them to HR (BR-PLAN-40).
  - *Deleting a task used only in a past timetable:* allowed; the past timetable keeps its name (BR-PLAN-34).
  - *Undo after a task is deleted:* the blocks can't come back (BR-PLAN-35).
  - *Two planners at once:* one deletes the blocks of a task while another adds one. The server's check at delete time decides.
  - *Mid-month change of hours for hourly-paid staff:* payroll uses the hours as they are when it runs. Open question 16.
- **Staff grid uses today's working hours, not those at publish time.** After a change, a published block can sit in grey time.
- **A deleted task's blocks** stay in the working copy, in drafts and in the published timetable. Staff then see them as "Task"
  with no name. The confirmation counts only this week's working copy (every branch), not drafts or the published timetable.
- **A teacher at two branches:** Next up doesn't name the branch; the day grid names it on each block.
- **Public and school holidays, leave:** Next up and the grid still show the usual week (open question 7).
- A class with no days stored is shown as Monday to Friday in Details; days stored empty count as every day elsewhere.
- **Who may plan (agreed 2026-12-14), cases the build must handle:**
  - *Two planners on one branch at once* (a branch's Supervisor and the Principal, or two Supervisors): the working copy is
    saved by whoever saves last, so one can silently undo the other's work. With more planners it's more likely. **Accepted
    for now** (main session 2026-12-14; `KNOWN-DEBT.md`); the fix, refusing a stale save with "Someone else changed this week —
    reload", is backlog FB-37.
  - *A Supervisor plans and publishes another branch's timetable* (BR-PLAN-49): allowed. That branch's staff are notified as
    usual. Only the school can stop it, by not giving the function, until per-branch rights exist (out of scope).
  - *A planner without HR access meets a teacher with no working hours:* the warning says HR must set them, with no link
    (BR-PLAN-40). The built-in Supervisor has no HR module, so this is now the common case.
  - *A planner who is also a manager* plans over their team's personal tasks without a warning (BR-PLAN-57). This was rare
    while mostly the Principal planned; with Supervisors planning it's common. The user decided it on 2026-12-09 (BR-PTASK-6).
  - *The school's only planner loses the role or leaves:* an admin plans, or gives the function to another role. Timetables
    already published or scheduled keep running.
  - *Signed in on the staff app:* a Supervisor's account lands on the staff app; the Planner opens from the Manager view or
    the desktop menu, full screen. Planning on a phone is out of scope.
  - *A role with the function but no Operation module ticked:* a role with the function opens the Operation module (BR-PLAN-47),
    as with the school-events functions.
  - *Release day:* a school-built role with Tools gets the function once (BR-PLAN-52). A role added with Tools after release
    doesn't plan unless the function is ticked too.
- **Who is planned (agreed 2026-12-17), cases the build must handle:**
  - *Leavers on today's live timetables.* On release, anyone already past their Last Working Day who is still on a published
    timetable makes it break a rule at once (red warning, planners notified, BR-PLAN-63). **Before release**, list for the
    user how many such people and blocks there are on the test site and production, so it doesn't come as a surprise.
  - *Depends on BR-PLAN-37 to 42 (agreed, not built).* BR-PLAN-63 uses the "breaks a rule" marking, the Publish check and the
    live / scheduled warnings. **First slice**, which can ship before them: BR-PLAN-60 to 62 and 64 to 68 (leavers and
    unticked staff out of the Planner and Auto-plan, refused on every path, the Staff to plan page with its defaults), plus,
    from BR-PLAN-63, Publish and scheduling **refused while any block is on someone not planned**, saying who and how many
    (a lesson on someone who isn't there is the child-safety case of BR-PLAN-44), and **opening** a saved timetable that
    holds them: it opens, their blocks are kept and marked with the reason, and a message names who (BR-PLAN-63 (5); user
    2026-12-17, "Open, mark them"). A removed record's blocks show the existing "That teacher isn't available any more."
    reason. Also in the first slice: **BR-PLAN-71's chip note** ("Last day 31 Dec" on a future leaver's chip; Q24 (a)).
    **Not** in it: the planners' notification when HR saves a Last Working Day (the second half of BR-PLAN-71, AC-PLAN-87);
    it's built later, together with BR-PLAN-70, because both need to know where a person is planned. BR-PLAN-69, 70, 72,
    that notification and the rest of 63 can follow with BR-PLAN-36 to 42. The build order is the architect's.
  - **First slice built (v1.243.0, 2026-12-17; on the test site, not yet in production)** as set out above, plus BR-PLAN-73
    to 76 (as built). The editor's red marker is the browser's, not BR-PLAN-37's. Still to come, as above, and listed in
    `KNOWN-DEBT.md` ("Who is planned: what FB-106's first slice leaves for later"): BR-PLAN-69, 70, 72, the planners' notice
    of 71, and 63 (3), (4) and Q23. Until BR-PLAN-72 is built, a scheduled timetable still goes live with a leaver on it.
  - *Acceptance criteria for the first slice:* AC-PLAN-74, 75, 78 to 82, 84, 85, 90, the chip part of 86 (not its
    scheduling part, BR-PLAN-72), and the Publish / scheduling refusal of 76 (not its red live warning or notification).
  - *A staff member at two branches* leaves both at once, and an unticked position counts at every branch (one school-wide
    list, BR-PLAN-64).
  - *A promotion or transfer to an unticked position* (e.g. a teacher moves to the office) takes them out of planning from the
    save of the new position on the staff record. A Career History record dated in the future doesn't change the staff record's
    position until it's saved there, as today.
  - *A removed record* (deleted from the staff list) was already out of the Planner; the server refuses it as "That teacher
    isn't available any more." Its blocks are treated as a leaver's (BR-PLAN-63).
  - *Someone with a Join Date still to come* (a new hire starting in January) is planner staff today, so next year's timetable
    can be planned with them. A timetable **published now** with them on it puts them on the live timetable before they start.
    That mirrors BR-PLAN-72 and isn't covered (not asked for); a candidate for the backlog if the user wants it.
  - *Everything unticked:* allowed. The Planner shows only placeholders, with an empty state pointing to Settings → Operations →
    Staff to plan.
  - *The planner's own position unticked:* changes nothing about their right to plan (BR-PLAN-64).
  - *A position deleted in Settings → Positions* leaves the list. Its staff have no position after that, so they follow the No
    position tick (how a position in use is deleted is `org-structure.md`'s, unchanged).
  - *Two people change the list at once:* the last save wins. Low risk; not handled.
  - *Mine for someone not planned:* they keep seeing any blocks still on the published timetable until it's fixed; a leaver
    can't sign in anyway (`staff-records.md`).

## 12. Open questions
| # | Question | Options | Recommendation | Answer |
|---|---|---|---|---|
| 1 | Staff timetable layout on a phone | Day tabs · one long list | Day tabs | Built as a Monday–Friday day strip with a time grid (2026-11-30). Confirm. |
| 2 | Print / offline staff timetable | Yes · later | Later | — (FB-5) |
| 3 | **Who may change a teacher's working days and hours?** Today anyone with Tools access can, from the Planner. These hours are contract terms. They also set the pay of hourly-paid staff, and with it EPF / SOCSO / EIS. Malaysian practice is that changing contractual hours needs the employee's agreement. The Employment Act 1955 also limits hours (45 a week ⚠, and a 30-minute break after 5 hours in a row ⚠, s.60A; confirm with JTK). | (a) Keep as built. (b) Working days and hours need HR access to that person (as personal fields do); the Planner shows them read-only to others, with "Ask HR". Subjects, classes and lunch stay with the Planner. (c) As (b), but only for hourly-paid staff. (d) A separate "available for planning" window, inside the contract hours, that the Planner owns. | **(b)**, and log every change to working days and hours (who, when, before and after). | **(b) and logged** — user, 2026-11-30 → BR-PLAN-31 to 33 |
| 4 | **Should deleting a task leave its blocks behind?** Today they stay in the working copy, drafts and the published timetable, and staff see an unnamed "Task". If the task was "Lunch break", the timetable still holds the time but loses the meaning. | (a) Keep as built. (b) Delete the task and its blocks in the working copy; drafts and the published timetable keep theirs, shown by the old name. (c) A task in use can't be deleted, only **archived**: hidden from new planning, kept by name where it's planned. | **(c)**: archive instead of delete, so a published timetable never changes meaning under staff. Offer delete only when it's planned nowhere. | **Blocked while planned anywhere**; the dialog says where. Archiving stays a later idea (FB-12) — user, 2026-11-30 → BR-PLAN-34, 35 |
| 5 | **What happens to planned blocks when a detail changes?** (e.g. a teacher's end time moves from 5 PM to 3 PM with lessons at 4 PM.) BR-PLAN-1's aim is that an impossible timetable can't be made, but a detail change can make one. | (a) Keep as built. (b) On Save, say how many planned blocks the change breaks, and let them cancel. (c) Flag breaking blocks in the editor (like "needs a subject"). Publish refuses until they're fixed. (d) (b) and (c). | **(d)**. A published timetable that breaks a rule puts a class without a teacher, which is a child-safety and ratio risk. | **(d)** — user, 2026-11-30 → BR-PLAN-36 to 39 |
| 6 | **"Before you plan" was removed.** It warned of teachers with no working hours (who can't be planned, BR-PLAN-2), classes with no hours, and classes with no subjects. What warns the planner now? | (a) Nothing; the Details menu is enough. (b) A quiet flag on the teacher or class chip in the editor ("No working hours. Set in Details"). (c) Put the checklist back. | **(b)**: the warning sits where it's fixed. | **(b)**, with the reason on hover and a way into Details — user, 2026-11-30 → BR-PLAN-40 |
| 7 | Holidays and leave. Next up and the grid show the usual week on a public holiday (these differ by state ⚠), a school holiday, or a teacher's leave day. | (a) Accept for now (term calendars are out of scope). (b) Add holidays to the backlog as a new item. | (a), and record (b) as a backlog idea if you agree. | — |
| 8 | Should Next up name the branch for someone who works at two? Moving between branches takes time, and the class they leave needs cover (ratio). The planner doesn't check travel time between branches either. | (a) As built. (b) Name the branch when the next block is at a different branch. (c) Also add a minimum travel gap between branches to the planner rules. | (b) now; decide (c) separately. | — |
| 9 | Confirm the as-built limits: daily limit 1–6 per class; at most 20 lessons a week per class per subject; own lunch 0–240 minutes; Details times from 7 AM to 6 PM in half hours. Should a lunch of 0 minutes be allowed for someone working more than 5 hours (s.60A ⚠)? | Keep · change | Keep the limits. Refuse a lunch under 30 minutes for a day over 5 hours, once you confirm the rule with JTK. | — |
| 10 | Should the Details menu show placeholder teachers? (Today they keep their own pop-up.) | Keep separate · include | Keep separate (built) | — |
| 11 | Do placeholder teachers' working hours also become HR-only (BR-PLAN-31)? A placeholder isn't an employee: no contract, no pay. | (a) No, the Planner keeps editing them. (b) Yes, the same as staff. | **(a)**. When a placeholder is handed to a real teacher, the real teacher's hours apply. | Open. **Working assumption: (a)** (BR-PLAN-31) |
| 12 | The working-hours change log (BR-PLAN-33): who may read it, where, and for how long is it kept? It holds staff personal data (PDPA ⚠). | Who: (a) HR with access to that person, and admins; (b) also the person themselves. Where: the staff record's history. Kept: (a) as long as the staff record; (b) as long as payroll records (commonly 7 years for tax ⚠, LHDN). | Who **(a)**, and the person themselves may see their own. Shown on the staff record. Kept as long as payroll records, once you confirm the period. | **HR and admins only** (not the staff member). Kept as long as payroll records, 7 years ⚠ to confirm — user, 2026-11-30 → BR-PLAN-33, AC-PLAN-38 |
| 13 | Does a **past** timetable stop a task being deleted (BR-PLAN-34)? Past timetables are kept for reference only. | (a) Yes, it blocks like the others. (b) No. The past timetable keeps the task's name, so history still reads right. | **(b)**. Otherwise a task once used could never be deleted. | **(b)** — user, 2026-11-30 → BR-PLAN-34, AC-PLAN-39 |
| 14 | What happens when the **live or scheduled** timetable starts breaking a rule after a detail change (e.g. HR shortens someone's hours)? Staff are following it now. | (a) It keeps running; the Planner home and editor show a red warning and planners are notified. (b) As (a), and a scheduled one doesn't go live on its date until fixed (the old one stays). (c) Take the live one down. | **(b)**. Taking it down helps no one, but nobody should be surprised by a broken timetable going live on 1 January. | **(b)** — user, 2026-11-30 → BR-PLAN-41, 42, AC-PLAN-41, 42 |
| 15 | Should the "this breaks N planned blocks" warning (BR-PLAN-36) also show where details are saved **outside** the Planner? That means the staff record (HR, now the only one setting hours), Settings → Timetable, branch opening hours and a task's rules. | (a) Details pop-ups only (as answered). (b) Every screen that saves a planning detail. | **(b)**. HR changing hours is now the most likely way to break a timetable, and HR may not open the Planner. | **(b)**: staff record, Settings → Timetable, branch opening hours, and the task pop-up (confirmed included) — user, 2026-11-30 → BR-PLAN-36, AC-PLAN-40, 48 |
| 16 | Should a change of working hours carry an **effective date**? Payroll works out hourly pay from the hours as they are when it runs, so a mid-month change counts for the whole month. A change to contract hours also needs the employee's agreement ⚠. | (a) No, it takes effect at once (as today). (b) An effective date; payroll splits the month. | (a) for now, with the log (BR-PLAN-33) as the record. Add (b) to the backlog if hourly-paid staff are common in your schools. | Open. **Working assumption: (a)**, effective at once |
| 17 | Should a **task with no one on it** also stop Publish (BR-PLAN-44 covers lessons only)? Some tasks *are* supervision: day care duty, arrival / pick-up duty, nap-room watch. An unstaffed duty leaves children unsupervised just as an unstaffed lesson does. A lunch break with no one on it is just meaningless. | (a) Lessons only (as decided). (b) Every task too. (c) Only tasks marked as **supervision** (a new setting on the task). | **(c)**, else (b). The child-safety reason for BR-PLAN-44 applies to supervision duties as much as lessons. | **(a) Lessons only**: tasks never stop Publish (against the recommendation) — user, 2026-11-30 → BR-PLAN-44 |
| 18 | Does a lesson on a **placeholder teacher** count as "no teacher" for BR-PLAN-44? A placeholder isn't a real person, so a live timetable with one leaves the class without a named teacher. Today publishing with placeholders is allowed (BR-PLAN-13, AC-PLAN-6), e.g. for next year's timetable before hiring. | (a) No, as today. (b) Yes: Publish now is refused; scheduling is allowed, but it doesn't go live while a placeholder remains (as BR-PLAN-42). | **(b)**. It keeps planning ahead possible, but no class goes live without a real teacher. | **(a) Allowed**: a placeholder counts as a teacher; BR-PLAN-13 stands (against the recommendation) — user, 2026-11-30 → BR-PLAN-44 |
| 19 | **Does the Tools module still open the Planner** once "Plan the timetable" exists? Today the Planner comes with Tools. | (a) Both: Tools **or** the function. (b) Only the function. On the release day, every school-built role with Tools is given the function once, so nobody loses planning; after that they're independent. | **(b)**: one clear switch for planning. With (a), a role given Tools for templates would also plan, which is what this change undoes. | **(b)**: main session decision 2026-12-14, on the architect's recommendation (ADR 0034), after the user confirmed "what i mean is the planner". The grant also ticks the Operation module → BR-PLAN-52, AC-PLAN-61, 68 |
| 20 | **What may a planner see of colleagues' staff records?** Today the Tools module gets every colleague's full record without pay: phone number and date of birth included. Giving planning to every Supervisor would give them all that too. | (a) As Tools today: the full record without pay. (b) Planning fields only: name, colour, branches, working days and hours, lunch break, allowed subjects and classes. | **(b)**. The Planner doesn't use phone numbers or dates of birth. Under PDPA ⚠ a school should give staff data only to those who need it (General and Security Principles; to confirm with JPDP). Separately: should the **Tools module** itself also stop getting phone and date of birth? It has no use for them either (a question for you and the architect). | **(b) "Planning fields only"** — user, 2026-12-14. The Tools module loses full records too (main session, ADR 0034) → BR-PLAN-53, AC-PLAN-62, 69 |
| 21 | **Should publishing be separate from planning?** A Supervisor can now put a new timetable live for a whole branch's staff. | (a) One function: whoever plans also publishes, schedules and unpublishes. (b) Two functions, "Plan the timetable" and "Publish the timetable" (publish includes plan, as with school events): the Supervisor plans and saves drafts, and the Principal publishes. (c) As (a), and everyone else who may plan is told when a timetable is published. | **(a)**. That's how it works today, and what you asked for ("plan the timetable"). Publishing already refuses anything unsafe (BR-PLAN-38, 44 once built). If a school later wants the Principal to sign off, (b) can be added without changing (a)'s holders. | Open. **Working answer: (a)** → BR-PLAN-54 |
| 22 | **Record who published?** With several planners, nobody can tell today who put a timetable live, scheduled or unpublished it. | (a) Not recorded, as today. (b) Record who and when (Malaysia time) for publish, schedule and unpublish, and show it on the Planner home ("Published by … on 3 January"). | **(b)**. When staff follow a wrong timetable, the school needs to know who to ask. | **(b) "Yes, record and show it"** — user, 2026-12-14 → BR-PLAN-59, AC-PLAN-70 to 72 |
| 23 | What happens to the blocks of someone who has left, or whose position is unticked? | (a) The blocks stay and break a rule (marked; Publish refused; the live timetable keeps running with a red warning; planners told). Auto-plan re-plans them onto planner staff; a locked lesson keeps its class and time and only gets a new teacher. (b) Removed by themselves from the working copy and drafts. (c) Left alone, unmarked. | **(a)**. Nothing leaves a timetable by itself (house rule), yet no class is published on someone who isn't there. Uses the rules already agreed for detail changes (BR-PLAN-37 to 42). | **(a)**: main session default 2026-12-17, not asked → BR-PLAN-63, AC-PLAN-76, 77 |
| 24 | **Should planners see that someone is leaving, before they go?** A Supervisor who plans may not know a colleague resigned. A resignation is often kept quiet until it's announced. | (a) Yes: the person's chip shows "Last day 31 Dec", and planners are notified when HR saves a Last Working Day for someone on a live or scheduled timetable. (b) No: they're planned as usual and drop out the day after their last day; planners find out then, from the red warning. | **(a)**. A class whose teacher leaves needs planning before the day, not after (child safety, ratios). HR controls the timing: it can wait to enter the date until the resignation is announced. Either way, HR is told when saving (BR-PLAN-70). | **(a) "Show it"** — user, 2026-12-17 (through the main session) → BR-PLAN-71, AC-PLAN-86, 87 |
| 25 | The defaults: what's ticked on release, for new positions and for staff with no position? | Release: (a) every position ticked; (b) only positions with someone planned today. New positions: (a) ticked when added; (b) unticked. No position: (a) its own "No position" tick, ticked; (b) always planned; (c) never planned. | **(a), (a), (a).** The safest: nothing anyone plans today disappears on release (only leavers go, which is the fix). A new teaching position never silently hides its staff; a new non-teaching one shows until unticked, which the planner will see. Staff with no position follow one tick like everyone else (not everyone has a position). | **(a), (a), (a)**: main session default 2026-12-17, not asked → BR-PLAN-65, 67, AC-PLAN-81, 82 |
| 26 | Where does the list live, and who may change it? | (a) Its own page, Settings → Operations → Staff to plan, beside Classes, Subjects, Task categories and Working day; anyone who may plan, and admins. (b) A "Planned" tick on each position in Settings → Positions (HR, admins). | **(a)**. It's the Planner's own setting (the user's ask, via the main session); positions also hold pay, which planners mustn't see (BR-PLAN-53). | **(a)**: main session 2026-12-17 ("the Planner's own setting") → BR-PLAN-64, 68, AC-PLAN-84 |
| 27 | Does an unticked position also stay out of tasks (e.g. an admin clerk on gate duty)? | (a) Yes: not planned means no lessons and no tasks. (b) Unticked staff may still be put on tasks by hand. (c) As (a), plus a later per-person exception. | **(a)**. One clear rule. A school whose clerk does gate duty keeps that position ticked and gives the clerk no subjects or classes. A per-person exception is a later idea, not asked for. | **(a)**: main session default 2026-12-17, not asked → BR-PLAN-62, AC-PLAN-79 |

## 13. Implementation notes (for developers)
- Rules: `services/planner/rules.logic.ts` (server) + `pages/planner/plannerRules.ts`, `taskRules.ts`, `dropCheck.ts` (browser) —
  decision record 0010; `ARCHITECTURE.md` §10.
- Staff timetable: `services/planner/staffTimetable.*`, `/api/teachers/:id/timetable` and `/api/timetable/classes/:id`. These
  now return `workHours` (days, start, end) and the branch's `openMinute` / `closeMinute`. Frontend:
  `pages/timetable/TeacherTimetablePage.tsx`, `timetableView.ts` (`hourSpan`, `offHours`, `sideBySide`, `nextUp`), `useNow.ts`.
- Next up: `pages/teacherHome/NextUpCard.tsx`.
- Details menu: `pages/planner/PlanningDetailsModal.tsx`, `planningDetails.ts`; saves via `PUT /api/planner/teachers/:id`
  (HR or Tools; HR-only fields and pay fields checked in `planner.controller.ts`), `/subjects/:id` and `/classrooms/:id` (Tools).
  Subject by name: `pages/settings/teacherPlanning.ts` (`allowedToSave`).
- Naming: `pages/planner/TimetableTitle.tsx`; home: `pages/planner/home/PlannerHomePage.tsx`; day filter: `DayFilter.tsx`;
  time-left breakdown: `ResourceBar.tsx`; task delete: `PlannerPage.tsx` (DeleteDialog). The server's task delete doesn't touch
  blocks.
- **For the agreed changes (BR-PLAN-31 to 40), as found in the code 2026-11-30:**
  - Working days and hours aren't in `HR_ONLY_TEACHER_FIELDS` or `PAY_EDIT_FIELDS` (`planner.controller.ts`). The route
    admits HR or Tools. Payroll (`payroll.service.ts`, `salary.controller.ts`) works out hourly pay from these fields.
  - There's no change log for staff fields today. The existing access log (`logSensitiveAccess`, `SECURITY.md`) records reads only.
  - Tasks have no branch: they're shared by every branch. `deleteTask` deletes without checking where the task is used.
    Saved timetables hold their blocks as a snapshot (`savedTimetables.blocks`), so "planned anywhere" means searching those too.
  - The editor flags only double-bookings (`clashesIn`) and missing subject or teacher (`missingIn`). Publish doesn't re-check
    the rules. `blockProblems` (ADR 0010) is the one check to reuse.
  - The teacher chip already shows "Set working hours" pointing to Edit Teacher (`ResourceBar.tsx`). There's no class chip:
    classes appear as rows (lanes) in Class view.
- **Who may plan (BR-PLAN-47 to 58), what the Tools module controls today (checked 2026-12-14):**
  - Backend: every `/api/planner/*` route is `requireModule(TOOLS)` except `GET /teachers` (open, redacted by `staffViewOf`),
    `POST` / `DELETE /teachers` (`wholeSchoolHr`), and `PUT /teachers/:id`, `GET /classrooms`, `GET /subjects`
    (`requireAnyModule(HR, TOOLS)`) — the HR-shared ones (BR-PLAN-55). Task categories (`/api/planner/task-categories*`) are
    Tools too. `selfOrLineManager` (`teamAccess.middleware.ts`) admits Tools to any staff timetable (BR-PLAN-16).
    `settingKeyAccess.ts`: `planner_lunch_minutes` is Tools. `planner.controller.ts` `FULL_ROW_MODULES` includes `TOOLS`
    (full staff rows: phone, dob; BR-PLAN-53). `updateTeacher` lets a non-HR caller change any field not in
    `HR_ONLY_TEACHER_FIELDS` / `PAY_EDIT_FIELDS`, i.e. also `name`, `color`, `branchIds` (BR-PLAN-48 narrows this for planners).
    Bug reports, feature requests and their notifications stay Tools (BR-PLAN-51).
  - `constants/accessRoles.ts`: the new function goes in `ACCESS_FUNCTIONS` (Operation module); Supervisor and Operations
    Manager gain it (descriptions updated); Principal gets it automatically; `MODULE_INCLUDES.TOOLS` loses "Operations planner".
  - Frontend: `App.tsx` routes `/tools/operations-planner(/edit)` (`RequireModule TOOLS`), `Navbar.tsx` `showPlanner`,
    `pages/manage/managerAreas.ts` (Planner tile), `pages/settings/settingsNav.ts` `SETTINGS_ACCESS` (`classes`, `subjects`,
    `task-categories`), `utils/landingPath.ts` `MODULE_HOME.TOOLS` (lands on the Planner).
  - Saving the working copy (`PUT /blocks/replace`) replaces the branch's whole week: the last save wins (§11).
  - `savedTimetables` has `publishedAt` and `publishAt`, no "by whom" today; BR-PLAN-59 adds it (who published, scheduled, unpublished; ADR 0034).
- **Who is planned (BR-PLAN-60 to 72), as found in the code 2026-12-17:**
  - "Has left" today: `hasLeft(resignedAt)` in `services/staffAccess.service.ts` (Malaysian day; true from the day after the
    Last Working Day), used for sign-in. `Teacher.resignedAt` **is** the Last Working Day (Edit Teacher → Employment). Removing a
    staff record sets `isActive = false` and stamps `resignedAt` (`deleteTeacher`). Setting a Last Working Day leaves
    `isActive = true`, which is why leavers still show.
  - The Planner filters on `isActive` only: server `planContext()` (`services/planner/planner.service.ts`, feeds every rule
    check and Auto-plan) and browser `usePlannerData.ts` (`teachers`), `timeline.ts`, `exportTimetable.ts`, `PlannerPage.tsx`
    (Details → Teachers list). A teacher missing from `planContext` already gets "That teacher isn't available any more."
    (`rules.logic.ts`).
  - Auto-plan's tasks "for each teacher" take every branch teacher with working hours (`autoPlan.logic.ts`,
    `branchTeachers`), so cooks and clerks get a lunch planned today.
  - Planners without HR access get `PLANNING_FIELDS` (`controllers/staffRecordAccess.ts`): no `positionId`, no `resignedAt`.
    So the server should decide "planner staff" (filter or flag) rather than send position or last day to planners (BR-PLAN-53;
    AC-PLAN-90). Under Q24 (a) only a future leaver's last day is added.
  - Positions: table `Position` (`positionId`, `sortOrder`); staff `Teacher.positionId` (nullable). No "planned" flag exists.
    Placeholders: `PlaceholderTeacher`, no position.
  - Dev data 2026-12-17: 8 positions (Academic: Supervisor, Senior EI, Junior EI, Assistant EI; Management: Principal, Shadow
    Principal; Support Team: Staff, Admin); no active staff without a position on dev, but it's allowed.
- Tests: `tests/unit/plannerDetails.test.ts`, `staffTimetableView.test.ts`, `plannerBranchHours.test.ts` (frontend);
  `tests/integration/planner.staffTimetable.test.ts` (backend).

## Change log
| Date | Change |
|---|---|
| 2026-11-30 | First version, written from the rules agreed 2026-11-27 / 28 and the code as built (v1.216.0). |
| 2026-11-30 | As-built update (not yet released): Details menu (BR-PLAN-18 to 24), timetable naming (25), Planner home asks less (26), task delete confirmation (27), staff day grid (28), Next up (29), day filter and whole-week time left (30). Added AC-PLAN-8 to 23, UC-PLAN-5 to 8, and open questions 3 to 10. "Before you plan" removed. Open question 1 answered by the build. |
| 2026-11-30 | The user answered open questions 3–6 (recommendations taken). Added BR-PLAN-31 to 40 (agreed, not built), AC-PLAN-24 to 37, UC-PLAN-9 and 10, and edge cases. BR-PLAN-18 marked as changing; BR-PLAN-27 and AC-PLAN-17 to be replaced. New open questions 11–16 arose from the answers. Backlog FB-8 to 12. |
| 2026-11-30 | The user answered open questions 12–15: the hours change log is for HR and admins only, kept as long as payroll records (7 years ⚠); past timetables don't block deleting a task; a live timetable that breaks keeps running with a warning, and a scheduled one doesn't go live (BR-PLAN-41, 42); the "breaks N blocks" warning shows on every screen that saves a planning detail. Updated BR-PLAN-33, 34, 36, 38 and added AC-PLAN-38 to 42. Questions 11 and 16 stay open, with working assumptions. |
| 2026-11-30 | User decisions: lessons a week of 0 means the class doesn't have that subject (BR-PLAN-43, changes BR-PLAN-22); a lesson with no teacher stops Publish and scheduling (BR-PLAN-44); the pre-save count covers working copies and published and scheduled timetables, not drafts; a deleted task's name and colour are copied into past timetables (BR-PLAN-34); the task pop-up is included in BR-PLAN-36. Added AC-PLAN-43 to 48 and open questions 17 (tasks with no one on them) and 18 (placeholder lessons). |
| 2026-11-30 | The user answered questions 17 (lessons only; tasks never stop Publish) and 18 (a placeholder counts as a teacher; BR-PLAN-13 stands). BR-PLAN-44 and AC-PLAN-45 updated. |
| 2026-11-30 | User change, as built: Details → Teachers no longer shows working days or hours at all (only lunch, subjects, classes); they are set only on the HR staff record. BR-PLAN-18 and 21 updated; BR-PLAN-32 removed; BR-PLAN-40 now sends a missing-hours warning to the HR staff record (HR users) or says HR must set them (others). AC-PLAN-8, 10, 24, 26, 32, 36, 37 and UC-PLAN-5, 10 updated. |
| 2026-11-30 | Built (not released): BR-PLAN-31 on the server — working days and hours are HR-only fields; others get "Only HR can change working days and hours." (AC-PLAN-25). BR-PLAN-18 and the status updated. The change log (BR-PLAN-33) is still to build. |
| 2026-11-30 | User change: a branch's opening hours are set on the branch (Settings → Company → Branches, when adding it and in its edit); the Opening hours section on Settings → Working day is removed (Working day keeps the lunch break). Rules in the new `branches.md` (BR-BRANCH-1 to 15). Cross-references added to BR-PLAN-7, BR-PLAN-36, the Admin actor and the edge cases. What opening hours do in planning is unchanged. |
| 2026-11-30 | `school-lists.md` agreed (user's answers to its questions 1–9): BR-PLAN-11, 19, 22 and 23 marked as changing, and BR-PLAN-20 and AC-PLAN-11 as to be replaced. Task days and time windows, and teachers' allowed subjects and classes, become per branch. Subject and class settings become school-wide with branch values. |
| 2026-11-30 | New `task-categories.md` (draft): a task's category becomes a school-wide list kept in Settings. No planning rule here depends on a category (checked in the code). |
| 2026-11-30 | `school-lists.md` follow-ups answered: BR-PLAN-40 gains a warning for a teacher with "Nothing allowed yet" at the branch being planned (BR-LIST-37). |
| 2026-11-30 | Task setup in one place (designer's decision, agreed by the user): BR-PLAN-45 (Planner → Details → Tasks only; the tray only lists tasks to drag; Settings → Operations → Tasks retired) and BR-PLAN-46 (the task editor's "Any number / A set number"; "for each teacher / for the branch" and "Include in Auto-plan" only with a set number, kept when hidden; wording only, no behaviour change). UC-PLAN-11 added; UC-PLAN-2 and 7, BR-PLAN-11 and 36, AC-PLAN-48 reworded; AC-PLAN-49 to 52 added. |
| 2026-11-30 | User decisions, followed by the code being built: the tray's Tasks tab has **no "Edit tasks…" link** ("edit task no need to show here"); **creating and editing a task are separate pop-ups** ("separate create task … by not combining into the task popup"): Details → Tasks… edits (picker as title, Save off with "Nothing changed yet" until a change, "Delete task"; off with "No tasks yet — add one with New task…" when there are none) and Details → New task… adds ("New task", button "Add task"); both open on Basics. BR-PLAN-45, UC-PLAN-11 and AC-PLAN-49, 50 updated; AC-PLAN-53 added. |
| 2026-12-01 | Designer's decision (user's question 2026-11-30): the task editor's third tab is named **Planning** (tabs Basics · When · Planning). It holds "How often" (still the row's label) and "Include in Auto-plan". UC-PLAN-11 steps 3–4 and BR-PLAN-46 updated; no behaviour change. |
| 2026-12-01 | As built (v1.218.0, on the test site, not yet in production): BR-PLAN-45 and 46 and UC-PLAN-11 built; status updated. UC-PLAN-7 now opens the task from Details → Tasks…. No rule changed. |
| 2026-12-01 | User decisions for BR-PLAN-34, 35 (being built): "working copy" means only each branch's Planner working week, not older stored weeks; the delete check counts working weeks, drafts, scheduled and published timetables, not past ones. A deleted task's name and colour stay in the stored past timetable, but opening a past timetable (Open loads it into the working copy) **leaves the deleted task's blocks out and names them** ("Left out: Lunch duty (2), deleted."). BR-PLAN-34, 35, UC-PLAN-7 and AC-PLAN-39, 47 reworded. A read-only View of past timetables is backlog FB-18. |
| 2026-12-01 | User decision (raised in code review): in the staff timetable, time outside working or class hours is a plain grey band with no visible label. "Not working" and "Outside class hours" are for screen readers only, and a whole day off is still said in words above the grid. Timetable is now a tab in the staff app, no longer opened from Home. BR-PLAN-28, AC-PLAN-18 and UC-PLAN-4 updated. |
| 2026-12-09 | Pointer added in §3 to the new `personal-tasks.md` (draft): staff's own tasks on Mine. The user decided they never change the school's timetable. No rule here changed. |
| 2026-12-09 | Pointer in §3 updated: personal tasks are a weekday and a time, shown every week, inside working hours (user, 2026-12-09). BR-PLAN-28 stays as it is (no dates). No rule here changed. |
| 2026-12-14 | **Who may plan the timetable (Draft).** The user: "supervisor should be able to plan the timetable". Added BR-PLAN-47 to 58: a "Plan the timetable" function (Operation module), by default for the Supervisor, Operations Manager and Principal roles and admins, whole school, publishing included, none of the rest of Tools; HR, school events and personal tasks unchanged. Working defaults from the main session (not asked of the user); open questions 19 to 22 (Tools alone, what a planner sees of staff records, publish separate, who published) have working answers. Added UC-PLAN-12, AC-PLAN-54 to 67, user stories, edge cases and implementation notes. Actors, owner, BR-PLAN-18, 45 and §10 point to the change. FB-36. |
| 2026-12-14 | **Who may plan: Agreed.** User answers: Q20 "Planning fields only"; Q22 "Yes, record and show it" (new BR-PLAN-59, AC-PLAN-70 to 72); Q19, the user confirmed "what i mean is the planner", and the main session decided (b) on the architect's recommendation (ADR 0034). Aligned with ADR 0034: the release-day grant gives each school-built Tools role the Operation module as well as the function (BR-PLAN-52, AC-PLAN-68); the Tools module no longer gets full staff records (BR-PLAN-53, AC-PLAN-69); Settings → Working day opens to planners (BR-PLAN-48 (7), AC-PLAN-67). Two planners on one branch: accepted for now (`KNOWN-DEBT.md`), fix is FB-37. Only Q21 stays open (working answer (a), BR-PLAN-54). |
| 2026-12-14 | **Aligned with the build on dev and the designer's spec** (BA working defaults, not asked of the user). BR-PLAN-47: quotes the function's description exactly as built; BR-PLAN-48 to 57 stay the meaning. BR-PLAN-59: "schedule cancelled" is recorded as its own action; only the latest action is kept; the scheduler counts as the publisher, dated the day it went live; the designer's wording and short dates ("14 Dec", the year only outside the current Malaysian year), "Scheduled by ⟨name⟩" with no date beside the "Publishes on" pill, "Was published by", "Schedule cancelled by"; no name when unknown. AC-PLAN-70 and 71 rewritten to match. BR-PLAN-55: closes an older gap found in code review (HR for one team could change lunch break and allowed subjects and classes of staff outside their team): outside their team, HR changes nothing; a non-HR caller changes those three fields only with "Plan the timetable". New AC-PLAN-73. Backlog FB-104 (Upcoming Events tile on the Manager view; not part of this change). |
| 2026-12-17 | **Who is planned (Agreed, not built).** The user: "resign teacher should not show here. and some staff is not a teacher, so allow user to tick what position staff to use", then "fix the still showing resign teacher problem, and some staff is not teacher, they shouldn't be auto plan". Added BR-PLAN-60 to 72, AC-PLAN-74 to 90, UC-PLAN-13 and 14, user stories, data, notification and edge-case notes, open questions 23 to 27 and implementation notes. Staff who have left (the day after their Last Working Day, as for signing in) and staff in positions not ticked in the new Settings → Operations → Staff to plan are out of the Planner and Auto-plan on every path; their blocks are never removed by themselves and break a rule. Main session defaults (not asked): Q23 blocks stay and break a rule, locked lessons get a new teacher from Auto-plan; Q25 every position and "No position" ticked on release, new positions ticked; Q26 the Planner's own page, changed by planners and admins; Q27 not planned means no tasks either. Only Q24 (planners see a future leaver's last day and are told) is open, working answer (a). BR-PLAN-39 gains the "not planner staff" case. A first slice that can ship before BR-PLAN-37 to 42 is set out in §11. Backlog FB-106. |
| 2026-12-17 | **Q24 answered by the user: (a) "Show it".** Planners see a future leaver's last day on their chip ("Last day 31 Dec") and are notified when HR saves a last day for someone on a live or scheduled timetable (BR-PLAN-71, AC-PLAN-86, 87). No open questions remain for who is planned. |
| 2026-12-17 | **User decision: "Open, mark them".** Opening a saved timetable (published, scheduled or a draft) that still holds blocks on someone who has left, or whose position isn't planned, opens it: their blocks are kept in the working copy and marked, a message names who and how many, and Publish and scheduling are refused until no block is on them. New BR-PLAN-63 (5); BR-PLAN-1 and 62 no longer count opening as a refused path; UC-PLAN-14 steps 6 and 7 and AC-PLAN-75 reworded. §11 first slice now includes BR-PLAN-71's "Last day" chip note and lists its acceptance criteria; the planners' notification when HR saves a Last Working Day stays out, to be built later with BR-PLAN-70. |
| 2026-12-17 | **As built: who is planned, first slice (v1.243.0; backend 009a61c, frontend 941f5c3), on the test site.** Status, UC-PLAN-13 and §11 marked built; BR-PLAN-69's warning isn't built (Save saves at once). Added as built: BR-PLAN-73 (the Planner home shows "N blocks on staff who aren’t planned", or "Couldn’t check who’s planned" when the list fails, never the all-clear; added in code review), 74 (red chip and "Go to the first" walk day, time, class row and clear a hidden day filter), 75 (Staff to plan keeps only this person's changes over the latest saved copy; a refused save for a deleted position refreshes the list; who saved last is shown, so §8 corrected), 76 (the last-day wording). BR-PLAN-24: Details Save always on for classes, subjects and teachers. New AC-PLAN-91 to 94. |
