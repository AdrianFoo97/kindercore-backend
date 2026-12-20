# Branches and their opening hours — Requirements

- **Status:** **Built (v1.217.4), in production**: opening hours are set on the branch; Settings → Working day keeps only the
  lunch break (user decision 2026-11-30). **Not built:** the warning before saving hours that break planned blocks (BR-BRANCH-10,
  11), which waits for `operations-planner.md` BR-PLAN-36. No open questions.
- **Owner (business):** Admin (whoever sets up the school's locations)
- **Last updated:** 2026-12-20
- **Related:** `operations-planner.md` (BR-PLAN-7, 28, 36 to 42: what opening hours do in planning); `school-lists.md`
  (BR-LIST-7 to 9, 24, 25: removing a branch; Agreed, not built); backlog FB-15.

## 1. Business context and goal
A branch is one school location. Its **opening hours** (the days and the hours it's open) limit the timetable: nothing is
planned while the branch is closed, and the staff day grid spans those hours.

Today a branch is added in one place (Settings → Company → Branches: name, address) and its opening hours are set in another
(Settings → Working day → Opening hours). An admin who adds a branch has to know to go to a second page. And the Working day
page shows the opening hours form to planners who aren't admins, whose Save is then refused by the server.

The user, 2026-11-30: a branch's opening hours are set **when adding the branch** and changed with the branch's **edit
(pencil)**. The separate "Opening hours" section on Settings → Working day is **removed**. Working day keeps only the lunch
break. **One place for a branch's hours.**

**How we'll know it works:**
- A new branch is complete (name, address, hours) from one row.
- Opening hours appear nowhere else in Settings.
- No user is shown a form they can't save.

## 2. Actors
| Actor | What they do here |
|---|---|
| Admin | Adds, edits, reorders and removes branches, and sets each branch's opening hours. |
| Anyone else who can open Settings → Company | Sees the branches, with their addresses and opening hours, read-only. |
| Planner (Tools module; once `operations-planner.md` BR-PLAN-47 is built, the "Plan the timetable" function) | Doesn't set opening hours. Plans within them (`operations-planner.md`). Is told by the editor when a block breaks them. |
| Staff member | Doesn't see this screen. Sees the opening hours only as the span of their timetable's day grid. |

## 3. Scope
**In:**
- setting opening hours in the **Add branch** pop-up and in the **Edit branch** pop-up (the pencil), in Settings → Company → Branches;
- showing each branch's opening hours in the branch list;
- removing the Opening hours section from Settings → Working day;
- the warning when a change of hours breaks planned blocks (already agreed as BR-PLAN-36);
- keeping every branch's hours as they are today.

**Out / later (not asked for):**
- **Different hours on different days** (e.g. Monday–Friday 7 AM–7 PM and Saturday 8 AM–1 PM, common for a taska open on
  Saturday mornings). Today a branch has one opening and one closing time for all its open days. The planner also covers
  Monday to Friday only (BR-BRANCH-8), so a Saturday session couldn't be planned anyway.
- Public holidays, school holidays and term dates (`operations-planner.md` open question 7).
- Checking opening hours against the hours on the school's KPM or JKM registration ⚠.
- A change log for branch settings (no company setting is logged today).

## 4. User stories
- As an admin, I want to set a new branch's opening hours as I add it, so the branch is ready to plan without visiting a second page.
- As an admin, I want to change a branch's hours from its edit, so all of a branch's details live in one place.
- As an admin, I want to be told before saving if new hours break the timetable staff are following, so nobody is surprised.
- As a planner who isn't an admin, I don't want to be shown an opening-hours form I can't save.

## 5. Use cases
### UC-BRANCH-1 Add a branch with its opening hours
Actor: Admin. Precondition: Settings → Company → Branches.
1. Admin presses Add branch. The **Add branch** pop-up opens; the admin types the branch name and address.
2. Optionally, admin ticks "Set opening hours". They start at Monday to Friday, 7 AM to 7 PM (BR-BRANCH-7). The admin picks
   the days and the opening and closing times.
3. Admin presses Add. The pop-up closes and the branch joins the list on screen, showing its opening hours or "No opening hours
   set" (BR-BRANCH-14). Nothing is saved yet.
4. Admin presses the Branches card's Save. The branch is saved (BR-BRANCH-11).

*Alt 1a:* the admin closes the pop-up without Add → the list doesn't change.
*Alt 2a:* opening hours are left off → the branch has no branch limit (BR-BRANCH-4).
*Alt 3a:* name, address or hours not valid (no day picked, closing not after opening) → Add stays off, with the reason (BR-BRANCH-6).
*Alt 4a:* the card's Cancel → nothing is saved; the list goes back to what's saved.

### UC-BRANCH-2 Change a branch's opening hours
Actor: Admin.
1. Admin presses the branch's pencil. The **Edit branch** pop-up opens with its name, address and opening hours.
2. Admin changes the hours: the days, the times, or turns them on or off.
3. Admin presses Done (this changes the list on screen only), then the Branches card's Save.
4. If the change would break planned blocks (BR-BRANCH-10), a warning says how many, before anything is saved. The admin saves
   anyway or cancels.
5. On save, the new hours apply to planning and to the staff day grid at once.

*Alt 1a:* the pop-up is closed without Done (Escape or Cancel) → name, address and hours all stay as they were.
*Alt 3a:* Done stays off while the name, address or hours aren't valid, with the reason (BR-BRANCH-6).
*Alt 4a:* the same Save also removes a branch → one confirmation covers both (BR-BRANCH-11).

### UC-BRANCH-3 Remove a branch
As built: refused while the branch has classes or subjects ("move or delete them first"). To be replaced by `school-lists.md`
UC-LIST-5 (agreed, not built): a warning lists what's assigned, its timetables and its staff. On confirm, the assignments go,
the published timetable ends and becomes past, a scheduled one is cancelled, the working copy and drafts are deleted, past
timetables are kept, and the removal is recorded (BR-LIST-7 to 9, 24, 25). The branch's opening hours go with it (BR-BRANCH-13).

## 6. Business rules
| ID | Rule | Source |
|---|---|---|
| BR-BRANCH-1 | A branch has a **name** and an **address**; both are needed to add it. Each branch keeps a lasting identity, so renaming it or changing its address or hours keeps its classes, subjects, staff and timetables. A map link is made from the address. | As built |
| BR-BRANCH-2 | Only **admins** may add, edit, reorder or remove branches, or set their opening hours. The server refuses anyone else. Others who can open Settings → Company see the branches read-only. | As built (the branch list is an admin-only setting) |
| BR-BRANCH-3 | A branch's opening hours are set **in Settings → Company → Branches only**: in the **Add branch** pop-up when adding the branch, and in the **Edit branch** pop-up (the pencil). Add or Done changes the list on screen; the Branches card's Save writes it (BR-BRANCH-11). Settings → Working day no longer shows opening hours; it keeps only the default lunch break. | User 2026-11-30 |
| BR-BRANCH-4 | Opening hours are **optional**. A branch without them has no branch limit: planning goes by each class's and teacher's own hours (BR-PLAN-7), and the staff day grid spans 7 AM to 7 PM (BR-PLAN-28). A branch has no opening hours unless the admin sets them. | As built, kept 2026-11-30 |
| BR-BRANCH-5 | Opening hours are a set of **opening days** (any of Monday to Sunday) and **one opening time and one closing time** that apply to every open day. | As built |
| BR-BRANCH-6 | Opening hours, when set, need at least one opening day, both an opening and a closing time, and the closing time after the opening time. Times are picked in half hours from 5 AM to 11 PM. Until they're valid, the pop-up's Add (or Done) stays off, and the reason shows. What the admin picked is never changed silently. The server refuses the same. | As built; app-wide rules (disable until valid, no silent changes) |
| BR-BRANCH-7 | When the admin turns opening hours on (adding or editing), they start at **Monday to Friday, 7 AM to 7 PM**, shown for the admin to change before saving. | As built |
| BR-BRANCH-8 | Saturday and Sunday may be recorded as opening days, but the planner and the staff timetable cover **Monday to Friday only**. Nothing can be planned on a weekend today. | As built |
| BR-BRANCH-9 | What opening hours do (unchanged by the move): nothing is planned while the branch is closed, by any path, Auto-plan included (BR-PLAN-1, 7); the Planner greys closed time; the staff day grid spans the opening and closing time (BR-PLAN-28). Each block is checked against its own branch's hours. | As built |
| BR-BRANCH-10 | Before a change of a branch's opening hours is saved, if it would **break planned blocks** (hours set for the first time, a day removed, opening later or closing earlier), the admin is told how many blocks it breaks. The count covers the branch's working copy and its published and scheduled timetables, not drafts. The admin then saves anyway or cancels. After saving, those blocks break a rule (BR-PLAN-37, 39), Publish is refused until they're fixed (BR-PLAN-38), a published timetable keeps running with a red warning (BR-PLAN-41), and a scheduled one doesn't go live (BR-PLAN-42). A change that only widens the hours, turns them off, or adds a new branch never warns. | User 2026-11-30 (BR-PLAN-36, which names branch opening hours) |
| BR-BRANCH-11 | Changes to the branch list (add, edit, reorder, remove, hours) take effect only when the admin presses **Save**. Cancel puts everything back. When one Save carries more than one warning (hours that break blocks, BR-BRANCH-10; a branch removed, BR-LIST-7), they're shown **together in one confirmation** before anything is saved. Cancelling saves nothing. | As built (one Save); one confirmation: BA, so a list is never half-saved |
| BR-BRANCH-12 | The move changes **no stored hours**. Every branch keeps exactly the opening days and hours it has today, and planning behaves as before. | BA (data safety) |
| BR-BRANCH-13 | Removing a branch removes its opening hours with it. A branch removed and added again under the same name is a **new** branch, with no opening hours. | As built |
| BR-BRANCH-14 | Each branch in the list shows its opening hours (e.g. "Mon–Fri · 7:00 AM–7:00 PM"), or "No opening hours set" with what that means: the planner goes by each class's and teacher's own hours. | BA (replaces the note on Working day) |
| BR-BRANCH-15 | A class's hours aren't checked against its branch's opening hours when the class is saved. When planning, the tighter of the two applies: a lesson must be inside both. Once classes are school-wide, "a class's hours" means its hours at that branch: the branch's own, else the school-wide default (`school-lists.md` BR-LIST-11, agreed, not built). | As built |

## 7. Acceptance criteria
| ID | Given / When / Then | Rules |
|---|---|---|
| AC-BRANCH-1 | Given Settings → Working day, then only the lunch break shows; there's no opening hours section. In the Settings menu, Working day's description mentions only the lunch break. | 3 |
| AC-BRANCH-2 | Given someone searches Settings for "opening hours" (or "branch hours", "open days"), then the result is Company, not Working day. | 3 |
| AC-BRANCH-3 | Given an admin types a name and address and leaves opening hours off, when they press Add and Save, then the branch is saved with no opening hours. The list shows "No opening hours set". The planner sets no branch limit there, and its staff day grid spans 7 AM to 7 PM. | 1, 4, 14 |
| AC-BRANCH-4 | Given an admin ticks "Set opening hours" in the Add branch pop-up, then they show Monday to Friday, 7 AM to 7 PM. When the admin picks Monday to Thursday, 9 AM to 12 PM, presses Add and then the card's Save, then a lesson there at 8 AM or on Friday is refused with the opening hours, by hand and by Auto-plan (AC-PLAN-2). | 3, 5, 7, 9 |
| AC-BRANCH-5 | Given opening hours turned on in the Add branch or Edit branch pop-up with no day picked, or a closing time at or before the opening time, then the pop-up's Add (or Done) stays off, the reason shows, and the days and times stay as picked. The same list sent straight to the server is refused with the reason. | 6 |
| AC-BRANCH-6 | Given an existing branch, when the admin presses its pencil, then the Edit branch pop-up opens and the name, address and opening hours can all be changed. When they press Escape or Cancel, the pop-up closes and all three stay as they were. When they press Done, the list on screen shows the change, and nothing is saved until the card's Save; the card's Cancel puts it back. | 3, 11 |
| AC-BRANCH-7 | Given a branch whose published timetable has 2 lessons at 4–5 PM, when the admin changes its closing time to 3 PM and presses Save, then before anything is saved they're told 2 planned blocks would break. On save anyway, the hours are saved, the 2 blocks are marked as breaking a rule, and the published timetable stays live with a red warning. On cancel, nothing is saved. | 10, BR-PLAN-36, 37, 41 |
| AC-BRANCH-8 | Given a branch with no opening hours and a published timetable with a lesson at 8 AM, when the admin sets hours of 9 AM to 5 PM and presses Save, then they're told 1 planned block would break. | 10 |
| AC-BRANCH-9 | Given the same branch, when its hours are only widened or turned off, then Save shows no warning. Given a new branch is added, then Save shows no warning. | 10 |
| AC-BRANCH-10 | Given one Save that narrows branch A's hours (breaking 2 blocks) and removes branch C, then one confirmation shows both before anything is saved. Cancelling saves neither. | 11, BR-LIST-7 |
| AC-BRANCH-11 | Given a user who isn't an admin, when they open Settings → Company → Branches, then they see each branch's name, address and opening hours, with no Add branch, pencil or remove. A change to the branch list they send to the server is refused, and nothing changes. | 2, 14 |
| AC-BRANCH-12 | Given branches with opening hours set before this change, when the new version runs, then Company → Branches shows the same days and times for each, and a lesson the planner refused or allowed before is refused or allowed the same way. | 12 |
| AC-BRANCH-13 | Given an admin ticks Saturday as an opening day, then it's saved and shown in the list. The planner and the staff timetable still show Monday to Friday only. | 5, 8 |
| AC-BRANCH-14 | Given a branch with opening hours is renamed, then it keeps its hours, classes, subjects, staff and timetables. | 1 |

## 8. Data, privacy and audit
- Stored on each branch in the branch list: opening days, opening time, closing time (or none). No personal data.
- Who sees them: anyone who can open Settings → Company (read-only); staff only as the span of their day grid.
- Changes aren't logged (as with every company setting today).

## 9. Notifications and reports
None new. A published timetable that a change of hours breaks notifies the people with Planner access (BR-PLAN-41, agreed).

## 10. Non-functional needs
- Server-side checks, as today: the hours check (BR-BRANCH-6) and the admin-only rule (BR-BRANCH-2) hold on every route.
- The Add branch and Edit branch pop-ups must work at phone width (the days wrap; the opening and closing times stay readable).
- The days are buttons that say whether they're on by more than colour (as today: a tick).

## 11. Edge cases
- **Day care and early drop-off.** Opening hours should run to the end of day care (and from the earliest drop-off) if day care
  duty or arrival duty is planned as a task. Otherwise that duty can't be planned. Worth a hint by the closing time (for the designer).
- **A class's hours longer than the branch's.** Allowed when saved; lessons go only where both allow (BR-BRANCH-15). The setup
  flags (BR-PLAN-40) don't cover this today.
- **A teacher at two branches with different hours.** Each block is checked against its own branch (BR-BRANCH-9).
- **Hours set for the first time on a branch already planned.** Counts as narrowing (BR-BRANCH-10, AC-BRANCH-8).
- **Turning hours off.** Nothing breaks. The staff day grid goes back to 7 AM to 7 PM, stretched for any block outside it.
- **Weekend opening.** Recorded, but no effect on planning today (BR-BRANCH-8).
- **A half-finished edit can't be saved.** Adding and editing happen in a pop-up, which is either finished (Add / Done) or
  closed with no change, so the card's Save never meets an edit still open. Add / Done only change the list on screen; the
  card's Save writes it, and the card's Cancel puts it back (BR-BRANCH-11).
- **Until BR-BRANCH-10 is built** (it ships with BR-PLAN-36), narrowing hours saves with no warning and planned blocks aren't
  flagged, as today.
- **Two branches with the same name** aren't refused today. Not asked about; noted only.

## 12. Open questions
None blocking. One for later, not asked for: should a branch be able to have **different hours on different days** (e.g. a
Saturday half day)? Only worth it together with weekend planning (BR-BRANCH-8). Raise it if any branch needs it.

## 13. Implementation notes (for developers)
- Stored: `openDays` (0 = Monday … 6 = Sunday), `openMinute`, `closeMinute` on each branch in the `company_branches` setting.
  No schema change.
- Today's opening hours form: `pages/settings/BranchHoursSettings.tsx`, shown by `pages/settings/WorkingDaySettingsPage.tsx`.
  Helpers and defaults: `pages/branches/branchHours.ts` (`DEFAULT_OPEN_DAYS`, `DEFAULT_OPEN_MINUTE`, `DEFAULT_CLOSE_MINUTE`,
  `branchHoursProblem`, `hasBranchHours`).
- Branch list editor: `pages/CompanySettingsPage.tsx` (`BranchListEditor`: today an add row and an inline edit committed on
  blur, one Save for the whole list via `patchSetting('company_branches', …)`). Designer's choice 2026-11-30: both become a
  `FormModal` ("Add branch" with primary button Add; "Edit branch" with primary button Done).
- Settings menu: `pages/settings/settingsNav.ts` (Working day's description and keywords mention opening hours; move the
  keywords to Company).
- Server: `controllers/settings.controller.ts` (`branchHoursProblem`, then `branchesInUse` refusal); `services/branches.logic.ts`.
  `company_branches` isn't in `constants/settingKeyAccess.ts`, so it's admin-only. `planner_lunch_minutes` is Tools.
- Read by: `services/planner/planner.service.ts` → `rules.logic.ts` (`branchTimeProblems`) and Auto-plan; browser mirror
  `pages/planner/plannerRules.ts`, `timeline.ts`, `WeekTimeline.tsx` (grey closed time); `pages/branches/useBranch.ts`;
  staff timetable `services/planner/staffTimetable.service.ts` (opening and closing time only, not days) →
  `pages/timetable/timetableView.ts` (`hourSpan`, `schoolHours`).
- The planner's week is Monday to Friday (`timeline.ts` `DAYS`, `teacherTime.ts` `PLANNED_DAYS`).
- Test Catalog entries that name "Settings → Working day" for opening hours need rewording (tester).

## Change log
| Date | Change |
|---|---|
| 2026-11-30 | First version. User decision: opening hours are set when adding a branch and in its edit (Settings → Company → Branches); the Working day section is removed. Rules from today's behaviour (optional, Monday to Sunday, one time for all open days) and from the agreed BR-PLAN-36 (warning when hours break planned blocks). |
| 2026-11-30 | Reworded for the designer's choice: adding and editing a branch happen in an "Add branch" / "Edit branch" pop-up (Add / Done change the list on screen; the card's Save writes it) instead of the add row and inline edit. BR-BRANCH-3, 6; UC-BRANCH-1, 2; AC-BRANCH-4, 5, 6, 11; §10, §11, §13. Intent unchanged. |
| 2026-11-30 | `school-lists.md` agreed: UC-BRANCH-3 now says what removing a branch does (assignments go, published timetable ends, scheduled cancelled, working copy and drafts deleted, past kept, removal recorded). BR-BRANCH-15 reads a class's hours at that branch (its own, else the school-wide default). |
| 2026-12-14 | Pointer: planning the timetable is moving from the Tools module to a "Plan the timetable" access function (`operations-planner.md` BR-PLAN-47 to 59, agreed 2026-12-14). The Planner actor now says so. No rule here changed. |
| 2026-12-20 | Status corrected: built in v1.217.4 and in production, except BR-BRANCH-10 and 11 (wait for BR-PLAN-36). No rule changed. |
