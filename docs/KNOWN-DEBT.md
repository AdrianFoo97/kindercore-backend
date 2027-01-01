# KinderCore — Known debt and gaps

> Maintained by the **`architect` agent**. Real smells in the current code: don't be surprised by them, don't make them
> worse, fix them when you're already in the area (and remove the entry when fixed).

## Debt

### Seeded accounts with published passwords may still exist on a live database (security, critical if so)
*Full security audit, 2026-12-31: findings 1 and 5, both conditional.* Two SQL files create sign-in accounts with fixed
bcrypt hashes, and the repository also holds the passwords:
- `database/setup_full.sql`, titled "Full Database Setup (Production)". Lines 212–214 insert `admin@kindercore.com` as an
  activated `SUPERADMIN` and `staff@kinderCore.local` as an activated `STAFF`. The comment at line 211 gives both passwords.
- `database/seed.sql`, lines 3–4: the same two emails, as `ADMIN` and `STAFF`. On an old install,
  `migrate_add_invite_fields.sql` then activates every existing user, and `migrate_add_superadmin_role.sql` promotes
  `admin@kindercore.com` to `SUPERADMIN`.
- `scripts/seed.js` uses the same default admin password and prints both logins (lines 92 and 216).

Sign-in only compares the hash and forces no change. So on a database built from these files, where the row is unchanged,
anyone who reads the repository signs in as SUPERADMIN. **The owner is checking the live databases** (test and production).
- **The check (read-only, never print the hashes):** does either email exist? With what role and `activated`? Does its
  `passwordHash` still equal the seeded one? If so, change the password or remove the account, then look up the account in
  the access log.
- **Fix direction (open):**
  - Remove the `User` inserts from both files. The first admin comes from an invite (`activated = 0` and a random token).
  - Stop `scripts/seed.js` printing a password.
  - Add a start-up check that refuses to start while a `User` row holds a seeded hash.

### A 500 may send the error's message on test and production (G4 unconfirmed)
*Full security audit, 2026-12-31: finding 62, conditional.* The error handler in `app.ts` hides the message only when
`NODE_ENV === 'production'` (`isProd`). Nothing in the repository sets it:
- `npm start` is `node dist/startup.js` (`package.json` line 8);
- `.env.example` doesn't list `NODE_ENV`.

If the hosting panel doesn't set it either, a 500 sends `err.message`. For example, Drizzle's "Failed query: … params: …"
shows table names and the values sent. That breaks the threat model's G4 ("a 500 in production never sends the error
message"). The `[STORAGE]` start-up warning (`server.ts` `warnIfUploadsInsideApp`) also fires only under
`NODE_ENV=production`. **The owner should confirm** whether `NODE_ENV=production` is set on the test and production hosts.
**Fix direction:** make the handler fail closed, sending the message only when `NODE_ENV` is `development` or `test`. Add
`NODE_ENV` to `.env.example` with a note.

### Open question: may HR with pay access change their own level and pay? (business-analyst and user)
*Full security audit, 2026-12-31: finding 21; left open by ADR 0085.* I6 now stops anyone but an Admin moving
their own **position** (`ownPositionRefusal`). The rest of their own pay record is still theirs to change, because
whole-school HR's scope is everyone, themselves included:
- **Their own level:** through a career step. `POST /api/teachers/:teacherId/career` is `teamPay()`, and `PUT` /
  `DELETE /api/career/:id` are `wholeSchoolHr()` + `payrollAccess()`. Each copies the latest step's level onto the staff
  record.
- **Their own pay fields:** through the staff record. In `PUT /api/planner/teachers/:id` (`updateTeacher`), the pay check on
  `PAY_EDIT_FIELDS` (`staffRecordAccess.ts`: salary, rate, salary type and the other pay fields, plus level) tests only pay
  access, never whose record it is.

That isn't access, so it falls outside I6. It is still pay with no second person approving it. The sibling pay writes already
refuse one's own: the medical own limit (`ownClaimRefusal`, `medicalClaims.logic.ts`) and pay incentives
(`ownIncentiveRefusal`, `payIncentives.logic.ts`). **To decide:** is there an own-record rule for level and pay ("nobody
changes their own pay, admins excepted, or included")? If so, the business-analyst writes it as a business rule. It then
becomes one shared check, like `ownPositionRefusal`, on every route that writes pay or level, with security test cases.

### The attendance reader key isn't set on test or production
`POST /api/attendance/scan` (`readerOrStaffMiddleware`) is enforced only once a reader key exists. None is set on test or
production (as of 2026-12-15), so the scan is open there: anyone with a card number can record attendance and gets back the
child's name and, since ADR 0036, a 5-minute link to the child's greeting clip. Start-up logs a `[SECURITY]` warning.
**Fix direction:** an admin generates the key in Settings → Attendance Reader on test, then production, and each RFID reader
is set to send it as `X-Reader-Key`. Then remove this entry and the caveat on `be-security-public-endpoints` in the
frontend's `src/pages/testCatalog.ts` (the tester's).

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
**Fix direction:** decide one way (create them in `server.ts`, or drop them), check production read-only with
`SHOW CREATE TABLE` (its `information_schema` lists no constraints — `SECURITY.md`), and re-dump `schema.sql`. Until then,
don't rely on them: BR-PLAN-34 (`plannedWhere`) must give the same answer with or without them, and new references are
checked in the service (decision 0017).
**The other way round:** production had a key that dev doesn't, `ScheduleBlock_teacherId_fkey` (→ `Teacher`). It rejected
every placeholder block (the Auto-plan 500). It was dropped on production on 2026-12-17, start-up now drops it wherever it is
(FB-106 task 0, `ARCHITECTURE.md` §9), and `database/setup_*.sql` no longer create it.

### The Database Design page probably shows no foreign keys on production
Admin → Database Design (`controllers/db-schema.controller.ts`, lines 145–158) reads single-column unique keys from
`information_schema.STATISTICS` and foreign keys from `KEY_COLUMN_USAGE`. On production `KEY_COLUMN_USAGE` returns nothing for
the app's DB user (`SECURITY.md`), so the page probably shows no foreign keys there (and possibly no unique marks). Display only:
nothing acts on it. **Fix direction:** if it matters, read each table's `SHOW CREATE TABLE` instead (one copy with
`teacherForeignKeysIn`, `db/migrationSql.logic.ts`); check what production actually shows first.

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

### Appraisal forms' locked position reads lock the whole `AppraisalAssignment` table
`AppraisalAssignment` has no index on `templateFamilyId`. It has only the primary key and the `positionId` and `teacherId`
indexes (checked 2026-12-17 in `server.ts`, `src/tests/integration/schema.sql` and the dev DB; `database/setup_*.sql` don't
create the table). So `familyPositionIds(…, lock = true)` in `appraisalTemplates.service.ts` (`… WHERE templateFamilyId = ?
FOR UPDATE`) scans the table and locks every row. Make live (`activateTemplate`), changing a form's positions
(`setFamilyPositions`) and deleting a draft (`deleteDraft`) therefore run one at a time across the whole kindergarten, not
per form. This is still correct (ADR 0040's lock order holds); it is only coarser than that record's "small and short". Low
priority: the table holds a few rows per form.
**Fix direction:** add `KEY AppraisalAssignment_family_idx (templateFamilyId)` to the `CREATE TABLE` in `server.ts`, plus an
`ALTER TABLE … ADD INDEX` start-up step for existing databases (next to the other `ADD INDEX` steps), and the index in
`schema.ts`. Re-dump `schema.sql` and run `npm run arch:gen`. Then remove this entry and the note in ADR 0040.

### Who is planned: what FB-106's first slice leaves for later
*Checked against the built slice, 2026-12-17 (backend `009a61c`, frontend `941f5c3`), and against ADR 0041's per-person Staff
to plan, 2026-12-18.* Built so far:
- leavers, removed records and switched-off staff are out of the Planner;
- publish and schedule are refused while a timetable holds them.

These still wait:
- **The planners' last-day notification** (BR-PLAN-71's notice, AC-PLAN-87). Build it **with BR-PLAN-70** (HR told how many
  planned blocks a Last Working Day touches; a position change no longer matters, BR-PLAN-65). Both need "where is this person planned", which should be
  one copy: add a `'teacher'` kind to `services/planner/plannedWhere.logic.ts`, matching `teacherId` and
  `assignedTeacherIds`. Fire both from the staff-record save.
- **The rest of BR-PLAN-63.** Everything here waits on 0011's BR-PLAN-37 to 42:
  - the editor's marker from the server's problems (BR-PLAN-37);
  - the live timetable's red warning and the planners' notice (BR-PLAN-41);
  - a due scheduled timetable held when it holds someone not planned (BR-PLAN-42);
  - a locked lesson on them getting a new teacher from Auto-plan (Q23 (a), AC-PLAN-77).

  When 0011's `publishBlockers` is built, fold the separate `NOT_PLANNED` publish check into it (ADR 0039).
- **BR-PLAN-69's full count.** The warning before someone is set to Not planned should count their planned blocks in
  every branch's working copy and in the published and scheduled timetables, at which branches (BR-PLAN-36's count).
  The Staff to plan pop-up's "What Save will do" line counts only the blocks in the timetable open in the editor, from
  what the browser holds (ADR 0041). **Fix direction:** a dry run on `PUT /api/planner/staff-to-plan`, or a read
  beside it, built on the `'teacher'` kind of `plannedWhere.logic.ts` above.
- **BR-PLAN-72:** refuse to schedule past the Last Working Day of anyone on the timetable, and hold a scheduled one whose
  date passes someone's last day. Until then, a scheduled timetable still goes live with a leaver on it. The release note
  should say so.
- **The old Staff to plan key is still skipped by `GET /api/settings`** (`LEGACY_STAFF_TO_PLAN_SETTING`,
  `settings.controller.ts`) in case a failed start-up move left the row behind (ADR 0041). **Fix direction:** once test and
  production have both logged `[migrate] Staff to plan moved…` (or have no row), remove the skip. The constant stays for
  the start-up step.

### Rewards to Deliver's Delivered and Cancelled pages sort without an index
*Checked against the B11 build, 2026-12-18 (uncommitted then).* `RewardRedemption_status_idx` is `(status, redeemedDate)`,
which fits the Open list. Delivered and Cancelled (`listAllRedemptions`, `redemptions.controller.ts`) sort by
`deliveredAt` / `cancelledAt`, then `createdAt` and `id`, newest first, 50 a page by `OFFSET`. B11 added no index, so each
page reads every row of that status and sorts it. Harmless at a school's size (a few hundred rewards a year); it grows every
year and `OFFSET` gets slower with each page. **Fix direction:** when it shows, add `(status, deliveredAt)` and
`(status, cancelledAt)` indexes (a start-up `ALTER` in `server.ts`, `schema.ts`, re-dump `schema.sql`, `npm run arch:gen`),
or move the pages to a keyset cursor on the sort columns.

### A redeem or a grant whose answer is lost can be made twice
The server may have saved it when the screen shows a failure, and a second confirm is a new redeem or grant. The screens can
only say to check first, and Deduct points (`DeductPointsModal.tsx`) doesn't say even that. The ledger lock doesn't help, as
both sends are valid. **Fix direction:** ADR 0047 (proposed): the screen picks the ledger row's id, so the same confirm
counts once.

### `PointsEarningRule.category` is still in the database
No code uses it since 1.257.0 (core values replaced it, ADR 0044) and it has left `schema.ts`. The column stays one release,
because an older server still running during a deploy reads it. **Fix direction:** in the first release after 1.257.0 is in
production, drop it in `server.ts` (and from the `CREATE TABLE`), then re-dump `schema.sql`. A reward's `category`
(`PointsRewardItem`) is a different column and stays.

### `StaffNoticeCategory` and `StaffNotice.categoryId` are unused and can be dropped
Since ADR 0075 the board's kinds are fixed in code (`noticeKinds.logic.ts`), and nothing reads or writes the category list
or a notice's `categoryId`. 0075 kept both one release, and it shipped in 1.269.0 (now on production), so they can go.
What's still there:
- `server.ts`: the table's `CREATE TABLE IF NOT EXISTS` (~line 1286), its `builtIn` enum step (~2248), the `StaffNotice`
  `ADD COLUMN categoryId` and `ADD INDEX StaffNotice_categoryId_idx` steps (~1633–1634), and the NULL-able fix-up (~2316).
- `db/schema.ts`: `staffNoticeCategories` and `StaffNotice.categoryId` with its index.
- Six integration tests reset or import `staffNoticeCategories` (`hr.staffNotices`, `hr.staffNoticesSchoolNews`,
  `hr.schoolVisitsBoard`, `operation.schoolEvents`, `schoolEventsHttp.ts`, `security.httpMatrix`).
- `dbTableNotes.ts` marks the table "Unused — drop next release".

**Fix direction:** in one release, remove them from `schema.ts`, the tests and the start-up `CREATE` / `ADD` steps, then
drop the index, the column and the table with guarded steps that ignore only "already gone" (as 0087 does for
`User.profileIcon`). Re-dump `schema.sql`, run `arch:gen`, and remove the `dbTableNotes.ts` line. A rollback re-creates
them empty through the old release's start-up steps. The same overlap caveat as 0087 applies.

### A bell for "everyone who can act" checks each account's roles one at a time
`notify` (`services/notifications.service.ts`) reads every activated account, then calls `rolesHeldBy` for each one in a
loop (`may`). `rolesHeldBy` is 2–4 queries plus 3 per role held, so a school of 40 accounts with two roles each is about 400
queries in a row, and it is awaited in 18 places. Since B11 the redeem waits for `REWARD_REDEEMED` before its
201, so a staff member's redeem slows as the school grows (dev has 6 accounts, so it doesn't show there). It never fails the
request (`notify` catches everything). **Fix direction:** work out who may receive it in bulk: one read of every account's
role ids (`UserAuthRole` + position roles) and one read of those roles' modules and functions, then `mayReceive` in memory,
keeping `withIncluded`. Or, cheaper first step, send the bell after the reply.

### Finding who is told of a training proof still costs a few queries per candidate
`trainingRecordersOf` (`services/trainingRecorders.service.ts`; ADR 0095 §3) first narrows the field to likely candidates:
admins, and accounts holding a role that grants "Record staff training" (leavers skipped). It then checks them 3 at a time.
Each candidate still costs a few queries:
- `recorderActorFor` resolves their grants (`resolveGrants`);
- then `staffScopeFor` resolves them a second time;
- then, without Whole-school HR, `lineBelow` reads the whole `Teacher` table once per candidate.

It runs after the send's commit, and a failure only logs (`proofSent`), so it slows the 201 but never loses the proof. At
a few hundred staff with a handful of recorders this is fine. **Fix direction:**
- pass the grants `recorderActorFor` already has into the scope check;
- read the Reports-to map once for the whole batch, then use `teamOf` in memory.

The same bulk approach would serve `notify` (the entry above).

### A training proof's send can answer 500 though the proof is saved
`postProof` (`controllers/trainingProofs.controller.ts`) commits the proof and keeps its files, then calls `proofSent`. That
tells the deciders (inside a `try`) and reads the reply back with `proofView`, outside the `try`. If that read throws, for
example on a lost connection, the sender gets a 500 although the proof, its files and its history line are saved. A retry
is then refused with "A proof of this course is already waiting for approval." It is rare, and no data is lost. **Fix
direction:** build the 201 from the saved row and files already in hand, or catch the read and answer 201 with what was
saved.

### The staff record can say a bell's proof is gone while the read that lists it is still coming
*Code review nit, 2027-01-01, left for later.* On the staff record's Training section, opened from a `TRAINING_PROOF_SENT`
bell (`?tab=training&proof=<id>`), the `linkCheck` effect (frontend `pages/externalTraining/StaffTrainingSection.tsx`)
decides whether to show "That proof is no longer waiting." It decides once per link, on whatever record is cached when
the link changes.
- If that cached record is from before the proof was sent, and the bell's own refetch of `['training-records']` is still
  in flight, the check finds no such proof in `waiting[]` and shows the line.
- The next read then lists the proof and tints it, but the line stays, because the check doesn't run again for the same
  link.
- Only the words are wrong: Approve and Reject still work on the listed proof.

**Fix direction:** decide "gone" only on a read that finished after the link changed. Note `dataUpdatedAt` when `linked`
changes, and skip the check until the query's `dataUpdatedAt` is later than that.

### Sign-in still decides "left" by the Last Working Day alone
*Checked 2026-12-18.* The one rule for current staff is now `isCurrentStaff` (`services/staffAccess.service.ts`: an active
record whose Last Working Day hasn't passed). Sign-in (`auth.controller.ts` login) and the session check (`authMiddleware`,
`auth.middleware.ts` ~line 91) still call `hasLeft(resignedAt)` only, and never read `Teacher.isActive`. So a removed
record with no Last Working Day, whose account is still activated, signs in and keeps its session. Points and the Planner
already treat that person as left. ADR 0027 calls its "current" rule (`isActive` and not `hasLeft`) "the same rule as
sign-in"; sign-in has only the date half.
**How likely:** low today. Removing a record (`deleteTeacher`, `planner.controller.ts`) stamps today as the Last Working
Day when none is saved, so the person is out from the next Malaysian day. Dev has no removed record without one (0 of 20,
checked 2026-12-18). The gap opens only if HR clears the Last Working Day of a removed record (`PUT
/api/planner/teachers/:id` takes `isActive` and `resignedAt` separately; the Staff page offers no such step), or for older
rows removed before `deleteTeacher` stamped a date. The access is whatever their roles still give. **Assessment:** fix soon,
in the next change that touches auth, not as a hotfix. It is two small edits and closes a "removed but can still sign in"
hole. **Fix direction:** select `isActive` in both places and use `isCurrentStaff` (keeping `STAFF_LEFT_CODE`); add a security test (removed, no Last Working Day → 403 at sign-in and 401 mid-session). Before release,
check production read-only: `SELECT … FROM Teacher t JOIN User u ON u.teacherId = t.id WHERE t.isActive = 0 AND
t.resignedAt IS NULL AND u.activated = 1`. Personal tasks (`personalTasks.service.ts`), the Leaderboard's All time board
(`pointsStandings.service.ts` `today`) and an event's person in charge (`schoolEvents.service.ts` `inChargeOf`) also use
`hasLeft` alone; move them to `isCurrentStaff` when each is next touched.

### Reports to can be bent to grant points, and leaves no trace
*Code review of the ADR 0042 build, 2026-12-18; left as is.* Who may change someone's points now follows Reports to.
Reports to is an HR-only field, and `checkReportsTo` (`reportsTo.service.ts`) lets any Management-department person be
someone's manager. So whole-school HR in a Management department can set someone's Reports to to themselves, grant or
deduct, and set it back. The grant row records who did it (`createdByName`); the two Reports-to changes aren't recorded
anywhere. **Open with the user and the business analyst:** a Reports-to history (like `StaffChangeLog`, ADR 0012) or a
notification to the person and their real manager. **Fix direction:** once they decide, log every Reports-to change
append-only in the same transaction as the edit.

### `POST /api/planner/blocks/copy-week` is unused and checks almost nothing
The frontend has `copyWeek` in `api/planner.ts`, but no page calls it (checked 2026-12-17). The endpoint copies a whole
week without the planner rules. ADR 0039 adds only the "not planned" refusal to it. **Fix direction:** retire the
endpoint and `copyWeek`. Keeping it means it needs the same checks as load.

### Payroll works out "the career record in effect" twice more, by its own copy
*Found while building ADR 0096, 2027-01-01.* The one copy is pure `careerRecordInEffect` (`services/careerRecord.logic.ts`;
ARCHITECTURE.md §4), used by `salary.controller.ts` and `ownLadderPositionIds`. `services/payroll.service.ts` still has two
copies of its own, each grouping the records by person, sorting them newest first and taking the first one started by
then (`getEffectiveCareer`): in `computeMonthlyPayroll` (about lines 95–113) and in `computeTeacherWeightsByMonth` (about
lines 265–282). They give the same answer today, so nothing is wrong yet, but a change to the rule (e.g. two records on
one day) would have to be made in three places. **Fix direction:** group the records once, then call
`careerRecordInEffect(list, asOf)` in both places (the rule has its own unit test, `careerRecord.logic.test.ts`).
`hr.payroll.test.ts` covers the monthly payroll (a promotion from the month it takes effect). The profit-share weights
copy needs a weights test first, with a promotion inside the year, before it is moved.

### A pay field sent unchanged lets HR without pay access test a guess (security, low)
`updateTeacher` (`planner.controller.ts`) refuses a pay field (`PAY_EDIT_FIELDS`) only when it **changes** the stored value. A
value equal to what's stored passes as "unchanged". So HR for that person without "See pay & salaries" can test a guess in
one request: 200 = right, 403 = wrong. EPF / SOCSO / EIS are yes / no flags, so one request is enough to learn them. The
reply never shows pay (`asSeenBy`). Found by the architect on 2026-12-24, while planning ADR 0061. The new medical field is
refused whenever it is sent, and so are the training list's allowance fields (the rule: `SECURITY.md`).
**Fix direction:** for a caller without pay access, refuse any pay field that is sent, whatever its value. First check that
no screen of theirs sends pay fields it never received (the staff record's form for HR without pay). Add the rows to the
security tests.

### Upload folder paths live in a route file, so services import a route
`services/privateUploads.service.ts` and `services/speechClips.service.ts` import `PRIVATE_UPLOAD_ROOT` / `UPLOAD_ROOT` from
`routes/upload.routes.ts`, which imports the gates. So a gate that imports anything loading `privateUploads.service.ts` makes
an import cycle (it happened with the Leaderboard photos, ADR 0038 "As built"). `src/tests/unit/uploadImports.test.ts` catches a
new one. **Fix direction:** move the folder paths into a small file with no app imports (e.g. `src/config/uploadPaths.ts`), and
import them from there everywhere.

### "How many rows did that change?" is worked out in six places
A guarded status change (ARCHITECTURE.md §4) needs the rows a statement changed. Each file has its own helper:
`affected` in `controllers/sop-revisions.controller.ts`, `services/personalTasks.service.ts`,
`services/schoolEventsWrite.service.ts`, `services/staffNoticesWrite.service.ts` (all a number) and
`services/planner/publishing.service.ts` (a boolean); `controllers/operatingCost.controller.ts` (`deleteCategory`) reads
`affectedRows` inline (checked 2026-12-31). **Fix direction:** one `rowsChanged(result): number` in `src/db/`, used by all
of them, then name it in §4 in place of the local helpers.

### The Rewards palette's `RC.sub` is the same colour as `RC.body`
In the frontend's `pages/rewards/rewardsUi.tsx`, `RC.sub` and `RC.body` are both `STAFF.ink`, so `RC.sub` has 26 uses that
mean nothing different (checked 2026-12-31). **Fix direction:** replace `RC.sub` with `RC.body` and remove it, or give it a
real secondary tone if the design wants one (ui-ux-designer).

### A guide's steps page reads the guide again after a hop to Propose or Poster
`SopTemplateStepsPage` reads the guide and its steps under keys ending `'or-not-found'` (ARCHITECTURE.md §8). The Propose and
Poster pages use the plain keys, so going there and back loads each guide read once more (reported in the 2026-12-31 code
review, not measured). Harmless, a little slower. **Fix direction:** if it matters, seed one cache from the other on success,
or have every guide page read the guide the same way.

### Malaysia time is worked out in more than one place
The one copy of Malaysia time is `services/staffAccess.service.ts`: `MALAYSIA_OFFSET_MS`, `malaysiaDate` and, since
2026-12-15, `malaysiaMonthStart` / `malaysiaMonthIndex` (the school news month total uses them), and since ADR 0082 the
plain-date `mondayOf` / `dayBefore`. Other copies (checked 2026-12-30):
- `malaysiaHour` in `services/schoolEvents.logic.ts` adds 8 to the UTC hour.
- `incidents.controller.ts` and `staff-joins.controller.ts` each work out today's date by adding `8 * 60 * 60 * 1000`
  (checked 2026-12-17; the points `todayISO`, now in `controllers/pointsShared.ts`, already uses `malaysiaDate`).
- `appraisal.service.ts` and `appraisalSchedule.logic.ts` each have their own `MALAYSIA_UTC_OFFSET_MS`.

**Fix direction:** when each file is next touched, use `malaysiaDate` (and export `MALAYSIA_OFFSET_MS` instead of a copy).
Move `malaysiaHour` into `staffAccess.service.ts`, built on `MALAYSIA_OFFSET_MS`.

### Stored links are checked in more than one place
The one copy is `validators/webLink.ts` on save (`webLink` / `isWebLink`, https only) and the frontend's
`utils/externalLink.ts` on drawing (`isSafeExternalUrl`, https only). Other copies (checked 2026-12-30):
- `validators/candidate.validator.ts` has its own `httpsUrl` (https only) for resume links.
- Checklist links have their own rule, which also takes `http://` and an in-app path ("/…"): `checklistLinkProblem`
  (`services/checklist.logic.ts`) on save, and the frontend's `isExternalLink` (`pages/checklistItems.ts`) on drawing
  (`components/onboarding/ChecklistLinkButton.tsx`). No `javascript:` gets through, so this is a copy, not a hole.

**Fix direction:** move `httpsUrl` onto `webLink` when candidates are next touched. For checklists, decide whether
http links stay allowed; if not, check the web part with `isWebLink` and draw it with `isSafeExternalUrl`.

### RM figures are formatted in many places
The one copy is the frontend's `utils/money.ts` `formatMoney` ("RM 1,116.56", always two decimals; moved there from
`pages/operations/pnl-import/format.ts` at FB-102 B9). Older copies (frontend, checked 2026-12-17):
- **The same format, under another name:** `fmtPrice` in `PackagesPage.tsx`, `fmtRM` in `AnnualBonusPage.tsx` and
  `ProfitSharingPage.tsx`, `rm` in `profitSharing/PublishMonthsPanel.tsx`. Near copies: `fmtRM` in
  `purchases/purchaseDisplay.ts` and `formatPrice` in `PackageSettingsPage.tsx` (`toFixed(2)`, no thousands comma).
- **Other looks** (whole ringgit, up to two decimals, a minus sign, compact "RM 1.2k"): `fmtRM` / `fmtRM0` / `fmtRMCompact` /
  `fmtCurrency` / `rm` in about fifteen more files, among them `teachers/helpers.ts`, `operations/operating-costs/shared.ts`,
  the `analysis/` pages, `TeacherCompensationPage.tsx`, the staff Pay pages, `settings/payRange.ts` and
  `settings/SeniorityWagesCard.tsx`.

**Fix direction:** when a page is next touched, swap a same-format copy for `formatMoney`. For another look, first decide
whether the page should keep it; if so, add it to `utils/money.ts` as a named option rather than another local copy.

### School events borrow the notices' `Actor` type
`services/schoolEventsWrite.service.ts` imports `Actor` (who is acting: account, name, staff record) from
`services/staffNoticesWrite.service.ts`, so events depend on the notices' write service for a type. **Fix direction:** when
notices are next touched, move `Actor` next to `StaffMember` in `services/staffAudience.service.ts` and import it from there
in both.

### The Notices board is only loosely bounded
The board is one load, shown 15 rows at a time in the browser (v1.228.0). School news (by its "Show school news for" setting,
1–30 days) and events (by status and day) are bounded in SQL, but every current notice with no Show until is sent and stays until someone ends it
(`services/staffNotices.service.ts`, `showUntil IS NULL OR >= today`). A school that never sets an end date grows the
payload for good. **Fix direction:** if it bites, page Latest on the server (cursor on the board order) or nudge posters
to end old notices; the frontend's `visibleBoard` would then show what the server sent.

### Every notice that asks for confirmation is read on each board and badge load
`boardPosted` (`services/staffNotices.service.ts`) keeps every posted notice with `asksConfirm` whatever its Show until,
because whoever hasn't confirmed keeps it (BR-NB-137). So each board read and each unread-badge read loads every
confirm-asking notice ever posted, then filters by audience and `stillOnBoard` in code. Fine now; it grows by about 36 a
year and never shrinks. **Fix direction:** bound it in SQL, for example only confirm-asking notices the reader hasn't
confirmed (a join on their seen rows), or those within an age limit the school sets.

### The school events managers' list reads every event, every time
`managersList` (`services/schoolEvents.service.ts`) loads all events of all years for each view, then filters in code.
Upcoming and Past aren't per year: Past is every past and cancelled event, newest first, and the browser shows 50 at a time
(`PAST_PAGE`, `pages/schoolEvents/SchoolEventsPage.tsx`) from one full load. Fine for tens of events a year; it grows every
year. **Fix direction:** bound each view in SQL (Upcoming by status and last day, Year by first day, Past by year with a
server page), keeping the tracker's `status <> 'PLANNING'` filter at the source (ADR 0026).

### Medical claims and their receipts are never removed
BR-MED-30 (kept 7 years after the end of the year a claim was paid, then removed with its receipts and history ⚠ to confirm
with the accountant) isn't built. Claims, `MedicalClaimFile` rows and the files in `privateFolder('medical-claims')` stay
forever; only a deleted claim's receipts are removed (after its commit). **Fix direction:** an hourly or daily job started in
`server.ts`, like `endRequestFiles` (ADR 0054): pick claims paid in a year that ended over 7 years ago, delete each claim, its
file rows and history in one statement re-checked against the cut-off, then the files, taking the folder as an argument so
tests can't touch a real one (SECURITY.md).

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

### Only one of the three search pickers honours a disabled or search-only option
`SearchOption` (frontend `components/common/SearchSelect.tsx`) gained `disabled` (listed, greyed, not pickable) and
`searchOnly` (listed only while a search matches, e.g. staff who have left) at FB-102 F1. Only `MultiSearchSelect.tsx`
reads them. `SearchSelect` and `FilterMultiPill` share the type but ignore both, so an option marked either way is shown and
picked like any other there. Nothing passes them to those two today (checked 2026-12-18). **Fix direction:** when either is
next touched, honour both the way `MultiSearchSelect` does (greyed after the pickable rows, never taken by Select all), or
split the two flags into a type only `MultiSearchSelect` takes, so the compiler stops a caller relying on them.

### The staff app's "pill over a select" is copied, not shared
*Code review, 2027-01-01; a shared `StaffPillSelect` was suggested, not built.* The staff look for a choice (words and a
chevron in a pill, with an invisible native `<select>` laid over it so a tap opens the phone's own picker, focus ring
`kc-select-pill`) is drawn separately on each page. The review named three: the timetable, guides and notices. Found by
`kc-select-pill` (frontend, checked 2027-01-01): `pages/timetable/TeacherTimetablePage.tsx` (whose timetable),
`pages/operations/SopSortSelect.tsx` (`quiet`) and `pages/operations/guideView/SectionSelect.tsx` (staff), and also
`pages/career/StaffMissionBoard.tsx`. The notices copy wasn't found by that class. **Fix direction:** one
`StaffPillSelect` in `components/common/` (label, value, options, busy), with the ui-ux-designer. Move each copy to it
when its page is next touched.

### `DeleteDialog`'s busy label is "…"
While it works, the confirm button of frontend `components/common/DeleteDialog.tsx` reads only "…" (`loading ? '…' :
actionLabel`). Screen readers say nothing useful and the button changes width. The UI convention is a verb in progress
("Removing…", "Cancelling…"). **Fix direction:** a `busyLabel` prop (default from `actionLabel`, e.g. "Delete" →
"Deleting…"), keeping the button's width.

### A `GET` that writes would write as the person in View Staff App (security, not audited)
In an admin's View Staff App window (ADR 0067), `authMiddleware` swaps `req.user` to the person and only refuses
methods other than `GET` / `HEAD`. A `GET` handler that writes on the side would therefore write as the person, with
nothing to show an admin caused it. Examples would be a row made "the first time it's read", a seen or last-opened stamp,
or a lazily created default. For staff with no activated account it would write the stand-in id
`view-as-no-account:<teacherId>`, which is no real `User` id. Nobody has checked the `GET` routes for this yet.
**Fix direction:** go through every `GET` route under `authMiddleware` for inserts / updates (the `ensure*` helpers, any
"create if missing"). Move each write to a `POST` the screen calls, or skip it when `req.viewAs` is set. The reviewer
treats a new write on a `GET` as a bug.

### Saving the company missions is last write wins
`company_missions` (and `company_vision`) are saved through the generic `PATCH /api/settings/:key` (ADR 0070), which
has no "changed meanwhile" check. If two admins edit the missions at once, the later save silently replaces the earlier
one. Core values don't have this problem: their own `PUT` answers 409 `CORE_VALUES_CHANGED`. This was accepted for now
(2026-12-29) because only admins edit missions and they rarely change. **Fix direction:** send the list the screen
loaded as `before`, compare it under a row lock like `nextCoreValues`, and answer 409 when it differs. Alternatively,
give missions their own `PUT` beside the core values one.

## Makes selling harder later (ADR 0035, parked)
Each entry below is fine while the app serves one school, but each one makes ADR 0035 dearer to build. The rules that stop
new cases are in "Keep it sellable" (`ARCHITECTURE.md`). The other single-school shapes are planned for in ADR 0035 §1 step 4
and are not debt: `sse.ts`, the `lastRecorded` / `modelLists` caches, one upload root, one CORS origin, the cookie and the
four jobs. Checked 2026-12-14.

### *Selling:* the school's identity is in the frontend code
There is no setting for the school's name or logo. Ten Toes Preschool is hard-coded in the frontend in these places:
- `index.html`: the `og:site_name`, `og:title` and `og:image:alt` link-preview tags.
- `utils/linkPreview.ts`: the enquiry card's `alt` text.
- `/logo.png` and its `alt` text on `ApplyPage.tsx`, `EnquiryFormPage.tsx` and `LandingPage.tsx`. `ApplyPage.tsx` also uses
  the logo's brand colours.
- School copy on the enquiry form (a "Ten Toes Bukit Indah" referral line).
- `LandingPage.tsx` (`/enquiry`, about 1,000 lines): the school's own marketing page, with its photos, videos and
  testimonials in `public/`.
- `LeadsPage.tsx`: the default WhatsApp templates (`whatsapp_template` / `whatsapp_confirm_appt_template[_zh]`) say
  "Ten Toes Preschool" or "KinderTech".
- `CandidatesPage.tsx`: the default interview-confirmation template holds a street address and a Maps link. It should use the
  branch's `address` / `mapsUrl`.

The product name KinderTech is fine to keep in code (the Navbar, sign-in, the invite email). A second school's deployment
would still show Ten Toes on every public page and link preview. ADR 0035 §1 wants one build, with the name and logo fetched
when the page runs.

**Fix direction:** before customer 2 (ADR 0035 step 1):
- Add school name and logo settings (Settings → Company).
- Use `{{schoolName}}` / `{{address}}` in the default templates.
- Make the public forms read the name and logo at run time.
- Make the link-preview tags per host. They are static HTML, so the build or the web server has to write them.
- The user decides whether `/enquiry` stays in the product (a page each school can set up) or moves to the school's own
  website.

### *Selling:* the admin rule has copies outside `isAdminRole`
- **Backend:** `role === 'ADMIN' || role === 'SUPERADMIN'` is written out again in four files:
  - `adminMiddleware` itself (`auth.middleware.ts`);
  - `me.controller.ts` `getMyPermissions`;
  - `appraisalRuns.service.ts`, twice;
  - `notifications.service.ts` (a local `isAdmin`).
- **Two function lists:** `getMyPermissions` gives admins every function from the `AuthView` table, but everyone else gets
  functions from `ACCESS_FUNCTIONS` in code.
- **Frontend:** about 25 checks in 18 files read `user.role` directly instead of `usePermissions().isAdmin`. Most are in
  `Navbar.tsx`, `ManageUsersPage.tsx` and the Settings pages.

ADR 0035 puts the plan check ahead of the admin bypass. Every copy is one more place to change, and one more place where an
admin would get past a locked add-on.

**Fix direction:** route every backend copy through `isAdminRole`. When `getMyPermissions` is next touched, give it one
function list. Move frontend checks to `usePermissions` when each page is touched.

### *Selling:* stored files don't all go through `privateUploads.service.ts`
Most files go through `privateUploads.service.ts` (greeting clips too since 2026-12-15, ADR 0036). Two kinds have their
own folders and path code:
- **Résumés:** `candidates.controller.ts` (`RESUMES_DIR` and its own path-escape check) and `candidates.routes.ts`
  (`TMP_RESUME_DIR`).
- **Bug-report photos:** `upload.routes.ts` (`BUG_REPORTS_DIR`), in the public `UPLOAD_ROOT`.

ADR 0035 step 4 needs one folder per kindergarten. Every place with its own path code is one more place to change.

**Fix direction:** move résumés into `privateUploads.service.ts`, served by id, signed in. Then the folder can be split per
kindergarten in one place.

### *Selling:* the app's own address and Google sign-in are set up in several places
- **The app's address:** `FRONTEND_URL` is read in five places: CORS (`app.ts`), the invite and reset links
  (`auth.controller.ts`, twice), the Google return (`google.controller.ts`) and `cookieSecure` (`session.service.ts`).
- **Google sign-in:** the `google.auth.OAuth2` client is built from env in seven places: `candidates.controller.ts` four
  times, `leads.controller.ts` twice and `google.controller.ts` once.
- **New-lead alerts:** these go to one Slack webhook from env (`SLACK_WEBHOOK_URL`, `leads.controller.ts`). It is a school
  setting kept in env.
- **Email sender:** the invite email's sender is the `SMTP_USER` env value, with "KinderTech" as the sender name.

ADR 0035 step 4 needs the address to come from the request's host. It also needs Google's return to carry the kindergarten.

**Fix direction:** one `appUrl()` helper and one `googleClient()`, used everywhere. When leads are next touched, make the Slack
webhook a `secret.*` setting.

### *Selling:* Backend Architecture and Database Design are open to every school admin on production
`GET /api/admin/architecture` and `GET /api/admin/db-schema` are behind `adminMiddleware` only (`admin.routes.ts`). The SPA
routes `/admin/architecture`, `/admin/database-design` and `/admin/test-catalog` check only the role in each page. The Test
Catalog runner and the wipe / seed tools are already `testEnvOnly` / `TEST_RUNNER_ENABLED`. For one owner-developer this is
harmless. For a customer's admin, it exposes the whole schema and route map. ADR 0035 says these pages are vendor-only.

**Fix direction:** in ADR 0035 step 1, put both endpoints behind a dev / test-only gate and hide the three pages and their menu
links there. This needs the user's OK first if they use the pages on production today.

### *Selling:* the public enquiry form has a second limiter in a module-level list
The enquiry form is already limited per IP in `app.ts` (`leadCreateLimiter`). `leads.controller.ts` adds its own:
`recentSubmissions` allows two submissions per phone or IP each minute. That array is trimmed by a `setInterval` that starts
when the module is imported, outside `server.ts`. ADR 0035 §1 doesn't list it. In a shared app, it would count one school's
parents against another's.

**Fix direction:** when leads are next touched, move the per-phone check into `app.ts` next to `leadCreateLimiter` and delete
the array and its timer. At step 4, add the kindergarten to the limiter keys there.

## Missing features
Moved to the product backlog — [`requirements/BACKLOG.md`](requirements/BACKLOG.md) (owned by the business-analyst).
