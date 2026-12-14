# 0032. A promotion set-aside is an append-only list of entries; ended months are recorded before pay can change

- **Status:** Proposed (`requirements/promotion-set-aside.md`, not built). Follows 0004 and 0009.
- **Recorded:** 2026-12-08

## Context
Each month's amount is the pay gap at the end of that month, recorded once and never changed (BR-PSA-10). Every change is kept
with who, when and why, and nothing is edited or deleted (BR-PSA-25 to 27). Three things make that hard:
- `Position.basicSalary` and `LevelIncentive` keep no history, so last month's gap can't be worked out later.
- The app has no reliable clock. Its jobs are timers inside the server process, which stop when the host stops it.
- `CareerRecord` can be dated in the future, but `Teacher.positionId` changes at once.

## Decision
- **Two tables.** `PromotionSetAside` (id, teacher, created) is the row that gets locked. `PromotionSetAsideEntry` is the
  ledger: inserts only. Status, balance, months and instalments are **worked out by replaying the entries** in one pure
  function. None of them is stored.
- **Money is whole sen** (`INT`). Each float salary is rounded to sen before anything is subtracted.
- **One way to write.** In a transaction: lock the set-aside row, replay, ask the pure rule whether the action is allowed,
  insert the next `seq`. The caller sends the last `seq` it saw, and a different one is a 409. So a double press can't pay twice.
- **Each month once:** unique (`promotionSetAsideId`, `addedMonth`).
- **Catch up before pay changes.** `recordEndedMonths()` records every ended month not yet recorded, and closes any spell that
  has ended (next point). It runs at start-up and every hour, and also **before any save that changes a position's basic pay,
  level pay, a person's pay type, position or level, a career record or a last working day**, and before any set-aside write.
  Until such a save, the pay in the database is still the pay that was in force when the month or spell ended. So one recorded
  late has the right amount without a pay history.
- **A spell of waiting that ends is closed once, by an `ENDED` entry.** The same run writes it, for a promotion, any other change
  of position or leaving alike, as soon as the last day of waiting has passed.
  - The entry keeps the last day, why (position or left) and the new position. The last month's part is recorded in the same
    transaction. There's none if that month is already recorded, paused or stopped.
  - A closed spell never adds again and is never worked out again, whatever later happens to the dates. Clearing a last working
    day or deleting a promotion doesn't reopen it: HR starts adding again, from this month or later.
  - Until HR's next step (restart, payout or leaving), HR's list says if the last day worked out now differs from the entry's, or
    fell in a month already recorded in full. HR fixes the amount with a correction.
  - A date that hasn't passed closes nothing, so a resignation withdrawn in time leaves no trace.
- **Position and level are read together by date**, from the newest career record effective on or before the day. With none
  effective yet, they're the ones stored when adding started (`STARTED` keeps both). `Teacher.positionId` and `Teacher.level`
  are read only at the start, for someone with no career records.
- **The first month counts in full**, even if the person moved into their present position part-way through it. HR chooses the
  month. A restart can't count a month twice: it begins after the month the last spell ended in.
- **The gap's one copy is on the server.** Grow My Pay's browser sum sits in a page that must not be edited, so it stays, and a
  test fails if its code changes.
- **Nobody acts on their own.** `notOwnRecord()` follows the HR gates and has no admin bypass. Reads for HR use it too,
  because they carry HR's reasons.

## Consequences
- The history is the data, so it can't disagree with the balance.
- A new pay write path must call `recordEndedMonths()` first. One that forgets is wrong only if the hourly run hasn't recorded
  the month yet.
- A promotion or last working day entered late doesn't change months already recorded, and its part month uses the pay at the
  time it's recorded. HR corrects either.
- A past date typed by mistake closes the spell within the hour. Undoing it takes a restart, and a correction if the amount is
  wrong.
- Changing pay by hand in a database skips the catch-up (already forbidden, `ARCHITECTURE.md` §9).
- `notOwnRecord()` compares the account's linked staff record. An admin account with no linked record can't be matched to a
  person.

## Alternatives rejected
- **Status, balance and instalment rows that are updated.** Easier to query, but they can drift from the history, and every
  correction or postponement rewrites rows. A handful of people doesn't need the speed.
- **A history table for position and level pay.** Useful, but it changes pay set-up for everyone to serve this one feature.
- **An outside scheduler (cron).** One more thing to set up on each host, and it still can't know last month's pay.
- **Work months out on read, storing nothing.** A pay change would rewrite the past.
- **Work out a spell's end from the dates each time.** Clearing a last working day would then add every month the person was
  away.
- **Record a promotion's part month when the month ends.** A pay change later that month would change it.
