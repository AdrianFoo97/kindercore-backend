# 0046. Settings → Earning rules and Rewards: uses counted on read, for HR only; each list change is one small save

- **Status:** Built in 1.257.0 (backend `d6c15a4`, frontend `28de76d`), on the test site since 2026-12-21, not in production:
  FB-119 A to E (`requirements/points-rewards.md` §6.16, BR-PTS-207 to 217, AC-PTS-226 to 241). `waitingRequests` and the
  request mark wait for FB-115. The user asked for the redesign on 2026-12-21 and left the details to us; the BA's rules are
  defaults they can still change.
  Follows 0004, 0009, 0021, 0037 and 0044.
- **Recorded:** 2026-12-21

## Context
The user wants both lists redesigned. HR should see whether a rule or reward is used, and change the common things without
opening the form. Today:
- Nothing counts uses.
- `PATCH /points/rules/:id` and `/points/rewards/:id` already save only the fields they are sent (`patchOf`), but **the form
  sends every field**. Someone with a form open would undo a switch made in the list.
- A missing RM value is fixed one reward at a time.

## Decision

### Uses are worked out on read, in one place
New `services/pointsSettings.service.ts`, with pure parts in `services/pointsSettings.logic.ts`. `managedRules(id?)` and
`managedRewards(id?)` build the only rows HR's Settings gets. The two `GET /points/manage/…` lists and the create and edit
replies all use them, so a save never returns a row without its counts.

| | Rule | Reward |
|---|---|---|
| Added to the row | `usage: { last12Months, total, lastOn }` | the same, plus `waiting` |
| Counted from | `PointsTransaction`, `kind = 'earned'`, by `ruleId` | `RewardRedemption`, `status <> 'cancelled'`, by `rewardId` |
| Day used | `date` | `redeemedDate` |
| `waiting` | `waitingRequests`, added with FB-115 | `status` is `redeemed` or `pending` |

- One grouped query for each list, never one for each row:
  `COUNT(*)`, `MAX(day)` and `SUM(CASE WHEN day > :since THEN 1 ELSE 0 END)`, `GROUP BY` the id.
  `since` is `addMonthsClamped(today, -12)`, with today as the Malaysian day. Sums come back as text: wrap them in `Number()`.
- **A cancelled redemption counts nowhere**: not in `last12Months`, `total` or `lastOn` (BR-PTS-208). A reward redeemed once and
  cancelled reads "Never redeemed", and its delete question says nobody has redeemed it.
- A corrected grant is still one row, so it counts. A removed grant is deleted, so it doesn't.
- **"Never" means `total` is 0**, not `last12Months`. With `total` above 0 and nothing in 12 months, the row shows `lastOn`.
- **Counted by id only, never by name.** A renamed rule keeps its uses. A grant with no `ruleId` ("Other reason", or older data)
  belongs to no rule. On the dev database 49 grants have none, and none of them has a current rule's name. Before production,
  run the same check there; a match would make "Never given" untrue for that rule.
- Two indexes that hold everything the queries need, added to `CREATE TABLE`, the `ALTER` list and `schema.ts`:
  - `PointsTransaction_rule_idx` on (`ruleId`, `kind`, `date`)
  - `RewardRedemption_reward_idx` on (`rewardId`, `status`, `redeemedDate`)

### Staff can't be sent any of it
- The staff lists (`GET /points/rules`, `/points/rewards`) come from `staffRules()` and `staffRewards()` in the same service. They
  do no counting, and **their columns are named one by one**. Never "every column except the RM value", as rewards did
  before: a column added later then reaches staff until someone remembers to leave it out. Named, it stays private until
  someone adds it.
- The proof is an integration test that compares the **exact keys** of every row in both replies, as a teacher, as a manager
  with "Grant points", and as whole-school HR. It also checks that nothing switched off is in them.
- Both `manage` lists stay behind `wholeSchoolHr()`, with a refused case for a manager with "Grant points".

### Changing one thing from the list
- **No new endpoint.** The switch sends `PATCH { active }` and the stock menu `PATCH { stock }`. Each sends the value wanted, never
  "flip it", so sending it twice does no harm.
- **The form changes to send only what was changed** from the item it opened with. If nothing changed, Save closes without a
  request. Two people changing different things then both keep their change; on the same thing, the last save wins.
- If a newer copy of the item arrives while the form is open, the fields nobody has touched show it. Otherwise an old value
  would stay on screen, look saved, and never have been sent.
- On screen: show the new value at once and turn that row's controls off until the reply. On failure, put back that one value
  and say so. On success, put the returned row in the cache.
- The reply's `waiting` gives HR the message after switching off: "2 already redeemed still need delivering."
- Refresh both lists, HR's and the one staff see (`['points-rules']` or `['points-rewards']` covers both), once the last change
  still saving is done. A refresh sooner would undo, on screen, a change still on its way.

### Setting missing RM values
`POST /points/manage/rewards/rm-values`: `authMiddleware`, `wholeSchoolHr()`. Body `{ values: [{ id, rmValue }] }`, at most 500, no id
twice. Empty boxes aren't sent. The screen is its own page, `/settings/rewards/rm-values`.
- Each value goes through `rmValueField`. One wrong value: 400, and nothing is saved.
- One transaction, wrapped in `retryOnDeadlock`: lock the rewards in id order (`FOR UPDATE`), then set only those that still have
  none. A value set meanwhile is therefore kept.
- Reply: `{ set: [ids], kept: [{ id, label, rmValue }], gone: [ids] }`. `kept` had a value already and `gone` was deleted. Neither
  stops the others from saving, and HR is told about both.
- No redemption is touched (BR-PTS-214).

### Deleting
- `DELETE` stays as it is: the row goes. Ledger rows keep their name, points and core values; redemptions keep their name, icon,
  cost and RM value, and can still be delivered, because delivering never reads the reward.
- The question's numbers are `usage.total` and `waiting`. **Fetch the list again before asking.** If that fails, say so and
  don't ask. A use in the seconds between asking and confirming is harmless, as nothing is lost.
- Use `DeleteDialog`'s `consequence`. Don't use its `dependencies`, which block the delete.

### Order
- One comparator for each list in `kindercore-frontend/src/utils/pointsOrder.ts`, used by the staff pages and Settings: rules by
  most points then A to Z, rewards by lowest cost then A to Z. How to earn has no A to Z step today, so it gains one. Settings
  puts what is on first.
- The order is worked out when the list opens and kept until it is opened again, so a switched row stays put.

## Build order
The same order as in 0044, whose pieces are the "core values" rows. **Built in 1.257.0:** core values 2, FB-119 A to E and core
values 3. Core values 4 and 4b followed in 1.258.0 and 1.259.0.

| Piece | What | Main files |
|---|---|---|
| Core values 2, server | Links on rules; Category out of the code; `staffRules()` | `points.controller.ts` (rules), `coreValues.*`, `pointsSettings.*` |
| **FB-119 A**, server | `usage` and `waiting`, the two indexes, `staffRewards()`, the exact-keys test | `pointsSettings.*`, `points.controller.ts`, `server.ts` |
| **FB-119 B**, server | The RM values endpoint | `pointsSettings.*`, `points.routes.ts` |
| **FB-119 C**, screen | The form sends only changes, in the new design, with the core values picker. Settings → Company asks before removing a core value that rules use | `PointsItemForm.tsx`, `CompanySettingsPage.tsx` |
| **FB-119 D**, screen | Both lists: new rows, core values instead of Category, order, switch, stock, delete question | `PointsItemList.tsx`, `EarningRulesPage.tsx`, `RewardsSettingsPage.tsx`, `useDeletePointsItem.ts` |
| **FB-119 E**, screen | The missing RM values page | `RmValuesPage.tsx`, the note in `RewardsSettingsPage.tsx` |
| Core values 3 | How to earn shows core values, and gains its A to Z step | `TeacherEarnPointsPage.tsx` |
| Core values 4 | Grants from the rule | `points.controller.ts` (grants), `GrantPointsModal.tsx`, both histories |
| Core values 4b | FB-118, the price check | `redemptions.controller.ts`, `useRedeem.tsx` |

- **C comes before D.** With the old form, a switch made in the list could be undone by any form left open.
- **The Remove question comes with C because the server starts refusing in core values 2.** Until C is there, an admin can't
  remove a value that rules use: they see the refusal and have no way to confirm.
- Most of core values 3 moved into C and D. Building it first would mean drawing the form and the list twice.
- Core values 4 and 4b share no screens with FB-119.
- From core values 2 until D, the rules list shows "Other" as every category, so those five go to the test site together.
- FB-115 adds the request mark, `waitingRequests` and its two messages later. Leave no empty place for them.
- After each server piece: `arch:gen` and a backend restart. After core values 2 and A: re-dump `schema.sql`.
  `check-migrations.cjs` before production.

## Tests
- **Counts:** AC-PTS-226 and 227; exactly 12 months ago doesn't count and the day after does; 1 January; a renamed rule; a grant
  with no rule; a use 13 months old is not "never"; a reward whose only redemption was cancelled has `total` 0 and no `lastOn`.
- **Saves:** `{ active }` and `{ stock }` change nothing else; a switch and a form save made at the same time both stay.
- **RM values:** one wrong value saves nothing; a value set meanwhile stays and is reported; a deleted reward is reported; two
  people saving at once; past redemptions unchanged.
- **Delete:** history and redemptions unchanged, and a waiting one can still be delivered.
- **Screens:** a failed switch goes back; a switched row doesn't move; the form's unchanged Save sends nothing.
- **Security:** the new endpoint in the access rules and the live sweep. Every new test goes in the Test Catalog.

## Consequences
- Counts are as fresh as the last time the list was loaded.
- An old form still open in a browser tab keeps sending every field until the page is reloaded.
- A server older than the page sends no counts. The lists then show "—", and the delete question leaves the numbers out.
- Dummy points count as uses on the test site.

## Alternatives rejected
- **A counter on each rule and reward.** Every grant, removal, redemption and cancellation would have to keep it right, and the
  12-month figure would still change daily with nothing happening.
- **A separate endpoint for counts.** The list would draw twice, and a save's reply would still lack them.
- **A version number on each item (409 if it changed).** Sending only the changes already keeps both people's work. It would
  refuse harmless saves.
- **An endpoint for each switch.** The edit endpoint already does it.
