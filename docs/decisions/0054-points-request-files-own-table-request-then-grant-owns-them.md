# 0054. A points request's photos and videos are private files in their own table, owned first by the request and then by the grant, ended by state

- **Status:** Proposed (architect 2026-12-23; not built). The user asked for it on 2026-12-23: "allow attach picture or video to request
  points". The user decided the same day: "for the moments, allow user to view the picture or video if there's". The requirement is
  `requirements/points-rewards.md` §6.17 (FB-130, BR-PTS-228 to 242). The user answered on 2026-12-23. **Q41:** files may show
  children where the school's parent consent covers internal staff use; the form says so in one line. **Q42:** an approved
  request's files are kept "Forever", as long as the grant exists.
  **Extends 0045 and 0049. Supersedes 0052 in part:** a moment now carries its grant's files, and those who read it may open them.
  Follows 0004, 0009, 0038 (private files, signed in) and 0050.
- **Recorded:** 2026-12-23

## Context
A colleague's request is one line of words (0045). Staff want to show what they saw. In a kindergarten a photo or a clip will
often show children, so the files must stay private, be kept no longer than needed (BR-PTS-238, 239), be seen by few people
(BR-PTS-233, 241), and be removable at any time (BR-PTS-237).

Private files already have one service, `services/privateUploads.service.ts`. It holds `privateFolder`, `privateUpload` (multer to
disk), `discardUploads`, `sendPrivateFile` and `fileStem`. Facility issues, purchase photos and receipts, and staff notices all use
it. The folder is `PRIVATE_UPLOAD_ROOT`. On production it is outside the app folder, so it survives a deploy. Start-up logs a
`[STORAGE]` warning when it isn't. `UPLOAD_ROOT` is public and on production is still inside the app folder, so it is never used
here. Files are asked for without their extension, because the Hostinger CDN answers any address ending in `.jpg` or `.png` itself
(SECURITY.md).

Two things are new:
- **A file changes owner.** While the request is open or ended unapproved, the request owns it. After approval the grant does:
  the person opens it from that moment on My strengths (BR-PTS-241).
- **A file can be gone while its place stays.** The moment and My requests say "no longer available" (BR-PTS-242).

## Decision

### Storage
- A new folder, `privateFolder('points-requests')`, through `privateUploads.service.ts` only. No own path, never `/uploads`.
- `services/pointsRequestFiles.service.ts` holds the upload middleware (`privateUpload`, field `files`, kinds `image` and
  `video`) and the file checks, as `facilityAttachments.service.ts` does.
- **Limits (BR-PTS-229)** are in one pure file, `services/pointsRequestFiles.logic.ts`. The browser mirrors them in
  `requestForm.ts`, and a parity test keeps the two in step.
  - Up to 3 files, at most 1 of them a video.
  - Photos: JPG, PNG, WebP, GIF, up to 10 MB each. A HEIC is accepted only once shrunk into a JPEG (below).
  - Video: MP4, MOV, WebM.
- **Photos are shrunk in the browser before sending:** to 2048 px on the long side, as a JPEG, with the existing `shrinkPhoto`
  (`pages/operations/guidePhotos/shrinkPhoto.ts`, already used by My Profile). That makes a 3 to 5 MB phone photo about 0.5 to
  1 MB.
  - This is its third use, so it moves to a shared place with its rules.
  - A GIF is sent as it is, since shrinking would stop its animation.
  - Shrinking also turns a HEIC that the browser can open into a JPEG.
  - The server's 10 MB cap stays as the backstop.
- **The video cap is 50 MB,** lower than the BA's 100 MB (BR-PTS-229 allows the architect to lower it).
  - The files are now kept with the grant forever (see Consequences, disk).
  - Node 20's `requestTimeout` is 300 s, so 100 MB needs about 2.7 Mbit/s upstream for the whole send.
  - 50 MB holds about 30 s of an iPhone's default 1080p (HEVC), or about 20 to 25 s of 1080p H.264 from most Android phones. The
    form's hint says "under 30 seconds, not 4K".
  - Piece 0 confirms Hostinger takes 50 MB. If it doesn't, the cap drops to what does.
- **The 30-second limit is checked in the browser only:** it reads the video's length from its metadata before sending. The server
  can't read a length without ffmpeg, so it checks the size only. A video whose length can't be read is let through to the size
  check.
- **No transcoding and no resizing.** Each file is stored and sent back as it came, with its stored type. Helmet's `nosniff` is
  already on, and SVG and HTML are never accepted.
  - An iPhone MOV (HEVC) may not play in every desktop browser. The shared viewer (`PrivateFileViewer`) gets a "This video can't
    play here" message with a Download button. That fixes facility videos too.

### Data
- **New table `PointsRequestFile`**, made with `CREATE TABLE IF NOT EXISTS` in `server.ts`. Nothing is altered, so it works from
  any older schema (0009).

| Column | Meaning |
|---|---|
| `id` | `VARCHAR(36)`, the uuid: the stored file's stem and its id in every URL |
| `fileName` | `VARCHAR(64)`, uuid plus extension, as on disk. It never leaves the server |
| `requestId` | `VARCHAR(36) NOT NULL`, the request it came with |
| `teacherId` | `VARCHAR(36) NOT NULL`, the colleague (receiver) |
| `transactionId` | Null while the request owns it. Then the grant's id, set in the approve transaction |
| `kind`, `mime`, `size`, `name` | `ENUM('image','video')`, its type, bytes, and the phone's file name (120 characters, a title only) |
| `position`, `createdAt` | The order they were picked; when sent |
| `goneAt` | When the file was taken off the disk, for any reason. The row stays so screens can say "no longer available" |
| `removedByUserId`, `removedByName` | Set only by a take-down (BR-PTS-237). Never sent to anyone |

- Indexes: (`requestId`), (`transactionId`), (`teacherId`, `transactionId`), (`goneAt`).
- **A row is deleted only with its owner:** the request deleted by `purgeEndedRequests` (12 months, BR-PTS-206), or the grant
  removed.
- **Why a table and not a JSON column** like the facility and notice ones:
  - The file changes owner, and it can be gone while its row stays.
  - It is read from four places: My requests, To approve, the moments, and clean-up.
  - **A JSON column on `PointsTransaction` would leak.** `listTransactions` sends `getTableColumns(pointsTransactions)`, so a new
    column would reach the person's own history at once, against BR-PTS-234.
- `dbTableNotes.ts` gets a line. Re-dump `schema.sql` and run `npm run arch:gen`.

### Sending: all or nothing (BR-PTS-231)
- `POST /teachers/:teacherId/points/requests` takes multipart (a `data` JSON field plus `files`), or plain JSON as today.
  - Chain: `authMiddleware`, `ownTeacher()`, `pointsRequestFilesUpload`, `sendRequest`.
  - The gate runs before multer, so nobody else's upload ever reaches the disk.
- The checks are 0045's and 0049's unchanged, plus `requestFileProblem` (type, size per kind, count, one video).
- **The request row and its file rows go in one transaction.** That is the `lockedTransaction` of 0049 for a rule with a limit.
  For no limit, a plain `db.transaction` (today a bare insert).
  - The files are on disk before the lock. A deadlock retry inserts the same rows again, and no file work happens inside the
    retried function.
- **Any refusal or error discards the uploaded files,** so no request is made with some files missing.
  - Use `keepFilesOnlyIfSaved` and the `data` parsing (`formData`). Both move from `staffNoticesManage.controller.ts` into
    `privateUploads.service.ts` as their second use.
  - On the frontend, `sendForm` moves from `api/staffNotices.ts` into `api/client.ts`. Its XHR shows progress, and its errors
    carry the 409 body that `REQUEST_LIMIT` needs.

### Approving moves the owner
- Inside 0045's approve transaction, after `writeGrant`:
  `UPDATE PointsRequestFile SET transactionId = <grant id> WHERE requestId = ? AND transactionId IS NULL`.
- The grant and its files are one commit. Nothing else changes owner.
- Correcting the grant keeps the files. Removing it ends them (see Clean-up). A direct grant never has files (BR-PTS-240).

### Who may open a file
One pure rule, `fileAccess` in `pointsRequestFiles.logic.ts`, given facts the service gathers. It is unit-tested, and it is the one
copy for both routes. A file with `goneAt` set is 404 for everyone.

**Owned by the request** (BR-PTS-233):
1. The **receiver** gets 404, even as an admin or whole-school HR. They never learn of a request that isn't approved (0045).
2. The **requester** may open it.
3. **Anyone who may decide it** may open it (`pointsChangeRefusal` null, which covers admins).
4. **Whole-school HR** may open it, view only.
5. Anyone else gets 404.
6. **Rule A:** a withdrawn request's files are 404 for everyone, the requester included, from the moment it is withdrawn.

**Owned by the grant** (BR-PTS-241):
1. The grant must still exist and be this person's. Otherwise 404.
2. The **person** may open it.
3. **Those who may see their strengths** may open it: the route's `strengthsReader()` gate (anyone above them in the line,
   whole-school HR, admins).
4. **Nobody else.** That includes the requester after approval: BR-PTS-241 says "nobody else".

**"Works only for the person it was given to"** (BR-PTS-233) holds without a signed link. Every request is checked against the
signed-in viewer, so a copied URL opens nothing for anyone the rule refuses.

**What the replies send:** `files: [{ id, kind, size, name }]`, or `{ id, kind, gone: true }` for one that's gone. Never `fileName`,
`mime`, the path, or who removed it.
- On My requests, for the requester, while the request owns the file.
- On To approve rows.
- On each moment (`momentsOf` gains the grant's files).
- **No points history reply, the person's own or a manager's, gets files** (BR-PTS-234). The person's own reply stays as it is
  (exact keys tested).

### Endpoints
Every file route streams through `sendPrivateFile`, signed in and extension-less. The file is matched by stem, as
`getFacilityAttachment` does, and found in the table, never taken from the URL.

| Endpoint | Chain | Returns |
|---|---|---|
| `POST /teachers/:teacherId/points/requests` | `authMiddleware`, `ownTeacher()`, upload | As today: `{ id }`, or the refusals |
| `GET /points/requests/:id/files/:fileId` | `authMiddleware`; the request-owned rule in the handler (listed in `APPROVED_ANY_SIGNED_IN` with that reason, as the facility and notice files are) | The file; 404 for everything refused, so nobody learns a request exists |
| `GET /teachers/:teacherId/strengths/moments/:momentId/files/:fileId` | `authMiddleware`, `strengthsReader()`; the grant-owned rule in the handler | The file. `momentId` is the grant id the moments reply already sends |
| `POST /points/request-files/:fileId/remove` | `authMiddleware`, `wholeSchoolHr()` (admins pass); in the handler, 404 to the receiver of a file the request still owns | Take-down (BR-PTS-237): sets `goneAt` and who removed it, `WHERE goneAt IS NULL`, then deletes the file from disk. Done already: `{ ok: true }`. Goes in `MANAGER_ACTIONS` |

- **No other delete route.** Files can't be changed once sent (BR-PTS-236). To change them, the requester withdraws.
- **No access log.** These aren't pay, finance, appraisal or applicant records, and facility photos aren't logged either. A
  take-down records who removed the file on its row.
- **Bells unchanged.** A bell may give a count (BR-PTS-234). None is added now.

### Clean-up: by state, in the hourly job
Withdraw, decline, close and removing a grant **don't touch files themselves.** Where a file must end at once, the access rule
already refuses it: a withdrawn request (rule A below), and a removed grant (grant-owned rule 1). The hourly run then takes it off
the disk. Ends that fall due later (30 days) happen at the first run after they're due.
**An approved request's files have no time limit** (the user, 2026-12-23, Q42: "Forever"). They last as long as the grant, and
so the moment, exists. They end earlier only when the receiver leaves (state 3), when HR takes one down, or when the grant is
removed.

The hourly `startPointsRequestsCleanup` (0045 piece 4) runs `endRequestFiles(now)` after `closeLeaversRequests` and before
`purgeEndedRequests`. Each file that should be gone gets `goneAt`, then comes off disk:

| # | State | When (BR-PTS-238, 239, 241) |
|---|---|---|
| 1 | Request-owned, request `WITHDRAWN` | At once (the next run; and the file route refuses a withdrawn request's files at once, rule A below) |
| 2 | Request-owned, request `DECLINED` or `CLOSED` | 30 days after `endedAt` (Malaysian day) |
| 3 | Grant-owned, receiver has left | 30 days after their Last Working Day (BR-PTS-239; the BA to confirm it still holds under "Forever") |
| 4 | Grant-owned, grant removed | Row deleted, file off disk, at the next run (the moment is gone already) |
| 5 | Request-owned, request row gone (the 12-month purge) | Row deleted |
| 6 | File on disk with no row, or whose row is `goneAt`, more than 24 hours old | Deleted: a crashed send, a failed discard, or a failed `rm` |

- Rule A (in `fileAccess`) makes "withdrawn: deleted at once" hold for every reader from that moment. The disk catches up
  within the hour.
- 1 to 5 are found by a plain read. Then **each is changed by id with its state checked again in the same statement.** For example,
  1 and 2 use `AND transactionId IS NULL AND EXISTS (the request in that status, ended before …)`, and 4 uses
  `AND NOT EXISTS (the grant)`.
  - So an approval that commits between the read and the write keeps its files.
  - The file comes off disk only when that row changed (`affectedRows = 1`). A failed `rm` is logged, and 6 retries it.
- 3 reads `resignedAt` with the one rule `isCurrentStaff` / `malaysiaDate`, never its own date maths.
- Each run also logs the bytes still kept (`SUM(size)` where `goneAt` is null), so growth shows in the server log.
- A removed grant also stops being a moment at once (BR-PTS-187), so its files can't be reached from any screen before the run
  (BR-PTS-241 "deleted at once").

### Where it shows (the designer specifies it first)
- **Request form** (`RequestPointsPage.tsx`):
  - an `AttachmentPicker` under "What you saw", taking the camera or the phone's files;
  - the one line about children and who can see the files, shown only once a file is added (BR-PTS-232);
  - Send shows "Uploading 42%…" (`sendingLabel`), and nothing else can be sent while it uploads;
  - files aren't kept in the saved draft, and the unload warning also covers picked files.
- **My requests** and **To approve** (`ReviewRequestModal`): `PrivateAttachments` with cache key `['points-request-file', requestId]`.
  Whole-school HR gets Remove in the viewer, with a `ConfirmDialog`.
- **My strengths' moments**, and the staff record's Strengths section, which reads the same moments: `PrivateAttachments` with
  `['strength-moment-file', teacherId, momentId]`. Remove is for whole-school HR. A gone file shows "no longer available".
- After a take-down: invalidate the moments, My requests and `['points-hr', 'requests']`.
- A video loads only when opened, as today. Every place keeps the phone width.

## Build order
Each piece is reviewed, tested and committed alone, and all are released together. Pieces 1 to 5 show nobody anything new.

| # | Piece |
|---|---|
| 0 | **Confirm Hostinger takes the upload** on the test site: a 50 MB multipart send to the facility route (`curl -i`), noting any 413 or time-out. The architect writes the result into SECURITY.md's hosting traps. If it fails, the video cap drops to what goes through |
| 1 | **Shared plumbing, no change in behaviour:** `formData` and `keepFilesOnlyIfSaved` into `privateUploads.service.ts`; `sendForm` into `api/client.ts`; the viewer's "can't play here" fallback |
| 2 | **Table and sending:** migration, `schema.sql`, `dbTableNotes.ts`, limits, the upload on send, discard on every refusal. `arch:gen` |
| 3 | **Request-owned access:** `fileAccess`, the request file route, `files` on My requests and To approve |
| 4 | **The grant owns them:** the owner move in approve, `files` on moments, the moment file route |
| 5 | **Ending:** `endRequestFiles` in the hourly job, and the take-down route |
| 6 | **Screens:** form, My requests, To approve, moments, Remove |

## Tests
- **Unit**
  - `fileAccess`: every row above, the receiver first, withdrawn, gone.
  - `requestFileProblem`: count, one video, size per kind, type.
  - The state table's dates: 30 days after a decline or close, 30 days after the Last Working Day, all in Malaysian days.
  - Parity of the browser limits.
- **Integration**
  - A refused send (limit, `CAN_GRANT`, too big, wrong type, two videos) leaves no file on disk and no row.
  - A send with files stores both, in order.
  - Two sends at once with one left under the limit store one request and one set of files.
  - Approve moves every file to the grant in the same commit. Correcting the grant keeps them.
  - The moments reply carries them. The person's own and a manager's history replies have exactly their old keys.
  - Each state from 1 to 6 ends its file, on its day and not the day before. A waiting request's files, and a live grant's files
    of any age, are kept (no time limit, Q42).
  - The browser limits: a shrunk photo, a GIF left as it is, a video over 30 s or 50 MB refused before sending.
  - A take-down sets `goneAt` and the remover, the file is off disk, and the moment and My requests show it gone without the
    remover.
  - Paths: the file id is matched only against the table, so `..` or another request's id gives 404. The URL without an extension
    works.
- **Security matrix** rows for the file routes and the take-down:
  - requester: 200 while the request owns the file (not withdrawn); 404 after approval;
  - decider and whole-school HR: 200 while the request owns it;
  - receiver who is an admin: 404 before approval, 200 on the moment after;
  - a manager above the receiver: 200 on the moment;
  - unrelated teacher: 404 (request route) and 403 (moment route and take-down, the gates);
  - anyone, once gone: 404;
  - take-down by the receiver of a waiting request who is whole-school HR: 404.
  - `securityPolicy.ts` gets the request file route's reason.
- **Prove it fails** (the riskiest two):
  1. **The receiver can never open a file the request still owns, even as an admin.** Break rule 1 and the test must go red.
  2. **Clean-up never ends a waiting request's file, or a live grant's file while its receiver is still on staff,** including an approval committed
     between its read and its write. Drop the re-check in the statement and the test must go red.
- **Test Catalog** entries for each new test file (the tester's).

## Consequences
- The person, and those who see their strengths, see photos a colleague took, often with children, for as long as the grant
  exists. The school's parent consent for photos must cover it (Q41, PDPA ⚠; the school's own action). A child who has left stays
  in those files unless HR takes one down (BR-PTS-237).
- **Disk grows without end ("Forever").** Each approved request keeps at most about 52 MB: two shrunk photos of about 1 MB, and
  one video of up to 50 MB. Estimates for a school of about 30 staff with 40 approved requests with files a month:

  | | Each request | A month | A year |
  |---|---|---|---|
  | Worst case (every request at the caps) | 52 MB | about 2 GB | about 25 GB |
  | Likely (photos mostly, a video on 1 in 3) | about 17 MB | about 0.7 GB | about 8 GB |
  | Without shrinking and at 100 MB | 120 MB | about 4.8 GB | about 58 GB |

  - Unapproved files end within 30 days, so they add little.
  - **Hostinger's disk is a real concern over a few years.** The plan's quota isn't recorded anywhere here, and it is shared with
    the database and with every deploy's build folder. Check it in hPanel.
  - Shrinking photos and the 50 MB video cap are the cheap measures, and both are in this plan. The hourly log of kept bytes shows
    growth.
  - Transcoding videos would cut most of the rest. It is left out (ffmpeg on shared hosting).
  - Record "files kept forever, growth unbounded" in KNOWN-DEBT.md when this is built, with a size at which to revisit, e.g.
    half the plan's free disk.
- A file due to end after 30 days can still be opened, by its usual readers only, until the next hourly run. A
  withdrawn request's and a removed grant's files end for every reader at once.
- A declined or closed request's files have no screen for HR (BR-PTS-180), so a take-down there needs the database. They end
  within 30 days anyway.
- A lost answer after a slow upload, sent again, makes a second request with its own files (no idempotency key, unlike 0047). The
  limit still counts it, and the requester can withdraw it.
- A grant whose rule has no core values makes no moment, so its files are seen by nobody until they end (BR-PTS-241).

## Alternatives rejected
- **A JSON `attachments` column on `PointsRequest`, then copied onto `PointsTransaction`.** It would leak into the history
  (`getTableColumns`), keep two copies, and have no place for "gone, by whom".
- **Uploading files first, then sending the request with their ids.** Every file not sent on would be an orphan, and BR-PTS-231's
  "all or nothing" would need its own bookkeeping.
- **Ending files at each status change.** That is five code paths, each able to forget, and each racing the others. One
  state-based run is one copy.
- **Transcoding or shrinking videos on the server.** It needs ffmpeg, CPU and time on shared hosting. A size cap, the browser's
  length check and the "can't play here, download" fallback cover it.
- **A signed link like 0038.** The browser fetches these with the session (`fetchPrivateFile`), and every fetch is checked against
  the viewer. No device without a sign-in needs them.
- **The public `UPLOAD_ROOT`.** It is public, and on production still inside the app folder, so files would vanish on deploy.
