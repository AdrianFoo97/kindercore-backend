# 0021. "Lock the whole list, then insert" stays at REPEATABLE READ and is run again on a deadlock (`retryOnDeadlock`)

- **Status:** Accepted 2026-12-01 (built with notice categories, v1.222.0; applied to task categories too). Extends decisions
  0017 and 0020. Also used by event stages (0024), the talent matrix setting (0030), personal tasks (0033) and, since 2026-12-15, the month's enrolment count
  on school news posts (`postEnrolmentNews`: the month's `ENROLMENT` rows `FOR UPDATE`, count, insert; bells after the
  commit). Since 2026-12-21 the wrapper also runs again on MariaDB's `ER_CHECKREAD` (1020), which a locking read can raise
  when `innodb_snapshot_isolation` is on (11.6.2 and later); added for 0049. The decision is unchanged.
  **Extended by 0050** (2026-12-22): the hosting MariaDB defaults to READ COMMITTED, so these transactions set REPEATABLE READ
  themselves, through `lockedTransaction`.
- **Recorded:** 2026-12-01

## Context
School-kept lists (task categories, notice categories) check a new name against the whole list. So adding one locks the whole
list `FOR UPDATE` and then inserts (decision 0017). When two people add at the same moment, MySQL's default REPEATABLE READ
gives each a gap lock that the other's insert needs. MySQL then kills one as a deadlock victim, and that person got a server
error instead of "that name is taken".

## Decision
- Every "lock the whole list, then insert" transaction runs inside `retryOnDeadlock` (`src/db/deadlockRetry.ts`). It catches only
  MySQL's deadlock error (`ER_LOCK_DEADLOCK`, plain or wrapped by Drizzle) and runs the transaction again, at most 3 tries in
  all. On the next try the transaction sees the other row and answers by the rules (a duplicate name → 409).
- **The isolation level stays REPEATABLE READ, on purpose.** READ COMMITTED would remove the gap locks, but rows have random
  UUID keys. A waiting scan could then miss a row inserted before the point where it resumes, and a duplicate name would get
  through.
- A new list of this kind (lock the list, check, insert) uses the same wrapper. Never lower the isolation level to avoid the
  deadlock.

## Consequences
- Two people adding the same name at once: one succeeds, the other gets the plain 409. Covered by the "two people add it at the
  same moment" integration tests for both lists, and by the unit test `deadlockRetry.test.ts`.
- A transaction can run more than once, so it must not do anything outside the database (a notification, a file write) before
  it commits.
- More than 3 deadlocks in a row still fails with a server error. That's acceptable for lists edited by a few admins.

## Alternatives rejected
- **READ COMMITTED for these transactions.** It doesn't deadlock, but it can let a duplicate name through (above).
- **A unique index on the name.** Names are compared ignoring case and extra spaces (`nameKey` in `branches.logic.ts`), which
  the collation alone doesn't match, and the 409 message would come from a caught database error instead of the rule.
- **One lock row per list (a mutex row).** It's another table to keep, for what a retry already solves.
