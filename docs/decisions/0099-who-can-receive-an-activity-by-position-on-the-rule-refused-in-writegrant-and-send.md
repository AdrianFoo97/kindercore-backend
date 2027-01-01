# 0099. Who can receive an activity is a position list on the earning rule, checked in `writeGrant` and on send; How to earn is filtered on the server; granters read rules of their own

- **Status:** Proposed (architect, 2027-01-01, for FB-165; `requirements/points-rewards.md` §6.32, BR-PTS-395 to 401, 406,
  407, agreed by the user the same day; not built). Follows 0002 (never a job title: the school picks positions), 0044 (one
  grant write), 0076 (a list opened by position, "All positions" includes later ones, filtered on the server).
- **Recorded:** 2027-01-01

## Context
Some activities, such as "Lead the daily standup in place of the supervisor", should earn points only for staff who step
in, not for the role-holder. The user chose a per-activity "Who can receive it": **All positions** (the default, and
positions added later join it), or **Only these positions**, picked one by one, with **"No position"** as one more choice
(Q65), and a new position not included until HR ticks it (Q66). Someone outside the list is **refused**, not given 0 points.
The position that counts is the one the person holds on the day of the grant (BR-PTS-397).

Today `GET /api/points/rules` (`staffRules`) serves both staff's How to earn and HR's Grant points pop-up
(`GrantPointsModal.tsx`), so filtering it by the reader's position would also hide activities from granters.

## Decision
- **Data:** `PointsEarningRule.receivers JSON NULL`. Null means All positions. Otherwise
  `{ positionIds: string[], noPosition: boolean }`, with at least one pick (a position or `noPosition`). It sits on the rule
  beside `coreValueIds`, so a rule is still one row saved in one write (`saveRule`). Every existing rule gets null.
- **Saved with the rule** (`POST` / `PATCH /api/points/rules`, `wholeSchoolHr()`): at most 50 ids, each ≤ 10 characters,
  unknown ids 400 through `unknownPositionIds`, none picked 400. The positions for the picker: the same
  names-only list 0076 added (`GET /sop-categories/positions` is guide-gated, so a points-gated twin
  `GET /api/points/manage/positions`, `wholeSchoolHr()`, returning `[{ positionId, name }]`, nothing else).
- **One pure rule:** `openTo(receivers, positionId | null)` (null position → `noPosition`; a deleted position's id is
  ignored on read). In `services/earningRuleReceivers.logic.ts`; every check below asks it.
- **Enforced in `writeGrant`:** after the rule is read, the person's `Teacher.positionId` (their row is already locked) goes
  through `openTo`; not open → 409 `NOT_FOR_POSITION`, nothing written. So a direct grant, an approval and a self-approval
  can't miss it, and a nomination waiting when the person moves position can't be approved (Decline still works).
- **Refused early on send** (`pointsRequests.service.ts`), with the same rule and no lock; approval stays the real check.
- **What each reader gets:**
  - **Staff, How to earn:** `GET /api/points/rules` returns only rules open to the caller's own position, read live from
    their staff record (View Staff App answers as the person). Never the `receivers` list itself.
  - **Nominate:** the options reply gains `notOpenTo: { [ruleId]: teacherId[] }` (the colleagues, or the person's own id,
    who can't receive each rule), in place of `receiveFull`. It says who can't, never which positions a rule is open to.
  - **Granters:** a new `GET /api/points/grant-rules` behind `authMiddleware` → `pointsCorrector()` returns the live rules
    unfiltered, with `staffColumns`. `GrantPointsModal` moves to it (key `['points-rules', 'grant']`). The per-rule read
    `GET /api/points/received-this-month?ruleId=` adds `notOpen: teacherId[]` for the caller's line.
  - **To approve:** each waiting row adds `approveOff: 'NOT_FOR_POSITION' | null`.
  - **Whole-school HR and admins, Settings:** `receivers` on the managed rule rows.
- **Not applied:** "Other reason" grants (no rule); the dummy-points seed.

## Consequences
- Access by position is configured data, as 0076. No code names a position.
- A deleted position's id can remain in a list; it opens nothing. If it was the only pick, the rule is open to nobody
  until HR changes it; Settings must say so on the row.
- A staff member moving position is refused from then on. Nothing already granted changes.
- Colleagues learn that someone can't receive an activity, as BR-PTS-398 asks ("Not open to Priya's position").

## Alternatives rejected
- **A join table, as 0076:** it cleans up after a position is deleted, but a rule would become two writes and two reads
  for a list read in code, over a handful of rules.
- **Filter in the browser:** every staff member would still receive every rule's list.
- **One `GET /api/points/rules` that answers granters unfiltered:** an HR member's own How to earn would then show
  activities they can't receive.
- **"All positions except these":** the user chose an included list only (Q66).
