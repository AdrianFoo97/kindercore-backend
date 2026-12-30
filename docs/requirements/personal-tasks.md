# Personal tasks on the staff timetable — Requirements

> **Non-negotiables**
> - A personal task sits on a **weekday at a time and shows every week**, like a lesson, until the owner deletes it. No dates
>   (user, 2026-12-09: "Weekday, every week").
> - It fits **inside the person's own working hours, on a day they work** (user, 2026-12-09: "Only working hours").
> - A personal task **never changes the school's timetable** (user, 2026-12-09). It's not part of any timetable, planning
>   rule, Auto-plan, publish check or count in the Planner, and the Planner never sees it.
> - **Clashes are shown, never blocked** (user, 2026-12-09). Overlapping blocks sit **side by side**, so the clash is visible.
> - **Only the owner adds, changes or deletes their personal tasks.** The people **above them in the reporting line** see
>   them, titles included, **read-only**, in My team. Nobody else sees them: not planners, HR or admins unless they're above
>   the person in the reporting line (user, 2026-12-09: "Reporting line only").
> - The form always says who can see the tasks. A task is never deleted or changed without the owner doing it.
> - A personal task is **not a record of work**: never working time, hours, overtime, leave, attendance, appraisal or pay.
> - It never looks like a lesson or a school task.

- **Status:** **Built (v1.234.0), in production since 2026-12-14** (agreed 2026-12-09; **changed by the user the same day**:
  weekday, every week, no dates; working hours only). Q4, Q5, Q7, Q9, Q10, Q13 and
  Q14 to 16 are working defaults the user may change; none blocks anything. **Changed 2026-12-27 and 2026-12-28 (the user), built on dev, not released:**
  on a phone your own Mine has a **Schedule | Planner** switch (BR-PTASK-21): the Schedule is a calendar day with no Add; the
  Planner lists free time with "+ Add task". The floating "+" and the Timeline switch are gone; the task form is a centred pop-up.
  **Changed 2026-12-30 (the user), built on dev, not released:** the shortest task is 15 minutes (BR-PTASK-3), and the form no
  longer carries the note about children's details (BR-PTASK-22).
- **Owner (business):** Principal (the staff app); each staff member owns their own tasks
- **Last updated:** 2026-12-31
- **Related:** `operations-planner.md` (the published timetable and the staff day grid, BR-PLAN-16, 28, 29, unchanged: plain
  Monday–Friday tabs), `task-categories.md` (BR-TCAT-17, 18, the look of school tasks), `school-events.md` (BR-EV-30:
  events don't touch the timetable), `staff-records.md` (working days and hours, set by HR, BR-PLAN-31), ADR 0003 (team =
  reporting line), backlog FB-35.

## 1. Business context and goal
The user (2026-12-09): *"for the staff timetable, i need a function where user can create their own task to put inside the
calendar. if clashes, should show clashes. it's for them to plan their time."* After seeing a dated design: *"for the
timetable, no need the date, just allow them to plan for most of the day"*.

Teachers' free periods go on preparation, marking, parent calls, display boards and event props. Today they plan that time
on paper or not at all, and the staff timetable can't hold their own plans. **Goal:** a staff member fills their usual week:
around their lessons and duties, inside their working hours, they place what they do in the rest of the day. They see a clash
at once, and their managers can see how their time is planned.

**How we'll know it works:** the share of active staff who have at least one personal task (target set by the user after
release). The Planner's outcome must not change: no published timetable, rule check or Auto-plan result differs because of
personal tasks.

### 1.1 What exists today (checked in the code and data, 2026-12-09)
| Item | What it is today |
|---|---|
| Staff timetable (Timetable tab, `/teachers/:id/timetable`) | **Read-only.** Mine / By class / My team, one day at a time, Monday to Friday. **A weekly pattern with no dates**: the day tabs are weekdays, and the published timetable repeats every week until another is published (BR-PLAN-14, 28). Overlapping blocks already sit side by side. Grey bands mark time outside working hours. A now line shows on today. Personal tasks fit this as it is. |
| Task blocks ("Lunch Break", "Day Care") | **School tasks**, made by whoever plans the timetable (Planner → Details → New task…, BR-PLAN-45) and placed on the week in the Planner, then published. On the staff Timetable a school task has the flat soft lilac-grey task fill, a left bar in its category's colour and its icon in a deeper shade of that colour; a lesson keeps its subject's wash (BR-TCAT-17, 18; settled 2026-12-31). **"Pinned" is only an icon:** a task with no icon chosen shows a thumbtack (Lunch Break has none). It is not a locked block. Staff can't add, move or change any of these. |
| Can staff add anything? | **No.** Nothing on the staff timetable can be added, changed or tapped into. |
| Working hours | On the staff record, set by HR only (BR-PLAN-31): working days (none set = every day) and a start and end time (either may be unset). |
| My team | Lists everyone below the person in the reporting line, directly or further down (ADR 0003), and shows each one's published timetable. |
| Home → Next up | ~~From the person's own published blocks only (BR-PLAN-29).~~ Removed 2026-12-31 at the user's request: Home has no Next up card. |
| School events, My training, Current Focus | Not on the timetable. |

## 2. Actors
| Actor | What they do here |
|---|---|
| Staff member (anyone with a staff app login linked to their staff record) | Adds, sees, changes and deletes **their own** personal tasks on Mine |
| Their managers (everyone above them in the reporting line, directly or further up) | **See** their personal tasks in My team, read-only (BR-PTASK-26) |
| Planner (Tools module; once `operations-planner.md` BR-PLAN-47 is built, the "Plan the timetable" function), HR, admin, by that access alone | **Nothing.** They see the person's school timetable as today, never their personal tasks (BR-PTASK-26) |
| HR (sets working hours) | Changes working hours as today. Isn't stopped or warned by personal tasks (BR-PTASK-6, 27) |

## 3. Scope
**In (first version):** personal tasks on a weekday at a time, shown every week, inside the person's working hours; shown on
Mine and, read-only, to their managers in My team; clashes shown side by side and named in the form; change and delete.

**Out / later:** dates, one-off tasks and a week stepper (replaced by the user, 2026-12-09); school events on the timetable
(Q3, "Later", FB-35); time outside working hours; notes, colours, categories, place; reminders and notifications;
weekends; sharing a task with a colleague; a manager adding a task for someone; copying a task;
export or print.

## 4. User stories
- As a teacher, I want to place what I do in my free periods on my usual week, so I plan most of my day around my lessons.
- As a teacher, I want to see at once when my plan clashes with a lesson, a duty or another of my plans, so I can fix it.
- As a teacher, I want to know who can see my plans before I write them.
- As a line manager, I want to see how my team plans their time, so I can understand their workload.
- As a planner, I want staff's own plans to have no effect on my timetable, so planning stays the same.

## 5. Use cases
### UC-PTASK-1 Add a personal task
Actor: staff member. Preconditions: signed in to the staff app; on Timetable → Mine.
1. They press Add, only on their own Mine (BR-PTASK-21). On a phone, in the **Planner**: "+ Add task" in the day card's header,
   or "+ Add task" on a free-time box (the form opens on that free time). On a computer: Add task beside the title.
2. The form says who can see their tasks (BR-PTASK-22). It asks for a title, a **weekday** (prefilled with the day shown, if they work it), and
   a start and an end time.
3. While they type, the form lists anything it clashes with ("Clashes with Science · N1, 9:30–10:30 AM"). This is a note;
   it doesn't stop saving (BR-PTASK-10).
4. They save. The task shows on that weekday every week; anything overlapping sits side by side with it (BR-PTASK-9).
- *Alt:* the form isn't valid (no title, end not after start, outside their working hours, a day they don't work, the day's
  limit reached) → Save is off, with the reason under the field; what was typed is kept (BR-PTASK-1, 3, 11, 16).
- *Alt:* they press Add on a day they don't work → the form opens with **no day chosen**; the days they don't work are
  shown but can't be picked; the form asks them to choose a day and says which days they don't work ("You don't work on
  Fridays."). Save is off until they pick a day they work (BR-PTASK-11 c).
- *Error:* the server refuses → the reason shows; nothing is saved.

### UC-PTASK-2 See my day with my plans
Staff member opens Timetable → Mine → picks a day (Monday to Friday, as today) → sees school lessons and tasks and their
personal tasks, each at its time; overlaps side by side.

### UC-PTASK-3 Change a personal task
Staff member taps one of their tasks → the same form, filled in, with Delete → changes it → saves. Clashes are worked out
again. *Alt:* the task is outside their working hours since HR changed them → the form names the problem and Save is off
until it fits, or they delete it (BR-PTASK-27). Tapping a school block does nothing, as today.

### UC-PTASK-4 Delete a personal task
From the task's form → Delete → a confirmation names the task, its weekday and time → confirm → it's gone. *Alt:* cancel →
nothing changes.

### UC-PTASK-5 A manager sees a team member's plans
Actor: someone above the person in the reporting line. Timetable → My team → picks the person → picks a day → sees the
person's school blocks and personal tasks (titles and times). Tapping a personal task shows it read-only, or nothing (the
designer's call); there's no Add, change or delete.

## 6. Business rules
Ids are never reused. Rules retired by the user's change of 2026-12-09 are struck through.

| ID | Rule | Source |
|---|---|---|
| BR-PTASK-1 | **What a personal task is.** A **title** (required, 1 to 80 characters), a **weekday** (Monday to Friday), a **start time** and an **end time**. It shows on that weekday **every week**, like a lesson, until the owner deletes it. No date, no repeat setting, no note, colour, category, place or branch. | User 2026-12-09 ("no need the date, just allow them to plan for most of the day"; "Weekday, every week") |
| BR-PTASK-2 | **Days.** Monday to Friday only (the days the timetable shows), and only a day the person works (BR-PTASK-11). | User 2026-12-09 ("Only working hours"); Mon–Fri: BA working default (Q10) |
| BR-PTASK-3 | *Changed 2026-12-30 (the user).* **Times.** Start and end on the same day; the end after the start; **at least 15 minutes** (was 5); start and end in 5-minute steps. Malaysia time. Kept as typed; Save stays off with the reason until valid (as built: "Make it at least 15 minutes."), and the server refuses a shorter task with the same reason. | 15 minutes: **user 2026-12-30** ("for the create task the mimum should be 15 mins"); 5-minute steps: BA working default; house rule (never change what was typed; disabled until valid) |
| BR-PTASK-4 | **Who adds, changes and deletes.** Every staff member with a staff app login linked to their staff record may add personal tasks, **for themselves only**, and only they may change or delete them. Nobody adds, changes or deletes another person's personal tasks, managers and admins included. No access function is needed: it's about one's own time only. Who may **see** them: BR-PTASK-26. | User 2026-12-09 ("for them to plan their time"); BA working default (Q9) |
| BR-PTASK-5 | **Where they show.** On the owner's **Mine** timetable and, to their managers, on **My team** (BR-PTASK-26), on their weekday. Never in By class, the Planner, the Excel export, notifications or any report. | BA working default; My team: user 2026-12-09 (Q2) |
| BR-PTASK-6 | **Never changes the school's timetable.** A personal task isn't part of any working copy, draft, scheduled, published or past timetable. It plays no part in any planning rule (BR-PLAN-1 to 46): no double-booking check, no working-hours or lunch check, no time-left figure, no Auto-plan, no "breaks a rule" count or pre-save warning (BR-PLAN-36), no publish check, no task-deletion check. The Planner shows nothing of it, **even to a planner who is also the person's manager**. A planner may place a lesson over a staff member's personal task, and nobody is warned. | User 2026-12-09 ("they never changes the school's timetable") |
| BR-PTASK-7 | **Not a record of work.** A personal task never counts as working time, hours worked, overtime, leave, attendance, or input to appraisal or pay, even though it sits inside working hours. A manager seeing them doesn't change this. | BA working default; ⚠ Employment Act 1955 (hours and overtime are contract and pay matters; to confirm with JTK if ever used as one) |
| BR-PTASK-8 | **What counts as a clash.** A personal task clashes when it overlaps by at least one minute (one ending exactly when the other starts is **not** a clash) with: (a) a **lesson or school task** of the owner's on that weekday in their published timetable, at any branch; or (b) **another of their own personal tasks** on that weekday. School events don't clash (Q3: later). | User 2026-12-09 ("if clashes, should show clashes"; Q3 "Later"); what counts: BA |
| BR-PTASK-9 | **A clash is shown side by side, never blocked.** Overlapping blocks, school or personal, sit side by side in the day view, on Mine and on My team. None is hidden, stacked on top of another or left out. A clash never stops saving. | User 2026-12-09 ("show side by side so they can know it clashes") |
| BR-PTASK-10 | **The form names the clash.** Before saving, the form lists each item the task clashes with: its title, class (if any) and time, e.g. "Clashes with Science · N1, 9:30–10:30 AM". It's a note only. On the grid, screen readers hear "clashes with …" on the personal task. | BA working default (makes the side-by-side clash readable on a phone and to screen readers) |
| BR-PTASK-11 | **Inside working hours, on a working day.** A task must start and end inside the person's own working hours, on a day they work, as set on their staff record. Otherwise Save is off and the form says why, **naming their hours or the day** (as built: "Starts before your hours (8 AM).", "Ends after your hours (5 PM).", "Outside your hours, 8 AM–5 PM.", "You don't work on Fridays."), and the server refuses it with its own reason, also naming the hours or the day. Before they type, the form shows the allowed hours ("Your hours: 8 AM–5 PM.", or "Any time 7 AM–7 PM." when hours aren't set). The exact words are the designer's; the meaning is the rule. **(a) Hours not set:** with no start or no end time, any time from **7 AM to 7 PM** is allowed (the grid's default day). With no working days set, every weekday counts as a working day (as the timetable treats it today). **(c) A day they don't work:** that day can't hold a task, and the form's day choice shows it but it can't be picked. When some weekdays are off, the form always says which, under the day choice ("You don't work on Fridays.", "You don't work on Wednesdays or Fridays."). Add stays visible on that day (on a phone, in the Planner: BR-PTASK-21); pressed there, the form opens with **no day chosen**, asks them to choose a day, and Save stays off until a working day is picked. Changes after saving: BR-PTASK-27. **Replaces** the earlier "allowed, with a note". | User 2026-12-09 ("Only working hours"); (a) and (c): BA working defaults (Q14, Q16); house rules (never hide a control; disabled with a reason) |
| BR-PTASK-12 | **Clashes are always worked out from the timetable and working hours as they are now.** They aren't stored. A newly published timetable may create or remove clashes. Nobody is told. A timetable scheduled for a later date isn't shown to staff (BR-PLAN-16), so it isn't used until it goes live. | BA working default |
| BR-PTASK-13 | **Look.** A personal task never looks like a lesson (solid wash) or a school task (the soft lilac-grey task fill, BR-TCAT-18). It has a third look, the same for every personal task. A task outside working hours (BR-PTASK-27) carries a mark. Screen readers hear "Your task, …" on Mine and "Their task, …" on My team. The look and the mark are the designer's call. | BA, extending BR-TCAT-18 / UI-CONVENTIONS §2 ("a task block never looks like a lesson") |
| BR-PTASK-14 | **Changing.** The owner may change any field of their own task at any time; it must then meet BR-PTASK-1 to 3, 11 and 16. School blocks stay read-only for everyone in the staff app. | BA working default |
| BR-PTASK-15 | **Deleting.** Only the owner. A confirmation names the task, its weekday and time. Once deleted it's gone; there's no undo. | House rule (destructive actions confirm) |
| BR-PTASK-16 | **Limits.** At most **20 personal tasks on a weekday** per person. No other count limit. | BA working default |
| ~~BR-PTASK-17~~ | ~~A dated week on Mine and My team, with a week stepper.~~ **Retired 2026-12-09:** no dates. The timetable keeps its plain Monday–Friday tabs (BR-PLAN-28 unchanged). | User 2026-12-09 ("no need the date") |
| BR-PTASK-18 | **How long they're kept.** Until the owner deletes the task, or the owner leaves: all of a person's personal tasks are deleted once their leaving date has passed (a leaving date may be set ahead of time; until it comes, nothing is deleted). Nothing is deleted for age. | User 2026-12-09 (no dates, so no 30-day rule); leaving: BA working default; ⚠ PDPA 2010 retention principle (keep no longer than needed; JPDP, to confirm) |
| BR-PTASK-19 | **No reminders or notifications** in the first version. Managers aren't told when a team member adds or changes a task. | BA working default (Q5) |
| BR-PTASK-20 | **Nothing published, or nothing at school that day.** Mine (and My team) still shows the grid with personal tasks. With no published timetable, the grid spans 7 AM to 7 PM, stretched to fit any task outside that (as BR-PLAN-28). "Nothing planned on …" shows only when there are no school blocks and no personal tasks that day. | Extends BR-PLAN-28 (as built) |
| BR-PTASK-21 | **Phone first.** Adding, changing and deleting work one-handed at phone width. Times are picked with the phone's own controls. *Changed 2026-12-27, then 2026-12-28.* **Add is only on your own Mine.** (a) **The switch.** On a phone, your own Mine has a **Schedule \| Planner** switch under the days. It starts on **Schedule** and **remembers the last choice on that device** (a phone that can't store it starts on Schedule each time). (b) **Schedule:** a calendar day, like Google Calendar: an hour ruler, each lesson, school task and personal task as a block as tall as it lasts, free time as empty space, the time outside working hours lightly shaded, overlapping blocks side by side with the clash mark "!" (BR-PTASK-9, 10), and on today a violet line at now. **No Add anywhere**, an empty day included. Tapping your own task opens it to change or delete (BR-PTASK-14, 15). (c) **Planner:** the day as a list in time order. Free time of **15 minutes or more** inside your working hours, on a day you work, shows as a box ("2 hours free", "1 hour 30 min free") when it's an hour or more, or a slim row ("30 min") when shorter; each has **"+ Add task"**, which opens the add form on that day, starting when the free time starts, for its length but **at most 60 minutes**. The day card's header shows the weekday and **"+ Add task"** on every day, a day off and a fully booked day included; it opens a new task with no title on that day, from the start of working hours, for an hour (on a day off, BR-PTASK-11 c: no day chosen). An empty day shows Add task in its empty card. With working hours not set, there is no free time (the header's Add task is still there). (d) **Gone:** the Timeline switch (the hour grid on a phone) and the floating "+". (e) **On a computer:** the hour grid, with Add task beside the page title, as before; an empty working day shows Add task. (f) **Nobody else's timetable has Add or the switch:** My team and By class show the Schedule only. (g) **The task form** opens as a centred pop-up on a phone (a sheet before). What was prefilled is only a starting value: the owner may change any field before saving. | House rule (phone view works); 2026-12-27, the user: "+ button not needed", then "'+ Add task' in the day card"; **2026-12-28, the user:** "just show it how google calendar works" (the Schedule), then "the shedule view is correct, but the planner should show like before, can directly clickn on the add task button"; remembered per device, 15-minute floor, 60-minute cap, pop-up form: as built 2026-12-28 |
| BR-PTASK-22 | **The form says who can see it.** At the top of the add and change form, every time: **"Your managers can see your tasks."** when someone is above them in the reporting line, else **"Only you can see your tasks."** *Changed 2026-12-30 (the user):* ~~Under the title field: don't put a child's full name or health details in a task.~~ **No note about children's details** under the title or anywhere on the form. Nothing in a title is checked. | User 2026-12-09 (Q2: managers read titles); wording: BA working default; note removed: **user 2026-12-30** ("no need to write 'don't include childn...'"), the user's own PDPA call; ⚠ PDPA 2010 (tell people who sees their data; children's data kept to the minimum; JPDP, to confirm) |
| ~~BR-PTASK-23~~ | ~~Repeat every week, with an end date or none.~~ **Retired 2026-12-09:** every task is weekly (BR-PTASK-1). | User 2026-12-09 ("Weekday, every week") |
| ~~BR-PTASK-24~~ | ~~Changing a repeating task: "Only this one" or "This and later ones".~~ **Retired 2026-12-09:** there's one task, changed as a whole (BR-PTASK-14). | User 2026-12-09 |
| ~~BR-PTASK-25~~ | ~~Deleting a repeating task: "Only this one" or "This and later ones".~~ **Retired 2026-12-09:** BR-PTASK-15. | User 2026-12-09 |
| BR-PTASK-26 | **Their managers see them, read-only.** A staff member's personal tasks (title, weekday, times) are shown to **everyone above them in the reporting line, directly or further up**: the people whose My team lists them (ADR 0003). They're shown in My team only, read-only: no add, change or delete, and no notification. Access follows the reporting line **as it is now**: a new manager sees the person's tasks, and a former manager no longer does. **Not shown** to anyone through the Tools module or the "Plan the timetable" function (`operations-planner.md` BR-PLAN-47, 57), HR access (all-staff included) or the admin role, **unless** they're also above the person in the reporting line. Someone with nobody above them: only they see their tasks. *Exception, 2026-12-28 (ADR 0067):* an admin's **View Staff App** window shows the person's tasks read-only, each view logged (`staff-records.md` BR-STAFF-56 to 58). | User 2026-12-09 (Q2 "Their managers too", against the BA's recommendation; Q11 "Reporting line only") |
| BR-PTASK-27 | **(b) Working hours change after a task was saved.** When HR shortens someone's hours or takes away a working day so a saved task falls outside, the task **stays and still shows** where it is, with a mark (BR-PTASK-13). Nobody deletes, moves or shortens it, by hand or automatically. HR isn't stopped or warned. Opening it, the form names the problem, the hours or the day (as built: "Ends after your hours (3 PM)." or "You don't work on Wednesdays."), and Save is off until it fits; Delete works as usual. Managers see it as it is. When the hours change back, the mark goes. | BA working default (Q15); house rule (never silently change or remove what a user entered) |

## 7. Acceptance criteria
Ids are never reused. Criteria retired by the user's change of 2026-12-09 are struck through.

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-PTASK-1 | Given a staff member working 8 AM–5 PM, Monday to Friday, on Mine, when they add "Prepare art materials" on Wednesday, 2:00–3:00 PM, then it shows on Wednesday at that time, in the personal-task look, every week (it's still there on any later Wednesday), and on no other day. No date is asked for or shown. | 1, 5, 13 |
| AC-PTASK-2 | *Changed 2026-12-30.* Given the add form, when the title is blank or 81 characters, the end is at or before the start, or the task is under 15 minutes (e.g. 2:00–2:10 PM), then Save is off with the reason under the field ("Make it at least 15 minutes." for the length) and what was typed stays. The same 10-minute task sent straight to the server is refused with that reason. 2:00–2:15 PM saves. | 1, 3 |
| AC-PTASK-3 | Given Science · N1 at 9:30–10:30 AM on Wednesdays in their published timetable, when they add a task on Wednesday 10:00–10:45 AM, then the form shows "Clashes with Science · N1, 9:30–10:30 AM", it saves, and on Wednesday the two blocks sit side by side. | 8, 9, 10 |
| AC-PTASK-4 | Given the same lesson, when they add a task 10:30–11:00 AM, then there's no clash and the task is full width. | 8 |
| AC-PTASK-5 | Given a "Lunch Break" (a school task, in the soft lilac-grey task fill) 12:30–1:00 PM on Wednesdays, when they add a task at 12:45–1:15 PM, then it's named as a clash with Lunch Break and shows side by side with it. | 8, 9, 10 |
| AC-PTASK-6 | Given two of their own tasks at 2:00–3:00 PM and 2:30–3:30 PM on Thursday, then each names the other as a clash and they sit side by side. | 8, 9 |
| AC-PTASK-7 | Given working hours 8 AM–5 PM, Monday to Thursday, when they enter a task at 4:30–5:30 PM, or 7:30–8:30 AM, or on Friday, then Save is off and the form says why, naming the hour passed (5 PM or 8 AM) or that they don't work on Fridays (Friday can't be picked). The same request sent straight to the server is refused, with a reason naming the hours or the day. 4:00–5:00 PM on Thursday saves. | 11, 2 |
| AC-PTASK-8 | Given staff member B reports to A, who reports to P, and C is B's peer: when A or P opens My team → B, then B's personal tasks show with titles and times, read-only, with no way to add, change or delete. When C, or a user with Tools, HR (all-staff) or the admin role who isn't above B in the reporting line, asks the server for B's personal tasks, then it's refused. Their view of B's school timetable, where allowed today, carries no personal tasks. When anyone opens By class, then no personal task shows. | 4, 5, 26 |
| AC-PTASK-9 | Given staff personal tasks at times where a planner places lessons, when the planner (including one who is the staff member's manager) places, swaps, runs Auto-plan, checks rules or publishes, then the result is exactly as it would be with no personal tasks, with no warning, and the Planner shows none of them. | 6 |
| AC-PTASK-10 | Given personal tasks, then no hours, overtime, leave, attendance, appraisal or pay figure changes. | 7 |
| AC-PTASK-11 | Given a personal task at 10:00 AM on Mondays with no clash, when a new timetable with a lesson at 10:00 AM on Mondays goes live, then the task shows side by side with that lesson and its form names the clash. Nobody is notified. | 12, 19 |
| AC-PTASK-12 | Given their own task, when they change its title, weekday or times to valid values and save, then it's changed. When they tap a school block, then nothing opens. | 14 |
| AC-PTASK-13 | Given their task, when they press Delete, then a confirmation names the task, its weekday and time. On confirm it's gone; on cancel nothing changes. | 15 |
| AC-PTASK-14 | Given 20 personal tasks on Tuesday, when they try to add a 21st on Tuesday, then Save is off with the reason. Adding on Wednesday works. | 16 |
| ~~AC-PTASK-15~~ | ~~Dated week opening on next week at the weekend; stepper range.~~ **Retired 2026-12-09** (BR-PTASK-17 retired). | — |
| AC-PTASK-16 | Given a personal task added months ago, then it's still there. Given a staff member whose leaving date is next Friday, then their tasks stay until then, and within an hour after that date has passed all their personal tasks are gone. | 18 |
| AC-PTASK-17 | Given a staff member with no published timetable, when they add a task inside their working hours, then Mine shows a grid with that task, 7 AM to 7 PM. | 20 |
| AC-PTASK-18 | *Changed 2026-12-28.* Given a phone-width screen (390 px), then the Schedule \| Planner switch, the Planner's day card header (weekday and "+ Add task") for every weekday name, the task pop-up, saving and deleting all work without sideways scrolling. | 21 |
| AC-PTASK-19 | *Retired 2026-12-31: Home's Next up card is removed.* Given a personal task, then Home's Next up is unchanged (school blocks only). | 5 |
| ~~AC-PTASK-20~~ to ~~AC-PTASK-24~~ | ~~Repeats: dates of a repeat, "Only this one", "This and later ones", deleting, clashes per date.~~ **Retired 2026-12-09** (BR-PTASK-23 to 25 retired). | — |
| AC-PTASK-25 | Given B has someone above them in the reporting line, when B opens the add or change form, then it says "Your managers can see your tasks." Given nobody is above B, then it says "Only you can see your tasks." *Changed 2026-12-30:* neither shows a note about children's details. | 22 |
| AC-PTASK-26 | Given B reported to A and now reports to D, when A opens My team, then B and B's tasks are no longer there; when D opens My team → B, then B's tasks show. | 26 |
| ~~AC-PTASK-27~~, ~~AC-PTASK-28~~ | ~~Repeat kept 30 days after its end; moving a date with "This and later ones".~~ **Retired 2026-12-09.** | — |
| AC-PTASK-29 | Given the staff timetable, then Mine, By class and My team keep their plain Monday–Friday tabs, with no dates and no week stepper. | 1 |
| AC-PTASK-30 | Given a staff member with no working start or end time set, then a task from 7:00 AM to 7:00 PM saves and one at 6:30 AM or ending 7:30 PM has Save off. Given working days Monday to Wednesday and no times, then a task at 9 AM on Monday saves and one on Thursday has Save off. Given no working days set and 8 AM–5 PM, then any weekday is allowed. | 11 |
| AC-PTASK-31 | Given a task on Wednesday 4:00–5:00 PM and working hours 8 AM–5 PM, when HR changes the end to 3 PM (or takes Wednesday off), then HR's save isn't stopped or warned about it, and the task still shows on Wednesday with the mark, for the owner and their managers. When the owner opens it, then the form says the task is outside their hours, naming 3 PM (or that they don't work on Wednesdays), and Save is off; moving it to 2:00–3:00 PM saves and the mark goes; Delete works. Nothing deletes or moves it by itself. | 27, 13, 6 |
| AC-PTASK-32 | Given working days Monday to Thursday, when the owner is on Friday on Mine and presses Add, then the form opens with no day chosen, Friday shown but not pickable, asking them to choose a day and saying they don't work on Fridays, with Save off; picking Thursday turns Save on (once the rest is valid). Add is visible on Friday: on a phone, in the Planner, "+ Add task" in the day card's header (and in the empty card when nothing is on); the Schedule has no Add. | 11, 21 |
| AC-PTASK-33 | *Added 2026-12-27; changed 2026-12-28.* Given the owner opens Timetable on a phone for the first time on that device, then Mine shows the Schedule; when they pick Planner, leave and come back (or reload), then it opens on Planner; picking Schedule again is remembered the same way. Given My team or By class, then there's no switch and the Schedule shows. | 21 |
| AC-PTASK-34 | *Changed 2026-12-28.* Given working hours 8 AM–5 PM on Monday and free time 10:00–10:30 AM and 2:00–5:00 PM, on Mine's Planner, then the first shows as a slim "30 min" row and the second as a "3 hours free" box, each with "+ Add task". Pressing the first opens the form on Monday, 10:00 to 10:30 AM; the second, Monday, 2:00 to 3:00 PM (60 minutes at most). Changing the times before saving works as for any task. | 21, 3, 11 |
| AC-PTASK-35 | *Changed 2026-12-28.* Given Mine's Planner on a phone, then the day card's header shows the weekday and "+ Add task" on every day, a day off and a fully booked day included. Given Monday, 8 AM–5 PM, when they press it, then the form opens as a centred pop-up with no title, on Monday, 8:00 to 9:00 AM. Given the Schedule, then there's no "+ Add task", no floating "+" and no Timeline switch on any day. | 21 |
| AC-PTASK-36 | *Changed 2026-12-28.* Given a day off (BR-PTASK-11 c) with nothing on it, on Mine's Planner, then its empty card shows Add task; pressed, the form opens with no day chosen (as AC-PTASK-32). On the Schedule the same day shows no Add. | 21, 11 |
| AC-PTASK-37 | *Changed 2026-12-28.* Given a manager on My team → B, or anyone on By class, on a phone, then the day shows as the Schedule with no switch, no "+ Add task" and no floating "+". | 21, 4, 26 |
| AC-PTASK-38 | *Added 2026-12-28.* Given Mine's Schedule on today, with a lesson 9:00–10:00 AM and the owner's task 9:30–10:00 AM, working hours 8 AM–5 PM, then the lesson's block is twice the task's height, the two sit side by side with "!" on the task, the time before 8 AM and after 5 PM is shaded, free time is empty space, and a violet line marks now; tapping the task opens it. | 21, 9, 10, 14 |

## 8. Data, privacy and audit
- **Recorded:** the owner (staff record), title, weekday, start, end, when added and last changed. Nothing about children by design.
- **Who sees it:** the owner, and the people above them in the reporting line (read-only). Nobody else through the app, any
  access role included (BR-PTASK-26). The data is still in the school's database and backups (⚠ PDPA: the school is the data
  user; JPDP, to confirm).
- **Personal data (PDPA ⚠):** a title may hold personal matters or a child's name. Managers read titles, so the form says who
  sees them every time (BR-PTASK-22). *Changed 2026-12-30:* the form no longer warns against children's names or health
  details; the user decided this ("no need to write 'don't include childn...'"). A title holding a child's details is kept,
  and read by managers, like any other. If the school wants staff told what not to write, that belongs in its staff
  guidance or privacy notice, not the form (BA note; ⚠ PDPA 2010, JPDP, to confirm). Tasks have no end date now, so they're kept until the owner deletes
  them or leaves (BR-PTASK-18).
- **Audit:** no change log, and managers' reads aren't logged. That matches My team's school timetable today (Q13).

## 9. Notifications and reports
None. No reminders (BR-PTASK-19), no notification to managers, and no notification when a new timetable creates a clash or HR's
change puts a task outside working hours. No report. The usage measure in §1 counts tasks only, never their titles.

## 10. Non-functional needs
- **Access is checked on the server.** Only the owner writes. Reads are for the owner and the people above them in the
  reporting line only. That's stricter than the school timetable today, which also lets planners, HR with all-staff access
  and admins read a person's timetable.
- **Working hours are checked on the server** on every add and change (BR-PTASK-11).
- **Volume:** at most 20 per weekday per person. Small.
- **Phone first,** works at phone width; the phone's clock for today and now, as today (BR-PLAN-28).
- Accessibility: every block's kind ("Your task", "Their task", "Task"), any clash, and "outside working hours" are read to
  screen readers.

## 11. Edge cases
- **A plan for one week only** ("call a parent this Wednesday") shows every Wednesday until the owner deletes it. Accepted by
  the user's choice ("Weekday, every week"); dates may come back later if staff ask.
- **A teacher at two branches:** a clash is checked against both branches' published blocks. The personal task has no branch;
  working hours are per person, not per branch.
- **A new timetable goes live** (e.g. on 1 January): clashes follow it from that day; tasks don't move (BR-PTASK-12).
- **The school year turns over:** tasks carry on into the new year until deleted.
- **Public or school holidays, leave:** the grid shows lessons and personal tasks as usual (`operations-planner.md` Q7; FB-23).
- **School events:** not on the grid, so a task during Sports Day shows no clash (Q3: later).
- **HR shortens hours or removes a day:** BR-PTASK-27; nothing is removed. **HR clears the hours entirely:** the 7 AM–7 PM
  default applies (BR-PTASK-11 a).
- **Someone with no staff record linked** (an admin-only login) has no Mine view, and so no personal tasks.
- **Overlapping several blocks:** e.g. a 3-hour task over three lessons sits beside all three. The form lists every one.
- **A manager who is also a planner:** sees the person's tasks in My team, never in the Planner (BR-PTASK-6).
- **Reporting line changes:** visibility moves with it at once (BR-PTASK-26).
- **A staff member who left and is later re-hired:** their old tasks are gone (deleted once they left).

## 12. Open questions
| # | Question | Options | Recommendation | Answer |
|---|---|---|---|---|
| 1 | **One-off on a date, or repeating every week?** | (a) One-off on a date. (b) Every week on a weekday. (c) One-off, with an optional weekly repeat. | (a) | First **(c)** ("One date, can repeat"), then, after seeing the dated design, **(b)**: "for the timetable, no need the date, just allow them to plan for most of the day" / "Weekday, every week" — user, 2026-12-09 → BR-PTASK-1; BR-PTASK-17, 23 to 25 retired |
| 2 | **Who sees someone's personal tasks?** | (a) Only them. (b) Also their managers in My team, titles shown. (c) Managers see "Busy" with no title. | (a) | **(b)**: "Their managers too" (against the recommendation) — user, 2026-12-09 → BR-PTASK-26, 22 |
| 3 | **School events on the timetable, counted as clashes?** | (a) Not in the first version. (b) Yes. | (a) now, (b) next | **Later** — user, 2026-12-09 → FB-35 |
| 4 | Should Home's Next up include personal tasks? | Yes · no | **No** for now: Next up says where the school needs you. | Working default: no (BR-PTASK-5). *Moot from 2026-12-31: Home's Next up card is removed.* |
| 5 | Reminders before a personal task? | None · a notification N minutes before | **None** in the first version. | Working default: none (BR-PTASK-19) |
| 6 | How far ahead, how far back, how long kept? | — | — | **No dates, so no range.** Kept until the owner deletes it or leaves — user's change, 2026-12-09 → BR-PTASK-18 |
| 7 | Anything besides title and times (a note, a colour)? | — | Title only. | Working default (BR-PTASK-1) |
| 8 | Allowed outside working hours or on a day off? | Allow with a note · refuse | Allow, with a note | **Refuse**: "Only working hours" — user, 2026-12-09 → BR-PTASK-11, 27 |
| 9 | Everyone, or only people given an access function? | Everyone with the staff app · a function | **Everyone**. | Working default (BR-PTASK-4) |
| 10 | Weekends? | Mon–Fri · every day | **Mon–Fri**, as the timetable shows. | Working default (BR-PTASK-2) |
| 11 | **Who exactly are "their managers"?** | (a) The reporting line only. (b) Also HR with all-staff access and admins. (c) Also planners. | (a) | **(a)**: "Reporting line only" — user, 2026-12-09 → BR-PTASK-26 |
| 12 | Repeat patterns other than weekly? | — | — | No longer applies: every task is weekly (2026-12-09) |
| 13 | Log managers' reads of team members' tasks? | No · yes | **No**, as for My team's timetable today. | Working default (§8) |
| 14 | Working hours **not set** (no start or end time)? | Any time 7 AM–7 PM · no tasks until HR sets hours | **Any time 7 AM–7 PM**, the grid's default day; no working days set = every weekday. | Working default (BR-PTASK-11 a) |
| 15 | HR changes the hours so a saved task falls **outside**? | (a) It stays and shows with a mark; Save off until fixed. (b) Deleted automatically. (c) HR is warned first. | **(a)**: never remove what someone entered without them; HR's job isn't held up by personal plans. | Working default (BR-PTASK-27) |
| 16 | A **day they don't work**? | Can't hold a task; Add stays visible with the reason · Add hidden on that day | **Can't hold a task; Add visible**; the off day can't be picked, the form opens with no day chosen and says "You don't work on Fridays." | Working default (BR-PTASK-11 c) |

## 13. Implementation notes (for developers)
- **Don't add personal tasks to `GET /api/teachers/:teacherId/timetable`.** That route uses `selfOrLineManager()`
  (`middlewares/teamAccess.middleware.ts`), which also admits admins, the Tools module and HR with all-staff access. Personal
  tasks need their own routes: **write** for the owner only; **read** for the owner and the people above them in the
  reporting line only (`teamOf` / `lineBelow()` in `services/performanceScope.service.ts`; it was `lineReportsOf`, renamed 2026-12-18), with no admin, Tools or HR shortcut (BR-PTASK-26).
- **Working hours** come from the staff record (`Teacher.workStartMinute`, `workEndMinute`, `workDays`; days empty = every
  day; a null time = not set → 7 AM–7 PM, matching the grid's default, `DEFAULT_OPEN_MINUTE` / `DEFAULT_CLOSE_MINUTE`). The
  server checks them on add and change only, never on read, so a task put outside by an HR change still comes back
  (BR-PTASK-27). HR's save path (`BR-PLAN-36` count, staff record) must not look at personal tasks.
- **Nothing in the planner changes:** no change to `services/planner/*` (rules, Auto-plan, `plannedWhere`, publishing),
  `ScheduleBlock`, `SavedTimetable` or the Excel export. AC-PTASK-9 checks this.
- **Staff grid** (`pages/timetable/TeacherTimetablePage.tsx`, `timetableView.ts`): stays weekday-based (`dayFromParam`,
  `?day=0–4`); a personal task is `dayOfWeek` + `startMinute` + `durationMinutes`, like a block. `sideBySide` already lays
  overlaps side by side (BR-PTASK-9). Clash detection can reuse the same overlap test (touching isn't an overlap). Today the
  empty state replaces the grid when a day has no school blocks, so BR-PTASK-20 changes that.
- **Look:** where each block fill lives (lesson, school task, personal task): `ARCHITECTURE.md` §4 and ADR 0083.
- Retention (BR-PTASK-18) is an **hourly clean-up job** (architect, 2026-12-09): it deletes all tasks of anyone who has left,
  using the app's one "has left" rule (`resignedAt` may be a future date, so "has left" means that date has passed). No
  age-based deletion. No hook on the staff record.

## Change log
| Date | Change |
|---|---|
| 2026-12-09 | First version (Draft), from the user's request of 2026-12-09 and the code as built. The user decided two points the same day: a clash shows **side by side** (BR-PTASK-9), and a personal task **never changes the school's timetable** (BR-PTASK-6). Open questions 1 to 3 for the user; 4 to 10 have working defaults. |
| 2026-12-09 | The user answered Q1 to Q3: **one date, can repeat**; **their managers see them too**; school events on the timetable **later**. **Agreed.** Added BR-PTASK-23 to 26, AC-PTASK-20 to 27, UC-PTASK-5. New working defaults Q11 to Q13. |
| 2026-12-09 | The user answered Q11: **"Reporting line only"**. A date rule added to BR-PTASK-24 (AC-PTASK-28). BR-PTASK-18 and §13, from the architect: a leaver's tasks are deleted by an hourly clean-up once their leaving date has passed. |
| 2026-12-09 | **The user changed the design** after seeing the dated version: "for the timetable, no need the date, just allow them to plan for most of the day"; **"Weekday, every week"**; **"Only working hours"**. A task is a weekday and a time, shown every week until deleted; the timetable keeps its plain Monday–Friday tabs. It must fit the person's working hours on a working day. **Retired:** BR-PTASK-17, 23, 24, 25 and AC-PTASK-15, 20 to 24, 27, 28. **Changed:** BR-PTASK-1, 2, 5, 8, 9, 10, 11 (now refuses outside working hours), 12, 13, 14, 15, 16, 18 (no 30-day rule), 21; AC-PTASK-1 to 3, 6, 7, 12 to 14, 16, 17. **Added:** BR-PTASK-27 (hours changed later: the task stays, marked, Save off until fixed), AC-PTASK-29 to 32. New working defaults Q14 to Q16. Q1, Q6, Q8 answered; Q12 no longer applies. |
| 2026-12-09 | **As built (weekday version), from the code review; BA working defaults.** (1) Add on a day they don't work: the form opens with **no day chosen**, off days can't be picked in the day choice, and a line under it always says which days they don't work; it no longer "opens on Friday" (BR-PTASK-11 c, UC-PTASK-1, AC-PTASK-32, Q16). (2) Wording: the rules and AC-PTASK-7, 31 now test the meaning (the form says why, naming the hours or the day; the server's refusal names them too) instead of exact strings; the built form texts are quoted as examples (BR-PTASK-11, 27). "…any more" dropped. Status note: built in dev, not yet released. |
| 2026-12-14 | Supervisors may now plan the timetable (`operations-planner.md` BR-PLAN-47 to 59, agreed 2026-12-14): the "Plan the timetable" function is named beside the Tools module in the actors and BR-PTASK-26. BR-PTASK-6 and 26 are unchanged and now cover many more planners who are also managers (BR-PLAN-57, AC-PLAN-65). |
| 2026-12-20 | Status corrected: built and in production since 2026-12-14 (v1.234.0). No rule changed. |
| 2026-12-27 | **Add on a phone's Timetable, as built (user, 2026-12-27).** The user said the floating "+" isn't needed; asked how to add on a fully booked day or a day off, they chose "+ Add task" in the day card. BR-PTASK-21 rewritten: the phone opens on the List view; free time inside working hours shows "+ Plan task" (prefilled with that slot, at most 60 minutes, as built); the day card shows "+ Add task" on every day; a day off with nothing on it shows Add task in its empty card; the floating "+" shows only on the Timeline; a computer keeps Add task beside the title; nobody else's timetable has Add. UC-PTASK-1 step 1, AC-PTASK-18 and 32 updated; AC-PTASK-33 to 37 added. |
| 2026-12-27 | **As built, later the same day: one word for Add.** The free-time button now reads "+ Add task" (was "Plan task"), the same as the day card's header button. The header is one row: the weekday, "+ Add task", the Timeline switch; its Add task opens a task with no title on that day, from the start of working hours, for an hour, on days off and fully booked days too. BR-PTASK-21, UC-PTASK-1 step 1, the status line and AC-PTASK-18, 32, 34, 35 and 37 updated. AC-PTASK-33 and 36 unchanged. |
| 2026-12-28 | **As built: Schedule \| Planner on a phone (the user, 2026-12-28).** "just show it how google calendar works", then "the shedule view is correct, but the planner should show like before, can directly clickn on the add task button". BR-PTASK-21 rewritten: your own Mine has a Schedule \| Planner switch, Schedule by default, remembered on the device; the Schedule is a calendar day with no Add; the Planner is the list with free time ("N hours free" boxes, "30 min" rows) and "+ Add task" on each and in the header; the Timeline switch and floating "+" are gone; My team and By class show the Schedule only; the form is a centred pop-up on a phone. BR-PTASK-11 c, UC-PTASK-1, the status line and AC-PTASK-18, 32 to 37 updated; AC-PTASK-38 added. |
| 2026-12-28 | BR-PTASK-26: the one exception, an admin's View Staff App window (read-only, logged; `staff-records.md` §18, ADR 0067). Whether the form's "who can see" line should mention admins: `staff-records.md` question V1. |
| 2026-12-30 | **Two changes by the user, built on dev, not released.** (1) "for the create task the mimum should be 15 mins": the shortest task is **15 minutes** (was 5); start and end still move in 5-minute steps; the form and the server say "Make it at least 15 minutes." (BR-PTASK-3, AC-PTASK-2). It now matches the Planner's 15-minute free-time floor (BR-PTASK-21 c). (2) "no need to write 'don't include childn...'": the note under the title about children's full names and health details is gone (BR-PTASK-22, AC-PTASK-25, §8), the user's own PDPA call. Status line updated. |
| 2026-12-31 | Wording only, after `task-categories.md` BR-TCAT-18 changed as built (the designer, on dev, not released): a school task on the staff Timetable uses the soft lilac-grey task fill, not stripes. BR-PTASK-13 and AC-PTASK-5 reworded; no rule changed. |
| 2026-12-31 | Wording only: §1's "what it is today" row for school tasks (was "Striped blocks … Striped = a task") now gives the settled look from `task-categories.md` BR-TCAT-17, 18: the flat soft lilac-grey task fill, a left bar in the category's colour, the icon in a deeper shade of it; a lesson keeps its subject's wash. |
| 2026-12-31 | Implementation notes: the "Look" note (two fills in `utils/blockFill.ts`, ADR 0017) was out of date; now a pointer to `ARCHITECTURE.md` §4 and ADR 0083, where the architect records where each block fill lives. No rule changed. |
| 2026-12-31 | Home's **Next up** card was removed at the user's request (on dev, not released; relayed by the main session). The implementation note on Next up is deleted; BR-PTASK-5 no longer lists it; AC-PTASK-19 and Q4 marked retired / moot; §1's "what it is today" row and the out-of-scope list updated. No other rule changed. |
