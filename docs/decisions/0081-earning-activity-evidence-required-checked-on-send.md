# 0081. An earning activity may require evidence: `PointsEarningRule.evidenceRequired`, checked when a nomination is sent, with the files' all-or-nothing upload; the options tell the form

- **Status:** Accepted 2026-12-31: built on `dev` 2026-12-30, not yet committed or released (the main session, with the user's go-ahead to decide overnight). Was Proposed until built (the user, 2026-12-30: "some action require attachment right?"; asked, "Per activity:
  Optional / Required" and existing activities "All Optional"; design by the architect). Extends 0054 (a request's files,
  all or nothing) and 0055 (nominating yourself). Changes nothing those records decided.
- **Recorded:** 2026-12-30

## Context
Photos, videos and PDFs on a nomination are optional for every activity (§6.17, ADR 0054). `send` in
`services/pointsRequests.service.ts` does the following:
- checks the uploaded files with `requestFileProblem` (count, type, size: `pointsRequestFiles.logic.ts`);
- reads the activity from `requestableRules()` and checks it allows this kind of request (`allows`);
- saves the request and its file rows in one commit.

The controller runs all of this inside `keepFilesOnlyIfSaved`, so any refusal throws the uploaded files away.

## Decision
- **Data:** `PointsEarningRule.evidenceRequired` TINYINT(1) NOT NULL DEFAULT 0, through the start-up `ALTER` list in
  `server.ts`.
  - The default puts every existing activity on Optional.
  - Add it to `db/schema.ts` and `CREATE TABLE`, and re-dump `schema.sql`. No new table.
  - It is one switch for both kinds of request: for a colleague and for yourself.
- **The one rule:** `evidenceProblem(rule, fileCount)` in `pointsRequestFiles.logic.ts`, beside the file limits. It returns
  "Add a photo, video or PDF. “⟨activity⟩” needs evidence." when `evidenceRequired` is set and there are no files, else null.
  The browser mirrors it in `pages/rewards/requestForm.ts` (parity test).
- **Where it's checked:** in `send`, right after the rule is found and `allows` passes, and before any lock or insert. It
  refuses with 400 `{ code: 'EVIDENCE_REQUIRED' }`.
  - `requestFileProblem` still runs first, so a bad file is reported as a bad file.
  - The refusal goes through `keepFilesOnlyIfSaved` like every other refusal, so nothing is kept.
  - It is checked against the rule as read at send. A switch turned on while the form was open refuses the send with this
    reason, which is the right outcome. Approving doesn't check it again: a file HR takes down later doesn't block the
    decision.
- **Options:** `requestableRules()` adds `evidenceRequired` to each rule, so `GET …/points/requests/options` carries it for
  both kinds. The form marks the files field Required and keeps Send off, with the reason, until a file is added (the app's
  disable-until-valid rule). How to earn's rule list doesn't get it: the screen doesn't show it.
- **Settings write:** `evidenceRequired: z.boolean().optional()` on the earning rule's create and patch schemas
  (`points.controller.ts`; `patchOf`). `createEarningRule` / `updateEarningRule` save it (`pointsSettings.service.ts`).
  `managedRules` returns it, and Settings → Earning rules shows Evidence: Optional / Required. Gates are unchanged.
- `npm run arch:gen`.

## Consequences
- An activity can insist on proof without HR having to decline bare nominations.
- It is checked only when a nomination is sent. Direct grants by a manager never carry files (BR-PTS-240) and aren't
  affected.
- **Overlap with ADR 0080, being built at the same time:** both change `send` (0080 sets `receiverSeesNote` in the insert;
  this adds a check before it), the `ALTER` list, `db/schema.ts`, `schema.sql` and the Nominate form (`RequestPointsPage.tsx` /
  `requestForm.ts`). Build them one after the other, or merge with care, and re-dump `schema.sql` once, after both.

## Alternatives rejected
- **Separate switches for colleague and self-nominations.** Nobody asked for it. One switch can be split later.
- **Checking again on approve.** A take-down or a file lost on disk would then block a fair decision. The evidence was there
  when it was sent.
