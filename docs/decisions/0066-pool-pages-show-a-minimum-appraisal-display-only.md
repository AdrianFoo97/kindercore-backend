# 0066. The pool pages show a minimum average appraisal against the person's own, display only; the split stays weight only

- **Status:** Proposed (the user, 2026-12-24: show "what is the requirement and year to date the average appraisal"; "same
  for profit sharing pool … for the selected quarter"; the minimum "should be able to set in setting"; no score = not
  eligible; **"Display only for now"**. Design by the architect, not built). `requirements/pay-pools.md` needs the BA's
  rules. Follows 0007 and 0064 (the quarter picked).
- **Recorded:** 2026-12-24

## Context
The Profit Sharing Pool and Annual Bonus pages say "You're eligible this quarter / year". That comes from `eligibility` in
`GET /api/teachers/:teacherId/pay-pools` (`selfOrTeamPay()`, `logSensitiveAccess('STAFF_PAY')`), and it is weight only.
Finance's published split uses the same weights. Monthly appraisal scores are in `TeacherAppraisal` (`year`, `month` 0–11,
`score`). The one copy of the averages is `services/appraisal.service.ts`: `periodAverages(rows, month)` gives `{ quarter,
year }` so far, and months with no score aren't counted.

## Decision
- **Two settings,** in `SystemSetting`, on Settings → Finance (`FinanceSettingsPage.tsx`), next to the pool percentages:
  - `profit_share_min_appraisal`: the quarter's average.
  - `annual_bonus_min_appraisal`: the year-to-date average.

  Each is a whole number from 1 to 100, default 60. Who may change them is the same as the other pool keys: the Analysis
  module (`settingKeyAccess.ts`).

  The `PATCH` refuses anything else with the reason "Use a whole number from 1 to 100.", never clamped. This is a pure
  check like `wholeDaysProblem`. A stored value that can't be read counts as 60.
- **The reply gains, on each pool,** `appraisal: { min, average, met }`:
  - `teamPool`: the average of that quarter's months.
  - `annualBonus`: that `year`'s months, year to date.
  - The period ends at the period's last month or this Malaysian month, whichever is earlier.
  - `average` is `null` when there's no score in the period, and then `met` is false.
  - `met` is `average !== null && average >= min`. It is worked out once, on the server, in a pure helper in
    `payPools.service.ts`.
  - Read the person's `TeacherAppraisal` rows once and reuse `periodAverages`. There is no new averaging rule.
- **Display only.** `eligibility`, `publishedPoolProgress` and Finance's split (Analysis → Profit Sharing / Annual Bonus,
  the publish step) don't change. The pages show the requirement against the person's average. They never say the person
  will or won't be paid because of it. `eligibility` stays in the reply: the BA decides whether "Not part of profit sharing"
  still shows for someone HR left out.
- No new log or gate. `STAFF_PAY` covers the reply, which now includes the person's appraisal average. Own reads aren't
  logged, as today.

## Consequences
- Staff see a bar that doesn't decide anything yet. The words must not suggest it does, until a later decision makes the
  split use it.
- Making it binding later changes the split and the published amounts. That needs a new record.
- A person with no score this quarter (a new joiner, appraisals not done yet) sees "not met" for that period.

## Alternatives rejected
- **One minimum for both pools.** The user asked for one per pool.
- **Work out the average in the browser.** The staff Appraisal page already reads scores, but the comparison would then
  exist in two places. The pool reply is one read the pages already make.
