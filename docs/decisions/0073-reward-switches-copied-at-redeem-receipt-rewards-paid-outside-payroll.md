# 0073. Three switches on a reward, copied onto each redemption at redeem; receipt rewards repay what was spent, up to the reward's RM value, outside payroll; receipts and payments in their own tables; the status list unchanged

- **Status:** Accepted (the user's decisions of 2026-12-30, relayed by the main session; the business analyst's rules for
  "Needs HR's OK to use" and the valid flows, and Q48 (a) / Q49 (a), the same day; design by the architect; **not built**
  when recorded). The rules aren't written into `requirements/points-rewards.md` yet. **Supersedes 0037 in part:** staff
  now see money on a reward page ("Up to RM X" on a receipt reward); HR may also cancel a Received ready-at-once reward. Follows 0002, 0004, 0007
  (money worked out on the server), 0009, 0047, 0050 (lock, check, then write), 0054 (private files, ended by state) and
  0059 (receipts, paid / not paid, append-only history, whole sen).
- **Recorded:** 2026-12-30

## Context
Today every reward follows one path. Staff redeem it, HR delivers it, and since 1.268.0 the owner taps Use and HR approves.
Real rewards don't all fit that:
- **An RM 15 treat.** The school pays back only once a receipt is uploaded, and only what was spent, up to RM 15. The money
  leaves the school, outside payroll.
- **Half-day leave.** It's usable at once, with no delivery, but HR must approve the day it's used.
- **A T-shirt or a voucher code.** It's simply theirs once delivered; asking HR to "use" it is noise.

The code involved:
- `RewardRedemption.status` is `redeemed / pending / delivered / use_requested / used / cancelled`.
- `expiresOn` is copied at delivery. `isExpired` is worked out, never stored.
- The rules are in `services/rewardUse.logic.ts`. The handlers in `controllers/redemptions.controller.ts` also hold
  their own Drizzle work, which goes against ARCHITECTURE §2.

## Decision

### 1. The three switches and how they combine
Each reward (`PointsRewardItem`) has:

| Switch | Column | Default |
|---|---|---|
| Needs HR's OK to use | `needsUseApproval` | **on**, for new and existing rewards |
| Ready to use at once | `readyAtOnce` | off |
| Needs a receipt | `needsReceipt` | off |

- **Ready at once and Needs a receipt both require HR's OK on.** A receipt also requires the RM value to be **above 0**.
- One pure rule, `rewardSwitchProblem(switches, rmValue)` in `rewardUse.logic.ts`, gives the reason for a bad combination.
  The browser shows the reason and blocks Save. The server refuses with 400 and the same reason. Nothing ever switches
  itself.
- The server checks the rule:
  - on create;
  - on every `PATCH /api/points/rewards/:id`, on the stored values merged with the patch, under the item's row lock, so
    changing the RM value to 0 on a receipt reward is caught too;
  - in `setMissingRmValues`.
- **Use within** (`useWithinDays`) is stored either way but applied only while HR's OK is on.

The five valid flows:

| HR's OK | Ready at once | Receipt | Flow |
|---|---|---|---|
| off | off | off | deliver → Received, final |
| on | off | off | deliver → Use → approve (1.268.0) |
| on | on | off | redeem → Use → approve |
| on | off | on | deliver → Use with receipt → approve → paid |
| on | on | on | redeem → Use with receipt → approve → paid |

### 2. Copied at redeem, with one exception
- Redeem copies the three switches onto the redemption, beside `rmValue`. From then on the redemption's own copy decides
  its path, so a later change to the reward never changes a redemption already made.
- **Old redemptions** get `needsUseApproval` = 1, `readyAtOnce` = 0 and `needsReceipt` = 0, so they keep the 1.268.0 path.
- **The exception: switching HR's OK off frees that reward's open redemptions.** In the same save, every redemption of the
  reward with `needsUseApproval` = 1 and `needsReceipt` = 0 that is `redeemed`, `pending`, or `delivered` and not expired
  gets `needsUseApproval` = 0 and `expiresOn` = null. Waiting-to-deliver ones become simply theirs when delivered.
  Received ones lose Use and move to Past rewards.
- **Untouched by the switch-off:**
  - `use_requested`: a waiting ask is still answered;
  - `used`, expired and `cancelled`;
  - **receipt redemptions.** A receipt is how the person gets paid, so freeing one would take their money away. *This is
    the architect's default; the BA's rules were silent on it.*
- **Switching any switch on** affects only new redemptions. Turning Ready at once or Needs a receipt off never touches an
  existing redemption, so a waiting ask stays and is answered.
- **The confirm, made safe:**
  - The form reads `GET /api/points/rewards/:id/freed-by-use-approval-off` → `{ count }`, then shows the ConfirmDialog
    "⟨N⟩ redeemed ⟨reward⟩ will no longer need your OK to use". There's no dialog when N = 0.
  - The `PATCH` that turns HR's OK off must carry `expectedFreed: N`. Missing gives 400. A different live count gives 409
    `FREED_COUNT_CHANGED` with `{ count }`, and the form asks again. The freeing is in the same transaction as the save, so
    nobody is freed by a number they didn't confirm.
- Freed owners are not told (the user).

### 3. Status: no new values; the receipt's state is its own row
- The `status` enum **stays as it is**: no enum migration and no rollback hazard.
- **Ready at once:** redeem writes `status = 'delivered'` with `deliveredAt` = now (it means "theirs since") and
  `deliveredByName` / `deliveredByUserId` null. `expiresOn` = `expiresOnFor(redeemDay, needsUseApproval ? useWithinDays : null)`.
  It never appears in To deliver.
- **Deliver** (`PATCH /api/redemptions/:id`): `expiresOn` comes from the redemption's **copied** `needsUseApproval` (null when
  off) and the reward's `useWithinDays` as today.
- **`isExpired`** is false when `needsUseApproval` is off: never Expired. **`askToUseRefusal`** refuses with "This reward doesn't need
  HR's OK to use." when it's off.
- **A receipt redemption's money state** is read from its `RewardReceipt` row (§4), never stored on the redemption:

  | Redemption status | Receipt | What it means |
  |---|---|---|
  | `use_requested` | `SUBMITTED` | Receipt sent, waiting for HR |
  | `used` | `APPROVED`, `paidOn` null | Approved, RM x to pay |
  | `used` | `APPROVED`, `paidOn` set | Paid |
  | `delivered` | latest `DECLINED` | Declined with the reason (as today) |

  `receiptStateOf(redemption, receipt)` gives `'sent' | 'approved' | 'paid' | 'declined' | null`.
- **Cancel** (`POST /api/redemptions/:id/cancel`) follows one pure rule, `cancelRefusal(r, today)`:
  - allowed for `redeemed` and `pending` (as today);
  - allowed for `delivered` when `readyAtOnce && needsUseApproval && !expired`, with the refund as today;
  - refused with the reason for:
    - `use_requested`: answer the ask first;
    - `used`: this includes **approved to pay**, which can never be cancelled;
    - any other `delivered`: this includes HR's-OK-off ones;
    - `cancelled`.
  - The lock order is unchanged: the ledger, then the redemption.
  - A locked declined receipt of a cancelled redemption has its rows deleted in the transaction and its files from disk after
    the commit. The job is the backstop.

### 4. Data (start-up migrations, `server.ts`; ADR 0009)
**`PointsRewardItem` and `RewardRedemption`** each gain three columns, through the `ALTER` list:
- `needsUseApproval` TINYINT(1) NOT NULL DEFAULT 1, which is the release step that sets every existing row on;
- `readyAtOnce` TINYINT(1) NOT NULL DEFAULT 0;
- `needsReceipt` TINYINT(1) NOT NULL DEFAULT 0.

The create schema also defaults `needsUseApproval` to true.

**`RewardReceipt`**: one per "Use with receipt". A decline followed by a new ask makes a new row.
- `id` (uuid), `redemptionId`, `teacherId`, `status` ENUM(`SUBMITTED`, `APPROVED`, `DECLINED`)
- `spentSen` INT: exactly what was typed, never clamped
- `receiptDate` DATE
- `payableSen` INT NULL: `min(spentSen, rmValue in sen)`, set **once, at approval**, and never changed after
- `declineReason` (≤ 500), `decidedAt`, `decidedByUserId`, `decidedByName`
- Paid state: `paidOn` DATE, `paidReference` (≤ 60), `paidAt`, `paidByUserId`, `paidByName`
- `note` (≤ 500, optional, the owner's)
- `submittedAt`
- Indexes: (`redemptionId`, `submittedAt`), (`status`, `decidedAt`), (`paidOn`)

**`RewardReceiptFile`**: 1–3 per receipt. A photo (JPG, PNG, WebP) or a PDF, 10 MB each.
- `id` (the stored name's stem), `fileName`, `receiptId`, `kind` ENUM(`image`, `pdf`), `mime`, `size`, `name` (≤ 120),
  `position`, `createdAt`
- Index (`receiptId`)
- Stored in `privateFolder('reward-receipts')` through `privateUploads.service.ts`.

**`RewardPayment`**: append-only, written in the same transaction as the change, never updated.
- `id`, `redemptionId`, `receiptId` (no foreign key), `teacherId`, `kind` ENUM(`PAID`, `NOT_PAID`)
- `amountSen`, `paidOn` (the date set, or the one being undone), `reference`, `reason` (for `NOT_PAID`)
- `byUserId`, `byName`, `at`
- Index (`receiptId`)

**Withdrawn receipts aren't kept.** Withdrawing deletes the receipt and its file rows in the transaction, and the files after
the commit.

**Money:** whole sen, as in 0059. `RewardRedemption.rmValue` stays DECIMAL(10,2) and is converted in one place
(`rmToSen`, `rewardUse.logic.ts`).

**The rest:**
- The 3 tables go in `CREATE TABLE IF NOT EXISTS` (same collation as the rest), `db/schema.ts`, `tests/integration/schema.sql`
  and the frontend's `dbTableNotes.ts`. Then `npm run arch:gen`.
- `accessLog.service.ts` gains `REWARD_RECEIPTS: 'Reward receipts'`.

### 5. Pure rules (one copy, `services/rewardUse.logic.ts`, plus `rewardReceipts.logic.ts` for the job)
- `rewardSwitchProblem`, `cancelRefusal`, `freedBySwitchOff(r, today)`, `receiptStateOf`, `rmToSen`
- `payableSen(spentSen, rmValue)` = the smaller of the two
- `isExpired` and `expiresOnFor`, now taking `needsUseApproval` into account
- `receiptProblem({ spent, receiptDate, files }, { theirsSince, expiresOn, today })`:
  - the files: 1 to 3 (none: "Add a photo or PDF of the receipt."). Type and size come from **medical's** `receiptsProblem`,
    `receiptKind` and `RECEIPT_*` words. Import them, or move them into a shared `services/receipts.logic.ts` used by both.
    Never a second copy.
  - spent: as typed, above 0, at most RM 99,999.99 (`MAX_SEN`), 2 decimals at most;
  - the receipt date:
    - a real day;
    - not before `theirsSince`, the Malaysian day of `deliveredAt`: "The receipt can't be from before ⟨day⟩, when the
      reward became yours.";
    - not after today;
    - not after `expiresOn`.
  - There is **no grace after the last day** (the user): an expired reward can't be used, as today.
- `markPaidProblem({ paidOn, reference }, { approvedDay, paidOn }, today)`:
  - refused if already paid;
  - a real day, not in the future, not before the approval day;
  - reference ≤ 60.
  - It follows 0059's `paidProblem`.
- `rewardReceipts.logic.ts`:
  - `DECLINED_KEEP_DAYS = 30`, `PAID_KEEP_YEARS = 7`;
  - `declinedReceiptDue(decidedDay, today)`;
  - `paidReceiptDue(paidOn, today)`: true from 1 January of paid year + 8. A receipt paid in 2026 is kept through
    31 December 2033.
- Each is refused with its reason, never clamped. The browser mirrors the switch rule, the receipt limits and words, and
  `payableSen`. Parity tests keep them in step.

### 6. Services and layers
- New `services/rewardUse.service.ts` holds ask, withdraw, approve and decline (moved out of `redemptions.controller.ts`), and
  mark paid, mark not paid and the switch-off freeing.
- New `services/rewardReceipts.service.ts` holds the upload middleware, the receipt and file reads, and the file-access check.
- `redemptions.controller.ts` keeps only validation (zod) and shaping the reply (`staffRedemptionView`, `withoutUserIds`).
- Bells go after the commit, never inside a lock.

### 7. Endpoints and gates
Never one's own, admins included: every HR action below is refused with 403 when the redemption is the caller's.

| Endpoint | Chain | Does |
|---|---|---|
| `POST /api/teachers/:teacherId/rewards/redeem` | `authMiddleware` → `ownTeacher()` | Reads the item `FOR SHARE` under the ledger lock. Copies the switches. A receipt item without an RM value above 0 gives 409 "This reward isn't set up yet. Nothing was spent." Ready at once: `delivered` as §3, and **no `REWARD_REDEEMED` bell** (Q49 (a)). |
| `PATCH /api/redemptions/:id` | unchanged | `expiresOn` per §3. |
| `POST /api/redemptions/:id/cancel` | unchanged | `cancelRefusal`; the receipt clean-up per §3. |
| `POST /api/teachers/:teacherId/rewards/:id/use` | `authMiddleware` → `ownTeacher()` → `rewardReceiptsUpload` (multipart with a `data` JSON field plus `files`; plain JSON passes through) | **Receipt redemption:** `{ spent: "12.50", receiptDate, note? }` plus 1–3 files; `useOn` is refused with 400. In one transaction: the redemption `FOR UPDATE`, `askToUseRefusal` and `receiptProblem`, insert `RewardReceipt` (`SUBMITTED`) and its file rows, set `use_requested`. The whole save is wrapped in `keepFilesOnlyIfSaved`. **Other redemptions:** as today; any file gives 400 "This reward doesn't take a receipt." and the files are discarded. |
| `POST /api/teachers/:teacherId/rewards/:id/withdraw-use` | unchanged | Also deletes a `SUBMITTED` receipt per §4. |
| `POST /api/redemptions/:id/approve-use` | `authMiddleware` → `wholeSchoolHr()` | The redemption `FOR UPDATE`, then its `SUBMITTED` receipt `FOR UPDATE`. Sets `payableSen` = `payableSen(spentSen, the redemption's rmValue)`, `APPROVED`, `decided*`. Status `used`, as today. |
| `POST /api/redemptions/:id/decline-use` | unchanged | The receipt goes `DECLINED` with the reason (read-only from then on; deleted after 30 days). The redemption goes back to `delivered`, as today, including `expiresAfterDecline`. |
| `POST /api/redemptions/:id/mark-paid` `{ paidOn, reference? }` | `authMiddleware` → `wholeSchoolHr()` | Only `used` with an `APPROVED`, unpaid receipt; otherwise 409 with who and when. Sets the paid fields and writes `RewardPayment` `PAID` with `amountSen = payableSen`. **A leaver is still paid.** |
| `POST /api/redemptions/:id/mark-not-paid` `{ reason }` (`reasonField`) | `authMiddleware` → `wholeSchoolHr()` | Only when paid. Clears the paid fields and writes `NOT_PAID` with the reason and the date being undone. |
| `GET /api/redemptions?view=open\|use\|pay\|delivered\|cancelled&paid=0\|1&offset=` | `authMiddleware` → `wholeSchoolHr()` → **`logSensitiveAccess('REWARD_RECEIPTS')`** | `pay&paid=0`, **To pay / Unpaid**: every approved, unpaid receipt redemption, oldest approval first, all of it, plus `totalSen`. `pay&paid=1`, **Paid**: newest `paidAt` first, 50 a page with `nextOffset`. Every view's rows gain the three switches and, for receipt ones, `receipt` (§8). The log is on the whole list route, so the To deliver view is logged too; the 10-minute dedupe keeps it to one line. |
| `GET /api/redemptions/summary` | unchanged | Gains `toPay` (a count, no amount; not logged). |
| `GET /api/redemptions/:id/payments` | `authMiddleware` → `wholeSchoolHr()` → `logSensitiveAccess('REWARD_RECEIPTS')` | The `RewardPayment` rows, oldest first: kind, amount, paid on, reference, reason, `byName`, at. Never a user id. |
| `GET /api/teachers/:teacherId/rewards/:id/receipts/:receiptId/files/:fileId` (no extension) | `authMiddleware` → **new `selfOrWholeSchoolHr()`** (`teamAccess.middleware.ts`: `isOwnTeacher` or `isWholeSchoolHr`) → `logSensitiveAccess('REWARD_RECEIPTS')` (the owner's own reads are skipped; an admin's View Staff App read is logged) | The receipt must match the redemption and the teacher, and the file must match the receipt (`fileStem`); else the same 404 for every refusal. `sendPrivateFile`. Line managers, team-scoped HR and colleagues get 404. Viewers see the status only. |
| `GET /api/points/rewards/:id/freed-by-use-approval-off` | `authMiddleware` → `wholeSchoolHr()` | `{ count }`. Register it before `/points/rewards/:id` routes that could swallow it. |
| `POST /api/points/rewards`, `PATCH /api/points/rewards/:id` | unchanged | The switches and §1 and §2. The PATCH runs in `lockedTransaction`. |

`selfOrWholeSchoolHr()` needs its `securityPolicy.ts` row, and every new route goes in the security matrix.

### 8. What leaves the server
**Staff reads** (`staffRedemptionView`: the owner, a manager in the line, or HR reading the person's Rewards):
- **Everyone** gets the status, the three switches, `expired`, the dates and `receiptState`.
- **The owner only**, receipt redemptions only:
  - `upToRm`: the copied RM value, e.g. `"15.00"`;
  - `receipt`: `{ id, spentSen, receiptDate, payableSen, paidOn, declineReason, files: [{ id, kind, name, size }] }`. It is
    the latest receipt; a declined one only while its files are kept.
- **Never sent to staff:**
  - the RM value of any other reward;
  - the payment reference (the user);
  - who decided or paid, any user id, and the payment record.
- Managers and other viewers get **no amounts and no files**.
- The voucher code and instructions stay owner-only, as today. That includes HR's-OK-off rewards.

**The catalogue** (`staffRewardColumns`, `pointsSettings.service.ts`) adds the three switches, and `upToRm` **only** when
`needsReceipt`.

**HR's list rows** add the switches and, for receipt ones:
`receipt: { id, status, spentSen, receiptDate, payableSen, note, decidedAt, decidedByName, paidOn, paidReference, paidAt, paidByName, files }`.
`withoutUserIds` extends to the receipt's user ids.

### 9. Notifications
- **`REWARD_REDEEMED`** (whole-school HR):
  - on redeem, except ready-at-once;
  - on every ask to use (`rewardUseRequestedMessage`). The receipt version reads "⟨name⟩ sent a receipt to use ⟨reward⟩",
    with no amount.
- **`MY_REWARD_DELIVERED`** (the owner). Its description becomes "A reward you redeemed is delivered, approved, paid or
  cancelled." It goes out on:
  - deliver, decline and cancel, as today;
  - approve: a receipt one says "RM x will be paid to you";
  - **paid** (new): "RM x for ⟨reward⟩ was paid on ⟨day⟩";
  - **marked not paid** (new; the user): with the reason.
- Nothing is sent when the switch-off frees a redemption.
- No new kinds. The existing `NOTIFICATION_REFRESHES` entries already cover the keys, through the `['points-hr', 'redemptions']`
  prefix.

### 10. Lock order (no cycles)

| Path | Locks, in order |
|---|---|
| Redeem | ledger (`Teacher` row) → item `FOR SHARE` → insert |
| Cancel | ledger → redemption `FOR UPDATE` (→ receipt) |
| Ask, withdraw, approve, decline, mark paid, mark not paid | redemption `FOR UPDATE` → receipt `FOR UPDATE` |
| Reward PATCH / switch-off | item `FOR UPDATE` → its freed redemptions `FOR UPDATE`, **in id order** |
| Dummy seed | every `Teacher` row in id order → its own rows |

- The switch-off never takes a ledger lock, and redeem never holds a redemption row. Under READ COMMITTED a redeem that waited
  on the item reads the switch-off's committed value, so it can't copy "on" after the freeing.
- Every one of these runs in `lockedTransaction`, with the deadlock retry (0021, 0050).

### 11. The job
- `services/rewardReceiptsJob.service.ts` `endRewardReceipts(now, dir)` runs hourly from a new `startRewardReceiptsCleanup()`
  in `server.ts`, started with the others.
- Each delete re-checks the state in its own statement, and a file comes off disk only when its row went (as
  `endRequestFiles`, 0054):
  1. `DECLINED`, and `declinedReceiptDue`: file rows, receipt row, files.
  2. A receipt whose redemption is `cancelled` or gone: the same (backstop).
  3. Paid, and `paidReceiptDue`: files, the receipt and its `RewardPayment` rows. The redemption row stays.
  4. Orphan files in `reward-receipts` with no row, older than 24 h.
- Approved-but-unpaid receipts are kept until they are paid.
- It logs its counts like the points-request job.

### 12. Dummy seed (`pointsDummy.logic.ts` / `.service.ts`)
- Dummy redemptions copy the switches from the reward they use. Only states valid for those switches are cycled:
  - ready at once: delivered;
  - receipt: sent, approved to pay, paid, declined.
- Each dummy receipt gets **one generated placeholder PDF**: a constant minimal PDF reading "Dummy receipt", built in code,
  never from `test data/`. It is written to `reward-receipts` with a uuid name. `spentSen` is below the RM value.
- The reset deletes the dummy receipts, files and payments in its transaction (found by the dummy redemption ids), and
  the files from disk after the commit.

### 13. Frontend (screens are the designer's spec first)
**`api/points.ts`**
- Types: the switches on `PointsRewardItem` and the catalogue item; `upToRm`, `receiptState` and `receipt` on
  `RewardRedemption`; the receipt on `HrRedemption`; `HrRedemptionView` gains `'pay'`.
- `askToUseReward` multipart, as the points-request upload does.
- `markRewardPaid`, `markRewardNotPaid`, `fetchRewardPayments`, `fetchFreedByUseApprovalOff`.
- The receipt file through `fetchPrivateFile`.
- `POINTS_LIMITS` receipt limits, and the browser mirrors of `rewardSwitchProblem`, `receiptProblem` and `payableSen`.

**Query keys**
- `redemptionsKey('pay', paid)` → `['points-hr', 'redemptions', 'pay', paid]`
- `['points-hr', 'payments', redemptionId]`
- The freed count is fetched when the dialog opens and never cached.

**`constants/pointsMeta.ts`**: staff and HR words and icons for the receipt states.

**Staff app**
- `RewardCatalogList.tsx`: "Up to RM X" on receipt rewards only.
- `useRedeem.tsx`: the toast reads "Ready to use" for ready-at-once rewards.
- `UseRewardSheet.tsx`: the receipt version, with:
  - 1–3 files, reusing `requestFilePrep.ts` (HEIC → JPEG);
  - amount spent, kept as typed;
  - receipt date, min = theirs-since, max = the smaller of today and the last day;
  - note, optional;
  - no "When".
- `TeacherRedeemedRewardPage.tsx` `UseSection`:
  - bands for sent, approved (RM x to be paid), paid on ⟨day⟩ and declined (the reason);
  - no Use when HR's OK is off;
  - the owner opens their own receipt files.
- `rewardsUi.tsx`, `RewardsPastPage.tsx`: an HR's-OK-off delivered reward is final, so it shows on Past rewards as "Received
  on ⟨day⟩", never Expired.

**HR, Rewards to deliver**
- `RewardsToDeliverPage.tsx` gets a To pay segment on desktop. **On a phone, a full-width `PillSelect` "View"** replaces the
  five segments.
- `AskedToUse.tsx` shows the receipt: files, spent, receipt date and what would be paid.
- New `ToPay.tsx`:
  - an Unpaid / Paid toggle (`Segmented`). Unpaid is oldest first with the total RM; Paid is newest first, paged;
  - Mark as paid;
  - the row menu: Mark as not paid, with the reason; Payment record.
- New `MarkPaidModal.tsx` (date paid, reference), `MarkNotPaidModal.tsx` (reason) and `PaymentRecordModal.tsx`.
- `rewardsHrUi.ts`.
- Delivered rows: no Approve or Decline for HR's-OK-off ones; Cancel only where the server's `cancelRefusal` allows.

**Settings → Rewards, `PointsItemForm.tsx`**
- The three toggles, with the block reasons.
- RM value required above 0 when a receipt is on.
- Use within shown but marked not applied while HR's OK is off.
- The ConfirmDialog on switching HR's OK off.

**`pages/dbTableNotes.ts`**: the three tables.

States: loading, empty ("Nothing to pay.", "Nothing paid yet.") and error, as on the other views.

### 14. Not payroll; leavers; who
- Paid outside payroll: nothing touches `payroll.service.ts`, a payslip or a pay total.
- Approving and paying: whole-school HR and admins, never their own (Q48 (a)).
- A leaver's approved receipt is still paid. The lists carry `lastWorkingDay` / `hasLeft`.

## Consequences
- **Each kind of reward reads true to how it's used.** No HR deliver step for leave, no fake Use for a T-shirt, and money paid
  only against a receipt.
- **The 0037 line "points remain recognition only: no money on the reward pages" now has one exception.** A receipt reward
  shows "Up to RM X" and pays back a real spend, never points turned into cash.
  - `requirements/points-rewards.md`'s non-negotiable ("never paid out in cash") needs the BA's rewording.
  - Pay still never shows or sums any of it (0007).
- **Receipts are personal financial records.** They are kept 7 years after the year paid, then deleted with their payment
  record. The redemption itself stays.
- **A ready-at-once reward can't carry a per-person voucher code or HR's instructions**, as nobody delivers it. The reward's
  own description is what the person reads.
- **Freeing skips receipt redemptions.** Switching HR's OK off on a reward that once needed a receipt leaves those
  redemptions on the receipt path.
- **Rollback.** A rollback meets `delivered` rows with no deliverer, and tables the old code ignores. That's harmless; the
  status enum is unchanged.
- `redemptions.controller.ts` gets thinner. Its remaining reads still query from the controller (`KNOWN-DEBT.md` if they
  aren't moved too).
- The 7-year rule `paidReceiptDue` can later serve medical claims' unbuilt retention (BR-MED-30, `KNOWN-DEBT.md`).

## Alternatives rejected
- **New statuses (`receipt_sent`, `to_pay`, `paid`).** These need an enum migration and a rollback hazard, and every list
  and pill would have to learn them. The pay state is a fact of the receipt, worked out as in 0059.
- **The receipt's fields on `RewardRedemption`.** A decline followed by a new ask needs two receipts. The locked, declined one
  must outlive the new one for 30 days.
- **The switches read live from the reward.** A change would silently move redemptions already made. Only the user's
  switch-off exception does that, confirmed and counted.
- **Paying through payroll.** The user chose outside payroll, never on the payslip.
- **A grace period to upload after the last day.** The user chose none.
- **Logging only the To pay view.** HR's views share one route, and Asked to use carries amounts too. Logging the route is
  simpler and complete.
