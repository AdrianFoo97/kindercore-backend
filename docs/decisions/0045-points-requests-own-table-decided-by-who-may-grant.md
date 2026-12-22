# 0045. A colleague's points request is its own record, decided by whoever may grant that person; approving makes an ordinary rule grant

- **Status:** Accepted (user 2026-12-20: a switch on each earning rule, staff ask for a colleague, a superior approves;
  technical design by the architect; its open questions answered by the BA the same day). **Built:** pieces 1 (`1e58776`), 2 (`eba1606`) and 5 (frontend 1.261.0) are on the test site; pieces 3, 4 and 6 are in dev,
  not yet committed, going out in 1.263.0. None in production. FB-115,
  `requirements/points-rewards.md` §6.14 (BR-PTS-164 to 182, 205, 206; AC-PTS-183 to 196, 224, 225).
  **Superseded in part by 0049**: a limit on each rule, counted under a range lock, replaces the once-a-month
  unique key and the clearing of `onceMonth`. Needs 0044 piece 4. Follows 0003, 0004, 0006, 0009, 0023 and 0042; changes none of them.
- **Recorded:** 2026-12-20

## Context
A colleague often sees good work that the supervisor misses. The user wants staff to put a colleague forward, with the
supervisor deciding. Points still move only by a person's decision (0006), and who may change whose points is already one rule
(0042). Three things are missing: somewhere to keep a request, a way to find who can decide it, and a trace of who suggested
the grant.

## Decision

### Data
- **`PointsEarningRule.staffCanRequest`**: `TINYINT(1) NOT NULL DEFAULT 0`. Set by whole-school HR on the rule, off at first.
- **`PointsRequest`** (new table):

| Column | Meaning |
|---|---|
| `requesterUserId`, `requesterTeacherId`, `requesterName` | Who asked, with their name at the time |
| `teacherId` | The colleague |
| `ruleId`, `ruleLabel` | The rule, and its name when asked, so a deleted rule can still be named |
| `note` | What they saw, 1 to 500 characters |
| `status` | `WAITING`, then one of `APPROVED`, `DECLINED`, `WITHDRAWN`, `CLOSED`. Final once it leaves `WAITING` |
| `onceMonth` | The Malaysian month sent (`YYYY-MM`); null once withdrawn or closed |
| `endedAt` | When it left `WAITING`, however it ended |
| `decidedByUserId`, `decidedByName`, `reason` | Who approved or declined it; `reason` is for a decline |
| `amount`, `transactionId` | The points given and the ledger row, once approved |

- **Once a month** is a unique key on (`requesterTeacherId`, `teacherId`, `ruleId`, `onceMonth`). A null never clashes, so a
  withdrawn request can be sent again. A clash is answered with 409, not an error. A `CLOSED` one doesn't count either
  (BR-PTS-174).
- **`PointsTransaction.suggestedByUserId`, `suggestedByName`** (both nullable): the requester, on an approved request's grant.
  The id never leaves the server, like `createdByUserId` (0044).

### Who decides
- **The rule is `pointsRefusalOf` (0042), plus: not the requester.** It already refuses the receiver. No second approval chain.
- A new service, `services/pointsDeciders.service.ts`, answers the reverse question, "who may decide for this person?":
  - Walk `managerChainOf`, nearest first. Take the first who has an active account, is current staff, holds "Grant points"
    and isn't the requester.
  - With none, every admin with an active account, except the requester and the receiver.
  - With no admin either, nobody can decide, and the colleague can't be picked.
- The nearest one is only who gets the bell. The server checks the rule again at the moment of deciding, so a changed
  Reports-to or access role counts at once.
- For the picker, look up roles once for each distinct manager, not once for each colleague.

### Approving is a rule grant
- It calls the same function as the grant route (0044 piece 4), inside one transaction:
  1. lock the receiver's ledger (`lockTeacherLedger`), then the request row `FOR UPDATE`;
  2. if it isn't `WAITING`: 409 `ALREADY_DECIDED`, with who decided and when;
  3. write the grant: the rule's name, points and core values as they are now, dated today, the request's words as its note,
     the approver as the granter, the requester as "Suggested by";
  4. mark the request approved.
- The approver's screen sends the points it showed. If the rule's points differ now: 409, nothing granted (as 0044).
- **The rule is switched off or deleted: 409 `RULE_OFF`.** A direct grant lets a switched-off rule through (0044), because the
  granter picked it moments earlier, while it was on. A request can wait for weeks, and approving it is a new decision. The
  shared function takes this as an option, so both cases sit in one place.
- Turning off `staffCanRequest` stops new requests only.
- **Decline, withdraw and close** each change one row, only `WHERE status = 'WAITING'`. No row changed means it was already
  decided: 409.

### Endpoints
Every route starts with `authMiddleware`. On the staff routes `:teacherId` is the **requester**.

| Endpoint | Who | What |
|---|---|---|
| `GET /teachers/:teacherId/points/requests/options` | `ownTeacher()` | Rules that allow requests; colleagues by **name only**, each with why they can't be picked (`canGrant`, `noDecider`) or null. Current staff who share a name (`nameKey`) also get their branch, and their position when the branch is the same too (BR-PTS-166) |
| `GET /teachers/:teacherId/points/requests` | `ownTeacher()` | My requests: rule, colleague, words, status, a decline's reason. **Never** who decided (BR-PTS-172) |
| `POST /teachers/:teacherId/points/requests` `{ teacherId, ruleId, note }` | `ownTeacher()` | Send. The server checks every rule the screen shows |
| `POST /teachers/:teacherId/points/requests/:id/withdraw` | `ownTeacher()` | While it waits |
| `GET /points/requests` | `pointsReader()` | Waiting ones, oldest first: those the reader may decide. Whole-school HR also gets the rest, view-only, with the reason (BR-PTS-205). Each row has the rule's points now, how many others wait for the same colleague and rule, and the approved count each way this year |
| `POST /points/requests/:id/approve` `{ amount }` | `pointsCorrector()`, then the rule on this request | As above |
| `POST /points/requests/:id/decline` `{ reason }` | same | The reason is required (`reasonField`) |

- **The receiver never learns of a request that isn't approved**, even as an admin or whole-school HR: it is left out of their
  list, and approve and decline answer 404. The requester doesn't get their own in `GET /points/requests` either.
- Someone who may already grant that colleague is refused with 409 `CAN_GRANT`; the screen sends them to Grant points.
- "This year" is the Malaysian calendar year it was approved in (`endedAt`).

### Bells
- `POINTS_REQUESTED` to the nearest decider, or to the admins: "⟨requester⟩ suggested points for ⟨colleague⟩" and the rule's
  name. **Never the requester's words**, which may mention a child.
- `MY_POINTS_REQUEST` to the requester: approved, declined with the reason, or closed.
- The receiver gets the usual `MY_POINTS` bell, with "Suggested by ⟨name⟩".
- Approve, decline and send give their bells after the commit, as grants do.

### When the colleague leaves
Nothing runs when a Last Working Day passes, so a job does it at start-up and every hour: waiting requests for anyone who
isn't current staff (`isCurrentStaff`) become `CLOSED`, and the requester's bell is written in the same transaction (as 0023).
Until it runs, approve is already refused by the rule. A requester who leaves changes nothing.

### How long requests are kept (BR-PTS-206)
- **Declined, withdrawn and closed requests are deleted 12 months after they ended** (`endedAt`, by Malaysian day). The same
  hourly job does it, after closing those for leavers: piece 4. It finds them with a plain read, then deletes by id, as
  `purgePersonalTasks` does.
- Approved requests stay as long as the points history they belong to. Nothing deletes that today, so nothing deletes them.
- A waiting request is never deleted.

### History
- "Suggested by" goes to everyone who may read the person's points, the person included. The person still gets no note and no
  granter's name. Correcting the grant keeps the suggestion.

## Build order
Each piece is reviewed, tested and committed alone. **All six are released together.** 1 to 4 show nobody anything, because
every rule starts switched off.

| # | Piece |
|---|---|
| 1 | Who can decide: `pointsDeciders` and its pure rules. No endpoint |
| 2 | Asking: the rule's switch, the table, options, send, My requests, withdraw |
| 3 | Deciding: the list, approve, decline, `suggestedBy` on the grant and in history |
| 4 | Bells, and the hourly job: close requests for leavers, delete ended ones after 12 months |
| 5 | Screens for asking: the switch on the rule form; the request form and My requests, from How to earn |
| 6 | Screens for deciding: To approve in Staff points; "Suggested by" in both histories; the bells' icons, groups and refresh |

- The designer specifies 5 and 6 before they are built.
- Routes: `/teachers/:id/rewards/requests`, `…/requests/new` and `/hr/points/requests`. The last must not be read as a person's
  id on `/hr/points/:teacherId`.
- Approving calls `invalidatePoints` for the receiver and refreshes the new `['points-hr', 'requests']` key.
- Tests that matter most: the options reply has no branch or position except for people who share a name; the job keeps approved
  and waiting requests of any age; two people approving at once give the points once; the receiver gets 404 even as an admin; the same
  request sent twice at once is stored once; the note is in no bell and no reply to the receiver.

## Consequences
- Where Reports-to isn't filled in, every request goes to the admins.
- A decider who has muted the bell isn't told, and nobody else is told instead. The request still shows in their list.
- A removed grant leaves its request marked approved, and it still counts in the year's totals.
- No screen shows HR the declined, withdrawn or closed requests (BR-PTS-180). A question about one is answered from the
  database, and only until it is deleted (BR-PTS-206).

## Alternatives rejected
- **A waiting row in the ledger.** Every balance, board and count would have to skip it, and one that forgot would give points
  nobody approved.
- **Storing the approver on the request.** It would go wrong whenever Reports-to or an access role changes.
- **Freezing the rule's points when asked.** The approver decides today, on today's rule (BR-PTS-171).
- **Checking "once a month" with a lock and a count.** The unique key does it in the database, with no deadlocks to retry.
- **Closing requests when HR saves a Last Working Day.** The day is usually in the future, and it can be changed.
