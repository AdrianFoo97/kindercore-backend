# Colours picked by the system (subjects, task categories, teachers) — Requirements

- **Status:** Agreed; **partly built, in production**: the **task category** form
  (Settings → Task categories) gets its colour from the system, with Change colour and no grid, kept apart from subjects'
  and other categories' colours (BR-COLOUR-12), with a quiet note when a colour is shared. **Also built (v1.223.0, in
  production):** the **notice category** form (Settings → HRMS → Employee Relations → Notice categories),
  group C, the same way; the starting list's colours set by meaning (`staff-noticeboard.md` §14.10). **Not built:** the subject form (a
  grid), the staff record (a colour code box and "Randomize"), and Change colour for a placeholder teacher (its colour is
  already set by the system). The user answered questions 1 to 5 on
  2026-11-30. Question 6 (editing) wasn't asked separately: the recommendation is the working default, and the user may
  still change it.
- **Owner (business):** Whoever plans the timetable (Tools module; the "Plan the timetable" function once `operations-planner.md` BR-PLAN-47 is built); for teachers, whoever edits staff records
- **Last updated:** 2026-12-31
- **Related:** `school-lists.md` (a subject's colour is school-wide, BR-LIST-13; the move's colour pick, BR-LIST-30);
  `task-categories.md` (a task takes its category's colour, BR-TCAT-4, 8, 15, 18); `operations-planner.md` (placeholder
  teachers); `staff-noticeboard.md` §14 (notice categories, colour group C, BR-NB-46); backlog FB-17.

## 1. Business context and goal
The user, 2026-11-30, on the "New Subject" pop-up (Name, a grid of 12 colours, Default duration, Most per day per class):

> "for a new subject, don't allow user to choose color, the system automatically assigns a color that is not used before for
> the subject. same for subject, class. allow user to click a button to change (the system randomizes a color that is not used
> before)"

**What happens today (checked in the code and the dev data, 2026-11-30):**

| List | Has a colour? | How it's set today |
|---|---|---|
| Subject | Yes | Settings → Timetable, a grid of 12. **Every new subject starts on red**, whatever is already red. On the dev data, 10 subjects use 5 colours (each subject exists once per branch, same colour). |
| Class | **No.** A class has a name, capacity, days and hours; no colour. Its pop-up shows no colour. | — |
| Task | Yes, today | The Planner's task pop-up gives a task its category's colour; the old Settings → Tasks page lets a colour be picked. Once `task-categories.md` is built a task has **no colour of its own** (BR-TCAT-8). |
| Task category | Fixed today (5) | Once `task-categories.md` is built: picked by the planner on the category form (BR-TCAT-4). |
| Teacher | Yes | Staff record (Edit teacher). A **new** teacher already gets a colour no other teacher has. The field is a **free text box** for a colour code, with a "Randomize" button that gives a random colour no other teacher has. On the dev data, 24 teachers use 19 colours. |
| Placeholder teacher | Yes | **Already picked by the system**, different from every other teacher; nothing to change it with. |

**The cost today:** colour is how a planner and staff read a timetable at a glance. When two subjects share a colour, or a task
looks like a lesson, the timetable is slower to read and mistakes are easier (a teacher reads "green" as Malay when it's lunch).
Picking a colour is also a small decision nobody needs to make.

**Goal:** every new item gets, on its own, a colour that nothing it sits beside already has. The planner never picks from a
grid; if they don't like the colour, one button gives another unused one. Existing colours never change by themselves.

**How we'll know:** after release, no two subjects or task categories added since share a colour while the palette still has a
free one.

## 2. Actors
| Actor | What they do here |
|---|---|
| Anyone who may manage subjects (Settings → Timetable; access through access roles, today the Tools module; changing to the "Plan the timetable" function, `operations-planner.md` BR-PLAN-47) | Adds a subject (colour set by the system); presses **Change colour** on a new or existing one |
| Anyone who may manage task categories (`task-categories.md`; today the Tools module; changing to the "Plan the timetable" function) | The same, for a task category |
| Anyone who may edit a staff record's colour, and anyone who may manage placeholder teachers in the Planner | The same, for a teacher or placeholder |
| Staff member | Sees the colours on their timetable; does nothing here |

## 3. Scope
**In:**
- Subjects (always — the user's request).
- Task categories, and teachers with placeholder teachers (user 2026-11-30, questions 2 and 3).
- Notice categories on the staff noticeboard, their own group C (user 2026-12-01, `staff-noticeboard.md` §14, Q17; built
  v1.223.0). *Retired once `staff-noticeboard.md` §20 is built (agreed 2026-12-30, not built): notice categories become a
  fixed list set by the app, with fixed colours and no Change colour (BR-NB-105). Group C then holds nothing.*
- The colour given to a new item, the **Change colour** button, which colours count as "used", and what happens when every
  colour in the palette is used.
- Every way a new item is made, not only the pop-up (BR-COLOUR-9).

**Out / later:**
- Recolouring existing items. Nothing already saved changes colour (BR-COLOUR-7). The planner can press Change colour on any
  item they want to fix.
- Classes: they stay without a colour (user 2026-11-30, question 1 a). Blocks are coloured by subject or task category.
- Tasks: once `task-categories.md` is built a task has no colour of its own (BR-TCAT-8), so there's nothing to pick.
- Colours elsewhere in the app (lead labels, mission and SOP categories, position stars). Not asked for.
- Choosing a colour by hand from a grid or a colour code. Removed by this change (BR-COLOUR-5).

## 4. User stories
- As a planner, I want a new subject to come with a colour no other subject has, so I don't have to choose and the timetable
  stays easy to read.
- As a planner, I want one button that gives me a different unused colour, so I can change one I don't like without a grid.
- As a staff member, I want a lesson and a task never to look alike, so I read my day correctly at a glance.

## 5. Use cases

### UC-COLOUR-1 Add an item
Actor: planner (or staff-record editor, for a teacher). Preconditions: may add the item.
1. The planner opens "New subject" (or a new task category, teacher or placeholder).
2. The form already shows a colour: one not used by any item in the same group, and as far round the colour wheel from those
   in use as the palette allows (BR-COLOUR-1, 2, 12). There is no grid and no colour code to type.
3. The planner fills in the rest and saves. The item keeps the colour shown.

Alternative flows:
- 2a. Every palette colour is used: the form shows a generated colour, clearly different from those in use (BR-COLOUR-4).
- 2b. The planner presses **Change colour**: see UC-COLOUR-2.
- 3a. Cancel: nothing is saved.

### UC-COLOUR-2 Change an item's colour
1. On the add or edit form, the planner presses **Change colour**.
2. The colour shown changes to another one at random, not the one shown before, not used by any other item in the group, and
   well apart from the colours in use (BR-COLOUR-6, 12).
3. They can press again for another. Save keeps the colour shown; Cancel keeps the item's saved colour.
4. On save of an existing item, its blocks show the new colour everywhere it's read (BR-COLOUR-8).

## 6. Business rules
| ID | Rule | Source |
|---|---|---|
| BR-COLOUR-1 | **A new item's colour is set by the system**, never picked. When a subject, task category, teacher, placeholder teacher or notice category is added, its form opens already showing a colour that **no other item in its group** has (BR-COLOUR-2). | User 2026-11-30 ("don't allow user to choose color, the system automatically assigns a color that is not used before") |
| BR-COLOUR-2 | **"Used" means used now by another item in the same group.** The groups are: **(A) subjects and task categories together**, because both colour blocks side by side on the Class and Teacher views and the staff timetable; **(B) teachers and placeholder teachers together**, because they colour the Planner's Task view and teacher rows; **(C) notice categories** (New students included), which only colour the staff noticeboard (`staff-noticeboard.md` BR-NB-46; user 2026-12-01, Q17). A colour in one group is not "used" in another. Only items that exist count: a deleted item's colour is free again (the colour copied into past timetables when it was deleted doesn't count). Colours are compared ignoring capitals. | User 2026-11-30 ("not used before"); groups: User 2026-11-30 (Q4); deleted items free: BA |
| BR-COLOUR-3 | **The palette.** The system picks from one shared list of clearly different colours (today's planner list of 15, without grey). Grey isn't offered, because on the timetable grey means time outside working or class hours (BR-PLAN-28). | User 2026-11-30 (a colour "not used before"); one list: architect (one copy); without grey: User 2026-11-30 (Q5) |
| BR-COLOUR-4 | **When every palette colour in the group is used**, the system makes a new colour: the one **as far as possible from every colour in use** in the group, and as easy to read as the palette's. It never falls back to reusing a colour while it can make one. | User 2026-11-30 (Q5); as built for placeholder teachers |
| BR-COLOUR-5 | **No hand-picked colour.** The add and edit forms show the colour as a swatch with a **Change colour** button. There's no grid of colours and no box to type a colour code (the staff record's colour-code box and its "Randomize" go). The same on the subject, task category, staff record, placeholder and notice category forms. | User 2026-11-30 (request; Q3: teachers and placeholders); on the edit form: Q6, working default (BA recommendation, not asked separately) |
| BR-COLOUR-6 | **Change colour** gives a random colour that is **not the one shown** and **not used by another item in the group** (BR-COLOUR-2), from the palette and kept apart from the colours in use (BR-COLOUR-12), or made as BR-COLOUR-4 says if the palette is used up. It only changes the form; Save keeps it, Cancel keeps the saved colour. It's offered on the add form and on the edit form. | User 2026-11-30 ("click a button to change (the system randomizes a color that is not used before)") |
| BR-COLOUR-7 | **Existing colours never change by themselves.** Releasing this, adding or deleting other items, or the palette changing never changes a saved item's colour. Items that share a colour today keep sharing it until someone presses Change colour on one. Today's five task categories keep their colours when they're moved into the list (BR-TCAT-15), even where a subject has the same one. | House rule (no silent changes); BR-TCAT-15 |
| BR-COLOUR-8 | Changing an existing item's colour shows at once wherever the item is shown: the Planner, every draft, scheduled, published and past timetable that uses it, and the staff app. No warning or count is needed: a colour breaks no planning rule. | As built (colours are read live, `school-lists.md` implementation notes); BR-TCAT-8 for categories |
| BR-COLOUR-9 | **Every way a new item is made** follows BR-COLOUR-1: the add form, the move to school-wide lists (`school-lists.md`), today's five categories (BR-TCAT-15, which keep their set colours), the starting list of notice categories (`staff-noticeboard.md` BR-NB-53, whose colours are set once by meaning; user 2026-12-01, Q17) and any later import or copy. Exception: an item made **from an existing one** keeps that one's colour, so nothing staff see changes: a subject copied to another branch (today), a split in the move (BR-LIST-31), and a colour the planner picks for a merged subject in the move's preview (BR-LIST-30, a pick between the merged subjects' own colours). | BA; move exceptions: `school-lists.md` BR-LIST-6 (nothing staff see changes) |
| BR-COLOUR-10 | **Two items may still share a colour**: kept from before (BR-COLOUR-7) or two items added at the same moment by two people. Saving is never refused because of a colour. When an item's colour is also used by another in its group, its form says so quietly ("Malay has this colour too") next to Change colour. | Architect (prefer unused, not refuse); quiet note: BR-TCAT-18 |
| BR-COLOUR-12 | **A free colour is also kept apart from the colours in use.** "Apart" is measured round the colour wheel (360 degrees): a free colour's distance is how far it is from the **nearest** colour in use in the group (BR-COLOUR-2). **(a) A new item** gets the free palette colour with the **largest** distance; on a tie, the first in palette order (so an empty group starts on the palette's first colour). **(b) Change colour** picks at random among the free palette colours, other than the one shown, that are **at least 30 degrees** from every colour in use; if none is that far, it gives the free one, other than the one shown, with the largest distance. A colour in use with no real place on the wheel (a grey, black or white kept from before) still counts as used but isn't measured from. Made colours are already as far as possible (BR-COLOUR-4). | Designer review 2026-12-01 (a new category got amber next to Duty's orange; BR-COLOUR-3 "clearly different"); farthest-first, 30 degrees and greys: BA working default |
| BR-COLOUR-11 | Telling a task from a lesson **never depends on colour alone**: task blocks stay hatched with their icon in the Planner, and on the staff app's Timetable use the soft lilac-grey task fill with a left bar in the category's colour and the icon in a deeper shade of it, never the lesson's wash (BR-TCAT-17, 18), even though categories and subjects now avoid each other's colours. | BR-TCAT-18 |

## 7. Acceptance criteria
| ID | Given / When / Then | Rules |
|---|---|---|
| AC-COLOUR-1 | Given subjects in red, orange and green, when the planner opens "New subject", then the form shows a colour that is none of those, and no grid of colours. When they save, the subject has that colour. | 1, 2, 5 |
| AC-COLOUR-2 | Given the task category Break in green and no subject in blue, when the planner adds a subject, then it isn't given green. | 2 |
| AC-COLOUR-3 | Given a teacher in blue and no subject or category in blue, when the planner adds a subject, then blue may be given to it (teachers are another group). | 2 |
| AC-COLOUR-4 | Given every palette colour used by a subject or category, when the planner adds a subject, then it gets a colour that no subject or category has, not grey, and readable as a block. | 3, 4 |
| AC-COLOUR-5 | Given a new or existing subject showing teal, when the planner presses Change colour, then the colour shown is not teal and not used by any other subject or category. Pressing again gives another such colour. | 6 |
| AC-COLOUR-6 | Given an existing subject in purple, when the planner presses Change colour and then Cancel, then the subject is still purple everywhere. When they press Change colour and Save, then its lessons show the new colour in the Planner, on the published timetable and in the staff app. | 6, 8 |
| AC-COLOUR-7 | Given two subjects both green before release, when the release is installed, then both are still green, and each one's edit form says the other has this colour too. Saving either without pressing Change colour is allowed. | 7, 10 |
| AC-COLOUR-8 | Given a subject deleted while it was orange, and no other item in orange, when the planner adds a subject, then orange may be given to it. A past timetable that showed the deleted subject still shows it in orange. | 2, BR-LIST-27 |
| AC-COLOUR-9 | Given the release, when the five task categories are created (BR-TCAT-15), then they keep their set colours (Teaching red, Break green…), even where a subject has the same colour. | 7, 9 |
| AC-COLOUR-10 | Given the move to school-wide lists with Malay in green at two branches, when the move runs, then the one school-wide Malay is green. A subject split off in the preview keeps its colour. | 9 |
| AC-COLOUR-11 | Given subjects in red and green, when the planner adds a task category, then it isn't given red or green, and the form has Change colour and no grid. | 1, 2, 5 |
| AC-COLOUR-12 | Given a placeholder in sky blue, when someone adds a teacher, then the teacher isn't given sky blue; the staff record shows the colour with Change colour and no colour-code box. When a placeholder is added, then it isn't given any teacher's colour. | 1, 2, 5 |
| AC-COLOUR-14 | Given the only colour in use in the subjects-and-categories group is Duty's orange (#f97316), when the planner adds a task category, then it's given blue (#3b82f6, the free palette colour farthest round the wheel from orange), not amber (#f59e0b) or red (#ef4444). Given no colour in use at all, a new subject is given red (the palette's first). | 12 |
| AC-COLOUR-15 | Given subjects in red (#ef4444), orange (#f97316) and green (#22c55e) and a new subject showing blue, when the planner presses Change colour any number of times, then it never shows amber (#f59e0b, about 13 degrees from orange) or rose (#f43f5e, about 10 degrees from red), nor blue twice in a row, nor any colour in use. | 6, 12 |
| AC-COLOUR-13 | Given a subject and a task category of the same colour (kept from before), then on the Planner's Class view the task is hatched with its icon and the lesson is plain; on the staff app's Timetable (phone and desktop grid) the task uses the soft lilac-grey task fill with a left bar in that colour and its icon in a deeper shade of it, and the lesson keeps its colour's wash, so the fill and the icon tell them apart. | 11 |

## 8. Data, privacy and audit
- No new data: an item's colour is already stored. No personal data.
- No change log: a colour is set-up data (as for task categories, `task-categories.md` section 8).

## 9. Notifications and reports
None. A changed colour isn't announced; staff simply see it.

## 10. Non-functional needs
- Who may press Change colour is whoever may edit the item today; nothing new.
- The colours must stay readable as a block tint and as a dot, including made colours (BR-COLOUR-4). The look is the
  designer's.
- Volume: a school has tens of subjects and categories, and tens of teachers; with a palette of about 14, made colours
  (BR-COLOUR-4) will be needed for teachers in most schools, and for subjects and categories in larger ones.

## 11. Edge cases
- **Two planners add a subject at the same moment** and both get the same free colour: both save (BR-COLOUR-10); the form of
  each then says the other has it too.
- **A colour freed by a deletion** can be given to a new item, so a past timetable may show the deleted item and a new one in
  one colour. Names tell them apart; the past timetable is for reference only.
- **Group A larger than the palette** (e.g. 10 subjects + 6 categories): made colours, each as far as possible from those in
  use, so later ones get closer together. Change colour still never gives one in use.
- **The user doesn't like a made colour:** Change colour again.
- **The palette is nearly used up** and every free colour sits close to one in use (e.g. only amber is left, next to orange):
  the free colour is still given (BR-COLOUR-12 b falls back to the farthest free one); made colours only start once the
  palette is used up (BR-COLOUR-4).
- **A colour shared across groups** (a teacher and a subject both blue) is expected: on the Class and Teacher views blocks are
  coloured by subject or category, and only the Task view uses teacher colours (BR-TCAT-17).

## 12. Open questions

None open. Question 6 is a working default (below).

| # | Question | Options | Recommendation | Answer (date) |
|---|---|---|---|---|
| 1 | **"Same for … class":** classes have no colour today. Did you mean classes should get one, or the task categories (the other coloured list in the Planner)? | (a) Classes stay without a colour; the rule covers subjects and task categories. (b) Classes get a colour, set by the system with Change colour, shown as a dot beside the class name (Planner class rows and chips, the staff app's "By class"); it never colours a block. | **(a).** Blocks are already coloured by subject or category, so a class colour would have nowhere to show but a dot, and would be a fourth meaning for colour. If (b), classes are their own group, so they don't use up subject colours. | **(a)**. User, 2026-11-30 → section 3 (classes out) |
| 2 | Include **task categories** (Settings → Operations → Task categories, agreed in FB-16 with a colour picked on the form)? | (a) Yes: set by the system, Change colour, no grid. (b) No: the category form keeps its grid. | **(a).** Category colours sit beside subject colours on the timetable; picking them from one group is what keeps a lunch break from looking like Malay. Changes BR-TCAT-4 ("a colour" becomes "set by the system"). | **(a)**. User, 2026-11-30 → BR-COLOUR-1, 5; BR-TCAT-4, 18 updated |
| 3 | Include **teachers and placeholder teachers**? Today a new teacher already gets an unused colour and a placeholder's is set by the system, but the staff record has a box to type any colour code. | (a) Yes: the colour-code box goes; Change colour on the staff record and on the placeholder form; teachers and placeholders form one group. (b) No: leave teachers as they are. | **(a).** It's almost how it works today, one behaviour everywhere is easier to learn, and today's "Randomize" doesn't look at placeholders, so a teacher can get a placeholder's colour. | **(a)**. User, 2026-11-30 → BR-COLOUR-1, 2, 5, AC-COLOUR-12 |
| 4 | **"Not used" by whom?** | (a) Only the same list (subjects against subjects, categories against categories). (b) Subjects and task categories together; teachers and placeholders together, separately (BR-COLOUR-2). (c) Everything together, teachers included. | **(b).** Subjects and categories are the blocks that sit side by side, so they shouldn't share a colour. Teachers only colour the Task view, so a teacher and a subject in one colour don't clash; putting them together (c) would use the palette up quickly (24 teachers on the dev data). The architect recommends the same. | **(b)**, two groups. User, 2026-11-30 → BR-COLOUR-2 |
| 5 | **The palette, and when it's used up.** | Palette: (a) today's planner list of 15; (b) the same without grey. When used up: (c) make a new colour, as far as possible from those in use (as placeholders do today); (d) reuse the least-used colour. | **(b) and (c).** Grey reads as "not working" on the timetable; a made colour never clashes, while reusing one brings back the problem this change removes. | **(b) and (c)**, as stated in the question. User, 2026-11-30 → BR-COLOUR-3, 4 |
| 6 | **Editing an existing item:** the swatch and Change colour only, or keep a grid there? | (a) Change colour only, on add and on edit. (b) A grid on edit only. | **(a).** Your words ("click a button to change") and one way to do it everywhere. | Not asked separately. **(a)** is the working default (BA recommendation); the user may change it → BR-COLOUR-5, 6 |

## 13. Implementation notes (for developers)
- The subject pop-up with the grid of 12: `kindercore-frontend/src/pages/settings/TimetableSettingsPage.tsx` (its own
  `PRESET_COLORS`, a new item starts on `PRESET_COLORS[0]`; `hasColor` is false for classes). The old task colour pick on the
  same page goes with BR-PLAN-45.
- Three palettes today: `pages/planner/plannerStyle.ts` `PRESET_COLORS` (15, includes grey `#64748b`), the 12 in
  `TimetableSettingsPage.tsx` and `EditTeacherPage.tsx` (includes grey `#6b7280`), and `PLACEHOLDER_COLORS` (12) in
  `pages/planner/placeholderColor.ts`. BR-COLOUR-3 wants one.
- The picking rule already exists once: `freeColor(taken)` in `placeholderColor.ts` (first free palette colour, else the hue
  furthest from all in use). Architect: it moves to `src/utils/freeColor.ts` with an "after" argument for Change colour.
  `EditTeacherPage.tsx` has its own `pickUnusedColor` / `randomUnusedHexColor` (random hue, not furthest), and its
  "Randomize" passes only teachers, not placeholders.
- Classroom has no colour column (`Classroom` in `kindercore-backend/src/db/schema.ts`; `Classroom` type in
  `kindercore-frontend/src/types/index.ts`); none is added (Q1 a).
- BR-COLOUR-12 (2026-12-01): today `freeColor` in `kindercore-frontend/src/utils/freeColor.ts` returns the **first** free
  palette colour, and `changedColor` a random one among **all** free colours; both need the distance rule. Its `hueOf` reads a
  grey as hue 0 (red); BR-COLOUR-12 says a grey isn't measured from. Palette hues today (degrees): red 0, orange 25, amber 38,
  lime 84, green 142, teal 173, cyan 189, blue 217, indigo 239, violet 258, purple 271, fuchsia 292, pink 330, rose 350.
- No server refusal of a shared colour (BR-COLOUR-10); the server keeps accepting the colour the form sends.

## Change log
| Date | Change |
|---|---|
| 2026-11-30 | First draft from the user's request on the "New Subject" pop-up. Today's colour behaviour checked in the code and dev data. Architect's input folded in (one picking rule, subjects and categories in one group, prefer unused rather than refuse). Open questions 1–6. Backlog FB-17. |
| 2026-11-30 | The user answered questions 1 to 5: classes stay without a colour (1 a); task categories (2) and teachers with placeholders (3) included; two colour groups (4 b); the 15 planner colours without grey, and a made colour farthest from those in use when all are used (5). Question 6 (Change colour only, on add and edit) taken as the working default. Conditional wording removed from BR-COLOUR-1 to 5 and AC-COLOUR-11, 12. **Status: Agreed, not built.** `task-categories.md` BR-TCAT-4, 18 updated to match. |
| 2026-12-01 | From the designer's review of the built Task categories page (a new category given amber beside Duty's orange): **BR-COLOUR-12** added (a new item gets the free colour farthest from those in use; Change colour picks at random among free colours at least 30 degrees from any in use), with AC-COLOUR-14, 15; UC-COLOUR-1, 2 and BR-COLOUR-6 point to it. A working default, not asked of the user. |
| 2026-12-01 | Notice categories added (user, 2026-12-01, `staff-noticeboard.md` Q17): a third colour group, **(C) notice categories**, set by the system with Change colour; the starting list's colours set once by meaning. BR-COLOUR-1, 2, 5, 9 and scope updated. Agreed, not built. |
| 2026-12-01 | As built (v1.218.0, on the test site, not yet in production): the task category part is built (BR-COLOUR-1, 2, 5, 10, 12 on the task category form). Subjects, teachers and placeholders not built. Status updated; no rule changed. |
| 2026-12-01 | As built (v1.223.0, on `dev`, not yet on test): the notice category part (group C; BR-COLOUR-1, 2, 5, 10, 12 on the notice category form; starting colours by meaning, BR-COLOUR-9). Status updated; no rule changed. |
| 2026-12-14 | Pointer: planning the timetable is moving from the Tools module to a "Plan the timetable" access function (`operations-planner.md` BR-PLAN-47 to 59, agreed 2026-12-14). The Planner actor now says so. No rule here changed. |
| 2026-12-20 | Status corrected: the task category and notice category parts are in production; subjects, the staff record and Change colour for placeholders aren't built. No rule changed. |
| 2026-12-30 | Notice categories become system-only (user, `staff-noticeboard.md` §20, agreed, not built): a fixed list with fixed colours, no Change colour. Group C is retired once that's built; the scope line notes it. No other rule changed. |
| 2026-12-31 | **As built (the designer's change, on dev, not released; `task-categories.md` BR-TCAT-18):** on the staff app's Timetable, phone and desktop grid, a school task uses the soft lilac-grey task fill with its icon, never the lesson's wash; the Planner keeps the stripes. BR-COLOUR-11 and AC-COLOUR-13 reworded. |
| 2026-12-31 | BR-COLOUR-11 and AC-COLOUR-13 aligned with `task-categories.md` BR-TCAT-17 kept on the staff Timetable (main session's decision for the user): the task fill stays soft lilac-grey; the category colour shows on the left bar and, deeper, on the icon. |
