# Glossary

> Maintained by the **`business-analyst` agent**. One meaning per word, used the same way in screens, requirements and code
> comments. Add a term the first time a requirement uses it.

| Term | Meaning |
|---|---|
| **Tadika** | A private kindergarten / preschool (about ages 4–6), registered with the Ministry of Education. |
| **Taska** | A childcare centre / nursery (under about 4), registered with the Department of Social Welfare (JKM). |
| **Day care** | After-school care that extends a child's day beyond the teaching programme (a fee add-on). |
| **KSPK** | *Kurikulum Standard Prasekolah Kebangsaan* — the national preschool curriculum. |
| **Programme / package** | What a child is enrolled in (e.g. half day, full day) for an age and a school year, with its monthly fee. |
| **Intake** | Children starting in a school year — mostly January; mid-year joiners are the exception. |
| **EPF / SOCSO / EIS / PCB** | Statutory deductions and contributions on pay: provident fund (KWSP), social security (PERKESO), employment insurance, monthly tax (LHDN). |
| **PDPA** | Personal Data Protection Act 2010 — rules for collecting, using and keeping personal data (children's data especially). |
| **Access role** | A bundle of modules and functions given to a person (several allowed) or to a position. Decides what someone may do — never their job title. |
| **Module** | A big area of the app, one per menu (Marketing, Students, HR, Finance, Operation, Analysis, Tools). |
| **Function** | A finer permission inside a module (e.g. "Publish profit sharing"). |
| **Reporting line / team** | Who reports to whom (set by HR). Someone's *team* is everyone below them, directly or further down. |
| **Branch** | One school location, with a name, an address and (optionally) opening hours. Timetables belong to a branch; staff may work at several. Today classes and subjects belong to one branch; once `school-lists.md` is built they're school-wide and **assigned** to branches. |
| **Class** | A group of children (e.g. N1, K2), usually named by level. Today it belongs to one branch, with its own days and hours. Once `school-lists.md` is built: one school-wide name, and **each branch it's assigned to runs its own copy** (own timetable row, teachers, children, capacity, and its own days and hours if the branch sets them). |
| **Subject** | What a class is taught, with a set lesson length, a daily limit and lessons a week per class. Once `school-lists.md` is built: school-wide, with only lessons a week per class settable per branch. |
| **Assigned (to a branch)** | A school-wide subject, class or task that a branch uses. Only what's assigned to a branch can be planned there (`school-lists.md`). |
| **School-wide value / branch's own value** | A setting held once for the whole school (the default), which a branch may replace with its own for that branch only. A branch without its own follows the default, including later changes. Used for a class's days and hours, a subject's lessons a week per class, and a task's days and time windows (`school-lists.md`). Changed for one branch from the Planner; defaults are changed in Settings → Timetable, except a task's, changed in Planner → Details → Tasks with "Use for every branch" ("Use the default" clears a branch's own; `school-lists.md` BR-LIST-41). |
| **Allowed (subjects and classes, per branch)** | What a teacher may teach at one branch: "Any" (anything assigned to that branch), "Only these", or "Nothing allowed yet". Set separately at each branch they work at (`school-lists.md`, agreed, not built). |
| **Nothing allowed yet** | A teacher's subjects or classes at a branch before anyone has set them: at a branch newly given to them, or after their only allowed item there was removed. They can't be given lessons there (tasks are fine), and the Planner shows a warning until someone sets it. Nobody picks it. |
| **Removed branch** | A branch taken off the branch list. Its past timetables are kept, read-only for planners and admins, and the removal (who, when) is recorded. A branch added again under the same name is a new branch. |
| **The move (to school-wide lists)** | The one-time change of today's per-branch subjects and classes to school-wide ones. A preview lists every merge of same-named items for the planner to confirm or split first. |
| **Task** | A non-teaching block on the timetable (lunch break, day care duty, training). School-wide; once `school-lists.md` is built, its days and time windows are a school-wide default that a branch may override. Once `operations-planner.md` BR-PLAN-45 is built, tasks are set up only in the Planner's Details menu: **Tasks…** edits existing tasks, **New task…** adds one (separate pop-ups, together "the task editor"); Settings has no Tasks page. |
| **Task category** | The kind of task (e.g. Break, Duty), with a name, a colour and "New tasks count as working time". A task shows its category's colour on every timetable; no planning rule depends on it. Today a fixed list of five; once `task-categories.md` is built, a school-wide list on its own page, Settings → Operations → Task categories. |
| **New tasks count as working time** | A setting on a task category: the starting value of "Counts as working time" for a new task in it (off for Break at the move). Only a starting value; the task's own switch decides (`task-categories.md` BR-TCAT-10). |
| **Counts as working time** | A task's own switch: on, the task uses up the teacher's working hours; off (e.g. a lunch break), it doesn't (BR-PLAN-5). |
| **How often (task): Any number / A set number** | Whether a task is limited to a number of times. "Any number": no limit. "A set number": times a day on all or some of its days, counted **for each teacher** (each needs their own, e.g. lunch) or **for the branch** (in total, e.g. gate duty); only these tasks can be placed by Auto-plan, when "Include in Auto-plan" is on (`operations-planner.md` BR-PLAN-46). Set on the task editor's **Planning** tab. |
| **Colour group** | Items whose colours the system keeps apart when it picks one: subjects with task categories (their blocks sit side by side), and teachers with placeholder teachers (`item-colours.md` BR-COLOUR-2). |
| **Change colour** | The button on an add or edit form that gives the item a random colour no other item in its colour group has, kept well apart from those in use (BR-COLOUR-12), instead of picking one from a grid. On subjects, task categories, the staff record and placeholders (`item-colours.md`). |
| **Placeholder teacher** | A not-yet-hired teacher used for planning ahead; replaced by a real one later; never shown by name to staff. |
| **Block** | One item on the timetable: a lesson or a task, on a day, at a time, for a length. |
| **Locked block** | A block Auto-plan must keep exactly where it is. |
| **Draft / Scheduled / Published / Past timetable** | A timetable being worked on / set to go live on a date / the one staff follow (one per branch) / replaced and kept for reference. |
| **Opening hours** | The days a branch is open and its one opening and closing time, set on the branch (Settings → Company → Branches). Optional; nothing is planned outside them. |
| **Working copy** | The week open in the Planner editor. Every change auto-saves it as a draft; it's never what staff see. |
| **Planning details** | The parts of a teacher, subject or class that planning uses: a teacher's lunch break and the subjects and classes they can teach (per branch once `school-lists.md` is built; their working days and hours are on the HR staff record); a subject's lesson length, daily limit and lessons a week per class; a class's days and hours. Edited from the Planner's Details menu. |
| **Lunch break (default / own)** | The free time a teacher's day must leave for lunch: the default in Settings → Working day, or the teacher's own length. Used for planning only, not pay. |
| **Breaks a rule (block)** | A planned block that fails a planning rule against the details as they are now (e.g. after a teacher's hours were shortened). It's marked in the editor and stops Publish. A class that's only *short* of lessons isn't breaking. |
| **Change log (working hours)** | The record of every change to a staff member's working days or hours: who, when, before and after. Entries can't be edited. Only HR and admins can read it. |
| **Daily limit** | The most times a subject may appear in one class's day ("most per day"). |
| **Next up** | The staff Home card showing what the person is doing now and next, from their published timetable. |
| **Appraisal** | A periodic, form-based review of a staff member, scored by section and criterion, signed off and confirmed. |
| **High Performer** | A staff member whose latest appraised score is in the top score band (Settings → Score bands). |
| **Points** | A recognition currency granted by a supervisor by hand; spent on rewards. Never mixed with pay. |
| **Redemption** | A reward a staff member has taken: redeemed → pending (applied to use it) → delivered. |
| **Profit-sharing pool** | The share of profit set aside for staff for a month; staff see it only once Finance publishes it. |
| **Staff noticeboard / Notices** | Where the school posts notices to its own staff, and where staff also see school news; the staff app's Notices tab, in Career's old place. One-way: no replies (`staff-noticeboard.md`). |
| **Notice** | A title, text and up to 5 photos or PDFs, posted by someone with "Post staff notices" to an audience of staff; optionally pinned; optionally asking staff to confirm they've read it; shown until a date (pre-filled, may be cleared). |
| **Notice category** | *Agreed 2026-12-01, not built.* The kind of notice (e.g. Policy & procedure, Health & safety, Events), with a name, a Font Awesome icon, a colour (set by the system) and two starting values for new notices ("ask staff to confirm", "no end date"), shown on every notice so staff can scan and filter the board. A school-wide list in Settings → HRMS → Employee Relations, kept by those who may post; every notice has exactly one (`staff-noticeboard.md` §14). |
| **General (default category)** | The notice category a new notice starts on. Can't be deleted; may be renamed and stays the default under its new name (BR-NB-44). |
| **New students (category)** | The built-in notice category that school news posts show as on the board, with the children icon. Made by the app; can't be deleted or picked for a notice; may be renamed and recoloured (BR-NB-50). |
| **Category filter (board)** | A dropdown on the staff Notices board showing All categories or one category. Doesn't change the unread count, says when it hides a notice waiting for confirmation, and starts on All categories each time the tab is entered (BR-NB-56 to 61). |
| **Audience (notice)** | Who a notice is for: Everyone, or chosen branches and / or departments. Worked out from staff's branches and positions now, not when the notice was posted, so a new joiner sees current notices. |
| **Seen / Confirm (a notice)** | *Seen*: recorded by itself when a staff member opens a notice. *Confirm* ("I've read this"): pressed by the staff member on a notice that asks for it. Never agreement to a change in their terms of employment. |
| **Read list** | Everyone in a notice's audience with Not yet, Seen or Confirmed and the time. Seen only by those who may post, and admins; a staff member sees only their own status. |
| **Show until / Show new notices for** | *Show until*: the last day a notice is current (Malaysia time); after it, the notice is a past notice. *Show new notices for*: the school-wide number of days (1 to 365, starting at 30) used to pre-fill Show until on a new notice, in Settings → Staff notices. |
| **Past notice / Withdrawn notice / Deleted notice** | A notice after its Show until date (still readable by its audience) / taken off staff's lists by someone who may post, kept with its read list and can be put back / removed for good with its attachments and read records, leaving only a short deletion record (title, who posted and deleted it, when, how many had confirmed). |
| **School news** | Automatic posts when a child is given a package: the programme, age group and start date only, never the child's name. Shown to every staff member on Home and on the Notices board (as the New students category, once `staff-noticeboard.md` §14 is built) for 14 days; never asks for confirmation and is never pinned, but counts as unread on the board until opened there (enrolments feed the profit-sharing pool, so staff should notice them). Switched on or off in Settings → Students → School news; hidden for everyone by anyone with the Students module. |
