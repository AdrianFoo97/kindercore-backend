# KinderCore — Testing

> Maintained by the **`tester` agent** (`.claude/agents/tester.md`), which also owns the Test Catalog.
> Why tests use a real database: decision record 0005.

## Non-negotiables
- Every test added / renamed / removed updates the Test Catalog in the same change (`check-test-catalog.cjs` checks it).
- Every acceptance criterion (`AC-…`) has a test; every new test is proven able to fail.
- Tests that touch data use the real test database — never a mocked `db`; never fixtures from the root `test data/` folder.
- Related tests after a change; the full run **once**, before every commit; the security check (not a second full run) before
  every push — never get around the guard.
- There are no "flaky" tests: a test that fails in the full run is a real bug, even if it passes alone (CI runs everything
  together and stays red). Find the cause and fix it — usually a test depending on data another file left behind.

## When to run what

| When | Command (from the KinderCore Project folder) | What it does |
|---|---|---|
| After implementing a feature / fix | `node .claude/scripts/run-related-tests.cjs` (`--since <ref>` for committed code) | Type-check + changed tests + every existing test that imports a changed file + catalog check |
| Before committing (mandatory, once) | `node .claude/scripts/run-all-tests.cjs` | Type-check both, catalog check, ALL backend + frontend tests; records a fingerprint of the code that passed (tracked files + new files under `src/`, `docs/`, `public/`) |
| Before pushing (mandatory) | `node .claude/scripts/security-check.cjs` | Secrets in unpushed commits, vulnerable packages (new high / critical vs the baseline), the security test suites; records the commits it checked. No second full run |
| Any time | `node .claude/scripts/check-test-catalog.cjs` | Every test in both projects listed in the catalog, nothing stale |

A hook (`.claude/settings.json` → `.claude/scripts/guard-git.cjs`) **blocks a commit** unless the code on disk is exactly
what passed the full run, and **blocks a push** unless the commits being pushed passed the security check (the full-run
marker is checked only for commits).
Never get around it. Known package issues accepted as debt live in `.claude/security-baseline.json` (only the user decides
to add to it) and are listed in `KNOWN-DEBT.md`.

Single projects: backend `npm test` / `npx vitest run <file>` (needs the docker MySQL); frontend `npm run test:unit`
(frontend `npm test` is the **build**, not the tests).

## Rules
- **Backend tests that touch data use a real MySQL test DB, not a mocked `db`.** `src/tests/integration/` — `globalSetup.ts`
  rebuilds `kindercore_test` from `schema.sql` each run; tests load typed fixtures from `src/tests/fixtures/` and call
  `resetTables()` (refuses any DB not ending in `_test`). Locally this is the docker MySQL on port 3307 — dev data is never touched.
- **After a DB migration, re-dump `schema.sql`** (command in `globalSetup.ts`) or integration tests run on a stale schema.
- **A block's task, subject and class must exist** (`ScheduleBlock` has foreign keys on `taskId`, `subjectId`, `classroomId`):
  a test that loads or writes blocks naming a subject / class / task inserts that row first, or the write fails with a 500.
  Deleting a task sets its blocks' `taskId` to NULL in any week the server didn't refuse for (e.g. an older stored week).
- **A task needs a category** (`PlannerTask.categoryId` is NOT NULL): any file that inserts tasks resets and loads
  `plannerTaskCategories` from `fixtures/taskCategories.ts` (the five start-up categories, fixed ids `CATEGORY.break` …).
- **A notice needs a category** (`StaffNotice.categoryId` is NOT NULL; the server refuses a missing one): any file that inserts or
  posts staff notices resets and loads `staffNoticeCategories` from `fixtures/staffNoticeCategories.ts` (the eight starting
  categories, fixed ids `NOTICE_CATEGORY.general` … `.newStudents`). A notice edit is a full replace: its body must carry every
  field (`pinned`, `asksConfirm`, `audience.branchIds` / `departmentIds`, `keepAttachmentIds`, `categoryId`) or it is a 400.
- **An event's stage needs the stage list** (`SchoolEvent.stageId`; a new event goes on the first stage): any file that reads an event's
  stage loads `fixtures/schoolEventStages.ts` (the four starting stages, fixed ids `STAGE.initial` …) — `schoolEventsHttp.ts`'s
  `setUp` does. A file that changes the list or the "person in charge may move the stage" switch (`operation.schoolEventStages`)
  resets `SchoolEventStage` and `SystemSetting` before each test and puts the starting list back at the end. An event held as a
  month is added with `addMonth()`, and `edit()` swaps a month for dates (or back) when the override names the other. Events
  have three statuses only — `PLANNING`, `CONFIRMED`, `CANCELLED` (ADR 0025): there is no Share, Postpone or Tentative, so a
  test of "a date that can't go ahead" edits a Confirmed event's dates. Planning and tracking are two functions (ADR 0026): the
  Operations Manager (`oli`) and the Supervisor (`sam`) only **track**, so a second planner is `planner` (a school-made Plan-only
  role, no staff record) or, in `operation.schoolEvents`, `pia` (a second Principal with a staff record); `tracker` holds a
  Track-only role. A test of something only planners may do never uses `oli`.
- **Start-up migrations are tested on the real `src/server.ts`** (`startup.taskCategories.test.ts`, `startup.noticeCategories.test.ts`, `startup.eventsCategory.test.ts`, `startup.eventStages.test.ts`, `startup.eventStatuses.test.ts`): it builds its own
  `<test db>_startup_test` database from `schema.sql`, reshapes it to the release before, runs the server (`node --import tsx`)
  until "Server running", and drops the database at the end. The DB user must be able to create / drop it (as for `_test`).
- **Auto-plan picks a random seed per run**: a test comparing two weeks fixes it with `vi.spyOn(Math, 'random')` (the live
  server runs in the test's own process).
- **Pure logic** (validators, date maths, rules) → `src/tests/unit/`. Over-HTTP checks → `liveServer.ts` + `signIn`.
- **Never build fixtures from the root `test data/` folder** — real personal data; fixtures are committed to GitHub.
- **Never run two backend vitest runs at once** — they share `kindercore_test` and fail each other. That includes a run of one
  unit file: every run's global setup drops and rebuilds `kindercore_test`, so a second run started mid-way pulls the database
  from under the first ("Unknown database 'kindercore_test'"). Frontend runs don't use it and may run alongside.
- **Faking the clock over HTTP** (`vi.useFakeTimers({ toFake: ['Date'] })` + `setSystemTime`, as hr.points and
  operation.schoolEvents): sessions last 8 hours and are checked against the faked `Date`, so sign in *under* the faked clock and
  sign in again after moving it forward. With the clock frozen, rows written in one test share a time — move it on a little
  between writes when the order by time matters (histories are newest first).
- **Each file owns the rows it depends on.** Reset (`resetTables`) and insert every table a test reads — including `users`
  when the code looks up the signed-in person (e.g. a recorded "who signed off" name). Files share fixed ids such as
  `u-admin`, so a row another file left behind silently changes the result (this was `hr.observations`' "flaky" failure).
- AI is never called for real in tests — `useAiForTests(...)` fakes.
- **Frontend: what jsdom doesn't do is played by hand.** No IntersectionObserver (a list's load-more sentinel) and no real
  scroll position: fake them in the file (`noticeBoardLength.test.tsx` — `reachEnd()` fires the sentinel, `scrollTop` kept per
  element) and restore what you replaced in `afterAll`. Address changes made with `setSearchParams` / `navigate` are router
  transitions that can land a moment after other state: wait for the address with `waitFor` rather than asserting it right after
  waiting for something else (a "flaky" `?news=` check was exactly this).
- CI: GitHub Actions on every push to `test` (`.github/workflows/test.yml`: type-check + tests).

## The Test Catalog (`kindercore-frontend/src/pages/testCatalog.ts` → Admin → Test Catalog)
Every test added, renamed or removed — in either project — updates the catalog in the same change:
- `name` exactly equals the `it('…')` string; `explains` is for a non-developer (what it proves + why it matters);
- a `category` per suite (the page's main filter);
- `caveat` + a concrete `fix` on any suite that doesn't really exercise app code (it goes into the page's
  "Copy message for developer" note).

## Running tests on the test server (Test Catalog → Run)
Developer → Test Catalog shows **Run all / Run this file** (whole files, live pending → running → passed / failed) **only when the
backend has `TEST_RUNNER_ENABLED=true`** (exact value) — otherwise `/api/admin/test-runner*` answer 404 and the controls hide.
**Never set it on production.** Set it in the test server's `.env` (not in git) and local dev.
- The same flag gates **Settings → Test** (wipe leads / students / candidates, seed dummy data): their endpoints carry
  `testEnvOnly` (`middlewares/testEnv.middleware.ts`). Any new wipe / seed endpoint must use it (`security.testTools.test.ts`).
- Runs the backend suite on the server (`services/testRunner.service.ts`), one run at a time, 5-minute cap. Frontend tests
  can't run there.
- Uses `TEST_DATABASE_URL`, or `DATABASE_URL` + `_test`; refuses any DB not ending in `_test`. The DB user must be able to
  create / drop it, and devDependencies (vitest) must be installed on the server.

## Coverage gaps (still untested)
Appraisal eligibility (`eligibilityFromAppraisal`), student withdraw / reactivate / enrolment periods, the RFID scan itself
(beyond the key), the public job application + resume upload, and the candidates pipeline.
Task categories: the `/settings/timetable/tasks` → Task categories redirect (`App.tsx` route — the settings entry's `alsoAt` is tested, the
route isn't rendered); `PlannerPage` opening Details → Tasks… on the first task and passing `taskCategories[0]` to a new task
(the editor and `taskForm` are tested on their own).
Notice categories (server, Settings page, form and board filter tested): the filter not being kept between visits (AC-NB-57 — Home,
the tab bar and the bell link to the bare board address) isn’t driven across pages in a test; the board’s unread count staying
unfiltered is by design (the summary request has no filter) but isn’t asserted on a screen.
The Settings page’s drag-to-reorder (mouse) isn’t driven in a test; the keyboard / arrow reorder is the shared `useListReorder`, tested on
Task categories.
The server’s icon set isn’t checked against Font Awesome by a test (the backend has no Font Awesome; checked by hand, 2026-12-01).
Planner editor wiring inside `PlannerPage` — only the task-delete flow renders the whole page (`plannerTaskDelete.test.tsx`,
with `usePlannerData`, `useAutoSave` and the API faked — the pattern for more): naming a new timetable → `data.save` as a draft (AC-PLAN-15 — the name box itself is
tested), writing the open timetable only once the branch is resolved, using `workingCopyIs` to accept `?t=` / the
pointer (else untitled + toast) and waiting for `!blocksFetching` first, File → Open / Start new (stops when `clearAll`
fails) / Rename recording the sync record, and switching branch only after a successful `saveNow()`. The parts are tested
on their own: `useAutoSave` (save, sync record, `startFrom`, flush on leave, stale mark), `openTimetable.ts`
(`workingCopyIs`, mark expiry, `inSyncWith`), `usePlannerData` (`save` / `load` / `clearAll` / `currentBlocks` /
`blocksFetching`), the save request's `keepalive`.
`planner.controller.ts` `comparableList`'s JSON-text branch (a list column read back as a string): the test DB's driver
always returns arrays, and the function isn't exported, so no test reaches it. Staff Timetable page: only the Mine view is
rendered (`staffTimetablePage.test.tsx` — task stripes, the unlabelled "Not working" band, the day-off notice, `?day=`); By class
("Outside class hours", "N1 doesn't run on …") and My team are not rendered — the grid maths they share is tested.
Staff app: the phone's tab bar itself (`TeacherMobileNav` — which tabs show, Guides only with Operation) isn't rendered; its
`teacherNavMatch` is tested, and the desktop top bar's staff links are rendered (`navbarStaffLinks.test.tsx`). `TeacherHomePage`
passing `/teachers/:id/my-career` to the identity card isn't rendered (the card is tested with and without `to`).
Deleting a task: two people deleting / planning at the same moment (the row locks in `deleteTaskForGood`) — the server's 409
at confirm is tested, the race itself isn't. `PlannerPage` handing `tasksLoaded` to the week (the hook and the week are each
tested; the page's test fakes the data without it).

Staff noticeboard (backend: `hr.staffNotices`, `hr.staffNoticesSchoolNews`, `staffNotices.logic`; frontend: `noticeDisplay`, `noticeText`, `noticeBoardLength`,
`noticeFlows`, `teacherTabBar`, the nav tests). Screens not rendered in a test: HRMS → Staff notices (list, detail, history,
put back), the Drafts page, Settings → Staff notices (its rule `showDaysProblem` is tested, the page isn't), the
Navbar's HRMS "Staff Notices" entry, hiding school news from the board, opening a PDF, the form's "ask everyone again" choice
and its "Save and ask everyone" banner. Board length (§15, `noticeBoardLength`): the board and Past notices are rendered,
but the browser parts are played by hand — the sentinel's 200 px look-ahead (a tall screen may draw rows 16–30 at once, and
"drawn = seen") and the layout resetting the scroll on a new page aren't exercised; the AC-NB-62 unread number is the server's. A role editor that lets "Post staff notices"
be picked without HR (AC-NB-2) — the server checks only the function, as for every function; the race between "I've read this" and an
"ask everyone again" edit (the row lock in `confirmNotice`) — the stale-version 409 is tested, the race isn't; files discarded when a
create / edit throws (only a refused one is tested); `purgeOldNewsSeen` running at start-up (the function is tested, not its call in
`server.ts`).

School events — yearly planning and the simplified statuses (§15, §15.1; backend: `schoolEvents.logic`, `schoolEventStages.logic`,
`migrationSql` (`postponedAsCancelled`), `operation.schoolEventsPlanning`, `…Stages`, `…YearPlan`, `startup.eventStages`,
`startup.eventStatuses`). Not tested: the statuses move at start-up failing half-way and rolling back (ADR 0025: "a failed move rolls
back and stops start-up" — no test makes a write inside that transaction fail); the managers' Upcoming / Planning tabs (AC-EV-38, 42,
43, 44 — §15.2, not built: today's tests read the `upcoming` and `year` views); the year view's countdown words (BR-EV-44: "In 3 months", "No date") — the
server sends the month and status, the words are the screen's, and the screens aren't built yet (AC-EV-38's countdown column is checked
only once they are); a new event when the stage list is empty (only possible outside the app — it gets no stage until the next start-up
repair); the `SchoolEvent_stageId_idx` index (not asserted by the start-up test). The managers' notes leak sweep reads every staff
endpoint that carries events (board, Past notices, unread count, Coming up, the event page — as staff and as a manager's `?view=staff`
— and the bell list); a new staff endpoint that returns events must be added to it (`operation.schoolEventsYearPlan`).
