# KinderCore — Testing

> Maintained by the **`tester` agent** (`.claude/agents/tester.md`), which also owns the Test Catalog.
> Why tests use a real database: decision record 0005.

## Non-negotiables
- Every test added / renamed / removed updates the Test Catalog in the same change (`check-test-catalog.cjs` checks it).
- **Test-first, with the `tdd` skill** (`.claude/skills/tdd/` — SKILL.md, tests.md, mocking.md; the user's choice, 2026-12-30;
  it wins over this file where they differ). The seams (public interfaces) under test are agreed with the user before any
  test is written — each with what it catches and misses; no test at an unconfirmed seam. Then one vertical slice at a time:
  one failing test, run and **seen red** (the failure pasted) before its code exists, then the builder makes it green. A bug
  fix's test is red on the old code first. Red first is the proof a test can fail — no separate break-and-restore runs.
  Refactoring is code review's, not the loop's.
- Every acceptance criterion (`AC-…`) has a test at an agreed seam. Tests check behaviour through the public interface, with
  expected values from an independent source (the spec, a worked example) — never recomputed the way the code does it.
- Tests that touch data use the real test database — never a mocked `db`; never fixtures from the root `test data/` folder.
- Related tests after a change; the related checks over all uncommitted changes before every commit; the security check
  before every push; the full run **once**, on the committed code, only before a push to **production** (user, 2026-12-22:
  "before pushing to production, only do full test; when push to test environment, only do important test") — normally on
  GitHub after the push to test, locally as the backup — never get around the guard.
- There are no "flaky" tests: a test that fails in the full run is a real bug, even if it passes alone (CI runs everything
  together and stays red). Find the cause and fix it — usually a test depending on data another file left behind.
- **The local full run is resumable, and a pass is kept only while nothing reaching the test changed.** A file's pass on earlier
  code still holds when only `src/` or `docs/` files changed and none of them is the test, something it imports (transitively)
  or a setup file. Tests that read files or glob modules (themselves, or through source they import) always run again; any other
  change (`package.json`, configs, `schema.sql`, `public/`, non-TS files) runs the whole repo again. A file that failed stays
  failed until a change since that failure reaches it: it still runs, but a pass alone doesn't count ("… failed in the full run
  and nothing reaching it changed since — fix it (a pass alone doesn't count), or run with --fresh"); a passing `--fresh` run
  clears it. Code changing while the run is going discards that run's passes. It won't start while an earlier run's vitest is
  still alive (it names the pid).

## When to run what

| When | Command (from the KinderCore Project folder) | What it does |
|---|---|---|
| Each slice, before its code (test-first) | `npx vitest run <the new test file> -t "<its name>"` (backend: on its own run, below) | The one new test, which must fail for the right reason — its failure is what the builder is handed |
| After the slices are green and reviewed | `node .claude/scripts/run-related-tests.cjs --only <its source + test files>` (only the function just built; `--since <ref>` for committed code) | Type-check + changed tests + every existing test that imports a changed file + catalog check |
| Before committing (mandatory) | `node .claude/scripts/commit-small-change.cjs "<what changed>"` | The related checks (`run-related-tests.cjs`) over ALL current uncommitted changes in both repos — nothing already committed; if green, records a fingerprint of the code that passed (`.claude/.last-green-run.json`, tracked files + new files under `src/`, `docs/`, `public/`) |
| Before every push, to test or production (mandatory) | `node .claude/scripts/security-check.cjs` | Secrets in unpushed commits, vulnerable packages (new high / critical vs the baseline), the security test suites; records the commits it checked. A push to test needs only this — never a full run |
| Before a push to **production** only (mandatory, once) — the normal route: **on GitHub** | related checks + commit → security check → `git push origin dev:test` in both repos → wait for `full-suite` green in both (`node .claude/scripts/github-tests-status.cjs`) → the security-auditor's diff review → `git push origin dev:production` in each repo, **each push a command on its own** | GitHub Actions runs the full suite on each push to `test` (below); the guard lets the production push through when both repos' `dev` equal their `origin/test`, both `full-suite` jobs are green in the newest `tests.yml` run on that commit, and each was tested beside the other repo's exact `dev`. Then `check-migrations.cjs` when migrations changed |
| Before a push to **production** — the backup route: **here** | `node .claude/scripts/run-all-tests.cjs` (`--fresh` to forget earlier passes) | On committed code: type-check both, catalog check, then every test file with no pass still valid on this code. Each file's result is saved as it finishes (`.claude/.full-run-progress.jsonl`), so after a stop, or after committing a fix, the same command runs only what's needed. Writes `.claude/.last-full-run.json` once every file in both repos has a valid pass and nothing is uncommitted. Then the security check, and `check-migrations.cjs` when migrations changed |
| Any time | `node .claude/scripts/github-tests-status.cjs` | Each repo's GitHub run for its `dev`: passed / FAILED (naming the jobs) / running / not on GitHub yet |
| Any time | `node .claude/scripts/check-test-catalog.cjs` | Every test in both projects listed in the catalog, nothing stale |
| After changing the guard's scripts | `node --test .claude/scripts/guard-git.test.cjs .claude/scripts/lib/github-checks.test.cjs .claude/scripts/rerun-failed-for-production.test.cjs` | The guard's own tests (local and GitHub routes, the production rerun) |

**The local full run, step by step** (the backup route):
1. Run `node .claude/scripts/run-all-tests.cjs` with both repos committed.
2. If it stopped (killed, machine asleep), run the same command — it carries on from the saved results.
3. A file fails → fix the cause, commit, run the same command again.
4. A pass alone, with no change reaching the failed file, is a bug being hidden, not a pass. Use `--fresh` only to prove the whole
   suite together from scratch.
5. Green on uncommitted code writes only `.claude/.last-green-run.json`: commit, then run again to write `.last-full-run.json`.

A hook (`.claude/settings.json` → `.claude/scripts/guard-git.cjs`) **blocks a commit** unless the code on disk is exactly
what passed the related checks, **blocks a push** unless the commits being pushed passed the security check, and **blocks
`git push origin dev:production`** unless those commits are exactly what passed the full run — either locally
(`.claude/.last-full-run.json`, or the one-time `rerun-failed-for-production.cjs` pass when the user says the full run isn't
needed) or on GitHub (both repos' `dev` equal their `origin/test`, both `full-suite` green in the newest `tests.yml` run on that
commit, each tested with the other's exact `dev`). A production push must be a git command on its own, one repo at a time.
Never get around it. Known package issues accepted as debt live in `.claude/security-baseline.json` (only the user decides
to add to it) and are listed in `KNOWN-DEBT.md`.

Single projects: backend `npm test` / `npx vitest run <file>` (needs the docker MySQL); frontend `npm run test:unit`
(frontend `npm test` is the **build**, not the tests).

## Rules
- **Backend tests that touch data use a real MySQL test DB, not a mocked `db`.** `src/tests/integration/` — `globalSetup.ts`
  rebuilds `kindercore_test` from `schema.sql` each run; tests load typed fixtures from `src/tests/fixtures/` and call
  `resetTables()` (refuses any DB not ending in `_test`). Locally this is the docker MySQL on port 3307 — dev data is never touched.
- **Files side by side are opt-in: `TEST_WORKERS=N`** (default 1, `src/tests/integration/testWorkers.ts`) runs N files at
  once, each worker on its own database (`kindercore_w1_test` …, built by `globalSetup.ts`) and upload folders. Only then
  (`TEST_WORKERS` > 1) does `workerSetup.ts` run before each file: it points the file at its worker's database and folders and
  empties that database first, so a file never sees what an earlier one in the same worker left behind. It keeps the run's
  own settings in `KC_TEST_BASE_URL`, `KC_TEST_UPLOAD_ROOT` and `KC_TEST_PRIVATE_UPLOAD_ROOT`. **Never set those in your
  shell**: a stale one would send every worker to the wrong database or folders. With 1 worker (the default, the test-server
  runner and CI), nothing runs before each file. Everything is as before: `kindercore_test`, the run's own upload folders,
  and each file's own `resetTables()` clean-up. Above 1 worker, test and hook timeouts are 20 s and 60 s (`vitest.config.ts`): on
  2026-12-31 at 4 workers, the 5 s / 10 s defaults timed out 58 tests on a busy machine. Timing so far (whole backend):
  105.7 min one at a time, 59.5 min at 4 workers — to be measured again on a quiet machine before it becomes the default.
- **After a DB migration, re-dump `schema.sql`** (command in `globalSetup.ts`) or integration tests run on a stale schema.
- **Local and CI test URLs carry `?allowPublicKeyRetrieval=true`** (`vitest.config.ts`, `testDb.ts`, `tests.yml`, `check-migrations.cjs`;
  the local `.env` too). From mysql2 3.26, MySQL 8's `caching_sha2_password` over plain TCP is refused
  (`PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED`) whenever the server's login cache is cold — after MySQL restarts — and passes once
  anything has logged in. So a check of this needs a cold start: restart the DB container and don't log in to MySQL
  (no `mysql -uroot` / `mysqladmin ping`, no phpMyAdmin) before the code under test connects. Never on production
  (MariaDB). A URL rebuilt with `new URL()` keeps the query string (only `pathname` is changed).
- **Times: Drizzle and hand-written queries keep UTC in different places.** Drizzle writes and reads DATETIME as UTC text
  itself; only hand-written `pool.query` relies on the pool's `timezone: '+00:00'` (`db/client.ts`). A test of a time
  read through a raw query (the leads list) is what catches that setting changing (`db.driver.test.ts`).
- **A block's task, subject and class must exist** (`ScheduleBlock` has foreign keys on `taskId`, `subjectId`, `classroomId`):
  a test that loads or writes blocks naming a subject / class / task inserts that row first, or the write fails with a 500.
  Deleting a task sets its blocks' `taskId` to NULL in any week the server didn't refuse for (e.g. an older stored week).
- **A task needs a category** (`PlannerTask.categoryId` is NOT NULL): any file that inserts tasks resets and loads
  `plannerTaskCategories` from `fixtures/taskCategories.ts` (the five start-up categories, fixed ids `CATEGORY.break` …).
- **A notice has no category any more** (ADR 0075: every notice is an Announcement; `StaffNotice.categoryId` is unused and the
  `staffNoticeCategories` fixture is gone). A notice post or edit is a full replace: its body must carry every field
  (`pinned`, `asksConfirm`, `showUntil`, `audience.branchIds` / `departmentIds`, `keepAttachmentIds` on an edit)
  or it is a 400. The one exception is `effectiveFrom` (BR-NB-143): left out, a new notice has none and an edit keeps the stored
  date (a form opened before the field existed) — so a test of clearing it sends `effectiveFrom: null`, never leaves it out.
  A test of when a notice is current calls the service with a `now` (`manageList(now)`, `noticeFor(…, now)`) and
  inserts the notice with a fixed Malaysian `postedAt`.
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
- **Start-up migrations are tested on the real `src/server.ts`** (`startup.taskCategories.test.ts`, `startup.noticeCategories.test.ts`, `startup.eventsCategory.test.ts`, `startup.eventStages.test.ts`, `startup.eventStatuses.test.ts`, `startup.pointsKinds.test.ts`, `startup.scheduleBlockTeacherFk.test.ts`, `startup.staffToPlan.test.ts`, `startup.leaderboardFlag.test.ts`, `startup.pointsSettings.test.ts`, `startup.pointsRequests.test.ts`, `startup.lunchBreak.test.ts`, `startup.retiredNotifications.test.ts`, `startup.externalTraining.test.ts`): it builds its own
  `<test db>_startup_test` database from `schema.sql`, reshapes it to the release before, runs the server (`node --import tsx`)
  until "Server running", and drops the database at the end. The DB user must be able to create / drop it (as for `_test`).
  To call the started server over HTTP, give it a free port and keep it running until the calls are done (`startup.externalTraining`
  signs a staff member in on it, with a `User` row built from `activeUser()` and inserted by hand, since the app's `db` points at
  the shared test database, not the scratch one).
- **Two saves at the same moment** are ordered by the database, never by a pause: `waitingOrDone(request)` (`lockWaits.ts`) returns once a
  request is really waiting for a lock in the test database, or has finished. Where two sends must wait **together** (two at once against
  a request limit), the test holds the range in its own transaction, starts both, polls `performance_schema.data_locks` until both wait,
  checks neither answered, then lets go (`whileRangeHeld` in `hr.pointsRequests`) — so a missing lock fails every run, not by luck.
- **A test that does slow work on purpose** (many real PDF readings, many password checks) gives itself a timeout (e.g. `30_000`)
  instead of vitest's 5 s default: alone it may take 3 s, and the full run's load has pushed it past 5 s
  (`security.attacker`, 2026-12-21). The same goes for a frontend test that drives a whole page through many steps: its
  waits get `{ timeout: 5000 }` and the file a longer test timeout, since under load a step can pass the 1 s wait default
  (`studentPackageYear`, 2026-12-21).
- **Auto-plan picks a random seed per run**: a test comparing two weeks fixes it with `vi.spyOn(Math, 'random')` (the live
  server runs in the test's own process).
- **Pure logic** (validators, date maths, rules) → `src/tests/unit/`. Over-HTTP checks → `liveServer.ts` + `signIn`.
- **Never build fixtures from the root `test data/` folder** — real personal data; fixtures are committed to GitHub.
- **Fixture values take the real shape**: an invite token is 64 lowercase hex characters (`INVITE_TOKEN` in `fixtures/users.ts`),
  as `createInvite` makes it, so a format check on the server doesn't break tests built on a made-up value.
- **Wrong JSON types are an attack, not a typo**: a body field the form sends as text gets a test sending a number, `true`,
  a list and an object (`security.activateInvite` — MySQL compared the number 7 with every token starting "7"). A name from
  the address gets `constructor`, `toString` and `__proto__` (`security.settingsAccess`, `unit/settingKeyAccess`).
- **Seeing red when the fix is already on disk**: `git archive HEAD | tar -x` into the scratchpad, junction `node_modules`,
  copy the new test files in and run them there — the app files being worked on are never touched.
- **Never run two backend vitest runs at once** — they share `kindercore_test` and fail each other. That includes a run of one
  unit file: every run's global setup drops and rebuilds `kindercore_test`, so a second run started mid-way pulls the database
  from under the first ("Unknown database 'kindercore_test'"). Frontend runs don't use it and may run alongside.
  It includes runs by other agents and sessions (a reviewer checking the same feature): look for a running `vitest` before
  starting one. A clash shows as a signed-in admin suddenly "Account no longer active", a class that "no longer exists", or
  `ER_NO_SUCH_TABLE` — re-run once the other run has finished, and redo any red-first run made in that window.
  When other sessions keep the shared database busy, a run of your own can use its own database instead:
  `TEST_DATABASE_URL='mysql://root:root@127.0.0.1:3307/kindercore_<who>_test?allowPublicKeyRetrieval=true' npx vitest run …`
  (the name must end in `_test`; global setup creates and rebuilds it). Only one run at a time on that one, too.
- **Faking the clock over HTTP** (`vi.useFakeTimers({ toFake: ['Date'] })` + `setSystemTime`, as hr.points and
  operation.schoolEvents): sessions last 8 hours and are checked against the faked `Date`, so sign in *under* the faked clock and
  sign in again after moving it forward. With the clock frozen, rows written in one test share a time — move it on a little
  between writes when the order by time matters (histories are newest first).
- **A planner is "Plan the timetable", never the Tools module** (ADR 0034). A file that needs someone who plans gives a role the
  `OPERATION` module **and** an `authRoleViews` row `OPERATION_TIMETABLE_PLAN` (and resets `authRoleViews`), or uses a built-in
  Supervisor / Operations Manager / Principal (`authRoleId: 'builtin:SUPERVISOR'`). A Tools-only role is now the *refused* case.
  Frontend fakes of `usePermissions` must answer `hasView` (the Planner link, tile, Settings pages and Task categories' edit
  controls all check the function).
- **Each file owns the rows it depends on.** Reset (`resetTables`) and insert every table a test reads — including `users`
  when the code looks up the signed-in person (e.g. a recorded "who signed off" name). Files share fixed ids such as
  `u-admin`, so a row another file left behind silently changes the result (this was `hr.observations`' "flaky" failure).
- **A controller called directly gets a signed-in `user` in `reqWith`** whenever the route sits behind `authMiddleware` — even a
  "read the balance" helper. Handlers may ask what the reader may do (`getTeacherPoints`' `viewer.changeRefusal` and the correct / remove handlers call
  `pointsActorOf(req.user!)`, ADR 0042), and a request with no user throws a TypeError the real app can never hit (2026-12-18: four points
  files broke this way). Read as the person themselves unless the test is about someone else reading.
- **A test that makes many HTTP calls sets its own time limit** (`}, 60_000);`, and `beforeAll` that starts the live server
  `120_000`): vitest's default is 5 s, and a sweep that takes ~2 s alone passes it when the machine is busy or MySQL has just
  restarted (empty caches). In the full run's summary a time-out shows as a bare `FAIL` line with no `AssertionError`
  (`security.defaultTeacher`'s manager sweep, 2026-12-15; `notifications.roles` before it).
- **A write made after the answer goes out** (e.g. the sensitive-access log) is waited for with `vi.waitFor`, never a fixed sleep.
- **Breaking app code to see a test fail** is only for work built before the test-first switch (2026-12-30) — new work is red
  first. Copy the file aside, reverse the edit at once (copy it back, compare a hash), and after any interrupted run compare the
  edited line by hand — a killed run leaves its edit behind (2026-12-07: a 404 left as a 400).
- AI is never called for real in tests — `useAiForTests(...)` fakes.
- **Locked reads use `.for('update')`, never `.for('share')`.** Drizzle writes `FOR SHARE`, which MySQL (dev, these tests) accepts and
  MariaDB (test, production) refuses with a 1064 — so it passes every test here and breaks on the test site (2026-12-17: notice
  confirmations, event and planner saves). `mariadbLocks.test.ts` reads the backend source for it.
- **Two people at the same moment** is tested with `Promise.all` of two real handler calls (each gets its own pool connection), in a
  loop of a few rounds that resets the tables each time — one round can pass by luck of timing. Assert exactly one winner, the
  loser's exact refusal (never a 500) and the rows left (`hr.points`, `hr.staffJoins`, `hr.appraisalTemplates`).
- **A save that must be all-or-nothing** is proven by making the database refuse its last write: add a `CHECK` constraint in the test
  (`ALTER TABLE … ADD CONSTRAINT test_… CHECK (…)`), expect the call to throw and every table's row count unchanged, and drop the
  constraint in `finally` (`hr.appraisalTemplates` — a new appraisal form). Name it `test_…` so a leftover is obvious; the next run's
  global setup rebuilds the database anyway.
- **Frontend page tests set their own time limit** (`vi.setConfig({ testTimeout: 20_000 })`): a file's first test pays for the
  page's cold first render (`leaderboardPage`'s first test took 4.5 s alone, and failed twice in full runs on the 5 s default,
  2026-12-30). A time-out there is this, not a flake.
- **A Retry's "Trying again…" state can't come from `isError && isFetching`** when the query has no data: React Query 5 resets
  `status` to `pending` and `error` to null when it refetches a query with nothing cached, so the failed line disappears the
  moment Retry starts. A test of the busy state answers the retry with a promise the test holds, and checks the line is still
  there (`staffHomeIdentityCard`).
- **Frontend: what jsdom doesn't do is played by hand.** No IntersectionObserver (a list's load-more sentinel) and no real
  scroll position: fake them in the file (`noticeBoardLength.test.tsx` — `reachEnd()` fires the sentinel, `scrollTop` kept per
  element) and restore what you replaced in `afterAll`. Address changes made with `setSearchParams` / `navigate` are router
  transitions that can land a moment after other state: wait for the address with `waitFor` rather than asserting it right after
  waiting for something else (a "flaky" `?news=` check was exactly this).
  Nor does jsdom type into a date field: a part-typed date (the browser's `validity.badInput`, value `''`) is set on the input
  by hand (`noticeFlows` — "a half-typed Effective from"). Nor does it paint: a look that waits for the next frame
  (`requestAnimationFrame` — the tab bar's pill slides only from the second frame) is tested by holding the frame callbacks
  in the test and running them inside `act()` (`teacherTabBar`). And it rewrites a `calc()` it is given (`calc(A + 16px)`
  becomes `calc(16px + A)`): compare a style against the expected value put through a scratch element's `style` the same way,
  never against the raw string (`teacherTabBar` — the + button's `bottom`). Nor does it have Web Animations or `matchMedia`:
  a script animation that must stop under Reduce Motion (CSS can't stop one) is tested by recording `element.animate` on
  `HTMLElement.prototype` and setting `matchMedia` with `vi.stubGlobal`, removing both in `finally` (`teacherTabBar` — the
  pill's stretch).
- **A frontend page test lets no request reach a real server.** An unmocked request in jsdom goes to the configured API
  base — the dev backend, or the real **test server** (`testapi.kindertech-cloud.com`, seen 2026-12-31) — which answers 401,
  and the app's sign-out on 401 (`api/client.ts`) removes the stored user mid-test, often during a *later* test in the file,
  since a real reply is slow under load. So a check on "whose Home is this" — or on a kept request id, which is filed under
  the signed-in user (`grantPointsModal`: a new id on the second press) — passes alone and fails in the full run. Mock every
  API the page calls (a query enabled only after a pick counts too: `fetchReceivedOfRule`), and stub `fetch` for the file
  as a backstop (`teacherHomeAvatarColor`, `grantPointsModal`, `teacherPayPools`: `vi.stubGlobal('fetch', …)` answering 404). To
  test a failed refresh, refetch only the page's own key (`client.refetchQueries({ queryKey: [...] })`): a bare
  `refetchQueries()` re-runs every query on the page, the unfaked ones too. A page that swaps in a loading placeholder from its
  own module (Home's `HeroLoading`) doesn't show a mocked card until the data it waits for has come: wait for the card
  (`findBy…`) before reading the page's order (`teacherHomeComingUp`).
- **A component given a state as a prop proves only the component.** `noticeBoardLook` hands the state card `busy` directly,
  so it can't see a page that never passes it ("Trying again…" never shown on the board). The page's own Retry is tested
  through the page, with the retry answered by a promise the test holds.
- **Role-dependent files clear `UserAuthRole` in `beforeAll`.** A user's extra roles are rows in `UserAuthRole` (`userAuthRoles`
  in the schema), keyed by user id, and fixed user ids are shared between files: a role another file left behind changes what the
  signed-in person may do (the finance files left a Principal role behind for a later file). Any file whose results depend on who
  holds which role puts `userAuthRoles` in its `beforeAll`'s `resetTables(…)` with the users it loads.
- **Pin the clock when a date's look depends on today** (`vi.useFakeTimers({ toFake: ['Date'] })` + `vi.setSystemTime(…)`, put
  back with `vi.useRealTimers()`): a date shown without its year only in the current year reads differently the day the year turns
  (a New Year run failed on the year suffix). Build such a fixture's dates from the pinned `now`, never from the real clock.
  **`shouldAdvanceTime` moves the fake clock only in 20 ms steps**: two writes inside one step get the same time, and a history
  read in time order can't tell which came last (a publish and its quick take-back failed on GitHub's faster runner). Move the
  clock on yourself before each write that order depends on (`aSecondLater()` in the pool publish tests).
- **A refused upload's file is deleted just after the answer goes out** (`discardUploads`, best effort): check the folder with
  `await vi.waitFor(…)`, not straight after the reply.
- **Frontend tests run on a UTC device clock** (`src/tests/setup.ts` sets `process.env.TZ = 'UTC'`, as GitHub's runners are):
  the app shows Malaysian days whatever the device's zone, so a date formatted without `timeZone: 'Asia/Kuala_Lumpur'` fails
  on every machine — not only on GitHub, as the Planner's "Publishes on" pill did on 2027-01-01 while passing on laptops in Malaysia.
- **GitHub runs Node 20 (the Dockerfile's); laptops may run newer.** `Intl` differs between them: `hour12: true` with `en-GB`
  is "0:30 am" on Node 20 (and browsers on the older rule) and "12:30 am" on Node 24 — times use `hourCycle: 'h12'`. To see a
  GitHub-only failure here: `npx -y node@20 node_modules/vitest/vitest.mjs run <file>` (from `kindercore-frontend`).
- **Wait for the outcome itself, not for something that happens near it.** A state an effect sets after a render (unsaved
  ticks re-based after a fresh read) lands a moment after that render's other changes (the queue card going): put both in
  one `waitFor`, so the screen in between doesn't count. Asserted straight after the card went, it failed one run in three
  on Node 20.
- CI: GitHub Actions on every push to `test`, and by hand (`workflow_dispatch`): `.github/workflows/tests.yml` in each app repo
  (the old `test.yml` is gone). Jobs: type-check; the tests in shards — backend 4, each with its own `mysql:8.0` service and `npm ci`
  in a checked-out frontend for the parity tests; frontend 3, plus a catalog job; a `pair` job that picks the other repo's `test`
  head (waiting 60 s on a push, so both pushes land) so every shard runs beside that exact commit; and a final `full-suite` job that
  passes only if every job succeeded and leaves a `tested-with` notice naming the other repo's commit. The production guard reads
  `full-suite` (see "When to run what"). **A red shard on GitHub:** "Re-run failed jobs" re-runs just the failed shards; if the
  pairing is stale (the two repos were pushed more than 60 s apart, so `pair` picked the other repo's older head), use
  "Re-run all jobs" so `pair` picks again. The no-flaky rule holds there too: a shard that fails is a real failure to fix, not to
  re-run until green.

## The Test Catalog (`kindercore-frontend/src/pages/testCatalog.ts` → Admin → Test Catalog)
Every test added, renamed or removed — in either project — updates the catalog in the same change:
- `name` exactly equals the `it('…')` string — a plain string literal: the catalog check can't read a name built in a
  template (`` it(`… ${key} …`) `` in a loop shows as missing), so loop inside one named test instead;
  `explains` is for a non-developer (what it proves + why it matters);
- a `category` per suite (the page's main filter);
- `caveat` + a concrete `fix` on any suite that doesn't really exercise app code (it goes into the page's
  "Copy message for developer" note).

## Running tests on the test server (Test Catalog → Run)
Developer → Test Catalog shows **Run all / Run this file** (whole files, live pending → running → passed / failed) **only when the
backend has `TEST_RUNNER_ENABLED=true`** (exact value) — otherwise `/api/admin/test-runner*` answer 404 and the controls hide.
**Never set it on production.** Set it in the test server's `.env` (not in git) and local dev.
- The same flag gates **Settings → Test** (wipe leads / students / candidates, seed dummy leads / candidates / points): their
  endpoints carry `testEnvOnly` (`middlewares/testEnv.middleware.ts`). Any new wipe / seed endpoint must use it and be added to
  the pinned list in `security.testTools.test.ts`. A test that calls one over HTTP turns the flag on with
  `vi.stubEnv('TEST_RUNNER_ENABLED', 'true')` (the live server runs in the test's process) and `vi.unstubAllEnvs()` after
  (`hr.pointsDummy`). A seed that marks its own rows (dummy points: `createdBy` `dummy-data@kindercore.test`, codes `DMY-`)
  is tested for leaving real rows — and their ids — exactly as they were.
- Runs the backend suite on the server (`services/testRunner.service.ts`), one run at a time, 5-minute cap. Frontend tests
  can't run there.
- Uses `TEST_DATABASE_URL`, or `DATABASE_URL` + `_test`; refuses any DB not ending in `_test`. The DB user must be able to
  create / drop it, and devDependencies (vitest) must be installed on the server.

## Coverage gaps (still untested)
Batch 1.269.0 (2026-12-30): the shadow view inside an admin's View Staff App window (AC-PLAN-180) and Home's Our culture tile are
untested. Notices: a notice kept Current only by its pin dates its "Ended" from Show until / the age limit, as unpinning stores
no date (a known limit in `noticeFor`). "Effective from" (AC-NB-139 to 144: `hr.staffNoticesEffectiveFrom`,
`noticeEffectiveFrom`, `noticeFlows`' half-typed date) was tested after it was built, not red first; changing the date leaves an
"Edited" history line with who and when but not what changed (the history keeps no detail for an ordinary edit), and Team pool
rows, school events and visits are kept free of the date by their types only (school news is checked over HTTP). The 1.269.0
checklist-link, tab-bar and + button tests were likewise written after the code.

Points, HR's staff points list and redemptions list (FB-102 B10, B11; `hr.pointsStaff`, `hr.pointsRedemptionsList`): the server's
AC-PTS-99 to 112. The "Left 30 Nov" body of "Reward redeemed" is reached only by calling
`redeemReward` directly (a leaver can't sign in). The staff list's month turn is tested through `staffPointsFor(…, now)`; over HTTP it
uses the real clock (a run that straddles midnight in Malaysia could see "today" change between the fixture and the request).
A cancelled reward's instructions (AC-PTS-69, BR-PTS-85): `hr.pointsRedemptions` (cancel clears them), `hr.pointsRedemptionsList` (none on
a cancelled row, older data too). HR's list sends a cancelled row's voucher code as stored — cancelling has always cleared it (B7), so
only a hand-edited row could carry one.
HR's points screens (FB-102 F1, F2, F3; AC-PTS-113 to 130). Tested as logic and as parts: `staffPointsHistory` (correct / remove rules,
the reason order, the Changes log words), `staffPointsList` (sort in the address, order, search), `pointsHrUi` (the server's five refusal
codes in words, names, limits, the pill), `lastDay`, `rewardsHrUi` (view, leavers banner, "already delivered" line), `pointsApi` (a deduction is sent
negative; what refreshes), `rowMenu`, `multiSearchSelect` (disabled / search-only rows), `deleteDialog` (`confirmDisabled`),
`confirmDialog` (`loadingLabel`), `requireView` (`anyOf`), `grantPointsModal` (rendered for real: AC-PTS-116, 117 — a 4xx stops the run,
status 0 / 5xx / a thrown non-`ApiError` drops that person), `managerAreas` (AC-PTS-130's
Manager view tiles, and a tile's `anyView` equal to its page's `RequireView anyOf`), `notificationGroups` / `notificationList` /
`notificationRefresh` / `notificationRoutes` (REWARD_REDEEMED), and the backend's `pointsLimits.parity` (each `POINTS_LIMITS` value
against the server: amounts against `points.logic`, text limits against what `updateTransaction` / `updateRedemption` really refuse —
the grant endpoint's own schema isn't reached, as it reads the database first; it shares 191 / 2,000 with the correction's).
Proved able to fail (2026-12-18) by breaking each guarded line and restoring it. Who may change points by the reporting line (ADR 0042;
AC-PTS-133, 135, 138, 139) is rendered on both pages: `staffPointsPage` (each refusal code on Grant / Deduct / Correct… / Remove…, the
"Set who ⟨name⟩ reports to ›" link for whole-school HR only, a `null` refusal = everything on, the Deduct pop-up's line) and
`staffPointsListPage` (the "View only…" line under the title, the "only to ⟨name⟩ / the N staff in your team" line, each row's ⋯);
the Leaderboard tick in `leaderboardTickCard` (with FormSwitch `disabled`) and `editTeacherLeaderboardTick` (what a save sends; the
`/teachers/new` crash). **Not rendered** (no test yet): the rest of those two pages (`StaffPointsListPage` — the leavers toggle and band,
114's reload, 115's "—"; `StaffPointsPage` — AC-PTS-118's deduct run, 120's history and 20-at-a-time, 122's remove dialog, 123's Changes
pop-up), `RewardsToDeliverPage` (AC-PTS-124 to 128, incl. the `?r=` scroll), and the `CorrectGrantModal`, `PointChangesModal`,
`DeliverRewardModal` and `DeliveryDetailsModal` pop-ups; the HRMS menu's Compensation & Benefits section (AC-PTS-130's Navbar half — the
Manager view half is tested). Their rules are pinned through the functions above. The server's side of the reporting-line rules
(AC-PTS-131 to 137, 140 to 145) is the backend's suites'.
Appraisal forms (who a form is for, ADR 0040): scheduling and one-off appraisals reading only LIVE forms' positions isn't re-tested
against a retired form's kept list (`appraisalSchedules` checks a position only when a schedule is added; `createRun` doesn't — out of
scope, FB-107). The editor's Make live path that saves a changed draft first and then opens the tab to fix isn't rendered (the
"Not made live" answer is).
Appraisal eligibility (`eligibilityFromAppraisal`), student withdraw / reactivate / enrolment periods, the RFID scan itself
(beyond the key), the public job application + resume upload, and the candidates pipeline.
The database driver is tested on MySQL 8 only — test and production run MariaDB, which no test reaches. MySQL-only SQL is caught only
where it's known: `.for('share')` (`mariadbLocks.test.ts`, a source check — a hand-written `FOR SHARE` in raw SQL isn't caught). The cold-cache
`allowPublicKeyRetrieval` failure isn't an automated test (it needs MySQL restarted with nothing logged in); it was proven by hand
on 2026-12-15 (mysql2 3.26.7: refused without the flag, connected with it).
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

Dummy points (Settings → Test, FB-102; backend: `pointsDummy.logic`, `hr.pointsDummy`, `security.testTools`; frontend:
`testToolsSeedPoints`, `settingsNav`). Two seeds at once are tested; a seed racing a *real* grant or redemption at the same moment
(both take the Teacher row locks) isn't, nor the deadlock retry being forced. The 10:00 Malaysian time given to earlier days' rows
isn't asserted (only the order of today's rows after real ones, through the running balances).

Talent matrix (appraisal-analysis.md Part B; backend: `talentMatrix.logic`, `hr.talentMatrix`, the three `security.httpMatrix` rows (one asks
for a month and two forms) and its team-lead test; frontend: `talentMatrix`, `talentMatrixSettingsPage`, `talentMatrixFormPage`, `useWarnOnUnload`, `talentMatrixView`, `talentMatrixStaffApp`,
`segmented`, `filterPill`, `filterMultiPill`, `multiSearchSelect`). The
Two sections (X–Y) view is retired: its tests are gone and `hr.talentMatrix` checks both its addresses now answer 404. Ticked forms and
one month (ADR 0029, BR-AA-50..60): the address is read by the pure `parseMatrixQuery` / `resolveForms` / `periodRange` / `countsForPeriod`
(`talentMatrix.logic`, unit). Three form states are kept apart everywhere: no `forms` at all = not chosen yet (the first form), `forms=`
exactly empty = none ticked (nothing shown; the page's address says `forms=none`), only unusable ids = not chosen yet — the unit file checks
the parse and `resolveForms`, `hr.talentMatrix` checks a none-ticked reply sends no person at all but the full Form list, and
`talentMatrixView` checks the empty grid, `forms=none` surviving a reload and the request sent (`null` vs `[]`). `hr.talentMatrix` seeds seven forms (two live, one retired in use, one retired unused, a one-axis form, a draft,
the legacy one) plus `AppraisalSchedule` rows, so its file resets `AppraisalSchedule` too. All its staff joined in 2020 (`JOINED_2020`) except
Newt, who joined at 04:00 Malaysia time on the 1st of the month three months ago — still the month before in UTC — so the joiner rule is
checked in Malaysia time. A fallback (unlisted form or month) is checked by comparing the whole reply with the plain one, so nothing about
what was asked can leak. AC-AA-49 (one appraisal per person, form and month) is checked through `createRun` in `hr.talentMatrix`. Scores and cut-offs are whole
numbers (BR-AA-16, 28): the 79.5 → 80 (High) / 79.4 → 79 boundary is checked in the unit file and over HTTP (one test sets Ben's Teamwork
score to 58.5 / 58.2 and puts it back to 60). Server
side only here: the Period and Form dropdowns, their labels and "people" / "places" wording, rewriting the address to the echoed
`forms` / `period`, and the months not changing with the branch filter (the server takes no branch filter) are the frontend's to test. Staff filter
(BR-AA-45..48): the server's part is that each not-placed person comes with exactly reason, id, name, position and branches, only for
current staff in the viewer's scope and never the viewer (`hr.talentMatrix`); the server takes no staff pick, so the filter itself — the
list, "All staff", combining with branch and position, the title, and ignoring picks in the address (AC-AA-38..43, screen side) — is the
frontend's to test. Frontend (`talentMatrixView`): the fake server answers like the real one (unknown forms dropped, an unlisted month →
Latest appraisal, only the ticked forms' places), and the page's QueryClient uses the app's own settings (`main.tsx`: `staleTime` 30 s) —
following the server's echoed `forms` / `period` without a second request relies on that fresh-for-30-s cache (with `staleTime` 0 the
address rewrite would load the matrix again); a test checks the request count after each rewrite. A bad period in the address
("2026-13") shows Latest appraisal, is never sent, and is taken out of the address.
Filters with few choices (BR-AA-61, AC-AA-57): `filterAvailability` (unit — one choice stays on with its reason, none is off, no form
ticked turns Branch / Position / Staff off with no line) and the toolbar (always five pills, the one branch / position / person / form
actually picked, off pills with their reason as tooltip and `aria-describedby`, address values ignored while off or unknown). The filter
bar's pills are tested on their own: `filterPill` (`prefix`, `clearValue` ✕, `short`, 16 px select, `:has(:focus-visible)`) and
`filterMultiPill` (closed text, "All staff" / "Select all" rows, search from 8, keyboard, placement — the pill's rectangle faked with
`getBoundingClientRect`, `window.innerWidth` / `innerHeight` set and put back). **jsdom traps on the matrix page:** jsdom has no
`scrollIntoView` (the open list scrolls its active row into view), so `talentMatrixView` and `filterMultiPill` stub it and put it back;
and jsdom's selector engine (nwsapi) throws "not a valid selector" when it works out the styles of an element whose id has a colon
(React's `useId`, e.g. the open list `fmp-:r1:`) against the toolbar's `:has(:focus-visible)` rule — so the view test queries the open
list with `{ hidden: true }` (no style check). Browsers are fine; it isn't an app bug. Not tested: the phone layout of the grid and
the settings page (the phone people card is rendered: form line, month dropped, “average of 3”); sorting by Performance / Values (the name sort and
its tie on the person are); the `aria-invalid` red border rule in `main.tsx` (CSS). AC-AA-23
is checked from the source (every import from the staff app’s pages, tab bar and top bar), not by rendering the staff app — a link
built from a plain address to `/hr/appraisal-analysis` would not be caught. The volume target (a few hundred staff, about 3 s)
isn’t measured. A `FilterMultiPill` pick whose id isn't among its options shows an empty value ("Staff: ") — the matrix never
passes one (`validStaffIds` drops it first), so it isn't tested through the page.
**Settings → Talent matrix** is two pages with a split save (ADR 0030): `talentMatrixSettingsPage` (cut-offs, box names, the form list),
`talentMatrixFormPage` (one form's tags) and `useWarnOnUnload`; server side, `hr.talentMatrix`'s `save` helper saves the way the pages do
(the cut-offs and names, then each form), and one test saves four parts at the same moment. That test proves no save undoes another, not that
`FOR UPDATE` is there: the insert-or-keep before it already locks the row. The first-frame check ("isn’t on the Talent matrix" never flashes)
uses `renderToString`, which draws without running effects. Not tested: leaving either page by the Settings side menu, the browser's Back or any
link outside the page (not guarded: BR-AA-64's known app-wide gap); the 20 px phone title (CSS in `main.tsx`). Both pages keep only what the
person changed over the latest saved setting: their tests re-read it with `client.refetchQueries` **and wait a moment inside `act`** — React Query
tells the page a tick later, so without the wait a "failed refetch doesn't hide the page" test passes on anything. The `#section-tags` scroll
is tested under a stand-in for `ProtectedLayout` (a parent effect that resets the scroll), not the real layout.
**Promotion set-aside** (`promotionGap`, `promotionGap.parity`, `promotionSetAside` — pure, no database): the tests keep one person's entries in a
`Book` that asks the rules before each HR action and records what `recordsDue` says, as the server will — so the recording itself (the
transaction, the lock, `recordEndedMonths()` before a pay save), access and the screens are still untested until they're built. The parity test
reads `TeacherCompensationPage.tsx` (never edited) and runs its sum; like the other parity tests it is skipped without the frontend.

**Personal tasks on the staff timetable** — weekday version (personal-tasks.md, ADR 0033; backend: `personalTasks.logic`, `personalTasks.parity`,
`planner.personalTasks`, the `security.accessRules` gate test and a `security.httpMatrix` row; frontend: `personalTaskForm`, `personalTasksPage`,
`staffTimetableView` (`overlaps`, `clashLabels`), `segmented` (disabled options)). The parity test **imports the frontend's `personalTaskForm.ts`**
and runs it beside the server's rules over thousands of tasks (by a plain path — a file URL breaks on the space in the folder name). The page test
fakes the server with an in-memory `store`, so a save is followed by the real refetch; `staffTimetablePage` / `staffTimetableFocus` fake
`fetchPersonalTasks` (none) — any new file rendering `TeacherTimetablePage` must too, or it makes a real request. The HR side of AC-PTASK-31 goes
through the real `PUT /api/planner/teachers/:id`. AC-PTASK-9 / 10 / 19 are checked **from the source** (only the personal-task files mention or
import them, backend and frontend) plus "the staff and class timetables read the same before and after" — Auto-plan, the rule check and publishing
aren't run with tasks present. Not tested: the hourly timer in `server.ts` (`purgePersonalTasks` itself is, with Malaysia-day boundaries); AC-PTASK-11
(a newly published timetable creating a clash — clashes are worked out in the browser from what's loaded, tested with fixed data); AC-PTASK-18
(phone width, no sideways scroll — jsdom has no layout); more than three saves of one person at the same moment (at five, MySQL's deadlock retries
can run out and one save answers 500 — reported 2026-12-09; the race test stops at three).
**School news dressed as a welcome** (BR-NB-76, AC-NB-77): the server side (`hr.staffNoticeCategories` — Home's exact keys, recolour, New students
missing → `category: null`) and the screens (`schoolNewsWelcome` for Home, `noticeFlows` for the board's tint and which heart pops) are tested; colours
are compared as the browser writes them (`rgb(…)` inside `color-mix`). Not tested: the reduced-motion rule and the pop running only once (CSS
keyframes in `main.tsx` — jsdom runs no animation; only the `animation` style being set or not is checked).

**Plan the timetable and who published** (operations-planner.md BR-PLAN-47 to 59, ADR 0034; backend: `planner.planAccess`,
`planner.publishedBy`, `accessRoles` (unit), the `security.accessRules` Planner-gate test, and the planner fixtures moved to the
function in `planner.taskCategories`, `planner.taskDelete`, `planner.personalTasks`, `security.ownership`; frontend: `plannerHome`
(`myDay`, `statusByText`, `blocksText`), `plannerHomePage` (meta lines, 44 px phone buttons, ←), `plannerBack`, `settingsNav`,
`managerAreas`, `navbarStaffLinks`, `taskCategoriesPage`, `workingDaySettingsPage`). `planner.planAccess` signs in one person per
kind of access (built-in Supervisor / Operations Manager / Principal / Teacher / Team Lead / HR Manager / HR Director, an admin,
and three school-made roles: Tools only, Operation without the function, Operation with it); Leo holds Team Lead **and**
Supervisor through `userAuthRoles` (AC-PLAN-73). `planner.publishedBy` fakes `Date` and signs in again after each move; a
scheduled timetable goes live through `activateDueTimetables(now)` called directly, and its `publishedAt` is the *scheduled*
moment, not the hour the check ran. Not tested: the one-time grant to school-built roles with Tools (BR-PLAN-52 second half,
AC-PLAN-61 second half, AC-PLAN-68 — **not built**, ADR 0034 Choice 2); Settings → Access roles *rendering* the function ticked
for the three built-in roles (AC-PLAN-59 second half — the role definitions are unit-tested, the page isn't rendered); the
No access page itself on the Planner's address (the routes' guards are read from `App.tsx`, not rendered); the phone's Manager
view rendering the tile (its list `managerAreas` is tested); the "Publishes on …" pill and the meta line wrapping at phone width
(jsdom has no layout). AC-PLAN-73's message for HR-for-another-team planners changing working hours or an HR-only field is
asserted — it caught the server answering "That’s only for staff in your team." instead of "Only HR can change: …" (fixed
2026-12-14).

Placeholder blocks save on databases built from the old setup SQL (FB-106 task 0, the production Auto-plan 500): backend
`startup.scheduleBlockTeacherFk` (its scratch database gets `ScheduleBlock_teacherId_fkey` exactly as `database/setup_full.sql`
had it; a block on a placeholder is refused before the first start and saves after it; the subject, task and class keys and
`ScheduleBlock_teacherId_idx` stay; a second start logs nothing; a key on `teacherId` under another name is dropped on a third
start). Proven against `server.ts` without the drop (5 of 6 fail). The key is found in `SHOW CREATE TABLE`, not
`information_schema` (on the production host that lists no constraints for the app's user), by `teacherForeignKeysIn` — unit
tests in `migrationSql` (the real key, a doubled-backtick name, the subject key and a two-column key left alone, no keys). Not
tested: the drop on MariaDB (test / production) or under a user who can't see `information_schema` — only
`check-migrations.cjs` before a production push runs it against production's schema, on MySQL; Auto-plan itself on such a database.

Who is planned (operations-planner.md BR-PLAN-60 to 68, 71, 75, 76 and the publish / open parts of 63; FB-106; ADR 0039, 0041 —
Staff to plan is one tick per person, `Teacher.excludeFromPlanner`, chosen in the Planner; positions play no part):
backend `plannerStaff.logic` (unit: `notPlannedReason` with a fixed `now` — the last day itself, Malaysian midnight both ways,
removed before left before switched off; `upcomingLastDay`; `notPlannedPeople` — an id with no record at all is not counted;
`peopleOf`; the exact refusal texts with ’), `migrationSql` (`excludedByPositionSetting`, the one-time move: unticked position,
No position, a deleted position following No position, leavers included, text or object, unreadable → nobody),
`startup.staffToPlan` (the move on the real start-up: who is switched off, the row deleted, the log line, a later start does
nothing and keeps a planner's change, an unreadable row cleared, only ever switches off, a failed move — forced with a `CHECK`
constraint — rolled back with a warning and retried on the next start), `plannerRules` (the reason in `eligibilityProblems`, names
in clash and task messages, Auto-plan skipping them), `planner.plannerStaff` (over HTTP: `GET /api/planner/staff` — ids, upcoming
last days, reasons only for working-copy blocks, nothing private; a leftover old setting ignored; every write path refusing a leaver
and a switched-off cook; a Staff to plan untick refused at once; Auto-plan; publish / schedule refused with the `NOT_PLANNED` 409
after the deleted-task check; open keeps their blocks and names them; replace and copy-week refused; snapshots stored as text),
`planner.staffToPlan` (over HTTP: `GET / PUT /api/planner/staff-to-plan` — current staff only, A–Z, position NAME and branch names,
an upcoming last day; no pay, phone or ids; changes saved in one statement, leavers / removed skipped, a placeholder or unknown id a 400
with nothing saved, `.strict()` body; two planners at once in a loop of rounds; HR's staff-record save and position changes never
touching the tick; new staff planned; Supervisor and admin only; the old key kept out of `GET /api/settings` and the general
`PATCH`), `plannerStaff.parity` (the browser's `notPlannedMessage` runs next to the server's — skipped without the frontend),
`security.httpMatrix` (both routes: admin only among the personas), `security.accessRules` (42 routes need the function). Each file
sets the tick on the staff rows it loads; `planner.plannerStaff` and `planner.staffToPlan` delete a leftover `planner_staff_to_plan`
row before and after (it no longer decides anything, but `GET /api/settings` must keep it out). Integration tests run on the real
clock: leavers use dates far in the past or future, and "today" is `new Date()` (compared with `malaysiaDate(new Date())`). Frontend:
`plannerStaff` (the words, markers, Load toast, Publish reason, refusal dialog, Last day), `staffToPlan` (search, each person's line,
the line beside Save), `staffToPlanModal` (the pop-up rendered with the API faked: list, loading / error / empty, search, the pill and
its empty states, Return / Escape in the search, saving, the skipped line), `plannerStaffToPlanEntry` (the real `PlannerPage`: Details →
Staff to plan…, the tray button, "Choose who's planned" in Details → Teachers, `?open=staff-to-plan` once; the old-address redirect read
from `App.tsx`), `plannerData` (who is listed, markers only once the planned list, staff and placeholders are all in, load / publish
answers), `plannerTimeline` (their blocks under No teacher), `plannerControls` (the red chip, Publish off with its reason, Details →
Staff to plan…, the side bar's error / empty / Last day states and its Staff to plan button, phone included), `plannerHomePage` (red
line, amber "couldn't check", Load toast, refused-Publish dialog), `plannerDetailsModal` ("Choose who's planned", hidden while unsaved),
`settingsNav` (no Staff to plan page in Settings), `plannerHoverCard` (problem lines) and `toastTypes` (the info toast). Not tested:
the editor page (`PlannerPage`) wiring the marker to the block, "Go to the next" scrolling and the refusal dialog inside the editor,
`WeekTimeline` drawing the red marker — covered only through the pieces above; dropping filter chips on staff just switched off after
a Staff to plan save (`PlannerPage`'s `pruneShown`); the pop-up keeping the height it opened at (jsdom has no layout); the
`/settings/staff-to-plan` redirect rendered through the real app (read from `App.tsx` only).

Greeting voice clips (private files; backend: `signedLink.logic`, `students.greetingClips`, the `security.httpMatrix` row; frontend:
`greetingClip`). `students.greetingClips` points `UPLOAD_ROOT` and `PRIVATE_UPLOAD_ROOT` at a throwaway folder with `vi.hoisted`
(set before any import reads them) and fakes ElevenLabs with `vi.mock`; its same-folder check re-imports `speechClips.service`
after `vi.resetModules()` and ends that copy's DB pool. Not tested: `server.ts` calling `moveSpeechClipsPrivate()` at start-up
(the function is tested, not its call — as `purgeOldNewsSeen`); a copy or rename that fails half-way on a real second disk (the
`.part` leftover is played by hand); the physical reader actually fetching the extension-less link behind the CDN; the
`<audio>` element really playing a blob (jsdom has no media). The Student page's greeting is rendered only for the Generate
button / read-only box / admin line and the clip's states, not the Generate request itself.

School news period (§16; backend: `schoolNews.logic` unit, `hr.staffNoticesSchoolNews` "How long school news shows", the summary's
`newsShowDays` in `hr.staffNotices`, the `announceRules.parity` key/limits pin; frontend: `schoolNewsSettingsPage`, `noticeDisplay`,
`noticeFlows`). Both files that read the board reset `school_news_show_days` (and `school_news_enrolments`) before each test — the
summary carries the period, so a value another file saved would change their answers. Not tested: AC-NB-84's bell tapped after its post
left (the board's "no such post" path is the §15 bell test, not re-run per period); the Settings page's phone layout (problem line under
the field); AC-NB-80's "doesn't see the page" for HR-without-Students (the server's 403 is tested, the Settings nav isn't re-rendered).

School news month's total (§17; backend: `staffAccess` unit (`malaysiaMonthIndex` / `malaysiaMonthStart`), `schoolNews.logic` unit
(`monthTotalSentence`), `students.schoolNewsMonthTotal`). It fakes the clock (`toFake: ['Date']`), signs the front desk in again after
each move, and moves the frozen clock on a second before each enrolment so "oldest first" is well defined. AC-NB-89 (no two posts share
a number) is checked twice: two enrolments over HTTP at once, and two `postEnrolmentNews` calls side by side — without the row lock
(`.for('update')`) the test fails ([5, 5]), proven 2026-12-15; a race that depends on timing can still pass by luck, so the side-by-side
call is the reliable half.

The month's total in bold (BR-NB-87; frontend: `noticeDisplay` (`splitMonthTotal`), `schoolNewsMonthTotal`; backend: the
`announceRules.parity` pattern pin). The parity test takes `splitMonthTotal`'s regex out of `noticeDisplay.ts` as text and runs it on
`monthTotalSentence`'s own output, so a change of wording on either side fails there rather than the bold quietly vanishing. Not
tested: how the bold actually looks or wraps on a phone (jsdom has no layout — only the non-breaking spaces are checked).

How fresh a screen keeps itself, batch 1 (ARCHITECTURE §8; frontend: `notificationRefresh`; backend: `notificationRefresh.parity`).
The bell is drawn for real with a fresh QueryClient; "refreshed" is read as the query's `isInvalidated` state on keys seeded with
`setQueryData` (no observers, so nothing refetches). The test waits for the bell's first load to show its unread count before the
next poll — the button reads "Notifications" before any data, so polling earlier races the first load. Not tested: each screen's
tier (`LIVE` / `FRESH` / `CALM` / `ON_RETURN`) as applied — the timers and window-focus refetches are React Query's own, and pinning
each `useQuery`'s options would test implementation, not behaviour (batch 2 renders one screen per behaviour that differs from the
defaults); the app coming back from the background on a real phone.

How fresh a screen keeps itself, batch 2 (ARCHITECTURE §8; frontend: `screenFreshness`). Two real screens with only the server faked,
under a QueryClient built with the app's own defaults (`main.tsx`: fresh 30 s, no refetch on return) — so any reload seen comes from the
screen's tier, not the test: staff My incidents (`ON_RETURN` — reloads on every return and every open, even seconds after the last load)
and Incidents (`FRESH` — no reload on a return inside 30 s, a reload on a return after it, then every minute while open). "The app comes
back" is React Query's `focusManager` played by hand (jsdom has no window focus), and the minute is fake timers with
`shouldAdvanceTime`; `afterEach` puts `focusManager` back to `undefined` and real timers, or the next test starts with a forced focus state.
Not tested: `LIVE` and `CALM` on any screen (same mechanism, other numbers); which tier each of the other screens given one on 2026-12-15 uses (see
batch 1); timers pausing while the tab is hidden (React Query's `refetchIntervalInBackground`, not ours); the older own timers kept by
Leads, Candidates and Manage users.

The "New notices" prompt (UI-CONVENTIONS §5, ARCHITECTURE §8; frontend: `noticeBoardLength` "the “New notices” prompt while the board
is open"; `noticeFlows` reads the waiting banner from every `status` region now, as the prompt's region is always in the page). The
board is drawn for real; the badge's minute poll and the board's own reloads are played by hand with `refetchQueries` on
`noticeUnreadKey` / `noticeBoardKey`, a few ms apart and each followed by a tick inside `act` (React Query hands the answer over a tick
later — without it the "no prompt" checks pass on anything). jsdom has no element `scrollTo`, so the file stubs one that sets `scrollTop`
and restores it in `afterAll`. Covered: a rise between two polls (not the first poll, not a drop) shows it and the hidden status line;
a board reload since the last poll shows nothing, and the next rise still does; any board reload takes it away; tapping it goes to the
top, drops `?shown=`, keeps the category, shows 15 with the new rows first and focuses the first row; a failed reload keeps rows,
address and focus. Not tested: the badge's poll actually running every minute (its `FRESH` tier — the polls are triggered by hand); the
pill's look — sticky position, slide-in, reduced motion, smooth vs instant scroll, 44 px on a phone (CSS / no layout in jsdom).

Home shows only the newest school news post (§16, user 2026-12-15; backend: `schoolNews` unit "shows Home only the newest recent post
nobody hid" (pins `NEWS_LIST_LIMIT` at 1), `hr.staffNoticesSchoolNews` "shows all 7 recent posts on the board but only the newest on
Home…" and "shows only the newest post on Home — hiding it brings up the next newest…", and the 1-day period test). The limit is the
server's: `SchoolNewsCard` draws every post it is sent, so the frontend's tests that send two posts (`schoolNewsWelcome`) still draw two —
correct, not a gap. Not tested: Home itself (`TeacherHomePage`) rendered with the card.

Home → School news "See all" (frontend: `schoolNewsWelcome` "“See all”" — the link is `…/notices?category=<the post's category>`, or the
plain board when the post has no category; `noticeFlows` opens the board at `?category=cat-news`). Not tested: the two joined —
tapping "See all" and landing on the filtered board isn't driven across pages (as AC-NB-57's filter-not-kept); `TeacherHomePage` passing
`noticesHref` to the card isn't rendered; an id needing `encodeURIComponent` (ids are UUIDs).

Shorter school news wording (BR-NB-34, AC-NB-31, 73, 88, 91; backend: `schoolNews` unit, `students.schoolNews`, `students.schoolNewsMonthTotal`,
`announceRules.parity`; frontend: `noticeDisplay` (`splitMonthTotal` on the new words), `schoolNewsMonthTotal`). The unit tests give every
moment in Malaysia time (`myt('2026-12-16T06:00:00')`) and every first day as the database keeps it (UTC midnight) — never local-time
`new Date(y, m, d)`, which reads differently on a computer in another zone. `students.schoolNews` works out "today" and "N days ago" as
Malaysian days for the same reason (before 8 AM in Malaysia, UTC's date is still yesterday). Covered: joining / joined, the year only
when it differs from the Malaysian posting year (12:30 AM on 1 January is already the new year), a post made before 8 AM, a student
with no first day read by the enrolment moment (23:00 UTC on 15 Dec = Wed 16 Dec) through the real `postEnrolmentNews`, and no new title,
text or bell saying "Great news" or "warm welcome". Fixtures that only seed posts made before the change (`noticeFlows`,
`schoolNewsWelcome`, `hr.staffNoticeCategories`, `notifications.logic`) keep the old words on purpose — old posts keep theirs.

Staff Home order and Current focus (user, 2026-12-15; frontend: `teacherHomeComingUp` (card order, stand-ins), `staffHomeHeadings` (real
headings in order; "For {next role}" once on the Current focus line), `staffHomeEntryPoints` (one `QuickActions` group per call, one
training request for both), `currentFocusCard` (title only, aria-hidden "Required" tag + "…, required" name, `minmax(0, 1fr)`, empty-state
lines)). Not tested: a `QuickActions` group with no tiles drawing nothing — neither group can be empty today (both always have at least
three tiles); the spacing (24 px margins, the 15 px School news title — CSS, no layout in jsdom); the "Required" tag's colours; the heading
line wrapping on a phone. `school-events.md` BR-EV-26 still places Coming up "before Next up" — the user's new order puts Next up first;
the test follows the user, and the requirement needs the business analyst's update.

Points release — ledger kinds, limits, "Grant points" (points-rewards.md BR-PTS-4, 5, 31, 35, 50; ADR 0037; backend: `points.logic`
unit, `hr.points`, `security.pointsGrant` (over HTTP: Team Lead, a school-built HR role without the function, the function without
HR, HR Manager, an admin on the staff list, a leaver), `security.accessRoles`, `security.accessRules`, `security.ownership` (runs the
route's `pointsGranter()` before `grantPoints` — the self-grant refusal lives in the gate now, not the handler),
`security.defaultTeacher`, `notifications.logic` / `notifications.personal` (the deduction bell), `startup.pointsKinds`; frontend:
`pointsProblem`, `pointsItemForm`). `hr.points`'s `ledgerRow` makes a negative row without a redemption `deducted`, as the app
does. The Leaderboard has its own paragraph below. Not tested yet: the one-time "Grant
points" for school-built HR roles (BR-PTS-32, AC-PTS-20 middle clause) — not built, by ADR 0037 only if such roles exist; a deduction
without a reason (AC-PTS-24, first clause — `label` is required by the grant schema; no test sends an empty one).

Points release — correcting or removing a grant, and the correction log (BR-PTS-8, 36; AC-PTS-24 to 26; ADR 0037): backend
`points.logic` (unit: `replayBalances` — date then `createdAt` order, only the rows now wrong, an empty ledger, the input untouched;
`REASON_MAX`), `notifications.logic` (`myPointsCorrectedMessage`: removed grant / deduction, from X to Y with no minus sign,
reason-only, "1 point", a long reason clipped), `hr.points` (every edit and removal now goes as HR with a reason, through the shared
`edit` / `remove` helpers — a refusal test that sends no reason would pass on the missing reason, not the rule it names),
`hr.pointsCorrections` (handlers on the real database, clock faked to mid-December: a missing, blank or 501-character reason refused
with nothing logged, exactly 500 taken; 30 → 20 logged with who / when / both amounts / labels / reason, notified, and 20 in
`earnedThisMonth` and `standingsFor`; a removal logged as "removed"; a reason-only change notified, a note-only change logged but not
notified, an unchanged save neither; no log row for any refusal; a removal racing a redeem six times — never below zero; two
removals of one row → 200 + 404, one log row; the log newest first, one person only, no ids; a nameless account logged with
`changedByName: null` and no "@" anywhere), `security.pointsCorrect` (over HTTP — who corrects changed with ADR 0042, see “Points from above” below; own points refused for HR and an
admin on the staff list (AC-PTS-26); a leaver refused; the old DELETE answers 404; the log for whole-school HR and admins only),
`security.accessRules` (PATCH and POST `/remove` pinned to `pointsCorrector()` and nothing else on it; no DELETE route; the log
on `wholeSchoolHr()`), `security.defaultTeacher` (both in MANAGER_ACTIONS), `security.httpMatrix` (the log: HR and admin — not the
person themselves). Frontend: `notificationGroups` ("points updates"). The two race tests fail without `lockTeacherLedger` in
`changeAdjustment` — proven. Not tested: the HR screens that correct, remove and show the log (not built yet).

Points release — only the owner spends (BR-PTS-13, 33, AC-PTS-21; ADR 0037): `security.pointsSpend` (over HTTP: a Team Lead, an
HR Manager and an admin are each refused redeem and seen on a team member's points, with nothing changed, and can still read the
balance and redemptions; the owner and an admin on their own record can do both), `security.accessRules` (the two routes pinned to
`ownTeacher()`; the list of `ownTeacher` / `selfOrLineAbove` users), `security.defaultTeacher` (both on a colleague, in
MANAGER_ACTIONS). The Preview teacher view's switched-off Redeem (AC-PTS-22) is tested on the frontend (`rewardPages`).

The reward goal removed (BR-PTS-76, AC-PTS-74, 2026-12-16): `security.pointsSpend` "There is no reward goal" (the points reply's
keys are exactly `balance`, `name`, `pointsLastSeenAt` for the owner, manager, HR and admin; the owner's PUT / DELETE
`/points/goal` answer 404 with nothing changed, and the test database has no `TeacherRewardGoal` table — so a `schema.sql` dumped
before the drop ran fails here), `security.accessRules` (no route path contains `/points/goal`), `startup.pointsKinds` (its scratch
database gets the old table with a saved goal; after the starts the table is gone and only the first start logs the drop — the
file's `startLogs` keeps each start's log). Frontend `rewardPages` "There is no reward goal": Rewards, a reward's page and the
catalogue for the owner, a manager and the Settings preview, with the faked server still sending a `goal` (as an older server could
mid-release) — no "Saving for", no progress bar, no "goal" anywhere on screen, Redeem the reward page's only button. Proven against
the code before the removal (the old pages fail all of them). Not tested: the drop on MariaDB (test / production) — only
`check-migrations.cjs` before a production push runs it against production's schema, on MySQL.

Points release — what readers are sent, and the staff Rewards pages (BR-PTS-33, 34, 40, AC-PTS-21, 22, 32; ADR 0037):
backend `security.pointsRead` (over HTTP: one redemption by id and by code — owner with the code, Team Lead in / out of their team,
a colleague, HR Manager, admin; codes in the reward list only for the owner while HR's delivery list keeps them; the owner's history
without `note` / `createdByName` / `was` (no `createdBy` sent to anyone, B8); `name` = display name, else full name, also with no sign-in; live-only rules and rewards, the
`/points/manage/*` lists for whole-school HR; a redeem saves no code or instructions; an em dash HR types reads back intact),
`startup.pointsKinds` (third start: the made-up codes and the stock line cleared on undelivered rewards only, an HR-typed code and
a delivered reward kept — the made-up code is built in the test the way the old app built it), `security.httpMatrix` (the two manage
lists: HR and admin only). Frontend: `rewardPages` (a reward's page for a viewer and the owner, the catalogue list, a redeemed
reward, `useRewardsViewer` / `link()` — `link()` adds only `?preview=1`; the person is the `:id` in the path, so the hub, its three
screens and both reward pages each take it and keep the preview, checked on every row and Back fallback), `rewardPagesBack` (rendered with the real `TeacherTopBar`, its bell, More menu and
manager areas mocked; the chevron is the way out, "Back to …" only on "Reward not found"), `pointsItemLists` (Settings
reads the manage lists, never the staff ones). Not tested: a viewer is kept from the voucher
code by the server only — the redeemed reward's page shows whatever code it's sent (`rewardPages` proves it shows none when the
server sends none); the start-up clean-up compares under the column's case-insensitive collation, so an HR-typed code that
matched a made-up one but for letter case would be cleared too (no test — not a realistic code).

Points release — moving and cancelling a redemption (B7; BR-PTS-14, 25, 39, 40, 83 to 89; AC-PTS-11, 28 to 30, 64, 68, 79 to 86):
backend `hr.pointsRedemptions` (handlers on the real database, clock faked to mid-December: the cancel with its refund row, balance,
earned figures and both Leaderboard periods; a muted owner still refunded; the refund dated by the Malaysian day; reason none / blank /
501 refused, 500 accepted; Delivered and Cancelled final with who and when in the 409; same-state 409 and backwards 400; never one's
own, admins included; a nameless HR account stored as no name, never an email; two cancels at once refund once and a deliver racing a
cancel ends with one outcome — the frozen clock gives a spend and its refund the same `createdAt`, so the file orders same-moment rows
by kind), `security.pointsRead` (over HTTP: who may cancel, own refused, the voucher cleared and sent to nobody, no `…ByUserId` in any
answer; its em-dash test now types the instructions while delivering — a delivered reward can't be edited), `startup.pointsKinds`
(its scratch database drops the seven new columns and the status index and narrows the enum: first start widens, adds and backfills
`deliveredAt` from `updatedAt`), `notifications.logic` / `notifications.personal` (cancel and delivered bells link to
`rewards/my/:id`), `hr.points` (moves now go as HR — `updateRedemption` reads `req.user`), `hr.pointsDummy` / `pointsDummy.logic`
(four states; the cancelled one's refund; needs a fourth staff member — the file's three can't reach it), `security.defaultTeacher`
(cancel in MANAGER_ACTIONS). Frontend: `rewardPages` "A cancelled reward" (dates built in the current year so `fmtDay` drops the
year; colours compared as `rgb(…)`), `notificationGroups` (the "updates on your rewards" noun, `subjectOf` stopping at " — "),
`notificationRefresh`. Past rewards is tested with the page's views (below); not tested: HR's cancel dialog / delivery list (no HR
screen yet, AC-PTS-42); opening the cancel / delivered notification on the device (the link is tested, not the tap); the viewer's
sight of the reason (Q18 open). The deliver-vs-cancel race staggers the deliver 0–15 ms over 12 rounds: with no lag the deliver
always finished first and the test didn't notice `updateRedemption` losing its row lock; the lag is what makes it catch that.

Points release — the Leaderboard, the Ranking tab and the Rewards tile (BR-PTS-18, 19, 22, 28, 29, 42 to 49, 51; AC-PTS-12 to 16, 36 to 41,
43; ADR 0037): backend
`pointsStandings.logic` (unit: shared and skipped ranks, ties at 5th, your own place, 0 points, movement — rises for all, your drop
only to you and never when `viewerIsSelf` is false, none for "New" or from 0 — last month's own board with a leaver, climbers, the
team total over the board's people, `monthBefore` / `monthBounds`), `hr.pointsStandings` (over HTTP with the clock faked to
mid-December, then 7 am on 1 January Malaysia time — sign in again after moving it: only `earned` counts; staff ticked off the
Leaderboard are off (ADR 0042 — positions no longer decide; the fixtures tick them off); display names; a leaver on the months worked; nothing in the reply about anyone
else's 0 or drop; a manager sees no drop on their report's row; the gate), `startup.pointsKinds` (its scratch database drops
`PointsTransaction_kind_date_idx` to look like the release before; the index is there after three starts), `security.accessRules`
(the standings route stays `selfOrTeam()`). Frontend: `leaderboardPage`, `segmentedControl` (44 on a phone, 36 wider — set
`window.innerWidth` before rendering, as `useIsMobile` reads it when it mounts; `leaderboardPage` also re-taps Ranking — This month
again and one `scrollTo({ top: 0 })` on the box that scrolls, watched on `HTMLElement.prototype` from before the first draw),
`staffHomeEntryPoints` (Rewards for everyone, no count, no Leaderboard tile; eight tiles), `teacherNavigation` (AC-PTS-16: Home lit and
a back chevron on Rewards; AC-PTS-43: your own board lights Ranking with no chevron, a colleague's or `?preview=1` lights none and has
one), `teacherTabBar` (the five tabs; `focusNow` only on a re-tap; every tab opens your own pages from a colleague's),
`navbarStaffLinks` (Ranking between Notices and Guides, lit only on your own board), `rewardsViewer` (`isPreview` /
`isOwnRewardsView`, `?preview=0` included). Not tested: AC-PTS-44 — the tab and the Rewards tile show on dev now; hiding them until
release isn't built yet. The team
total compares each month over its own board (a leaver counts in last month's; a newcomer doesn't) — pinned in the logic and HTTP
tests. Not tested: whether "Next up" on Home ends above the tab bar at
390 × 844 (layout — no jsdom layout, and the check needs a signed-in teacher with a timetable published today on the dev app).

Who wrote each points history row (B8; BR-PTS-73, 90 to 92; AC-PTS-71, 87 to 90): backend `points.logic` (unit: `firstVersions` —
the earliest correction wins, a row back at its first amount and reason or a note-only change has no `was`, removed rows ignored),
`security.pointsRead` (over HTTP: the owner — also whole-school HR or an admin on their own record — gets `note`, `createdByName` and `was`
as null; a Team Lead gets the name and note but `was: null`; the HR Manager and an admin also get `was` from real corrections (30 → 20,
30 → 20 → 25 renamed, 30 → 20 → 30); no `createdBy` property in the list, grant or PATCH replies and no "@" anywhere; the stored name
for a grant, a redemption, a refund and a nameless account; the "first" correction read by `changedAt`, with the later one stored
first), `startup.pointsKinds` (its scratch database drops `createdByName` and gets `User` rows — named, empty, spaces-only — plus an
unknown email, a dummy row and a row with no writer; the second start after a rename and a new row names only the new rows; the third
logs nothing), `hr.pointsDummy` (every dummy row, the "Opening points" row included, is "Dummy data"). Its users now have names
(`activeUser` defaults every name to "Ada Admin" — a file that reads who did something must set them). Proof of failure: not run for the
B8 tests (the run that would break app code to prove them was stopped by the permission system, 2026-12-17) — the tests are pinned
to exact values. Not tested: the HR screens that will show the name and `was` (not built); `isWholeSchoolHr` for a school-built HR role
with Whole-school HR (only the built-in HR Manager is used).

A reward's RM value (B9; BR-PTS-11, 15, 26 a–g, 30, 70, 84; AC-PTS-31, 69, 94 to 98): backend `points.logic` (unit: `isRmValue`,
`RM_VALUE_MAX`), `rmValue.parity` (the form's `rmValueProblem === null` against `isRmValue` over a fixed list and ~80,000 generated
values; the two maxima — `isRmValue` doesn't trim, the route's schema does, so the list has no surrounding spaces and the HTTP test
covers " 12.30 "), `security.pointsRmValue` (over HTTP: create / PATCH as typed, refusals name `rmValue` in `errors[].path` — the form
relies on it; PATCH can't clear; an old reward saves without one; redeem copies the value or null and keeps it after HR changes the
reward; no `rmValue`, `…ByName` or `…ByUserId` property in the catalogue, the rewards list, one reward or the redeem reply for the owner, a
Team Lead, HR or an admin; the days still sent; voucher code and instructions to the owner only, never once cancelled (AC-PTS-69's
server half); HR's replies and 409s keep the value and the names), `security.pointsRead` (a Team Lead gets `instructions: null`),
`hr.pointsDummy` (the seed copies the value), `startup.pointsKinds` (the scratch database drops both `rmValue` columns: first start adds
them, nullable, in place). Frontend: `rmValue` (`rmValueProblem` / `rmValueUnfinished` / `formatMoney`), `pointsItemForm` (grey /
amber / red lines read through `aria-describedby`, colours as `rgb(…)`, the PATCH without `rmValue`, the server's words under the field,
"Saving…"; a box is named by its label alone — its hint and problem are read through `aria-describedby`, hint first), `pointsItemLists` (the
RM value column, "Not set", the note). Proved able to fail
(2026-12-17) by breaking each guarded line in the app and restoring it. Not tested: the desktop two-column / phone one-column form grid
and the phone value line's position (layout — no jsdom layout); the staff pages showing no RM figure (they get none from the server,
which is what's pinned); the Settings preview as its own path (it reads the same staff endpoints as HR / an admin).

The staff Rewards hub and its three screens (BR-PTS-61 to 71, 75, 132 to 137; AC-PTS-56 to 69, 73, 91, 92, 148 to 154; frontend
`rewardPages`, `rewardPagesBack`, `rewardsViewer` (`oldViewPath`), `teacherNavigation` (the three screens' titles); backend
`notifications.logic` / `notifications.personal` for the `rewards/history` link). `rewardPages` renders the pages on a copy of
App.tsx's Rewards routes (one test reads App.tsx to check it has them) — `rewards` (the hub), `rewards/catalog`
(`RewardsAllPage`, the Rewards catalogue; the old All rewards and Redeem rewards address), `rewards/past`, `rewards/history` — and fakes IntersectionObserver for the 20-at-a-time lists (`reachEnd()`, as
`noticeBoardLength`). Its faked points requests count each call (`api.calls`) and record whose id they were asked for
(`api.askedFor`): "the hub asks for no list", "an old `?view=` link asks for nothing on Rewards before it moves on" and "a viewer's
screens ask for the person's points, never their own" are read from them. Back is played with `navigate(-1)` from a link outside
the page, and the address with its navigation type is printed (`here()`), so a redirect in place is REPLACE and opening a screen
is PUSH. The view-only band's name arrives with the points: wait for its text (`waitFor`), don't read it at first paint.
AC-PTS-154 on the screen is "a refused request shows only the load error, nothing of the person's"; the refusal itself is the
server's — `security.rewardsScreens` (a colleague and another team's lead refused the balance, reward list and history over HTTP).
Not tested: the balance block's measured height (no jsdom layout — only the 66 px `minHeight` the page sets is checked); the phone layout (pill on line 2); refetching on return (`ON_RETURN` refetches on every mount by
design); the How to earn page's "No ways to earn points yet." empty state; opening a points notification on the device (the
link is tested, not the tap); Back after a redirect on a fresh load (not built).

Leaderboard v2 — This month and All time, the podium, two names (BR-PTS-18, 19, 42 to 46, 49, 52 to 54, 56; AC-PTS-12, 45 to 50,
52): `pointsStandings.logic` (unit: `prevPeople = null` is All time — no movement, "New", climbers or `vsPrevious`; an empty `[]`
last month still compares; AC-PTS-49 on All time; `realName` on rows, own place and climbers), `hr.pointsStandings` (over HTTP:
`?period=all`, its `period` `{ start: null, end: today }`; "previous", made-up or upper-case periods answer exactly This month;
`realName`; the gate on All time; 7 am on 1 January: January without December, All time with it), `hr.pointsStandingsAllTime`
(new — `standingsFor(…, now)` with a fixed `now`, no faked clock: AC-PTS-45 incl. All time = Rewards `lifetimeEarned`, AC-PTS-47
a passed last working day / ticked off (ADR 0042) left out of the list — All time has no team total (BR-PTS-131) — but kept in their own totals, a leaver
whose last day is today still on until midnight Malaysia time, AC-PTS-50), `hr.pointsCorrections` (AC-PTS-46: a corrected grant
at its new amount and a removed one at nothing on All time). Frontend: `leaderboardPage` (rewritten — podium read by `ol > li`
in DOM order with `style.gridColumn` for the 2-1-3 slots; text compared as read out, skipping `aria-hidden`, since avatar
initials and rank digits are hidden; ties, 1 and 2 people, a podium tie spilling into the rows; names shown once when equal
ignoring case and spaces; All time gated on `period.kind`, also when the data carries movement or climbers; `aria-busy` while
the other period loads; the owner's climber "You"), `staffAvatar` (`staffAvatarColor`: picked colour kept, `#94a3b8` in any
case / empty / null → the hashed colour, pinned to the values Home always had; the circle, ring and `initialLift`),
`teacherHomeAvatarColor` (Home's own avatar: picked colour, hashed for the grey default, grey until `planner-teachers` loads —
the identity card mocked to print the colour it gets). Not tested: the podium's look (sizes and rings are pinned, layout isn't —
no jsdom layout). Photos: next paragraph.

Profile photos on the Leaderboard (BR-PTS-57 to 60; AC-PTS-53 to 55; ADR 0038). Backend: `boardPhotoLink.logic` (unit: 60 to 120
minutes, the same link within a clock hour, bound to viewer / person / photo / purpose), `hr.boardPhotos` (over HTTP: who gets a link;
another account's, a changed and an expired link 403; a leaver's, a replaced and a removed photo 404; 304 only for the current photo;
badges and SVG never sent), `security.httpMatrix` (a link signed for Olive: only Olive), `security.accessRules` (`boardPhotoLink(` in
`GATES`, used by that one route), `uploadImports` (each upload file and `teamAccess.middleware` loaded first in a fresh module registry:
the import loop of the first version; **a new upload service that other code may load on its own goes in its list**). Frontend:
`staffAvatar` (while loading, drawn, refused, undrawable, new photo; a new link: not downloaded again once loaded, tried once
after a refusal, also when it came while the old request was pending, and no loop when refused too), `leaderboardPage` (podium, rows, your place, climbers),
`myProfilePhotoNotice` (the notice by `onBoard`; adding or removing a photo refetches the board).
Writing such tests: Node's `fetch` adds `Cache-Control: no-cache` to a request with `If-None-Match`, and Express then never answers 304, so
send `cache-control: max-age=0` with it. jsdom has no `URL.createObjectURL` / `revokeObjectURL`: call `cleanup()` before putting the
real ones back, since unmounting revokes. Proven able to fail by breaking 39 lines of app code in memory (a Vite plugin in a throwaway
vitest config; no file changed). Not tested: the pictures' look in a real browser (drawn size, crop, the missing colour ring: only the
styles are pinned); the browser's own cache sending `If-None-Match`; the links behind the production CDN.

Onboarding lists kept off staff records (staff-onboarding.md, first non-negotiable; ADR 0043 piece 1): `security.onboardingLists` (over
HTTP as the joiner, HR Director, Finance Manager and an admin: the staff list, pay for all and for one, and the replies to add, edit,
hire and approve carry neither list but still `onboardingCompleted`; `GET /staff-onboarding` and `my-onboarding` are unchanged). One test
opens **every GET route** in the route map as the joiner and looks for the wording of HR's tasks about them, so a new route that sends a
whole Teacher row to its owner fails it. Proven able to fail in memory: the old code as a whole, each of its four places alone, only one
list left out, `onboardingCompleted` dropped too, and each onboarding request answering wrongly. `GET /api/settings` sends HR's
checklist **as set up in Settings** only to those who may change it: the joiner, a Team Lead and Finance get exactly an admin's reply
minus that key; HR Manager, HR Director and an admin still get it; the sweep looks for its wording too. Not covered: replies to changes
(POST / PUT) made by the joiner themselves.

Settings → Earning rules and Settings → Rewards (points-rewards.md §6.11, BR-PTS-138 to 147; AC-PTS-35, 96, 155 to 161): `pointsItemForm`
(the form), `pointsItemPage` (in and out of it: old addresses, Save / Cancel / Back, a slow save, an older cached list; its copy of the
routes is checked against `App.tsx`), `pointsItemLists` (both lists; `SettingsLayout` for who may open them — its sidebar draws only
inside an `overflow-y: auto` box and needs a `ResizeObserver`), `settingsNav` (menu, search, access), `grantPointsModal` ("Add rules"),
`staffPointsPage` ("See Aisyah's Rewards page"). On the server nothing changed: `security.pointsRead` and `security.httpMatrix` keep both
manage lists to whole-school HR and admins. `MemoryRouter` keys: only the first of `initialEntries` counts as "opened directly". Proven
able to fail in memory. Not tested: AC-PTS-162 (the preview isn't retired yet — `rewardPages` still pins it) and AC-PTS-163 (nothing is
lost: the split has no migration or server change to test); spacing and look (no jsdom layout).

Points from above in the reporting line, and the Leaderboard per person (FB-102; points-rewards.md §6.10, BR-PTS-113 to 131;
AC-PTS-131 to 137, 140 to 146; ADR 0042). Backend: `points.logic` (unit: `pointsRefusalOf` / `pointsChangeRefusal` /
`notInLineReason` on the requirement's own example — direct and two levels down allowed, a peer and a peer's team refused, your own
manager refused, whole-school HR outside its line refused, no function refused, an empty line (a superior who has left) refused, no
Reports-to → admin only, an admin for anyone but themselves, own and left for everyone, the reason order, first names;
`pointsStaffRows`' `changeRefusal` per row), `security.pointsGrant` (rewritten, over HTTP on the same example: AC-PTS-131, 132,
134 — the line as it is now, with correct / remove too and the row keeping who wrote it — 135, 136 (through a manager who has left;
a superior whose record was removed while signed in; a passed Last Working Day is a 401 at the door), 137, 404 for an unknown id),
`security.pointsCorrect` (a Team Lead corrects his own line; whole-school HR with the function outside it is refused with nothing
logged; the gate's wording is "Granting points isn't part of your access."), `security.ownership` (HR granting outside its line),
`hr.pointsStaff` (the list's `viewer` is `{ canGrant, scope, onStaff }`; each row's and the page's `changeRefusal` for HR with nobody
below, a Team Lead, admins, HR without the function, leavers, someone with no Reports-to), `hr.leaderboardTick` (over HTTP: only the
tick decides both periods and This month's team total; off the board keeps balance and totals; whole-school HR and admins change it,
never their own; a Team Lead and a planner refused; an unchanged tick re-sent passes; a promotion keeps it; new staff on by default or
off when sent; `GET /api/planner/teachers` `onLeaderboardRefusal` — admin and whole-school HR null but "own", a Team Lead
"notWholeSchool" on his team and nothing on rows outside it, planning rows neither the tick nor a reason), `hr.pointsStandings` /
`hr.pointsStandingsAllTime` / `pointsStandings.logic` (All time's `team` is null), `migrationSql` (unit: `onLeaderboardByCareerStep` —
AC-PTS-142's C to G, a deleted position, no department, Management at its first step), `startup.leaderboardFlag` (the real start-up on
a scratch database without the column: first start ticks by the old rule, leavers and removed records too, then NOT NULL DEFAULT 1 and
"5 on, 5 off"; a later start keeps HR's ticks and logs nothing; a refused tick (a `CHECK`) warns, ticks nobody, the server starts and the
next start carries it over; records already ticked during a half-finished move keep HR's answer).
Fixture rules from this change: **everyone is on the Leaderboard by default** — a file that needs someone off sets `onLeaderboard: false`
(career steps decide nothing now); **a file that grants, deducts, corrects or removes as HR must put that person above the target in
Reports-to** (whole-school HR alone is refused) or use an admin; **the grant handler no longer checks who or whether they've left** —
the route's `pointsGranter()` does, so a test calling `grantPoints` directly runs the gate first (`hr.points`' `grant`,
`security.ownership`'s `grantViaRoute`). Proven able to fail by inverting 14 expectations across the new tests (all went red, then
restored) — breaking the app code itself was refused by the session's permissions this time. Not tested: the `pointsCorrector()` gate on
its own — without it the controller refuses with the same "Granting points isn't part of your access." (only `security.accessRules`
pins the gate on the route); AC-PTS-141's "B can redeem" while off the board (the balance and totals are checked, not a redeem); the
carry-over on MariaDB (only `check-migrations.cjs` before a production push); the screens (AC-PTS-138, 139, 141's wording, 147) are
the frontend's.

Core values with lasting ids (points-rewards.md §6.13 piece 1: BR-PTS-154, 156 to 158, 162; AC-PTS-174 (server), 177; ADR 0044): backend
`coreValues.logic` (the rules), `settings.coreValues` (over HTTP: who may save, stale / unknown / repeated ids, names, two admins at
once, the general save refusing the key however it's written, start-up) and the `PUT` in `security.accessRules`'s Admin-only list;
frontend `companyCoreValues` (the page's Core Values and Mission cards). "Nothing was stored" compares the row's value **and** its
`updatedAt`. The tests never use the dev database's own core values.

Earning rules and Rewards settings (points-rewards.md §6.13 linking, §6.16: BR-PTS-152 to 157, 162, 163, 207 to 217; AC-PTS-171 to 176, 181,
182, 226 to 230, 232 to 241; ADR 0044, 0046). Backend: `hr.pointsRuleValues` (links, the in-use question, both orders of "link" against
"remove"), `hr.pointsUsage` (the counts with the clock at 01:30 on 1 January in Malaysia, the **exact fields** staff and HR are sent,
one field saved at a time, deleting), `hr.pointsRmValues` (never overwrites, two people at once), `startup.pointsSettings`,
`pointsSettings.logic`, `coreValues.logic`; their people are in `pointsSettingsPeople.ts`. Frontend: `pointsListChanges` (switch, stock,
counts, delete question, order, table or rows), `rmValuesPage`, `pointsItemForm` / `pointsItemPage`, `companyCoreValues` (the question,
leaving while it saves), `earnPointsPage`. The list pages are a table only from 1200 px and jsdom is 1024 px wide: a test of the table
sets `window.innerWidth`. A test of "put back when it can't be saved" also stops the list from answering, as a fresh list would hide a
missing put-back. Not tested: how it looks (column widths, wrapping, that rows don't move: jsdom has no layout, only the order on the
page is checked) and the part not built: AC-PTS-231 (FB-115).

A grant comes from its rule (points-rewards.md BR-PTS-159 to 161; AC-PTS-178 to 180, 210; ADR 0044 "grants"; v1.258.0). Backend:
`hr.pointsGrantRule` (the rule's points, name and values over what the screen sent; a changed or deleted rule refused, also while the
grant waits for the person's ledger, with `lockWaits.ts`; what a grant keeps through renames, removals, moves and corrections; the
granter's account id and email in **no** reply, to any reader; dummy points), `startup.pointsSettings` (the two new columns, twice) and
`notifications.logic` (the message with its values). Frontend: `grantPointsRule` (the pop-up: the values line, a picked rule kept as
picked, fields off while sending, the two refusals' words and focus) and `pointsCoreValues` (the values on Point history and Staff
points rows). jsdom doesn't take the focus off a field that's turned off, as a browser does: the focus test does it by hand. Not
tested: reading `coreValues` on MariaDB (it comes back as text there; `jsonColumn` reads both, which `jsonColumn.test` checks).

The Rewards page, the catalogue's cards and redeeming from them (points-rewards.md §6.12: BR-PTS-148 to 151, 200 to 203; AC-PTS-164 to 169, 211
to 222): `rewardPages` (the hub and the lists), `rewardsRedeem` (its fake server takes the points off and refuses, so a screen is checked
against what the server has now; `learn()` is the screen fetching again), `confirmDialog` (Return held down) and `toastTypes` (a
second message's own 5 seconds). "Two confirms in the same moment" clicks the button itself twice inside one `act`, before React
redraws: `fireEvent.click` twice would only test the switched-off button. Not tested: AC-PTS-170 (two by two and two across at 360 px, no
sideways scrolling: jsdom has no layout, so it is checked in a browser).

A redeem is at the price the person saw, and every refusal says why (FB-118; points-rewards.md BR-PTS-204, 218; AC-PTS-221, 223, 242 to 248;
v1.259.0). Backend `hr.pointsRedeemPrice` (each refusal's words and their order, no price sent, the price changing while the redeem waits
its turn); every other test that redeems sends the price. Frontend `redeemRefused` (its fake server refuses in the real one's order; the
balance or the catalogue can be held back to play a refresh that is slow or never finishes, and the 5 seconds use fake `setTimeout` only),
`deductPointsModal` (and `wasRefused`: only a 4xx is a refusal). A screen test's fake server throws an `ApiError` with a 4xx for a
refusal: a plain `Error` now reads as "we couldn't confirm". Not tested: the scroll margin that keeps a moved card's Redeem clear of
the bars (jsdom has no layout; checked in a browser).

Asking for points for a colleague (ADR 0045 pieces 1 and 2, ADR 0049; points-rewards.md BR-PTS-164 to 177, 220 to 225; AC-PTS-183, 184,
190, 191, 250 to 257, 259 — the asking side). Who decides: `pointsDeciders.logic` (each branch of the rule) and `hr.pointsDeciders`
(`decidersOf` on the real database). Asking: `pointsRequests.logic` (the Malaysian month, what counts, `underLimit`, the at-limit words,
how colleagues are named), `hr.pointsRequests` (the form, sending and each refusal, the request limit — counted per requester, colleague
and rule, what counts, no limit, lowered / raised, New Year in Malaysia, two at once, the limit re-read while a send waits — the rule save's
limit, My requests, withdrawing, the four addresses at someone else's `:teacherId`, the rule's switch), `startup.pointsRequests` (the table
with its plain counting index, the switch and the limit, twice; no unique key, `sentMonth` required), `deadlockRetry` (ER_CHECKREAD),
`pointsLimits.parity` (1 to 31, and the form's at-limit words against the server's for every month), `hr.pointsUsage` (staff never get
`requestLimit`; HR does), the two owner-only addresses in `security.httpMatrix`, and the four in `security.accessRules`. The month
boundary and the limit's counts are tested by calling `sendRequest` / `requestOptions` with a `now`, as the routes have none; over HTTP
the server's clock decides the month, so an HTTP send in those tests goes to another colleague or rule. A declined, approved or closed
request is made by setting its row: deciding is piece 3, closing for leavers piece 4. The staff screens (piece 5, frontend): `requestForm`
(the colleague list, what keeps Send off, the in-memory draft — cleared in `beforeEach`, as it outlives a test), `requestPointsPage` (its
fake server refuses with the real codes; `scrollIntoView` is faked and watched), `myRequestsPage` (a cut-off is faked through
`scrollHeight` / `clientHeight` on the paragraph; ResizeObserver is faked, or stubbed as undefined for an old browser),
`earnPointsRequests` (the card on How to earn), `searchSelectDisabled` (options that are off), plus the rule switch and the request limit
field in `pointsItemForm`, the row's "· once a month / · 10 times a month / · no limit" in `pointsItemLists` and `pointsProblem`, the
calls in `pointsApi` and the titles in `teacherNavigation`; `requestForm` and `requestPointsPage` also cover the limit's count line,
at-limit line, For list and the REQUEST_LIMIT refusal. Not tested yet: two sends at once on MariaDB (ADR 0049 asks for it before release; no test here reaches MariaDB) and REPEATABLE READ on the test
site and production (the lock depends on it; SECURITY.md).

Deciding a colleague's points request, its bells and the hourly tidy-up (ADR 0045 pieces 3, 4 and 6; points-rewards.md BR-PTS-170 to
182, 205, 206, 222, 226; AC-PTS-185 to 189, 192 to 196, 224, 225, 258). Backend `hr.pointsDecide` (real HTTP, real login, real database):
who sees which (a request about the reader or sent by them never shows — also one sent from an account since replaced, by its staff
record; HR sees the rest view only with why), the facts (`ordinal` per sent month without withdrawn or closed ones, the same-instant
tie broken by id, `approvedThisYear` each way from Malaysian midnight on 1 January — called through `waitingRequests(…, now)`), approving
as an ordinary grant with `suggestedBy*` (the receiver's history has `suggestedByName` but no note or approver; no
`suggestedByUserId` goes out), RULE_CHANGED / RULE_OFF, 404 to the person it's about (admin and HR too), 403 to the requester and to
someone outside the line, ALREADY_DECIDED with `byYou` each way, three approvals at once give one grant, declining (reason required, still
counts toward the limit), the bells (POINTS_REQUESTED to the nearest decider or the admins, none for a refused send, once for a send retried
after a deadlock — `db.transaction` is spied so its first run commits and then throws ER_LOCK_DEADLOCK; MY_POINTS with "Suggested by";
MY_POINTS_REQUEST approved / declined / closed, never the note or the decider), `closeLeaversRequests` (resigned or switched off; a second
run changes nothing) and `purgeEndedRequests` (the Malaysian day a year back; approved and waiting kept), both called with a `now`. The
access rows: `security.httpMatrix` (GET /api/points/requests: HR and admin) and `security.defaultTeacher` MANAGER_ACTIONS (the list,
approve and decline), and `security.accessRules` (the list behind `pointsReader`, approve and decline behind `pointsCorrector`, and
nothing else new on either). `notifications.roles` / `notifications.logic` list the two new kinds. A direct grant's RULE_CHANGED reply now
carries `rule.active` too (`hr.pointsGrantRule`, AC-PTS-210). Frontend: `requestFacts` (the words), `toApprove` (the To approve view and
Review pop-up for real, server faked: each refusal worded by the screen, a lost answer, `byYou`, the bell's `?r`, and what reloads after
Approve), `staffPointsListPage` (the Staff / To approve switch, its count of decidable ones), `staffPointsPage` and `rewardPages` ("Suggested
by"), `notificationRoutes` (the /hr/points/requests route's `anyOf`), `notificationRefresh` (the To approve key, My requests), `notificationGroups`
and `notificationList`. Proved able to fail (2026-12-21) by breaking each guarded line and restoring it. Not tested: `startPointsRequestsCleanup`
in `server.ts` (the hourly timer itself — its two jobs are tested directly); AC-PTS-189's "Priya is notified" for a request about a Team Lead
is covered by `decidersOf` (`hr.pointsDeciders`), not by a bell test of its own.

Preferred days for a subject, per class (FB-121; ADR 0048; operations-planner.md BR-PLAN-78 to 89, AC-PLAN-100 to 113). Backend:
`preferredDays` (cleaning and reading, MySQL's object or MariaDB's text), `preferredDays.parity` (the screen's `cleanPreferred` against
the server's over many maps; skipped when the frontend isn't beside the backend), `autoPlanPreferredDays` (AC-PLAN-100 to 106, 110, 111,
113 and every reason code, through `autoPlan` with fixed seeds and a `newId`), `branches` (the copy plan keeps days and the daily limit),
`planner.preferredDays` (save, keep when not sent, clear, refusals, who may, Auto-plan over HTTP with the saved block's id, copy to branch).
Frontend: `preferredDays`, `classLessonsRows` (the day picker and "All classes"), `plannerDetails` (Details → Subjects' patch),
`timetableSettingsSubjects` (Settings → Subjects for real: chip, save only when changed, Save off with the reason), `plannerWeekBlocks`
(AC-PLAN-108's quiet marker and hover line) and `autoPlanReport` (the banner and its details). AC-PLAN-105 (Chinese, whose teacher works Mondays only, gets the Monday before Art's preference; Art listed as TIME_TAKEN), the "hardest first"
order's days key with no preference at all, and the fallback to the week planned without preferences (`FOR_OTHER_LESSONS`, a Monday
with room left after the lesson it would have cost) each have a test that breaking that line turns red. AC-PLAN-109 (no preferred days to staff) holds by construction —
the staff timetable selects only a subject's id, name and colour — and has no test of its own. The marker's "never in the Task view" guard
can't be broken from a test: the Task view draws no lessons.

Listening at once on start-up (Hostinger wants listen() within 3 s; SECURITY.md): `startup.listenFirst` runs the real `src/server.ts`.
Start-up is held up on purpose — a `LOCK TABLES \`User\` WRITE` from the test, which a migration waits on (CREATE TABLE IF NOT EXISTS
doesn't; a later step does), or a stand-in database on a local port that takes the connection, never answers and hangs up when told.
It proves "Listening…" comes first, a request sent meanwhile waits and then gets /api/health's 200 after "Server running", and a failed
start-up answers the waiting request 503 and exits with 1. Not tested: the 500 for a request the app itself throws on (the app's own
error handler answers first, so that `.catch` is reached only by a throw outside Express).

Locked transactions at REPEATABLE READ whatever the default (ADR 0050; the hosting's MariaDB runs READ COMMITTED):
`lockedTransaction` (integration) first sets every connection the app's pool can hold to READ COMMITTED — taking all of them at once
reaches each — and back to REPEATABLE READ after the file. Inside a transaction MySQL 8's `@@transaction_isolation` shows the
session's default, not the running transaction's level, and `INNODB_TRX` lags by up to 0.1 s, so the level is read from
`performance_schema.events_transactions_current` and the gap lock from `data_locks`. It proves the transaction runs at REPEATABLE
READ with the empty range locked, the connection is back at READ COMMITTED afterwards, and two "count, then insert" sends under a
limit of 1 — both reading before either inserts, held at a meeting point — give one saved and one refused (without the level, both
are saved). `mariadbLocks` reads the source: `retryOnDeadlock(` is called only in `src/db/lockedTransaction.ts` (and defined in
`deadlockRetry.ts`). Not tested: a locked transaction written as a plain `db.transaction` with `FOR UPDATE` and neither helper (no
source rule tells it from a by-id lock that is safe under READ COMMITTED); MariaDB itself (its `@@tx_isolation`, ER_CHECKREAD under
REPEATABLE READ with snapshot isolation on) — no test database is MariaDB.

A teacher's teaching set-up is planners' only (FB-123; ADR 0051; AC-PLAN-60, 114 to 120 — since FB-126 / ADR 0053 the lunch *split* is in
the set-up and the lunch *length* is HR's, with working hours): backend `planner.teachingSetUp` (HTTP:
no allowed subjects, classes or lunch split on any row HR, a Team Lead or Finance receive, their own included, nor on payroll's rows;
HR's change to any of the three refused in the server's words before any other check, an unchanged re-send passing; an HR branch
change re-matching subjects by name — both, one, none matching (kept, never "any"), "any" left alone; new staff on any / any / the
default lunch, the reply without pay for HR without pay), `planner.planAccess` (the class and subject lists refused to every HR
kind; a Team Lead refused the three for his own team), `security.httpMatrix` (both lists: admin only among its personas) and
`security.accessRules` (the two GETs behind "Plan the timetable", `plannerOrHr()` on `PUT /teachers/:id` only); unit
`teacherPlanning.logic` (rematchSubjects) and `teacherPlanning.parity` (the Planner's `allowedToSave` picks the same, the agreed
difference being "nothing matches"). Frontend `plannerDetails` (teacherPatch: ticked at their branches → matched ids; only leftovers
ticked → saved as ticked; Any / none → null; a leftover ticked with one at their branches is dropped — agreed), `plannerDetailsModal`
(leftover subjects and classes listed last, ticked, "(not at their branches)" / "(no longer used)", unticked and saved; gone ids
don't count towards "at least one") and `editTeacherTeachingSetUp` (no Subjects, Classes or lunch break on the staff record for
anyone, the lists never loaded, a save sends none of the three). Not tested: Auto-plan giving a teacher with only leftover subjects
no lessons of them at the new branch (AC-PLAN-119's last clause — it follows from the allowed list Auto-plan already honours,
`autoPlan` tests); the 44 px rows on a phone (jsdom has no layout). The pop-up's "Time to plan each day" is in `plannerDetailsModal`.

Adding a staff member sets pay only with "See pay & salaries" (the createTeacher pay gap, fixed 2026-12-22): `planner.teachingSetUp`
— HR without pay refused a salary, an hourly rate, a contribution switched off or a profit-share weight, naming the fields, nothing
added; every pay field sent at a new record's default is added; position and level allowed, with their career record; HR with pay's
values saved, the profit-share weight included. Not a `security.httpMatrix` row: the matrix covers reads (GET); the refusal is in the
HTTP suite above.

The Student page's Save and the package (the 3Y/4Y fix, its 2028 case): frontend `studentPackageYear` — with no package held (the
year left on one with none), Save sends none of `packageId`, `enrolmentYear`, `enrolmentMonth`, `monthlyFee`, `feeOverridden` (red on
the page before the fix); with one held, all five together — and backend `students.updateKeepsPackage` (a save without them leaves the
student's and the current period's package and fee alone; with them, both change).

Staff Timetable → By class opens on the class taught now or next (operations-planner.md BR-PLAN-77, AC-PLAN-96 to 99): `staffTimetableView`
(`classNowOrNext`, with a fixed `now`), `timetableByClass` (the page: which class, that it's held through the clock, a republish and a
failed load, and that a picked class wins) and backend `staffTimetable` (each block's `classId`). `timetableByClass` fakes `Date` and
`setInterval` only, so `vi.advanceTimersByTime` moves the clock and the page's own ticks while `waitFor` still runs.

The batch of 2026-12-22 (one test round; ADR 0047, FB-116, FB-124, FB-127, FB-109, FB-126):
- **Sent twice counts once (ADR 0047; AC-PTS-249):** backend `hr.pointsSentTwice` (a grant, a deduction and a redeem sent twice, also at the
  same moment, count once; other points / reason / reward / someone else's id refused without saying what it was; removed / cancelled
  earlier sends); `hr.pointsRedeemPrice` (HR's price change while a redeem waits at the lock is now refused with the new price, nothing
  spent — the check moved after the lock). Frontend `requestIds`, `grantPointsModal`, `deductPointsModal`, `rewardsRedeem`, `redeemRefused`.
- **My strengths (FB-116; ADR 0052):** backend unit `strengths.logic` (levels, ordering, removed values last, ties), `hr.strengths` (who may
  read, leavers without a badge, `knownFor` on the board); frontend `strengthsScreens` (the page, the Home row, the staff record section),
  `leaderboardPage` ("Known for …").
- **Working hours HR's only (FB-124), Staff to plan by branch id (FB-127):** `planner.lunchBreak` (`canEditRecord` per person, false on
  name-only rows), `security.teamAccess` / `security.httpMatrix` (`canEditRecord` keys), `planner.staffToPlan` (`branchIds`, a gone branch
  dropped); frontend `plannerControls`, `plannerStaffToPlanEntry`, `staffToPlan`, `staffToPlanModal`.
- **Onboarding by week / month (FB-109; ADR 0043):** backend unit `onboardingDates.logic`, `onboardingSteps.logic`, `checklist.logic` (When);
  integration `hr.staffOnboarding` (the stale-key 409 — proved able to fail — ticks at the same moment, COMPLETED / LEFT refusals, mark-all,
  update-steps, complete, start), `security.onboardingLists`, `notifications.events` (the "finished" bell once). Frontend `onboardingPeriods`,
  `onboardingPeriodList`, `onboardingMine`, `onboardingPersonPage` (counts follow without a re-sort, `list` invalidated `exact: true`),
  `onboardingChecklistEditor`, `batchRoutes`.
- **Lunch break (FB-126; ADR 0053; AC-PLAN-125 to 141):** backend unit `lunchParts.logic` (incl. the browser-copy parity), `plannerLunchRules`;
  integration `planner.lunchBreak` (undo / redo with `restore` vs a bulk apply — proved able to fail both ways), `startup.lunchBreak`,
  `planner.teachingSetUp`, `planner.planAccess`, `security.ownership`. Frontend `plannerLunch`, `plannerLunchScreens`,
  `plannerPlaceholderLunch`, `plannerDetails`, `plannerDetailsModal`, `taskEditor`, `editTeacherTeachingSetUp`, `workingDaySettingsPage`, `settingsNav`.
- **Order-dependency fixed:** `planner.teachingSetUp` signed in before clearing staff rows; a resigned `t-lee` left by the points files gave a
  403 STAFF_LEFT at sign-in in the full run. Its `beforeAll` now clears users and staff first.
- **Not tested:** HR's onboarding list page (`StaffOnboardingPage`: the summary columns on screen — the server's summary is tested); the
  person page's 500 "Couldn't load" + Retry (the page retries 3 times with back-off, ~7 s in jsdom); the person page's WhatsApp menu item;
  the Home card inside `TeacherHomePage` (tested on its own); My strengths' infinite "load more" moments; the EditTeacherPage strengths tab
  wiring (the section is tested on its own); `FormModal`'s notice beside a destructive button; a 44 px tap target's real size (jsdom has no layout).

**1.267.0 batch (2026-12-24): 15-minute steps, a subject's allowed time, medical claims, pop-ups that stay open, booked school visits.**
Backend: `plannerQuarterHours`, `subjectTime`, `plannerSteps.parity` (the browser's snap, lengths, allowed-time words and `mostAtOnce`
against the server's), `planner.subjectTime` (HTTP: saves, lengths, every placement path, the period check, Publish / Schedule / Copy
week refused), `medicalClaims.logic`, `medicalClaims.parity`, `hr.medicalClaims` (HTTP: limits, approvals, the own-claim refusal, access
and scope, access log, staff fields, bells, pay / edit / delete with versions, private receipts, safe retries, list filters),
`schoolVisits.logic`, `hr.schoolVisitsBoard` (real leads; the badge never reads visits — a `vi.mock` wrapper around `boardVisitsFor`).
`security.accessRules` pins every medical-claim route's guard; `security.httpMatrix` and `security.defaultTeacher` (MANAGER_ACTIONS) carry
their rows. `hr.staffNotices` now clears the leads too (a booked visit left by another file would add a board row). Frontend:
`plannerQuarterHours`, `subjectPeriod`, `keepOpen`, `plannerPageSubjectTime`, `shortBlocks`, `schoolVisitsBoard`, `medicalClaimsWords`.
Proved able to fail (2026-12-24): `ownClaimRefusal` (3 tests red) and the visit row's PDPA key pin (3 red), each restored byte for byte.
- **Not tested:** `PlanningDetailsModal`'s locked fieldset while saving, its ‹ › arrows and "Checking…" for the period check (the hook and
  the frame are tested in `keepOpen`, the words in `subjectPeriod`); `EditTaskModal`'s per-task draft kept across ‹ ›; the task save reply
  written into `['planner-tasks']`; the medical claim pages rendered (`MedicalClaimsPage` only for its Staff filter; the form, Mark paid,
  Not paid and History pop-ups, `TeacherMyMedicalClaimsPage` and the Settings page aren't); `ClaimFormModal`'s new createKey when the
  person changes; AC-NB-98's fresh start-up is no longer covered — `startup.noticeCategories` pinned the category list, which ADR 0075
  retired: it now checks only that start-up leaves the old list alone and makes a notice's category optional.

External training, slice 1: the list and the allowance (external-training.md AC-TRN-1, 2, 11, 16; ADR 0095; backend: unit
`externalTraining.logic` (`minOptionalFor`, `doneFor`, `trainingChangeRefusal`), `payIncentives.logic` (the release before's list read
with the three defaults), `hr.externalTrainingList` (`PUT /api/training/courses` over HTTP), `startup.externalTraining` (release day on
the real start-up)). Written red first, 2026-12-31. The refusal words ("Pay isn’t part of your access.", "Changing the training list
isn’t part of your access.") were chosen by the tests: the requirement gives none. The start-up test reads "this semester" from the real
clock in both the test and the server, so a run that crosses midnight Malaysia time on 30 June or 31 December could see two semesters.
Not tested yet: a keeper without pay receiving none of the three allowance fields in any reply (AC-TRN-2's "sees no allowance amount,
minimum or tick", server half); positions checked with `unknownPositionIds`; `PATCH /api/settings/required_training` answering 409 and the list leaving `GET
/api/settings`; the per-person minimum for a position with fewer optional courses (AC-TRN-12); holders of the granted functions ticking as
before (AC-TRN-16's last clause: ticking is slice 2); the grant failing half-way and being retried on the next start.
Once built, the builder's own choices were pinned, after the code, not red first: a keeper's save lowers the stored minimum to the counted optional courses left; an untick that would remove a
Done mark older than 5 semesters is a 409 with BR-TRN-17's words (`hr.payIncentives`). The code review (2027-01-01) reversed one
choice, red first: a keeper without pay who sends the amount, the minimum or any tick is refused whatever the value, the stored one
included (ADR 0095 §5: they "must not send them"; `externalTraining.logic`, `hr.externalTrainingList`). `GET /api/training/courses`
has a `security.httpMatrix` row (HR with pay and admins). The older tests moved to the new save
(`PUT /api/training/courses`) and words (`hr.payIncentives`, `security.accessRules`; frontend `settingsNav`, `incentiveWords`,
`payIncentivesScreens`, whose settings page fakes `api/externalTraining` and its names-only positions). Not rendered: picking positions
in the course list (`MultiSearchSelect` is tested on its own) and the wide one-line-per-course layout from 1200 px (jsdom is 1024 px).

Positions carry pay (the security auditor's finding, 2026-12-31; `security.positionsPay`): `GET /api/salary/positions` sends basic
salary, pay range and access role only to `seesPayroll` (admin, Finance, Analysis, HR with pay) — a teacher and HR without pay get
none — and the career page sends no list of every position. The fix was on disk first: the two leak tests were seen red on HEAD in a
scratch copy (`git archive`). The career page's `ladder`, `currentPosition` and `nextPosition` carry no `authRoleId` either (the
ladder keeps salary and range): written red first, 2026-12-31. The ladder, current and next position keep salary and range only for
the person themselves and `seesPayroll`: a Team Lead without pay (their team) and HR without pay (anyone) get none, red first
2027-01-01. Not tested: other replies that may embed a whole position row.
