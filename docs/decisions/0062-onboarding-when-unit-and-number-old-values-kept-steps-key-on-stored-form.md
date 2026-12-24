# 0062. Onboarding When is a unit and a number, stored as today's values extended (never rewritten); the steps key hashes what is stored, matching compares meaning; the release is one-way

- **Status:** Proposed (design by the architect, 2026-12-24, not built). FB-141, `requirements/staff-onboarding.md` §6.7
  (BR-ONB-49 to 61, AC-ONB-39 to 50). The user chose "Number + unit" on 2026-12-24. They also answered Q2 (Month 1 is the
  whole first month, from day 1) and Q3 (Before start takes no number). **Supersedes 0043 in part:** its When type and its
  fixed list of periods. 0043's steps key, one-task ticks, Before start rule and dates worked out on the server all stay.
  Follows 0004.
- **Recorded:** 2026-12-24

## Context
0043 fixed the When to `'beforeStart' | 'firstDay' | 'week1' | 'week2' | 'month1' | 'month2' | 'month3' | number` (a number
is the day). Values in that form are saved in Settings (`staff_onboarding_tasks`, `staff_self_onboarding_tasks`) and in
every joiner's two copies on their `Teacher` row (`onboardingProgress`, `selfOnboardingProgress`).

Three things depend on the stored text:
- **The steps key** (`stepsKeyOf`) hashes each step's When. A screen opened before the release holds a key, and a tick sends
  it back. If the release changed how an old value is read or hashed, that tick would get 409 `STEPS_CHANGED`.
- **"Update to latest steps"** (`differsFrom` / `sameStep`) compares a person's copy with Settings. If Settings were re-saved
  in a new form while copies kept the old one, every list would look out of date.
- **Unknown values are dropped.** `cleanItem` (server) and `validWhen` (browser) read a When they don't know as Any time.
  The tick, "Mark all done" and Settings saves then write the whole list back.

## Decision

### The stored form: today's values plus more of the same pattern
- `when?: 'beforeStart' | 'firstDay' | \`week${1..52}\` | \`month${1..12}\` | number /* Day, 1 to 365 */`. Missing = Any
  time. Every value saved today is already one of these and keeps its meaning. The one change is BR-ONB-54: Month 1 now
  opens on day 1, and its due date stays. **Nothing is rewritten**: no start-up step, no migration.
- New saves write Day N as the number N (Day 1 is `1`), Week N as `weekN` and Month N as `monthN`. `'firstDay'` is never
  written again, but it always reads as Day 1.
- **One parser, `parseWhen(raw, kind)`** in `services/checklist.logic.ts`. It returns the stored value or the reason.
  `whenProblem` and `cleanItem` both use it. It reads:
  - Any time: missing or `null`.
  - `'beforeStart'`: on HR's list only. Otherwise "Before start is only for HR’s tasks." (unchanged).
  - `'firstDay'`, kept as is.
  - A whole number from 1 to 365, kept as is. Otherwise "Use a whole number from 1 to 365."
  - `'day' | 'week' | 'month'` followed by digits. Leading zeros are the number itself (BR-ONB-51). `dayN` is saved as the
    number N; `weekN` and `monthN` are saved without the leading zeros.
  - The unit alone (`'week'`) → "Enter a number."
  - The unit followed by anything that isn't a whole number in range (`'week0'`, `'week53'`, `'week1.5'`, `'week-2'`,
    `'weeksix'`) → "Use a whole number from 1 to ⟨365 / 52 / 12⟩."
  - Anything else → "Choose when this task is due." (unchanged).
  The settings save puts the task's name in front, as today. The words are the editor's words (a parity test keeps the
  limits and words in step).
- The limits are `WHEN_UNITS = { day: 365, week: 52, month: 12 }`. They replace `WHEN_PERIODS` and `MAX_WHEN_DAY`.

### Meaning, for groups and matching: `whenKey`
- `whenKey(when)` (`checklist.logic.ts`) gives one key per meaning: `'any' | 'beforeStart' | 'day<N>' | 'week<N>' |
  'month<N>'`. `'firstDay'` and `1` are both `'day1'`. `'week1'` and `'day7'` stay different (BR-ONB-59). This is the
  group key sent to screens (`GroupKey`), so a `'firstDay'` task and a Day 1 task share one "First day" group (BR-ONB-56).
- `sameStep`, `differsFrom` and the same-When match in `updateToSteps` (`onboardingSteps.logic.ts`) compare `whenKey`. A
  copy still holding `'firstDay'` against Settings re-saved as `1` is therefore not out of date (BR-ONB-58).
- **`stepsKeyOf` keeps hashing the stored value exactly as today** (`stepOf`: `t.when ?? null`, never `whenKey`). The stored
  lists don't change and old values read back the same, so every key worked out before the release equals the key after
  it. A tick sent from a page opened before the release still saves (AC-ONB-47). The two uses are kept apart on purpose:
  the key catches a change to *this list*; matching asks whether two lists *mean* the same.

### Dates, order and the current period (`services/onboardingDates.logic.ts`)
- `spanOf(key, dayOne)`:
  - **Day N:** due on day N, opens 7 days before, never before day 1 (as today).
  - **Week N:** days 7N−6 to 7N.
  - **Month N:** from `addMonthsClamped(dayOne, N−1)` to the day before `addMonthsClamped(dayOne, N)`. So Month 1 starts on
    day 1, and Months 2 and 3 are as today.
  - Before start and Any time: as today.
- **Order** (BR-ONB-56): state, then due date, then start date (earliest first; Before start has none and comes first),
  then Before start, Month, Week, Day, then the smaller number. Any time comes last within its state.
- **The current period** (BR-ONB-57) becomes:
  - `{ kind: 'startsOn', day }`
  - `{ kind: 'firstDay' }` on day 1
  - `{ kind: 'week', n }`, where n = whole weeks since day 1 + 1, with no upper limit
  - `{ kind: 'after', key }` once at least one dated group exists and every dated group in both lists has passed its due
    date. Dated means not Before start and not Any time. `key` is the group with the latest due date; a tie is settled by
    the order above.
  `currentPeriodOf` takes the groups (`summaryOf` already builds them). `'in'` and `'afterMonth3'` go.

### The release is one-way
An older version reads `week3` to `week52` and `month4` to `month12` as Any time. Its next whole-list write would then lose
them for good: a tick, "Mark all done", "Update to latest steps", or a Settings save. Once one such value is saved, going back
to an older version costs those timings.
- Before any rollback, look for them with a read-only `REGEXP` on the JSON text of the two settings and the two `Teacher`
  columns: `"when": ?"(week([3-9]|[1-5][0-9])|month([4-9]|1[0-2]))"`. If any exist, accept losing them or fix forward.
- A browser tab still running the old app can do the same from Settings. The old editor drops the new values and would save
  them as Any time. This is accepted: the window is short and only whole-school HR edit Settings. Ship the frontend and
  backend together.

## Consequences
- No data moves. Old lists keep their dates (Month 1 only opens earlier), their ticks and their steps keys. Nobody's list
  offers "Update to latest steps" because of the release.
- Two stored spellings of Day 1 live side by side for good (`'firstDay'` and `1`). Everything that compares meaning must use
  `whenKey`, never `===` on the stored value. Only the steps key reads the stored value.
- Reminders (0043 part 2, not built) work from `spanOf` and group keys. A period opening is told on its start day
  (BR-ONB-61), still one message a day for each person.

## Alternatives rejected
- **Rewrite every saved When into a new form** (e.g. `{ unit, n }`) at start-up. Every steps key would change at once, so
  ticks in flight would be refused (AC-ONB-47). It touches every joiner's row for no gain.
- **A new object form, with old strings read through a converter.** Two shapes for ever, and the browser would need the
  converter too. The extended string form makes the old values a subset of the new ones.
- **Hash the meaning in the steps key.** Every key worked out before the release would differ after it.
- **Store Day 1 as `'firstDay'`.** It would keep two spellings of the same meaning in new saves too. New saves stay simple
  (Day = a number), and `whenKey` makes the two the same.
