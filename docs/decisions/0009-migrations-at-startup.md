# 0009. Database migrations run at start-up, idempotently

- **Status:** Accepted (with known costs)
- **Recorded:** 2026-11-29

## Context
The app is deployed by a small team to a few environments (dev, test, production). A separate migration tool
and process adds steps that are easy to forget on deploy.

## Decision
- Schema changes live in `src/server.ts` and run every time the backend starts: `CREATE TABLE IF NOT EXISTS`,
  `ALTER TABLE … ADD COLUMN` (a "duplicate column" error means already applied and is ignored), then data
  fixes that are written to be safe to run again.
- The Drizzle schema (`src/db/schema.ts`) is the code's view of the tables and must match.
- After a migration: re-dump `src/tests/integration/schema.sql`, add a `dbTableNotes.ts` line for a new table,
  run `npm run arch:gen`.

## Consequences
- Deploying = restarting; every environment converges by itself.
- `server.ts` is very long, and there's no record of which migration ran when, and no down-migrations.
- Every data fix must be idempotent; a slow one delays start-up.
- **Revisit** if the team or data grows: a versioned migration tool (e.g. drizzle-kit migrations) would give
  history and ordering.

## Alternatives rejected (for now)
- **drizzle-kit / a migration tool** — more process than the team needs today.
- **Manual SQL on each server** — easy to forget, environments drift.
