# 0092. Published-month board lines (team pool and annual bonus) keep every year, show the year outside this year, and open that month's year or quarter on the staff page

- **Status:** Proposed 2026-12-31. Not built. Requirement: `staff-noticeboard.md` BR-NB-153 (changed) and BR-NB-156, and
  `pay-pools.md`. The business analyst rewords BR-NB-119, BR-NB-121 / 136 and Q6 for the team pool.
  - **The user said:** "it should disappear after 7 days unless it's pinned"; "Past notices, any year"; "the 7 days should
    be abled to set in setting". On the team pool: "Match the annual bonus". On tapping an older line or bell: "That
    month's year".
  - **The main session decided** that the 7 days are the existing "Keep in Latest for", and accepted the designer's spec
    (2026-12-31): the pool picker keeps an older quarter for the visit, and the Annual Bonus page takes "this year" from
    the server.
  - **Supersedes in part:** 0090's board window ("the current Malaysian calendar year"), 0075's team pool window (the
    pool page's four quarters), and 0064's rule that the pay-pools read refuses anything outside the last four quarters.
- **Recorded:** 2026-12-31

## Context
As built, the two rows are windowed differently:
- `bonusRowsFor(now)` (`annualBonusPublish.service.ts`) reads only this Malaysian calendar year's publish rows.
- `poolRowsFor(now)` (`profitSharePublish.service.ts`) reads only the staff pool page's four quarters (`quartersShownOn`).

So months fall out of Past notices as time passes, and December's bonus leaves even Latest on 1 January.

The shared line text, `publishedText` (`profitSharePublish.logic.ts`), adds the year only when the month's year isn't the
year it was published in. So "May's team pool is published" read in February 2027 can't be told from May 2027.

The staff pages they open can't show an older period either:
- `GET /api/teachers/:teacherId/pay-pools` (`getTeacherPayPools`, `finance.controller.ts`) refuses any quarter outside
  the last four with a 400 (0064). Its `annualBonus` is the year of the quarter shown.
- The Annual Bonus page (`TeacherMyAnnualBonusPage` → `useAnnualBonusSummary` → `usePayPoolsShown(teacherId)`) always
  reads the default answer.
- The bells link to the pages with no period: `annualBonusPublishedMessage` and `profitSharePublishedMessage`
  (`notifications.logic.ts`).

## Decision
**Board rows: no window, for both kinds.**
- `poolRowsFor(now)` and `bonusRowsFor(now)` read every row of their own table and keep `publishedPerMonth(rows, () => true)`.
  Each table holds a few rows a month.
- `boardPoolFor` / `boardBonusFor` stay the first row: the latest calendar month published now, of any year.
- That row stays in Latest by `stillOnBoard` with `c.latestDays` ("Keep in Latest for", Settings → Staff notices). There is
  no new setting.
- `pastFor`'s `pastMonths` lists every other month still published, cut with everything else by `PAST_LIMIT` (100), most
  recently ended first.
- The `inWindow` argument of `publishedPerMonth` can then go, since both callers pass `() => true`.

**The year, from the reader's today, for both kinds.**
- The one shared `publishedText(what, year, monthIdx, now)` adds the year when the month's year isn't the Malaysian year of
  `now`, the time of the read. Before, it compared with the publish time.
- `poolPublishedText` and `bonusPublishedText` take `now` from `poolRowsFor(now)` / `bonusRowsFor(now)`.
- The text is worked out on each read, so a line gains its year on 1 January.

**The staff read opens an earlier period.** `GET /api/teachers/:teacherId/pay-pools` keeps its route, its gate
(`authMiddleware`, `selfOrTeamPay()`, `logSensitiveAccess('STAFF_PAY')`) and its reply shape. Only the query rules change.
They become one pure helper, `poolPeriodPick(query, today, firstYear)`, next to `lastQuarters` / `quartersShownOn` in
`payPools.service.ts` or a new `payPools.logic.ts`, unit-tested. It returns a pick or a refusal:
- **Neither `year` nor `quarter`: this Malaysian quarter, always.** *Changed 2026-12-31 (code review, conflict settled by
  the requirement):*
  - Before, the default was the latest of the last four quarters with a published team-pool month (`latestPublishedQuarter`,
    from 1.268.0). The reply's `annualBonus` is the shown quarter's year, so on 6 January 2027, once December 2026 was
    published, My Pay's cards and the Annual Bonus page showed 2026.
  - That contradicts `pay-pools.md`:
    - BR-POOL-14: on 1 January the cards move to the new quarter and year, with "Nothing published yet";
    - BR-POOL-21: the pool page opens on this quarter;
    - AC-POOL-41: from My Pay, Annual bonus shows 2027;
    - and UI-CONVENTIONS ("It opens on the current quarter").
  - Now `poolPeriodPick` returns `{ kind: 'period', ...thisQuarter }` (`quarterOfDay(today)`) for an empty query, and
    `latestPublishedQuarter` goes. So the team pool default is this quarter and the annual bonus default is this year,
    by one rule.
  - The visible change: early in a quarter, before any of its months is published, the cards and the pool page say
    "Nothing published yet" instead of showing the last quarter. That is what BR-POOL-14 says.
- **`year` and `quarter` (0–3):** any quarter from Q1 of `firstYear` up to this Malaysian quarter. The last four quarters
  are always allowed, even before `firstYear` (as built: `earliest = min(firstYear × 4, now − 3)`).
- **`year` alone (new, for the Annual Bonus page):** that year. The quarter is Q4 for an earlier year, or this quarter for
  this year, so the server, not the phone's clock, decides "now".
- **Outside that range** (after this quarter, before `firstYear`): 400. The words are the BA's (today: "Choose one of the
  last four quarters.").
- **Not whole numbers, or a quarter outside 0–3:** 400 "Pick a valid year and quarter." (unchanged).
- `firstYear` is the earliest `year` in `ProfitSharePublication` or `AnnualBonusPublication`, or this year when both are
  empty. One `MIN(year)` read per table.
- What a period shows is unchanged:
  - only published months, at their published amounts;
  - eligibility for that period;
  - `excluded` is today's staff-record flag (0064);
  - no personal share.
- `quarters` in the reply stays the last four. When the quarter shown is outside them, it is added in its place (oldest
  first, so it comes first and the last entry is always this quarter). The pool page's picker can then mark it, and keeps
  it for the visit (Pages, below).

**Pages.**
- The team pool page (`TeacherMyCompensationPoolsPage`) already reads `?quarter=YYYY-Qn` (`parseQuarter`), and now gets
  older quarters back instead of a 400. Its picker (designer's spec, accepted by the main session):
  - **Keeps the older quarter for the whole visit.** Once a reply has listed a quarter outside the last four, the page
    holds it in its own state and shows it as the first of five segments until the page is left. So picking a newer
    quarter, whose reply lists only four, never shrinks the control.
  - A fresh opening has four segments, as today.
  - It never shows more than five (the last four plus one older quarter).
  - With an older quarter shown, every segment carries its year ("Q2 ’25"), under the built rule for quarters spanning
    years.
  - `SegmentedControl` narrows its padding when there are five, and takes an optional `srLabel` ("Q2 2025").
- The Annual Bonus page reads a new `?year=YYYY` and passes `{ year }` through `useAnnualBonusSummary` →
  `usePayPoolsShown` / `useTeacherPayPools`:
  - `PoolQuarter` gains a year-only form, and `fetchTeacherPayPools` sends `?year=` alone;
  - its key is `['teacher-pay-pools', teacherId, 'YYYY']`, under the same prefix, so every invalidation still reaches it;
  - with no `?year=` the page reads the default, which is now always this year (above);
  - there is no year picker (not asked);
  - **"This year" comes from the server, never the phone's clock** (designer's spec, accepted):
    - `useAnnualBonusSummary` returns `thisYear`, the year of the last entry of the reply's `quarters`. That entry is
      always this Malaysian quarter, because an older quarter is added oldest first.
    - `periodWord` is "this year" when the shown `year` equals `thisYear`, else `in ${year}`, replacing today's
      `new Date().getFullYear()` (`TeacherMyAnnualBonusPage.tsx`).
    - An earlier year reads in the past tense on both pool pages ("You were eligible in 2026"). The copy is the
      designer's.
- Home's and My Pay's cards keep the default read, now this quarter and this year (BR-POOL-14).

**Links.**
- `boardPoolLink` (`api/staffNotices.ts`):
  - the team pool is unchanged (`?quarter=${p.quarter}&from=notices`);
  - the annual bonus becomes `…/my-compensation/annual-bonus?year=${p.year}&from=notices`. `BoardPool` already carries
    `year`.
  - Past notices uses the same function.
- Bells (`notifications.logic.ts`):
  - `profitSharePublishedMessage` links `…/my-compensation/pools?quarter=${quarterOf(year, month)}`, using `quarterOf`
    from `profitSharePublish.logic.ts` (one copy);
  - `annualBonusPublishedMessage` links `…/my-compensation/annual-bonus?year=${year}`.
  - Bells already sent keep their stored link with no period, so they open the default. No migration.

## Consequences
- Both kinds follow one set of rules again: one `publishedText` and one `publishedPerMonth` call shape.
- Past notices grows by at most 24 rows a year (12 a kind), inside the existing cut of 100.
- Any staff member can open any of their own past quarters or years, from the first year anything was published. Access
  is unchanged: themselves, or anyone above them in the line with the pay rule, and every read is logged.
- The extra cost is a `computeTeacherWeightsByMonth(year)` for an older year, the same work an earlier quarter in the
  window costs today. Before `firstYear` and after this quarter is refused, so the year can't be used to make the server
  do pointless work.
- `excluded` isn't historical, so an older period shows today's "in the split" state. This was already true inside the
  four quarters (0064).
- Tests:
  - unit: `poolPeriodPick` (an empty query gives this quarter, even when only an earlier quarter has a published month;
    inside four; an older quarter; `year` alone for a past year and for this year;
    after this quarter and before `firstYear` give 400; malformed gives 400); `publishedText` with `now` (a 2026 month read
    in 2027 shows "2026", the same year shows none); the two bells' links; `boardPoolLink` for the annual bonus.
  - integration (AC-POOL-41): on 6 January 2027, with December 2026's pool and bonus published and nothing in 2027, the
    default read is 2027 Q1 with nothing published, and `?year=2026` is 2026 Q4 with December counted;
  - integration: a 2025 team-pool month is in Past notices in 2027 and opens (200, published months only); a bonus month
    published in January for December is in Latest within its days; `?year=2030` gives 400; the pay-pools security rows
    are unchanged.

## Alternatives rejected
- **A rolling window (12 months, four quarters).** The user chose "any year".
- **A separate staff annual-bonus endpoint.** The one pay-pools read already holds that year's bonus (0064). `year` alone
  is a smaller change.
- **Any year from 2000 to 2100.** It would compute weights for years with nothing published. `firstYear` bounds it.
