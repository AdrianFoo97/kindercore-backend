# 0049. A colleague request's monthly limit is set on each rule and counted under a range lock, replacing the once-a-month key

- **Status:** Accepted (user, 2026-12-21: "Approve", relayed by the main session; design by the architect). **Built:** committed as `e8599ca`, on the test site with frontend 1.262.0; not in production. The rule is the user's (2026-12-21): "colleague can request for a
  colleague multiple times, we want to build good habits by allowing each people to praise them"; "i think can provide user to
  enter the allowed maximum limit a collague can request for". Requirement `requirements/points-rewards.md` §6.14,
  BR-PTS-220 to 226 and AC-PTS-250 to 258. Q39, answered by the user on 2026-12-21: a rule may also have **no limit**.
  **Supersedes 0045 in part:** the once-a-month unique key, and `onceMonth` being cleared on withdraw or close. Everything else
  in 0045 stands. Follows 0021.
  **Noted by 0088** (2026-12-31, not built): staff's How to earn reply gains the received limit (`receiveLimit`, 0071)
  only. `requestLimit` still never reaches it, so this record's "no `requestLimit`" stands.
- **Recorded:** 2026-12-21

## Context
0045 allowed one request a month for the same requester, colleague and rule. It used a unique key on (`requesterTeacherId`,
`teacherId`, `ruleId`, `onceMonth`), and cleared `onceMonth` when a request was withdrawn or closed. A unique key can only say
"one". The limit is now set on each rule, from 1 to 31 a month. A request still waiting doesn't stop another one while the
count is under the limit (BR-PTS-222).

## Decision

### Data
- **`PointsEarningRule.requestLimit`**: `INT NULL DEFAULT 1`. **Null means no limit** (Q39). It goes in `CREATE TABLE` and in the
  `ALTER` list. Adding a column with a default fills existing rows with it, so every existing rule gets 1 and works as before
  (AC-PTS-254). In `schema.ts` it has `.default(1)`, so a new rule saved without it also gets 1.
  - Whole-school HR sets it in the rule's save (`patchOf`, as the other fields). The schema is
    `z.number().int().min(1).max(31).nullable().optional()`: left out, it stays as it is (or 1 on a new rule); `null`, no limit;
    otherwise a whole number from 1 to 31. The browser mirror of 1 and 31 goes in `POINTS_LIMITS`, kept in step by the parity
    test.
  - It goes in HR's Settings rows and in the request options. The staff How to earn list doesn't get it: `staffRules` names its
    columns one by one (0046).
- **`PointsRequest.sentMonth`** (`VARCHAR(7) NOT NULL`, the Malaysian month it was sent) **replaces `onceMonth`**. It is never
  cleared: whether a request counts is read from its `status`.
- **The unique key `PointsRequest_once_month` goes.** In its place is a plain index, `PointsRequest_count_idx`, on
  (`requesterTeacherId`, `teacherId`, `ruleId`, `sentMonth`).
- **No start-up step for the old column or key.** `PointsRequest` exists on dev only; nothing with it has gone to test or
  production. Change `CREATE TABLE` itself, and drop the table once by hand on dev. Its rows are test data.

### What counts
One pure rule in `services/pointsRequests.logic.ts`: a request counts when its status is `WAITING`, `APPROVED` or `DECLINED`
(BR-PTS-222). `WITHDRAWN` and `CLOSED` don't. Sending, the options reply and the approver's "which one this is" all use it.

### Sending holds the count
**A rule with no limit takes no lock:** the send reads `requestLimit`, finds null, and inserts, as any other row is inserted. If
HR sets a limit at that same moment, this send went in before it, which is what BR-PTS-224 allows. For a rule with a limit,
in `retryOnDeadlock(() => db.transaction(...))`, the same pattern as 0021's "lock the whole list, then insert":
1. Read this requester's rows for this colleague, rule and month **`FOR UPDATE`**, through `PointsRequest_count_idx`. At
   REPEATABLE READ this locks the range, gaps included, so no other request can be inserted into it until the commit.
2. Read the rule's `requestLimit` in the same transaction.
3. Count with the pure rule. At or over the limit: 409 `REQUEST_LIMIT` with `{ code, limit, count, month }` and a message in the
   form's words (BR-PTS-225), from `limitReachedMessage` in `pointsRequests.logic.ts`; its last argument, `used`, is the
   counted total. Otherwise insert.

- **Two sends at the same moment** both take the range lock, then each waits on the other's insert. The database stops one with a
  deadlock, `retryOnDeadlock` runs it again, and it counts the other's row. The same holds on MySQL 8 and MariaDB. Use
  `FOR UPDATE`, never `FOR SHARE`.
  - MariaDB 11.6.2 and later, with `innodb_snapshot_isolation` on, may instead refuse the locking read with `ER_CHECKREAD`
    (1020). `retryOnDeadlock` runs that again too, so the second send gets the 409 and never a 500.
  - The lock depends on REPEATABLE READ. The test site's MariaDB defaults to READ COMMITTED (found 2026-12-22), so the send
    runs in `lockedTransaction`, which sets REPEATABLE READ for itself (ADR 0050).
- The lock covers only one requester, colleague, rule and month (and the gap next to it). Approving locks the receiver's ledger,
  then the request by id, and never waits on this range. No new lock order.
- **The checks before the transaction stay as they are:** yourself, current staff, a rule that can be asked for, a colleague who
  can't be granted directly and has someone to decide.
- A lowered limit refuses new requests only. Requests already sent stay and can be decided (BR-PTS-224).
  - When the count is over a limit above 1, the refusal says so: "You’ve asked for X under “R” 5 times in December; this rule
    now allows 3. You can ask again in January." Lowered to 1, it keeps the "already asked" words.
  - The request form builds the same words from `askedThisMonth.count` (`requestForm.ts`), so the server's and the screen's
    must be changed together.
- Withdraw and the hourly close change only `status` and `endedAt`, no longer `onceMonth`.

### What the screens get
- **Options** (`GET /teachers/:teacherId/points/requests/options`):
  - each rule gains `requestLimit`, `null` when there is no limit;
  - `askedThisMonth` becomes `[{ teacherId, ruleId, count }]`, only pairs with a count above 0;
  - the reply gains `month` (`'YYYY-MM'`, the server's Malaysian month), so the words "in December" and "in January" don't
    depend on the phone's clock.

  The form works out what's left as `requestLimit - count`, and says nothing about a count when there is no limit. The counts
  are sent either way.
- **The approver** (piece 3, `GET /points/requests`): each row gains `ordinal`, which of this requester's counted requests it is
  this month for this colleague and rule, by `createdAt` then `id` (BR-PTS-226). It is worked out on read with the same rule,
  never stored, so an earlier one being withdrawn doesn't leave it wrong. A rule with no limit has an ordinal too.

## Build order
It goes in before 0045's pieces 2 and 5 reach the test site (user, 2026-12-21: "After the limit"). Pieces 2 and 5 are committed
first, with the once-a-month key, and this follows as its own commit. Then come one full run and one push of both.
- **Still no start-up step,** on three conditions:
  - the commit with the once-a-month key never runs on the test site or production: push both commits together;
  - this commit changes `CREATE TABLE` and re-dumps `schema.sql`, which the test database is built from;
  - on dev, `PointsRequest` is dropped by hand once, so the server makes it again in the new shape.

| 0045 piece | What changes |
|---|---|
| 2, server (asking) | `requestLimit`, `sentMonth`, the index swap, sending in the transaction, `REQUEST_LIMIT`, the new options shape, withdraw no longer touching the month. Re-dump `schema.sql`, `arch:gen`, drop `PointsRequest` on dev |
| 5, screens (asking) | The limit field on the rule form, beside "Staff can request it for a colleague", off with the reason while requests are off, with a way to choose no limit (BR-PTS-223; its look is the designer's). The request form's counts and words (BR-PTS-225) |
| 3, server (deciding) | `ordinal` on each row. Not built yet, so nothing to redo |
| 6, screens (deciding) | "Mei's 4th this month for Ali under this rule" (BR-PTS-226) |

## Tests
- **No limit:** a rule with `requestLimit` null takes any number of sends and refuses none; the options reply sends `null`;
  setting a limit later counts the requests already sent that month.
- **Limits:** AC-PTS-250 to 253, including 11:50 PM on 31 December and 12:10 AM on 1 January (Malaysia time). AC-PTS-254: existing
  rules start at 1; a new rule starts at 1.
- **Rule save:** 0, 32 and 2.5 are refused by the server; `null` saves as no limit; left out keeps the value; a staff member who isn't whole-school HR or an admin is
  refused (AC-PTS-255).
- **Changing the limit:** lowered and raised (AC-PTS-256).
- **Two at once:** with one left, two sends at the same moment give exactly one row and one `REQUEST_LIMIT`. Run it on MariaDB too
  before release.
- **What counts:** withdrawn and closed don't count, and a closed one doesn't stop a re-hired colleague (AC-PTS-191, 252). The
  options reply's counts match.
- **The approver's number** counts only counted requests (AC-PTS-258).
- **Unchanged:** the staff How to earn reply's exact keys (no `requestLimit`). Add each test to the Test Catalog.

## Consequences
- A burst of sends by one person for one colleague and rule now waits briefly at the lock, instead of being stopped by a key.
  Nobody else waits.
- `requestLimit` stays on a rule while requests are switched off (BR-PTS-223).
- A rule with no limit can be asked for as often as anyone likes. Each request still needs an approver, and the approver's
  number and the yearly counts (BR-PTS-176) show who asks often.

## Alternatives rejected
- **A unique key on a slot number** (1 to N). A withdrawn request would leave a hole that a later one must fill, and lowering
  the limit would leave slots above it.
- **Locking the requester's `Teacher` row.** That is the ledger lock (`lockTeacherLedger`), so it would also make their own
  redeems wait, and it ties two unrelated things together.
- **Locking the rule row.** Every send for that rule, by anyone, would queue, as would HR's rule saves and removing core values.
- **Keeping `onceMonth` and clearing it.** With a count read from the status, nothing needs clearing, and nothing can be left
  wrong.
