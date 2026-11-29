# 0004. One copy of each business rule, in pure `*.logic.ts`; the server is the authority

- **Status:** Accepted
- **Recorded:** 2026-11-29

## Context
Money, points, permissions, appraisal scores and planner rules are each shown on several screens. When each
screen computed its own version, they drifted — the same person showed different numbers in different places.

## Decision
- Each shared rule lives in **exactly one place** — a pure module with no database or Express (`*.logic.ts`
  or a pure service), unit-tested. Services feed it data; controllers return its result.
- **The server is the authority.** It works the figures out and sends the result ("send only what the screen
  shows") — the browser never receives raw finance / pay data to compute from.
- A browser copy of a rule is allowed only where the UI needs instant feedback (the planner's drag-and-drop
  checks — ADR 0010); the server still re-checks and refuses.
- The current one-copy list is in `docs/ARCHITECTURE.md` §4 — reuse it, never re-implement.

## Consequences
- Every screen agrees; fixing a rule fixes it everywhere.
- Pure modules are fast to test exhaustively.
- Takes discipline: before writing logic, search for the existing copy.

## Alternatives rejected
- **Compute in components** — untestable, and duplicates drift (see the `compensationData` debt in `CLAUDE.md`).
- **Ship raw data, compute in the browser** — leaks data the user shouldn't see.
