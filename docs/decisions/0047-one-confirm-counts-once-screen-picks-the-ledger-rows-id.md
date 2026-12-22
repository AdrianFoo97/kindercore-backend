# 0047. One confirm counts once: the screen picks the id of the points row, for redeems and grants alike

- **Status:** Accepted (user, 2026-12-21: "adr-ok", relayed by the main session; design by the architect). **Built 2026-12-22, not released** (server and screens both built and reviewed; the release-after piece 3 is still to come). No business rule covers it yet: BR-PTS-13 only says that tapping
  Redeem twice charges once. Needs 0044's pieces 4 and 4b. Follows 0004, 0006, 0037 and 0044. Changes nothing in 0045.
- **Recorded:** 2026-12-21

## Context
A redeem can be saved and its answer lost on the way back (a dropped connection, a restart). The person sees a failure,
confirms again, and the points come off twice. The screen can only say "Check Waiting to receive on Rewards before you try
again".

Grants and deductions have the same weakness. Grant points warns about it and takes that person out of the list. Deduct points
gives no such warning.

The ledger lock (`lockTeacherLedger`) doesn't help: it puts the two sends in a queue, and both are valid.

## Decision

### One mechanism, with no new column
Every redeem and every grant or deduction writes exactly one `PointsTransaction` row. **The screen makes that row's id and sends
it as `requestId`.** The table's primary key then makes a second row with that id impossible.

- `requestId` is an optional lower-case UUID on `POST /teachers/:teacherId/rewards/redeem` and
  `POST /teachers/:teacherId/points/grant`. Anything else in it: 400. Left out: the server makes the id, as today.
- The redemption keeps its own id, made by the server. The ledger row already points to it (`redemptionId`).
- It is not a secret and gives no access. The route's own checks run first, every time.

### The server looks before it decides
Inside the transaction, in this order:
1. `lockTeacherLedger`;
2. look for the ledger row with that id;
3. found: answer as below, and write nothing;
4. not found: the checks as today (reward, stock, price, rule, balance), then write.

**Step 2 comes before every refusal.** After a first redeem that worked, the balance may be too low, the reward sold out or the
price changed. "Nothing was spent" would then be untrue. So the redeem's reward checks move inside the transaction, after the
lock. A send that arrives while the first is still being saved waits at the lock, then finds its row.

The lookup is one function beside the ledger lock. `redeemReward` and `writeGrant` both call it.

### What the second send gets back

| The row with that id | Answer |
|---|---|
| Same person, same reward (redeem); or same person, same granter, same points and reason (grant) | **200**, the usual reply for the row **as it is now**, plus `repeated: true`. A first send stays 201 |
| Same person and granter, but other points or another reason | 409 `ALREADY_SENT`, with the points and name that were saved. Nothing is added |
| No row, but `PointsTransactionChange` says this person's row with that id was removed | 409 `ALREADY_SENT`: it was made, then removed. Nothing is added |
| Anything else (another person's row, another granter's, another kind) | 409 `REQUEST_ID_USED`, with no details |

- "Same granter" is `createdByUserId` (0044, piece 4). For a redeem, the route already lets only the owner in.
- "Same reason" is the rule when there is one, otherwise the typed reason. The note isn't compared.
- A redemption cancelled meanwhile comes back as cancelled. It is not redeemed again.
- **No bell is sent twice.** Only the send that wrote the row tells anyone.

### The screen keeps an id until it is used
- One small helper makes and keeps the ids, in `sessionStorage` (in memory if that is blocked). The key holds the signed-in
  account and what the send is for, as one of three purposes: `redeem:<teacherId>:<rewardId>`, `grant:<teacherId>` and
  `deduct:<teacherId>`. **Grant and Deduct keep separate ids for the same person**, never one id for both pop-ups. So the id
  survives leaving the page to check, and a reload.
  - *Wording fixed 2026-12-22* (the main session, after the code review). The mechanism is unchanged; this only makes the key
    exact. An earlier reading, one id per person for both pop-ups, would have needed Grant to say "Your earlier deduction from
    X…" and Deduct "Your earlier grant to X…". With separate ids neither can happen, so those words are gone. A repeated grant
    is always a grant and a repeated deduction always a deduction, and neither pop-up can give or take twice.
  - **Still to change to match:** `kindercore-frontend/docs/UI-CONVENTIONS.md` §5 "Sent twice" (the designer's).
- **An id is thrown away only when the server says it was used:** 200, 201, `ALREADY_SENT` or `REQUEST_ID_USED`. After no answer,
  a 5xx or any other refusal, the next confirm sends the same one. A send delayed on the network is then caught too.
- On `repeated: true` or `ALREADY_SENT` the screen says the earlier one went through and nothing more was spent or given. If the
  person really wants a second one, they confirm again, which makes a new id. **The worst case is one extra confirm, never a
  double spend.**
- Granting several people sends one id for each person. Someone we couldn't confirm can then stay in the list.
- Use `crypto.getRandomValues` to make the UUID. `crypto.randomUUID` is missing on a plain `http://` address, such as a phone
  opening the dev app.

### Points requests for a colleague (0045): no change
- **Approving** already counts once. The request row is locked and leaves `WAITING` once, and a second approve gets 409
  `ALREADY_DECIDED`. It calls `writeGrant` without an id, so the server makes one.
- **Sending a request** is already limited by its once-a-month key.
- Correcting, removing, delivering and cancelling don't need it either: doing one twice changes nothing, or is refused.

## Databases, start-up and old pages
- **MySQL 8 and MariaDB behave the same.** It uses only the primary key, a row lock both have, and a plain read after the lock, which
  sees what the first send saved (REPEATABLE READ, 0021).
- **No start-up step and no change to the tables.** Nothing to re-dump, and going back a version is safe. Run `arch:gen` as usual.
- **An old page on the new server** sends no id and works as today, with today's weakness until it is reloaded. (A redeem from a
  page without `cost` is already refused, 0044.)
- **A new page on the old server:** the id is ignored, so a second confirm can still spend twice. So keep "Check … before you try
  again" in the release that brings this in. Change those words only in the release after.

## Build order
After 0044's pieces 4 and 4b. Each piece is reviewed, tested and committed alone.

| # | Piece |
|---|---|
| 1 | Server: the lookup, the redeem's checks under the lock, `requestId` on both endpoints |
| 2 | Screens: the id helper, `useRedeem`, Grant points and Deduct points, and the words for "already went through" (designer) |
| 3 | One release later: the words after a lost answer may say that trying again is safe |

## Tests
Each needs a Test Catalog entry.
- **Redeem, server:** the same id twice gives one redemption, one ledger row and one bell to HR; the second answer is 200 with
  `repeated` and the same redemption. The same for two sends at the same moment.
- **Second send after things changed:** the balance is now too low; sold out; taken off; price changed; redemption cancelled. Each
  still answers 200 with the first redemption, never "Nothing was spent".
- **First send refused, then allowed:** the same id works once the refusal is gone.
- **Grant and deduction, server:** the same id twice gives one row and one bell; other points or another reason: 409
  `ALREADY_SENT`; corrected meanwhile: 409 with the new points; removed meanwhile: 409, and it isn't given again; the rule
  changed or was deleted after the first send: 200.
- **Security:** an id belonging to another person's row, another granter's, or another kind: 409 with no details and nothing
  written. Someone who may no longer grant gets 403 even with a used id. `repeated` adds no field staff may not see.
- **Input:** no id works as today; an id that isn't a lower-case UUID: 400.
- **Screens:** a lost answer, then confirm: the same id. A success, then confirm: a new one. The id survives a reload, and two
  accounts in one browser don't share it. Granting three people sends three ids.
- **Both databases:** the two-sends-at-once tests also run on MariaDB before release.

## Consequences
- The ledger row's id now comes from a browser. It is checked for shape, and nothing may treat it as made by the server.
- Not covered: the same thing done from two devices, or in a second browser tab. Those are two requests.
- If the server stops between saving and sending the bell, the bell is still lost, as today. Rewards to Deliver shows the
  reward all the same.

## Alternatives rejected
- **A `requestId` column with a unique index on both tables.** Safe too, but it needs a start-up step and a second way of looking up.
  A removed grant would also take its id away, so a late second send would give the points again.
- **A table of request ids and saved replies, for every endpoint.** It needs a clean-up job and stores personal data twice. Only
  these two endpoints need it. Reconsider if a third one does.
- **Refusing the same reward or grant within a minute or so.** It guesses. It blocks someone who wants two, and misses the person
  who tries again after five minutes.
- **The screen looks for the redemption before sending again.** The check can be lost as well, and the first send may still be on
  its way.
