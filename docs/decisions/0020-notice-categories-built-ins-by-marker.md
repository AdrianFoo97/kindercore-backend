# 0020. Notice categories follow task categories (0017); General and New students are marked by a built-in role, never by name; the icon set lives on the server

- **Status:** Superseded by 0075 (2026-12-31: the kinds are fixed in code). Was Accepted 2026-12-01 (`requirements/staff-noticeboard.md` §14, BR-NB-43 to 61). **Built** 2026-12-01: server
  v1.222.0, Settings page v1.223.0, staff screens v1.224.0; on test with the board (v1.224.0). See "As built". The user approved the
  plan's two choices: the categories ship **together with the board** (v1.221.0, the board, is committed locally first and not
  pushed; the categories are built on top; both go to test in one push); and a delete's move leaves **no history line** on the
  moved notices (BR-NB-49). Reuses decision 0017's pattern; extends decision 0018's lock order; access as decision 0019.
  **Extended by 0022** (school events, built 2026-12-01): a third marker, `EVENTS`, for the Events category (can't be deleted, events
  show as it, still pickable for notices, icon not reserved; marked by name or made at start-up); "the two built-ins" below
  now reads three, and the start-up repair treats only `SCHOOL_NEWS` as unusable.
  **Superseding proposed: 0075** (2026-12-30, not built): the kinds become a fixed list in code, HR's notices all
  "Announcement", Settings → Notice categories removed, the table left unused for one release, then dropped.
- **Recorded:** 2026-12-01

## Context
Every staff notice gets one category from a school-wide list kept in Settings (name, icon, colour, order, two starting values).
Task categories (decision 0017) already solved most of this: UUID ids, no database foreign key, list-wide locks, delete = move +
delete in one transaction, the display worked out on the server. Three things are new here:
- Two rows have rules of their own. **General** is the default a new notice starts on and can't be deleted (BR-NB-44). **New
  students** is what school news shows as on the board; it can't be deleted, can't be picked for a notice, and its children icon
  is reserved (BR-NB-50). Both can be renamed, so a name can't identify them.
- A category has an **icon** from a fixed set that the server must check and the picker must offer (BR-NB-47), in two repos.
- Notices carry a `version` and a strict lock order (decision 0018); moving notices when a category is deleted must fit both.

## Decision
- **One table, `StaffNoticeCategory`:** `id` (UUID, seeded rows too), `name`, `icon` (a Font Awesome name such as `faBullhorn`),
  `color`, `builtIn` (`ENUM('DEFAULT','SCHOOL_NEWS') NULL`, **unique**), `newNoticesAskConfirm`, `newNoticesNoEnd`, `sortOrder`,
  timestamps. `StaffNotice.categoryId` points at it: NOT NULL after the start-up step, indexed. No database foreign key; the
  reference is checked in code (decision 0017). The table and the column declare `utf8mb4_unicode_ci`. `SchoolNews` gets no
  column: a post is always New students.
- **The two built-ins are found by `builtIn`, never by name or a fixed id.** `DEFAULT` = General, `SCHOOL_NEWS` = New students.
  The unique key allows at most one of each. These markers are the only behaviour any category has: General is undeletable and
  pre-fills the form; New students is undeletable, refused on a notice, keeps `faChildren`, and has no starting values. The
  starting values are read only by the form, on a new notice (BR-NB-51). Nothing else reads a category: not the order, a pin,
  the audience or a notification.
- **The category is shown from the server.** Every payload that carries a notice (board, past, detail, manage list, the 409 body)
  carries `category: { id, name, icon, color }`, read live, and so does each school news item on the board. The browser never maps
  an id to a look, so a rename or recolour shows everywhere at once and never touches a notice. A missing category falls back
  to the `DEFAULT` row (defensive only; the start-up step repairs it).
- **The icon set has one copy, on the server:** `NOTICE_CATEGORY_ICONS` in `services/staffNoticeCategories.logic.ts`. The server
  refuses any other icon. `faChildren` belongs to `SCHOOL_NEWS` only, and `faThumbtack` is not in the set. Posters get the set
  with the category list, and the picker offers only those icons. The frontend keeps only a name-to-icon drawing map, with a
  fallback.
- **Colours are group C** (`item-colours.md` BR-COLOUR-2): the browser's `freeColor` / `changedColor` (`utils/freeColor.ts`),
  given only the notice categories' colours as "taken". The server accepts any 6-digit hex (BR-COLOUR-10). The starting colours
  are fixed by meaning.
- **Lock order: category list, then notice, then seen rows.** Every change to the list locks the whole list `FOR UPDATE` (decision
  0017). Creating or editing a notice locks its target category `FOR SHARE` as the **first** statement of its transaction,
  before the notice row. This extends decision 0018's "notice, then seen rows".
- **Deleting = move + delete, in one transaction:** `DELETE /api/staff-notice-categories/:id?moveTo=<id>`. The server refuses a
  built-in; refuses a category in use when `moveTo` is missing (409, with the count); and refuses `moveTo` when it's the
  category itself, unknown, or `SCHOOL_NEWS`. The move changes `categoryId` only. It doesn't touch `version`, `editedAt`,
  `updated*`, the seen rows, the events (no history line, the user's choice) or the notifications. A form still open on the deleted category is refused on save
  with the reason (400, pick again); it doesn't get a 409.
- **Changing a notice's category is an edit** (BR-NB-54). It raises `version`, stamps `editedAt` and writes an `EDITED` event
  with the old and new category names as they were then. An edit that changes **only** the category never asks everyone again:
  the server ignores `reconfirm` (a pure check in `staffNotices.logic.ts`, mirrored by the form).
- **Start-up (decision 0009):** when `StaffNoticeCategory` is empty, one transaction inserts the starting eight
  (`STARTING_NOTICE_CATEGORIES`) and puts every existing notice in General. Every start then re-adds a missing built-in, and moves
  any notice with no category, an unknown one or `SCHOOL_NEWS` to `DEFAULT` (logged). Then it makes `categoryId` NOT NULL.
- **Access:** reading the list is open to every signed-in user, because the board's filter needs it (listed in `securityPolicy.ts`).
  Only posters get the counts, the starting values and the icon set. Writes use `requireView('HR_NOTICES_POST')` (decision 0019).

## Consequences
- Two rows carry rules through one marker column. Making another category the default (BR-NB-44 forbids it today) would be a
  superseding decision.
- A deleted category can leave an open form pointing at it. The form must turn that 400 into "pick a category again", not a
  bare error.
- **The categories are released with the board** (the user, 2026-12-01). The release before has no `StaffNotice`, so rolling
  back costs nothing. v1.221.0 must therefore never be pushed on its own. If it were, rolling back from the categories release
  would need the same emergency hand change as decision 0017 (`categoryId` back to NULL).
- An icon added to the server's set without a drawing in the frontend isn't offered. It's never drawn wrong.
- The board's filter is client-side only. The board marks as seen only the school news actually drawn (BR-NB-59), and the
  unread count stays unfiltered (BR-NB-57).

## As built (2026-12-01)
- **Icons, who owns what:** the server owns the **allowed set** (`NOTICE_CATEGORY_ICONS`; it refuses anything else). The
  frontend's `pages/staffNotices/noticeIcons.ts` owns the **drawings** (name → icon, fallback `faTag`) and the picker's
  **grid order** (`ICON_GROUPS`). The picker shows the server's set filtered to what it can draw; an allowed icon in no group
  goes in a last row. Order is presentation, so the server's list order means nothing.
- **List parts shared with task categories:** server `services/listOrder.logic.ts` (`nextSortOrder`, `reorderIssue`); browser
  `pages/settings/orderedList/` (`useListReorder`, `ReorderControls`, `openRow`). Adding a category locks the whole list and
  then inserts. It runs in `retryOnDeadlock` (decision 0021).
- **Board:** the filter lives in the address (`?category=`, history replaced, so Back from a notice keeps it). An unknown id
  falls back to All. School news is marked seen after it's drawn, only for the items shown.

## Alternatives rejected
- **Find General and New students by name, or by fixed ids** (`'GENERAL'`). Names can be renamed. Fixed ids break decision 0017's
  "seeded rows get UUIDs" and invite `=== 'GENERAL'` checks spread around the code. One unique marker column is easy to search
  for and enforced by the database.
- **The default as a system setting** (a category id in `SystemSetting`). That's two places to keep in step, for a default that
  can't move anyway.
- **New students as a label in the frontend only.** It couldn't be renamed or recoloured, and colour group C wouldn't see its
  colour.
- **A copy of the icon set in each repo** (as mission categories and how-to guides do). The copies drift, and then the server
  refuses an icon the picker offered.
- **Raising `version` when a delete moves notices.** Every form open on one would get "someone else changed this notice", naming
  someone who never touched it.
- **Filtering on the server.** That needs another parameter and makes "seen when drawn" harder. The board is small.
- **One categories table for tasks and notices** (with a kind column). The two lists have different fields, access (Tools / HR)
  and colour groups.
