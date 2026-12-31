# 0080. A nominated moment opens a sheet with the nominator's note and the files, read on open, for whoever may read the person's moments; the receiver now sees the note

- **Status:** **Superseded in part by 0089** (2026-12-31: on a moment the nominator's words go only to the person, the
  nominator, and whole-school HR and admins; a line manager outside HR opens it without them). Accepted 2026-12-31: built on `dev` 2026-12-30, not yet committed or released (the main session, with the user's go-ahead to decide overnight). Was Proposed (the user, 2026-12-30: "if have attachment, allow user to click to view it. this is to encourage their
  positive behavior"; asked, "Note + who nominated" and "Only whoever can already see them"; the designer's data shape,
  UI-CONVENTIONS §5 "A moment opens"; design by the architect; **not built**, Proposed until built). The user answered both
  follow-ups the same day: **"Only new ones from now"** (which notes the receiver sees) and **"Yes, every nominated moment"**
  (a moment opens with or without files). **Supersedes in part:**
  - **0052:** the moments reply "never sends the note". The note now comes in its own read, not in the list.
  - **0054:** a moment's files leave the list and come with that read. Who may open them is unchanged.

  The receiver seeing the nominator's words reverses `requirements/points-rewards.md` BR-PTS-180 and 241 (Q36). The business
  analyst rewords them. Follows 0045 and 0055 (requests, self-nominations).
- **Recorded:** 2026-12-30

## Context
A moment is a grant that carried a core value (`isMoment`, `strengths.logic.ts`). When it came from a nomination, the links
already exist:
- `PointsRequest.transactionId` = the moment's id (the grant). The request is `APPROVED` and holds the nominator's `note`
  (≤ 500).
- `PointsRequestFile.transactionId` = the moment's id, for the files the grant now owns (ADR 0054).
- The grant itself keeps `suggestedByName` (shown to the receiver, BR-PTS-171) or `selfRequested`. Its `note` is "for
  managers and HR" (BR-PTS-91), and **never to the person**.

Who reads moments today:
- `GET /teachers/:teacherId/strengths/moments` behind `strengthsReader()`: the person; anyone above them in the line;
  whole-school HR; admins. An admin's View Staff App window counts as the person (0067).
- The moments reply sends each moment's `files`. The moment file route (`…/moments/:momentId/files/:fileId`, the same gate,
  `grantFileFor`) opens them for exactly these readers. The requester gets nothing after approval unless they're one of them
  (BR-PTS-241).

So today's attachment rule is "whoever may read the person's moments". There is **nobody who sees a moment but may not open
its files**. "Sees the moment without the attachment" applies to no one.

## Decision
- **One rule for everything in the sheet: whoever may read the moments may open it.** The route keeps `strengthsReader()`.
  The files rule (0054, grant-owned) is unchanged and stays the one copy (`grantFileFor`).
  - The nominator not in the line still gets nothing, the note included.
  - Managers in the line, whole-school HR and admins already see this note on Staff points (BR-PTS-91), so for them nothing
    new is shown.
  - **The only new reader of the note is the receiver.**
- **The list** (`momentsFor`, `strengths.service.ts`) drops `files` and `canRemoveFiles`. Each moment gains:
  - `nominated`: it came from an approved request, found by `transactionId`;
  - `fileCount`: the grant's files, gone ones included;
  - `onlyPdf`;
  - `canOpen`: the pure `momentOpens({ nominated })` in `strengths.logic.ts`. It is true for **every** moment from an approved
    nomination, with or without files (the user: "every nominated moment"), and false for a direct grant. It never depends on
    `fileCount`. Every reader of the list may open, but the screen still asks the server rather than assuming. The row's
    marker follows `canOpen`; `fileCount` / `onlyPdf` only change what the marker looks like.

  "Nominated by" stays `suggestedByName`, the name kept at approval. No note, file id or request id is in the list.
- **The sheet's read:** `GET /api/teachers/:teacherId/strengths/moments/:momentId`, chain `authMiddleware` →
  `strengthsReader()` → handler.
  - **It refuses with 404** unless the grant exists, is this person's, passes `isMoment`, and has an `APPROVED` request with
    `transactionId = momentId`. A direct grant doesn't open. This uses one shared look-up, `momentGrantOf(teacherId,
    momentId)`, which `grantFileFor` also uses, so the two routes can't drift.
  - **It returns** `{ id, rule, date, suggestedByName, selfRequested, note, files: SentFile[], canRemoveFiles }`.
  - **`note`** is the request's `note` (never the grant's), when `mayReadMomentNote({ isOwner, selfRequested,
    receiverSeesNote })` allows it, else null. That rule is pure, in `strengths.logic.ts`:
    - non-owners: always;
    - the owner: their own self-nomination always; a colleague's note only when that request's `receiverSeesNote` is 1,
      that is, sent from a form that told the nominator (below).
    - With the note withheld, the sheet still opens: activity, date and "Nominated by".
  - **`files`** come from `sentFile` as today. The array is empty when the moment has none, and the sheet then shows no files part. `canRemoveFiles` is `isWholeSchoolHr` (the take-down route still checks for
    itself).
  - Never sent: who approved it, the points, any account id or email.
  - **Not logged** (BR-PTS-199: not an appraisal).
- **Point history is unchanged.** The person still gets no note there (BR-PTS-91). The note reaches them only in this sheet.
- **Data:** add an index `PointsRequest_transaction_idx` (`transactionId`) through the start-up `ALTER` list, because the list
  now looks requests up by grant id. Add `PointsRequest.receiverSeesNote` TINYINT(1) NOT NULL DEFAULT 0, so every existing
  request stays hidden from its receiver. Re-dump `schema.sql`, update the `dbTableNotes.ts` line, run `arch:gen`.
- **`receiverSeesNote` is stored from what the form told the nominator, never set by the server on every send** (code
  review, 2026-12-30). The new Nominate form sends `receiverToldNote: true` with the request; `send`
  (`pointsRequests.service.ts`) stores `receiverSeesNote` from that flag, and a request without it stores 0. Nothing else
  writes the column.
  - Why: a nominator still on an old bundle (a phone tab left open across the release) sends from a form that never said
    "⟨Name⟩ will see what you write". Setting 1 on every send would show those words to the receiver all the same.
  - A self-nomination doesn't need the flag: `mayReadMomentNote` lets the owner read their own words whatever it says.
- **The Nominate form** gets one must-know line where the words are written: **"⟨First name⟩ will see what you write."**
  It's on colleague requests only. A self-nomination's words are the owner's own.
- **Frontend:**
  - `api/strengths.ts`:
    - the `StrengthMoment` type is the new list shape;
    - `fetchStrengthMoment(teacherId, momentId)`;
    - the key `momentKey = (t, m) => ['points-strengths', t, 'moments', m]`. It sits under `momentsKey`, so invalidating
      the list refreshes open sheets too.
  - Files keep `momentFileKey`.
  - A take-down invalidates every cached moments list (`['points-strengths', *, 'moments']`, which covers the open
    sheets), plus My requests and `['points-hr', 'requests']`, as today.
  - The sheet: activity, date, "Nominated by ⟨name⟩" or "Self-nominated", the note, then the files in `PrivateFileViewer`
    (no Download, as 0054 D). It is shared by My strengths, Moments and the staff record's Strengths section. All three move
    from the in-row thumbnail to the row's small icon (`fileCount`, `onlyPdf`). Loading, error and "no longer available"
    states are per the designer.

## Which notes the receiver sees (answered: "Only new ones from now")
The nominators' notes so far were written while the receiver could never read them. The "If it's approved, ⟨name⟩ will see
that you suggested it" line said only the name would be shown, and that line was removed 2026-12-23.

So the receiver sees the note only on nominations whose form told the nominator (`receiverToldNote` sent, so
`receiverSeesNote` = 1). Managers and HR see every note, as today (BR-PTS-91).

## Consequences
- Moments open even without files, which is the encouragement the user asked for.
- The list gets lighter: no file rows to the browser until a sheet opens.
- One more request per opened sheet.
- The staff record's Strengths section changes with the rest. It used to show thumbnails inline.

- A nomination already waiting at release keeps `receiverSeesNote` = 0 even if it is approved later: it was written before
  the form said so. So does one sent after the release from an old bundle, without `receiverToldNote`.

## Alternatives rejected
- **Every note, old ones included.** Words written in confidence would surface. The user chose new ones only.
- **Opening only moments with files.** The user chose every nominated moment.
- **The note in the list reply.** That sends every note for every row on load, and the designer asked for none.
- **A separate gate for the sheet.** Its readers are exactly the moments' readers, so a second rule could only drift.
- **The grant's `note`.** For a direct grant it is HR's or the manager's own note, which is never for the person. Only the
  request's words are the nominator's.
- **`send` sets `receiverSeesNote` = 1 on every new request** (the first design). It trusts that every sender saw the new
  line. A tab still on the old bundle never showed it, so those words would reach the receiver unannounced.
