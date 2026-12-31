# 0086. The board has no kind picker, only one-kind views reached by address; with "Upcoming events" off, the server marks every board event as a Latest row and the badge counts it

- **Status:** Accepted 2026-12-31 (the user: "remove the filter"; Q35 answered "Events show in Latest"; design by the
  architect, 2026-12-31). Built on `dev` in 1.270.2, not yet committed or released. Requirement
  `requirements/staff-noticeboard.md` §24 (BR-NB-56 to 61 reworded, BR-NB-139 to 141 and 150; AC-NB-135, 146, 147).
  **Supersedes 0075 in part:** "Events off = only the pinned group goes", "events never in Latest", the badge skipping
  every unpinned event, and Events staying "in the filter". Everything else in 0075 stands.
- **Recorded:** 2026-12-31

## Context
The staff Notices board had an "All notices ▾" pill beside its title, a dropdown of the kinds switched on in Settings →
Staff notices. The user asked for it to go. Two other ways open the board on one kind and must stay: **See all N events**
(the last row of the Upcoming events group) and the post on **Home's School news card**. Since 0075, events beyond the
pinned 2 show nowhere else on the board, so See all N events is the only way to them.

That link sits inside the Upcoming events group, which the "Upcoming events" switch (`notice_board_events`) removes. With
the pill gone, the switch off would leave **no event on the board at all**. The user chose that events then show in
Latest (Q35 (b)), as they did before §22.

The board's reply (`GET /api/staff-notices`) is a bare list of items. It doesn't say whether the switch is on, and the
browser can't work it out: "no event is pinned" also happens with the switch on when the person has only a Cancelled
event, which must not land in Latest.

## Decision
- **No kind picker.** `CategoryFilter` is gone from `pages/staffNotices/TeacherNoticesPage.tsx`. A one-kind view is still
  the `?category=` address, opened by See all N events (a pushed entry, so Back returns to the board) and by Home's
  School news card. An old link with any kind still works.
- **A one-kind view names itself** (BR-NB-150): `ViewLine` at the top of the board shows the kind's name and icon in its
  colour, with **Show all notices**, whatever else shows (rows, the empty view, the confirmations banner). Opened from the
  board, Show all notices goes Back; otherwise it replaces the address. Either way the board starts again at 15 Latest
  rows, at the top. The kinds list (`['staff-notices', 'categories']`) is still read, for the line and to drop a kind
  switched off meanwhile.
- **The server places each event; the browser follows.** `boardItemOf` (`services/schoolEvents.service.ts`) gives every
  board event `latest: boolean`. `boardEventsFor(me, now, { pinUpcoming })` sets it to `!pinUpcoming`, so it's true only
  while "Upcoming events" is off. In that case no event is pinned. `pastEventsFor` always sends `latest: false`.
- **One flag decides the rows and the count:**
  - frontend `inLatest` (`pages/staffNotices/noticeDisplay.ts`) takes an event only when `latest` is true;
    `filterBoard(items, null)` keeps events that are pinned or `latest`. `visibleBoard`, `countToReach` and
    `countKeeping` follow `inLatest`, so these events count in the 15 rows at a time;
  - backend `unreadCount` (`services/staffNotices.logic.ts`) skips an event only when it is neither pinned nor
    `latest`. So with the switch off, every unopened upcoming event counts, Cancelled ones included, until opened
    (BR-NB-140).
- **Unchanged:** the order (`boardOrder` puts an unpinned event in Latest by `at` = `lastToldAt ?? updatedAt`, newest
  first); how long events stay (`stillOnBoard` keeps every event whatever its age, so "Keep in Latest for" never shortens
  it; the SQL in `boardEventsFor` bounds Confirmed to not ended, Cancelled to its board day; then `pastEventsFor`). The
  Events view still shows every live event in the Upcoming events group, `latest` or not. Seen marking, bells and
  reminders are unchanged: an event is marked seen only when opened.

## Consequences
- The rows and the tab's number can't disagree about events: both read the server's `latest`, worked out once per
  request from the same `boardSwitches()` read.
- Switching "Upcoming events" off can raise a staff member's badge at once by every unopened upcoming event. That is
  the agreed rule, not a bug.
- The reply gains one key on event items and nothing else. No new endpoint, no stored data, nothing personal.
- Another kind that ever needs "pinned when on, in Latest when off" should follow the same pattern: the server sets the
  placement on the item, and the browser never infers a setting.

## Alternatives rejected
- **Send the switch state with the board** (`{ items, eventsInLatest }`). It changes the reply's shape for every reader
  and leaves the rule in two places, one per side.
- **Work it out in the browser** from "no event pinned". Wrong when the switch is on and the person has only a Cancelled
  event.
- **Keep a small "See all N events" link where the group was** (Q35 (c)). The user chose (b).
