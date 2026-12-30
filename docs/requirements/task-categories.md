# Task categories kept in Settings — Requirements

- **Status:** **Built (v1.218.0), in production.** BR-TCAT-18's stripes and icon on the staff app's day grid and Next up
  followed in v1.219.0, also in production. The user answered questions 1 to 3 on 2026-11-30.
- **Owner (business):** Whoever plans the timetable (anyone with access to Settings → Operations → Task categories)
- **Last updated:** 2026-12-31
- **Related:** `operations-planner.md` (tasks, BR-PLAN-5, 11, 34, 36; task setup in one place, BR-PLAN-45, 46); `school-lists.md`
  (tasks are school-wide, BR-LIST-3, 15); backlog FB-16. `item-colours.md` (agreed 2026-11-30): a category's colour
  is set by the system, with Change colour, apart from subjects' colours (BR-TCAT-4, 18).

## 1. Business context and goal
A task is a non-teaching block on the timetable, such as a lunch break, gate duty or a staff meeting. Each task has a
**category**. Today there are five, fixed in the app: Teaching, Admin, Duty, Break and Other, each with its own colour. A
school can't add one (e.g. "Training" or "Meals"), rename one (e.g. "Duty" to "Supervision") or change a colour.

The user, 2026-11-30, pointing at the Category control in the Planner's task pop-up:
> "this task category should be maintained in a settings".

And, the same day, on the Planner's teacher view, where green "Lunch Break" blocks sit next to a green "Malay" lesson:
> "in teacher view, the task should follow its category color".

**What the category does today** (checked in the code, 2026-11-30):

| Where | What the category does |
|---|---|
| Task pop-up in the Planner | Shown as five coloured choices. **Saving the task sets its colour to the category's colour**, every time. |
| Settings → Operations → Tasks | Category and colour are picked **separately**. The list shows the category as a code ("BREAK"). This page is retired by this change (BR-PLAN-45). |
| A new task | Picking **Break** turns "Counts as working time" off, until the planner changes that switch by hand. The server does the same when a new task arrives without that setting. Both are tied to the code "BREAK". |
| New-task default | The Planner starts a new task on **Admin**; Settings → Tasks starts it on **Teaching**. |
| Planning rules, Auto-plan, publish checks | **Nothing.** No rule reads the category. Lunch, working time and how often (for each teacher or for the branch) are the task's own settings. |
| Staff app, Next up, reports, notifications | **Nothing.** The server sends the category to the staff timetable, but no screen shows it. |
| Timetable blocks | A task block is coloured by the **task's own stored colour**, not by its category. In the Planner's Class and Teacher views it's hatched (diagonal stripes) with the task's icon; a lesson is plain. In the **Task view** the row is the task, so its blocks take the **teacher's** colour. The staff app's day grid and Next up use the task's colour with its icon, and **no hatching**. |

So only two behaviours are tied to a category: the **colour** a task gets, and the **"counts as working time" starting value**
of a new Break task. Both are tied to fixed codes today. Both become settings of the category (BR-TCAT-8, 10), so that
no behaviour depends on a category's name.

**A colour clash today.** The category colours are fixed, and subjects' colours are picked from a similar palette. On the dev
data, Break's green is the same green as a subject, and Teaching's red the same red as another. In the teacher view a green
lunch break then sits next to a green lesson, told apart only by the stripes and the icon. On the staff phone there are no
stripes at all (BR-TCAT-18).

**Goal:** the school keeps its own list of task categories, with a name and colour each, on their own page in Settings. The
Planner's task editor (the Planner's Details menu: Tasks… to edit, New task… to add; the one place tasks are set up) offers
that list.

**How we'll know it works:**
- A planner can add, rename, recolour, reorder and delete a category without a developer.
- Every task keeps its category through the change, and every timetable staff see looks as before (but see BR-TCAT-15).
- No rule, report or screen behaves differently because of a category's name.

## 2. Actors
| Actor | What they do here |
|---|---|
| Anyone who may manage task categories (access to Settings → Operations → Task categories, through their access roles; today the Tools module, the same as the Planner; changing to the "Plan the timetable" function, `operations-planner.md` BR-PLAN-47, 48) | Keeps the category list: adds, renames, recolours, reorders and deletes categories. |
| Anyone who may set up tasks (Planner access) | Picks a task's category in the Planner's Details menu (Tasks… or New task…). |
| Admin | Everything above (admins open every Settings page). |
| Staff member | Sees tasks on their timetable in their category's colour. Doesn't see category names. |

## 3. Scope
**In:**
- one school-wide list of task categories, on its own Settings page (Settings → Operations → Task categories), with name,
  colour and "New tasks count as working time";
- task blocks coloured by their category, in every view that colours a block by what it is (BR-TCAT-17);
- telling a task from a lesson of the same colour (BR-TCAT-18);
- adding, renaming, recolouring, reordering and deleting categories;
- what happens to tasks when their category changes or is deleted;
- the category's "New tasks count as working time" starting value, which replaces the fixed Break behaviour;
- the category picker in the task editor (Planner → Details → Tasks… and New task…);
- moving today's five categories into the list, once.

**Out / later:**
- showing the category on the staff timetable (e.g. a colour key). Not asked for;
- filtering or reporting by category (e.g. "hours of duty per teacher a week"). Not asked for, though it becomes possible;
- per-branch categories (categories are school-wide, BR-TCAT-2);
- an icon per category (the icon stays on the task);
- setting up tasks themselves in Settings: tasks are set up only in Planner → Details → Tasks (`operations-planner.md`
  BR-PLAN-45).

## 4. User stories
- As a planner, I want to add "Training" as a category, so in-house training shows as its own kind of block.
- As a planner, I want to rename "Duty" to "Supervision", because that's what our staff call it.
- As a planner, I want each kind of task to have one colour on the timetable, so staff can tell a break from a duty at a glance.
- As a planner, I want to remove a category we don't use, without losing the tasks in it.
- As a planner, I want a "Meals" category whose new tasks don't use up working time, as Break does today.

## 5. Use cases
### UC-TCAT-1 Keep the category list
Actor: anyone who may manage task categories. Settings → Operations → Task categories.
1. The list shows each category in order: its colour, its name and how many tasks use it.
2. The planner adds a category: a name and whether new tasks in it count as working time (on by default). Its colour is set
   by the system; **Change colour** gives another (`item-colours.md`). It goes to the end of the list.
3. The planner edits a category: the same fields (colour by Change colour only). Before saving, the form says how many tasks
   use it.
4. The planner changes the order (e.g. drags a row). The task editor offers categories in this order.

*Alt:* a name already used (ignoring capitals and spaces at either end) → Save stays off, with the reason.
*Alt:* someone searches Settings for "tasks" → the Task categories page is found, with a note that tasks themselves are set up
in Planner → Details → Tasks (BR-TCAT-19).
*For the designer:* the task editor's category dropdown can end with "Manage categories", for those who may (as the How-to
guides category menu does).

### UC-TCAT-2 Delete a category
Actor: anyone who may manage task categories.
1. The planner deletes a category.
2. If no task uses it → a confirmation → it's deleted.
3. If tasks use it → the dialog names them and asks which category to move them to → on confirm, the tasks move and the
   category is deleted, together (BR-TCAT-13).

*Alt:* Cancel → nothing changes.
*Alt:* it's the only category left → it can't be deleted, with the reason.

### UC-TCAT-3 Give a task its category
Actor: anyone who may set up tasks. Planner → Details → Tasks… (edit) or New task… (add), the Basics tab of either pop-up
(`operations-planner.md` BR-PLAN-45).
1. The planner picks the category from a dropdown that shows each category's colour and name.
2. A new task starts on the first category in the list. Its "Counts as working time" starts as that category's setting and
   follows the category picked until the planner sets the switch by hand (BR-TCAT-10).
3. On save, the task shows in its category's colour. The editor has no colour of its own to pick (BR-TCAT-8).

## 6. Business rules
| ID | Rule | Source |
|---|---|---|
| BR-TCAT-1 | Task categories are a **list kept in Settings**, not fixed in the app. Every task has exactly one category from the list. | User 2026-11-30; "exactly one": as built |
| BR-TCAT-2 | The list is **school-wide**: one list for the whole school, not assigned to branches. A task's category is the same at every branch and is changed once, for all of them. | Follows from BR-LIST-3 and 15 (a task's category is a school-wide setting of the task) |
| BR-TCAT-3 | **Who:** anyone who may open Settings → Operations → Task categories may manage the category list, and admins. That access comes from their access roles (configurable; today the Tools module; **changing** to the "Plan the timetable" function, `operations-planner.md` BR-PLAN-47, 48, agreed 2026-12-14), never from a job title. The server refuses the same changes from anyone else. | House rule (access by role, ADR 0002), kept by the user 2026-11-30 |
| BR-TCAT-4 | A category has a **name** (required; unique in the school, ignoring capitals and spaces at either end), a **colour** (always set; **set by the system**, never picked from a grid; changed only with **Change colour**, `item-colours.md` BR-COLOUR-1, 5, 6), a **place in the list** and **"New tasks count as working time"** (on or off; on for a new category). A new category's colour is one no subject or other category has while the palette has one (BR-COLOUR-2). Two categories may still share a colour (kept from before, or added at the same moment); saving is never refused for it (BR-COLOUR-10). | BA, as for subjects (BR-LIST-1); working time: User 2026-11-30 (Q3 a); colour set by the system: User 2026-11-30 (`item-colours.md` Q2, Q4) |
| BR-TCAT-5 | **Order:** the list's order is the order in which categories are offered in the task editor. A new category goes to the end. The order can be changed. | BA |
| BR-TCAT-6 | **Picking a category** is a dropdown (it's a list that can grow), showing each category's colour and name, in list order, in the task editor (Planner → Details → Tasks). A **new task starts on the first category** in the list. | House rule (a list that can grow is a dropdown); one starting category: BA (today two screens start on different ones) |
| BR-TCAT-7 | **Renaming** a category changes its name everywhere at once. Its tasks stay in it. No timetable changes, because timetables don't show category names. | BA |
| BR-TCAT-8 | **One source of colour:** a task shows **its category's colour**, set on the category in Settings. A task has **no colour of its own**: the task editor offers no task colour. The colour is the category's colour **now**: changing a category's colour changes the colour of all its tasks at once, on every timetable (working copy, draft, scheduled, published, past), and staff see it. Before saving, the edit form says how many tasks use the category. A **deleted** task keeps the colour copied into past timetables when it was deleted (BR-PLAN-34): its category's colour at that moment. | User 2026-11-30 ("the task should follow its category color"; Q1 a) |
| BR-TCAT-9 | **Changing a task's category** changes its colour (BR-TCAT-8) and nothing else about the task. In particular, it never changes the task's "Counts as working time" once the task exists. | BA (no silent changes) |
| BR-TCAT-10 | **Working-time starting value:** on a **new** task, "Counts as working time" starts as the picked category's "New tasks count as working time", and follows the category picked until the planner sets the switch by hand. It is only a starting value: the **task's own switch** is what planning uses (BR-PLAN-5). On an existing task, nothing changes it but the planner. Changing a category's setting changes no existing task. A new task sent to the server without that setting takes its category's. **No category code or name is special:** the fixed "Break doesn't count" behaviour (in the browser and on the server) is replaced by this setting. | User 2026-11-30 (Q3 a) |
| BR-TCAT-11 | **No behaviour depends on a category or its name.** Planning rules, Auto-plan, publish checks, the staff app, notifications and reports treat every task by its own settings only. A category gives a task only its colour (BR-TCAT-8) and a new task's starting value (BR-TCAT-10). | As built (checked 2026-11-30); BA (so a rename or delete can never change planning) |
| BR-TCAT-12 | **Deleting a category no task uses** needs a confirmation. | BA, as other deletes |
| BR-TCAT-13 | **Deleting a category tasks use:** the dialog names the tasks and asks which category to move them to (any other category in the list). On confirm, the tasks move and the category is deleted, together (both or neither). The moved tasks take the new category's colour; nothing else about them changes (BR-TCAT-9). The server refuses to delete a category tasks use unless the category to move them to is given. | User 2026-11-30 (Q2 b); "together": as other list changes |
| BR-TCAT-14 | The list always has **at least one** category. The last one can't be deleted; the refusal says why. | BA (follows from BR-TCAT-1) |
| BR-TCAT-15 | **Moving to the list, once:** when the release starts, the list is created with today's five, in today's order and colours: Teaching (red), Admin (blue), Duty (orange), Break (green), Other (grey). "New tasks count as working time" is off for Break and on for the rest. Every task keeps its category. This happens once; a later restart doesn't redo it, and a category the planner deleted doesn't come back. **Today's task colours:** each task's own colour is dropped and it takes its category's colour (BR-TCAT-8). A task saved in the Planner's pop-up already has its category's colour, so it looks the same. A task whose colour differs (set in the old Settings → Tasks, which let a colour be picked separately) changes colour. Before release, those tasks are listed (name, today's colour, new colour) from the test and production data, and told to the user; nothing is changed by hand. Nothing else staff see changes. | As built (names, order, colours, Break); colours: User 2026-11-30 (Q1 a), working time: User 2026-11-30 (Q3 a); mapping: BA; once at start-up: ADR 0009 practice |
| BR-TCAT-16 | A task's category is always shown by its **name** (in the task editor and on the Task categories page), never as a code such as "BREAK". | BA |
| BR-TCAT-17 | **Where the category colour shows.** Wherever a block is coloured by **what it is**, a task block takes its category's colour: the Planner's **Class** and **Teacher** views, and the staff app's **Timetable** (Mine, By class, My team; phone and desktop grid). On the staff Timetable the colour shows on the block's **left bar** and its **icon** (the icon a deeper shade of the colour, for contrast), **not in the fill**: the fill is the one soft lilac-grey task fill for every school task (BR-TCAT-18). In the Planner, a task's icon, its chip in the Planner's tray, its row in the Task view and its dot in the task editor's category field take the same colour. **Exception, as built:** in the Planner's **Task view** the row already says which task it is, so its blocks keep the **teacher's** colour, to tell teachers apart. | User 2026-11-30 (teacher view); every other view by what it is: BA (one meaning per colour); Task view: as built; the staff Timetable's left bar and icon: main session's decision for the user, 2026-12-31 |
| BR-TCAT-18 | **A task never looks like a lesson** (the look is the designer's to confirm). Subjects and categories are **one colour group**: the system gives a new one, or a Change colour, a colour no subject or category has (`item-colours.md` BR-COLOUR-2). A category and a subject can still share a colour (today's five keep their colours, BR-TCAT-15 and BR-COLOUR-7), so colour is never the only difference: it's the **fill and the icon**. In the Planner's views a task block is hatched (diagonal stripes) with its icon, and a lesson block is plain. On the staff app's **Timetable**, on the phone and the desktop grid alike, a school task such as a break uses the **soft lilac-grey task fill** (one flat fill for every school task), with its name in ink, a left bar in its category's colour and its icon in a deeper shade of that colour (BR-TCAT-17); it **never takes the lesson's colour wash** and never stripes. A lesson keeps its subject's wash. When a category's colour is also a subject's (or the reverse), the form says so quietly ("Malay has this colour too") beside Change colour, and saving is allowed (BR-COLOUR-10). | BA, from the user's screenshot (green lunch beside green Malay); recommendation for the designer; one colour group: User 2026-11-30 (`item-colours.md` Q4); the staff Timetable's flat task fill: the designer, as built 2026-12-31; its left bar and icon in the category colour: main session's decision for the user, 2026-12-31 |
| BR-TCAT-19 | **Where it lives in Settings:** the category list is its own page, **Settings → Operations → Task categories**. Settings has no page for tasks themselves (the old Settings → Operations → Tasks is retired; tasks are set up in Planner → Details → Tasks, BR-PLAN-45). Searching Settings for "tasks" still finds the Task categories page; the result shows the page's usual description, nothing more. The **page itself** says that tasks are set up in the Planner (Details → Tasks), with a way to open the Planner. | User 2026-11-30 (agreed the designer's one-place decision; a "Task categories" page in Settings); the note on the page, not in the search result: designer's spec and house rule (no taglines; notes only on the page), as built v1.218.0 |

## 7. Acceptance criteria
| ID | Given / When / Then | Rules |
|---|---|---|
| AC-TCAT-1 | Given today's data, when the release starts, then Settings → Operations → Task categories lists Teaching, Admin, Duty, Break and Other in that order, in red, blue, orange, green and grey, each with the number of tasks using it, with "New tasks count as working time" off for Break only. Every task is in the same category as before. When the app restarts after a planner deleted "Other", "Other" doesn't come back. | 1, 4, 15 |
| AC-TCAT-2 | Given the list, when the planner adds "Training", then its form shows a colour no subject or category has, with Change colour and no grid; once saved it's at the end of the list and the last choice in the task editor's category dropdown, with a dot in that colour. Adding " break " is refused as a duplicate, with Save off and the reason shown. | 4, 5, 6 |
| AC-TCAT-3 | Given "Gate duty" is in Duty, when the planner renames Duty to "Supervision", then the task editor shows "Supervision" for Gate duty, and no timetable changes. The same holds at every branch. | 2, 7, 16 |
| AC-TCAT-4 | Given 2 tasks in Break, when the planner opens Break to edit it, then the form says 2 tasks use it. When they press Change colour (say it gives teal) and save, then both tasks show in teal in the Planner, on the published timetable and in the staff app. | 8 |
| AC-TCAT-5 | Given a task deleted last month, whose name and colour were copied into a past timetable, when its old category's colour changes, then the past timetable still shows the copied colour for it. | 8, BR-PLAN-34 |
| AC-TCAT-6 | Given the planner moves Break to the top of the list, then the task editor's dropdown offers Break first, and a new task starts on Break. | 5, 6 |
| AC-TCAT-7 | Given "Gate duty" in Duty with "Counts as working time" on, when the planner changes its category to Break and saves, then it shows in green and "Counts as working time" is still on. | 9 |
| AC-TCAT-8 | Given Break's "New tasks count as working time" is off, when the planner adds a task and picks Break, then the switch shows off; picking Duty turns it on. When the planner sets the switch by hand and then picks another category, the switch stays as they set it. A new task sent to the server in Break without the setting is saved with it off. When Break's setting is turned on, no existing task changes. | 10 |
| AC-TCAT-9 | Given "Lunch" in Break, with its settings as they are, when the planner moves it to a new category "Meals" with the same settings, then the lunch-break check, Auto-plan and the publish checks treat it exactly as before, and the week Auto-plan makes is the same. | 11 |
| AC-TCAT-10 | Given a category no task uses, when the planner deletes it and confirms, then it's gone from the list and the dropdown. On Cancel nothing changes. | 12 |
| AC-TCAT-11 | Given Duty used by "Gate duty" and "Nap watch", when the planner deletes Duty, then the dialog names both tasks and asks which category to move them to. When they pick Other and confirm, then both tasks are in Other, shown in grey, with every other setting unchanged ("Counts as working time" included), and Duty is gone. On Cancel nothing changes. A delete request for Duty sent straight to the server without a category to move to is refused, and nothing changes. | 13, 9 |
| AC-TCAT-12 | Given only one category is left, then deleting it is refused with the reason. | 14 |
| AC-TCAT-13 | Given a user whose access roles don't open Settings → Operations → Task categories (and who isn't an admin), then they don't see the category list, and adding, changing or deleting a category sent straight to the server is refused. Given a custom access role that includes the Tools module, then a user with that role can manage the list. | 3 |
| AC-TCAT-14 | Given today's data on the test site, when the move runs, then every published, scheduled and past timetable shows the same tasks and names as before, and each task in its category's colour. Tasks whose colour was the same as their category's look exactly as before. A task whose colour differed (e.g. Day Care set to purple in the old Settings → Tasks while in Duty) now shows orange, and was named in the release check. | 15, 8 |
| AC-TCAT-15 | Given "Lunch Break" in Break (green), when the planner changes Break's colour with Change colour (say to teal), then Lunch Break's blocks are teal in the Planner's Class and Teacher views, its icon, chip and Task-view row are teal, and on the staff app's Timetable (phone and desktop grid) its block keeps the soft lilac-grey fill with a teal left bar and a deeper-teal icon. In the Task view, its blocks still show each teacher's colour. | 17, 8 |
| AC-TCAT-16 | Given the task editor, then it offers no colour for the task; the colour shown is the category's. | 8 |
| AC-TCAT-17 | Given Break and the subject Malay are both green, when a teacher has lunch next to a Malay lesson, then in the Planner's Teacher and Class views the lunch block is striped with its icon and the Malay block is plain. On the staff app's Timetable, on the phone and the desktop grid, the lunch block uses the soft lilac-grey task fill with its name in ink, a green left bar and a deeper-green icon, never Malay's green wash and never stripes, and the Malay block keeps its green wash. When the planner opens Break to edit it, the form says Malay has this colour too, and saving is allowed. When they press Change colour, then Break gets a colour no subject or category has. | 18, BR-COLOUR-6, 10 |
| AC-TCAT-18 | Given Settings, then there's a Task categories page and no Tasks page. When someone searches Settings for "tasks", then the Task categories page is found (shown with its description, "Categories and colours for timetable tasks."). When they open it, then the page says tasks themselves are set up in the Planner: Details → Tasks. | 19 |
| AC-TCAT-19 | Given a category renamed "Meals" with "New tasks count as working time" off, and Break's turned on, when the planner adds a task in Meals, then the switch starts off; in Break it starts on. No behaviour anywhere follows the code or name "Break". | 10, 11 |

## 8. Data, privacy and audit
- No personal data. A category is a name, a colour, a place in the list and one setting.
- No change log is needed: a category is set-up data, like a subject's colour. (Say if you want one.)

## 9. Notifications and reports
None. Changing a category's colour doesn't notify staff; they simply see the new colour.

## 10. Non-functional needs
- The server checks every change (who may, unique names, at least one category, delete with tasks), not only the browser.
- Delete-with-move happens fully or not at all.
- The list is small (a handful to a few dozen). The dropdown must stay usable on a phone-width screen.

## 11. Edge cases
- **Two planners at once:** one deletes a category while the other adds a task to it. The server's check at delete time
  decides; the task either moves with the rest or the delete is refused and retried.
- **Deleting a category and moving its tasks to one whose "New tasks count as working time" differs:** the moved tasks keep
  their own switch (BR-TCAT-9, 10). Only new tasks follow the category's setting.
- **A category the same colour as a subject** (green Break, green Malay): allowed; in the Planner stripes and the icon tell them apart, on the staff
  Timetable the soft lilac-grey task fill and the icon (BR-TCAT-18). Colour alone never carries the meaning, which also helps staff who don't see colours well.
- **Two tasks in one category next to each other** (e.g. two duties) now share a colour. Their names and icons tell them apart.
- **A category the same colour as a teacher** in the Task view: no clash, because there the blocks are coloured by teacher and
  the row by task.
- **A category name that sounds like a rule** (e.g. "Break"): it has no effect on planning. A lunch break doesn't use up
  working time because its own "Counts as working time" is off (BR-TCAT-11).
- **"Teaching" as a task category** can be confused with lessons. Lessons are subjects, not tasks. The school can now rename
  or delete it.
- **Archived tasks** (FB-12, a later idea): if built, an archived task still has a category, so it counts as using it.
- **Tasks per branch** (`school-lists.md`, agreed, not built): changes a task's days and time windows per branch, not its
  category. The two changes don't depend on each other.
- **A bookmark to the old Settings → Tasks page:** the page no longer exists; the old address opens Task categories (as
  built v1.218.0), which carries the note pointing to Planner → Details → Tasks.

## 12. Open questions
| # | Question | Options | Recommendation | Answer (date) |
|---|---|---|---|---|
| 1 | **Whose colour shows on the timetable: the category's or the task's?** Today the two screens disagree: the Planner's task pop-up gives a task its category's colour on every save, and overwrites a colour picked in Settings → Tasks without saying so. | (a) The category's only. A task has no colour of its own; changing a category's colour recolours all its tasks. (b) The task's own. A new task (or a change of category) starts with the category's colour, and the task's colour can be changed in the task pop-up. (c) As today. | **(a)**: one colour per kind of task works as a key for staff ("green is a break"), there's one place to change it, and nothing is overwritten. Today's Planner pop-up already works this way. | **(a)**: "in teacher view, the task should follow its category color". User, 2026-11-30 → BR-TCAT-8, 15, 17 |
| 2 | **Deleting a category that tasks use?** | (a) Refused while any task uses it; the message names the tasks, and the planner moves them one by one first. (b) The dialog asks which category to move them to, then moves them and deletes it, in one step. | **(b)**: one step, nothing is lost, and the only effect on the tasks is their colour. (a) is how mission categories work, and is also fine. | **(b)**. User, 2026-11-30 → BR-TCAT-13, AC-TCAT-11 |
| 3 | **Keep "a new Break task doesn't count as working time"?** It's the only behaviour tied to one category today, and it's tied to the name. | (a) Keep it, as a setting on every category: "New tasks count as working time" (off for Break, on for the rest at the move). (b) Drop it: every new task starts counting as working time, and the planner turns it off for a break. | **(a)**: keeps today's behaviour, and a school's own "Meals" category can do the same. It's only a starting value; the task's own switch decides. | **(a)**. User, 2026-11-30 → BR-TCAT-4, 10, 15, AC-TCAT-8, 19 |

## 13. Implementation notes (for developers)
- Today: `PlannerTask.category` is a MySQL enum `TEACHING | ADMIN | DUTY | BREAK | OTHER` (`db/schema.ts` `plannerTasks`;
  `server.ts` table creation; `tests/integration/schema.sql`). The zod schemas in `controllers/planner.controller.ts`
  (`createTaskSchema`, `updateTaskSchema`) list the same five. The frontend type is in `src/types/index.ts` (`PlannerTask`).
- Colours and the list: `pages/planner/plannerStyle.ts` (`TASK_CATS_GLOBAL`, `TASK_COLORS_GLOBAL`, and an unused
  `TASK_CATEGORIES`); `pages/settings/TimetableSettingsPage.tsx` (its own `TASK_CATEGORIES`; task colour picked separately;
  the list shows the raw code). `PlannerPage.tsx` imports `TASK_COLORS_GLOBAL` without using it.
- The two behaviours tied to a category, both replaced by BR-TCAT-8 and 10: `EditTaskModal.tsx` sets `color` from
  `TASK_COLORS_GLOBAL[category]` on save, and turns `usesWorkTime` off for `BREAK` on a new task until touched; `createTask` in
  `planner.controller.ts` defaults `usesWorkTime` to `category !== 'BREAK'`. New-task defaults: `taskRules.ts` (`ADMIN`) and
  `TimetableSettingsPage.tsx` (`TEACHING`).
- The category isn't read by `services/planner/rules.logic.ts` (carried in `PlanTask`, never used), Auto-plan, the browser
  rule mirrors, or any staff screen. The staff timetable endpoint (`planner.controller.ts`, `task.category`) sends it, but no
  screen uses it ("send only what a screen shows").
- Timetables read a task's colour live; a deleted task's name and colour are copied into past timetables (BR-PLAN-34).
- Block colour today: `pages/planner/WeekTimeline.tsx` line ~402 (`(view === 'task' && taskId && teacherColor) || subject.color
  || task.color || teacher.color`); hatching only in the Planner (line ~472, `repeating-linear-gradient`, not in the Task
  view). Task-view row icon: `timeline.ts` (`lanes`, `color: t.color`). Tray chip: `ResourceBar.tsx` (`t.color`). Staff
  app: `pages/timetable/TeacherTimetablePage.tsx` uses the block's `color` from the server (`NextUpCard.tsx` removed 2026-12-31)
  (no hatching). Server: the staff timetable query in `planner.controller.ts` selects `plannerTasks.color` (`taskColor`).
  Every one of these must read the category's colour (BR-TCAT-8, 17); `PlannerTask.color` goes away.
- Dev data, 2026-11-30: both tasks already have their category's colour; Break's green (`#22c55e`) and Teaching's red
  (`#ef4444`) are also used by subjects (BR-TCAT-18).
- Precedent for a settings-managed category list with order and colour: mission categories
  (`controllers/mission-categories.controller.ts`: reorder; its delete is refused while used, unlike BR-TCAT-13) and How-to
  guide categories.
- The one-time move of today's five follows ADR 0009 (migrations at start-up).
- Settings: today Settings → Operations → Tasks (`settingsNav.ts` key `tasks`, `/settings/timetable/tasks`, access
  `only('TOOLS')`, rendered by `TimetableSettingsPage.tsx`). It's replaced by a Task categories entry in the same group, with
  "tasks" among its search keywords (BR-TCAT-19). As built (v1.218.0): `settingsNav.ts` key `task-categories`,
  `/settings/task-categories` (the old `/settings/timetable/tasks` redirects there); the note pointing to the Planner is on
  `TaskCategoriesPage.tsx`, not in the search description. Access stays
  configurable through access roles (today `only('TOOLS')`).
- Task editor redesign (tabs Basics · When · Planning): `kindercore-frontend/docs/UI-CONVENTIONS.md` §5 and
  `operations-planner.md` BR-PLAN-45, 46.

## Change log
| Date | Change |
|---|---|
| 2026-11-30 | First draft from the user's request: task categories kept in Settings. What the category does today was checked in the code. Open questions 1–3. Backlog FB-16. |
| 2026-11-30 | The user answered question 1: "in teacher view, the task should follow its category color" → (a), one source of colour. BR-TCAT-8 and 15 made final (today's task colours dropped; tasks whose colour differs are listed before release); BR-TCAT-17 (which views use the category colour; the Task view keeps teacher colours) and BR-TCAT-18 (a task never looks like a lesson: stripes and icon everywhere, a quiet note on a shared colour; designer to confirm) added; AC-TCAT-14 updated, AC-TCAT-15 to 17 added. |
| 2026-11-30 | The user answered questions 2 (b: delete moves the tasks, in one step) and 3 (a: "New tasks count as working time" on every category, replacing the fixed Break case in the browser and on the server). Task setup now lives only in Planner → Details → Tasks (designer's decision, agreed by the user); Settings → Operations → Tasks is retired and the categories get their own page, Settings → Operations → Task categories. **Status: Agreed, not built.** BR-TCAT-3, 4, 5, 6, 10, 13, 16, 17 reworded; BR-TCAT-19 added (where it lives; search for "tasks" finds it); AC-TCAT-1 to 3, 6, 10, 11, 13, 14, 16 updated; AC-TCAT-18, 19 added. |
| 2026-11-30 | Cross-reference to `item-colours.md` (draft): a category's colour may become set by the system (its questions 2 and 4). No rule changed yet. |
| 2026-11-30 | The user answered `item-colours.md` questions 2 and 4: a category's colour is set by the system, changed only with Change colour, and kept apart from subjects' colours (one colour group). BR-TCAT-4 and 18, UC-TCAT-1 and AC-TCAT-2, 4, 15, 17 updated. Today's five keep their set colours (BR-TCAT-15 unchanged). |
| 2026-11-30 | Wording only, following `operations-planner.md` BR-PLAN-45 (user decision): creating and editing a task are separate pop-ups, Details → Tasks… (edit) and Details → New task… (add). Goal, actors, scope and UC-TCAT-3 say so. No rule changed. |
| 2026-12-01 | As built (v1.218.0, on the test site, not yet in production). **Status: Built (v1.218.0).** BR-TCAT-19 and AC-TCAT-18 reworded to match the build (tester's finding): searching Settings for "tasks" finds the Task categories page with its usual description; the note that tasks are set up in the Planner is on the page itself, not in the search result (designer's spec; house rule: no taglines). Edge case: the old Settings → Tasks address opens Task categories. Found not built: BR-TCAT-18's stripes and icon on the staff app's day grid and Next up (reported; rule unchanged). |
| 2026-12-01 | BR-TCAT-18 on the staff app (stripes and icon on the day grid and Next up) built, not yet committed; status updated. |
| 2026-12-14 | Pointer: access to task categories (BR-TCAT-3 and its actor) is moving from the Tools module to the "Plan the timetable" access function, with the rest of planning (`operations-planner.md` BR-PLAN-47, 48, agreed 2026-12-14). Who keeps the list is otherwise unchanged. |
| 2026-12-20 | Status corrected: in production (v1.218.0; stripes v1.219.0). No rule changed. |
| 2026-12-31 | **As built (the designer's change, on dev, not released):** on the staff app's Timetable desktop grid a break (any school task) no longer takes its colour's stripes; it uses the same flat soft lilac-grey task fill as the phone, with its name in ink and its icon, never the lesson's wash. BR-TCAT-18 and AC-TCAT-17 reworded; the Planner's views keep the stripes. Same wording carried to `item-colours.md` BR-COLOUR-11 and AC-COLOUR-13, and `personal-tasks.md` BR-PTASK-13 and AC-PTASK-5. The clash this left with BR-TCAT-17 and AC-TCAT-15 (the category colour on the staff timetable) was settled the same day: see the next row (the colour shows on the left bar and the icon). |
| 2026-12-31 | **BR-TCAT-17 kept on the staff Timetable** (main session's decision for the user, away overnight; being built). The fill stays the flat soft lilac-grey; the category colour shows on the block's 4 px left bar and on its icon (the colour mixed deeper, for contrast); the name stays in ink. A category colour change (Break to teal) still shows there, through the bar and the icon. BR-TCAT-17, 18 and AC-TCAT-15, 17 reworded; `item-colours.md` BR-COLOUR-11 and AC-COLOUR-13 aligned. "Next up" removed from BR-TCAT-17 and AC-TCAT-15: the Home Next up card was removed earlier at the user's request. |
| 2026-12-31 | Implementation note: `NextUpCard.tsx` is gone (Home's Next up card removed at the user's request, on dev, not released). No rule changed. |
