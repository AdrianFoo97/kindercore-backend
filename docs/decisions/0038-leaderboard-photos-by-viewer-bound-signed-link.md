# 0038. Staff photos on the Leaderboard: shown to colleagues without an opt-out; each photo loads only from a link the board handed to that viewer

- **Status:** Accepted (the user's decisions of 2026-12-16, relayed by the main session; **built** 2026-12-20,
  `0f0faf8`, on the test site, not in production: see "As built"). **Superseded in part by 0074** (2026-12-30): who may
  load a photo is "someone the Leaderboard **or the Nominate options** show you", and Nominate lists every current
  colleague. The link, route, cache and "not a sensitive read" are unchanged. Widens who sees a
  staff photo: until now only its owner could load it. Follows **0036** (reuses `signedLink.logic.ts`, the one copy) and
  **0037** (the board and who is on it). Amends 0036's "a browser never needs a link": see Decision.
- **Recorded:** 2026-12-16

## Context
The user (the school's owner), 2026-12-16: "the leaderboard should use their profile picture" (`requirements/points-rewards.md`
BR-PTS-57 to 59, AC-PTS-53, 54). On privacy (Q15), the user decided: "they cannot choose, must show the profile picture".

Before this, a profile photo (`User.photoImageId` → `StoredImage`, kind `profile`, kept in the database) was served only by
`GET /api/auth/me/photo`, to its owner. No endpoint served anyone else's. The app shrinks a photo to 512 px a side before upload.
The server accepts up to 5 MB and doesn't resize. There is no image library on the server.

The board is school-wide. What a viewer is shown is decided by one query, the gated standings response
(`GET /api/teachers/:teacherId/points/standings`, `selfOrTeam()`; `pointsStandings.logic.ts` `buildStandings`). It shows the
top 5, the board owner's own place and the climbers, on This month or Overall. A manager, HR or an admin may open the board
of someone in their scope, and Settings previews it the same way. Working out "may this viewer see this person's photo" again
on each image request would need a second copy of those rules, run once per image.

## Decision
- **Photos show on the board, with no opt-out.** This is the user's decision. Each person shown on the Leaderboard (podium,
  list, own place, climbers) shows with their profile photo. Someone with no photo shows their initial on their colour.
  My Profile says, next to the photo, that it shows on the Ranking (BR-PTS-59). That is a notice, with no switch. Removing the
  photo is the only way to keep it off.
- **Who may load a photo: only someone the board shows you (BR-PTS-58).** The standings response is the only thing that
  decides this. For each person it shows, it carries `photo: { id, url } | null`. `id` is the photo's `StoredImage` id. It
  changes on every upload, so it is also the cache version. `url` is a signed link. `null` means no photo, or the person has
  left (`hasLeft`). The client never asks for a photo the response didn't give a link for, so it never sees a 404 for "no photo".
- **The link:** `GET /api/points/board-photos/:teacherId/:photoId/:exp/:sig`. It has no file extension (the CDN rule).
  - It is signed by `signLink` / `linkIsValid` (`services/signedLink.logic.ts`) with purpose `board-photo`.
  - The id is `<callerUserId>/<teacherId>/<photoId>`. **It is bound to the signed-in caller** (the person looking, not the
    board's owner), so a link copied to another account is refused.
  - `exp` is the end of the next whole clock hour, so a link lasts 60 to 120 minutes and stays the same within an hour.
- **The route keeps the session.** Its chain is `authMiddleware` → a named gate `boardPhotoLink()` → handler. The gate checks
  the signature against `req.user.id` and answers 403 for a bad or expired link. The handler then checks, live:
  - the person hasn't left;
  - `photoId` is still their current photo;
  - the image is of kind `profile` and of an allowed image type.

  Otherwise it answers 404. On success it sends the stored image with `Cache-Control: private, no-cache`, `ETag: "<photoId>"`
  (304 on a match, after every check) and `X-Content-Type-Options: nosniff`.

  The link proves only "the board showed you this person within the last hour or two". It never replaces the session. This
  amends 0036's "a browser never needs a link": a browser still signs in, and the link narrows what the session may load.
- **The original, not a thumbnail.** The stored photo is already about 512 px from the app. Resizing on the server needs an
  image library, which is left out deliberately.
- **Not a sensitive read.** It is a face and a display name already shown to colleagues, not pay, finance, appraisal or
  applicant data. There is no `logSensitiveAccess`.
- **Browser:** each photo is fetched with the session (`fetchPrivateFile`) and shown from a blob URL, as `MyAvatar` does. It is
  cached under `['staff-photo', teacherId, photoId]` with `staleTime: Infinity`. The link stays out of the key, so a board
  refetch never downloads a photo again. A failed load shows the initial, never an error.

## Consequences
- Staff photos are seen by colleagues, for a new purpose. The notice on My Profile is how they are told. With no opt-out,
  the school's staff privacy notice should say photos show on the Ranking (PDPA notice and choice ⚠, JPDP; the BA records it).
- A copied link is useless to anyone else: it needs the same account signed in. It works for its owner for at most two hours,
  only for one photo version, and never after the person leaves or changes or removes their photo.
- A viewer may still load, for up to two hours, a photo of someone who has since dropped out of what the board shows them.
  They were shown that person, and this is accepted.
- A photo bigger than the app's 512 px (anyone posting straight to `PUT /me/photo`, up to 5 MB) goes to every viewer as it is.
  Lowering the server limit is a cheap follow-up (see the plan).
- A new named gate. `security.accessRules.test.ts` `GATES` must know `boardPhotoLink(`, and the HTTP sweep sees 403 for a
  made-up link.
- After a photo upload or removal, `['points-standings']` must be refetched, so the person's own row points at the new version.

## As built (2026-12-20)
- **The notice** on My Profile reads "All staff see your photo on the Leaderboard." It shows only to someone who is on the
  board (`onBoard`), with or without a photo.
- **The link's rules are in their own file**, `services/boardPhotoLink.logic.ts` (make and check), apart from
  `services/boardPhotos.service.ts` (whose photo, and the file). The gate imports only the first. Importing the service made
  a cycle (`teamAccess.middleware` → `boardPhotos.service` → `profilePhoto.service` → `privateUploads.service` →
  `upload.routes` → `teamAccess.middleware`), which broke any module that loaded `privateUploads.service` first.

## Alternatives rejected
- **Any signed-in staff member may load anyone's photo** (`/api/teachers/:id/photo`). It is simple, but it is far wider than
  the screen: every colleague, every leaver and every admin account, by id.
- **Check board membership on each image request.** That is a second copy of `buildStandings`' "who is shown" rules (both
  periods, climbers, every board the caller may open by `selfOrTeam`), run once per photo, and it can disagree with what was
  just drawn if a grant lands in between.
- **Photos inside the standings response (base64).** It makes every 5-minute refetch heavy, nothing is cached per person, and
  it sends bytes for faces the screen may not draw.
- **A plain `<img src>` on a session-cookie URL.** It works with the cookie, but there is no loading or error control, the
  link (and the viewer's id) shows in the page, and it breaks the app's one way of showing private files.
- **A "Show my photo on the Ranking" switch (Q15 option b).** The user decided against it: "they cannot choose, must show the
  profile picture".
- **A server-side thumbnail.** It needs an image library for a file that is already small.
