# 0094. The address decides the view: on a computer one top bar in two modes (staff links or admin menus) with a view dropdown; sign-in opens the manager view for those who manage something

- **Status:** Proposed 2026-12-31. Design by the architect, not built. Screens only: nothing on the server changes. The
  look is the designer's.
  - **Requirement:** `requirements/staff-app-views.md`, as rewritten 2026-12-31 (BR-VIEW-1 to 22; BR-VIEW-8 removed).
  - **The user's answers:** "Same on a computer", then changed the same day: no phone-width column. Staff pages stay full
    width with a staff-links-only bar, admin pages have an admin-menus-only bar, and a view dropdown sits beside the
    avatar. A linked person who manages something opens the manager view on a computer. Q6 "Staff app only", Q7 "Yes, add
    them", the four defaults, Q9 "No" (no idle sign-out on staff pages). Q10: if access can't be read, open staff Home.
  - *An earlier draft of this record (the same day) put the computer staff app in a 430 px phone column, with a width
    context and column-hosted portals. That design was dropped by the user before it was built, and is not kept.*
- **Recorded:** 2026-12-31

## Context
`App.tsx` `ProtectedLayout`:
- On a phone, staff pages (`isTeacherSurface`) get the staff app's own chrome (`showTeacherChrome = teacherSurface &&
  isMobile`), and other pages get `ManagerTopBar` for a linked account (`managerTeacherId`).
- On a computer, every page gets `Navbar`. For a linked account it shows the staff links (`STAFF_LINKS`) and the admin
  menus together.

Sign-in lands a linked account on its staff Home on every device (`utils/landingPath.ts`).

## Decision
**1. The address decides the view, as today** (`isTeacherSurface(pathname, search)`, `src/teacherSurface.ts`).
- Phones are unchanged: `showTeacherChrome`, `managerTeacherId`, `TeacherTopBar`'s ⋯ "Manager view" and `ManagerTopBar`'s
  "Staff view".
- On a computer, `ProtectedLayout` still renders `Navbar` for every page. It passes `mode`:
  - `'staff'` when `teacherSurface`;
  - otherwise `'manager'`.
- Nothing is saved (BR-VIEW-15).

**2. Navbar has two modes on a computer** (`components/common/Navbar.tsx`; BR-VIEW-4, 7, 17).
- **Linked account, `mode === 'staff'`:**
  - `STAFF_LINKS` only (Home, Timetable, Notices with its unread badge, Ranking, Guides with the Operation module);
  - then the bell, the view dropdown and the avatar;
  - no admin menus.
  - In a View Staff App window (`viewedStaffId()`) the links point at the viewed person (`appTeacherId()`), not the
    admin's own record (BR-VIEW-13).
- **Linked account, `mode === 'manager'`:**
  - the admin menus only, as for an unlinked account with the same roles: no `STAFF_LINKS`, no Notices query;
  - the two `!user?.teacherId` special cases go (`hasOpsInsightsCluster`, `showLibrary` "How-To Guides").
- **Unlinked accounts:** as today (admin menus, no dropdown).
- The collapsed drawer (768 px up to the hamburger break) follows the same mode.

**3. The view dropdown** (new `components/common/ViewSwitch.tsx`, beside the avatar; BR-VIEW-5, 12, 13).
- It reads "Staff view ▾" or "Manager view ▾" from `mode`, and offers the two:
  - **Staff view** → `/teachers/${user.teacherId}/home`;
  - **Manager view** → `managerStartPath(perms, groups)` (§4).
- **When it shows:**
  - only for a linked account, and never when `viewedStaffId()` or on someone else's staff page (`isOthersStaffApp`);
  - on a staff page, only when `canManage` (`useManagerAreas().groups.length > 0`);
  - on an admin page, always. So a linked person with nothing to manage who opened an allowed admin page by its address
    can choose "Staff view" to return (BR-VIEW-12). `/no-access` counts as an admin page.
  - While access is loading or has failed, it doesn't show on staff pages (§5a).

**4. Where Manager view and sign-in go** (`utils/landingPath.ts`; BR-VIEW-3, 7, 15, 19; Q10).
- **`adminStartPath(perms)`:** today's unlinked rule, `landingPathFor(perms, null)`: Admin gives `/leads`, otherwise the
  first module's `MODULE_HOME`, else `NO_ACCESS_PATH`.
- **`managerStartPath(perms, groups)`:**
  - `adminStartPath(perms)`;
  - but when that is `NO_ACCESS_PATH` while `groups` isn't empty (someone whose only manager areas are function-gated
    Settings pages), it is the first tile's path. So "Manager view" never opens No access.
- **`landingPathFor(perms, teacherId, device)`,** with `device` being `'phone' | 'computer'` from the window width at that
  moment (`< 768` is a phone):
  - linked on a phone: staff Home, as today;
  - linked on a computer: `managerStartPath` when `visibleManagerGroups(...)` isn't empty, else staff Home;
  - unlinked: unchanged.
  - The `groups` come from the same pure `visibleManagerGroups({ hasModule, hasView, hasSettings })` the tiles use. They
    are built from the permissions read, and `hasSettings` comes from the pure `visibleGroups(…, SETTINGS_GROUPS,
    viewer)` with the viewer worked out from the same read, so there is one rule for "something to manage".
- **`resolveLandingPath(teacherId, device)`:**
  - for a linked account on a computer it now reads permissions (`fetchMyPermissions`), which it used to skip;
  - if the read fails, it gives staff Home (Q10);
  - on a phone, or unlinked, it is unchanged.
- **Callers pass `device`:**
  - `LoginPage` (both sign-in paths; a `nextPathFrom` return page still wins);
  - `NoAccessPage`'s "back to my start";
  - `PlannerHomePage`'s start link.
- **Every `MODULE_HOME` must be an admin page** (the BA's point (b)). Checked against `isTeacherSurface`:
  - `/leads`, `/students`, `/teachers` (no id), `/operations/operating-costs`, `/analysis/sales-marketing` and
    `/tools/bug-reports` match nothing;
  - `/operations/sops` (Operation, the Guides library) is a staff page only with `?app=teacher`, and `MODULE_HOME` has
    none, so it opens as the admin library.
  - A unit test pins this: no `MODULE_HOME` value is a teacher surface.

**5. The Manager view tiles gain the two event pages** (`pages/manage/managerAreas.ts`, Planning group, after Planner),
each on exactly its route's `RequireView` (`App.tsx` school-events routes):
- `{ label: 'Event Planning', path: '/operations/school-events/planning', icon: faCalendarDays, module: OPERATION, view: PLAN_EVENTS_VIEW }`;
- `{ label: 'Upcoming Events', path: '/operations/school-events', icon: faCalendarCheck, module: OPERATION, view: TRACK_EVENTS_VIEW }`.

The Upcoming Events guard is the track view **alone** (decided 2026-12-31, the designer's §3.3):
- Planners already hold it. The server expands `FUNCTION_INCLUDES` (`OPERATION_EVENTS_MANAGE` → `OPERATION_EVENTS_TRACK`,
  `constants/accessRoles.ts`) through `withIncluded` in `rolesHeldBy`, so `GET /me/permissions` lists both for a planner.
- One gate then equals the route's, so `managerAreas.test.ts`'s "tile = guard" check holds.
- An `anyView` would be a second copy of the include rule, which ADR 0026 says to avoid.
- Navbar's `canTrackEvents = hasView(TRACK) || canPlanEvents` is the same kind of redundant copy. It is left as it is here.

So someone whose only manager function is tracking events counts as managing something (BR-VIEW-20, AC-VIEW-16).

**5a. A failed access check is not "Nothing to manage"** (BR-VIEW-22; the designer's finding 3).
- `useManagerAreas` returns `failed` and `retry` from `usePermissions`.
- `ManagerHomePage` shows the existing `AccessCheckFailed` (Couldn’t check your access, Retry) before its empty check.
- `TeacherTopBar`'s `canManage` and the dropdown's stay false while it has failed, so there is no switch until access is
  known.

**6. Unchanged:**
- `IdleSignOut` stays mounted only when `!teacherSurface` (Q9 "No");
- `/manage` (the tiles) still opens by its address on a computer, inside the manager mode;
- bells and links open by address, in their page's view (BR-VIEW-14);
- View Staff App stays read-only (0067).

## Consequences
- **One rule for the view (the address) and one for "something to manage" (`visibleManagerGroups`)**, shared by the
  tiles, the ⋯ item, the dropdown and sign-in.
- **Sign-in on a computer costs one permissions read for linked accounts.** The page reads it again on landing; React
  Query may seed it.
- **A linked admin gets different first pages on a phone and on a computer.** This is by design (BR-VIEW-3, 19); the width
  at sign-in decides.
- **Someone else's staff page opened by address on a computer** (HR opening `/teachers/<other>/home`) shows the staff-mode
  bar with no dropdown and no admin menus. HR returns with Back. That's BR-VIEW-2 / 13. Pages HR reaches from records keep
  their own `?view=hr` / admin addresses.
- **The Navbar and `managerAreas.ts` still each hold the menu gates.** Driving the Navbar from `MANAGER_AREA_GROUPS` is
  left out.
- **Tests that change:**
  - `tests/unit/navbarStaffLinks.test.tsx`: the staff-link describes run in staff mode, and gain manager-mode "no staff
    links" cases. The Operation, Planner and Analysis describes run in manager mode.
  - `landingPath` / `accessCheck` tests gain the computer cases.
  - `managerAreas.test.ts` gains the event tiles.

## Alternatives rejected
- **The 430 px phone column on a computer.** It was agreed and then dropped by the user the same day.
- **One combined bar (today).** The user wants each view to show only its own links (BR-VIEW-17).
- **Manager view opening the tiles page on a computer** (the earlier Q1 answer). Replaced by the admin start page
  (BR-VIEW-7).
- **A saved "current view".** The page decides (BR-VIEW-15).
