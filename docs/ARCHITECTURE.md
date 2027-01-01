# KinderCore — Architecture

> Maintained by the **`architect` agent** (`.claude/agents/architect.md`) — after a feature lands or a
> decision changes, it updates this file and `decisions/`. Code is the fact: if this disagrees with the code, this is wrong.

A one-screen map of the system: what the parts are, how a request flows, and **where each piece of
shared logic lives**. It changes rarely. For the fast-changing detail use the live pages:

- **Admin → Backend Architecture** — every route → controller → service → table, with each endpoint's
  access checks (generated: `npm run arch:gen` → `src/architecture/architecture.generated.ts`).
- **Admin → Database Design** — every table, read live from the database (descriptions in the frontend's
  `src/pages/dbTableNotes.ts`).
- **Why** things are the way they are → [`docs/decisions/`](decisions/README.md).
- **What the business needs** (use cases, numbered business rules, acceptance criteria, glossary) → [`requirements/`](requirements/README.md).
- **How to work on it** (rules, conventions) → `CLAUDE.md` in the project folder.

---

## Non-negotiables
- **One copy** of money, points, permission, scoring and planner-rule logic (§4) — reuse it, never re-implement it.
- All AI goes through `services/ai/` (`runAiTask`); its output is checked in code before use (decision 0008).
- Pay screens show real RM only, worked out on the server; points only by a supervisor's manual grant (decisions 0006 / 0007).
- Backend route / controller / service / schema changed → `npm run arch:gen`; a migration → §9 (it must work from any older
  released schema; never by hand on a deployed database).
- Edit (PATCH) schemas use `patchOf(schema)` (`src/validators/patchOf.ts`), never zod's `.partial()` — in zod 4 `.partial()` fills in
  defaults, so a field left out of an edit would be overwritten.

### Keep it sellable
Today it is one school per deployment. Selling it later is ADR 0035 (Proposed, parked). These rules keep that door cheap to open:
- **One database door:** only `src/db/client.ts` opens a pool. App code imports `db` / `pool` from it, or is handed a `tx`.
- **Central access only:** use the gates (`auth.middleware.ts`, `teamAccess.middleware.ts`), `isAdminRole` and `resolveGrants`.
  In the browser use `usePermissions`. Never write your own `role === 'ADMIN'`, email or job-title check.
- **Every feature in exactly one module:** a route's gate names its module or function. If it is a self, team, any-signed-in or
  public route, its `securityPolicy.ts` reason names the module.
- **No school in the code:** the school's name, logo, colours, address, contact, sender, message wording and web address come
  from settings, a branch or env. Code holds only the product name (KinderTech) and neutral defaults. Malaysia time and RM
  apply to the whole product and stay in code, one copy each.
- **No new process-global school data:** no module-level cache, map, live channel, limiter or timer that holds a school's data.
  Timed jobs start only in `server.ts`.
- **Files go through one service:** a new stored file goes through `privateUploads.service.ts` or the database. Never give
  it a folder of its own or put it under the public `/uploads`.
- **Developer pages stay ours:** never link a school screen to Backend Architecture, Database Design, the Test Catalog or the
  test tools. A new developer page or tool is `testEnvOnly`.

## 1. The system

```
 Browser ──────────────────────────────────────────────────────────────┐
 │  kindercore-frontend  (React 18 + Vite + TS, one SPA)               │
 │   • Admin desktop  — Navbar: Marketing · Students · HRMS · Finance · │
 │                      Operation · Analysis · Tools · Settings          │
 │   • Staff mobile app — /teachers/:id/home …  (bottom nav, Nunito)    │
 │   • Public forms    — enquiry, job application, staff join            │
 └───────────────┬───────────────────────────────────────────────────────┘
                 │ fetch /api/*  (httpOnly session cookie + X-Requested-With)
 ┌───────────────▼───────────────────────────────────────────────────────┐
 │  kindercore-backend  (Express + Drizzle ORM, Node, Docker)            │
 │   app.ts  : helmet · CORS · body limits · rate limits · no-store ·    │
 │             CSRF header check · /api router · error handler          │
 │   routes → controllers → services → *.logic.ts (pure)                 │
 │   server.ts: migrations at start-up · timed jobs                       │
 └──────┬──────────────────────┬───────────────────────┬─────────────────┘
        │                      │                       │
   MySQL 8 (kindercore)   Uploads on disk          External APIs
   103 tables             (UPLOAD_ROOT, private)   Anthropic / OpenAI (AI layer),
                                                     Google Calendar, ElevenLabs (TTS),
                                                     email
```

Two git repos (`kindercore-frontend`, `kindercore-backend`). Branch `dev` is the working branch; `test` and `production`
are deployment branches. Production sits behind a CDN. On every push to `test`, each repo's GitHub Actions workflow
(`.github/workflows/tests.yml`) runs its full suite. It runs a type-check and sharded tests: 4 backend shards, each with its
own MySQL 8, and 3 frontend shards plus the Test Catalog check. A `pair` job pins the other repo's `test` head, and a
`full-suite` job passes only if every other job did. A push to production gets through the workspace repo's
guard (`.claude/scripts/guard-git.cjs`) only on a green `full-suite` for both repos' exact `dev`, each tested beside the
other, or on the local full run as the backup (ADR 0097; steps in `TESTING.md`).

## 2. Backend layers

| Layer | Folder | Does | Never does |
|---|---|---|---|
| **Route** | `src/routes/*.routes.ts` (mounted in `routes/index.ts`) | Path + middleware chain: `authMiddleware` → a "who" rule (an async one built with `asyncMiddleware`, ADR 0084) → `logSensitiveAccess` (sensitive reads) → `asyncHandler(controller)` | Logic |
| **Controller** | `src/controllers/*.controller.ts` | Validate input (zod), call services, shape the response (send only what the screen shows) | Raw SQL, business rules |
| **Service** | `src/services/*.service.ts` | Database work (Drizzle), orchestration, notifications | UI concerns |
| **Logic** | `src/services/*.logic.ts` (+ a few pure services) | Pure rules and maths — no DB, no Express — unit-tested | I/O |

Start-up (`server.ts`) listens at once and holds every request until start-up has finished (`ready`; a failed start-up
answers 503 and exits; hosting trap in `SECURITY.md`). Start-up is: idempotent migrations (CREATE / ALTER, then data fixes), clean-ups (old notifications, seen records
of school news posted over 60 days ago, access log), the move of greeting clips made while they were public
(`moveSpeechClipsPrivate`; ADR 0036). Then it logs "Server running" and starts the **jobs** (each runs once at start, then on its interval): appraisal
scheduler (hourly; creates due appraisals), timetable publisher (hourly; publishes scheduled timetables), school event
reminders (`startEventReminders`, every 5 minutes, so they go out at 07:00 Malaysia time; ADR 0023) and the personal-task
clean-up (`startPersonalTaskCleanup` → `purgePersonalTasks`, hourly; deletes the tasks of people who have left; ADR 0033) and the
points-request clean-up (`startPointsRequestsCleanup` → `closeLeaversRequests`, `purgeEndedRequests` in
`pointsRequestsJob.service.ts`, hourly; closes waiting requests for people who have left, deletes ended ones 12 months on; ADR 0045).
See ADR 0009.

## 3. Cross-cutting concerns — where each lives

| Concern | Where | Notes |
|---|---|---|
| **Session** | `services/session.service.ts`, `middlewares/auth.middleware.ts`, `middlewares/csrf.middleware.ts` | httpOnly cookie `kc_session`; the account is re-read on every request (ADR 0001) |
| **Access** | `constants/authModules.ts` (modules), `constants/accessRoles.ts` (functions + built-in roles), `UserAuthRole` (a person's roles), `Position.authRoleId` | Module = a Navbar area; function = a finer action (`requireView`). Never by job title (ADR 0002). Only an Admin grants access: roles, who holds them, a position's role, one's own position (I6, `ownPositionRefusal`; ADR 0085, `SECURITY.md`). Planning the timetable is a function (`PLAN_TIMETABLE_VIEW`), not the Tools module (ADR 0034) |
| **Team scope** | `services/appraisalScoring.service.ts` `teamOf()`, `services/performanceScope.service.ts` `staffScopeFor()`, `middlewares/teamAccess.middleware.ts` | Team = everyone below you in the reporting line (ADR 0003). A part of a reply that only whole-school HR and admins get asks `isWholeSchoolHr(req)` — the one test behind the `wholeSchoolHr()` gate |
| **Access log** | `middlewares/accessLog.middleware.ts`, `services/accessLog.service.ts` | Every read of pay, finance, appraisal, applicant or medical claim records, and every View Staff App read (`VIEW_AS`), recorded under the admin. A training proof's file (`TRAINING_PROOFS`, "Training proofs": `GET /api/teachers/:teacherId/training/proofs/:proofId/files/:fileId`; ADR 0095 §4). **Being built (ADR 0073):** reward receipts (`REWARD_RECEIPTS`): HR's redemptions list, a payment record, a receipt file |
| **View Staff App (view-as)** | `services/viewAs.logic.ts` (`decideViewAs`), `middlewares/auth.middleware.ts`, the guard in `app.ts`; frontend `utils/staffAppWindow.ts`, `api/client.ts` | An admin's window sends `X-View-As: <teacherId>`; `authMiddleware` swaps the whole `req.user` to that person (admin kept on `req.viewAs`), so every read answers as them; anything but `GET` / `HEAD` is 403 before routing (ADR 0067). "Who am I" comes only from `req.user` |
| **Security proof** | `src/tests/securityPolicy.ts`, `security.httpSweep` / `httpMatrix` / `defaultTeacher` tests | Every route is called as nobody and as a no-module teacher (ADR 0005) |
| **Notifications** | `services/notifications.logic.ts` (events, wording, audience), `services/notifications.service.ts` (send, mutes) | One function per event; people can mute any event |
| **AI** | `services/ai/` — `registry.ts` (features), `run.ts` (`runAiTask`), provider adapters | Every AI call goes through it; output checked in code (ADR 0008) |
| **Settings** | `SystemSetting` table, `GET /api/settings`; `secret.*` keys never returned | Each secret has its own admin endpoint. `talent_matrix` is kept off too (staff could work out their own box from it) and `PATCH /api/settings/talent_matrix` is 403: its own `GET /api/appraisal-analysis/matrix-setting` and two `PUT`s behind `wholeSchoolHr()` — `…/matrix-setting` (cut-offs + box names) and `…/matrix-setting/forms/:familyId` (one form's tags) — each merged into the one row under a row lock (`changeSetting`), stamped per part (`changedByName` / `changedAt`, `formChanges`) inside the value (ADR 0028, 0030). `company_core_values` has its own admin-only `PUT` (§4; ADR 0044); `PATCH` on it is 409. The external-training course list (`required_training`, with the training allowance) is kept off too, `PATCH` 409: its one read and save is `GET` / `PUT /api/training/courses` (§4; ADR 0095). `PATCH` takes only keys in `[a-z0-9_.-]` (400), as the database matches keys whatever their capitals or accents |
| **Uploads** | `services/privateUploads.service.ts` (`privateFolder`, `sendPrivateFile`), `storedImage.service.ts` | Private files outside the app folder; served only through signed-in endpoints. Signed links are made and checked only by `services/signedLink.logic.ts`, with two uses: a 5-minute link for a device that can't sign in (the door reader's greeting clip, ADR 0036), and a link to a colleague's photo, handed out by the Leaderboard (and, being built, the Nominate options), which also needs the session (`boardPhotoLink.logic.ts`, ADR 0038, 0074). A gate never imports a service that loads `privateUploads.service.ts`: that loads `upload.routes.ts`, which loads the gates (an import cycle). Put what the gate needs in a `*.logic.ts` |
| **Live updates** | `src/sse.ts` | Server-sent events (e.g. a new lead) |
| **Deadlock retry** | `db/deadlockRetry.ts` `retryOnDeadlock` | Wraps every "lock the rows, check, then write"; runs at REPEATABLE READ (ADR 0021), set by the transaction itself because the hosting database defaults to READ COMMITTED (ADR 0050, being built: `lockedTransaction`). Runs again on `ER_LOCK_DEADLOCK` and MariaDB's `ER_CHECKREAD` (1020). Used by task / notice categories, event stages, the talent matrix setting, personal tasks, and the month's enrolment count on a school news post (`postEnrolmentNews`: the month's `ENROLMENT` rows `FOR UPDATE`, count, insert; bells after the commit) and the dummy-points seed, and sending a colleague's points request (the limit's count under a range lock, ADR 0049). Nothing outside the database before the commit |
| **Test-only tools** | `middlewares/testEnv.middleware.ts` | `TEST_RUNNER_ENABLED=true` — never on production. Settings → Test tools (`pages/TestToolsPage.tsx`): wipe / seed leads, students, candidates and dummy points (`POST /api/points/seed-dummy`; `services/pointsDummy.service.ts` + pure `pointsDummy.logic.ts`). The points seed takes the ledger lock, replaces only its own marked rows, never touches real points and keeps every balance at zero or above with an "Opening points" top-up (BR-PTS-3) |

## 4. One copy of each shared rule

Business rules that more than one screen uses live in **exactly one place**. Reuse these — never re-implement:

| Rule | The one copy | Used by |
|---|---|---|
| Planner rules (teacher, class, branch hours, lunch, lessons, tasks) | `services/planner/rules.logic.ts` (`blockProblems`) — browser mirror in the frontend's `pages/planner/plannerRules.ts`, `taskRules.ts`, `dropCheck.ts` | Every planner write path + Auto-plan (`planner/autoPlan.logic.ts`) (ADR 0010) |
| A subject's preferred days per class (a wish, never a rule: Auto-plan tries them first; a lesson elsewhere gets a quiet marker) | `services/planner/preferredDays.logic.ts` (`cleanPreferredDays` on save, `readPreferredDays`) and `activePreferredDays` in `planner/autoPlan.logic.ts`; browser mirror in the frontend's `pages/planner/preferredDays.ts` (`missedPreferredDays` for the marker) | Settings → Timetable (`Subject.classPreferredDays`), Auto-plan and its report, the Planner's lesson card (ADR 0048) |
| Who is planned ("planner staff": not removed, not left by `isCurrentStaff`, not switched off in Staff to plan — `Teacher.excludeFromPlanner`; position plays no part; placeholders always) and why not, in words (`removed` / `left` / `excluded`) | `services/planner/plannerStaff.logic.ts` (`notPlannedReason`, `notPlannedPeople`, `notPlannedMessage`) + `plannerStaff.service.ts` (`plannerStaff`; the Staff to plan list and save: `staffToPlanView`, `saveStaffToPlan`) — browser words mirrored in the frontend's `pages/planner/plannerStaff.ts` (parity test) | `planContext()`, so every write path + Auto-plan; `GET /api/planner/staff`; publish / schedule, load, whole-week replace (ADR 0039, 0041) |
| Appraisal scoring (criteria → sections → total) | `services/appraisalRun.logic.ts` `scoreRun` + `appraisalScoring.service.ts`; how section scores combine = `weightedSectionTotal` there | Appraisal runs, HR lists, the talent matrix's two axes |
| **Being built:** Which appraisal form holds a position (only a live form does; drafts may list any position; a retired form keeps its list as a record) and the words for a clash | `services/appraisalTemplates.service.ts` (`heldByLiveForms`, locked, + `clashProblems`; `setFamilyPositions` changes only its own form's links) + pure `services/appraisalForms.logic.ts` (`clashGroups`, `clashProblem`, `clashRefusal`) — browser words to mirror it in the frontend's `pages/settings/appraisalForms/formSteps.ts` (parity test) | Make live, a live form's Who it's for, the editor's Basics problems, the position picker (ADR 0040) |
| Talent matrix: a period's months (the one copy of the window: 12 months ending this month, or one month), which appraisals count (latest / 12-month average / that month), their section scores, a form's section names across versions | `services/talentMatrix.logic.ts` `periodRange`, `countedRows`, `byTeacher`, `sectionNames`; `services/talentMatrix.service.ts` `scoredAppraisals` (through `scoreRun`), `formSections`, `peopleById` | The matrix grid (`periodRange` in its SQL, `matrixPoints`), Settings → Talent matrix (`formSections`) — ADR 0029 |
| The talent matrix setting's checks and its one save path | `services/talentMatrix.logic.ts` `parseMatrixGrid` (cut-offs + box names) and `parseFormTags` (one form's tags, exactly its names, else stale → 409) — zod, refused with the reason, never clamped; merged by `changeSetting` (`talentMatrix.service.ts`: lock, `withGrid` / `withFormTags`, `prunedTo`) | `PUT /api/appraisal-analysis/matrix-setting`, `PUT …/matrix-setting/forms/:familyId` (ADR 0030) |
| Appraisal averages: rolling 12 months, and so far this quarter / year (`averageOverWindow`, `periodAverages`, `quarterAverages`) | `services/appraisal.service.ts` | Staff record, HR → Appraisals, teacher Pay, promotion gate; **being built (ADR 0066):** the pool pages' minimum appraisal, display only |
| Profit-share / annual-bonus pool maths | frontend `src/utils/poolMath.ts`, backend `services/poolMath.service.ts` / `payPools.service.ts` | Admin pool pages, teacher Pay → Pools |
| Publishing a month (team pool or annual bonus): its state (latest row), the suggestion, what may be published, a reason when it differs, taking back | Pure `services/profitSharePublish.logic.ts` on `{ hit, amount }` for both kinds (`publishedMonths`, `publishOverrideProblem`, `unpublishProblem`, `MAX_REASON` 500, `MAX_PUBLISH_AMOUNT` RM 1,000,000); `profitSharePublish.service.ts` (`livePools`, `tellEveryStaffMember`) and `annualBonusPublish.service.ts`; HTTP parts in `controllers/monthPublishShared.ts` — ADR 0069, 0090 | Analysis → Profit Sharing and → Annual Bonus (`pages/profitSharing/publishKinds.ts`), staff `teacherPayPools`, the board's Team pool and Annual bonus rows |
| Payroll | `services/payroll.service.ts` | Payroll pages, staff cost |
| Who may read school-wide pay, and a position without its pay (the rule: `SECURITY.md`, What leaves the server) | `seesPayroll` (`middlewares/teamAccess.middleware.ts`) + pure `services/positionPay.logic.ts` (`positionWithoutPay`; `positionWithoutAccessRole` for a person's own career ladder; `levelIncentivesSeen`). The ladder is read only in `services/careerLadder.service.ts` (`careerLadderOf` over pure `careerLadder` in `orgStructure.logic.ts`; `departmentHeads`; `ownLadderPositionIds`: the ladder, one's own position and the one paid on today) — ADR 0096 | `payrollAccess()`, `GET /api/salary/positions`, `GET /api/salary/level-incentives`, the career page (`career-missions.controller.ts`) |
| A person's career record in effect on a day (the latest started by then: the position and level their pay uses) | Pure `services/careerRecord.logic.ts` (`careerRecordInEffect`). **Not yet:** `payroll.service.ts` keeps two copies of its own (`KNOWN-DEBT.md`) | `salary.controller.ts`, `ownLadderPositionIds` |
| **Being built (ADR 0095):** external training — when a course is Done for a semester (from the course's frequency now), whether it is for a position, a person's minimum of optional courses, which parts of the course list a caller may change and what a save keeps, who may record someone's training | Pure `services/externalTraining.logic.ts` (`doneFor` / `recordsDoneFor`, `appliesTo`, `minOptionalFor`, `recordableCoursesFor`, `latestRecord` (the record a Done course is shown by: the latest of those that make it Done), `doneCourseIdsFor` / `sameIds` (the stored Done set, compared with the page's `baseCourseIds` on save: 409 when they differ), `trainingChangeRefusal`, `listToSave`, `trainingRecordRefusal`); the list's one read and save `GET` / `PUT /api/training/courses` (`trainingListAccess()`, `saveTrainingCourses` in `payIncentives.service.ts`); a person's Done records `GET` / `PUT /api/teachers/:teacherId/training/records` (`selfOrTrainingRecorder()` / `trainingRecorder()`, `trainingRecordOf` / `saveTrainingRecords`, a diff). `GET /api/pay-incentives/settings` sends only the tiers and their holders. **Proofs and the staff's own pages (slices 3 and 4, built on `dev`, not released; ADR 0095 §3, §8):** sending, deciding and withdrawing in `trainingProofs.service.ts` over `trainingProofDecisions.service.ts` (`markDecided` under the proof's row lock, `proofRecord`, `historyLine`, `proofsWithFilesOf`); who is told of a sent proof `trainingRecordersOf` (`trainingRecorders.service.ts`); the staff's own reads `GET /api/teachers/:teacherId/training/external` and `…/external/:courseId` (`ownTeacher()`, `staffTraining.service.ts`; never a pay field or a name). Pure rules for them: `staffCourseStatus`, `proofsCountingFor` (a proof counts for a semester by `recordsDoneFor`, the tick's test; also the recorder's per-course `proof`), `trainingSummary` (the card's counts), `sendWindow` (BR-TRN-15's dates; `proofDateProblem` is built on it), `samePeriod`, `periodEndOf` | Settings → Training & qualification, the staff record's Training section (with its Waiting for approval card) and pay incentives, Grow my pay's required-training card, My training's External training card and the staff's External training pages |
| Tuition revenue | `services/revenue.service.ts` | Finance, pools |
| Points ledger | `controllers/points.controller.ts` (rules, rewards, grants, history) and `controllers/redemptions.controller.ts` (redeem, HR's moves and cancel), sharing `services/pointsLedger.service.ts` (`computeBalance`, `lockTeacherLedger`, `todayISO`, `refuse`) and `controllers/pointsShared.ts` (`ensureTeacher`, `reasonField`). Manual grant only — ADR 0006. Balance changes under `lockTeacherLedger` — that person's Teacher row `FOR UPDATE`; any other ledger writer takes the same row lock first — the test-only dummy-points seed locks every Teacher row in id order; a redemption's own row is locked after it — a cancel takes the ledger lock, then the redemption `FOR UPDATE`; a status move with no balance change locks only the redemption; approving a colleague's request takes the ledger lock, then the request `FOR UPDATE` (ADR 0045). Ledger kinds and sums, the balance replay, what a corrected row first said and a valid RM value: pure `services/points.logic.ts` (`LEDGER_KINDS`, `totalBalance`, `replayBalances`, `firstVersions`, `isRmValue` / `RM_VALUE_MAX` — browser mirror `rmValueProblem` / `RM_VALUE_MAX` in the frontend's `api/points.ts`; kept in step by `src/tests/unit/rmValue.parity.test.ts`). A ledger row leaves the server only as `ledgerColumns` (every column but the writer's email). The one grant kind is `EARNED_KIND` (also the board's `earnedIn`); HR's staff list is `services/pointsStaff.service.ts` (`staffPointsFor`) over pure `pointsStaffRows` / `latestGrantByPerson`. Who may change whose points is the next row | Settings → Earning rules and Settings → Rewards, HRMS → Staff Points and Rewards to Deliver (`pages/hr/`), the staff Rewards pages and Leaderboard (the staff app's Ranking tab, `/teachers/:id/leaderboard`) (ADR 0037) |
| Who may grant, deduct, correct or remove someone's points (never one's own or a leaver's, admins included; admins anyone else; otherwise "Grant points" and above them in Reports to) and why not | pure `services/points.logic.ts` `pointsRefusalOf` (the reason kind: `own` / `left` / `noGrant` / `noManager` / `notInLine`) and `pointsChangeRefusal` (the 403 words); its facts from `services/pointsAccess.service.ts` (`holdsGrantPoints`, `pointsActorOf`, `pointsTargetOf`). Screens get the kind (`changeRefusal`), never its inputs; the browser words it in the frontend's `pages/hr/points/pointsHrUi.tsx` `refusalText` | `pointsGranter()`; `pointsCorrector()` (function pre-gate) then `changeAdjustment` on the row's owner; each `GET /api/points/staff` row and `GET /teachers/:id/points`' `viewer` (ADR 0042) |
| Points requests ("nominations"), for a colleague or for yourself: who decides, which requests count towards a rule's monthly limit and the words at the limit, sending, deciding | Which is for yourself: `isSelfRequest` (by staff record) and the limit read for each kind, `limitOf(rule, self)` (`requestLimit` or `selfRequestLimit`, sharing nothing), in `services/pointsRequests.logic.ts`; nobody decides their own, admins included (`decidable`, 403) (ADR 0055). Who decides: pure `services/pointsDeciders.logic.ts` (`decidersFor`) + `pointsDeciders.service.ts` (`decidersOf`). The count: `COUNTED_STATUSES` (the one copy: waiting, approved, declined), `countsTowardsLimit`, `underLimit`, `sentMonthOf`, `limitReachedMessage` in `services/pointsRequests.logic.ts`; the request form's words in the frontend's `pages/rewards/requestForm.ts` mirror the refusal. Sending: `pointsRequests.service.ts`, counted under a `FOR UPDATE` range lock on `PointsRequest_count_idx` in `retryOnDeadlock` (ADR 0049). Deciding: `pointsDecide.service.ts` (the waiting list with the approver's ordinal, approve as an ordinary rule grant with `suggestedByUserId` / `suggestedByName`, or `selfRequested` for your own, decline); the list's counting reads are narrowed by requester, colleague and rule so they range-scan that index. Bells ring only after a successful save, outside any lock | The staff app's request form and My requests (from How to earn), HRMS → Staff Points → To approve, "Suggested by" / "Requested by themselves" in both histories, the hourly clean-up (ADR 0045, 0049, 0055) |
| A points request's files (photos, videos, PDFs): the limits, who may open a file the request owns, what My requests sends, when each file ends | Pure `services/pointsRequestFiles.logic.ts`: the limits and `requestFileProblem`, `mayOpenRequestFile`, `requesterFiles`, `endedFilesCutoff` / `requestFileDue` / `leaverFileDue`; `pointsRequestFiles.service.ts` gathers the facts and streams through `privateUploads.service.ts`; the hourly `endRequestFiles` in `pointsRequestFilesJob.service.ts`, each end re-checked in its statement. The browser mirrors the limits in `pages/rewards/requestForm.ts` (ADR 0054, 0055) | `GET /api/points/requests/:id/files/:fileId`, the moment file route, the take-down, My requests, To approve, the hourly clean-up |
| My strengths: what a moment is, who recognised it (once a day per value; the person for their own nomination), the counts, levels, the top value, the moments list, who reads a moment's nominator words (the person as allowed, the nominator, whole-school HR and admins) | Pure `services/strengths.logic.ts` (`isMoment`, `strengthsOf`, `topValueOf`, `momentsOf`, `STRENGTH_LEVELS`, `mayReadMomentNote`) + `strengths.service.ts` (`knownForOf` for the Leaderboard, `momentFor`) — ADR 0052, 0055, 0080, 0089 | `GET /api/teachers/:teacherId/strengths` and `/moments` (gate `strengthsReader()`), the moment file route, Home's "Known for", the Leaderboard badge, the staff record's Strengths |
| Who is current staff / has left (an active record whose Last Working Day hasn't passed, Malaysian day; a removed record counts as left) and their Last Working Day as a Malaysian date | `services/staffAccess.service.ts` `isCurrentStaff` (on `hasLeft`), `lastWorkingDayOf`; `plannerStaff.logic.ts` re-exports `isCurrentStaff` | Planner staff, reports-to (`reportsTo.service.ts`), the dummy-points seed, points (grant / correct refusals, HR's staff list and person page, HR's redemptions list, the `REWARD_REDEEMED` bell). **Still on `hasLeft` alone** (a removed record isn't "left" there): sign-in and the session check, personal tasks, the Leaderboard's All time board, an event's person in charge — `KNOWN-DEBT.md` |
| The company's core values: `[{ id, name }]` with lasting ids (a rename keeps the id), what makes a list unsavable, its one save path (row lock, 409 `CORE_VALUES_CHANGED` if the list changed since it was loaded, 409 `CORE_VALUES_IN_USE` while earning rules use a removed value the admin hasn't agreed to take off them), and which values a rule is linked to. Lock order: the setting row, then the rules | `services/coreValues.logic.ts` (`linkedCoreValues`, `removalFromRules`, `valuesOrNone`: what a grant keeps, `{ id, name }` only) + `services/coreValues.service.ts` (`saveCoreValues`, `lockCoreValues`; `ensureCoreValueIds` at start-up) — ADR 0044. **Being built:** each value's `icon`, from the one set and look-up there (unknown → heart), mirrored by the frontend's `constants/coreValueIcons.ts` (ADR 0056) | `PUT /api/settings/company_core_values` (Settings → Company); the next row |
| Earning rules and rewards as they're sent. HR's Settings: on or off, with how often each is used and what still needs delivering, counted on read. Staff: live ones only, columns named one by one, never the uses; of a rule's limits only `receiveLimit` (ADR 0088, being built), never `requestLimit`, `selfRequestLimit` or `evidenceRequired`. Also saving a rule (409 `CORE_VALUES_GONE` when a chosen core value was removed) and setting missing RM values (`POST /api/points/manage/rewards/rm-values`; one set meanwhile is kept) | `services/pointsSettings.service.ts` (`managedRules`, `managedRewards`, `staffRules`, `staffRewards`, `createEarningRule`, `updateEarningRule`, `setMissingRmValues`) over pure `services/pointsSettings.logic.ts` (`usageOf`, `usageSince`) — ADR 0044, 0046, 0088 | `points.controller.ts`: `GET /api/points/manage/rules` and `/rewards`, every rule and reward create / edit reply, `GET /api/points/rules` and `/rewards` |
| Using a received reward: its last day and Expired (worked out, never stored), who may ask and answer. **Being built (ADR 0073):** a reward's three switches and how they combine, what switching HR's OK off frees, who may cancel, a receipt's checks, what is paid (min of spent and the copied RM value, fixed at approval), marking paid, and when receipts are deleted | Pure `services/rewardUse.logic.ts` (`isExpired`, `expiresOnFor`, `askToUseRefusal`, `answerUseRefusal`, `expiresAfterDecline`; from 0073 also `rewardSwitchProblem`, `cancelRefusal`, `freedBySwitchOff`, `receiptProblem`, `payableSen`, `markPaidProblem`, `receiptStateOf`) and `rewardReceipts.logic.ts` (the job's due rules). Receipt file limits and words: medical's (`medicalClaims.logic.ts`), never a second copy. From 0073 the writes are in `rewardUse.service.ts` / `rewardReceipts.service.ts` and the hourly `rewardReceiptsJob.service.ts`; browser mirrors in the frontend's `api/points.ts` (parity tests) | The staff reward page and Use sheet, HRMS → Rewards to deliver (Asked to use; from 0073 To pay), Settings → Rewards |
| The order of earning rules (most points) and rewards (lowest cost), then A to Z | frontend `utils/pointsOrder.ts` (`byMostPoints`, `byLowestCost`; `onFirst` for Settings) | How to earn, the Rewards catalogue, Settings → Earning rules and Rewards, Set RM values |
| Redeeming a reward: the question, the request and what is refreshed after it | frontend `pages/rewards/useRedeem.tsx` (`useRedeem`) | The catalogue's cards (`RewardsAllPage`) and the reward's own page (`TeacherRewardDetailsPage`) |
| A row's ⋯ menu (icon + label items, separators, a red destructive last item, disabled items with their reason; an action sheet on phones) | frontend `components/common/RowMenu.tsx` (older pages still draw their own) | HRMS → Staff Points, a person's points page, Rewards to Deliver, Settings → Earning rules and Rewards |
| An RM figure in the browser ("RM 1,116.56", always two decimals) | frontend `utils/money.ts` `formatMoney` (older copies: `KNOWN-DEBT.md`) | P&L import, Operating costs' import notices, Settings → AI's P&L reading compare, Settings → Rewards, `rmValueProblem` |
| Who is in someone's team | `teamOf()`; loaded once per request by `lineBelow()` (`services/performanceScope.service.ts`), the one "everyone below me" loader | HRMS scope (`staffScopeFor`), `selfOrLineAbove` / `selfOrLineManager`, who may change points (`pointsActorOf`), appraisal stages, staff timetable |
| What a caller sees and may change on a staff record (full / planning row / name and colour; HR-only, pay and planner fields; the teaching set-up `PLANNER_EDIT_FIELDS` — lunch, allowed subjects and classes — planners and admins only, on every row) | `controllers/staffRecordAccess.ts` — `staffViewOf`, `asSeenBy` (`withoutTeachingSetUp`), the field lists (ADR 0034, 0051) | `GET` / `POST` / `PUT /api/planner/teachers…`; payroll rows (`teachersWithSalary` in `salary.controller.ts`) also leave the teaching set-up out |
| Medical claims: the period of a visit date, a person's limit, used / left, the approved amount (worked out once, when a claim is saved, under the person's `Teacher` row lock), status, the form limits; who may change a claim or a limit (never one's own, admins included; otherwise the `teamPay()` rule) | Pure `services/medicalClaims.logic.ts` (`periodOf`, `limitOf`, `usedIn`, `leftOf`, `approvedFor`, `statusOf`, `claimProblem`, `limitProblem`, `ownLimitProblem`, `ownClaimRefusal`); writes in `medicalClaims.service.ts` and `medicalClaimLimits.service.ts` (`saveSchoolLimit`, `writeOwnLimit`), each with its history line. Browser mirror of the limits: `MEDICAL_CLAIM_LIMITS` in the frontend's `api/medicalClaims.ts` (parity test `medicalClaims.parity.test.ts`). The own limit has no route of its own (ADR 0061). It is read at `GET /api/medical-claims/staff/:teacherId/limit` and saved by `writeOwnLimit` inside `updateTeacher`'s transaction, checked by `ownClaimRefusal` then `payChangeRefusal` (`teamAccess.middleware.ts`, the check form of `teamPay()`). **HR only (ADR 0063):** no claims page and no bells. Today the Benefits & Perks card reads only the school's limit (`GET /api/medical-claims/benefit`, `readSchoolLimit`). **Being built (ADR 0065):** the card reads the person's own limit, used and left from `GET /api/teachers/:teacherId/medical-benefit` (`ownTeacher()`), through `currentFigures` → `figuresOf` in `medicalClaimsRead.service.ts`, the same sums HR sees. The school-only read goes | `/api/medical-claims…` (HR), `PUT /api/planner/teachers/:id`, the Benefits & Perks card (`benefitsCatalog.ts`, `useMedicalBenefit.ts`) (ADR 0059, 0061, 0063, 0065) |
| Staff onboarding: a task's When (Any time / Before start / Day, Week or Month and a number), what makes one unsavable, what two Whens mean (`'firstDay'` = Day 1), each period's dates, the order of groups, the current period, the steps key | `services/checklist.logic.ts` (`whenProblem`, today on `WHEN_PERIODS` / `MAX_WHEN_DAY`; from ADR 0062 `parseWhen`, `whenKey`, `WHEN_UNITS`), `services/onboardingDates.logic.ts` (`spanOf`, `groupTasks`, `currentPeriodOf`, `summaryOf`), `services/onboardingSteps.logic.ts` (`stepsKeyOf` on the stored value, `sameStep` / `updateToSteps` on meaning). The browser puts them into words and mirrors the reasons in the frontend's `pages/staffOnboarding/periods.ts` and `pages/checklistItems.ts` (`validWhen`). **Being built:** the unit and number (ADR 0062) | Settings → Staff onboarding (`ChecklistEditor`), HR's Staff Onboarding list and person page, My onboarding, the Home card (ADR 0043, 0062) |
| A teacher's allowed subjects after their branches change: the same names at the new branches; none taught there → the list is kept, never widened to "any" (BR-PLAN-95) | `services/planner/teacherPlanning.logic.ts` `rematchSubjects` — the Planner's browser copy is `allowedToSave` in the frontend's `pages/planner/teacherPlanning.ts` (parity test `teacherPlanning.parity.test.ts`; when nothing matches, the Planner keeps what was ticked) | `updateTeacher` when `branchIds` changes; Planner → Details → Teachers (ADR 0051) |
| A school-kept list's order (next place, "the list changed" on reorder) | `services/listOrder.logic.ts` (`nextSortOrder`, `reorderIssue`); browser parts in the frontend's `pages/settings/orderedList/` (`useListReorder`, `ReorderControls`, `openRow`) | Settings → Task categories, Notice categories |
| A function that includes another (Plan school events → Track) | `FUNCTION_INCLUDES` / `withIncluded` (`constants/accessRoles.ts`), applied once in `rolesHeldBy` (`services/accessRoles.service.ts`) — ADR 0026 | `resolveGrants` / `requireView`, settings key access, notifications, `GET /me/permissions` |
| Who sees which how-to guide (categories opened by position or "All positions"; uncategorised open to all; guide managers see everything; a trainee or trainer may read that one guide) and which categories a suggester may file under | Pure `services/guideAccess.logic.ts` (`categoryOpen`, `visibleCategories`, `closedCategoryIds`, `withClosedKept`) + `services/guideAccess.service.ts` (`isGuideManager`, `guideAccessOf`, `inTrainingOn`, `visibleGuideIds`, `readableGuide`, `mayReadGuide`). A hidden guide answers like a missing one (404) — ADR 0076 | Every `sop-*` read and the suggestion writes (`sop-templates`, `sop-steps`, `sop-categories`, `sop-favorites`, `sop-revisions`, `guidePoster` controllers; an author sends their own draft or sent-back suggestion through `sendOwnForReview`: `POST /api/sop-revisions/:id/submit` and `…/resubmit`); HR's training and scoring-form guide pickers read the same filtered lists |
| Is this a real position (stored position ids never point at a deleted one) | `services/positions.service.ts` `unknownPositionIds` | Appraisal forms and scoring forms, How-to guide categories (`sop-categories.controller.ts`) |
| Which school events a caller may see (planners all; trackers never a Planning one) | `eventsAccessOf` (`services/schoolEvents.service.ts`) + pure `visibleTo` (`services/schoolEvents.logic.ts`) — ADR 0026 | Managers' list, event view, history, notes, stage move, stage list counts |
| Malaysia time (today's date, the month's start and number; a plain date's Monday — weeks run Monday to Sunday — and the day before it) | `services/staffAccess.service.ts` — `MALAYSIA_OFFSET_MS`, `malaysiaDate`, `malaysiaMonthStart`, `malaysiaMonthIndex`, `mondayOf(day)`, `dayBefore(day)` (ADR 0082; older copies: `KNOWN-DEBT.md`) | Notices' Show until, school news (joining / joined, month totals), leavers (`hasLeft`), school events, the Leaderboard climber window (`pointsStandings.logic.ts`), the shopping list's week (`purchaseWeek.service.ts` `weekStartOf` = `mondayOf(malaysiaDate(at))`), promotion set-aside (`promotionSetAside.logic.ts`) |
| Is this a real calendar day (`YYYY-MM-DD` that exists) | Backend `utils/dateKey.ts` `isRealDay`; frontend `utils/malaysiaDate.ts` `isRealDay` | Notices' Show until and Effective from, school events' dates, medical claims (visit, paid), reward receipts (receipt date, paid), a redemption's day |
| A status change in the database (one write wins; no "read, check, then write" race) | An `UPDATE … WHERE id = ? AND status = <the status read>`; no row changed → 409, and nothing else is written or notified. Locks: the parent row `FOR UPDATE` first, then the claim (a guide, then its suggestion). How many rows changed: local `affected` helpers (`KNOWN-DEBT.md`) | Guide suggestions: `sendOwnForReview` (submit, resubmit) and `approveRevision`, which claims the suggestion inside the transaction after locking the guide (`sop-revisions.controller.ts`) |
| A stored link people open (https only — zod's `.url()` alone also takes `javascript:`) | Saving: `validators/webLink.ts` (`isWebLink`, `webLink(max, message?)`). Drawing: frontend `utils/externalLink.ts` (`isSafeExternalUrl`, `openExternalUrl`). Older copies: `KNOWN-DEBT.md` | A guide's video link (`sop-templates`, `sop-revisions` controllers; Guide reader, guide steps page), the shopping list's shop link (`purchase-requests.controller.ts`; `ShoppingListRow`), a branch's map link (`branchMapsProblem` in `branches.logic.ts` on the branches save; Company settings), links in a notice, an applicant's resume link (opened with `openExternalUrl`) |
| A "number of days" setting (whole days in a range, refused with the reason, never clamped; a missing or bad stored value = the default) | `services/days.logic.ts` `wholeDaysProblem`, `storedDays` | "Keep in Latest for" (`staffNotices.logic.ts`), New enrolments' "Pin for" (`schoolNews.logic.ts`), both on Settings → Staff notices |
| Who is in a staff audience (Everyone / branches / departments, worked out live) | `inAudience` (`services/staffNotices.logic.ts`) over `currentStaff` / `staffMemberFor` (`services/staffAudience.service.ts`) — ADR 0018 | Staff notices, school news, school events (ADR 0022) |
| An event row's look (date tile, countdown and its detail) | frontend `pages/schoolEvents/EventDateTile.tsx` + `countdownLabel` / `countdownDetail` / `monthAbbr` / `dayOfMonth` (`pages/schoolEvents/eventDisplay.ts`) | The Notices board (events and booked visits), Past notices |
| One choice from a few in a form (raised white, bold) | frontend `components/common/Segmented.tsx` (moved from the Planner; `pages/planner/Segmented.tsx` re-exports it). Switching views is `SegmentedControl` | Planner pop-ups, Settings → Talent matrix |
| Show more rows on scroll; the box that scrolls | frontend `components/common/LoadMoreSentinel.tsx`; `utils/scrollParent.ts` | How-to guides, Notices board, Past notices; `hooks/useScrolledPast.ts`, the board's kept place |
| Back / Forward returns to where a page was left; a new page starts at the top | frontend `hooks/useScrollMemory.ts`, run once in `App.tsx` `ProtectedLayout` on the content's scroll box: each history entry's scroll, in memory only (this tab); on Back / Forward it retries up to 1.5 s while content loads and stops if the person scrolls; a change of only the query or hash leaves the scroll alone; a replaced entry (`navigate(…, { replace: true })`, which gets a new key) keeps the scroll it had under that new key | Every signed-in page, admin and staff app. So `useShownRows`' `openKeepingPlace` (Notices board, Past notices), which replaces its entry before opening a row, gets its place back on Back without relying on effect order. Its own `scrollTop` in history state (and `?shown=` for the row count) still applies on top |
| The staff app's empty / error / loading cards and pills | frontend `components/common/StaffStateCard.tsx` (`StaffStateCard`, `StaffStatePill`); the Notices `StateCard` hands the staff look to it | Timetable, Rewards, Notices, Guides |
| Showing a failed load: the card only when nothing has loaded, "Trying again…" kept during Retry; a failed refresh keeps the rows and shows `RefreshFailedLine` (`pages/staffNotices/NoticeParts.tsx`) under them. It reads `errorUpdatedAt`, because a query with no data loses its error when it refetches | frontend `hooks/useFailedLoad.ts` (`useFailedLoad`) | The Rewards pages, Guides (library, guide page), the notice form |
| The staff app's look: tokens (colours, radii, headings, card, primary pill), the glass recipe, a category's colours (`fg` = half the colour, half plum) | frontend `components/common/staffTheme.ts` (`STAFF`, `STAFF_RADIUS`, `STAFF_H1`–`H3`, `STAFF_CARD`, `STAFF_PRIMARY_PILL`); `components/common/glassCircle.ts` (`GLASS_SHEEN`, `GLASS_RIM_TOP` / `_BOTTOM`, `GLASS_BORDER`, `GLASS_CIRCLE`); `components/common/categoryTone.ts` (`categoryTone`, `categoryToneStyle`) | Glass: the tab bar, top bar and round buttons. Category colours: Guides, Notices, school news on Home, the Timetable's `ClassChip` |
| A block's look on the staff Timetable: off hours, the class chip; a school task is the flat `taskFill` with a left bar in its category colour and its icon in `categoryTone` `fg`; lessons and the Planner keep the stripes (ADR 0083) | frontend `pages/timetable/DayCard.tsx` (`OFF_HOURS`, `ClassChip`, `DAY_C.taskFill`); stripes: `utils/blockFill.ts` (`blockFill`) | `TeacherTimetablePage`, `DayCalendar`, `DayList`; the Planner |

## 5. Frontend

- **One SPA, two audiences** under one router (`src/App.tsx`): the admin desktop (Navbar, `RequireModule` /
  `RequireView` guards matching the backend's rules) and the staff mobile app (`/teachers/:id/…`, bottom
  nav + top bar, shown on phone width). The same URL prefix serves both — authorisation keeps them apart
  (`KNOWN-DEBT.md`).
- **Data**: React Query; keys are shared across pages so one change refreshes every screen (table in §8).
  API calls go through `src/api/client.ts` (`apiFetch`, cookies + CSRF header). A 400 / 404 / 409 on a list screen's write
  means what it showed was out of date (`isStaleRefusal`): refresh the list, don't offer a plain retry.
- **Structure**: `src/api/` (one module per area) · `src/pages/<area>/` (page + its own components + pure
  `.ts` helpers) · `src/components/common/` (stable shared primitives only) · `src/tests/unit/` (pure logic).
- **Design**: `.claude/skills/design-guidelines` — Stripe look, Apple behaviour; Font Awesome only.

## 6. Main areas

| Area | Backend | Frontend |
|---|---|---|
| Marketing — leads, campaigns, WhatsApp, enquiry form | `leads`, `marketing-campaigns`, `message-templates` | `pages/leads`, `pages/marketing` |
| Students — records, enrolment, onboarding, attendance (RFID) | `students`, `attendance` | `StudentsPage`, `OnboardingPage` |
| HRMS — staff records, recruitment, appraisals, training, points, payroll, medical claims | `teachers`, `candidates`, `appraisal-*`, `sop-observations`, `points`, `salary`, `medical-claims` | `pages/appraisals`, `pages/hr` (points, rewards to deliver), `pages/medicalClaims`, `TeachersPage`, `CandidatesPage` |
| Finance / Analysis — operating cost, P&L import, revenue, profit sharing | `finance`, `operating-cost`, `profit-sharing` | `pages/analysis` |
| Operation — how-to guides, incidents, facilities, shopping list, Operations Planner, school events (every staff member reads guides, ADR 0068, filtered by category and position, ADR 0076) | `sop-*`, `incidents`, `facility-issues`, `purchase-requests`, `planner`, `school-events` | `pages/operations`, `pages/planner`, `pages/facilities`, `pages/schoolEvents` |
| Staff app — home, career, pay, rewards, timetable | (the above, scoped to self / team) | `Teacher*Page`, `pages/timetable` |

## 7. Testing

- **Backend**: Vitest. `src/tests/unit/` for pure logic; `src/tests/integration/` against a real MySQL test
  database (`kindercore_test`, rebuilt from `schema.sql` each run), including live-HTTP tests that sign in
  as real personas (ADR 0005). One run at a time per database (each GitHub shard has its own).
- **Frontend**: Vitest unit tests for pure modules (`npm run test:unit`).
- **Test Catalog** (Admin → Test Catalog, `src/pages/testCatalog.ts`) explains every test in plain English.
- **Gates** (enforced by `.claude/scripts/guard-git.cjs`, a hook on every Bash / PowerShell call): related checks before a
  commit, the security check before every push, and the full suite before production. The full suite runs on GitHub
  (§1), with the resumable local run as the backup (ADR 0097).
- Details, commands and the commit / push guard: [`TESTING.md`](TESTING.md). Security rules: [`SECURITY.md`](SECURITY.md).
  Known debt and gaps: [`KNOWN-DEBT.md`](KNOWN-DEBT.md).

## 8. Shared React Query keys

Shared across pages so a change on one screen refreshes the same data everywhere:

| Key | Data |
|---|---|
| `['points-teacher', teacherId]` | Balance; on HR's page of one person also their name, position, branches, Last Working Day, `hasLeft` and `viewer` |
| `['points-tx', teacherId]` | A person's Point history (the ledger) — fetched only when Rewards → Point history is opened; HR's page of one person |
| `['points-changes', teacherId]` | A person's correction log (whole-school HR and admins): HR's page of one person and its Changes pop-up |
| `['points-redemptions', teacherId]` | A teacher's redemptions |
| `['points-hr', 'staff', 'current' \| 'left']` | HR's staff points list (`staffPointsKey(left)`, `api/points.ts`): HRMS → Staff Points and the Grant pop-up's people picker |
| `['points-hr', 'redemptions', view]` | Rewards to Deliver, `view` = `open` / `use` / `delivered` / `cancelled` (`redemptionsKey(view)`). **Being built (ADR 0073):** `'pay', paid` (To pay, Unpaid / Paid), and `['points-hr', 'payments', redemptionId]` (a payment record) |
| `['points-hr', 'redemption-summary']` | What's left to deliver (`REDEMPTION_SUMMARY_KEY`): Rewards to Deliver |
| `['points-rules']`, `['points-rewards']` | Earning rules / catalog. Saving the core values invalidates `['points-rules']`, as rules show their names (ADR 0044). Settings' lists are the same keys plus `'all'`, so refreshing the short key refreshes both |
| `['points-standings', teacherId, period]` | Leaderboard; My Profile's photo notice (`current`). A photo upload or removal invalidates it |
| `['points-strengths', teacherId]`, `[…, 'moments']`, `[…, 'moments', momentId]` | My strengths, Home's "Known for" and the staff record's Strengths (`strengthsKey`); the moments list (`momentsKey`); one moment's sheet with the note and files (`momentKey`, ADR 0080), **under the moments key on purpose**, so refreshing the list (new points, a take-down) refreshes an open sheet too (`api/strengths.ts`). `invalidatePoints` and the `MY_POINTS` bell refresh the whole prefix. A moment's file bytes are `['strength-moment-file', teacherId, momentId]` (`momentFileKey`) |
| `['staff-photo', teacherId, photoId]` | A colleague's photo on the Leaderboard and, being built, Nominate (`StaffAvatar`; ADR 0038, 0074), `staleTime: Infinity`: a new upload is a new `photoId`. The link stays out of the key, so a new link never downloads it again |
| `['teacher-appraisals', teacherId]` | Appraisal history + average |
| `['teacher-career', teacherId]` | Career readiness |
| `['settings']` | System settings (thresholds, finance %, branches incl. opening hours…) |
| `['planner-teachers']` | Staff list (`GET /api/planner/teachers`) — Planner, Edit Teacher, org chart, positions, access… |
| `['medical-claims-hr', …]` | Everything HR reads about medical claims (`api/medicalClaims.ts`): `'list', filters`, `'staff'`, `'person', teacherId`, `'room', …`, `'history', …`, and `'limit', teacherId` (the staff record Edit page's own limit, `medicalLimitKey` in `pages/settings/MedicalLimitField.tsx`; ADR 0061). Any claim or limit write calls `invalidateMedical(qc)`, which refreshes the whole prefix. The school's limit is `['medical-claims-setting']`. `['medical-benefit']` (`medicalBenefitKey`) is what the Benefits & Perks card reads; saving the school's limit invalidates it too. Today it is the school's limit (ADR 0063). **Being built (ADR 0065):** it becomes `['medical-benefit', teacherId]`, the person's used and left, on the `ON_RETURN` tier, also invalidated by claim and own-limit saves |
| `['profit-share-publications', year]`, `['annual-bonus-publications', year]` | Finance's months and history for one kind (`publicationsKey` in `api/profitSharePublish.ts`, `bonusPublicationsKey` in `api/annualBonusPublish.ts`; ADR 0090). A publish or take-back writes the reply into its own key and refreshes `['teacher-pay-pools']` and `['staff-notices']` (`PublishMonthsPanel`) |
| `['teacher-pay-pools', teacherId, 'latest' \| 'YYYY' \| 'YYYY-Qn']` | A staff member's team pool and annual bonus (`GET /api/teachers/:teacherId/pay-pools`; `hooks/useTeacherPayPools.ts` `periodKey`): `'latest'` is the default read (no query; this Malaysian quarter and year, ADR 0092), shared by Home, Pay Breakdown and the two pool pages; `'YYYY'` is a year opened on the Annual Bonus page (`?year=`); `'YYYY-Qn'` is a quarter picked or opened on the pool page (`?quarter=`). Invalidated by the `['teacher-pay-pools']` prefix (the `PROFIT_SHARE_PUBLISHED` and `ANNUAL_BONUS_PUBLISHED` bells, `api/refresh.ts`; either publish panel). ADR 0064, 0092 |
| `['training-courses']`, `['training-records', teacherId, semester \| 'current']`, `['pay-incentives', …]` | External training (`api/externalTraining.ts`; ADR 0095): the course list (`trainingCoursesKey`: Settings → Training & qualification), a person's Done records (`trainingRecordKey`: the staff record's Training section) and the pay incentives that read them (`api/payIncentives.ts`: `'settings'`, `'person', teacherId, semester`; the staff app's pay page via `usePersonIncentives`, the staff record's pay incentives). A list save calls `invalidateTrainingCourses` (these three prefixes and `['external-training']`); a tick save or a proof decided calls `invalidateTrainingRecord` (below). Unsaved ticks are not a query: they live in the shared in-memory draft store `utils/formDrafts.ts` (ADR 0091), as form `'training-record'`: one draft per person on the record, for one semester at a time, through `useKeptDraft`, with base `{ semester, doneCourseIds }`. Changing the semester with unsaved ticks asks Save, Discard or Cancel. **The staff's own pages** (ADR 0095 §8; built on `dev`, not released) read `['external-training', teacherId, semester \| 'current']` (`externalTrainingKey`: the My training card reads `'current'`, the list page the picked one) and `['external-training', teacherId, 'course', courseId, semester \| 'current']` (`externalCourseKey`: the course page and Send proof), `ON_RETURN` tier. Not `['my-training', teacherId]`, which is the SOP observations. Send and withdraw call `invalidateOwnProofs` (`['external-training', teacherId]` and `['training-records', teacherId]`). A tick, approve or reject calls `invalidateTrainingRecord` (`['training-records', teacherId]`, `['external-training', teacherId]` and `['pay-incentives']`). Bells (`NOTIFICATION_REFRESHES`): `MY_TRAINING_PROOF` refreshes `['external-training']` and `['pay-incentives']`, and `TRAINING_PROOF_SENT` refreshes `['training-records']` |
| `['planner-subjects']`, `['planner-classrooms']`, `['planner-tasks']` | Planner subjects / classes / tasks (every branch) — Planner, Settings → Timetable, Task categories |
| `['planner-staff']` | Who is planned (`GET /api/planner/staff`; FB-106, ADR 0039): planned ids, future last days of planned staff, reasons for blocks on the working copy. Planner editor only (`pages/planner/usePlannerData.ts`). `ON_RETURN` tier (refetch on mount and on coming back to the tab), so a leaver drops out after midnight. Invalidated explicitly by opening a saved timetable (Planner home), a load in the editor, a Staff to plan save (which waits for the refetch before closing) and a `NOT_PLANNED` publish refusal. **Not** invalidated with `['planner-teachers']`: a staff save, delete or new staff shows here on the next mount or return |
| `['planner-staff-to-plan']` | The Planner's Staff to plan pop-up (`GET /api/planner/staff-to-plan`; ADR 0041; `pages/planner/StaffToPlanModal.tsx`, `ON_RETURN` tier): every current staff member A–Z with position name, branch names, planned and upcoming last day. Its save puts the PUT's list in with `setQueryData`, then invalidates `['planner-staff']` |
| `['planner-task-categories']` | Task categories — Settings → Task categories, the task editor. A change to a category or task refreshes everything that shows a task with `invalidateTaskData` (`api/taskCategories.ts`) |
| `['staff-timetable', teacherId]`, `['class-timetable', classId]` | Published timetable + working hours + branch opening hours (staff app Timetable) — build them with `staffTimetableKey` / `classTimetableKey` (`api/staffTimetable.ts`). Your shadowing (whom you shadow, their lessons, who shadows you; ADR 0079) is `['staff-timetable', teacherId, 'shadowing']` (`staffShadowingKey`), under it on purpose, so a new timetable and the `SHADOW_ADDED` bell refresh it |
| `['staff-shadowing']` | Who shadows whom, for the setters only (`STAFF_SHADOWING_KEY`, `GET /api/staff-shadowing`): the Planner's Details and the staff record's Edit page. A shadowing save calls `invalidateShadowing` (`pages/timetable/ShadowingField.tsx`), which refreshes it and `['staff-timetable']` |
| `['sop-templates']`, `['sop-template', id]` | The guide library a reader may see, and one guide as they may read it (`sopTemplateKey`, `api/sop-templates.ts`; ADR 0076: open categories, `trainingOnly`; a 404 = missing or hidden, never retried). Any guide, suggestion-approval or category change invalidates both. The guide's steps page (`SopTemplateStepsPage`) reads the guide and `['sop-steps', id]` under its own keys ending `'or-not-found'`, where a 404 is data (`orNotFound` → null), so a page on the plain keys never gets a cached null |
| `['staff-notices', …]` | Staff noticeboard: board, unread badge (`['staff-notices', 'unread']`, `noticeUnreadKey`, from `GET /staff-notices/summary`: unread, waiting, and drafts for posters), past, drafts, manage list, each notice, read list, history (`api/staffNotices.ts`), and the kinds switched on `['staff-notices', 'categories']` (`api/staffNoticeCategories.ts`, from `GET /staff-notice-categories`; ADR 0075). One prefix: any notice write, and a save on Settings → Staff notices, calls `invalidateStaffNotices`, which refreshes them all |
| `['school-events', …]` | School events (`api/schoolEvents.ts`): `'manage', view` (managers' list, upcoming / past), `'detail', id` (manager view), `'staff', id` (staff view), `'history', id`, `'check', query` (the form's count and clashes), `'in-charge'` (the person-in-charge picker), `'stages'` (the stage list). Any event write calls `invalidateSchoolEvents`, which refreshes `['school-events']` **and** `['staff-notices']` (events are on the board, the unread badge and Past notices) |
| `['talent-matrix', …]` | Talent matrix (`api/appraisalAnalysis.ts`): `'grid', forms, period` — forms = the ids joined, `'first'` when not chosen, `'none'` when none ticked (HRMS → Appraisal analysis, `talentMatrixKey(forms, period)`) and `'setting'` (Settings → Talent matrix, `MATRIX_SETTING_KEY`). Both settings pages (the main page and each form's tags page) share `'setting'`; a save puts the returned view into it and invalidates `TALENT_MATRIX_GRID_KEY` (`['talent-matrix', 'grid']`), so the grid follows; the setting is never in `['settings']` |

**Anything that changes someone's points** (grant, deduct, correct, remove, HR's reward move or cancel) calls
`invalidatePoints(qc, teacherIds)` (`api/points.ts`), never its own list of keys: it refreshes `['points-hr', 'staff']` and,
for each person, `points-teacher`, `points-tx`, `points-changes`, `points-standings` and `points-strengths`. HR's reward move or cancel also
invalidates `['points-hr', 'redemptions']` and the summary; the `REWARD_REDEEMED` bell refreshes those two. A cancelled
reward touches `points-redemptions`, `points-teacher` and `points-tx` on the owner's side (its cost comes back — the
`MY_REWARD_DELIVERED` bell refreshes all three); the dummy-points seed (Settings → Test tools) touches everyone, so it invalidates every key starting
`points-`. A change to a teacher, subject, class or task invalidates its `planner-*` key — wherever it was edited (Edit
Teacher, Settings → Timetable, the Planner's Details menu).

**How fresh a screen keeps itself** (built 2026-12-15). The defaults (`main.tsx`) are: fresh for 30 s, no refetch on
return, no timer. A screen that shows what other people or devices change opts in only through the shared tiers in the
frontend's `src/api/refresh.ts`, never with numbers of its own (`ON_RETURN` replaced `MY_REQUESTS_FRESHNESS`). Leads,
Candidates and Manage users still keep their own older timers:

| Tier | Refetches | For |
|---|---|---|
| `LIVE` | every 30 s, and on return to the app | what changes while you watch it: a student's RFID scans |
| `FRESH` | every 60 s, and on return | badges and queues someone acts on: the bell, the Notices badge, incidents, facilities, the shopping list |
| `CALM` | every 5 min, and on return | Home's cards, school events lists, appraisal tasks, HR queues |
| `ON_RETURN` | when opened and on return, no timer | your own requests and reports, a notice or event page, points |

- Timers stop while the tab is hidden (`refetchIntervalInBackground` stays false). "On return" is React Query's focus refetch,
  which v5 runs on `visibilitychange`, so it also fires when a phone comes back to the app.
- **A new bell refreshes its area.** When the bell's poll brings notifications it didn't have before (`arrivedKinds`),
  `NotificationBell.tsx` invalidates the keys mapped to each kind in `NOTIFICATION_REFRESHES` (`src/api/refresh.ts`), with
  `cancelRefetch: false` so a fetch already running isn't restarted. Example: `SCHOOL_NEWS` → `['school-news']` and the
  Notices badge. A new notification kind gets its entry there, after checking every screen that reads the key.
- **Never refreshed by the bell:** an editor that copies its data into the form (so `COSTS_RECORDED` has no entry: Operating
  costs) and the Notices board itself. A refetch would clear the school-news dots meant to last the visit, so new items show
  as a "New notices" pill instead.
- **Never a timer** on a screen being edited (the Planner's working week, an appraisal run, settings editors), on big lists
  (Students, about 1,000 rows: they refresh by bell and on return) or on reference data.
- No new live channel for this. `/api/events` (SSE) stays for new leads only ("Keep it sellable").

## 9. Keeping the generated pages and the schema current

- **Backend Architecture page** (`/admin/architecture`) is generated from the source into
  `src/architecture/architecture.generated.ts`. **After changing any route, controller, service or `db/schema.ts`, run
  `npm run arch:gen`** and commit the file (`architecture.test.ts` fails if it's stale). The reader (`src/architecture/analyze.ts`)
  expects this codebase's shape: `router.use('/x', xRouter)` in `routes/index.ts`, `xRouter.get(path, mw…, asyncHandler(fn))`,
  named imports from `../services/…` and `../db/schema.js` — keep to it, or extend the reader + its tests.
- **Database Design page** (`/admin/database-design`) reads the schema live (`GET /api/admin/db-schema` → `information_schema`).
  **A new table gets a one-line description** in the frontend's `src/pages/dbTableNotes.ts`. Links are mostly inferred from
  `…Id` column names — name link columns after their target (`teacherId`, `reportedByUserId`); only add to `KNOWN_LINKS` in
  `db-schema.controller.ts` when that's impossible.
- **After a migration** (in `server.ts`, decision 0009): wait until it has applied, re-dump the test `schema.sql` (see
  `TESTING.md`), add the `dbTableNotes.ts` line, run `arch:gen`, restart the backend container.
- **A migration must work from ANY older released schema**, not just from your up-to-date one. Production can be several
  releases behind, and every step runs on it in order.
  - **Never put a column `AFTER` one that a later step adds.** On an older database MySQL refuses the step ("Unknown column"),
    and the server doesn't start. As a safety net, `server.ts` retries such a step without its position
    (`db/migrationSql.logic.ts` `withoutPosition`). Don't rely on it: put a new `ADD COLUMN` after the step that adds its
    anchor, or leave out `AFTER`.
  - A step that depends on a table's shape checks the shape first (`information_schema`), as `savedTimetableRepair` does.
- **Release step:** before any push to production that changes migrations, the tester runs
  `node .claude/scripts/check-migrations.cjs`. It rebuilds production's schema in a scratch database (`kc_migcheck`) from the
  `production` branch's own migrations, then runs the new code's migrations on top, and the server must start. It proves the
  path from released code; it **can't see drift made outside the code** (incident 2 below).
- **A step that drops a table needs the DROP privilege** on the deployed DB user — `check-migrations.cjs` runs as root, so it
  can't prove that. The first such step is the `TeacherRewardGoal` drop (reward goal removed, BR-PTS-76): without the
  privilege it only warns (`[migrate] TeacherRewardGoal drop skipped: …`), the server still starts and the table stays.
  **After deploying it to test (and again to production), look for `[migrate] Dropped TeacherRewardGoal` in the backend log**;
  if it's the "skipped" warning instead, grant DROP to the app's DB user and restart.
- **Built (FB-106 task 0, `e90d764`): a step that drops a foreign key.** Old installs built from `database/setup_full.sql` /
  `setup_planner.sql` (they no longer add it) have `ScheduleBlock_teacherId_fkey` (`ScheduleBlock.teacherId` → `Teacher`). A placeholder teacher
  isn't a `Teacher`, so every block on one fails to save: that is the production Auto-plan 500. Start-up drops any foreign key
  on `ScheduleBlock.teacherId`, found by column from `SHOW CREATE TABLE` (`teacherForeignKeysIn`, `db/migrationSql.logic.ts`;
  production's `information_schema` lists no constraints, `SECURITY.md`), right after the `TeacherRewardGoal` drop. Dev and the test `schema.sql`
  never had it, so the dump doesn't change, and `check-migrations.cjs` can't show it either: the key came from outside
  `server.ts` (like incident 2 below). Dropping a key needs ALTER on `ScheduleBlock`, which the deployed user has if earlier
  `ADD COLUMN` steps ran. **After deploying to test, and again to production, read the backend log:**
  - `[migrate] Dropped ScheduleBlock foreign key ScheduleBlock_teacherId_fkey …` means the key was there and is now gone;
  - no line means there was no key (production: its key was already dropped on 2026-12-17, so expect no line there);
  - `[migrate] ScheduleBlock teacher foreign key drop skipped: …` means it's still there and placeholder blocks still fail. Fix the privilege and restart.

  Then check that Auto-plan works on production.
- **Built (ADR 0041): Staff to plan moves from positions to people, once.** It adds `Teacher.excludeFromPlanner`. Then, if
  a `planner_staff_to_plan` row exists, it switches off everyone the old position ticks left out and deletes the row, in
  one transaction under `FOR UPDATE`. `check-migrations.cjs` proves the column, but it can't see the data. **After
  deploying to test, and again to production, read the backend log:**
  - `[migrate] Staff to plan moved from positions to people: N staff not planned` means it was moved;
  - no line means nothing was saved there, so everyone stays planned;
  - `[migrate] Staff to plan couldn’t be moved to people …` means it wasn't moved, and anyone in an unticked position is
    planned again until a start succeeds. Fix the cause and restart.
- **Built (ADR 0042): the Leaderboard moves from career steps to a tick per person, once.** It adds `Teacher.onLeaderboard`
  as `NULL`, ticks the `NULL` rows by the old rule (`onLeaderboardByCareerStep`, `db/migrationSql.logic.ts`) in one
  transaction under `FOR UPDATE`, then makes the column `NOT NULL DEFAULT 1`; `IS_NULLABLE` = `NO` marks it done.
  `check-migrations.cjs` proves the column, but it can't see the data. **After deploying to test, and again to
  production, read the backend log:**
  - `[migrate] Leaderboard moved to a per-person setting: N on, M off` means it was moved (dev, 2026-12-18: 30 on, 11 off);
  - no line means it was already done;
  - `[migrate] The Leaderboard couldn’t be moved to a per-person setting …` means it wasn't: nobody is on the board, and
    staff added meanwhile get NULL and are later ticked by the old rule. Fix the cause and restart.

  Ship the frontend with it: the old screens read `viewer.canCorrect`, which the server no longer sends.
- **Built (ADR 0087): `User.profileIcon` is dropped** by a guarded `DROP COLUMN` (ignores only 1091). It needs ALTER on
  `User`. **After deploying to test, and again to production, read the backend log:** `[migrate] Dropped
  User.profileIcon` once; no line on later starts; `[migrate] User.profileIcon drop skipped: …` means it's still there
  (harmless: nothing reads it). Fix the privilege and restart.
- **Built (ADR 0090): the annual bonus is split off profit sharing, once** (`services/annualBonusCarryOver.service.ts`
  `carryOverAnnualBonus`, before the view catalog seeding). While `AuthView` has no `ANALYSIS_BONUS_PUBLISH` row, it does
  three things in one transaction: it copies every `ProfitSharePublication` row into `AnnualBonusPublication`
  (`copiedFromId`), gives the function to every custom role holding `ANALYSIS_PROFIT_PUBLISH`, and adds the catalog row,
  which marks it done. A failure rolls back and only warns, and the next start tries again. The built-in Finance
  Manager holds the function in code meanwhile. `check-migrations.cjs` proves the table, but it can't see the data.
  **After deploying to test, and again to production, read the backend log:**
  - `[migrate] Annual bonus published on its own: copied N publish row(s), gave ANALYSIS_BONUS_PUBLISH to M role(s)`
    means it ran (dev, 2026-12-31: 1 row, 0 roles);
  - no line means it ran on an earlier start;
  - `[migrate] Annual bonus carry-over skipped: …` means it didn't run: staff see no annual bonus until a start succeeds.
    Fix the cause and restart.

  Then compare each 2026 month on Analysis → Annual Bonus with what profit sharing had published.
  **After any rollback and re-release:** the step never runs again, so joint publishes or take-backs made while the old
  code ran are never copied. Finance compares each month's latest joint `ProfitSharePublication` row with Analysis →
  Annual Bonus, and publishes or takes back to match. Finance also reloads Analysis → Profit Sharing after every release
  of the split: an old tab's Take back undoes the team pool only, although its dialog names the annual bonus too
  (ADR 0090).
- **Past incidents (2026-11-30, production wouldn't start / timetables failed):**
  1. `User.displayName … AFTER photoImageId` ran before the step adding `photoImageId`. Fixed in hotfix `f9b4d46`: reorder plus the
     retry above.
  2. Production's `SavedTimetable` had been created outside the code, with `data` (LONGTEXT) instead of `blocks` (JSON), so every
     timetable query failed. Fixed by `savedTimetableRepair` (adds `blocks`, copies valid `data`, makes `data` optional). Lesson:
     never change a deployed database by hand (phpMyAdmin) — every change goes through `server.ts`.

## 10. Feature notes

### Operations Planner (`/tools/operations-planner`) — decision 0010
Home page (published / scheduled / working copy / drafts) + editor at `/edit?t=<id>`.
- **Every way a block gets into the week obeys every rule** — drag / drop, swap, edit duration, undo / redo (`POST /blocks/apply`),
  load, Auto-plan. Backend `services/planner/rules.logic.ts` (`blockProblems`; Auto-plan places only blocks with no problems);
  browser mirror `pages/planner/plannerRules.ts` / `taskRules.ts` / `dropCheck.ts` (cursor and drop use the same check).
  **A new rule goes in both + a test.** Refuse with the plain-words reason, never silently.
- Rules: teacher branch / subjects / classes / working days + hours (no hours = can't be planned) / no double-booking across
  branches / lunch; class days + hours; branch opening days + hours (set on the branch, Settings → Company → Branches; grey =
  closed); a lesson is its
  subject's length; lessons per week is the exact number; subject max per day per class; task days / time windows / at most N at
  once / times a day × days a week.
- Timetables: draft → scheduled → published → past; one published per branch; max 10 drafts per branch; auto-save never changes
  a published one (it makes a "(draft)" copy). Going live (now or on its date) notifies that branch's staff (`TIMETABLE_PUBLISHED`).
- **Details menu** (Teachers / Subjects / Classes, `pages/planner/PlanningDetailsModal.tsx` + pure `planningDetails.ts`) edits only
  the fields planning uses, through the same `PUT /api/planner/teachers|subjects|classrooms/:id` as Edit Teacher and Settings →
  Timetable — no planner-only endpoint. For a teacher that means lunch, subjects and classes, which are set only here: the
  staff record no longer has them (ADR 0051). Working days and hours are HR-only (decision 0012). The teacher route admits HR
  or a planner (`plannerOrHr()`); only a planner or admin changes `PLANNER_EDIT_FIELDS`, and someone who isn't HR for that
  person changes only those (`controllers/staffRecordAccess.ts`; ADR 0034, 0051). For blocks that a detail change breaks, see decision 0011 (not built yet — `KNOWN-DEBT.md`).
- Staff read the **published** snapshot at `/teachers/:id/timetable` (Mine / By class / My team) — only their own blocks are
  sent; placeholder teachers are never named. `services/planner/staffTimetable.service.ts` (+ pure `staffTimetable.logic.ts`)
  also sends each branch's opening hours (`openMinute` / `closeMinute`, from the `company_branches` setting) and `workHours`
  (the person's working days + hours; for a class, its days + hours). The staff app's day grid (`pages/timetable/timetableView.ts`)
  spans the opening hours and greys time outside `workHours` (`staffTimetableKey`) and re-renders each minute (`useNow`).
  Home's "Next up" card no longer exists (ADR 0083).
- **Planned, not built (FB-14):** subjects and classes stop belonging to one branch (`Subject.branchId` / `Classroom.branchId`
  today) and become school-wide lists assigned to branches, with per-branch teacher choices and a warned branch removal.
  Design: decisions 0013–0016 (Accepted 2026-11-30); requirement `requirements/school-lists.md`. Until it lands, the code is as above.
  **Agreed build order:** B (one task editor) → A (task categories, FB-16; released together with B) → P1 → P2 → P3 (the
  planner rules BR-PLAN-34 to 44) → F2 (tasks per branch) → F3 (per-branch teacher choices) → F4 → F5 → F6. F2 and F3 move
  their data at start-up with no view-only window; only the subject / class merge waits for the planner's preview (decision 0015).
- **Task categories (FB-16, built in v1.218.0) — decision 0017:** a school-wide list, Settings → Task categories
  (`PlannerTaskCategory`; `controllers/task-categories.controller.ts`, pure `services/planner/taskCategories.logic.ts`). A task's
  colour is its category's, worked out on the server (`taskCategories.service.ts`); the browser never maps one. The Planner's
  Details → Tasks… / New task… is the only task editor. The legacy `PlannerTask.category` / `color` columns go next release.
- **Who may plan (built 2026-12-14) — decision 0034; BR-PLAN-47 to 59.** The Operation function
  `OPERATION_TIMETABLE_PLAN` ("Plan the timetable"; built-in Supervisor, Operations Manager, Principal; admins), never the
  Tools module: `requireView` on every planner route, `plannerOrHr()` only on `PUT /teachers/:id` (the class and
  subject lists became the function's only with ADR 0051), and the same function in `selfOrLineManager` and for `planner_lunch_minutes`. A
  planner gets a planning row of colleagues (`asSeenBy` in `controllers/staffRecordAccess.ts`). `SavedTimetable` keeps who
  last published / scheduled / unpublished it (`lastAction*`, name snapshot; written only by `publishing.service.ts`), sent
  only on the list as `lastAction`. Not built: the one-time grant to school-built Tools roles (waits on the user's check).
- **Who is planned — decisions 0039 (FB-106 first slice, on test and production) and 0041 (per person, built
  2026-12-18); BR-PLAN-60 to 75.**
  - **What it does.** These people are out of the Planner and Auto-plan:
    - leavers, from the day after their Last Working Day;
    - removed records;
    - staff a planner has switched off.

    Every write path refuses them with the reason, through one rule behind `planContext()` (§4).
  - **Staff to plan** is a pop-up in the Planner (Details → Staff to plan…, or the Teachers tab). It makes one choice per
    person, for every branch, stored as `Teacher.excludeFromPlanner`.
    - New staff start planned.
    - Only `PUT /api/planner/staff-to-plan` writes the flag. It writes absolute values in one statement, and a leaver is
      skipped with a reason. The flag is in no staff-record schema.
    - Its list, `GET /api/planner/staff-to-plan`, is the one place planners see position names (names only).
    - The old Settings page is gone. `/settings/staff-to-plan` redirects to the editor with the pop-up open.
    - A one-time start-up step moved the old position setting (`planner_staff_to_plan`) onto people and deleted its row
      (ADR 0041). `GET /api/settings` still skips that key.
  - **What the editor reads.** `GET /api/planner/staff` gives planned ids, planned future leavers' last days and the
    reasons. It never gives positions.
  - **Opening and publishing.** Opening a saved timetable keeps a not-planned person's blocks, marked. Publish, schedule,
    whole-week replace and copy-week refuse them (409 `NOT_PLANNED` with who and how many).
  - **Later** (`KNOWN-DEBT.md`): the rest of BR-PLAN-63, BR-PLAN-69's count across every timetable, and BR-PLAN-70 and 72.
- **Personal tasks on the staff timetable (built 2026-12-14) — decision 0033;
  `requirements/personal-tasks.md`.** Own `PersonalTask` table and `/api/teachers/:teacherId/personal-tasks` routes
  (`services/personalTasks.service.ts`, pure `personalTasks.logic.ts`), outside `services/planner/`; the Planner never reads
  them. A task sits on a weekday and time, every week, like a block, with no dates, inside the person's working hours
  (checked on every write). Only the person writes (`ownTeacher()`); they and anyone above them in the line read
  (`selfOrLineAbove()`). Clashes are worked out in the browser only (`clashLabels`, `pages/timetable/timetableView.ts`). An
  hourly job deletes the tasks of people who have left (§2).

### Staff noticeboard (FB-19) — built v1.221.0–v1.224.0, released together (on test in v1.224.0); decisions 0018–0021
Requirement `requirements/staff-noticeboard.md`. A Notices tab in the staff app (`/teachers/:id/notices`, in Career's place)
and HRMS → Staff notices for posters (`/hr/staff-notices`). Tables `StaffNotice`, `StaffNoticeSeen` (notices **and** school
news), `StaffNoticeEvent` (history), `StaffNoticeDeletion`. The audience is a rule worked out live by `inAudience`
(`services/staffNotices.logic.ts`). Reading is in `staffNotices.service.ts`, writing in `staffNoticesWrite.service.ts`. Staff
reads are open to every signed-in user and filtered by the server. Posting is `requireView('HR_NOTICES_POST')`. Attachments are
private files (`staffNoticeAttachments.service.ts`; PDF allowed in `privateUploads.service.ts`).
- **Notice kinds and the board (§19–22, 24) — decisions 0075, 0086:** the kinds are a fixed list in code (`NOTICE_KINDS`,
  `services/noticeKinds.logic.ts`); HR's notices are all Announcement. Each system kind has an on / off switch on Settings →
  Staff notices (`boardSwitches()`, read once per request), with "Keep in Latest for" and New enrolments' "Pin for".
  `GET /staff-notice-categories` lists the kinds switched on. The server orders the board (`boardOrder`) and sets
  `pinned` (new enrolments, the next 2 events). With "Upcoming events" off it marks each event `latest` instead, so it's
  a Latest row and counts in the badge (`unreadCount`). There is no kind picker. A one-kind view is the `?category=`
  address only (See all N events, Home's School news card), named at the top with Show all notices (`ViewLine` in
  `TeacherNoticesPage.tsx`; `filterBoard`, `inLatest` in `pages/staffNotices/noticeDisplay.ts`).
- **Published-month rows (decisions 0075, 0090):** two kinds are worked out on read from the publish tables, never
  stored. They show the month only, are never unread, and the latest published month is in Latest for "Keep in Latest
  for" while the other published months are in Past notices:
  - `TEAM_POOL` ("Profit sharing published", `notice_board_profit_sharing`), from `poolRowsFor` / `boardPoolFor`
    (`profitSharePublish.service.ts`), within the pool page's last four quarters, opening the Profit Sharing Pool page
    on its quarter;
  - `ANNUAL_BONUS` ("Annual bonus published", `notice_board_annual_bonus`), from `bonusRowsFor` / `boardBonusFor`
    (`annualBonusPublish.service.ts`), within the current Malaysian calendar year, opening the Annual Bonus page.
- **Board length (§15, v1.228.0, frontend only):** one load, shown 15 Latest rows at a time (`visibleBoard` /
  `countToReach` / `countKeeping` in `pages/staffNotices/noticeDisplay.ts`). The count shown is in the address (`?shown=`)
  and the scroll place in history state (`pages/staffNotices/useShownRows.ts`, which Past notices uses too), so Back restores
  both; a fresh entry starts at 15. School news is marked seen only when its row is drawn.
- **School news (§16–17, BR-NB-77 to 87; built 2026-12-15):**
  - **How long it's pinned:** one setting, `school_news_show_days` (whole days 1–30, default 3; Settings → Staff notices,
    New enrolments' "Pin for"; written by `HR_NOTICES_POST` and admins through `PATCH /api/settings/:key`, checked by
    `newsShowDaysProblem`; ADR 0075). After the pin a post is a Latest row until "Keep in Latest for", then Past notices.
    It is read once per request (`newsShowDaysSetting`, `schoolNews.service.ts`) and passed down, so Home, the board and
    the unread count agree. Seen records are kept until the post is 60 days old (`NEWS_SEEN_KEEP_DAYS`, twice the longest
    period), so lengthening the period never shows a seen post as unread.
  - **The month's total:** each enrolment post ends with the month's running count (`monthTotalSentence`). The count and
    the insert are one locked transaction (§3 Deadlock retry, ADR 0021), counted in the Malaysian month
    (`malaysiaMonthStart`, §4); hidden posts don't count. Bells go after the commit.
- **Booked school visits (§18, FB-138; built on `dev` 2026-12-24) — decision 0060:** a fourth item type, `VISIT`, read live
  from Appt Confirmed leads by `boardVisitsFor` (`schoolVisits.service.ts`, pure `schoolVisits.logic.ts`): day + start minute
  only, never the lead; its own "School visits" group, outside Latest and the badge; no stored category.

### School events (FB-20) — built v1.225.0–v1.230.0; decisions 0022–0026
Requirement `requirements/school-events.md`. Two Operation functions (ADR 0026): **Plan** (`OPERATION_EVENTS_MANAGE`,
"Plan school events"; Principal) and **Track** (`OPERATION_EVENTS_TRACK`; Supervisor, Operations Manager). Plan includes Track
(§4). Pages: **Upcoming Events** `/operations/school-events` and the event page `/:eventId` (Track); **Event Planning**
`/operations/school-events/planning`, `/new`, `/:eventId/edit` (Plan). Set date, Confirm and a Planning event's Edit are
pop-ups (`pages/schoolEvents/EventPopups.tsx`); Confirm is one press — `POST /:id/confirm` with the fields saves and confirms
in one transaction (ADR 0025). Staff open an event at
`/teachers/:id/notices/events/:eventId` (bells and the board link there). API under `/api/school-events`
(`routes/schoolEvents.routes.ts`) and `/api/school-event-stages`; reads in `schoolEvents.service.ts`, writes in
`schoolEventsWrite.service.ts`, rules in pure `schoolEvents.logic.ts` and `schoolEventStages.logic.ts`.
- **Data:** `SchoolEvent` (statuses Planning → Confirmed, or Cancelled; Completed is past, worked out on read — ADR 0025; a
  Planning event may hold a month, stored as its first / last day + `monthOnly` — ADR 0024; optional person in charge
  `inChargeTeacherId`; managers' notes; `version`), `SchoolEventHistory` (append-only) and `SchoolEventStage` (the school's
  stage list; "Completed" is never a row). Staff see only what they were told (`announced`, with `changedFrom` as the "Was …"
  note); a Planning event never reaches them.
- **Endpoints worth knowing:** `GET /:id` answers managers with the manager view and staff with the staff view;
  `?view=staff` gives a manager the staff view too (their own staff app). `GET /staff` is the person-in-charge picker
  (current staff, managers only). `GET /check` without dates returns only the staff count; with dates, the clashes too.
  Home's Coming up and `GET /coming-up` were removed (ADR 0075).
- **Shared with the noticeboard:** the live audience (`inAudience`, §4); the seen table, with `itemKind` `EVENT` (a change that
  tells staff clears the event's seen rows); the board, unread badge and Past notices, which take their event items from
  `boardEventsFor` / `pastEventsFor` (`schoolEvents.service.ts`, SQL bounded by status and day). An event is a third item type
  (`EVENT`) with the Events kind's look. It shows in the Upcoming events group (the next 2, pinned) and the Events view,
  or, with "Upcoming events" off, as a Latest row by when staff were last told (`latest`, ADR 0086).
- **Locks and bells:** event row → its seen rows. One bell kind, `SCHOOL_EVENT`, sent after commit, never to the actor.
- **Reminders:** the job in §2 (`schoolEventReminders.service.ts` `runEventReminders`). It locks each candidate event, decides
  on the locked row, claims with a conditional update, and writes the history line and bells in the same transaction
  (`notifyEachPerson(…, { tx })`, which rethrows inside a transaction). ADR 0023.

### Talent matrix — built 2026-12-06; decisions 0028, 0029, 0030
Requirement `requirements/appraisal-analysis.md` Part B. The only view on HRMS → Appraisal analysis (`/hr/appraisal-analysis`;
the "Two sections" X–Y view of v1.216.0 was removed 2026-12-06, and an old `?view=` in a link is ignored):
current staff in the asker's scope (never the asker) on the ticked forms, on a 3 × 3 grid, Values across, Performance up, from
completed appraisals for the period — latest appraisal or 12-month average (the 12 months ending this month), or one month;
one place per person per ticked form, never averaged across forms. Set up in Settings → Performance Management → Talent matrix
(`/settings/talent-matrix`, whole-school HR).
- **Backend:** `services/talentMatrix.service.ts` + pure `talentMatrix.logic.ts`; routes in `appraisal-runs.routes.ts`
  (`GET /api/appraisal-analysis/matrix?forms=<id>,<id>&period=latest|year|YYYY-MM`, `GET` / `PUT …/matrix-setting`). The setting
  (§3) holds section tags by name per form family (`PERFORMANCE` / `VALUES` / `NOT_COUNTED`), cut-offs (whole numbers 0–100) and
  nine box names (no defaults). An axis score is the weighted average, by section weight, of the sections tagged with it
  (`weightedSectionTotal`; each appraisal by its own version's weights); `GET …/matrix-setting` sends each form's `weights`
  (section name → % in the newest version that has it) for Settings to show. Scores are rounded to whole numbers
  (`matrixPoints`) and the band is judged on that. `parseMatrixQuery` drops what it can't use (a malformed period = latest;
  over-long or extra form ids dropped) — only a non-string value is a 400. `forms` absent = the first listed form; `forms=`
  exactly empty = none ticked (an empty grid: no points, no not-placed); only unusable ids = as if absent (`resolveForms`).
  The response lists `formList` and the ticked forms' `months` (`'YYYY-MM'`) and **echoes** the `forms` / `period` actually
  shown (unknown forms dropped; an unlisted month = latest). The server
  picks each box and sends who on the ticked forms couldn't be placed (`notPlacedReason`; a month before someone joined doesn't
  count them — `countsForPeriod`) plus their id, name, position and branches; `selfExcluded` only when the viewer would
  otherwise be on it (in their own scope and on the ticked forms).
- **Frontend** (`pages/appraisals/analysis/`): the address holds `forms` (none ticked = `forms=none`, `FORMS_NONE`, sent to
  the API as `forms=`), `period`, the filters and the picked `box`; `TalentMatrixView.tsx` writes the echoed `forms` / `period`
  back to it (replace), so a stale link puts itself right. No box-group pills on the matrix (boxes with the same name are
  grouped only on the settings page). The filter bar: Period and Branch / Position are `PillSelect`s with `prefix` (and
  `clearValue` for a filter), the months sharing `PillOption.group` ("One month", an `<optgroup>`;
  `components/common/FilterPill.tsx`); Forms and Staff are `components/common/FilterMultiPill.tsx` (Forms with `selectAll`,
  Staff with `allLabel` "All staff"). The branch, position and
  staff filters run in the browser on both lists (`filterPoints` in `talentMatrix.ts`; stale staff picks dropped by
  `validStaffIds`, `analysisUi.tsx`), so the counts follow them and the staff dropdown holds placed and unplaced people alike;
  there is no separate staff source, which would need the scope rule a second time. The grid query keeps the previous forms /
  period's data while the next loads (`keepPreviousData`).
- **Setting saved in parts (ADR 0030):** Settings → Talent matrix (`pages/settings/TalentMatrixPage.tsx`) holds the cut-offs,
  the box names and the forms list, saved by `PUT …/matrix-setting` (nine names still required); each form opens
  `/settings/talent-matrix/forms/:familyId` (`TalentMatrixFormPage.tsx`) with its own Save, `PUT …/matrix-setting/forms/:familyId`
  (no box requirement; 404 for a form not listed, 409 if its sections changed since it was opened). The server merges each
  part under a row lock (`changeSetting`). Not set up is `notSetUpReason(boxes, listedForms)`: `NO_NAMES`, `NO_FORM_BOTH_AXES`
  or `NO_NAMES_OR_FORM`. "New, not counted yet" starts once any form's tags are saved (`anyTagsSaved`). Both pages warn
  before the tab closes with unsaved changes (`hooks/useWarnOnUnload.ts`).

### AI — decision 0008
All AI goes through `services/ai/` — **never a provider SDK from a feature**.
- **Settings → AI** (`/settings/ai`, admins): providers + API keys (encrypted via `secretBox.ts`, write-only; an env key such as
  `ANTHROPIC_API_KEY` wins), each provider's default model, default + backup provider, the monthly limit; then each feature's
  on / off + provider / model, grouped by category.
- **Adding an AI feature:** an entry in `AI_FEATURES` (`services/ai/registry.ts`: key, label, category, description) — its settings
  appear on the AI page — and run it with `runAiTask(featureKey, task, { userId, parse, passes })` (`services/ai/run.ts`), which
  applies on / off, provider, backup, the limit, and logs every request (`AiRequest`). Feature-specific business settings stay
  with the feature; link them from `OWN_SETTINGS` in the frontend's `pages/settings/ai/FeatureCard.tsx`.
- **Adding a provider:** an adapter implementing `AiClient` + one `PROVIDERS` entry.
- Check AI output in code before using it (`parse` + `passes`); tests use `useAiForTests(...)` fakes.

### Points, rewards and pay — decisions 0006, 0007, 0037, 0042, 0069, 0073, 0090
Points only by manual grant (the "Grant points" function); only `earned` counts as earned — deductions and refunds are their
own ledger kinds (`LEDGER_KINDS`, `services/points.logic.ts`). Redemptions go `redeemed → pending → delivered`, or `cancelled`
from the first two by Whole-school HR with a reason (`POST /api/redemptions/:id/cancel`), which writes the `refunded` row in
the same transaction. A delivered one is used by its owner asking (`use_requested`) and whole-school HR approving (`used`) or
declining (back to `delivered`), by its last day (`expiresOn`, copied at delivery; §4's `rewardUse.logic.ts`). **Being built
(ADR 0073):** three switches on a reward, copied onto the redemption at redeem: Needs HR's OK to use (off = Received is
final), Ready to use at once (no deliver step) and Needs a receipt (paid back up to its RM value, outside payroll, through
`RewardReceipt` / `RewardReceiptFile` / `RewardPayment` and HR's To pay view); the status list stays as it is. Delivered and Cancelled are final: another move gets 409 with who did it and when. A redemption keeps
who delivered or cancelled it as a name (`nameOf`, never the email) plus their user id, and the id never leaves the server
(`redemptions.controller.ts`: HR's list names its columns without them; HR's move and cancel replies go through `withoutUserIds`; every staff read and the redeem reply
through `staffRedemptionView`, which also drops the two names and the RM value and sends the voucher code and HR's instructions
to the owner only, and to nobody once cancelled (BR-PTS-70) — the dates stay). A reward has an RM value (`rmValue`, BR-PTS-26): required on create, changeable but never
cleared (a reward made before B9 may stay null), copied onto each redemption at redeem (null if none, BR-PTS-15). Only
whole-school HR and admins get it; the live catalogue staff read is `staffRewards` (`pointsSettings.service.ts`, §4). A ledger row likewise keeps who wrote it as a name (`createdByName`: the
granter, the owner for a redemption, the canceller for a refund, none for a lapse); `createdBy` (their email) stays in the table and is
never sent (`ledgerColumns`). Point history (`GET /api/teachers/:id/points/transactions`) gives the person no name, note or
`was`; a manager in the line gets the name and note; whole-school HR and admins also get `was`, what a corrected grant first
said (`firstVersions`; BR-PTS-73). The staff Rewards page (`/teachers/:id/rewards`) is a hub (1.254.0; BR-PTS-132–137,
148–151, 200): the balance card with four links, two by two, to their own screens (`rewards/catalog`, `rewards/past`,
`rewards/history`, `rewards/earn`), then **Waiting to receive** and **Received** (the latest 3; "See all" opens Past rewards).
Cancelled ones show only on Past rewards. The **Rewards catalogue** (`rewards/catalog`, `RewardCatalogList`) is cards in two
columns, each with its own Redeem (`useRedeem`, §4): always there, off with the reason when it can't be used (BR-PTS-201–203). An old `?view=past|history` link (kept in notifications already sent) is redirected to its screen by
`oldViewPath` (frontend `pages/rewards/rewardsViewer.ts`); the bells for a grant, a deduction and a correction or removal
open `rewards/history` (`POINT_HISTORY`, `notifications.logic.ts`). Pay screens show real RM only, worked out on the server.
**Who changes points, who is on the board (ADR 0042; built 2026-12-18):**
- Points are changed (grant, deduct, correct, remove) only by someone with "Grant points" who is above the person in
  the reporting line, or by an admin; never one's own or a leaver's. The one rule is §4's (`pointsRefusalOf` /
  `pointsChangeRefusal`); the screens get its reason kind, `changeRefusal`, and word it with `refusalText`. Whole-school
  HR still sees everyone on Staff Points but changes only their own line.
- Who is on the Leaderboard is `Teacher.onLeaderboard` (new staff on), a tick on the full staff record that only
  whole-school HR or an admin changes, never on their own record (`leaderboardTickRefusal`, `planner.controller.ts`).
  `pointsStandings.service.ts` takes everyone ticked; 0037's career-step rule survives only in the one-time carry-over
  (§9). The All time board sends `team: null`.
- Each person the board shows comes with `photo: { id, url } | null` (`withBoardPhotos`, `boardPhotos.service.ts`; null for no
  photo or a leaver): their profile photo, by a link signed for the viewer (ADR 0038; built 2026-12-20, on test, not in production).
  **Being built (ADR 0074):** each colleague in the Nominate options gets the same (`withColleaguePhotos`, sharing
  `currentPhotoIds`, which moves to `isCurrentStaff`). The photo route is unchanged.

Releasing them (FB-102, ADR 0037) is built in pieces; the HR side (server B10 / B11, screens F1–F3) was built
2026-12-18:
- **Staff Points** (HRMS → Compensation & Benefits; `/hr/points` and a person's page `/hr/points/:teacherId` with the Grant,
  Deduct, Correct and Changes pop-ups, `pages/hr/points/`). `GET /api/points/staff[?left=1]` behind `pointsReader()`
  (admins, or HR with "Grant points" or Whole-school HR): the reader's staff scope (`staffScopeFor`), never themselves,
  current staff or leavers plus the leaver count (§4). The person's page reads `GET /teachers/:id/points`, which adds their
  real name, position, branches, Last Working Day and `hasLeft`. The list's rows each carry `changeRefusal` and its
  `viewer` is `{ canGrant, scope, onStaff }` (`canGrant` = holds "Grant points"); the person's page's `viewer` is
  `{ changeRefusal }`. Both come from the gates' own rule, so a disabled button is the server's rule.
- **Rewards to Deliver** (`/hr/rewards`, Whole-school HR; `pages/hr/rewards/`). `GET /api/redemptions?view=open|delivered|cancelled&offset=`:
  Open (New and Pending) is all of it, oldest first; Delivered and Cancelled come 50 a page, newest first by `deliveredAt` /
  `cancelledAt` with an id tie-break, and `nextOffset` (null at the end). Each row carries the person's name, the RM value,
  their Last Working Day, `hasLeft` and `isOwn` (one's own can't be moved or cancelled). `GET /api/redemptions/summary`
  (registered before `/redemptions/:id`) gives the count, the oldest day and how many are for someone with a Last Working
  Day saved.
- **HR's bell:** a redeem sends `REWARD_REDEEMED` to Whole-school HR after the commit (`rewardRedeemedMessage`, opening
  `/hr/rewards?r=<id>`), never to the person. The 201 reply is built from the row as written, not read back.

**Publishing the team pool and the annual bonus (ADR 0069, 0090; built 2026-12-31):** two kinds, each with its own
append-only table (`ProfitSharePublication`, `AnnualBonusPublication`; the latest row per month is its state), own month
lock, own function and own routes:
- **Profit sharing:** `/api/profit-sharing/publications`, gated by `ANALYSIS_PROFIT_PUBLISH`. The body is `{ hit, pool, reason?, seen }`.
  A body still carrying `bonus` (a tab open from before the split) gets 409 "Reload: …".
- **Annual bonus:** `/api/annual-bonus/publications`, gated by `ANALYSIS_BONUS_PUBLISH`. The body is `{ hit, amount, reason?, seen }`.
- **Shared by both:** the read is the Analysis module and logged (`FINANCE`). The rules are one copy (§4). Each publish
  tells every staff member after the commit with its own bell: `PROFIT_SHARE_PUBLISHED` ("Profit sharing for ⟨Month⟩
  ⟨Year⟩ is published") or `ANNUAL_BONUS_PUBLISHED` ("Annual bonus for ⟨Month⟩ ⟨Year⟩ is published", opening the Annual
  Bonus page).
- **What staff see:** `teacherPayPools` reads each card from its own table, and staff never get the suggestion or the
  reason. Pool history rows from before the split keep their bonus: `jointBonusOf` gives `annualBonusAmount`, and the suggestion `{ hit, pool, bonus }`.
- **Frontend:** `PublishMonthsPanel` / `PublishMonthDialog` take `kind` (`pages/profitSharing/publishKinds.ts`). The
  team pool's server months are mapped into the shared `PublishMonth` by `poolMonth()` (`api/profitSharePublish.ts`).
  The annual bonus's come as they are (`api/annualBonusPublish.ts`).
