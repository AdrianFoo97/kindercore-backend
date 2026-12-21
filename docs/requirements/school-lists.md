# School-wide subjects, classes and tasks, assigned to branches — Requirements

- **Status:** Agreed, not built. The user answered open questions 1–9 and the follow-up questions 10–13 on 2026-11-30, and the
  questions on the architect's plan (ADRs 0013–0016) the same day. Question 14 takes the architect's recommendation as its
  default; the user may still change it. Question 15 (where a task's school-wide default days and time windows are changed)
  was answered by the user on 2026-11-30. No open questions remain.
- **Owner (business):** Principal / whoever runs the curriculum across branches (Tools module; the "Plan the timetable" function once `operations-planner.md` BR-PLAN-47 is built)
- **Last updated:** 2026-11-30
- **Related:** `operations-planner.md` (planning rules; BR-PLAN-3, 11, 19, 20, 22, 23, 34 to 40, 43 change or are read
  per branch here); `branches.md` (the branch list, its opening hours and its one Save, BR-BRANCH-11, 13, 15); backlog FB-14.
  `item-colours.md` (agreed): a new subject's colour is set by the system; the move keeps every colour (BR-COLOUR-9), so no
  rule here changes.

## 1. Business context and goal
Today every subject and class belongs to **one branch**. A school with two branches has "Chinese" twice and "N1" twice. Each copy
is set up and changed separately, and "Copy to branch…" duplicates them. When the programme changes (e.g. Chinese goes from 3 to 4
lessons a week), someone must change it at every branch and may miss one. Tasks are already shared by the whole school.

The user, 2026-11-30, on Settings → Timetable → Subjects:
> "remove the branch in subject. the subject stands for all the subjects taught by the whole school. add another function to
> assign subject to branch" — "same for classes" — "same for task".

And on removing a branch:
> "[when removing a branch that has classes or subjects] warn the user, if user choose to delete, delete the class and subject
> for the branch".

**Goal:** one school-wide list each of subjects, classes and tasks. Each is **assigned** to the branches that use it.
- A curriculum change is made once.
- A new branch is set up by ticking what it runs, with no copying.
- A branch that really differs (its hours, a class's lessons a week, its lunch window) still can, without a second copy.
- Removing a branch is a warned, deliberate step, not a dead end.

**How we'll know it works:**
- No subject or class name appears twice in Settings.
- "Copy to branch…" is gone.
- A new branch can be planned after assigning, with nothing re-typed.
- After the move, every timetable staff follow looks as it did before.

## 2. Actors
| Actor | What they do here |
|---|---|
| Planner (Tools module; once `operations-planner.md` BR-PLAN-47 is built, the "Plan the timetable" function) | Keeps the school-wide lists of subjects, classes and tasks. Assigns them to branches and sets a branch's own values. Plans each branch's timetable from what's assigned to it. Sets what each teacher may teach at each branch. Reviews and confirms the move to the new model. |
| Admin | Everything a planner can. Adds and removes branches (Settings → Company → Branches, `branches.md` BR-BRANCH-2). Reads the record of removed branches. |
| HR (for the staff they look after) | Unchanged: working days and hours (BR-PLAN-31). Gives a staff member their branches on the staff record. |
| Staff member | Unchanged: sees published timetables. "By class" names the branch with each class. |

## 3. Scope
**In:**
- one school-wide list each of subjects, classes and tasks, with no branch on the item itself;
- assigning each item to one or more branches;
- a branch's own values: a class's days and hours, its capacity, a subject's lessons a week per class, a task's days and
  time windows;
- planning uses only what's assigned to the branch, with that branch's values;
- teachers' allowed subjects and classes, **per branch**;
- unassigning, and deleting a school-wide item;
- the branch-removal warning and what removal ends, deletes and keeps;
- moving today's data to the new model, through a preview the planner confirms;
- removing "Copy to branch…".

**Delivery order** (user, 2026-11-30, on the architect's plan):
1. The Planner rules BR-PLAN-34 to 44 (`operations-planner.md`) ship first.
2. Tasks assigned to branches, with each branch's own days and time windows (BR-LIST-15), and teachers' choices per branch
   (BR-LIST-16 to 21, 37) ship early. Today's data for these moves **by itself when the new version starts**, with no
   preview and no view-only time (BR-LIST-29, 32).
3. Subjects and classes as school-wide lists, with the merge preview, ship last. Only this step has the view-only time until
   the planner runs the move (BR-LIST-35).

**Out / later:**
- linking children (students) to classes (today a class isn't linked to its children);
- class capacity against enrolment (capacity is recorded per branch, not checked);
- staff-to-child ratios ⚠;
- a **"Merge into…"** action for two items that are the same thing under different names ("Chinese" / "Mandarin"). Suggested
  with question 4, not asked for. Backlog note on FB-14;
- **closing** a branch (hidden, history kept, can be reopened) instead of removing it. Not chosen (question 8);
- telling staff at a removed branch that their timetable has ended (not asked for; see edge cases).

## 4. User stories
- As a planner, I want one "Chinese" for the whole school, so I change its lesson length once.
- As a planner, I want to tick which branches teach a subject, run a class or use a task, so a new branch is set up in minutes.
- As a planner, I want a branch that keeps different hours to set its own class hours and lunch window, so the school-wide list
  still fits it.
- As a planner, I want to say a teacher may teach N1 at one branch but not at another, because that's how we staff them.
- As a planner, I want to see every merge before today's data moves, so nothing is joined wrongly.
- As an admin, I want to be warned what goes when I remove a branch, and choose to go ahead, so I'm not stuck behind "move or
  delete them first", while the school keeps the branch's past timetables.

## 5. Use cases
### UC-LIST-1 Keep the school-wide subject list
Actor: Planner. Settings → Timetable → Subjects.
1. There is no branch picker. Every subject of the school is listed once, with the branches it's assigned to.
2. The planner adds, edits or removes a subject. Its name, colour, lesson length and daily limit are set once for the whole
   school (BR-LIST-13).
3. Lessons a week per class has a school-wide value for each class. A branch may set its own for a class (BR-LIST-14).
4. If a change would break planned blocks, the planner is told how many, at which branches, before saving (BR-PLAN-36).

*Alt:* deleting a subject → UC-LIST-7.

### UC-LIST-2 Assign to branches
Actor: Planner.
1. Planner opens a subject or class (Settings → Timetable) or a task (Planner → Details → Tasks) → Branches.
2. Ticks the branches that use it → saves.
3. Only items assigned to a branch can be planned at that branch (BR-LIST-4). A newly assigned item starts with the school-wide
   values at that branch (BR-LIST-23).

*Alt:* unticking a branch → UC-LIST-6.
*For the designer:* setting up a new branch means ticking many items. Assigning from the branch's side too ("what branch C
runs") would serve the goal "set up in minutes". The rules are the same either way.

### UC-LIST-3 Classes
Actor: Planner. Settings → Timetable → Classes.
1. Every class is listed once, with the branches it's assigned to.
2. The planner sets the class's school-wide days and hours (its default).
3. For each branch it's assigned to, the planner may set the branch's own days and hours (BR-LIST-11) and its capacity
   (BR-LIST-12).
4. Each branch runs its own copy of the class: its own timetable row, lessons and teachers (BR-LIST-10).

*Alt:* the planner clears a branch's own days and hours → that branch follows the default again.

### UC-LIST-4 Tasks
Actor: Planner. Planner → Details → Tasks: the one place tasks are set up (`operations-planner.md` BR-PLAN-45; Settings has no
Tasks page). As today (tasks are already school-wide), plus:
1. Assign the task to branches (UC-LIST-2), in Details → Tasks.
2. Set the task's school-wide days and time windows (its default). For a branch it's assigned to, the planner may set that
   branch's own (BR-LIST-15). Everything else about the task is set once. A new task's days and time windows become its
   default.
3. On the **When** tab, opened while planning a branch, the planner changes that branch's own days and time windows
   (BR-LIST-36). To make the values shown the default for every branch, they use the quiet **"Use for every branch"** action;
   before saving, the warning counts the blocks it would break at every branch that follows the default (BR-PLAN-36).
   **"Use the default"** clears this branch's own values, and the branch follows the default again (BR-LIST-41).

### UC-LIST-5 Remove a branch
Actor: Admin.
1. Admin removes a branch in Settings → Company → Branches → Save.
2. If anything uses the branch, a warning lists it before anything is saved (BR-LIST-7):
   - the subjects, classes and tasks assigned to it;
   - its published timetable (will end and become past), any scheduled one (will be cancelled), its working copy and drafts
     (will be deleted), and its past timetables (kept);
   - the staff and placeholder teachers who work there, marking anyone for whom it's their only branch.
3. Admin confirms → the branch is removed as BR-LIST-8 says, and the removal is recorded (BR-LIST-25).

*Alt:* Cancel → nothing changes.
*Alt:* the same Save also changes another branch's opening hours so that planned blocks break → one confirmation shows both
warnings; Cancel saves neither (`branches.md` BR-BRANCH-11). The removed branch's opening hours go with it (BR-BRANCH-13).

### UC-LIST-6 Unassign an item from a branch
Actor: Planner.
1. Planner unticks a branch on a subject, class or task → saves.
2. If the item is planned in that branch's working copy, scheduled or published timetable, it's refused (BR-LIST-22). The
   message says where and how many times. Nothing changes.
3. Otherwise it's unassigned. The branch's own values for it, and the item in teachers' choices at that branch, go with it
   (BR-LIST-23, 20).

*Alt:* the item is planned only in a draft or a past timetable → unassigning goes ahead. The draft's blocks are flagged when it's
opened and it can't be published until they're fixed (BR-PLAN-37, 38).

### UC-LIST-7 Delete a school-wide subject or class
Actor: Planner.
1. Planner deletes a subject or class.
2. If it's planned anywhere (any branch's working copy, draft, scheduled or published timetable), it's refused (BR-LIST-26). The
   message lists each branch and timetable and how many times. Nothing changes.
3. Otherwise a confirmation → it's deleted for good and removed from every branch. Past timetables keep showing its name
   (and a subject's colour) (BR-LIST-27).

### UC-LIST-8 Move today's data to the new model (once)
Actor: Planner. Tasks and teachers' choices have already moved by themselves, in an earlier release (BR-LIST-29, 32). This
use case is the subject and class merge only.
1. The release with the merge is installed, after a rehearsal of the move on the test site. Until the move is run, the Planner and
   Settings → Timetable can be viewed but not changed. Published timetables, scheduled go-lives and the staff app carry on
   (BR-LIST-35).
2. The planner opens the preview. It lists every proposed merge: each subject and class name used at more than one branch, with
   every difference between them (BR-LIST-28). Where two of the items are at the **same** branch, the group can only be split
   (BR-LIST-39). Where the names differ only in capitals ("n1" / "N1"), the planner picks the spelling (BR-LIST-40).
3. For each merge, the planner either:
   - **confirms** it. Differences that can be kept per branch become that branch's own values (BR-LIST-29). For a difference
     that can't (a subject's colour, lesson length or daily limit), the planner picks the school-wide value. The preview says
     how many planned blocks that pick would break, at which branches (BR-LIST-30); or
   - **splits** it. The items stay separate, and the planner gives each a different name (BR-LIST-31).
4. When every merge is decided, the planner runs the move. Every subject and class is assigned to the branches it was at
   (BR-LIST-29). What each teacher may teach at each branch stays exactly as it was (BR-LIST-32).

*Alt:* no name is used at more than one branch (e.g. a school with one branch) → there's nothing to decide (BR-LIST-33).
*Alt:* the planner leaves the preview part-way → their decisions so far are kept; nothing has moved yet.

## 6. Business rules
| ID | Rule | Source |
|---|---|---|
| BR-LIST-1 | A **subject** is one school-wide item with no branch of its own. Its name is unique in the school (ignoring capitals and spaces at either end). | User 2026-11-30 |
| BR-LIST-2 | A **class** is one school-wide item with no branch of its own: a name (usually a level, e.g. N1, K2). Its name is unique in the school (ignoring capitals and spaces at either end). | User 2026-11-30 (Q1) |
| BR-LIST-3 | A **task** is one school-wide item (as today). | User 2026-11-30; as built |
| BR-LIST-4 | Each subject, class and task is **assigned** to zero or more branches. Only what's assigned to a branch can be planned there, or offered at that branch in the Planner, Auto-plan, Details and the teacher's choices. An item assigned to no branch stays in the list but can't be planned anywhere. A new branch starts with nothing assigned. The server refuses to place an unassigned item on every path. Opening a saved timetable or draft that already holds one isn't refused (BR-LIST-38). | User 2026-11-30; opening: User 2026-11-30 (plan) |
| BR-LIST-5 | "Copy to branch…" is removed. Assigning replaces it. | User 2026-11-30 (follows from BR-LIST-4) |
| BR-LIST-6 | Moving to this model changes **nothing staff see**: every published, scheduled and past timetable shows the same subjects, classes, teachers and times as before. The only exceptions are ones the planner chooses in the preview: a name given to a split item (BR-LIST-31), a colour picked for a merged subject (BR-LIST-30), and a spelling picked for names that differ only in capitals (BR-LIST-40). | User 2026-11-30 (Q4); spelling: architect's recommendation 2026-11-30, default (Q14) |
| BR-LIST-7 | Removing a branch that anything uses shows a warning before anything is saved. It lists: what's assigned to the branch; its published timetable (will end), any scheduled one (will be cancelled), its working copy and drafts (will be deleted), and its past timetables (kept); and the staff and placeholder teachers who work there, marking anyone for whom it's their only branch. The admin may go ahead or cancel. This replaces today's refusal ("move or delete them first"). | User 2026-11-30 (warning; Q8 for its contents) |
| BR-LIST-8 | On going ahead: (1) the branch's subject, class and task **assignments** are removed, with the branch's own values. The school-wide items stay, for other branches and history. (2) Its **published** timetable ends and becomes past. (3) Any **scheduled** timetable is cancelled: it never goes live and isn't kept. (4) Its **working copy and drafts** are deleted. (5) Its **past** timetables are kept (BR-LIST-24). | User 2026-11-30 (Q8 b) |
| BR-LIST-9 | When a branch is removed, it's also removed from every teacher's and placeholder's branches, with their choices there. Someone for whom it was the only branch is left working at **no** branch, so they can't be planned until given one. They're never treated as working at every branch, and never moved to another branch automatically. | BA; follows from BR-PLAN-3 (never silently widen) |
| BR-LIST-10 | Each branch a class is assigned to runs **its own copy** of the class: its own row in that branch's timetable, its own lessons and teachers there, and (once children are linked to classes) its own children. Planning N1 at branch A never uses or blocks N1 at branch B. Because names are unique, a branch with two groups of one level gives them two class names (e.g. "K2A", "K2B"). | User 2026-11-30 (Q1 a) |
| BR-LIST-11 | A class has school-wide **days and hours** (its default). A branch it's assigned to may set its **own days and hours**, which replace the default at that branch only. A branch without its own follows the default, including later changes to it. A branch's own values can be cleared, and the branch then follows the default again. Planning at a branch uses that branch's days and hours (BR-PLAN-6; and the tighter of them and the branch's opening hours, BR-BRANCH-15). | User 2026-11-30 (Q2 b); days and hours set together at a branch: BA |
| BR-LIST-12 | A class's **capacity** is set per branch only: each branch's copy of the class has its own capacity, or none. There's no school-wide capacity. Capacity isn't checked by planning or enrolment (out of scope). | User 2026-11-30 (Q2: "capacity per branch") |
| BR-LIST-13 | A subject's **name, colour, lesson length and daily limit** are school-wide: the same at every branch and changed once. A change that would break planned blocks warns first with the count at every branch (BR-PLAN-36). | User 2026-11-30 (Q3 b) |
| BR-LIST-14 | A subject's **lessons a week** has a school-wide value for each class. A branch may set its own lessons a week for a class there, which applies at that branch only. A branch without its own follows the school-wide value, including later changes. A branch's own value can be cleared to follow the school-wide one again. 0 means the class doesn't have that subject at that branch (BR-PLAN-43). This is the only subject setting a branch can change. *Changed 2026-12-21:* each class's **preferred days** for a subject work the same way: a school-wide value for each class, which a branch may replace for that class (`operations-planner.md` BR-PLAN-78). So these two are the subject settings a branch can change. | User 2026-11-30 (Q3 b); preferred days: user 2026-12-21 (`operations-planner.md` Q33 (b)) |
| BR-LIST-15 | A task's **days and time windows** may differ per branch: the task has school-wide days and time windows (its default), and each branch it's assigned to may set its **own**, which apply at that branch only. A branch without its own follows the default, including later changes to it. A branch's own can be cleared, and the branch then follows the default again (as for a class, BR-LIST-11). Everything else about a task is school-wide: name, colour, icon, category (`task-categories.md`), length, how often ("Any number", or "A set number": times a day and days a week, for each teacher or for the branch, and whether Auto-plan plans it; `operations-planner.md` BR-PLAN-46), how many at once, and counts as working time. "How many at once", and a set number "for the branch", are counted at each branch separately (as built). | User 2026-11-30 (Q5: per branch; Q11: a default each branch may override); counting: as built |
| BR-LIST-16 | A teacher's (and placeholder teacher's) **allowed subjects and allowed classes are set per branch** they work at. At each branch, subjects are "Any" or "Only these", and classes are "Any" or "Only these", chosen from what's assigned to that branch. What they may teach at one branch says nothing about another (e.g. N1 at A, not at B). This replaces BR-PLAN-19's single choice of classes across branches and BR-PLAN-20 (subjects by name at every branch). | User 2026-11-30 (Q6, not the BA's recommendation) |
| BR-LIST-17 | At each branch, a teacher's subjects, and separately their classes, are in one of three states: **"Any"** (any subject, or class, assigned to that branch, including one assigned later); **"Only these"** (at least one ticked when saved, BR-PLAN-19); or **"Nothing allowed yet"**. Nobody picks "Nothing allowed yet". It arises only as BR-LIST-20, 21 and 32 say, and lasts until someone picks "Any" or "Only these". | BA, from BR-PLAN-19 and BR-LIST-16; the third state: User 2026-11-30 (Q12) |
| BR-LIST-18 | A teacher who works at **one branch** sees one set of subject and class choices, with no branch heading, in the same steps as today. A teacher at several branches sees one set per branch on the staff record, each naming its branch. | User 2026-11-30 (Q6: no extra work for staff at one branch) |
| BR-LIST-19 | In the Planner's Details → Teachers, opened while planning a branch, the choices shown and saved are the teacher's choices **at that branch**, and the pop-up names it. Their choices at other branches are changed when planning that branch, or on the staff record. Placeholder teachers' choices work the same way in their pop-up. | User 2026-11-30 (Q6); where each is set: BA |
| BR-LIST-20 | Taking an item out of a teacher's choices, by unassigning it from the branch (BR-LIST-23) or deleting it (BR-LIST-27), **never widens** what they may teach. If it was the only item ticked under "Only these" at that branch, that choice becomes **"Nothing allowed yet"** there, shown as BR-LIST-37 says. It never turns into "Any". | BA (a class is only given to a teacher someone chose; the app-wide "no silent changes" rule); the state's name: User 2026-11-30 (Q12) |
| BR-LIST-21 | When a teacher (or placeholder) is **given a new branch**, their subjects and their classes there start as **"Nothing allowed yet"**. Nothing is copied from their other branches. They can't be given a lesson at that branch until someone sets what they may teach there (BR-LIST-37). The same holds for a branch they're given again after being taken off it: their earlier choices there aren't kept. Branches they already work at when per-branch choices start keep today's choices (BR-LIST-32). | User 2026-11-30 (Q12, not the BA's recommendation); "given again": BA |
| BR-LIST-22 | Unassigning a subject, class or task from a branch is **refused while it's planned** in that branch's working copy, scheduled timetable or published timetable. The refusal names each of these and how many times it's planned there. Drafts and past timetables don't block. The server refuses too. | User 2026-11-30 (Q7 a) |
| BR-LIST-23 | When an item is unassigned from a branch, the branch's own values for it go with it: a class's days, hours and capacity there; the branch's lessons a week for that subject or class; a task's days and time windows there. Assigning it again starts from the school-wide values, with no capacity. | BA (no stale values left behind); task days and windows: User 2026-11-30 (Q11) |
| BR-LIST-24 | A removed branch's **past timetables** keep showing exactly as before, under the branch's name at the time it was removed. Planners and admins can open them, read-only. Staff don't see them (as with any past timetable, BR-PLAN-16). | User 2026-11-30 (Q8: "keep past ones"); who sees them: BA |
| BR-LIST-25 | Removing a branch is **recorded**: the branch's name, who removed it, when (Malaysia time), and what was ended, cancelled and deleted (how many of each). The record can't be edited or deleted. Admins can read it. | User 2026-11-30 (Q8: who and when); contents and readers: BA (audit practice; the branch list is admin-only, BR-BRANCH-2) |
| BR-LIST-26 | A school-wide **subject or class can't be deleted while it's planned anywhere**: in any branch's working copy, draft, scheduled or published timetable. The refusal lists each branch and timetable and how many times. The server refuses too. A past timetable doesn't block deletion. | User 2026-11-30 (Q9 b, as BR-PLAN-34) |
| BR-LIST-27 | A subject or class planned nowhere can be deleted after confirmation. It's deleted for good: removed from every branch, with its branch values, lessons-a-week entries and its place in teachers' choices (BR-LIST-20). Its **name, and a subject's colour, are copied into every past timetable** that uses it, so they keep showing it. Once deleted, it can't come back onto any timetable by any path (undo, redo, load, Auto-plan). A deleted class is no longer only switched off. | User 2026-11-30 (Q9 b); "can't come back" as BR-PLAN-35 |
| BR-LIST-28 | Before today's data moves, a **preview** lists every proposed merge: each subject or class name used at more than one branch (ignoring capitals and spaces at either end), with every difference between the copies. The planner confirms or splits each. The move runs only when every merge is decided. | User 2026-11-30 (Q4 b) |
| BR-LIST-29 | **Tasks** move by themselves when the release with tasks per branch starts: each task is assigned to every branch, with today's days and time windows as its school-wide default, which every branch follows (no branch has its own). This happens once; a later restart doesn't redo it. **Subjects and classes** move when the planner runs the merge: each is assigned to the branches it was at. Where merged copies differ in a value a branch may hold (a class's days and hours, lessons a week), each branch keeps its own value, so its planning doesn't change. Each branch's capacity stays its own. | User 2026-11-30 (Q4 b), with BR-LIST-6, 11, 12, 14, 15; tasks early and by themselves: User 2026-11-30 (delivery order) |
| BR-LIST-30 | Where merged subjects differ in a school-wide-only value (colour, lesson length, daily limit), the planner picks the value for the whole school in the preview. Before confirming, the preview says how many planned blocks the pick would break, at which branches (as BR-PLAN-36). Blocks it breaks are flagged as BR-PLAN-37 to 42 say. To keep both values, the planner splits instead. | User 2026-11-30 (Q3 b, Q4 b) |
| BR-LIST-31 | Splitting keeps the copies as separate school-wide items. Because names are unique (BR-LIST-1, 2), the planner gives each a different name in the preview (suggested: the name and its branch, e.g. "N1 (Branch B)"). The preview can't be confirmed while two items would share a name. The new name shows wherever the item shows from then on, on existing timetables too. | User 2026-11-30 (Q4 b), with BR-LIST-1, 2 |
| BR-LIST-32 | When the release with per-branch choices starts, what each teacher and placeholder may teach at each branch they work at is carried over **by itself**, exactly: "Any" stays "Any", and the subjects and classes they were allowed there stay allowed. Where today they're allowed nothing at a branch, that branch shows "Nothing allowed yet" (BR-LIST-37). This happens once; a later restart doesn't redo it. The later subject and class merge keeps every choice pointing at the merged item, so what anyone may teach doesn't change. BR-LIST-21 applies only to branches given after per-branch choices start. | BA (BR-LIST-6: nothing changes); User 2026-11-30 (Q12); early and by itself: User 2026-11-30 (delivery order) |
| BR-LIST-33 | Where no subject or class name is used at more than one branch (e.g. a school with one branch), the preview has nothing to decide and the move can run straight away. | BA; follows from BR-LIST-28 |
| BR-LIST-34 | A class that's switched off today (deleted before this change) isn't merged. It stays hidden, kept for the past timetables that name it. | BA (history kept) |
| BR-LIST-35 | The view-only time comes **only with the subject and class merge** (the last step of the delivery order, section 3). The earlier releases (tasks per branch, teachers' choices per branch) move their data by themselves at start-up, and planning carries on as usual throughout them. From installing the release with the merge until the move is run, the Planner and Settings → Timetable can be **viewed but not changed**. That means no placing, moving, Auto-plan, Details, task or placeholder change, saving, publishing or scheduling, and no change to the lists. Each says the move must be run first, and the server refuses the same. Published timetables keep running, scheduled ones go live on their date, and the staff app is unchanged. On the staff record, what a teacher may teach is read-only too; every other field works as usual. Removing a branch waits for the move (refused with that reason); adding a branch or changing opening hours works. The move is **rehearsed on the test site** before production. | User 2026-11-30 (Q10); only for the merge: User 2026-11-30 (delivery order); the staff record and branch removal: BA (they change what the move works on) |
| BR-LIST-36 | In the Planner, opened while planning a branch, a change of a value a branch may hold is saved **for that branch only**, as its own value: a class's days and hours and a subject's lessons a week and preferred days for each class (Details; preferred days added 2026-12-21), and a task's days and time windows (Details → Tasks). A change made while planning one branch never changes another branch. School-wide-only values (a subject's lesson length and daily limit; a task's other settings) are marked "applies at every branch", and their pre-save warning counts every branch (BR-PLAN-36). **School-wide defaults are changed in Settings → Timetable** (Subjects, Classes). A task's school-wide days and time windows are changed in Details → Tasks with "Use for every branch" (BR-LIST-41), because tasks have no Settings page (BR-PLAN-45). | User 2026-11-30 (Q13); the task pop-up: BA, the same principle; task defaults: User 2026-11-30 (Q15) |
| BR-LIST-37 | **"Nothing allowed yet" is shown, never silent.** For a teacher (or placeholder) with nothing allowed yet at a branch, for subjects, classes or both: (1) in the Planner for that branch, the teacher carries the quiet setup warning (as BR-PLAN-40), "Nothing allowed at this branch yet: set what they may teach". For anyone with Planner access it leads to Details → Teachers on that teacher. (2) Placing them on a lesson there is refused with that reason, by any path. Auto-plan leaves them out and its report says why. (3) Details → Teachers and the staff record show the state in words for that branch, with "Any" or "Only these" to pick. It may be left as it is; it doesn't stop the rest of the record being saved. (4) Tasks aren't affected: they can still be given tasks at that branch (what a teacher may teach covers lessons only, BR-PLAN-3). | User 2026-11-30 (Q12: a clear state, not silently unplannable); the warning as BR-PLAN-40; tasks: as built |
| BR-LIST-38 | **Opening a saved timetable or draft that holds an item no longer assigned to the branch** (unassigned after it was saved) isn't refused: it **opens**, and each block with that item is flagged with the reason "not assigned to this branch" (BR-PLAN-37). Until it's fixed (the block removed, or the item assigned to the branch again), each of these is refused with that reason: moving the block (drag), bringing it back by undo or redo, applying a week that holds it, Auto-plan keeping or placing it, and publishing or scheduling the timetable (BR-PLAN-38). The server refuses the same. A **deleted** item is different: its blocks are left out when the timetable is opened, and named (BR-LIST-27). | User 2026-11-30 (plan, ADR 0013); "deleted is left out": as for a deleted task (ADR 0011) |
| BR-LIST-39 | Where two or more subjects (or classes) whose names match (ignoring capitals and spaces at either end) are at the **same branch** today, the preview offers **only a split** for that group, and each item gets its own name (BR-LIST-31). Merging isn't offered, because it would put two classes' lessons into one timetable row (BR-LIST-10). | User 2026-11-30 (plan, ADR 0015) |
| BR-LIST-40 | Where the items in a merge have names that differ **only in capitals** (e.g. "n1" and "N1"), the planner picks, in the preview, the spelling the merged item keeps. It shows wherever the item shows from then on, on existing timetables too. It's an allowed change staff may see (BR-LIST-6). | Architect's recommendation 2026-11-30, the default until the user says otherwise (Q14) |
| BR-LIST-41 | **A task's school-wide default days and time windows are changed in Planner → Details → Tasks.** The When tab, opened while planning a branch, changes that branch's own values (BR-LIST-36). A quiet **"Use for every branch"** action saves the values shown as the school-wide default instead; before saving, the warning counts the blocks it would break at **every branch that follows the default** (BR-PLAN-36). Branches with their own values aren't affected. **"Use the default"** clears this branch's own values; the branch then follows the default (BR-LIST-15). A new task's days and time windows become its default. | User 2026-11-30 (Q15 a) |

## 7. Acceptance criteria
| ID | Given / When / Then | Rules |
|---|---|---|
| AC-LIST-1 | Given Settings → Timetable → Subjects, then there's no branch picker and no "Copy to branch…", and each subject shows once with its branches. | 1, 5 |
| AC-LIST-2 | Given a subject named "Chinese" exists, when anyone adds " chinese ", then it's refused as a duplicate. The same for a class named "N1". | 1, 2 |
| AC-LIST-3 | Given "Art" is assigned to branch A only, when the planner works on branch B, then Art isn't offered, and any attempt to place it (drag, undo, Auto-plan, or sent straight to the server) is refused with the reason. Opening a saved timetable of B that already holds Art isn't refused: it opens with those blocks flagged (AC-LIST-34). | 4, 38, BR-PLAN-1 |
| AC-LIST-4 | Given a task assigned to branch A only, when the planner works on branch B, then the task isn't offered there. | 3, 4 |
| AC-LIST-5 | Given today's data with "Chinese" at branches A and B with the same settings, when the planner confirms that merge and runs the move, then there's one "Chinese" assigned to A and B, and every published, scheduled and past timetable shows exactly what it showed before. | 1, 6, 28, 29 |
| AC-LIST-6 | Given branch C has 3 subjects, 2 classes, a published timetable, a scheduled one, 2 drafts, 1 past timetable and 4 staff, when the admin removes it and saves, then a warning lists all of these, saying what will end, be cancelled, be deleted and be kept. On Cancel nothing changes. On confirm: the branch and its assignments go, and the subjects and classes remain in the school-wide lists. The published timetable is now past, the scheduled one and the drafts are gone, and the past timetable is kept. | 7, 8 |
| AC-LIST-7 | Given branch C is removed, then no teacher or placeholder still lists it among their branches. A teacher whose only branch was C works at no branch: they can't be placed at any branch, and were marked in the warning. | 7, 9 |
| AC-LIST-8 | Given N1 is assigned to branches A and B, when the planner places a lesson in N1 at A on Monday at 9 AM, then N1 at B is still free at that time and B's timetable is unchanged. | 10 |
| AC-LIST-9 | Given a class "K2" exists, when the planner adds another "K2", then it's refused. Adding "K2A" and "K2B", both assigned to branch A, is allowed, and they're two rows in A's timetable. | 2, 10 |
| AC-LIST-10 | Given N1's default is Monday to Friday, 8 AM to 12 PM, and branch B has its own 8 AM to 1 PM, then a 12:30 PM lesson in N1 is refused at A and allowed at B. When the default changes to 8 AM to 12:30 PM, A follows it and B keeps its own. When B's own is cleared, B follows the default. | 11 |
| AC-LIST-11 | Given N1 with capacity 20 at A and 25 at B, then each branch shows its own, and there's no school-wide capacity to set. | 12 |
| AC-LIST-12 | Given Chinese is assigned to A and B, when the planner changes its lesson length from 30 to 45 minutes, then it changes at both. Before saving, the planner is told how many planned blocks would break, at each branch. | 13, BR-PLAN-36 |
| AC-LIST-13 | Given Chinese has 3 lessons a week for N1 school-wide and branch B sets its own 4, then N1 can get 4 at B, and a 4th at A is refused. When B sets 0, no Chinese lesson can be placed in N1 at B, by any path. | 14, BR-PLAN-9, 43 |
| AC-LIST-14 | Given a lunch task with the window 11 AM to 2 PM at branch A and 12 PM to 3 PM at B, then lunch at 2:30 PM is refused at A and allowed at B. When the planner changes "how many at once" from 2 to 3, it changes at both branches. | 15 |
| AC-LIST-15 | Given a teacher at A and B, allowed only N1 at A and any class at B, then placing them in N2 at A is refused ("can't teach this class") and in N2 at B is allowed. When a new class is assigned to B, they may teach it at B with no change to their choices. | 16, 17 |
| AC-LIST-16 | Given a teacher who works at one branch, when the staff record or Details → Teachers opens, then one set of subject and class choices shows, with no branch heading, as today. | 18 |
| AC-LIST-17 | Given a teacher at A and B, when the planner, planning A, changes their subjects in Details → Teachers and saves, then the pop-up names A, and their choices at B are unchanged. The staff record shows both branches' choices, each named. | 18, 19 |
| AC-LIST-18 | Given a teacher at A allowed "Only these: Art", when Art is unassigned from A (planned nowhere there), then their subjects at A show "Nothing allowed yet". A lesson for them there is refused with that reason, and they carry the warning in A's Planner. They're never shown as "Any". | 20, 37 |
| AC-LIST-19 | Given Art is planned 2 times in A's working copy and once in A's published timetable, when the planner unassigns Art from A, then it's refused, naming both and the counts, and nothing changes. The same request sent straight to the server is refused. Given Art is planned only in a draft of A, then unassigning goes ahead, and when that draft is opened its Art blocks are flagged and it can't be published until they're fixed. | 22, BR-PLAN-37, 38 |
| AC-LIST-20 | Given N1 at B has its own hours and capacity and isn't planned there, when N1 is unassigned from B and later assigned again, then B starts with the default days and hours and no capacity. | 23 |
| AC-LIST-21 | Given branch C was removed by an admin, then a planner or admin can still open C's past timetables, read-only, under C's name, and they show as before. An admin can see who removed C, when, and what was ended, cancelled and deleted. That record can't be edited. A staff member doesn't see C's past timetables. | 24, 25 |
| AC-LIST-22 | Given a subject planned once in branch B's draft, when the planner deletes it, then it's refused, naming B and the draft. Given a subject planned only in a past timetable, when the planner deletes it and confirms, then it's gone from every branch and from teachers' choices, the past timetable still shows its name and colour, and undo or loading can't bring it back. | 26, 27 |
| AC-LIST-23 | Given class N3 is planned nowhere, when the planner deletes it and confirms, then it's gone from every branch, from every subject's lessons a week, and from teachers' choices, and past timetables still show "N3". | 27, 20 |
| AC-LIST-24 | Given "Chinese" is 30 minutes at A and 45 minutes at B, when the planner opens the preview, then it lists the merge and the difference. Picking 30 minutes shows how many of B's planned blocks would break. The move can't run while any merge is undecided. | 28, 30 |
| AC-LIST-25 | Given "N1" at A and B means different groups, when the planner splits it in the preview and names B's "N1 (Branch B)", then after the move there are two classes, and B's timetables show "N1 (Branch B)". Leaving both named "N1" can't be confirmed. | 31 |
| AC-LIST-26 | Given N1 runs 8 AM to 12 PM at A and 8 AM to 1 PM at B, with Chinese 3 a week at A and 4 at B, when the planner confirms the merge and the move runs, then each branch plans N1 exactly as before, and every teacher may teach exactly what they could before at each branch. (Tasks and teachers' choices moved earlier: AC-LIST-37.) | 29, 32 |
| AC-LIST-27 | Given a school with one branch, when the move is opened, then the preview has nothing to decide and the move can run straight away. | 33 |
| AC-LIST-28 | Given a new branch is added, then nothing is assigned to it, and the Planner offers no subject, class or task there until some are assigned. | 4 |
| AC-LIST-29 | Given the release with the subject and class merge is installed and the move not yet run, then a planner can open the Planner and Settings → Timetable and see every timetable and list. They can't place, move, Auto-plan, save, publish, schedule, or change a list or a task: each says the move must be run first, and the same requests sent to the server are refused. A timetable scheduled for that day goes live, and staff see their timetables as before. On the staff record, what a teacher may teach is read-only, and their other fields save as usual. Removing a branch is refused with the reason; adding one works. Given instead the earlier release with tasks and teachers' choices per branch has just started, then nothing is view-only: the planner can place, save and publish as usual (AC-LIST-37). | 35 |
| AC-LIST-30 | Given lunch's default window is 11 AM to 2 PM, and branch B has its own 12 PM to 3 PM, when the default changes to 11:30 AM to 2 PM, then A follows it and B keeps its own. When lunch is assigned to a new branch C, C starts on the default. When B's own is cleared, B follows the default. | 15, 23 |
| AC-LIST-31 | Given a teacher with "Any" at A, when they're given branch B on the staff record and it's saved, then at B their subjects and classes show "Nothing allowed yet", with nothing copied from A. In B's Planner they carry the warning "Nothing allowed at this branch yet: set what they may teach", leading to Details → Teachers. Placing them on a lesson at B (by hand, by Auto-plan, or sent straight to the server) is refused with that reason, and Auto-plan's report says why. They can still be given a task at B. When the planner picks "Any" for both at B and saves, the warning goes and they can be placed. | 17, 21, 37 |
| AC-LIST-32 | Given a teacher allowed "Only these: N1" at B, when they're taken off B and later given B again, then B shows "Nothing allowed yet"; N1 isn't restored. | 21 |
| AC-LIST-33 | Given N1's default hours are 8 AM to 12 PM and branch B follows them, when the planner, planning B, changes N1's hours to 8 AM to 1 PM in Details, then B has its own 8 AM to 1 PM, and A and the default are unchanged. The same holds for Chinese's lessons a week for N1 in Details, and for lunch's window in Details → Tasks. When the planner changes Chinese's lesson length in Details, the pop-up says it applies at every branch, and the warning counts blocks at every branch. | 36, 13, 15 |
| AC-LIST-34 | Given a draft of branch A saved with 2 Art lessons, and Art then unassigned from A, when the planner opens the draft, then it opens and both Art blocks are flagged "not assigned to this branch". Moving either block, bringing one back by undo, applying a week that holds one, Auto-plan, and publishing or scheduling the draft are each refused with that reason, here and when sent straight to the server. When both blocks are removed (or Art is assigned to A again), the flags go and the draft can be published. Given instead a draft holding a subject that has since been deleted, then the draft opens without those blocks, and the planner is told which were left out. | 38, 4, 27, BR-PLAN-37, 38 |
| AC-LIST-35 | Given today's data has two classes named "K2" at branch A and one "K2" at branch B, when the planner opens the preview, then the "K2" group offers only a split, and the move can't run until all three have different names. | 39, 31 |
| AC-LIST-36 | Given "n1" at branch A and "N1" at branch B, when the planner opens the preview, then the merge asks which spelling to keep. When they pick "N1" and the move runs, every timetable of A and B shows "N1", and the move's before-and-after check accepts that change and no other. | 40, 6 |
| AC-LIST-37 | Given today's data, when the release with tasks and teachers' choices per branch starts, then every task is assigned to every branch, with its current days and windows as its default and no branch's own; and every teacher and placeholder may teach exactly what they could before at each branch: "Any" stays "Any", and a branch where they were allowed nothing shows "Nothing allowed yet". There's no preview and nothing is view-only. When the app restarts later, after a planner has unassigned a task from a branch, the task stays unassigned there. | 29, 32, 35 |
| AC-LIST-38 | Given lunch's default window 11 AM to 2 PM, followed by branches A and C, and B with its own 12 PM to 3 PM, when the planner, planning A, changes the window to 11:30 AM to 2 PM and saves, then only A has its own 11:30 AM to 2 PM. When they instead press "Use for every branch" and save, then the default becomes 11:30 AM to 2 PM, A and C follow it, B keeps 12 PM to 3 PM, and the pre-save warning counted blocks at A and C only. When the planner, planning B, presses "Use the default", then B follows the default. | 41, 36, 15 |

## 8. Data, privacy and audit
- No personal data about children is added. Teachers' branches and what they may teach at each are staff planning data, as today.
- The branch-removal record holds who removed the branch (a staff member's identity). Admins only. It can't be edited or deleted.
- Moving the data touches every saved timetable snapshot (past ones included). It must be reversible from a backup taken just
  before.
- A removed branch's past timetables keep the names of the teachers on them. They're read only by planners and admins, as past
  timetables are today.

## 9. Notifications and reports
None new.
- The staff "By class" list names the branch beside each class ("N1 · Branch A"), because one class name now runs at several branches.
- Removing a branch doesn't notify its staff (not asked for; see edge cases).

## 10. Non-functional needs
- Server-side checks, as for every planner rule (ADR 0010): an unassigned item, a teacher not allowed at that branch, an unassign
  or delete while planned are refused on every write path, not just hidden in the browser.
- **Only the subject and class merge needs a person** (BR-LIST-28). Moving tasks to every branch and teachers' choices to per
  branch runs by itself at start-up, once (BR-LIST-29, 32; ADR 0009, 0015). The merge runs after the planner's decisions. It's tested on real-shaped data: two branches with the same names and different settings, one split,
  and teachers at two branches. It's **rehearsed on the test site** before production (BR-LIST-35).
- Branch removal and the move each happen fully or not at all, never half-done.

## 11. Edge cases
- **Same name, different settings** (e.g. "Chinese" 30 min at A and 45 min at B; N1 with 3 lessons a week at A and 4 at B):
  lessons a week, class days and hours become branch values; lesson length, daily limit and colour need a pick or a split
  (BR-LIST-29, 30).
- **Same name, different meaning:** "N1" at one branch might be a different group from "N1" at another. The planner splits it
  (BR-LIST-31).
- **Same name twice at one branch** (e.g. two "K2" classes at A): only a split is offered (BR-LIST-39). A branch with two groups
  of one level names them apart, e.g. "K2A" and "K2B" (BR-LIST-10).
- **Names that differ only in capitals** ("n1" / "N1"): treated as one name; the planner picks the spelling (BR-LIST-40).
- **A draft opened after an item was unassigned** opens with that item's blocks flagged; a deleted item's blocks are left out
  and named (BR-LIST-38).
- **Different names, same thing** ("Chinese" / "Mandarin"): not merged. A later "Merge into…" action (out of scope).
- **A switched-off (deleted) class** at one branch, with an active one of the same name at another: the switched-off one isn't
  merged (BR-LIST-34).
- **A teacher today allowed nothing at one of their branches.** Possible today: a subject added at branch B after the teacher's
  subjects were picked isn't allowed for them at B. The move keeps that, shown as "Nothing allowed yet" (BR-LIST-32, 37).
- **A teacher given a new branch** (e.g. mid-year cover) can't take lessons there until someone sets what they may teach
  (BR-LIST-21). The warning in that branch's Planner makes this visible. They can still be given tasks there, such as duty.
- **HR gives the branch and the planner sets the choices.** These are usually different people. The warning in the Planner
  (BR-LIST-37) is the hand-off; nobody is notified.
- **A teacher at two branches teaching the same at both** sets their choices twice. For the designer: a one-off "copy from
  branch A" on the staff record. It's a copy, not a lasting link.
- **The staff "By class" view** lists classes from published timetables. The same class at two branches shows twice, each with its branch.
- **The January move-up:** classes are usually named by level (e.g. N1 / N2 / K1 / K2, or 4+ / 5+ / 6+), and the children move up
  while the class names stay. School-wide class names suit this.
- **A branch with a different programme** (e.g. one branch adds Mandarin, or runs half-day only): handled by assignment, the
  branch's own class days and hours, and its own lessons a week.
- **Changing a school-wide default** (class days and hours, lessons a week) changes every branch that follows it. The pre-save
  warning counts planned blocks that break at each (BR-PLAN-36). Branches with their own values aren't affected.
- **Tasks:** a task's set number "for the branch" is already counted per branch. Assignment doesn't change that.
- **Removing a branch whose staff are mid-week:** their published timetable ends at once and they're not notified. A branch is
  normally removed after it has closed. If a branch is still running, end its timetable on purpose first.
- **A removed branch added again under the same name** is a new branch (BR-BRANCH-13): nothing assigned, no timetables. Its old
  past timetables stay with the removed branch.
- **Unassigning an item that's only in a draft** leaves the draft with flagged blocks (BR-PLAN-37). Deleting it is still refused
  while that draft exists (BR-LIST-26). The two rules differ on purpose, as the user chose.

## 12. Open questions
| # | Question | Options | Recommendation | Answer (date) |
|---|---|---|---|---|
| 1 | What is a "class" school-wide? | (a) A name or level; each branch runs its own copy. (b) Keep classes per branch. (c) A "level" list with per-branch classes. | (a) | **(a)**: school-wide name; each branch it's assigned to runs its own copy (own timetable row, children, teachers). User, 2026-11-30 → BR-LIST-2, 10 |
| 2 | Class days, hours and capacity: school-wide or per branch? | (a) All school-wide. (b) School-wide default, each branch may set its own. (c) Per branch only. | (b), capacity per branch | **(b)**: school-wide default, a branch can set its own; capacity per branch. User, 2026-11-30 → BR-LIST-11, 12 |
| 3 | Subject settings: school-wide or per branch? | (a) All school-wide. (b) School-wide, lessons a week per class overridable per branch. (c) All per branch. | (b) | **(b)**. User, 2026-11-30 → BR-LIST-13, 14 |
| 4 | Moving today's data: what if same-named items differ? | (a) Merge automatically. (b) A preview of every merge and difference; the planner confirms or splits each. (c) Don't merge; rename duplicates. | (b) | **(b)**. User, 2026-11-30 → BR-LIST-28 to 34 |
| 5 | Tasks: what's per branch? | (a) Only the assignment. (b) Time windows and days per branch. (c) Everything per branch. | (a) | **(b)**: time windows and days per branch; the rest school-wide. User, 2026-11-30 → BR-LIST-15 |
| 6 | Teachers' allowed subjects and classes? | (a) School-wide, allowed at every branch they work at. (b) Per branch. | (a) | **(b)**: per branch, e.g. may teach N1 at A but not at B. User, 2026-11-30 → BR-LIST-16 to 21 |
| 7 | Unassigning an item from a branch where it's planned? | (a) Refused while planned in that branch's working copy, scheduled or published timetable. (b) Allowed; blocks break. | (a) | **(a)**. User, 2026-11-30 → BR-LIST-22 |
| 8 | Removing a branch: what's deleted? | (a) Refuse while published or scheduled. (b) Warn; on confirm end the published, cancel the scheduled, delete working copy and drafts, keep past. (c) Delete everything. (d) Close instead. | (b), recorded | **(b)**, recording who removed it and when. User, 2026-11-30 → BR-LIST-7, 8, 24, 25 |
| 9 | Deleting a school-wide subject or class? | (a) Refused while assigned. (b) Refused while planned anywhere; otherwise removed from every branch. (c) Archive. | (b), past timetables keep name and colour | **(b)**, past timetables keep its name and colour. User, 2026-11-30 → BR-LIST-26, 27 |
| 10 | **Between installing the new version and running the move**, what can planners do? The move now needs the planner's decisions (Q4), so it can't run by itself. | (a) Planning is read-only until the move is run. Published timetables, scheduled go-lives and the staff app carry on. (b) The old model keeps working until the move is run (two ways of working side by side: costly, and changes made meanwhile must be merged too). (c) Do the review on the test site first, then repeat the same decisions on production when releasing. | **(a)**. It takes minutes for a few branches, and staff see nothing. Pair it with (c) as a rehearsal. | **(a)**, with the rehearsal in (c): the Planner can be viewed, not changed; published timetables, scheduled go-lives and the staff app carry on; rehearse on the test site first. User, 2026-11-30 → BR-LIST-35 |
| 11 | **A task's days and time windows at a branch it's newly assigned to** (Q5 made them per branch, with no school-wide value). | (a) Start as "any day, any time", as a new task does today, for the planner to set. (b) Start as a copy of another branch's, picked when assigning. (c) A school-wide default that each branch may override, the same pattern as class days and hours (Q2). | **(c)**: one pattern to learn across classes and tasks, and a new branch gets a sensible lunch window instead of "any time", which would let Auto-plan put lunch at 8 AM. With (c), the move makes today's values the default, and every branch follows it. | **(c)**: a school-wide default each branch may override, as for classes. User, 2026-11-30 → BR-LIST-15, 23, 29 |
| 12 | **What may a teacher teach at a branch they're newly given?** (Q6 made it per branch.) | (a) "Any" there. (b) A copy of their choices at the branch they already work at (limited to what's assigned there). (c) Nothing until someone sets it; they can't be given lessons there yet. | **(b)**: it's what happens today (subjects carry over to a new branch). It never allows more than the person was already trusted with. | **(c)**, not the BA's recommendation: nothing allowed at the new branch until someone sets it; nothing is copied. User, 2026-11-30 → BR-LIST-17, 21, 37 |
| 13 | **In the Planner's Details pop-ups (opened while planning one branch), does a change of class hours or lessons a week change that branch only, or the school-wide default?** | (a) That branch only, as its own value. School-wide values are changed in Settings → Timetable. (b) Whatever the branch uses now: the default if it follows it (changing every branch that follows it, with the warning), else its own. (c) The pop-up asks each time: "this branch only" or "every branch". | **(a)**: while planning one branch, a change never moves another branch's timetable. (b) is easy to get wrong. (c) adds a question to every save. | **(a)**. User, 2026-11-30 → BR-LIST-36 |
| 14 | **Names that differ only in capitals** ("n1" / "N1") at different branches: which spelling does the merged item keep? (Raised by the architect's plan.) | (a) The planner picks it in the preview. (b) The first branch's spelling, automatically. | **(a)** (architect's recommendation): the planner sees and decides every change staff will see. | **Default (a)**, the architect's recommendation, 2026-11-30; the user may still change it → BR-LIST-6, 40 |
| 15 | **Where is a task's school-wide default (days and time windows) changed?** Q13 put school-wide defaults in Settings → Timetable, but tasks no longer have a Settings page: they're set up only in Planner → Details → Tasks, which is opened while planning one branch and saves days and windows for that branch only (BR-LIST-36). (Raised 2026-11-30 by the decision to retire Settings → Operations → Tasks.) | (a) Details → Tasks' When tab edits this branch's own (as BR-LIST-36), and has a quiet "Use for every branch" action that makes the values shown the default; the pre-save warning counts every branch that follows the default (BR-PLAN-36). "Use the default" clears this branch's own. A new task's days and windows become its default. (b) The When tab shows the default and this branch's own side by side, each editable. (c) No school-wide default for a task's days and windows: each branch has only its own (changes Q11's answer). | **(a)**: a change while planning one branch still never moves another branch unless the planner says so (Q13), with one deliberate action instead of a question on every save. | **(a)**, as recommended. User, 2026-11-30 → BR-LIST-36, 41, UC-LIST-4, AC-LIST-38 |

## 13. Implementation notes (for developers)
- Today: `Subject.branchId` and `Classroom.branchId` (schema); `PlannerTask` has no branch, and its `daysOfWeek` / `timeWindows`
  are single values (BR-LIST-15 makes them per branch). `Classroom.capacity`, `startMinute`, `endMinute`, `daysOfWeek` and
  `Subject.classLessons` (class id → lessons a week) get per-branch values (BR-LIST-11, 12, 14).
- **"Any" is stored today as an empty list** (`Teacher` / `PlaceholderTeacher` `allowedSubjectIds` / `allowedClassroomIds`;
  `rules.logic.ts` treats empty as no limit). With per-branch choices and BR-LIST-17, 20 and 21, "Any", "Only these" and "Nothing allowed yet" must be told
  apart, so removing an item never turns into "Any".
- **A teacher with no branches:** `rules.logic.ts` treats an empty `branchIds` as working nowhere (right for BR-LIST-9). But
  `ensureBranchIds` (`services/branches.service.ts`, also run after every save of the branch list) gives anyone with `branchIds`
  null the first branch. BR-LIST-9 must leave an empty list, never null.
- `teacherPlanning.ts` (`subjectChoices`, `toggleChoice`, `allowedToSave`: subjects by name, carried over to a new branch) goes
  with BR-LIST-16. Today's carry-over is the basis of BR-LIST-21.
- Teachers' choices are edited in three places: `pages/settings/EditTeacherPage.tsx` (staff record),
  `pages/planner/PlanningDetailsModal.tsx` (Details → Teachers), and `pages/planner/PlaceholderModal.tsx` (placeholders).
- `services/branches.service.ts` (`copyBranch`, `branchContents`) and `branches.logic.ts` (`planBranchCopy`) go away with BR-LIST-5.
- Branch removal refusal: `controllers/settings.controller.ts` (`branchesInUse`). It's replaced by BR-LIST-7 and 8, inside the
  one Save of `company_branches` (`branches.md` BR-BRANCH-11).
- Delete today: `deleteClassroom` switches a class off; `deleteSubject` deletes the subject. BR-LIST-27 follows BR-PLAN-34's
  "copy name and colour into past timetables".
- Timetable snapshots hold ids; names and colours are read live. That's why a split's new name (BR-LIST-31) shows on existing
  timetables, and why deletion copies names in (BR-LIST-27).
- Settings page: `pages/settings/TimetableSettingsPage.tsx` (`BranchPicker`, `CopyBranchDialog`).
- Planner rules: `services/planner/rules.logic.ts` and its browser mirror `pages/planner/plannerRules.ts` (ADR 0010).
  `maxAtOnce` and branch-level `timesPerWeek` are already counted per branch.
- Ids that the move must re-point: `ScheduleBlock.subjectId` / `classroomId`; the blocks inside every `SavedTimetable` snapshot,
  past ones included; `Teacher` and `PlaceholderTeacher` `allowedSubjectIds` / `allowedClassroomIds`; and the class ids used as
  keys in `Subject.classLessons`.
- ADR 0009 (migrations at start-up) covers the schema and the one-time moves of tasks and teachers' choices. The merge itself
  waits for the planner's preview decisions (BR-LIST-28, 35).
- The architect's plan: ADR 0013 (assignment rows and branch values; "is it assigned here" is a planner rule; opening a
  timetable flags an unassigned item and leaves out a deleted one), 0014 (per-branch choices; "Nothing allowed yet" derived,
  never "Any"), 0015 (tasks and choices move by themselves; the merge by preview, in one checked transaction, with a dry run),
  0016 (branch removal).

## Change log
| Date | Change |
|---|---|
| 2026-11-30 | First draft from the user's request: school-wide subjects, classes and tasks, assigned to branches, and the branch-removal warning. Open questions 1–9. |
| 2026-11-30 | Linked to the new `branches.md`: one Save of the branch list shows the removal warning and the opening-hours warning together (UC-LIST-5). |
| 2026-11-30 | The user answered questions 1–9. **Status: Agreed, not built.** Q1 (a), Q2 (b), Q3 (b), Q4 (b), Q7 (a), Q8 (b), Q9 (b) as recommended. Q5 (b) and Q6 (b) differ from the recommendation: task days and time windows, and teachers' allowed subjects and classes, are per branch. BR-LIST-2, 4, 6 to 9 reworded; BR-LIST-10 to 36 added; UC-LIST-1 to 5 rewritten, UC-LIST-6 to 8 added; AC-LIST-2, 3, 5 to 7 updated, AC-LIST-8 to 28 added. Follow-up questions 10–13 have working assumptions (the default in BR-LIST-15; BR-LIST-21, 35, 36). |
| 2026-11-30 | The user answered follow-up questions 10–13: 10 (a), 11 (c) and 13 (a) as recommended; 12 (c), not the recommendation: a teacher given a new branch has nothing allowed there until someone sets it. No open questions remain. BR-LIST-15, 17, 20, 21, 23, 29, 32, 35 and 36 made final; BR-LIST-37 added (the "Nothing allowed yet" state is shown, never silent); UC-LIST-4 and 8 updated; AC-LIST-18 and 26 updated; AC-LIST-29 to 33 added. |
| 2026-11-30 | BR-LIST-15: "kind" reworded as "category", which is now to be kept in Settings (`task-categories.md`, draft). No change in meaning. |
| 2026-11-30 | The user's answers on the architect's plan (ADRs 0013–0016). Opening a timetable or draft that holds an unassigned item opens it with the blocks flagged (BR-LIST-38); AC-LIST-3 reworded, as it said opening was refused, against AC-LIST-19 and UC-LIST-6. The same name twice at one branch can only be split (BR-LIST-39). Names differing only in capitals: the planner picks the spelling (BR-LIST-40; question 14, defaulted to the architect's recommendation). Delivery order added to scope: BR-PLAN-34 to 44 first; tasks and teachers' choices per branch early, moved by themselves at start-up; the view-only time only for the subject and class merge. BR-LIST-4, 6, 21, 29, 32, 35, UC-LIST-8, AC-LIST-3, 26 and 29 updated; AC-LIST-34 to 37 added. |
| 2026-11-30 | Tasks are now set up only in Planner → Details → Tasks (`operations-planner.md` BR-PLAN-45; Settings → Operations → Tasks retired). UC-LIST-2 and 4 say where a task's branches and values are set; BR-LIST-15 and an edge case reworded for the task editor's "Any number / A set number" (BR-PLAN-46, no change in meaning); BR-LIST-36 and AC-LIST-33 say Details → Tasks. New open question 15: where a task's school-wide default days and time windows are changed, with a working assumption. |
| 2026-11-30 | The user answered question 15 (a), as recommended: a task's default days and time windows are changed in Details → Tasks with "Use for every branch"; "Use the default" clears a branch's own. BR-LIST-41 and AC-LIST-38 added; BR-LIST-36 and UC-LIST-4 updated. No open questions remain. |
| 2026-11-30 | Cross-reference to `item-colours.md` (agreed): a new subject's colour set by the system. No rule here changes; the move keeps colours (BR-LIST-6, 30, 31). |
| 2026-12-14 | Pointer: planning the timetable is moving from the Tools module to a "Plan the timetable" access function (`operations-planner.md` BR-PLAN-47 to 59, agreed 2026-12-14). The Planner actor now says so. No rule here changed. |
| 2026-12-21 | A subject's preferred days for each class (`operations-planner.md` BR-PLAN-78 to 89, agreed, not built) become a value a branch may set, like lessons a week: BR-LIST-14 and 36 changed (the user, `operations-planner.md` Q33 (b), "Q33, yes"). |
