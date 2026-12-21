# 0044. Core values have lasting ids; an earning rule links to them by id; a grant keeps their ids and names; Category goes

- **Status:** Accepted (user 2026-12-20: rules link to core values, core values replace Category, names show in points
  history, a grant from a deleted rule is refused, the server takes a rule grant's points and name from the rule; technical
  design by the architect). **Being built:** piece 1 built 2026-12-20 (v1.255.0, `21c9ed5`), on
  the test site, not in production; pieces 2 and 3 built in 1.257.0 with FB-119 (0046; backend `d6c15a4`, frontend
  `28de76d`), on the test site since 2026-12-21, not in production; 4 (`33eae85`, 1.258.0) and 4b (`ab3525a`, 1.259.0) on the test site since
  2026-12-21, not in production; 5 not built.
  Piece 4b adds the same price check to redeeming a reward (FB-118, BR-PTS-204).
  Follows 0004, 0009, 0021, 0037 and 0042.
- **Recorded:** 2026-12-20

## Context
The user wants each earning rule tied to the company's core values, in place of its Category. Today:
- `company_core_values` is a plain list of names in `SystemSetting`. With no ids, a rename looks like a removal plus an
  addition, and the whole list is saved at once.
- `POST /teachers/:teacherId/points/grant` trusts the screen for a rule grant's points and name, and doesn't check that the
  rule exists.
- A grant keeps who gave it as an email (`createdBy`, never sent) and a name (`createdByName`), with no account id.

## Decision

### Core values keep lasting ids
- The setting holds `[{ id, name }]`, in company order. Renaming or reordering keeps the id. `company_missions` stays a plain
  list of text.
- Start-up gives ids to plain names once, under a row lock (`ensureCoreValueIds`, beside `ensureBranchIds`). Existing
  duplicates are kept; the next save is refused until the admin fixes them.
- They have their own save, **admins only**: `PUT /api/settings/company_core_values` with
  `{ values: [{ id?, name }], before: [{ id, name }], takeOffRules?: [ids] }`. The generic
  `PATCH /api/settings/company_core_values` is refused, so an old browser tab can't wipe the ids.
- `before` is the list as the screen loaded it. If it isn't what is stored: 409 `CORE_VALUES_CHANGED`.
- **Plain names found at save** (an older server wrote them during a deploy) get their ids under the same lock, and the save is
  answered 409, so the refresh can show them.
- **A stored value that isn't a list is never replaced.** The save is refused with the same 409, and the card shows a load error.
- `PATCH /api/settings/:key` refuses a key outside `[a-z0-9_.-]` with 400. The database matches keys whatever their capitals
  or accents, so `COMPANY_CORE_VALUES` would have got past this check, and past those for `secret.*` and the talent matrix.
- No two values share a name (compared by `nameKey`), and none is blank or over 191 characters.
- *(Piece 2)* Removing a value that rules use, live or not: 409 `CORE_VALUES_IN_USE`, with the number of rules for each. The admin
  confirms, the save is sent again with those ids in `takeOffRules`, and the value comes off those rules in the same
  transaction.

### A rule links by id
- `PointsEarningRule.coreValueIds`: a nullable JSON list (`jsonColumn`). Optional, several allowed, set by whole-school HR.
- A rule save that includes it locks the setting row first. If a value is gone: 409 `CORE_VALUES_GONE` with the ids, and the
  form names them. A save that leaves it out keeps the links.
- **Lock order: the setting row, then the rules.** Use `FOR UPDATE`; MariaDB has no `FOR SHARE`.
- Replies carry `coreValues: [{ id, name }]`, so staff see the names on How to earn points.

### A grant from a rule comes from the rule
- The server reads the rule inside the grant's transaction and writes its points, its name and its core values. A name or
  values sent by the screen are ignored.
- The rule was deleted: 409, nothing granted. It was only switched off: it still grants
  (BR-PTS-161), because the granter picked it while it was on. Approving a request is stricter (0045).
- The points sent differ from the rule's: 409 `RULE_CHANGED`, nothing granted, so nobody grants an amount they didn't see
  (BR-PTS-161). This also refuses a deduction that names a rule. The pop-up then refreshes `['points-rules']`.
- "Other reason" and deductions have no rule and no core values; their points and reason come from the screen, as today.

### A redeem is at the price the person saw (FB-118, BR-PTS-204)
The same check as a grant's points, on `POST /teachers/:teacherId/rewards/redeem`. It isn't about core values; it is here because
it has the same shape and is built beside piece 4.
- The screen sends `{ rewardId, cost }`, the cost shown in the question when they confirmed.
- It differs from the reward's cost, higher or lower: 409 `PRICE_CHANGED`, nothing spent.
- **No `cost` sent** (a page opened before this): 409, nothing spent.
  Charging today's price would be the very thing this stops. Pages already released show the server's words.
- The refusals, in this order, so a price they never saw doesn't come out as too few points (words: the designer's, 2026-12-21):

  | Refused because | Status | Words |
  |---|---|---|
  | Not on the list any more | 404 | "It was taken off the list. Nothing was spent." |
  | Sold out | 409 | "It has just sold out. Nothing was spent." |
  | No `cost` sent | 409 | "This page is out of date. Reload it and try again." |
  | Another price | 409 `PRICE_CHANGED` | "The price changed to ⟨N⟩ pts. Nothing was spent." |
  | Too few points | 409 | "Your balance has changed. Nothing was spent." |

- The amount taken is the cost that was checked. If HR changes the price in that same moment, they still pay what they saw.
- `useRedeem` sends the cost, shows the server's words and refreshes the catalogue when a redeem is refused. When no answer
  comes, the redeem may have gone through: the screen says to check before trying again. Counting it once is 0047.

### What a grant keeps
- `PointsTransaction.coreValues` (nullable JSON): `[{ id, name }]` as they were that day. The name is what history shows, to
  staff and HR. The id lets a count treat a renamed value as one.
- Nothing changes it later: not a rename, a removal, a change to the rule, or a correction. Rows from before this stay empty.
- `PointsTransaction.createdByUserId` (nullable): the granter's account id, like `changedByUserId` and `deliveredByUserId`.
  Never sent out; `ledgerColumns` must leave it out as it does `createdBy`. Its reason is under "Room for what comes next".

### Category goes in two steps
1. With this release, all code stops using a rule's `category`, and it leaves `schema.ts`. **The database column stays**: it is
   `NOT NULL DEFAULT 'other'`, so new rules save without it.
2. The first release after this one is in production drops the column.

Dropping it at once would break an old server still running during the deploy, because its reads name every column. Categories
are not turned into core values; existing rules start with none. A **reward's** category is a separate field and stays.

## Build order
Changed 2026-12-21: the Settings lists and form are being redesigned (FB-119, 0046), so the two are built as one run, in this
order. Building the old piece 3 first would mean drawing those screens twice. Piece 1 went to the test
site by itself; 2 to 3, with all of FB-119, went there together as 1.257.0; 1 to 4 still go to production together.

| Piece | What |
|---|---|
| 1 | **Built 2026-12-20 (v1.255.0, `21c9ed5`).** Core value ids: the start-up step, the new save, and the Company card (both repos together, as the data changes shape) |
| 2 | **Built in 1.257.0.** Server: links on rules, with the clean-up on removal; the code stops using Category |
| FB-119 A | **Built in 1.257.0.** Server: how often each rule and reward is used (0046) |
| FB-119 B | **Built in 1.257.0.** Server: setting missing RM values (0046) |
| FB-119 C | **Built in 1.257.0.** The form, with the core values picker; Settings → Company asks before removing a value that rules use |
| FB-119 D | **Built in 1.257.0.** Both lists; core values take Category's place |
| FB-119 E | **Built in 1.257.0.** The missing RM values page (0046) |
| 3 | **Built in 1.257.0.** How to earn points shows core values, A to Z within the same points (the form and the list moved to C and D) |
| 4 | **Built in 1.258.0 (`33eae85`).** Grants from the rule; `coreValues` and `createdByUserId` on the row; names in staff and HR history; the dummy points tool |
| 4b | **Built in 1.259.0 (`ab3525a`).** A redeem sends the price the person saw (FB-118): server and `useRedeem` together. Own commit; needs nothing from 1 to 4 |
| 5 | A later release: drop `PointsEarningRule.category` |

## Room for what comes next
Neither of these is designed here.
- **Requests for a colleague** (a switch on each rule, approved by the colleague's supervisor): planned in 0045. Approving is a rule grant like
  any other, so it must use the same function as the grant route and take the rule as it is at approval. "Suggested by" gets
  its own columns then. Nothing is lost by waiting, because no suggestion exists before that.
- **My strengths** counts grants for each core value id, at most one a day for each recogniser and value. The recogniser is the
  suggester, or the granter when there is none. **That is why `createdByUserId` comes in piece 4:** only grants from piece 4 on
  carry core values, so every grant it can count has the column and nothing needs filling in later. A name isn't unique, and
  an account deleted later can't be matched from its email.

## Consequences
- A rename reaches every rule at once. History keeps the old name.
- A rewards page still open from before piece 4b can't redeem on the new server until it is reloaded. The new page works with the
  old server, which ignores `cost`. **So release the frontend with the backend or just before it, never after.**
- An old tab that reloads its settings can crash on the Company page until the page is reloaded.
- Going back to the version before piece 1 means turning the setting back into plain names by hand.
- If the start-up step fails, it is logged and tried at the next start. The card must show a load error, not an empty list.
- An account deleted and invited again gets a new id, so it counts as a different recogniser.
- Dummy points have no `createdByUserId`. My strengths must decide what to do with them.

## Alternatives rejected
- **A table of core values.** One short list, edited on one screen, read whole. A table makes a rename no safer.
- **Linking by name.** Every rename would have to rewrite the rules, and an old tab could undo it.
- **Refusing to remove a value in use**, as branches do. A rule works without a value, so the user is asked instead.
- **Keeping only ids on a grant.** A removed value would leave history with nothing to show.
- **Keeping only names on a grant.** A renamed value would count as two.
- **Adding `createdByUserId` with My strengths.** Grants made in between would have to be matched by email.
