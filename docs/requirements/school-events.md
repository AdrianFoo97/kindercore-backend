# School events — Requirements

> **Non-negotiables**
> - Events are for **staff only**. Parents and children see nothing here. Nothing a parent must sign or consent to is handled
>   here (that's backlog FB-22).
> - Who may manage events is an access function, never a job title (ADR 0002, 0026): **"Plan school events"** (Event
>   Planning; includes tracking) or **"Track upcoming school events"** (Upcoming Events, Confirmed events only).
> - Three statuses (user, 2026-12-03): **Planning** (date not confirmed) is **managers only**: never shown or told to
>   staff. **Confirmed** is announced, on the board and Home, with reminders (*agreed 2026-12-30, not built: Home's card
>   goes and the next 2 events are pinned on the board, `staff-noticeboard.md` §19*). **Completed** comes by itself once the last day
>   has passed. Cancelled events are listed only under "Past and cancelled".
> - An event staff were told about is never deleted and never goes back to Planning. Its date may change (it stays
>   Confirmed; staff are told it changed) or it's cancelled with a reason (staff told), so the record stays. There's no
>   Postpone (user, 2026-12-03).
> - An event changes **no** working hours, timetable, pay or leave.
> - No child's name, photo or personal data in an event (titles, text and managers' notes included). Managers' notes are
>   never shown to staff.

- **Status:** **Built, on production since 2026-12-08 (v1.233.1)**: events (v1.225.0 to v1.228.0), yearly planning (§15, v1.229.0),
  three statuses (§15.1) and two pages (§15.2, v1.230.0), the stage list in Settings (v1.231.0). **Not yet usable, built on
  the server only with no screen (§16):** Copy last year's plan (BR-EV-45), managers' notes (BR-EV-46), and the stage in the
  staff app (BR-EV-42, and the person in charge's part of BR-EV-41). BR-EV-1 to 32 were decided by the main session on the
  user's standing instruction (§12) and **the user may revise any of them**. Open questions 13, 14.
- **Owner (business):** Whoever may plan school events (through their access roles; by default the Principal role; §15.2)
- **Last updated:** 2026-12-30 (Home's Coming up card moves to the top of the Notices board, agreed, not built:
  `staff-noticeboard.md` §19)
- **Related:** `staff-noticeboard.md` (events show on the Notices board in the built-in **Events** category: §14, BR-NB-62;
  audience as BR-NB-5; seen and unread as BR-NB-12); ADR 0002 (access by roles), ADR 0020 (built-in categories known by a
  marker); `operations-planner.md` (the Home Next up card, which this sat beside; removed 2026-12-31); backlog FB-20 (this feature) and FB-21 to
  FB-24 (left for later); FB-25 (Google Calendar push).

## 1. Business context and goal
A kindergarten's year is built around a handful of events: the year-end concert, graduation, sports day, festive
celebrations (Chinese New Year, Hari Raya, Deepavali, Christmas), open day, parent-teacher meetings, field trips, staff
training days. Each one needs staff to know **what, when and where**, weeks ahead: rehearsals, costumes, decorations, who
stays late on the day.

Today this goes through WhatsApp groups. A date mentioned once sinks under the chat. A change of date reaches some staff and
not others. A new joiner doesn't know what's coming. There's no single list the Principal can look at to see what's
planned, and two branches can book the same Saturday without noticing.

The noticeboard (`staff-noticeboard.md`) already has an **Events** notice category, but a notice is a message, not a date: it
can't count down, remind staff, or say "changed".

**Goal:** a school event is a dated thing in KinderCore. Managers plan it on a month or a tentative date, confirm it, and
change or cancel it. Staff in its audience see it on the Notices board and on Home ("Coming up"), are told when it's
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
| Anyone who may plan school events (the access function "Plan school events", through their access roles; by default the Principal role), on **Event Planning** and Upcoming Events | Adds events, keeps them in Planning, confirms, changes, cancels, deletes Planning events staff never saw; sees every event and its history and clashes. |
| Admin | Everything above (admins have every function). |
| Anyone who may only **track** upcoming school events (by default the Supervisor and Operations Manager roles) | **Upcoming Events** only: sees Confirmed, Completed and cancelled events (never Planning ones), moves their stage, reads their history, reads and changes managers' notes; changes nothing staff were told (BR-EV-51). |
| Staff member (a sign-in linked to a staff record who hasn't left) | Sees the Confirmed, Cancelled and Completed events meant for them: on the board, on Home (Confirmed only), in the bell. Never sees a Planning event. Sees a Confirmed event's stage, read-only (§15). |
| The event's person in charge (a staff member in its audience) | As a staff member, and may move the event's stage from their staff app while the Settings switch allows it (BR-EV-41, §15). |
| A sign-in with no staff record | Sees no events and gets no event bells. If they may manage events, they manage them as above. |
| The system | Sends the reminders 7 days and 1 day before; marks a Confirmed event Completed once its last day has passed. |

## 3. Scope
**In:**
- one list of school events for the whole school, each with a title, text, place, dates (one day or several), optional
  times, and an audience (Everyone, or branches and / or departments);
- statuses (user, 2026-12-03): **Planning** (date not confirmed; managers only) → **Confirmed** → **Completed** (by
  itself once ended); a Confirmed event's date may change (it stays Confirmed; staff told); Cancel ends it (staff told);
- yearly planning (§15, agreed 2026-12-03): a month-only placeholder, stages, the managers' Upcoming and Planning tabs by
  year, copying last year's plan, managers' notes;
- a clash warning when two events with staff in common share a day;
- telling staff: on confirm, on a change of date, time or place, and on cancel; reminders 7 days and 1 day before;
- events on the Notices board, in the built-in **Events** category, unread until opened;
- a **Coming up** card on staff Home (the nearest 3), and a managers' list of every event.

**Out / later:**
- **Parents:** parent-facing events, invitations, RSVPs, consent forms, payments for events → FB-22.
- **Field-trip safety:** parent consent, staff-to-child ratios off premises, transport, headcounts → FB-24 (⚠ regulated).
- **A jobs checklist per event** (who does what by when: costumes, hall booking, sound system) → FB-21 (to sit under the
  stages of §15 later).
- **Class or age-group audiences** (N1, N2…): put the class in the title for now (§15).
- **Public and state holidays** as a calendar (a clash with a holiday, closures) → FB-23.
- More than one tentative date to choose between; staff voting on a date.
- Showing staff an event before it's confirmed ("date to be confirmed"): the Tentative status and Share were agreed and then
  removed by the user on 2026-12-03 ("Planning is managers only").
- Attachments (programme, map, photos). The text may hold web links. (A notice with attachments can still be posted in the
  Events category.)
- Staff saying whether they'll attend; a read list for events; asking staff to confirm they've read an event.
- Any effect on working hours, the timetable, attendance, overtime, pay or leave (BR-EV-30).
- Repeating events; copying a single event (copying a whole year's plan is in, BR-EV-45); a month calendar view; phone push.
- Google Calendar → FB-25 (one-way push of Confirmed events).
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
- As someone who manages events, I want to move a confirmed event to a new date (haze, flood, a hand-foot-and-mouth
  disease outbreak) and have staff told it changed. (Changed 2026-12-03: there's no Postpone; user: "just confirmed but date
  changed".)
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
1. They press Confirm. **One pop-up** (agreed 2026-12-03, BR-EV-58) asks for what Confirm still needs (exact dates, a
   place) and shows the dates, the audience and how many staff will be told, and any clash.
2. **One press** saves and confirms: the event is **Confirmed**, with no second dialog. Everyone in its audience gets a bell (BR-EV-29); it shows on their Notices board,
   unread (BR-EV-22, 23), and on Home if it's among their nearest 3 (BR-EV-26).
3. Reminders are set for 7 days and 1 day before the first day (BR-EV-28).

*Alt:* the first day is now before today (the Planning event was left too long) → Confirm is refused with the reason; they
change the date first (BR-EV-7).

### UC-EV-3 Change an event
Actor: as UC-EV-1. Precondition: a Planning event, or a Confirmed event that hasn't ended.
1. They edit any field and save; the clash check runs again.
2. Planning: nobody is told.
3. Confirmed, and the dates, times or place changed: everyone in the audience gets a bell; the event shows **Changed** with
   what it was before ("Was 12 December, 9:00"), and is unread again (BR-EV-13). Reminders follow the new date (BR-EV-28).
4. Confirmed, and only the title or text changed: it shows at once; nobody is told (BR-EV-14).
5. Audience changed: staff newly in it get the confirmation bell; staff no longer in it stop seeing it, untold (BR-EV-15).

### UC-EV-4 Move a confirmed event to a new date (replaces "Postpone", 2026-12-03)
Actor: as UC-EV-1. Precondition: a Confirmed event that hasn't ended, that can't go ahead on its date (haze, flood, an
outbreak, the hall double-booked).
1. They change its dates (and times or place if needed) and save (UC-EV-3). It **stays Confirmed**.
2. Staff in the audience get a "Changed" bell; the event shows **Changed** with "Was <old date>", unread again; reminders
   follow the new date (BR-EV-13, 28).
*Alt:* the new date isn't known yet → the manager either keeps a **best-guess date** and changes it again once known (staff
told each time), or **cancels** it with the reason and adds a new event later (BR-EV-47).

### UC-EV-5 Cancel an event
Actor: as UC-EV-1. Precondition: a Confirmed event that hasn't ended (BR-EV-18).
1. They press Cancel. The dialog asks for a reason (required). Its dismiss button reads **"Keep event"**, not "Cancel" (the
   designer's named exception to the app's "Cancel" wording, so "Cancel" never means two things in one dialog).
2. On confirm, the event is **Cancelled**: staff in the audience get a bell; the board shows it as Cancelled with the reason;
   it leaves Home and its reminders stop (BR-EV-18, 19). It can't be changed or confirmed again.

*Alt:* a Planning event offers Delete, not Cancel (BR-EV-20).

### UC-EV-6 Delete a Planning event
Actor: as UC-EV-1. Precondition: a Planning event.
1. They press Delete and confirm (the app's delete dialog). The event is gone; nobody was ever told, so nobody is told now.

*Alt:* a Confirmed, Cancelled or Completed event shows no Delete; a delete sent straight to the server is refused, with the
reason "Cancel it instead" (Confirmed), "This event was cancelled." or "This event has ended." (BR-EV-20).

### UC-EV-7 See what's coming up (staff)
Actor: staff member. Staff app.
1. **Home:** the Coming up card shows their nearest 3 Confirmed events that haven't ended: title, date (and time if set), and
   a countdown in days ("Today", "Tomorrow", "In 5 days"). Tapping one opens it. With none, the card isn't shown (BR-EV-26,
   27).
2. **Notices:** each event they're in the audience of shows as an item in the Events category, unread until opened. Its row
   looks like a Coming up row: a date tile, the title, then the countdown and time (BR-EV-22). Picking Events in the board's filter shows events and Events notices (BR-EV-22, 23).
3. **The event** (opened from the board, Home or the bell; it lives under Notices): title, status (Confirmed / Cancelled /
   Ended), dates, times, place, person in charge, stage (BR-EV-42), text; a Changed note with what it was before; the reason
   when cancelled.
4. **The bell:** confirmed, changed, cancelled, and the reminders. Each opens the event (BR-EV-29).
5. After its last day the event is Completed: it leaves Home and the board's current list and is in Past notices (BR-EV-21).

## 6. Business rules
| ID | Rule | Source |
|---|---|---|
| BR-EV-1 | **What a school event is.** Something the school holds on one or more days that staff need to know about (a concert, sports day, graduation, a festive celebration, open day, a parent-teacher meeting, a staff training day). Events are for **staff only**: nothing is shown or sent to parents. There's one list for the whole school; each event's audience says who it's for (BR-EV-8). | Main session 2026-12-01 (working default: staff only) |
| BR-EV-2 | **Who manages events:** anyone whose access roles include the function **"Manage school events"** (in the **Operation** module; a role with it also opens the Operation module), and admins. They add, change, confirm, cancel and delete events, anyone's, and see every event in any status. The server refuses these from anyone else. **Changed 2026-12-03 (§15.2, built v1.230.0: BR-EV-48 to 51).** | Main session 2026-12-01 (Q2 a); ADR 0002 |
| BR-EV-3 | **Who has it by default.** The built-in **Principal** role (which holds every function but publishing profit sharing) and the built-in **Operations Manager** role. No other built-in role. A role the school builds in Settings → Access roles may include it. **Changed 2026-12-03 (§15.2, built v1.230.0: BR-EV-50).** | Main session 2026-12-01 (Q2 a) |
| BR-EV-4 | **Who sees events.** A staff member (an activated sign-in linked to a staff record who hasn't left; as BR-NB-4) sees the **Confirmed**, **Cancelled** and **Completed** events whose audience includes them. No module or function is needed. A sign-in with no staff record sees none (unless it may manage events). **Nobody but managers sees a Planning event** (its month, tentative dates, stage or changes). Managers' notes are never shown to staff (BR-EV-46). | Main session 2026-12-01 (Q3 a); BA, as BR-NB-4. User 2026-12-03 ("No — Planning is managers only"). **Changed 2026-12-03 (user: three statuses, no Postpone; §15.1); built v1.230.0** |
| BR-EV-5 | **What an event holds.** A **title** (required; up to 120 characters); **text** (optional; plain text with line breaks, up to 5,000 characters; web links can be tapped); a **place** (optional; up to 120 characters, e.g. "Hall, Branch A" or an outside venue); a **first day** and **last day** (required; the same day for a one-day event; a Planning event may hold a **month** instead, BR-EV-34); a **start time** and **end time** (optional); a **person in charge** (optional; one current staff member, picked from a searchable list; shown to the audience on the event page); an **audience** (BR-EV-8); a **status** (BR-EV-9); a **stage** (BR-EV-40); **managers' notes** (optional, BR-EV-46); and, when cancelled, a **reason**. The place is optional until Confirm (BR-EV-11). No attachments. If the person in charge later leaves, the event keeps their name, and the edit form flags it ("has left") so a manager can pick someone else; saving with them still there is allowed. | Main session 2026-12-01 (working defaults: several days, optional times, no attachments; person in charge: coordinator 2026-12-01); lengths: BA, as BR-NB-8. **Changed 2026-12-03 (user, Q10, Q11): month and stage built v1.229.0; notes have no screen yet (§16)** |
| BR-EV-6 | **Dates and times.** The last day is on or after the first day. Times are optional: an end time needs a start time; with both, the end is after the start. The times are the same on every day of the event. Dates and times are Malaysia time. With a problem, Save stays off with the reason; what was typed is kept. | BA (house rule: never change what was typed; disabled until valid) |
| BR-EV-7 | **No new event in the past.** A new event, a change of its dates, and Confirm are refused when the first day is before today (Malaysia time). An event that has started and not ended keeps its first day; only its last day, times, place, title, text and audience may change, and the last day can't be before today. A **month** (BR-EV-34) can't be before the current month (Malaysia time). | BA. Month: BA 2026-12-03, built v1.229.0 |
| BR-EV-8 | **Audience, as for notices.** **Everyone**, or one or more **branches**, one or more **departments**, or both (with both, a staff member must match both), as BR-NB-5. Worked out **live**: a new joiner in the audience sees current events, and staff who leave or move drop out. Someone at two branches sees an event once. An audience that matches no current staff member is allowed; the form says so. | Main session 2026-12-01 (Q3 a); `staff-noticeboard.md` BR-NB-5 |
| BR-EV-9 | **Three statuses.** **Planning** (date not confirmed) → **Confirmed** (by Confirm, BR-EV-11) → **Completed** (by itself, the day after the last day, BR-EV-21). There is **no Postponed status and no Postpone**: a Confirmed event whose date, time or place moves **stays Confirmed** and staff are told it changed (BR-EV-13, 47). A Confirmed event never goes back to Planning. A Confirmed event that hasn't ended may be **cancelled** (BR-EV-18); Cancel is an action, not a status in the managers' Upcoming or Planning tabs: a cancelled event is listed only under **Past and cancelled** (BR-EV-31). Cancelled and Completed are final. The words staff see: Confirmed (with Changed when it moved), Cancelled, Ended. | User 2026-12-03 ("only have 3 status, planning (meaning date not confirm), confirmed (then will show in upcoming), completed (will not show in upcoming and planning anymore)"; "there should be no postpone status, just confirmed but date changed"). Replaces the Tentative and Postponed statuses (main session 2026-12-01, Q1 a, Q4 a; user 2026-12-03, Q9). Built v1.230.0 |
| BR-EV-10 | **Planning: managers only.** A new event starts in Planning, with a month or one set of dates (BR-EV-34) that may be changed freely. A Planning event is seen only by managers (BR-EV-2): it isn't on the board or Home, has no reminders, and nobody is told when it's added, changed or deleted. Staff see it only once it's confirmed. | Main session 2026-12-01 (Q1 a). User 2026-12-03 ("Planning is managers only"). **Changed 2026-12-03 (user: three statuses, no Postpone; §15.1); built v1.230.0** |
| BR-EV-11 | **Confirm announces.** Confirming a Planning event makes it **Confirmed**: visible to its audience (board, Home; Past notices once Completed) and tells them (BR-EV-29); reminders start (BR-EV-28); no Changed mark. Confirming needs **exact dates** (a month alone isn't enough), a first day not before today (BR-EV-7), and a **place**. Once Confirmed, the place can be changed but not cleared. | Main session 2026-12-01 (Q1 a). User 2026-12-03 (Q10: "Confirm requires the exact date and place"; the place was optional at Confirm as built). **Changed 2026-12-03 (user: three statuses, no Postpone; §15.1); built v1.230.0** |
| BR-EV-12 | **Clash warning.** When an event is saved or confirmed, the app lists the other **Planning and Confirmed** events **that haven't ended** that share **at least one day** with it **and at least one current staff member** in both audiences (Everyone shares with every audience that has staff). It's a **warning only**: saving and confirming are allowed. The managers' list marks events that clash (BR-EV-31). Cancelled and Completed events never clash, nor does a Planning event whose last day has passed (never confirmed). A **month-only** event clashes with nothing (it has no days). | Main session 2026-12-01 (Q1 a: clash warning); "staff in common": BA; stale Planning events: settled in the build (code review, 2026-12-01); month-only: BA 2026-12-03. **Changed 2026-12-03 (user: three statuses, no Postpone; §15.1); built v1.230.0** |
| BR-EV-13 | **A change that matters is announced.** For a Confirmed event, a change to its **dates, times or place** keeps it **Confirmed**, sends a "Changed" bell to everyone in its audience, marks the event **Changed** showing what it was before (the earlier dates, times and place), and makes it **unread** again for everyone. The latest change is shown; earlier ones are in the history (BR-EV-32). This is also how an event that can't go ahead on its date is moved (BR-EV-47). | Main session 2026-12-01 (Q4 a). User 2026-12-03 ("just confirmed but date changed") |
| BR-EV-14 | **A wording change isn't announced.** For a Confirmed event, a change to only the **title or text** shows at once for everyone; no bell, no Changed mark, not unread again. | BA (a typo fix shouldn't wake everyone; a date change must). Postponed removed 2026-12-03 |
| BR-EV-15 | **A change of audience.** For a Confirmed event, staff who come into the audience (by a change to the event, or by joining or moving) get the event as new: on the board, unread. Staff added by a change to the event get the confirmation bell; staff who come in by joining or moving don't get a bell (as notices). Staff who leave the audience stop seeing it and aren't told. | BA, as BR-NB-5 (live audience) |
| ~~BR-EV-16~~ | ~~**Postpone.**~~ **Withdrawn 2026-12-03** (user: three statuses, no Tentative and no Postpone; §15.1). A Confirmed event that can't go ahead on its date has its date changed (BR-EV-13) or is cancelled (BR-EV-18); see BR-EV-47. | Was: main session 2026-12-01 (Q4 a); architect 2026-12-01 |
| ~~BR-EV-17~~ | ~~**Back on after a postponement.**~~ **Withdrawn 2026-12-03** (user: three statuses, no Tentative and no Postpone; §15.1). No "Back on" bell: a moved date is told with the "Changed" bell (BR-EV-13). | Was: main session 2026-12-01 (Q4 a); BA |
| BR-EV-18 | **Cancel needs a reason.** A Confirmed event that hasn't ended may be **cancelled**, with a **reason** (required; up to 500 characters). Staff in its audience get a bell; it shows **Cancelled** with the reason and is unread again; reminders stop; it leaves Home. A cancelled event can't be changed, confirmed again or deleted. To hold it later, add a new event. A Planning event is deleted, not cancelled (BR-EV-20). Managers find cancelled events only under **Past and cancelled** (BR-EV-31). | Main session 2026-12-01 (Q4 a). User 2026-12-03 (Cancel stays an action). **Changed 2026-12-03 (user: three statuses, no Postpone; §15.1); built v1.230.0** |
| BR-EV-19 | **How long a cancelled event shows.** On the board's current list until the last day it was due to end (Malaysia time); then in Past notices, still marked Cancelled. | BA. Postponed and Tentative removed 2026-12-03 |
| BR-EV-20 | **Only Planning events can be deleted.** Deleting removes a Planning event for good, with nobody told (nobody ever saw it: a Planning event was never confirmed, since nothing goes back from Confirmed to Planning, BR-EV-9). A Confirmed, Cancelled or Completed event can't be deleted; the server refuses, saying why: Confirmed, "Cancel it instead"; Cancelled, "This event was cancelled."; Completed, "This event has ended." | Main session 2026-12-01 (Q8 a); the three reasons: settled in the build (code review, 2026-12-01). **Changed 2026-12-03 (user: three statuses, no Postpone; §15.1); built v1.230.0** |
| BR-EV-21 | **Completed.** A Confirmed event is **Completed** from the day after its last day (Malaysia time), by itself; nobody sets it. It leaves Home, the board's current list and the managers' Upcoming and Planning tabs; it's in staff's **Past notices** (shown as "Ended <date>", readable by its audience as for notices) and in the managers' **Past and cancelled** list. A Completed event can't be changed, except its managers' notes (BR-EV-46). Only a Confirmed event becomes Completed: a Planning event whose date passes stays Planning, flagged (BR-EV-38). | BA, as BR-NB-19 (Show until). **Renamed from "past" 2026-12-03 (user: "completed (will not show in upcoming and planning anymore)"); built v1.230.0** |
| BR-EV-22 | *Changes when `staff-noticeboard.md` §19 and §20 are built (agreed 2026-12-30): the staff member's next 2 upcoming events show in an Upcoming events group, after HR's pinned notices, while Settings → Staff notices → Upcoming events is on (BR-NB-97 to 102, 115); and (§22) **no event shows in Latest**: other upcoming and cancelled events show only under the board's Events filter, Completed ones in Past notices, and an event counts as unread only while in the pinned 2 (BR-NB-138 to 140); Events can no longer be picked for an HR notice (BR-NB-104).* **On the Notices board.** A Confirmed or Cancelled event shows on the board of everyone in its audience as **itself** (not as a notice). It belongs to the built-in **Events** category (BR-EV-25) for the filter. Among the board's items it sorts by the time staff were last told about it (confirmed, changed, cancelled), newest first, in the Latest group (BR-NB-12). Latest shows 15 rows at a time (`staff-noticeboard.md` BR-NB-63, 64). It's never pinned and never asks staff to confirm. The board's Events filter shows events and Events notices together. **Its row looks like a row of Home's Coming up card** (BR-EV-26), not like a notice row. It has a **date tile** (the month over the day of its first day) in place of the Events icon, then the **title**, then the **countdown and its detail**, worded as on Home (BR-EV-27: "Today · 3:00 PM", "Tomorrow · 10:00 AM", "Today · until Fri", "In 12 days · Sat, 9:00 AM"). The unread mark stays. Its status must stay clear on the row, **in words, not colour alone**: **Changed** is marked beside the countdown. **Cancelled** shows that word instead of a countdown, with the old date as "was" and the reason if given; its date tile mustn't read as a date still on. In **Past notices** the row shows the date tile and "Ended <date>" (or Cancelled), with no countdown. The place isn't on the row (it's on the event). Notice rows don't change. | Main session 2026-12-01 (Q5 a). Order and no pin or confirm: BA. Row look: user 2026-12-02 ("should look like Home's Coming up card"); built v1.228.0, §14.1. Status, Past and place: BA. **Postponed and Tentative removed 2026-12-03 (§15.1); built v1.230.0** |
| BR-EV-23 | **Unread.** An event counts in the Notices tab's unread number, and is marked unread, until the staff member opens it. Each change that tells staff (BR-EV-11, 13, 15, 18) makes it unread again. Reminders (BR-EV-28) and stage moves (BR-EV-42) don't. Opening it records that they've seen it (who, when); managers aren't shown a read list. A manager who is in the audience counts as **having seen it** when they confirm or change it themselves (it isn't unread for them). | Main session 2026-12-01 (Q5 a); unread-again and no read list: BA; manager's own change seen: architect 2026-12-01 on the user's standing instruction. Postpone and Tentative removed 2026-12-03 |
| BR-EV-24 | **What staff don't do.** Staff can't reply to, comment on, say they'll attend, or hide an event. | BA, as the board (one-way) |
| BR-EV-25 | **The built-in Events category.** Events become the third **built-in** notice category, known by a marker, not by name (ADR 0020). At the release: if a category named "Events" exists (ignoring capitals and spaces at either end), it gets the marker, keeping its name, icon, colour, place in the list and the notices in it; otherwise an **Events** category is made, with the star icon and a free colour (BR-NB-46; pink if free, else a far-apart hue, never a near-copy, BR-COLOUR-12), at the end of the list. If General or New students was renamed "Events", the new one takes the **first free name** of "Events", "School events", "School events 2", … (ignoring capitals and spaces at either end), so no two categories share a name (BR-NB-45). Rules for it: `staff-noticeboard.md` BR-NB-62 (can't be deleted; may be renamed, recoloured and given another icon; may still be picked for ordinary notices). | Main session 2026-12-01 (Q5 a: fixed built-in Events category; "if one named Events exists it gets the marker, otherwise one is created") |
| BR-EV-26 | *Superseded 2026-12-30, once `staff-noticeboard.md` §19 is built (agreed, not built): the user moved upcoming events to the top of the Notices board ("move this upcoming event to notice … always pin on the board for the upcoming 2 events"), and this card leaves Home (BR-NB-97 to 103). Until then it reads:* **Home: Coming up.** Staff Home has a **Coming up** card listing the staff member's **nearest 3** Confirmed events that haven't ended, soonest first (by first day, then start time, then title). An event on now counts until its last day ends. Each shows its title, date (and start time if set) and a countdown (BR-EV-27); tapping opens it. A Changed event shows the Changed mark. With none, the card isn't shown. The card has a way to see all (the board filtered to Events). On Home it sits **right after School news and before Current focus**. The staff Home order is: identity card, Around school tiles, Pay & growth tiles, Next up, appraisal tasks, onboarding, School news, **Coming up**, Current focus (cards that have nothing to show are left out). | Main session 2026-12-01 (Q6 a); place on Home: **user**, 2026-12-15 ("tiles on top, Next up right under"), built in frontend 981d180 (v1.236.0); was the designer's "after School news, before Next up", 2026-12-01 |
| BR-EV-27 | **Countdown in days.** Counted in calendar days in Malaysia time to the first day: **"In N days"**; **"Tomorrow"** the day before; **"Today"** on the first day; on each later day of a several-day event, **"On now · Day N of M"** (e.g. "On now · Day 2 of 3"). Never hours or minutes. On Home's Coming up card the countdown is followed by a detail: **2 or more days away**, the weekday and the start time if set ("In 12 days · Sat, 9:00 AM"; no time, "In 12 days · Saturday"; several days, "In 12 days · Thu – Sat"); **"Tomorrow" / "Today"**, the start time if set ("Tomorrow · 9:00 AM", "Today · 9:00 AM"), and a several-day event with no time shows "Today · until Sat"; **"On now · Day N of M"** has no detail. | Main session 2026-12-01 (Q6 a: days-based); wording: the designer's, as built 2026-12-01 |
| BR-EV-28 | **Reminders 7 days and 1 day before.** For a Confirmed event, everyone in its audience then gets a bell at **07:00 Malaysia time** on the day **7 days** before the first day, and at 07:00 on the day **before** the first day. A reminder whose day has already passed when the event is confirmed or moved isn't sent (an event confirmed 4 days ahead gets only the 1-day reminder). **No double bell:** a confirmed or changed bell sent on a reminder's own day counts as that day's reminder, so no reminder follows it that day (sent at 07:00 already, the later bell is still sent). Moving the dates moves the reminders; a reminder already sent isn't sent again for the same dates. Cancelled and Planning events get none. | Main session 2026-12-01 (Q7 b); 07:00 and no double bell: architect 2026-12-01 on the user's standing instruction. Postponed, back-on and Tentative removed 2026-12-03 |
| BR-EV-29 | **One bell kind, "School events".** Every event bell is one notification kind, **School events**, in the School group, for staff: confirmed ("School event: <title>, <date>"), changed ("Changed: <title>, now <date>"), cancelled ("Cancelled: <title>") and the reminders ("<title> is in 7 days" / "is tomorrow"). No postponed, back-on or shared bell (removed 2026-12-03). A Planning event never sends one; a stage move (BR-EV-42) sends none. Each opens the event. The manager who made the change isn't told. A staff member may switch the kind off in Settings → Notifications: that stops only the bell; the event still shows on the board and Home, unread. Wording: the designer's. | Main session 2026-12-01 (working default: one bell kind); switch-off: as built for every notification. **Changed 2026-12-03 (user: three statuses, no Postpone; §15.1); built v1.230.0** |
| BR-EV-30 | **No effect on hours, timetable or pay.** An event changes no one's working days or hours, timetable, attendance, overtime, pay or leave, and doesn't stop or warn the Operations Planner. If an event needs staff outside their normal hours or on a rest day, that's arranged outside the app (⚠ Employment Act, §11). | Main session 2026-12-01 (working default) |
| BR-EV-31 | **The managers' list.** On the desktop, at **Operation → Planning → School Events**. Two tabs, each showing **one year** (a year stepper; the page opens on the current year and on **Upcoming**): **Upcoming** (Confirmed events that haven't ended, filed in that year, grouped by month, soonest first; BR-EV-43) and **Planning** (the year's live plan, BR-EV-43). Completed and cancelled events are in neither tab: they're under **Past and cancelled** for the year shown (latest first, 50 at a time, with a way to load more), reached from a row below the tabs that gives their number. An event is filed under the month of its first day, or its month. Each row shows the date (the time under it), the event (its title; its place and a clash mark under it, BR-EV-12), the stage (BR-EV-40) and the countdown ("Starts", BR-EV-44); the Planning tab adds the status. **No person-in-charge or audience column** (both are on the event's page). Each row's actions: **Next stage** (BR-EV-41) and a menu with **Edit** (not for Completed or Cancelled) and **Open event**; the row itself doesn't open. **Changed 2026-12-03 (§15.2, built v1.230.0: BR-EV-53, 54).** | Main session 2026-12-01 (Q6 a: "+ managers' list"); place: designer 2026-12-01; tabs, one year, columns and actions: user 2026-12-03 (with the frontend preview). **Changed 2026-12-03 (user: three statuses, no Postpone; §15.1); built v1.230.0** |
| BR-EV-32 | **History.** Every event keeps a history that can't be edited: added (or copied from, BR-EV-45), each change (who, when, what changed, before and after for month, dates, times, place and audience), confirmed, cancelled (and reason), each stage move (from, to; BR-EV-42), and "notes changed" (who, when; not the text, BR-EV-46). Managers see it. Staff see only the current Changed note (BR-EV-13). | BA, as notices' history. **Changed 2026-12-03 (user: three statuses, no Postpone; §15.1); built v1.230.0** |
| ~~BR-EV-33~~ | ~~**Tentative: the plan, not a promise.**~~ **Withdrawn 2026-12-03** (user: three statuses, no Tentative and no Postpone; §15.1). Staff never see an event before it's confirmed (BR-EV-4, 10). | Was: user 2026-12-03 (Q9) and BA 2026-12-03 |
| BR-EV-34 | **A month or dates.** A Planning event holds either a **month** of a year ("Concert – November 2027") or tentative **dates** (a first and last day, optional times, BR-EV-6). A month-only event has no times and sits in one month. Confirm needs exact dates and a place (BR-EV-11). A month can't be before the current month (BR-EV-7). Confirmed, Cancelled and Completed events always have dates. | User 2026-12-03 (Q10; "planning (meaning date not confirm)"); one month, no times: BA. **Changed 2026-12-03 (user: three statuses, no Postpone; §15.1); built v1.230.0** |
| ~~BR-EV-35~~ | ~~**How a Tentative event looks to staff.**~~ **Withdrawn 2026-12-03** (user: three statuses, no Tentative and no Postpone; §15.1). Staff never see an event before it's confirmed (BR-EV-4, 10). | Was: user 2026-12-03 (Q9) and BA 2026-12-03 |
| ~~BR-EV-36~~ | ~~**Share.**~~ **Withdrawn 2026-12-03** (user: three statuses, no Tentative and no Postpone; §15.1). Staff never see an event before it's confirmed (BR-EV-4, 10). | Was: user 2026-12-03 (Q9) and BA 2026-12-03 |
| ~~BR-EV-37~~ | ~~**Changing a Tentative event.**~~ **Withdrawn 2026-12-03** (user: three statuses, no Tentative and no Postpone; §15.1). Staff never see an event before it's confirmed (BR-EV-4, 10). | Was: user 2026-12-03 (Q9) and BA 2026-12-03 |
| BR-EV-38 | **Not confirmed in time (managers only).** A Planning event is flagged **"Not confirmed in time"** from the day after its month ends (month only) or after its tentative last day (Malaysia time). The flag shows only to managers: in the Planning tab, in its month, and in the Starts column (BR-EV-44). Nothing changes by itself and nobody is told (staff never saw it). It clashes with nothing (BR-EV-12). The manager **moves** it to a month or dates not in the past, **confirms** it with new dates (BR-EV-11), or **deletes** it (BR-EV-20). | BA 2026-12-03. **Simplified 2026-12-03 (Tentative removed; managers-only flag on Planning events: user via the main session); built v1.230.0** |
| BR-EV-39 | **The stage list.** A school-wide, ordered list of **stages**, kept in Settings by anyone who may manage school events (and admins): add, rename, reorder, delete. Starting list, from the user's planning sheet: **Initial planning**, **Program design**, **Student preparation & material readiness**, **Venue preparation**. A name is required, up to 60 characters, unique ignoring capitals and spaces at either end. At least one stage always stays. Deleting a stage that events are on asks which stage they move to, in one step, recorded in each event's history. A rename shows everywhere; the history keeps the name used at the time. **"Completed"** isn't on the list and can't be added (BR-EV-40). **Changed 2026-12-03 (§15.2, built v1.230.0: BR-EV-56).** | User 2026-12-03 (Q11; list from the user's sheet); name rules, at least one, move on delete: BA, as task categories |
| BR-EV-40 | **One current stage, never contradicting the status.** Every Planning and Confirmed event has **one** current stage from the list; a new event starts on the **first** stage. Any stage may be picked, forward or back. A **Completed** event shows **Completed** as its stage, automatically, wherever its stage shows; nobody picks it. A **Cancelled** event shows no stage (its status says it); its last stage stays in the history. The stage of a Completed or cancelled event can't be moved. Otherwise stage and status are independent (a Confirmed event may still be at "Venue preparation"). | User 2026-12-03 (Q11: "Completed" automatic when the event ends); cancelled shows none: BA. **Changed 2026-12-03 (user: three statuses, no Postpone; §15.1); built v1.230.0** |
| BR-EV-41 | **Who moves the stage.** Anyone who may manage school events (and admins), from the managers' list (the **Next stage** button moves it one stage on; any stage may be picked on the event). And the event's **person in charge**, from the event page in their staff app, while the Settings switch **"The person in charge may move the stage"** is on (on by default), once the event is visible to them (Confirmed, not Completed, with them in its audience). The server refuses anyone else. The add / edit form warns quietly when the person in charge isn't in the audience. **Changed 2026-12-03 (§15.2, built v1.230.0: BR-EV-51, 56).** | User 2026-12-03 (Q11: managers and the person in charge; configurable, never hard-coded); switch, default and audience condition: BA; Next stage button: user 2026-12-03 (frontend preview). **Changed 2026-12-03 (user: three statuses, no Postpone; §15.1); built v1.230.0** **Not built: the person in charge's move in the staff app, and the form's warning (§16)** |
| BR-EV-42 | **Staff see the stage, quietly.** Staff in the audience see the current stage on the event page (Confirmed; Completed once ended), read-only; not on the board row or Home. A stage move sends **no bell**, adds no Changed mark and doesn't make the event unread. Every move is in the history (who, when, from, to). | User 2026-12-03 (Q11: read-only, no bell). Tentative and Postponed removed 2026-12-03 **Not built: the staff app shows no stage (§16)** |
| BR-EV-43 | **The two tabs.** **Upcoming** (the default): **Confirmed** events that haven't ended, filed in the year shown; only the months that have events, as headings, in order; soonest first; the countdown ("Starts") is the **first column**; **no status column** (all are Confirmed). With none: "Nothing coming up in <year>". **Planning**: the year's **live plan**: every **Planning** event and every **Confirmed event that hasn't ended**, filed in the year shown, under all **twelve months** in order (a month with none says "Nothing planned"); columns Date · Event · Status · Stage · Starts; a Planning event flagged "Not confirmed in time" stays in its month (BR-EV-38). With none: "Nothing planned for <year>". **Completed and cancelled events leave both tabs** (Past and cancelled, BR-EV-31). Adding an event from the Planning tab starts it as a month in the year shown. Copy plan (BR-EV-45) starts from the managers' list. **Changed 2026-12-03 (§15.2, built v1.230.0: BR-EV-53).** | User 2026-12-03 (two tabs, one year each, opens on this year; Upcoming = Confirmed, by month, countdown first, no Status; Planning by month, twelve months, "Nothing planned"; "completed (will not show in upcoming and planning anymore)"). Confirmed events also in the Planning tab: BA recommendation, as the preview is built (open question 13). Replaces the Year view (BA 2026-12-03). Built v1.230.0, with differences on Event Planning (§16) |
| BR-EV-44 | **The Starts column (countdown).** Dated events: as BR-EV-27 ("In N days", "Tomorrow", "Today", "On now · Day N of M"). Month-only events: **"This month"**, **"Next month"**, **"In N months"** (calendar months, Malaysia time). A Planning event past its month or dates: **"Not confirmed in time"** (BR-EV-38), in words with a warning mark. Under Past and cancelled the column is **Outcome**: "Ended" (Completed) or "Cancelled". | Proposal 2026-12-03 (countdown column); wording: BA, designer may refine. **Changed 2026-12-03 (user: three statuses, no Postpone; §15.1); built v1.230.0** |
| BR-EV-45 | **Copy last year's plan.** A manager copies one year's plan into the **next** year. The app lists that year's events: **ticked** by default, Confirmed and Completed; **unticked**, Planning, Cancelled, and any already copied into the next year (marked so). Each ticked event makes a **new Planning event**: the same title, text, place, audience, person in charge (left empty and flagged if they've left) and managers' notes; the **month** of its first day (or its month), one year on, with no dates or times; the **first** stage. Nobody is told (it's Planning, BR-EV-10); the manager reviews and confirms each when its date and place are fixed. The new event's history says "Copied from <title>, <month year>"; the original is unchanged. | Proposal 2026-12-03, user didn't object; Planning only, month only, what's copied, already-copied guard: BA. **Changed 2026-12-03 (user: three statuses, no Postpone; §15.1)**. **Server built v1.229.0; no screen yet (§16)** |
| BR-EV-46 | **Managers' notes.** Optional plain text on an event (up to 5,000 characters), seen and changed only by anyone who may manage school events (and admins), in any status, including past and cancelled ("what to do better next year"). **Never shown to staff** (the person in charge included, unless they manage events), never in a bell or a staff payload, never sent outside the app (FB-25). **No child's name or personal data, and no staff member's private matters** (⚠ PDPA); the form says so. A change is recorded in the history as "notes changed" (who, when; not the text). Copied with the plan (BR-EV-45); deleted with a Planning event. **Changed 2026-12-03 (§15.2, built v1.230.0: BR-EV-51).** | Proposal 2026-12-03, user didn't object (managers-only, no child data); editable after the event, copied: BA **Server built v1.229.0; no screen yet (§16)** |
| BR-EV-47 | **A Confirmed event whose new date isn't known yet** (haze, flood, an outbreak, the venue lost). There's no Postpone and no way back to Planning (BR-EV-9). The manager either **(a)** keeps a **best-guess date** (and place) and changes it again once the real one is known: it stays Confirmed, and staff are told each time ("Changed" bell, "Was …", unread again, reminders follow; BR-EV-13, 28); or **(b)** **cancels** it with the reason ("Haze: new date to come") and adds a new event, in Planning, to plan the new date (BR-EV-18). The app recommends nothing between the two; the form for a date change and the cancel dialog may say so. | User 2026-12-03 ("no postpone status, just confirmed but date changed"); (a) and (b): BA recommendation, open question 14 |

## 7. Acceptance criteria
| ID | Given / When / Then | Rules |
|---|---|---|
| AC-EV-1 | Given a staff member whose roles include "Manage school events", then they can open the managers' list and add an event; the Operation module opens with it. Given the built-in Principal or Operations Manager role, the same. Given only the Supervisor or Teacher role and not an admin, then there's no managers' list, and adding, changing, confirming, cancelling or deleting sent straight to the server is refused. **Changed by §15.2 (built v1.230.0):** the Supervisor and Operations Manager roles get Upcoming Events only, and only the Principal role (or a role with "Plan school events") adds, changes, confirms, cancels or deletes: AC-EV-46 to 48 replace this. | 2, 3 |
| AC-EV-2 | Given the add form, then Save stays off, with the reason, until there's a title (at most 120 characters) and a first day; a last day before the first, an end time without a start time, an end time not after the start, a first day before today, a place over 120 or text over 5,000 characters each keep what was typed, show the reason and keep Save off. | 5, 6, 7 |
| AC-EV-3 | Given a manager saves a new event, then it's in Planning, and no staff member sees it on the board, Home or Past notices, or gets a bell; the managers' list shows it. When they change its dates and save, then still nobody is told. | 9, 10 |
| AC-EV-4 | Given a Planning event for Branch A on 12 December, and another manager adds a Confirmed event for Everyone on 11 to 13 December, then the form names the first event as a clash and Save still works; both rows in the managers' list show the clash mark. Given the second event is for Branch B only and nobody works at both, then there's no clash. When the second event is cancelled, then neither is marked. Given two Planning events for Everyone on 25 November, never confirmed, then on 1 December neither shows a clash mark in the managers' list, and neither is named as a clash on any form. | 12, 31 |
| AC-EV-5 | Given a Planning event for the Academic department at Branch A, 20 staff in that audience, when a manager confirms it, then the confirmation says 20 staff will be told; on confirm, those 20 get the "School event" bell, see it unread on the board in the Events category and (if among their nearest 3) on Home; the manager who confirmed gets no bell; staff outside the audience see nothing. | 8, 11, 22, 23, 29 |
| AC-EV-6 | Given a Planning event whose first day is now yesterday, when the manager presses Confirm, then it's refused with the reason, and once they move the date to today or later it confirms. | 7, 11 |
| AC-EV-7 | Given a Confirmed event, when a staff member joins Branch A (in its audience), then the event is on their board, unread, with no bell. When a staff member leaves the audience, then it's gone from their board and Home and they're not told. | 8, 15 |
| AC-EV-8 | Given a Confirmed event on 12 December at 9:00 in the Hall, opened by every staff member, when the manager changes it to 13 December, then everyone in the audience gets a "Changed" bell, it's unread again, and the event shows "Changed" with "Was 12 December, 9:00, Hall". Changing only the place does the same. | 13, 23, 29 |
| AC-EV-9 | Given a Confirmed event opened by every staff member, when the manager corrects only a typo in its title or text, then everyone sees the new wording, nobody gets a bell, there's no Changed mark and it isn't unread again. | 14 |
| AC-EV-10 | Given a Confirmed event for Branch A, when the manager adds Branch B to its audience, then staff at Branch B (only) get the confirmation bell and see it unread. When the manager then removes Branch A, then staff only at Branch A no longer see it and aren't told. | 15 |
| ~~AC-EV-11~~ | ~~Postpone~~ **Withdrawn 2026-12-03** (no Postpone). Replaced by AC-EV-41. | ~~16~~ |
| ~~AC-EV-12~~ | ~~Back on after a postponement~~ **Withdrawn 2026-12-03** (no Postpone). A moved date: AC-EV-8, 41. | ~~17~~ |
| AC-EV-13 | Given a Confirmed event, when the manager presses Cancel, then Confirm stays off until a reason is given. On confirm, staff in its audience get a "Cancelled" bell; the board shows Cancelled with the reason, unread again; it's off Home; no reminder follows; the event offers no edit, Confirm or Delete, and a change, confirm or delete sent straight to the server is refused. | 18, 20 |
| AC-EV-14 | Given an event cancelled on 1 December that was due 10 to 12 December, then it's on the board's current list until 12 December ends and in Past notices on 13 December, still marked Cancelled. | 19 |
| AC-EV-15 | Given a Planning event, when a manager deletes it (with the confirmation dialog), then it's gone and nobody is told. Given a Confirmed, Cancelled or Completed event, then no Delete is offered, and a delete sent straight to the server is refused: for a Confirmed event with "Cancel it instead", for a Cancelled one with "This event was cancelled.", for a Completed one with "This event has ended." | 20 |
| AC-EV-16 | Given a Confirmed one-day event on 12 December, then on 12 December it's on the board and Home ("Today"), and on 13 December it's Completed, in Past notices, off Home, and the manager can't change it (refused by the server too). Given a 3-day event 11 to 13 December, then it shows "Today" on 11 December, "On now · Day 2 of 3" on the 12th and "On now · Day 3 of 3" on the 13th, and is in Past notices on the 14th. | 21, 26, 27 |
| AC-EV-17 | Given the board with notices and two events, then each event row shows a date tile (month over day), its title and its countdown with time, not the Events icon and name. It never shows in Pinned or To confirm and has no "I've read this". Given the Events filter, then both events and the Events notices show. The unread number counts each unopened event once. Notice rows look as before. | 22, 23, 24 |
| AC-EV-18 | Given the release starts and an ordinary category named "events " exists with 2 notices in it, then it becomes the built-in Events (same name, icon, colour, place) and its 2 notices stay in it. Given no category named Events (renamed "School events" earlier), then a new built-in **Events** is made at the end of the list with the star and a colour no other notice category has, and "School events" stays an ordinary category. A restart doesn't make a second one. Given no ordinary Events but General renamed "Events", then the new built-in is named "School events". Given that, plus an ordinary category named "school events", then the new built-in is named "School events 2"; no two categories share a name. | 25 |
| AC-EV-19 | *Superseded with BR-EV-26 once `staff-noticeboard.md` §19 is built: the same choice of events and countdowns, pinned on the board after HR's pinned notices, 2 at a time (AC-NB-101, 102).* Given a staff member with 5 Confirmed upcoming events in their audience (on 3, 3, 9, 20 and 30 December; the two on the 3rd at 9:00 and 14:00), and a Planning event, then on 1 December Home's Coming up card shows only the 3rd (9:00), the 3rd (14:00) and the 9th, with "In 2 days", "In 2 days", "In 8 days", each followed by the weekday and start time if set (e.g. "In 2 days · Thu, 9:00 AM"; the 9th, with no time, "In 8 days · Wednesday"). Given also a Confirmed event 11 to 13 December with no time, it reads "In 10 days · Fri – Sun" on 1 December, "Today · until Sun" on the 11th and "On now · Day 2 of 3" (no detail) on the 12th. On 2 December the first two say "Tomorrow · 9:00 AM" and "Tomorrow · 2:00 PM"; on 3 December, "Today · 9:00 AM" and "Today · 2:00 PM". Given no upcoming Confirmed events, the card isn't shown. | 26, 27 |
| AC-EV-20 | Given an event confirmed on 1 December for 20 December, then the audience gets a reminder bell on the morning of 13 December and of 19 December, and none other. Given an event confirmed on 1 December for 4 December, then only the 3 December reminder is sent. Given the 13 December reminder was sent and the event is moved to 27 December, then reminders come on 20 and 26 December. Given it's cancelled before a reminder day, no reminder is sent. Reminders arrive at 07:00 Malaysia time. Given an event confirmed at 10:00 on 13 December for 20 December, then staff get the "School event" bell and no separate 7-day reminder that day; the 19 December reminder still comes. Given the 07:00 reminder was sent on 19 December and the place is changed at 15:00, then the "Changed" bell is sent too. | 28 |
| AC-EV-21 | Given a staff member who switched off "School events" in Settings → Notifications, when an event for them is confirmed, changed or due a reminder, then they get no bell, but it's on their board, unread, and on Home. | 29 |
| AC-EV-22 | Given a Confirmed event, then no staff member's working hours, timetable, pay or leave change, and the Operations Planner shows no warning about it. | 30 |
| AC-EV-23 | Given an event that was added, changed twice (date, then audience) and cancelled, then a manager sees each step in its history with who, when, and the before and after; a staff member sees only the Cancelled status, the reason and the latest Changed note. Nobody can edit the history. | 32, 31 |
| AC-EV-24 | Given the add form, then the person in charge is optional and picked from a searchable list of current staff (staff who have left aren't offered); once confirmed, staff in the audience see the name on the event page. Given the person in charge then leaves, then the event still shows their name, and the edit form flags them as having left; saving without changing them is allowed. | 5 |
| ~~AC-EV-25~~ | ~~Dates changed while Postponed~~ **Withdrawn 2026-12-03** (no Postpone). | ~~16, 17, 18~~ |
| AC-EV-27 | Given a Confirmed event today at 3:00 PM, another tomorrow at 10:00 AM, and a 3-day event from today with no time ending Friday, then their board rows read "Today · 3:00 PM", "Tomorrow · 10:00 AM" and "Today · until Fri", each under a date tile with its first day. Given a Changed event, then its row says Changed. Given a Cancelled event, then its row says Cancelled in words, with the old date as "was", the reason, and no countdown. In Past notices, an ended event's row shows its date tile and "Ended <date>". | 22, 27 |
| AC-EV-26 | Given a manager who is in an event's audience, when they confirm it or change its date themselves, then it isn't unread on their own board and they get no bell; everyone else in the audience sees it unread. | 23, 29 |
| ~~AC-EV-28~~ | ~~Share a month-only event (Tentative)~~ **Withdrawn 2026-12-03** (no Tentative, no Share). Replaced by AC-EV-42. | ~~33 to 36~~ |
| ~~AC-EV-29~~ | ~~Share plan, one bell~~ **Withdrawn 2026-12-03** (no Share). | ~~36~~ |
| ~~AC-EV-30~~ | ~~Changing a Tentative event~~ **Withdrawn 2026-12-03** (no Tentative). Changing a Planning event tells nobody: AC-EV-3. | ~~37~~ |
| AC-EV-31 | Given a Planning month-only event, then Confirm stays off with the reason that exact dates are needed; given dates but no place, Confirm stays off asking for the place (a change from v1.228.0); given dates not before today and a place, then on Confirm it's Confirmed, staff get the "School event" bell, it's unread, on Home if among their nearest 3, reminders are set, and there's no Changed mark. Given a Confirmed event, then its place can be changed but not cleared. **Changed 2026-12-03** (§15.1) | 11, 28, 34 |
| AC-EV-32 | Given a Confirmed event, then there's no Postpone and no "back to Planning": a postpone, or a change of status to Planning, sent straight to the server is refused, and a delete is refused with "Cancel it instead". Given a Planning event, then Delete is offered and Cancel isn't. **Changed 2026-12-03** (§15.1) | 9, 18, 20 |
| ~~AC-EV-33~~ | ~~A Tentative month that passes~~ **Withdrawn 2026-12-03** (no Tentative). Replaced by AC-EV-43. | ~~38~~ |
| AC-EV-34 | Given a Confirmed event on 14 November for Everyone and a Planning event on 14 November for Branch A (with staff), then each names the other as a clash. Given a Planning event held as November only, then it's named as a clash with nothing, and nothing clashes with it. Given a Planning event flagged "Not confirmed in time", then it clashes with nothing. **Changed 2026-12-03** (§15.1) | 12, 38 |
| AC-EV-35 | Given a new school, then Settings lists the stages Initial planning, Program design, Student preparation & material readiness, Venue preparation, in that order, and "Completed" isn't among them and can't be added. Given one stage left, then it can't be deleted. Given a stage named "Venue preparation", then adding " venue preparation " is refused. Given 3 events on "Program design", when it's deleted, then the manager picks the stage they move to, in one step, and each event's history records the move. Given someone without "Manage school events" who isn't an admin, then the stage list can't be changed (refused by the server too). | 39 |
| AC-EV-36 | Given a new event, then it's on the first stage. Given a Confirmed event at "Venue preparation" whose last day has passed, then managers and staff see the stage as **Completed**, and moving its stage is refused. Given a cancelled event, then no stage is shown anywhere, its history still shows its last stage, and moving its stage is refused. A manager may move a Planning event from "Venue preparation" back to "Program design". Given a Planning event at "Initial planning", when a manager presses Next stage on its row, then it's at "Program design". **Changed 2026-12-03** (§15.1) *The staff part isn't built (§16).* | 40, 41 |
| AC-EV-37 | Given a Confirmed event whose person in charge is in its audience, and the switch "The person in charge may move the stage" is on, then on their staff app's event page they can move its stage; everyone else in the audience sees the new stage read-only, with no bell, no Changed mark, and not unread again; the history records who, when, from and to. Given the switch off, then the person in charge sees the stage read-only and a move sent straight to the server is refused. Given a staff member who is neither a manager nor the person in charge, then a move is refused. Given a Planning event, then the person in charge can't see or move it. *Not built: no staff-app screen (§16).* | 41, 42 |
| AC-EV-38 | Given 2027 holds a Confirmed event on 12 December, a Planning "March" event, a Planning event on 20 June, and a Cancelled one in July, then on 3 December 2026 the **Planning** tab for 2027 shows all twelve months in order: March (the month-only event, Starts "In 3 months"), June ("In 199 days"), December ("In 374 days"), with the status of each (Planning or Confirmed) and its stage; every other month says "Nothing planned", July included (the cancelled event isn't in the tab). Given a Completed event in 2026, then it isn't in the 2026 Planning tab. A month-only event this month reads "This month"; next month, "Next month". There's no person-in-charge or audience column; the row itself doesn't open, and its menu offers Edit and Open event. **Changed 2026-12-03** (§15.1) *As built, Event Planning differs (§16).* | 31, 43, 44 |
| AC-EV-39 | Given 2026 holds a Completed "Concert" on 12 to 13 November with notes, a Confirmed "Sports day" on 20 December, a Planning "Prize day" held as October, and a Cancelled "Open day", when a manager copies the 2026 plan into 2027, then Concert and Sports day are ticked and Prize day and Open day aren't; on copy, there are Planning events "Concert", November 2027, and "Sports day", December 2027, month only, on the first stage, with the same audience, place and notes, and nobody is told. Given the Concert's person in charge has left, then the copy has no person in charge and is flagged. When the manager opens Copy plan for 2026 again, then both are shown as already copied and unticked. **Changed 2026-12-03** (§15.1) *Not built: no screen (§16).* | 45 |
| AC-EV-40 | Given an event with managers' notes, then managers see and change them in any status (a past one included), and the history shows "notes changed" with who and when but not the text. Given a staff member in its audience (its person in charge included, without "Manage school events"), then the notes aren't on the event page, the board, Home or a bell, and aren't in anything the server sends to their app. When a Planning event with notes is deleted, then its notes are gone. *The managers' part isn't built: no screen. The server never sends notes to staff (§16).* | 4, 32, 46 |
| AC-EV-41 | Given a Confirmed event on 12 December opened by every staff member, when haze forces it and the manager changes it to a best-guess 9 January, then it **stays Confirmed**; everyone in the audience gets a "Changed" bell, it shows Changed "Was 12 December", it's unread again, and the reminders follow 9 January. When the manager later changes it to 16 January, then staff are told again the same way. When instead the manager cancels it with the reason "Haze: new date to come", then staff get the "Cancelled" bell, and a new event for the new date starts in Planning, unseen by staff. There's no Postpone button anywhere. | 9, 13, 18, 28, 47 |
| AC-EV-42 | Given a Planning event "Concert" for Everyone held as November 2027 only, then no staff member sees it on the board, Home, Past notices or the event page (opened by its address, it's refused), nobody gets a bell, and no reminder is ever sent; its person in charge, without "Manage school events", can't see it or move its stage. A manager sees it in the 2027 Planning tab under November and not in Upcoming. | 4, 10, 28, 41, 43 |
| AC-EV-43 | Given a Planning event held as November 2026, then on 30 November it isn't flagged and on 1 December the Planning tab for 2026 shows it under November as "Not confirmed in time", with nobody told and no change to its status. Given a Planning event with tentative dates 20 to 21 November, then it's flagged on 22 November. When the manager moves the first to January 2027, then the flag goes and it's in the 2027 Planning tab under January. Staff see nothing at any point. | 12, 38, 44 |
| AC-EV-44 | Given on 3 December 2026 a Confirmed event on 20 December 2026, another on 15 January 2027, a Planning event on 18 December 2026 and a Completed event of 1 December 2026, then the page opens on **Upcoming** for **2026**, showing only December, with the 20 December event and Starts "In 17 days" as the first column, and no Status column. Stepping to 2027 shows January with the 15 January event. The Planning and Completed events aren't in Upcoming. Given no Confirmed events left in a year, then Upcoming says "Nothing coming up in <year>". | 31, 43, 44 |
| AC-EV-45 | Given 2026 holds a Confirmed one-day event on 1 December 2026 and a cancelled event due 18 December 2026, then on 2 December the first is **Completed** without anyone doing anything: it's gone from Upcoming and Planning, it's under **Past and cancelled** (2026) with Outcome "Ended", and staff see it in Past notices as "Ended 1 December"; the cancelled event is under Past and cancelled with Outcome "Cancelled" and in neither tab. The row below the tabs gives the number in Past and cancelled for the year shown. | 9, 18, 21, 31, 44 |

## 8. Data, privacy and audit
- **What's recorded:** the event (BR-EV-5), its audience, status and reasons; the person in charge (a staff member's name
  only, shown to the event's audience; a work role, not private data); who made each change and when (BR-EV-32);
  who has opened it (for unread only, BR-EV-23); the reminders sent.
- **No personal data about children.** Like notices (BR-NB-26), a title or text must not name a child or a staff member's
  private matter. The form says so. Field-trip consents, health needs on the day and photos belong elsewhere (FB-22, FB-24).
- **Who sees what:** staff see only events for them, and only once confirmed (never in Planning); managers see everything,
  including Planning events, managers' notes and history; nobody sees who has opened an event (no read list).
- **Managers' notes** (BR-EV-46, 2026-12-03): managers only, never to staff or outside the app. The form reminds the writer:
  no child's name or personal data, no staff member's private matters (⚠ PDPA 2010: collect the minimum, use for the
  purpose; JPDP guidance to confirm if the school wants notes kept for a set time). Kept with the event; the history records
  that they changed, not their text.
- **Retention:** events, their history and seen records are kept as the school's record, as past notices are (no end set;
  say if you want one). Bells are cleared after 180 days, as every notification.
- **Audit:** the history (BR-EV-32) is the audit; it can't be edited. A Planning event deleted leaves nothing.

## 9. Notifications and reports
- **Bells:** one kind, "School events" (BR-EV-29): confirmed, changed, cancelled, 7-day and 1-day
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
- **Haze, flood, outbreak:** change the date (a best guess if the new one isn't known; staff told each time) or Cancel (with the reason) and add a new event later (BR-EV-47; no Postpone since 2026-12-03). A closure itself is a Holidays & closures
  notice.
- **A manager loses the function** while an event is Planning: it stays; another manager or an admin can confirm or delete it.
- **Everyone in the audience leaves:** the event stays, told to nobody; the form says the audience matches no staff.
- **A long Planning list:** a Planning event whose month or dates pass stays in the Planning tab, flagged "Not confirmed in
  time" (BR-EV-38); it can't be confirmed until moved, and may be deleted. It clashes with nothing (BR-EV-12).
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
  Home order School news → Coming up → Next up (BR-EV-26; replaced by the user's order on 2026-12-15, with Next up under the
  tiles and Coming up after School news); the staff event page lives under Notices (UC-EV-7); the managers'
  page is Operation → Planning → School Events (BR-EV-31).

**Decided by the user 2026-12-03 (yearly event planning, §15; all the BA's recommendations):**

| # | Question | Decision |
|---|---|---|
| 9 | Placeholders staff can see? | A new **Tentative** status between Planning and Confirmed: on the board as "Date to be confirmed", no reminders, not on Home; Confirm bells and starts reminders as today; Planning stays private → BR-EV-4, 9, 10, 33, 35 |
| 10 | What a placeholder holds | A **month** only, or a tentative date; Confirm needs the exact date and the place → BR-EV-11, 34 |
| 11 | Stages | One current stage per event from a school-wide list in Settings (starting list from the user's sheet); Completed automatic when the event ends; managers and the person in charge move it (configurable); staff see it read-only, no bell; each move in the history; a per-stage job checklist stays FB-21 → BR-EV-39 to 42 |
| 12 | Google Calendar | Backlog: one-way push of Tentative (marked "(TBC)") and Confirmed, never Planning → FB-25 |
| — | Proposed by the BA, user didn't object | Year view by month with a countdown (BR-EV-43, 44); Copy last year's plan (BR-EV-45); Share plan with one bell (BR-EV-36); managers-only notes, no child data (BR-EV-46). Out: class / age-group audiences, parent-facing (FB-22), field-trip safety (FB-24), holidays (FB-23) |

**Settled by the BA 2026-12-03** (the user may change them): a Tentative event moved shows Changed and is unread again, with
no bell (BR-EV-37); a month-only tile shows the month and "TBC", no countdown (BR-EV-35); clash warnings include Tentative
events with dates, never month-only ones (BR-EV-12); a Tentative month that passes unconfirmed leaves staff's board and is
flagged to managers, nothing changes by itself (BR-EV-38); no way back from Tentative to Planning, and no delete (BR-EV-9,
20, 33); copies are made in Planning, month only (BR-EV-45); one bell per Share, counting each person's events (BR-EV-36);
a Cancelled event shows no stage (BR-EV-40); the person in charge moves the stage only while in the audience, behind a
Settings switch that starts on (BR-EV-41); notes can be changed after the event and are copied (BR-EV-46).

**Superseded by the user 2026-12-03 (§15.1):** question 9 (Tentative) and the BA's Tentative and Share defaults above are
withdrawn; question 4's "Postpone allowed" is withdrawn (a moved date stays Confirmed), and with it the 2026-12-01
defaults for Postponed events (optional postpone reason, dates hidden while Postponed, always cancellable); question 12's "(TBC)" push of
Tentative events is gone (FB-25 pushes Confirmed only). Questions 10, 11 and the rest stand.

| # | Question | Decision |
|---|---|---|
| 13 | Planning tab: Planning events only, or Planning and Confirmed? | **Open** (BA recommends, and the preview shows, Planning + Confirmed not ended: the year's whole live plan in one place; Completed and cancelled leave it, as the user said) → BR-EV-43 |
| 14 | A Confirmed event whose new date isn't known yet | **Open** (BA recommends: keep a best-guess date and change it later, staff told each time, or cancel with the reason and add a new event; no "date to be announced" state) → BR-EV-47 |

**Questions on the two pages (§15.2), answered by the user 2026-12-03:**

| # | Question | Options | Recommendation | Answer |
|---|---|---|---|---|
| 15 | The two functions | (a) "Plan school events" and "Track upcoming school events", Plan includes Track; (b) the same two, independent (a planner without Track can't see Upcoming); (c) keep "Manage school events" for planning and add only the tracking one | **(a)** → BR-EV-48, 49 | **(a), Plan includes Track** (user, 2026-12-03) |
| 16 | Who gets them by default | Principal: both. Supervisor: Track. Operations Manager: (a) Track only; (b) both, as built. HR Manager, HR Director, Finance Manager, Team Lead: (c) none; (d) Track | **(a) and (c)**: "only principal" plans; other managers are given Track through a school-built role if needed → BR-EV-50 | **(a) and (c)** (user, 2026-12-03) |
| 17 | What a tracker may do | (a) see, move the stage, notes; no Edit, date change or Cancel; (b) also change wording, times and place (staff told of times and place), but not dates or Cancel; (c) everything except add, Confirm, Delete and Copy plan (as built, minus planning) | **(a)**: anything that changes what staff were told stays with planners → BR-EV-51 | **(a)** (user, 2026-12-03) |
| 18 | A tracker's view of notes and history | Notes: (a) read and change; (b) read only; (c) hidden. History: (d) the whole history once confirmed; (e) only from Confirm on | **(a) and (d)** → BR-EV-51, 52 | **(a) and (d)** (user, 2026-12-03) |
| 19 | Branch scope for trackers | (a) every Confirmed event, school-wide; (b) only events whose audience includes their own branches | **(a)**: events are few and already told to staff; branch scoping can come later → BR-EV-51 | **(a), school-wide** (user, 2026-12-03) |
| 20 | Page names, menu, a link without access | (a) "Event Planning" and "Upcoming Events" in Operation → Planning; No access page; (b) one menu item "School Events" opening whichever page they may see, the other as a tab only for planners | **(a)** → BR-EV-53 to 55 | **(a): "Event Planning" and "Upcoming Events"; No access page** (user, 2026-12-03) |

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
- **Home:** `pages/TeacherHomePage.tsx`, the Coming up card between `teacherHome/SchoolNewsCard.tsx` and `NextUpCard.tsx` (the Next up card removed on dev 2026-12-31).
- **Routes (designer):** staff event page `/teachers/:id/notices/events/:id` (under Notices, so the Notices tab stays lit);
  managers' page under Operation → Planning → School Events.
- **Audience:** reuse the notices' live audience (decision 0018), not a copy.
- **Reminders:** need a daily job that survives a restart and never sends twice (§10); the architect's design.
- **Yearly planning (§15; built v1.229.0, the notes below were the plan):** `firstDay` / `lastDay` are `NOT NULL` today, so a month-only event needs a design
  (the architect's call). Today Confirm accepts no place (BR-EV-11 changes that). Stages need a school-wide list, a current
  stage on the event and a Settings switch for the person in charge; the stage move is the **first write from the staff app**
  for events (a new endpoint, `securityPolicy.ts`). "Not confirmed in time" (BR-EV-38) is worked out on read, like
  Completed. Notes must be left out of every staff payload (`schoolEvents.service.ts` board and event page). The stage list
  is designed so a per-stage job checklist (FB-21) can hang under each stage later.
- **Statuses simplified (§15.1; built v1.230.0, the notes below were the plan):** `SchoolEvent.status` today is `PLANNING, CONFIRMED, POSTPONED, CANCELLED` plus an
  uncommitted `TENTATIVE`; the business needs only Planning, Confirmed and Cancelled stored (Completed is worked out from the
  last day). The postpone endpoint, the "postponed" and "back on" bells, the share endpoint and bell, and Tentative logic in
  `schoolEvents.logic.ts` (`share`, `postpone` actions, `OVERDUE` / `TENTATIVE` / `POSTPONED` phases, `onBoard`) come out.
  **Dev data (2026-12-03): 1 Postponed and 4 Tentative events**; not on test or production. How existing rows move (e.g.
  Postponed → Confirmed keeping its dates, Tentative → Planning) is the architect's call. *Corrected 2026-12-03 (architect): Postponed was on the test site (v1.225.0 to v1.228.0); the migration moves test-site events too, §15.1.*
- **Two pages (§15.2; built v1.230.0, the notes below were the plan):** before it, every manager route (`routes/schoolEvents.routes.ts`, `schoolEventStages.routes.ts`)
  and the Settings key `school_events_in_charge_moves_stage` (`constants/settingKeyAccess.ts`) is gated on the one function
  `OPERATION_EVENTS_MANAGE`; the built-in `OPERATIONS_MANAGER` role carries it (`constants/accessRoles.ts`), `SUPERVISOR`
  doesn't. The split needs: the list endpoint (`GET /?view=`) to serve upcoming / past to trackers and the year plan only
  to planners; `GET /:id` and `/:id/history` to refuse a Planning event to a tracker; `/:id/stage` to accept trackers;
  `/check`, `/staff`, `/copy-plan`, add, edit, confirm, cancel, delete to stay planner-only; stage list readable by
  trackers, writable by planners; the clash marks on rows filtered for trackers (BR-EV-52). Whether
  `OPERATION_EVENTS_MANAGE` becomes the planning key (nobody loses access) or both keys are new is the architect's call:
  the feature isn't on test or production, and the dev database had **no access-role assignments** on 2026-12-03.
  Frontend: `App.tsx` routes (`RequireView`, which sends to `/no-access`), `Navbar.tsx` (`canManageEvents`),
  `SchoolEventsPage.tsx` (the tab switch, `?view=planning`), `SchoolEventDetailPage.tsx` (actions by function).
  `tests/securityPolicy.ts` lists each route's gate.

## 14. As built (2026-12-01)
Server and screens v1.225.0 (Events built-in category, event tables and rules), v1.226.0 (server endpoints and bells;
managers' pages), v1.227.0 (staff screens); on production since 2026-12-08 (with v1.233.1). Design: ADR 0022, 0023.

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

**Changed since (§15.1, v1.230.0):** the Postponed row and tile look are gone; there's no Postponed event any more.

## 15. Yearly event planning (agreed 2026-12-03; built v1.229.0 to v1.231.0 except §16; statuses simplified, §15.1)
**Need.** The school plans its year on a sheet: each event with a rough month ("Concert – November"), the stage its
preparation has reached, and who's leading it. Each year the sheet is rebuilt by hand from the last.

**Goal.** One place for the year's plan: rough months while the date isn't confirmed, each event's stage visible, the next
year started from this one, and nothing shown to staff until it's confirmed.

**How we'll know it works:** the year's plan is in KinderCore, not a sheet; managers see the whole year's live plan on one
tab; no event is confirmed without an exact date and place.

**Rules:** BR-EV-34, 38 to 47, and the changes marked 2026-12-03 in BR-EV-4, 5, 7, 9 to 14, 18 to 23, 28, 29, 31, 32
(BR-EV-16, 17, 33, 35 to 37 withdrawn). **Acceptance criteria:** AC-EV-31, 32, 34 to 45 (AC-EV-11, 12, 25, 28 to 30, 33
withdrawn). **Decisions:** §12, questions 9 to 14.

### User stories
- As someone who manages events, I want to put the year's events in by month, so the plan exists before the dates do.
- As someone who manages events, I want one tab with the year's live plan by month, and one with only what's confirmed and
  coming up, so I see both the plan and what staff have been told.
- As the person in charge of an event, I want to move its stage as the preparation goes, so managers see progress without asking.
- As someone who manages events, I want to start next year's plan from this year's, with my notes, so nothing is forgotten.

### UC-EV-8 Plan the year
Actor: anyone who may manage school events. Desktop, the managers' list, **Planning** tab.
1. They step to the year. Its twelve months show, each with its Planning and Confirmed events (or "Nothing planned"), with
   date, event, status, stage and Starts (BR-EV-43, 44).
2. They add events holding a month ("November") or tentative dates (BR-EV-34); each starts in Planning on the first stage
   (BR-EV-10, 40). Nobody is told. Managers' notes are optional (BR-EV-46).
3. Once the exact date and place are fixed, they press **Confirm** (UC-EV-2; BR-EV-11): staff get the bell, the event is in
   Upcoming, reminders start.
*Alt:* they copy last year's plan instead (UC-EV-9), then adjust.
*Alt:* the month or dates pass unconfirmed → flagged "Not confirmed in time" to managers only (BR-EV-38); move, confirm or delete.

### UC-EV-9 Copy last year's plan
1. They press **Copy plan into <next year>**. The list shows that year's events, ticked as BR-EV-45.
2. They untick or tick and confirm. New Planning events appear in the next year, month only, first stage; nobody is told.
*Alt:* an event already copied is marked and unticked; ticking it again makes a second copy (allowed).

### ~~UC-EV-10 Share the plan~~ — withdrawn 2026-12-03 (no Share, §15.1)
### ~~UC-EV-11 Firm up a Tentative event~~ — withdrawn 2026-12-03 (no Tentative; a Planning event is confirmed, UC-EV-8 step 3)

### UC-EV-12 Move the stage
Actor: a manager (desktop: **Next stage** on the row, or any stage on the event), or the event's person in charge (staff
app, Confirmed events only, while the Settings switch is on; BR-EV-41).
1. They move the stage. Staff in the audience of a Confirmed event see it on the event page; nobody is told (BR-EV-42).
2. When the event ends, it's Completed and shows Completed as its stage by itself (BR-EV-21, 40).

### Edge cases
- **Classes or age groups** (an N1 graduation): no class audience yet; put the class in the title and pick the branch.
- **An event crossing the year end** (30 December to 2 January): filed under the month and year of its first day.
- **December and the January intake:** Upcoming shows one year, so in December a Confirmed event in January is under next
  year (step forward). Accepted by the user's design; the designer may decide whether the Upcoming tab hints at it.
- **A Planning event left from last year:** it's flagged "Not confirmed in time" only in last year's Planning tab, so a
  manager who stays on the current year may not see it. Risk noted; the user may want a count on the current year (raise
  if it bites).
- **A copied event whose month is now past** (copying late): it's made anyway in Planning and shows "Not confirmed in time"
  to managers; it can't be confirmed until moved (BR-EV-7, 38).
- **The person in charge is not in the audience:** the form warns; they can't see the event in their staff app, so they
  can't move its stage (BR-EV-41).
- **Public and state holidays** (⚠ differ by state): no warning when a tentative month or date falls on one, until FB-23.

### 15.1 Statuses simplified (agreed 2026-12-03 by the user; built v1.230.0)
**What the user said (2026-12-03):** "for the event, i think only have 3 status, planning (meaning date not confirm),
confirmed (then will show in upcoming), completed (will not show in upcoming and planning anymore)". Asked whether staff
should see a Planning event so they can prepare: "No — Planning is managers only". Then: "there should be no postpone
status, just confirmed but date changed".

| | Before (agreed earlier 2026-12-03 / built) | Now |
|---|---|---|
| Statuses | Planning, Tentative, Confirmed, Postponed, Cancelled; past | **Planning → Confirmed → Completed** (automatic); Cancel an action, listed under Past and cancelled (BR-EV-9) |
| Staff seeing the plan early | Tentative, by Share / Share plan, "Date to be confirmed" | **Never**: Planning is managers only (BR-EV-4, 10). BR-EV-33, 35, 36, 37 withdrawn |
| A date that can't go ahead | Postpone (staff told, "Back on" later) | **Change the date**: stays Confirmed, "Changed" bell, "Was …" (BR-EV-13); new date unknown → best guess or cancel (BR-EV-47). BR-EV-16, 17 withdrawn |
| Overdue | Tentative left staff's board; flagged | Planning event flagged "Not confirmed in time", **managers only**; nothing else changes (BR-EV-38) |
| Managers' list | Upcoming / Year / Past views | **Upcoming** and **Planning** tabs, one year each, plus Past and cancelled (BR-EV-31, 43, 44) |
| Copy plan | Confirmed and Tentative ticked | Confirmed and Completed ticked; copies land in Planning (BR-EV-45) |

**What this costs (said plainly):** staff no longer see the year's shape before dates are confirmed, so they can't plan leave
or start preparing for an unconfirmed event from the app; the school tells them some other way if it wants to. And a date
that moves twice tells staff twice (a best guess, then the real date).

**Built (v1.230.0):** Postponed (status, Postpone, the "Postponed" and "Back on" bells, the
board row's Postponed look in §14.1), Tentative and Share are out. **Dev data migrated:** Tentative events became
**Planning**; Postponed events became **Cancelled**, keeping their postpone reason as the cancel reason (none: "Postponed —
new date to come."), and stay on the board's current list until the later of the migration day and the last day staff were
told (then Past notices). Postponed was released to the test site (v1.225.0 to v1.228.0), so the migration moves real
test-site events; production (v1.224.0) never had events.

### 15.2 Two pages: Event Planning and Upcoming Events (agreed 2026-12-03 by the user; built v1.230.0)
**What the user said (2026-12-03):** "i want to split it into 2 page, 1 is for planning 1 is for upcoming. only principal can
access to planning, and supervisor or other manager can access to upcoming".

**Need behind it.** Planning is the Principal's thinking: rough months, dates not yet agreed with the hall or the branches,
notes. It shouldn't be seen by everyone who helps run events. Upcoming is what staff have already been told, and the people
who run the branches need it to get ready on time (rehearsals, costumes, venue) and to push each event's stage along.

**Goal.** Those who plan see and decide everything; those who help run events see only Confirmed events and their
progress, and can move the stage, without being able to change what staff were told.

**How we'll know it works:** a Supervisor can follow every confirmed event and its stage without asking the Principal; no
one without the planning function ever sees a Planning event; every announcement to staff (confirm, change, cancel) is made
by someone with the planning function.

**Not "only the Principal" by title.** Who may plan is an access function, given through access roles; the built-in
Principal role carries it by default (ADR 0002; the house rule: configurable, never hard-coded).

**Rules** (questions 15 to 20 answered by the user 2026-12-03, each as the BA recommended; BR-EV-58 from the designer's
spec, agreed by the user the same day):

| ID | Rule | Source |
|---|---|---|
| BR-EV-48 | **Two access functions** (Operation module; a role with either also opens the Operation module): **"Plan school events"**: "Plan the year's school events: add them by month or date, confirm them to staff, change, cancel or delete them, copy a year's plan, and keep the stage list. Includes Track upcoming school events." **"Track upcoming school events"**: "See the confirmed school events, coming up and past, move their stage as preparation goes, and read their history and managers' notes. Never sees events still in planning." They replace **"Manage school events"** (BR-EV-2). Admins have both. | User 2026-12-03 (two pages, two levels of access); labels and descriptions: BA; user 2026-12-03 (Q15 a) |
| BR-EV-49 | **Planning includes tracking.** Anyone who may plan school events may also do everything tracking allows, even if their roles don't list "Track upcoming school events" separately. A role may hold Track without Plan. | BA; user 2026-12-03 (Q15 a) |
| BR-EV-50 | **Who has them by default.** **Principal** role: both (as every function but publishing profit sharing). **Supervisor** role: Track. **Operations Manager** role: Track (it loses planning, which it holds as built: a change to BR-EV-3). No other built-in role. A role the school builds in Settings → Access roles may include either. | User 2026-12-03 ("only principal… planning", "supervisor or other manager… upcoming"); Operations Manager Track only, HR, Finance and Team Lead roles none: user 2026-12-03 (Q16 a, c) |
| BR-EV-51 | **What tracking allows.** Open **Upcoming Events** (BR-EV-53); open the desktop page of a Confirmed, Completed or cancelled event; **move the stage** of a Confirmed event that hasn't ended (Next stage on the row, or any stage on the event); read its **history**; read and change its **managers' notes** (BR-EV-46). Nothing else: no add, Edit (any field, wording included), date change, Confirm, Cancel, Delete, Copy plan, stage list or Settings switch. The server refuses these from anyone who may only track. | User 2026-12-03 (Q17 a: view, move stage, notes; no edit, date change or cancel; Q18 a: notes read and change; Q19 a: school-wide, not by branch) |
| BR-EV-52 | **Planning events stay with planners.** Someone who may only track never sees a **Planning** event anywhere: not on either page, not in a count, not as a clash, not opened by its address (refused without saying its title, as for staff, AC-EV-42). On Upcoming Events their clash mark (BR-EV-12) counts only **Confirmed** events. When an event is confirmed, its history before confirming (month, tentative dates, earlier stages) becomes visible to them with the rest. | User 2026-12-03 ("only principal can access to planning"); clash: BA; whole history once confirmed: user 2026-12-03 (Q18 d) |
| BR-EV-53 | **Two pages in place of the two tabs** (changes BR-EV-31, 43; their content rules stand). **Event Planning** (Plan only): the Planning tab as it is: the year's twelve months, Planning and Confirmed-not-ended events (open question 13), Status, Set date and Confirm (pop-ups, BR-EV-58) on **Planning** rows only (a **Confirmed** row shows only its ⋯ menu), Add event, Copy plan, Delete. **Upcoming Events** (Track or Plan): the Upcoming tab as it is: Confirmed events not ended, by month, countdown first, the stage with Next stage, Show cancelled, and **Past and cancelled** for the year. Each page has its own year stepper and opens on the current year. Each row's menu shows only what the person may do: Open event for everyone; Edit and Cancel event only for those who may plan. | User 2026-12-03 ("split it into 2 page"); one page per tab, menu by function: BA |
| BR-EV-54 | **Menu.** Both pages sit in **Operation → Planning**, beside the Planner, as **"Event Planning"** and **"Upcoming Events"** (replacing "School Events"). Each link shows only to those who may open it; someone who may open neither sees neither. Order and icons: the designer's. | User 2026-12-03 (Q20 a) |
| BR-EV-55 | **A link without access.** Opening Event Planning, the add form or an event's edit form without the planning function shows the app's **No access** page. Opening the desktop page of a Planning event with only Track shows that the event isn't available, without its title (BR-EV-52). Without either function, every events page shows No access, as today. | User 2026-12-03 (Q20 a: the app's usual No access page) |
| BR-EV-56 | **Settings follow planning.** The stage list (BR-EV-39) and the switch "The person in charge may move the stage" (BR-EV-41) are kept by those who may plan (and admins). Those who may only track see the stage names (to move a stage) but can't change the list or the switch. | BA, agreed with §15.2 2026-12-03 (changes BR-EV-39, 41: "anyone who may manage school events") |
| BR-EV-57 | **Staff side unchanged.** The staff app, the Notices board, Home's Coming up, the bells, reminders and the person in charge's stage move (BR-EV-41) don't change. Someone with either function who opens an event from their own staff app sees the staff view (§14). The desktop event page shows only the actions the person may do (BR-EV-51). | BA |
| BR-EV-58 | **Working on a Planning event (Event Planning).** **Set date** opens a **pop-up** asking only *when*: a month, or exact dates (first and last day) with an optional start and end time (BR-EV-6, 34); nobody is told. **Confirm** opens **one pop-up** asking for what Confirm still needs (exact dates and a place, BR-EV-11) and showing the audience, how many staff will be told and any clash; **one press** saves and confirms (staff told, BR-EV-29), with **no second dialog**. **Edit** on a Planning event opens the **full form**: title required; place, person in charge, text, audience, dates or a month all optional (a month still allowed); nobody is told. On Event Planning a **month-only** event's Date column reads **"No date yet"** (its Starts column stays as BR-EV-44). A **Confirmed** row on Event Planning has no Set date or Confirm, only its ⋯ menu (BR-EV-53). In the Set date pop-up and the Edit form, **Save is on whenever the form is valid**; pressing it with nothing changed just closes, saving and telling nothing. | User 2026-12-03, agreeing the designer's spec. Reverses the earlier design that asked the other details only at Confirm. Confirmed rows ⋯ only; Save on when valid, unchanged closes: user 2026-12-03 (redesign) |

**Acceptance criteria:**

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-EV-46 | Given a staff member whose only role is Supervisor, then Operation → Planning shows **Upcoming Events** and not **Event Planning**; opening the Event Planning address, the add form or an edit form shows No access; and an add, edit, date change, Confirm, Cancel, Delete or Copy plan sent straight to the server is refused. | 48, 50, 51, 54, 55 |
| AC-EV-47 | Given the built-in Principal role, then both pages show and every action works. Given a school-built role with only "Plan school events", then both pages show too, and the stage can be moved from Upcoming Events. Given a role with only "Track upcoming school events", then only Upcoming Events shows. Given an admin, both. | 48, 49, 50 |
| AC-EV-48 | Given the built-in Operations Manager role (no other), then Upcoming Events shows and Event Planning doesn't (a change from the build). Given the HR Manager, HR Director, Finance Manager, Team Lead, Teacher or Analyst role alone, then neither page shows. | 50 |
| AC-EV-49 | Given someone who may only track, and a Confirmed event at "Program design", when they press Next stage on its row, then it's at the next stage, staff are told nothing (BR-EV-42) and the history records who, when, from and to. Its row's menu offers only Open event; its desktop page shows the stage, the facts, the history and the notes, and no Edit, Confirm, Cancel or Delete. A change of its title sent straight to the server is refused. *The notes part isn't built (§16).* | 51, 53, 57 |
| AC-EV-50 | Given a Planning event "Concert" held as November 2027, and someone who may only track, then it's on neither page, in no count, and opening its address says the event isn't available without naming it. Given a Confirmed event on 14 November and a Planning event on 14 November for the same staff, then the Principal sees the clash mark on the Confirmed event and the tracker doesn't. Given two Confirmed events on the same day for the same staff, then the tracker sees the clash mark. When the Principal confirms "Concert", then the tracker sees it on Upcoming Events with its whole history. | 52, 12 |
| AC-EV-51 | Given someone who may only track, then they see Past and cancelled on Upcoming Events with each event's outcome and reason, and can read and change its managers' notes (the history records "notes changed"). *The notes part isn't built: no screen (§16).* | 51, 46 |
| AC-EV-52 | Given someone who may only track, then Settings → Event stages can't be changed and the person-in-charge switch can't be turned (both refused by the server), but the stage picker on an event lists every stage. | 56 |
| AC-EV-53 | Given a Supervisor in an event's audience, when they open it from their staff app, then they see the staff view, as any staff member. Given the person in charge of a Confirmed event with no events function and the switch on, then they can still move its stage from the staff app. *The second part isn't built: no staff-app screen (§16).* | 57, 41 |
| AC-EV-54 | Given a Planning event held as November 2027 on Event Planning, then its Date column reads "No date yet". When the planner presses Set date, then a pop-up asks only for a month or exact dates (with optional start and end times); on save it's still Planning and nobody is told. When they press Edit, then the full form opens with every field but the title optional, and saving with a month and no place is allowed. In either, Save is on as soon as the form is valid; pressed with nothing changed, it closes, with no history entry. Given a Confirmed event on Event Planning, then its row has no Set date or Confirm, only the ⋯ menu. | 58, 34, 53 |
| AC-EV-55 | Given a Planning event with dates and no place, when the planner presses Confirm, then one pop-up asks for the place and shows the audience, the number of staff to be told and any clash; its button stays off until the place is given; one press saves the place and confirms, staff in the audience get the "School event" bell, and no second dialog appears. Given a month-only event, then the pop-up asks for exact dates as well. | 58, 11, 29 |

**Edge cases (BA):**
- **Nobody holds Plan** (the Principal role given to no one): only admins can plan, confirm, change or cancel; the Upcoming
  page still works. Settings → Access roles is where the school fixes it.
- **A tracker sees a mistake** in a confirmed event (wrong place, typo): they tell someone who may plan, who corrects it (BR-EV-51). On the day (flood, haze), cancelling or moving the date waits for a planner or an admin.
- **Someone loses Plan while an event is Planning:** it stays; another planner or an admin confirms or deletes it.
- **A tracker is also the person in charge:** they move the stage from either app; the same rule, the same history.
- **Copy plan** copies managers' notes, which trackers may have written (BR-EV-45, 46).

## 16. Released 2026-12-08 (v1.233.1): what isn't there yet
Checked against the released code (backend `bbd6b12`, frontend `799dd2f`).

| Rules | What was agreed | What's released |
|---|---|---|
| BR-EV-45, UC-EV-9, AC-EV-39 | Copy last year's plan | The server can do it; **no screen offers it** (backlog FB-30) |
| BR-EV-46, 51, AC-EV-40, 49, 51 | Managers' notes | The server keeps them and never sends them to staff; **no screen shows or changes them** (FB-31) |
| BR-EV-42, AC-EV-36 | Staff see the stage on the event page | **Not shown** in the staff app (FB-32) |
| BR-EV-41, AC-EV-37, 53 | The person in charge moves the stage from the staff app; a warning when they aren't in the audience | **No staff-app screen and no warning.** The Settings switch "The person in charge may move the stage" shows and saves, but changes nothing anyone can see (FB-32) |

**Built differently (the code's notes credit the user, 2026-12-03; to confirm):** Event Planning has no Stage column; it opens
on the **active months** (this month on, plus earlier months with an event not confirmed in time) with a filter for others;
and runs of empty months share one line (BR-EV-43, AC-EV-38). **Edit** is a pop-up, like Set date and Confirm (BR-EV-58).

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
| 2026-12-01 | **Built**, v1.225.0 to v1.227.0 (on dev then; on the test site 2026-12-03 with v1.228.0). New §14 (as built). Recorded from the build: a manager opening an event from their own staff app sees the staff view; the person-in-charge picker lists current staff with their position; the managers' list shows past events 50 at a time. No rule changed. |
| 2026-12-02 | The user: event rows on the Notices board look like Home's Coming up card. Each has a date tile (month over day), the title, then "countdown · time", in place of the Events tile, date line and "Events · In 5 days". BR-EV-22, UC-EV-7 and AC-EV-17 changed, and AC-EV-27 added. BA: Changed, Postponed and Cancelled are still said in words; Past notices rows say "Ended <date>"; the place is left off the row. Not built. Also cross-referenced: Latest shows 15 rows at a time (`staff-noticeboard.md` BR-NB-63, 64). |
| 2026-12-03 | **Event rows built (v1.228.0).** New §14.1 (as built): violet tile while on, outlined with the day struck when Postponed or Cancelled, outlined grey when ended; Postponed or Cancelled said first with the reason (Postponed with none: "New date to come."), then "Was <date>" struck; an event that ends while the board stays open says "Ended <last day>" until the next refresh; Home's Coming up uses the same tile. No rule changed. |
| 2026-12-03 | **Yearly event planning agreed by the user (not built).** New §15 (UC-EV-8 to 12), BR-EV-33 to 46, AC-EV-28 to 40, §12 questions 9 to 12. New **Tentative** status (staff see "Date to be confirmed"; no reminders; not on Home); a Planning or Tentative event may hold a month only; **Confirm now needs a place** (changes built behaviour); stages from a Settings list, Completed automatic; year view with countdown; Copy plan; Share plan with one bell; managers' notes. Changed: non-negotiables box, BR-EV-4, 5, 7, 9, 10, 11, 12, 18, 19, 20, 22, 23, 28, 29, 31, 32; §2, §3, §8, §13. Backlog FB-25 (Google Calendar push) added. |
| 2026-12-03 | **Statuses simplified by the user (Agreed, not built), §15.1.** Three statuses: Planning (date not confirmed; managers only), Confirmed, Completed (automatic). **Tentative, Share and Share plan removed** ("Planning is managers only"); **Postponed and Postpone removed** ("no postpone status, just confirmed but date changed"): a moved date stays Confirmed and is told with the Changed bell. Cancel stays, listed under Past and cancelled. Managers' list: Upcoming and Planning tabs, one year each (as the user directed the frontend preview). Withdrawn: BR-EV-16, 17, 33, 35, 36, 37; AC-EV-11, 12, 25, 28, 29, 30, 33; UC-EV-10, 11. Changed: non-negotiables box; BR-EV-2, 4, 9 to 14, 18 to 23, 28, 29, 31, 32, 34, 38, 40 to 45; AC-EV-1, 4, 14 to 16, 19, 20, 23, 27, 31, 32, 34, 36, 38, 39; UC-EV-3 to 7, 8, 9, 12; §2, §3, §4, §8, §9, §11, §12 (superseded notes; open questions 13, 14), §13, §14.1 note, §15. New: BR-EV-47 (new date not known yet: best guess or cancel), AC-EV-41 to 45. Backlog FB-20, FB-25 updated. |
| 2026-12-03 | **Two pages proposed (Draft), §15.2.** The user: "split it into 2 page, 1 is for planning 1 is for upcoming. only principal can access to planning, and supervisor or other manager can access to upcoming". Proposed BR-EV-48 to 57 and AC-EV-46 to 53: two functions, "Plan school events" (Principal; includes tracking) and "Track upcoming school events" (Supervisor, Operations Manager); trackers see Confirmed, Completed and cancelled events only, move stages, read history and notes, and can't change what staff were told; pages "Event Planning" and "Upcoming Events" in Operation → Planning; stage list and switch follow planning; staff side unchanged. Flagged as proposed changes on BR-EV-2, 3, 31, 39, 41, 43, 46. Open questions 15 to 20 (§12). |
| 2026-12-03 | **§15.2 Agreed by the user** (questions 15 to 20, each the BA's recommendation): Plan includes Track; Principal both, Supervisor and Operations Manager Track only, HR, Finance and Team Lead roles none; trackers view, move stages and keep notes, with no edit, date change or cancel; whole history once confirmed; school-wide; two menu items "Event Planning" and "Upcoming Events", No access for a link without access. Also agreed with the designer's spec: **BR-EV-58** (Set date and Confirm as pop-ups, Confirm one press with no second dialog; Edit of a Planning event is the full form, all optional, a month still allowed, reversing "ask the rest only at Confirm"; a month-only row reads "No date yet"); UC-EV-2 changed; AC-EV-54, 55 added. **§15.1 built on dev** (not yet committed); dev data migrated: Tentative → Planning, Postponed → Cancelled keeping the reason, on the board until the later of the migration day and its told last day. |
| 2026-12-03 | Wording fixes: §15.1 migrated Postponed → Cancelled events stay on the board until the later of their told last day and the migration day (as built). Event Planning redesign agreed with the user: Confirmed rows show only ⋯ (BR-EV-53, 58); Save in Set date and Edit is on when valid, and with nothing changed just closes (BR-EV-58, AC-EV-54). |
| 2026-12-03 | Release state corrected (from git): v1.225.0 to v1.228.0 are on the test site since 2026-12-03, not on production; yearly planning (v1.229.0 onward) isn't on test. Status line, §14 and the 2026-12-01 row updated; README too. |
| 2026-12-08 | **Released to production (v1.233.1).** Checked against the code: status, BR-EV marks, §2, §13 to §15 headings updated from "not built". New §16 lists what isn't there yet (Copy plan, managers' notes and the staff app's stage have no screen) and what was built differently on Event Planning. Older lines of this log are left as written. |
| 2026-12-15 | **Staff Home order changed by the user** ("tiles on top, Next up right under"). Built in frontend 981d180 (v1.236.0), on the test site. The order is now: identity card, Around school tiles, Pay & growth tiles, Next up, appraisal tasks, onboarding, School news, Coming up, Current focus. BR-EV-26 updated: Coming up sits right after School news and before Current focus, no longer before Next up. The designer's 2026-12-01 decision in §12 is marked as replaced. |
| 2026-12-30 | **Upcoming events move from Home to the top of the Notices board** (user: "move this upcoming event to notice, meaning it's like always pin on the board for the upcoming 2 events. so everyone knows"). Agreed, not built: `staff-noticeboard.md` §19 (BR-NB-97 to 103). BR-EV-26 and AC-EV-19 superseded once built; BR-EV-22 noted (also the Upcoming events switch, BR-NB-115, and Events no longer pickable for HR notices, BR-NB-104); the Non-negotiables box noted. |
| 2026-12-30 | The user's answers: the 2 upcoming events sit after HR's pinned notices, not at the top (board order: To confirm, New enrolments, Pinned, Upcoming events, School visits, Latest); the Upcoming events switch removes only the pinned group, events stay in Latest and Past notices (`staff-noticeboard.md` BR-NB-97, 115). BR-EV-22 note and the Non-negotiables note updated. |
| 2026-12-30 | User: events never show in Latest ("The upcoming 2 events alwsys show in it's own category, so in the latest no need to show the event is annoucned"). `staff-noticeboard.md` §22 (BR-NB-138 to 140): only the pinned 2 on the unfiltered board, every upcoming event under the Events filter; unread only while pinned (BA default). BR-EV-22 note updated; BR-EV-23 is narrowed by BR-NB-140 once built. |
| 2026-12-31 | Home's Next up card removed (the user's request, on dev, not released): the Related line and the implementation note no longer treat it as live. No rule changed. |
