# 0070. Company vision, missions and core values gain an optional Chinese text; missions gain a title and an icon from the core value set; a new core value needs an icon

- **Status:** Accepted (the user, 2026-12-29: "alloww to add ffor chinese version. and for the core values, it should not
  be auto selected before adding any". On the follow-up questions: Chinese under the English; missions get a title and
  an icon; a new value's icon chosen in a pop-up and required; colours automatic by order. Then, on the architect's
  questions: a mission's icon is optional; the vision and missions stay in Settings only; at most 10 missions. The
  business analyst's BR-PTS-285 and Q6. Design by the architect, being built). Amends 0056. Follows 0044 (lasting value
  ids) and 0004.
- **Recorded:** 2026-12-29

## Context
- `company_vision` is a plain string and `company_missions` a list of strings. Both are saved through the generic
  `PATCH /api/settings/:key` (`settingKeyOwner()`), with no server check.
- Only `pages/CompanySettingsPage.tsx` reads them. No staff screen shows them.
- Core values (`company_core_values`, `{ id, name, icon }`) have their own admin `PUT`. Every reply that names a value
  looks up its icon by id (`withIcons` / `linkedCoreValues` / `grantValuesWithIcons` in `services/coreValues.logic.ts`;
  ADR 0056).
- A new value got the heart by default.

## Decision
- **Shapes. All stay JSON settings, so there is no migration and no start-up step.**
  - `company_vision`: `{ text, zh }`. An old plain string reads as `{ text, zh: null }`.
  - `company_missions`: a list of `{ text, zh, title, icon }`. An old string item reads as
    `{ text, zh: null, title: null, icon: null }`.
  - Core value: `{ id, name, icon, nameZh? }`. A missing `nameZh` reads as null.
  - The readers are pure: `visionOf(raw)` and `missionsOf(raw)` in a new `services/companyProfile.logic.ts`. They parse
    stored text too (MariaDB), like `parsedList`. A frontend twin mirrors them, with a parity test on the limits.
  - A save always writes the new shape.
- **Checks: refused with 400 and a reason, never trimmed to fit or clamped.**
  - Vision: `text` up to 1,000 characters, `zh` up to 1,000.
  - Each mission:
    - `text` is required, up to 500, and `zh` up to 500;
    - `title` is up to 40;
    - `icon` is a key from `CORE_VALUE_ICONS`, or null;
    - at most **10** missions.
  - A core value's `nameZh` is up to 191 characters, like `name`. **Chinese names are unique among the values**,
    compared the way English names are (`nameKey`). The script is never checked.
  - An empty or whitespace-only `zh`, `title` or `nameZh` is stored as null.
  - Vision and missions keep the generic `PATCH`. `updateSetting` (`settings.controller.ts`) checks these two keys, like
    `showDaysProblem`, so no new endpoint is needed.
- **Mission icons reuse the core value set** (`CORE_VALUE_ICONS` and the frontend `constants/coreValueIcons.ts`), with
  one picker and one parity test. 0056's rule applies: keys are never renamed or removed. The mission stores its key.
  A mission with no icon stores null, and the frontend draws one default mission icon. It is never the heart, and nothing
  is saved for it.
- **A new core value needs an icon.** In `nextCoreValues`, a value with no id and no `icon` is refused (400, "Choose an
  icon."). The heart default goes for new values. A stored value with no icon still reads as the heart (BR-PTS-272).
- **The save of `nameZh`** in `nextCoreValues`:
  - left out for a known value keeps the stored one; null or '' clears it;
  - the 409 `CORE_VALUES_CHANGED` "changed meanwhile" check compares `nameZh` too;
  - the screen's `before` carries it.
- **`nameZh` is looked up by id on read and never kept on a grant.** `valuesOrNone` stays `{ id, name }`. The one lookup
  (`withIcons`, widened to give `nameZh` as well as `icon`) fills both. `ShownValue` gains `nameZh: string | null`.
  - **For a grant** (both point histories, moments, the nomination review): `nameZh` shows only while the grant's stored
    English `name` equals the value's current `name`. Otherwise it is null, so an old English name is never paired with
    a new Chinese one (BR-PTS-285).
  - **For a rule's or request's values, My strengths' `top` / `values`, and the Leaderboard's `knownFor`:** these read
    today's name, so they get today's `nameZh`.
  - **Never in a bell** (BR-PTS-277).
- **Where staff see it:** smaller, under the English, wherever a value is named. That is `CoreValuesLine` and the strengths,
  Leaderboard, Nominate, grant and earning-rule screens. The vision and missions stay in Settings only for now.
  - *Changed (the user, built in 1.268.10):* staff screens show English only until a language switch exists.
    One switch, `STAFF_SHOWS_CHINESE` in the frontend `components/common/CoreValuesLine.tsx`, is off. The replies still
    carry `nameZh`. With the switch on, a value shows in Chinese only (the user's answer).
- **Tile colours** come from the value's position in the company's list, worked out in one frontend helper. They are
  never stored, and never taken from the position on a filtered screen.

## Consequences
- Old saved values read without a start-up step, and the first save after this change upgrades the shape.
- Every reply entry that names a value gains `nameZh`, so the exact-keys tests need it added.
- Renaming a value's English name hides the Chinese name on grants made under the old name, until it is renamed back.
  That is intended: a past grant keeps the name it was given in.
- Removing an icon key from the set would show the heart on values and the default on missions. Keys are never removed
  (0056).
- A Home card for the vision and missions later needs no new data: `GET /api/settings` already carries both.

## Alternatives rejected
- **A separate mission icon list:** a second parity test and picker, for no gain. The value set already has children,
  family, people and graduation-cap.
- **Own endpoints for vision and missions:** more surface. The generic `PATCH` with a per-key check is the house pattern
  for a simple setting.
- **Keeping `nameZh` on the grant:** it would freeze a translation, against how icons work (0056).
- **Always showing today's `nameZh` on a grant:** it would pair an old English name with a new Chinese one (BR-PTS-285).
- **Keeping the heart for new values:** the user didn't want an icon chosen before any was picked.
