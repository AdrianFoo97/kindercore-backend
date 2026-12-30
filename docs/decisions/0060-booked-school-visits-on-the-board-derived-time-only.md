# 0060. Booked school visits show on the staff board, read live from the lead, time only, never unread

- **Status:** Accepted (the user asked on 2026-12-23: "if there's a 'confirmed' enquiry, show it in the notice board as
  well", then answered: booked visits; "Date & time only". Design by the architect, 2026-12-23; requirement
  `requirements/staff-noticeboard.md` §18, BR-NB-88 to 96, FB-138. Built on `dev` 2026-12-24, committed in 1.267.0). Extends 0018 (a
  fourth board item type). Does **not** extend 0020: no stored built-in category (decided 2026-12-24 on review).
  **Extension proposed in 0075** (2026-12-30, not built): an off switch (`notice_board_visits`) that hides them at once.
- **Recorded:** 2026-12-23; updated to the built shape 2026-12-24

## Context
A lead (`Lead`) whose visit is booked has `status = 'APPOINTMENT_BOOKED'` and `appointmentStart` / `appointmentEnd`
(Marketing → Leads, shown as "Appt Confirmed"). Staff should know a family is coming. A lead holds a child's and a parent's
personal data (name, phone, date of birth, address), which staff must never receive (PDPA). **Leads have no branch.** The
staff board (`boardFor`, `services/staffNotices.service.ts`) already mixes notices, school news and school events
(`boardEventsFor`), each read live.

## Decision
- **Derived on every board read, never copied.** `boardVisitsFor(now)` (`services/schoolVisits.service.ts`) reads leads
  with `status = 'APPOINTMENT_BOOKED'`, `deletedAt IS NULL`, `appointmentIsPlaceholder = 0` and `appointmentStart` from
  Malaysian midnight today (`visitsShowFrom`), soonest first, at most `BOARD_VISITS_LIMIT` (30). A moved appointment shows its
  new time on the next read; a status change, a placeholder or a deleted lead drops it. No table, no copy, no job.
- **Only the time leaves the server.** The query selects `appointmentStart` and nothing else. Each item is
  `{ type: 'VISIT', id: 'visit-<day>-<minute>', day, startMinute, count, pinned: false, waiting: false, seen: true }` —
  `day` ('YYYY-MM-DD') and `startMinute` in Malaysian time; visits starting at the same day and minute share one row with
  `count` ("2 school visits"). `id` is only a list key, never the lead id (which would point at a lead route); no name, phone
  or notes. The rows are built by the pure `visitRows` (`services/schoolVisits.logic.ts`).
- **Their own group, outside board order.** `boardFor` appends visits after the ordered notices, news and events. The
  frontend (`boardGroups` in `pages/staffNotices/noticeDisplay.ts`, row `VisitRow.tsx`) shows them in a fixed "School
  visits" group, soonest first; never in Latest (`inLatest`), never paged, and not in the category filter (a filtered board
  shows no visits). Never on Past notices, Home's Coming up or a bell.
- **Never unread:** `seen: true` always, no seen rows. The Notices badge (`summaryFor`) skips the visit query entirely.
- **No stored category.** No `VISITS` value in `StaffNoticeCategory.builtIn`, no start-up seed, nothing in Settings → Notice
  categories. The icon and colour are fixed in the frontend. The 2026-12-23 design (a fourth built-in category seeded like
  `EVENTS`) was dropped on review: a category that holds no notices and can't be filtered on only adds a Settings row and a
  migration to keep.
- **Who sees it:** every signed-in staff member the board serves (`me` set), at every branch, because a lead has no branch
  (FB-139). Same any-signed-in board route; nothing new to gate.

## Consequences
- Visits never crowd Latest or the badge; a busy week shows as one group of rows, merged where times coincide.
- A branch-only board needs leads to have a branch first (FB-139, a Marketing change), then `inAudience` by that branch.
- The board read gains one small query (status + day bound, `LIMIT 30`); the badge read doesn't.
- Renaming or recolouring "School visits" is a code change, not a setting. If schools ask for it, a stored category can be
  added then (a new record).

## Alternatives rejected
- **Copying each booking into a notice.** Two copies to keep in step on every reschedule, cancel and delete; the copy would
  outlive a deleted lead.
- **Sending the child's first name or the programme.** The user chose date and time only.
- **Showing them under Events.** Events can be renamed and hold real school events; visits would muddle its filter.
- **A fourth built-in category `VISITS` (the first design).** Widens the `builtIn` enum, needs a start-up seed and a Settings
  row that can be renamed but holds nothing; the group heading already says what they are.
- **Mixing visits into Latest by booking time.** A school that books many visits would push notices down the feed.
