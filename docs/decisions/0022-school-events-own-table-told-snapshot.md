# 0022. School events: their own table and statuses; staff see only what they were told; Events is the third built-in category; the seen table gains an event kind

- **Status:** Accepted, superseded in part by 0075 (2026-12-31: the Events category and Home's Coming up). Accepted 2026-12-01 (FB-20, `requirements/school-events.md` BR-EV-1 to 32, AC-EV-1 to 26;
  `staff-noticeboard.md` BR-NB-62). **Built** 2026-12-01 (`7671b80`, `f5edfbe`, `dbfbb65`), in production (see "As built"). Taken by the main session on the user's standing instruction
  ("do anything, no need to ask"), with every recommendation in the architect's plan. **Extends 0018** (seen table, unread
  again, version / 409) and **0020** (a third built-in marker). Access follows 0002. Reminders are decision 0023.
  **Superseded in part by 0025** (no `POSTPONED`, Postpone or "back on") and, once built, **0026** (who manages events).
  **Superseding in part proposed: 0075** (2026-12-30, not built): Events becomes a fixed kind in code (no `EVENTS` row
  or start-up step); Home's Coming up goes and the board pins the next 2 events; a switch turns that pin off.
- **Recorded:** 2026-12-01

## Context
A school event (concert, sports day, graduation, training day) is a dated thing, not a message. It has a tentative date only
managers see (Planning), then it's announced (Confirmed), and it may change date, be postponed or be cancelled. Staff must be
told about date, time and place changes, and see what it was before. A wording fix must not wake everyone. Events show on
the Notices board in a built-in **Events** category and on Home ("Coming up"). Two managers can edit the same event. The
noticeboard already has the live audience, the seen table and the 409 pattern (0018), and built-in categories found by a
marker (0020).

## Decision
- **Events are their own table, `SchoolEvent`, not a kind of notice.** Status `PLANNING` | `CONFIRMED` | `POSTPONED` |
  `CANCELLED`. Fields:
  - title (120), body (TEXT; 5,000 checked in code), place (120);
  - `firstDay` / `lastDay` (DATE, Malaysia); `startMinute` / `endMinute` (minutes after midnight, optional, the same every
    day);
  - the audience in the same three columns as `StaffNotice` (`audienceEveryone`, `audienceBranchIds`,
    `audienceDepartmentIds`);
  - an optional **person in charge**, `inChargeTeacherId`. No database foreign key; checked in code. When it's set or
    changed it must be a current staff member. Their name is read from the staff record, so it still shows after they leave,
    and the edit form flags "has left". Saving with them unchanged is allowed (BR-EV-5, AC-EV-24);
  - `reason` (500: the current postpone or cancel reason);
  - `confirmedAt`, `cancelledAt`, `boardUntil`, `lastToldAt`, `announced`, `changedFrom` (below);
  - the reminder claims (0023);
  - `version`, and created / updated by and when.
  - Index `(status, lastDay)`.
- **Who manages:** the access function **`OPERATION_EVENTS_MANAGE`** ("Manage school events"), in the **Operation** module.
  The built-in Operations Manager role gets it, the Principal gets it as every function, and admins always pass. Every write
  and every manager read checks `requireView('OPERATION_EVENTS_MANAGE')` on the route. Unlike 0019, no built-in role gains a
  module.
- **Statuses:**
  - Planning → Confirmed (Confirm).
  - Confirmed, not ended → Postponed (Postpone, optional reason).
  - Postponed → Confirmed (Confirm, "back on").
  - Confirmed (not ended) or Postponed → Cancelled (Cancel, reason required). A Postponed event never "ends", so it can
    always be cancelled.
  - Only a Planning event can be deleted. It's a hard delete, with its history, so it leaves nothing.
  - Cancelled and past are final.
  - **Past is worked out on read, never stored.** A Confirmed event is past from the Malaysian day after `lastDay`. A
    Cancelled one leaves the board's current list after `boardUntil`: its `lastDay` if it was Confirmed, the cancel day if it
    was Postponed (BR-EV-19).
  - Confirm and any change of dates refuse a first day before today. An event on now keeps its first day, and its last day
    can't move before today.
- **Staff see only what they were told:**
  - `announced` (JSON: first and last day, times, place) is set at Confirm and at every change that tells staff.
    `changedFrom` holds the previous `announced` at the latest such change; it is the "Was …" note.
  - Staff never see a Planning event.
  - They never see dates changed while an event is Postponed. They keep seeing the postponed dates as "was" until it's
    confirmed again (AC-EV-25).
  - On a Confirmed event, `announced` always equals the date columns, because every date, time or place change on it is
    announced.
  - Title, text and person in charge show at once in every status after Planning, without telling anyone (BR-EV-14).
  - Back on with the same dates shows no Changed note.
  - Staff are never sent the audience, the history or who edited it.
- **What tells staff.** Confirm, a date / time / place change on a Confirmed event, Postpone, back on and Cancel each do
  these steps in one transaction:
  1. update the event (a new `lastToldAt`, and `announced` / `changedFrom` as above);
  2. **delete that event's seen rows**, so it's unread again for everyone (as 0018's "ask everyone again");
  3. write the history line;
  4. record the acting manager as Seen, if they're on the staff and in the audience (as 0018's poster; AC-EV-26).

  Bells go after the commit, to the audience, never to the actor. Staff newly in the audience because the event's audience
  changed get the confirmation wording, and lose any old seen row. Staff who come in by joining or moving get no bell (live
  audience, 0018). A Planning event tells nobody, ever.
- **Seen.** `StaffNoticeSeen.itemKind` gains `EVENT` (0018's one seen table; `confirmedAt` is never set for it). An event is
  seen when it's opened. The seen call sends the version the page showed and locks the event `FOR SHARE` first. A different
  version records nothing and the page reloads, so nobody is marked as having seen a date change they never saw.
- **Two managers:**
  - Edit and Confirm send the version they started from: `UPDATE … WHERE id = ? AND version = ?`. A miss answers **409**
    `{ message, event, updatedByName, updatedAt }`, or **404** if the event was deleted (0018's pattern). Confirm needs the
    version because its dialog showed the dates, audience and staff count being announced.
  - Postpone, Cancel and Delete are single intents, checked by from-status inside the write; they raise the version.
  - **Lock order: event row, then its seen rows**, everywhere (writes, seen, reminders). Events never lock category rows.
- **History.** `SchoolEventHistory` (`eventId`, `kind`, `at`, `detail` JSON, and who: their id and their name at the time, or
  null for the system). It is append-only and records:
  - added;
  - edited: before and after for dates, times, place, audience and person in charge, and which wording fields changed;
  - confirmed, changed, back on;
  - postponed and cancelled, each with its reason;
  - reminded.

  Only managers see it, and no route writes or edits it.
- **On the board, events are a third item type** (`EVENT`) beside notices and school news. The same staff endpoints (board,
  unread summary, past) read them. They're never pinned and never wait for confirmation, so they're always in Latest, ordered
  by `lastToldAt`. Each carries the Events category's look, read live. Past and cancelled events join Past notices, sorted by
  the day they ended.
- **Events is the third built-in category (extends 0020):**
  - `StaffNoticeCategory.builtIn` becomes `ENUM('DEFAULT','SCHOOL_NEWS','EVENTS')`, still unique.
  - `EVENTS` can't be deleted, and events show as it. It **can** be picked for ordinary notices, renamed, recoloured, and
    given another icon and starting values. Its icon isn't reserved.
  - The starting list seeds Events already marked.
  - **At start-up**, when no row is marked `EVENTS`: an unmarked row whose `nameKey` is "events" gets the marker and keeps
    everything. Otherwise a category is made at the end of the list with `faStar`, named with the first name no category has
    of "Events", "School events", "School events 2", … (names are unique, BR-NB-45; as built in P1, BR-NB-62). Its colour is
    pink `#ec4899` if no category has it, or else the first free colour from a short fixed list of far-apart colours
    (`eventsCategoryColour`, `staffNoticeCategories.logic.ts`) kept for this step only. That list is not the palette, and
    sharing a colour is allowed (BR-COLOUR-10).
  - Once marked, the app never lets it go, so the step never runs again. A category named Events added later is ordinary.
  - The start-up repair that moves notices out of unusable categories treats only `SCHOOL_NEWS` as unusable.
- **Home "Coming up"** is one light staff endpoint. It returns the caller's nearest 3 Confirmed events that haven't ended
  (sorted by first day, then start time with untimed events first, then title), plus the Events category id for "See all".
- **Routes (screens):** the staff event page is `/teachers/:id/notices/events/:eventId`; bells link there, and Home adds
  `?from=home`. Managers use `/operations/school-events` (plus `/new`, `/:eventId`, `/:eventId/edit`).
- **Rules in one place:** `services/schoolEvents.logic.ts` (pure) holds:
  - the input and date rules;
  - the phase and the allowed actions;
  - what announces, and what staff see;
  - clashes, and the Coming up order;
  - the reminder days, and the date words in bells.

  The audience is the notices' `inAudience` over `currentStaff` (`staffAudience.service.ts`), never a copy. Every day boundary
  uses `malaysiaDate`; no SQL `NOW()`.
- **Bells:** one kind, `SCHOOL_EVENT` ("School events", School group, every staff member, can be switched off).

## Consequences
- Notices and events share the board, the unread number and the seen table, but each keeps its own rules and history. A
  board item's type is now a three-way switch on both sides. A screen that treats "not a notice" as school news is wrong.
- Clearing seen rows on each telling change means "who opened the earlier version" isn't kept. Nobody gets a read list for
  events, so nothing shows it.
- The clash check and the managers' list load the whole current staff list and compare events in pairs. That's fine for
  tens of events and a few hundred staff.
- A third marker means three rows with rules. Another built-in, or making a built-in deletable, is a new decision.
- The function appears in Settings → Access roles as soon as the server part lands. Nothing goes to test until the screens
  and the reminders are ready too.

## As built (2026-12-01)
- **One read, two views:** `GET /api/school-events/:id` gives managers the manager view and staff the staff view.
  `?view=staff` gives a manager the staff view (their own staff app, with their seen state).
- **The person-in-charge picker** is `GET /api/school-events/staff`: current staff only, managers only.
- **The form's live check** is `GET /api/school-events/check`. Without dates it returns only the audience's staff count; with
  dates it returns the clashes too.
- **Board items** come from `boardEventsFor` / `pastEventsFor` (`schoolEvents.service.ts`), whose SQL is bounded by status
  and day. The noticeboard's board, summary and past reads merge them in.

## Alternatives rejected
- **An event as a kind of notice.** Notices have attachments, pins, confirmation, Show until and their own edit rules.
  Events have statuses, dates, postponement and reminders. One table would carry two sets of rules, with columns that are
  empty for one or the other.
- **Staff see the current date columns.** Dates moved while Postponed would reach staff before anyone decided to announce
  them. A snapshot of what was told can't leak them.
- **Unread again by comparing `seenAt` with `lastToldAt`.** Seen rows would need their time moved on each open, unlike every
  other kind in the shared table ("the first time is kept"). Deleting the rows is the existing ask-again pattern.
- **A stored "past" status set by a job.** That's one more job to drift or miss; notices already work it out on read.
- **Reusing "Post staff notices"** (HR, 0019). Events belong to whoever runs the school day, and that would force the HR
  module on them.
- **Finding Events by name.** Names can be changed (0020).
- **A server copy of the browser's `freeColor`.** A second copy of an algorithm for one start-up step that normally never
  runs after the first release.
