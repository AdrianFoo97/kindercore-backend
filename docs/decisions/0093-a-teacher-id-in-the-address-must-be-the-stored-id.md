# 0093. A teacher id in the address must be the stored id: one check after sign-in answers 404 for any other spelling

- **Status:** Proposed 2026-12-31 (the main session, from the diff review and the code review; design by the architect).
  Not built. Extends 0001, 0002 and 0042. The local fixes through `services/storedTeacherId.service.ts` (career,
  medical claims, planner) stay as defence in depth.
- **Recorded:** 2026-12-31

## Context
`Teacher.id` and `User.id` are `VARCHAR(191)` (`database/setup_full.sql`, `setup.sql`; Drizzle declares 36) in
`utf8mb4_unicode_ci`, which ignores case and trailing spaces. JavaScript's `===` does not. So
`/api/teachers/<OWN-ID-IN-CAPITALS>/…` finds the caller's own row in MySQL, while every JS check that compares
`req.user.teacherId` with the raw path id says "not own".

The dangerous direction is a refusal of one's own record that no longer fires:
- one's own position or career step (fixed locally);
- one's own medical limit and claims (fixed locally);
- granting oneself points (`pointsTargetOf` returns the spelled id, and `pointsRefusalOf`'s `'own'` compares it);
- one's own pay incentives (`refusedAsOwn` → `ownIncentiveRefusal(req.user.teacherId, req.params.teacherId)`);
- everything on `isOwnTeacher` (`middlewares/auth.middleware.ts`), and the self branch of `teamRule`
  (`teamAccess.middleware.ts`), which fails closed but differently.

A write made with the spelled id also stores that spelling (`teacherId` columns without foreign keys), so later string
comparisons of stored values drift too.

Fixing each comparison is a list that is never finished.

## Decision
**One middleware, `storedTeacherParam(name = 'teacherId')`** (`middlewares/storedTeacherParam.middleware.ts`), placed
immediately after `authMiddleware` in every route chain whose path names a teacher.
1. It reads `req.params[name]` and looks it up with `storedTeacherId(spelled)` (one primary-key read).
2. When the result `!== spelled` (another spelling, or no such record), it answers **404 "This staff member is no longer
   there."** and no gate or handler runs.
3. Otherwise it calls `next()`. Every later check, and the handler, then sees exactly the stored id.

It goes after `authMiddleware`, not in `router.param`:
- A `router.param` callback runs before the route's own middleware, so an unsigned caller would get a database read and
  a 404 instead of 401. That tells them which ids exist.
- After sign-in, a signed-in caller can still tell an unknown id (404) from a colleague they may not see (403). Teacher ids
  are UUIDs that staff screens already show colleagues (Nominate, Leaderboard), so this is accepted.

**Routes (from the code; `:teacherId` unless noted):**
| Router file | Paths |
|---|---|
| `allowance.routes.ts` | `GET`, `PUT /teachers/:teacherId/allowances` |
| `career.routes.ts` | `GET`, `POST /teachers/:teacherId/career` |
| `career-missions.routes.ts` | `GET /teachers/:teacherId/career-page`; `PUT …/missions/:missionId/progress`, `…/target` |
| `medicalClaims.routes.ts` | `GET /teachers/:teacherId/medical-benefit`; `/medical-claims/staff/:teacherId` and its `/room`, `/limit`, `/claims`, `/claims/:claimId` (patch, delete), `/paid`, `/not-paid`, `/history`, `/files/:fileId` (11) |
| `pay-pools.routes.ts` | `GET /teachers/:teacherId/pay-pools` |
| `payIncentives.routes.ts` | `GET /teachers/:teacherId/pay-incentives`; `PUT …/training`, `…/tier` |
| `personalTasks.routes.ts` | `GET`, `POST /teachers/:teacherId/personal-tasks`; `PATCH`, `DELETE …/:taskId` |
| `planner.routes.ts` | `PUT`, `DELETE /teachers/:id` (mounted at `/planner`), so `storedTeacherParam('id')` |
| `points.routes.ts` | every `/teachers/:teacherId/…` points, strengths, moments, rewards, requests and receipts route (20), and `GET /points/board-photos/:teacherId/:photoId/:exp/:sig` |
| `salary.routes.ts` | `GET /salary/teachers/:teacherId`; `GET`, `POST …/seniority` |
| `sop-observations.routes.ts` | `GET /teachers/:teacherId/training`; `POST …/training/:observationId/trained` |
| `staff-onboarding.routes.ts` | `GET /staff-onboarding/:teacherId`; `/teachers/:teacherId/onboarding/{tick,mark-all,update-steps,complete,start}`; `…/my-onboarding` and `…/my-onboarding/tick` (8) |
| `staff-timetable.routes.ts` | `GET /teachers/:teacherId/timetable`, `…/team`, `…/shadowing`; `PUT /staff-shadowing/:teacherId` |
| `teacher-appraisals.routes.ts` | `GET`, `POST /teachers/:teacherId/appraisals` |

That is 66 `:teacherId` routes plus the planner's two `:id` routes.

**Guard.** A unit test over the generated architecture, like `tests/unit/security.publicEndpoints.test.ts`, fails when
an endpoint whose path has `:teacherId`, or the planner's `/teachers/:id`, lacks `storedTeacherParam` straight after
`authMiddleware`. So a new route can't skip it. It needs `npm run arch:gen` after the routes change.

**Access logging is unaffected.** `logSensitiveAccess` runs after the gate, so a refused spelling reads nothing and logs
nothing. Valid requests log as before, now always under the stored id.

**The caller's own id is the stored one too** (code review, 2026-12-31). This side of every comparison must also be
exact:
- `authMiddleware` sets `req.user.teacherId` from the joined `Teacher.id`, never the raw `User.teacherId` column. An
  account linked with a mis-spelled id would otherwise never equal the stored id in the address.
- The user-to-teacher link endpoint (`PATCH /auth/users/:id/teacher`, `updateUserTeacher`) resolves the id with
  `storedTeacherId` and saves the stored one. An unknown id is refused, as today.

**The board-photo route** (`GET /points/board-photos/:teacherId/:photoId/:exp/:sig`) keeps the check after
`authMiddleware`, like the others:
- one read per photo, for a list of up to about 15;
- a signed-in caller can tell a removed person (404 from this check) from a bad signature (403 from `boardPhotoLink()`).

Both are accepted.

**User ids.** `User.id` has the same collation.
- The `/auth/users/:id` routes are admin-only (`adminMiddleware`). Only one of them compares with the caller:
  `deleteUser`'s "Cannot delete your own account" (`id === req.user!.id`, `auth.controller.ts`).
  - With the id in capitals that guard doesn't fire. For an `ADMIN` the next check (`ADMIN` deletes only `USER`) still
    refuses. A `SUPERADMIN` can delete their own account.
  - The fix is local: compare `target.id` (the stored row's id) with `req.user!.id` after the lookup.
- No router-level check for user ids. There is one comparison, on admin-only routes. The SECURITY.md rule covers any new
  one.

**Ids in a request body** (a colleague, a reports-to person, a shadowed person) aren't covered by this middleware. The
SECURITY.md rule applies to them: resolve to the stored id before comparing or saving. Which ones compare with the caller
is for the builder and the security auditor to check: the points request's colleague, `reportsToTeacherId`, and the
shadowing `who`.

## Consequences
- One primary-key read more on each of those 68 routes. This is accepted.
- Many handlers already load the teacher row. They could read it from the middleware later, but that's left out for now.
- Every check after the middleware can trust `req.params.teacherId` as stored. That covers `isOwnTeacher`, `teamRule`'s
  self branch, `pointsTargetOf`, `refusedAsOwn` and `ownIncentiveRefusal`, with no change to them.
- A link with the wrong case, typed by hand, now gets 404. No screen builds one: the frontend uses ids from the server.
- Tests:
  - integration: own id in capitals on points grant, pay incentives, medical limit and a planner position change gives
    404; trailing space gives 404; the stored id behaves as before; an unsigned caller with a capitalised id gets 401,
    not 404;
  - unit: the route guard above;
  - the `deleteUser` own-account case.

## Alternatives rejected
- **`router.param('teacherId', …)`.** It runs before `authMiddleware` (above).
- **Rewriting the param to the stored spelling and carrying on.** It hides odd addresses rather than refusing them, and
  Express doesn't promise that a changed `req.params` reaches later layers.
- **A binary collation on `Teacher.id` / `User.id`.** It would mean a schema change on every table that holds these ids
  and on their joins, on live data. That is a separate, larger change.
- **Fixing each comparison.** This is what was done so far, and it missed points, pay incentives and `isOwnTeacher`.
