# 0074. Nominate shows every current colleague's photo, through the same viewer-bound signed link as the Leaderboard; a response that lists a person hands out the link, the photo route is unchanged

- **Status:** Accepted (the user, 2026-12-30: the redesigned Nominate page shows "Everyone's photo", not only people on the
  Leaderboard; the business analyst is rewording BR-PTS-58 and 59 and the photo notice; design by the architect; **not
  built** when recorded). **Supersedes 0038 in part:** "who may load a photo: only someone the board shows you" becomes
  "someone the board or the Nominate options show you". The link, the route, the cache and "not a sensitive read" stay as
  0038 decided. Follows 0036 (one signed-link copy) and 0045 / 0055 (the request options).
- **Recorded:** 2026-12-30

## Context
Staff see a colleague's photo only on the Leaderboard (ADR 0038). How that works today:
- The standings response gives, for each person it shows, `photo: { id, url } | null` (`withBoardPhotos`,
  `services/boardPhotos.service.ts`).
- `url` is `GET /api/points/board-photos/:teacherId/:photoId/:exp/:sig`, signed by `boardPhotoLink.logic.ts` with purpose
  `board-photo`.
  - It is bound to the account looking, the person and that photo version.
  - It is good until the end of the next whole hour.
- The gate `boardPhotoLink()` checks only the signature. It never asks whether the person is on the board: **the response
  that handed out the link is what decides who may load whom.**
- The handler re-checks, live, that the photo is still the person's current one and that they haven't left (`hasLeft`).
- The browser's `StaffAvatar` keeps each photo under `['staff-photo', teacherId, photoId]` (`staleTime: Infinity`). When a link
  has expired, it tries again once a new link arrives.

The Nominate options (`GET /api/teachers/:teacherId/points/requests/options`, `ownTeacher()`, `requestOptions` in
`services/pointsRequests.service.ts`) list every other current colleague (`isCurrentStaff`) for the picker and the Find
sheet. Their name, branch, position and staff colour are already sent. People not on the Leaderboard are listed too.

## Decision
- **Each colleague in the options gets `photo: BoardPhoto | null`,** made by the same link maker (`boardPhotoUrl`), for the
  account asking (`req.user.id`). It is null when they have no photo.
  - Add a `withColleaguePhotos(colleagues, viewerUserId, now)` beside `withBoardPhotos`, sharing `currentPhotoIds`. One copy
    of "whose photo, which version, which link".
  - Every listed colleague gets one, the Find sheet's whole list included. Signing is one HMAC per person, and the list is
    one school's staff.
  - The cost is in the downloads, so the browser loads only what it shows (see "Browser").
- **The photo route is unchanged.** Same path (kept under `/points/board-photos/`, which avoids churn), same purpose
  `board-photo`, same gate `boardPhotoLink()`, same headers (`private, no-cache`, `ETag: "<photoId>"`, `nosniff`).
  - Same lifetime: 60 to 120 minutes.
  - No file extension (the CDN rule; `SECURITY.md`).
  - Any colleague now gets a link through Nominate, so the gate needs no "is this person on the board" check. It never had
    one.
- **Leavers and removed records:** no link, and the route refuses.
  - The options already list only `isCurrentStaff`.
  - `currentPhotoIds` moves from `hasLeft` to **`isCurrentStaff`** (select `isActive` too), so a removed record's photo
    stops at once on both screens. Before, it stopped only once a Last Working Day passed.
  - This moves the Leaderboard photo off the "still on `hasLeft` alone" list in `KNOWN-DEBT.md`.
- **The original, no thumbnail,** as 0038. The stored photo is about 512 px. A server-side thumbnail needs an image library,
  which is still left out. If the Find sheet's downloads prove heavy, the cheap fix is a small client-made thumbnail stored
  at upload. That is a new decision.
- **Not a sensitive read; no access log,** as 0038. It is a face and a name colleagues already see.
- **Browser:**
  - The options' `RequestColleague` type gains `photo`. `StaffAvatar` takes it as it does on the board.
  - Photos share the `['staff-photo', teacherId, photoId]` cache with the Leaderboard, so one seen on either screen
    downloads once per session.
  - **The Find sheet loads a photo only when its row is on screen.** `StaffAvatar` gets an opt-in `lazy` prop: an
    IntersectionObserver turns the query on when the circle scrolls into view. The initial on their colour shows until then.
    The board and the Nominate picker's visible avatars load at once.
  - The options query (`['points-request-options', teacherId]`) moves to the `ON_RETURN` tier (`src/api/refresh.ts`), so a
    page left open past the hour gets new links on return. `StaffAvatar`'s once-per-link retry does the rest. A failed or
    refused load shows the initial, never an error.
- **The notice on My Profile** (`TeacherMySettingsPage.tsx`) shows to **every staff member**, not only those on the board,
  in the BA's new words (BR-PTS-59), because colleagues now see everyone's photo on Nominate. It is still a notice with no
  switch (BR-PTS-57).

## Consequences
- Every current staff member's photo can be seen by every colleague who opens Nominate, including people HR keeps off the
  Leaderboard. The notice is how staff are told. The school's staff privacy notice should say photos show on the Leaderboard
  and on Nominate (PDPA notice and choice ⚠; the BA records it).
- Being off the Leaderboard no longer keeps a photo private. Removing the photo is the only way.
- A copied link is still useless to another account. A viewer may still load a photo for up to two hours after the person
  drops out of what a screen shows them (0038's accepted gap).
- The options response grows by about 150 bytes per colleague. Downloads grow only by the avatars actually shown.
- Photo upload and removal also invalidate `['points-request-options']` (besides `['points-standings']`), so a colleague's new
  version shows on next fetch. Their own photo isn't in their own options, so this matters only across accounts. The bell
  doesn't carry photo changes, so a stale version simply 404s, shows the initial, and corrects itself on the next options
  fetch.

## Alternatives rejected
- **A new route or a new link purpose for Nominate.** That is a second copy of the same rule. The link already says "this
  account was shown this person", whichever screen showed it.
- **Links only for the people Nominate shows first (recent and suggested).** This saves nothing that matters: signing is cheap,
  and the cost is the downloads, which lazy loading already limits. It would need a second request for the Find sheet.
- **Sending photos inline (base64) in the options.** That would send every photo on every open, and the photo cache couldn't
  share across screens.
- **Checking "on the Leaderboard" in the route.** That would contradict the user's decision.
