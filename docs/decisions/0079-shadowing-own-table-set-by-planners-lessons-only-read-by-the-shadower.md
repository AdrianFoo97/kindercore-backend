# 0079. Shadowing: its own table of pairs, set through one gate by planners or whole-school HR, read only by the two people, and only the other person's published lessons

- **Status:** Accepted 2026-12-31: built on `dev` 2026-12-30, not yet committed or released (the main session, with the user's go-ahead to decide overnight). Was Proposed (the user, 2026-12-30: "each user can see their own timetable. but there are some staff may be shadowing
  other staff, e.g. assistant teacher. need a function for them to be able to see the shadowing staff". Their answers: it is
  set by planners and whole-school HR; it lasts until removed; lessons only; side by side; up to 3 people per shadower; the
  shadowed person sees who shadows them. Rules: `requirements/operations-planner.md` §14, BR-PLAN-130 to 147. Design by the
  architect 2026-12-30; not built).
  - Follows 0002, 0010 (staff read the published snapshot), 0034, 0041, 0051 and 0067.
  - **Supersedes 0026 in part, for this case only:** shadowing gets one named either-or gate.
- **Recorded:** 2026-12-30

## Context
A staff member's Timetable "Mine" shows only their own blocks (`timetableOf` → pure `myTimetable` in
`services/planner/staffTimetable.service.ts` / `staffTimetable.logic.ts`, `GET /api/teachers/:teacherId/timetable`,
`selfOrLineManager()`). An assistant teacher (A) who follows a lead teacher's (B's) day can see it only through By class, one
class at a time.

B's published blocks hold more than lessons:
- tasks;
- lunch, which is stored as task blocks (ADR 0053).

B's personal tasks are in `PersonalTask` (ADR 0033). The user wants A to see only B's lessons. Every lesson is already shared
with all staff through By class (`GET /api/timetable/classes/:classId`). So the new information is who shadows whom, and the
new view must not leak B's tasks, breaks or personal tasks.

HR sets shadowing on the staff record, and planners set it in the Planner (BR-PLAN-132). The user chose "planners and
whole-school HR". Neither group's gate covers the other. Gates name one function each (0026, followed by 0034). The one
exception today is `plannerOrHr()` on `PUT /api/planner/teachers/:id` (ADR 0034, 0051).

## Decision
- **Its own table, many-to-many:** `StaffShadow`.
  - Columns: `id`, `teacherId` (A, who shadows), `shadowedTeacherId` (B), `createdAt`, `createdByUserId`, `createdByName`.
  - Indexes: `UNIQUE (teacherId, shadowedTeacherId)`, plus an index on `shadowedTeacherId` for the "Shadowed by" read.
  - No dates: a link lasts until removed or until someone leaves.
  - No foreign keys, like `PersonalTask`. `Teacher` rows are never deleted, and the ids are checked on write.
  - Not a `Teacher` column, and never in a staff-record schema or in `PUT /api/planner/teachers/:id`.
  - Changing A's or B's branches never touches the table (BR-PLAN-135).
- **The rules, pure, in `services/planner/shadowing.logic.ts`:** `MAX_SHADOWED = 3` and `shadowProblem`. It refuses:
  - A themselves;
  - the same person twice;
  - someone who isn't current staff (`isCurrentStaff`);
  - a list of more than 3, with the words "⟨A⟩ already shadows 3 people. Remove one first." (BR-PLAN-133).

  Other rules:
  - Any number of people may shadow B.
  - Shadowing isn't passed on: if A shadows B, A never sees whom B shadows.
  - Two people may shadow each other.
  - Being off in Staff to plan (`excludeFromPlanner`) plays no part (BR-PLAN-147).
- **One gate for both ways in, `shadowingSetter()`, in `middlewares/teamAccess.middleware.ts`.** It lets in:
  - admins;
  - anyone holding `PLAN_TIMETABLE_VIEW`;
  - whole-school HR (`isWholeSchoolHr(req)`, the one copy of that test).

  It is the user's explicit choice (2026-12-30). It is a named gate for this one case, not a general `requireAnyView`. Every
  other route keeps one function per gate (0026). The static check's gate list (`security.accessRules`) must learn it.
- **One pair of endpoints**, used by both the Planner's Details → Teachers and HR's staff record (BR-PLAN-132). Both are
  `authMiddleware` → `shadowingSetter()`:
  - `GET /api/staff-shadowing` returns `[{ teacherId, shadowed: [{ teacherId, addedByName, addedAt }] }]`. Only links where
    both people are current staff are included. It sends ids, not names: the screens already have every name.
  - `PUT /api/staff-shadowing/:teacherId` with `{ shadowedTeacherIds }`, the final list:
    - It runs in `lockedTransaction` + `retryOnDeadlock`. It locks A's `Teacher` row `FOR UPDATE`, checks with
      `shadowProblem`, then deletes the links no longer listed and inserts the new ones.
    - A kept link keeps its "added by" stamp. Removed links aren't kept (BR-PLAN-145).
    - It is refused with the reason (400 / 409), never trimmed.
  - View Staff App can't write (ADR 0067).
- **One Save, two requests, the record first.** This holds on the staff record's Edit page and in Details → Teachers. Both
  send the record (`PUT /api/planner/teachers/:id`), then, only if Shadowing changed, `PUT /api/staff-shadowing/:teacherId`.
  - The record goes first because it is what the page is for, and its server checks are wider. A record that sets a Last
    Working Day in the past also makes the shadowing save refuse with that reason, rather than save a link that has already
    ended.
  - **The record is refused:** stop there. Shadowing isn't sent, and the form shows the record's error as today.
  - **The record saves but Shadowing is refused:**
    - The page stays open and does not close or move on.
    - The record's queries are refreshed, and the form takes the saved record as its new starting point.
    - Shadowing keeps what was picked, and the error reads "⟨Name⟩'s details were saved. Shadowing wasn't: ⟨server's
      words⟩", where the form puts its errors.
    - Save stays on. Pressing it again sends only what still differs, which is now only Shadowing.
  - **Both save:** the usual toast ("⟨Name⟩ updated").
  - Nothing is rolled back across the two requests, so a half-save is always named on screen, never silent.
- **A is told once, after the commit:** a new notification kind, `SHADOW_ADDED`, in `notifications.logic.ts` (one function,
  mutable like every kind).
  - It goes to A, for each newly added B only: "You can now see ⟨B⟩'s lessons on your Timetable." Tapping it opens Mine.
  - Nobody is told when a link is removed, and B is never told (BR-PLAN-141).
  - The frontend's `NOTIFICATION_REFRESHES` gets `SHADOW_ADDED: [['staff-timetable']]`.
- **The two people's own read:** `GET /api/teachers/:teacherId/timetable/shadowing`, `authMiddleware` → `ownTeacher()`.
  - In View Staff App the admin is that person (ADR 0067), and the read is logged as `VIEW_AS`.
  - Managers, planners and HR get nothing here. My team shows a person's own day only (BR-PLAN-139).
  - The reply is
    `{ people: [{ teacherId, name, color, photo, lessons: [{ dayOfWeek, startMinute, durationMinutes, title, color, classId, className, branchName }] }], shadowedBy: [{ teacherId, name }] }`,
    each list A to Z:
    - `people` is the colleagues the caller shadows. `color` is their staff colour (`Teacher.color`), for `StaffAvatar`'s
      initial.
    - `photo: BoardPhoto | null` comes from `withColleaguePhotos(people, req.user.id, now)` in `boardPhotos.service.ts`, the
      one copy of "whose photo, which version, which link". The link is the same viewer-bound one (`boardPhotoUrl`, purpose
      `board-photo`), loaded through the unchanged `boardPhotoLink()` route. That follows 0074, where a reply that lists a
      colleague hands out their link. It needs no new route and no change to 0074.
    - `shadowedBy` is who shadows the caller, for B's "Shadowed by" line (BR-PLAN-140), as ids and names only. The line has
      no avatars, so it gets no colour or photo.
  - The lessons come from pure `shadowLessons` in `staffTimetable.logic.ts`, built on `myTimetable`:
    - It keeps only blocks with no `taskId`, so lunch and every task are out.
    - It copies the listed fields by name, never with a spread, so a field added to `MyBlock` later can't leak.
    - It never reads `PersonalTask`, and never sends B's working hours or branch list (BR-PLAN-136).
    - The lessons are read only from `publishedTimetables()` (status `published`). Drafts, scheduled timetables before their
      day and the working copy are never read (BR-PLAN-137).
  - No branch rule: B's lessons at every branch, each labelled with its branch (BR-PLAN-135).
- **Leaving:** a link counts only while both people pass `isCurrentStaff` (`services/staffAccess.service.ts`, on `hasLeft`).
  That is the same "from the day after the Last Working Day, Malaysia time" boundary the Planner uses (BR-PLAN-61), and a
  removed record also fails it.
  - Every read skips a link that fails the check: both GETs, and the PUT's count of 3.
  - The row is kept, so a Last Working Day cleared or moved later brings the link back. There is no clean-up job.
- **Freshness:** the browser key is `['staff-timetable', teacherId, 'shadowing']`, built by `staffShadowingKey` in the frontend's
  `api/staffTimetable.ts`, on the `CALM` tier.
  - It sits under `['staff-timetable']`, so the `TIMETABLE_PUBLISHED` bell, `SHADOW_ADDED` and `invalidateTaskData` refresh
    it along with Mine.
  - The setters' list is `['staff-shadowing']`. A save invalidates it and `['staff-timetable']`.

## Consequences
- Placeholders can't be shadowed. They have their own table (`PlaceholderTeacher`), so their lessons show only in By class,
  unnamed.
- If B works at a branch A doesn't, that branch's publish bell doesn't reach A. A's view catches up on the `CALM` timer or when
  the app comes back.
- HR in charge of only part of the staff (team HR without Whole-school HR) can't set it. The user chose whole-school HR.
- A leaver's links come back if their leaving is undone after the day has passed, because the rows are kept. Ended links are
  not deleted.
- `ownTeacher()`'s 403 wording says "change". Only the person ever calls this read, so nobody sees it.
- New table: `dbTableNotes.ts`, `schema.sql` re-dump and `arch:gen`. The new self route needs a `securityPolicy.ts` reason
  that names Operation. The new gate needs adding to `security.accessRules`' gate list.

## Rejected
- **A `Teacher.shadowsTeacherId` column.** It allows one person only, and sits on HR's record.
- **Filtering on the screen.** The browser would receive the tasks, breaks and personal tasks it promises not to show.
- **`selfOrLineManager()` on the read, like Mine.** It would send who shadows whom to planners, HR and managers, and no screen
  shows them that.
- **Two endpoints, a planner one and an HR one.** That is two copies of the same write and its checks.
- **Shadowing inside `PUT /api/planner/teachers/:id`, for one atomic save.** Its gate (`plannerOrHr()`) admits team-only HR,
  so the route would need a second, per-field access rule, and the links would join a staff-record schema.
- **Shadowing first, then the record.** If the record were then refused, the links would be saved while the page shows an
  error about something else.
- **A general `requireAnyView(…)`.** Still rejected (0026): a gate named for this one rule keeps the either-or in one place.
- **A new "Set shadowing" function.** Nobody asked for it, and the school would have one more thing to grant.
- **Dates on a link.** The user chose "until removed".
- **Deleting a leaver's links with a job.** It needs a job and a delete for no visible difference, and undoing a leaving
  could no longer bring the link back.
