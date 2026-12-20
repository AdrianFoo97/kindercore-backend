# 0023. Event reminders: a job every few minutes sends each one at 07:00 Malaysia time, claimed by a conditional update on the event, together with its bells

- **Status:** Accepted 2026-12-01 (FB-20, `requirements/school-events.md` BR-EV-28, AC-EV-20; non-functional §10). **Built**
  2026-12-01 (`dbfbb65`), in production (see "As built"). Taken by the main session on the user's standing instruction, with the architect's recommendations (07:00;
  a bell on a reminder's own day counts as that reminder). Builds on 0022 (events) and 0009 (jobs started by `server.ts`).
- **Recorded:** 2026-12-01

## Context
Everyone in a Confirmed event's audience gets a bell at 07:00 Malaysia time, 7 days before the first day and on the day
before. A reminder whose day has passed isn't sent. Moving the dates moves the reminders, and a reminder already sent isn't
sent again for the same dates. Each must be sent **once**, even if the server restarts on the day; if the server was down at
07:00, it's sent when it's back the same day. A confirmed, back-on or changed bell on a reminder's own day stands in for that
day's reminder. A real bell later in the day is still sent after a 07:00 reminder. Bells are stored rows, so reminders can't
be worked out on read: something has to write them.

## Decision
- **A job, `runEventReminders(now)`** (`services/schoolEventReminders.service.ts`). `server.ts` runs it at start-up and then
  **every 5 minutes** (`setInterval(...).unref()`, as the timetable publisher and appraisal scheduler). So a reminder arrives
  within minutes of 07:00, or soon after the server comes back up the same day. Each run reads Confirmed events whose
  `firstDay` is today + 7 or today + 1 (Malaysian day, `malaysiaDate(now)`). It does nothing before 07:00 Malaysia time. The
  pure rule is `reminderDue(event, now)` in `schoolEvents.logic.ts`.
- **The claim lives on the event row:** `remindedWeekFor` and `remindedDayFor` (DATE NULL) hold the `firstDay` each reminder
  was last sent for.
  - A run claims with `UPDATE SchoolEvent SET remindedWeekFor = firstDay WHERE id = ? AND status = 'CONFIRMED' AND firstDay = ?
    AND (remindedWeekFor IS NULL OR remindedWeekFor <> firstDay)` (likewise for the day-before reminder).
  - Only a run whose update changed a row sends. Two runs at once, two server processes, or a run after a restart can't send
    twice.
  - The same statement re-checks the status and the date, so a postpone, cancel or move just before sends nothing.
  - A new first day doesn't match the stored one, so moved dates are reminded again. Same dates are never reminded twice.
  - The claim doesn't raise `version` (it's not a form field), like Remind on notices (0018).
- **Claim, history line and bells commit together.** One transaction holds the claim, a `REMINDED` history line (by the system;
  which reminder, how many staff) and the bell rows. `notifyEachPerson` takes an optional transaction. Given one, it rethrows
  instead of logging, so a failure rolls the claim back and the next run tries again the same day. Lock order: event row first
  (0022). Mutes and the live audience apply as for every event bell.
- **A telling bell on a reminder's day claims that reminder.** Confirm, back on, and a changed date / time / place on a
  reminder's own day (for the event's new first day) set the matching claim in the same transaction as the change (0022). That
  bell counts as the reminder, and no reminder follows. If the 07:00 reminder was already sent, the claim is already there and
  the later bell is still sent.
- **What's never sent:**
  - a reminder whose day has passed (only today's day qualifies, so there's no catch-up across days);
  - any reminder for a Planning, Postponed or Cancelled event;
  - anything before 07:00.
- **Clock:** every time and day comes from the `now` passed in. Tests call `runEventReminders(now)` with chosen times, and no
  SQL `NOW()` is used.

## Consequences
- **Once, not "at least once".** If the server is down for the whole reminder day, that reminder is missed. The requirement
  accepts that ("sent when it's back the same day").
- A run every 5 minutes costs one small indexed query when nothing is due.
- `notifyEachPerson` gains a transactional mode. Elsewhere it keeps its fire-and-forget behaviour (send after commit, log
  failures).
- A reminder can arrive late in the day after a long outage. It's still that day's reminder.

## As built (2026-12-01)
- `server.ts` `startEventReminders()` runs `runEventReminders` at start and every `EVENT_REMINDERS_EVERY_MS` (5 minutes),
  in `services/schoolEventReminders.service.ts`.
- **Candidates** are read with SQL bounded by day: `firstDay` is today + 7 or today + 1, and `lastDay` is today or later.
- **Each candidate in its own transaction:** the event row is locked `FOR UPDATE`, and `reminderDue` decides on the locked
  row. The conditional claim then re-checks the status, the first day and the claim column. The audience and the date words
  come from that locked row.
- **Bells:** `notifyEachPerson(…, { tx })` writes the bell rows in the claim's transaction, and rethrows there.

## Alternatives rejected
- **An hourly job**, like the other two. A reminder could then arrive at 07:59; the requirement says 07:00.
- **A reminder table** (event, kind, first day, sent at). That's one more table for what two date columns and a conditional
  update already guarantee. The history line keeps the record of each reminder sent.
- **Claim, then send outside the transaction.** A crash between the two would lose the reminder with nothing to retry it.
- **Work reminders out when the bell is opened.** Bells are stored rows that must exist at 07:00 for people who haven't opened
  the app.
- **Send a reminder even after a bell the same day.** That would mean two bells about one event within hours. The user
  agreed the confirmation or change bell is enough.
