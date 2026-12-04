# 0025. School event statuses simplified: Planning → Confirmed → Completed (worked out), or Cancelled; no Tentative, Share or Postponed; old rows moved once at start-up

- **Status:** Accepted 2026-12-03 by the user (`requirements/school-events.md` §15.1). **Built** in the working tree on `dev`
  (not yet committed). **Supersedes in part 0022** (the `POSTPONED` status, Postpone and "back on") **and 0024** (`TENTATIVE`,
  Share / Share plan, an overdue Tentative event). Everything else in 0022 and 0024 stands (told snapshot, version / 409,
  month as first / last day + `monthOnly`, stages, stage move, notes, Copy plan).
- **Recorded:** 2026-12-03

## Context
0022 gave events five states and 0024 added a sixth (Tentative, shown to staff as "Date to be confirmed" through Share). The
user then said: three statuses only; "Planning is managers only"; "there should be no postpone status, just confirmed but date
changed". Postponed shipped in v1.225.0 to v1.228.0 and **is on the test site** (`origin/test` is v1.228.0); Tentative / Share
came in v1.229.0 (dev only). Production (v1.224.0) has no `SchoolEvent` table. So the test site's database **does** hold
Postponed rows, and dev may hold both, in statuses the code no longer knows.

## Decision
- **`SchoolEvent.status` is `ENUM('PLANNING','CONFIRMED','CANCELLED')`.** Completed is not stored: it is phase `PAST`, worked
  out on read (`phaseOf` in `schoolEvents.logic.ts`), as past always was. `EventPhase` = `PLANNING | UPCOMING | ON | CANCELLED
  | PAST`; `EventAction` = `edit | confirm | cancel | delete`.
- **Planning is never told and never seen by staff** (board, Home, reminders, `GET /:id`, seen). Overdue ("Not confirmed in
  time") is Planning only, managers only, worked out on read (`notConfirmedInTime`).
- **A date that can't go ahead is an edit.** A Confirmed event's change of dates, times or place stays Confirmed and tells
  staff with the `CHANGED` bell, "Was …" and unread again (0022's rule, unchanged). There is no Postpone route, no `POSTPONED`
  / `BACK_ON` / `SHARED` bell wording, no plan bell, and no `sortKey` tie-break in `boardOrder`.
- **Old rows are moved once, at start-up** (`server.ts`, decision 0009), only while the column still lists `TENTATIVE` or
  `POSTPONED`, in one transaction with the rows locked:
  - Tentative → Planning: `announced`, `changedFrom`, `lastToldAt` cleared and its seen rows deleted (staff no longer see it).
  - Postponed → Cancelled, worked out by the pure, unit-tested `postponedAsCancelled` (`src/db/migrationSql.logic.ts`):
    reason kept (none → "Postponed — new date to come."), dates put back to what staff were told, `cancelledAt` now,
    `boardUntil` = the later of today and its told last day (staff keep seeing it, as cancelled, until then).
  - Each gets `version + 1` and a history line `STATUS_SIMPLIFIED` with no actor: `{ from, to }`, and for a Postponed one also
    the `reason` and the `stage` it was on (as any Cancel records).
  - Then, only when no row is left on the two values, the enum is narrowed. A failed move rolls back and stops start-up.
- **Confirm may carry the event's fields** (added 2026-12-03, BR-EV-58; built, in review). `POST /:id/confirm` takes either
  `{ version }` or the whole strict edit body plus `version` (a partial set or a stray field is 400). One path:
  `confirmEvent(id, version, by, input?, now)`, where a missing `input` means the stored fields. Edit's input checks, then
  Confirm's rule on the edited event; one `UPDATE` guarded by version and `status = 'PLANNING'` (one version bump), one
  `CONFIRMED` history line carrying `told` and the field changes (two lines would share one `at` and sort at random), and
  after the commit one `CONFIRMED` bell per person in the new audience — no `CHANGED` bell. 204; 409 / 400 as Edit.
- **No bells for the move.** Staff who had a Postponed event see it as Cancelled with its reason; nobody is woken by a
  migration.

## Consequences
- Fewer states on every path (board, reminders, clashes, stage repair, history), and the told-snapshot rules of 0022 cover a
  moved date without a status of their own.
- Rolling back to v1.229.0 after the enum is narrowed works (the old code knows all three values); events moved stay where
  they were moved.
- A Postponed event becomes Cancelled: if the school still means to hold it, a manager adds it again (or copies it next year).
  This **will change real rows on the test site** on the first start of this release there; production has none. Check the
  test site's moved events after that deploy.
- Staff no longer see the year's shape before dates are confirmed (the user's choice, §15.1).
- The migration needs a start-up test from a v1.229.0-shaped database (Tentative and Postponed rows, seen rows, a narrowed
  enum after) — the release must not fail to start.

## Alternatives rejected
- **Keep the enum values and stop writing them.** Old rows would stay in states no screen or rule handles; every reader would
  need a fallback forever.
- **Postponed → Confirmed with its told dates.** It would put an event staff were told was off back on, silently.
- **Postponed → Planning.** Staff were told of it; moving it to managers-only would make it vanish from their board with no
  word.
- **A bell for each moved event.** A data tidy-up is not news; the Cancelled row with its reason says it.
