# 0024. Yearly event planning: Tentative is a told status with silent moves; a month is stored as its first and last day plus `monthOnly`; stages are a school-wide list with no "Completed" row, moved by one endpoint that doesn't raise the version; managers' notes have their own write

- **Status:** Proposed 2026-12-03 (`requirements/school-events.md` §15: BR-EV-33 to 46, AC-EV-28 to 40, and the 2026-12-03
  changes to BR-EV-4 to 32). **Extends 0022** (a fifth status, more history kinds, a wider staff view) and follows **0017 /
  0021** for the stage list. Access follows 0002. Reminders (0023) are unchanged: only Confirmed events are reminded.
  Built in v1.229.0. **Superseded in part by 0025** (no `TENTATIVE`, Share / Share plan or overdue Tentative; the rest —
  month storage, stages, stage move, notes, Copy plan — stands) and, once built, **0026** (who may move a stage, keep the
  stage list and the switch).
- **Recorded:** 2026-12-03

## Context
The school plans its year by month before dates exist, wants staff to see that plan early as "Date to be confirmed", tracks
each event's preparation stage, and starts next year from this one. Today an event is private (Planning) or firm (Confirmed),
`firstDay` / `lastDay` are `NOT NULL`, and every board, clash, reminder and past query reads those two columns in SQL
(index `(status, lastDay)`). The person in charge must be able to move a stage from the staff app: the first staff write on
events. Managers' notes must never reach a staff payload.

## Decision
- **Status `TENTATIVE`**, appended to the `SchoolEvent.status` enum (appending is metadata-only, decision 0009's enum loop).
  - Planning → Tentative only by **Share**; Planning or Tentative or Postponed → Confirmed; Tentative → Cancelled at any time.
    There is no route that sets a status directly, so "back to Planning" can't be asked for; the edit schema is `.strict()`
    so a stray `status` is refused, not ignored. A Tentative event can't be postponed or deleted (`actionProblem`).
  - Tentative is a **told** status (0022): Share sets `announced` and `lastToldAt`; a change of when or place sets `announced`,
    `changedFrom`, `lastToldAt`, clears the event's seen rows and marks the acting manager seen, **with no bell** and no
    reminder claim. Audience newcomers lose their seen row, with no bell. Wording-only changes tell nobody.
  - Confirm from Tentative announces with **no** `changedFrom` (nothing firm was told before).
  - **Overdue is worked out on read, never stored** (as past): `notConfirmedInTime(e, today)` = Planning or Tentative and
    `today > lastDay`. An overdue Tentative event has phase `OVERDUE`: off staff's board (not in Past notices), not readable or
    markable as seen by staff (404, like a Planning one), clashes with nothing. Managers see it flagged.
- **A month is stored as its first and last day, plus `monthOnly`** (`TINYINT(1) NOT NULL DEFAULT 0`). A month-only event has
  `firstDay` = the 1st, `lastDay` = the month's last day, no times. `firstDay` / `lastDay` stay `NOT NULL`, so every SQL bound
  (board, overdue, past, reminders, the index, sorting "at the start of its month", the year view's grouping) keeps working
  unchanged. Only Planning and Tentative may be month-only; Confirm needs `monthOnly = 0`, a place and a first day not before
  today (all confirms now need a place). `announced` / `changedFrom` carry `monthOnly`, so "Was November" can be shown.
  - **On the wire** a month-only event is sent as `month: 'YYYY-MM'` with `firstDay` / `lastDay` / times **null**, built by one
    helper in `schoolEvents.logic.ts`, so no screen can show a month as a 1st-to-30th event. Requests send `month` or dates,
    never both.
  - Rules that must skip month-only events read the flag through the logic file: `clashesOf` (a month clashes with nothing),
    the bell date label (a month name), `eventInputProblem` (a month not before the current Malaysian month).
- **Share** is one endpoint for one or many events: all-or-nothing in one transaction, each item carrying its version (a stale
  one refuses the whole share with 409). Event rows are locked **in id order** so two overlapping shares can't deadlock. Bells
  go after the commit as **one bell per person per share** (`notifyEachPerson` builds each person's message from the events
  of that share in their audience: one event → that event's wording and link; several → "School plan: N events…" linking to
  the board filtered to Events). Events told at the same moment sort among themselves by first day (a tie-break in
  `boardOrder`, used only by items that carry it).
- **Stages are a school-wide list, `SchoolEventStage`** (UUID id, `name` 60, `sortOrder`, timestamps; `utf8mb4_unicode_ci`),
  kept like task categories (0017): every list write locks the whole list `FOR UPDATE` inside `retryOnDeadlock` (0021);
  names unique by `nameKey`; at least one stays; reorder through `listOrder.logic.ts`; delete with `moveTo` moves the live
  events and deletes in one transaction, a history line per moved event. Seeded once at start-up when empty (the four starting
  stages); the app never lets it become empty again.
  - `SchoolEvent.stageId` (nullable, no foreign key, checked in code). Live events (Planning, Tentative, Confirmed, Postponed)
    always have one: a new event gets the first stage, and a start-up repair gives any live event with no or an unknown stage
    the first one. A deleted stage's past and cancelled events get `NULL` (they show Completed or nothing anyway).
  - **"Completed" is not a row and has no marker.** It is derived on read (phase `PAST` → Completed; Cancelled → no stage)
    by one helper, and `completed` is a reserved name in the stage name rule. Nothing to exclude from the picker, the order,
    "at least one" or delete.
  - **Lock order:** stage rows → event row → its seen rows. A stage move or a new event locks its stage row `FOR SHARE` before
    the event row, the same direction as a stage delete.
- **Moving a stage: one endpoint, `POST /api/school-events/:id/stage`, `authMiddleware` only**, approved in
  `securityPolicy.ts` with its reason, and gated in the handler by a pure `mayMoveStage`: a manager (function
  `OPERATION_EVENTS_MANAGE`, admins), or the event's person in charge while the switch is on and they may read the event
  (Tentative not overdue, Confirmed not past, or Postponed; in its audience). Can't read it → 404; may read but not move →
  403. A move **doesn't raise `version`** (it's not a form field, like the reminder claims in 0023), so it never makes a
  manager's open edit 409 or a staff member's seen call stale; it sends no bell, clears no seen rows, leaves `lastToldAt`.
  History `STAGE` keeps the from / to names of the time; the Cancelled line records the stage at cancel.
- **The switch** "The person in charge may move the stage" is the `SystemSetting` `school_events_in_charge_moves_stage`
  (boolean; absent = on), editable through the existing settings route by whoever has `OPERATION_EVENTS_MANAGE`
  (`constants/settingKeyAccess.ts`), validated as a boolean in the settings controller.
- **Managers' notes:** `SchoolEvent.notes` (TEXT; 5,000 in code), `notesUpdatedAt`, `notesUpdatedByName`. Written on create
  and by their own manager-only endpoint (any status, past and cancelled included), never by the event edit, guarded by the
  `notesUpdatedAt` the page read (a mismatch is 409). Not part of `version`. History `NOTES_CHANGED` without the text. **Every
  staff payload is an explicit projection** (staff view, board item, Coming up, bells): no staff path spreads a stored event row.
- **Copy plan** makes Planning events in the next year (month only, first stage, nobody told) with `copiedFromId` on the copy;
  "already copied" is a copy in that year pointing at the original. Copies skip the "month not in the past" rule (copying late
  is allowed; the copy then shows Not confirmed in time).

## Consequences
- Every query bounded by `firstDay` / `lastDay` stays as it is; the cost is that code reading the two columns must not forget
  `monthOnly` where it matters (clashes, labels). The null days on the wire make the frontend's compiler find every date it
  renders.
- Rolling back to v1.228 leaves Tentative events invisible to the old screens (their filters don't know the status) and shows
  month-only Planning events as whole-month events. Acceptable for an unreleased feature; nothing is lost.
- A stage move between a manager and the person in charge is last-writer-wins (both are recorded in the history).
- A shared plan raises staff's unread count by up to the number of events, with one bell. Accepted by the requirement.
- Confirm now refuses an event with no place: a built behaviour change (BR-EV-11); its tests change with the requirement.

## Alternatives rejected
- **A `month` column and nullable `firstDay` / `lastDay`.** Every SQL comparison would silently drop month-only rows (`NULL >=
  today` is not true), the index and the old release would both break on nulls, and every reader would need two shapes.
- **A built-in "Completed" stage row found by a marker (as 0020).** A row that must be hidden from the picker, the order, the
  "at least one" count and delete, for a value that is only ever worked out from the status.
- **Two stage-move routes** (manager `requireView` and a staff one). Two routes over one rule; the rule needs the handler
  anyway for the person in charge.
- **Stage move raising `version`.** Every move by the person in charge would 409 a manager's open edit and reload staff pages.
- **Notes inside the event edit (PATCH).** Edit is refused for past and cancelled events, where notes matter most, and a
  notes save would 409 date edits.
- **A partial Share** (send what can be sent). One bell must count exactly what was shared; the confirmation already showed
  which events are left out, so a changed picture is better refused and re-shown.
