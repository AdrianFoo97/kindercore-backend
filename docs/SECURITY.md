# KinderCore — Security rules

> Maintained by the **`architect` agent**. The *why* behind the big ones is in `decisions/` (0001 session,
> 0002 access by roles, 0003 team = reporting line, 0005 tests, 0007 server-side money, 0036 and 0038 signed links). The code-reviewer checks
> every change against this file.

## Non-negotiables
- Every endpoint has `authMiddleware` + a "who" rule — or is listed with a reason in `src/tests/securityPolicy.ts`.
- Access by access roles, functions and the reporting line — **never by job title**.
- Send only what the screen shows; sensitive reads (pay, finance, appraisals, applicants, medical claims, reward receipts) call `logSensitiveAccess`.
- The session is the httpOnly cookie — never localStorage; `secret.*` settings never leave the server.
- **Never** build fixtures, demo data or examples from the root `test data/` folder (real personal data).
- `TEST_RUNNER_ENABLED=true` only on test / dev — **never production**.
- No file extension at the end of a signed-in API route (the production CDN breaks it).

## Sessions
- **Session = httpOnly cookie (`kc_session`), never localStorage.** Login / activate set it (`services/session.service.ts`);
  the body carries only `user`. Any `fetch` / XHR outside `apiFetch` must use `withSession()` from the frontend's
  `api/client.ts` (cookies + the `X-Requested-With: KinderCore` header). Changing requests made with the cookie are
  refused without that header (`csrf.middleware.ts`). Bearer headers still work for scripts / tests.
- **`authMiddleware` re-reads the account on every request** — role, teacher link and "still active" come from the
  `User` row, not the token, so demoting / deactivating / deleting someone takes effect immediately. Never go back to
  trusting token claims.
- **Sign out with `signOut()`** (frontend `utils/signOut.ts`) — clears the cookie and fully reloads so nothing loaded
  stays in memory. Admin screens sign out after 15 min idle (`IdleSignOut`).

## Every endpoint: who may call it
- **`authMiddleware`** on every endpoint, unless it's in `APPROVED_PUBLIC` (with a reason) in `src/tests/securityPolicy.ts`.
- **…plus a "who" rule** after it:
  - `adminMiddleware` — Settings-type changes;
  - `requireModule(MODULES.X)` / `requireAnyModule(…)` — the module that owns the screen (match the Navbar). Check which
    frontend pages call the endpoint first — cross-module reads (e.g. Analysis reading leads) need `requireAnyModule`;
  - `requireView(…)` — a function inside a module;
  - `guidesReader()` — reading guides and your own favourites: any staff record or admin, else the Operation module
    (ADR 0068). Writing and authoring guides keep `requireModule(MODULES.OPERATION)`. **Which** guides each reader gets is
    ADR 0076 (categories opened by position, filtered on the server through `guideAccess.service.ts`): a hidden guide
    answers exactly like a missing one, including `POST /sop-revisions` (404 "How-To Guide not found");
  - team / self rules (`middlewares/teamAccess.middleware.ts`): `selfOrTeam()` / `teamMember()` (HR records, scoped to the
    reporting line; `HR_SEE_ALL_STAFF` = everyone), `selfOrTeamPay()` / `teamPay()` (pay), `selfOrLineManager()` (non-HR
    views of a team member, e.g. their timetable — self, anyone above in the line, "Plan the timetable", whole-school HR,
    admins), `plannerOrHr()` (only `PUT /api/planner/teachers/:id`: "Plan the timetable" or the HR module, the fields each may change
    decided in the controller; ADR 0034, 0051), `shadowingSetter()` (only `GET` / `PUT /api/staff-shadowing…`: admins,
    whole-school HR, or "Plan the timetable" `OPERATION_TIMETABLE_PLAN`; ADR 0079), `selfOrModule(…)`,
    and for what's private to a person (personal tasks, ADR 0033) `ownTeacher()` (writes: the person only — no admin) and
    `selfOrLineAbove()` (reads: the person or anyone above them in the line — no admin, planner or whole-school HR shortcut, except an admin's read-only View Staff App window, ADR 0067);
    changing someone's points (ADR 0042): `pointsGranter()` — "Grant points" and above them in the line, or an admin;
    never one's own or a leaver's; whole-school HR doesn't widen it — and `pointsCorrector()`, a pre-gate on the function
    whose line check is in `changeAdjustment` (the one rule: `pointsChangeRefusal`);
    `boardPhotoLink()` (a colleague's photo on the Leaderboard, ADR 0038): only by the signed link the board gave this same
    account;
    **being built (ADR 0073):** `selfOrWholeSchoolHr()` (a reward receipt's file: the owner, or whole-school HR and admins —
    never a line manager or team-scoped HR, who get 404 like a missing file).
  - Only read-only reference data, or data the server filters to the caller (their own notifications, permissions, photo),
    may stay "any signed-in user", listed with a reason in `APPROVED_ANY_SIGNED_IN`.
- **Never decide access by job title** — access roles (modules + functions) and the reporting line only.

## Access roles
- Built-in roles + the grantable *functions* live in `src/constants/accessRoles.ts` (ids `builtin:…`; `resolveGrants`
  reads them from code); admins add their own roles in Settings.
- **A person can hold any number of roles** — `UserAuthRole` (`PUT /api/auth/users/:id/auth-roles`) — plus their
  position's role (`Position.authRoleId`). `User.authRoleId` is retired.
- A function goes in `ACCESS_FUNCTIONS` only once a `requireView(...)` / `hasView(...)` check for it exists; a built-in
  role only when what makes it different is really checked (`accessRoles.test.ts` fails if two grant the same).
- **A function may include another** (`FUNCTION_INCLUDES`: Plan school events → Track; ADR 0026), expanded only in
  `rolesHeldBy` — so gate the lesser action with a plain `requireView(lesser)`, never a "this or that" check of your own.
  One level, same module (unit-tested).

## What leaves the server
- **Send only what the screen shows.** No raw finance / pay data for the browser to compute from — work it out on the
  server (e.g. `GET /teachers/:id/pay-pools`, not the finance summary).
- **Staff records** (`GET` / `PUT /api/planner/teachers…`): the field rules live in `controllers/staffRecordAccess.ts`, and
  `asSeenBy` is the one place a staff row is shaped for the caller — both answers go through it. Full row: admins, Finance /
  Analysis, HR for their team, your own (pay only with pay access). "Plan the timetable" alone: a planning row
  (`PLANNING_FIELDS` — never phone, date of birth or pay). Everyone else: name / colour. **The teaching set-up**
  (`PLANNER_EDIT_FIELDS`: lunch, allowed subjects and classes) goes only to planners and admins: `asSeenBy` drops it from
  every other full row, the caller's own included, and payroll rows leave it out. Only they change it: a change from anyone
  else is refused (403) before any other check. Adding staff ignores it and replies through `asSeenBy`. The class and
  subject lists (`GET /api/planner/classrooms`, `/subjects`, preferred days included) need the function (ADR 0051). HR-only fields
  (`HR_ONLY_TEACHER_FIELDS`, **including working days and hours**, decision 0012) change only by HR for that person; pay
  (`PAY_EDIT_FIELDS`) also needs pay access. A caller who isn't HR for that person changes **only** `PLANNER_EDIT_FIELDS`
  (lunch, allowed subjects and classes), and only with the function (ADR 0034) — an allow-list, so a new teacher field is
  refused to planners until someone adds it there. **Medical claims are never on a staff row**: not the own limit, not a
  claim (ADR 0059). Finance and Analysis see pay but no claim or limit (BR-MED-21). Claims are for HR only (ADR 0063).
  Staff get no claims page, no claim rows and no medical bell. Today the Benefits card reads only the school's limit
  (`GET /api/medical-claims/benefit`, any signed-in). From ADR 0065, it reads the person's own limit, used and left from
  `GET /api/teachers/:teacherId/medical-benefit`, behind `ownTeacher()`: the person only, never anyone else's, with no admin
  or HR shortcut. No claim rows, and never whether the limit is their own. The `PUT` takes `medicalOwnLimitSen`
  (ADR 0061). Sent at all, it is refused (403) for one's own record and for anyone the `teamPay()` rule refuses,
  even when the value is unchanged.
- **Who the Planner plans** (ADR 0039 / 0041). Planners never get a colleague's position, Last Working Day or HR field,
  except:
  - a planned person's **upcoming** last day (`GET /api/planner/staff`);
  - the Staff to plan list (`GET /api/planner/staff-to-plan`). It sends each current staff
    member's **position name** (never the id, level or pay; never `GET /api/salary/positions`), their branch names, the
    planned flag and an upcoming last day.

  The planned flag (`Teacher.excludeFromPlanner`) is written only by `PUT /api/planner/staff-to-plan`. It never goes into
  the staff-record schemas.
- **Staff timetable:** `GET /api/teachers/:id/timetable` (`selfOrLineManager`) sends that person's own blocks + working days / hours
  only. `GET /api/timetable/classes/:id` is open to **every signed-in user** — it may carry school data only (subjects, times,
  teacher names, class / branch hours), never anything personal or pay-related.
- **"Who did it" leaves the server as a name, never an email.** Keep the name at the time (`(await nameOf(id, '')) || null`).
  A table that also keeps the email or user id leaves them out of every reply: a named column list without them (the points
  history's `ledgerColumns`, HR's redemptions list) or a strip function every other reply goes through (redemptions:
  `withoutUserIds` for HR's move / cancel replies, `staffRedemptionView` for staff reads and the redeem reply).
- **A reward's RM value** (`rmValue` on `PointsRewardItem` and `RewardRedemption`, BR-PTS-26 f) leaves the server only on
  `wholeSchoolHr()` routes: Settings' reward list, the reward create / edit replies and the reply to setting missing values
  (`POST /api/points/manage/rewards/rm-values`), HR's redemptions list
  (`GET /api/redemptions`, Rewards to Deliver) and HR's redemption move / cancel replies. Staff answers drop it in one place each — the live catalogue (`staffRewards`,
  `pointsSettings.service.ts`, whose columns are named one by one) and `staffRedemptionView` (`redemptions.controller.ts`: every staff redemption read and the redeem
  reply; it also sends the voucher code and HR's instructions to the owner only, and to nobody once cancelled, BR-PTS-70).
  A new reward or redemption read that staff can call goes through one of them; HR's lists add the value explicitly.
  Only whole-school HR and admins may set one.
- **How often an earning rule or reward is used, and how many still need delivering** (`usage`, `waiting`; BR-PTS-217, ADR 0046)
  go only to whole-school HR and admins: Settings' lists and the create / edit replies. The staff lists (`staffRules`,
  `staffRewards`) never count them, and leave out what is switched off. A new column stays out until it is named there.
- **`secret.*` settings** are never returned by `GET /api/settings` and can't be written via `PATCH /api/settings/:key` —
  each gets its own admin endpoint.
- **A setting's key is checked before any rule about it:** `PATCH /api/settings/:key` refuses a key outside `[a-z0-9_.-]` with
  400. The database matches keys whatever their capitals or accents, so `SECRET.…` or `Talent_Matrix` would get past a check
  written in lower case and still reach the real row. Any new endpoint that takes a setting's key needs the same check.
- **The core values** (`company_core_values`) are changed only by admins, through their own `PUT` (ADR 0044); `PATCH` is 409.
- **`GET /api/settings` goes to every signed-in user** — a setting staff could use to work out their own appraisal standing
  (today `talent_matrix`: box names, cut-offs, section tags) is kept off it, refused on `PATCH` (403) and served by its own
  gated endpoints (`GET` / `PUT /api/appraisal-analysis/matrix-setting` and `PUT …/matrix-setting/forms/:familyId`, all
  `wholeSchoolHr()`; ADR 0028, 0030).
  HR's checklist for a new joiner (`staff_onboarding_tasks`) goes only to admins and whole-school HR, the people who may change
  it (`settingKeyAccess`). The joiner's own list (`staff_self_onboarding_tasks`) still goes to everyone.
- **A new joiner is never sent HR's onboarding tasks about them** (ADR 0043). No staff row carries either onboarding list: a
  reply that sends a whole Teacher row goes through `withoutOnboardingLists` (`staffRecordAccess.ts`; `normalizeTeacher` uses it).
- **Access log:** every read of pay, finance, appraisal, applicant or medical claim records ends with `logSensitiveAccess('AREA')` after
  its gate (Settings → Team & access → Access log; `security.accessRules.test.ts` lists them).
- **Reward receipts** (ADR 0073, being built) are personal money records. Their amounts and files go only to the owner and to
  whole-school HR and admins; HR's reads are logged as `REWARD_RECEIPTS`. A line manager or anyone else reading the person's
  Rewards sees the status only. The payment reference, who decided or paid and the payment record never reach a staff
  screen. Declined receipts are deleted after 30 days, withdrawn ones at once, and paid ones 7 years after the year paid,
  by the hourly job (`rewardReceiptsJob.service.ts`).

## Production hosting (Hostinger) — traps
- Production sits behind **Hostinger's CDN**: any URL ending in a file extension (`.jpg`, `.png`…) is answered as a static file,
  and its CORS preflight drops credentials — so signed-in requests to it fail. **Never end a private / signed-in API route with a
  file extension** (serve by id / stem). When something works locally but not on production, compare `curl -i` with and without
  the extension before suspecting the code.
- **Each deploy builds into a new folder**, so files written relative to the app vanish on the next deploy. Uploads live outside it:
  `PRIVATE_UPLOAD_ROOT` (private files) and `UPLOAD_ROOT` (public, e.g. bug-report images — must be set to its own folder outside
  the build, never the same as the private one). Start-up logs a `[STORAGE]` warning when an upload folder is inside the app.
  Position badges are stored in the database (`StoredImage`).
- **`information_schema` hides constraints from the app's DB user** (MariaDB, shared hosting). `TABLE_CONSTRAINTS` and
  `KEY_COLUMN_USAGE` return 0 rows, not even `PRIMARY`, yet the constraints are there: `ALTER TABLE ScheduleBlock DROP FOREIGN
  KEY ScheduleBlock_teacherId_fkey` succeeded on 2026-12-17. **A start-up migration finds a constraint or key from `SHOW CREATE
  TABLE`** (as `teacherForeignKeysIn` in `db/migrationSql.logic.ts` does), never from those views; an empty answer there proves
  nothing. `COLUMNS` and `TABLES` lookups do work on production.
- **The app must call `listen()` within 3 seconds of starting**, or Hostinger logs "App did not call listen() within 3
  seconds" as an error. Never guard `listen()` with `require.main === module`, which Hostinger doesn't support. Start-up work
  (migrations, tidy-ups) takes longer, so `server.ts` listens at once and holds each request until that work is done (`ready`).
  A failed start-up answers 503 and the process exits. New start-up work goes inside `ready`, never before `listen()`. The
  test app also sleeps after 5 idle minutes ("lsnode: no request in 300 seconds, exit": Hostinger's own message). The next
  request starts it again, cold.
- **Hostinger's MariaDB defaults to READ COMMITTED, not REPEATABLE READ.** The test site, checked 2026-12-22, has
  `@@transaction_isolation = READ-COMMITTED` and `@@innodb_snapshot_isolation = 1`; production is probably the same. Dev's
  MySQL 8 is REPEATABLE READ, so tests there can't show the difference. **Never rely on the server default:** a "lock, check,
  then insert" transaction runs in `lockedTransaction`, which sets REPEATABLE READ for itself (ADR 0050).

## Special cases
- **Attendance scanner (`POST /api/attendance/scan`)** — `readerOrStaffMiddleware`: the RFID reader's `X-Reader-Key` or a
  staff login. Only enforced once a key exists (Settings → Attendance Reader, stored hashed as
  `secret.attendance_reader_key`, or the `ATTENDANCE_READER_KEY` env var, which wins). Until then it's open and start-up
  logs a `[SECURITY]` warning. *No key is set on test or production yet (`KNOWN-DEBT.md`).*
- **A private file for a device that can't sign in** (today only the door reader's greeting clip, ADR 0036) goes by a
  **short-lived signed link** made and checked only by `services/signedLink.logic.ts`: an extension-less path carrying
  that one file's id, an expiry (minutes) and an HMAC-SHA256 signature over purpose, id and expiry. The key is derived
  from `JWT_SECRET` with its own label, never the raw secret or a JWT. The response that carries the link is gated itself
  (the scan: reader key or staff), so the link is never safer than that gate. Never the public `/uploads` folder. A
  browser fetches with the session (`fetchPrivateFile`), and a link never replaces it.
- **A colleague's photo** (ADR 0038, 0074) needs the session **and** a signed link: the one place a browser gets one. A
  link is handed out only by a response that shows the person: the standings, for each person the board shows, and
  (being built, 0074) the Nominate options, for every current colleague. `services/boardPhotoLink.logic.ts` makes and checks it
  with `signedLink.logic.ts`. It is bound to the signed-in account, the person and that one photo, and lasts 60 to 120
  minutes. The route still answers 404 once the person has left or the photo was changed or removed. The gate never decides
  whose photo: never add a second link maker or a route that serves a photo without one.
- **View Staff App: an admin looking as a person** (ADR 0067). The window sends the `X-View-As: <teacherId>` header.
  - **Read-only.** Any `/api` request carrying it that isn't `GET` / `HEAD` is refused with 403 `VIEW_AS_READ_ONLY` before
    routing (`app.ts`).
  - **Admins only.** A non-admin sending it gets 403 `VIEW_AS_FORBIDDEN`.
  - **The swap.** For an admin, `authMiddleware` swaps the whole `req.user` to the person and keeps the admin on
    `req.viewAs`, so every gate answers with the person's rights, never the admin's. The rules are in
    `services/viewAs.logic.ts` (`decideViewAs`).
  - **Who can be viewed.** An unknown id, someone who has left, or an admin account gives 404 `VIEW_AS_UNAVAILABLE`.
    Someone with no activated account gets a stand-in user `view-as-no-account:<teacherId>`, which never matches a real
    `User` id.
  - **Nothing private is held back,** e.g. personal tasks and the Medical benefit card. Every view-as read is logged under
    the admin (`VIEW_AS`), and `logSensitiveAccess` records `req.viewAs` as the actor.
  - **Rules for new code:** work out "who am I" only from `req.user`, never write on a `GET`, and in the frontend never
    write `localStorage.user` from that window.
- **A stored link someone else will open** is https only: saved through `webLink` / `isWebLink` (`validators/webLink.ts`)
  — a guide's video, the shop link, a branch's map link (`branchMapsProblem`). zod's `.url()` alone also takes
  `javascript:`, which runs in the reader's browser. The frontend draws or opens it only through `isSafeExternalUrl` /
  `openExternalUrl` (`utils/externalLink.ts`), never straight into an `href`. Older copies: `KNOWN-DEBT.md`.
- **Test-only tools** (wipe / seed, the Test Catalog runner) answer only when `TEST_RUNNER_ENABLED=true` — never on
  production; new wipe / seed endpoints must use `testEnvOnly` and be added to the pinned list in
  `src/tests/unit/security.testTools.test.ts` (see `TESTING.md`).
- **Tests never touch the site's uploads.** `vitest.config.ts` points `UPLOAD_ROOT` and `PRIVATE_UPLOAD_ROOT` at a temp
  folder, and the in-app runner starts Vitest without either (`withoutUploadRoots`, `testRunner.service.ts`). Anything that
  deletes files takes its folder as an argument (e.g. `endRequestFiles(now, dir)`, ADR 0054), so a test can't empty a real one.

## Proof (tests that must keep passing)
- `security.httpSweep.test.ts` calls EVERY route on the real app as nobody (must 401) and as a no-module teacher aimed at a
  colleague's record (must 403).
- `security.httpMatrix.test.ts` signs in as teacher / owner / HR / Finance / Analysis / Admin and checks who gets each
  sensitive record and that responses hold nothing extra — **a new sensitive endpoint gets a row**.
- `security.defaultTeacher.test.ts` signs in as a real-style teacher (Operation module, no functions): everyday work
  succeeds, every approve / decide / manage action is refused — **a new approval-type endpoint goes in `MANAGER_ACTIONS`**.
