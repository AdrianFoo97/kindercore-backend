# 0064. Staff pick among the last four quarters on the Profit Sharing Pool page; the server sets the window and refuses anything outside it

- **Status:** Proposed (the user, 2026-12-24: "should allow user to switch between pool", "quarter i mean"; asked which
  quarters, "last 4 quarter". Design by the architect, not built). `requirements/pay-pools.md` lists "a year or quarter
  picker for staff" as out of scope, so it needs the BA's update. Follows 0007 (honest money, worked out on the server).
- **Recorded:** 2026-12-24

## Context
`GET /api/teachers/:teacherId/pay-pools` (`selfOrTeamPay()`, `logSensitiveAccess('STAFF_PAY')`, `getTeacherPayPools` in
`finance.controller.ts` → `teacherPayPools` in `payPools.service.ts`) already takes `?year=&quarter=` (quarter 0 to 3). It
accepts any year from 2000 to 2100, and defaults to this Malaysian quarter. It returns `{ year, quarterIdx, teamPool,
annualBonus }`. Each pool is `publishedPoolProgress`: only published months, at their frozen amounts, with eligibility from
the same weights the admin split uses.

The browser works out "this quarter" from the phone's clock (`useTeacherPayPools`, `new Date()`), not from Malaysia time.
Four pages share one cache entry: Home, Pay Breakdown, Profit Sharing Pool and Annual Bonus.

## Decision
- **The window is the last four quarters in Malaysia time: this one and the three before, rolling across years.** It is one
  pure helper, `recentQuarters(today, 4)` (beside `quarterMonths` in `payPools.service.ts`, unit-tested), newest first.
- **The request keeps `?year=&quarter=`** (quarter 0 to 3, as today). Left out, each part defaults to this quarter's.
  - Not whole numbers → 400 "Pick a valid year and quarter." (unchanged).
  - Whole numbers outside the window → 400 "Choose one of the last four quarters."
  - The window is checked on the server; the screen's list is only a convenience.
- **The reply adds `quarters: { year, quarterIdx }[]`**, the window, newest first. The picker lists exactly these, so the
  browser never works out "now" itself. This also fixes the phone-clock default.
- **Unchanged for every quarter:**
  - Only published months, at their published amounts (`publishedMonths` for that quarter's year). A month not published,
    or taken back, shows no pool and adds nothing.
  - Eligibility is worked out for that quarter's months (`eligibilityOf`).
  - `excluded` is today's staff-record flag. It isn't historical, as on the admin page.
  - No personal share and no school figures.
  - Every read is still logged with `STAFF_PAY`, except the person's own reads (`logSensitiveAccess` skips them).
- **The annual bonus stays in the reply.** For a picked quarter it is that year's bonus, which no screen shows. Splitting it
  out would need a second endpoint and four hooks moved, for data the person may already see for that year. The Annual Bonus
  page and the cards keep reading the current entry, so BR-POOL-14 holds (last year's bonus doesn't stay on the card).
- **React Query keys.** `teacherPayPoolsKey(teacherId, pick?)`:
  - `['teacher-pay-pools', teacherId, 'current']` for the default read, shared by the four pages.
  - `['teacher-pay-pools', teacherId, year, quarterIdx]` for a picked quarter that isn't the newest. Picking the newest uses
    the current key.
  - `PROFIT_SHARE_PUBLISHED` and the publish panel invalidate the `['teacher-pay-pools']` prefix, as today.

## Consequences
- A staff member reads at most a year of their team's published pools. Older quarters need HR.
- A quarter can show "Nothing published yet" forever, if Finance never published it. That's honest, and it's the only
  answer the server can give.
- Each quarter switch writes one access-log line when HR or an admin views someone else's page.

## Alternatives rejected
- **Let the browser work out the window.** It would use the phone's clock and time zone, and the server must check anyway.
- **One reply with all four quarters.** Four times the work on every Home and Pay Breakdown load, for a picker most people
  never open.
- **Split off the annual bonus** — see above.
