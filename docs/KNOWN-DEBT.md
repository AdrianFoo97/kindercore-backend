# KinderCore — Known debt and gaps

> Maintained by the **`architect` agent**. Real smells in the current code: don't be surprised by them, don't make them
> worse, fix them when you're already in the area (and remove the entry when fixed).

## Debt

### `compensationData` is module-level mutable state
`TeacherCompensationPage.tsx` exports a `compensationData` object that `useCompensationData()` **mutates during render**;
`TeacherPayPage` reads from it — rendering one component mutates state another depends on (race conditions, stale reads,
untestable). **Fix direction:** each consumer owns its state via React Query; kill the module-level object.

### Paired admin / teacher pages drift independently
`TeacherCareerPage` ↔ `TeacherMyCareerPage`; `TeacherCompensationPage` ↔ `TeacherPayPage` — same data, two JSX trees, two
evolution paths. **Fix direction:** one data hook per domain + two thin views (admin desktop / teacher mobile).

### Per-file palettes / inline-style drift
Many pages define their own `const C = { violet: '#7c3aed', … }` with subtle drift. **Fix direction:** one source of truth —
CSS variables in a `tokens.css`, or one TS module everyone imports (see `kindercore-frontend/docs/UI-CONVENTIONS.md` §2).

### Nested component definitions cause subtree remount
Some pages (e.g. `TeacherProfitBonusPoolsPage`) declare child components inside the render function → React remounts the
subtree on every state change. The `kc-stagger` one-shot is a symptom patch. **Fix:** move them to module scope.

### `/teachers/:id/*` serves two audiences
`/teachers/:id` is the admin edit page; `/teachers/:id/home` is the staff app — same prefix, different audiences, kept apart
only by authorisation. **Future:** `/admin/teachers/:id` for editing, `/app/:teacherId/…` for the app. Big refactor — flag
risk before touching call sites.

### `mock: true` flags ship to production
Career readiness ships `supervisorApproval: { approved: false, mock: true }` (and similar on `safety`). **Either** build the
real feature **or** hide the gate when `mock` is true — never ship a visibly fake gate.

### Migrations live in `server.ts`
See decision record 0009 — no migration history, a very long `server.ts`. Revisit if the team or data grows.

### Six `ADD COLUMN … AFTER` steps still come before their anchor column
In `server.ts`, these columns are placed after a column that a later step adds: `User.photoImageId`, `SopStep.imageId`,
`SopTemplate.posterImageId`, `OperatingCost.importId`, `Department.headPositionId` and `Position.reportsToPositionId`.
They're safe today only because of the `withoutPosition` retry. That retry also hides a mistyped anchor: the column is
silently added at the end. **Fix direction:** reorder the six, then add a unit test that reads the `addColumns` list and fails
when an `AFTER` anchor is added by a later step (or never). That turns the §9 rule into a check, and the retry can stay as a
safety net.

### Deleting a planner task leaves blocks that point at it
`DELETE /api/planner/tasks/:id` (`planner.controller.ts` `deleteTask`) removes only the task row. Its blocks stay in the
working week and in saved / published snapshots (`SavedTimetable.blocks`) with a `taskId` that no longer exists (the delete
dialog says so). Those blocks then show as a nameless "Task" (`staffTimetable.logic.ts` falls back to it), and the task rules
in `rules.logic.ts` skip them: no time window or "at most N at once", and they count as work time even if the task was a break.
**Fix direction:** on delete, either take its blocks out of the working week (with Undo) or refuse while it's planned; keep
published snapshots readable (copy the name / colour into the snapshot, or soft-delete tasks).
**Subjects too:** `deleteSubject` deletes the row outright, so its blocks and snapshots keep a `subjectId` that no longer
exists. The staff app then shows "Lesson" / "To be confirmed" in the default colour (`staffTimetable.logic.ts`). Fixed by the
same design: BR-PLAN-34 for tasks; BR-LIST-26 / 27 and decision 0013 (`plannedWhere`, `stampDeletedItem`) for subjects and
classes.

### Some databases have foreign keys that `server.ts` never creates
The dev database (checked 2026-11-30), and so the test `schema.sql` dumped from it, carry six Prisma-era foreign keys:
`ScheduleBlock.taskId` / `subjectId` / `classroomId` (`ON DELETE SET NULL`), `Lead.appointmentCreatedByUserId` (`SET NULL`),
`Student.leadId` / `packageId` (`RESTRICT`). `server.ts` creates none, so a database it built has none. The same action then
behaves differently per environment: on dev and in the tests, deleting a task or subject blanks those working-copy blocks; on a
database without the keys, the blocks keep an id that no longer exists (the entry above). Production wasn't checked.
**Fix direction:** decide one way (create them in `server.ts`, or drop them), check production's
`information_schema.REFERENTIAL_CONSTRAINTS` read-only, and re-dump `schema.sql`. Until then, don't rely on them: BR-PLAN-34
(`plannedWhere`) must give the same answer with or without them, and new references are checked in the service (decision 0017).

### `planner.controller.ts` is about 970 lines
It holds teachers, classes, subjects, tasks, blocks and saved timetables (the staff-record field rules moved out to
`controllers/staffRecordAccess.ts`). That's still past the clean-code limit (~800). **Fix direction:** new planner endpoints
(FB-14's lists, move, choices) go in their own controllers. Move the subjects / classes / tasks handlers out when that work
touches them.

### Changing a rule's inputs doesn't re-check blocks already placed
Decision 0010 checks every way a block *enters* the week. It doesn't cover changes to the rule inputs afterwards: a teacher's days,
hours, subjects or classes; a class's hours; a subject's length or daily limit; branch hours; a task's windows. Those change on
Edit Teacher, in Settings → Timetable, and now in the Planner's Details menu. Blocks already placed can then break a rule without
being flagged — the editor marks only clashes and missing subject / teacher (`plannerRules.ts` `clashesIn`, `missingIn`). Publish
doesn't re-check either (`publishTimetable`). **Fix:** decided in decision 0011 (flag broken blocks with `blockProblems` on the
server, refuse to publish them); remove this entry when it's built.

### A branch's working week is last write wins
`PUT /api/planner/blocks/replace` (undo / redo / clear all, `planner.service.ts` `replaceBranchWeek`) deletes the branch's
whole working week and writes the browser's copy, with no version check. Two people planning the same branch at once can
silently undo each other's work. It was rare with one planner, but decision 0034 makes every Supervisor and Operations
Manager a planner. **Fix direction:** send the week's fingerprint (`workingCopyMatch.logic.ts` `weekFingerprint`) with each whole-week write and
answer 409 "Someone else changed this week — reload" when it no longer matches.

### "Is this a real calendar day?" exists twice
`services/schoolEvents.logic.ts` has `isRealDay`; `services/staffNotices.logic.ts` `showUntilProblem` repeats the same check
inline (regex + `Date.parse` + ISO round-trip). **Fix direction:** when notices are next touched, make `showUntilProblem` use
`isRealDay` (or move it next to `malaysiaDate`) and delete the inline copy.

### `malaysiaHour` hard-codes +8
`malaysiaHour` in `services/schoolEvents.logic.ts` adds 8 to the UTC hour, beside the one copy of Malaysia time
(`MALAYSIA_OFFSET_MS` / `malaysiaDate` in `services/staffAccess.service.ts`). **Fix direction:** when `staffAccess.service.ts`
is next touched, move `malaysiaHour` there, built on `MALAYSIA_OFFSET_MS`.

### School events borrow the notices' `Actor` type
`services/schoolEventsWrite.service.ts` imports `Actor` (who is acting: account, name, staff record) from
`services/staffNoticesWrite.service.ts`, so events depend on the notices' write service for a type. **Fix direction:** when
notices are next touched, move `Actor` next to `StaffMember` in `services/staffAudience.service.ts` and import it from there
in both.

### The Notices board is only loosely bounded
The board is one load, shown 15 rows at a time in the browser (v1.228.0). School news (14 days) and events (by status and day)
are bounded in SQL, but every current notice with no Show until is sent and stays until someone ends it
(`services/staffNotices.service.ts`, `showUntil IS NULL OR >= today`). A school that never sets an end date grows the
payload for good. **Fix direction:** if it bites, page Latest on the server (cursor on the board order) or nudge posters
to end old notices; the frontend's `visibleBoard` would then show what the server sent.

### The school events managers' list reads every event, every time
`managersList` (`services/schoolEvents.service.ts`) loads all events of all years for each view, then filters in code.
Upcoming and Past aren't per year: Past is every past and cancelled event, newest first, and the browser shows 50 at a time
(`PAST_PAGE`, `pages/schoolEvents/SchoolEventsPage.tsx`) from one full load. Fine for tens of events a year; it grows every
year. **Fix direction:** bound each view in SQL (Upcoming by status and last day, Year by first day, Past by year with a
server page), keeping the tracker's `status <> 'PLANNING'` filter at the source (ADR 0026).

### The role editor doesn't show an included function
ADR 0026 says the access-role editor shows Track ticked and fixed when Plan school events is ticked, from `includes` in
`GET /auth-roles/catalog`. Not built: the catalog doesn't send it, so an admin sees Plan ticked and Track unticked although
the role does track. Access itself is right (`withIncluded` in `rolesHeldBy`). **Fix direction:** add `includes` to the
catalog's functions and show the included box ticked and disabled with "Included in Plan school events".

### Leaving a settings page can lose unsaved changes without asking
On every settings page, the Settings side menu, the top menu and the browser's or phone's own Back leave without asking:
`App.tsx` uses `BrowserRouter`, and React Router's `useBlocker` needs a data router. What does ask differs by page (checked
2026-12-07):
- **Own links / on-screen back, and closing or reloading the tab:** Talent matrix and its form pages (BR-AA-64), Edit access.
- **On-screen back / Cancel only:** Invite member.
- **Closing or reloading the tab only:** Appraisal form, Scoring form and Rating scale editors.
- **Nothing asks:** the other pages with a Save button, e.g. Notifications, Score bands, Recruitment, Practice observation.

**Fix direction:** move `App.tsx` to a data router (`createBrowserRouter`), then one shared "Leave without saving?" guard
(`useBlocker` + `hooks/useWarnOnUnload.ts`) in place of each page's own copy. It touches every route, so plan it on its own.

## Missing features
Moved to the product backlog — [`requirements/BACKLOG.md`](requirements/BACKLOG.md) (owned by the business-analyst).
