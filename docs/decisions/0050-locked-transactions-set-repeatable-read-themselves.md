# 0050. A locked transaction sets REPEATABLE READ itself (`lockedTransaction`): the hosting database defaults to READ COMMITTED

- **Status:** Accepted (architect, 2026-12-22). **Being built** by the main session, for the next release. This changes how 0021
  is carried out, not what it decides: 0021 already says these transactions run at REPEATABLE READ. Extends 0021 and 0049.
- **Recorded:** 2026-12-22

## Context
0021 and 0049 lock a list or a range `FOR UPDATE`, check it, then insert. They rely on REPEATABLE READ's gap locks, and they
took that level from the server default. On 2026-12-22 the user ran a query on the test site's MariaDB. It showed
`@@transaction_isolation = READ-COMMITTED` and `@@innodb_snapshot_isolation = 1`. Production is on the same hosting and is
probably the same; it hasn't been checked.

Under READ COMMITTED there are no gap locks. Two people adding the same name at once can both get in (0021). Two sends at the
same moment can go over a request limit (0049). Dev and the test database run MySQL 8, whose default is REPEATABLE READ. So the
tests never saw this.

## Decision
- **`lockedTransaction(fn)`** in `src/db/` is the one way to run a "lock, check, then insert" transaction:
  `retryOnDeadlock(() => db.transaction(fn, { isolationLevel: 'repeatable read' }))`.
  - Drizzle (0.45) takes a connection from the pool, then sends `set transaction isolation level repeatable read` and
    `begin` on that connection.
  - With no `SESSION` or `GLOBAL`, the level covers only that one transaction. The connection goes back to the pool at the
    server default.
- **It covers only these transactions.** That is all 19 that today call `retryOnDeadlock(() => db.transaction(...))`. Nobody
  writes that pair by hand any more.
- **Every other transaction keeps the server default.**
  - Those that lock one row by id are safe under READ COMMITTED. Examples are the points ledger (`lockTeacherLedger`) and a
    request or redemption by id.
  - Under REPEATABLE READ with snapshot isolation, they would instead risk `ER_CHECKREAD`, and they have no retry.
- **Always a top-level `db.transaction`,** never `tx.transaction`. A nested one is a savepoint: Drizzle ignores its settings,
  and the database won't change the isolation level inside a running transaction.
- **No `withConsistentSnapshot`.** It would take the snapshot before the lock and make `ER_CHECKREAD` more likely.
- **Never rely on the server's default isolation level.** A transaction that needs a level sets it itself.

## Consequences
- The same transactions behave the same on dev, the test site and production.
- On the test site and production, these transactions now run with snapshot isolation on, so `ER_CHECKREAD` can happen. The
  retry, added on 2026-12-21, covers it. More than 3 retries in a row still give a server error, as in 0021.
- **Dev can't show a site that forgets the helper.** Dev runs REPEATABLE READ anyway, so a hand-written transaction still
  passes every test there. Two guards are proposed, and neither is in `docs/`:
  - a unit test that fails when `retryOnDeadlock(` is called anywhere but `lockedTransaction` (the tester's);
  - the dev and test MySQL set to `--transaction-isolation=READ-COMMITTED` in `docker-compose.yml`, so that they match the
    hosting and the "two at once" tests prove the helper (the main session's).
- Data written on the test site or production before this fix could, in theory, hold a duplicate from two adds at the same
  moment. That needs two people adding the same thing within the same instant, so it is unlikely. No clean-up is planned.

## Alternatives rejected
- **REPEATABLE READ for the whole session or server.** That means `SET SESSION` on each pool connection, or asking the host to
  change the global level. Either way, every other transaction would risk `ER_CHECKREAD` with no retry. Shared hosting likely
  doesn't allow changing the global level anyway.
- **Stay at READ COMMITTED and change the pattern** (unique keys, a lock row per list). 0021 already rejected both for names,
  and it would mean rewriting 19 transactions.
- **SERIALIZABLE.** More locks and more deadlocks, for nothing these transactions need.
