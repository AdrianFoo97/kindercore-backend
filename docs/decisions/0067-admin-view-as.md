# 0067. View Staff App answers as the person: an admin-only, read-only `X-View-As` header swaps who the request is for

- **Status:** Accepted (the user, 2026-12-28: "i want to see what they can see" about View Staff App. Then, on the
  architect's three questions: the bell shows the person's notifications, read-only; personal tasks and the Medical
  benefit card are shown, logged; staff with no activated account still open. Built 2026-12-28 on `dev`). Follows 0001
  (account re-read on every request) and 0002 (access by roles). **Supersedes 0033 and 0065 in part, for an admin's
  View Staff App window only:** their "no admin shortcut" for personal tasks and the Medical benefit card.
- **Recorded:** 2026-12-28

## Context
HRMS → Staff → ⋯ → View Staff App opens `/teachers/<id>/home` in a window named `kc-staff-app-<id>`
(`kindercore-frontend/src/utils/staffAppWindow.ts`). The admin stays signed in as themselves. Most staff screens read "my …"
data, worked out from the caller:
- `staffMemberFor(req.user.id)` (notices, past notices, school events, coming up);
- `notificationsFor(req.user.id)`;
- `req.user.teacherId` (my incidents, facility issues, purchase requests, appraisal tasks);
- `mayPost(req.user)`;
- the grants behind `requireModule` / `requireView` / `isAdminRole` and `GET /api/me/permissions`.

So the window showed the admin's own data and the admin's powers inside someone else's app, e.g. a notice poster's
"Drafts" row. The first fix hid those parts ("Only Amirah can see their notices here"), which was not what the user wanted.

There are dozens of these "who am I" reads. Switching each one to "the viewed person" would be a long list to keep
complete. Any one missed would show the admin's data, or let `isAdminRole` hand admin-only fields to a staff screen.

## Decision
- **One header, one place.** A View Staff App window sends `X-View-As: <teacherId>` on every API call. It is added once,
  to `APP_REQUEST_HEADERS` in `kindercore-frontend/src/api/client.ts` (via `viewAsHeaders()`), so `apiFetch`,
  `withSession` (private files, Leaderboard photos) and `sendForm` all carry it.
- **Read-only, refused before routing.** A guard in `src/app.ts`, after `requireAppRequest` and before the router, answers
  **403 `VIEW_AS_READ_ONLY`** for any `/api` request with the header whose method isn't `GET` or `HEAD`. This applies to
  every route, signed-in or public. View-as can never write, mark seen, confirm, read a bell or act.
- **Admins only.** `authMiddleware` first does the admin's own checks, as before: account active, not left, and
  `markSeen` on the admin. It then honours the header only for `ADMIN` / `SUPERADMIN`. Anyone else gets **403
  `VIEW_AS_FORBIDDEN`** before anyone is looked up. The header is never quietly ignored.
- **The whole caller is swapped.** `req.user` becomes the person, and the real caller is kept on
  `req.viewAs = { userId, email }`. So every gate and every "me" read answers exactly as it would for the person:
  - their staff member and audience, and their notifications;
  - their access roles (`resolveGrants`) and their `GET /api/me/permissions` (`isAdmin: false`);
  - their poster rights;
  - their own records through `isOwnTeacher` (`ownTeacher()`, `selfOrLineAbove()`, `selfOrModule()` …).

  The admin's own powers don't apply in the window.
- **Who can be viewed.** The rules are pure, in `decideViewAs` (`src/services/viewAs.logic.ts`):
  - **404 `VIEW_AS_UNAVAILABLE`:** an unknown teacher id, someone who has left (`hasLeft`), or someone whose account is
    `ADMIN` / `SUPERADMIN`. Viewing an admin's account would hand a `SUPERADMIN`'s reads to an `ADMIN`.
  - **An activated account:** that account `{ id, email, role, teacherId }`.
  - **No account, or one not yet activated:** a stand-in user. Its id is `view-as-no-account:<teacherId>`
    (`NOT_SET_UP_USER_PREFIX`), 44 characters, so it can never match a 36-character `User` id. Its role is `USER` and its
    `teacherId` is set. Reads keyed on the account come back empty: notifications, the notices audience (through
    `staffMemberFor(req.user.id)`), the profile and photo, and permissions. Reads keyed on the staff record work. That
    is what the person would see on their first day, less any access role their position would give them once they sign in.
- **Nothing private is held back.** Personal tasks (0033) and the Medical benefit card (0065) are shown like everything
  else. `ownTeacher()` / `selfOrLineAbove()` let the read through because `req.user` is the person. Writes stay
  impossible: the app-level guard refuses them first.
- **Logged under the admin.** Every view-as read records an Access Log entry under the admin, with the viewed teacher as
  the subject. The area is `VIEW_AS` ("Viewed a staff app"), from `authMiddleware`. `recordAccess`'s existing dedupe
  keeps it to about one entry per page. `logSensitiveAccess` also records the admin (`req.viewAs`) as the actor and,
  while view-as is on, doesn't skip the read as "their own record".
- **Frontend.**
  - The window never writes `localStorage.user`, which the opener shares, and works out whose app it is from `viewedStaffId()`.
  - It shows the person's data, with a floating "View only" pill instead of notes on each page.
  - It doesn't fire the automatic writes: seen marks, onboarding ticks, notification reads.
  - The bell shows the person's notifications, read-only, with no mark-read.
  - A 401 shows "Signed out — close this window", never the login page. Signing out in the window just closes it.

## Consequences
- Every staff screen shows what the person sees with no change per endpoint, and new staff screens get it for free, as
  long as they work out "me" from `req.user`.
- An admin can now read, through the window, things they couldn't open as themselves: the person's bells, their My Pay
  page, their personal tasks and their Medical benefit card. That is the point of the feature. Each read is logged
  under the admin.
- The window's React Query cache is its own: a new window is a new page, with its own `QueryClient` and no persister.
  `localStorage` is shared, though, so anything the window saves there (filters, drafts) lands in the admin's own app.
- Signed links (0038) are made for `req.user.id`, which is the person. The photo fetch carries the header, so they still
  match. A link from a view-as window works only with the header, sent by an admin.
- An `EventSource` can't send a header. Today the only stream is Leads (Marketing), never in the staff app. A staff
  stream would first need another way to carry view-as.
- **A `GET` that writes would write as the person, with nothing to say an admin caused it** (`KNOWN-DEBT.md`). Writing on
  a `GET` is now a security bug, not only a matter of style.
- The stand-in user's id is not a real `User` id. Code that writes a row keyed by `req.user.id` on a `GET` would fail on
  a foreign key or store a dangling id. That is one more reason a `GET` never writes.

## Alternatives rejected
- **Switch each "me" resolver** (`staffMemberFor`, `req.user.teacherId`, `notificationsFor`, `mayPost`, grants): a long
  list that's never complete. One missed gate (`isAdminRole`) shows admin-only data or powers in the staff screen.
- **A real second session as the person** (impersonation login): it could write, and it would need a session switch,
  the person's lastSeen and its own cookie. Too much for "look at it".
- **Ignore the header for non-admins:** a silent failure hides a broken client or someone probing. A 403 makes it visible.
- **Allow writes "as them":** acting under someone else's name, e.g. confirming they read a notice, breaks every record
  that says who did what.
- **Keep personal tasks and the Medical benefit card private in the window** (the architect's recommendation): the user
  chose to show them, logged.
- **Refuse staff with no activated account:** the user chose "open it anyway". The stand-in user shows the staff-record
  side honestly.
- **Keep hiding the admin's data in the window** (the first build): it showed blanks, not what the person sees.
