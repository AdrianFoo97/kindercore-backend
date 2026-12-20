# 0036. Greeting clips are private; the door reader gets a 5-minute signed link

- **Status:** Accepted (built 2026-12-15, not committed or released). Follows 0001 (the browser uses the session) and the
  `SECURITY.md` rule for a private file a device can't sign in for. Only as strong as the scan's own gate: see Consequences.
  **Partly amended by 0038** (built 2026-12-20): the Leaderboard gives a signed-in browser signed links to staff photos.
- **Recorded:** 2026-12-15

## Context
Each student can have a greeting clip ("Good morning, <name>!", ElevenLabs, a WAV file). It is a child's name in a voice,
which is personal data. Until now:
- clips were written to the public `UPLOAD_ROOT/speech`, served at `/uploads` with no sign-in and a 7-day cache. Only the
  random file name protected them;
- regenerating a clip deleted its row but not its old file, so every earlier clip stayed public;
- the attendance scan (`POST /api/attendance/scan`) sent the public path as `speechUrl`, and the RFID reader at the door
  fetched and played it with a plain GET.

The student page can fetch a file with the session. The reader can't: it has no login, only the reader key on the scan.
Production sits behind a CDN that treats any URL ending in a file extension as a static file (`SECURITY.md`).

## Decision
- **Clips are private files.** They live in `privateFolder('speech')` (`SPEECH_DIR`, `services/speechClips.service.ts`),
  under `PRIVATE_UPLOAD_ROOT`. `SpeechClip.filePath` holds only the stored file name. No response sends it: the API sends
  `id`, `text` and `createdAt` only. Regenerating deletes the old file after the new row is written (`deleteClipFile`).
- **Staff play a clip signed in.** `GET /api/students/:id/speech/audio`: `authMiddleware` + `requireModule(STUDENTS)`, sent
  by `sendPrivateFile` (404 `FILE_MISSING` when the file is gone). The browser fetches it with the session
  (`fetchStudentSpeechAudio` → `fetchPrivateFile`) and plays it from a blob URL (`components/students/GreetingClip.tsx`,
  through `usePrivateFileUrl`). A browser never gets a signed link.
- **The reader gets a short-lived signed link, and only from the scan.** The scan's `speechUrl` is now
  `/api/attendance/speech/:clipId/:exp/:sig` (`readerSpeechUrl`):
  - `exp` is Unix seconds, 300 seconds after the scan;
  - `sig` is the hex HMAC-SHA256 of `purpose:id:exp`, with purpose `speech`;
  - the key is `sha256('kindercore-signed-link:' + JWT_SECRET)` (`linkKey`), never the raw secret and never a JWT;
  - no file extension (the CDN rule).

  `GET /api/attendance/speech/:clipId/:exp/:sig` (`getReaderSpeech`) has no session. It is listed in `APPROVED_PUBLIC` with
  its reason. It checks the link with `linkIsValid` (format, not expired, constant-time compare): a bad or expired link is
  403, a clip replaced since is 404. Then it sends the private file. The only way to get a link is the scan, which is gated
  by `readerOrStaffMiddleware`.
- **One copy.** `services/signedLink.logic.ts` (`linkKey`, `signLink`, `linkIsValid`) is the only place links are signed
  and checked. A future file for a device that can't sign in uses it with its own purpose string. It never replaces the
  session for a person.
- **Moving the old clips.** `moveSpeechClipsPrivate()` runs at start-up (`server.ts`, before listening). For each row still
  pointing at `/uploads/speech/`, it copies the file into the private folder (under a temporary name, then renames it),
  rewrites the row to the file name and deletes the public copy. It then deletes the `.wav` files left in the public folder
  that no row points to. It does nothing when both roots are the same folder, and it is safe to run on every start.

## Consequences
- A link that leaks works for at most 5 minutes, for one clip. It can't be withdrawn inside those 5 minutes, except by
  changing `JWT_SECRET`, which also signs everyone out.
- The same server makes and checks `exp`, so no device clock is involved. The reader must fetch the clip within 5 minutes of
  the scan, which it does, since it plays it straight away. A reader still holding an old `/uploads/speech/…` path gets a 404
  and a fresh link on the next scan.
- **The link is only as safe as the scan.** Until an attendance reader key is set, the scan is open, so anyone with a card
  number gets the child's name and a fresh link. As of 2026-12-15 no key is set on test or production (`KNOWN-DEBT.md`).
- A clip whose file was lost before the move keeps its row. The page says the file is gone, and an admin regenerates it.
- Proof: `signedLink.logic.test.ts` (unit), `students.greetingClips.test.ts` (integration), and the route's entry in
  `securityPolicy.ts`.

## Alternatives rejected
- **Keep clips public with random names.** That is a child's name behind nothing but a file name, with a 7-day cache and
  every old clip left behind. It also breaks "Files go through one service" (`ARCHITECTURE.md`).
- **Ask for the reader key on the audio GET.** It protects nothing while no key is set, and it ties playback to the reader
  sending a header on its audio fetch. A signed link works with a plain GET.
- **Put the audio inside the scan response.** Every tap would carry a whole WAV file, and the reader's contract
  (`speechUrl`) would change.
- **A JWT as the link.** It would put a session-shaped token in a URL and use one secret for two kinds of token. A derived
  key with its own label keeps them apart.
- **A long-lived link or a stored token per clip.** It needs storage and a way to withdraw it. A 5-minute link needs
  neither.
