# 0018. Staff noticeboard: the audience is worked out live on the server; one seen table for notices and school news; hard delete leaves a deletion record; edits carry a version

- **Status:** Accepted 2026-12-01 (FB-19, `requirements/staff-noticeboard.md`; built v1.221.0, on test with the categories in v1.224.0; the user approved the plan's choices
  the same day). Who may post is decision 0019. **Extended by 0022** (school events: the seen table gains `itemKind`
  `EVENT`; an event is unread again by clearing its seen rows; events carry a version and a 409 the same way).
- **Recorded:** 2026-12-01; detailed the same day, before building (the 409 says who changed the notice and when; Remind doesn't
  raise the version; the board reads school news seen state without writing it)

## Context
The noticeboard (BR-NB-1 to 38) sends notices to Everyone or to branches and / or departments. The user wants the audience
"worked out live": a joiner, or someone who moves branch or position, sees the current notices without anyone re-sending them
(BR-NB-6). Every notice records Seen; some also ask "I've read this", with a read list and Remind. School news (new enrolments)
also shows on the board, and the user decided on 2026-12-01 (Q10) that it **counts in the unread number**, so each staff member's
"seen" of a school news post must be recorded too. Delete is allowed at any time and must remove everything except a short
deletion record (BR-NB-22, 31). Anyone who may post can edit any notice, so two people can edit the same one at once.

## Decision
- **The audience is stored as a rule, not a list of people.** `StaffNotice` keeps `audienceEveryone` plus `audienceBranchIds` and
  `audienceDepartmentIds` (JSON id lists). Who is in it is worked out on every read by one pure function
  (`inAudience` in `services/staffNotices.logic.ts`) over the current staff list: activated sign-ins linked to a staff record that
  is active and hasn't left (`hasLeft`), with their `Teacher.branchIds` and `Position.departmentId`. Branches and departments
  chosen together must both match. Ids that no longer exist (a removed branch) match nobody; they never fall back to Everyone.
  No per-person delivery rows are written when a notice is posted.
- **Reading is open to every signed-in user and filtered by the server.** The staff read endpoints have no module or function
  rule; each one answers only with notices whose audience includes the caller (nothing for a sign-in without a staff record).
  They are listed with that reason in `src/tests/securityPolicy.ts` (decision 0002). Drafts, withdrawn notices, the read list,
  the history and deletion records are only for people who may post, and admins.
- **One seen table for both kinds of item.** `StaffNoticeSeen` (`itemKind` `NOTICE` | `SCHOOL_NEWS`, `itemId`, `teacherId`,
  `seenAt`, `confirmedAt`), unique on (`itemKind`, `itemId`, `teacherId`). Keyed by the staff record, not the sign-in, so it
  survives a re-invited account. Writes are idempotent (`INSERT … ON DUPLICATE KEY UPDATE` keeping the first time). Confirmation
  is only ever set on a `NOTICE`. The unread number counts current notices for the caller plus school news posts still on the
  board (14 days, not hidden) with no seen row. A notice is seen when it's opened; **a school news post is seen when it's shown
  in the Notices list** (its whole text is on the row), never because Home showed it. Reading the board never writes: it
  returns each post's seen state as it was before this visit, and the screen marks the posts it drew as seen afterwards
  (`POST /api/school-news/seen`), so they still look new on that visit. School news seen rows older than the
  board's window are purged at start-up.
- **The poster counts as Seen** on a notice they post, and as **Confirmed** when it asks for confirmation (they wrote it), recorded
  when it's posted. An "ask everyone again" edit records the editor the same way. The poster is never notified of their own notice.
- **"Ask everyone again" snapshots, then clears.** In one transaction: the notice's seen and confirmed rows, with names, and the
  earlier title and text go into a `StaffNoticeEvent` (`ASKED_AGAIN`), then the rows are deleted, so everyone is Not yet (unread and
  waiting again) and the audience gets "Updated notice". **Switching confirmation on for a posted notice is the same step**
  (the user, 2026-12-01). The history is append-only (`StaffNoticeEvent`: posted, edited, asked again, pinned, unpinned, reminded,
  withdrawn, put back; who by id plus their name at the time).
- **Delete is a hard delete with a separate deletion record.** One transaction counts the audience, seen and confirmed, writes a
  `StaffNoticeDeletion` row (title, posted by and when, deleted by and when, the three counts; no text, no names of readers) for a
  notice that was ever posted, then deletes the notice, its seen rows and its events. A draft leaves nothing. The attachment files
  are removed after the commit. The deletion record is a separate table so no column of the deleted notice can linger.
- **Edits carry a version.** `StaffNotice.version` goes up on every change to the notice itself (edit, post, pin, withdraw, put
  back), and the same write stamps `updatedAt`, `updatedByUserId` and `updatedByName` (the name at the time). An edit or the
  posting of a draft sends the version it started from; the update is `… WHERE id = ? AND version = ?`. When no row matches and the
  notice still exists, the server answers **409** `{ message, notice, updatedByName, updatedAt }`, with the notice as it is now
  (the form works out what changed by comparing it with the copy it started from) and who changed it last and when. When the
  notice is gone (deleted meanwhile), it's a plain **404**. Pin, withdraw and put back are single intents that don't overwrite
  text: they don't need the version, but they raise it. **Remind and delete don't raise it:** Remind changes only
  `lastRemindedAt`, which no form edits, so a Remind never makes someone's edit fail; seen and confirm don't touch the notice row.
- **Remind once a day** is enforced by a conditional update on `lastRemindedAt` (Malaysia calendar day), so two presses at once
  send one round.
- **Show until is a calendar date** (`DATE`, Malaysia time), current up to the end of that day; compared with `malaysiaDate(now)`
  (`services/staffAccess.service.ts`, the one copy of the Malaysia day). It is set once when a notice is started and never moves by
  itself (BR-NB-30).

## Consequences
- A joiner or a mover sees the right notices with no background job and no re-send; the read list always shows the current
  audience. The cost: "who was in the audience on the day it was posted" isn't kept. Records of people who left the audience stay
  in the seen table and show in the history, not in the read list.
- Every list and count loads the staff list (a few hundred rows) and filters in code. Fine at this size; revisit with an index
  table only if a school grows far beyond it.
- Deleting is final, including the evidence that staff were told (a risk the user accepted); Withdraw is the way to keep it.
- 409 on a stale edit is a new pattern here. The edit form must handle it (say who changed it, when and what; show the latest;
  keep what the person typed) rather than show a bare error.
- The seen table grows by about one row per staff member per notice and per school news post; school news rows are purged.

## Alternatives rejected
- **Fix the recipient list when posting** (one delivery row per person). Simple counts, but joiners and movers would never see
  current notices without a re-send, which the user ruled out (Q2 "worked out live").
- **A seen table per kind** (`StaffNoticeSeen` and `SchoolNewsSeen`). Two copies of the same read / unread logic for one count.
- **Soft delete** (a `DELETED` status, text blanked). The user wants the notice gone; a blanked row risks a column being missed.
  A separate record makes "no text, no names" true by construction.
- **Last save wins.** BR edge case: the later save must not silently overwrite the earlier one.
- **Exclude the poster from the read list** (the business analyst's first suggestion). It needs an exception in every count; the
  poster really has read it, and recording it keeps "12 of 12" honest.
