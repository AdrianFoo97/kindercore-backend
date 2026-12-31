# Profit sharing and annual bonus on staff Pay — Requirements

- **Status:** **Built, on the test site since 2026-12-23 (v1.266.1), not in production** (FB-101; checked against the test and production branches 2026-12-24). Agreed 2026-12-23. **Before
  production:** Finance publishes every ended 2026 month (§11). **Switching quarter on the Profit Sharing Pool page (§6.1,
  FB-144): agreed 2026-12-24.** **A minimum average appraisal on the pool pages, display only (§6.2, FB-145; ADR 0066):
  agreed 2026-12-24, not built.** **Publishing with a target choice and Finance's own amounts (§6.3): built in 1.268.8, in production** (on the production branch, checked in git 2026-12-31). **Publishing the annual bonus on its own, by month (§6.4; ADR 0090): agreed 2026-12-31, built on dev 2026-12-31 (1.270.2 working copy), not committed or released**; three of its defaults are the main session's, for the user to confirm (BR-POOL-44, 51, 52). Q1 has a working answer; Q2, Q3 and Q5 open; Q4 answered by §6.4; Q6 answered 2026-12-31 (BR-POOL-53).
- **Owner (business):** Finance (whoever holds "Publish profit sharing", and from §6.4 "Publish the annual bonus"), with the owner / Principal for the payout policy
- **Last updated:** 2026-12-31

> **Non-negotiables**
> - Staff see a month only **after Finance publishes it**, at the amount fixed then. They never see a live estimate (ADR 0007).
> - Staff see the **team's pool and one line about whether they're included**. They never see a personal share in RM or as a % (user,
>   2026-12-23). The split per person stays in Analysis → Profit Sharing / Annual Bonus.
> - The server never sends the school's revenue, costs or profit, or colleagues' weights or shares, to the staff app.
> - Real RM amounts only. No points or XP on these screens. *Changed 2026-12-24 (§6.2):* the pool pages show a minimum average
>   appraisal against the person's own, **display only**: it never changes the split or what is paid (BR-POOL-7 stays weight only).

## 1. Business context and goal
The school shares profit with staff. Each month Finance checks the figures. In a month when costs stay within the target share
of revenue, a set part of profit goes into the quarter's **profit-sharing pool** and the year's **annual bonus pool**
(`DOMAIN.md` §8). Finance publishes a month on Analysis → Profit Sharing, and staff are notified. Until now, the staff
app's way in to the pools (cards on Home, Pay Breakdown and Benefits) was hidden by a release switch. Staff could reach the pool
pages only from the notification's link.

The user, 2026-12-23: *"allow staff to reach it from the app, under pay i think."* **Goal:** staff can see on Pay, at any time,
how the team's pool is growing. More enrolments and careful costs mean more to share (`staff-noticeboard.md` §1). The screens
must not promise anyone a personal amount the school hasn't decided.

## 2. Actors
| Actor | What they do here |
|---|---|
| Staff member (own staff app) | Sees the team pool for this quarter and this year, and whether they're included, on Pay → Pay Breakdown and the two pool pages |
| Whoever holds "Publish profit sharing" (Analysis module; not in the built-in Principal role) | Publishes a month's team pool, the current month included (BR-POOL-4), or takes it back with a reason |
| Whoever holds "Publish the annual bonus" (Analysis module; *from §6.4, agreed 2026-12-31, not built*) | Publishes a month's annual-bonus contribution on its own, the current month included (BR-POOL-4), or takes it back with a reason |
| HR with "See pay & salaries", for the staff they can see; admins | May open the same staff figures (as for any pay read) |
| Finance / Analysis | See the full split per person on Analysis → Profit Sharing / Annual Bonus (unchanged) |

## 3. Scope
**In:** the Profit Sharing Pool and Annual Bonus Pool cards on Pay → Pay Breakdown. The two pool pages they open. The pages' info
sheet. The publish notification's wording.

**Out / later:**
- The pool cards on staff Home and the "Shared Rewards" block on Benefits & Perks stay hidden (FB-133).
- A personal share for staff (user, 2026-12-23: team pool only).
- Appraisal or attendance conditions on payout (user, 2026-12-23: weight only).
- Keeping last year's annual bonus on the card after 1 January (BR-POOL-14).
- ~~A year or quarter picker for staff.~~ *Changed 2026-12-24:* staff may switch quarter on the Profit Sharing Pool page,
  over the last 4 quarters (§6.1, FB-144). Still out: a year picker on the Annual Bonus page; a total over several quarters;
  whether a past quarter has been paid out.
- Making the payment. The school pays through its own payroll.

## 4. User stories
- As a staff member, I want to see how much the team's pool holds this quarter and this year, so that I know the school's
  results matter to me.
- As a staff member, I want to know whether I'm included, so that I'm not surprised at payout.
- As a staff member, I want to look back at the last few quarters' pools, so that I can see how the team is doing over
  time.
- As Finance, I want staff to see only months I have checked and published, so that nobody is shown a figure that may change.

## 5. Use cases
### UC-POOL-1 A staff member looks at the pools
Actor: staff member · Preconditions: signed in to the staff app.
1. They open My Pay. *Changed 2026-12-30:* it shows the breakdown directly, with no Pay Breakdown tile (BR-POOL-1, 18).
2. At the foot of My Pay, under "Team incentive pools" and "Amounts shown are team totals." (*until 2026-12-30:* on Pay Breakdown, below "Ways your earnings can grow"), are two cards: **Profit Sharing Pool** (this quarter) and
   **Annual Bonus Pool** (this year). Each card has its title, the team pool amount (or "Nothing published yet"), the line
   "Team pool so far · {hits} of {published} published months hit target", and the month track (Hit / Missed / Waiting /
   Upcoming). **There is no eligibility line on the cards.**
3. Tapping a card opens its pool page. The page has the same figures month by month, the **eligibility line**
   (BR-POOL-9), and an info sheet ("!") with three lines (BR-POOL-13).

Alternative flows:
- **Nothing published yet in the quarter or year:** the card and the page say "Nothing published yet", with no hit count.
- **Not included:** on the pool page, the line reads "Not part of profit sharing", "Not part of the annual bonus", or "Not
  eligible this quarter / this year" (BR-POOL-9).
- **The figures can't be loaded:** on Pay Breakdown, one "Couldn't load the pools." card with Retry takes the place of both
  cards. A pool page shows its own Couldn't load with Retry. No RM amount and no eligibility line (BR-POOL-12).

### UC-POOL-3 A staff member looks at an earlier quarter (agreed 2026-12-24, not built)
Actor: staff member · Preconditions: on the Profit Sharing Pool page.
1. The page opens on **this quarter** (BR-POOL-21).
2. They pick an earlier quarter from the last 4, e.g. on 10 February 2027: Q2 2026, Q3 2026, Q4 2026 or Q1 2027 (BR-POOL-19).
3. The page shows that quarter's team pool, its month track, the hit count and the eligibility line for that quarter, with
   the same honest-money rules (BR-POOL-20, 22, 23).

Alternative flows:
- **Nothing published in that quarter:** "Nothing published yet" (BR-POOL-10).
- **A quarter before they joined:** the pool shows; the line reads "Not eligible in ⟨quarter⟩" (BR-POOL-22).
- **That quarter can't be loaded:** the page's Couldn't load with Retry; the quarter stays picked (BR-POOL-12).

### UC-POOL-2 Finance publishes a month (as built)
Actor: holder of "Publish profit sharing". ~~A month can be published only once it has ended.~~ *Changed 2026-12-31 (the user, 2026-12-31: "for current month can publish."):* any month up to the current one can be published, the current one at any time during it. Every active staff account is
notified, and the notice opens the Profit Sharing Pool page. Finance may take a month back, with a reason. It then stops
counting on staff screens at once. *Changed 2026-12-29 (§6.3, built in 1.268.8):* Finance picks **Target hit** or **Target missed** and may change the suggested pool and annual-bonus amounts, giving a reason when anything differs from the suggestion. *Changed 2026-12-31 (§6.4, agreed, not built):* the two are published separately. Analysis → Profit Sharing publishes **the team pool only** ("Publish team pool for ⟨Month⟩ ⟨Year⟩": Target and Team pool); the annual bonus is published by month on **Analysis → Annual Bonus** (UC-POOL-4).

### UC-POOL-4 Finance publishes a month's annual bonus (agreed 2026-12-31; built on dev 2026-12-31 (1.270.2 working copy), not committed or released)
Actor: holder of "Publish the annual bonus" (BR-POOL-44) · Preconditions: the month is the current one or earlier (BR-POOL-4).
1. They open **Analysis → Annual Bonus** and its **"Published to staff · ⟨year⟩"** list (BR-POOL-43).
2. On a month that has ended and isn't published, they press **Publish**. The step **"Publish annual bonus for ⟨Month⟩ ⟨Year⟩"** shows the suggested target result and the suggested annual-bonus contribution (BR-POOL-45).
3. They keep or change **Hit target / Missed target** and, on a hit, the amount; a reason is required when anything differs from the suggestion (BR-POOL-45, 46).
4. They press Publish. Staff see the month on the Annual Bonus Pool card and page, and every active staff account is notified (BR-POOL-47, 48).

Alternative flows:
- **Taking it back:** "Take back ⟨Month⟩ ⟨Year⟩ annual bonus?", with a required reason; it stops counting at once (BR-POOL-49).
- **The month's profit sharing is published, its bonus isn't (or the other way round):** each shows on its own pool; the other shows Waiting (BR-POOL-42, 47).
- **A month published before this change, both together:** it counts as published on both, as it was (BR-POOL-51).

## 6. Business rules
| ID | Rule | Source |
|---|---|---|
| BR-POOL-1 | *Changed 2026-12-30 (the user; built on dev, not committed): My Pay shows the breakdown directly, and the pool cards sit at its foot under the heading **"Team incentive pools"**, with the line **"Amounts shown are team totals."** under it, below the breakdown and the Grow my pay link.* Before: Pay → Pay Breakdown showed two cards below "Ways your earnings can grow": the **Profit Sharing Pool** for this calendar quarter and the **Annual Bonus Pool** for this calendar year, in Malaysia time. Each opens its pool page. | User 2026-12-23 ("under pay"); quarter and year as built |
| BR-POOL-2 | Staff Home shows no pool cards, and Benefits & Perks shows no "Shared Rewards" block, until FB-133 is released. | User 2026-12-23 (Pay only) |
| BR-POOL-3 | A month counts on staff screens only while it is **published**, at the pool and annual-bonus amounts **frozen when it was published**. A later change to costs or revenue doesn't change what staff see. A month taken back stops counting at once. *Changed 2026-12-31 (§6.4, not built):* the team pool and the annual bonus are published, frozen and taken back **separately**; each counts on its own pool only while it is published (BR-POOL-42, 47). | As built (`profitSharePublish.logic.ts`); ADR 0007; separate: user 2026-12-31 |
| BR-POOL-4 | ~~A month can be published only after it has ended.~~ *Changed 2026-12-31 (the user, 2026-12-31: "for current month can publish."):* **any month up to the current one can be published, the current month at any time during it** (Malaysia time), for the team pool and the annual bonus alike; a month after the current one can't ("Month not finished"), and the server refuses it. For the current month the suggestion comes from its figures so far, and what is published is frozen as for any month (BR-POOL-3). Only someone with "Publish profit sharing" may publish it or take it back, and taking it back needs a reason. *Changed 2026-12-31 (§6.4, not built):* "Publish profit sharing" publishes and takes back the **team pool** only; the annual bonus needs "Publish the annual bonus" (BR-POOL-44), with the same rules. | As built; separate: user 2026-12-31; the current month: **user, 2026-12-31: "for current month can publish."** (as the code already did) |
| BR-POOL-5 | The team pool shown is the sum of the frozen amounts of the published months in the quarter (or year). | As built |
| BR-POOL-6 | Staff screens show **no personal share**, in RM or as a %. The server doesn't send one to the staff app. The split per person shows only on Analysis → Profit Sharing / Annual Bonus. **Changed 2026-12-23:** the built pages showed "Your estimated share". | User 2026-12-23 ("Team pool only") |
| BR-POOL-7 | Who is included, and how the pool is split at payout, depends on **weight only**: position weight plus the level part, half for part-time, HR's custom weight where set, pro-rated by the days between Join Date and Last Working Day. Appraisal score and attendance play no part. | User 2026-12-23 ("Weight only, as built"); weight as built (`payroll.service.ts`) |
| BR-POOL-8 | No staff screen states a payout condition other than BR-POOL-7. *Changed 2026-12-24:* the pool pages show a minimum average appraisal for information only (§6.2), never as a payout condition. The old wording about appraisal ≥ 60, attendance ≥ 97% and "a higher appraisal earns a larger share" is removed from the info sheets. The Benefits block that holds it stays hidden (FB-133). | User 2026-12-23 |
| BR-POOL-9 | *Changed 2026-12-24: the "eligible" lines are replaced by BR-POOL-27; "Not part of…" stays.* Each **pool page** (not the Pay Breakdown cards) has one eligibility line. Someone left out by HR's exclude setting sees **"Not part of profit sharing"** on the Profit Sharing Pool page and **"Not part of the annual bonus"** on the Annual Bonus page. Someone with no weight in the period (e.g. not yet joined, or no position) sees **"Not eligible this quarter"** or **"Not eligible this year"**. Someone with weight sees **"You're eligible this quarter"** or **"You're eligible this year"**. The pool itself still shows to all of them. | BA default D1, accepted by the user 2026-12-23; placement and wording the designer's (as built v1.266.1) |
| BR-POOL-10 | The card's count reads **"Team pool so far · {hits} of {published} published months hit target"**. While nothing in the period is published, it reads **"Nothing published yet"** and gives no count. | BA default D4 accepted 2026-12-23; wording the designer's |
| BR-POOL-11 | A month that has ended but isn't published shows as **"Waiting"**, never as a miss or as upcoming. A month not yet ended shows as **"Upcoming"** *(from 2026-12-31: until it is published, BR-POOL-4; a published current month counts like any published month)*. A "months left" count counts only months that haven't ended. | BA default D4 accepted 2026-12-23; wording the designer's |
| BR-POOL-12 | If the figures can't be loaded, Pay Breakdown shows **one** "Couldn't load the pools." card with Retry in place of both cards, and a pool page shows its own Couldn't load with Retry. Neither shows an RM amount or an eligibility line, never "RM 0" or "Not eligible". | BA default D4 accepted 2026-12-23 (honest money, ADR 0007); one card as built v1.266.1 |
| BR-POOL-13 | The pool pages' info sheet holds only these three lines: "This is the team's pool, not your payout." · "A month shows here once Finance publishes it." · "Your share is worked out at payout." **Changed in v1.266.1:** the lever chips ("Enrolment growth", "Cost control") and the old caveats are gone. | User 2026-12-23 (designer's wording) |
| BR-POOL-14 | On 1 January the cards move to the new quarter and year, and show "Nothing published yet" until January is published. Last year's annual bonus doesn't stay on the card. | BA default D2 accepted 2026-12-23; as built. *From 2026-12-31:* the card is unchanged; the page opened from a bell or board line for last year shows last year (BR-POOL-53) |
| BR-POOL-15 | Staff may read only their own pool view. HR with "See pay & salaries" may read it for the staff they can see, and admins for anyone. Every read is written to the access log as a pay read. | As built; ADR 0007 |
| BR-POOL-16 | The staff app is never sent the school's revenue, costs or profit, or colleagues' positions, weights or shares. | As built; ADR 0007, `SECURITY.md` |
| BR-POOL-17 | When a month is published, every active staff account is notified: "Profit sharing for {Month} {Year} is published", with a body "See the team pool and annual bonus on Pay." (no personal share). It opens the Profit Sharing Pool page. **Changed in v1.266.1:** the body used to end "…and your share on Pay". *Changed 2026-12-31 (§6.4, not built):* it is sent when a month's **team pool** is published, and its body reads **"See the team pool on Pay."**, with no word about the annual bonus, which has its own notification (BR-POOL-48). *As built:* its switch in the staff app's notification settings reads "Profit sharing published" / "A month's team pool is published — see it on Pay.". | As built; wording changed by BR-POOL-6; the body: main session 2026-12-31, from the user's "separated" |
| BR-POOL-18 | ~~On the Pay hub, the Pay Breakdown tile's summary ends **"· team pools"** while the pool cards are shown, e.g. "RM 2,400 base + extras · team pools". "+ extras" appears when there's a level increment or an allowance. It names no pool amount.~~ **Gone 2026-12-30:** My Pay has no Pay Breakdown tile; it shows the breakdown directly (BR-POOL-1). | As built v1.266.1 (designer's); gone: the user, 2026-12-30 |

### 6.1 Switching quarter on the Profit Sharing Pool page (agreed 2026-12-24, not built; FB-144)
The user, 2026-12-24, on the Profit Sharing Pool page: "should allow user to switch between pool", then "quarter i mean";
asked which quarters, **"last 4 quarter (meaning total will show 4 q)"**. *Default* = the BA's, 2026-12-24, not asked.

| ID | Rule | Source |
|---|---|---|
| BR-POOL-19 | **The last 4 quarters.** The Profit Sharing Pool page lets staff pick a quarter: **this calendar quarter and the 3 before it**, in Malaysia time, a window that moves with the calendar and crosses years. On 24 December 2026: Q1 to Q4 2026. On 10 February 2027: Q2 2026 to Q1 2027. Always 4 to pick from, the same for everyone, also for someone who joined recently (BR-POOL-22). The server answers only for these 4 and refuses any other quarter. | User (2026-12-24): "last 4 quarter (meaning total will show 4 q)"; the server refusing others: default. *Exception from 2026-12-31: a quarter opened from a bell or board line, BR-POOL-53* |
| BR-POOL-20 | **Every honest-money rule holds for every quarter.** The team pool only (BR-POOL-6); only published months, at the amounts frozen when published (BR-POOL-3, 5); Waiting for a month ended but not published, and Upcoming only for months not yet ended (BR-POOL-11); the hit count (BR-POOL-10); never the school's figures or colleagues' weights (BR-POOL-16). A month Finance publishes or takes back later changes that past quarter at once, as for this quarter. | User (2026-12-23, "Team pool only"); ADR 0007 |
| BR-POOL-21 | **It opens on this quarter**, every time the page is opened, also from Pay Breakdown. Picking another quarter doesn't add a step to Back: Back leaves the page, to where they came from. *Exception:* the publish notification opens the page on **the quarter of the month published**, ~~when that quarter is in the window (e.g. September published in December opens Q3); otherwise on this quarter~~ *changed 2026-12-31 (the user, 2026-12-31: "That month's year" (Q6)): whatever the quarter, also outside the window (BR-POOL-53)*; e.g. September published in December opens Q3. | Default (house rule: Back goes where you came from) |
| BR-POOL-22 | *Changed 2026-12-24: the "eligible in ⟨quarter⟩" lines are replaced by BR-POOL-27 for the picked quarter; "Not part of profit sharing" stays.* **The eligibility line names the quarter it is about.** For this quarter, as today: "You're eligible this quarter" / "Not eligible this quarter". For an earlier quarter: **"You were eligible in Q3 2026"** or **"Not eligible in Q3 2026"**. Excluded on the staff record: "Not part of profit sharing", for every quarter. Eligible means **the same weight test the split uses** (BR-POOL-7) for that quarter's months: some weight, from Join Date to Last Working Day, in at least one of its months. So **a quarter before they joined** shows its team pool with "Not eligible in ⟨quarter⟩"; a quarter they joined part-way through shows "You were eligible…" (wording: the designer's). | Default, following BR-POOL-7 and 9 (accepted 2026-12-23) |
| BR-POOL-23 | **Excluded follows the staff record as it is today** (Q1, working answer (a)). The exclude setting has no history, and Analysis → Profit Sharing splits every quarter by today's setting too, so the staff line matches what Finance sees. | As built (`excludeFromProfitShare`, no history); Q1 |
| BR-POOL-24 | **Each quarter is named** "Q1 2027" with its months written out on the page ("January to March 2027"), never by number alone. | House rule (months named) |
| BR-POOL-25 | **Unchanged:** the Pay Breakdown card shows this quarter only (BR-POOL-1); the **Annual Bonus page** shows this year only, with no picker; there's no total over the 4 quarters. | User (2026-12-24, quarters only: "quarter i mean"); no total: default (a 4-quarter sum would look like a second annual bonus). *Exception from 2026-12-31: opened from a bell or board line, the Annual Bonus page shows that month's year, BR-POOL-53* |
| BR-POOL-26 | **Every quarter read is a pay read.** Who may read is as BR-POOL-15 (own; HR with "See pay & salaries" for their staff; admins), and each quarter opened is written to the access log. | As built (BR-POOL-15) |

### 6.2 A minimum average appraisal on the pool pages, display only (agreed 2026-12-24, not built; FB-145; ADR 0066)
The user, 2026-12-24: "the you are eligible ths year i don't thiink is a good way. should show what is the requriiment and
year to date the average appraisal"; "same for profit sharing pool, it should show the average appraisal for the seelcted
quarter". Answers: a new minimum average appraisal; "should be able to set iiin setting"; no score yet: "Not eligible";
"Display only for now".

| ID | Rule | Source |
|---|---|---|
| BR-POOL-27 | **The line shows the requirement against theirs.** In place of "You're eligible…" / "Not eligible…", each pool page shows **"Needs an average appraisal of N · yours: X ✓"** when met, **"Needs an average appraisal of N · yours: X"** when not, and **"Needs an average appraisal of N · No appraisal yet this quarter"** (or "this year") when they have no score in the period (exact look: the designer's). | User (2026-12-24) |
| BR-POOL-28 | **Which average.** Profit Sharing Pool: the average of their monthly appraisal scores in **the quarter picked** (§6.1). Annual Bonus: **year to date**. Months with no score don't count; the period ends at its last month or this month, whichever is earlier. The same averages as the staff Appraisal page (one copy). | User (2026-12-24); the averaging: as built (`periodAverages`) |
| BR-POOL-29 | **No score in the period = not met.** | User (2026-12-24): "Not eligible" |
| BR-POOL-30 | **The minimum is set in Settings → Finance, one per pool**, next to the pool percentages, by whoever may change those settings. A whole number from **1 to 100**, default **60**. Anything else is refused with the reason "Use a whole number from 1 to 100." and kept as typed, never changed. | User (2026-12-24): "should be able to set in setting"; one per pool, 1 to 100, default 60: ADR 0066 / default |
| BR-POOL-31 | **Display only.** The minimum doesn't change who is in the split, the shares, the published pool, or what is paid; BR-POOL-7 (weight only) stands. The words never say the person will or won't be paid because of it. | User (2026-12-24): "Display only for now" |
| BR-POOL-32 | **Someone HR left out of profit sharing** still sees "Not part of profit sharing" / "Not part of the annual bonus" (BR-POOL-9) instead of the appraisal line. | Default, taken by the main session (2026-12-24) |
| BR-POOL-33 | **Privacy.** Their average is theirs: sent only in their own pool reply (and to HR with pay access, as BR-POOL-15), never anyone else's. The info sheet (BR-POOL-13) is unchanged. | As BR-POOL-15, 16 |

### 6.3 Publishing: the target, the amounts and a reason (agreed 2026-12-29; built in 1.268.8, in production)
The user, 2026-12-29, on Analysis → Profit Sharing → "Published to staff": "the publish function is incorrect, there should
show a suggested amount, but user can enter their own amount, and select target hit or miss to put into the pool". Then:
both amounts editable; "Target missed" means RM 0, locked; a reason is required when anything differs from the suggestion.

*Changed 2026-12-31 (§6.4, agreed, not built):* the rules below now apply to **the team pool only** on Analysis → Profit
Sharing; the annual-bonus contribution leaves this step and is published on its own with the same rules (BR-POOL-45). Where
a rule below says "both amounts", "the pool and the bonus" or "the annual-bonus contribution", read it, for Profit Sharing, as
the team pool alone. *As built (1.268.8):* an amount is at most RM 1,000,000.00 ("Up to RM 1,000,000.00."); anything else
reads "Enter an amount like 1500.00.".

| ID | Rule | Source |
|---|---|---|
| BR-POOL-34 | **The suggestion.** For a month that can be published (*changed 2026-12-31:* the current one included, from its figures so far; BR-POOL-4), the publish step shows the **suggested** target result and amounts, worked out as today: target **hit** when (staff cost + operating cost) ÷ revenue is at or under the expense target (Settings → Finance); the **team pool** = revenue × the profit-sharing %, and the **annual-bonus contribution** = revenue × the annual-bonus %, when hit; RM 0 when missed. | As built (`poolMath.service.ts`); shown as the suggestion: user 2026-12-29 |
| BR-POOL-35 | **Finance picks Target hit or Target missed.** It starts on the suggested result. | User 2026-12-29 ("select target hit or miss") |
| BR-POOL-36 | **Target hit: both amounts are editable**, each prefilled with its suggested figure (for a month whose figures missed the target, the amount it would add if it had hit: revenue × the %). Each is in RM, 0 or more, to the sen. Anything else is kept as typed and flagged, with Publish off and the reason; never changed by itself. | User 2026-12-29 (Q: "Pool and bonus, both editable"); limits: house rules |
| BR-POOL-37 | **Target missed: both amounts are RM 0, locked.** Switching back to Target hit brings back the suggested figures (or what Finance typed before, until the step is closed). | User 2026-12-29 (Q: "RM 0, locked"); switching back: BA default, not asked |
| BR-POOL-38 | **A reason when anything differs from the suggestion:** the target result, the pool or the bonus. Required, up to 500 characters (as for taking a month back); Publish stays off until it's given. No reason is asked when everything matches the suggestion. | User 2026-12-29 (Q: "Yes, required") |
| BR-POOL-39 | **Kept in the publish history:** the published result and amounts, the suggested ones, the reason, who and when. Finance sees it on Analysis → Profit Sharing. The reason is never shown to staff. | User 2026-12-29 ("kept in the publish history with who and when"); suggested figures kept, reason not on staff screens: BA default, not asked |
| BR-POOL-40 | **Staff see only what was published:** the published amounts and the published hit or miss, on every pool screen and count (BR-POOL-3, 5, 10). Never the suggestion, the reason, or that an amount was changed. | User 2026-12-29; ADR 0007 (honest money) |
| BR-POOL-41 | **Taking back and publishing again** follows the same rules: the publish step starts again on the suggestion of that moment. | BA default, not asked |

### 6.4 Publishing the annual bonus on its own, by month (the user, 2026-12-31; agreed; built on dev 2026-12-31 (1.270.2 working copy), not committed or released; ADR 0090)
The user, 2026-12-31, on Analysis → Profit Sharing's "Publish May 2026" pop-up, which holds Target, Team pool and
Annual-bonus contribution together: "there is no way to publish annual bonus?", "the annual bonus should be published like
profit sharing, by monthly", "this should be seperated, publishing profit sharing and publishing annual bonus". Asked, they
chose: **on the Annual Bonus page**; **its own target**; **its own notice**. Everything else is carried over from §6.3.
**Main session's defaults, for the user to confirm:** BR-POOL-44 (who), BR-POOL-51 (months already published), BR-POOL-52
(the Profit Sharing pop-up's words).

| ID | Rule | Source |
|---|---|---|
| BR-POOL-42 | **Two publishes, one for each pool.** A month's **team pool** (profit sharing) and its **annual-bonus contribution** are published separately: the team pool on Analysis → Profit Sharing, the annual bonus on Analysis → Annual Bonus. Each has its own published or not, target result, amount, reason, who and when, and history. Publishing or taking back one never changes the other, so a month may be published for one and not (yet) for the other. | **User (2026-12-31): "this should be seperated, publishing profit sharing and publishing annual bonus"** |
| BR-POOL-43 | **Where: Analysis → Annual Bonus** gets its own **"Published to staff · ⟨year⟩"** list, one row per month of the year, as Profit Sharing has: a month not yet ended reads "Month not finished"; an ended month not published reads "Not published", with **Publish**; a published one shows its amount ("· target missed" when missed), with **Take back**; then the **History**. Everyone who may open Analysis → Annual Bonus sees the list; the buttons only show for holders of "Publish the annual bonus" (BR-POOL-44). Look: as Profit Sharing's (the designer's). | **User (2026-12-31): "Annual Bonus page"**; the list as Profit Sharing's: as built there |
| BR-POOL-44 | **Who publishes it: a separate function, "Publish the annual bonus"** (Analysis module), beside "Publish profit sharing", set per role in the access settings. **At release, every role that has "Publish profit sharing" also gets "Publish the annual bonus"**, so nobody who publishes today loses the bonus. Like "Publish profit sharing", it isn't in the built-in Principal role. The server refuses a bonus publish or take-back from anyone without it. | **Main session's default (2026-12-31), for the user to confirm**; "the same people" at release: the user's brief |
| BR-POOL-45 | **The publish step: "Publish annual bonus for ⟨Month⟩ ⟨Year⟩".** It holds **Target** (Hit target / Missed target) and **Annual bonus** (*as built; was "Annual-bonus contribution"*), with the line "Staff see it on Pay and get a notification." The rules of §6.3 apply to it as to the team pool: the **suggestion** from that month's figures (target hit when (staff cost + operating cost) ÷ revenue is at or under the expense target; the contribution = revenue × the annual-bonus %, RM 0 when missed; BR-POOL-34); it **starts on the suggested result** (BR-POOL-35); on **hit** the amount is editable, prefilled with the suggestion (or what it would add if it had hit), RM 0 to RM 1,000,000.00 to the sen, anything else kept as typed with Publish off and the reason (BR-POOL-36); on **missed** it is **RM 0, locked**, and switching back brings back what was there (BR-POOL-37); a **reason** of up to 500 characters is required when the target result or the amount differs from the suggestion, and none is asked when both match (BR-POOL-38). Any month up to the current one can be published (BR-POOL-4). | **User (2026-12-31): "like profit sharing"**, "Its own target"; carried over: §6.3 |
| BR-POOL-46 | **Its own target.** The bonus month's Hit or Missed is chosen on its own, so for one month it may differ from the team pool's (e.g. the team pool published as missed and the bonus as hit, with a reason). Both start from the same figures, so their suggestions agree. **Missed means RM 0 for the bonus that month.** | **User (2026-12-31): "Its own target"; Missed = RM 0, locked** |
| BR-POOL-47 | **What staff see.** The **Annual Bonus Pool** card on My Pay and the Annual Bonus Pool page sum **only the months whose annual bonus is published**, at the bonus amounts frozen then (BR-POOL-3, 5), and their month track and count ("Team pool so far · {hits} of {published} published months hit target", BR-POOL-10) use **the bonus's own published result**. A month ended with its bonus not published shows **Waiting** there, even when its team pool is published (BR-POOL-11). The **Profit Sharing Pool** card and page count only team-pool publishes, in the same way. Every other staff rule holds for each pool on its own: no personal share (BR-POOL-6), never the suggestion, the reason or that an amount was changed (BR-POOL-40), the failed-load card (BR-POOL-12), never the school's figures (BR-POOL-16). | User (2026-12-31); carried over: BR-POOL-3 to 16, 40 |
| BR-POOL-48 | **Its own notification.** When a month's annual bonus is published, every active staff account gets **"Annual bonus for ⟨Month⟩ ⟨Year⟩ is published"**, body **"See the annual bonus pool on Pay."** (no personal share, no amount), opening the **Annual Bonus Pool** page *on that month's year (BR-POOL-53)*. Publishing the team pool sends only its own (BR-POOL-17); publishing both for one month sends two. Taking either back sends nothing (as today). The notice board has its own line for it, with its own switch (`staff-noticeboard.md` §21.1). | **User (2026-12-31): "Its own notice"**; the title: the main session (2026-12-31); the body: BA default, not asked |
| BR-POOL-49 | **Taking it back** works as for the team pool: Take back on a published month asks **"Take back ⟨Month⟩ ⟨Year⟩ annual bonus?"**, with "Staff stop seeing this month's annual bonus until it's published again." and a **required reason** of up to 500 characters. It stops counting on staff screens at once and shows Waiting; the month's team pool is untouched. Publishing it again starts on the suggestion of that moment (BR-POOL-41). | Main session (2026-12-31), carried over from BR-POOL-4, 41 |
| BR-POOL-50 | **The history**, on Analysis → Annual Bonus: every bonus publish and take-back, newest first: the published result and amount, the suggested ones, the reason, who and when (as BR-POOL-39). The reason is never shown to staff. Kept as the profit-sharing history is (§8). | Carried over: BR-POOL-39 |
| BR-POOL-51 | **Months already published together, before this change.** Each month whose joint publish is in force at release **counts as bonus-published**, with its annual-bonus amount, target result, suggestion (where one was kept) and reason carried over, and the same who and when. So staff see exactly what they saw before, and no notification is sent for it. A month taken back before the release is published on neither. Its earlier rows show in both histories. *On dev, 2026-12-31:* one such month, May 2026 (published 23 December 2026, hit, team pool RM 2,424.00, annual bonus RM 1,212.00, no suggestion kept). The test site and production haven't been checked (for the data change). | **Main session's default (2026-12-31), for the user to confirm**; no surprise for staff: ADR 0007 |
| BR-POOL-52 | **The Profit Sharing pop-up after the change** is titled **"Publish team pool for ⟨Month⟩ ⟨Year⟩"** and holds only **Target** and **Team pool** (and the reason when needed); the reason is asked when the target result or the team pool differs from the suggestion. Its take-back message reads **"Staff stop seeing this month's team pool until it's published again."** (no "and annual bonus"). Its history shows the team pool only. | **Main session's default (2026-12-31), for the user to confirm** |
| BR-POOL-53 | *Added 2026-12-31 (the user, 2026-12-31: "That month's year" (Q6); not built).* **Opened from a bell or a board line, a pool page shows that month's period.** The **Profit Sharing Pool** page opens on **the quarter of the month announced**, and the **Annual Bonus Pool** page on **that month's year**, whatever the year: also when the quarter is outside the last four (BR-POOL-19) or the year isn't this one (BR-POOL-25). It shows that period's team pool, month track, count and appraisal line (BR-POOL-27, 28, for that period), the year or quarter named on the page (BR-POOL-24), with every honest-money rule (BR-POOL-20). The quarter picker then lists the last four and that quarter; the Annual Bonus page still has no picker. Opened any other way (My Pay, the cards), the pages open on this quarter and this year, as before (BR-POOL-21). Every read is a pay read (BR-POOL-26). Which older periods the server answers, and how: the architect's (at least any period with a month published now). *Added 2026-12-31 (the main session's brief; words: BA):* a period out of range (after this quarter or year, or before the first year anything was published) is refused with **"Nothing is published for that period. Pick another one."** (one message for a quarter or a year; replaces "Pick one of the last four quarters."); input that can't be read keeps **"Pick a valid year and quarter."**. | **User (2026-12-31): "That month's year"**; the team pool's quarter: the user's answer as relayed by the main session; the picker listing that quarter: BA default, not asked |

**As built (checked against the code 2026-12-31; ADR 0090).** The rules above hold, with these details:

| Where | As built |
|---|---|
| The publish list and pop-up (BR-POOL-43, 45, 52) | One list and one pop-up serve both pages. Analysis → Annual Bonus shows "Published to staff · ⟨year⟩"; the pop-up is titled **"Publish annual bonus for ⟨Month⟩ ⟨Year⟩"** (Profit Sharing: **"Publish team pool for ⟨Month⟩ ⟨Year⟩"**) with Target and **"Annual bonus"** ("Team pool"), and "Staff see it on Pay and get a notification.". Take back asks **"Take back ⟨Month⟩ ⟨Year⟩ annual bonus?"** with "Staff stop seeing this month's annual bonus until it's published again." (team pool: "…this month's team pool…"). The same limits and refusals as the team pool's (RM 0 to RM 1,000,000.00; a reason when anything differs). |
| Who (BR-POOL-44) | The access function **"Publish the annual bonus"** (Analysis module): "Publish a month's annual bonus pool so staff see it on Pay, or take it back with a reason. Staff see no month until it's published.". The built-in **Finance Manager** role has both publish functions; the built-in **Principal** has every function except these two. At the first start-up after the release, **every custom role holding "Publish profit sharing" was also given "Publish the annual bonus"**. The server refuses a bonus publish or take-back without it. |
| Months published before (BR-POOL-51) | At that start-up, **every joint row, publishes and take-backs alike, was copied** into the annual bonus's own history with its bonus amount, hit, suggestion (where kept), reason, who and when, so each month's bonus is as it was. No bell and no board notice is sent for the copy. The joint rows are left as written: **old rows in Profit Sharing's history keep their bonus figure** ("published RM 2,424.00 pool · RM 1,212.00 bonus · target hit"); a team pool published after the split carries no bonus. |
| The bell (BR-POOL-48) | Its own kind, **"Annual bonus published"**, under **"About you"** in the staff app's notification settings ("A month's annual bonus is published — see the annual bonus pool on Pay."), so staff **can mute it** on its own. "Annual bonus for ⟨Month⟩ ⟨Year⟩ is published" / "See the annual bonus pool on Pay.", opening the staff Annual Bonus Pool page. Sent only after the publish is saved; **no bell on a take-back**. |
| The board (`staff-noticeboard.md` §21.1) | An **Annual bonus** row, this Malaysian calendar year only (ADR 0090), with its own switch. |
| **Which months can be published** | As on Profit Sharing, the current month can be published on any of its days; a month after it is "Month not finished". *Resolved 2026-12-31 (the user, 2026-12-31: "for current month can publish."):* BR-POOL-4 and §11 now say so; no change to the code. |

## 7. Acceptance criteria
| ID | Given / When / Then | Rules |
|---|---|---|
| AC-POOL-1 | **Given** a staff member, **when** they open Pay → Pay Breakdown, **then** they see the Profit Sharing Pool card (this quarter) and the Annual Bonus Pool card (this year), each opening its pool page. | 1 |
| AC-POOL-2 | **Given** the release, **then** staff Home has no pool cards and Benefits & Perks has no Shared Rewards block. | 2 |
| AC-POOL-3 | **Given** a month that has ended but isn't published, **then** it adds nothing to either pool and shows as Waiting. **When** it's published, **then** it counts at the frozen amount. **When** costs change afterwards, **then** staff still see the frozen amount. **When** it's taken back, **then** it stops counting and shows Waiting again. | 3, 5, 11 |
| AC-POOL-4 | **Given** any staff member, **then** the pool reply and every staff pool screen hold no personal share, in RM or as a %. The school's revenue, costs, profit and colleagues' weights are absent too. | 6, 16 |
| AC-POOL-5 | *Still holds (BR-POOL-32).* **Given** a staff member excluded from profit sharing, **then** the Profit Sharing Pool page shows the team pool and "Not part of profit sharing", the Annual Bonus page shows its pool and "Not part of the annual bonus", and the Pay Breakdown cards show the pools with no eligibility line. | 9 |
| AC-POOL-6 | *Superseded 2026-12-24 by AC-POOL-20, 21 (the eligible lines are replaced).* **Given** a staff member with no weight this quarter (e.g. joining next quarter), **then** the Profit Sharing Pool page shows "Not eligible this quarter" and the pool still shows. **Given** someone with weight, **then** it shows "You're eligible this quarter" (the Annual Bonus page: "…this year"). | 9 |
| AC-POOL-7 | **Given** 1 of 2 published months hit target, **then** the card reads "Team pool so far · 1 of 2 published months hit target". **Given** none published, **then** it reads "Nothing published yet". | 10 |
| AC-POOL-8 | **Given** the pool request fails, **then** Pay Breakdown shows one "Couldn't load the pools." card with Retry in place of both cards, and a pool page shows its own Couldn't load with Retry. No RM amount and no eligibility line show. **When** Retry succeeds, **then** the figures show. | 12 |
| AC-POOL-9 | **Given** the pool pages' info sheet, **then** it has only the three BR-POOL-13 lines (no lever chips) and says nothing about appraisal or attendance (the appraisal line of BR-POOL-27 is on the page, not in the sheet). | 8, 13 |
| AC-POOL-12 | **Given** a staff member with a level increment or an allowance, **then** the Pay hub's Pay Breakdown tile reads "RM {base} base + extras · team pools", with no pool amount. | 18 |
| AC-POOL-10 | **Given** a request for someone else's pool view, **then** it's allowed for HR with "See pay & salaries" for that person and for admins, refused for anyone else, and each read is logged. | 15 |
| AC-POOL-11 | **Given** a month is published, **then** every active staff account gets the notification, its text mentions no personal share, and it opens the Profit Sharing Pool page. *From §6.4:* a month's team pool; the annual bonus: AC-POOL-38. | 17 |

**Switching quarter (FB-144, agreed 2026-12-24, not built).** Made-up examples.

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-POOL-13 | **Given** it's 24 December 2026, **when** a staff member opens the Profit Sharing Pool page, **then** it shows Q4 2026 (October to December 2026) and offers Q1, Q2, Q3 and Q4 2026, nothing else. **Given** it's 10 February 2027, **then** it shows Q1 2027 and offers Q2 2026 to Q1 2027. **Given** a request for Q1 2026 on 10 February 2027 sent straight to the server, **then** it's refused. | 19, 21, 24 |
| AC-POOL-14 | **Given** July and August 2026 published at RM 1,200 and RM 800 (August a miss) and September ended but not published, **when** they pick Q3 2026, **then** the team pool reads RM 2,000, "1 of 2 published months hit target", September shows Waiting, no month shows Upcoming, and no personal share, revenue, cost or weight is sent. **When** Finance publishes September, **then** Q3 2026 counts it at its frozen amount. | 20, 3, 10, 11 |
| AC-POOL-15 | *The eligible lines superseded 2026-12-24 by AC-POOL-20; "Not part of profit sharing" still holds.* **Given** someone who joined on 1 September 2026, **when** they pick Q2 2026, **then** the team pool shows with "Not eligible in Q2 2026"; Q3 2026 shows "You were eligible in Q3 2026"; Q4 2026 shows "You're eligible this quarter". **Given** someone excluded on their staff record, **then** every quarter shows "Not part of profit sharing". | 22, 23 |
| AC-POOL-16 | **Given** they picked Q2 2026 after opening the page from Pay Breakdown, **when** they press Back, **then** they're on Pay Breakdown. **When** they open the page again, **then** it shows this quarter. | 21 |
| AC-POOL-17 | **Given** it's 5 December and Finance publishes September 2026, **when** a staff member opens the notification, **then** the page opens on Q3 2026. ~~**Given** a month outside the window is published, **then** it opens on this quarter.~~ *Changed 2026-12-31:* **given** a month outside the window is published (e.g. May 2025 published again in February 2027), **then** it opens on that month's quarter (AC-POOL-41). | 21, 17, 53 |
| AC-POOL-18 | **Given** the quarter picker, **then** the Pay Breakdown card still shows this quarter only, the Annual Bonus page has no picker and shows this year, and no page shows a total over the 4 quarters. | 25, 1 |
| AC-POOL-19 | **Given** HR with "See pay & salaries" for the person, **then** they may read any of the 4 quarters, and each read is logged; **given** anyone else, **then** it's refused. **Given** an earlier quarter fails to load, **then** the page shows Couldn't load with Retry, no RM amount and no eligibility line, and the quarter stays picked. | 26, 15, 12 |

**Minimum average appraisal (FB-145, agreed 2026-12-24, not built).** Minimum 60 for both pools unless said.

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-POOL-20 | **Given** scores of 70 and 80 in Q3 2026, **when** they pick Q3 2026, **then** it reads "Needs an average appraisal of 60 · yours: 75 ✓". **Given** 50 and 60, **then** "Needs an average appraisal of 60 · yours: 55" with no tick. **Given** no score in Q4 2026, **then** "Needs an average appraisal of 60 · No appraisal yet this quarter". No "You're eligible…" line shows anywhere. | 27, 28, 29 |
| AC-POOL-21 | **Given** monthly scores in 2026 of 70 (January), none (February), 50 (March) and nothing since, **then** the Annual Bonus page reads "Needs an average appraisal of 60 · yours: 60 ✓" (February not counted). | 28 |
| AC-POOL-22 | **Given** Settings → Finance, **when** Finance sets Profit Sharing to 70 and leaves Annual Bonus at 60, **then** each page uses its own. **When** they type 0, 101, 65.5 or "sixty", **then** it stays as typed, "Use a whole number from 1 to 100." shows and it can't be saved; the server refuses it too. | 30 |
| AC-POOL-23 | **Given** someone below the minimum, **then** Analysis → Profit Sharing / Annual Bonus, the published pools and their share are exactly as before, and no staff screen says they won't be paid. | 31, 7 |
| AC-POOL-24 | **Given** someone HR left out of profit sharing, **then** the pages show "Not part of profit sharing" / "Not part of the annual bonus" and no appraisal line. | 32 |
| AC-POOL-25 | **Given** a staff member, **then** the pool reply holds only their own average; **given** HR with "See pay & salaries" for them, **then** they may read it (logged); anyone else is refused. | 33, 15 |
| AC-POOL-26 | **Given** October 2026 ended, revenue RM 100,000, costs RM 78,000, an 80% target, 4% profit sharing and 2% annual bonus, **when** Finance opens Publish, **then** it shows Target hit, pool RM 4,000.00 and bonus RM 2,000.00. **Given** costs of RM 85,000, **then** it shows Target missed, RM 0 and RM 0. | 34, 35 |
| AC-POOL-27 | **Given** the suggestion of AC-POOL-26 (hit), **when** Finance changes the pool to RM 3,500.00, **then** a reason is required and Publish is off until it's typed; once published, staff see RM 3,500.00 and "hit", and the history shows RM 4,000.00 suggested, RM 3,500.00 published, the reason, who and when. Given they type "-5" or "3.505", then Publish is off with the reason. | 36, 38, 39, 40 |
| AC-POOL-28 | **Given** any month, **when** Finance picks Target missed, **then** both amounts read RM 0.00 and can't be changed; if the suggestion was hit, a reason is required. **When** they switch back to Target hit, **then** the amounts they had come back. | 37, 38 |
| AC-POOL-29 | **Given** a suggestion of missed (costs RM 85,000), **when** Finance picks Target hit, **then** the amounts prefill RM 4,000.00 and RM 2,000.00 (what it would add if hit), a reason is required, and once published staff see a hit at those amounts. | 36, 38, 40 |
| AC-POOL-30 | **Given** Finance publishes exactly the suggestion, **then** no reason is asked. | 38 |
| AC-POOL-31 | **Given** a published month whose amount Finance changed, **when** a staff member opens the pool pages or the reply from the server, **then** they get only the published amounts and hit or miss: no suggested figure, no reason. | 40 |

*Changed 2026-12-31 (§6.4):* in AC-POOL-26 to 29, the annual-bonus amounts move to the annual-bonus step (AC-POOL-33 to 36); on
Analysis → Profit Sharing they hold for the team pool only.

**Publishing the annual bonus on its own (§6.4, agreed 2026-12-31, not built).** The figures of AC-POOL-26 unless said: October 2026, revenue RM 100,000, costs RM 78,000, an 80% target, 4% profit sharing, 2% annual bonus.

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-POOL-32 | **Given** October has ended, **when** Finance presses Publish on Analysis → Profit Sharing, **then** the step is titled "Publish team pool for October 2026" and holds Target and Team pool (RM 4,000.00) only, no annual-bonus field. **When** they publish it, **then** staff see October on the Profit Sharing Pool, and on the Annual Bonus Pool October shows Waiting and adds nothing. | 42, 52, 47 |
| AC-POOL-33 | **Given** that, **when** Finance opens Analysis → Annual Bonus, **then** "Published to staff · 2026" lists every month: November "Not published" with Publish; on 31 December 2026, December "Not published" with Publish too (the current month, BR-POOL-4), and in a year whose months are still to come, each of them "Month not finished" with no Publish. **When** they press Publish on October, **then** "Publish annual bonus for October 2026" shows Target hit (suggested) and Annual bonus RM 2,000.00; publishing it as it is asks no reason, and staff then see RM 2,000.00 for October on the Annual Bonus Pool card and page. A publish of a month after the current one, sent straight to the server, is refused. | 43, 45, 47, 4 |
| AC-POOL-34 | **Given** October's team pool published as hit at RM 4,000.00, **when** Finance publishes October's bonus as Missed target, **then** the amount reads RM 0.00 and can't be changed, a reason is required, and once published the Profit Sharing Pool shows October as a hit and the Annual Bonus Pool shows it as a miss adding RM 0, its count "0 of 1 published months hit target". | 46, 45, 47 |
| AC-POOL-35 | **Given** the bonus step on hit, **when** Finance types RM 1,500.00, **then** a reason is required and Publish is off until it's typed; "-5", "1.505" or "1000000.01" keep Publish off with the reason and stay as typed. Once published, the Annual Bonus history shows RM 2,000.00 suggested, RM 1,500.00 published, the reason, who and when, and staff get only RM 1,500.00 and the hit: no suggestion, no reason. | 45, 50, 47 |
| AC-POOL-36 | **Given** costs of RM 85,000 (suggested missed), **when** Finance picks Target hit on the bonus step, **then** the amount prefills RM 2,000.00 and a reason is required. **When** they switch back to Missed and then to Hit, **then** what they typed comes back. | 45, 46 |
| AC-POOL-37 | **Given** a role with "Publish profit sharing" before the release, **then** after it the role also has "Publish the annual bonus". **Given** someone with only "Publish profit sharing", **then** Analysis → Annual Bonus shows the list with no Publish or Take back, and the server refuses a bonus publish from them; **given** someone with only "Publish the annual bonus", **then** the same holds on Analysis → Profit Sharing. | 44, 43 |
| AC-POOL-38 | **Given** October's bonus is published, **then** every active staff account gets "Annual bonus for October 2026 is published" with "See the annual bonus pool on Pay.", opening the Annual Bonus Pool page, with no amount or personal share. **Given** October's team pool is published, **then** the bell reads "Profit sharing for October 2026 is published" with "See the team pool on Pay." and says nothing about the annual bonus. Publishing one sends no bell for the other. | 48, 17 |
| AC-POOL-39 | **Given** October's bonus is published, **when** Finance takes it back, **then** the confirm reads "Take back October 2026 annual bonus?" with "Staff stop seeing this month's annual bonus until it's published again." and Take back is off until a reason is given; afterwards October shows Waiting on the Annual Bonus Pool at once, and the Profit Sharing Pool still counts October. **Given** the team pool is taken back instead, **then** its message reads "Staff stop seeing this month's team pool until it's published again." and the bonus still counts. No bell is sent. | 49, 52, 42 |
| AC-POOL-40 | **Given** May 2026 was published before the release with the joint step (hit, team pool RM 2,424.00, annual bonus RM 1,212.00), **then** after the release May is published on both Analysis → Profit Sharing and Analysis → Annual Bonus, the bonus at RM 1,212.00 and hit with the same who and when; staff see the same figures as before, and no bell is sent. **Given** a month taken back before the release, **then** it is published on neither. | 51 |
| AC-POOL-41 | *Added 2026-12-31.* **Given** December 2026's annual bonus published on 6 January 2027, **when** a staff member taps its bell or its board line, **then** the Annual Bonus page shows 2026, with December counted and 2026's appraisal line; **when** they open it from My Pay, **then** it shows 2027. **Given** May 2025's team pool published again in February 2027 (outside the last four quarters), **when** they tap its bell or line, **then** the Profit Sharing Pool page shows Q2 2025 (April to June 2025), and the picker lists the last four quarters and Q2 2025. | 53, 19, 21, 25 |
| AC-POOL-42 | *Added 2026-12-31.* **Given** someone who joined on 1 March 2027, **when** they open December 2026's annual bonus line, **then** the page shows 2026's team pool with "Not eligible in 2026" (or the appraisal line's "No appraisal yet" for 2026), no personal share and nothing of the school's figures; the read is logged. | 53, 20, 26 |

## 8. Data, privacy and audit
- Kept: one row per publish or take-back (month, frozen pool and annual-bonus amounts, hit or missed, who, when, the reason
  for a take-back; *from §6.3:* the suggested result and amounts, and the reason for publishing something different). That is the history Finance sees.
  *From §6.4 (agreed 2026-12-31, not built):* the team pool and the annual bonus each have their own publish / take-back
  record and history (target result, amount, suggestion, reason, who, when); a joint row from before is carried over to both
  (BR-POOL-51). Who may publish each is its own access function (BR-POOL-44).
- Staff see only school-level pool totals, which the school chose to share by publishing, and a line about themselves. A
  person's weight and share are pay data. Only Finance / Analysis see them, and HR with pay access for their team. Reads are logged.
- Keep the publish history as long as payroll records ⚠ (7 years is usual practice under the Employment Act 1955 and LHDN
  record-keeping; to confirm, as with `staff-records.md`).

## 9. Notifications and reports
- Notification: BR-POOL-17 (the team pool). *From §6.4 (agreed 2026-12-31, not built):* the annual bonus has its own,
  "Annual bonus for ⟨Month⟩ ⟨Year⟩ is published", opening the Annual Bonus Pool page (BR-POOL-48), and its own notice-board
  line and Settings switch, "Annual bonus published" (`staff-noticeboard.md` §21.1).
- *Agreed 2026-12-30; built on dev 2026-12-30, not released:* the staff Notices board shows one **Team pool** row for the latest published month, month
  only and no amount ("July's team pool is published. See My Pay."), until a later month is published, never unread, while
  Settings → Staff notices → Profit sharing published is on; taking the month back removes it (`staff-noticeboard.md` §21,
  BR-NB-118 to 127). The bell above is unchanged. Ships with or after FB-101.
- Report: Analysis → Profit Sharing / Annual Bonus (unchanged) has the split per person.

## 10. Non-functional needs
- Works at phone width (two cards stacked).
- One request per screen. The figures are worked out on the server (ADR 0007).

## 11. Release checklist
1. **Before production:** whoever holds "Publish profit sharing" publishes every ended 2026 month on production: at least
   October and November, and the earlier months for the annual bonus. Otherwise staff first see "Nothing published yet" or a
   small annual figure. ~~December can be published only after 31 December.~~ *Changed 2026-12-31 (BR-POOL-4):* December can be published during December. *On dev on 2026-12-23 only May 2026 is published.*
   *From §6.4:* once it's released, whoever holds "Publish the annual bonus" publishes each month's annual bonus on Analysis →
   Annual Bonus as well; months published together before it are already counted on both (BR-POOL-51).
2. Check on the test site at phone width, for three people: someone included, someone excluded, and someone with no weight this quarter.

## 12. Open questions
| # | Question | Options | Recommendation | Answer |
|---|---|---|---|---|
| 1 | **Excluded in a past quarter (FB-144).** The "left out of profit sharing" setting on the staff record has no history. If HR excludes someone today, every past quarter also reads "Not part of profit sharing", even one they were paid for. Analysis → Profit Sharing splits past quarters the same way. | (a) Use today's setting for every quarter, as Analysis does. (b) Keep a dated history of the setting, so each quarter uses the setting as it was then (Analysis too). | **(a) for now.** It's rare, staff see only the line (never an amount), and it matches what Finance sees. Choose (b) if HR changes this setting more than once in a while | Open. **Working answer: (a)** → BR-POOL-23 |
| 2 | **Publishing a hit against the expense target (§6.3).** Staff pages explain the pool as "operating cost below X%" (the expense target). If Finance publishes a hit for a month that missed it, staff see a hit the target line says didn't happen. | a) Allow it, with the reason (as agreed). b) Allow only "missed → lower amounts", never a hit against the figures | **a**, as the user chose; but the staff info wording should then say the target is "set by the school each month" rather than promise the formula | Open (the user) |
| 3 | **A ceiling on Finance's amounts?** Nothing stops a typo (RM 40,000 for RM 4,000). | a) No ceiling. b) A warning above, e.g., 2× the suggestion, still allowed. c) A hard cap | **b**: catches typos without overruling Finance | Open (the user) |
| 4 | **The annual-bonus contribution on a missed month.** "Target missed" makes the bonus RM 0 too. Some schools fund the year-end bonus regardless of a month's target. | a) Both RM 0 (as agreed). b) Missed locks only the pool; the bonus stays editable | **a** as agreed; confirm it matches how the year-end bonus is promised to staff | **Answered by §6.4 (the user, 2026-12-31, "Its own target"):** the bonus has its own Hit / Missed, so a month whose team pool missed may still put a bonus in; Missed on the bonus means RM 0 for it (BR-POOL-46) |
| 5 | **Malaysian practice, when these amounts are paid** ⚠. A bonus or profit share paid to staff is generally wages for EPF (KWSP) and taxable with PCB (LHDN); SOCSO / EIS usually don't apply to bonuses. Publishing a figure staff can see may also be read as a promise (Employment Act 1955: discretionary vs contractual bonus). | Confirm with KWSP / LHDN guidance and the school's employment contracts before the first payout | Keep publishing "display only" until payroll reads the published amounts; word the staff pages as a pool, not a guaranteed payout (as today, BR-POOL-6) | Open, to confirm (sources: KWSP, LHDN, PERKESO, EA 1955) |
| 6 | **A last-year month's annual bonus published in the new year is never seen on the staff pages** (BA, 2026-12-31, from §6.4). *Narrowed 2026-12-31:* December can now be published during December (BR-POOL-4), so this is only a last-year month published (or published again) on or after 1 January, when the Annual Bonus card and page show the new year only (BR-POOL-14, 25): its notification (BR-POOL-48) and its notice-board row, which now stays in Past notices whatever the year (the user, "Past notices, any year"; `staff-noticeboard.md` BR-NB-156), open a page without it. | a) Leave it: the year's bonus is settled at payout. b) Until the last year's bonus is paid out (or, say, until 31 January), the Annual Bonus page also shows last year, and the notification for a last-year month opens on it | **b**, or at least: the page opened from that bell or row shows the month's year: a notification should never lead to a page that doesn't show what it announced | **Answered 2026-12-31 (the user): "That month's year"** (b, as recommended): a bell or board line for a month of another year opens the Annual Bonus page on that month's year, and the team pool page on that month's quarter (BR-POOL-53). The board part: "Past notices, any year" (BR-NB-136, 156) |

Answered by the user 2026-12-23:
- What staff see: **"Team pool only"**. No personal share in RM or %.
- Payout: **"Weight only, as built"**. The appraisal and attendance claims come off staff screens. *2026-12-24:* still weight
  only; the pages now show a minimum average appraisal, display only (§6.2).
- Defaults accepted: D1 (BR-POOL-9), D2 (BR-POOL-14), D4 (BR-POOL-10 to 12). D3 (a share moving after publishing) is moot, since no share is shown.

## Implementation notes
- Switches (v1.266.1), in `kindercore-frontend/src/config/releaseFlags.ts`:
  - `SHOW_TEACHER_POOLS_ON_PAY = true` shows the Pay Breakdown cards and the tile's "· team pools" (FB-101).
  - `SHOW_TEACHER_POOLS = false` still hides the Home cards and the Benefits block (FB-133).
- Wording: `pages/profitSharing/publishState.ts` holds the eligibility lines and the Waiting / Upcoming labels.
- **FB-144:** today the server takes the current quarter only (`teacherPayPools(teacherId, year, quarterIdx)` is called with
  today's); weights are worked out per year (`computeTeacherWeightsByMonth(year)`), so a window crossing 1 January needs
  last year's weights and publications too. The exclude setting is `teachers.excludeFromProfitShare`, with no history (Q1).
- Server: `GET /api/teachers/:teacherId/pay-pools` (`payPools.service.ts` `teacherPayPools`, gate `selfOrTeamPay()`, logged
  STAFF_PAY). It sends no personal share (BR-POOL-6), only an eligibility state: eligible, no weight or excluded
  (BR-POOL-9). It never sends the weight.
- Screens: `TeacherPayBreakdownPage.tsx`, `TeacherMyCompensationPoolsPage.tsx`, `TeacherMyAnnualBonusPage.tsx`, info sheet in
  `TeacherTopBar.tsx` (`INFO_CONTENT`), month states in `pages/profitSharing/publishState.ts`. Notification text in
  `notifications.logic.ts` (`profitSharePublishedMessage`).
- **§6.4 (agreed 2026-12-31, not built; the architect is planning the data change):** today one `ProfitSharePublication`
  row holds `poolAmount`, `annualBonusAmount`, `hit` and the suggestion for both, written by `PublishMonthDialog.tsx`
  ("Publish ⟨Month⟩ ⟨Year⟩"; fields Target, Team pool, Annual-bonus contribution) from `PublishMonthsPanel.tsx`
  ("Published to staff · ⟨year⟩"), shown on `ProfitSharingPage.tsx` only; `AnnualBonusPage.tsx` has no publish list. The
  take-back message is "Staff stop seeing this month’s team pool and annual bonus until it’s published again.". The bell is
  `profitSharePublishedMessage` (body "See the team pool and annual bonus on Pay."). The access function is
  `ANALYSIS_PROFIT_PUBLISH` ("Publish profit sharing", `constants/accessRoles.ts`). Overrides are checked in
  `profitSharePublish.logic.ts` (`publishOverrideProblem`, `MAX_PUBLISH_AMOUNT` = RM 1,000,000). On dev, 2026-12-31, the
  table has one row: May 2026, PUBLISHED, hit, no suggestion kept (BR-POOL-51).
- Existing tests: `finance.profitSharePublish.test.ts`, `payPools.test.ts`, `profitSharePublish.test.ts`,
  `security.httpMatrix` ("One person's pay pools"), `security.teamAccess`, `profitSharePublishState.test.ts`. The
  `staffHomeHeadings.test.tsx` mock of the flag changes with the split.

## Change log
| Date | Change |
|---|---|
| 2026-12-23 | Written from the code as built, and agreed with the user: the cards on Pay only (FB-101, Home and Benefits split off as FB-133); team pool only, no personal share; weight only; defaults D1, D2, D4. |
| 2026-12-23 | As built (v1.266.1, the designer's spec), from the code review. The eligibility line is on the two pool pages only, not on the cards (UC-POOL-1, BR-POOL-9, AC-POOL-5, 6). Excluded people see "Not part of the annual bonus" on the Annual Bonus page, and eligible people "You're eligible this quarter / year". A failed load on Pay Breakdown is one card in place of both (BR-POOL-12, AC-POOL-8). The info sheet has only the three lines, with no lever chips (BR-POOL-13, AC-POOL-9). Added BR-POOL-18 and AC-POOL-12: the Pay hub tile ends "· team pools". The notification body is as built. Status: Built on dev. |
| 2026-12-24 | **Release status:** built, on the test site since 2026-12-23 (v1.266.1), not in production (checked against the test and production branches). No rule changed. |
| 2026-12-24 | **Switching quarter, agreed (FB-144).** User: "should allow user to switch between pool", "quarter i mean"; asked which quarters, "last 4 quarter (meaning total will show 4 q)". New §6.1, BR-POOL-19 to 26, UC-POOL-3, AC-POOL-13 to 19, Q1 (working answer (a)). BA defaults: opens on this quarter (the notification on its month's quarter); eligibility by the split's weight test, named by quarter; before joining, "Not eligible in ⟨quarter⟩"; the server refuses other quarters; no 4-quarter total; the Annual Bonus page and the Pay Breakdown card unchanged. Scope and user stories updated. |
| 2026-12-24 | **Minimum average appraisal on the pool pages, display only (FB-145; ADR 0066).** The user's answers recorded in §6.2: BR-POOL-27 to 33, AC-POOL-20 to 25. The Non-negotiables, BR-POOL-8, 9, 22 and AC-POOL-5, 6, 9, 15 marked as changed; the split stays weight only. |
| 2026-12-29 | **§6.3 agreed, not built:** publishing shows the suggested target result and amounts; Finance picks hit or missed and may change the pool and bonus (missed = RM 0, locked); a reason is required when anything differs, kept in the history with the suggestion, who and when; staff see only what was published. BR-POOL-34 to 41, AC-POOL-26 to 31; UC-POOL-2 and §8 updated. Open: Q2 (a hit against the expense target), Q3 (a ceiling), Q4 (bonus on a missed month), Q5 (EPF / PCB / Employment Act, to confirm). |
| 2026-12-30 | **My Pay shows the breakdown directly (the user: "in my pay then no need show this, directly show the breakdown"; built on dev, not committed).** BR-POOL-1: the pool cards are at the foot of My Pay under "Team incentive pools", with "Amounts shown are team totals.". BR-POOL-18 (the tile summary "· team pools") is gone with the tile. |
| 2026-12-31 | **§6.3 status corrected from git:** built in 1.268.8 (commit "Publish a profit-sharing month with a chosen target and amounts"), on the production branch; as built, an amount is at most RM 1,000,000.00. |
| 2026-12-31 | **§6.4 agreed, not built: the annual bonus published on its own, by month** (the user: "there is no way to publish annual bonus?", "the annual bonus should be published like profit sharing, by monthly", "this should be seperated, publishing profit sharing and publishing annual bonus"; chose the Annual Bonus page, its own target, its own notice). BR-POOL-42 to 52, UC-POOL-4, AC-POOL-32 to 40. Changed: BR-POOL-3, 4, 17, the §6.3 lead, UC-POOL-2, Actors, AC-POOL-11 and the note on AC-POOL-26 to 29, §8, §9, §11. Q4 answered by BR-POOL-46. New Q6 (December's bonus never shows on staff screens; working answer: as built). Main session's defaults for the user to confirm: BR-POOL-44 (a separate "Publish the annual bonus", given at release to every role with "Publish profit sharing"), 51 (months already published count as bonus-published, carried over, no bell), 52 ("Publish team pool for ⟨Month⟩ ⟨Year⟩"; take-back words without "and annual bonus"). Notice board: `staff-noticeboard.md` §21.1. |
| 2026-12-31 | **§6.4 as built (built on dev, 1.270.2 working copy, not committed; ADR 0090), checked against the code:** an as-built table under §6.4 (the bell's kind, "About you", can be muted; the access function and built-in roles; the carry-over of every joint row; old Profit Sharing history rows keep their bonus figure; the board row; the current month publishable, as Profit Sharing). BR-POOL-45 and AC-POOL-33: the amount's label is "Annual bonus". BR-POOL-17: the profit-sharing switch's wording. Status, UC-POOL-4 and §6.4 headings updated. **Conflict reported, not changed:** the code lets the current month be published before it ends (BR-POOL-4, §11). |
| 2026-12-31 | **The current month can be published (the user: "for current month can publish.").** BR-POOL-4: any month up to the current one, the current one at any time during it, for both pools; the server refuses a later month. Also BR-POOL-11 (a published current month counts), 34, 45, UC-POOL-2, UC-POOL-4, Actors, §11 and AC-POOL-33. The as-built conflict in §6.4 is resolved; no code change. **Q6 narrowed:** only a last-year month published from 1 January; the board part answered ("Past notices, any year", `staff-noticeboard.md` BR-NB-156); the staff page part stays open. |
| 2026-12-31 | **Q6 answered (the user: "That month's year").** New BR-POOL-53: a bell or board line opens the Annual Bonus page on that month's year and the Profit Sharing Pool page on that month's quarter, also outside the usual window; opened from My Pay, the pages are as before. BR-POOL-14, 19, 21, 25, 48 and AC-POOL-17 note it; AC-POOL-41, 42 added. Title format kept in full ("December 2026's annual bonus is published"; the house rule on month names). |
| 2026-12-31 | BR-POOL-53: the refusal for a period out of range reads "Nothing is published for that period. Pick another one." (was "Pick one of the last four quarters."); unreadable input keeps "Pick a valid year and quarter.". |
