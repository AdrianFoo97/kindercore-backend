# Staff onboarding: tasks with due times — Requirements

- **Status:** **Part 1 built (v1.265.0, in production since 2026-12-23)**: due times, HR's page per joiner, My onboarding,
  the Home card and the Staff Onboarding columns. Not yet checked rule by rule against the code. **Part 2, the reminders
  (§6.6), agreed, not built.** **Onboarding inside My training (§6.8, FB-142): Agreed (user, 2026-12-24), not built.**
  **Flexible due times (§6.7, FB-141): Agreed (user, 2026-12-24), not built**; Q2 and Q3 answered. No open questions.
  Student onboarding isn't changed by anything here.
- **Owner (business):** whole-school HR
- **Last updated:** 2026-12-24
- **Built in parts:** part 1 is the due times and the two pages; part 2 is the reminders (§6.6); then onboarding moves into
  My training (§6.8) and flexible due times (§6.7) replace the fixed list of BR-ONB-1.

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
| BR-ONB-1 | Every task in both lists has a **When**: **Any time, First day, Week 1, Week 2, Month 1, Month 2, Month 3**, or **a day number** ("Day 45"). HR's list also has **Before start** (BR-ONB-11). *To be replaced by BR-ONB-49 to 54 (a unit and a number) when FB-141 is built.* | User |
| BR-ONB-2 | Tasks that exist before this is built are **Any time**. A new task starts as Any time. | User (existing); default (new) |
| BR-ONB-3 | A day number is a whole number from **1 to 365**. Anything else stays as typed, is marked with the reason, and can't be saved. *Widened to weeks and months by BR-ONB-50, 51 (FB-141).* | Default; house rule (never change what was typed) |
| BR-ONB-4 | **The start date is day 1.** It is the Join Date on the staff record, as a date in Malaysia time; the time of day is ignored. | User (counted from the start date); day 1: default |
| BR-ONB-5 | Days are **calendar days**: weekends, public holidays and days off count. Working days differ from person to person and there is no holiday calendar yet. | Default |
| BR-ONB-6 | Each period **starts** and is **due** as in the table below. A task is due by the **end** of its due date, Malaysia time. | Default |
| BR-ONB-7 | **Months end the day before the same date** in the next month. When that month has no such date, its last day is used (start 31 January: the next month's date is 28 February, so Month 1 ends on 27 February). Each month is counted from the start date, not from the month before. | Default |
| BR-ONB-8 | An unticked task is **overdue from the day after its due date**. A ticked task is never overdue, however late it was ticked. | Default |
| BR-ONB-9 | An **Any time** task has no date and is **never overdue**. It still has to be ticked before onboarding can be completed. | Default |
| BR-ONB-10 | Any task can be ticked **early**, before its period starts. | User |
| BR-ONB-11 | **HR's list also offers Before start**, for work that comes before the first day (the contract, the login, staff checks). It starts when onboarding is set up, is due the day before the start date, and is overdue from the start date. For someone added to the app after they started, it's overdue at once, like their other past tasks (BR-ONB-15). Only for someone given tasks with "Create Onboarding Tasks" after they started does it count as Any time (BR-ONB-14). **The joiner's own list doesn't offer it**, and the server refuses it there. | User (2026-12-20, Q1: "yes for both") |

**When each period starts and is due** (as built; with FB-141, Month 1 starts on day 1, BR-ONB-54, and First day becomes
Day 1, BR-ONB-52)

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
| BR-ONB-22 | **The joiner has a page, "My onboarding"**, designed for a phone first, with **only their own list**. It opens from "See all" on the Home card or from a reminder; **Back returns to where they came from**. Who may open someone else's: as today (§2). *To become a tab of My training when FB-142 is built (BR-ONB-62 to 68).* | User; access: as built |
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
| BR-ONB-36 | **On the Staff Onboarding page each person shows** the period they're in ("Starts on ⟨date⟩" before the start date, "After Month 3" at the end), the **next due date**, and **how many tasks are overdue**, counted separately for HR's tasks and their own. The next due date is the earliest one, in either list, that hasn't passed and has an unticked task. *With FB-141 the period they're in becomes "Week N" and "After ⟨their last period⟩" (BR-ONB-57).* | User; separate counts and the definition: default |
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

### 6.7 Flexible due times: a unit and a number (FB-141) — Agreed 2026-12-24, not built
The user, 2026-12-24, on the When dropdown (Settings → Staff onboarding, both staff lists): "can this be made flexible?";
asked how, chose **"Number + unit"**: pick a unit and type the number, e.g. Week 6 or Month 9; Any time stays. These rules
replace BR-ONB-1 and widen BR-ONB-3 when built. Everything else in §6.1 to 6.6 still applies. *Default* below = decided by
the BA on 2026-12-24, for the user to check.

| ID | Rule | Source |
|---|---|---|
| BR-ONB-49 | A task's When is one of: **Any time**; **Before start** (HR's list only, BR-ONB-11; no number); or **a unit and a number**: **Day** N, **Week** N or **Month** N, e.g. Day 45, Week 6, Month 9. There is no separate First day choice (BR-ONB-52). The student list still has no When (BR-ONB-30). | User (2026-12-24, "Number + unit"); Before start without a number: user (2026-12-24, Q3, "No, not for now") |
| BR-ONB-50 | **Limits:** Day 1 to 365, Week 1 to 52, Month 1 to 12, whole numbers only. Every period then ends within the first year from day 1. | Default: onboarding that runs past a year is no longer onboarding. Probation (commonly 3 or 6 months ⚠, by contract) fits well inside it |
| BR-ONB-51 | **What's typed stays as typed.** No number: "Enter a number." A number that isn't a whole number in range (0, 53 weeks, 1.5, -2, "six"): "Use a whole number from 1 to ⟨365 / 52 / 12⟩." The row is marked and Save can't be used until it's fixed. **Changing the unit keeps the number** and checks it again against the new unit (Day 60 changed to Week reads "Use a whole number from 1 to 52."). Changing to Any time or Before start sets the number aside. The server refuses the same values with the same reason. Digits with leading zeros ("06") are that number (6). | House rules (never change what was typed; disabled until valid; empty and wrong told apart); messages: default |
| BR-ONB-52 | **Day N** is due on day N and opens 7 days before, never before day 1 (as the day number today). **Day 1 is named "First day"** wherever a period is named (the group, the current period, a reminder); it is the same as today's First day. | As built (day number); Day 1 = First day: default |
| BR-ONB-53 | **Week N** is days 7N−6 to 7N, due on day 7N: Week 1 is days 1 to 7, Week 2 days 8 to 14, Week 6 days 36 to 42. Weeks count from day 1, not Monday to Sunday (BR-ONB-5). | As built for Weeks 1 and 2; the rest: default |
| BR-ONB-54 | **Month N** is the Nth month from day 1: from the same date N−1 months after day 1, to the day before the same date N months after (with BR-ONB-7's month-end rule). Due on its last day. **Month 1 is the whole first month, from day 1**; today it starts on day 15. Its due date doesn't change. | As built for Months 2 and 3; Month 1 from day 1: user (2026-12-24, Q2, "Whole first month") |
| BR-ONB-55 | **Periods may overlap**: Week 3 lies inside Month 1, Week 6 inside Month 2, Day 45 inside Month 2. A task belongs only to the period its When names, and overlapping periods can be open at once. Due, overdue, ticking early and Any time work as before (BR-ONB-6, 8 to 10). | Default |
| BR-ONB-56 | **One group for each When used**, in either list, named "Before start", "First day", "Day 45", "Week 6", "Month 9" or "Any time", with this person's dates. The order is BR-ONB-17's (overdue, open, Any time, later, done; earliest due date first within each). **Two groups due the same day:** the one that opened first goes first; then Before start, Month, Week, Day; then the smaller number. So Month 1 goes above Day 31, and Week 1 above Day 7. Inside a group, the Settings order (BR-ONB-16). | User (BR-ONB-17); ties: default, as built today for Week and day numbers |
| BR-ONB-57 | **The period they're in** (Staff Onboarding and HR's page, BR-ONB-36): "Starts on ⟨date⟩" before day 1; **"First day"** on day 1; then **"Week N"**, the week of onboarding they're in (day 9 is Week 2, day 38 is Week 6, day 200 is Week 29). Once every dated period in both their lists has ended (Before start left out), **"After ⟨the period that ended last⟩"**, e.g. "After Month 3", "After Week 8"; for a tie, BR-ONB-56's order picks the name. With no dated tasks, it stays "Week N". Replaces Month 1 to 3 and the fixed "After Month 3". | Default; keeps "After Month 3" for today's lists |
| BR-ONB-58 | **Nothing already saved changes its due date.** In Settings and in every person's list: First day becomes Day 1 ("First day"); Week 1 and 2, Month 2 and 3, Before start stay; a day number becomes Day N; Month 1 keeps its due date and only opens earlier (BR-ONB-54). Every tick stays, nothing new is overdue, and nobody's list shows "Update to latest steps" because of this change alone. | Non-negotiable (no ticks lost); the rest: default |
| BR-ONB-59 | **"The same When"** when steps are updated (BR-ONB-27) means the same unit and number: First day and Day 1 are the same; Week 1 and Day 7 aren't. | Default |
| BR-ONB-60 | **The Home card doesn't change** (BR-ONB-35): overdue and open periods and Any time, unticked. So a Month N task is on Home for its whole month, and a Month 1 task from the first day (Q2). | Default |
| BR-ONB-61 | **Reminders (part 2):** a period's start is told on the day it opens (a Day N, 7 days before its due date). Periods opening the same day, and overlapping ones, still make one message a day for each person (BR-ONB-43). | Default |

**When each period starts and is due, with FB-141** (J starts Monday 4 January 2027; K starts Sunday 31 January 2027)

| When | Days | J | K |
|---|---|---|---|
| Before start | due the day before day 1 | due 3 January | due 30 January |
| Day 1, "First day" | 1 | 4 January | 31 January |
| Day 45 | opens on day 38, due day 45 | 10 to 17 February | 9 to 16 March |
| Week 1 | 1 to 7 | 4 to 10 January | 31 January to 6 February |
| Week 3 | 15 to 21 | 18 to 24 January | 14 to 20 February |
| Week 6 | 36 to 42 | 8 to 14 February | 7 to 13 March |
| Week 52 | 358 to 364 | 27 December 2027 to 2 January 2028 | 23 to 29 January 2028 |
| Month 1 | the first month | 4 January to 3 February | 31 January to 27 February |
| Month 2 | the second month | 4 February to 3 March | 28 February to 30 March |
| Month 9 | the ninth month | 4 September to 3 October 2027 | 30 September to 30 October 2027 |
| Month 12 | the twelfth month | 4 December 2027 to 3 January 2028 | 31 December 2027 to 30 January 2028 |
| Any time | — | never due | never due |

### 6.8 Onboarding inside My training (FB-142) — Agreed, not built
The user, 2026-12-24: "when a onboarding task is created for the staff, it should show under the training"; asked where,
chose **Staff app: My training**, then **"its own tab"** (the Home onboarding card stays). Replaces the separate My
onboarding page (BR-ONB-22). Wherever this document says **My onboarding**, read **My training → Onboarding** once this is
built.

| ID | Rule | Source |
|---|---|---|
| BR-ONB-62 | **My training gets an "Onboarding" tab, first**, before Trainee and Trainer. It shows the joiner's own list only, grouped by period, exactly as My onboarding does (BR-ONB-16 to 20, 23 to 25, 29). HR's tasks are never in it. | User (2026-12-24: My training, its own tab) |
| BR-ONB-63 | **The tab is there only while** the person's onboarding isn't complete, they haven't left (no Last Working Day saved, BR-ONB-34), and their own list has at least one task. Otherwise My training shows Trainee and Trainer as today. | Coordinator, from the user's choice (2026-12-24) |
| BR-ONB-64 | **Opened with no tab named**, My training opens on Onboarding while any own task is unticked; otherwise on Trainee, as today. A tab named in the address (or tapped) is kept. An address naming Onboarding when there's no tab opens Trainee, with no error. | Coordinator (2026-12-24); the address case: default |
| BR-ONB-65 | **All ticked:** the tab stays, saying "All done. HR will complete your onboarding." (BR-ONB-29), until HR completes it; then the tab goes. | Default (from BR-ONB-29, 31) |
| BR-ONB-66 | **The separate My onboarding page goes.** Its old address, and old links in notifications, open My training on the Onboarding tab. | Coordinator (2026-12-24) |
| BR-ONB-67 | **The Home card stays** (BR-ONB-35). Its "See all" opens My training on the Onboarding tab. Reminders to the joiner (part 2, BR-ONB-46) open it too. **Back returns to where they came from** (BR-ONB-22). | User (the card stays); the rest: coordinator; Back: house rule |
| BR-ONB-68 | **Who may open it** for someone else is as for My onboarding today (§2: a manager above the joiner with the HR module, through the joiner's Home). Who may see the Trainee and Trainer tabs doesn't change. | As built (BR-ONB-22) |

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

**Flexible due times (FB-141, agreed).** J starts Monday 4 January 2027; K starts Sunday 31 January 2027.

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-ONB-39 | Given either staff list in Settings, when HR chooses Day, Week or Month, then a number is asked for; Any time and Before start ask for none; Before start is offered on HR's list only. Week 6 and Month 9 save and read the same after reloading. The student list offers no When. | 49 |
| AC-ONB-40 | Given Week with no number, then "Enter a number." shows and Save can't be used. Given Week 0, 53, 1.5, -2 or "six", then it stays as typed and "Use a whole number from 1 to 52." shows; Month 13 gives "… 1 to 12."; Day 366 gives "… 1 to 365.". Week 1, Week 52, Month 1, Month 12, Day 1 and Day 365 save. The server refuses each wrong value with the same reason. | 50, 51 |
| AC-ONB-41 | Given Day 60 typed, when HR changes the unit to Week, then 60 is still there and "Use a whole number from 1 to 52." shows; changed back to Day, it can be saved. Given "06" weeks saved, then it reads Week 6. | 51 |
| AC-ONB-42 | Given J, then: Day 1 is named "First day", 4 January; Week 3 is 18 to 24 January; Week 6, 8 to 14 February; Month 1, 4 January to 3 February; Month 9, 4 September to 3 October 2027; Month 12, 4 December 2027 to 3 January 2028; Week 52, 27 December 2027 to 2 January 2028; Day 45 is due 17 February. | 52 to 54 |
| AC-ONB-43 | Given K, then Week 6 is 7 to 13 March, Month 1 ends 27 February, Month 9 is 30 September to 30 October 2027, and Month 12 is 31 December 2027 to 30 January 2028. | 53, 54, 7 |
| AC-ONB-44 | Given it's 20 January and J has unticked Week 3 and Month 1 tasks, then both groups are open, Week 3 (due 24 January) above Month 1 (due 3 February), and each task shows in one group only. On 25 January the Week 3 task is overdue and the Month 1 task isn't. | 55, 56, 8 |
| AC-ONB-45 | Given J has tasks in Week 1 and in Day 7, both due 10 January, then they are two groups, Week 1 first. Given tasks in Month 1 and Day 31, both due 3 February, then Month 1 is first. | 56 |
| AC-ONB-46 | Given J's lists, then J's row and page show: on 20 December 2026 "Starts on 4 January 2027"; on 4 January "First day"; on 12 January "Week 2"; on 10 February "Week 6". Given J's last dated period is Month 3 (ending 3 April), then on 4 April it reads "After Month 3". Given it's Week 8 (ending 28 February), then on 1 March it reads "After Week 8". Given J has only Any time and Before start tasks, then on 10 February it reads "Week 6". | 57 |
| AC-ONB-47 | Given Settings and J's lists saved before this is built, with First day, Week 1, Week 2, Month 1, Month 2, Month 3, Before start and Day 45 tasks, some ticked, when it's released, then every due date is as before, every tick stays, nothing new is overdue, J's page offers no "Update to latest steps" because of it, a tick sent with the page open just before the release still saves, and Settings reads Day 1, Week 1, Week 2, Month 1, Month 2, Month 3, Before start and Day 45. J's Month 1 group opens on 4 January (it opened on 18 January before). | 58, 54 |
| AC-ONB-48 | Given J's list has "Meet your supervisor" twice, as First day (ticked) and as Month 1 (unticked), when HR updates to steps that have it as Month 1 and Day 1, in that order, then the Day 1 one keeps the tick and the Month 1 one stays unticked. | 59, 27 |
| AC-ONB-49 | Given it's 4 January, then J's Home card shows J's unticked Month 1 tasks with the First day and Week 1 ones. On 3 February an unticked Month 1 task reads "Due 3 Feb"; on 4 February "Was due 3 Feb". | 60, 54 |
| AC-ONB-50 | *Part 2.* Given J has unticked own tasks in Week 5 and in Day 36, which both open on 1 February, when it's 07:00 on 1 February, then J gets one notification covering both. | 61, 43 |

**Onboarding inside My training (FB-142).** J has own tasks and onboarding isn't complete.

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-ONB-51 | Given J opens My training, then the tabs are Onboarding, Trainee, Trainer, in that order, and it opens on Onboarding while any of J's own tasks is unticked. Onboarding shows J's own tasks by period and none of HR's; nothing the server sends it contains an HR task. | 62, 64 |
| AC-ONB-52 | Given all of J's own tasks are ticked, when J opens My training, then it opens on Trainee; the Onboarding tab is still there and says "All done. HR will complete your onboarding.". When HR completes J's onboarding, then the tab is gone. | 63 to 65 |
| AC-ONB-53 | Given a staff member with no own tasks, one whose onboarding is complete, or one with a Last Working Day saved, then My training has no Onboarding tab. When they open an address naming the Onboarding tab, then My training opens on Trainee with no error. | 63, 64 |
| AC-ONB-54 | Given J opens the old My onboarding address, or an old notification that linked to it, then My training opens on the Onboarding tab. | 66 |
| AC-ONB-55 | Given J's Home card, when J taps "See all", then My training opens on the Onboarding tab, and Back returns to Home. Opened from a notification, Back returns to where J was. | 67 |
| AC-ONB-56 | Given J has unticked own tasks, when J opens the address naming the Trainee tab, then Trainee opens. Given a manager above J with the HR module opens J's Onboarding tab through J's Home, then they see and may tick J's own tasks, as today; a colleague not above J is refused. | 64, 68 |

## 8. Data, privacy and audit
- **Recorded:** a When for each task, in Settings and in each person's copy. Due dates are worked out, not stored. New: the day
  onboarding was created for someone already on the staff (BR-ONB-14), and which reminders were sent (BR-ONB-44).
- **Who sees it:** §2. Onboarding progress is personal data about a staff member ⚠ (PDPA 2010, to confirm with JPDP guidance):
  each page gets only the list it shows, and a joiner is never sent HR's list.
- **FB-141:** the When becomes a unit and a number; still no dates stored. Existing Whens keep their meaning (BR-ONB-58).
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
| Month 3 ends but tasks are left | They show "After Month 3", with what's overdue. With FB-141: "After ⟨their last period⟩" (BR-ONB-57) |
| HR sets a task to Month 12 and another to Day 365 (FB-141) | Both are due the same day for most start dates; two groups, Month 12 first (BR-ONB-56) |
| Week 3 and Month 1 both open (FB-141) | Two open groups at once, the one due first on top (BR-ONB-55, 56) |
| A leap year inside the first year (FB-141) | Month 12 can end on day 366 (start 1 March 2027 → 29 February 2028). Allowed: months follow the calendar (BR-ONB-7) |
| The joiner opens My training with no tasks of their own (FB-142) | No Onboarding tab; Trainee and Trainer as today (BR-ONB-63) |
| A Last Working Day is saved during onboarding | They drop off Staff Onboarding at once, as today, even before the day itself. A link to their page says "⟨name⟩ is no longer onboarding." |
| HR adds nothing to the list first | An empty HR list offers to set up the tasks from Settings, as today |
| A joiner who holds whole-school HR | Can open HR's page about themselves, as today. My onboarding still shows only their own list |
| A period that starts on a Sunday or public holiday | It still starts, and the reminder still goes out (BR-ONB-5) |
| Two periods starting together (First day and Week 1) | One notification (BR-ONB-43) |

## 12. Open questions
None.

### 12.0 Answered 2026-12-24 (FB-141)
| # | Question | Options | Recommendation | Answer |
|---|---|---|---|---|
| 2 | **Month 1 (FB-141).** Today Month 1 runs from day 15 to the end of the first month, so it didn't overlap Weeks 1 and 2. Now that Week 3, 4… exist, should Month 1 be the whole first month? **No due date moves either way**; only when Month 1 tasks open: from the first day, on Home and in the "a period starts" reminder | (a) Month 1 is the whole first month, from day 1, like every other month; HR uses Week 3 or 4 for "after the first fortnight". (b) Month 1 keeps starting on day 15, as the one exception | **(a).** One rule for every month, and Week 3 / 4 now say "after the first two weeks" exactly. Cost: on the first day the Home card also lists Month 1 tasks; HR can move any it doesn't want there to Week 3 or 4. The main session can count how many saved tasks are Month 1 on production (read-only) before you answer | **(a), the user, 2026-12-24:** "Whole first month" → BR-ONB-54, 58, 60 |
| 3 | **"N days before start" (FB-141).** Should Before start also take a number, e.g. "14 days before start" for the contract or a health check? | (a) No: one Before start, due the day before day 1, as today. (b) Before start N, days 1 to 90 before day 1 | **(a) for now.** Onboarding is often set up only a few days before someone starts, so an earlier date would be overdue at once; HR's tasks are worked before the start anyway. Add (b) later if HR asks | **(a), the user, 2026-12-24:** "No, not for now" → BR-ONB-49 |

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

**FB-141, flexible due times (found 2026-12-24; ADR 0043 needs amending: it fixes the When type):**
- Today: `WHEN_PERIODS` / `When` / `whenProblem` / `MAX_WHEN_DAY` in `services/checklist.logic.ts`; `spanOf`,
  `currentPeriodOf` (`afterMonth3`), `KEY_ORDER` and `keyPlace` in `services/onboardingDates.logic.ts`; on the screen
  `WHEN_CHOICES`, `PERIOD_NAMES`, `dayNumberProblem`, `currentPeriodLabel` in `pages/staffOnboarding/periods.ts` and
  `WhenField` in `pages/ChecklistEditor.tsx` (with the `StepDialog` caveat in ADR 0043, piece 7).
- **Steps key and matching compare meaning, not stored text** (`stepOf`, `sameStep`, the same-When match in
  `onboardingSteps.logic.ts`). If saved `'firstDay'` and a new Day 1 differ in form, every list would look out of date and
  ticks in flight would get `STEPS_CHANGED` at release (BR-ONB-58, AC-ONB-47). Either read old values as the new form
  everywhere, or rewrite Settings and every person's copy in one go.
- **`cleanItem` reads an unknown When as Any time.** After new values are saved, going back to an older version would turn
  Week 6 into Any time on read, and a whole-list save would then lose it. Treat the release as one-way, or say so in the plan.
- Dev data on 2026-12-24: one Week 1 task in HR's Settings list and in one person's copy; no other When saved. Production
  wasn't checked (Q2).
- The dropdown's lines under the field ("Days 1 to 7." etc.) are advice lines under the house rule (README: no advice lines
  under form fields); whether any stays is the designer's. Only BR-ONB-51's reasons are required.

**FB-142, onboarding in My training:** `pages/TeacherMyTrainingPage.tsx` has the Trainee and Trainer tabs (`?tab=`);
`pages/staffOnboarding/TeacherMyOnboardingPage.tsx` is routed at `/teachers/:id/my-onboarding` in `App.tsx` (and in
`TEACHER_SURFACE`). The Home card's "See all", the "finished their checklist" and part 2 links point there today.

## Change log
| Date | Change |
|---|---|
| 2026-12-20 | Written. User: "there are task to be done in e.g. week 1, week 2, or second month"; agreed the design ("ok"), then pages for staff and the pop-up kept for students ("yes go with pages for both, keep popup for student"). Date rules, start-date cases, reminder times and "Complete All Tasks" staying are defaults. "Before start" is proposed (Q1). |
| 2026-12-20 | **"Before start" agreed (Q1).** User: "yes for both". On HR's list only, due the day before the start date. Defaults: for someone already started who is given tasks with "Create Onboarding Tasks" it counts as Any time (the architect's point); Any time tasks aren't on the Home card before the start date. Changed BR-ONB-1, 11, 12, 14, 15, 17, 35; new AC-ONB-36 to 38. |
| 2026-12-20 | **BR-ONB-48 added, as built:** HR's onboarding checklist in Settings is sent only to whole-school HR and admins (`src/tests/integration/security.onboardingLists.test.ts`). |
| 2026-12-24 | **Status brought in line:** part 1 built in v1.265.0, in production since 2026-12-23 (not yet audited rule by rule); part 2 not built. |
| 2026-12-24 | **Flexible due times, Draft (§6.7, FB-141).** User: "can this be made flexible?", chose "Number + unit". New BR-ONB-49 to 61, AC-ONB-39 to 50, Q2 and Q3. BA defaults: Day 1 to 365, Week 1 to 52, Month 1 to 12; Week N = days 7N−6 to 7N; Month N = the Nth month from day 1, Month 1 from day 1 (Q2); Day 1 named "First day", no separate choice; Before start without a number (Q3); one group per When, ties by first opened then Before start, Month, Week, Day; current period "Week N", then "After ⟨last period⟩"; no saved due date changes. BR-ONB-1, 3, 36 and the period table marked as changing. |
| 2026-12-24 | **Flexible due times Agreed (FB-141).** The user answered Q2 (a) "Whole first month": Month 1 runs from day 1, like every other month; and Q3 (a) "No, not for now": Before start takes no number. Sources of BR-ONB-49 and 54 updated; §12 has no open questions. |
| 2026-12-24 | **Onboarding inside My training, Agreed (§6.8, FB-142).** User: "when a onboarding task is created for the staff, it should show under the training"; chose My training, its own tab; the Home card stays. New BR-ONB-62 to 68, AC-ONB-51 to 56. The tab's conditions, the tab it opens on and the redirect came from the main session. BR-ONB-22 marked as changing. |
