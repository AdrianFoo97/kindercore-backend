# KinderCore — Security rules

> Maintained by the **`architect` agent**. The *why* behind the big ones is in `decisions/` (0001 session,
> 0002 access by roles, 0003 team = reporting line, 0005 tests, 0007 server-side money, 0036 and 0038 signed links, 0084 async
> gates, 0085 only an Admin grants access). The code-reviewer checks every change against this file.

## Non-negotiables
- Every endpoint has `authMiddleware` + a "who" rule — or is listed with a reason in `src/tests/securityPolicy.ts`.
- Access by access roles, functions and the reporting line — **never by job title**.
- **Only an Admin grants access** (I6): roles, who holds them, a position's role, and one's own position.
- Send only what the screen shows; sensitive reads (pay, finance, appraisals, applicants, medical claims, reward receipts, training proof files) call `logSensitiveAccess`.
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
    recording someone's training (ADR 0095 §5): `trainingRecorder()` (writes) and `selfOrTrainingRecorder()` (reads, also
    the person), both on the one rule `trainingRecordRefusal` — "Record staff training" and their staff scope, or an
    admin; never one's own; no pay needed, and the allowance parts go only to a reader with pay. Sending or withdrawing a
    proof, and the staff's own training pages (`GET …/training/external…`), are `ownTeacher()`: the person only. An admin
    can see the pages only through View Staff App, which can't write (ADR 0067);
    `boardPhotoLink()` (a colleague's photo on the Leaderboard, ADR 0038): only by the signed link the board gave this same
    account;
    **being built (ADR 0073):** `selfOrWholeSchoolHr()` (a reward receipt's file: the owner, or whole-school HR and admins —
    never a line manager or team-scoped HR, who get 404 like a missing file).
  - Only read-only reference data, or data the server filters to the caller (their own notifications, permissions, photo),
    may stay "any signed-in user", listed with a reason in `APPROVED_ANY_SIGNED_IN`.
- **Never decide access by job title** — access roles (modules + functions) and the reporting line only.
- **Compare ids from the address or body only after resolving them to the stored id.** MySQL matches `Teacher.id` /
  `User.id` without regard to case or trailing spaces; JS `===` doesn't. A route whose path names a teacher has
  `storedTeacherParam()` right after `authMiddleware` (404 for any other spelling; ADR 0093). For a body id, look it up
  first and use the row's id. The caller's side is stored too: `req.user.teacherId` is the joined `Teacher.id`, never
  the raw `User.teacherId`, and linking a user to a teacher saves the `storedTeacherId` result.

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

## Only an Admin grants access (I6)
A person's access is their own roles plus their position's role (`rolesHeldBy`), so each write below grants access (ADR 0085).
HR still places **other people** on positions, and so gives them that position's role. That is by design.
- **Roles and who holds them:** admin only (`adminMiddleware`). This covers `PUT /api/auth/users/:id/auth-roles`, every write
  under `/api/auth-roles` (a role's modules and functions), `POST /api/auth/invite`, and `PATCH /api/auth/users/:id/teacher`.
  Linking an account to a staff record gives the account that record's position.
- **Which role a position gives** (`Position.authRoleId`): `PUT /api/salary/positions/:positionId` is `hrWithPay()` for names
  and pay. A non-admin who changes the role gets 403 from `upsertPosition` (`salary.controller.ts`), and so does a new
  position that comes with a role. Leaving the field out, or sending it unchanged, isn't a change. The frontend's
  `PositionEditPage` locks the field for non-admins and doesn't send it.
- **One's own position** (`Teacher.positionId`): nobody but an Admin changes their own. The one check is
  `ownPositionRefusal` (`controllers/staffRecordAccess.ts`), which answers 403. It runs in:
  - `PUT /api/planner/teachers/:id` (`updateTeacher`), before every field rule except the medical own-limit check, which
    runs first;
  - the career routes, which copy the latest career step (by `createdAt`, newest first) onto the staff record:
    `POST /api/teachers/:teacherId/career`, `PUT /api/career/:id`, and `DELETE /api/career/:id` (back to the step before
    it, or no position).
    - `PUT` and `DELETE` check the position the change leaves the person on: the resulting latest step. They compare it with
      the staff record's current position (`staffPositionOf`, `career.controller.ts`), never with the step's own old value.

  New records (`POST /api/planner/teachers`, `POST /api/candidates/:id/hire`, `POST /api/staff-joins/:id/approve`) are never
  the caller's own.
- **A new route that writes any of these keeps I6.** Put role grants behind `adminMiddleware`. Refuse a change to a position's
  role from a non-admin, as `upsertPosition` does. Send a staff record's position through `ownPositionRefusal`. Add the case
  to `security.positionAccessRole.test.ts` (a role or a position's role) or `security.ownPosition.test.ts` (one's own
  position).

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
- **A field the caller may not read is refused whenever it is sent, whatever its value** (403, the stored value too).
  Accepting it unchanged would show it had been read, or let a guess be tested. As built: the medical own limit (above) and
  the training list's allowance fields for a keeper without pay (`sendsPay` in `trainingChangeRefusal`,
  `services/externalTraining.logic.ts`; ADR 0095 §5). Staff-record pay fields don't follow it yet (`KNOWN-DEBT.md`).
- **A position's pay** (basic salary, pay range, level-incentive amounts) **and the access role it gives** go only to
  whoever `seesPayroll` (`middlewares/teamAccess.middleware.ts`, the one copy of who reads school-wide pay; ADR 0096).
  Everyone else gets positions through `positionWithoutPay` (`services/positionPay.logic.ts`): `GET /api/salary/positions`,
  and the career page when someone else opens it (`career-missions.controller.ts`). One exception: the person themselves
  keeps their own career ladder's pay, never its access roles (`positionWithoutAccessRole`), and
  `GET /api/salary/level-incentives` sends them only their own rows (`levelIncentivesSeen` over `ownLadderPositionIds`,
  `services/careerLadder.service.ts`: the ladder of their position, that position, and the one their pay uses today;
  from their linked staff record, never the address or query). Someone with no position gets no ladder pay on the career
  page, and no level incentives unless a career record in effect today gives them a position to be paid on. A new reply
  that carries positions or level incentives goes through these functions. `security.positionsPay.test.ts` holds the
  cases. Hiring is the one exception: HR without pay still sets the offered salary.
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
  `wholeSchoolHr()`; ADR 0028, 0030). The external-training course list (`required_training`) is kept off too, since it
  carries the training allowance: `PATCH` is 409, and its own `GET` / `PUT /api/training/courses` (`trainingListAccess()`)
  sends and takes the allowance parts only with pay access (ADR 0095 §1, §5).
  HR's checklist for a new joiner (`staff_onboarding_tasks`) goes only to admins and whole-school HR, the people who may change
  it (`settingKeyAccess`). The joiner's own list (`staff_self_onboarding_tasks`) still goes to everyone.
- **A new joiner is never sent HR's onboarding tasks about them** (ADR 0043). No staff row carries either onboarding list: a
  reply that sends a whole Teacher row goes through `withoutOnboardingLists` (`staffRecordAccess.ts`; `normalizeTeacher` uses it).
- **Access log:** every read of pay, finance, appraisal, applicant or medical claim records, and every training proof file,
  ends with `logSensitiveAccess('AREA')` after its gate (Settings → Team & access → Access log; `security.accessRules.test.ts`
  lists them).
- **Training proofs** (ADR 0095 §4, §8; built on `dev`, not released) are certificates that often carry an IC number.
  - **Where they are stored:** only in `privateFolder('training-proofs')` under `PRIVATE_UPLOAD_ROOT`, through
    `privateUploads.service.ts`. Never `/uploads`, and never inside the build folder.
  - **How a file is served:** only by `GET /api/teachers/:teacherId/training/proofs/:proofId/files/:fileId`, behind
    `selfOrTrainingRecorder()` and then `logSensitiveAccess('TRAINING_PROOFS')`.
    - The file is found by its id under that person and proof, never by a path.
    - There is no extension in the address.
    - No reply ever carries the stored name or the type.
  - **Never sent to the person** on their own pages and their own record: who ticked or decided, and when it was decided.
    Their own pages also never get a pay field.
- **Reward receipts** (ADR 0073, being built) are personal money records. Their amounts and files go only to the owner and to
  whole-school HR and admins; HR's reads are logged as `REWARD_RECEIPTS`. A line manager or anyone else reading the person's
  Rewards sees the status only. The payment reference, who decided or paid and the payment record never reach a staff
  screen. Declined receipts are deleted after 30 days, withdrawn ones at once, and paid ones 7 years after the year paid,
  by the hourly job (`rewardReceiptsJob.service.ts`).

## Untrusted input and handlers
- **Check the type of every untrusted value before it reaches a query.** Use zod, or `typeof` for a public route's few
  fields. MySQL and MariaDB compare a number with a text column as numbers. So `{ "token": 7 }` matched any invite token
  that starts with "7", and anyone could take over a pending invite.
  - A secret token is checked for its exact shape before any lookup: `isInviteToken` in `validators/auth.validator.ts` (64
    lowercase hex characters). `GET /api/auth/invite/:token` answers 404 "Invalid invite link" for any other shape.
    `POST /api/auth/activate` takes its body through `activateSchema` (same file). The token is checked there, the name
    trimmed and 1–191 characters, and the password 8–72 UTF-8 bytes, because bcrypt reads only the first 72.
  - The write that uses a token is conditional on it: activation updates only where `id`, `inviteToken` and
    `activated = false` all match. If no row changed, the reply is 410.
  - The text columns also ignore capitals and accents (see the setting-key rule above). The shape check stops a capitals
    variant of a real token.
- **Public token routes are rate-limited per IP:** `GET /api/auth/invite/:token` and `POST /api/auth/activate` each have
  their own counter, 10 per 15 minutes (`INVITE_ATTEMPTS_PER_WINDOW`, `app.ts`). An Admin sending invites
  (`POST /api/auth/invite`) isn't limited.
- **A lookup table keyed by request text uses `Object.hasOwn` or a `Map`.** Never use `key in table` or a bare
  `table[key]`: both also find `constructor`, `toString` and `__proto__` on the object's prototype. That is how
  `PATCH /api/settings/constructor` crashed the process (`settingKeyAccess`, now `Object.hasOwn`).
- **Every async middleware is wrapped in `asyncMiddleware`, and every async controller in `asyncHandler`** (both in
  `utils/asyncHandler.ts`; ADR 0084). Express 4 drops a rejected promise. The request then hangs, or `startup.ts` exits the
  whole process on the unhandled rejection. `authMiddleware` and `readerOrStaffMiddleware` are the exceptions: they catch
  their own errors and pass them to `next`.

## Production hosting (Hostinger) — traps
- Production sits behind **Hostinger's CDN**: any URL ending in a file extension (`.jpg`, `.png`…) is answered as a static file,
  and its CORS preflight drops credentials — so signed-in requests to it fail. **Never end a private / signed-in API route with a
  file extension** (serve by id / stem). When something works locally but not on production, compare `curl -i` with and without
  the extension before suspecting the code.
- **Each deploy builds into a new folder**, so files written relative to the app vanish on the next deploy. Uploads live outside it:
  `PRIVATE_UPLOAD_ROOT` (private files) and `UPLOAD_ROOT` (public, e.g. bug-report images — must be set to its own folder outside
  the build, never the same as the private one). Start-up logs a `[STORAGE]` warning when an upload folder is inside the app,
  but only under `NODE_ENV=production`, which nothing in the repository sets (`KNOWN-DEBT.md`).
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
- **Both app repos are public on GitHub** (checked 2027-01-01; CI's cross-repo pairing relies on it, ADR 0097). Anyone can
  read every committed file and the Actions logs. So never commit or log a secret or real personal data. `tests.yml` keeps
  `permissions: contents: read`, and its only values are those of its throwaway MySQL. A workflow that needs a real secret
  is a new decision.

## Proof (tests that must keep passing)
They run in every full suite. A push to production needs that suite green on the exact commits: on GitHub's `full-suite`,
or in the local backup run. The git guard enforces this (ADR 0097).
- `security.httpSweep.test.ts` calls EVERY route on the real app as nobody (must 401) and as a no-module teacher aimed at a
  colleague's record (must 403).
- `security.httpMatrix.test.ts` signs in as teacher / owner / HR / Finance / Analysis / Admin and checks who gets each
  sensitive record and that responses hold nothing extra — **a new sensitive endpoint gets a row**.
- `security.defaultTeacher.test.ts` signs in as a real-style teacher (Operation module, no functions): everyday work
  succeeds, every approve / decide / manage action is refused — **a new approval-type endpoint goes in `MANAGER_ACTIONS`**.
- `security.positionAccessRole.test.ts` (a position's role) and `security.ownPosition.test.ts` (one's own position) prove
  I6. **A new route that writes a role, a position's role or a position gets a case in one of them.** `security.activateInvite.test.ts` covers the invite token's type and shape, and the limiters.
