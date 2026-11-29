# 0005. Tests use a real MySQL test database and live HTTP, not mocks

- **Status:** Accepted
- **Recorded:** 2026-11-29

## Context
Mocked databases pass while the real SQL, constraints and joins fail. Access rules are the riskiest part of
the app, and they're only proven by actually calling the endpoints as different people.

## Decision
- Integration tests run against a real MySQL database, `kindercore_test`, rebuilt from
  `src/tests/integration/schema.sql` each run; `resetTables()` refuses any database not ending in `_test`.
- Fixtures are typed and committed (`src/tests/fixtures/`) — **never built from the root `test data/` folder**
  (real personal data).
- Security is proven over HTTP on the real app (`createApp()`): `security.httpSweep` calls every route as
  nobody (401) and as a no-module teacher aimed at a colleague (403); `security.httpMatrix` signs in as each
  persona and checks who gets each sensitive record; `security.defaultTeacher` proves everyday work succeeds and
  approvals are refused.
- Pure logic is unit-tested separately. Every test is explained in the Test Catalog.

## Consequences
- Tests catch real SQL and access bugs; adding an endpoint without a rule fails the build.
- Tests need the Docker database, and only **one run at a time** (they share `kindercore_test`).
- After a migration, `schema.sql` must be re-dumped or tests run against a stale schema.

## Alternatives rejected
- **Mocked `db`** — fast but proves little.
- **An in-memory / SQLite substitute** — different SQL dialect and constraints from production MySQL.
