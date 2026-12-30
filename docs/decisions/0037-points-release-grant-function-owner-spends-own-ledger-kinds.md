# 0037. Releasing points: a "Grant points" function on the reporting line; only the owner spends; deductions and refunds are their own ledger kinds; HR may cancel an undelivered redemption; a top-5 Malaysian-month board; HR screens rebuilt, not revived

- **Status:** Accepted (the user's decisions of 2026-12-16 for FB-102, relayed by the main session; `requirements/points-rewards.md`
  still Draft when recorded; **not built** when recorded — being built in pieces since, see the notes of 2026-12-17 and 2026-12-18). **Superseded in part by 0042**
  (2026-12-18: who grants, deducts, corrects and removes — only from above in the reporting line, or an admin; who is on
  the Leaderboard — a per-person flag, not the first three career steps). **Superseded in part by 0073** (2026-12-30: a
  receipt reward shows "Up to RM X" to staff and pays back a real spend outside payroll, so "no money on the reward pages"
  has that one exception; HR may also cancel a Received ready-at-once reward). **Supersedes 0006 in part** (who grants; a fourth redemption state). Follows
  **0002** (a function, never a job title), **0003** (team = reporting line), **0009** (start-up migrations), **0019** (an HR
  function opens HRMS for the holder's team).
- **Recorded:** 2026-12-16
- **Note, 2026-12-16 (later):** the reward goal ("Saving for", set / clear goal) was **removed** at the user's request
  (`points-rewards.md` BR-PTS-76): its two routes are gone and a guarded start-up step in `server.ts` drops the
  `TeacherRewardGoal` table, so goals saved before release are deleted. Owner-only spending below now covers **redeem and mark
  seen**; the decision itself is unchanged. Mentions of the goal below are kept as they were recorded.
- **Note, 2026-12-17:** HR's cancel is built (`POST /api/redemptions/:id/cancel`, Whole-school HR, never one's own). It
  takes the person's ledger lock, then the redemption's row, and clears the voucher code. The person is told through the
  existing "Your rewards" setting (`MY_REWARD_DELIVERED`, now "delivered, approved or cancelled"), not a new kind. Whole-school
  HR's bell for a new redemption is **not sent yet**: it waits for HR's redemptions page (`KNOWN-DEBT.md`).
- **Note, 2026-12-17 (later):** "no granter email" is built for the points history, and goes further than staff: **no
  one** is sent a ledger row's email. Each row keeps who wrote it as a name (`PointsTransaction.createdByName`, filled at
  write; older rows named by a start-up backfill), and every reply that carries ledger rows sends `ledgerColumns`, which
  leaves `createdBy` out. The person sees no name, note or earlier amount; a manager in their line sees the name and note;
  only whole-school HR and admins see what a corrected grant first said (`was`, BR-PTS-73), as they alone read the
  correction log. The decision itself is unchanged.
- **Note, 2026-12-18:** the HR screens are built (server B10 / B11, screens F1–F3; uncommitted when noted): HRMS → Staff
  Points (`/hr/points`) and Rewards to Deliver (`/hr/rewards`), with the endpoints behind them (`ARCHITECTURE.md` §10).
  HR's staff points list is read by holders of "Grant points" or Whole-school HR (`pointsReader()`), each within their staff
  scope; only "Grant points" grants. Whole-school HR's bell for a new redemption (`REWARD_REDEEMED`) is now sent.
  "Someone who has left" here is now `isCurrentStaff` (`services/staffAccess.service.ts`), so a removed record also counts
  as left, not only a passed Last Working Day. The decision itself is unchanged.

## Context
Points, rewards and the Leaderboard were built in v1.158.0 and hidden from staff since. To release them, a review on
2026-12-16 found that `dev` has no screen to grant points or deliver redemptions (those were on the unmerged frontend
branches `teacher-view` / `dev-backup-2026-10-30`), and that the server lets HR spend a person's points (`selfOrTeam()` on
redeem / goal / seen), stores a deduction as `earned` and counts it on the board, works out the board's month on the UTC
clock, and sends staff the granter's email and the internal note.

## Decision
- **Granting is a function, `HR_POINTS_GRANT` ("Grant points"), in HR**, set per access role in Settings. It reaches the
  people in the holder's staff scope (`staffScopeFor`: below them in the reporting line; everyone with Whole-school HR;
  admins everyone) — never themselves, **admins included**, and never someone who has left (`hasLeft`). One named gate in
  `teamAccess.middleware.ts`. The HR module alone no longer grants. Correcting or removing a grant stays Whole-school HR.
- **Only the owner spends.** Redeem, set goal, clear goal and mark seen are `ownTeacher()` — no manager, HR or admin. Managers
  and HR read (`selfOrTeam()`); the Settings preview of the staff pages is read-only.
- **Ledger kinds:** `earned` (a positive grant), `deducted` (a negative grant), `redeemed` (spent), `refunded` (a cancelled
  redemption's points back). Only `earned` counts towards "earned this month", "earned in total" and the Leaderboard. Old
  negative `earned` rows without a redemption become `deducted` in a guarded start-up migration. A deduction notifies the
  person with its reason.
- **Every correction or removal of a grant is recorded** append-only (who, when, old and new amount and reason), inside the
  same transaction as the change, under `lockTeacherLedger`.
- **Redemptions:** `redeemed → pending → delivered`, or **`cancelled`** from either of the first two, by Whole-school HR with a
  reason; the cancel and its `refunded` ledger row are one transaction, and the person is notified. Whole-school HR is notified
  of each new redemption. The server never invents a voucher code; HR types the real one at delivery.
- **Leaderboard:** one school-wide board; Malaysian calendar months (`malaysiaMonthStart` / `malaysiaDate`); sums of `earned`
  only, filtered to the two months and grouped in SQL; on it, each department's first three career steps except a Management
  department (`Department.isManagement`); equal points share a rank (1, 2, 2, 4). The response carries only the top 5 with
  points above 0, the caller's own row, positive movements and the team total — never anyone else's 0 or drop. Names are
  display names.
- **Staff see only what their screens show:** no granter email, no internal note, no inactive rules or rewards; Settings reads
  the full lists through Whole-school HR endpoints.
- **The HR screens (grant points, rewards to deliver) are rebuilt on `dev`** to today's access model and page conventions; the
  old branch code is a reference for the flows only.

## Consequences
- Who may grant is visible and changeable in Settings → Access roles; a custom role with the function must also tick HR,
  which opens HRMS for the holder's team (the 0019 trade-off).
- School-built roles holding HR lose granting until the function is ticked; built-in Team Lead, HR Manager and HR Director get
  it in code (Principal has every function). A one-time grant to school-built HR roles is built only if the user finds such
  roles on test or production (as 0034).
- The ledger enum and redemption status gain values: a rollback after release would meet rows the old code doesn't know.
- A manager can never "help" by redeeming for someone; a reward that can't be supplied is cancelled, not left in the wallet.
- Points remain recognition only: no money on the board or the reward pages, nothing feeds pay, appraisal or tiers (0007).

## Alternatives rejected
- **Keep granting on the HR module** — a job's module isn't a decision to let someone hand out rewards; the user asked for a
  function.
- **Let managers redeem or set goals for staff** — spending is the person's own choice; a manager acting for them can't be
  told apart from misuse.
- **Keep deductions as negative `earned` rows** — they cut people's board points publicly and blur "earned" totals.
- **Revive the `teacher-view` grant panel and redemptions page** — written before access roles, the reporting-line scope and
  today's page conventions (the grant wizard offers the whole staff list from the planner API, the redemptions page takes its
  types from a mock file, and the panel was a Points tab on the staff record, which `dev`'s `EditTeacherPage` no longer has);
  `dev` is 177 commits further on. Porting it would cost as much as building it and keep its gaps.
- **A full ranked board** — names everyone down to 0 with red arrows; in a small school that shames people.
