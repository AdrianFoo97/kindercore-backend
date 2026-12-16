# Points, rewards and the Leaderboard — Requirements

- **Status:** **Agreed (2026-12-16), not built.** The feature was built in v1.158.0 (October 2026) and held back from the
  staff app since (FB-102). The user answered the open questions on 2026-12-16 (§12.1); the rest are BA defaults the user
  hasn't been asked about, marked **"default, not asked"** so they can be overturned. Still open (§12): Q6 needs the school's
  accountant **before production**; Q11 doesn't block the build.
- **Owner (business):** the school's owner, with whole-school HR
- **Last updated:** 2026-12-16

> **Non-negotiables**
> - **Points are recognition, not pay.** They're never added into a pay total, never shown on My pay, never paid out in
>   cash, and never feed the appraisal, the pay tier or profit sharing (ADR 0006, 0007; the user's "honest money" rule).
> - **Points only come from a grant someone makes by hand.** Nothing earns points automatically (ADR 0006).
> - **Nobody grants points to themselves — admins included.**
> - **Only the staff member spends their own points.** Nobody redeems, sets a goal or marks points seen for someone else.
> - **A balance never goes below zero.**
> - **A reward someone has redeemed is never quietly lost.** It stays on HR's list until it's delivered or cancelled with a
>   reason (BR-PTS-24, 25).
> - **The Leaderboard never shames.** Only the top 5 and your own place; nobody else's 0 points or drop is shown (BR-PTS-42 to 45).

## 1. Business context and goal
User, 2026-12-16: "now i want the points, chartboard feature available, make it available and check is there any problems".
"Chartboard" means the Leaderboard.

**How it works.** Someone with the "Grant points" function grants points to a staff member in their team for something worth
recognising, picking from a list of earning rules (e.g. "Perfect monthly attendance, 30 pts") or typing a reason. Staff
collect points, see them on the Rewards page, and redeem them for rewards from the school's catalogue (vouchers, a health
screening, an extra leave day). Whole-school HR is told of each redemption and delivers it. A monthly **Leaderboard** shows
the top 5 for the month and the viewer's own place.

**Why.** Keeping staff is a real problem in ECE, where pay is low and burnout is high (`DOMAIN.md` §4). Small, frequent
recognition costs little and tells staff the school notices good work. **Goal:** staff are recognised every month. Measures:
- the share of staff granted points at least once in a month;
- how many days a redeemed reward takes to be delivered;
- staff turnover, compared with the year before.

## 2. Actors
| Actor | What they do here |
|---|---|
| **Staff member** (any signed-in staff with a staff record) | Sees their balance, history, the earning rules and the catalogue; redeems rewards; pins one reward as a goal; views the Leaderboard. The only one who spends their points |
| **Grant points** (access function, scope: the people below them in the reporting line) | Grants and deducts points for someone in their team; views their team's points (read-only) |
| **Whole-school HR** (HR module + "Whole-school HR") | Views everyone's points; is told of each redemption; moves redemptions to Pending and Delivered, or cancels them; keeps the earning rules and the catalogue (Settings → Points & rewards). With "Grant points" too: grants for everyone, corrects or removes grants |
| **Admin** | Everything above, for everyone, except anything on their own balance or redemptions |

Who may do what is set by access roles in Settings, never by job title (ADR 0002).

## 3. Scope
**In:** earning rules; reward catalogue with an RM value per reward; the "Grant points" function; grants, deductions,
corrections and removals (logged); balance and history; redeeming (owner only); a goal; redemption states, cancelling;
HR's redemptions list and its notification; points lapsing on the Last Working Day; the Leaderboard (top 5 + own place);
two Home tiles (§15); notifications to staff on a grant, deduction, correction, delivery and cancellation.

**Released together (BR-PTS-38):** the staff pages, the screen to grant points and HR's redemptions list.

**Out / later:** staff "apply to use" a reward (FB-3); the redemption-tracking figure in Settings (FB-103); the "new points"
banner on Rewards (the server records when staff last looked; no screen uses it); stock counts; a monthly points budget per
manager (Q5 option c, only if grants run away); a per-branch board (revisit when a second branch has its own manager, Q4);
a yearly per-person RM report for the EA form (depends on the accountant, Q6); recording a reward leave day in leave
records (no leave module).

## 4. User stories
- As a staff member, I want to see the points I've been given and why, so I know what the school values.
- As a staff member, I want to swap points for a reward and know when I'll get it.
- As a manager, I want to recognise good work in my team on the spot, so it counts while it's fresh.
- As whole-school HR, I want to be told when someone redeems and have one list of rewards waiting to be delivered, so
  nobody's reward is forgotten.
- As the owner, I want the catalogue's cost under control and the tax side right.
- As a staff member low on the board this month, I don't want my colleagues to see it.

## 5. Use cases
### UC-PTS-1 Grant points
Actor: a staff member holding "Grant points". Precondition: the person is in their team (or, with whole-school HR, anyone)
and isn't themselves. Main flow: open the person → Points → pick an earning rule or type a reason → amount → optional note
→ Grant. The balance goes up; the person is notified. Alternatives: **Deduct** (its own action, reason required): the balance
goes down, the person is told why; refused if the balance would go below zero. A grant made by mistake is **corrected or
removed** (UC-PTS-5), not deducted, so the Leaderboard is right. Errors: refused for yourself; refused outside your scope;
refused once the person's Last Working Day has passed.

### UC-PTS-2 Redeem a reward
Actor: the staff member, for themselves only. Main flow: Rewards → Redeem rewards → a reward → Redeem → confirm. The cost
comes off at once; the reward shows "In wallet" with a redemption code; whole-school HR is notified. Errors: not enough
points; out of stock or no longer offered; someone other than the owner (a manager, HR, an admin, the Settings preview).

### UC-PTS-3 Deliver a reward
Actor: whole-school HR (not for their own redemption). Main flow: the redemptions list (everything not yet delivered first)
→ one → Pending (being arranged) → Delivered, typing the voucher code or instructions if there are any. The staff member is
notified on Delivered. Alternative: **Cancel** (UC-PTS-4).

### UC-PTS-4 Cancel a redemption
Actor: whole-school HR (not for their own). Precondition: the redemption is In wallet or Pending. Main flow: Cancel → reason
→ confirm. The redemption is Cancelled (final); its cost goes back to the balance; the staff member is told, with the reason.
Errors: already delivered or cancelled; no reason.

### UC-PTS-5 Correct or remove a grant
Actor: whole-school HR holding "Grant points", or an admin; never on their own balance. Main flow: the person's history → a
grant → change the amount or remove it → reason → save. The change is logged (who, when, before, after, reason); running
balances are worked out again; the person is told. Errors: the balance would go below zero; the row is a redemption.

### UC-PTS-6 View the Leaderboard
Actor: any staff member. Main flow: Home → Leaderboard → This month (default) or Last month → the top 5, the biggest
climbers, the team total and their own place. The page says who is included.

### UC-PTS-7 Someone leaves
Actor: whole-school HR. Precondition: the person has a Last Working Day. Main flow: HR's redemptions list flags the person's
undelivered rewards as "Leaving on ⟨date⟩"; HR delivers them before then. At the end of the Last Working Day the remaining
balance lapses. A reward still undelivered stays on the list until delivered or cancelled.

## 6. Business rules
Changed rules keep their number; a replaced rule is struck through (README conventions).

### 6.1 Points
| ID | Rule | Source |
|---|---|---|
| BR-PTS-1 | Points go into a balance only when someone grants them by hand. No mission, appraisal, attendance or other record grants points. | ADR 0006; user (2026-05) |
| BR-PTS-2 | A grant is a whole number of points, more than zero, with a reason (required) and an optional note. *Changed 2026-12-16: a deduction is its own action (BR-PTS-35), not a negative grant.* | As built; changed by default, not asked (2026-12-16) |
| BR-PTS-3 | A balance never goes below zero: a deduction, a corrected grant or a removed grant that would take it below zero is refused. | As built |
| BR-PTS-4 | *Changed 2026-12-16.* May grant or deduct: a holder of "Grant points" for the people below them in the reporting line; a holder of "Grant points" who also has whole-school HR, for everyone; an admin, for everyone. Holding the HR module alone no longer allows it. | User (2026-12-16, Q5); whole-school and admin scope: default, not asked |
| BR-PTS-5 | *Changed 2026-12-16.* Nobody may grant or deduct points on their own balance, **admins included**. | User (2026-12-16, Q5) |
| BR-PTS-6 | Each grant records who made it and its Malaysian date. A grant at 7 am on the 1st counts in the new month. | As built |
| BR-PTS-7 | The staff member gets a notification for each grant ("You received 30 points" + the reason). | As built |
| BR-PTS-8 | *Changed 2026-12-16.* Only whole-school HR holding "Grant points", and admins, may correct or remove a grant, and never one on their own balance. A reason is required. The points spent on a redemption, and the rows for a cancellation or a lapse, can't be corrected or removed. After a change, every row's running balance is worked out again. | As built; "Grant points" and own-balance parts: default, not asked |
| BR-PTS-9 | The balance shows: current points, points earned this month (Malaysia time) and points earned in total. *Clarified 2026-12-16:* "earned" counts grants only (as corrected). Deductions, redemptions, cancellations and lapses change only the current balance. | As built; clarified by default, not asked |
| BR-PTS-31 | "Grant points" is an access function in the HR module, given to people through access roles in Settings → Access roles. | User (2026-12-16, Q5) |
| BR-PTS-32 | At release, the built-in Team Lead, HR Manager, HR Director and Principal roles hold "Grant points", and every school-built role holding the HR module is given it once, so nobody who can grant today loses it. Admins always may. The school may then give it to, or take it from, any role. | Default, not asked (same approach as ADR 0034) |
| BR-PTS-33 | Only the staff member themselves may redeem, set or clear their goal, or mark their points seen. Managers in their reporting line, whole-school HR and admins may view their balance, history, goal and redemptions, read-only. | User (2026-12-16) |
| BR-PTS-34 | Settings → Points & rewards "Preview teacher view" is view-only: Redeem and the goal controls are shown but can't be used, with the reason ("Only the staff member can redeem"). | User (2026-12-16) |
| BR-PTS-35 | A **deduction** is its own kind of history row ("Deduction"), with a reason (required). It lowers the current balance only: it never changes the Leaderboard or the "earned" figures. The staff member is notified, with the reason. Same people as for a grant (BR-PTS-4, 5). | Default, not asked (2026-12-16) |
| BR-PTS-36 | Every correction or removal of a grant is logged: who, when, the amount before and after (or "removed"), and the reason. The log can't be changed. Whole-school HR and admins may read it. The staff member is notified of the change, with the reason. | Default, not asked (2026-12-16) |

### 6.2 Earning rules and catalogue
| ID | Rule | Source |
|---|---|---|
| BR-PTS-10 | An earning rule (name, icon, points, category, description, active) is a template for a grant. It never grants anything itself. Staff see the active ones on "How to earn points". | ADR 0006; as built |
| BR-PTS-11 | A reward has a name, icon, a detail line, a cost in points (0 or more), stock (In stock, Limited, Out of stock), a category, active / inactive and, from 2026-12-16, an **RM value** (BR-PTS-26). Only active rewards show to staff. "Limited" is a label only; nothing is counted. | As built; RM value: default, not asked |
| BR-PTS-12 | Only whole-school HR and admins keep the earning rules and the catalogue (Settings → Points & rewards). | As built |
| BR-PTS-26 | Rewards are given **in kind** (a voucher, an item, a service, a day off), **never as cash**. Each reward records its RM value (RM 0.00 or more, two decimals; required). The RM value is seen only in Settings by those who keep the catalogue, and is copied onto each redemption so the value at the time is kept. **Before production, the school's accountant confirms the tax treatment (§12, Q6).** | Default, not asked (2026-12-16, Q6); tax treatment ⚠ to confirm (LHDN) |
| BR-PTS-27 | An earning rule never rewards the **absence** of incident reports, complaints or sick days. Reward reporting, training and attendance instead. | Default, not asked (2026-12-16, Q10); child safety first |
| BR-PTS-41 | The earning-rule form (add and edit) shows the child-safety hint: "Don't reward having no incidents, complaints or sick days. It stops people reporting. Reward reporting, training and attendance instead." | Default, not asked (2026-12-16, Q10) |

### 6.3 Redemptions
| ID | Rule | Source |
|---|---|---|
| BR-PTS-13 | A staff member may redeem, for themselves only (BR-PTS-33), an active reward that isn't out of stock and that they can afford. The cost comes off at once. Tapping Redeem twice charges once. | As built; owner only: user (2026-12-16) |
| BR-PTS-14 | *Changed 2026-12-16.* A redemption moves Redeemed ("In wallet") → Pending → Delivered, forward only, or to **Cancelled** from In wallet or Pending (BR-PTS-25). Delivered and Cancelled are final. Only whole-school HR and admins move it. The staff member is notified when it's Delivered. | ADR 0006; as built; Cancelled: user (2026-12-16, Q8) |
| BR-PTS-15 | Each redemption gets a redemption code (e.g. RDM-261216-A1B2). The name, icon, cost and RM value are copied onto it, so changing or deleting the reward later doesn't change it. | As built; RM value: default, not asked |
| BR-PTS-16 | ~~When a reward's name contains "voucher" or "merch", the app makes up a "voucher code".~~ **Removed 2026-12-16**, replaced by BR-PTS-40. | — |
| BR-PTS-17 | *Changed 2026-12-16.* A staff member may pin one active reward as their goal; Rewards shows their progress towards it. Only they may change or clear it (BR-PTS-33). | As built; owner only: user (2026-12-16) |
| BR-PTS-24 | Every whole-school HR staff member (except the one who redeemed) is notified of each new redemption. Whole-school HR has one list of redemptions, with everything not yet delivered first, oldest first. | Default, not asked (2026-12-16, Q1) |
| BR-PTS-25 | Whole-school HR may **cancel** a redemption that is In wallet or Pending, with a reason (required). Its cost goes back to the balance as a "Redemption cancelled" row; that row isn't a grant (no Leaderboard, no "earned"). The staff member is notified, with the reason. | User (2026-12-16, Q8) |
| BR-PTS-39 | Nobody moves or cancels their own redemption, admins included. | Default, not asked (2026-12-16; as for grants, BR-PTS-5) |
| BR-PTS-40 | The app never makes up a voucher code. When moving a redemption to Delivered, HR may type the real voucher code and instructions; both are optional. Made-up codes already on redemptions not yet delivered are removed at release; delivered ones are left as they are. | Default, not asked (2026-12-16, Q9) |

### 6.4 Leaving
| ID | Rule | Source |
|---|---|---|
| BR-PTS-23 | Points have no cash value and aren't part of wages. A leaver's unspent points **lapse at the end of their Last Working Day** (Malaysia time), as a "Points lapsed" row taking the balance to zero; nothing is paid. The history is kept. A lapse isn't a deduction: it changes no Leaderboard or "earned" figure. | Default, not asked (2026-12-16, Q7) |
| BR-PTS-37 | Rewards not yet delivered are delivered before the Last Working Day: once a Last Working Day is saved, HR's redemptions list marks that person's undelivered rewards "Leaving on ⟨date⟩". A reward still undelivered after that day stays on the list until it's delivered or cancelled (never quietly lost). | Default, not asked (2026-12-16, Q7) |
| BR-PTS-50 | Nobody may grant points to someone whose Last Working Day has passed. | Default, not asked (2026-12-16) |

### 6.5 Leaderboard
| ID | Rule | Source |
|---|---|---|
| BR-PTS-18 | *Changed 2026-12-16.* The Leaderboard ranks staff by the points **granted** to them in one calendar month (as corrected). Deductions, cancellations and lapses don't count. It shows This month or Last month. | As built; deductions: default, not asked |
| BR-PTS-19 | *Changed 2026-12-16.* On it: staff whose position is one of the first three steps of their department's career path, **never a position in a Management department**. Not on it: staff in positions outside a career path, staff with no position, and Management. Someone who leaves stays on the months they worked, then drops off. | As built; Management: default, not asked (2026-12-16, Q3) |
| BR-PTS-20 | ~~Every staff member sees each listed colleague's name, points, rank and movement, down to 0 points.~~ **Replaced 2026-12-16** by BR-PTS-42 to 47. | — |
| BR-PTS-21 | The Leaderboard shows no money and changes nothing else: no pay, appraisal, tier, bonus or profit-sharing effect. | As built; user's honest-money rule |
| BR-PTS-22 | *Agreed 2026-12-16.* Months are Malaysian calendar months, for the Leaderboard as for grants and the balance. (Fixes the build, which uses the server's UTC clock: §14 item 4.) | Default, not asked (2026-12-16); DOMAIN: Malaysia time |
| BR-PTS-42 | The list shows the **top 5**: staff on the board with more than 0 points that month whose rank is 5 or better. When people tie at 5th, all of them are listed. Staff with 0 points are never listed. | User (2026-12-16, Q2); ties at 5th: default, not asked |
| BR-PTS-43 | **Equal points share a rank**, and the next rank skips (50, 40, 40, 30 → 1st, 2nd, 2nd, 4th). People sharing a rank are listed in name order. | User (2026-12-16, Q2); skipping: default, not asked |
| BR-PTS-44 | **Your own place** shows under the list when you're not in the top 5: your rank and points. With 0 points it reads "No points yet this month" (no rank). If you aren't on the board at all, it says so instead (BR-PTS-47). | User (2026-12-16, Q2); 0-point wording: default, not asked |
| BR-PTS-45 | **No medals or movement at 0.** Medals mark ranks 1 to 3. Movement compares with the month before; for anyone listed other than you, only a rise or "New" (joined that month) is shown, never a drop. Your own row shows your own movement, up or down, when you have more than 0 points. | User (2026-12-16, Q2) |
| BR-PTS-46 | The page also shows up to three biggest climbers (a higher rank than the month before and more than 0 points this month) and the **team total**: the points granted that month to the people on the board, against the month before. | As built; team total on the board's people only: default, not asked |
| BR-PTS-47 | The page says who is included ("Staff in the first three steps of each career path. Management isn't included."). The tile and the page are open to every staff member, including those not on the board. | Default, not asked (2026-12-16, Q3) |
| BR-PTS-48 | There is **one school-wide board**. Revisit when a second branch has its own manager granting points. | Default, not asked (2026-12-16, Q4) |
| BR-PTS-49 | The Leaderboard names staff by their display name, as the rest of the staff app does. | Default, not asked (2026-12-16) |

### 6.6 Release
| ID | Rule | Source |
|---|---|---|
| BR-PTS-38 | Rewards and the Leaderboard reach staff only together with the screen to grant (and deduct, correct, remove) points and whole-school HR's redemptions list, with its notification (BR-PTS-24). | Default, not asked (2026-12-16, Q1) |

## 7. Acceptance criteria
| ID | Given / When / Then | Rules | Tested? |
|---|---|---|---|
| AC-PTS-1 | Given a staff member with 0 points, when someone in their reporting line holding "Grant points" grants 30, then their balance, this month's total and lifetime total are each 30 and they get a notification. | 2, 4, 7, 9 | Yes (`hr.points.test.ts`), notification not checked; to re-check with "Grant points" |
| AC-PTS-2 | Given a balance of 20, when a deduction of 30 is made, then it's refused and the balance stays 20. | 3, 35 | Yes, as a negative grant; to re-check as a deduction |
| AC-PTS-3 | Given a grant made at 7 am Malaysia time on 1 January, then it counts in January. | 6 | Yes |
| AC-PTS-4 | Given a staff member holding "Grant points" without whole-school HR, when they grant points to someone outside their team, then it's refused. | 4 | Not found |
| AC-PTS-5 | Given a staff member holding "Grant points" who is also on the staff list, when they grant or deduct points on their own balance, then it's refused. | 5 | Yes (grant) |
| AC-PTS-6 | Given an earlier grant is corrected or removed, then every later row's running balance is right; if the balance would go below zero, it's refused. | 3, 8 | Yes |
| AC-PTS-7 | Given points spent on a redemption, or a "Redemption cancelled" or "Points lapsed" row, when HR tries to correct or remove that row, then it's refused. | 8 | Yes (redemption only) |
| AC-PTS-8 | Given 500 points and a 350-point active reward in stock, when the staff member redeems, then the balance is 150 and the redemption is "In wallet". | 13 | Yes |
| AC-PTS-9 | Given too few points, or a reward that's out of stock or inactive, when they redeem, then it's refused and nothing comes off. | 13 | Yes |
| AC-PTS-10 | Given Redeem is tapped twice at the same moment, then the cost comes off once. | 13 | Yes |
| AC-PTS-11 | Given a redemption, HR moves it to Pending then Delivered; moving back is refused; on Delivered the staff member is notified. | 14 | Yes, notification not checked |
| AC-PTS-12 | *Changed 2026-12-16.* Given grants in this month and last, when a staff member opens the Leaderboard, then staff are ranked by this month's granted points. | 18 | **No** |
| AC-PTS-13 | Given staff in positions beyond the first three career steps, outside a career path, with no position, or in a Management department, then they aren't on the Leaderboard. | 19 | Partly (`orgStructure.logic.test.ts` covers the steps) |
| AC-PTS-14 | Given it's 7 am Malaysia time on 1 January, when a staff member opens the Leaderboard, then "This month" is January. | 22 | **No; fails today** |
| AC-PTS-17 | Given a staff member with the HR module but not "Grant points", when they try to grant points to someone in their team, then it's refused (and no grant control is offered). | 4, 31 | No (new) |
| AC-PTS-18 | Given an admin who also has a staff record, when they grant points to themselves, then it's refused. | 5 | No (new; fails today) |
| AC-PTS-19 | Given a staff member holding "Grant points" and whole-school HR, when they grant to someone outside their reporting line, then it's accepted. | 4 | No (new) |
| AC-PTS-20 | Given the release, then the built-in Team Lead, HR Manager, HR Director and Principal roles hold "Grant points", and a school-built role that held the HR module before release holds it once; a role made after release doesn't get it by itself. | 32 | No (new) |
| AC-PTS-21 | Given a manager in the staff member's reporting line, whole-school HR or an admin, when they try to redeem, set or clear a goal, or mark points seen for that staff member, then it's refused; they can still view the balance, history, goal and redemptions. | 33 | No (new; fails today) |
| AC-PTS-22 | Given Settings → Points & rewards → Preview teacher view, then Redeem and the goal controls can't be used and the reason shows. | 34 | No (new) |
| AC-PTS-23 | Given 100 points, 40 of them granted this month, when a deduction of 10 is made with a reason, then the balance is 90, the history shows "Deduction" with the reason, this month's earned figure and Leaderboard points stay 40, and the staff member is notified with the reason. | 9, 18, 35 | No (new) |
| AC-PTS-24 | Given a deduction or a correction or removal without a reason, then it's refused. | 8, 35 | No (new) |
| AC-PTS-25 | Given a grant of 30, when whole-school HR corrects it to 20 with a reason, then the log records who, when, 30, 20 and the reason; the staff member is notified; the Leaderboard counts 20. | 8, 18, 36 | No (new) |
| AC-PTS-26 | Given whole-school HR with "Grant points" who is on the staff list, when they correct or remove a grant on their own balance, then it's refused. | 8 | No (new) |
| AC-PTS-27 | Given two whole-school HR staff members, when one of them redeems a reward, then the other is notified and the redemption heads HR's list as not delivered; the one who redeemed isn't notified. | 24 | No (new) |
| AC-PTS-28 | Given a 350-point redemption that is Pending, when whole-school HR cancels it with a reason, then it's Cancelled, a "Redemption cancelled" row puts 350 back on the balance, the earned figures and the Leaderboard don't change, and the staff member is notified with the reason. | 14, 25 | No (new) |
| AC-PTS-29 | Given a Delivered or Cancelled redemption, when HR tries to cancel or move it, then it's refused; given no reason, a cancel is refused. | 14, 25 | No (new) |
| AC-PTS-30 | Given whole-school HR who redeemed a reward themselves, when they try to move it or cancel it, then it's refused. | 39 | No (new) |
| AC-PTS-31 | Given the reward form, then it can't be saved without an RM value (RM 0.00 or more); the RM value never appears on any staff page or in what the server sends staff; a redemption keeps the RM value from the day it was redeemed. | 11, 15, 26 | No (new) |
| AC-PTS-32 | Given a reward named "Coffee voucher", when it's redeemed, then no voucher code is made up; when HR moves it to Delivered with a code they type, then the staff member sees that code. | 40 | No (new; fails today) |
| AC-PTS-33 | Given a staff member with Last Working Day 31 March, 120 points and one reward In wallet, then from the day the date is saved HR's list marks the reward "Leaving on 31 March"; on 1 April (Malaysia time) a "Points lapsed" row takes the balance to 0 and nothing is paid; the reward stays on the list until delivered or cancelled. | 23, 37 | No (new) |
| AC-PTS-34 | Given someone whose Last Working Day has passed, when anyone grants them points, then it's refused. | 50 | No (new) |
| AC-PTS-35 | Given the earning-rule form (add or edit), then the child-safety hint shows. | 27, 41 | No (new) |
| AC-PTS-36 | Given nine staff on the board with 50, 40, 40, 30, 20, 20, 10, 0 and 0 points this month, when anyone opens the Leaderboard, then the list shows six rows ranked 1st, 2nd, 2nd, 4th, 5th, 5th; the 10-point and 0-point staff aren't listed. | 42, 43 | No (new) |
| AC-PTS-37 | Given the same month, when the 10-point staff member opens it, then their own place shows under the list as 7th with 10 points; when a 0-point staff member opens it, their place reads "No points yet this month", with no rank, medal or movement. | 44, 45 | No (new) |
| AC-PTS-38 | Given a listed colleague who was 1st last month and is 3rd this month, then no drop shows on their row for others; when that colleague opens the Leaderboard, they see their own drop. | 45 | No (new) |
| AC-PTS-39 | Given a staff member not on the board (outside a career path or in Management), when they open the Leaderboard from Home, then it opens, says who is included and that they aren't. | 44, 47 | No (new) |
| AC-PTS-40 | Given points granted this month to staff on the board and to staff not on it, then the team total counts only those on the board. | 46 | No (new) |
| AC-PTS-41 | Given a staff member with a display name, then the Leaderboard shows the display name. | 49 | No (new) |
| AC-PTS-42 | Given the release on the test site, then whole-school HR can grant, deduct, correct and remove points and see, deliver and cancel redemptions from screens, before staff can reach Rewards or the Leaderboard. | 38 | No (release check) |

AC-PTS-15 and 16 are in §15. The tester adds every criterion marked "No" before release; AC-PTS-14, 18, 21 and 32 fail
on the build as it is today.

## 8. Data, privacy and audit
- **Recorded:** each history row (grant, deduction, redemption, redemption cancelled, points lapsed) with who it's for,
  points, reason, note, who made it and its date; the correction log (BR-PTS-36); each redemption (reward copy with RM value,
  cost, code, state, voucher code, instructions, cancel reason and who cancelled); each reward's RM value; each person's goal;
  when they last looked at their points.
- **Who sees it:** a staff member sees their own; a manager with "Grant points" or the HR module sees their team's,
  read-only; whole-school HR and admins see everyone's. The RM values and the correction log: whole-school HR and admins only.
- **The Leaderboard** shows the names and monthly points of the top 5 (and each viewer their own place) to all staff. That is
  recognition data about named people shared with colleagues. Staff should be told about it in the staff privacy notice
  (PDPA 2010, notice and choice ⚠, to confirm with JPDP guidance). Showing only the top 5 keeps it small.
- **Audit:** who granted, deducted, cancelled and corrected is recorded; corrections keep the before and after.
- **Keep for:** if rewards are a taxable benefit (Q6), the grant and redemption records with their RM values back the year's
  EA form, and tax records are commonly kept 7 years ⚠ (LHDN, to confirm with the accountant).

## 9. Notifications and reports
| When | Who is told | Built? |
|---|---|---|
| Points granted | The staff member | Yes |
| Points deducted | The staff member, with the reason (BR-PTS-35) | No |
| A grant corrected or removed | The staff member, with the reason (BR-PTS-36) | No |
| A reward redeemed | Every whole-school HR staff member except the one who redeemed (BR-PTS-24) | No |
| A reward delivered | The staff member | Yes |
| A redemption cancelled | The staff member, with the reason (BR-PTS-25) | No |
| Points lapse | Nobody (they've left) | — |

Reports: HR's redemptions list (BR-PTS-24, 37). Settings → Points & rewards shows counts of rules and rewards and the most
expensive reward; "Redemption tracking" is "Coming soon" (FB-103).

## 10. Non-functional needs
- A school has tens of staff and a few hundred grants a year, so volume is small.
- The staff pages work at phone width; the Leaderboard and Rewards hub are phone-first.
- Staff screens show points only, never a computed RM figure or a points-to-RM rate (BR-PTS-30). Whether a reward's own
  description may name its face value is Q11.
- Every refusal (self-grant, outside scope, owner only, below zero) is also checked on the server, not only hidden on screen.

## 11. Edge cases
| Case | Decided |
|---|---|
| Staff member leaves with unspent points | Lapse at the end of the Last Working Day (BR-PTS-23) |
| Leaves with a reward In wallet or Pending | Flagged on HR's list from the day the date is saved; stays until delivered or cancelled (BR-PTS-37) |
| HR moves the Last Working Day later, or clears it, before it's reached | Nothing has lapsed; the flag follows the new date (or goes) |
| HR clears or moves a Last Working Day after the points lapsed | The "Points lapsed" row is removed and the balance comes back. *Default, not asked* |
| Redeems on their Last Working Day | Allowed; the reward stays on HR's list after they've gone (BR-PTS-37) |
| A reward is deleted after someone pinned it as a goal | The goal points at nothing; the goal card hides itself (as built) |
| A reward is deleted after it was redeemed | The redemption keeps its own copy, RM value included (BR-PTS-15) |
| A reward's RM value changes after it was redeemed | The redemption keeps the old value (BR-PTS-15) |
| Joined mid-month | "New" on the board if listed; no movement (BR-PTS-45) |
| Part-time staff, new joiners | Fewer days to earn in; only the top 5 are seen, so being low isn't shown to others (BR-PTS-42) |
| Fewer than 5 people have points this month | Only those with points are listed; the rest see their own place (BR-PTS-44) |
| Everyone has 0 points | The list is empty with "No points granted yet this month"; each viewer sees "No points yet this month" |
| A grant made by mistake | Corrected or removed (logged), not deducted, so the board is right (UC-PTS-1) |
| Two branches, two managers granting differently | One school-wide board for now (BR-PTS-48) |
| Support staff (positions outside a career path) | Can earn and redeem; not on the board; the page tells them so (BR-PTS-47) |
| A manager with "Grant points", also in a team above them | Can't grant to themselves; can be granted by those above |
| The only whole-school HR person redeems | They can't deliver or cancel their own (BR-PTS-39); an admin does |
| "1 extra leave day" redeemed | HR records the day in the school's leave records outside KinderCore (no leave module) |
| Leaderboard on the 1st before 8 am | Shows the new month (BR-PTS-22; a bug today) |

## 12. Open questions
| # | Question | Options | Recommendation | Answer (date) |
|---|---|---|---|---|
| 6 | **Tax treatment of rewards — for the school's accountant.** The user's direction is set (in kind only, RM value on each reward, BR-PTS-26). Still to confirm: rewards with an RM value are likely a taxable benefit in kind (perquisite) under the Income Tax Act ⚠, with a possible exemption for service-excellence or productivity awards up to RM2,000 a year (LHDN Public Ruling on perquisites ⚠); whether an extra leave day has a value to report; what the accountant needs from KinderCore at year end (e.g. a list of delivered rewards' RM value per person) | The accountant confirms the EA-form treatment and what report they need | Confirm **before production**; record the accountant's answer and the date here. Doesn't block building | Waiting for the accountant |
| 11 | **May staff see a reward's face value in RM?** BR-PTS-30 and §10 say staff screens show no RM figure, but today's catalogue detail lines say "RM 15 value", "RM 500 electronics store". | a) Never: HR rewrites detail lines without RM (the RM value field stays HR-only); b) a reward's own description may name its face value ("RM15 coffee voucher"), since that is what the person gets; no computed RM total or points-to-RM rate anywhere | **b**: it's honest about the reward and isn't pay; staff can work out a rate either way. Doesn't change the build (the RM value field is HR-only either way); until answered, detail lines stay as HR types them | |

### 12.1 Answered (2026-12-16)
| # | Question | Answer | Rules |
|---|---|---|---|
| 1 | Release without the HR screens? | **Default, not asked:** the grant screen and the redemptions list ship with the staff pages; HR is told of each redemption | BR-PTS-24, 38 |
| 2 | How much of the Leaderboard do staff see? | **User:** top 5 + your own place. Nobody else's 0 points or drop shown; equal points share a rank; no medals or movement at 0 | BR-PTS-42 to 45 |
| 3 | Who is on it? | **Default, not asked:** never a Management department; the page says who is included | BR-PTS-19, 47 |
| 4 | One board or per branch? | **Default, not asked:** one school-wide board | BR-PTS-48 |
| 5 | Who may grant? | **User:** a new "Grant points" access function, scoped to the reporting line; nobody grants to themselves, admins included. **User:** only the owner redeems, sets or clears a goal, or marks points seen; managers and HR view; the Settings preview is view-only | BR-PTS-4, 5, 31 to 34 |
| 6 | Tax and HR records | **Default, not asked:** in kind only, never cash, RM value per reward. Accountant still to confirm (§12) | BR-PTS-26 |
| 7 | Points when someone leaves | **Default, not asked:** lapse on the Last Working Day; undelivered rewards delivered first | BR-PTS-23, 37, 50 |
| 8 | Cancel a redemption? | **User:** whole-school HR cancels an undelivered one with a reason; points back; staff told | BR-PTS-14, 25, 39 |
| 9 | Made-up voucher codes | **Default, not asked:** none; HR types the code at delivery | BR-PTS-16 (removed), 40 |
| 10 | Earning rules and child safety | **Default, not asked:** never reward the absence of incidents, complaints or sick days; hint on the form | BR-PTS-27, 41 |
| — | Earlier working defaults | **Default, not asked:** deductions their own kind, off the board, staff told with the reason; corrections logged; display names; Malaysian months | BR-PTS-22, 35, 36, 49 |

## 13. Implementation notes (for developers)
- Server: `kindercore-backend/src/controllers/points.controller.ts`, `routes/points.routes.ts`. Access today:
  `selfOrTeam()` (read, own or team), `teamMember()` (grant), `wholeSchoolHr()` (rules, catalogue, correct or remove grants,
  all redemptions, move a redemption). ADRs: 0002 (access by roles), 0006 (manual grant, three states), 0007 (honest money).
- **What the agreed rules change in the build:**
  - "Grant points": a new entry in `constants/accessRoles.ts` `ACCESS_FUNCTIONS` (HR module) and on the built-in roles
    (BR-PTS-31, 32); the grant route checks it instead of the HR module alone. Self-grant check: `grantPoints` lets admins
    grant to themselves today (`isOwnTeacher && !isAdminRole`) — BR-PTS-5.
  - Owner only (BR-PTS-33): `redeem`, `goal` (PUT, DELETE) and `points/seen` use `selfOrTeam()` today, so managers, HR and
    admins can act for someone. The Settings preview links to the first staff member's live Rewards page
    (`PointsRewardsSettingsPage.tsx`, "Preview teacher view") — BR-PTS-34.
  - Ledger kinds: `PointsTransaction.kind` is `earned | redeemed`; deductions are negative `earned` rows today. New kinds are
    needed for deduction, redemption cancelled and points lapsed (BR-PTS-9, 18, 23, 25, 35). `computeBalance` counts every
    positive row as earned, so a cancellation refund would count as earned unless its kind is excluded.
  - Correction log (BR-PTS-36): nothing records the old amount today.
  - Redemption: `RewardRedemption.status` has no `cancelled`; no cancel reason; no RM value. `PointsRewardItem` has no RM
    value (`sub` is the free-text detail line, Q11). On `dev` some redemptions carry made-up voucher codes
    (`redeemReward`, `/voucher|merch/i`) — BR-PTS-40.
  - Leaderboard (`getStandings`): `new Date()` (server clock) instead of Malaysia time (`todayISO` adds 8 hours itself;
    `KNOWN-DEBT.md`, "Malaysia time is worked out in more than one place"); ranks by position in the sorted list, not shared
    ranks; returns every eligible row down to 0 with movement, so the trimming to top 5 + own place must happen on the
    server, not only on screen (others' drops and 0s must not be sent); names by `teachers.name`, not `displayName`; "team
    total" adds every staff member's points; `entryTiers()` in `services/orgStructure.logic.ts` doesn't skip Management
    departments; `LEADERBOARD_ENTRY_TIERS = 3`.
  - Lapse (BR-PTS-23): needs a daily job or a check when the Last Working Day passes.
  - Notifications: only grant and delivery exist (`notifyOwner`).
- **Not called by any screen on `dev`:** `grantPoints`, `updateTransaction`, `deleteTransaction`, `markPointsSeen`, and the
  server's `GET /api/redemptions`, `PATCH /api/redemptions/:id`. An HR grant wizard (`pages/hr/GrantPointsPage.tsx`,
  `components/settings/PointsGrantPanel.tsx`) and a redemptions page were built on the `teacher-view` branch (commits
  `d3a1cfb`, `803fcfa`, May–June 2026) and never merged. `ARCHITECTURE.md` ("HR Points tab") and ADR 0006 ("HR → the person's
  Points tab") describe a screen `dev` doesn't have. ADR 0006 also says "supervisor" grants; it's now the "Grant points"
  function (architect to update).
- Staff pages: `TeacherRewardsPage`, `TeacherRedeemCatalogPage`, `TeacherRewardDetailsPage`, `TeacherRedeemedRewardPage`,
  `TeacherEarnPointsPage`, `TeacherLeaderboardPage`; routes in `App.tsx` (`/teachers/:id/rewards…`, `/leaderboard`). Settings:
  `pages/settings/PointsRewardsSettingsPage.tsx`, `PointsRewardsAddPage.tsx` (earning-rule form, BR-PTS-41).
- Entry points: no link to Rewards or the Leaderboard on `dev`. `TeacherMobileNav.tsx` `TABS` leaves them out, and stays
  that way (§15). `teacherNavMatch` lights a 'rewards' / 'leaderboard' tab that doesn't exist, and `TeacherTopBar.tsx`
  `MAIN_PAGES` still treats both as tabs, so neither has a back chevron. Both need changing for BR-PTS-29. The tiles go in
  `pages/teacherHome/QuickActions.tsx` (group 'hr', "Pay & growth").
- Tests: `kindercore-backend/src/tests/integration/hr.points.test.ts`; none for the Leaderboard.

## 14. Before release
| # | Item | Kind | Blocks release? |
|---|---|---|---|
| 1 | Screen to grant, deduct, correct and remove points | Missing screen | **Yes** (BR-PTS-38) |
| 2 | Redemptions list for whole-school HR (deliver, cancel, leaving flag) and the redemption notification | Missing screen + notification | **Yes** (BR-PTS-24, 37, 38) |
| 3 | Leaderboard: top 5 + own place, shared ranks, no others' drops or 0s, sent that way by the server | Decided (Q2) | **Yes** |
| 4 | Leaderboard uses the server clock (UTC) | Bug (BR-PTS-22) | Yes, fix with the release |
| 5 | Management departments on the Leaderboard | Decided (Q3) | **Yes** |
| 6 | Correction log | Decided (BR-PTS-36) | Yes |
| 7 | "Grant points" function; admins can't self-grant; owner-only spending; view-only preview | Decided (Q5) | **Yes** |
| 8 | Made-up voucher codes stopped and cleared on undelivered redemptions | Decided (Q9) | Yes |
| 9 | Tax treatment of rewards (Q6) | Regulatory ⚠ | **Before production** |
| 10 | Two Home tiles (§15) | Decided | **Yes** |
| 11 | The catalogue on the test and production databases may be empty, and existing rewards need an RM value; HR sets up rules and rewards first | Set-up | Before staff see it |
| 12 | Scheme terms (no cash value, lapse on leaving) written into the staff handbook or a notice, so staff know in advance; the staff privacy notice mentions the Leaderboard | School's own action, outside the app | Before production (recommended) |

## 15. Where Rewards and the Leaderboard live (decided)
**User, 2026-12-16 (through the main session): Home tiles only.** Rewards and the Leaderboard are **two tiles in Home's
"Pay & growth" group**. The tab bar stays Home, Timetable, Notices and Guides.

| ID | Rule | Source |
|---|---|---|
| BR-PTS-28 | Rewards and the Leaderboard each open from their own tile in Home's "Pay & growth" group. Neither is a tab. Both tiles show for every staff member (BR-PTS-47). | User (2026-12-16) |
| BR-PTS-29 | Both are pages opened from Home. They have a back chevron to where the person came from, and Home stays lit in the tab bar while they're open, as for My pay. | User (2026-12-16); house rule (back goes to where you came from) |
| BR-PTS-30 | Neither tile, nor the pages behind them, shows an RM figure. The Leaderboard isn't reached from My pay. *(Whether a reward's own description may name its face value: Q11.)* | BR-PTS-21; honest-money rule |

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-PTS-15 | Given a signed-in staff member on Home, then "Pay & growth" shows a Rewards tile and a Leaderboard tile, and the tab bar shows only Home, Timetable, Notices and Guides. | 28 |
| AC-PTS-16 | Given they open Rewards or the Leaderboard from Home, then Home stays lit in the tab bar and Back returns to Home. | 29 |

For the designer: "Pay & growth" then has five tiles (My pay, My appraisal, My training, Rewards, Leaderboard). That's one
more than its four per row, so it wraps to a second row on a phone. The layout is the designer's call. The old note "no peer
comparison or leaderboards" was about the Pay pages. It doesn't conflict as long as the Leaderboard never shows money and
isn't reached from Pay (BR-PTS-30).

## Change log
| Date | Change |
|---|---|
| 2026-12-16 | Written from the code (as built, v1.158.0 to v1.237.0) when the user asked to release it. Rules BR-PTS-1 to 22 as built, 23 to 27 proposed; AC-PTS-1 to 14; open questions 1 to 10; release problems §14. Same day: the user chose **Home tiles only** for Rewards and the Leaderboard (§15, BR-PTS-28 to 30, AC-PTS-15, 16). The tab bar doesn't change. |
| 2026-12-16 | **Agreed.** User's answers: Q2 top 5 + own place; Q5 a "Grant points" function, no self-grants for anyone, only the owner spends, view-only preview; Q8 HR cancels undelivered redemptions. The BA's recommendations for Q1, Q3, Q4, Q6, Q7, Q9, Q10 and the working defaults adopted as defaults, not asked. Changed BR-PTS-2, 4, 5, 8, 9, 11, 13 to 15, 17 to 19, 22; removed BR-PTS-16, replaced BR-PTS-20; BR-PTS-23 to 27 agreed; new BR-PTS-31 to 50. AC-PTS-1, 2, 4, 5, 7, 12, 13 changed; new AC-PTS-17 to 42. Open: Q6 (accountant, before production), new Q11 (RM face value on staff screens). |
