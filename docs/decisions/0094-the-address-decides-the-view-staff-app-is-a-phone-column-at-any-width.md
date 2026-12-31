# 0094. The address decides the view: the staff app is a phone column at any width, every other page is the admin desktop (or the phone's Manager view)

- **Status:** Proposed 2026-12-31. Design by the architect, not built. Screens only: nothing on the server changes. The
  look is the designer's.
  - **Requirement:** `requirements/staff-app-views.md` (BR-VIEW-1 to 21, AC-VIEW-1 to 16).
  - **The user's answers:** "Same on a computer"; a linked admin opens on the "Staff app"; "Staff app only" for staff with
    nothing to manage; Manager view goes to the "Manager view tiles page"; "Yes, add them" for the event tiles; "In the
    account menu; staff links out"; the four defaults accepted; **no** idle sign-out on the computer staff look (Q9).
  - **BA follow-up:** BR-VIEW-18 and AC-VIEW-13 are rejected by the user's Q9 "No" and need striking.
- **Recorded:** 2026-12-31

## Context
Today the staff app's own chrome shows only on a phone (`App.tsx` `ProtectedLayout`):
- `showTeacherChrome = teacherSurface && isMobile`;
- the phone's Manager view header is `managerTeacherId = isMobile && !teacherSurface ? user.teacherId : null`.

On a computer, staff pages render under the admin `Navbar` with `--teacher-content-top: 0px` and the footer. The Navbar
adds the staff links (`STAFF_LINKS`: Home, Timetable, Notices, Ranking, Guides) for any linked account.

The user wants a computer to work as a phone does: a linked account lives in its staff app, and switches to the manager
side on purpose.

## Decision
**1. The view comes only from the address; the width only changes the look.**
- `isTeacherSurface(pathname, search)` (`src/teacherSurface.ts`) stays the one rule for "this is the staff app".
- In `ProtectedLayout`:
  - `showTeacherChrome = teacherSurface`, at any width;
  - `managerTeacherId` stays phone-only (`isMobile && !teacherSurface`), so the phone's `ManagerTopBar` is unchanged;
  - on a computer, every other page gets the `Navbar` (the admin desktop) as today.
- `AppFooter` renders only when `!showTeacherChrome`.
- Nothing is saved: no setting and no localStorage (BR-VIEW-15).

**2. On a computer, the staff app is a centred phone column.**
The designer's spec, 2026-12-31 (`staff-desktop/SPEC.md`), is adopted as below.
- **The column.** `staffColumn = teacherSurface && !isMobile` (the window's width, read in `ProtectedLayout` itself).
  - It is 430 px wide, centred and full height, on `STAFF.surround` (`#E9E5F5`).
  - It is a non-scrolling wrapper with `position: relative` and `transform: translateZ(0)`, so it is the containing block
    for every `position: fixed` descendant. `TeacherTopBar`, `TeacherMobileNav` and any in-tree `fixed inset: 0` layer
    (e.g. `TeacherCareerPage`'s) pin to the column with no change of their own.
  - The `scrollRef` scroller sits **inside** the wrapper (`height: 100%`, `overflowY: auto`). A fixed child of a
    transformed scroller would scroll away. `useScrollMemory` keeps the same element.
  - There is no `Navbar`, `AppFooter` or `IdleSignOut` in this look.
- **Portals that pin to an edge go into the column, not `<body>`.** These are `TeacherFab`, `NotificationBell`'s phone
  panel and `ViewOnlyPill`'s sheet: `createPortal(x, host ?? document.body)`, with `host` from the context in §3.
- **These stay on `<body>`**, because they centre or anchor in the window by design: `FormModal`, `DeleteDialog` /
  `ConfirmDialog`, `StaffMoreMenu`, toasts and `PrivateFileViewer`, whose photo fills the window.
  - The toast lane is capped at 398 px in this look.
- **`100vw` maths inside the staff chrome** (`TeacherTopBar`'s title width, `ViewOnlyPill`'s max width) uses the
  column's width from the context, else the window's.
- **Polish:** the wheel over the surround is forwarded to the scroller (passive listener).

**3. Width hooks follow the column, not the window.** A new `src/hooks/staffColumn.tsx`:
- It exports `StaffColumnProvider` / `useStaffColumn() → { width: 430, host: HTMLElement } | null`.
- Inside the provider, `useIsMobile()` returns `{ isMobile: true, isTablet: true, width: 430 }` and `useIsWide()` returns
  false.
- `ProtectedLayout` provides it on the column. Hooks called in `ProtectedLayout` itself read the window, since they decide
  whether there is a column.
- So the 214 files that read width keep working with no edits. The staff pages' `wide` branches (e.g.
  `TeacherReportIncidentPage` `split={wide}`, `maxWidth: wide ? 960 : 640`) simply never fire inside the app.
- React portals keep context, so pop-ups opened from a staff page take the phone form.
- The only raw `window.innerWidth` reads in staff components are anchored menus (`StaffMoreMenu`, `ShortBlockButton`).
  Their left/right clamps are against the window, which stays correct.

**4. The switches.**
- **`TeacherTopBar`'s "Manager view" condition is unchanged:** `canManage && !othersApp` (`useManagerAreas`). It now also
  shows on a computer, since the top bar does. It links to `MANAGER_HOME` (`/manage`), which isn't a staff page, so on a
  computer it opens inside the admin desktop (Q1).
- **"Staff view" on the admin desktop:**
  - `Navbar`'s account menu gets "Staff view" as its first item (→ `/teachers/${user.teacherId}/home`), shown when
    `user.teacherId && !viewedStaffId()`;
  - the collapsed drawer gets the same item first, for the widths between 768 and the hamburger break;
  - it doesn't depend on `canManage`. So a linked person with nothing to manage who opens an allowed admin page by its
    address (BR-VIEW-12) always has the way back, and the same goes for `/no-access`.
- **Navbar loses everything staff-specific (BR-VIEW-7, 17):**
  - the `STAFF_LINKS` block;
  - the Notices unread query (`noticeUnreadKey` in Navbar);
  - `staffSeg` / `teacherNavMatch`;
  - the two `!user?.teacherId` special cases (`hasOpsInsightsCluster`, `showLibrary` "How-To Guides"), so a linked
    account's menus equal an unlinked account's with the same roles.
- **The phone:** `ManagerTopBar` ("Staff view") and the phone's ⋯ are unchanged.

**5. The Manager view tiles gain the two event pages** (`pages/manage/managerAreas.ts`, Planning group, after Planner),
each on exactly its route's `RequireView` (`App.tsx` school-events routes):
- `{ label: 'Event Planning', path: '/operations/school-events/planning', icon: faCalendarDays, module: OPERATION, view: PLAN_EVENTS_VIEW }`;
- `{ label: 'Upcoming Events', path: '/operations/school-events', icon: faCalendarCheck, module: OPERATION, view: TRACK_EVENTS_VIEW }`.

The Upcoming Events guard is the track view **alone** (decided 2026-12-31, the designer's §3.3):
- Planners already hold it. The server expands `FUNCTION_INCLUDES` (`OPERATION_EVENTS_MANAGE` → `OPERATION_EVENTS_TRACK`,
  `constants/accessRoles.ts`) through `withIncluded` in `rolesHeldBy`, so `GET /me/permissions` lists both for a planner.
- One gate then equals the route's, so `managerAreas.test.ts`'s "tile = guard" check holds.
- An `anyView` would be a second copy of the include rule, which ADR 0026 says to avoid ("never a 'this or that' check of
  your own").
- Navbar's `canTrackEvents = hasView(TRACK) || canPlanEvents` is the same kind of redundant copy. It is left as it is here.

So someone whose only manager function is tracking events now has a non-empty `useManagerAreas`, and gets "Manager view"
(AC-VIEW-16).

**5a. Manager view's failed access check is not "Nothing to manage"** (the designer's finding 3).
- `useManagerAreas` returns `failed` and `retry` from `usePermissions`.
- `ManagerHomePage` shows the existing `AccessCheckFailed` (Couldn’t check your access, Retry) before its empty check.
- `TeacherTopBar`'s `canManage` stays false while it has failed, so there is no switch until access is known.

**6. Landing and links are unchanged.**
- `utils/landingPath.ts` already sends a linked account to `/teachers/:id/home` (`landingPathFor`, `resolveLandingPath`),
  whatever its roles, and `LoginPage`'s `nextPathFrom` return page already wins (BR-VIEW-3).
- Bells and links open by address, so in their page's view (BR-VIEW-14).

**7. Idle sign-out is unchanged:** `IdleSignOut` stays mounted only when `!teacherSurface` (the user's Q9 "No").

**8. View Staff App (0067):** its pages are staff pages, so they get the staff look at any width (BR-VIEW-13). There is
no switch there: `othersApp` turns off "Manager view", and `viewedStaffId()` hides "Staff view".

## Consequences
- One rule (the address) for the view, on both devices. Adding a staff page means adding it to `isTeacherSurface`, as
  today.
- **New pages must read width through `useIsMobile` / `useIsWide`, never `window.innerWidth` or a CSS width media query,
  or they'll lay out as desktop inside the column.** Anchored-position clamps are the exception. ARCHITECTURE.md gets
  this as a one-copy row.
- The staff forms' two-column layouts (the "fits a 13-inch laptop" rule for staff forms) no longer show in the staff app.
  That rule now applies to admin desktop forms only. The dead `wide` branches in staff pages go to `KNOWN-DEBT.md`, not
  this change.
- **Known gap, accepted with Q9:** someone working only in a staff tab can be signed out of an open admin tab after
  15 minutes, because staff-tab activity doesn't count for `IdleSignOut`. This is as today.
- The Navbar and `managerAreas.ts` still each hold the menu gates. Driving the Navbar from `MANAGER_AREA_GROUPS` would make
  that one copy, but it is left out.
- **Tests that change:**
  - `tests/unit/navbarStaffLinks.test.tsx`: "Top bar — a staff member’s own links" (5) and "Top bar — Ranking" (2) are
    replaced by staff-links-gone and "Staff view" tests. The Operation, Planner and Analysis describes stay.
  - `tests/unit/staffLayoutBackground.test.tsx` "keeps the staff app page grey on a computer, where it has the admin bar"
    flips to the column with no Navbar and no footer.
  - `tests/unit/managerAreas.test.ts` gains the event tiles.
  - Any test asserting "How-To Guides" hidden from a linked account's Operation menu.

## Alternatives rejected
- **A responsive desktop staff app** (today's pages laid out wide). The user asked for "Same on a computer". Two layouts
  per page would double the design and test work.
- **A saved "current view" (localStorage or a setting).** The user accepted "the page decides". A saved view would
  disagree with bell links and refreshes.
- **Making each width-reading file column-aware.** That is 214 files. The context override is one place.
- **A "Staff view" button in the menu bar itself.** The user chose the account menu (Q8).
