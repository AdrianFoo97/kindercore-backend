# 0087. No personal Home icon: the icon routes and set are removed and `User.profileIcon` is dropped at start-up

- **Status:** Accepted 2026-12-31 (the user: "nevermind, remove the select favourite icon function, and no need this
  icon"; design by the architect, 2026-12-31). Built on `dev` in 1.270.2, not yet committed or released. Requirement
  `requirements/staff-records.md` §19 (retired), BR-STAFF-71 to 73, AC-STAFF-56, 57. **Supersedes 0078.**
- **Recorded:** 2026-12-31

## Context
0078 let each staff member pick a favourite icon for their Home identity card: `User.profileIcon`, a key from a fixed set
(`services/profileIcon.logic.ts`, mirrored by the frontend's `constants/favouriteIcons.ts`), read and written through
`GET` / `PUT /api/auth/me/icon`. It was released in 1.269.0 and is on production. The user has dropped it: My Profile has
no icon row, and Home shows no personal or decorative icon (BR-STAFF-71, 72). The picks already made are not used and
need not be kept (BR-STAFF-73, following the PDPA retention principle). On `dev`, 1 of 7 accounts had one.

## Decision
- **Removed in one release, backend and frontend together:**
  - backend: the two `/api/auth/me/icon` routes, `getMyIcon` / `putMyIcon` (`controllers/profilePhoto.controller.ts`),
    `services/profileIcon.logic.ts`, `profileIcon` in `db/schema.ts`, and their entries in `tests/securityPolicy.ts`
    and `security.accessRules.test.ts` (whose "nothing stale" check needs the route and its entry to go together);
  - frontend: `pages/profile/FavouriteIconRow.tsx`, `constants/favouriteIcons.ts`, `fetchMyIcon` / `saveMyIcon`,
    `MY_ICON_KEY` / `useMyIcon` (`components/common/MyAvatar.tsx`), and the `icon` path from `TeacherHomePage` to
    `IdentityHero`.
- **The column is dropped, not left unused.** `runMigrations()` in `server.ts` runs
  `ALTER TABLE User DROP COLUMN profileIcon` once per start, inside a `try`. It ignores only
  `ER_CANT_DROP_FIELD_OR_KEY` (1091, already gone) and logs any other error. `DROP COLUMN IF EXISTS` isn't used because
  MySQL 8 (local) refuses it, although MariaDB accepts it. The `ADD COLUMN profileIcon` line is removed from the start-up
  list, so a start never adds the column and then drops it again. There's no manual SQL: test and production drop it on
  the deploy's restart. The step's comment in `server.ts` points to this record (ADR 0087).
- **A rollback re-adds an empty column.** Every release from 1.269.0 until this one has `ADD COLUMN profileIcon` in its start-up
  list (idempotent), and requests wait until start-up has finished. So the old code puts the column back, empty, before
  its whole-row `User` reads (`db.select().from(users)`, e.g. sign-in) run. The picks themselves don't come back.

## Consequences
- The data the business no longer needs is deleted, and no route accepts it.
- An old browser tab still running the previous bundle is harmless. Its `GET /me/icon` gets a 404 and Home falls back
  (`retry: false`), and its My Profile row fails to save with an error.
- **Caveat (code review):** the safety above assumes one process at a time. If a Hostinger deploy ever overlapped the old
  and new processes, the old one's whole-row `User` reads, sign-in included, would fail with "Unknown column" from the
  moment the new one dropped the column until the old one exits. Nobody has checked whether Hostinger's Node.js hosting
  can overlap them. If it can, the window is only that overlap, and it closes by itself. Watch the first production
  deploy's sign-ins. The same applies to any future column drop.
- Any later column drop should follow the same steps: remove the column from the schema and the start-up `ADD` list in
  the same release, use a guarded `DROP` that ignores only 1091, and rely on the old release's `ADD` for rollback.

## Alternatives rejected
- **Stop using the column and drop it a release later.** That's safer during an overlap, but it keeps personal data with
  no purpose for longer (BR-STAFF-73). A rollback is already covered.
- **Keep the routes and hide only the screens.** That leaves a write path for data nobody reads.
