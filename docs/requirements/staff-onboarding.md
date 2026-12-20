# Staff onboarding: tasks with due times — Requirements

- **Status:** **Agreed (2026-12-20), not built.** No open questions. Student onboarding isn't changed by anything here.
- **Owner (business):** whole-school HR
- **Last updated:** 2026-12-20
- **Built in two parts:** part 1 is the due times and the two pages; part 2 is the reminders (§6.6).

> **Non-negotiables**
> - **The joiner never sees HR's tasks about them** on My onboarding, on Home or in a notification.
> - **Nobody's ticks are ever lost** by a change of timing, start date or steps.
> - **Onboarding finishes only when HR says so** (BR-ONB-31), never as a side effect of ticking or saving.
> - **Due dates are worked out from the start date, never typed or kept for each person**, so they can't disagree with it.

## 1. Business context and goal
User, 2026-12-20: "for the onboarding task, there are task to be done in e.g. week 1, week 2, or second month, but the
corrent onboarding checklist cannot fulfl that".

**Today** a new joiner has two lists: **HR's tasks** (ticked by HR) and **their own tasks** (ticked on Home). Both are flat
lists with no dates. A task for the second month looks as urgent as one for the first day, nobody can see what is late, and
someone who is doing everything on time looks unfinished.

**Goal:** the joiner and HR each see what is due now, what is late and what comes later. Good first months also help keep
staff, which is a real problem in early childhood education (`DOMAIN.md` §4). Measures: tasks done by their due date;
joiners with something overdue at the end of each month; days from the last due date to completion.

## 2. Actors
| Actor | What they do here |
|---|---|
| **The joiner** (a staff member whose onboarding isn't complete) | Sees and ticks their own tasks, on Home and on My onboarding |
| **Whole-school HR, and admins** | Keep both lists of steps in Settings; see and tick both lists for anyone; bring someone's list up to the latest steps; complete onboarding |
| **A manager above the joiner in the reporting line, with the HR module** | As today: may see and tick the joiner's own tasks through the joiner's Home. Never HR's tasks |

## 3. Scope
**In:** a "When" on each task in both lists; tasks grouped by period with real dates; overdue; a page for each joiner (HR);
My onboarding (the joiner); the Home card; the Staff Onboarding page's period, due date, overdue count and filter; reminders.

**Out / later:** student onboarding; different lists by position or branch; a named person responsible for each HR task; who
ticked a task and when (not recorded today); working days and public holidays (FB-23); emails or WhatsApp reminders; stopping
someone being planned in the timetable while a task is overdue.

## 4. User stories
- As HR, I want each task to say when it's due, so a second-month task doesn't look late in week 1.
- As HR, I want to see who has something overdue without opening every person.
- As a new joiner, I want to see only what matters now, so my first week isn't a wall of tasks.

## 5. Use cases
### UC-ONB-1 HR sets when tasks are due
Settings → Staff onboarding → either list → a task's "When" → save. New joiners get it. People already onboarding keep their
list until HR updates it (UC-ONB-4).

### UC-ONB-2 HR works through a joiner's onboarding
Staff Onboarding → the person → their page, with HR's tasks and their own tasks by period → tick; each tick saves → when both
lists are done, **Complete onboarding** → they leave the list. Errors: a tick that didn't save goes back, with a message; the
steps were changed by someone else meanwhile (BR-ONB-23).

### UC-ONB-3 The joiner does their tasks
Home card (what's due now) → tick there, or "See all" → My onboarding → tick. After the last one: "All done. HR will complete
your onboarding."

### UC-ONB-4 HR brings someone up to the latest steps
The person's page → "Update to latest steps" → a confirmation says what changes → the timings and new steps come in, ticks stay.

### UC-ONB-5 The start date changes
HR changes the start date on the staff record → every due date moves with it.

## 6. Business rules
Sources: *User* = agreed by the user on 2026-12-20 (the design they said "ok" and "yes" to). *Default* = chosen by the BA or the
main session; the user hasn't been asked.

### 6.1 When a task is due
| ID | Rule | Source |
|---|---|---|
| BR-ONB-1 | Every task in both lists has a **When**: **Any time, First day, Week 1, Week 2, Month 1, Month 2, Month 3**, or **a day number** ("Day 45"). HR's list also has **Before start** (BR-ONB-11). | User |
| BR-ONB-2 | Tasks that exist before this is built are **Any time**. A new task starts as Any time. | User (existing); default (new) |
| BR-ONB-3 | A day number is a whole number from **1 to 365**. Anything else stays as typed, is marked with the reason, and can't be saved. | Default; house rule (never change what was typed) |
| BR-ONB-4 | **The start date is day 1.** It is the Join Date on the staff record, as a date in Malaysia time; the time of day is ignored. | User (counted from the start date); day 1: default |
| BR-ONB-5 | Days are **calendar days**: weekends, public holidays and days off count. Working days differ from person to person and there is no holiday calendar yet. | Default |
| BR-ONB-6 | Each period **starts** and is **due** as in the table below. A task is due by the **end** of its due date, Malaysia time. | Default |
| BR-ONB-7 | **Months end the day before the same date** in the next month. When that month has no such date, its last day is used (start 31 January: the next month's date is 28 February, so Month 1 ends on 27 February). Each month is counted from the start date, not from the month before. | Default |
| BR-ONB-8 | An unticked task is **overdue from the day after its due date**. A ticked task is never overdue, however late it was ticked. | Default |
| BR-ONB-9 | An **Any time** task has no date and is **never overdue**. It still has to be ticked before onboarding can be completed. | Default |
| BR-ONB-10 | Any task can be ticked **early**, before its period starts. | User |
| BR-ONB-11 | **HR's list also offers Before start**, for work that comes before the first day (the contract, the login, staff checks). It starts when onboarding is set up, is due the day before the start date, and is overdue from the start date. For someone added to the app after they started, it's overdue at once, like their other past tasks (BR-ONB-15). Only for someone given tasks with "Create Onboarding Tasks" after they started does it count as Any time (BR-ONB-14). **The joiner's own list doesn't offer it**, and the server refuses it there. | User (2026-12-20, Q1: "yes for both") |

**When each period starts and is due**

| When | Starts | Due | Start Monday 4 January 2027 | Start Sunday 31 January 2027 |
|---|---|---|---|---|
| **Before start** (HR's list only) | when onboarding is set up | the day before day 1 | due 3 January | due 30 January |
| First day | day 1 | day 1 | 4 January | 31 January |
| Week 1 | day 1 | day 7 | 4 to 10 January | 31 January to 6 February |
| Week 2 | day 8 | day 14 | 11 to 17 January | 7 to 13 February |
| Month 1 | day 15 | the last day of month 1 | 18 January to 3 February | 14 to 27 February |
| Month 2 | the first day of month 2 | the last day of month 2 | 4 February to 3 March | 28 February to 30 March |
| Month 3 | the first day of month 3 | the last day of month 3 | 4 March to 3 April | 31 March to 29 April |
| Day 45 (example) | 7 days before its due date, never before day 1 | day 45 | 10 to 17 February | 9 to 16 March |
| Any time | day 1 | never | — | — |

### 6.2 Start dates
| ID | Rule | Source |
|---|---|---|
| BR-ONB-12 | **Start date still ahead:** nothing is overdue, and only Before start is open; no other period has started. The screens say "Starts on ⟨date⟩", not "joined today". Every task can be opened and ticked early. | Default |
| BR-ONB-13 | **Start date changed:** every due date moves at once, for both lists. Ticks stay. A later date can take a task out of overdue; an earlier one can make it overdue. | User; details: default |
| BR-ONB-14 | **Someone already on the staff** given tasks with "Create Onboarding Tasks" is counted from **the later of** their start date and the day the tasks were created. Otherwise a person who joined two years ago would have every task overdue on the first day. If they have already started, their **Before start tasks count as Any time**: no date, never overdue. | Default |
| BR-ONB-15 | **Someone added to the app after they started** is counted from their start date, so a task whose date has passed is overdue at once, **Before start tasks included**: an unsigned contract for someone already working really is late. (People given tasks with "Create Onboarding Tasks" are different: BR-ONB-14.) | User (counted from the start date); Before start: default |

### 6.3 How tasks are shown (both pages)
| ID | Rule | Source |
|---|---|---|
| BR-ONB-16 | Tasks are **grouped by period**, each with its name and **this person's real dates**. Inside a group they keep the order set in Settings. | User |
| BR-ONB-17 | **Order:** groups with something overdue first, earliest due date first; then groups open now, earliest due date first; then Any time; then later groups, in date order; then groups that are all ticked. A task shows in one group only. **Before start** follows the same order by its dates: it comes first while it's open (before the start date) or overdue, and goes with the done groups once ticked. | User (overdue first, then current, later, done); where Any time goes: default |
| BR-ONB-18 | Overdue and open groups, and Any time, are **open**. Later groups and done groups are **folded**, and can be opened. A folded group still shows its name, dates and how many are done. | User |
| BR-ONB-19 | An overdue task says **when it was due**, in words, not by colour alone. | Default; accessibility |
| BR-ONB-20 | Descriptions and link buttons work as they do today. | User |

### 6.4 The pages, and who may do what
| ID | Rule | Source |
|---|---|---|
| BR-ONB-21 | **HR has a page for each joiner**, with both lists together: HR tasks and Their own tasks. It opens by choosing the person on Staff Onboarding, or from a reminder. Only whole-school HR and admins may open it, also by typing the address. It replaces the pop-up for staff. | User (pages for both); access: as built |
| BR-ONB-22 | **The joiner has a page, "My onboarding"**, designed for a phone first, with **only their own list**. It opens from "See all" on the Home card or from a reminder; **Back returns to where they came from**. Who may open someone else's: as today (§2). | User; access: as built |
| BR-ONB-23 | **Each tick saves straight away**; there is no Save button. A tick changes only that task, so two people ticking at once don't undo each other. If it can't be saved, the tick goes back and a message says so. If the steps were changed meanwhile, the page says so and shows the latest list. | User (saves straight away); the rest: default |
| BR-ONB-24 | A tick can be taken off again until onboarding is completed. | As built |
| BR-ONB-25 | **The joiner can't** change, add or remove tasks, and has no "Mark all done" and no "Complete onboarding". | User |
| BR-ONB-26 | **"Mark all done"** (HR's page only) ticks every task in **one** list, after a confirmation that says whose list it is, how many tasks it ticks and how many aren't due yet. | User (asks first); one list at a time: as built |
| BR-ONB-27 | **"Update to latest steps"** (HR's page only) shows when a list differs from Settings, **timings included**. The confirmation says how many steps are added and removed, and how many tasks will be overdue at once. Ticks stay on steps whose wording still matches. If the same wording appears twice, the step with the same When is matched first. | User (keeps ticks, brings in the timings, asks first); the counts and matching twice: default |
| BR-ONB-28 | Changing a list in Settings **doesn't change anyone already onboarding** until HR updates them. | User |
| BR-ONB-29 | After the joiner's last tick, the page says **"All done. HR will complete your onboarding."** and the Home card disappears, as today. If HR then adds a step, the card comes back. | User; coming back: as built |
| BR-ONB-30 | **Student onboarding keeps its pop-up and its lists**, with no When and no due dates. | User |
| BR-ONB-48 | *Built 2026-12-20.* **HR's onboarding checklist in Settings is sent only to whole-school HR and admins.** The joiner, a manager with HR for their own team only, and Finance don't receive it; they still get every other setting, the joiner's own checklist included. | As built (2026-12-20); tested: `security.onboardingLists` |

### 6.5 Completing, Home and the Staff Onboarding page
| ID | Rule | Source |
|---|---|---|
| BR-ONB-31 | **Onboarding finishes only when HR presses "Complete onboarding"** (or "Complete All Tasks", BR-ONB-33). *Changed from today,* where saving a fully ticked list can finish it. | User |
| BR-ONB-32 | **"Complete onboarding"** works only when both lists are done. Until then it stays on screen, can't be used, and says what's left, e.g. "2 HR tasks and 1 of their own left". An empty own list counts as done; an empty HR list doesn't. It needs no confirmation. On the Staff Onboarding page the same button replaces "Mark as Completed". | User; empty lists: as the screens work today; no confirmation: as built |
| BR-ONB-33 | **"Complete All Tasks" stays** in the ⋯ menu on the Staff Onboarding page, for someone already fully set up. It ticks everything on both lists and completes, after its confirmation. The confirmation also says how many tasks aren't ticked yet. | Default (as built, kept); the count: default |
| BR-ONB-34 | **Once completed**, a person is never overdue and gets no reminders. An old link to their page says their onboarding is complete and changes nothing. For someone who has left, or has a Last Working Day saved (even one still ahead), it says **"⟨name⟩ is no longer onboarding."** | Default |
| BR-ONB-35 | **The Home card shows only what's due now:** overdue tasks, tasks in periods that have started, and Any time tasks, unticked; then **"⟨N⟩ more later"** and "See all". **Before the start date, Any time tasks aren't on the card**; they count in "more later". My onboarding always lists them. When nothing is due now, it says so and still shows "⟨N⟩ more later". | User; Any time, before the start date, and nothing due: default |
| BR-ONB-36 | **On the Staff Onboarding page each person shows** the period they're in ("Starts on ⟨date⟩" before the start date, "After Month 3" at the end), the **next due date**, and **how many tasks are overdue**, counted separately for HR's tasks and their own. The next due date is the earliest one, in either list, that hasn't passed and has an unticked task. | User; separate counts and the definition: default |
| BR-ONB-37 | An **Overdue** filter shows everyone with at least one overdue task in either list, with its count. Like the other filters it stays on screen at 0. | User; house rule |
| BR-ONB-38 | Someone with nothing overdue is **on track**, also when only later tasks are left. They aren't shown as waiting or behind; the page says when the next task is due. | User |

### 6.6 Reminders (part 2)
| ID | Rule | Source |
|---|---|---|
| BR-ONB-39 | **The joiner is told** once when a period with unticked tasks starts, and once when tasks of theirs become overdue. Own list only. | User |
| BR-ONB-40 | **Whole-school HR and admins are told only about overdue tasks**, once, in either list: HR's tasks and the joiner's own. | User (only overdue); both lists: default |
| BR-ONB-41 | So an overdue task of **the joiner's own** tells the joiner **and** HR. An overdue **HR task** tells **HR only**, never the joiner. | Default |
| BR-ONB-42 | Reminders go out at **07:00 Malaysia time**: a period's on the day it starts, an overdue one on the day after the due date. | Default (as school event reminders) |
| BR-ONB-43 | **At most one onboarding notification a day for each person told, about each joiner.** Several tasks, or a new period and something overdue, go in one message with the counts. | Default |
| BR-ONB-44 | **Never the same reminder twice** for the same task and due date, also when a tick is taken off again. If the start date moves, a task is told about again only for its new due date. | Default |
| BR-ONB-45 | **No flood.** When tasks are already overdue as reminders go live, as someone is added late, or after a start date change or an update of steps, they are told in one message. Any time tasks never send one. | Default |
| BR-ONB-46 | The joiner's reminder opens My onboarding; HR's opens that joiner's page. "New staff finished their checklist" opens that joiner's page too. Ones already sent still open Staff Onboarding. | User (opens from a reminder); the last two: default |
| BR-ONB-47 | Each person can turn these off in their notification settings, like other kinds. Nobody is told about someone who has completed, left or been removed. | Default; as other notifications |

## 7. Acceptance criteria
The joiner in the examples is made up: **J**, starting **Monday 4 January 2027**. None is tested yet.

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-ONB-1 | Given a list saved before this was built, when HR opens it in Settings, then every task reads Any time. When HR sets one to Week 2 and saves, then it reads Week 2 after reloading, on either list. The student list offers no When. | 1, 2, 30 |
| AC-ONB-2 | Given a day number of 0, 366, 1.5 or "ten", then it stays as typed, the reason shows and Save can't be used. 1 and 365 save. The server refuses the same values. | 3 |
| AC-ONB-3 | Given J, then the periods show: First day 4 January; Week 1, 4 to 10 January; Week 2, 11 to 17 January; Month 1, 18 January to 3 February; Month 2, 4 February to 3 March; Month 3, 4 March to 3 April; Day 45, due 17 February. | 4 to 7 |
| AC-ONB-4 | Given a start date of 31 January 2027, then Month 1 ends 27 February, Month 2 is 28 February to 30 March, and Month 3 is 31 March to 29 April. | 7 |
| AC-ONB-5 | Given J's unticked Week 1 task, when it's 23:59 on 10 January in Malaysia, then it isn't overdue; at 00:00 on 11 January it is. When it's ticked on 12 January, then it isn't overdue any more. | 6, 8 |
| AC-ONB-6 | Given a start date saved with a time of day (e.g. 2 pm), then the periods are the same as with no time. | 4 |
| AC-ONB-7 | Given an unticked Any time task a year after the start date, then it isn't overdue, and onboarding still can't be completed until it's ticked. | 9, 32 |
| AC-ONB-8 | Given it's 20 December 2026, then J's page says "Starts on 4 January 2027", nothing is overdue, and a Month 2 task can be opened and ticked. | 10, 12 |
| AC-ONB-9 | Given it's 12 January and J has an overdue Week 1 task, when HR changes the start date to 11 January, then Week 1 is 11 to 17 January, nothing is overdue and J's ticks are unchanged. When HR changes it to 1 December 2026, then unticked Week 1, Week 2 and Month 1 tasks are overdue. | 13 |
| AC-ONB-10 | Given someone who joined in 2024, when HR creates onboarding tasks for them on 4 January 2027, then Week 1 is 4 to 10 January 2027 and nothing is overdue. | 14 |
| AC-ONB-11 | Given J is added on 20 January 2027 with a start date of 4 January, then Before start, Week 1 and Week 2 tasks are overdue at once. | 15 |
| AC-ONB-12 | Given it's 12 January, one Week 1 task is unticked and all First day tasks are ticked, then the groups read: Week 1 (open, saying when the task was due), Week 2 (open), Any time (open), Month 1, Month 2, Month 3 (folded), First day (folded, done). | 16 to 19 |
| AC-ONB-13 | Given whole-school HR chooses J on Staff Onboarding, then J's page opens with both lists. Given a manager with the HR module but not whole-school HR, or J, opens that address, then it's refused and nothing of it shows. | 21 |
| AC-ONB-14 | Given J opens "See all" on Home, then My onboarding shows J's own tasks and none of HR's; nothing the server sends it contains an HR task. Back returns to Home. Opened from a notification, Back returns to where J was. | 22 |
| AC-ONB-15 | Given HR ticks a task, then it's still ticked after reloading, with no Save. Given J ticks one own task while HR ticks another, then both stay ticked. Given the save fails, then the tick goes back and a message shows. | 23 |
| AC-ONB-16 | Given HR updated J's steps while J had the page open, when J ticks a task, then no other task is ticked by mistake, J is told the list changed, and the latest list shows. | 23 |
| AC-ONB-17 | Given My onboarding, then there is no way to change tasks, no "Mark all done" and no "Complete onboarding"; asking the server as J to change the steps or complete is refused. | 25 |
| AC-ONB-18 | Given HR presses "Mark all done" on HR's tasks with 5 unticked, 3 not due yet, then a confirmation says so. On cancel nothing changes; on confirm those 5 are ticked and J's own tasks aren't. | 26 |
| AC-ONB-19 | Given J's list has 3 ticks and HR then set timings in Settings, then J's dates don't change. When HR presses "Update to latest steps", then a confirmation gives the steps added and removed and how many will be overdue; on confirm the timings show and the 3 ticks stay. | 27, 28 |
| AC-ONB-20 | Given "Meet your supervisor" is in the list as Week 1 (ticked) and as Month 1 (unticked), when HR updates to steps that have both in the other order, then Week 1's stays ticked and Month 1's unticked. | 27 |
| AC-ONB-21 | Given J ticks the last own task, then the page says "All done. HR will complete your onboarding.", the Home card is gone and HR is told, as today. | 29 |
| AC-ONB-22 | Given both lists become fully ticked, then J stays on Staff Onboarding until HR presses "Complete onboarding". | 31 |
| AC-ONB-23 | Given 2 HR tasks and 1 own task unticked, then "Complete onboarding" shows, can't be used and says what's left; asking the server is refused. With all ticked it works and J leaves the list. With an empty HR list it can't be used, and the server refuses it. | 32 |
| AC-ONB-24 | Given "Complete All Tasks" on someone with 4 unticked tasks, then the confirmation says 4; on confirm both lists are ticked and they leave the list. | 33 |
| AC-ONB-25 | Given J has completed, when HR opens J's old link, then it says so, nothing can be ticked, and J isn't put back on the list. Given J has left, or has a Last Working Day saved, then the page says "J is no longer onboarding." and nothing can be ticked. | 34 |
| AC-ONB-26 | Given it's 12 January, then J's Home card shows the unticked Week 1, Week 2 and Any time tasks and "⟨N⟩ more later" for the rest. Given all of those are ticked, then it says nothing is due now and still shows "⟨N⟩ more later". | 35 |
| AC-ONB-27 | Given it's 12 January, 1 HR task and 2 own tasks from Week 1 are unticked, then J's row on Staff Onboarding shows Week 2, next due 17 January (when a Week 2 task is unticked), 1 HR task and 2 own tasks overdue, and J is under the Overdue filter. | 36, 37 |
| AC-ONB-28 | Given it's 20 January and only Month 2 and Month 3 tasks are unticked, then J is on track, next due 3 March, not under Overdue and not shown as waiting. | 38 |
| AC-ONB-29 | Given the Overdue filter with nobody overdue, then it's still on screen with 0. | 37 |
| AC-ONB-30 | *Part 2.* Given J has unticked own tasks in Week 2, when it's 07:00 on 11 January, then J gets one notification, which opens My onboarding; HR gets none for it. Given they are all ticked already, then J gets none. | 39, 42, 46 |
| AC-ONB-31 | *Part 2.* Given 2 of J's own Week 1 tasks, and some Week 2 ones, are unticked on 10 January, when it's 07:00 on 11 January, then J gets **one** notification covering the 2 overdue tasks and Week 2, and whole-school HR gets one about the 2, opening J's page. The next day neither is told again. | 39 to 46 |
| AC-ONB-32 | *Part 2.* Given only an HR task is overdue, then HR is told and J isn't. | 41 |
| AC-ONB-33 | *Part 2.* Given reminders go live with 6 tasks already overdue for J, then J and HR each get one message. Given a start date moved two weeks later, then a task that was told as overdue is told again only after its new due date. | 44, 45 |
| AC-ONB-34 | *Part 2.* Given J has completed, left or been removed, or has turned the kind off, then J gets no onboarding reminder. Given the first three, HR gets none about J. | 47 |
| AC-ONB-36 | Given HR's list in Settings, then When offers Before start; the joiner's own list doesn't, and the server refuses it there. Given J is added on 20 December 2026 with a Before start task, then J's page (HR's) shows it first and open, due 3 January 2027; at 00:00 on 4 January, still unticked, it's overdue. | 1, 11, 17 |
| AC-ONB-37 | Given someone who joined in 2024, when HR creates onboarding tasks for them on 4 January 2027, then their Before start tasks are shown as Any time and are never overdue. Given the same for someone starting on 1 February 2027, then they are due 31 January. | 11, 14 |
| AC-ONB-38 | Given it's 20 December 2026, then J's Home card shows no Any time tasks, says nothing is due now and counts them in "⟨N⟩ more later"; My onboarding lists them and they can be ticked. On 4 January they are on the card. | 35 |
| AC-ONB-35 | Given the Students onboarding page, then its pop-up, ticks, "Update to latest steps" and "Mark as Completed" work exactly as before. | 30 |

## 8. Data, privacy and audit
- **Recorded:** a When for each task, in Settings and in each person's copy. Due dates are worked out, not stored. New: the day
  onboarding was created for someone already on the staff (BR-ONB-14), and which reminders were sent (BR-ONB-44).
- **Who sees it:** §2. Onboarding progress is personal data about a staff member ⚠ (PDPA 2010, to confirm with JPDP guidance):
  each page gets only the list it shows, and a joiner is never sent HR's list.
- **Not recorded, as today:** who ticked a task and when.
- Kept with the staff record, for as long as it is.

## 9. Notifications and reports
| What | Who | Opens | Part |
|---|---|---|---|
| A period starts / your tasks are overdue (one message) | The joiner | My onboarding | 2 |
| A joiner has overdue tasks | Whole-school HR and admins | That joiner's page | 2 |
| New staff finished their checklist | As today | That joiner's page | 1 |

No report. The exact words are the designer's.

## 10. Non-functional needs
Works on a phone, My onboarding first of all. All dates in Malaysia time, months named. Few people onboard at once (a handful),
with up to 50 tasks a list.

## 11. Edge cases
| Case | What happens |
|---|---|
| Onboarding now lasts three months or more | The person stays on Staff Onboarding, and shows as onboarding on the Staff page, until HR completes it. It stops nothing else: they can be planned, paid and appraised |
| Month 3 ends but tasks are left | They show "After Month 3", with what's overdue |
| A Last Working Day is saved during onboarding | They drop off Staff Onboarding at once, as today, even before the day itself. A link to their page says "⟨name⟩ is no longer onboarding." |
| HR adds nothing to the list first | An empty HR list offers to set up the tasks from Settings, as today |
| A joiner who holds whole-school HR | Can open HR's page about themselves, as today. My onboarding still shows only their own list |
| A period that starts on a Sunday or public holiday | It still starts, and the reminder still goes out (BR-ONB-5) |
| Two periods starting together (First day and Week 1) | One notification (BR-ONB-43) |

## 12. Open questions
None.

### 12.1 Answered
| # | Question | Answer |
|---|---|---|
| — | Pop-up or page? | **User, 2026-12-20:** "yes go with pages for both, keep popup for student" |
| 1 | Should HR's list also have "Before start", due the day before the start date? | **User, 2026-12-20:** yes ("yes for both"), on HR's list only (BR-ONB-11). Which checks apply before someone works with children, and the EPF and SOCSO registration dates, are still ⚠ to confirm with KPM, JKM, KWSP and PERKESO; they change what the school lists, not the build |

## 13. Implementation notes (for developers)
- **The start date** is `Teacher.createdAt`. It is written by Add staff, by HR editing Join Date, and when a candidate is hired or a
  new-staff request is approved. Many rows carry a time of day, so compare by Malaysia date (`malaysiaDate()` in
  `staffAccess.service.ts`), not by timestamp.
- **Both copies of the checklist rules drop fields they don't know:** `cleanItem` in `services/checklist.logic.ts` and
  `parseChecklistTemplate` in `pages/checklistItems.ts`. The When must be added to both, to `checklistProgressItemSchema`, and to
  `sameStep` (so a changed timing counts as out of date). `updateToTemplate` matches by wording only. Students share all of this.
- Tasks have no id, and the own list is saved as one true/false per position (`applyTicks`, 409 only when the number differs).
  HR's list is saved whole. BR-ONB-23 needs a save for one task that can tell when the steps have changed.
- `saveStaffOnboarding` and `saveOwnOnboardingSteps` set `onboardingCompleted: false`, so a tick on a completed person would put
  them back on the list (BR-ONB-34).
- `completeStaffOnboarding` accepts an **empty** HR list (`isChecklistDone([])` is true); only the screen stops it (BR-ONB-32).
- The finish-on-save is in `StaffChecklistModal.tsx` / `ChecklistModal.tsx` (`canFinish`). Students keep `ChecklistModal`.
- The Settings help on HR's list says "Finishing this list completes their onboarding", which isn't true: both lists are needed.
- Reminders: the claim pattern in `schoolEventReminders.service.ts` (ADR 0023). New kinds go in `notifications.logic.ts`.

## Change log
| Date | Change |
|---|---|
| 2026-12-20 | Written. User: "there are task to be done in e.g. week 1, week 2, or second month"; agreed the design ("ok"), then pages for staff and the pop-up kept for students ("yes go with pages for both, keep popup for student"). Date rules, start-date cases, reminder times and "Complete All Tasks" staying are defaults. "Before start" is proposed (Q1). |
| 2026-12-20 | **"Before start" agreed (Q1).** User: "yes for both". On HR's list only, due the day before the start date. Defaults: for someone already started who is given tasks with "Create Onboarding Tasks" it counts as Any time (the architect's point); Any time tasks aren't on the Home card before the start date. Changed BR-ONB-1, 11, 12, 14, 15, 17, 35; new AC-ONB-36 to 38. |
| 2026-12-20 | **BR-ONB-48 added, as built:** HR's onboarding checklist in Settings is sent only to whole-school HR and admins (`src/tests/integration/security.onboardingLists.test.ts`). |
