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
- **Owner (business):** Principal / whoever plans the timetable (Tools module)
- **Last updated:** 2026-12-01

## 1. Business context and goal
Each branch needs a weekly timetable: which teacher teaches which subject to which class, when, plus non-teaching tasks
(lunch break, day care duty, training). Planning by hand produced impossible timetables — a teacher in two places, lessons in
closed time, a teacher given a class they can't teach. **Goal:** a planner where an impossible timetable *cannot* be made, that
can plan a valid week automatically, and that publishes one clear timetable per branch for staff to follow on their phones.

Planning often stalls on missing details (a class's hours, a subject's lessons a week). The planner can now fix those
details in place, without leaving the Planner. Staff see their day as a time grid and, on Home, what they are doing now and next.

## 2. Actors
| Actor | What they do here |
|---|---|
| Planner (Tools module) | Plans, saves, names, publishes and schedules timetables. Manages tasks and placeholder teachers. Edits the **planning details** of teachers, subjects and classes from the Planner (BR-PLAN-18). A teacher's working days and hours aren't part of it: they're set on the HR staff record. |
| HR (HR module, for the staff they look after) | Keeps HR-only and pay fields of a staff record. Once BR-PLAN-31 is built, HR alone sets a staff member's working days and hours, and every change is logged. |
| Admin | Everything a planner can do. Also sets up classes, subjects, branches and their opening hours (Settings → Company → Branches, `branches.md`), and the default lunch break. |
| Staff member (any) | Sees their own published timetable and any class's timetable. Sees "Next up" on Home. |
| Line manager (anyone with people below them in the reporting line) | Also sees the timetables of their team. |

## 3. Scope
**In:** weekly planning per branch (Class / Teacher / Task views); Auto-plan; drafts, scheduled, published and past timetables;
tasks; placeholder teachers; branch opening hours; the **Details menu** (planning details of teachers, subjects and classes); the
staff timetable as a **day grid** (Mine / By class / My team); **Next up** on staff Home; notification on publish.
**Out / later:** printing / offline staff timetable; term calendars, public and school holidays, and staff leave on the
timetable; substitute (cover) planning for absences; travel time between branches.
**Removed (2026-11-30):** the "Before you plan" setup checklist on the Planner home (see open question 6).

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

### UC-PLAN-8 Staff sees "Next up" on Home
Staff member opens Home → the "Next up" card shows, from their published timetable: what's on now (until when) and what
follows; else the next block today; else the first block of the next school day (BR-PLAN-29). Tapping it opens Timetable.
*Alt:* no published timetable, or no blocks → the card doesn't show.

## 6. Business rules
| ID | Rule | Source |
|---|---|---|
| BR-PLAN-1 | Every way a block enters the week (drag, swap, edit length, undo / redo, load, Auto-plan) obeys every rule below. Refused with the reason, never silently. | User 2026-11-27 |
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
| BR-PLAN-18 | Anyone with Planner access (Tools module) can change, from the Planner's Details → Teachers, a teacher's lunch break and the subjects and classes they can teach. **Working days and hours aren't shown there at all, not even read-only.** They're set only on the HR staff record. HR-only and pay fields are never part of it and stay refused to anyone without that access. The server refuses working-day and hours changes from anyone but HR in scope and admins (BR-PLAN-31, built). | As built 2026-11-30; working days and hours removed from the Planner by User 2026-11-30 |
| BR-PLAN-19 | A teacher's subjects and classes are each **"Any"** (no limit) or **"Only these"** (at least one ticked). The choice of classes covers every branch the teacher works at. **Changing:** the choice becomes **per branch**, "Any" or "Only these" at each branch the teacher works at (`school-lists.md` BR-LIST-16 to 21; agreed, not built). | As built 2026-11-30; changed by User 2026-11-30 |
| BR-PLAN-20 | A subject allowed for a teacher is allowed **by name at every branch they work at** (e.g. "Maths" at branch A and at branch B). **To be replaced** by `school-lists.md` BR-LIST-16 (agreed, not built): subjects become school-wide and are allowed per branch. Until then it works as written. | As built 2026-11-30; replaced by User 2026-11-30 |
| BR-PLAN-21 | ~~Teacher details can't be saved without at least one working day, a start and an end time, and an end after the start.~~ (Removed 2026-11-30: no working days or hours in Details. The staff record's own checks apply.) A teacher's own lunch break is a whole number of minutes, 0 to 240; otherwise they get the default. | As built 2026-11-30 |
| BR-PLAN-22 | Subject details are its lesson length (or not set), a daily limit of 1 to 6 per class, and lessons a week per class as a whole number from 0 to 20. The week's total (lessons, and hours when the length is set) is shown. **Changing:** 0 (or blank) will mean the class doesn't have that subject (BR-PLAN-43; agreed, not built). Today, 0 means no limit when placing by hand. **Changing:** lesson length and daily limit become school-wide; lessons a week per class has a school-wide value that a branch may override (`school-lists.md` BR-LIST-13, 14, 36; agreed, not built). | As built 2026-11-30; changed by User 2026-11-30 |
| BR-PLAN-23 | Class details are its days (at least one) and its hours (start and end, end after start). Start and end times are picked from 7 AM to 6 PM in half hours (a time already set outside that stays). **Changing:** a class's days and hours become a school-wide default that a branch may override (`school-lists.md` BR-LIST-11, 36; agreed, not built). | As built 2026-11-30 |
| BR-PLAN-24 | In the Details pop-ups, what was typed is kept as typed; Save stays off with the reason until it's valid, and only what changed is saved. | As built 2026-11-30 (app-wide rule) |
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
| BR-PLAN-39 | A block **breaks a rule** when it fails any of BR-PLAN-2 to 11 against the details as they are *now*. A class with *fewer* lessons of a subject than its lessons a week is not breaking; it shows as "still short", as today. A class with *more* is breaking. | User 2026-11-30 (Q5); "short isn't breaking" as built |
| BR-PLAN-40 | In the editor, a teacher carries a quiet warning when they have **no working hours**. A class carries one when it has **no hours**, or **no subjects** (no lessons a week of any subject). The reason shows on hover, with a way to where it's fixed. A class's hours lead to Details → Classes, and a class's subjects to Details → Subjects. A teacher's missing working hours lead to the teacher's **HR staff record** for someone with HR access to that teacher. For anyone else there's no link, and the warning says HR must set them. The warning never stops other planning. **Adding:** a teacher with "Nothing allowed yet" at the branch being planned carries the same kind of warning, leading to Details → Teachers (`school-lists.md` BR-LIST-37; agreed, not built). | User 2026-11-30 (Q6); teacher hours lead to HR, User 2026-11-30 |
| BR-PLAN-41 | When the **published** timetable starts breaking a rule (e.g. HR shortens someone's hours), it **keeps running**. It shows a red warning on the Planner home and in the editor, and the people with Planner access are notified. | User 2026-11-30 (Q14) |
| BR-PLAN-42 | A **scheduled** timetable that breaks a rule on its date **doesn't go live**. The published one stays until the scheduled one is fixed, and the people with Planner access are notified. | User 2026-11-30 (Q14) |
| BR-PLAN-43 | **Lessons a week of 0 (or blank) means the class doesn't have that subject.** A lesson of that subject can't be placed in that class by any path. Lowering it to 0 makes the class's planned lessons of that subject break a rule (BR-PLAN-39). | User 2026-11-30 |
| BR-PLAN-44 | **A lesson with no teacher stops Publish and scheduling**, the same as a block that breaks a rule (BR-PLAN-38, and BR-PLAN-41 and 42 for a live or scheduled one). No class may be left without a teacher. A task with no one on it **never** stops Publish. A lesson on a placeholder teacher counts as having a teacher (BR-PLAN-13). | User 2026-11-30 (child safety; Q17 lessons only; Q18 placeholders count) |

**Agreed 2026-11-30, built v1.218.0** (task setup; shipped with `task-categories.md`; on the test site, not yet in production):

| ID | Rule | Source |
|---|---|---|
| BR-PLAN-45 | **Tasks are set up in one place: the Planner's Details menu.** Adding, changing and deleting a task happen only there, and **creating and editing are separate**: (1) **Details → Tasks…** edits existing tasks: the task picker is the pop-up's title, "Delete task" is there, and Save stays off with "Nothing changed yet" until something changes. With no tasks it is off, with the hint "No tasks yet — add one with New task…". (2) **Details → New task…** opens a separate pop-up titled "New task", with the button "Add task". Both open on the Basics tab. The tray's Tasks tab only lists tasks to drag onto the week: no edit pencil, no "+ New task" and **no link to edit tasks**. An empty tab says "No tasks yet." with "Add a task", which opens New task. Settings has **no Tasks page** (Settings → Operations → Tasks is retired); task categories have their own Settings page (`task-categories.md` BR-TCAT-19). Who may set up tasks is unchanged: Planner access (today the Tools module, through access roles). | Designer's decision, agreed by the user 2026-11-30; no tray link ("edit task no need to show here") and separate create ("separate create task … by not combining into the task popup"): user 2026-11-30 |
| BR-PLAN-46 | **How often a task is done** is either **"Any number"** (no limit: as often as wanted, on its days and in its time windows) or **"A set number"** (times a day, on all or some of its days a week). Only a task with a set number has: (1) **who the number is for**, "for each teacher" (each teacher needs their own, e.g. lunch) or "for the branch" (the branch needs it that often in total, e.g. gate duty); and (2) **"Include in Auto-plan"**. With "Any number" those two settings are hidden, **kept as they were**, and have no effect: Auto-plan places only tasks with a set number, and there's nothing to count per teacher or per branch. Choosing "A set number" again brings them back unchanged. All of this sits on the task editor's **Planning** tab (tabs Basics · When · Planning). This replaces the old "Limit how often" and "Every teacher needs it" switches in wording only; no planning behaviour changes. | Designer's spec (`UI-CONVENTIONS.md` §5), agreed by the user 2026-11-30; behaviour as built (checked in the code 2026-11-30) |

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

## 9. Notifications and reports
"New timetable" notification (category School, switch-off-able) to the branch's staff on go-live; opens their Timetable. Export
of the week (Excel) with a class sheet per class (subject only). Staff Home shows "Next up" (no notification).

## 10. Non-functional needs
- Rules are checked in the browser for instant feedback (grey closed time, "can't drop" cursor) **and** on the server, which is
  the authority. Scheduled timetables go live within an hour of their date.
- Who may save planning details is checked on the server: teacher details need HR or Tools; subject and class details need Tools.
- The staff day grid and Next up use the phone's clock, refreshed every minute. They must work at phone width.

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
