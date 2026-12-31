# 0090. The annual bonus is published month by month on its own: its own table, function, bell and board line; months already published carry over

- **Status:** Accepted 2026-12-31. Built on `dev` (Builder4), in code review, not committed or released. It was Proposed
  the same day (the user: "this should be seperated, publishing profit sharing and publishing annual bonus"; answers: on
  the Annual Bonus page, its own target, its own notice; the main session decided the designer's four flags for the user;
  design by the architect). Requirement `requirements/pay-pools.md` (BR-POOL-44 and on) and `staff-noticeboard.md`
  (BR-NB-151 to 155). **As built:**
  - the HTTP parts both pages share are in `controllers/monthPublishShared.ts`, and the step is
    `services/annualBonusCarryOver.service.ts` `carryOverAnnualBonus`, run before the view catalog seeding;
  - a failure rolls back and only warns, and the next start tries again (dev: 1 row copied, 0 roles);
  - the old pool history keeps its bonus through `jointBonusOf`;
  - the bonus bell's body is "See the annual bonus pool on Pay.", and the pool bell's is "See the team pool on Pay.". **Supersedes 0069 in part:** the profit-sharing publish no longer carries the annual-bonus figures
  (`bonus`, `seen.bonus`). Its suggestion, override and reason rules now apply to each kind on its own. Follows 0007
  (honest money), 0021 (lock, then insert), 0064, 0075 (board kinds and switches), 0085 (only an Admin grants access).
- **Recorded:** 2026-12-31

## Context
One pop-up on Analysis → Profit Sharing (`PublishMonthDialog` / `PublishMonthsPanel`) publishes a month's target result,
team pool and annual-bonus contribution together. `ProfitSharePublication` holds one row per publish or take-back, with
`poolAmount`, `annualBonusAmount`, `hit`, the suggestion beside them (`suggested*`, 0069), `reason`, who and when. The
latest row for a month is its state (`latestPerMonth`). Staff's `teacherPayPools` reads both amounts from those rows.
The user wants the annual bonus published separately, on Analysis → Annual Bonus (`AnnualBonusPage.tsx`, which today
reads no publications), with its own Hit / Missed, its own staff bell and its own board line. Profit sharing keeps only
its target and team pool.

## Decision
**Data: a new append-only table, `AnnualBonusPublication`**, shaped like `ProfitSharePublication`, one row per publish
or take-back: `id`, `year`, `month` (0 = January), `action` (`PUBLISHED` / `UNPUBLISHED`), `amount` DECIMAL(12,2),
`hit`, `suggestedHit`, `suggestedAmount`, `reason` VARCHAR(500), `byUserId`, `byName`, `createdAt`, index
`(year, month)`. There is one extra column, `copiedFromId` VARCHAR(36) NULL: the joint row it was copied from (below).
It's null for every new row. `CREATE TABLE IF NOT EXISTS` in `server.ts`, a `dbTableNotes.ts` line, `schema.sql`
re-dumped, `arch:gen`.
- **Why a table, not a `kind` column on the old one:** each kind gets its own month lock, its own history and its own
  latest-row state. A take-back of one can never touch the other. The old rows stay exactly as written, which the pool
  history needs (below).
- `ProfitSharePublication` keeps its columns. New pool rows write `annualBonusAmount` and `suggestedAnnualBonusAmount`
  as NULL. Rows from before the split keep theirs, so the pool history still shows "· RM y bonus" on them.

**Carry-over (one guarded start-up step, `runMigrations()`):** it runs while the `AuthView` catalog has no
`ANALYSIS_BONUS_PUBLISH` row. In one transaction it:
1. copies **every** `ProfitSharePublication` row, publishes and take-backs alike, into `AnnualBonusPublication`:
   `amount = annualBonusAmount`, `hit`, `suggestedHit`, `suggestedAmount = suggestedAnnualBonusAmount`, `reason`, who,
   `createdAt`, `copiedFromId = id`;
2. gives the new function to every custom access role (`AuthRoleView`) that holds `ANALYSIS_PROFIT_PUBLISH`;
3. inserts the `ANALYSIS_BONUS_PUBLISH` catalog row, which marks the step done.

So each month's bonus state is exactly its joint state on the day:
- a month published with a bonus amount is bonus-published at that amount, with the same hit, suggestion, reason, who
  and when;
- a month published as missed is bonus-published, missed, RM 0;
- a month taken back is taken back for the bonus too;
- staff see the same figures on Pay before and after.

No bell and no board item is sent for copied rows. On a fresh database the step copies nothing and still marks itself
done, so pool rows written later are never copied.

**Who may publish:** a new function, `ANALYSIS_BONUS_PUBLISH` ("Publish the annual bonus", module Analysis), so the two
jobs can go to different people.
- The built-in Finance Manager role holds both functions in `constants/accessRoles.ts`. The built-in Principal still
  holds neither.
- Custom roles get it through the copy above. From then on only an Admin changes who holds it (0085).
- Reading the months is `requireModule(MODULES.ANALYSIS)` + `logSensitiveAccess('FINANCE')`, as for profit sharing.

**Routes** (`routes/annualBonusPublish.routes.ts`, controller and service beside profit sharing's):
- `GET /api/annual-bonus/publications?year=` (Analysis module, logged) returns, per month: `finished`, `liveAmount`,
  `liveHit`, `suggestedIfHit`, and `published` (`amount`, `hit`, `publishedAt`, `byName`, `reason`, `suggested`,
  `overridden`) or null. It also returns the history, newest first, each row with `copied` (it came from a joint
  publish).
- `POST /api/annual-bonus/publications/:year/:month/publish` (`requireView('ANALYSIS_BONUS_PUBLISH')`). The body is
  `{ hit, amount, reason?, seen: { hit, amount } }`, with the same refusals as 0069:
  - 409 for an unfinished or already-published month;
  - 409 `SUGGESTION_CHANGED` when `seen` differs from the current suggestion;
  - 400 for an amount outside RM 0 to 1,000,000 or not to the sen;
  - 400 for "Missed" with an amount above 0;
  - 400 for a change from the suggestion without a reason of 1 to 500 characters.
- `POST …/unpublish`: same gate, a reason is required.
- Each runs under its own month lock (`FOR UPDATE` on `AnnualBonusPublication (year, month)`, `lockedTransaction`).
- **Profit sharing's routes keep their paths.** The publish body becomes `{ hit, pool, reason?, seen: { hit, pool } }`.
  A body that still carries `bonus` (a tab open across the release) is refused with 409 and "Reload: the annual bonus
  is now published on its own page", so nobody thinks they published a bonus they didn't.
  - **Deploy-window caveat (code review, accepted for the test push):** an old Profit Sharing tab's Take back still sends
    only `{ reason }`, so it takes back only the team pool, although its dialog said pool and annual bonus. An old tab
    that refetches crashes into the page's error screen until it's reloaded. Nothing wrong is saved. Finance reloads
    Profit Sharing after the release. A marker on the take-back body, refused like the old publish body, may be added
    before production.

**One copy of the rules.** `profitSharePublish.logic.ts` works on `{ hit, amount }` for either kind: `sameFigures`,
`suggestionOf`, `latestPerMonth`, `publishedMonths`, `publishedPerMonth`, `publishProblem`, `amountProblem`,
`chosenProblem`, `publishOverrideProblem`, `unpublishProblem`, `MAX_REASON` (500) and `MAX_PUBLISH_AMOUNT`
(RM 1,000,000). Each service maps its own table's columns in and out. There is one `livePools(year)` (the same
`monthPool` maths). The pool suggestion takes the pool amount, the bonus suggestion takes the bonus amount, and both
take the same suggested hit from the expense target (unless the requirement adds a bonus target of its own; see
Consequences).

**What staff are sent:** `teacherPayPools` (`GET /api/teachers/:teacherId/pay-pools`, unchanged gate and log) reads
`teamPool` from the published `ProfitSharePublication` months (`poolAmount`, `hit`). It reads `annualBonus` from the
published `AnnualBonusPublication` months (`amount`, `hit`). The reply's shape doesn't change, so
`useTeacherPayPools`, `useAnnualBonusSummary` and the staff pages need no new fields. Each card counts its own published
months and hits. Staff never get the suggestion, the reason or `copiedFromId` (0007, BR-POOL-40).

**Bells:** a new kind, `ANNUAL_BONUS_PUBLISHED` (`notifications.logic.ts`, "About you", may be muted like the others),
sent after the commit to every activated account with a staff record, as the pool bell is today
(`notifyPeople`, `actorUserId`):
- title "Annual bonus for ⟨Month⟩ ⟨Year⟩ is published";
- it opens `/teachers/:id/my-compensation/annual-bonus`;
- the body is the business analyst's.

`profitSharePublishedMessage` loses the bonus from its body (wording: the business analyst's).

**The board:** a new fixed kind, `ANNUAL_BONUS`, in `NOTICE_KINDS`, with its own switch `notice_board_annual_bonus`
(missing = on).
- The switch is added to `BOARD_SWITCH_KEYS`, to the `settingKeyAccess` list for `HR_NOTICES_POST`, and to the
  frontend's `BOARD_SWITCHES` (kept equal by the parity test). Its look is the designer's.
- A new board item type, `ANNUAL_BONUS`, is worked out on read like the Team pool row: `bonusRowsFor(now)` / `boardBonusFor(now)` (`annualBonusPublish.service.ts`) use
  the shared `publishedPerMonth`.
- The latest published month is in Latest for "Keep in Latest for" from its publish time, and a later month takes over.
  The other published months are in Past notices.
- It shows the month only (no amount, no hit or miss), is never unread, and opens the Annual Bonus page.
- Its window is the staff Annual Bonus page's: the current Malaysian calendar year.
- `staffNotices.logic.ts` `BoardItem.type` gains it. It sorts with Latest, and `unreadCount` never counts it.

**Frontend** (the designer's shape):
- `PublishMonthsPanel` and `PublishMonthDialog` take `kind: 'pool' | 'bonus'`.
- The Annual Bonus page uses them with `bonusPublicationsKey(year)`. Profit sharing drops the bonus field and its
  "· RM y bonus" for new rows.
- A bonus publish or take-back refreshes that key, `['teacher-pay-pools']` and `['staff-notices']`.
- Publish buttons show only with `hasView('ANALYSIS_BONUS_PUBLISH')`.

## Consequences
- Profit sharing and the annual bonus can now go to different people, and can be published and taken back on
  different days. A month can be pool-published and bonus-waiting, and staff see each card's own state.
- **Rollback** to 1.270.x: the old code reads only `ProfitSharePublication`. A month pool-published after the split has
  no `annualBonusAmount`, so the old staff page shows that month's bonus as RM 0, and bonus-only publishes don't show.
  Nothing is lost: publishing forward again shows them. The new table is left alone.
  - **Release check after any rollback and re-release:** the carry-over runs once ever, guarded by the
    `ANALYSIS_BONUS_PUBLISH` `AuthView` row. Joint publishes or take-backs made while the old code ran are never copied
    into `AnnualBonusPublication`. After re-releasing, Finance compares each month's latest joint `ProfitSharePublication`
    row with Analysis → Annual Bonus, and publishes or takes back to match.
- **A deploy overlap:** an old process that publishes jointly after the copy ran writes a bonus amount the new table
  never gets. Finance publishes that month's bonus again on the new page. The window is the overlap only (the same
  caveat as 0087).
- **Its own target:** the user chose a Hit / Missed choice of the bonus's own. This record suggests it from the same
  expense target as the pool. If the requirement adds a separate bonus target (a setting such as
  `annual_bonus_expense_target`), only the suggestion's input changes: it's one parameter of `livePools`.
- Taking a pool month back no longer takes its bonus back (and the other way round). The history says which.
- Release check: before production, compare each 2026 month's bonus state on the new page with the old joint state
  (same amount and hit), on test and on production.

## Alternatives rejected
- **A `kind` column on `ProfitSharePublication`.** It reuses the table, but the old joint rows hold both amounts in one
  row, so the bonus history would have to be read out of pool rows forever. One month lock for both kinds would also
  serialise unrelated publishes.
- **Start the bonus with nothing published.** Staff would see their annual bonus drop to "Nothing published yet" on
  the day. The main session chose to carry it over.
- **Keep one function for both.** The main session chose a separate function. Seeding it everywhere the old one is
  changes nothing on the day.
- **Accept the old body and publish the pool only.** A tab open across the release would silently stop publishing the
  bonus.
