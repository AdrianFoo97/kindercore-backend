# 0071. An earning rule may limit how many times one person receives it in a Malaysian month; counted inside `writeGrant`, under the receiver's ledger lock, for every way points are given

- **Status:** Accepted (the user, 2026-12-30: "missing a limit for whole months" on the Edit earning rule form. On the
  follow-up questions: "Per person received", and "No, the limit applies to everyone", so a manager can't grant past it
  either. Design by the architect, being built. The business analyst writes the rules in `requirements/points-rewards.md`
  at the same time). Follows 0044 (one grant write), and 0049 and 0055 (the nomination limits, unchanged).
  **Amended by 0088** (2026-12-31, not built): staff's How to earn reply now carries `receiveLimit`, as foreseen under
  Decision ("unless the BA's rules say so", BR-PTS-368 to 370).
- **Recorded:** 2026-12-30

## Context
A rule has two optional limits, both on nominations only:
- `requestLimit`: how often one person may nominate the same colleague each month (0049);
- `selfRequestLimit`: how often one person may nominate themselves each month (0055).

Neither stops one person receiving the rule many times a month from many nominators, or from managers granting it
directly. Every grant of a rule's points is written by one function, `writeGrant` in
`services/pointsGrant.service.ts` (0044). The manager's grant (`POST /api/teachers/:teacherId/points/grant`) and approving
a nomination (`pointsDecide.service.ts`) both call it. It takes the receiver's ledger lock first (`lockTeacherLedger`:
the `Teacher` row `FOR UPDATE`).

## Decision
- **Data:** `PointsEarningRule.receiveLimit INT NULL`, with no default. **Null means no limit**, so every existing rule
  keeps working as now.
  - Add it to `CREATE TABLE` and to the `ALTER` list in `server.ts`
    (`ALTER TABLE \`PointsEarningRule\` ADD COLUMN \`receiveLimit\` INT NULL`).
  - Add it to `db/schema.ts` and re-dump `tests/integration/schema.sql`.
  - It is saved with the rule like `requestLimit`: `z.number().int().min(1).max(31).nullable().optional()`, reusing
    `REQUEST_LIMIT_MIN` / `MAX` and the browser's `POINTS_LIMITS`. Left out, it stays as it is; on a new rule, left out
    means null.
  - It appears in HR's Settings rows (`managedColumns`), in the Grant points rules and in the nomination options. Staff
    How to earn (`staffRules`, which names its columns) doesn't get it unless the BA's rules say so.
- **What counts:** the receiver's `PointsTransaction` rows with this `ruleId`, `kind = 'earned'`, and `date` in the
  Malaysian month of the grant being written (`todayISO()`, the `YYYY-MM-` prefix).
  - That covers every way a grant happens: a manager's grant, an approved colleague nomination and an approved
    self-nomination.
  - A removed grant is deleted, so it no longer counts. A corrected one keeps its rule and still counts.
  - Waiting, declined, withdrawn and closed nominations are not grants, so they don't count.
  - The month is the month the grant is written. A nomination sent on 31 January and approved on 1 February counts in
    February.
  - The rule is one pure function, `receiveLimitProblem(limit, count)`, in `pointsGrant.logic.ts` (or beside `limitOf` in
    `pointsRequests.logic.ts`).
- **Enforced in `writeGrant`, so no grant path can miss it.** After `lockTeacherLedger`, `sentBefore` and `ruleNow`
  (which also reads `receiveLimit`), and before the balance check:
  - When the rule has a limit, count as above in the same transaction.
  - At or over the limit, answer **409 `RECEIVE_LIMIT`** with `{ code, limit, count, month }`, and write nothing.
  - A grant sent again with the same `requestId` (0047) is answered first, as now, and never refused by the limit.
- **Race safety comes from the existing lock.** Every grant to one person already waits on that person's `Teacher` row lock.
  Two approvals or grants at once are therefore one after the other, and the second one counts the first one's row.
  - There is no new lock and no new lock order.
  - Both callers use a plain `db.transaction` (`points.controller.ts:360`, `pointsDecide.service.ts:180`), and that is
    enough. The count is a plain read taken after the lock, as `writeGrant` already requires of every read. Under
    REPEATABLE READ the snapshot starts at that first plain read, after the lock. Under READ COMMITTED (the test site's
    MariaDB) each read sees the latest commit. Either way the second grant counts the first one's row. Don't add a plain
    read before `lockTeacherLedger`.
- **Sending a nomination is refused early when the person is already at the limit** (409 `RECEIVE_LIMIT`, the same
  pure rule and a read without a lock). A nomination waiting to be decided doesn't hold a place. If the person reaches
  the limit later, approving it is refused, and the decider can decline it.
- **Messages** come from one function in the logic file:
  - For a grant or an approval: "{Name} has already received “{rule}” {count} of {limit} times this month."
  - For sending a nomination: "{Name} has already received “{rule}” the most times allowed this month."
  - The BA's wording replaces these when it lands.
- **Shown before submitting:**
  - **Grant points modal:** add `GET /api/teachers/:teacherId/points/received-this-month`, behind `authMiddleware` →
    `pointsGranter()`, the same gate as the grant. It returns `[{ ruleId, count, limit }]`, only for rules with a limit.
    The modal disables a full rule with the reason, using React Query key `['points-received', teacherId]`. Every grant
    and every decision invalidates it.
  - **Nominate:** the options reply (`GET /api/teachers/:teacherId/points/requests/options`) gains
    `receiveFull: { [ruleId]: teacherId[] }`. That is only the people at the limit, never counts. The page shows a full
    rule and person pair as unavailable, with the reason.
  - The 409 stays the real check.
- **Not affected:** redemptions, refunds, lapses and deductions (`kind` other than `earned`), and "Other reason" grants
  (`ruleId` null). The dummy-points seed (`pointsDummy.service.ts`, test sites only) writes rows directly and ignores
  the limit.

## Consequences
- Every grant of a rule with a limit costs one indexed count. The existing `PointsTransaction_rule_idx` (`ruleId`, `kind`,
  `date`) narrows it to the rule and month.
- A manager can no longer grant past the limit, and there is no override. Changing that would need a new decision.
- Lowering a limit below what someone already received this month refuses further grants. Nothing already given is
  taken back.
- Nominators can see that a colleague is full for a rule. That says the colleague received it at least N times this
  month, which the moments on the Leaderboard mostly show already.

## Alternatives rejected
- **Check the limit in each caller** (the grant controller, approve, send): one path missed means points past the limit.
  `writeGrant` is the one write (0044).
- **A new range lock on the ledger** (as for 0049's sends): it isn't needed, because the receiver's lock already puts
  every grant to one person in order.
- **Counting waiting nominations:** a waiting nomination isn't points received, and counting it would let a pile of
  nominations nobody approves block real grants.
- **The request's sent month:** the limit is about points received, so the month that counts is the month they were given.
