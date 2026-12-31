# 0078. A personal Home icon: a key on the person's own account, from one fixed set, set only by them

- **Status:** **Superseded by 0087** (2026-12-31: the user dropped the feature; the routes, the set and `User.profileIcon`
  are removed). Was Accepted 2026-12-31 and released in 1.269.0 (status corrected from git; built on `dev` 2026-12-30; the main session, with the user's go-ahead to decide overnight). Was Proposed (the user, 2026-12-30: "can allow user to select the icon they love in the my profile? then show
  it here", about the Home identity card. Their answers: the faded icon top-right; a friendly set of about 40; no colour
  choice, it stays violet. Design by the architect 2026-12-30; not built). Follows 0001, 0056 (one fixed set, parity test)
  and 0067 (View Staff App is read-only).
- **Recorded:** 2026-12-30

## Context
The Home identity card (`kindercore-frontend/src/pages/teacherHome/IdentityHero.tsx`) draws a faint `faSeedling` top-right,
decoration only. The person's other My Profile choices, their photo and display name, live on their account (`User.photoImageId`,
`User.displayName`) and are written by self-only routes with no id in the address (`/api/auth/me/photo`,
`/api/auth/me/display-name`, `controllers/profilePhoto.controller.ts`). The display name reaches Home from the browser's saved
sign-in (`useSignedInUser`). That copy goes stale on a second device and holds the admin in a View Staff App window. The photo
is read from the server (`GET /api/auth/me/photo`, `['my-photo']`), so it shows the viewed person in View Staff App.

## Decision
- **On the account, beside the photo and display name:** `User.profileIcon VARCHAR(40) NULL`. Null = never chosen. Not on
  `Teacher`, which is HR's record of the person.
- **One set, two lists, pinned by a test (as 0056):** the keys, in the picker's order, plus `DEFAULT_PROFILE_ICON = 'seedling'`,
  `isProfileIcon` and `profileIconOf` (unknown or null gives the seedling) in pure `services/profileIcon.logic.ts`. The browser's
  `src/constants/favouriteIcons.ts` (`FAVOURITE_ICONS`, `favouriteIconOf`) maps each key to its Font Awesome icon and label (`IconChoice`). The designer picks the set.
  `src/tests/unit/profileIcons.parity.test.ts` keeps the two lists equal, in order. A key is never renamed or removed; the
  set grows only by adding to both lists. It is its own set, not the core value icons: a core value's icon carries meaning.
- **Self-only routes, no id in the address:** `GET` and `PUT /api/auth/me/icon`, `authMiddleware` only, in `auth.routes.ts`
  next to the photo, handled in `profilePhoto.controller.ts`. `GET` gives `{ icon }` through `profileIconOf`; no account row
  gives the seedling. `PUT { icon }` (zod, then `isProfileIcon`) saves the caller's own row and gives `{ icon }`. Anything
  else is 400 "Choose an icon from the list." and nothing changes. Back to the seedling = choose the seedling. Not logged:
  it is not sensitive. Each route gets a `securityPolicy.ts` reason.
- **View Staff App:** the app-level guard already refuses the `PUT` (403 `VIEW_AS_READ_ONLY`). The `GET` answers for the
  viewed person, as the photo does; a person with no account yet gets the seedling. My Profile in that window shows no picker.
- **Home reads the server, never the saved sign-in:** `['my-icon']` (`MY_ICON_KEY`, beside `MY_PHOTO_KEY`), with the photo's
  stale time. It is fetched only where the photo is shown (`isOwnHome(id) || viewedStaffId() === id`); any other Home keeps
  the seedling. Saving puts the answer in with `setQueryData`. `IdentityHero` takes the icon as a prop, defaulting to the
  seedling; size, tilt and the violet (gold on a High Performer's card) tint stay as they are. The login response is unchanged.

## Consequences
- One small `GET` per Home visit, cached. No new table and no new module (it is the person's own account, like the photo).
- A set change is two edits plus the parity test. Removing a key would turn stored choices back into the seedling, so it is never done.

## Alternatives rejected
- **Column on `Teacher`:** HR's record, written by HR routes. A self-write there would need a new own-record gate for one cosmetic field.
- **A general per-user preferences table or JSON:** more than one field needs, and nothing else waits for it.
- **In the login response / `localStorage`, like the display name:** stale on other devices, and wrong in View Staff App.
- **Accept any Font Awesome name:** the browser bundles only the icons it imports, and an unchecked string is a free-text field.
