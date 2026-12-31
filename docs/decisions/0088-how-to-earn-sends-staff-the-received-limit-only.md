# 0088. Staff's How to earn reply carries an earning rule's received limit, and only that limit

- **Status:** Accepted 2026-12-31 (the user chose "Monthly limit" only; the main session settled that nothing else is
  sent). Not built yet. Requirement `requirements/points-rewards.md` §6.29, BR-PTS-368 to 370, AC-PTS-419 to 422.
  **Amends 0049, 0055 and 0071** where they say the staff list never gets a limit. Their own limits stay HR-only.
- **Recorded:** 2026-12-31

## Context
`GET /api/points/rules` (`listRules` → `staffRules()` in `services/pointsSettings.service.ts`, any signed-in user) sends
the live earning rules for How to earn. It selects the named columns `withLinks`. HR's Settings reads `managedColumns`,
which adds `requestLimit` (0049), `selfRequestLimit` (0055), `receiveLimit` (0071) and `evidenceRequired` (0081). 0049
and 0055 said the staff list never gets a limit. 0071 said How to earn doesn't get `receiveLimit` "unless the BA's rules
say so". BR-PTS-368 now says it does: an opened activity shows "Once a month" or "Up to N times a month" when it has a
received limit.

## Decision
- `staffRules()` also selects **`receiveLimit`** (null = no limit), and nothing else new. Each staff rule gains exactly
  that one key.
- `requestLimit`, `selfRequestLimit` and `evidenceRequired` stay in `managedColumns` only, so HR's Settings is the only
  reader. Nobody is sent a count of how often anyone has received a rule (BR-PTS-290, 369).
- The words are the browser's (`RuleDetail` in `pages/TeacherEarnPointsPage.tsx`): no line at null, "Once a month" at 1,
  "Up to N times a month" from 2 to 31. It's the same for everyone and in View Staff App, and a change shows on the next
  load (`['points-rules']`, nothing pushed).
- The exact-keys tests on the staff reply gain `receiveLimit` and no other key.

## Consequences
- The limit is an activity's own setting, the same for everyone and not personal, so sending it to every signed-in
  user exposes nothing new.
- The comment above `managedColumns` ("staff's How to earn doesn't") must change with the build.
- Showing staff the other limits or the Evidence choice later needs a new record. This one keeps them HR-only on
  purpose.

## Alternatives rejected
- **Send `managedColumns` to staff.** It leaks HR's other settings, which the user didn't choose to show.
- **A separate `GET /points/rules/:id/limit`.** It adds a request per opened activity for one small number that's
  already on the row.
