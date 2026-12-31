# 0085. Only an Admin grants access: a position's access role, and one's own position, included

- **Status:** Accepted (the main session, 2026-12-31, as the fix for the full security audit's finding 4). Built in 1.270.1
  on `dev`: the position's role, and one's own position in `updateTeacher` and the three career routes. Not yet committed
  or released. **For the user to confirm:** the residual in Consequences (HR places other people on positions,
  and so gives them a position's role). It is how the app already works. Extends 0002.
- **Recorded:** 2026-12-31

## Context
0002 gives a person their own roles (`UserAuthRole`) plus their position's role (`Position.authRoleId`), merged in
`rolesHeldBy`. Granting roles directly (`PUT /api/auth/users/:id/auth-roles`) and editing roles (`/api/auth-roles`) were
admin only, which is the threat model's I6. Two other writes also grant access, and neither needed an admin:
- **A position's role:** `PUT /api/salary/positions/:positionId` is `hrWithPay()`. Its schema takes `authRoleId`, and
  `accessRoleProblem` checks only that the role exists. HR with pay access could put `builtin:PRINCIPAL` (every module and
  function) on their own position (audit finding 4, high).
- **One's own position:** whole-school HR can edit their own staff record (their scope is everyone, themselves included). So
  they could move themselves onto a position that already gives a stronger role, through `PUT /api/planner/teachers/:id` or
  the career routes, which copy the latest career step onto `Teacher.positionId`.

## Decision
- **Only an Admin grants access (I6).** That covers:
  - roles and their contents;
  - who holds a role;
  - which role a position gives;
  - the caller's own position.
- **A position's role.** `upsertPosition` refuses (403) a non-admin who changes `authRoleId`: a different value, `null` for
  one that has a role, or a new position created with one. Leaving the field out, or sending it as stored, is not a change, so
  HR still edits a position's name, pay band and the rest. The route keeps `hrWithPay()`. The frontend's `PositionEditPage`
  locks the field for non-admins and doesn't send it.
- **One's own position.** Nobody but an Admin changes their own `Teacher.positionId`. The one check is
  `ownPositionRefusal(req, teacherId, current, next)` in `controllers/staffRecordAccess.ts`, which answers 403. Every route
  that writes `Teacher.positionId` for an existing record calls it, with `next` being the position the person ends up on:
  - `PUT /api/planner/teachers/:id` (`updateTeacher`): before every field rule except the medical own-limit check, which runs
    first;
  - the career routes, which copy the latest career step (by `createdAt`, newest first) onto the staff record:
    - `POST /api/teachers/:teacherId/career`;
    - `PUT /api/career/:id`;
    - `DELETE /api/career/:id` (back to the step before it, or no position).

    `PUT` and `DELETE` check the resulting latest step against the staff record's current position (`staffPositionOf`,
    `career.controller.ts`), never against the edited step's own old value.
- **HR places other people.** A non-admin may still set someone else's position, on create or edit, within their existing
  gates (HR scope, pay access). It is HR's everyday work, and the role comes with the position the Admin set up.
- **Any new route that writes `UserAuthRole`, a role's modules or functions, `Position.authRoleId` or `Teacher.positionId`
  keeps I6**, and gets a case in `security.positionAccessRole.test.ts` (a role or a position's role) or
  `security.ownPosition.test.ts` (one's own position). The rules for each write are in `SECURITY.md`,
  "Only an Admin grants access (I6)".

## Consequences
- HR with pay access can no longer give anyone, themselves included, a role the Admin didn't put on a position.
- **Residual, for the user to confirm:** HR can still raise a colleague's access by moving them onto a position whose role is
  stronger, for example a friend onto Principal. The move is visible on the staff record and in career history. Today it
  leaves no separate log entry, and nobody is told. If this matters, the next step is a log entry and a bell for the person
  and the admins on every position change. Alternatively, a move onto a position with a role could need an admin.
- Admins are exempt from the own-position rule. An admin's rights come from the account's role (`isAdminRole`), not from
  a position.
- Every place that writes a position must remember the check. Today that is four routes, in two controllers.
- **Not covered:** this record is about access only. HR with pay access can still change their own level and pay fields,
  through a career step or the staff record. Whether that needs its own rule is an open question (`KNOWN-DEBT.md`).

## Alternatives rejected
- **Drop `authRoleId` from `PUT /api/salary/positions/:positionId` and give it its own admin-only route.** This is cleaner,
  but it changes the Settings page's single save into two requests. Refusing only a real change keeps one request, and the
  same field on the same page simply locks.
- **Make every position change admin-only.** It would close the residual, but it takes everyday HR work (hiring, promotions)
  away from HR and puts it on admins.
- **Strip the caller's own position change silently.** That would be a silent change to what they sent, against the
  project's rule. A 403 says why.
