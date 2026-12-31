# 0075. Notice board kinds are a fixed list in code; HR's notices are all "Announcement"; a Settings switch per system kind; new enrolments and the next 2 events are pinned by the server; "team pool published" is worked out on read

- **Status:** **Superseded in part by 0086** (2026-12-31: no kind filter; with Upcoming events off, events are Latest
  rows marked `latest` by the server and counted in the badge; the rest stands). Accepted 2026-12-31 and released in
  1.269.0 (status corrected from git: in `384d9be`, on `origin/production`; built on `dev` 2026-12-30; the main session, with the user's go-ahead to decide overnight). Was Proposed (the user, 2026-12-30: "move this upcoming event to notice … always pin on the board for the
  upcoming 2 events" and "set it only system only notice … all these should be set in settings whether want to publish
  in notice or not. and for hr announcement, only give it 1 category". The user's answers the same day: one category,
  "Announcement", and the other five removed; switches for New enrolment, Profit sharing published, Competitions,
  Confirmed booked visits and Upcoming events; the pool item says the month only, no amount; switching off stops new
  items **and hides existing ones**. **Revised the same day** with the user's second answers: the board order, new
  enrolments pinned for their first days and then kept in Latest, the switches for notice posters and admins, Events off
  = only the pinned group goes. **Revised again** the same day: Latest keeps items for one setting, "Keep in Latest
  for" (default 7 days), then Past notices; events never in Latest; To confirm stays until confirmed. **Aligned with the
  requirement** the same day, after the code review (the requirement wins): pinned past Show until and waiting until
  confirmed (BR-NB-134, 137); one Team pool row per published month (BR-NB-136); one cut date for the board and Past;
  the badge reads only the pin window, with an index on `SchoolNews.postedAt`. Design by the architect; the rules are `requirements/staff-noticeboard.md` §19 to 22
  (business analyst). Being built.) **Supersedes 0020** (the editable category list), **and in part 0022**
  (Events as a stored built-in category; Home's Coming up) **and 0072** (Competitions as a stored built-in). Extends 0018
  (school news stays on the board; a new board item kind) and 0060 (visits gain an off switch and a kind id).
- **Recorded:** 2026-12-30; revised 2026-12-30

## Context
Today every board item carries a category from `StaffNoticeCategory` (ADR 0020): eight rows, three marked
`DEFAULT` / `SCHOOL_NEWS` / `EVENTS`, all editable in Settings → Notice categories. Only 3 notices exist, all in General.
The user now wants categories to say only **where an item came from**:
- HR's own notices all get one, "Announcement".
- Each system kind (new enrolment, team pool published, booked visits, upcoming events, competitions later) has an on/off
  switch in Settings.
- Home's Coming up card (`ComingUpCard.tsx`, `GET /api/school-events/coming-up`) goes. The board pins the next 2 events
  instead.
- New enrolments are pinned for their first days, then stay on the board by date.
- Team pool published (ADR 0069) has a bell today but no board item. Publishing can be taken back and done again.

## Decision

### The kinds
- **The kinds are a fixed list in code, on the server.** `NOTICE_KINDS` in a new pure `services/noticeKinds.logic.ts`
  holds each kind's id, name, icon and colour:

  | Id | Name | Icon | Colour |
  |---|---|---|---|
  | `ANNOUNCEMENT` | Announcement | `faBullhorn` | `#14b8a6` |
  | `NEW_STUDENTS` | New students | `faChildren` | `#84cc16` |
  | `EVENTS` | Events | `faStar` | `#ec4899` |
  | `SCHOOL_VISITS` | School visits | — | — |
  | `TEAM_POOL` | (the designer's name, e.g. Profit sharing) | — | — |

  `COMPETITIONS` is added when 0072 is built. The designer's spec gives the looks marked "—". Payloads keep their shape:
  `category: { id, name, icon, color }`, with `id` now the kind id. The browser still never maps an id to a look.
  Whether `SCHOOL_VISITS` is offered in the board's filter follows the rules (0060 kept visits out of it).
- **HR's notices have no category field.** Every `StaffNotice` shows as `ANNOUNCEMENT`. The create and edit body loses
  `categoryId`, and a stray one is ignored. These go:
  - `lockCategory`, `PICK_CATEGORY` and `changesOnlyCategory`;
  - the category lines in the `EDITED` history (lines written before keep their `categoryFrom` / `categoryTo` and still
    display);
  - the form's picker and the per-category starting values. Announcement's were off / off, which matches the form's
    defaults.

  The write lock order goes back to 0018's: notice, then seen rows.

### The old table
- **The table is left unused for one release, then dropped.**
  - `StaffNoticeCategory` and its rows stay untouched.
  - `StaffNotice.categoryId` becomes NULL-able and is no longer read or written.
  - Start-up drops the seed, repair, `EVENTS` marker and NOT NULL step. It keeps `CREATE TABLE` and the enum-widen
    entry, so a fresh database still matches the older release.
  - This is 0017's "unused now, dropped next release", so **rolling back costs nothing**: the older release's start-up
    fills `categoryId` with `DEFAULT` again and sets NOT NULL.
  - The release after drops the table and the column. A `KNOWN-DEBT.md` entry is added when this lands.
  - The 5 custom categories disappear for users at once, because nothing reads them.
- **Old `?category=` links:** an id the board doesn't know already falls back to All (0020 as built). That covers old
  UUIDs. No mapping is kept, because nothing in the app makes such a link once Home's Coming up goes.
- **The filter list:** `GET /api/staff-notice-categories` stays at the same path and gate (any signed-in user) and returns
  `{ categories }` in fixed order: Announcement, plus each system kind whose switch is on. Events is always there, since
  its switch only controls the pin. The writes (`POST`, `PATCH`, `DELETE`, `/reorder`), their controller and Settings →
  Notice categories are removed.

### The switches
- **One switch per system kind, in the existing settings store.** Booleans in `SystemSetting`, written through
  `PATCH /api/settings/:key`. A missing value means on. Anything but `true` / `false` is refused (400 "Choose on or off.").
  - New enrolment: the existing `school_news_enrolments`, kept so a saved "off" carries over.
  - Team pool published: `notice_board_profit_sharing`.
  - Confirmed booked visits: `notice_board_visits`.
  - Upcoming events: `notice_board_events`.
  - Competitions: `notice_board_competitions`, added with 0072.

  The keys and "missing = on" (`switchOn`, moved from `enrolmentNewsOn`) live in `noticeKinds.logic.ts`.
  `boardSwitches()` reads all of them in one query, once per request, and passes them down.
- **Who sets them:** `settingKeyAccess` gives these keys **and `school_news_show_days`** to `HR_NOTICES_POST`; admins
  always may. Both keys move off the Students module.
- **Off is applied on the server, at once:**
  - **New enrolment, Team pool, School visits:** off hides that kind everywhere it shows: the board (its group and
    Latest), Past notices, the unread badge, the filter list, and for enrolments Home's card and `markNewsSeen`. It
    also stops new items where something is written: `postEnrolmentNews` makes no row and no bell.
  - **Upcoming events:** off removes **only the pinned group** from the unfiltered board. The Events filter still lists
    every upcoming event, Past notices still has ended ones, and Events stays in the filter.
  - Nothing is deleted, so switching back on shows again what is still showable. Bells already sent stay, and each
    kind's own bells don't change.

### The board order
- **The order: waiting for confirmation → New students (pinned) → HR's pinned → Upcoming events (2) → School visits →
  Latest.**
  - The server marks `pinned: true` on enrolment news inside its pin period and on the 2 nearest events.
  - The pure `boardOrder` (`staffNotices.logic.ts`) ranks the groups. Within the pinned groups it sorts news newest
    first, HR's pinned notices newest first, and events soonest first (`upcomingRank` 0 or 1).
  - Visits are still appended by `boardFor` and drawn as their own group (0060).
  - Latest is everything not waiting or pinned that is still inside the Latest age limit (below), newest first by its
    time (`at`). Events are never in Latest.
- **The Latest age limit: one setting for all.**
  - `staff_notice_show_days` is renamed "Keep in Latest for" in Settings; the key stays. An unset value now defaults
    to **7** (`SHOW_DAYS_DEFAULT`, was 30). A saved value is kept, still whole days 1 to 365.
  - An item leaves Latest for Past notices once it is older than that many days, counted from its time (`at`):
    - **HR notices:** an unpinned notice goes at its own Show until or at the age limit, whichever comes first. A new
      notice's Show until is still prefilled from the setting.
      - **A pinned notice stays in Pinned whatever its Show until** (BR-NB-134), until someone unpins it. Then, if its
        date has passed, it goes to Past notices at once.
    - **Enrolment news:** in Latest until the age limit counted from when it was posted (BR-NB-135). A pin as long as
      the age limit, or longer, sends it straight from New enrolments to Past notices when the pin ends.
    - **The Team pool row:** see below.
  - **Waiting for confirmation stays until confirmed** (BR-NB-137):
    - A notice that asks for confirmation stays on the board, in that person's To confirm, until they confirm it. That
      holds whatever its Show until and whatever the age limit.
    - It keeps asking everyone in its audience who hasn't confirmed, new joiners included, and Remind is still offered.
    - Once the person has confirmed, it follows the HR notices rule above for them.
    - Withdrawing or deleting it still stops it.
    - So "current" for a notice that asks for confirmation is no longer "Show until not passed". The audience, To
      confirm, Remind and the poster's waiting count read it as current while anyone still has to confirm.
  - **One cut date for the board and Past.** The board and `pastFor` work out each kind's boundary once, from the same
    `now` and settings, and both use it: the board takes what is on or after it, Past what is before it.
    - Pure `inLatest(at, now, days)` in `staffNotices.logic.ts` is the test for every kind.
    - For school news the boundary is `newsShowsFrom(now, max(pin days, age limit))`, in SQL, in both reads.
      `BOARD_NEWS_LIMIT` stays only as a safety bound.
    - So an item is always on exactly one of the two lists, never both and never neither.
  - **Release check:** production may hold a saved `staff_notice_show_days` (the old default was 30 when unset). A saved
    value stays the age limit. Check it on test and production before release, as for `school_news_show_days`.
- **Past notices gains enrolment news and the Team pool row** once they leave Latest, each hidden while its switch is
  off. Enrolment news there is bounded with the rest (`PAST_LIMIT`), newest first. Hidden posts never show.
- **New enrolments are pinned for their first N days, then sit in Latest until the age limit.**
  - N is `school_news_show_days`. Its default becomes **3** (`NEWS_SHOW_DAYS_DEFAULT`, was 4), still whole days 1 to 30.
    A saved value stays.
  - The pin is a pure `newsPinned(postedAt, now, days)` in `schoolNews.logic.ts`. It replaces the "drop after N days"
    filter on the board.
  - After the pin, a post is an ordinary Latest row by `postedAt` until the Latest age limit, then in Past notices.
  - Home's school news card shows a post only while it's pinned (today's `visibleNews`, unchanged).
  - Hide (Students) and the switch still remove a post.
  - **Read bound:** the board loads, in SQL, the posts that aren't hidden and are on or after the one cut date above,
    newest first, at most `BOARD_NEWS_LIMIT` (100).
  - **Unread only while pinned** (BR-NB-131). A post past its pin period is sent `seen: true` and doesn't count in the
    badge, whatever its seen rows say.
    - So the badge path reads only school news inside the pin window: `postedAt >= newsShowsFrom(now, pin days)`, in SQL.
      It never reads the board's whole range.
    - A new index, `SchoolNews_postedAt_idx` on `SchoolNews.postedAt`, is added at start-up (idempotent, checked against
      `information_schema`). It serves both ranges.
    - `purgeOldNewsSeen` and its 60-day rule (`NEWS_SEEN_KEEP_DAYS`, twice the longest pin period) stay unchanged: a
      post never turns unread again.
  - **Release check:** production may already hold a saved `school_news_show_days` (e.g. 4). It stays and becomes the
    pin period; the new default 3 applies only where nothing is saved. Check the value on test and production before
    release, and tell the user what it is.
- **The next 2 upcoming events are pinned** (while `notice_board_events` is on).
  - `boardEventsFor` runs the existing `comingUp` (`schoolEvents.logic.ts`, the one copy of "nearest Confirmed, not
    ended, in my audience") with a count of 2. `BOARD_UPCOMING_COUNT` replaces `COMING_UP_COUNT` = 3.
  - It marks those two `pinned: true` and gives them `upcomingRank`.
  - **Events are never in Latest.** On the unfiltered board an event shows only in this pinned group. Under the Events
    filter, every upcoming event in the person's audience shows: the 2 pinned and all the rest, plus Cancelled ones
    until their board day. Ended events are in Past notices as today. `boardEventsFor` still returns them all, and the
    board's grouping (`boardGroups` / `inLatest`) leaves unpinned events out of the unfiltered view.
  - **The badge counts only what the unfiltered board shows.** `unreadCount` skips unpinned events, as it skips news
    past its pin, so the number never points at a row the person can't see without a filter.
  - A pinned event's seen state and unread rules don't change (0022).
  - `comingUpFor`, its route, controller and `comingUpKey` are removed.

### The team pool item
- **"Team pool published" is worked out on read, never stored** (like 0060). A new `boardPoolFor(now)` in
  `profitSharePublish.service.ts`:
  - **Which months:** of the months in the pool page's window (the last four quarters, ADR 0064), every calendar month
    whose latest `ProfitSharePublication` row is `PUBLISHED`. A pure `latestPerMonth` does this, shared with
    `publishedMonths` (one copy). The window keeps every row openable: its tap goes to the pool page, which shows only
    that window.
  - **How many: one row per month still published** (BR-NB-136), in the pool page's window.
    - **In Latest:** only the latest **calendar** month currently published, and only while it is inside the age limit
      counted from its publish time. Republishing an older month doesn't put that month in Latest.
    - **In Past notices:** every other month still published. When a later month is published, the earlier month's row
      moves to Past notices at once, even inside its days.
    - **A take-back:** that month's row shows nowhere from the next read. If it was the latest, the next latest month
      still published may come into Latest only while inside its own days.
    - **A republish** of a month makes a new row, so a new id and time.
  - **The item:** `{ type: 'TEAM_POOL', id: <that row's id>, title, body, at: <its createdAt>, year, month,
    quarter: 'YYYY-Qn', category: TEAM_POOL, pinned: false, waiting: false, seen: true }`, placed by its publish time.
    The rows in Past notices count towards `PAST_LIMIT` with the rest.
  - **Never unread:** no seen rows, no endpoint. The publish bell already tells everyone.
  - **The words:** a pure `poolPublishedText`, as BR-NB-119: "July's team pool is published" / "See My Pay." The year
    is added only when the month's year isn't the Malaysian year it was published in. It never carries an amount,
    hit/miss, the reason or anyone's share.
  - **Who sees it:** every staff member the board serves.
  - **The tap:** it opens their own `/teachers/:id/my-compensation/pools?quarter=<quarter>`, which keeps its own gate
    (`selfOrTeamPay`, logged).

## Consequences
- One place decides a kind's look, and one place decides whether it shows. A new system kind is one list entry, one
  switch key, and its own read.
- A school that renamed or recoloured General, New students or Events goes back to the product look. Their names and
  looks are no longer settings.
- The board read gains small queries: the switches, the publication rows of four quarters, and school news bounded to
  100. The badge read gains the switches.
- Pinning reuses `comingUp`, so Home's old rule and the board's can't drift. There is only one now.
- Until the drop release, `StaffNoticeCategory` and `StaffNotice.categoryId` are dead weight and must be labelled so in
  `dbTableNotes.ts`.
- 0072's planned built-in `COMPETITIONS` row becomes a fixed kind plus `notice_board_competitions`. No `builtIn` enum
  value is added.
- The pool item points at the staff pool page. It must not ship where that page isn't released (FB-101, BR-NB-127).

## Alternatives rejected
- **Keep the table with three fixed rows** (rename General to Announcement, delete the five). It holds constants nobody
  can edit, and the new kinds would need more marked rows, an enum widening and seeds. 0060 rejected exactly that for
  visits. Their looks would then live in two places.
- **Drop the table and the column now.** Rolling back would then need a hand repair on a deployed database (§9).
- **A school-news-style row for "pool published".** It's a copy that must follow every take-back and republish. The
  `(kind, sourceId)` unique key fights a republish, and Students' Hide would apply to Finance's news.
- **The pool item unread, with its own seen kind.** It needs an enum widening and a seen endpoint for news the bell
  already gives everyone.
- **One JSON setting holding all the switches.** `PATCH /api/settings/:key` refuses objects (only the company vision is
  allowed), and separate booleans follow the in-charge-moves-stage pattern.
- **Hiding switched-off kinds in the browser.** The unread badge, Home and a direct API read would still carry them.
- **Events off hides every event.** The user chose to drop only the pinned group, so staff keep the events list in
  Latest and Past.
