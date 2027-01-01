# 0095. External training: the one course list gains positions, frequency and an allowance tick; a Done record keeps the semester it was done in and its period comes from the course; proofs in their own tables; two HR functions

- **Status:** Accepted 2027-01-01 (proposed 2026-12-31; the user settled the design in the grilling rounds, D1 to D3
  below). Design by the architect. Being built on `dev`.
  - **Slice 1, committed (backend `70329aa`):** the course list's fields, its own read and save, the allowance's per-part
    checks (§1, §5), `doneFor` and the per-person minimum (§2, §6), the three new `TrainingCompletion` columns and the two
    functions' release-day grant (§5, §7).
  - **Slice 2, committed (backend `e36d3ed`):** the diff tick and the recorder gates (§2, §5), and the
    staff record's Training section. As built:
    - `GET` / `PUT /api/teachers/:teacherId/training/records` (`trainingRecords.controller.ts`), after
      `storedTeacherParam()`: the read behind `selfOrTrainingRecorder()` (optional `?semester=`), the write behind
      `trainingRecorder()`, body `{ semester, courseIds, baseCourseIds }`. Every listed course for the person's position can be ticked,
      counted toward the allowance or not (`recordableCoursesFor`). `saveTrainingRecords` takes the setting's lock, then
      the person's `Teacher` row, and adds and removes only what changes; a new record is written with `source 'TICK'`.
    - Both gates answer from `trainingRecordRefusal`, checked in the order own → `noFunction` → `outsideTeam` (an admin
      passes after the own check). A caller without the function gets 403 "Recording staff training isn’t part of your
      access."
    - Refusals: 409 "The course list has changed. Reload the page and try again." for a course that isn't the person's;
      "Training can only be recorded for this semester and the 5 before it." as 400 for a semester asked for outside the
      window, and as 409 when unticking would remove a record from before it.
    - The allowance parts (each course's `countsToAllowance`, `allowanceSen`, `minOptional`) are sent only to a reader with
      pay (admins, and the HR module with `HR_SEE_PAY`).
    - **§6 as built:** `PUT /teachers/:id/pay-incentives/training` is kept behind its old `teamPay()` gate and answers 409
      "This page is out of date. Reload it and try again.", as the old list save does (§1), so a page still open from
      before is told to reload. Ticking has no other path.
    - **The stale-page check and a wider read-only flag (from code review, 2027-01-01):**
      - `baseCourseIds` is the Done courses the recorder's page showed for that semester. If it is missing, the answer is
        400. Under the same locks as the change, the save compares it with the stored Done set
        (`doneCourseIdsFor` over every course on the list, removed ones included, and `sameIds`, in any order). If they
        differ, the answer is 409 "This record was changed since you opened it. Reload it and try again." with
        `code: 'RECORD_CHANGED'` (`WriteRefusal` gained an optional `code`, sent by `trainingRecords.controller.ts`), and
        nothing changes. Every 409 drops the screen's unsaved ticks. Only `RECORD_CHANGED` shows the "changed" band; the
        other 409s (list changed, too old) show the server's words.
      - The read sends each course's latest record that makes it Done (`latestRecord`) as its `done`, and removed
        courses that are Done as history. A course's `tooOld` is true when **any** record that makes it Done is outside
        the 5-semester window, so the page never offers an untick the save would refuse.
    - **Unsaved ticks for one semester at a time (from code review, 2027-01-01).** Saving one semester can
      change another's Done set (a yearly or once-only course). So the section keeps one draft per person, through
      `useKeptDraft` in the shared in-memory store `utils/formDrafts.ts` (the `'training-record'` form, ADR 0091), with
      base `{ semester, doneCourseIds }`. Changing the semester with unsaved ticks asks Save, Discard or Cancel
      (`ConfirmDialog`'s new optional third button).
  - **Slices 3 and 4 built on `dev`, not committed or released** (checked 2027-01-01):
    - slice 3, the proofs (§3, §4): send, approve, reject, withdraw, the file route, and `TrainingHistory` lines for ticks
      and proofs;
    - slice 4, the staff's own pages, on the reads in §8.
  - **Amended 2027-01-01** (the main session, from code review): §1 names the list's own endpoints and what
    `GET /api/pay-incentives/settings` still sends; §5 refuses a keeper without pay who sends any allowance field at all;
    §2 refuses a tick save from a page whose Done set is out of date (`baseCourseIds`).
  - **Requirement:** `requirements/external-training.md` (FB-163; BR-TRN-1 to 29, AC-TRN-1 to 17), Agreed 2026-12-31.
  - **The user's answers (§12):**
    - D1: any course may count toward the allowance. A yearly course counts for both semesters of its year, and a once-only
      course for its semester and every later one.
    - D2: the card is a summary that opens a list page.
    - D3: recording doesn't need pay access.
  - **Follows:** 0002, 0003 (access by functions and the reporting line), 0004 (one copy), 0009 (start-up migrations), 0054
    (private files in their own table, all or nothing), 0059 (medical receipts' file limits), 0090 (a new function granted
    once at start-up, marked by its catalog row), 0093 (`storedTeacherParam()`).
- **Recorded:** 2026-12-31

## Context
Today:
- The course list is the `required_training` setting: `{ allowanceSen, minOptional, courses: [{ id, name, mandatory,
  removed }] }`, through `payIncentives.logic.ts` / `payIncentives.service.ts`.
- A Done mark is a `TrainingCompletion` row, keyed `(teacherId, courseId, semester)`, written by HR with pay on the staff
  record's Salary section (`PUT /teachers/:id/pay-incentives/training`, `teamPay()`). That write deletes and re-inserts every
  listed course for the semester.
- Grow my pay's "Complete all required training" card reads `GET /teachers/:id/pay-incentives` (`selfOrTeamPay()`). It counts
  in the browser (`trainingProgress`, `pages/payIncentives/incentiveWords.ts`).
- The Settings page and its endpoints are behind `hrWithPay()`.

The feature adds:
- courses per position, Once a semester / Once a year / Once only, and an allowance tick on each course;
- photo proofs that a recorder approves or rejects;
- recording by team leads without pay access.

The allowance must read exactly as before on release day (AC-TRN-1). BR-TRN-20 also says: "Changing a course's frequency
changes how its existing Done records count from then on (each record keeps its date and period)."

## Decision

### 1. The course list stays the one setting, with three fields added and read defaults
- Each course in `required_training` gains three fields:
  - `frequency`: `'SEMESTER' | 'YEAR' | 'ONCE'`;
  - `positionIds`: `'ALL'` or a non-empty list of `Position.positionId`;
  - `countsToAllowance`: boolean.
- `requiredTrainingOf` reads a missing field as `'SEMESTER'`, `'ALL'` and `true`. So every course stored before release reads
  as Once a semester, All positions and counted (BR-TRN-7). **No data is rewritten.** Each save writes all three fields
  explicitly.
- `minOptional` is clamped to the counted optional courses: school-wide when saving, and per person when reading (BR-TRN-22).
- Positions are checked with `unknownPositionIds` (§4's one copy).
- `required_training` is no longer sent by `GET /api/settings`, since no screen reads it there. `PATCH
  /api/settings/required_training` gets 409, as Grow my pay's setting does. It has one save path.
- **The list has its own read and save:** `GET` / `PUT /api/training/courses`, behind `trainingListAccess()` (§5). It is the
  only place the list is read. `GET /api/pay-incentives/settings` sends only `{ tiers, holders }`, and the old
  `PUT /api/pay-incentives/settings/training` answers 409 "This page is out of date". The read also carries the positions
  to pick from, as names only (`positionNames`, `positions.service.ts`).

### 2. A Done record keeps the semester it was done in; its period comes from the course's frequency now
- **`TrainingCompletion` keeps its key and its meaning.** `semester` is the semester the course was done in:
  - for a proof, the Malaysian semester of the date attended;
  - for a tick, the semester the recorder ticked it in.
- **No period key is stored.** Whether a course is Done for semester *S* is one pure rule, `doneFor(S, course.frequency,
  records)`, true when one of the course's records has a `semester` that:
  - `SEMESTER`: equals *S*;
  - `YEAR`: is in *S*'s calendar year (either half);
  - `ONCE`: is *S* or earlier.

  It is the one copy behind the staff page, the card, the staff record and Grow my pay. A change of frequency changes how
  the existing records count, and each record keeps its own semester (BR-TRN-20).
- **New columns** (start-up `ADD COLUMN`; old rows take the defaults, so AC-TRN-1 needs no data step):
  - `source ENUM('TICK','PROOF') NOT NULL DEFAULT 'TICK'`;
  - `proofId VARCHAR(36) NULL`;
  - `attendedOn DATE NULL`, the proof's date, used for "Done · 28 Jun 2026". A tick shows `recordedAt`.
- **Ticking is a diff, never delete-all-then-insert.** The tick endpoint adds and removes only the rows that change. This
  keeps `source`, `proofId` and who recorded each unchanged row.
  - Unticking a course for *S* deletes the rows that make it Done for *S* (a yearly course's rows in that year; a once-only
    course's rows up to *S*).
  - Any such row from a semester older than the 5-semester window is read-only: 409 "Training can only be recorded for
    this semester and the 5 before it." (amended 2027-01-01 to match the code; the message names no semester). The screen
    names it on the row instead ("Done Jan – Jun 2024, too long ago to change here", `pages/externalTraining/trainingWords.ts`)
    and keeps that box ticked and off.
  - **A save from a stale page changes nothing** (amended 2027-01-01). The save carries `baseCourseIds`, the Done set the
    page showed for that semester (missing: 400). When the stored Done set differs, it is 409 "This record was changed
    since you opened it. Reload it and try again." So a stale page can never quietly delete records a colleague added,
    or, once proofs are built, a record an approved proof made.
- **The period a screen shows** comes from the same frequency rule: *S* itself, *S*'s year, or "all time".
  - Its proofs are the course's proofs whose `semester` falls in that period.
  - "One proof waiting per course and period" (BR-TRN-14) is checked over that period.

### 3. Proofs and their files have their own tables; one history table for the audit
| Table | Columns |
|---|---|
| `TrainingProof` | `id`, `teacherId`, `courseId`, `semester` (of `attendedOn`), `attendedOn DATE`, `note VARCHAR(500) NULL`, `status ENUM('WAITING','APPROVED','REJECTED')`, `reason VARCHAR(500) NULL`, `sentAt`, `decidedByUserId`, `decidedByName`, `decidedAt`, `decidedByTick TINYINT(1)`; index `(teacherId, courseId)`, `(status)` |
| `TrainingProofFile` | `id` (the stored name's stem, the id in the URL), `fileName` (never sent), `proofId`, `teacherId`, `kind ENUM('image','pdf')`, `mime`, `size`, `name` (120), `position`, `createdAt`; index `(proofId)` |
| `TrainingHistory` | Append-only: `id`, `teacherId`, `courseId`, `semester`, `action ENUM('TICKED','UNTICKED','PROOF_SENT','PROOF_WITHDRAWN','PROOF_APPROVED','PROOF_REJECTED')`, `proofId NULL`, `reason NULL`, `byUserId`, `byName`, `at`; index `(teacherId, at)` |

- **Withdraw** (owner only, while `WAITING`) deletes the proof's rows by `… WHERE id = ? AND status = 'WAITING'`, writes its
  history line, and removes the files from disk after the commit (BR-TRN-19).
- **Approve and reject: the first decision wins** (BR-TRN-16). Amended 2027-01-01 to match the code.
  - Each caller (`decideProof`, and the tick in `saveTrainingRecords`) holds the proof's row `FOR UPDATE`, under the
    person's `Teacher` row lock, and has read it as `WAITING`. That makes the decision the first.
  - The `UPDATE` (`markDecided`, `trainingProofDecisions.service.ts`) still says `WHERE id = ? AND status = 'WAITING'`, as a
    backstop. Its row count is ignored.
  - A proof that no longer waits answers 409. A recorder is told who decided and when: "Priya already approved this on
    5 Mar." / "Priya already rejected this on 5 Mar.". The name is the decider's first name.
  - A proof the person withdrew answers the recorder 409 "Aisyah withdrew this proof." (from its `PROOF_WITHDRAWN` history
    line). A proof with no trace is 404.
  - **The person withdrawing a proof already decided** is told only what happened, never who: 409 "This proof was already
    approved." / "This proof was already not approved."
  - Approve inserts the `TrainingCompletion` row (`source 'PROOF'`, the proof's `semester` and `attendedOn`) in the same
    transaction.
  - A tick on a course whose waiting proof falls in the ticked period approves that proof, with `decidedByTick = 1`
    (BR-TRN-17).
- **Lock order** wherever more than one lock is taken:
  1. the `required_training` setting row (only the tick, as today);
  2. the person's `Teacher` row `FOR UPDATE` (send, tick, approve, reject, withdraw);
  3. the proof.

  Each runs in `lockedTransaction` with `retryOnDeadlock`. Bells go after the commit.
- **The bells' links** (`notifications.logic.ts`):
  - A sent proof (`TRAINING_PROOF_SENT`) opens the staff record at `?tab=training&proof=<id>`. The queue there ignores the
    semester.
  - The person's bell (`MY_TRAINING_PROOF`) opens the course page at `?semester=<the proof's semester>`. So a late proof,
    sent in July for June, opens in the period it counts for.
- **Who is told of a sent proof** (`trainingRecordersOf`, `trainingRecorders.service.ts`): every account that passes
  `trainingRecordRefusal`. Only likely candidates are checked in full:
  - the candidates are admins, plus activated accounts holding a role that grants "Record staff training" (with
    `withIncluded`), whether their own role, an extra role or their position's;
  - accounts of people who have left (`hasLeft`) are skipped;
  - the rest are checked 3 at a time, below the pool's 5 connections.
- **Decided proofs' files are kept** with the staff record (§8 of the requirement). No timed job is added.

### 4. Proof files: private, by id, the medical limits
- **Storage:** `privateFolder('training-proofs')`, through `privateUploads.service.ts` only. That is `PRIVATE_UPLOAD_ROOT`,
  outside the app's build folder (`hbuilds`) and never `/uploads`.
- **Limits:** medical's one copy (`medicalClaims.logic.ts`: 3 files, 10 MB each, JPG / PNG / WebP / PDF, its words).
  `receiptsProblem` is reused; there is no second copy.
- **Photos are shrunk in the browser** (`utils/shrinkPhoto.ts`, as ADR 0054). That turns a HEIC the phone can open into a
  JPEG, so BR-TRN-14's "HEIC" is met without storing HEIC, which most desktop browsers can't show.
- **All or nothing:** the send is multipart (`data` + `files`) through `keepFilesOnlyIfSaved`.
- **Serving:** `GET /api/teachers/:teacherId/training/proofs/:proofId/files/:fileId`.
  - The file is found by `fileStem(fileId)` and `proofId` and `teacherId`, never by a path.
  - It is sent by `sendPrivateFile`. No extension appears in any URL (SECURITY.md, the Hostinger CDN).
  - Gate `selfOrTrainingRecorder()`, then `logSensitiveAccess('TRAINING_PROOFS')`, a new access-log area: certificates carry
    IC numbers.

### 5. Two HR functions, one "who" rule, granted once on release day
- **New functions** in `ACCESS_FUNCTIONS`, HR module:
  - `HR_TRAINING_LIST_MANAGE`, "Manage the training list";
  - `HR_TRAINING_RECORD`, "Record staff training".
- **The one rule** is pure `trainingRecordRefusal(actor, teacherId)` in `services/externalTraining.logic.ts`. It answers `'own'`,
  `'noFunction'`, `'outsideTeam'` or null:
  - admins pass, except for their own record;
  - otherwise the actor needs the HR module plus `HR_TRAINING_RECORD`;
  - the person must be in their `staffScopeFor` scope: the line below them, or everyone with Whole-school HR.

  The same rule serves every use:
  - the `trainingRecorder()` gate (tick, approve, reject);
  - `selfOrTrainingRecorder()` (reads), which also lets the person in;
  - the `viewer.canRecord` the screens get;
  - who is told of a sent proof (`trainingRecordersOf`): every account that can sign in and passes the rule, never the
    sender.

  It never needs `HR_SEE_PAY` (D3). Nobody decides or ticks their own training, admins included (`ownIncentiveRefusal`,
  reused).
- **The list:**
  - `trainingListAccess()` lets in admins, and the HR module with `HR_TRAINING_LIST_MANAGE` or `HR_SEE_PAY`.
  - The save checks each part against what the caller may change (pure `trainingChangeRefusal(stored, next, access)`):
    - course names, order, removal, positions, frequency and mandatory need the list function (or admin);
    - `countsToAllowance`, `allowanceSen` and `minOptional` need `HR_SEE_PAY` (or admin).
  - A caller without pay never receives those three fields and may not send them at all. A body that carries
    `allowanceSen`, `minOptional` or any course's `countsToAllowance`, whatever the value and even the stored one, is 403
    "Pay isn’t part of your access." (`sendsPay` in `trainingChangeRefusal`). Sending the stored value back would show it
    had been read. Their kept courses keep their stored tick, new ones get `false`, and the minimum stays as stored,
    never above the counted optional courses left (`listToSave`).
  - A caller with pay but without the list function may send the list only unchanged apart from the ticks. Anything else is
    403 with the reason (AC-TRN-2).
- **Release-day grant** (BR-TRN-12, AC-TRN-16), one guarded start-up step per function, as `carryOverAnnualBonus`:
  - It runs before the view catalog is seeded, while the function's `AuthView` row is missing.
  - In one transaction, it gives the function to every custom role that has `AuthRoleModule` HR **and** `AuthRoleView`
    `HR_SEE_PAY`, then adds the catalog row, which marks the step done.
  - A failure rolls back and only warns, and the next start tries again.
  - The two keys stay out of `server.ts`'s `seededViews` list, as `ANALYSIS_BONUS_PUBLISH` does. Otherwise seeding would
    add the marker after a failed grant, and the grant would never run.
  - **Built-in roles, in code** (`constants/accessRoles.ts`; decided by the main session while the user was away, under
    their "I'll let you decide", BR-TRN-12):
    - Team Lead gets "Record staff training" only.
    - HR Manager, HR Director and Principal get both functions.
    - Admins pass both without holding them.

### 6. Grow my pay reads the same records
- `GET /teachers/:id/pay-incentives` keeps its gate, log and shape. `courses` becomes the counted courses for the person's
  position, of any frequency (plus removed or no-longer-applying ones with a record, as history). `completedCourseIds` is
  `doneFor(thisSemester)`, and `minOptional` is the per-person clamp.
- The browser's `trainingProgress` and `CoursesSheet` keep counting what they are sent, so the card's look and words don't
  change (BR-TRN-23).
- `PUT /teachers/:id/pay-incentives/training` is removed. Ticking moves to the new endpoint, and the Training section replaces
  the Salary section's ticks.

### 7. The migration
`server.ts`, idempotent, from any older schema:
- three `CREATE TABLE IF NOT EXISTS`;
- three `ADD COLUMN`s on `TrainingCompletion`, with no `AFTER` (duplicate-column errors are ignored, as every other one);
- the two grant steps.

Nothing in `TrainingCompletion` or `required_training` is rewritten. **Never run any of it by hand on test or production**
(ARCHITECTURE §9, incident 2). The SQL below is what start-up runs, for reading and for `check-migrations.cjs`:

```sql
CREATE TABLE IF NOT EXISTS `TrainingProof` (
  `id` VARCHAR(36) NOT NULL, `teacherId` VARCHAR(36) NOT NULL, `courseId` VARCHAR(36) NOT NULL,
  `semester` VARCHAR(7) NOT NULL, `attendedOn` DATE NOT NULL, `note` VARCHAR(500) NULL,
  `status` ENUM('WAITING','APPROVED','REJECTED') NOT NULL DEFAULT 'WAITING', `reason` VARCHAR(500) NULL,
  `sentAt` DATETIME(3) NOT NULL, `decidedByUserId` VARCHAR(36) NULL, `decidedByName` VARCHAR(191) NULL,
  `decidedAt` DATETIME(3) NULL, `decidedByTick` TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`), INDEX `TrainingProof_teacher_course_idx` (`teacherId`, `courseId`), INDEX `TrainingProof_status_idx` (`status`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `TrainingProofFile` (
  `id` VARCHAR(36) NOT NULL, `fileName` VARCHAR(64) NOT NULL, `proofId` VARCHAR(36) NOT NULL, `teacherId` VARCHAR(36) NOT NULL,
  `kind` ENUM('image','pdf') NOT NULL, `mime` VARCHAR(100) NOT NULL, `size` INT NOT NULL, `name` VARCHAR(120) NOT NULL,
  `position` INT NOT NULL, `createdAt` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`), INDEX `TrainingProofFile_proof_idx` (`proofId`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `TrainingHistory` (
  `id` VARCHAR(36) NOT NULL, `teacherId` VARCHAR(36) NOT NULL, `courseId` VARCHAR(36) NOT NULL, `semester` VARCHAR(7) NOT NULL,
  `action` ENUM('TICKED','UNTICKED','PROOF_SENT','PROOF_WITHDRAWN','PROOF_APPROVED','PROOF_REJECTED') NOT NULL,
  `proofId` VARCHAR(36) NULL, `reason` VARCHAR(500) NULL, `byUserId` VARCHAR(36) NOT NULL, `byName` VARCHAR(191) NOT NULL,
  `at` DATETIME(3) NOT NULL,
  PRIMARY KEY (`id`), INDEX `TrainingHistory_teacher_at_idx` (`teacherId`, `at`)
) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `TrainingCompletion` ADD COLUMN `source` ENUM('TICK','PROOF') NOT NULL DEFAULT 'TICK';
ALTER TABLE `TrainingCompletion` ADD COLUMN `proofId` VARCHAR(36) NULL;
ALTER TABLE `TrainingCompletion` ADD COLUMN `attendedOn` DATE NULL;

-- The grant, once per function (here "Record staff training"), only while its AuthView row is missing, in one transaction:
INSERT INTO `AuthRoleView` (`id`, `authRoleId`, `view`, `createdAt`)
  SELECT UUID(), m.`authRoleId`, 'HR_TRAINING_RECORD', NOW(3)
  FROM `AuthRoleModule` m JOIN `AuthRoleView` p ON p.`authRoleId` = m.`authRoleId` AND p.`view` = 'HR_SEE_PAY'
  WHERE m.`module` = 'HR'
    AND NOT EXISTS (SELECT 1 FROM `AuthRoleView` x WHERE x.`authRoleId` = m.`authRoleId` AND x.`view` = 'HR_TRAINING_RECORD');
-- then the AuthView + AuthViewModule rows (the marker). The same again for HR_TRAINING_LIST_MANAGE.
```

**Read-only checks after deploying to test, and again to production:**
- The backend log shows `[migrate] Gave HR_TRAINING_RECORD to N role(s)` and the same for `HR_TRAINING_LIST_MANAGE` once.
  There is no line on later starts. A `… grant skipped: …` line means it didn't run: fix the cause and restart.
- `SELECT COUNT(*) FROM TrainingCompletion WHERE source <> 'TICK'` is 0 before any proof is approved.
- One staff member's Grow my pay card reads as it did before the release.

### 8. Slice 4 reads: the staff's own pages (planned and built 2027-01-01, not released)
The My training card, the External training page, the course page and Send proof read two **own-only** endpoints, not the
recorder's `GET …/training/records`. As built:
- the service is `staffTraining.service.ts` (`staffTrainingOf`, `staffCoursePageOf`);
- the controller is `staffTraining.controller.ts`;
- the pure rules are in `externalTraining.logic.ts`.

**The endpoints:**
- `GET /api/teachers/:teacherId/training/external` (optional `?semester=`): the card and the list page.
- `GET /api/teachers/:teacherId/training/external/:courseId` (optional `?semester=`): the course page and Send proof.
- Both: `authMiddleware` → `storedTeacherParam()` → `ownTeacher('teacherId', OWN_TRAINING_ONLY)` → `asyncHandler(…)`, in
  `externalTraining.routes.ts`. `OWN_TRAINING_ONLY` = "You can only open your own training here." (`externalTraining.logic.ts`).
  - The person only, as the Medical benefit card (`ownTeacher()`, ADR 0065). Recorders and admins read
    `…/training/records`.
  - View Staff App passes, because `req.user` is the person, and is logged as `VIEW_AS` by `authMiddleware` (ADR 0067).
  - No `logSensitiveAccess`: it is the person's own record. The certificates themselves stay behind the logged file route
    (§4); these reads send only the files' ids, kinds and names.
- `?semester=`: `semesterProblem` (400), as the records read. Missing means this semester.
- 404 "This staff member no longer exists." when the person is gone, as the records read.
- The course read also answers 404 "This course isn’t on your list." when the id isn't on the setting, or names a course
  that isn't theirs (removed, or for another position) and has no record and no proof of theirs.

**Why not the recorder's read:**
- For a recorder it names people (`recordedByName`, `decidedByName`). Staff screens never say who (BR-TRN-18).
- It carries the recorder's parts: `tooOld`, the waiting queue across semesters, and the allowance parts for a pay reader.
- Its statuses are the recorder's pills. Staff need To do / Not approved / Not done and the card's counts.
- Its gate lets recorders in, and the staff pages need only the person.

The cost is one more read in a service. It shares every rule below with the other reads.

**The recorder's read as built** (`trainingRecordOf`, `GET …/training/records`):
- It adds `firstName`, a per-course `proof` and `waiting[]`:
  - the per-course `proof` is the latest by `sentAt` of `proofsCountingFor(S, …)`, the same pick as the staff status;
  - `waiting[]` holds every waiting proof, oldest first, whatever the semester. Each item carries `semester`, `courseId`,
    `courseName`, `frequency`, `attendedOn`, `sentAt`, `note` and `files`.
- **When the person reads their own record** (`isPerson`, the staff record's own band), it leaves out `recordedByName`
  and the proof's `decidedByName` and `decidedAt`. The pay parts still go only to a pay reader.
- **The files' fields:**
  - A file is `{ id, kind, name, size }` in this read (`waiting[]` and each course's `proof`) and in the proof replies:
    send, approve and reject (`ProofView`).
  - The staff pages' two reads leave out `size`.
  - The stored name and the type are never sent (`PROOF_FILE_FIELDS`).

**Pay is never sent here, whatever the reader holds:** no `countsToAllowance`, `allowanceSen` or `minOptional`.
- No staff training screen shows them. The allowance stays on Grow my pay's own read (§6).
- This is stricter than slice 2's records read, which sends them to a pay reader. A staff member who also has pay access
  gets the same reply as anyone else.

**Which courses** (BR-TRN-3, 8, 27; AC-TRN-3, 14):
- **Live** (`removed: false`): `recordableCoursesFor(training, positionId)`, every listed course for their position now,
  counted toward the allowance or not, in the list's order.
- **History** (`removed: true`): any other course on the setting (removed from the list, or not for their position now)
  that is Done for the semester shown or has a waiting proof that counts for it. These come after the live ones, in the
  list's order.
- Nothing else. A course for another position is never sent.

**The status for semester S** is one pure rule, `staffCourseStatus`, in `externalTraining.logic.ts`. A proof **counts for
S** when `recordsDoneFor(S, frequency, [proof])` is non-empty. That is the same test a tick uses to approve a waiting
proof (§3). The first match wins:
1. `DONE`: `doneFor(S, frequency, records)`.
2. `WAITING`: a waiting proof counts for S.
3. `NOT_DONE`: the course is history, or S's period is over. The period is over when:
   - `SEMESTER`: S isn't this semester;
   - `YEAR`: S's year isn't this year;
   - `ONCE`: S isn't this semester.
4. `NOT_APPROVED`: the latest proof that counts for S (by `sentAt`) was rejected. `reason` is its reason.
5. `TO_DO`.

Two more fields come with the status:
- `waitingFor` is the semester of a waiting proof of this course that does **not** count for S (the newest), else null.
  It drives the spec's "sent in July for June" line.
- `done` is `{ source, on }`, from `latestRecord` of the records that make the course Done. `on` is the proof's
  `attendedOn`, else the Malaysian date of `recordedAt`. It never says who.

The recorder's pill (slice 3, the records read's per-course `proof`) uses the same "counts for S" test and the same
"latest by `sentAt`" pick: one copy.

**The card's counts** come from a pure `trainingSummary(courses)` over the reply's **live** courses. History never counts.
- It returns `mandatory` and `optional`, each `{ total, done, waiting, toDo }`:
  - `done` counts `DONE`;
  - `waiting` counts `WAITING`;
  - `toDo` counts the rest (`TO_DO`, `NOT_APPROVED`, `NOT_DONE`);
  - `total = done + waiting + toDo`.
- The card reads the default (this semester) reply:
  - no card when both totals are 0 (BR-TRN-25);
  - "k of n done" is `mandatory.done` of `mandatory.total`, and the line is `mandatory.toDo` to do, `mandatory.waiting`
    waiting;
  - with no mandatory course, the line is `optional.total` optional courses, plus `optional.waiting`.
- AC-TRN-4 reads `mandatory: { total: 3, done: 1, waiting: 1, toDo: 1 }`.

**The send window** is one pure `sendWindow(frequency, today)`, the one copy of BR-TRN-15's dates. The send's
`proofDateProblem` is built on it, so the screen's check and the server's refusal can't drift. The course read returns
it as `sendFor`:
- `SEMESTER`: the semester before, and this one.
- `YEAR`: this year's semesters up to this one, plus last year's two during January–June.
- `ONCE`: `null`, meaning any day up to today.

Each entry, oldest first, gives:
- `from` and `to` (the semester's last day, or today);
- `state`: `OPEN`, `DONE` (by `doneFor`) or `WAITING` (by `samePeriod`), the send's own checks;
- `countsForShown`: whether that semester's period is the one on screen, for the "Counts for Jul – Dec 2026." line.

The screen compares plain `YYYY-MM-DD` strings. It has no semester maths of its own.

**The replies** (dates `YYYY-MM-DD` on the Malaysian calendar, instants ISO):

```ts
type Semester = string;                                   // '2027-S1'
type StaffStatus = 'TO_DO' | 'WAITING' | 'NOT_APPROVED' | 'DONE' | 'NOT_DONE';

interface StaffCourse {
  id: string; name: string; mandatory: boolean; frequency: 'SEMESTER' | 'YEAR' | 'ONCE';
  removed: boolean;                                       // history: no longer on their list
  status: StaffStatus;
  done: { source: 'TICK' | 'PROOF'; on: string } | null;  // only when DONE
  reason: string | null;                                  // only when NOT_APPROVED
  waitingFor: Semester | null;                            // a waiting proof that counts for another period
}

interface Counts { total: number; done: number; waiting: number; toDo: number }

// GET /api/teachers/:teacherId/training/external[?semester=]
interface StaffTraining {
  firstName: string;                                      // the View Staff App band
  semester: Semester;                                     // shown
  semesters: Semester[];                                  // the picker: this semester first, then the 5 before
  courses: StaffCourse[];                                 // live, then history
  summary: { mandatory: Counts; optional: Counts };       // live courses only, for the semester shown
}

interface StaffProof {
  id: string; semester: Semester; attendedOn: string; sentAt: string;
  status: 'WAITING' | 'APPROVED' | 'REJECTED';
  note: string | null;
  reason: string | null;                                  // only when REJECTED
  countsForShown: boolean;                                // false → "Counts for …"
  files: { id: string; kind: 'image' | 'pdf'; name: string }[];
}

// GET /api/teachers/:teacherId/training/external/:courseId[?semester=]
interface StaffCoursePage {
  firstName: string;
  semester: Semester; semesters: Semester[];
  today: string;                                          // Send proof's max date
  canSend: boolean;                                       // isCurrentStaff: false after the last working day
  course: StaffCourse;
  periodEnd: string | null;                               // "By 31 Dec 2027": the semester's or year's last day; ONCE null
  proofs: StaffProof[];                                   // newest sent first: those counting for S, then any waiting one that doesn't
  sendFor: { semester: Semester; from: string; to: string; state: 'OPEN' | 'DONE' | 'WAITING'; countsForShown: boolean }[] | null;
}
```

- **Never sent on either read:**
  - the recorder's or decider's name or account (`recordedBy`, `decidedByUserId`, `decidedByName`), `decidedAt` and
    `decidedByTick`;
  - `tooOld`;
  - any pay field;
  - files' `fileName`, `mime` and `size`;
  - `teacherId`.
- **For a history course,** `sendFor` is `[]`: a send would be refused (`LIST_CHANGED`).
- **The screen decides only what to draw:**
  - Send proof is offered for `TO_DO` / `NOT_APPROVED` on a live course, and is on when `canSend`;
  - Withdraw is offered on a `WAITING` proof, and is on when `canSend`.

**The send's "already Done" check** (built with slice 4): the send refuses a date whose period already has a record,
by `samePeriod`. So a once-only course Done in any semester, before or after the date, takes no proof.

**Refreshes in the browser** (`api/externalTraining.ts`, `api/refresh.ts`):
- **Send and withdraw:** `invalidateOwnProofs` refreshes `['external-training', teacherId]` and
  `['training-records', teacherId]`.
- **A tick, approve or reject:** `invalidateTrainingRecord` refreshes `['training-records', teacherId]`,
  `['external-training', teacherId]` and `['pay-incentives']`.
- **A list save:** `invalidateTrainingCourses` also refreshes `['external-training']`.
- **Bells:** `MY_TRAINING_PROOF` refreshes `['external-training']` and `['pay-incentives']`. `TRAINING_PROOF_SENT`
  refreshes `['training-records']`.

**Deliberately left out:**
- A "before you joined" date refusal. It is in the screen spec but in neither BR-TRN-15 nor the server. It needs the BA
  first, then a server check, before the read sends a join date.
- A staff view for recorders.
- The decided date on a proof.

## Consequences
- **AC-TRN-1 holds by construction.**
  - No stored row or setting changes.
  - Old courses read as Once a semester, All positions and counted.
  - `doneFor` with `SEMESTER` is exactly today's `semester = ?` match.
  - The per-person clamp equals today's school-wide one when every course is for All positions.
- **A frequency change re-reads the records,** as BR-TRN-20 asks:
  - Semester → Once only makes any earlier Done count from then on.
  - Once only → Semester makes it count for its own semester only.
- **A yearly course done in October flips January–June to met after the fact.** This is display only; HR settles it by hand
  (the requirement's edge case).
- **Rollback is safe for reads, not for saves.** Old code ignores the new columns, tables and fields. But:
  - an old-code save of the course list drops `frequency`, `positionIds` and `countsToAllowance`, which then read as the
    defaults;
  - an old-code tick re-inserts a semester's rows as `TICK`, losing `source` / `proofId`.

  After a rollback, nobody saves the list or ticks until the release is back.
- **Two more one-copy rules for §4:** `doneFor` / the period of a semester, and `trainingRecordRefusal`. One new access-log
  area. No new job and no new external service.
- **Slice 4 adds pure rules to that row** (§8): `staffCourseStatus`, `proofsCountingFor` (shared with the recorder's
  per-course `proof`), `trainingSummary`, `sendWindow` (with `proofDateProblem` rebuilt on it) and `periodEndOf`. The staff
  pages get two more reads. No table, setting or access-log area is added.

## Alternatives rejected
- **A stored period key per record (`YYYY-Sn` / `YYYY` / `ONCE`).** It freezes the frequency a record was made under, so
  BR-TRN-20's "changing a course's frequency changes how its existing Done records count" would need rewriting rows on
  every frequency change. Two yearly records in one year, or a once-only record next to semester ones, would also need
  their own clean-up rules.
- **Renaming `TrainingCompletion.semester`.** `CHANGE COLUMN` breaks a rollback's reads and gains nothing, since the column
  still means a semester.
- **A second training list or a table per course.** BR-TRN-1 forbids a second list, and the setting already keeps ids
  through renames and removals.
- **A generated-column unique index for "one waiting proof".** It is unproven on the hosting MariaDB. The person's `Teacher`
  row lock (already the pay-incentive lock) is enough at this volume.
- **Keeping the allowance fields on a separate pay-only endpoint.** That would mean two saves for one page and two locks on
  one row. Per-part checks in one save are simpler and refuse the same things.
- **Recording behind `teamPay()`.** Team leads couldn't record (D3).
