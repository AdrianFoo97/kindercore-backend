# Threat model: KinderCore backend
<!-- threat-model-format: 1 -->
<!-- DRAFT by the architect agent, 2026-12-30: not yet read by an owner. Entries marked (assumed) need the owner's check. -->

## System
The API of a Malaysian kindergarten's admin and staff app: Express + Drizzle ORM on Node, with a MySQL 8 database in
dev and MariaDB on Hostinger shared Node.js hosting in test and production, behind Hostinger's CDN. One school per
deployment (single-tenant; selling it to other schools is parked, ADR 0035). The school's own admin operates it. It
serves the React SPA in `kindercore-frontend`, a few public web forms, and the RFID door readers. Does not ship:
`src/tests/**`, `scripts/**`, `docs/**`, the test-only tools (live only with `TEST_RUNNER_ENABLED=true`, never on production).

Deployment facts: exposed to the internet. One proxy hop is trusted (`app.set('trust proxy', 1)`); whether Hostinger's
CDN plus its proxy is exactly one hop is (assumed). CORS allows only `FRONTEND_URL` (and its www twin). The session
cookie is `SameSite=Lax`, so the SPA and the API are served from the same site (assumed). Secrets (`JWT_SECRET`, DB
password, AI and mail keys) are set in the hosting panel's environment, never in the repository (assumed).

## Principals
- P1 Anyone on the internet: no account. Controls: the public forms' bodies (enquiry, job application + resume, new
  staff join, promo-code check), invite tokens, the Google OAuth callback query, login attempts, any request to any path.
  Trusted for: nothing.
- P2 An RFID door reader: a device holding the shared reader key. Controls: `X-Reader-Key`, the card number sent to
  `POST /api/attendance/scan`. Trusted for: recording a tap and getting that child's greeting back.
- P3 A signed-in staff member with no extra rights: at least no module (`security.httpSweep`); a real teacher has the
  Operation module and no functions (`security.defaultTeacher`). Controls: every request body, path id and query. Trusted for: their own records, what `APPROVED_ANY_SIGNED_IN` lists, school-wide
  reading (guides by category, notices and events in their audience, class timetables).
- P4 A staff member with access roles (modules, functions) and a place in the reporting line: HR (team-scoped or
  whole-school), Finance, Analysis, Marketing, Students, Operation, "Plan the timetable", "Grant points", pay access.
  Controls: as P3. Trusted for: exactly what their roles grant, for the people below them in the line where the rule
  says so. Never decided by job title (ADR 0002, 0003).
- P5 An admin (`ADMIN` / `SUPERADMIN`): Controls: Settings, access roles, invites, the reader key, AI keys, the View Staff
  App window (`X-View-As`). Trusted for: everything except changing their own points, writing through a View Staff App
  window, and reading another person's private tasks outside that window (ADR 0033, 0042, 0067).
- P6 External services the server calls: AI providers (Anthropic, OpenAI), ElevenLabs, Google Calendar, email. Controls:
  their replies. Trusted for: nothing; AI output is checked in code before use (ADR 0008).

## Assets
- A1 Children's and parents' personal data: child's name, date of birth, RFID card, fees, incidents; parents' names and
  phone numbers on leads. PDPA 2010 personal data; leaking it is a reportable breach (assumed, PDPA 2024 amendment).
- A2 Staff records: phone, date of birth, position, reporting line, working hours, onboarding, appraisals, Talent matrix box.
- A3 Pay and medical: salary, payroll, pay pools, profit share, medical claims and receipts (health data is sensitive
  personal data under PDPA), reward receipts.
- A4 Points and rewards: points balances, grants, redemptions, voucher codes, each reward's RM value. Points are spent on
  rewards paid in real money.
- A5 Applicants' personal data and resumes.
- A6 Uploaded files: notice, request, claim, receipt and facility files; profile photos; greeting clips.
- A7 The session and secrets: `JWT_SECRET` (signs sessions and every signed link), `secret.*` settings (reader key hash,
  AI keys), the access log.
- A8 Integrity of access control itself: access roles, who holds them, the reporting line, the reader key.

## Wanted
In this order of concern (assumed: the owners haven't ranked them):
- W1 Someone without the right role or place in the line reads or changes another person's staff record, pay, medical
  claim, appraisal or points (a missing or wrong "who" rule, or an id in the path that the gate doesn't check). Where: S4, S6.
- W2 Anyone without an account reaches children's, parents', staff or applicant data, or makes a change: a route not in
  `APPROVED_PUBLIC`, a public form that returns stored data, the reader key bypassed once set. Where: S1, S2, S3, S5.
- W3 A reply sends more than the screen shows: pay, medical claims or limits, a reward's RM value, an email for "who did
  it", onboarding lists about the person, `talent_matrix`, a `secret.*` setting. Where: S4, S5, S6, S8.
- W4 Points or reward money created, spent twice or moved by the wrong person: own points, a leaver's, a race past the
  ledger lock, a redemption cancelled or paid twice. Where: S6.
- W5 A private file served to the wrong person, a signed link forged or used by another account, a path that escapes
  the upload folder, an uploaded file that runs script when opened. Where: S3, S7.
- W6 The View Staff App window writes anything, or a non-admin gets a swapped identity. Where: S1.
- W7 A session forged, kept after the account is deactivated or the person has left, or used cross-site without the app header. Where: S1.
- W8 A test-only tool (wipe, seed, test runner) answers when `TEST_RUNNER_ENABLED` isn't `true`. Where: S8.

## Not wanted
- N1 An admin reading a person's private data inside the View Staff App window. Reason: by design, read-only and logged
  as `VIEW_AS`. Source: ADR 0067.
- N2 Any signed-in staff member reading what `APPROVED_ANY_SIGNED_IN` lists, as its reason describes (e.g. class
  timetables, settings without `secret.*`, position salary bands). Reason: accepted, each with a reason. Source:
  `src/tests/securityPolicy.ts`. A reply that holds more than its reason says is still W3.
- N3 `POST /api/attendance/scan` accepting any caller while no reader key is configured. Reason: accepted during the
  readers' roll-out; start-up logs a `[SECURITY]` warning. Source: `SECURITY.md` "Special cases", `KNOWN-DEBT.md`.
- N4 Defects inside the test-only tools that need `TEST_RUNNER_ENABLED=true`. Reason: does not ship on production.
  Source: `SECURITY.md` "Test-only tools". Reaching them without the flag is W8.

## Validation
- V1 A finding names the request (method, path, headers that matter), the principal who sends it (P1 to P6, with their
  roles and place in the reporting line), and the handler path from the route's middleware chain to the read or write.
- V2 An over-sharing finding (W3) names the field, the reply it is in, and why that principal's screen doesn't show it.
- V3 A race finding (W4) names the two requests and the lock or transaction they get past (`lockTeacherLedger`,
  `lockedTransaction`, `retryOnDeadlock`). Remember production's database defaults to READ COMMITTED (`SECURITY.md`).
- V4 A denial of service counts only if an unauthenticated request (P1) or a no-module staff member (P3) can cause it.
  (assumed)
- V5 Check with the security suites (need the dev MySQL): `npx vitest run src/tests/integration/security.` and
  `npx vitest run src/tests/unit/security.`. `security.httpSweep` calls every route as nobody (401) and as a
  no-module teacher aimed at a colleague (403); `security.httpMatrix` checks who gets each sensitive record.

## Surfaces
### S1 Sign-in, session and the View Staff App window
- paths: `src/app.ts`, `src/routes/auth.routes.ts`, `src/controllers/auth.controller.ts`, `src/services/session.service.ts`, `src/middlewares/auth.middleware.ts`, `src/middlewares/csrf.middleware.ts`, `src/services/viewAs.logic.ts`, `src/routes/me.routes.ts`, `src/routes/auth-roles.routes.ts`, `src/routes/auth-views.routes.ts`
- reached by: P1, P3, P4, P5
- input: login email and password, invite token and new password, the `kc_session` cookie or a Bearer token, `X-View-As`.
- invariants:
  - I1 A session is an HS256 JWT checked with `JWT_SECRET`, and the role, teacher link, "activated" and "has left" are
    re-read from the `User` / `Teacher` rows on every request, never taken from the token. Enforced: `src/middlewares/auth.middleware.ts` `authMiddleware`.
  - I2 The session is only an httpOnly cookie; the body of login / activate carries only the user. Enforced: `src/services/session.service.ts` `issueSession`.
  - I3 A changing request that carries the session cookie also carries `X-Requested-With: KinderCore`, else 403. Enforced: `src/middlewares/csrf.middleware.ts` `requireAppRequest`.
  - I4 Login is limited per IP and per account (failed attempts). Enforced: `src/app.ts` `createApp` (`authLimiter`, `accountLimiter`).
  - I5 A request with `X-View-As` that isn't `GET` / `HEAD` is refused before routing; only an admin is swapped, to a
    current non-admin person, and the admin stays on `req.viewAs`. Enforced: `src/app.ts` (`isViewAsWrite`), `src/services/viewAs.logic.ts` `decideViewAs`.
  - I6 Only admins invite, delete accounts, link them to staff or set their access roles. Enforced: `src/routes/auth.routes.ts` `adminMiddleware`.
- sinks: issuing a session, setting a password, `req.user` (every gate trusts it).

### S2 Public forms and the Google callback
- paths: `src/routes/leads.routes.ts`, `src/controllers/leads.controller.ts`, `src/validators/lead.validator.ts`, `src/routes/candidates.routes.ts`, `src/controllers/candidates.controller.ts`, `src/validators/candidate.validator.ts`, `src/routes/staff-joins.routes.ts`, `src/controllers/staff-joins.controller.ts`, `src/routes/marketing-campaigns.routes.ts`, `src/routes/google.routes.ts`, `src/controllers/google.controller.ts`
- reached by: P1
- input: whole form bodies, a resume file, a promo code, OAuth `state` and `code`.
- invariants:
  - I7 Only the endpoints in `APPROVED_PUBLIC` answer without a session; every other route answers 401. Enforced: `src/tests/securityPolicy.ts` `APPROVED_PUBLIC`, `security.httpSweep`.
  - I8 The public enquiry, application, new staff and promo-code endpoints are rate-limited per IP. Enforced: `src/app.ts` (`leadCreateLimiter`, `candidatePublicLimiter`, `staffJoinLimiter`, `promoCheckLimiter`).
  - I9 The new staff form echoes nothing back; approving a joiner needs whole-school HR. Enforced: `src/routes/staff-joins.routes.ts` `wholeSchoolHr`.
  - I10 The Google callback accepts only a `state` JWT signed with `JWT_SECRET`. Enforced: `src/controllers/google.controller.ts`.
- sinks: new Lead, Candidate and staff-join rows that HR and Marketing later open; resume files.

### S3 The RFID door reader
- paths: `src/routes/attendance.routes.ts`, `src/controllers/attendance.controller.ts`, `src/middlewares/reader.middleware.ts`, `src/services/readerKey.service.ts`, `src/services/speechClips.service.ts`, `src/services/signedLink.logic.ts`, `src/routes/speech.routes.ts`, `src/controllers/speech.controller.ts`
- reached by: P1, P2, P3, P4
- input: `X-Reader-Key`, card number, the greeting clip link's id, expiry and signature.
- invariants:
  - I11 Once a key is set, the scan needs the reader key (compared as SHA-256 digests with `timingSafeEqual`) or a
    signed-in staff member. Enforced: `src/middlewares/reader.middleware.ts` `readerOrStaffMiddleware`, `src/services/readerKey.service.ts`.
  - I12 A greeting clip is served only by a signed link: HMAC-SHA256 over purpose, id and expiry, with a key derived from
    `JWT_SECRET` under its own label, compared in constant time, minutes long. Enforced: `src/services/signedLink.logic.ts` `linkKey`, `linkIsValid`.
- sinks: Attendance rows, the child's name in the scan reply.

### S4 Staff records, HR, pay, appraisals and medical claims
- paths: `src/routes/planner.routes.ts`, `src/routes/salary.routes.ts`, `src/routes/allowance.routes.ts`, `src/routes/pay-pools.routes.ts`, `src/routes/payIncentives.routes.ts`, `src/routes/profitSharePublish.routes.ts`, `src/routes/finance.routes.ts`, `src/routes/operatingCost.routes.ts`, `src/routes/medicalClaims.routes.ts`, `src/routes/teacher-appraisals.routes.ts`, `src/routes/appraisal-*.routes.ts`, `src/routes/staff-onboarding.routes.ts`, `src/routes/staff-timetable.routes.ts`, `src/routes/career*.routes.ts`, `src/controllers/staffRecordAccess.ts`, `src/middlewares/teamAccess.middleware.ts`, `src/middlewares/accessLog.middleware.ts`, `src/services/staffAccess.service.ts`, `src/services/performanceScope.service.ts`
- reached by: P3, P4, P5
- input: teacher ids in the path, staff-record edits, claim and appraisal bodies, query filters.
- invariants:
  - I13 Every route has `authMiddleware` and a "who" rule (module, function, admin, or a team / self rule on the
    reporting line), or is listed in `APPROVED_ANY_SIGNED_IN` with a reason. Enforced: `src/tests/securityPolicy.ts`, `security.accessRules`, `security.httpSweep`.
  - I14 A staff row leaves the server only through `asSeenBy` (full, planning or name-and-colour, by the caller's view),
    and never with either onboarding list. Enforced: `src/controllers/staffRecordAccess.ts` `asSeenBy`, `withoutOnboardingLists`.
  - I15 HR records of someone are read or changed only by HR for that person (team-scoped, or `HR_SEE_ALL_STAFF`), pay
    only with pay access; a non-HR caller changes only `PLANNER_EDIT_FIELDS`. Enforced: `src/middlewares/teamAccess.middleware.ts` (`selfOrTeam`, `teamPay`, `selfOrTeamPay`), `src/controllers/staffRecordAccess.ts`.
  - I16 Medical claims are for HR with pay access only (lists `hrWithPay`, one person's claims `teamPay`) and never on a
    staff row; a person's own limit and use go only to that person. Enforced: `src/routes/medicalClaims.routes.ts`, `src/middlewares/teamAccess.middleware.ts` (`hrWithPay`, `teamPay`, `ownTeacher`).
  - I17 Every read of pay, finance, appraisal, applicant or medical claim records calls `logSensitiveAccess` after its
    gate. Enforced: `src/middlewares/accessLog.middleware.ts` `logSensitiveAccess`, `security.accessLog`.
- sinks: Teacher, payroll, appraisal, claim rows; replies to the browser.

### S5 Children, families and incidents
- paths: `src/routes/students.routes.ts`, `src/controllers/students.controller.ts`, `src/routes/enrollments.routes.ts`, `src/routes/packages.routes.ts`, `src/routes/incidents.routes.ts`, `src/routes/lead-labels.routes.ts`, `src/sse.ts`
- reached by: P3, P4, P5
- input: student, enrolment, lead and incident bodies and ids.
- invariants:
  - I18 Student and enrolment records need the Students module (a create also Marketing); leads need Marketing; the
    live lead stream needs Marketing. Enforced: `src/routes/students.routes.ts` `requireModule(MODULES.STUDENTS)`, `src/app.ts` (`/api/events`).
  - I19 Any staff member may report an incident and read only their own reports; the pick-list sends current students'
    id and name only; the whole list needs `OPERATION_INCIDENT_MANAGE`. Enforced: `src/routes/incidents.routes.ts` (`requireView`), `src/tests/securityPolicy.ts`.
- sinks: Student, Lead, Incident rows; school news text (a new child's class, never their name).

### S6 Points, rewards and redemptions
- paths: `src/routes/points.routes.ts`, `src/controllers/points*.ts`, `src/controllers/redemptions.controller.ts`, `src/controllers/strengths.controller.ts`, `src/services/points*.ts`, `src/services/rewardUse.*`, `src/services/rewardReceipts*.ts`, `src/services/strengths.*`
- reached by: P3, P4, P5
- input: grants, deductions, corrections, requests, redemptions, receipts, the target teacher id.
- invariants:
  - I20 Nobody changes their own or a leaver's points, admins included; otherwise an admin, or "Grant points" and above
    the person in the line. Enforced: `src/services/points.logic.ts` `pointsRefusalOf`, `src/middlewares/teamAccess.middleware.ts` `pointsGranter`, `pointsCorrector`.
  - I21 Every balance change runs under that person's ledger lock. Enforced: `src/services/pointsLedger.service.ts` `lockTeacherLedger`.
  - I22 A reward's RM value leaves the server only on `wholeSchoolHr()` routes; staff reads go through `staffRewards` /
    `staffRedemptionView`, which also send the voucher code to the owner only. Enforced: `src/services/pointsSettings.service.ts` `staffRewards`, `src/controllers/redemptions.controller.ts` `staffRedemptionView`.
  - I23 Nobody decides their own points request. Enforced: `src/services/pointsDecide.service.ts` `decidable`.
- sinks: ledger rows, balances, redemption status, money paid for receipts.

### S7 Files and photos
- paths: `src/routes/upload.routes.ts`, `src/services/privateUploads.service.ts`, `src/services/storedImage.service.ts`, `src/services/boardPhotoLink.logic.ts`, `src/services/signedLink.logic.ts`, `src/controllers/*.controller.ts`
- reached by: P1 (public `/uploads` only), P3, P4, P5
- input: multipart files and their MIME types, file ids in the path, photo link signatures.
- invariants:
  - I24 Private files live under `PRIVATE_UPLOAD_ROOT`, get a random UUID name, and are served only by a signed-in route
    that looks the file up on its owning row first; the request's file id never becomes a path by itself. Enforced: `src/services/privateUploads.service.ts` `privateUpload`, `sendPrivateFile`.
  - I25 Every upload has a MIME allow-list and a size limit. Enforced: `src/services/privateUploads.service.ts` `privateUpload`, `src/routes/upload.routes.ts`.
  - I26 A colleague's photo needs the session and a link bound to that same account, person and photo. Enforced: `src/services/boardPhotoLink.logic.ts` `boardPhotoLinkIsValid`, `src/middlewares/teamAccess.middleware.ts` `boardPhotoLink`.
  - I27 A stored badge image is served with a sandboxing CSP. Enforced: `src/app.ts` (`/uploads/badges`).
- sinks: the disk, `res.sendFile`, the public `/uploads` folder (badges and bug-report media only).

### S8 Settings, admin tools, AI and test tools
- paths: `src/routes/settings.routes.ts`, `src/controllers/settings.controller.ts`, `src/middlewares/settingsAccess.middleware.ts`, `src/routes/admin.routes.ts`, `src/routes/ai.routes.ts`, `src/services/ai/**`, `src/middlewares/aiLimit.middleware.ts`, `src/middlewares/testEnv.middleware.ts`, `src/services/testRunner.service.ts`, `src/controllers/test-runner.controller.ts`, `src/validators/webLink.ts`
- reached by: P3, P4, P5, P6
- input: setting keys and values, AI prompts and files, AI replies.
- invariants:
  - I28 `GET /api/settings` never returns a `secret.*` key or `talent_matrix`; `PATCH` refuses them and any key outside
    `[a-z0-9_.-]`. Enforced: `src/controllers/settings.controller.ts`, `src/middlewares/settingsAccess.middleware.ts` `settingKeyOwner`.
  - I29 AI keys, the reader key, the access log and the architecture / schema pages are admin only. Enforced: `src/routes/ai.routes.ts`, `src/routes/admin.routes.ts` `adminMiddleware`.
  - I30 Every AI call goes through `runAiTask` and is rate-limited per user. Enforced: `src/services/ai/run.ts` `runAiTask`, `src/middlewares/aiLimit.middleware.ts`.
  - I31 Wipe, seed and the test runner answer only when `TEST_RUNNER_ENABLED=true`. Enforced: `src/middlewares/testEnv.middleware.ts` `testEnvOnly`, `src/services/testRunner.service.ts`, `security.testTools`.
  - I32 A stored link that others open is https only. Enforced: `src/validators/webLink.ts` (`webLink`, `isWebLink`).
- sinks: SystemSetting rows, prompts sent to AI providers (may carry what the admin pastes in), files read by AI.

### S9 Everyday staff features
- paths: `src/routes/sop-*.routes.ts`, `src/routes/staffNotices.routes.ts`, `src/routes/schoolEvents*.routes.ts`, `src/routes/schoolNews.routes.ts`, `src/routes/personalTasks.routes.ts`, `src/routes/notifications.routes.ts`, `src/routes/facility-issues.routes.ts`, `src/routes/purchase-requests.routes.ts`, `src/routes/bug-reports.routes.ts`, `src/routes/feature-requests.routes.ts`, `src/routes/growMyPay.routes.ts`, `src/routes/mission-categories.routes.ts`, `src/services/guideAccess.service.ts`
- reached by: P3, P4, P5
- input: notices, events, tasks, guide proposals, requests and their ids.
- invariants:
  - I33 A guide closed to the reader's position answers like a missing one (404). Enforced: `src/services/guideAccess.service.ts`.
  - I34 Notices and events answer 404 unless posted and the caller is in the audience (posters and managers excepted). Enforced: the handlers listed in `src/tests/securityPolicy.ts` `APPROVED_ANY_SIGNED_IN`.
  - I35 Personal tasks are written only by the person and read by them or anyone above them in the line. Enforced: `src/middlewares/teamAccess.middleware.ts` `ownTeacher`, `selfOrLineAbove`.
- sinks: notices, events, tasks, notifications sent to others.

### S10 Start-up, jobs and dependencies
- paths: `src/server.ts`, `src/startup.ts`, `src/db/**`, `src/services/*Job.service.ts`, `package.json`, `package-lock.json`, `Dockerfile`, `.github/workflows/**`
- reached by: P5 (configuration), P6 (packages)
- input: environment variables, database contents, npm packages.
- invariants:
  - I36 `.env` files are never committed. Enforced: `.gitignore`.
  - I37 Start-up warns when an upload folder is inside the app or no reader key is set. Enforced: `src/server.ts`, `src/middlewares/reader.middleware.ts` `warnIfReaderKeyMissing`.
- sinks: migrations on the live database, hourly deletes of people's data by the retention jobs.

## Global invariants
- G1 Access is decided by access roles, functions and the reporting line, never by job title, email or a hand-written
  role check. Enforced: `src/middlewares/auth.middleware.ts` (`resolveGrants`, `isAdminRole`, `requireModule`, `requireView`), `src/middlewares/teamAccess.middleware.ts`.
- G2 "Who am I" comes only from `req.user`, never from a body or path field. Enforced: `src/middlewares/auth.middleware.ts` `authMiddleware`.
- G3 Every `/api` reply is `no-store`. Enforced: `src/middlewares/noStore.middleware.ts` `noStoreApi`.
- G4 A 500 in production never sends the error message or stack. Enforced: `src/app.ts` (global error handler).
- G5 "Who did it" leaves the server as a name, never an email or user id. Enforced: `src/controllers/points.controller.ts` `ledgerColumns`, `src/controllers/redemptions.controller.ts` `withoutUserIds`.
- G6 No signed-in API route ends in a file extension (the CDN answers it as a static file). Enforced: for the medical
  routes, `src/tests/unit/security.accessRules.test.ts`; elsewhere by review against `docs/SECURITY.md`.
