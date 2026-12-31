# Staff records — Requirements

- **Status:** **Built, on production since 2026-12-08 (v1.233.1)**, with the gaps and differences in §16.
  Part A: BR-STAFF-1 built. Part B (who a new staff member reports to, BR-STAFF-4 to 17): built v1.232.0. Part C (confirmation
  date and Career History durations, BR-STAFF-19 to 28): built v1.232.0. §14.6 (increment due date): built v1.232.0
  **except the monthly due list (BR-STAFF-35) and the "how many staff" warning (BR-STAFF-33)**. Part D (§15, Seniority wages):
  built v1.232.0. **Not built:** the change log, so BR-STAFF-3, 18
  and 47 (with FB-8). No open questions. **§17 (one Edit page, Personal and Operations together): agreed 2026-12-24;
  released in the 1.268.0 batch** (on the production branch, checked in git 2026-12-30; its rules not audited one by one); the
  Shadowing field on it: built on dev 2026-12-30, not released. **§19 (My icon on the Home identity card): Retired
  2026-12-31 by the user's decision** (FB-156). It had been released in 1.269.0 and is on the test site (1.270.1) and on
  production (1.270.0), checked in git 2026-12-31. Taking it out (BR-STAFF-71 to 73) is **built in 1.270.2** (on dev, not yet committed or released).
- **Owner (business):** HR
- **Last updated:** 2026-12-31

> **Non-negotiables**
> - Contract fields (employment type, working days and hours) are changed only by HR with the person in scope, or an admin.
> - Every staff member reports to a current staff member, except staff in a Management department, who may report to nobody
>   (`org-structure.md` BR-ORG-11). A saved line is **never changed by itself**; a broken one is flagged and HR picks again.
> - A person's **team** is everyone below them in the reporting line (`decisions/0003`). Choosing someone's manager decides
>   who can see their staff records, appraisals, points, training and timetable.
> - **My icon is retired** (§19, 2026-12-31): My Profile offers no icon to pick, and no personal or decorative icon shows
>   on Home.

## 1. Business context and goal
A staff record holds the person's contract terms: position and level, full- or part-time, working days and hours, and how
they're paid. These terms set pay, statutory contributions and profit share. **Goal (Part A):** only HR changes contract
terms, so pay can't be changed from a screen meant for something else (e.g. timetable planning).

**Part B: who a new staff member reports to (user, 2026-12-04: "when adding new staff, must ask user to choose who to
report").** Today none of the three ways of adding staff asks for a manager, so every new joiner starts in **nobody's team**:
their supervisor can't see their onboarding, records, points or timetable, line-scoped appraisal steps have nobody to do
them (only admins), and HR has to remember to open the record later and set it. On the dev data, 4 of the 5 current staff
have no manager and only 1 of them is in Management. **Goal:** every new staff member has a manager from day one, so their
supervisor sees and supports them through onboarding and the first appraisal. Measure: no current staff member outside
Management without a manager (a count HR can see, BR-STAFF-15).

## 2. Actors
| Actor | What they do here |
|---|---|
| HR (HR module, for the staff they look after) | Changes contract fields; sets a staff member's own "Reports to" (`org-structure.md` BR-ORG-11) |
| Whole-school HR (HR module with "See every staff member") | Adds staff: the New staff form, Recruitment → Hire, HR → New Staff → Approve. Chooses who the new person reports to |
| Admin | The same as HR |
| Planner (Tools module; once `operations-planner.md` BR-PLAN-47 is built, the "Plan the timetable" function) | Plans timetables; may change only planning fields (see `operations-planner.md` BR-PLAN-18), never contract fields |
| The chosen manager, and everyone above them | Get the new staff member in their team (`decisions/0003`) |

## 3. Scope
**In (Part B):** asking who a new staff member reports to on all three ways of adding staff; what may be chosen; staff
already on record with no manager; what happens when a manager leaves.
**Out / later:** moving a whole team to a new manager in one step (e.g. a replacement supervisor is hired; Q9). The invite
flow (Settings → Users → Invite): it makes a login, not a staff record, so it doesn't ask. Changing the position rules
(`org-structure.md`).

## 4. User stories
- As whole-school HR, I want to be asked who a new staff member reports to when I add them, so that they're in the right
  team from day one and I don't have to come back to it.
- As a supervisor, I want my new joiner in my team as soon as they're added, so that I can follow their onboarding, give
  points and do their first appraisal.
- As HR, I want to see which staff have no manager or a manager who has left, so that I can fix them in one pass.

## 5. Use cases
### UC-STAFF-1 Choose who a new staff member reports to
Actor: whole-school HR or admin · Where: the New staff form (HR → Staff → Add Teacher), Recruitment → candidate → Confirm &
hire, HR → New Staff → Approve & add to staff.
1. HR fills in the person's details, including their position.
2. The form shows **Reports to**, empty, with the people their position's line suggests ("Their position reports to
   Supervisor: Use <name>, Use <name>"). The list offers only the current staff the rules allow.
3. HR picks a person (or uses a suggestion). For a Management position, HR may pick **Nobody — top of the organisation**.
4. The add button turns on once everything needed, including Reports to, is valid. HR presses it.
5. The staff record is made with the manager set. The new person is in the manager's team at once.
**Alternatives:**
- HR changes the position after choosing → if the chosen person is no longer allowed, the choice stays, is flagged with
  the reason, and the add button turns off until HR picks again (BR-STAFF-9).
- The position's line has nobody in post (e.g. the Supervisor role is vacant) → no suggestion is shown; HR picks from the
  allowed list (e.g. someone in Management).
- The request reaches the server without a valid manager (any route) → refused with the reason; no staff record is made,
  the candidate isn't marked hired, the join request isn't approved (BR-STAFF-12).

### UC-STAFF-2 Fix staff with no manager, or whose manager has left
Actor: HR · 1. HR filters the staff list to "Needs a manager". 2. Opens each record; Reports to shows why. 3. Picks a
current manager and saves. (BR-STAFF-15, 16.)

## 6. Business rules
| ID | Rule | Source |
|---|---|---|
| BR-STAFF-1 | A staff member's **employment type (full- or part-time)** can be changed only by HR with that person in scope, or an admin. It's a contract term, and part-time weights profit share, so changing it changes pay. Anyone else is refused, and nothing changes. **Built; on production.** | Security fix found in architecture review, recorded at the user's request 2026-11-30 |
| BR-STAFF-2 | A staff member's **working days and hours** follow the same rule (`operations-planner.md` BR-PLAN-31). | User 2026-11-30 |
| BR-STAFF-3 | **Every change to a staff member's employment type is logged** in the same change log as working days and hours (`operations-planner.md` BR-PLAN-33): whose record, who changed it, when (Malaysia time), and the value before and after. Entries can't be edited or deleted. Only HR and admins can read the log. **Agreed, not built** (built with the log, FB-8). | User 2026-11-30 |
| BR-STAFF-4 | **Every way of adding a staff member asks who they report to:** the New staff form, Recruitment → Confirm & hire, and HR → New Staff → Approve & add to staff. A staff record can't be made without an answer. | User 2026-12-04 |
| BR-STAFF-5 | The answer is a **person** (a current staff member), or **Nobody — top of the organisation** where BR-STAFF-7 allows it. Not a position. | User 2026-12-04 (Q1 a) |
| BR-STAFF-6 | Who may be chosen follows the person rule already used on the staff record (`org-structure.md` BR-ORG-11), checked against the position chosen on the same form: someone in a position above theirs in its line; if that position has no line yet, someone higher-ranked in its department, or anyone in a Management department. | As built (BR-ORG-11) |
| BR-STAFF-7 | **Nobody** may be chosen only for a position in a Management department, and only on purpose: the field starts empty, never on Nobody. While **no department is marked Management**, Nobody can't be chosen for anyone, and the form says "Mark your Management department in Settings → Departments first." | As built (who); on purpose and the message: user 2026-12-04 (Q2 a) |
| BR-STAFF-8 | The form **suggests** the people holding the nearest position above in the line, each one click to use. A suggestion is never filled in by itself, even when there's only one. | As built on the staff record; for adding, user 2026-12-04 (Q3, as recommended) |
| BR-STAFF-9 | The add button stays **off until Reports to is answered and allowed**, saying why. If the position is changed after a manager was chosen and the choice is no longer allowed, the choice is kept and flagged with the reason; it's never cleared by itself. | App-wide rules (disable until valid; never change what the user chose) |
| BR-STAFF-10 | The chosen manager must be a **current** staff member: not someone whose resignation date is today or earlier, and not a removed record. | As built in the list only; server check agreed 2026-12-04 (with the recommendations) |
| BR-STAFF-11 | A person never reports to themselves, nor in a loop (to someone who already reports to them, directly or further down). A new person has nobody below them, so this can't happen on adding, but the same check runs. | As built (staff record edit) |
| BR-STAFF-12 | The rules are checked on the server on **every** route that makes a staff record, not only on the screen (`decisions/0004`). A request without a valid answer is refused with the reason, and nothing is made: no staff record, the candidate stays at Offer sent, the join request stays pending. | Agreed 2026-12-04; follows `decisions/0004` |
| BR-STAFF-13 | A staff member **with no position** (allowed: not everyone has one; e.g. HR without "See pay & salaries" can't set a position on the New staff form) may report to **any current staff member** (BR-STAFF-10, 11 still apply), and may not report to nobody. The same rule applies when their record is edited (one rule). **This widens `org-structure.md` BR-ORG-11**, which as built allows only someone in a Management department. | User 2026-12-04 (Q4) |
| BR-STAFF-14 | **Staff already on record with no manager** (outside Management) aren't filled in by themselves. Their record already won't save until Reports to is chosen (as built). | As built |
| BR-STAFF-15 | The HR staff list shows **Needs a manager** on each current staff member who has no manager (outside Management) or whose manager has left (BR-STAFF-16), with a count and a filter. | User 2026-12-04 (Q5, as recommended) |
| BR-STAFF-16 | **When a manager leaves** (their resignation date has passed, or the record is removed), the people reporting to them keep the saved line (never moved by themselves; their manager's manager still has them in team through the chain). The line shows **Needs changing — <name> has left**; their record won't save until a current manager is chosen. When HR saves a resignation date for someone with direct reports, HR is told how many and who, and may carry on. | User 2026-12-04 (Q6 a) |
| BR-STAFF-17 | Choosing a manager **changes no rule** of what the line does (`decisions/0003`): from the moment the record is made, the new person is in the team of their manager and everyone above, for staff records (with the HR module), onboarding, points, training, career, the staff timetable, and appraisal steps scoped to the line. | As built (`decisions/0003`) |
| BR-STAFF-18 | **Every change to a person's Reports to is logged** in the staff change log (BR-STAFF-3): whose record, who changed it, when (Malaysia time), the manager before and after. Setting it when the person is added counts as a change. Only HR and admins can read it. **Agreed, built later with the log (FB-8)**; not needed for BR-STAFF-4 to 17. | User 2026-12-04 (Q7, as recommended) |

## 7. Acceptance criteria
Example: Management (marked Management; Principal); Academic (head Supervisor, reports to Principal; Junior EI reports to Supervisor); Support
Team (no head; Admin reports to Principal). Staff: P (Principal), S1 and S2 (Supervisor), L (Supervisor, resignation date
last month).

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-STAFF-1 | Given a user without HR access to a staff member (e.g. Tools only), when they send a change to that person's employment type by any route, then it's refused with the reason and nothing changes. | 1 |
| AC-STAFF-2 | Given HR with that person in scope, or an admin, when they change the employment type, then it's saved. Re-sending the unchanged value is never refused. | 1 |
| AC-STAFF-3 | Given HR changes a staff member from full-time to part-time, then one log entry records the person, the HR user, the date and time, "full-time" before and "part-time" after. HR and admins can read it; the staff member and anyone else can't. | 3 |
| AC-STAFF-4 | Given whole-school HR on the New staff form, Confirm & hire, or Approve & add to staff, when they open it, then Reports to is shown, empty, and the add button is off until it's answered. | 4, 7, 9 |
| AC-STAFF-5 | Given a new Junior EI, when HR opens Reports to, then S1, S2 and P are offered (everyone above in the line), S1 and S2 are suggested ("Use S1", "Use S2", the nearest position above); L isn't offered; Nobody isn't offered. Choosing S1 and adding makes the record with S1 as manager. | 5, 6, 8, 10 |
| AC-STAFF-6 | Given a new Principal, when HR opens Reports to, then Nobody — top of the organisation is offered but not pre-selected; choosing it and adding succeeds. | 7 |
| AC-STAFF-7 | Given HR chose S1 for a new Junior EI, when HR changes the position to Admin, then S1 stays shown, flagged with the reason ("They report to someone in a position above theirs: Principal."), and the add button is off until HR picks P. | 6, 9 |
| AC-STAFF-8 | Given any of the three routes, when a request is sent with no manager, a manager the rules don't allow, L (left), or a staff id that doesn't exist, then it's refused with the reason; no staff record is made; the candidate stays at Offer sent; the join request stays pending. | 10, 12 |
| AC-STAFF-9 | Given a new Junior EI added with S1 as manager, when S1 signs in straight after, then the new person is in S1's team (staff record if S1 has the HR module, onboarding, points, timetable) and in the team of whoever S1 reports to. | 17 |
| AC-STAFF-10 | Given a new staff member with no position, when HR opens Reports to, then every current staff member is offered (e.g. S1, S2, P), L isn't, and Nobody isn't. Choosing S1 and adding succeeds. The same holds when an existing staff member with no position is edited. | 10, 13 |
| AC-STAFF-11 | Given a current Junior EI with no manager, when HR opens their record and changes only their phone, then Save is off until Reports to is chosen, with "Choose who they report to". | 14 |
| AC-STAFF-12 | Given three current staff outside Management with no manager and one whose manager is L, when HR opens the staff list, then all four show Needs a manager, the count says 4, and the filter lists exactly them. P (Management, reports to nobody) isn't flagged. | 15, 16 |
| AC-STAFF-13 | Given S1 has two direct reports, when HR saves a resignation date for S1, then HR is told "2 staff report to S1" with their names; the save goes ahead; their saved line is unchanged. Once the date has passed, both show Needs changing — S1 has left. | 16 |
| AC-STAFF-14 | Given no department is marked Management, when HR adds a new Principal, then Nobody isn't offered and the form says "Mark your Management department in Settings → Departments first."; once Management is marked, Nobody is offered. | 7 |
| AC-STAFF-15 | *(With FB-8.)* Given HR adds a staff member reporting to S1, then later changes it to S2, then the log has two entries (none → S1, S1 → S2) with who and when; HR and admins can read them, nobody else. | 18 |

## 8. Data, privacy and audit
Contract fields are staff personal data (PDPA ⚠) and some set pay. Changes to working days, hours and employment type go to
one change log (BR-PLAN-33, BR-STAFF-3; agreed, not built). Only HR and admins can read it.

**Reports to** decides who may see a staff member's personal records (phone, date of birth, appraisals, points; pay only with
"See pay & salaries"). Choosing a manager is choosing who sees this person's data, so it's a purpose-limited access decision
under PDPA ⚠ (principle of limited disclosure; to confirm with JPDP guidance). Today changes to it aren't logged; they will be, with the change log (BR-STAFF-18, FB-8).

## 9. Notifications and reports
- No notification: the manager isn't told by a bell when someone joins their team (user 2026-12-04, Q8).
- The staff list count of Needs a manager (BR-STAFF-15) is the progress measure.

## 10. Non-functional needs
The same rules on the screen and on the server, by every route (`decisions/0004`). The manager list is short (current staff
only), sorted A to Z, searchable when long.

## 11. Edge cases
- **Join date in the future** (hired in November, starts in January): the manager is chosen now; the person is in the team
  from when the record is made. A manager due to leave before the joiner starts is allowed (Q6 covers the warning on leaving).
- **The first staff member of a new school:** nobody to choose, so it must be a Management position reporting to Nobody.
- **No department marked Management:** under BR-ORG-11 as built, **nobody may report to nobody**, so the top person can't
  be added (or saved) at all. Today's edit form has the same gap. Decided (Q2 a): the form says to mark the Management
  department first (BR-STAFF-7); it's a one-time setup.
- **The owner with an admin account only** (no staff record) can't be chosen; the top staff member reports to Nobody.
- **Hiring a replacement supervisor:** the new supervisor's team is empty until HR moves each person to them (Q9, later).
- **Promotion to another position** (career record): today it doesn't re-check the manager; the record shows the flag
  the next time it's opened (BR-ORG-11, BR-STAFF-14).
- **A manager on leave** isn't a leaver: the line stays and nothing is flagged.

## 12. Open questions
| # | Question | Options | Recommendation | Answer (date) |
|---|---|---|---|---|
| 1 | Is "choose who to report" a person or a position? | (a) a person; (b) a position; (c) the position's default with an override | **(a) a person**, with the position's people as suggestions. A person's team is worked out from people (`decisions/0003`); positions already have their line in Settings → Positions, and two people in one position (two Supervisors) need different teams. | **(a) a person** — user, 2026-12-04 → BR-STAFF-5 |
| 2 | For a Management position, is "Nobody" a deliberate choice, and what if no department is marked Management? | (a) deliberate, field starts empty; when no Management department is marked, the form says "Mark your Management department in Settings → Departments first"; (b) start on Nobody for Management positions; (c) while no Management is marked, allow Nobody for anyone | **(a).** It keeps the rule one rule and the setup is one tick, once. (c) would let every school skip the rule. | **(a)** — user, 2026-12-04 → BR-STAFF-7 |
| 3 | Pre-fill when the position's line gives exactly one person? | Pre-fill · suggest only | **Suggest only, one click** (the staff record works this way today). You asked for the person to be asked; a silent pre-fill gets accepted without a look. | **Suggest only** — taken as recommended, 2026-12-04 → BR-STAFF-8 |
| 4 | A new staff member with no position may today report only to someone in Management. Widen it? | (a) leave as built; (b) any current staff member | **(b) any current staff member**: with no position there's no rank or department to check, and a helper with no position is often managed by a supervisor, not Management. Also consider whether the New staff form should require a position. | **(b) any current staff member** — user, 2026-12-04 → BR-STAFF-13. Requiring a position on the New staff form wasn't taken up |
| 5 | Existing staff with no manager: flag them on the staff list with a count and filter, or leave as built (they're asked only when their record is next saved)? | Flag · leave | **Flag** (BR-STAFF-15). Until fixed, their supervisor sees nobody; on the dev data that's most staff. No automatic fill. | **Flag, count and filter** — taken as recommended, 2026-12-04 → BR-STAFF-15 |
| 6 | When a manager leaves: flag their reports and warn when the resignation date is saved? | (a) flag + warn (BR-STAFF-16); (b) move them to the leaver's manager by itself; (c) nothing (as today) | **(a).** Never move people by themselves (same as `org-structure.md` BR-ORG-5); the leaver's manager keeps them in team through the chain meanwhile, so nothing is lost. | **(a)** — user, 2026-12-04 → BR-STAFF-16 |
| 7 | Log every change to a person's Reports to (who, when, before, after)? | Yes, in the staff change log (FB-8) · no | **Yes, with FB-8.** It decides who sees personal data. Not needed to build this. | **Yes, with FB-8 (later)** — taken as recommended, 2026-12-04 → BR-STAFF-18 |
| 8 | Tell the chosen manager by a bell when a new person joins their team? | Yes · no | **No for now.** Small; add if supervisors ask. | **No** — taken as recommended, 2026-12-04 (§9) |
| 9 | Later: "Move team to…" on a staff record (move all direct reports of a leaver or to a new supervisor in one step)? | Backlog · no | **Backlog** (FB-26 notes). | **Backlog, later** — taken as recommended, 2026-12-04 (FB-26 notes) |

## 13. Implementation notes (for developers)
- Part A: `HR_ONLY_TEACHER_FIELDS` in `controllers/planner.controller.ts` (`employmentType`, and the working-hours fields);
  the check is in `PUT /api/planner/teachers/:id`. Part-time weighting: `services/payroll.service.ts`.
- **How it worked before Part B (2026-12-04, kept for the record; now `reportsTo.service.ts` and `reportsToProblem()`, ADR 0027):**
  - A person's manager is `Teacher.reportsToTeacherId` (per person, set by HR), suggested from the position's
    `Position.reportsToPositionId` (`decisions/0003`). Rule: `personReportsToProblem()` in `services/orgStructure.logic.ts`
    and its twin in `kindercore-frontend/src/pages/settings/orgStructure.ts`; self / loop / exists check:
    `reportsToProblem()` in `controllers/planner.controller.ts` (edit only). Suggestions: `suggestedManagers()`.
  - The three ways of adding staff, all whole-school HR (`wholeSchoolHr()`): `POST /api/planner/teachers` (`createTeacher`,
    from `/teachers/new`, `EditTeacherPage.tsx`, where the Reporting card is hidden with `!isNew` and `reportsToTeacherId`
    isn't sent); `POST /api/candidates/:id/hire` and `POST /api/staff-joins/:id/approve`, both through
    `createStaffRecord()` in `services/staffRecord.service.ts` and the shared `HireDetailsModal.tsx` (no Reports to). None
    accepts `reportsToTeacherId`.
  - Left managers are filtered out of the picker in the browser only; the server doesn't check a manager is current.
  - `atTop()` in `services/appraisalRuns.service.ts` treats a person with no manager as top of the line, so they may sign off
    an appraisal they scored. A missing manager therefore also loosens appraisal sign-off.
  - The line is read by `teamOf()` / `managerChainOf()`: `performanceScope.service.ts` (HR scope), `teamAccess.middleware.ts`
    (points, career, missions, onboarding, allowances, SOP observations, pay pools, staff timetable), appraisal runs, and
    Settings → Org chart.

## 14. Part C — Confirmation date, durations in Career History, seniority wages increment due date
User, 2026-12-04: "in the staff allow to add confirmation date. in the career history, show the confirmation date, and show
the duration between each 2 dot".

### 14.1 Context
In Malaysia, a new staff member usually starts on **probation** (commonly 3 or 6 months, sometimes extended) and is then
**confirmed** in post (made permanent), usually by a letter ⚠ (practice; the Employment Act 1955 sets no probation period,
it's a contract term, and probationers keep their statutory rights; to confirm with the user / the school's contracts). HR
needs the date on record, and wants to see someone's path at a glance: when they joined, were confirmed and moved up, and
how long each step took.

**Today (2026-12-04):**
- No probation or confirmation field anywhere in KinderCore.
- **Join Date** is on Personal → Employment (with Status, Type, Last Working Day); changed only by HR with the person in
  scope, or an admin (BR-STAFF-1's rule; the field is HR-only on the server).
- **Career History** (Career tab of the staff record) is a timeline of **career records**, each a position, a level, an
  effective date and a note, newest first; the newest is marked **Current**, a change of position has a gold dot, a level
  change a plain one. The first record is made at the join date. Adding one needs whole-school HR or HR for the team with
  "See pay & salaries"; changing or deleting one needs whole-school HR with pay. Staff don't see their history in the app.
- **View Progression** opens the career page (`/teachers/:id/career`): the career ladder, missions and the promotion
  readiness checks (required missions, average appraisal, supervisor approval). It doesn't show the history or dates, so
  this change doesn't touch it.
- Years of service (Pay hub tenure, loyalty benefits) count from the Join Date, shown as "1 yr 2 mo" / "3 mo".

### 14.2 Business rules
| ID | Rule | Source |
|---|---|---|
| BR-STAFF-19 | A staff record may hold a **Confirmation date**: the day the staff member was confirmed in post (end of probation). It's optional; blank means not confirmed yet (or not recorded). | User 2026-12-04 |
| BR-STAFF-20 | It's set and changed on Personal → Employment, next to Join Date, and may be cleared. Who may see and change it is the same as Join Date: HR with the person in scope, or an admin. Anyone else sending a change is refused. | User 2026-12-04; same as Join Date (as built) |
| BR-STAFF-21 | It can't be **before the Join Date** or **after the Last Working Day**. If the Join Date or Last Working Day is later changed so the saved confirmation date breaks this, it's kept, flagged with the reason, and Save waits until one of them is fixed; it's never changed or cleared by itself. Checked on the server too. | Agreed 2026-12-04 (with the recommendations); app-wide "never change what the user typed" rule |
| BR-STAFF-22 | It can't be in the future: today or earlier (it records a fact). | User 2026-12-04 (C1) |
| BR-STAFF-23 | ~~Quick picks "3 months after joining" / "6 months after joining"~~ **Removed 2026-12-04 (user, C2):** no quick-fill buttons; HR types the date. Nothing is pre-filled. | User 2026-12-04 (C2) |
| BR-STAFF-24 | Career History shows a **Confirmed** dot on the confirmation date, placed by date among the career records, with its own look (a check mark; no position or level). It's never the Current dot. It isn't a career record: it's changed only through the Employment card, so it has no edit or delete in the history. On the same day as a career record, Confirmed sits above it (after it). | User 2026-12-04 (C3, as recommended) |
| BR-STAFF-25 | Between **every two neighbouring dots** (career records and Confirmed alike), the line shows the time between their dates. | User 2026-12-04 |
| BR-STAFF-26 | The time is counted in **completed calendar months**: under 1 month in days ("Same day", "1 day", "12 days"); under 1 year in months ("3 mo"); otherwise years and months ("1 yr 2 mo", "2 yr"). 14 January to 13 April is "2 mo". | User 2026-12-04 (C4); words as the app's tenure ("1 yr 2 mo") |
| BR-STAFF-27 | The newest dot also shows the time from its date **to today** ("8 mo so far"); for someone who has left, to their Last Working Day ("8 mo, until leaving"). A dot dated in the future (a promotion set ahead) shows "Starts in 12 days" instead. | User 2026-12-04 (C5) |
| BR-STAFF-28 | The confirmation date **changes nothing else**, except that it may set when the next **seniority wages increment** is due (§14.6): pay, profit share, points, appraisals, leave, years of service (still from the Join Date) and the career readiness checks stay as they are. | User 2026-12-04 (C6: "confirm does not change everything, but there's a yearly increment based on confirmation date") |

### 14.3 Acceptance criteria
Example: joined 2 January 2025 as Junior EI level 0; level 1 on 2 July 2025; Senior EI on 14 April 2026; today 4 December 2026.

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-STAFF-16 | Given HR with the person in scope, when they set the confirmation date to 2 April 2025 and save, then it's saved and shown on Employment. A Tools-only user sending a change is refused and nothing changes. | 19, 20 |
| AC-STAFF-17 | Given Join Date 2 January 2025, when HR enters 31 December 2024, or a date after the Last Working Day, or tomorrow, then Save is off with the reason; sent to the server anyway, it's refused. | 21, 22 |
| AC-STAFF-18 | Given a saved confirmation date of 2 April 2025, when HR moves the Join Date to 1 May 2025, then the confirmation date stays 2 April 2025, is flagged, and Save is off until one is fixed. | 21 |
| AC-STAFF-19 | Given a blank confirmation date, when HR opens Employment, then the field is empty and there are no quick-fill buttons; HR types the date. | 23 |
| AC-STAFF-20 | Given the example confirmed on 2 April 2025, when HR opens Career History, then it shows, newest first: Senior EI (Current) 14 Apr 2026 · "9 mo" · level 1 2 Jul 2025 · "3 mo" · Confirmed 2 Apr 2025 · "3 mo" · Junior EI 2 Jan 2025; and "7 mo so far" on Senior EI. Confirmed has no edit or delete. | 24, 25, 26, 27 |
| AC-STAFF-21 | Given two career records on 13 and 14 April 2025, then the line between them reads "1 day"; on the same date, "Same day". | 26 |
| AC-STAFF-22 | Given a staff member with no confirmation date, then Career History shows no Confirmed dot and the durations run between the career records only. | 24, 25 |
| AC-STAFF-23 | Given a confirmation date is set, then pay, profit share, points, appraisal schedules and years of service are the same as before it was set. | 28 |

### 14.4 Data, privacy and edge cases
- One new date on the staff record. Existing staff start blank; HR fills it in from their letters; nothing is worked out.
- Staff personal data (PDPA ⚠); seen only by those who see the Join Date. Changes logged with the staff change log
  (FB-8), later (C7).
- **Probation extended:** the confirmation date is simply later; the extension itself isn't recorded (a probation end date and reminder is a later idea, FB-27 note).
- **Rejoined staff** (left and came back on the same record): one confirmation date only; out of scope.
- **Dev data:** 5 of 30 career records are dated before the person's Join Date; their durations still show, but the
  history can look odd (records before joining). Worth a data check; not changed by this.

### 14.5 Open questions
| # | Question | Options | Recommendation | Answer (date) |
|---|---|---|---|---|
| C1 | May the confirmation date be in the future (letter issued ahead)? | No · yes, shown as "Confirmation due" | **No.** It records a fact. A probation end date with a reminder to HR is a separate, useful idea (backlog FB-27 note). | **No** (today or earlier) — user, 2026-12-04 → BR-STAFF-22 |
| C2 | Which probation lengths should the quick picks offer? | 3 and 6 months · your school's own · none | **3 and 6 months** (common Malaysian practice ⚠). If all your contracts use one length, say which. Later idea: record the probation end date and remind HR / the manager before it ends, with a probation review. | **None: no quick-fill buttons**, HR types the date — user, 2026-12-04 → BR-STAFF-23 removed |
| C3 | Confirmed as its own dot in the history? | Own dot · a tag on the nearest record | **Own dot**, placed by date (you asked for it in the history). | **Own dot** — taken as recommended, 2026-12-04 |
| C4 | Durations: completed months (rounded down), days under a month? | Completed months · rounded months | **Completed months**, how HR counts service. (The app's tenure figure rounds today; the difference is at most a month.) | **Completed months** — user, 2026-12-04 |
| C5 | Show "so far" on the newest dot? | Yes · no | **Yes**; to the Last Working Day for leavers. | **Yes**, to the Last Working Day for leavers — user, 2026-12-04 |
| C6 | Does confirmation change anything else (e.g. leave, medical benefits, points, appraisal) in your schools' policy? | Nothing · name what | **Nothing for now.** If your policy ties a benefit to confirmation, name it and it becomes its own requirement. Statutory leave counts from the start of employment, not confirmation ⚠ (Employment Act; to confirm). | **Nothing, except a yearly increment based on the confirmation date** — user, 2026-12-04 → §14.6 |
| C7 | Log changes to the confirmation date (who, when, before, after) with the staff change log? | Yes, with FB-8 · no | **Yes, with FB-8** (it's an employment status); not needed to build this. | **Yes, with FB-8 (later)** — taken as recommended, 2026-12-04 |

### 14.6 Seniority wages increment due date (agreed 2026-12-04; built v1.232.0 except BR-STAFF-35 and part of 33)
User, 2026-12-04: "confirm does not change everything, but there's a yearly increment based on confirmation date"; and "keep
the duration of increment flexible, e.g. 2/3/4 months of confirmation date/join date".

**Today:** KinderCore has **no increment** of any kind: no increment field, schedule, annual review or reminder. Pay is one of:
- **formula:** the position's basic salary + the Level Incentive Matrix amount for the person's level (Settings → Employee
  Salary) + allowances. Payroll reads the position and level **as of each month** from Career History, so a raise given
  as a career record at the next level, dated when it starts, keeps the pay history right. (All 5 current dev staff.)
- **fixed** or **hourly:** one amount on the staff record with **no history**; changing it changes past months' figures too.
- Allowances: one current amount each, no history.

**Design (agreed):** an increment raises the person's **Seniority wages** allowance (§15); basic pay never changes. One school-wide setting says when increments fall due; the app only **says when** one is due. HR
decides and records it (§15); the app never changes pay by itself.

| ID | Rule | Source |
|---|---|---|
| BR-STAFF-29 | A school-wide **Seniority wages increment** setting (in Settings, beside Employee Salary) has two parts: **counts from** (the Confirmation date or the Join Date) and **first increment** (a number of months after that date, 0 to 24). Never hard-coded; no starting value is assumed for a school: until it's set, no increment dates show. | User 2026-12-04 ("keep the duration … flexible"; I1 a) |
| BR-STAFF-30 | A staff member's **first seniority wages increment** is due that many months after their counted date; **then every 12 months** after the first. A date that doesn't exist in the month (e.g. 30 November + 3 months) falls on the month's last day. | User 2026-12-04 ("yearly"; I2 a) |
| BR-STAFF-31 | When the setting counts from the Confirmation date and a staff member has none, **no increment is due**: their record shows "Not due — no confirmation date". It never falls back to the Join Date. | User 2026-12-04 (I3, as recommended) |
| BR-STAFF-32 | No increment is due after the Last Working Day. | Agreed 2026-12-04 (with the recommendations) |
| BR-STAFF-33 | Due dates are **worked out** from the current setting and dates, never stored, so changing the setting, the Confirmation date or the Join Date moves them at once. Saving a change to the setting says so first ("This changes the next increment date for 14 staff"). | Agreed 2026-12-04 (with the recommendations) **The count before saving isn't built (§16)** |
| BR-STAFF-34 | The staff record's **Salary tab** shows "Next seniority wages increment due: 13 January 2027" and the basis ("3 months after confirmation, then yearly"). | User 2026-12-04 (I5) |
| BR-STAFF-35 | A **Seniority wages due** list for HR shows, for a chosen month (this month first), each current staff member due, with their due date, position and level, the date of their latest career record, and **At top level** when their position has no higher level in the matrix. Staff with no confirmation date (BR-STAFF-31) are listed apart so HR can fill them in. | User 2026-12-04 (I5) **Not built (§16)** |
| BR-STAFF-36 | The app **never gives an increment by itself**. An increment is an RM amount HR records that raises the person's **Seniority wages** allowance (§15, Draft); basic pay never changes. The app doesn't track whether one was given or skipped for a year. | User 2026-12-04 (I4, corrected the same day: "The increment is actually an allowance … called seniority wages"; I7, as recommended) |
| BR-STAFF-37 | Increment dates and the list are seen only by those who see pay: "See pay & salaries" for staff in their scope, and admins. Staff don't see their own (not in the staff Pay hub). The setting is changed by whoever may change Settings → Employee Salary. | User 2026-12-04 (I6, as recommended); same as pay (as built) |

**Acceptance criteria.** Setting: counts from Confirmation date, first increment 3 months. A confirmed
13 October 2025; B joined 2 June 2025, no confirmation date; today 4 December 2026.

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-STAFF-24 | A's Salary tab shows "Next seniority wages increment due: 13 January 2027" (first was 13 January 2026), "3 months after confirmation, then yearly". | 29, 30, 34 |
| AC-STAFF-25 | B's Salary tab shows "Not due — no confirmation date"; B isn't in January 2027's list of staff due, but is in its "No confirmation date" part. | 31, 35 |
| AC-STAFF-26 | When the setting changes to counts from Join Date, 12 months, then B shows "Next seniority wages increment due: 2 June 2027", and saving the setting first said how many staff it changes. | 29, 33 |
| AC-STAFF-27 | Confirmed 30 November 2025 with 3 months → first due 28 February 2026. | 30 |
| AC-STAFF-28 | A with Last Working Day 31 December 2026 shows no next increment; isn't in January 2027's list. | 32 |
| AC-STAFF-29 | A user without "See pay & salaries", and A herself, can't see A's increment date or the list, by any route. | 37 |
| AC-STAFF-30 | Nothing about A's pay, level or career records changes on or after a due date unless HR changes it. | 36 |

**Conflict check (gamified Pay hub, user rule from 2026-05-15):** the HR compensation page (`/teachers/:id/compensation`),
the old staff pay pages and their shared data layer must stay **untouched**. So the due date goes on the staff record's
Salary tab and the new HR list only, worked out separately, never on the compensation page; and it isn't shown in the
staff Pay hub (BR-STAFF-37), which also keeps the hub's "honest money only" rule (a due date isn't a promised amount).

**Risk (no longer applies to increments, §15: they never change basic, fixed amounts or rates):** fixed- and hourly-paid staff's amounts have no history, so changing them rewrites their past months'
staff cost (already true of any change today). For the architect / `KNOWN-DEBT.md`; no dev staff are on them now.

**Questions (increment), all answered**
| # | Question | Options | Recommendation | Answer (date) |
|---|---|---|---|---|
| I1 | One setting for the whole school, or by position, or with a per-person override? | (a) school-wide; (b) per position; (c) school-wide + per-person override | **(a)** One contract policy for the group, kept in one place. (b) is a table nobody keeps current; add (c) later only if some contracts really differ. | **(a) school-wide** — user, 2026-12-04 |
| I2 | "2/3/4 months of confirmation date": is the **first** increment due N months after the date and then yearly, or each **anniversary** plus N months? | (a) first N months after, then every 12 months; (b) anniversary + N months | **(a)**, with 0 to 24 months allowed, so (b) is still possible (e.g. 15 = first anniversary + 3 months). | **(a)** — user, 2026-12-04 |
| I3 | Counting from confirmation, and a staff member has no confirmation date? | (a) not due, flagged; (b) fall back to the Join Date | **(a)**: someone not confirmed is usually still on probation and not due; the list shows them so HR can fill the date. | **(a)** — taken as recommended, 2026-12-04 |
| I4 | What is a yearly increment in your schools? | (a) one level up (Level Incentive Matrix); (b) an RM amount on basic; (c) either, HR's call | Tell us. If **(a)**, HR's career record at the next level already keeps pay history right. If (b), basic pay is per position today, so a per-person increment needs a new pay part, its own requirement. | ~~(b) an RM amount on basic~~ corrected by the user the same day: **an allowance, Seniority wages; basic never changes** — user, 2026-12-04 → §15 (Draft) |
| I5 | What should the app do? | Salary tab date + HR monthly list; also a bell / reminder to HR at the start of each month | **Date + list now**; a reminder later if HR asks. | **Salary tab date + HR monthly list** — user, 2026-12-04 |
| I6 | Should staff see their own next increment date (staff Pay hub)? | No · yes | **No** for now: it reads as a promise of more pay, and the amount is HR's decision. | **No** — taken as recommended, 2026-12-04 |
| I7 | Should the app record that an increment was given (or skipped, e.g. after a poor appraisal) for the year? | Not now · yes | **Not now**; the list shows the latest career record date as the hint. A later "given / skipped with reason" record is possible. | **Not now** — taken as recommended, 2026-12-04 |

### 14.7 Implementation notes
- Join Date is `Teacher.createdAt` (HR-only field list `HR_ONLY_TEACHER_FIELDS`, `controllers/planner.controller.ts`); the
  Employment card is in `EditTeacherPage.tsx` (Personal tab). The new date belongs on `Teacher`, in the same HR-only list.
- Career records: `CareerRecord` (`positionId`, `level`, `effectiveDate`, `notes`); routes in `routes/career.routes.ts`
  (read `selfOrTeam`, add `teamPay`, change / delete `wholeSchoolHr` + `payrollAccess`). Timeline: Career tab of
  `EditTeacherPage.tsx`. The Confirmed dot is drawn from the staff record, not stored as a career record (BR-STAFF-24).
- Tenure wording: `formatService()` in `kindercore-frontend/src/utils/serviceYears.ts` (rounds months); durations here count completed months (BR-STAFF-26), so a new shared helper.
- Seniority wages increment (§14.6): no increment code exists. Pay: `services/payroll.service.ts` (position + level as of the month from `CareerRecord`; `fixedSalaryAmount` / `hourlyRate` current only); matrix `LevelIncentive`; Salary tab in `EditTeacherPage.tsx` (shown with "See pay & salaries"). Don't touch `TeacherCompensationPage.tsx`, the legacy `TeacherMy*` pay pages or `useCompensationData` (user rule).

## 15. Part D — Seniority wages (agreed 2026-12-04; built v1.232.0, differences in §16)
User, 2026-12-04: "The increment is actually an allowance. Meaning basic not changed. It's always fixed. The increment is
called seniority wages." Earlier (I4) the user called it "an RM amount on basic"; this replaces that: **basic pay never
changes**. Each yearly increment (§14.6) raises a per-person allowance, **Seniority wages**.

### 15.1 Today
- A person's monthly pay is worked out, never stored: **formula** = position basic + the Level Incentive Matrix amount
  (both as of the month, from Career History) + allowances; **fixed** = one amount + allowances; **hourly** = rate × planned
  monthly hours + allowances.
- **Allowances** are a school-wide list of types in Settings (e.g. Attendance, KPI, Level, Other, with sub-types such as
  Qualification, Training Completion, First Aid; some marked Guaranteed), and **one current RM-a-month amount per person per
  type**, set on the Salary tab. They have **no history**: changing one changes past months' figures too. **Level
  Allowance** is already a type the app fills in by itself (from the matrix), read-only on the person, so a system-managed
  allowance type exists as a pattern.
- **There are no payslips.** "Payroll" is the monthly staff-cost figure (per person and total) with the employer's EPF /
  SOCSO / EIS worked out on the whole monthly pay, **allowances included**; used by Finance and Analysis.
- The HR compensation page and the staff Pay hub list a person's allowances **as the server sends them** (name, amount,
  icon, Guaranteed) in the salary breakdown. Profit-share weight comes from position and level, not pay.

### 15.2 Business rules
| ID | Rule | Source |
|---|---|---|
| BR-STAFF-38 | **Basic pay never changes** because of an increment. A yearly increment raises the person's **Seniority wages**, an allowance. | User 2026-12-04 |
| BR-STAFF-39 | **Seniority wages** is a built-in allowance type, made by the app and known by a marker (not its name): it can't be deleted, it's top-level and Guaranteed, and its amount on a person is **never typed** on the allowances list; it's worked out from their increments (BR-STAFF-40). | Agreed 2026-12-04 (with the recommendations); follows the Level Allowance and built-in-by-marker patterns (`decisions/0020`) |
| BR-STAFF-40 | A **seniority wages increment** is a dated record on a staff member: an RM amount (a month; for hourly staff, an hour, BR-STAFF-42; more than 0, up to 2 decimals), an effective date, an optional note, and who recorded it and when. A person's Seniority wages for a month = **the sum of their increments effective in or before that month**. An increment counts for the whole month it starts in (no part-month), as a career record does. | User 2026-12-04 (dated records); month rule agreed with the recommendations |
| BR-STAFF-41 | Because increments are dated, **past months never change** when one is recorded with today's or a later date. A later effective date shows "Starts 1 January 2027" and counts from that month in forecasts. | Agreed 2026-12-04 (with the recommendations) |
| BR-STAFF-42 | It applies to **every pay type**: formula, fixed and hourly. For **hourly** staff, Seniority wages is a **seniority allowance per hour**: an RM amount per hour, separate from their basic hourly rate, which never changes. A month's Seniority wages for them = the month's hours × the sum of their per-hour increments effective that month. The hours are the same monthly hours their hourly pay uses (today the planned hours from their working days and hours, less lunch), so the two always agree. | User 2026-12-04 (P1, D1: per hour) |
| BR-STAFF-43 | Seniority wages **stay with the person** through a promotion or a change of level. | User 2026-12-04 (P2) |
| BR-STAFF-44 | The amount is **always typed by HR**; nothing is suggested or pre-filled. | User 2026-12-04 (P3, as recommended) |
| BR-STAFF-45 | An increment may be dated in the past (given late). Before saving, HR is told which months' staff cost it changes ("Changes staff cost for January to March 2026"). | User 2026-12-04 (P4, as recommended) |
| BR-STAFF-46 | Recorded on the staff record's **Salary tab** by those who may add a career record: HR with "See pay & salaries" for the person in scope, or an admin. Changed or deleted only by whole-school HR with pay, or an admin; a delete asks first. | User 2026-12-04 (P5, as recommended); same access as career records (as built) |
| BR-STAFF-47 | Every add, change and delete of an increment is logged in the staff change log (FB-8): whose record, who, when, before and after. | User 2026-12-04 (P5), with FB-8 |
| BR-STAFF-48 | **Shows:** on the Salary tab, Seniority wages appears among the allowances with its current amount and, under it, the increments (effective date, amount, note, who recorded it). The §14.6 due list shows "Last increment RM 50 on 13 January 2026" and the current Seniority wages. For hourly staff, amounts read "RM 0.50 / hour". | Agreed 2026-12-04 (with the recommendations) |
| BR-STAFF-49 | **Every** figure of a person's monthly pay includes Seniority wages the same way, worked out in one place on the server: staff cost by month and in total, employer EPF / SOCSO / EIS (allowances are in that base today), Analysis and the P&L staff cost, and the salary breakdown that the HR compensation page and the staff Pay hub show (as today's month). Profit-share weight doesn't change. | User 2026-12-04 (P6, D2: counts for EPF / SOCSO / EIS); one copy (`decisions/0004`, `0007`) |
| BR-STAFF-50 | **Staff see their own Seniority wages by name.** Wherever a staff member sees their own pay (the staff Pay hub and its breakdown), it's its own line, "Seniority Wages", with this month's amount, and counts in their allowances and monthly totals. With no Seniority wages there's no line. HR sees it by name too. Staff still don't see their next increment date (BR-STAFF-37). | **User, 2026-12-06** (a screenshot, with "should show seniority wages"). **Replaces** the user's 2026-12-04 answer (D3: not named to staff). As built, v1.232.0 |

### 15.3 Acceptance criteria
Example: Junior EI, formula pay: basic RM 2,000, Level Allowance RM 100, no other allowance; today 4 December 2026.

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-STAFF-31 | Given HR records RM 50 effective 13 January 2026, then from January 2026 the month's pay is RM 2,150 with basic still RM 2,000 and Seniority wages RM 50; December 2025 is still RM 2,100. | 38, 40, 41 |
| AC-STAFF-32 | Given RM 50 (13 January 2026) and RM 60 (13 January 2027), then December 2026 Seniority wages is RM 50 and January 2027 is RM 110; the second shows "Starts 13 January 2027". | 40, 41 |
| AC-STAFF-33 | Given a fixed-pay staff member on RM 2,500 given RM 80 effective 1 March 2026, then from March 2026 each month's pay is RM 2,580 and the fixed amount is still RM 2,500. | 38, 42 |
| AC-STAFF-40 | Given an hourly staff member on RM 12 an hour whose pay counts 100 hours a month, when HR records RM 0.50 an hour effective 1 March 2026, then from March 2026 Seniority wages is RM 50 a month (100 × RM 0.50), the hourly rate is still RM 12, and February 2026 is unchanged. If their working hours give 80 hours in a later month, that month's Seniority wages is RM 40. | 38, 40, 42 |
| AC-STAFF-34 | Given RM 50 Seniority wages, when the person is promoted to Senior EI on 1 June 2026, then June 2026 still includes RM 50 Seniority wages. | 43 |
| AC-STAFF-35 | Given HR records an increment dated 1 January 2026 in December 2026, then before saving HR is told it changes staff cost for January to December 2026. | 45 |
| AC-STAFF-36 | Given a user without "See pay & salaries", or HR without the person in scope, when they add, change or delete an increment by any route, then it's refused and nothing changes. The Seniority wages amount can't be typed on the allowances list by anyone, by any route. | 39, 46 |
| AC-STAFF-37 | Given RM 50 Seniority wages, then the month's staff cost, employer EPF / SOCSO / EIS, Analysis, the HR compensation page and the staff member's Pay hub all include it (RM 2,150), and the profit-share weight is unchanged. | 49 |
| AC-STAFF-38 | Given the due list for January 2027, then the person shows "Last increment RM 50 on 13 January 2026" and Seniority wages RM 50. | 48 |
| AC-STAFF-39 | Given someone tries to delete or rename the marker away from the Seniority wages allowance type, then deleting is refused; renaming keeps it working. | 39 |
| AC-STAFF-41 | Given RM 50 Seniority wages and RM 100 of other allowances, when the staff member opens their own pay breakdown, then "Seniority Wages" RM 50 is on its own line, and their allowances total (RM 150) and monthly total include it. HR sees it by name too, on the HR compensation page and the Salary tab. Given no Seniority wages, then there's no such line. | 50 |

### 15.4 Conflicts and risks
- **Untouchable pay pages (user rule, 2026-05-15).** The HR compensation page and the staff Pay hub take a person's
  allowances from the server's salary breakdown, and **every allowance sent is shown by its name** (sub-types by name under
  their parent). The grouping isn't done on the server, and nothing in the browser can hide one allowance's name. So:
  - *Named for HR* (BR-STAFF-49): the server adds Seniority wages to that list; no change to `TeacherCompensationPage.tsx` or
    `useCompensationData`.
  - *Named for the staff member too* (BR-STAFF-50, changed 2026-12-06): the same list goes to the person themselves, so
    nothing is hidden or folded.
  - The Pay hub never shows the next increment date (BR-STAFF-37).
- **Pay range (old P8) — dropped.** A position's pay range is a guide shown in Settings and recruitment; nothing compares a
  person's pay to it, and basic no longer changes.
- **EPF / SOCSO / EIS:** the user confirmed (P6, D2, 2026-12-04) that Seniority wages count, as all allowances already do in
  the app. The app's figures are staff-cost estimates, not a statutory payroll.
- **Other allowances still have no history** (changing one rewrites past months). Not changed here; worth its own item.
- **No payslips:** if payslips come later, they read the same monthly figure.

### 15.5 Questions
| # | Question | Options | Recommendation | Answer (date) |
|---|---|---|---|---|
| P1 | Hourly staff too? | Yes · no | — | **Yes** — user, 2026-12-04 (form: Q D1) |
| P2 | Carry through a promotion? | Carry on · end · HR chooses | — | **Carry on** — user, 2026-12-04 → BR-STAFF-43 |
| P3 | Amount typed or pre-filled? | Typed · default | **Typed** | **Typed** — taken as recommended, 2026-12-04 |
| P4 | Back-dating? | Allow + warn · no | **Allow + warn** | **Allow + warn** — taken as recommended, 2026-12-04 |
| P5 | Change / delete? | Logged · add only | **Change / delete, logged** | **Change / delete, logged with FB-8** — taken as recommended, 2026-12-04 |
| P6 | Counts for EPF / SOCSO / EIS? | Yes · no | **Yes** ⚠ | **Yes** — user, 2026-12-04 (to confirm with KWSP / PERKESO, Q D2) |
| P7 | Change the untouchable pay data layer? | — | — | **Not needed**: the server adds Seniority wages to the allowances those pages already show (§15.4) |
| P8 | Pay above the position's pay range? | — | — | **Dropped**: basic doesn't change and nothing checks a person against the range (§15.4) |
| D1 | For hourly staff, is Seniority wages an RM amount **a month** (like their other allowances) or **per hour** (added to the rate)? | (a) a month; (b) per hour | **(a) a month.** It's an allowance, and all allowances are monthly today, for hourly staff too; per hour would make it part of the rate (basic), which you said never changes. | **(b) per hour**: a seniority allowance per hour, separate from the basic hourly rate (which never changes) — user, 2026-12-04 → BR-STAFF-42 |
| D2 | Please confirm with KWSP / PERKESO (or your payroll provider) that Seniority wages are wages for EPF, SOCSO and EIS. | Confirmed · not for some | The app counts them now (as all allowances); tell us if any one is excluded. | **Yes, they count** — user, 2026-12-04 → BR-STAFF-49 |
| D3 | Should Seniority wages show to staff in their Pay hub as a named allowance? | Yes · fold into "Other" | **Yes**, by name: it rewards staying, which is the point of it. | ~~**No**: folded into their allowances total; HR sees it named — user, 2026-12-04~~ **Yes, by name** — user, 2026-12-06 ("should show seniority wages") → BR-STAFF-50 |

### 15.6 Implementation notes
- Pay is worked out in `services/payroll.service.ts` (`computeTeacherSalary`, twice: monthly payroll and teacher weights;
  allowances summed from `TeacherAllowance`, current only) and `controllers/salary.controller.ts` (the per-person
  `breakdown.allowances` behind `GET /api/salary/teachers/:id`, which `useCompensationData` reads unchanged).
- Allowance types: `AllowanceType` (name, isDefault, isGuaranteed, parentId, icon); Level Allowance is detected **by name**
  in `EditTeacherPage.tsx` (`isLevelAllowance`) — Seniority wages should use a marker instead (`decisions/0020`).
- Career-record access to copy: `routes/career.routes.ts` (`teamPay` to add; `wholeSchoolHr` + `payrollAccess` to change).
- Hourly hours: `computeTeacherSalary` uses (end − start) hours a day, less 1 hour when 6 hours or more, × working days ×
  4.33. BR-STAFF-42 must use that same figure (one copy). There's no record of hours actually worked today.
- Staff-facing breakdown: `MonthlySalaryBreakdown` and `rewardStreamSummary` in `TeacherCompensationPage.tsx` show each
  allowance in `breakdown.allowances` by `typeName` (children under `parentTypes`); the Pay hub summary counts them
  ("+ 3 extras"). The server sends Seniority wages in that list, to HR and the person alike (BR-STAFF-50).

## 16. Released 2026-12-08 (v1.233.1): gaps and differences
Checked against the released code (backend `bbd6b12`, frontend `799dd2f`). No rule was changed to match the code.

| # | Rule | Agreed | As released | What it is |
|---|---|---|---|---|
| 1 | BR-STAFF-50, AC-STAFF-41 | Staff see Seniority wages by name (user, 2026-12-06) | The same | **No difference.** Listed here first as a contradiction, from the older answer (D3) |
| 2 | BR-STAFF-19, 20 | A confirmation date may be set | On **Add staff member**, any confirmation date is refused ("Choose a date."); leaving it blank and adding it on the record afterwards works | **Bug, fixed 2026-12-08, in production since 2026-12-14 (v1.234.0)** (`createTeacherSchema` in `planner.controller.ts`: the date pattern had lost its backslashes) |
| 3 | `DOMAIN.md` §5 (log every read of pay) | Reading someone's pay is logged | Reading a person's increments (`GET /salary/teachers/:teacherId/seniority`) isn't logged | **Bug** (privacy), **fixed 2026-12-08, in production since 2026-12-14 (v1.234.0)** |
| 4 | BR-STAFF-35, AC-STAFF-25, 28, 38; part of 48 | HR's monthly Seniority wages due list | Not built | Gap (FB-33) |
| 5 | BR-STAFF-33, AC-STAFF-26 | Saving the setting first says how many staff it changes | Saves without saying | Gap (FB-33) |
| 6 | BR-STAFF-16, AC-STAFF-13 | Saving a resignation date warns about direct reports | Warns on the staff record, not on the staff list's Resign | Gap (FB-33) |
| 7 | BR-STAFF-48 | Each increment shows who recorded it | Recorded, not shown | Gap (FB-33) |
| 8 | BR-STAFF-27 | A leaver's newest dot reads "8 mo, until leaving" | Reads "8 mo so far" (counted to the last working day) | Small difference (FB-33) |
| 9 | BR-STAFF-40 | Up to 2 decimals | More are accepted | Small difference (FB-33) |
| 10 | BR-STAFF-10 | Someone whose resignation date is **today** can't be chosen as a manager | They can, until the day after their last working day (as at sign-in) | Small difference, to confirm |
| 11 | BR-STAFF-39, AC-STAFF-39 | A built-in allowance type with a marker | Not an allowance type: a line worked out from the increments, so it can't be typed, renamed or deleted | Different method, same result |

**Question S1 (staff seeing "Seniority wages" by name): closed.** The user had already answered on 2026-12-06: show it
(BR-STAFF-50).

## 17. One Edit page: Personal and Operations together (agreed 2026-12-24; released in the 1.268.0 batch)
The user, 2026-12-24: "i think the edit and operations can be merged into 1 edit"; then "this settings should be in the
edit" (the medical claim own limit). Layout on a computer for people with pay access: three columns (the user's choice on
the designer's options); without pay access, two columns. The look is the designer's.

| ID | Rule | Source |
|---|---|---|
| BR-STAFF-51 | **One Edit page** on the staff record holds everything that was on Personal and on Operations, with **one Save**. The medical claim own limit is on it too (`medical-claims.md` BR-MED-37). Who may see and change each field doesn't change: HR-only fields, pay fields only with "See pay & salaries", working hours HR's only (`operations-planner.md` BR-PLAN-96 to 99), and the own limit for medical claims holders only. | User (2026-12-24) |
| BR-STAFF-52 | **One Save saves every change on the page, or none.** Save is off, with the reason by the field, while anything typed can't be saved; if the server still refuses a change, nothing is saved and everything typed stays on screen. A field the person may not change is shown read-only or not at all, and never blocks their Save. **One exception, Shadowing** (*as built 2026-12-30, ADR 0079*): the record is saved first and Shadowing after it, so if the server refuses **only** the Shadowing change, the rest of the record stays saved and the page says "⟨Name⟩’s details were saved. Shadowing wasn’t: ⟨reason⟩" (e.g. "… Shadowing wasn’t: Aisyah already shadows 3 people. Remove one first."). | Default (house rules: disabled until valid; never lose what was typed); the Shadowing exception: as built, ADR 0079 |
| BR-STAFF-53 | **Ways in that opened Operations open the Edit page** at the same field, e.g. a "Needs a manager" row opens it at Reports to. An old address naming Personal or Operations opens the Edit page. Add staff member works as before (it already had both together). | As built ("Needs a manager" → Reports to); old addresses: default |

*Cross-reference (2026-12-30, agreed; built on dev 2026-12-30, not released, next push to test 1.269.x):* the Edit page gets a **"Shadowing"** field, the colleagues (at most 3) whose published lessons this person sees on their Timetable. Only "Plan the timetable" holders, whole-school HR and admins see and change it, and it is saved with the page's one Save (BR-STAFF-52), after the rest of the record: if only Shadowing is refused, the rest stays saved and the page says "⟨Name⟩’s details were saved. Shadowing wasn’t: ⟨reason⟩" (as built 2026-12-30, ADR 0079; the exception in BR-STAFF-52). It also gets a read-only **"Shadowed by"** line listing who shadows this person. The rules are in `operations-planner.md` §14 (BR-PLAN-131 to 133, 142, 145; Q45 working answer). Who added each link, and when, is kept but not shown in the field (BR-PLAN-145). The same list can also be changed in the Planner's Details → Teachers.

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-STAFF-42 | Given HR changes a staff member's phone number and Reports to on the Edit page, when they press Save once, then both are saved and still there after reloading. Given one field can't be saved, then Save is off with the reason by that field; given the server refuses one change, then nothing is saved and both changes are still on screen. Given HR changes the phone number and adds a fourth colleague under Shadowing for someone who already shadows 3, when they press Save, then the phone number is saved, Shadowing isn't, and the page says "⟨Name⟩’s details were saved. Shadowing wasn’t: ⟨Name⟩ already shadows 3 people. Remove one first." | 51, 52 |
| AC-STAFF-43 | Given HR without "See pay & salaries" opens the Edit page, then the pay fields and the medical claim own limit aren't there, and Save saves the rest. Given a "Needs a manager" row, or an old address naming Operations, then the Edit page opens, at Reports to for the first. | 51, 53 |

## 18. View Staff App (as built; committed on dev in v1.268.2, not released)
The user, 2026-12-28: "for developer/admin, i need a menu which will open the view of the staff … i want to see it"; then
"i want to see what they can see". So an admin sees exactly what a staff member sees on their phone, e.g. to check a
screen or help someone, without borrowing their phone or signing in as them. How it works: ADR 0067 (Accepted).

| ID | Rule | Source |
|---|---|---|
| BR-STAFF-54 | **Who gets it:** only people with the **admin role**. HRMS → Staff → a person's **⋯** menu shows **"View Staff App"** for them; for anyone else it isn't there, whatever their HR access. Anyone else who tries it anyway is refused ("Only an admin can view someone's staff app."). | User 2026-12-28 ("for developer/admin"); refusal: as built (ADR 0067) |
| BR-STAFF-55 | **What it opens:** that person's staff app, at its Home, in a **phone-sized window** beside the admin screen. Opening it again for the same person brings back the same window. The admin stays signed in as themselves. | User 2026-12-28 (the user's example); as built |
| BR-STAFF-56 | *Changed 2026-12-28 (the user's answers, ADR 0067).* **It shows exactly what the person sees**, as if it were them: their own data, their access roles (never the admin's), their notifications in the bell, their personal tasks and their Medical benefit card included. The admin's own powers don't apply in the window. ~~No new access; personal tasks stay hidden (BR-PTASK-26).~~ This window is the one exception to "only the person and those above them see personal tasks" (`personal-tasks.md` BR-PTASK-26) and to the Medical benefit card being the person's own (`medical-claims.md` BR-MED-41). | User 2026-12-28 ("i want to see what they can see"; the bell shows their notifications; personal tasks and the Medical benefit card shown, logged) |
| BR-STAFF-57 | **Read-only, always.** Nothing can be changed from the window: every change is refused with **"View only — nothing can be changed here."** Nothing happens by itself either: no notification or notice is marked read or seen, no onboarding step is ticked. A floating **"View only · nothing can be changed here"** pill shows on every page, in place of notes on each page. | As built (ADR 0067) |
| BR-STAFF-58 | **Every view is logged.** Each page read in the window is recorded in the **Access Log** under the admin, as **"Viewed a staff app"**, with the person as the subject (about one entry per page). | User 2026-12-28 ("shown, logged"); as built (ADR 0067) |
| BR-STAFF-59 | **Who can't be viewed:** someone who has left (`Has left`: the day after their Last Working Day) and anyone whose account has the admin role. The menu item still shows on their row; the window says **"This staff app can't be viewed."** | As built (ADR 0067: viewing an admin would hand one admin another's access) |
| BR-STAFF-60 | **Staff without an app account** (none yet, or not activated) still open. Pages read from their staff record show (e.g. their timetable); notices, notifications and school events come back empty, as they would before the person first signs in, less any access role their position gives them then. | User 2026-12-28 ("staff with no activated account still open"); what shows: as built |
| BR-STAFF-61 | **Signing out.** Log out inside the window just closes the window; the admin stays signed in. If the admin signs out in the main window, the View Staff App window shows **"Signed out — close this window"**, never a sign-in page. | As built (ADR 0067) |
| BR-STAFF-62 | *Added 2026-12-29 (the user; built on dev, not committed).* **Reward pages show as the person sees them.** In the window, Rewards, How to earn, Nominate and the other reward pages show the person's own screens, as they would on their phone (not a manager's view-only version); anything that would save or spend (redeem, send a nomination) is refused as view only (BR-STAFF-57). | User 2026-12-29 (follows BR-STAFF-56); as built |

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-STAFF-44 | Given an admin on HRMS → Staff, when they open a person's ⋯ menu, then it shows "View Staff App"; pressed, a phone-sized window opens on that person's staff app Home. Given someone with the HR module but not the admin role, then the ⋯ menu has no "View Staff App", and asking the server for another person's app this way is refused. | 54, 55 |
| AC-STAFF-45 | *Changed 2026-12-28.* Given an admin views B's app, then they see B's Home, B's timetable with B's personal tasks, B's Medical benefit card and B's notifications in the bell, with the "View only" pill; B's unread notifications stay unread. When the admin presses anything that would save (add a task, redeem, confirm a notice), then it's refused with "View only — nothing can be changed here." and nothing changes. | 56, 57 |
| AC-STAFF-46 | Given an admin opens B's Home and then B's Pay in the window, then the Access Log shows entries "Viewed a staff app" under the admin with B as the subject. | 58 |
| AC-STAFF-47 | Given C, whose Last Working Day has passed, or D, whose account has the admin role, when an admin opens View Staff App for them, then the window says "This staff app can't be viewed." and shows none of their data. Given E has a staff record but no activated account, then E's app opens with E's record-based pages, and empty notices, notifications and school events. | 59, 60 |
| AC-STAFF-48 | Given the window is open, when the admin presses Log out in it, then the window closes and the admin is still signed in in the main window. When the admin signs out in the main window, then the window shows "Signed out — close this window". | 61 |
| AC-STAFF-49 | *Added 2026-12-29.* Given an admin views B's app, when they open Rewards and Nominate, then they see B's own screens with B's balance and Redeem and Send as B sees them; pressing Redeem or Send is refused with "View only — nothing can be changed here." and nothing changes. | 62, 57 |

**Privacy (⚠ PDPA 2010, to confirm with JPDP guidance):** the window shows an admin a person's pay, points, medical-claim
use, notifications and personal tasks, some of which the admin couldn't open as themselves. That is the point of the
feature (the user's choice). Each read is logged under the admin (BR-STAFF-58). The staff privacy notice should say that
admins may view a staff member's app for support, with each view logged. A personal task's title can hold personal
matters (`personal-tasks.md` §8; since 2026-12-30 the form carries no note about children's details, the user's call): the
add form's line "Your managers can see your tasks." doesn't mention admins (a question below).

**Open question for the user:**

| # | Question | Options | Recommendation | Answer |
|---|---|---|---|---|
| V1 | **Should the personal-task form also say admins may see tasks?** (BA, 2026-12-28.) It says "Your managers can see your tasks." or "Only you can see your tasks." (`personal-tasks.md` BR-PTASK-22); an admin can now see them too, through View Staff App. | a) Leave the line as it is; the staff privacy notice covers admins. b) Change it, e.g. "Your managers can see your tasks. Admins can too, when helping you." | **a**: the window is a support tool, every view is logged, and a longer line on every form adds noise; but "Only you can see your tasks." is then not quite true, so the privacy notice must say it | Open |

## 19. My icon on the Home identity card (Retired 2026-12-31; had been released in 1.269.0; FB-156)
**Retired 2026-12-31 by the user's decision**, passed on by the main session: "nevermind, remove the select favourite
icon function, and no need this icon". The decision came during the Home card redesign. The card keeps its coloured
fade, and the user wants no icon on it, and no icon as a background on any other Home card. **BR-STAFF-63 to 70 and
AC-STAFF-50 to 55 no longer apply.** Their ids are kept and never reused. What the screens show now: §19.1.

### 19.1 Now (from 2026-12-31; built in 1.270.2, not yet committed or released)

| ID | Rule | Source |
|---|---|---|
| BR-STAFF-71 | **My Profile has no icon row.** It has no "Icon for your Home card" row, no icon picker and no words about an icon. This holds for every staff member, on a phone or a computer, and in View Staff App. | User 2026-12-31 ("remove the select favourite icon function") |
| BR-STAFF-72 | **Home shows no personal or decorative icon.** The identity card has no icon at all. That means no icon the person picked, no seedling, no repeated icon pattern and no icon in a circle at the top right. No other Home card has an icon as a background decoration either. This holds for everyone (the High Performer's gold card too), whoever opens the Home page, and in View Staff App. Icons that say what a tile or card is (e.g. the Around school tiles) stay. The card's colours and fade are the designer's. | User 2026-12-31 ("no need this icon"; "no need the icon", about decorating cards such as Around school) |
| BR-STAFF-73 | **Picks already made are not used.** Staff may have picked an icon while the feature was released (from 1.269.0 until it is removed). No screen shows or uses those picks, and nobody can make a new one. The business has no further use for them, so they don't need to be kept for a possible return. Whether, when and how the stored picks and the server's icon routes go is the architect's call (ADR 0087, which supersedes ADR 0078). | User 2026-12-31 (the feature goes); no need to keep: BA, following the PDPA 2010 Retention Principle ⚠ (personal data is kept no longer than its purpose needs; to confirm with JPDP guidance) |

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-STAFF-56 | Given any staff member, when they open My Profile on a phone or a computer, then there is no "Icon for your Home card" row and no icon picker. Given an admin opens that person's View Staff App, then its My Profile has none either. | 71 |
| AC-STAFF-57 | Given a staff member who picked the paper plane before the removal, and a High Performer who never picked one, when each opens Home, then the identity card shows no icon at all: no paper plane, no seedling, no icon pattern and no circle at the top right. No Home card has an icon as a background. Given an admin opens either through View Staff App, or someone else opens their Home page, then it looks the same. The Around school tiles still show their own icons. | 72, 73 |

**Data and privacy (now):** nothing new is recorded. Any stored icon key is a harmless preference that is no longer
shown or used (BR-STAFF-73).

### 19.2 As it was (retired 2026-12-31; kept for history)
The user, 2026-12-30, of the faded seedling at the top right of the staff Home identity card: "can allow user to select
the icon they love in the my profile? then show it here". Answers the same day, to the main session: it replaces **the
faded icon top-right**; **a friendly set of about 40**; **no colour choice** ("No, keep violet"). It is a small personal
touch on the person's own Home. It carries no meaning, is not a record and is not an HR field, so nobody but the person
sets it.

| ID | Rule | Source |
|---|---|---|
| ~~BR-STAFF-63~~ | *Retired 2026-12-31 (the user’s decision, §19): no longer applies; kept for history.* Was: **My icon.** Each staff member may pick **one icon** as their "My icon", on **My Profile**. Until they pick one, it is the **seedling** (what the card shows today). They may change it at any time, as often as they like. Picking the seedling again goes back to the start. | User 2026-12-30 ("select the icon they love in the my profile"); seedling: as built today |
| ~~BR-STAFF-64~~ | *Retired 2026-12-31 (the user’s decision, §19): no longer applies; kept for history.* Was: **The set is fixed:** about **40 friendly Font Awesome solid icons**, the seedling included, each with a word label (what the picture is) for a screen reader and the picker. There are no uploads, no emoji and no typed icon names. The server stores only a key from the set and refuses any other. Which icons: the designer's. **None suggests an award or a rank**: no star, trophy, crown, medal, award or shield. On this card the star stands for level stars, the trophy for High performer and the shield for the rank badge, so such an icon would look earned. | User 2026-12-30 (Q: "A friendly set of about 40"); the set: the designer's; no award icons: BA default, not asked |
| ~~BR-STAFF-65~~ | *Retired 2026-12-31 (the user’s decision, §19): no longer applies; kept for history.* Was: **Where it shows:** **only on their own Home identity card**, at the top right, **in place of the faded seedling**, with the same size, angle and faintness. **No colour choice:** it takes the colour the seedling has today, **violet**, or **faint gold on a High Performer's gold card**, as the seedling does now. It is decoration only: a screen reader skips it on Home, as it does today. | User 2026-12-30 (Q: "The faded icon top-right"; "No, keep violet"); gold on the gold card: as built today (the BA's reading of "keep") |
| ~~BR-STAFF-66~~ | *Retired 2026-12-31 (the user’s decision, §19): no longer applies; kept for history.* Was: **Nobody else sees it.** It is not on the Leaderboard, colleagues' screens, the staff record, HR or admin pages, reports or notifications. If someone else opens that person's Home page (not through View Staff App), the card shows the seedling, as it shows their initial and not their photo. | BA default, not asked; follows the card's photo rule (as built) |
| ~~BR-STAFF-67~~ | *Retired 2026-12-31 (the user’s decision, §19): no longer applies; kept for history.* Was: **Only they set it.** Only the person changes their own icon, on My Profile. HR and admins can't set, change or reset it, and the server refuses a change from anyone but the person. Whether a pick saves at once or with a Save: the designer's. | User 2026-12-30 ("in the my profile"); only the person: BA default, not asked |
| ~~BR-STAFF-68~~ | *Retired 2026-12-31 (the user’s decision, §19): no longer applies; kept for history.* Was: **View Staff App** (§18): the window shows the person's own icon on their Home (what they see, BR-STAFF-56) and their pick on My Profile. Changing it there is refused with "View only — nothing can be changed here." (BR-STAFF-57). | Follows BR-STAFF-56, 57 |
| ~~BR-STAFF-69~~ | *Retired 2026-12-31 (the user’s decision, §19): no longer applies; kept for history.* Was: **An icon later taken out of the set** shows as the **seedling**, on Home and as their pick on My Profile. Nothing changes the stored pick by itself: if the icon comes back into the set, it shows again. The person may pick another at any time. | BA default (as `points-rewards.md` BR-PTS-278); no silent changes: house rule |
| ~~BR-STAFF-70~~ | *Retired 2026-12-31 (the user’s decision, §19): no longer applies; kept for history.* Was: **One pick, every device.** The pick is kept with the person's account, so it is the same on every phone or computer they sign in on, and it goes when their account goes. Staff with no app account have the seedling. | BA default, not asked |

| ID | Given / When / Then | Rules |
|---|---|---|
| ~~AC-STAFF-50~~ | *Retired 2026-12-31 with BR-STAFF-63 to 70.* Was: Given a staff member who has never picked an icon, then their Home card shows the faded seedling top-right. When they pick the paper plane (any icon of the set; the paper plane is an example) on My Profile, then their Home card shows the paper plane in its place, the same size and violet, and it is still there after signing in on another phone. When they pick the seedling again, then the card shows the seedling. | 63, 65, 70 |
| ~~AC-STAFF-51~~ | *Retired 2026-12-31 with BR-STAFF-63 to 70.* Was: Given My Profile's icon picker, then it offers only the fixed set, each icon with its word label, the seedling included, with no colour choice and no star, trophy, crown, medal, award or shield. Given the server is sent a key not in the set, then it refuses it and the pick doesn't change. | 64, 65 |
| ~~AC-STAFF-52~~ | *Retired 2026-12-31 with BR-STAFF-63 to 70.* Was: Given a High Performer who picked the paper plane, then their gold card shows the paper plane in faint gold, where the seedling was. | 65 |
| ~~AC-STAFF-53~~ | *Retired 2026-12-31 with BR-STAFF-63 to 70.* Was: Given A picked the paper plane, when a colleague views the Leaderboard, or HR opens A's staff record, then no icon of A's shows there. When someone else opens A's Home page outside View Staff App, then the card shows the seedling. Given HR or an admin sends a change to A's icon, then the server refuses it. | 66, 67 |
| ~~AC-STAFF-54~~ | *Retired 2026-12-31 with BR-STAFF-63 to 70.* Was: Given an admin opens A's View Staff App, then A's Home shows the paper plane and My Profile shows it picked. When the admin picks another icon, then it is refused with "View only — nothing can be changed here." and A's pick doesn't change. | 68 |
| ~~AC-STAFF-55~~ | *Retired 2026-12-31 with BR-STAFF-63 to 70.* Was: Given A picked an icon that is later taken out of the set, then A's Home card and My Profile show the seedling, and A can pick another. Given that icon is put back, then A's Home shows it again. | 69 |

**Data and privacy (as it was):** one icon key per person, or none. It is a harmless preference that only the person
sees. It is not shown to others, not exported and not part of the HR record. Nothing is logged when it changes.

**Edge cases (as they were; retired with the rules):**

| Case | Outcome |
|---|---|
| The person changes their icon on one phone while Home is open on another | The other shows the new icon when Home is next opened or refreshed |
| The person picks the same icon as a colleague | Allowed; nobody else sees it anyway |
| The set is later grown | The new icons can be picked; existing picks don't change |

## Change log
| Date | Change |
|---|---|
| 2026-11-30 | First version: employment type is HR-only (BR-STAFF-1, built, not released). |
| 2026-11-30 | The user agreed: employment-type changes are logged in the working-hours change log (BR-STAFF-3, AC-STAFF-3; agreed, not built). Open question 1 answered. |
| 2026-12-04 | Part B, Draft: the user asked that adding a staff member must ask who they report to. Added BR-STAFF-4 to 17, AC-STAFF-4 to 13, UC-STAFF-1, 2, open questions 1 to 9, and how reporting works today (implementation notes). Non-negotiables box added. |
| 2026-12-04 | Part B **Agreed (not built)**. The user answered Q1 (a person), Q2 (a: Nobody on purpose, Management only, "mark Management first"), Q4 (anyone current for staff with no position — widens `org-structure.md` BR-ORG-11) and Q6 (a: flag reports, warn on the resignation date); Q3, Q5, Q7, Q8, Q9 taken as recommended. BR-STAFF-7, 13 reworded; BR-STAFF-18 (log Reports to changes, with FB-8) and AC-STAFF-14, 15 added; AC-STAFF-10 updated. |
| 2026-12-04 | Part C, Draft (§14): the user asked for a confirmation date on the staff record, shown in Career History, and the time between each two dots. BR-STAFF-19 to 28, AC-STAFF-16 to 23, open questions C1 to C7. |
| 2026-12-04 | Part C §14.1 to 14.5 **Agreed (not built)**: C1 no future date; C2 no quick-fill buttons (BR-STAFF-23 removed, AC-STAFF-19 reworded); C3, C7 as recommended; C4 completed months; C5 "so far" (to the Last Working Day for leavers); C6 nothing changes except a yearly increment based on the confirmation date (BR-STAFF-28 reworded). Added §14.6 yearly increment due date, **Proposed**: BR-STAFF-29 to 37, AC-STAFF-24 to 30, open questions I1 to I7 (user: "keep the duration of increment flexible, e.g. 2/3/4 months of confirmation date/join date"). |
| 2026-12-04 | §14.6 yearly increment due date **Agreed (not built)**: I1 a (school-wide), I2 a (first at +N months, then yearly), I3, I6, I7 as recommended, I5 (Salary tab date + HR monthly list); I4 "an RM amount on basic", so BR-STAFF-36 now points to §15. Added **§15 Part D, salary increments (Draft)**: BR-STAFF-38 to 49, AC-STAFF-31 to 38, open questions P1 to P8, and the conflict with the untouchable pay pages (P7). |
| 2026-12-04 | User correction: "The increment is actually an allowance. Meaning basic not changed. It's always fixed. The increment is called seniority wages." **§15 rewritten as Seniority wages (Draft)**: a built-in allowance type whose monthly amount is the sum of dated increments (BR-STAFF-38 to 49, AC-STAFF-31 to 39). P2 (carry on), P6 (counts for EPF / SOCSO / EIS ⚠) answered by the user; P3, P4, P5 as recommended; P7 not needed (the server adds it to the allowances the untouchable pages already show); P8 dropped. Open: D1 (hourly: a month or per hour), D2 (confirm statutory treatment), D3 (named on the staff Pay hub). §14.6 wording: "seniority wages increment"; BR-STAFF-36 and I4 updated. |
| 2026-12-04 | §15 Seniority wages **Agreed (not built)**. D1: hourly staff get a seniority allowance **per hour**, separate from the basic hourly rate (BR-STAFF-42 reworded; AC-STAFF-33 split, AC-STAFF-40 added). D2: counts for EPF / SOCSO / EIS. D3: staff don't see it named; it's folded into their allowances total, HR sees it named (BR-STAFF-50, AC-STAFF-41 added). §15.4: how D3 fits the untouchable pay pages (server-side, by who is asking). |
| 2026-12-08 | **Released to production (v1.233.1).** Checked against the code: statuses updated from "not built". New §16: staff see Seniority wages by name, against BR-STAFF-50 (question S1); two bugs (a confirmation date refused on Add staff member; reads of increments not logged); gaps (the due list and others). No rule changed. |
| 2026-12-08 | **BR-STAFF-50 corrected: staff do see "Seniority Wages" by name.** The user changed the 2026-12-04 answer (D3) on 2026-12-06 ("should show seniority wages"), and v1.232.0 was built that way (checked in the code); this document had missed it. AC-STAFF-41, D3, §15.4, 15.6, 16 updated; S1 closed. |
| 2026-12-08 | §16: the two bugs (confirmation date on Add staff member; reads of increments not logged) are fixed, not released. |
| 2026-12-14 | Pointer: planning the timetable is moving from the Tools module to a "Plan the timetable" access function (`operations-planner.md` BR-PLAN-47 to 59, agreed 2026-12-14). The Planner actor now says so. No rule here changed. |
| 2026-12-18 | **Bug fixed (not yet committed): "Add staff member" (`/teachers/new`) crashed** with "Rendered fewer hooks than expected" since v1.206.0, so the New staff form couldn't be used (BR-STAFF-4 to 9 depend on it). Fixed in the frontend, found during the FB-102 build. No rule changed. **Also new on the staff record (2026-12-18, built, not yet committed):** a "Points & rewards" card on the Personal tab with the **"Show on the Leaderboard"** switch, on new staff records too; only whole-school HR and admins change it, never on their own record; the server sends who may change it with each full staff row (`points-rewards.md` BR-PTS-124 to 128). |
| 2026-12-20 | Statuses corrected: the two bugs fixed on 2026-12-08 (§16 items 2 and 3) are in production (v1.234.0). No rule changed. |
| 2026-12-24 | **§17 added, agreed, not built:** Personal and Operations become one Edit page with one Save, holding the medical claim own limit (user: "i think the edit and operations can be merged into 1 edit"; "this settings should be in the edit"). BR-STAFF-51 to 53, AC-STAFF-42, 43. §14.7's "Personal tab" now means the Edit page. |
| 2026-12-28 | **§18 added, as built (on dev, not released):** "View Staff App" in HRMS → Staff → ⋯, for the admin role only, opening the person's staff app Home in a phone-sized window, with no new access (BR-STAFF-54 to 56, AC-STAFF-44, 45). User: "for developer/admin, i need a menu which will open the view of the staaff". |
| 2026-12-28 | **§18 brought in line with v1.268.2 (committed on dev; ADR 0067, Accepted).** The window shows exactly what the person sees, read-only: their notifications (nothing marked read), personal tasks and Medical benefit card (BR-STAFF-56 changed). New: every change refused, "View only" pill (BR-STAFF-57); every read logged as "Viewed a staff app" (58); leavers and admins can't be viewed (59); staff without an app account still open (60); signing out (61). AC-STAFF-44 and 45 changed; AC-STAFF-46 to 48 added. The "views aren't logged" risk is gone; open question V1 (does the task form mention admins?). |
| 2026-12-29 | BR-STAFF-62, AC-STAFF-49: in View Staff App the reward pages, Nominate included, show the person's own screens; changes refused (built on dev, not committed). |
| 2026-12-30 | **§19 added, agreed, not built (FB-156): My icon.** The user: "can allow user to select the icon they love in the my profile? then show it here" (the Home identity card); answers: the faded icon top-right, a friendly set of about 40, no colour choice ("keep violet"). BR-STAFF-63 to 70, AC-STAFF-50 to 55. BA defaults, not asked: no award or rank icons in the set; gold on a High Performer's card as the seedling is today; nobody else sees it (others opening the person's Home see the seedling); a removed icon shows as the seedling; one pick on every device. |
| 2026-12-30 | §17: cross-reference to the "Shadows" field and the read-only "Shadowed by" line on the Edit page (`operations-planner.md` §14, FB-157). No staff-record rule changed. |
| 2026-12-30 | §17 cross-reference aligned with the designer's review of the build: the field is labelled "Shadowing"; who added each link, and when, is kept but not shown (BR-PLAN-145). No staff-record rule changed. |
| 2026-12-30 | **BR-STAFF-52, AC-STAFF-42 and the §17 cross-reference: the Shadowing exception** (as built, ADR 0079, from the code review). The record is saved first, then Shadowing; if only Shadowing is refused, the rest stays saved and the page says "⟨Name⟩’s details were saved. Shadowing wasn’t: ⟨reason⟩". "Nothing is saved" still holds for every other refusal. |
| 2026-12-30 | **§19 My icon and the §17 Shadowing cross-reference: built on dev 2026-12-30, not released** (next push to test, 1.269.x): status, heading and cross-reference updated. No rule changed. |
| 2026-12-30 | **§17 status corrected from git:** the one Edit page (Personal and Operations together) shipped in the 1.268.0 batch (frontend 7becad3, backend 6ade7fb), which is on the test and production branches (checked 2026-12-30). Status and heading updated; the Shadowing field on it is built on dev, not released. Its rules weren't audited one by one. BACKLOG FB-143 moved to Recently released. |
| 2026-12-30 | §18 privacy note: the personal-task form no longer warns about children's details (the user, `personal-tasks.md` BR-PTASK-22), so the note no longer says "as BR-PTASK-22 warns". No rule changed; V1 unchanged. |
| 2026-12-31 | **§19 My icon retired by the user's decision** ("nevermind, remove the select favourite icon function, and no need this icon"; also "no need the icon" as a background on cards such as Around school). BR-STAFF-63 to 70 and AC-STAFF-50 to 55 retired, ids kept. New §19.1: BR-STAFF-71 (no icon row on My Profile), 72 (no personal or decorative icon on Home), 73 (stored picks unused; whether they and the icon routes go is the architect's, ADR 0078); AC-STAFF-56, 57. **Status corrected from git:** §19 had been released in 1.269.0 and is on the test site (1.270.1) and production (1.270.0), not "built on dev, not released". Non-negotiables box, owner line, README and GLOSSARY updated; BACKLOG FB-156 moved to Recently released, marked retired. |
| 2026-12-31 | **§19.1 built in 1.270.2** (on dev, not yet committed or released): taking the icon out (BR-STAFF-71 to 73). Status line and the §19.1 heading updated. |
| 2026-12-31 | BR-STAFF-73 now names ADR 0087 (the favourite icon removed; supersedes ADR 0078). No rule changed. |
