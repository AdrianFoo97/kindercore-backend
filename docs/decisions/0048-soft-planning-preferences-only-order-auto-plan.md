# 0048. A subject's preferred days, per class, are soft: they only order Auto-plan's choices and mark a lesson quietly

- **Status:** Proposed (architect, 2026-12-21). **Built in dev,** not yet committed, going out in 1.263.0 (FB-121, `requirements/operations-planner.md` BR-PLAN-78 to 89).
  User, 2026-12-21: "for the subject, allow user to choose a preffered day. and when during auto plan, it should try to fulfil
  the prefered day." Then: the days are **per class**; a preference beats spreading the lessons, within the daily limit; a
  lesson moved by hand gets a quiet marker. Follows 0010 and 0011; changes neither.
- **Recorded:** 2026-12-21

## Context
Every planner rule so far is hard. `blockProblems` (`services/planner/rules.logic.ts`) refuses a block that breaks one, on every
path, and the browser mirrors each rule (0010). A preferred day is different. A lesson on another day is still a valid
timetable, and the planner may put it there by hand. If it were added as a rule, Auto-plan would leave lessons unplaced, and
drag, swap, undo and load would refuse a valid week.

## Decision

### Stored beside the weekly lessons per class
- **`Subject.classPreferredDays`**: a nullable JSON map from class id to weekdays (0 = Monday to 4 = Friday), sorted, each day
  once. A class with no days isn't in the map; an empty map is stored as null.
- It sits next to `classLessons` (class id → lessons a week) and is saved and copied the same way.
- `classLessons` keeps its shape. Changing its values to objects would break `lessonCountProblems`, its browser mirror in
  `dropCheck.ts`, and any older server or page during a deploy.
- What was picked is kept as picked. All five days stays all five and works the same as none (BR-PLAN-79).

### Never a rule
- It isn't in `blockProblems` or the browser mirror, and no path refuses or flags a block for it. 0010's "a new rule goes in
  both" doesn't apply.
- It doesn't count in the editor's "break a rule" chip, doesn't stop Publish or scheduling, and sends no bell.

### Auto-plan: a sort key, and a guarantee
- In `services/planner/autoPlan.logic.ts`, the preferred days of the class being placed come first in the day order, **before
  spreading**. The daily limit (`maxPerDay`, a hard rule) still caps them (BR-PLAN-82).
- The key comes **before the seeded tie-break**, so a preference acts the same on every run. The seed still only chooses between
  equally good options.
- **It can never cost a lesson** (BR-PLAN-81). If a run with preferences leaves anything unplaced, Auto-plan also plans without
  them. It keeps whichever run places more, and the one with preferences when both place the same number.
- **Auto-plan says what it couldn't meet** (BR-PLAN-83, 84). See "What Auto-plan sends back".

### What Auto-plan sends back
`POST /api/planner/blocks/auto-plan` answers with codes, never sentences. The screen words them (UI-CONVENTIONS §5).

| Field | What |
|---|---|
| `lessons`, `tasks` | How many lessons and how many task blocks (e.g. lunch) it placed. Today's `added` counts both, so "Planned 42 lessons" counts lunches too. `added` stays, for older pages |
| `completed` | Locked lessons it filled in, as today |
| `unplaced` | As today, plus `code`: `NO_TEACHER_ALLOWED` or `NO_FREE_TIME`. `reason` (today's sentence) stays, for older pages |
| `missedPreferences` | One row for each class and subject that missed its preferred days, shape below |

`missedPreferences` row: `{ classId, className, subjectId, subjectName, lessons, preferred: number[], used: number[],
reasons: { day, code }[], blockIds: string[] }`.
- `lessons`: how many missed, counted as BR-PLAN-83 says. Only lessons Auto-plan placed count. Locked ones aren't listed
  (BR-PLAN-85).
- `preferred`: the class's preferred days. `used`: the other days those lessons went on.
- `reasons`: **one for each preferred day that wasn't used to the full**, not one for the row. Two preferred days can miss for
  different reasons. The screen joins them when they are the same.
- `blockIds`: the lessons placed off their preferred days, for "Show".

The reason codes, checked in this order for each preferred day:

| Code | Auto-plan can tell because |
|---|---|
| `CLASS_DAY_OFF` | The class doesn't run that day |
| `BRANCH_CLOSED` | The branch is closed that day, or its opening hours leave no room for the lesson in the class's hours |
| `TIME_TAKEN` | The class has no free stretch long enough that day: locked lessons, tasks or other lessons fill it |
| `NO_TEACHER_WORKS` | No teacher who may teach this subject and class works that day during the class's hours |
| `NO_TEACHER_FREE` | Some do, but at every free stretch each is booked (another lesson at any branch, lunch, a task) |
| `FOR_OTHER_LESSONS` | The day had room, but this week is the run without preferences, because it places more lessons (BR-PLAN-81) |

- **The reason is worked out at the moment the lesson went elsewhere**, against the week as it was then. Later lessons may fill
  the day afterwards, and that is not why this lesson moved. When the run without preferences is kept, the reasons are worked
  out at the end, and a day that had room gets `FOR_OTHER_LESSONS`.
- The designer's single `reason` becomes `reasons` for that cause. Everything else in their shape stands.
- **Block ids:** `autoPlan()` takes `newId`, as `planBranchCopy` does, and gives each block it places its id. The service
  saves the blocks with those ids, so `blockIds` are the real ones. Tests pass a counter, so results stay exact. Once the
  planner undoes or replans, an id may be gone; "Show" then finds nothing, and the screen must cope.

### The marker is worked out in the editor
- In the browser, from the subject's days for that class and the block's day, in one small pure function. A lesson whose subject
  has no days for its class never shows it.
- The days reach the browser only through `GET /api/planner/subjects`, which only planners and HR can read (`plannerOrHr()`).
- Never in the staff timetable the server sends (`staffTimetable.service.ts` names its subject columns), the published snapshot,
  or the week's export (BR-PLAN-87).

### Later soft preferences
A teacher's preferred time, for example, would follow the same pattern: stored as data, a sort key in Auto-plan, and a quiet
marker in the editor.

## Consequences
- A preference may go unmet with no refusal anywhere. The report and the marker are the only places that say so.
- The extra run without preferences happens only when something is unplaced. Auto-plan is pure and in memory, so it stays fast.
- A greedy order can still miss a better week. Meeting every preference wherever possible would need a search, which this
  rules out.
- Saving a subject replaces the whole map, as `classLessons` already does. Two planners changing different classes of one
  subject at the same moment: the last save wins for both.
- When subjects become school-wide (0013, accepted, not built), this map moves to the branch's assignment row with `classLessons`.

## Alternatives rejected
- **A rule that Auto-plan may break.** It would need a second kind of rule in `blockProblems` and in the browser mirror, and
  every path would have to know which kind it hit.
- **A score for the whole week, with a search.** Better weeks, but much more code, slower, and harder to explain when a
  preference goes unmet.
- **Preferences first in the order the needs are placed.** Placing the hardest needs first is what keeps lessons from going
  unplaced. A preference mustn't outrank it.
- **One list of days for the whole subject.** Two classes sharing a hall need different days (user, 2026-12-21).
- **The marker worked out on the server.** The editor already has the subject and the block. A server field would have to be
  kept out of every staff reply.
