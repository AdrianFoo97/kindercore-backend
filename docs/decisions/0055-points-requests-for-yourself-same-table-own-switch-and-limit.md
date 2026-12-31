# 0055. A request for yourself is a points request whose requester is its receiver, with its own switch and limit on the rule; the grant is marked, never "Suggested by"

- **Status:** Accepted (the user asked for it on 2026-12-23: "staff can reqeust points for their own. (if the earning rules
  allow it) e.g. writing reflection", then "similarly should have limit"; design by the architect, 2026-12-23; being built on
  `dev`, not committed). The requirement is `requirements/points-rewards.md` §6.18 (FB-131, BR-PTS-243 to 260, AC-PTS-277 to
  292), Agreed. **Q43 answered (b)** by the user on 2026-12-23: "we want everybody know they are doing things acocording to our
  core value". An approved self-request **is a moment** on My strengths, like any approved grant whose rule has a core value,
  with the person as its giver (once a day per value, BR-PTS-185, 254), and its files move to the grant as a colleague's do
  (BR-PTS-258). This replaces the working default (a) the record was first written on.
  **Amends 0045** (sending for yourself was refused; one bell, not two; no bell on close), **0049** (a second limit, read for a
  self-request), **0052** (the recogniser of a self-requested grant is the person) and **0054** (who opens a self-request's
  files while it waits or once declined or closed). Follows 0004, 0009, 0042 and 0050.
  **Amended by 0088** (2026-12-31, not built): "the staff list still never gets a limit" now has one exception, the
  received limit (`receiveLimit`, 0071). `selfRequestLimit` stays HR-only.
- **Recorded:** 2026-12-23

## Context
0045 lets staff ask for points for a colleague, and `sendRequest` refuses yourself ("You can’t ask for points for yourself.").
Some good work only the person can point to: a written reflection, a course finished, a display put up. They should ask, and
someone above them decide, exactly as for a colleague. Nobody grants points to themselves, admins included (BR-PTS-5, 0042).

What already fits:
- **Who decides.** `decidersFor` (`pointsDeciders.logic.ts`) walks `managerChainOf`, which never includes the person it starts
  from, skips the requester, and its admin fallback leaves out both the requester and the colleague. `pointsRefusalOf` refuses
  `own` first, admins included. With requester and colleague the same person, both already leave them out.
- **The limit's count and lock.** 0049 counts and locks the range (`requesterTeacherId`, `teacherId`, `ruleId`, `sentMonth`) on
  `PointsRequest_count_idx`. A self-request's rows are exactly those whose requester is the colleague. No colleague request is
  ever in that range, and no self-request is ever in a colleague range. The index separates the two limits by itself.
- **The waiting list** already drops every row about the reader (`r.teacherId !== reader.teacherId`), so a person's own
  self-request never reaches their To approve.

What doesn't fit:
- **`suggestedBy*` is the recogniser.** `strengths.logic.ts` counts a moment per `suggestedByUserId ?? createdByUserId`. Writing the
  person into it would make a moment "Suggested by ⟨own name⟩" (against BR-PTS-253, 254).
- **Two bells to one person** on approval (`MY_POINTS` and `MY_POINTS_REQUEST`), and a bell to a leaver on close.
- **Trading counts** (BR-PTS-176) are about two people.
- **0054's first file rule** gives the receiver a 404 while the request owns the file. Here the receiver is the sender.

## Decision

### Data
- **`PointsEarningRule.staffCanRequestSelf`** `TINYINT(1) NOT NULL DEFAULT 0`: staff may request it for themselves (BR-PTS-243).
  It is separate from `staffCanRequest`, which keeps its meaning: for a colleague. A rule may allow neither, either or both.
- **`PointsEarningRule.selfRequestLimit`** `INT NULL DEFAULT 1`: 1 to 31 a Malaysian month, or **null for no limit**
  (BR-PTS-244), as `requestLimit` (0049). In `schema.ts` with `.default(1)`.
- **`PointsTransaction.selfRequested`** `TINYINT(1) NOT NULL DEFAULT 0`: this grant was approved from the person's own request.
  `suggestedByUserId` and `suggestedByName` stay null on it. It is the grant's own fact, like `suggestedBy*`, so the history and
  strengths read it from the row, with no join to `PointsRequest`.
- **No change to `PointsRequest`.** A self-request is a row whose `requesterTeacherId` equals its `teacherId`. One pure helper,
  `isSelfRequest(r)` in `services/pointsRequests.logic.ts`, is the only test for it. It compares staff records, never sign-in
  ids, because a sign-in removed and invited again gets a new id (as `sentBy` already allows).
- **Migration (0009):** the three columns go in `CREATE TABLE` and in the `ALTER` list in `server.ts`. Adding a column with a
  default fills existing rows, so every existing rule starts with the switch off and a limit of 1 (AC-PTS-277), and every
  existing grant is not self-requested, which is true. No start-up step. Re-dump `schema.sql`, run `npm run arch:gen`. No new
  table, so `dbTableNotes.ts` (`kindercore-frontend/src/pages/`) needs no new line. Its `PointsRequest` line ("A colleague’s
  suggestion …") should say a request may also be for yourself.

### The rule's save and who sees the fields
- The rule save (`patchOf`, the zod schema in `points.controller.ts`) gains `staffCanRequestSelf: z.boolean().optional()` and
  `selfRequestLimit` with exactly `requestLimit`'s schema (`REQUEST_LIMIT_MIN` / `MAX`, nullable, optional). Same gate as
  today: whole-school HR and admins.
- `ruleColumns` in `pointsSettings.service.ts` (sent to staff and HR) gains `staffCanRequestSelf`. Home's tile and How to earn's
  row need it (BR-PTS-256). `managedColumns` (HR only) gains `selfRequestLimit`. The staff list still never gets a limit.
- The waiting counts HR sees on switching off or deleting a rule (BR-PTS-211, 215, 260) already count every waiting request for
  the rule, so self-requests are in them with no change. A test pins that.

### Asking
- **Options** (`GET /teachers/:teacherId/points/requests/options`, unchanged chain):
  - `rules`: active rules that allow either kind, each with `forColleague`, `forSelf`, `requestLimit` and `selfRequestLimit`.
  - `self: { blocked: 'noDecider' | null }`: from `decidersOf([me], asker.id)`. There is no `canGrant` block for yourself
    (BR-PTS-248): `pointsRefusalOf` says `own`, never null, so `blocksFor` can't return it. A test pins that.
  - `colleagues`: unchanged, and never the asker.
  - `askedThisMonth`: unchanged shape. The asker's own pair (`teacherId` = the asker) is the self count. The form reads it by
    comparing the id.
- **Send:** the same body, `{ teacherId, ruleId, note }`. `teacherId` equal to the asker means for yourself. There is no separate
  flag, so the two can't disagree. The checks, in order:
  1. current staff (unchanged);
  2. the rule is active and allows **this kind**. Otherwise 409 `RULE_OFF`. A colleague-only rule refuses a self-request, and
     the other way round (AC-PTS-278). The single `requestableRules()` filter becomes "by kind";
  3. for a colleague, `CAN_GRANT` as today. For yourself, never;
  4. someone can decide. Otherwise 409 `NO_DECIDER`, "Nobody can decide points for you at the moment." (AC-PTS-282);
  5. the limit, in 0049's `lockedTransaction`, the same range read `FOR UPDATE`. The limit read in the transaction is
     **`selfRequestLimit` for a self-request and `requestLimit` otherwise**, through one pure `limitOf(rule, self)` in
     `pointsRequests.logic.ts`. Null takes no lock, as 0049. At the limit: 409 `REQUEST_LIMIT`, `{ code, limit, count, month }`.
     `limitReachedMessage` gains the self wording ("You’ve already asked for yourself under “R” in December. …"), and
     `requestForm.ts` changes with it (0049's rule that the two are changed together).
- **The limits share nothing** (BR-PTS-245, AC-PTS-280). That follows from the range and from `limitOf`. Nothing else counts
  across kinds.
- **My requests:** each row gains `self: boolean` (from `isSelfRequest`), for "For yourself". Still never who decided. Withdraw is
  unchanged.

### Deciding
- **Who decides** is `decidersOf` / `decidersFor` unchanged (BR-PTS-247). With nobody above who may grant, the admins other than
  the person. With none, nobody, so Myself is off. The only admin at the top can't ask for themselves.
- **Nobody approves or declines their own** (BR-PTS-248), admins, whole-school HR and holders of "Grant points" included:
  - `decidable` checks `isSelfRequest(r) && r.teacherId === decider.teacherId` **first** and answers 403 "Someone else decides
    a request for yourself." The person knows the request exists, so 404 would only confuse. After it come the existing receiver
    404, `sentBy` and `pointsChangeRefusal` (`own`), unchanged. That makes three layers.
  - The waiting list's existing filter keeps it out of the person's To approve and its count.
- **To approve rows** for a self-request (BR-PTS-251):
  - `self: true`;
  - `approvedThisYear: null`. The "each way" trading counts (BR-PTS-176) are about two people and aren't shown, so they aren't
    sent;
  - `givenThisMonth`: the person's `earned` rows under this rule dated in the request's `sentMonth`, from anyone (direct grants,
    colleagues' requests, their own). It is one grouped read over the shown self-requests' people and rules, filtered on
    `teacherId`, `ruleId`, `kind` and `date` (`PointsTransaction_rule_idx`). A removed grant is gone, so it isn't counted. It is
    sent on self-request rows only;
  - `ordinal` as 0049, which for a self-request counts only self-requests (the range again);
  - `othersWaiting` is unchanged. It already counts every waiting request for this person and rule, whoever sent it. That now
    includes self-requests on a colleague's row too: the same work asked for twice shows from both sides (BR-PTS-175, 251).
- **Approve** is 0045's transaction. `writeGrant`'s `FromRequest` becomes `{ suggestedBy } | { self: true }`. A self-request
  writes `selfRequested = 1` and no `suggestedBy*`. Approving is still refused when the rule is off or deleted (`RULE_OFF`).
  Turning `staffCanRequestSelf` off stops new requests only (as 0045).
- **History:** both history replies send `selfRequested` with the rest of `ledgerColumns`: the person's, for "Your request",
  and Staff points, for "Requested by themselves" beside "By ⟨approver⟩" (BR-PTS-252, 253). It is the only new key. The person
  still never gets the approver or the note. The exact-keys tests gain this key and nothing else.

### Strengths (Q43 b)
- `isMoment(row)` in `strengths.logic.ts` (earned, with a core value) stays the one test for a moment, used by the moments
  list and the moment file route, **unchanged**: a self-requested grant whose rule has a core value is a moment, and adds to
  `knownForOf` (Home's "Known for", the Leaderboard badge) like any other (BR-PTS-254).
- `recogniserOf` returns the person (a fixed marker, never an id) for a `selfRequested` row, so two self-requests for the same
  value on one day are one moment, while a colleague's request or a direct grant that day counts on its own (BR-PTS-185). It
  never falls back to the approver.
- Each moment carries `selfRequested`, for "Your request" / "Requested by themselves" in place of "Suggested by" (BR-PTS-193,
  254). The two column sets in `strengths.service.ts` add `selfRequested`.
- The Leaderboard, balances and "earned" are unchanged: it is an `earned` row (BR-PTS-250).

### Bells
- **Send:** `POINTS_REQUESTED` to the nearest decider, or the admins, in the self wording: "⟨name⟩ asked for points for
  themselves", with the rule's name. Never their words. `pointsRequestedMessage` takes `self`.
- **Approve: one bell** (BR-PTS-253): `MY_POINTS` to the person, with no "Suggested by". `MY_POINTS_REQUEST` is not sent for a
  self-request.
- **Decline:** `MY_POINTS_REQUEST` with the reason, in the self wording, never who declined.
- **Close for a leaver: none** (BR-PTS-259). `closeLeaversRequests` still closes it in the same statement, and skips
  `notifyEachPerson` when `isSelfRequest`.

### Files (amends 0054)
- **Sending** is unchanged: the same upload, limits, all or nothing.
- **`fileAccess`, request-owned.** The rule takes `self` from the request row (`isSelfRequest`), never from the viewer or the
  URL.
  - **A colleague's request: unchanged.** Rule 1 (the receiver gets 404, even as admin) still comes first, and once it is
    declined, withdrawn or closed its files open for nobody (0054, F).
  - **A self-request that waits** (BR-PTS-257): the person; anyone who may decide it (`pointsChangeRefusal` null, which leaves
    the person out and covers admins); whole-school HR, view only. Nobody else.
  - **A self-request declined or closed:** **the person only**, from My requests, until the files end 30 days after it
    ended (BR-PTS-258). `requesterFiles` (`pointsRequestFiles.logic.ts`) sends them openable, not as gone.
  - **Approved:** as a colleague's. The files are grant-owned, and 0054's grant-owned rules apply unchanged: the person and
    those who may see their strengths, from the moment; nobody else. My requests carries no files (0054, E).
  - **Withdrawn:** 404 for everyone (rule A). The reply carries no files (0054, amendment E).
- **Approve moves them, as for a colleague** (Q43 b): 0054's `UPDATE PointsRequestFile SET transactionId …` runs for every
  approved request, in the same transaction. They are then kept as long as the grant (Q42 "Forever"), and end at once if the
  grant is removed or 30 days after the person leaves (0054 states 3 and 4, BR-PTS-238, 239, 241). Still never on a history
  or the Leaderboard (BR-PTS-234).
- **Clean-up: no new case.** 0054's state table holds as it is: state 1 (withdrawn) and state 2 (declined or closed, 30 days)
  for a self-request too.
  - A person who leaves while one waits: the hourly job closes it, then state 2 ends its files 30 days after the close
    (BR-PTS-259).
- **Take-down** is unchanged: whole-school HR and admins. Its "404 to the receiver of a file the request still owns" also stops
  the person taking down their own while it waits or once declined. They withdraw while it waits, and once declined the files
  end within 30 days. The rows' `canRemoveFiles` (0054, C) follows the same rule.

### Screens (the designer specifies them first)
- **Request points** (`RequestPointsPage.tsx`, `requestForm.ts`): "For" first, Myself or A colleague. Neither is ever hidden; one
  that can't be used is off with its reason. Changing the choice keeps what was typed and marks a rule that doesn't fit. "What
  you did" and its hint. The self limit words. The one line about children in its self form (BR-PTS-246, 255, 257).
- **Home tile and How to earn:** `QuickActions.tsx` `canRequestPoints` and `useAskOff.ts` read
  `staffCanRequest || staffCanRequestSelf`. The tile's aria label and How to earn's row lose "for a colleague" (BR-PTS-256).
- **Settings → Earning rules:** a second switch with the same `RequestLimitField` in `PointsItemForm.tsx`, kept as typed
  (`withSavedLimit` for each kind). The row's last line names each kind with its limit (BR-PTS-260).
- **My requests** "For yourself". **To approve** marks "Requested by themselves", shows `givenThisMonth`, and hides the trading
  counts. Both histories show their label.
- React Query keys are unchanged: the options, My requests, `['points-hr', 'requests']`, and `invalidatePoints` on approve.

## Build order
Each piece is reviewed, tested and committed alone. **This is built alongside 0054, not after it**, interleaved:
- 0055's pieces 1 to 3 touch no file code and don't wait on 0054's piece 0 (the Hostinger upload check), so they go first.
- 0054's pieces 1 and 2 then wrap a `sendRequest` that already knows both kinds.
- 0054's pieces 3 to 5 are built with 0055's piece 4 folded in. `fileAccess` and `endRequestFiles` are 0054's two prove-it-fails
  rules, so they are written and proved once, with the self case in them, never reopened afterwards.
- The request form is one design spec covering both, and both sets of screens are built together and released together.

If self-requests are wanted before files, 0055's pieces 1 to 3 and 5 can be released alone (nothing in them needs 0054), and
piece 4 then joins 0054.

| # | Piece |
|---|---|
| 1 | **Rule fields:** the three columns (migration, `schema.ts`, `schema.sql`), the rule save, `ruleColumns` / `managedColumns`, `arch:gen`. Shows nobody anything, because every rule starts off |
| 2 | **Asking:** `isSelfRequest`, `limitOf`, the options reply (`forColleague`, `forSelf`, `self`), send for yourself under the self limit, `self` on My requests, the self limit words |
| 3 | **Deciding and the grant:** the self refusal first in `decidable`, the To approve fields (`self`, `givenThisMonth`, `approvedThisYear: null`), `selfRequested` on the grant, in both histories and on moments, `recogniserOf` for a self-requested grant, the four bell changes |
| 4 | **Files** (with 0054's pieces 3 to 5): the self branch of `fileAccess` (waiting, declined or closed); approve moves them as for a colleague |
| 5 | **Screens** (with 0054's piece 6): form, Home tile and How to earn, Settings rule form and row, My requests, To approve, history labels |

## Tests
- **Unit**
  - `isSelfRequest`; `limitOf` picks the right column for each kind; the self limit words.
  - `strengthsOf`: a `selfRequested` row with a core value counts, once a day per value with the person as giver; two on the
    same day for the same value are one moment; a colleague's grant or a direct grant that day counts on its own. A
    `selfRequested` row from a rule with no core value is no moment.
  - `decidersFor` with requester = colleague: never the person, whether they are a manager, hold "Grant points" or are an admin.
    The only admin at the top gives null.
  - `fileAccess`, self rows: waiting (the person, a decider, whole-school HR, an admin 200; a colleague and a manager outside
    the line 404); declined or closed (the person only); withdrawn (nobody). The colleague rows unchanged, the receiver first.
  - Clean-up: a declined self-request's file ends 30 days after `endedAt`, not the day before; an approved one's (grant-owned)
    is kept while the grant lives and the person is on staff.
- **Integration** (AC-PTS-277 to 292)
  - The rule save: both switches and limits saved alone; 0, 32 and 2.5 refused; null saved as no limit; existing rules off
    with 1.
  - Kinds: a self-request under a colleague-only rule is refused, and the other way round.
  - **Limits not shared:** with a self limit of 1 and a colleague limit of 3, Aisyah's second self-request is refused, while Mei
    still sends 3 for Aisyah and Aisyah 3 for Ravi. With the limits swapped, the mirror holds. Two self-requests sent at once
    with one left store one.
  - **Nobody approves their own:** Aisyah as admin (with a staff record), as whole-school HR, and as a holder of "Grant points"
    gets 403 on approve and decline. Nothing is granted, the ledger is unchanged, and the request is still waiting. It isn't in
    her To approve or its count. Siti and Priya can approve it.
  - The To approve row: `self`, `givenThisMonth` (a direct grant and a colleague-request grant this month counted; another
    month, another rule and a removed grant not), `approvedThisYear` null, `othersWaiting` counting Mei's request.
  - Approve: `selfRequested` 1, `suggestedBy*` null, one `MY_POINTS` bell and no `MY_POINTS_REQUEST`; on the Leaderboard; a
    moment on My strengths marked `selfRequested`, counted in Home's row and the badge (AC-PTS-285). Decline: one bell, with
    no decider. A leaver's waiting one: closed, and no bell.
  - Both history replies have exactly their old keys plus `selfRequested`. The options reply has no `canGrant` for yourself.
    HR's waiting count on switching a rule off includes self-requests (AC-PTS-292).
  - Files: the self matrix through the route. A declined one opens for the person only, for 30 days, then is "no longer
    available". An approved one's files move to the grant and appear on the moments reply, as a colleague's do.
- **Security matrix** rows:
  - `POST /points/requests/:id/approve` and `/decline` on your own self-request, as admin, whole-school HR and Grant holder: 403;
    as the manager above: 200; as an unrelated teacher: 403 (the gate);
  - `GET /points/requests/:id/files/:fileId` on a self-request: as listed under unit tests;
  - `POST /teachers/:teacherId/points/requests` for yourself under a colleague-only rule: 409.
- **Prove it fails** (the riskiest two):
  1. **Nobody approves their own, admins included.** The guard has three layers, so breaking one leaves the test green. Make
     `decidable` return the request unchecked, and the admin-approves-own test must go red (a grant is written).
  2. **The limits are not shared.** Make the self send read `requestLimit` instead of `selfRequestLimit` (or `limitOf` ignore
     `self`), and the AC-PTS-280 test must go red.
- **Test Catalog** entries for each new or renamed test (the tester's).

## Consequences
- A school can now let staff claim points. HR controls it per rule, with its own limit, and every claim still needs someone
  above to approve it. The approver sees it marked, with how often they ask and what they've been given under the rule this
  month.
- The same work can be claimed twice, by the person and by a colleague. Nothing refuses it; the approver sees both
  (`othersWaiting`, `givenThisMonth`).
- The only admin at the top, or anyone with nobody above who may grant and no other admin, can't ask for themselves.
- 0054's rule "the receiver never opens a file the request owns" now has an exception, read from the request row: a waiting,
  declined or closed self-request. That is the riskiest line in this record. 0054's first prove-it-fails test must still be
  run against a colleague's request.
- After a self-request is declined or closed, only the person can open its files. Once approved they are the moment's, so a
  decider above the person can look again from the strengths view; one who can't see their strengths can't.
- A person can raise their own strengths by asking, one moment a day per value at most, and only through someone above them
  approving each claim, under the rule's own monthly limit. The user chose this (Q43 b): the point is that everyone sees they
  live the core values.
- More files are kept "Forever" (0054's disk estimate grows with self-requests).
- `selfRequested` is one more column in `ledgerColumns`. Any other reader of the person's history (exports, the dummy seed) gets
  it too. The dummy seed writes 0.

## Alternatives rejected
- **Putting the person in `suggestedBy*`.** Strengths would count it with the person as recogniser, and every screen would say
  "Suggested by ⟨own name⟩" unless each one remembered not to.
- **A `kind` column on `PointsRequest`.** It would hold a fact the two ids already hold, and could disagree with them.
- **Working out "self-requested" by joining the grant to its request.** Every history and strengths read would need the join,
  and a direct grant has no request. The fact belongs on the grant, as "Suggested by" does.
- **One limit shared by both kinds.** BR-PTS-245 says they share nothing. With one, colleagues' praise would use up the person's
  own claims.
- **A separate table, or a separate approval chain, for self-requests.** It would copy the request, its lock, its deciders and
  its clean-up, which is a second copy of one-copy logic (0004).
- **Q43 (a): a self-requested grant is no moment, and its files stay with the request and end 30 days after approval.** The
  record's first working default. The user chose (b) on 2026-12-23. It would also have needed an extra clean-up case and a
  skipped owner move, both now gone.
