# 0056. A core value's icon is a key on the value, from one fixed set, looked up by id on every read; never kept on a grant

- **Status:** Accepted (the user asked on 2026-12-23: "allow user to choose icon for core value"; FB-132,
  `requirements/points-rewards.md` §6.13a, BR-PTS-270 to 278, Agreed; the set and its look are the designer's,
  `kindercore-frontend/docs/UI-CONVENTIONS.md` §5 "Core value icons"; design by the architect 2026-12-23; being built on
  `dev`). Extends 0044. Amends 0052 (the strengths, moments and Leaderboard replies carry the icon). Follows 0004.
- **Recorded:** 2026-12-23

## Context
Each value in `system_settings` `company_core_values` is `{ id, name }` (0044). Every screen draws the same `faHeart`. A grant
keeps a copy of its values, `PointsTransaction.coreValues: [{ id, name }]`, so the name stays as given (BR-PTS-159). The icon is
different: one current icon everywhere, past grants included (BR-PTS-276).

## Decision
- **Stored on the value only:** `{ id, name, icon }`, `icon` a key such as `'hand-heart'`. No column, no migration, no start-up
  step: a value without `icon` reads as `'heart'` (BR-PTS-272).
- **One copy of the set:** `CORE_VALUE_ICONS` (the keys, in the picker's order) and `iconOf(key)` (an unknown or missing key
  gives `'heart'`) in `services/coreValues.logic.ts`. The browser's `constants/coreValueIcons.ts` maps each key to its
  Font Awesome icon and label. A parity test pins the two key lists, in order, as `requestForm.ts` is pinned (0054).
  The keys are the designer's 20. *Open on 2026-12-23:* BR-PTS-271 and AC-PTS-305 still list 24 different icons (with star,
  award ribbon, shield and double tick, which the designer rules out); the business analyst aligns them.
  - *Amended by 0070 (2026-12-29):* a new value must send an icon (400 without one). The heart stays only for stored
    values with none. The lookup by id also gives the value's optional Chinese name (`nameZh`), never kept on a grant.
    On a grant it shows only while the grant's stored name equals the value's current name.
  - *Amended 2026-12-28 (user approved):* the set grows from 20 to 62 keys. It grows only by adding keys to both lists:
    frontend `constants/coreValueIcons.ts` and backend `CORE_VALUE_ICONS` in `services/coreValues.logic.ts`. The two
    lists are in the same order and kept equal by `src/tests/unit/coreValueIcons.parity.test.ts`. **An existing key is
    never renamed or removed,** so a stored icon always keeps its meaning. A new value's icon is suggested from its name
    by `suggestIcon(name, shown)` in the frontend `constants/coreValueIcons.ts`. When the name suggests nothing, it is
    the first icon no value shows yet. The admin can still pick any other.
- **Never on a grant.** `valuesOrNone` (what a grant keeps) writes `{ id, name }` only, even when the company list it was given
  carries icons. Otherwise a past grant would freeze an old icon, against BR-PTS-276. A test pins the stored shape.
- **Looked up by id on read**, from today's list, by one helper in `coreValues.logic.ts` (for example
  `withIcons(values, company)`: each `{ id, name }` gets its value's `iconOf`; an id no longer in the list gets `'heart'`).
  It is used by every reply that names a value:
  - My strengths (`top`, `values`), the moments (`values: [{ name, icon }]`, still the name as now, 0052), the Leaderboard's
    `knownFor` (`{ name, icon } | null`), and the staff record's Strengths, which reads the same replies;
  - a rule's `coreValues` (`linkedCoreValues`, which reads today's list, so it gets the icon by itself);
  - a grant's `coreValues` in both point histories and on the nomination review. Each entry gains `icon`. No new top-level
    key, so the exact-keys tests hold.
  - Never in a bell (BR-PTS-277).
- **The save** (`saveCoreValues`, the one save path, 0044) takes `icon` on each value and refuses a key outside the set (400).
  `nextCoreValues`' "changed meanwhile" check compares the icon too, so an icon changed in another tab gives 409
  `CORE_VALUES_CHANGED` like a rename (BR-PTS-273). The screen sends `before` with icons.
- **No silent change** (BR-PTS-278): a stored key later taken out of the set reads as `'heart'` but stays stored. The save
  keeps the stored key when the screen sends back `iconOf(stored)` for that value, meaning the admin didn't touch it. Only a
  real pick replaces it.
- Admins only, as the list (BR-PTS-273): the existing `PUT /api/settings/company_core_values` gate, unchanged.

## Consequences
- Changing an icon changes every screen at once, old grants included. Nothing is rewritten.
- Adding an icon to the set is a change to both lists, kept together by the parity test. Removing one shows the heart wherever
  it was used until an admin picks again. Since 2026-12-28 keys are never removed or renamed (see Decision).
- Every reader of values must go through the helper. A screen drawing `faHeart` by itself is a bug.

## Alternatives rejected
- **The icon copied onto each grant.** History would show the icon as it was, against BR-PTS-276, and a change would mean
  rewriting grants.
- **Font Awesome names stored as given.** Any icon could be saved, and a renamed Font Awesome icon would break old values. Keys
  from a fixed set let the label and look change without a data change.
- **The browser looking icons up from the company list.** The staff app doesn't load that list, and each screen would need its
  own copy of the look-up.
