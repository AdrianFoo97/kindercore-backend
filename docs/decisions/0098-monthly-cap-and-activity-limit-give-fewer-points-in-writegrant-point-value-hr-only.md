# 0098. The monthly cap and an activity's own limit give fewer points, worked out in `writeGrant` under the ledger lock; the grant keeps what it would have given; the point value is its own HR-only setting

- **Status:** Proposed (architect, 2027-01-01, for FB-165; `requirements/points-rewards.md` §6.30, BR-PTS-378 to 385, 389 to
  394, 402 to 405, 408, agreed by the user the same day; not built). **Supersedes 0071 in part** once accepted: an activity
  past its received limit gives 0 points instead of 409 `RECEIVE_LIMIT`, sending a nomination is no longer refused at the
  limit, and the options' `receiveFull` goes. 0071's counting (which rows, which month, under which lock) stays. Follows
  0006 (points only by a manual grant; nothing taken back), 0007 (money worked out on the server), 0044 (one grant write),
  0047 (one confirm counts once) and 0028 / 0059 / 0095 (a setting staff must not read is kept off `GET /api/settings`).
  **Settled 2027-01-01, after the plan:** the user: the nominator keeps seeing the activity's points; "Other reason" grants
  are capped the same way; rewards that already have a cost are offered under Update costs; a reward with an RM value may
  be ticked "No money value". The main session: refuse with `GIVES_CHANGED` when the outcome changed since the screen
  showed it; no suggested cost until both settings are set (BR-PTS-379).
- **Recorded:** 2027-01-01

## Context
The owner wants one rate (1 happiness point = RM x) and a most-per-month per staff member (the budget), so reward prices
follow the rate and the monthly cost is known. The user chose a **hard** cap that **never blocks recognition**: past it a
grant is still made, with its activity and core values, and gives 0 points (or the points left when it crosses). They
also chose the same for an activity's own monthly limit (Q63), which 0071 built as a refusal. Staff must never receive the
point value, the budget, the cap or any reward's RM value (BR-PTS-381, 403), except a receipt reward's "Up to RM x".

Every grant of points is written by `writeGrant` (`services/pointsGrant.service.ts`): a manager's grant, an approved
nomination and an approved self-nomination. It takes the receiver's ledger lock first (`lockTeacherLedger`), so grants to
one person already run one after another. Corrections (`changeAdjustment`, `points.controller.ts`) take the same lock.
`GET /api/settings` goes to every signed-in user.

## Decision

### 1. The setting
- One `SystemSetting` row, key `points_value`: `{ pointValueSen, budgetSen, changedByName, changedAt }`. Whole sen, as
  0059 and 0073. No row, or both null, means no cap and no suggested cost (BR-PTS-379). The pair is saved together:
  both set, or both cleared.
- Limits (the architect's, BR-PTS-378): point value RM 0.01 to RM 100.00, two decimals; budget RM 0.01 to RM 99,999.99,
  two decimals, and at least the point value, so the cap is at least 1 point. Refused with the reason, never clamped.
- **Kept off `GET /api/settings`**, and `PATCH /api/settings/points_value` is 409, like `required_training`. Its own
  `GET` / `PUT /api/points/value` behind `authMiddleware` → `wholeSchoolHr()`. The `PUT` writes under the row lock
  (`lockedTransaction`), stamps `changedByName` / `changedAt`, and applies at once (BR-PTS-404).

### 2. One copy of the maths
Pure `services/pointsValue.logic.ts`:
- `monthlyCap(pointValueSen, budgetSen)` = `floor(budgetSen / pointValueSen)`, or null when either is missing.
- `suggestedCost(rmSen, pointValueSen)` = the next multiple of 50 at or above `rmSen / pointValueSen`, worked out in
  integers (`ceil(rmSen / (pointValueSen × 50)) × 50`); 0 for RM 0.00; null unless **both** the point value and the budget
  are set (BR-PTS-379: a point value alone gives no suggestion).
- `pointValueProblem(...)`: the reasons for §1's limits.
- `grantOutcome({ asked, activityFull, cap, givenThisMonth })` → `{ gives, cappedBy }`, where `cappedBy` is
  `'ACTIVITY_LIMIT'` (checked first: 0 points), `'MONTHLY_CAP'` (`min(asked, max(0, cap − givenThisMonth))`) or null
  (all of it). Only for a positive amount; a deduction never goes through it. An "Other reason" grant (no rule, points
  typed by hand) goes through it too, with no activity limit: capped the same way (the user, 2027-01-01).
- `monthLeft(cap, givenInMonth)` = `max(0, cap − givenInMonth)`, or null with no cap; and
  `correctionRoom(monthLeft, rowDelta)` = `monthLeft + rowDelta`, the most a grant of that month may be corrected to
  (BR-PTS-402, AC-PTS-444). A correction at or below the row's current points always passes, even over a lowered cap.
- The browser mirrors `monthlyCap`, `suggestedCost`, `pointValueProblem` (the reward form fills the cost as HR types) and
  `correctionRoom` (the Correct pop-up, §4) with a parity test, as `rmValue.parity.test.ts` does. `grantOutcome` is **not** mirrored: every "this gives …" line the
  browser shows comes from the server.

### 3. Worked out at grant time, in `writeGrant`, under the lock it already takes
After the lock, the resend check and `ruleNow`, and before the balance check:
1. The activity's received count, as 0071 (`receivedCounts`). At or over the limit: `activityFull`.
2. When a cap is set, `givenThisMonth` = `SUM(delta)` of the person's `earned` rows dated in the Malaysian month of the
   grant (`todayISO()`; a new `givenInMonth` beside `receivedCounts`, on `PointsTransaction_kind_date_idx`). Removed grants
   are deleted, so they free room; corrected ones count at their corrected points; deductions, redemptions, refunds and
   lapses are other kinds and never count (BR-PTS-402).
3. The setting is read in the same transaction, after the lock, so a change applies to the next grant (BR-PTS-404).
4. `grantOutcome` decides. The row is written with `delta = gives`, and, when `gives < asked`, with
   **`PointsTransaction.fullAmount`** (what it would have given) and **`PointsTransaction.cappedBy`**. Both null on every
   other row, and on every row from before.
5. **The screen's expectation** (optional `expectedGives` on the grant and approve bodies): when sent and different from
   `gives`, 409 `GIVES_CHANGED` with `{ gives, fullAmount, cappedBy }` and nothing written, so nobody grants an amount they
   didn't see (BR-PTS-161); the screen shows the new figure and asks again. Left out (an older screen): not checked.
   *(The main session, 2027-01-01.)*
- There is **no new lock and no new lock order**. Two grants racing for the last points wait on the same `Teacher` row;
  the second counts the first one's row, as 0071 explains for both isolation levels. Never add a plain read before
  `lockTeacherLedger`.
- **A resend (0047)** compares the sent amount with `fullAmount ?? delta`, so a capped grant sent again gets the first one
  back instead of `ALREADY_SENT`.
- **Corrections** that raise an `earned` row are held to `correctionRoom` for the row's own month (409 `MONTHLY_CAP`
  with `{ left, month }`). Any amount correction clears `fullAmount` and `cappedBy`: the corrected points are HR's.
  The 409 is the backstop. The Correct pop-up turns Save off **before** the press (the designer, decided by the main session
  2027-01-01), from the person's read in §4.
- The dummy-points seed (test sites only) writes rows directly and ignores the cap, as it ignores the limit.

### 4. What each reader gets
- **Staff** get no point value, budget, cap or RM value from any reply. The person's Point history rows and their
  `MY_POINTS` bell carry `delta`, `fullAmount` and `cappedBy` only, worded by the browser / `notifications.logic.ts`
  ("0 points: you've reached this month's happiness points", "10 of 15 points …", "… the most times this month allows").
- **Whoever may grant or approve** sees the outcome before deciding, worked out on the server by `grantOutcome`:
  `GET /api/points/received-this-month?ruleId=` (or `?amount=` for "Other reason") adds
  `outcomes: [{ teacherId, gives, fullAmount, cappedBy }]` for the people in the caller's line it wouldn't give in full;
  each waiting row of `GET /api/points/requests` adds `gives` (null = in full). For the Correct pop-up,
  `GET /teachers/:teacherId/points/received-this-month` (`pointsGranter()`, unchanged) takes an optional `?month=YYYY-MM`
  (this Malaysian month or an earlier one; anything else 400; left out = this month) and adds `monthLeft` (the pure
  `monthLeft` over the person's `earned` SUM for that month; null with no cap). The pop-up's room for the row being corrected
  is `monthLeft + the row's current points`, through the same pure `correctionRoom` mirrored in the browser (parity test),
  so Save is off with "Only N more can be given in ⟨month⟩" and the typed number kept. The cap itself is never sent.
- **The nominator** sees nothing different on Nominate (BR-PTS-390): `receiveFull` leaves the options reply, and sending
  is no longer refused at the activity limit. **Once approved, they keep seeing the activity's points** (the user,
  2027-01-01): approving stores `PointsRequest.amount` = the activity's points approved (`fullAmount ?? delta` of the
  grant, not the capped `delta`), which `myPointsRequestMessage` and My requests already read, so neither tells a colleague
  the person reached the cap. What was really given is on the ledger row, which the receiver, their line and HR read.
- **Whole-school HR and admins** get the setting (§1) and each managed reward's `suggestedCost`. **Admins only** get
  `GET /api/points/manage/unspent` (`adminMiddleware`): the current staff's balances summed, and their RM worth at today's
  rate (BR-PTS-393).

### 5. Reward prices
- `PointsRewardItem.noMoneyValue` (BOOLEAN, default 0): ticked means `rmValue` is null and the cost is typed. Create
  needs an RM value unless ticked. `rewardSwitchProblem` also refuses `noMoneyValue` with `needsReceipt` (BR-PTS-405).
  A reward that has an RM value may be ticked (the user, 2027-01-01): saving the tick sets its `rmValue` to null, the one
  way to clear it (an exception to "once set it can't be cleared"). Past redemptions keep the value copied onto them.
  Unticking needs an RM value in the same save.
- `PointsRewardItem.costByHand` (BOOLEAN, default 0), set **by the server on save**: true when `suggestedCost` has a value
  (both settings set, and an RM value) and the cost saved isn't it. Nothing reprices by itself (BR-PTS-392): Settings lists rewards
  whose cost no longer matches, and `POST /api/points/manage/rewards/costs` (`wholeSchoolHr()`) sets the ones HR confirmed,
  each only if its cost is still the one HR saw (kept and reported otherwise, as `setMissingRmValues`).
- The staff catalogue's named columns (`staffRewardColumns`) gain neither column.

## Consequences
- The cap can't be missed by any grant path, because the one write applies it; it costs one indexed `SUM` per grant
  when a cap is set.
- A person can work out their own cap in points from their Point history, and an approver from "gives 10 of 15" and the
  person's history. Neither gives the rate away while the point value stays HR-only. This comes with the user's choice
  that the approver is told.
- "Not set" stays a real state: clearing the setting ends the cap at once.
- A new setting kept from staff needs two lines (skip in `getSettings`, 409 in `updateSetting`) and a test. Forgetting
  either leaks the rate to every signed-in user.
- The first time a rate is set, every existing reward with an RM value is offered for repricing under Update costs (their
  `costByHand` is 0; the user, 2027-01-01), and changes only after HR confirms.
- A nominator's "Approved · 15 pts" can be more than the person was given. That is the user's choice, to keep a colleague's
  standing private; the ledger row is the record of what was given.

## Alternatives rejected
- **Check the cap in each caller** (grant, approve, correct): one missed path means points past a hard cap. 0071 chose
  `writeGrant` for the same reason.
- **Refuse past the cap:** the user chose "still nominated, 0 points".
- **Work the outcome out in the browser from a "points left" figure:** a second copy of the rule, and a figure to send.
- **A stored "given this month" counter:** removals and corrections would have to keep it right; the `SUM` under the
  lock is always right.
- **The point value in the open settings list:** every signed-in user reads `GET /api/settings`.
- **Costs that follow the rate automatically:** the user chose "never by itself" (Q59).
