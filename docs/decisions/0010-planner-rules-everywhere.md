# 0010. Planner rules are enforced on every write path; staff read the published snapshot

- **Status:** Accepted — extended by 0011, which also amends the load / replace part (they refuse only double-booking and
  deleted tasks; other breaks are flagged and stop publishing)
- **Recorded:** 2026-11-29

## Context
The Operations Planner kept allowing impossible timetables — double-booked teachers, lessons in closed time,
a teacher with a class they can't teach — because some paths (undo, swap, load, Auto-plan) skipped checks.
Staff also need a timetable that doesn't change under them while a supervisor is still editing.

## Decision
- **One rule set, enforced on every way a block enters the week**: drag / drop, drop onto a block, swap, edit
  duration, undo / redo (`POST /blocks/apply`), load / replace, and Auto-plan. Server: `services/planner/rules.logic.ts`
  (`blockProblems`); Auto-plan only places blocks with no problems. Refusals carry a plain-words reason.
- A **browser mirror** (`pages/planner/plannerRules.ts`, `taskRules.ts`, `dropCheck.ts`) gives instant feedback
  (grey closed time, "can't drop" cursor) — the cursor and the drop use the same check. The server still re-checks.
  **A new rule goes in both, with a test.**
- Timetables: draft → scheduled → published → past; one published per branch. Auto-save never changes a
  published timetable (it makes a "(draft)" copy).
- **Staff read the published snapshot** (`SavedTimetable.blocks` of the published one), never the live
  working week — and only their own blocks are sent (class timetables to everyone; placeholder teachers unnamed).

## Consequences
- Impossible plans can't be saved by any route; Auto-plan results are always valid.
- Two copies of the rules (server + browser) must be kept in step — tests on both sides guard it.
- Staff see changes only when a timetable is published (they're notified then).

## Alternatives rejected
- **Warnings instead of refusals** — users ignored them; the plans stayed impossible.
- **Server-only checks** — correct but a poor editing experience (refused after the drop, no cursor feedback).
- **Staff read the live week** — would show half-finished edits.
