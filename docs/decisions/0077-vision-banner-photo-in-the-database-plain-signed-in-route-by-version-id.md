# 0077. The vision banner photo is a stored image in the database; its id is the setting and the version; staff load it through a plain signed-in route that serves only the current id

- **Status:** Accepted 2026-12-31: built on `dev` 2026-12-30, not yet committed or released (the main session, with the user's go-ahead to decide overnight). Was Proposed (the user, 2026-12-30: "for the banner allow user to upload a photo … in settings", for the new staff
  page Our culture, `/teachers/:id/culture`; without a photo the banner is a soft gradient with icons. Design by the
  architect; not built). Follows 0070 (the vision lives in Settings → Company) and the "files go through one service or the
  database" rule (`ARCHITECTURE.md`).
- **Recorded:** 2026-12-30

## Context
- The vision, missions and core values come from Settings → Company (ADR 0070). Staff already read them through
  `GET /api/settings` (`authMiddleware` only).
- `company_vision` is not in `SETTING_KEY_ACCESS` (`constants/settingKeyAccess.ts`), so only admins may change it.
  The core values `PUT` is `adminMiddleware`.
- Photos are stored in two ways today:
  - **In the database** (`StoredImage`, `storedImage.service.ts` `saveImage` / `findImage`): profile photos (`profile`),
    guide step photos (`guide-step`) and badges. A redeploy can't lose them, and no upload folder is involved.
  - **On disk under `PRIVATE_UPLOAD_ROOT`** (`privateUploads.service.ts`): notice attachments, receipts, facility files.
    These are many files per record, with videos and PDFs.
- Guide step photos are served by id from a signed-in route with an immutable cache. A new photo gets a new id
  (`GET /api/sop-steps/images/:id`). The browser loads them as blobs (`fetchPrivateFile`, `usePrivateFileUrl`).
- Signed links exist only where the session can't decide: a device that can't sign in (0036), or a response that decides
  whose face a viewer may load (0038 / 0074).
- Production traps (`SECURITY.md`): no file extension at the end of a signed-in route, and uploads must live outside the
  build folder.

## Decision
- **Storage:** one `StoredImage` row, of kind `vision-banner`. There is no folder, no migration and no new table.
- **The setting `company_vision_banner`** holds that image's id, or is missing when there is no photo.
  - The id is also the version: a new photo means a new id.
  - It reaches staff in `GET /api/settings` like the vision. It is an id only, never the bytes.
  - The generic `PATCH /api/settings/:key` refuses this key for everyone, admins too: 409 "This page is out of date", in
    the same list as the core values. Only the upload route sets it, so it can never point at another image.
- **Who may change it:** whoever may change `company_vision`. `settingKeyOwner()` takes an optional fixed key, and the
  banner routes use `settingKeyOwner(COMPANY_VISION_SETTING)`. Today that is admins only. If Company ever gets an owner
  in `SETTING_KEY_ACCESS`, the banner follows without a second rule.
- **Upload:** `PUT /api/settings/vision-banner` (multipart, one file under `photo`).
  - Same limits as the profile photo: JPG, PNG or WebP, at most 5 MB, read into memory.
  - The one multer copy moves from `profilePhoto.service.ts` to `storedImage.service.ts` (`photoUpload`, `ALLOWED_PHOTO_MIME`,
    `MAX_PHOTO_BYTES`). The profile photo and the banner both use it.
  - One transaction saves the new image, writes the setting, and deletes every other `vision-banner` image. So at most one
    is ever kept (one rare exception in Consequences), and an orphan from any earlier failure goes too.
  - It replies `{ imageId }`.
- **Remove:** `DELETE /api/settings/vision-banner`, with the same gate. It deletes the setting row and the image. It answers
  200 when there was no photo.
- **Resizing in the browser only:** `shrinkPhoto(file, 1600)` (`utils/shrinkPhoto.ts`) turns a photo into a JPEG of a few
  hundred KB. There is no server-side image library (as 0074).
- **Staff fetch:** `GET /api/settings/vision-banner/:imageId`.
  - `authMiddleware` only, because every signed-in person may see the culture page. It goes in `securityPolicy.ts`
    with a reason that names Settings → Company.
  - It answers 404 unless `:imageId` is the current setting value **and** a `vision-banner` image. An old version, another
    kind's id or an id with `.jpg` added gets 404.
  - Headers: `Content-Type` from the stored type, `Cache-Control: private, max-age=31536000, immutable`, `nosniff`.
  - No extension, so the CDN rule holds.
  - **No signed link:** the session decides, and no person's face is involved. It is not a sensitive read and is not logged.
- **Browser:**
  - The bytes are cached under `['vision-banner', imageId]` (`visionBannerKey`, `api/visionBanner.ts`) by
    `useVisionBannerPhoto` in `components/common/VisionBannerPhoto.tsx` (a plain query, `staleTime: Infinity`, no retry,
    over `useBlobUrl`). The Settings banner, its Edit vision pop-up and the culture page share that cache.
  - The id comes from `['settings']`. Upload and remove invalidate `['settings']`.
  - Cache busting is the id: a new id means a new key and a new address.
  - While the photo loads, if it fails, or when there is none, the banner shows the gradient. It never shows an error.
  - **Remove has no confirm** (the designer, 2026-12-30). Remove photo in the Edit vision pop-up only changes the pop-up's
    choice: nothing is uploaded or removed until Save, and Cancel undoes it (`pages/company/BannerPhotoField.tsx`). This
    is not a gap in the "destructive actions confirm" rule: the pop-up's Save is the commit, and before it nothing is lost.
- **Reading the setting:** `currentBannerId` (`visionBanner.service.ts`) reads the value through `fromJsonColumn`
  (`db/jsonColumn.ts`), because MariaDB (test, production) returns a JSON column as its text, quotes included. A plain
  comparison would never match there, and every banner load would answer 404.

## Consequences
- A replaced or removed photo stops at once for new loads. A tab still holding the old `['settings']` gets 404, shows the
  gradient, and corrects itself on the next settings fetch.
- The database grows by one image of a few hundred KB.
- The file type is checked from what the browser declares (multer), as for every stored image. `nosniff` and the
  JPG / PNG / WebP list (no SVG) keep that safe.
- If two admins save at the same moment, one may get a deadlock error and has to try again. This is accepted.
- An upload and a remove at the same moment can leave one orphaned `vision-banner` image. Each write reads the images to
  delete before its transaction (so the delete locks only those rows by id), so the remove can miss the image the upload
  just added while still clearing the setting. Nothing points at it and nobody can load it; the next upload deletes it with
  the rest. Rare (admins only) and harmless, so accepted.
- The `StoredImage` line in `dbTableNotes.ts` must list its kinds (profile, guide step, vision banner, badges).

## Alternatives rejected
- **A file under `PRIVATE_UPLOAD_ROOT`:** that is for many files per record and for videos. One small image is simpler in
  the database, and a redeploy can't lose it.
- **A signed link like the board photos:** it guards "which person's face this viewer was shown". Here every signed-in
  person may see it, so a link would add a second link maker for nothing (`SECURITY.md`).
- **The generic `PATCH` with an id from a separate upload (as guide steps do):** it would let a save point the setting at any
  stored image, and would need a "kind is right" check in two places.
- **A fixed address with `no-cache` / `ETag` (as `/auth/me/photo`):** every view would revalidate. The id in the address
  allows an immutable cache.
- **A server-side resize:** it needs an image library, which is still left out (0074).
