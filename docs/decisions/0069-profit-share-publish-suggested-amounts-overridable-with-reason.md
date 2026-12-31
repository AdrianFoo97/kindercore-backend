# 0069. Publishing a profit-sharing month: Finance picks hit or missed and may change the suggested amounts, with a reason; the suggestion is kept beside what was published

- **Status:** **Superseded in part by 0090** (2026-12-31): the annual bonus is published on its own (its own table,
  function, bell and board line), so this publish keeps only the target and team pool. The suggestion, override and
  reason rules here now apply to each kind on its own. Accepted (the user, 2026-12-29: "there should show a suggested amount, but user can enter their own amount,
  and select target hit or miss to put into the pool". On the follow-up questions: pool and bonus both editable; a miss
  means RM 0 for both, locked; a reason is required whenever anything differs from the suggestion. Design by the
  architect, being built). Amends 0007: the published amounts are no longer always the server's figure, but staff still
  see only what Finance published, and the suggestion is still worked out on the server.
- **Recorded:** 2026-12-29

## Context
`publishMonth` (`services/profitSharePublish.service.ts`) froze the live figures (`livePools(year)[month]`, from
`monthPool`) into a `ProfitSharePublication` row: `poolAmount`, `annualBonusAmount`, `hit`. Nobody could change them.
Finance needs to publish a different outcome, e.g. when costs posted late make a month look missed, or when the school
decides a smaller pool. Staff Pay (`payPools.service.ts`) already reads only the published row, so the decision is all at
publish time.

## Decision
- **The suggestion is the server's, by target.** The suggestion for **hit** (`suggestedIfHit`) is the month's
  revenue × the profit-share % for the pool, and revenue × the annual-bonus % for the bonus, never below 0. On a month
  that qualifies this equals `monthPool`'s `projectedPool`. `projectedPool` itself can't be used, because it is RM 0
  whenever the month misses its target. The suggestion for **missed** is
  RM 0 and RM 0. The month's own suggestion is its live `hit` with those amounts. The publications reply adds
  `suggestedIfHit: { pool, bonus }` per month, next to `livePool` / `liveBonus` / `liveHit`. The panel can then prefill
  the amounts again when Finance switches to Hit on a month the figures say missed.
- **The body:** `POST /api/profit-sharing/publications/:year/:month/publish` with
  `{ hit, pool, bonus, reason?, seen: { hit, pool, bonus } }`. Amounts are in RM, as everywhere on this screen.
  - `pool`, `bonus`: finite, ≥ 0, ≤ `MAX_PUBLISH_AMOUNT` (RM 1,000,000, one constant in `profitSharePublish.logic.ts`),
    and at most two decimals. Anything else is **400**: refused, never rounded or clamped.
  - **A miss with an amount above 0 is 400** ("A missed month puts nothing in the pool."). It is never forced to 0
    quietly. The panel locks both at RM 0 on Missed, so only a wrong client sees it.
  - `seen` is the suggestion the panel showed. If the server's suggestion now differs to the sen (the figures moved
    while the panel was open), the answer is **409 `SUGGESTION_CHANGED`**. The panel refetches, prefills again and says
    why. This stops a prefill that went stale from silently needing a reason, or slipping through as "unchanged".
  - **Reason:** required (trimmed, 1 to 500, the existing `MAX_UNPUBLISH_REASON`, renamed `MAX_REASON`) when `hit`, `pool`
    or `bonus` differs from the month's suggestion. It is sent as null otherwise; one sent anyway is kept. The rule is one
    pure function, `publishOverrideProblem(chosen, suggestion, reason)` in `profitSharePublish.logic.ts`, next to
    `publishProblem`.
  - The gate is unchanged: `requireView(PROFIT_PUBLISH_FUNCTION)`.
- **The suggestion is stored on the row.** Three new nullable columns on `ProfitSharePublication`:
  `suggestedPoolAmount DECIMAL(12,2)`, `suggestedAnnualBonusAmount DECIMAL(12,2)` and `suggestedHit BOOLEAN`. They are
  null on an unpublish and on rows from before this change. Add them in `server.ts` the house way: an idempotent
  `ALTER TABLE … ADD COLUMN … AFTER \`hit\``, in the order `suggestedHit` → `suggestedPoolAmount` →
  `suggestedAnnualBonusAmount`, each anchored on the one before. The existing `reason` column holds the override reason
  (publish) and the take-back reason (unpublish). Re-dump `schema.sql`, update the `dbTableNotes.ts` line and run `arch:gen`.
- **Reading old rows:** in `publishedMonths`, a null suggestion reads as the published figures, which is what they were
  then. Each `published` in the reply gains `suggested: { pool, bonus, hit }` and `overridden` (true when any of the three
  differ).
- **"Changed since"** (frontend `publishState.ts` `changedSincePublished`) compares today's suggestion with the
  **suggestion at publish time**, not with what was chosen. It is true when the live hit differs, or either live amount
  differs to the sen. An override alone never shows "changed since". The wording stays "it would be X now".
- **History** shows, for a publish, the chosen hit and amounts. For an overridden one it also shows the suggestion
  ("suggested RM x · target hit") and the reason, with who and when, as it does today.

## Consequences
- What staff see is Finance's decision. "x of 3 published months hit target" and both pool pages read the published
  `hit` and amounts (`payPools.service.ts`), so a hit Finance chose counts as hit. That is intended, and nothing there
  changes.
- **Hit with RM 0 is allowed** (a school can declare the target met and still put nothing in). Staff see "hit" and RM 0.
- The `PROFIT_SHARE_PUBLISHED` bell carries no amount or result, so it is unchanged. It must stay that way: no amount in a bell.
- Analysis → Profit Sharing's report figures stay the live ones (`computeFinanceMonths` / `monthPool`). Only this panel
  and staff Pay read published rows (`payPools.service.ts` is the only other reader, checked 2026-12-29). The report and
  staff Pay can now differ by design. The panel shows both.
- The service comment "never typed in" goes. The amounts are still checked on the server, and the suggestion is still
  the server's.
- To publish different amounts after publishing, take the month back (with its reason) and publish again (with a new
  one). There is no edit in place.

## Alternatives rejected
- **Force 0 on a miss without saying so:** a silent change to what was sent (house rule: refuse, don't clamp).
- **No stored suggestion, comparing live figures with the chosen amounts:** every override would show "changed since"
  for ever, and history couldn't show what was overridden.
- **Compare with a suggestion worked out again from today's figures to decide "overridden":** the answer would move as
  costs are corrected. The stored suggestion is what Finance saw.
- **Amounts in sen on the wire:** cleaner to check, but the rest of this screen's reply is in RM. Mixing units in one
  panel is a worse bug risk than checking for two decimals.
