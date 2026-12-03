# School events — Requirements

> **Non-negotiables**
> - Events are for **staff only**. Parents and children see nothing here. Nothing a parent must sign or consent to is handled
>   here (that's backlog FB-22).
> - Who may manage events is the access function **"Manage school events"**, never a job title (ADR 0002).
> - Staff are told only about **Confirmed** events. A Planning event (a tentative date) is never shown to staff.
> - A Confirmed event is never deleted: it's cancelled, with a reason, so staff are told and the record stays.
> - An event changes **no** working hours, timetable, pay or leave.
> - No child's name, photo or personal data in an event (titles and text included).

- **Status:** **Built (on dev, not yet on test) 2026-12-01** (v1.225.0 to v1.227.0; as built: §14). Agreed 2026-12-01: decided by the main session on the user's standing instruction ("do anything,
  no need to ask"), taking the BA's recommendations for questions 1 to 8 (§12). **The user may revise any of them.**
  **Event rows on the board look like Home's Coming up card (BR-EV-22, AC-EV-17, 27): agreed by the user 2026-12-02;
  Built (v1.228.0)** (as built: §14.1).
- **Owner (business):** Whoever may manage school events (through their access roles; by default the Principal and Operations
  Manager roles)
- **Last updated:** 2026-12-03
- **Related:** `staff-noticeboard.md` (events show on the Notices board in the built-in **Events** category: §14, BR-NB-62;
  audience as BR-NB-5; seen and unread as BR-NB-12); ADR 0002 (access by roles), ADR 0020 (built-in categories known by a
  marker); `operations-planner.md` (the Home Next up card, which this sits beside); backlog FB-20 (this feature) and FB-21 to
  FB-24 (left for later).

## 1. Business context and goal
A kindergarten's year is built around a handful of events: the year-end concert, graduation, sports day, festive
celebrations (Chinese New Year, Hari Raya, Deepavali, Christmas), open day, parent-teacher meetings, field trips, staff
training days. Each one needs staff to know **what, when and where**, weeks ahead: rehearsals, costumes, decorations, who
stays late on the day.

Today this goes through WhatsApp groups. A date mentioned once sinks under the chat. A change of date reaches some staff and
not others. A new joiner doesn't know what's coming. There's no single list the Principal can look at to see what's
planned, and two branches can book the same Saturday without noticing.

The noticeboard (`staff-noticeboard.md`) already has an **Events** notice category, but a notice is a message, not a date: it
can't count down, remind staff, or say "postponed".

**Goal:** a school event is a dated thing in KinderCore. Managers plan it on a tentative date, confirm it, and change,
postpone or cancel it. Staff in its audience see it on the Notices board and on Home ("Coming up"), are told when it's
confirmed or changes, and are reminded a week and a day before.

**How we'll know it works:**
- Every staff member can see the next three events meant for them on Home, without asking.
- When an event's date changes, everyone in its audience has a bell and a "Changed" mark the same day; nobody relies on a chat.
- No two events with staff in common land on the same day without the manager having seen a clash warning.
- After a term, event dates are no longer announced in WhatsApp first (the user can judge this; the app can't measure it).

**What exists that this builds on** (checked in the code, 2026-12-01):

| Where | What it does | How events relate |
|---|---|---|
| Staff noticeboard (Notices tab) | Notices to an audience (Everyone, or branches and / or departments, worked out live); seen tracking; unread count on the tab; categories with a filter; Past notices. | An event shows on the board as itself, in the built-in Events category (BR-EV-22, 25). Same audience model (BR-EV-8). |
| Notice categories | A school-wide list; General and New students are built-ins known by a marker (ADR 0020). The dev data has an ordinary **Events** category (star, pink), with no notices. | Events becomes the third built-in (BR-EV-25; `staff-noticeboard.md` BR-NB-62). |
| Access functions (Operation module) | "Approve How-To Guide changes", "Manage the incident log", "Manage facility issues", "Manage the shopping list". The built-in Principal role gets every function (except publishing profit sharing). | "Manage school events" is one more Operation function (BR-EV-2, 3). |
| Notifications (the bell) | One kind per event; each person may switch any kind off; in the app only, kept 180 days. School-wide kinds ("School news", "Staff notices", "New timetable") go to staff. | One more kind, **School events** (BR-EV-29). |
| Staff Home | Cards: onboarding, appraisal tasks, school news, Next up. | A **Coming up** card (BR-EV-26, 27). |
| Google Calendar settings | Used for lead appointments and interviews. | Not used for school events (out of scope). |

## 2. Actors
| Actor | What they do here |
|---|---|
| Anyone who may manage school events (the access function "Manage school events", through their access roles; by default the Principal and Operations Manager roles) | Adds events, keeps them in Planning, confirms, changes, postpones, cancels, deletes Planning events; sees every event and its history and clashes. |
| Admin | Everything above (admins have every function). |
| Staff member (a sign-in linked to a staff record who hasn't left) | Sees the Confirmed, Postponed, Cancelled and past events meant for them: on the board, on Home, in the bell. |
| A sign-in with no staff record | Sees no events and gets no event bells. If they may manage events, they manage them as above. |
| The system | Sends the reminders 7 days and 1 day before; moves events to past when they end. |

## 3. Scope
**In:**
- one list of school events for the whole school, each with a title, text, place, dates (one day or several), optional
  times, and an audience (Everyone, or branches and / or departments);
- statuses: **Planning** (a tentative date, managers only) → **Confirmed** → **Postponed** / **Cancelled**; past once ended;
- a clash warning when two events with staff in common share a day;
- telling staff: on confirm, on a change of date, time or place, on postpone and on cancel; reminders 7 days and 1 day before;
- events on the Notices board, in the built-in **Events** category, unread until opened;
- a **Coming up** card on staff Home (the nearest 3), and a managers' list of every event.

**Out / later:**
- **Parents:** parent-facing events, invitations, RSVPs, consent forms, payments for events → FB-22.
- **Field-trip safety:** parent consent, staff-to-child ratios off premises, transport, headcounts → FB-24 (⚠ regulated).
- **A jobs checklist per event** (who does what by when: costumes, hall booking, sound system) → FB-21.
- **Public and state holidays** as a calendar (a clash with a holiday, closures) → FB-23.
- More than one tentative date to choose between; staff voting on a date.
- Attachments (programme, map, photos). The text may hold web links. (A notice with attachments can still be posted in the
  Events category.)
- Staff saying whether they'll attend; a read list for events; asking staff to confirm they've read an event.
- Any effect on working hours, the timetable, attendance, overtime, pay or leave (BR-EV-30).
- Repeating events; copying an event; a month calendar view; Google Calendar sync; phone push.
- Managing events from the staff mobile app (the designer may add it later; the rules don't change).

## 4. User stories
- As a staff member, I want to see on Home what's coming up for me, so I'm never surprised by a concert rehearsal.
- As a staff member, I want to be told when an event's date or place changes, and see what it was before, so I don't turn up
  on the old date.
- As a staff member, I want a reminder a week and a day before, so I can prepare (costumes, a late night, a change of
  childcare at home).
- As someone who manages events, I want to put a tentative date in without telling staff yet, so I can check it with the
  hall, the branches and the Principal first.
- As someone who manages events, I want to be warned when another event already uses that day for the same staff, so two
  branches don't book the same Saturday.
- As someone who manages events, I want to postpone an event without a new date yet (haze, flood, a hand-foot-and-mouth
  disease outbreak), and set the new date later.
- As the Principal, I want one list of every event, planned and confirmed, across all branches.

## 5. Use cases
### UC-EV-1 Add an event (Planning)
Actor: anyone who may manage school events. Desktop: the managers' list (**Operation → Planning → School Events**, the
designer's decision 2026-12-01).
1. They press Add event and fill in the title, the dates (first and last day; one day by default), the times (optional), the
   place (optional), the person in charge (optional, a staff member from a searchable list), the text (optional) and the
   audience (Everyone by default).
2. If the dates share a day with another Planning or Confirmed event that has at least one staff member in common, the form
   says which (BR-EV-12). Saving is still allowed.
3. They save. The event is in **Planning**: only managers see it. Nobody is told.

*Alt:* the first day is before today, the last day is before the first, or an end time comes without a start time → Save
stays off, with the reason (BR-EV-6, 7).
*Alt:* the audience matches no current staff member → the form says so quietly; saving is allowed (BR-EV-8).

### UC-EV-2 Confirm and announce
Actor: as UC-EV-1. Precondition: a Planning event.
1. They press Confirm. The confirmation shows the dates, the audience and how many staff will be told, and any clash.
2. On confirm, the event is **Confirmed**. Everyone in its audience gets a bell (BR-EV-29); it shows on their Notices board,
   unread (BR-EV-22, 23), and on Home if it's among their nearest 3 (BR-EV-26).
3. Reminders are set for 7 days and 1 day before the first day (BR-EV-28).

*Alt:* the first day is now before today (the Planning event was left too long) → Confirm is refused with the reason; they
change the date first (BR-EV-7).

### UC-EV-3 Change an event
Actor: as UC-EV-1. Precondition: a Planning, Confirmed or Postponed event.
1. They edit any field and save; the clash check runs again.
2. Planning: nobody is told.
3. Confirmed, and the dates, times or place changed: everyone in the audience gets a bell; the event shows **Changed** with
   what it was before ("Was 12 December, 9:00"), and is unread again (BR-EV-13). Reminders follow the new date (BR-EV-28).
4. Confirmed, and only the title or text changed: it shows at once; nobody is told (BR-EV-14).
5. Audience changed: staff newly in it get the confirmation bell; staff no longer in it stop seeing it, untold (BR-EV-15).

### UC-EV-4 Postpone and set a new date
Actor: as UC-EV-1. Precondition: a Confirmed event that hasn't ended.
1. They press Postpone, optionally give a reason ("Haze: API above 200"), and confirm.
2. The event is **Postponed**: staff in the audience get a bell; the board shows it as Postponed with its old date as "was";
   it leaves Home's Coming up card; no reminders are sent (BR-EV-16).
3. Later they set the new dates and press Confirm (UC-EV-2): the event is Confirmed again; staff are told it's back on, with
   the new date shown as Changed (BR-EV-17).

### UC-EV-5 Cancel an event
Actor: as UC-EV-1. Precondition: a Confirmed or Postponed event that hasn't ended.
1. They press Cancel. The dialog asks for a reason (required). Its dismiss button reads **"Keep event"**, not "Cancel" (the
   designer's named exception to the app's "Cancel" wording, so "Cancel" never means two things in one dialog).
2. On confirm, the event is **Cancelled**: staff in the audience get a bell; the board shows it as Cancelled with the reason;
   it leaves Home and its reminders stop (BR-EV-18, 19). It can't be changed or confirmed again.

*Alt:* a Planning event offers Delete, not Cancel (BR-EV-20).

### UC-EV-6 Delete a Planning event
Actor: as UC-EV-1. Precondition: a Planning event.
1. They press Delete and confirm (the app's delete dialog). The event is gone; nobody was ever told, so nobody is told now.

*Alt:* a Confirmed, Postponed, Cancelled or past event shows no Delete; a delete sent straight to the server is refused, with
the reason "Cancel it instead" (Confirmed, Postponed), "This event was cancelled." or "This event has ended." (BR-EV-20).

### UC-EV-7 See what's coming up (staff)
Actor: staff member. Staff app.
1. **Home:** the Coming up card shows their nearest 3 Confirmed events that haven't ended: title, date (and time if set), and
   a countdown in days ("Today", "Tomorrow", "In 5 days"). Tapping one opens it. With none, the card isn't shown (BR-EV-26,
   27).
2. **Notices:** each event they're in the audience of shows as an item in the Events category, unread until opened. Its row
   looks like a Coming up row: a date tile, the title, then the countdown and time (BR-EV-22). Picking Events in the board's filter shows events and Events notices (BR-EV-22, 23).
3. **The event** (opened from the board, Home or the bell; it lives under Notices): title, status (Confirmed / Postponed /
   Cancelled), dates, times, place, person in charge, text; a Changed note with what it was
   before; the reason when cancelled (or postponed, if given).
4. **The bell:** confirmed, changed, postponed, cancelled, and the reminders. Each opens the event (BR-EV-29).
5. After its last day the event leaves Home and the board's current list and is in Past notices (BR-EV-21).

## 6. Business rules
| ID | Rule | Source |
|---|---|---|
| BR-EV-1 | **What a school event is.** Something the school holds on one or more days that staff need to know about (a concert, sports day, graduation, a festive celebration, open day, a parent-teacher meeting, a staff training day). Events are for **staff only**: nothing is shown or sent to parents. There's one list for the whole school; each event's audience says who it's for (BR-EV-8). | Main session 2026-12-01 (working default: staff only) |
| BR-EV-2 | **Who manages events:** anyone whose access roles include the function **"Manage school events"** (in the **Operation** module; a role with it also opens the Operation module), and admins. They add, change, confirm, postpone, cancel and delete events, anyone's, and see every event in any status. The server refuses these from anyone else. | Main session 2026-12-01 (Q2 a); ADR 0002 |
| BR-EV-3 | **Who has it by default.** The built-in **Principal** role (which holds every function but publishing profit sharing) and the built-in **Operations Manager** role. No other built-in role. A role the school builds in Settings → Access roles may include it. | Main session 2026-12-01 (Q2 a) |
| BR-EV-4 | **Who sees events.** A staff member (an activated sign-in linked to a staff record who hasn't left; as BR-NB-4) sees the Confirmed, Postponed, Cancelled and past events whose audience includes them. No module or function is needed. A sign-in with no staff record sees none (unless it may manage events). Nobody but managers sees a Planning event. | Main session 2026-12-01 (Q3 a); BA, as BR-NB-4 |
| BR-EV-5 | **What an event holds.** A **title** (required; up to 120 characters); **text** (optional; plain text with line breaks, up to 5,000 characters; web links can be tapped); a **place** (optional; up to 120 characters, e.g. "Hall, Branch A" or an outside venue); a **first day** and **last day** (required; the same day for a one-day event); a **start time** and **end time** (optional); a **person in charge** (optional; one current staff member, picked from a searchable list; shown to the audience on the event page); an **audience** (BR-EV-8); a **status** (BR-EV-9); and, when cancelled, a **reason**. No attachments. If the person in charge later leaves, the event keeps their name, and the edit form flags it ("has left") so a manager can pick someone else; saving with them still there is allowed. | Main session 2026-12-01 (working defaults: several days, optional times, no attachments; person in charge: coordinator 2026-12-01); lengths: BA, as BR-NB-8 |
| BR-EV-6 | **Dates and times.** The last day is on or after the first day. Times are optional: an end time needs a start time; with both, the end is after the start. The times are the same on every day of the event. Dates and times are Malaysia time. With a problem, Save stays off with the reason; what was typed is kept. | BA (house rule: never change what was typed; disabled until valid) |
| BR-EV-7 | **No new event in the past.** A new event, a change of its dates, and Confirm are refused when the first day is before today (Malaysia time). An event that has started and not ended keeps its first day; only its last day, times, place, title, text and audience may change, and the last day can't be before today. | BA |
| BR-EV-8 | **Audience, as for notices.** **Everyone**, or one or more **branches**, one or more **departments**, or both (with both, a staff member must match both), as BR-NB-5. Worked out **live**: a new joiner in the audience sees current events, and staff who leave or move drop out. Someone at two branches sees an event once. An audience that matches no current staff member is allowed; the form says so. | Main session 2026-12-01 (Q3 a); `staff-noticeboard.md` BR-NB-5 |
| BR-EV-9 | **Statuses.** **Planning** → **Confirmed** → **Postponed** → Confirmed again; Confirmed or Postponed → **Cancelled**. A Confirmed event whose last day has passed is **past**. A Confirmed event never goes back to Planning. Cancelled and past are final. | Main session 2026-12-01 (Q1 a, Q4 a); BA |
| BR-EV-10 | **Planning: one tentative date.** A new event starts in Planning, with one set of dates that may be changed freely until it's confirmed. A Planning event is seen only by managers (BR-EV-2): it isn't on the board or Home, has no reminders, and nobody is told when it's added, changed or deleted. | Main session 2026-12-01 (Q1 a) |
| BR-EV-11 | **Confirm announces.** Confirming makes the event visible to its audience (board, Home, past later) and tells them (BR-EV-29). Confirming needs a first day not before today (BR-EV-7). | Main session 2026-12-01 (Q1 a) |
| BR-EV-12 | **Clash warning.** When an event is saved or confirmed, the app lists the other **Planning and Confirmed** events **that haven't ended** that share **at least one day** with it **and at least one current staff member** in both audiences (Everyone shares with every audience that has staff). It's a **warning only**: saving and confirming are allowed. The managers' list marks events that clash (BR-EV-31). Cancelled, Postponed and past events never clash, nor does a Planning event whose last day has passed (never confirmed). | Main session 2026-12-01 (Q1 a: clash warning); "staff in common": BA; stale Planning events: settled in the build (code review, 2026-12-01) |
| BR-EV-13 | **A change that matters is announced.** For a Confirmed event, a change to its **dates, times or place** sends a bell to everyone in its audience, marks the event **Changed** showing what it was before (the earlier dates, times and place), and makes it **unread** again for everyone. The latest change is shown; earlier ones are in the history (BR-EV-32). | Main session 2026-12-01 (Q4 a) |
| BR-EV-14 | **A wording change isn't announced.** For a Confirmed or Postponed event, a change to only the **title or text** shows at once for everyone; no bell, no Changed mark, not unread again. | BA (a typo fix shouldn't wake everyone; a date change must) |
| BR-EV-15 | **A change of audience.** For a Confirmed event, staff who come into the audience (by a change to the event, or by joining or moving) get the event as new: on the board, unread. Staff added by a change to the event get the confirmation bell; staff who come in by joining or moving don't get a bell (as notices). Staff who leave the audience stop seeing it and aren't told. | BA, as BR-NB-5 (live audience) |
| BR-EV-16 | **Postpone.** A Confirmed event that hasn't ended may be **postponed**, with an optional reason (up to 500 characters). Staff in its audience get a bell. On the board it shows as **Postponed**, with its old dates as "was" and the reason if given; it's unread again. It leaves Home's Coming up card, has no reminders and clashes with nothing. It stays on the board's current list until it's confirmed again or cancelled. A manager may change a Postponed event's dates (and other fields) before confirming it again; **staff aren't told and keep seeing the old dates as "was"** until it's confirmed again (BR-EV-17). | Main session 2026-12-01 (Q4 a: Postpone allowed); reason optional: BA; dates changed while Postponed: architect 2026-12-01 on the user's standing instruction |
| BR-EV-17 | **Back on after a postponement.** A Postponed event is given new dates (BR-EV-6, 7) and confirmed again: staff are told it's back on, it shows **Changed** with the old dates, it's unread again, and reminders follow the new dates. | Main session 2026-12-01 (Q4 a); BA |
| BR-EV-18 | **Cancel needs a reason.** A Confirmed event that hasn't ended, or a Postponed event **at any time** (even if its old dates have passed), may be **cancelled**, with a **reason** (required; up to 500 characters). Staff in its audience get a bell; it shows **Cancelled** with the reason and is unread again; reminders stop; it leaves Home. A cancelled event can't be changed, confirmed again or deleted. To hold it later, add a new event. | Main session 2026-12-01 (Q4 a); Postponed always cancellable: architect 2026-12-01 on the user's standing instruction |
| BR-EV-19 | **How long a cancelled event shows.** On the board's current list until the last day it was due to end (Malaysia time); then in Past notices, still marked Cancelled. A Postponed event cancelled shows until the end of the day it's cancelled, then in Past notices. | BA |
| BR-EV-20 | **Only Planning events can be deleted.** Deleting removes a Planning event for good, with nobody told (nobody ever saw it). A Confirmed, Postponed, Cancelled or past event can't be deleted; the server refuses, saying why: Confirmed or Postponed, "Cancel it instead"; Cancelled, "This event was cancelled."; past, "This event has ended." | Main session 2026-12-01 (Q8 a); the three reasons: settled in the build (code review, 2026-12-01) |
| BR-EV-21 | **Past events.** A Confirmed event is past from the day after its last day (Malaysia time). It leaves Home and the board's current list and is in **Past notices**, readable by its audience as for notices. A past event can't be changed. | BA, as BR-NB-19 (Show until) |
| BR-EV-22 | **On the Notices board.** A Confirmed, Postponed or Cancelled event shows on the board of everyone in its audience as **itself** (not as a notice). It belongs to the built-in **Events** category (BR-EV-25) for the filter. Among the board's items it sorts by the time staff were last told about it (confirmed, changed, postponed, cancelled), newest first, in the Latest group (BR-NB-12). Latest shows 15 rows at a time (`staff-noticeboard.md` BR-NB-63, 64). It's never pinned and never asks staff to confirm. The board's Events filter shows events and Events notices together. **Its row looks like a row of Home's Coming up card** (BR-EV-26), not like a notice row. It has a **date tile** (the month over the day of its first day) in place of the Events icon, then the **title**, then the **countdown and its detail**, worded as on Home (BR-EV-27: "Today · 3:00 PM", "Tomorrow · 10:00 AM", "Today · until Fri", "In 12 days · Sat, 9:00 AM"). The unread mark stays. Its status must stay clear on the row, **in words, not colour alone**: **Changed** is marked beside the countdown. **Postponed** and **Cancelled** show that word instead of a countdown, with the old date as "was" and the reason if given; their date tile mustn't read as a date still on. In **Past notices** the row shows the date tile and "Ended <date>" (or Cancelled), with no countdown. The place isn't on the row (it's on the event). Notice rows don't change. | Main session 2026-12-01 (Q5 a). Order and no pin or confirm: BA. Row look: user 2026-12-02 ("should look like Home's Coming up card"); built v1.228.0, §14.1. Status, Past and place: BA |
| BR-EV-23 | **Unread.** An event counts in the Notices tab's unread number, and is marked unread, until the staff member opens it. Each change that tells staff (BR-EV-13, 15, 16, 17, 18) makes it unread again. Reminders (BR-EV-28) don't. Opening it records that they've seen it (who, when); managers aren't shown a read list. A manager who is in the audience counts as **having seen it** when they confirm or change it themselves (it isn't unread for them). | Main session 2026-12-01 (Q5 a); unread-again and no read list: BA; manager's own change seen: architect 2026-12-01 on the user's standing instruction |
| BR-EV-24 | **What staff don't do.** Staff can't reply to, comment on, say they'll attend, or hide an event. | BA, as the board (one-way) |
| BR-EV-25 | **The built-in Events category.** Events become the third **built-in** notice category, known by a marker, not by name (ADR 0020). At the release: if a category named "Events" exists (ignoring capitals and spaces at either end), it gets the marker, keeping its name, icon, colour, place in the list and the notices in it; otherwise an **Events** category is made, with the star icon and a free colour (BR-NB-46; pink if free, else a far-apart hue, never a near-copy, BR-COLOUR-12), at the end of the list. If General or New students was renamed "Events", the new one takes the **first free name** of "Events", "School events", "School events 2", … (ignoring capitals and spaces at either end), so no two categories share a name (BR-NB-45). Rules for it: `staff-noticeboard.md` BR-NB-62 (can't be deleted; may be renamed, recoloured and given another icon; may still be picked for ordinary notices). | Main session 2026-12-01 (Q5 a: fixed built-in Events category; "if one named Events exists it gets the marker, otherwise one is created") |
| BR-EV-26 | **Home: Coming up.** Staff Home has a **Coming up** card listing the staff member's **nearest 3** Confirmed events that haven't ended, soonest first (by first day, then start time, then title). An event on now counts until its last day ends. Each shows its title, date (and start time if set) and a countdown (BR-EV-27); tapping opens it. A Changed event shows the Changed mark. With none, the card isn't shown. The card has a way to see all (the board filtered to Events). On Home it sits **after School news and before Next up**. | Main session 2026-12-01 (Q6 a); place on Home: designer 2026-12-01 |
| BR-EV-27 | **Countdown in days.** Counted in calendar days in Malaysia time to the first day: **"In N days"**; **"Tomorrow"** the day before; **"Today"** on the first day; on each later day of a several-day event, **"On now · Day N of M"** (e.g. "On now · Day 2 of 3"). Never hours or minutes. On Home's Coming up card the countdown is followed by a detail: **2 or more days away**, the weekday and the start time if set ("In 12 days · Sat, 9:00 AM"; no time, "In 12 days · Saturday"; several days, "In 12 days · Thu – Sat"); **"Tomorrow" / "Today"**, the start time if set ("Tomorrow · 9:00 AM", "Today · 9:00 AM"), and a several-day event with no time shows "Today · until Sat"; **"On now · Day N of M"** has no detail. | Main session 2026-12-01 (Q6 a: days-based); wording: the designer's, as built 2026-12-01 |
| BR-EV-28 | **Reminders 7 days and 1 day before.** For a Confirmed event, everyone in its audience then gets a bell at **07:00 Malaysia time** on the day **7 days** before the first day, and at 07:00 on the day **before** the first day. A reminder whose day has already passed when the event is confirmed or moved isn't sent (an event confirmed 4 days ahead gets only the 1-day reminder). **No double bell:** a confirmed, back-on or changed bell sent on a reminder's own day counts as that day's reminder, so no reminder follows it that day (sent at 07:00 already, the later bell is still sent). Moving the dates moves the reminders; a reminder already sent isn't sent again for the same dates. Postponed, Cancelled and Planning events get none. | Main session 2026-12-01 (Q7 b); 07:00 and no double bell: architect 2026-12-01 on the user's standing instruction |
| BR-EV-29 | **One bell kind, "School events".** Every event bell is one notification kind, **School events**, in the School group, for staff: confirmed ("School event: <title>, <date>"), changed ("Changed: <title>, now <date>"), postponed ("Postponed: <title>"), back on ("Back on: <title>, <date>"), cancelled ("Cancelled: <title>") and the reminders ("<title> is in 7 days" / "is tomorrow"). Each opens the event. The manager who made the change isn't told. A staff member may switch the kind off in Settings → Notifications: that stops only the bell; the event still shows on the board and Home, unread. Wording: the designer's. | Main session 2026-12-01 (working default: one bell kind); switch-off: as built for every notification |
| BR-EV-30 | **No effect on hours, timetable or pay.** An event changes no one's working days or hours, timetable, attendance, overtime, pay or leave, and doesn't stop or warn the Operations Planner. If an event needs staff outside their normal hours or on a rest day, that's arranged outside the app (⚠ Employment Act, §11). | Main session 2026-12-01 (working default) |
| BR-EV-31 | **The managers' list.** Managers see every event, in two views: **Upcoming** (Planning, Confirmed and Postponed events that haven't ended; soonest first, Postponed last) and **Past** (past and cancelled; latest first). Each row shows the title, dates, status, audience, and a clash mark (BR-EV-12). The list is on the desktop, at **Operation → Planning → School Events**. | Main session 2026-12-01 (Q6 a: "+ managers' list"); views: BA; place: designer 2026-12-01 |
| BR-EV-32 | **History.** Every event keeps a history that can't be edited: added, each change (who, when, what changed, before and after for dates, times, place and audience), confirmed, postponed (and reason), back on, cancelled (and reason). Managers see it. Staff see only the current Changed note (BR-EV-13). | BA, as notices' history |

## 7. Acceptance criteria
| ID | Given / When / Then | Rules |
|---|---|---|
| AC-EV-1 | Given a staff member whose roles include "Manage school events", then they can open the managers' list and add an event; the Operation module opens with it. Given the built-in Principal or Operations Manager role, the same. Given only the Supervisor or Teacher role and not an admin, then there's no managers' list, and adding, changing, confirming, postponing, cancelling or deleting sent straight to the server is refused. | 2, 3 |
| AC-EV-2 | Given the add form, then Save stays off, with the reason, until there's a title (at most 120 characters) and a first day; a last day before the first, an end time without a start time, an end time not after the start, a first day before today, a place over 120 or text over 5,000 characters each keep what was typed, show the reason and keep Save off. | 5, 6, 7 |
| AC-EV-3 | Given a manager saves a new event, then it's in Planning, and no staff member sees it on the board, Home or Past notices, or gets a bell; the managers' list shows it. When they change its dates and save, then still nobody is told. | 9, 10 |
| AC-EV-4 | Given a Planning event for Branch A on 12 December, and another manager adds a Confirmed event for Everyone on 11 to 13 December, then the form names the first event as a clash and Save still works; both rows in the managers' list show the clash mark. Given the second event is for Branch B only and nobody works at both, then there's no clash. When the second event is postponed or cancelled, then neither is marked. Given two Planning events for Everyone on 25 November, never confirmed, then on 1 December neither shows a clash mark in the managers' list, and neither is named as a clash on any form. | 12, 31 |
| AC-EV-5 | Given a Planning event for the Academic department at Branch A, 20 staff in that audience, when a manager confirms it, then the confirmation says 20 staff will be told; on confirm, those 20 get the "School event" bell, see it unread on the board in the Events category and (if among their nearest 3) on Home; the manager who confirmed gets no bell; staff outside the audience see nothing. | 8, 11, 22, 23, 29 |
| AC-EV-6 | Given a Planning event whose first day is now yesterday, when the manager presses Confirm, then it's refused with the reason, and once they move the date to today or later it confirms. | 7, 11 |
| AC-EV-7 | Given a Confirmed event, when a staff member joins Branch A (in its audience), then the event is on their board, unread, with no bell. When a staff member leaves the audience, then it's gone from their board and Home and they're not told. | 8, 15 |
| AC-EV-8 | Given a Confirmed event on 12 December at 9:00 in the Hall, opened by every staff member, when the manager changes it to 13 December, then everyone in the audience gets a "Changed" bell, it's unread again, and the event shows "Changed" with "Was 12 December, 9:00, Hall". Changing only the place does the same. | 13, 23, 29 |
| AC-EV-9 | Given a Confirmed event opened by every staff member, when the manager corrects only a typo in its title or text, then everyone sees the new wording, nobody gets a bell, there's no Changed mark and it isn't unread again. | 14 |
| AC-EV-10 | Given a Confirmed event for Branch A, when the manager adds Branch B to its audience, then staff at Branch B (only) get the confirmation bell and see it unread. When the manager then removes Branch A, then staff only at Branch A no longer see it and aren't told. | 15 |
| AC-EV-11 | Given a Confirmed event, when the manager postpones it with the reason "Haze", then staff in its audience get a "Postponed" bell; on the board it shows Postponed, its old date as "was" and "Haze", unread again; it's gone from Home's Coming up card; no reminder is sent for it; it's marked as clashing with nothing. Postponing without a reason also works. | 16, 23, 26, 28 |
| AC-EV-12 | Given a Postponed event, when the manager gives it new dates and confirms, then staff get a "Back on" bell, it shows Changed with the old dates, is unread again, returns to Home if among the nearest 3, and reminders follow the new dates. | 17, 28 |
| AC-EV-13 | Given a Confirmed event, when the manager presses Cancel, then Confirm stays off until a reason is given. On confirm, staff in its audience get a "Cancelled" bell; the board shows Cancelled with the reason, unread again; it's off Home; no reminder follows; the event offers no edit, Confirm or Delete, and a change, confirm or delete sent straight to the server is refused. | 18, 20 |
| AC-EV-14 | Given an event cancelled on 1 December that was due 10 to 12 December, then it's on the board's current list until 12 December ends and in Past notices on 13 December, still marked Cancelled. Given a Postponed event cancelled on 1 December, then it moves to Past notices on 2 December. | 19 |
| AC-EV-15 | Given a Planning event, when a manager deletes it (with the confirmation dialog), then it's gone and nobody is told. Given a Confirmed, Postponed, Cancelled or past event, then no Delete is offered, and a delete sent straight to the server is refused: for a Confirmed or Postponed event with "Cancel it instead", for a Cancelled one with "This event was cancelled.", for a past one with "This event has ended." | 20 |
| AC-EV-16 | Given a Confirmed one-day event on 12 December, then on 12 December it's on the board and Home ("Today"), and on 13 December it's in Past notices, off Home, and the manager can't change it (refused by the server too). Given a 3-day event 11 to 13 December, then it shows "Today" on 11 December, "On now · Day 2 of 3" on the 12th and "On now · Day 3 of 3" on the 13th, and is in Past notices on the 14th. | 21, 26, 27 |
| AC-EV-17 | Given the board with notices and two events, then each event row shows a date tile (month over day), its title and its countdown with time, not the Events icon and name. It never shows in Pinned or To confirm and has no "I've read this". Given the Events filter, then both events and the Events notices show. The unread number counts each unopened event once. Notice rows look as before. | 22, 23, 24 |
| AC-EV-18 | Given the release starts and an ordinary category named "events " exists with 2 notices in it, then it becomes the built-in Events (same name, icon, colour, place) and its 2 notices stay in it. Given no category named Events (renamed "School events" earlier), then a new built-in **Events** is made at the end of the list with the star and a colour no other notice category has, and "School events" stays an ordinary category. A restart doesn't make a second one. Given no ordinary Events but General renamed "Events", then the new built-in is named "School events". Given that, plus an ordinary category named "school events", then the new built-in is named "School events 2"; no two categories share a name. | 25 |
| AC-EV-19 | Given a staff member with 5 Confirmed upcoming events in their audience (on 3, 3, 9, 20 and 30 December; the two on the 3rd at 9:00 and 14:00), and a Planning and a Postponed event, then on 1 December Home's Coming up card shows only the 3rd (9:00), the 3rd (14:00) and the 9th, with "In 2 days", "In 2 days", "In 8 days", each followed by the weekday and start time if set (e.g. "In 2 days · Thu, 9:00 AM"; the 9th, with no time, "In 8 days · Wednesday"). Given also a Confirmed event 11 to 13 December with no time, it reads "In 10 days · Fri – Sun" on 1 December, "Today · until Sun" on the 11th and "On now · Day 2 of 3" (no detail) on the 12th. On 2 December the first two say "Tomorrow · 9:00 AM" and "Tomorrow · 2:00 PM"; on 3 December, "Today · 9:00 AM" and "Today · 2:00 PM". Given no upcoming Confirmed events, the card isn't shown. | 26, 27 |
| AC-EV-20 | Given an event confirmed on 1 December for 20 December, then the audience gets a reminder bell on the morning of 13 December and of 19 December, and none other. Given an event confirmed on 1 December for 4 December, then only the 3 December reminder is sent. Given the 13 December reminder was sent and the event is moved to 27 December, then reminders come on 20 and 26 December. Given it's postponed or cancelled before a reminder day, no reminder is sent. Reminders arrive at 07:00 Malaysia time. Given an event confirmed at 10:00 on 13 December for 20 December, then staff get the "School event" bell and no separate 7-day reminder that day; the 19 December reminder still comes. Given the 07:00 reminder was sent on 19 December and the place is changed at 15:00, then the "Changed" bell is sent too. | 28 |
| AC-EV-21 | Given a staff member who switched off "School events" in Settings → Notifications, when an event for them is confirmed, changed or due a reminder, then they get no bell, but it's on their board, unread, and on Home. | 29 |
| AC-EV-22 | Given a Confirmed event, then no staff member's working hours, timetable, pay or leave change, and the Operations Planner shows no warning about it. | 30 |
| AC-EV-23 | Given an event that was added, changed twice (date, then audience), postponed and cancelled, then a manager sees each step in its history with who, when, and the before and after; a staff member sees only the Cancelled status, the reason and the latest Changed note. Nobody can edit the history. | 32, 31 |
| AC-EV-24 | Given the add form, then the person in charge is optional and picked from a searchable list of current staff (staff who have left aren't offered); once confirmed, staff in the audience see the name on the event page. Given the person in charge then leaves, then the event still shows their name, and the edit form flags them as having left; saving without changing them is allowed. | 5 |
| AC-EV-25 | Given a Postponed event that was due on 12 December, when a manager changes its dates to 20 December without confirming, then staff get no bell and still see Postponed with "was 12 December". When the manager confirms it, then staff get the "Back on" bell and see 20 December, Changed. Given a Postponed event whose old dates have passed, then Cancel is still offered and works. | 16, 17, 18 |
| AC-EV-27 | Given a Confirmed event today at 3:00 PM, another tomorrow at 10:00 AM, and a 3-day event from today with no time ending Friday, then their board rows read "Today · 3:00 PM", "Tomorrow · 10:00 AM" and "Today · until Fri", each under a date tile with its first day. Given a Changed event, then its row says Changed. Given a Postponed and a Cancelled event, then their rows say Postponed and Cancelled in words, with the old date as "was", the reason if given, and no countdown. In Past notices, an ended event's row shows its date tile and "Ended <date>". | 22, 27 |
| AC-EV-26 | Given a manager who is in an event's audience, when they confirm it or change its date themselves, then it isn't unread on their own board and they get no bell; everyone else in the audience sees it unread. | 23, 29 |

## 8. Data, privacy and audit
- **What's recorded:** the event (BR-EV-5), its audience, status and reasons; the person in charge (a staff member's name
  only, shown to the event's audience; a work role, not private data); who made each change and when (BR-EV-32);
  who has opened it (for unread only, BR-EV-23); the reminders sent.
- **No personal data about children.** Like notices (BR-NB-26), a title or text must not name a child or a staff member's
  private matter. The form says so. Field-trip consents, health needs on the day and photos belong elsewhere (FB-22, FB-24).
- **Who sees what:** staff see only events for them, and only once confirmed; managers see everything, including Planning
  events and history; nobody sees who has opened an event (no read list).
- **Retention:** events, their history and seen records are kept as the school's record, as past notices are (no end set;
  say if you want one). Bells are cleared after 180 days, as every notification.
- **Audit:** the history (BR-EV-32) is the audit; it can't be edited. A Planning event deleted leaves nothing.

## 9. Notifications and reports
- **Bells:** one kind, "School events" (BR-EV-29): confirmed, changed, postponed, back on, cancelled, 7-day and 1-day
  reminders. In the app only: no phone push, so an urgent change on the day (a closure for flood) still needs a phone call or
  WhatsApp, with the event as the record that follows.
- **Reports:** none beyond the managers' list (BR-EV-31).

## 10. Non-functional needs
- **Volume:** a school group holds tens of events a year; a few hundred over several years.
- **Reminders** must be sent once each, even if the server restarts on the day (no duplicates, none missed while the server
  was down for a short time: sent when it's back the same day).
- **Phone width:** the Coming up card, the event page and the board item work at phone width; the managers' list too
  (cards / fewer columns).
- **Time:** every date, the countdown and the reminder days are in Malaysia time.

## 11. Edge cases
- **Events outside working hours or on a rest day** (concert on a Saturday, graduation evening). ⚠ Under the Employment Act
  1955, work on a rest day or beyond normal hours may carry rest-day or overtime pay, or replacement time off, depending on
  the employee's wages and contract (to confirm with the user and the current Act, JTKSM). KinderCore doesn't track it
  (BR-EV-30); the school arranges it outside the app.
- **Field trips** (⚠ parent consent, staff-to-child ratios off premises, transport; KPM / JKM guidance to confirm): only the
  date and place are recorded here; the safety side is FB-24. The form doesn't stop a manager calling an event a field trip.
- **Public and state holidays** (⚠ differ by state): no clash check against holidays until FB-23. A branch-only event in a
  state with a different holiday needs the branch audience.
- **Children's photos** (⚠ PDPA, parents' consent): no attachments on events; a notice with photos follows BR-NB-27.
- **Parents on the premises** (open day, concert): visitor control and safe pick-up on the day are the school's procedure
  (How-to guides), not this feature.
- **The January intake / the school-year boundary:** an event in January for "N1" staff follows the audience as it is then
  (live), not when it was confirmed.
- **Haze, flood, outbreak:** Postpone (no new date yet) or Cancel (with the reason). A closure itself is a Holidays & closures
  notice.
- **A manager loses the function** while an event is Planning: it stays; another manager or an admin can confirm or delete it.
- **Everyone in the audience leaves:** the event stays, told to nobody; the form says the audience matches no staff.
- **A long Planning list:** a Planning event whose first day passes stays in Upcoming (it hasn't been confirmed); it can't be
  confirmed until moved, and may be deleted. Once its last day has passed it clashes with nothing (BR-EV-12).
- **Same title twice:** allowed (two branches' concerts).
- **No length limit** on a multi-day event is set.
- **The Events category renamed** (e.g. "School events"): events show under the new name; it's still the built-in.

## 12. Questions answered (2026-12-01)
Decided by the main session on the user's standing instruction ("do anything, no need to ask"), taking the BA's
recommendation each time. **The user may revise any of these.**

| # | Question | Options | Decision |
|---|---|---|---|
| 1 | How is a date decided? | (a) one tentative date, changeable until confirmed, with a clash warning; (b) several candidate dates to choose from; (c) no Planning step | **(a)** → BR-EV-9 to 12. A jobs checklist per event → backlog FB-21 |
| 2 | Who manages events? | (a) one function "Manage school events" under Operation; (b) reuse "Post staff notices"; (c) per-branch managers | **(a)**: Principal (automatically) and Operations Manager by default; admins always → BR-EV-2, 3 |
| 3 | Who is an event for? | (a) as notices: Everyone, or branches and / or departments, live; (b) branch only; (c) everyone always | **(a)** → BR-EV-8 |
| 4 | Changes after confirming | (a) date / time / place changes re-notify and show "Changed"; Postpone allowed; Cancel needs a reason; (b) silent edits | **(a)** → BR-EV-13, 16 to 18 |
| 5 | Events on the Notices board? | (a) as itself, in a fixed built-in Events category; (b) a separate Events tab; (c) only on Home | **(a)** → BR-EV-22, 25; `staff-noticeboard.md` BR-NB-62 |
| 6 | Where staff see what's coming | (a) Home "Coming up" card, nearest 3, countdown in days, plus the managers' list; (b) a calendar page | **(a)** → BR-EV-26, 27, 31 |
| 7 | Reminders | (a) 1 day before; (b) 7 days and 1 day before; (c) none | **(b)** → BR-EV-28 |
| 8 | Deleting | (a) only Planning events can be deleted; (b) delete any time | **(a)** → BR-EV-20 |

**Working defaults** (BA, agreed with the above): staff only (BR-EV-1); several days and optional times (BR-EV-5, 6); no
attachments (BR-EV-5); no effect on hours or pay (BR-EV-30); one bell kind "School events" (BR-EV-29).

**Settled by the BA while writing** (the user may change them): the built-in Events category can still be picked for
ordinary notices and may be renamed, recoloured and given another icon (BR-NB-62); a wording-only change isn't announced
(BR-EV-14); staff joining an audience see the event without a bell (BR-EV-15); the postpone reason is optional (BR-EV-16);
a clash needs a shared day and a shared staff member (BR-EV-12); no read list for events (BR-EV-23); reminders sent in the
morning (BR-EV-28); a new event can't start in the past (BR-EV-7). No open questions.

**Added 2026-12-01 on the user's standing instruction (the user may revise):**
- **Person in charge** (coordinator): optional, one current staff member from a searchable list, shown to the audience;
  kept by name if they leave, flagged on edit → BR-EV-5, AC-EV-24.
- **Architect:** reminders at 07:00 Malaysia time; a confirmed / back-on / changed bell on a reminder's day counts as that
  day's reminder (BR-EV-28, AC-EV-20); dates changed while Postponed aren't shown to staff until confirmed again (BR-EV-16,
  AC-EV-25); a Postponed event can always be cancelled (BR-EV-18, AC-EV-25); a manager on the staff has seen their own
  confirm or change (BR-EV-23, AC-EV-26).
- **Designer:** the cancel dialog's dismiss button reads "Keep event", a named exception to the "Cancel" wording (UC-EV-5);
  Home order School news → Coming up → Next up (BR-EV-26); the staff event page lives under Notices (UC-EV-7); the managers'
  page is Operation → Planning → School Events (BR-EV-31).

## 13. Implementation notes (for developers)
- **Access:** a new function in `constants/accessRoles.ts` `ACCESS_FUNCTIONS` (e.g. `OPERATION_EVENTS_MANAGE`, module
  `OPERATION`); add it to the built-in `OPERATIONS_MANAGER` role; `PRINCIPAL` gets it through `ACCESS_FUNCTION_KEYS`. Only
  list it once a `requireView` check exists (the file's rule). Securing: `tests/securityPolicy.ts`.
- **Built-in Events category:** `StaffNoticeCategory.builtIn` is `ENUM('DEFAULT','SCHOOL_NEWS')` (ADR 0020); a third value
  is needed, and the start-up step (decision 0009) marks or makes Events (BR-EV-25). Existing tests that delete Events
  (`startup.noticeCategories.test.ts`, `hr.staffNoticeCategories.test.ts`) will need another category; the architect's call
  whether this needs a superseding or amending decision.
- **Board:** `pages/staffNotices/NoticeParts.tsx` (rows), `TeacherNoticesPage.tsx` (board, filter, seen); the board's
  payload carries each item's category from the server (ADR 0020).
- **Bell:** `services/notifications.logic.ts` `NOTIFICATION_EVENTS`, a new kind in the School group, staff-only like
  `STAFF_NOTICE`. Title cut at 191 characters, body at 300 (as notices).
- **Home:** `pages/TeacherHomePage.tsx`, the Coming up card between `teacherHome/SchoolNewsCard.tsx` and `NextUpCard.tsx`.
- **Routes (designer):** staff event page `/teachers/:id/notices/events/:id` (under Notices, so the Notices tab stays lit);
  managers' page under Operation → Planning → School Events.
- **Audience:** reuse the notices' live audience (decision 0018), not a copy.
- **Reminders:** need a daily job that survives a restart and never sends twice (§10); the architect's design.

## 14. As built (2026-12-01)
Server and screens v1.225.0 (Events built-in category, event tables and rules), v1.226.0 (server endpoints and bells;
managers' pages), v1.227.0 (staff screens); committed on `dev`, not yet on the test site. Design: ADR 0022, 0023.

**Built as the rules say:** BR-EV-1 to 32, with the decisions recorded in §12 and the change log (person in charge, reminders
at 07:00 with no double bell, Postponed dates hidden until confirmed again, the three delete reasons, stale Planning events
never clash, the first free name for the new Events category, the countdown wording).

**Settled during the build, not in the rules before** (the user may change them):

| Rule | As built | Status |
|---|---|---|
| BR-EV-2, 4 | A manager who opens an event from their **own staff app** (the board, Home or a bell) sees the **staff view**, the same as any staff member in the audience; managing it is done from the managers' page on the desktop. | Within the rules (staff app management is out of scope, §3) |
| BR-EV-5 | The person-in-charge picker is a searchable list of **current staff, each shown with their position**, so two people with the same name can be told apart. | Within the rule |
| BR-EV-31 | The managers' list shows **past events 50 at a time**, with a way to load more; Upcoming shows all. | Within the rule (volume, §10) |

### 14.1 Event rows on the board, as built (v1.228.0)
The user's request of 2026-12-02 (BR-EV-22, AC-EV-17, 27). Built as the rules say, with these details:

| Part of the row | As built |
|---|---|
| Date tile | The month over the day of the event's first day (e.g. "DEC" over "12"). **Violet** while the event is on (from its first day to its last). **Outlined, with the day struck through**, for a Postponed or Cancelled event, so it never reads as a date still on. **Outlined and grey** for an ended event. |
| Title | The event's title. |
| Confirmed | "countdown · time", worded as on Home (BR-EV-27), with **Changed** after it in words when the date, time or place moved. |
| Postponed | **Postponed** first, then " · " and the reason, or "New date to come." when no reason was given; then "Was <date>" struck through. No countdown, no Changed. |
| Cancelled | **Cancelled** first, then " · " and the reason if one was given (nothing more if not); then "Was <date>" struck through. No countdown. |
| Past notices | "Ended <date>" (its last day) under the grey tile; a cancelled one stays Cancelled. No countdown or Changed. |
| Ended while the board is open | An event whose last day passes while the staff member keeps the board open shows "Ended <last day>" (never a countdown) until the board next refreshes, when it moves to Past notices. |
| Not on the row | The place and the Events category's name and icon. The unread mark and the screen reader's "Unread." stay. |
| Home's Coming up | Uses the **same date tile** (BR-EV-26). |

## Change log
| Date | Change |
|---|---|
| 2026-12-01 | Drafted (UC-EV-1 to 7, BR-EV-1 to 32, AC-EV-1 to 23, questions 1 to 8) and **Agreed** the same day: the main session took the BA's recommendations on the user's standing instruction (§12). Events become the third built-in notice category (`staff-noticeboard.md` BR-NB-62). Backlog FB-20 to FB-24 added. |
| 2026-12-01 | Decisions on the user's standing instruction: person in charge added (BR-EV-5, UC-EV-1, UC-EV-7, AC-EV-24); architect's reminders at 07:00 and no double bell (BR-EV-28, AC-EV-20), dates changed while Postponed stay hidden until confirmed (BR-EV-16, AC-EV-25), Postponed always cancellable (BR-EV-18), manager's own change counts as seen (BR-EV-23, AC-EV-26); designer's "Keep event" button (UC-EV-5), Home order (BR-EV-26), event page under Notices and managers' page in Operation → Planning → School Events (UC-EV-1, UC-EV-7, BR-EV-31, §13). Recorded in §12. |
| 2026-12-01 | Settled in the build (code review): BR-EV-25 and AC-EV-18. If a built-in was renamed "Events", the new built-in is named "School events". If pink is taken, its colour comes from far-apart hues. Gap reported: an ordinary "School events" existing as well would give two categories that name. |
| 2026-12-01 | The reported gap was fixed in the build: when "Events" is taken, the new built-in takes the first free name of "Events", "School events", "School events 2", … (BR-EV-25, AC-EV-18). |
| 2026-12-01 | Settled in the build (code review): deleting a Cancelled event is refused with "This event was cancelled." and a past one with "This event has ended."; "Cancel it instead" stays for Confirmed and Postponed (BR-EV-20, UC-EV-6, AC-EV-15). A Planning event whose last day has passed clashes with nothing (BR-EV-12, AC-EV-4, §11). AC-EV-4 also corrected: it's the Confirmed event, not the Planning one, that is postponed or cancelled. |
| 2026-12-01 | Countdown wording as built (the designer's): "Today" on the first day, then "On now · Day N of M" on each later day; Home's Coming up details read "In 12 days · Sat, 9:00 AM" / "Tomorrow · 9:00 AM" / "Today · 9:00 AM" (BR-EV-27, AC-EV-16, AC-EV-19). |
| 2026-12-01 | Home's Coming up detail as built: weekday only when 2 or more days away ("In 12 days · Sat, 9:00 AM" / "· Saturday" / "· Thu – Sat"); "Tomorrow" / "Today" show the start time if set, and a several-day event with no time shows "Today · until Sat"; "On now · Day N of M" has no detail (BR-EV-27, AC-EV-19). |
| 2026-12-01 | **Built (on dev, not yet on test)**, v1.225.0 to v1.227.0. New §14 (as built). Recorded from the build: a manager opening an event from their own staff app sees the staff view; the person-in-charge picker lists current staff with their position; the managers' list shows past events 50 at a time. No rule changed. |
| 2026-12-02 | The user: event rows on the Notices board look like Home's Coming up card. Each has a date tile (month over day), the title, then "countdown · time", in place of the Events tile, date line and "Events · In 5 days". BR-EV-22, UC-EV-7 and AC-EV-17 changed, and AC-EV-27 added. BA: Changed, Postponed and Cancelled are still said in words; Past notices rows say "Ended <date>"; the place is left off the row. Not built. Also cross-referenced: Latest shows 15 rows at a time (`staff-noticeboard.md` BR-NB-63, 64). |
| 2026-12-03 | **Event rows built (v1.228.0).** New §14.1 (as built): violet tile while on, outlined with the day struck when Postponed or Cancelled, outlined grey when ended; Postponed or Cancelled said first with the reason (Postponed with none: "New date to come."), then "Was <date>" struck; an event that ends while the board stays open says "Ended <last day>" until the next refresh; Home's Coming up uses the same tile. No rule changed. |
