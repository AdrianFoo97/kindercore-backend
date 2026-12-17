# Points, rewards and the Leaderboard — Requirements

- **Status:** **Agreed (2026-12-16); being built in pieces, not released.** The feature was built in v1.158.0 (October 2026) and held back from the
  staff app since (FB-102). The user answered the open questions on 2026-12-16 (§12.1); the rest are BA defaults the user
  hasn't been asked about, marked **"default, not asked"** so they can be overturned. Still open (§12): Q6 needs the school's
  accountant **before production**; Q11 doesn't block the build; **Q18 (who reads HR's cancel reason) is new, 2026-12-17**.
  Q17 was answered on 2026-12-16: the goal ("Saving for") is removed (BR-PTS-76).
  **Built so far:** the dummy-points test tool (§6.8, committed); **B7, cancelling a reward (2026-12-17, built and reviewed,
  not yet committed)**: BR-PTS-14, 25, 39 and 83 to 89 on the server and the staff pages; no HR screen yet.
  **B8, who wrote each history row (2026-12-17, built, not yet committed): server built, screen not built** (BR-PTS-73,
  90 to 92); the HR screens that show it come later. **The staff Rewards page layout (2026-12-17, built, not yet
  committed)**: BR-PTS-61 to 71, §14 item 14; tests being written.
- **Owner (business):** the school's owner, with whole-school HR
- **Last updated:** 2026-12-17

> **Non-negotiables**
> - **Points are recognition, not pay.** They're never added into a pay total, never shown on My pay, never paid out in
>   cash, and never feed the appraisal, the pay tier or profit sharing (ADR 0006, 0007; the user's "honest money" rule).
> - **Points only come from a grant someone makes by hand.** Nothing earns points automatically (ADR 0006).
> - **Nobody grants points to themselves — admins included.**
> - **Only the staff member spends their own points.** Nobody redeems or marks points seen for someone else.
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
screening, an extra leave day). Whole-school HR is told of each redemption and delivers it. A **Leaderboard** shows the top
5 and the viewer's own place, for **This month** or **All time** (every point granted since the start).

**Why.** Keeping staff is a real problem in ECE, where pay is low and burnout is high (`DOMAIN.md` §4). Small, frequent
recognition costs little and tells staff the school notices good work. **Goal:** staff are recognised every month. Measures:
- the share of staff granted points at least once in a month;
- how many days a redeemed reward takes to be delivered;
- staff turnover, compared with the year before.

## 2. Actors
| Actor | What they do here |
|---|---|
| **Staff member** (any signed-in staff with a staff record) | Sees their balance, history, the earning rules and the catalogue; redeems rewards; views the Leaderboard. The only one who spends their points |
| **Grant points** (access function, scope: the people below them in the reporting line) | Grants and deducts points for someone in their team; views their team's points (read-only) |
| **Whole-school HR** (HR module + "Whole-school HR") | Views everyone's points; is told of each redemption; moves redemptions to Pending and Delivered, or cancels them; keeps the earning rules and the catalogue (Settings → Points & rewards). With "Grant points" too: grants for everyone, corrects or removes grants |
| **Admin** | Everything above, for everyone, except anything on their own balance or redemptions |

Who may do what is set by access roles in Settings, never by job title (ADR 0002).

## 3. Scope
**In:** earning rules; reward catalogue with an RM value per reward; the "Grant points" function; grants, deductions,
corrections and removals (logged); balance and history; redeeming (owner only); redemption states, cancelling;
HR's redemptions list and its notification; points lapsing on the Last Working Day; the Leaderboard (top 5 + own place,
This month and All time);
the Rewards page's layout: active rewards above the tabs All rewards, Past rewards and Point history (§6.7);
a Rewards tile on Home and a Leaderboard tab in the tab bar (§15); notifications to staff on a grant, deduction, correction, delivery and cancellation.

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
Actor: the staff member, for themselves only. Main flow: Rewards → All rewards (the catalogue, BR-PTS-65) → a reward →
Redeem → confirm. The cost comes off at once; the redemption shows in the active rewards section ("In progress") under the
balance card as "Requested" ("In wallet") with a redemption code (BR-PTS-64); whole-school HR is notified. *Changed 2026-12-16: the
catalogue is on the All rewards tab, no longer behind a "Redeem rewards" button (BR-PTS-71).* Errors: not enough
points; out of stock or no longer offered; someone other than the owner (a manager, HR, an admin, the Settings preview).

### UC-PTS-3 Deliver a reward
Actor: whole-school HR (not for their own redemption). Main flow: the redemptions list (everything not yet delivered first)
→ one → Pending (being arranged) → Delivered, typing the voucher code or instructions if there are any. The staff member is
notified on Delivered. Alternative: **Cancel** (UC-PTS-4).

### UC-PTS-4 Cancel a redemption
Actor: whole-school HR (not for their own). Precondition: the redemption is In wallet or Pending. Main flow: Cancel → reason
→ confirm. The redemption is Cancelled (final); its cost goes back to the balance; the staff member is told, with the reason.
Errors: already delivered or cancelled (HR is told who did it and when, BR-PTS-83); no reason, or a reason over 500
characters; their own reward (BR-PTS-39). *As built 2026-12-17 (B7), server only: no HR screen calls it yet (§14 item 2).*

### UC-PTS-5 Correct or remove a grant
Actor: whole-school HR holding "Grant points", or an admin; never on their own balance. Main flow: the person's history → a
grant → change the amount or remove it → reason → save. The change is logged (who, when, before, after, reason); running
balances are worked out again; the person is told. Errors: the balance would go below zero; the row is a redemption.

### UC-PTS-6 View the Leaderboard
Actor: any staff member. Main flow: the Ranking tab → the Leaderboard on **This month** (default) → the top 3 on a podium
(BR-PTS-56) and the top 5 by points granted this month, the biggest climbers, the team total against last month, and their own place with its movement. The page says who is
included. Alternative: pick **All time** → the top 5 by every point granted since the start and their own place, with no
movement or climbers; the team card shows the all-time total of the people on the board today, with no comparison
(BR-PTS-52 to 54). Last month can't be picked (*changed 2026-12-16*).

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
| BR-PTS-6 | Each grant records who made it and its Malaysian date. A grant at 7 am on the 1st counts in the new month. *Who made it, by name: BR-PTS-90 (B8, 2026-12-17).* | As built |
| BR-PTS-7 | The staff member gets a notification for each grant ("You received 30 points" + the reason). | As built |
| BR-PTS-8 | *Changed 2026-12-16.* Only whole-school HR holding "Grant points", and admins, may correct or remove a grant, and never one on their own balance. A reason is required. The points spent on a redemption, and the rows for a cancellation or a lapse, can't be corrected or removed. After a change, every row's running balance is worked out again. | As built; "Grant points" and own-balance parts: default, not asked |
| BR-PTS-9 | The balance shows: current points, points earned this month (Malaysia time) and points earned in total. *Clarified 2026-12-16:* "earned" counts grants only (as corrected). Deductions, redemptions, cancellations and lapses change only the current balance. | As built; clarified by default, not asked |
| BR-PTS-31 | "Grant points" is an access function in the HR module, given to people through access roles in Settings → Access roles. | User (2026-12-16, Q5) |
| BR-PTS-32 | At release, the built-in Team Lead, HR Manager, HR Director and Principal roles hold "Grant points", and every school-built role holding the HR module is given it once, so nobody who can grant today loses it. Admins always may. The school may then give it to, or take it from, any role. | Default, not asked (same approach as ADR 0034) |
| BR-PTS-33 | *Changed 2026-12-16 (goal removed, BR-PTS-76).* Only the staff member themselves may redeem, or mark their points seen. Managers in their reporting line, whole-school HR and admins may view their balance, history and redemptions, read-only. | User (2026-12-16) |
| BR-PTS-34 | Settings → Points & rewards "Preview teacher view" is view-only: Redeem is shown but can't be used, with the reason ("Only the staff member can redeem"). | User (2026-12-16) |
| BR-PTS-35 | A **deduction** is its own kind of history row ("Deduction"), with a reason (required). It lowers the current balance only: it never changes the Leaderboard or the "earned" figures. The staff member is notified, with the reason. Same people as for a grant (BR-PTS-4, 5). | Default, not asked (2026-12-16) |
| BR-PTS-36 | Every correction or removal of a grant is logged: who, when, the amount before and after (or "removed"), and the reason. The log can't be changed. Whole-school HR and admins may read it. The staff member is notified of the change, with the reason. | Default, not asked (2026-12-16) |
| BR-PTS-90 | *Added 2026-12-17, as built (B8).* Each points history row keeps **who wrote it, by name only**, as it was at the time: for a grant or a deduction, the person who made it; for a "Redeemed" row, the staff member themselves (only the owner redeems, BR-PTS-13); for a "Redemption cancelled" row, the HR person who cancelled it (the same name as on the redemption, BR-PTS-84); for a "Points lapsed" row, **nobody**. The name is the one on their account; an account with no name records no name, **never their email**. Correcting a row doesn't change who wrote it; who corrected it is in the correction log (BR-PTS-36). Dummy rows carry "Dummy data" (BR-PTS-79). *Server built; no screen shows it yet (HR's screens come later, §14 items 1, 2). No lapse is written yet (BR-PTS-23 not built).* | As built (2026-12-17); as planned by the architect (FB-102 server plan, B8) |
| BR-PTS-91 | *Added 2026-12-17, as built (B8).* **Who sees who wrote a row, and the note:** the staff member **never**, on their own history, whatever access they hold (whole-school HR and admins included). A manager in their reporting line, whole-school HR and admins see the name and the note. **Nobody sees the email** of whoever wrote it: it is kept for the record and never sent to any screen. (Before B8, anyone other than the owner was sent the writer's email.) What a corrected row said before: BR-PTS-73. *Server built; screen not built.* | As built (2026-12-17); the person sees the reason, not who granted it or HR's note: ADR 0037 |
| BR-PTS-92 | *Added 2026-12-17, as built (B8).* History rows written **before the name was kept** take, once, at release, the name of the account behind the email recorded on them, where there is such an account and it has a name. A row whose email has no account, or an account with no name, stays with no name. Dummy rows take "Dummy data". | As built (2026-12-17); as planned by the architect (FB-102 server plan, B8) |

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
| BR-PTS-14 | *Changed 2026-12-16.* A redemption moves Redeemed ("In wallet") → Pending → Delivered, forward only, or to **Cancelled** from In wallet or Pending (BR-PTS-25). Delivered and Cancelled are final. Only whole-school HR and admins move it. The staff member is notified when it's Delivered. *Built (B7, 2026-12-17): moving back is refused; moving a Delivered or Cancelled one is refused, telling HR who did it and when (BR-PTS-83); the Delivered notification opens the reward's own page (BR-PTS-68).* | ADR 0006; as built; Cancelled: user (2026-12-16, Q8) |
| BR-PTS-15 | Each redemption gets a redemption code (e.g. RDM-261216-A1B2). The name, icon, cost and RM value are copied onto it, so changing or deleting the reward later doesn't change it. | As built; RM value: default, not asked |
| BR-PTS-16 | ~~When a reward's name contains "voucher" or "merch", the app makes up a "voucher code".~~ **Removed 2026-12-16**, replaced by BR-PTS-40. | — |
| BR-PTS-17 | ~~A staff member may pin one active reward as their goal; Rewards shows their progress towards it. Only they may change or clear it (BR-PTS-33).~~ **Removed 2026-12-16, user** ("remove the save for, no need the set goal feature, remove it"; BR-PTS-76). | As built; owner only: user (2026-12-16) |
| BR-PTS-24 | Every whole-school HR staff member (except the one who redeemed) is notified of each new redemption. Whole-school HR has one list of redemptions, with everything not yet delivered first, oldest first. *Not built yet (2026-12-17): the notification waits for HR's redemptions list, which has no page yet (§14 item 2).* | Default, not asked (2026-12-16, Q1) |
| BR-PTS-25 | Whole-school HR may **cancel** a redemption that is In wallet or Pending, with a reason (required). Its cost goes back to the balance as a "Redemption cancelled" row; that row isn't a grant (no Leaderboard, no "earned"). The staff member is notified, with the reason. *Built (B7, 2026-12-17), server and staff pages: the reason is 1 to 500 characters; two cancels at the same moment, or a cancel and a delivery, leave one outcome and refund once. No HR screen yet.* | User (2026-12-16, Q8); 500 characters: as built (the same limit as other points reasons) |
| BR-PTS-39 | Nobody moves or cancels their own redemption, admins included. *Built (B7, 2026-12-17) for moving and cancelling.* | Default, not asked (2026-12-16; as for grants, BR-PTS-5) |
| BR-PTS-83 | *Added 2026-12-17, as built (B7).* A move that changes nothing is refused: moving a redemption to the state it is already in says it is already there. A move or cancel of a Delivered or Cancelled redemption is refused and tells HR **who delivered or cancelled it and when**. | As built (2026-12-17) |
| BR-PTS-84 | *Added 2026-12-17, as built (B7).* Delivering records the **day and time** and the **name of the HR person** who delivered it; cancelling records the day and time, their name and the reason. Only a name is kept for showing, **never their email**: an account with no name records no name. What staff see of who did it is decided with B9 (BR-PTS-66); until then staff pages don't show it. | As built (2026-12-17); no email: as planned by the architect (the name may reach staff pages) |
| BR-PTS-85 | *Added 2026-12-17, as built (B7).* Cancelling **clears the voucher code**: a cancelled reward's voucher code is never sent or shown to anyone, the owner included, and its page shows no voucher code or instructions. | As built (2026-12-17); a voucher code can be spent (ADR 0037) |
| BR-PTS-86 | *Added 2026-12-17, as built (B7).* On staff pages a cancelled reward shows a red **"Cancelled"** pill. Its row reads "⟨day cancelled⟩ · ⟨N⟩ pts back" (e.g. "5 Dec · 100 pts back"). Its own page reads "Cancelled on ⟨day⟩." followed by HR's reason, and "⟨N⟩ pts went back to your balance." Someone viewing another person's rewards (BR-PTS-70) sees the same, with "⟨name⟩'s balance" (or "their balance" when the name isn't known). Who sees the reason: **open, Q18**. | As built (2026-12-17); designer's spec |
| BR-PTS-87 | *Added 2026-12-17, as built (B7).* In Point history only a **grant** shows in green. The points back from a cancelled reward ("Redemption cancelled") show in the neutral colour, like the other rows, because they aren't points earned (BR-PTS-9). | As built (2026-12-17); designer's spec |
| BR-PTS-88 | *Added 2026-12-17, as built (B7).* Rewards delivered **before the delivery day was kept** take the day of their last change as their delivery day, once, at release. (Moves only go forward, so the last change of a delivered reward is its delivery.) | As built (2026-12-17); as planned by the architect (FB-102 server plan, B7) |
| BR-PTS-89 | *Added 2026-12-17, as built (B7).* The cancel notification reads **"Reward cancelled: ⟨reward⟩ — ⟨N⟩ points back"**, with HR's reason as its text, and opens that reward's own page (BR-PTS-68). It comes under the same notification setting as a delivered reward, **"Your rewards"** ("A reward you redeemed is delivered, approved or cancelled"); a staff member who turned that setting off isn't told of either. | As built (2026-12-17); one setting: default, not asked |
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
| BR-PTS-18 | *Changed 2026-12-16 (twice).* The Leaderboard has **two periods: This month (the default) and All time**. This month ranks staff by the points **granted** to them in the current Malaysian calendar month; All time by every point granted to them since the start (BR-PTS-52). Both count grants only, as corrected: deductions, refunds from cancelled redemptions, lapses and spending don't count. **Last month can no longer be picked**; it is still worked out, only for This month's movement, climbers and team comparison (BR-PTS-45, 46). *Renamed 2026-12-16:* the second period is called **"All time"** (was "Overall"). | User (2026-12-16, Q13): "ranking should only show this month and overall (total since beginning)"; grants only: default, not asked; the word "All time": user (2026-12-16, asked directly) |
| BR-PTS-19 | *Changed 2026-12-16.* On it: staff whose position is one of the first three steps of their department's career path, **never a position in a Management department**. Not on it: staff in positions outside a career path, staff with no position, and Management. On This month, someone who leaves stays on the month they worked in, then drops off. Who is on All time: BR-PTS-53. | As built; Management: default, not asked (2026-12-16, Q3) |
| BR-PTS-20 | ~~Every staff member sees each listed colleague's name, points, rank and movement, down to 0 points.~~ **Replaced 2026-12-16** by BR-PTS-42 to 47. | — |
| BR-PTS-21 | The Leaderboard shows no money and changes nothing else: no pay, appraisal, tier, bonus or profit-sharing effect. | As built; user's honest-money rule |
| BR-PTS-22 | *Agreed 2026-12-16.* Months are Malaysian calendar months, for the Leaderboard as for grants and the balance. (Fixes the build, which uses the server's UTC clock: §14 item 4.) | Default, not asked (2026-12-16); DOMAIN: Malaysia time |
| BR-PTS-42 | *Changed 2026-12-16 (both periods).* The list shows the **top 5**: staff on the board with more than 0 points in the period shown (this month, or all time) whose rank is 5 or better. When people tie at 5th, all of them are listed. Staff with 0 points are never listed. | User (2026-12-16, Q2); ties at 5th: default, not asked; same for All time: default, not asked (Q13) |
| BR-PTS-43 | **Equal points share a rank**, and the next rank skips (50, 40, 40, 30 → 1st, 2nd, 2nd, 4th). People sharing a rank are listed in name order. Same on both periods. | User (2026-12-16, Q2); skipping: default, not asked |
| BR-PTS-44 | *Changed 2026-12-16 (both periods).* **Your own place** shows under the list when you're not in the top 5: your rank and points. With 0 points it reads "No points yet this month" on This month and "No points yet" on All time (no rank). If you aren't on the board at all, it says so instead (BR-PTS-47). | User (2026-12-16, Q2); 0-point wording: default, not asked |
| BR-PTS-45 | *Changed 2026-12-16 (This month only).* **No medals or movement at 0.** Medals mark ranks 1 to 3 on both periods. **Movement shows on This month only**, compared with last month's board; for anyone listed other than you, only a rise or "New" (joined that month) is shown, never a drop. Your own row shows your own movement, up or down, when you have more than 0 points. All time shows no movement (BR-PTS-54). | User (2026-12-16, Q2); This month only: default, not asked (Q13) |
| BR-PTS-56 | **The top 3 are shown on a podium at the top of the Leaderboard**, arranged 2-1-3 (2nd on the left, 1st in the middle, 3rd on the right), as in the first staff app. How it looks, and how it shows shared ranks (BR-PTS-43) and fewer than three people with points (BR-PTS-42), is left to the design. On both periods. | User (2026-12-16, Q14); both periods: default, not asked; details: designer |
| BR-PTS-46 | *Changed 2026-12-16 (This month only).* This month also shows up to three biggest climbers (a higher rank than on last month's board and more than 0 points this month) and the **team total**: the points granted this month to the people on the board, against last month's total for last month's board. All time: BR-PTS-54. | As built; team total on the board's people only: default, not asked |
| BR-PTS-47 | The page says who is included ("Staff in the first three steps of each career path. Management isn't included."). The Leaderboard tab and the page are open to every staff member, including those not on the board. | Default, not asked (2026-12-16, Q3) |
| BR-PTS-48 | There is **one school-wide board**. Revisit when a second branch has its own manager granting points. | Default, not asked (2026-12-16, Q4) |
| BR-PTS-49 | *Changed 2026-12-16.* The Leaderboard shows each person's **display name** (the name they set on My Profile) as the main name, with their **real (full) name smaller below it**, on the podium, in the list and in your own place. With no display name, or one that matches the real name, it shows just the one name. | Display name: default, not asked (2026-12-16); real name below: user (2026-12-16): "show the name they set as main name, and a small one below them is their real name"; one name when there's no difference: default, not asked |
| BR-PTS-57 | Each person on the Leaderboard shows with **their profile photo** (the one they set on My Profile): on the podium, in the list and in your own place. A person with no photo shows their initial on their colour. *Changed 2026-12-16:* staff can't choose to keep their photo off the board; there is no switch and no opt-out. | User (2026-12-16, Q15): "the leaderboard should use their profile picture"; "they cannot choose, must show the profile picture" |
| BR-PTS-58 | A staff member may load a colleague's photo **only when that colleague is shown to them on the Leaderboard** (podium, list or their own place), on a period they may open. Anyone else's photo can't be loaded, also not by asking the server directly, and a photo link that was given to one person doesn't work for anyone else. | Default, not asked (2026-12-16); ADR 0038 (board photos by a viewer-bound signed link) |
| BR-PTS-60 | Someone who has left (their Last Working Day has passed) but is still on This month's board shows their **initial on their colour, never their photo**. | Default, not asked (2026-12-16); ADR 0038 |
| BR-PTS-59 | *Changed 2026-12-16.* My Profile tells staff, next to their photo, that it shows on the Ranking. It is information only, not a choice: there is no switch (BR-PTS-57). | Notice: default, not asked (2026-12-16); no choice: user (2026-12-16, Q15); PDPA notice ⚠ |
| BR-PTS-52 | A person's **All time** points are every point **granted** to them since the first grant recorded (as corrected; a removed grant counts nothing), whatever position they held at the time. It is the same figure as "points earned in total" on their Rewards page (BR-PTS-9). Deductions, refunds, lapses and spending don't lower it. | User (2026-12-16, Q13); grants only and any-position: default, not asked |
| BR-PTS-53 | **Who is on All time:** the people who are on the board today (BR-PTS-19: first three career steps, never Management). Someone who has left (their Last Working Day has passed), or who has since moved off the board (promoted past the third step, into Management or out of a career path), isn't ranked on All time; their points stay in their own history. | Default, not asked (2026-12-16, Q13) |
| BR-PTS-54 | **All time shows no movement, no "New" and no climbers**, because there is no earlier period to compare with. Its team card shows the all-time total (BR-PTS-52) of the people on the board today, with no comparison. | Default, not asked (2026-12-16, Q13) |

### 6.6 Release
| ID | Rule | Source |
|---|---|---|
| BR-PTS-38 | Rewards and the Leaderboard (the Rewards tile and the Leaderboard tab included) reach staff only together with the screen to grant (and deduct, correct, remove) points and whole-school HR's redemptions list, with its notification (BR-PTS-24). | Default, not asked (2026-12-16, Q1) |

### 6.7 The Rewards page (added 2026-12-16)
User, 2026-12-16: "in the rewards can show [All Rewards | Passed Rewards | Point History] below show active rewards". Shown
three layouts, the user chose the second: "just like 2 but below only show active or pending". **Corrected by the user the
same day:** "All rewards" is **only the catalogue** of rewards to redeem or save up for; the **active redemptions sit in their
own section under the balance card and above the switch**, always visible whatever tab is chosen, and not shown when there
are none. "Passed" is read as "Past".

The page, top to bottom: **balance card → active rewards → [All rewards | Past rewards | Point history] → the chosen tab.**

The staff words for a redemption's state (as built): Redeemed ("In wallet") shows as **"Requested"**, Pending as **"Being
arranged"**, Delivered as **"Received"**, and Cancelled as **"Cancelled"** (built with B7).

**As built (2026-12-17, not yet committed):** the whole layout below is on the staff app. The active rewards section is
headed **"In progress · ⟨N⟩"** (the designer's word for "active"). Rules met as written unless a rule's own note says more.

| ID | Rule | Source |
|---|---|---|
| BR-PTS-61 | The Rewards page shows, top to bottom: (1) the **balance card** (BR-PTS-9, with "How to earn"); (2) the **active rewards** section (BR-PTS-63, 64), when there are any; (3) a **three-way switch: "All rewards", "Past rewards", "Point history"**, in that order; (4) the chosen tab. All three tabs always show and can always be picked, also when a tab has nothing in it. The sections "My rewards" / "Rewards redeemed" and "Activity" are replaced. *Built 2026-12-17:* the balance card shows the balance with **"How to earn ›" on its first line** (beside the figure; it drops under the figure on a narrow screen), then "+⟨N⟩ this month" (or "None this month") · "⟨N⟩ earned in total". While the rewards are still loading, the switch's place is held so it doesn't jump when In progress appears. | User (2026-12-16, layout 2, corrected the same day); tabs always shown: house rule (never hide a control) |
| BR-PTS-62 | Rewards **opens on All rewards** every time (it doesn't remember the last tab), except when opened from a notification (BR-PTS-68). Back from a reward or a redemption returns to Rewards **on the tab it was opened from**. *Built 2026-12-17:* the chosen tab is kept in the page's address, so Back comes back to it and a link can open a tab; picking a tab doesn't add a step, so Back from Rewards still leaves Rewards. Opening Rewards from Home (no tab in the link) is All rewards. | All rewards first: user (layout 2); opens on it every time: default, not asked (2026-12-16); back: house rule (back goes to where you came from) |
| BR-PTS-63 | A redemption is **active** while it is Redeemed ("Requested") or Pending ("Being arranged"). It is **past** once it is Delivered ("Received") or Cancelled. An active one shows in the active rewards section; a past one on Past rewards; never both. It moves the moment whole-school HR marks it Delivered or cancels it. | User (2026-12-16): "only show active or pending"; states: BR-PTS-14 |
| BR-PTS-64 | The **active rewards** section sits between the balance card and the switch and **shows whatever tab is chosen**. It lists every active redemption, newest redeemed first, each with its name, the day it was redeemed, the points spent and its state word; each opens that redemption's page. **With no active redemptions the section isn't shown at all** (no heading, no empty card), so the switch sits right under the balance card. *Built 2026-12-17:* headed "In progress · ⟨N⟩"; each row reads "⟨day redeemed⟩ · ⟨N⟩ pts" with the state word as a pill. | User (2026-12-16, correction); order newest first: as built |
| BR-PTS-65 | **All rewards** is **only the catalogue**: every active reward, in three groups, "can redeem" (in stock and within the balance), "save up for" (in stock, more than the balance, with how many more points are needed) and "sold out", cheapest first in each group. It never lists a redemption. A reward opens its own page, where the owner redeems (BR-PTS-13). ~~"Saving for" (the goal, BR-PTS-17), when one is set, shows at the top of All rewards, above the groups.~~ Goal part **Removed 2026-12-16, user** ("remove the save for, no need the set goal feature, remove it"; BR-PTS-76). The "save up for" group, which shows how many more points each reward needs, stays. *Built 2026-12-17:* the groups read "You can redeem · ⟨N⟩" (someone viewing another person's Rewards sees "Can redeem · ⟨N⟩"), "Save up for · ⟨N⟩" with "⟨N⟩ more to go" and a progress bar, and "Sold out · ⟨N⟩"; a "Limited" reward says "Only a few left"; an empty group isn't shown. | Catalogue only: user (2026-12-16, correction); groups and order: as built (the Redeem rewards page) |
| BR-PTS-71 | The catalogue is on All rewards only. The balance card no longer has a "Redeem rewards" (or "See rewards") button, and there is no separate list page for the catalogue. Each reward's own page stays. *Built 2026-12-17:* the Redeem rewards page is gone; **its old address opens Rewards** (on All rewards; the Settings preview stays a preview). A reward's own page goes back to Rewards, and when the reward is no longer on the list its button reads **"Back to rewards"** (it read "Back to catalog"). | Default, not asked (2026-12-16): the button would open the same list the tab already shows; old address and button: as built (2026-12-17) |
| BR-PTS-66 | **Past rewards** shows every past redemption, **newest first by the day it was received or cancelled**. Each shows its name, its state word ("Received" or "Cancelled") with that day, and the points spent. A **cancelled** one also shows that its points came back (*as built, B7:* "5 Dec · 350 pts back", BR-PTS-86); its own page shows HR's reason (BR-PTS-25). Who delivered or cancelled it isn't shown on staff pages. Points only, never an RM figure (BR-PTS-30). *Built 2026-12-17:* the Past rewards tab, newest first by when it was received or cancelled (not by the day it was redeemed); a received row reads "⟨day received⟩ · ⟨N⟩ pts", a cancelled row "⟨day cancelled⟩ · ⟨N⟩ pts back" (B7). A long list shows **20 at a time, the next 20 as you scroll**; every past reward can still be reached (BR-PTS-75). | Cancelled on Past: agreed reading of the user's layout 2 (2026-12-16); refund and reason shown: default, not asked (BR-PTS-25 already tells the person the reason); who isn't shown: as planned by the architect (FB-102 server plan, B9) |
| BR-PTS-67 | **Point history** shows every row of the person's points history, newest first: grants (their reason), "Deduction", "Redeemed", "Redemption cancelled" and "Points lapsed", each with its day and its points (+ or −). The whole history can be reached, not only the latest rows. *Built 2026-12-17:* the whole history, **20 rows at a time, the next 20 as you scroll**; a row reads "⟨kind⟩: ⟨reason⟩" (a grant just its reason), its day, and its points. Who wrote a row and HR's note aren't shown here (BR-PTS-91). | User (2026-12-16, layout 2: "grants, deductions, spends"); every kind and the whole history: default, not asked (the Activity section today shows 5 with "Show all") |
| BR-PTS-68 | *Changed 2026-12-16.* A notification opens what it is about: a grant, a deduction, or a correction or removal of a grant opens Rewards on **Point history**; a delivered or cancelled redemption opens **that reward's own page** (where a delivered reward's voucher code and instructions, or a cancelled one's reason, are). Back from either goes to where the person came from. *Built 2026-12-17: delivered and cancelled notifications open the reward's own page (B7); grant, deduction, and correction or removal notifications open Rewards on Point history (layout piece).* | Default, not asked (2026-12-16); the reward's own page: designer's spec, adopted (it holds what the person needs) |
| BR-PTS-72 | A **removed grant leaves no row** in the person's Point history: the row goes, and the balance and running balances are worked out again (BR-PTS-8). The person learns of it from the notification, with the reason (BR-PTS-36); the correction log keeps it for whole-school HR and admins. | As built; default, not asked (2026-12-16): a mistaken grant shouldn't stay in the person's history, and they've been told |
| BR-PTS-73 | A **corrected grant** shows only its **current amount** in Point history, to the staff member and to a manager in their reporting line. Only whole-school HR and admins may see what it was before (the correction log, BR-PTS-36). The person learns of the change from the notification, with the reason. *As built (B8, 2026-12-17), server built, screen not built:* the history sent to whole-school HR and admins carries, on each corrected row, **what it first said** (its amount and its reason before the first correction), only when that differs from what it says now; the steps in between are in the correction log. A manager in the reporting line who isn't whole-school HR, and the staff member themselves (even one who is whole-school HR or an admin), are never sent it. A corrected deduction is treated the same as a corrected grant (both may be corrected, BR-PTS-8). | Default, not asked (2026-12-16); as planned by the architect (FB-102 server plan, B8); first version only: as built (2026-12-17) |
| BR-PTS-74 | ~~Redeeming the goal reward doesn't clear the goal. It stays pinned until the person changes or clears it, and "Saving for" shows the progress again from the new balance.~~ **Removed 2026-12-16, user** ("remove the save for, no need the set goal feature, remove it"; BR-PTS-76). | — |
| BR-PTS-75 | **Past rewards are kept for ever**, delivered and cancelled alike: nothing drops off Past rewards after a time. They go only if the school's records are deleted under its retention rules (§8). | Default, not asked (2026-12-16); designer's default |
| BR-PTS-76 | **There is no reward goal.** Staff can't pin a reward as a goal: no "Set as goal" (or clear) on a reward's page, no "Saving for" card or progress, and no "Goal" mark in the catalogue, for the owner or anyone viewing. Goals saved before release are deleted at release; they aren't kept or shown. | Removed: user (2026-12-16, answering Q17): "remove the save for, no need the set goal feature, remove it"; deleting saved goals: default, not asked (nothing uses them; PDPA keep only what's needed ⚠) |
| BR-PTS-69 | **Empty states.** No active redemptions: no active rewards section (BR-PTS-64). No active rewards in the catalogue: All rewards says there are no rewards yet. Past rewards with none: it says there are no past rewards yet. Point history with none: it says there are no points yet. The active section and each tab load, and show a load error with Retry, on their own. Exact words: the designer's. *Built 2026-12-17:* "No rewards to redeem yet."; "No past rewards yet." with "Rewards you've received show here."; "No points yet." with a "How to earn" link. Someone viewing another person's Rewards reads "⟨name⟩ has no past rewards yet." and "⟨name⟩ has no points yet.". In progress and Past rewards come from one load: when it fails, the error shows once, on Past rewards when that tab is chosen, otherwise in In progress's place. | Default, not asked (2026-12-16); catalogue and history wording: as built |
| BR-PTS-70 | **Someone else's Rewards** (a manager in the reporting line, whole-school HR, an admin, or the Settings preview "Preview teacher view") shows the **same layout with the same content**, including the person's active rewards section, read-only, under the view-only band (BR-PTS-33, 34). It opens on All rewards. Redeem is off with the reason; catalogue rewards still open. A delivered reward's **voucher code and instructions show only to the owner**. *As built (B7, 2026-12-17): a cancelled reward's reason shows to viewers too; whether it should is open, Q18.* | View-only: user (2026-12-16, BR-PTS-33, 34); same layout: default, not asked; voucher for the owner only: as planned by the architect (FB-102 server plan, B9) |

### 6.8 Dummy points for testing (added 2026-12-17, as built)
A test tool, Settings → Test tools → **"Seed dummy points"**, fills the points history with made-up rows so the Leaderboard
and the Rewards pages can be tried with data. It's never part of the school's real points.

| ID | Rule | Source |
|---|---|---|
| BR-PTS-77 | Only an **admin** may seed dummy points, and only where the test tools are switched on (the development and test sites). **Never on production.** | As built (2026-12-17) |
| BR-PTS-78 | Seeding **replaces earlier dummy rows only**. Dummy rows are marked as dummy; real grants, deductions and redemptions are never changed or removed. | As built (2026-12-17) |
| BR-PTS-79 | Seeding gives **every staff member who hasn't left** grants dated last month and this month (Malaysian dates). About **one in six** also gets a deduction, only when their points cover it. Each person gets **up to 4 redemptions**, in the states Redeemed, Pending, Delivered and Cancelled, only of rewards their points can pay for. *Changed 2026-12-17 (B7):* a dummy **Cancelled** one has its "Redemption cancelled" row with the points back, the reason "Dummy data — cancelled to show how it looks." and "Dummy data" as who cancelled it; a dummy Delivered one has "Dummy data" as who delivered it and its day. *Changed 2026-12-17 (B8):* every dummy history row has "Dummy data" as who wrote it (BR-PTS-90). | As built (2026-12-17); Cancelled added with B7 |
| BR-PTS-80 | If a **real** spend had used dummy points that the new seed no longer gives, seeding adds an **"Opening points"** grant before that person's first row, so no running balance goes below zero (BR-PTS-3). | As built (2026-12-17) |
| BR-PTS-81 | Seeding on the same Malaysian day gives the **same set of dummy rows**; a new day may give a different set. | As built (2026-12-17) |
| BR-PTS-82 | With no current staff, seeding is refused: "No current staff to give points to. Add staff first." With no rewards on offer, it seeds the grants and notes that no redemptions were made. | As built (2026-12-17) |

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
| AC-PTS-11 | Given a redemption, HR moves it to Pending then Delivered; moving back is refused; on Delivered the staff member is notified. | 14 | Yes: `hr.pointsRedemptions` “moves In wallet → Pending → Delivered, keeps who delivered it and when, and tells the person, opening that reward”, “refuses moving back from Pending to In wallet, and keeps it Pending”; `notifications.personal` “tells a teacher when they’re granted points or a reward is delivered” |
| AC-PTS-12 | *Changed 2026-12-16 (twice).* Given grants in this month and last, when a staff member opens the Leaderboard, then it opens on This month, staff are ranked by this month's granted points, and the only periods offered are This month and All time (no Last month). | 18 | **No** |
| AC-PTS-13 | Given staff in positions beyond the first three career steps, outside a career path, with no position, or in a Management department, then they aren't on the Leaderboard. | 19 | Partly (`orgStructure.logic.test.ts` covers the steps) |
| AC-PTS-14 | Given it's 7 am Malaysia time on 1 January, when a staff member opens the Leaderboard, then "This month" is January. | 22 | **No; fails today** |
| AC-PTS-17 | Given a staff member with the HR module but not "Grant points", when they try to grant points to someone in their team, then it's refused (and no grant control is offered). | 4, 31 | No (new) |
| AC-PTS-18 | Given an admin who also has a staff record, when they grant points to themselves, then it's refused. | 5 | No (new; fails today) |
| AC-PTS-19 | Given a staff member holding "Grant points" and whole-school HR, when they grant to someone outside their reporting line, then it's accepted. | 4 | No (new) |
| AC-PTS-20 | Given the release, then the built-in Team Lead, HR Manager, HR Director and Principal roles hold "Grant points", and a school-built role that held the HR module before release holds it once; a role made after release doesn't get it by itself. | 32 | No (new) |
| AC-PTS-21 | Given a manager in the staff member's reporting line, whole-school HR or an admin, when they try to redeem, or mark points seen for that staff member, then it's refused; they can still view the balance, history and redemptions. *Changed 2026-12-16: goal removed.* | 33 | No (new; fails today) |
| AC-PTS-22 | Given Settings → Points & rewards → Preview teacher view, then Redeem can't be used and the reason shows. | 34 | No (new) |
| AC-PTS-23 | Given 100 points, 40 of them granted this month, when a deduction of 10 is made with a reason, then the balance is 90, the history shows "Deduction" with the reason, this month's earned figure and Leaderboard points stay 40, and the staff member is notified with the reason. | 9, 18, 35 | No (new) |
| AC-PTS-24 | Given a deduction or a correction or removal without a reason, then it's refused. | 8, 35 | No (new) |
| AC-PTS-25 | Given a grant of 30, when whole-school HR corrects it to 20 with a reason, then the log records who, when, 30, 20 and the reason; the staff member is notified; the Leaderboard counts 20. | 8, 18, 36 | No (new) |
| AC-PTS-26 | Given whole-school HR with "Grant points" who is on the staff list, when they correct or remove a grant on their own balance, then it's refused. | 8 | No (new) |
| AC-PTS-27 | Given two whole-school HR staff members, when one of them redeems a reward, then the other is notified and the redemption heads HR's list as not delivered; the one who redeemed isn't notified. | 24 | No (new) |
| AC-PTS-28 | Given a 350-point redemption that is Pending, when whole-school HR cancels it with a reason, then it's Cancelled, a "Redemption cancelled" row puts 350 back on the balance, the earned figures and the Leaderboard don't change, and the staff member is notified with the reason. | 14, 25 | Yes: `hr.pointsRedemptions` “cancels a 350-point Pending reward with a reason: it’s Cancelled, 350 come back as …” |
| AC-PTS-29 | Given a Delivered or Cancelled redemption, when HR tries to cancel or move it, then it's refused; given no reason, a cancel is refused. | 14, 25 | Yes: `hr.pointsRedemptions` the four “Delivered and Cancelled are final” tests; “refuses a cancel with no reason, a blank one or one of 501 characters…” |
| AC-PTS-30 | Given whole-school HR who redeemed a reward themselves, when they try to move it or cancel it, then it's refused. | 39 | Yes: `hr.pointsRedemptions` “refuses whole-school HR moving or cancelling a reward they redeemed themselves…”, “refuses an admin on the staff list too…”; `security.pointsRead` “refuses an HR Manager cancelling or moving a reward they redeemed themselves, over the app (AC-PTS-30)” |
| AC-PTS-31 | Given the reward form, then it can't be saved without an RM value (RM 0.00 or more); the RM value never appears on any staff page or in what the server sends staff; a redemption keeps the RM value from the day it was redeemed. | 11, 15, 26 | No (new) |
| AC-PTS-32 | Given a reward named "Coffee voucher", when it's redeemed, then no voucher code is made up; when HR moves it to Delivered with a code they type, then the staff member sees that code. | 40 | No (new; fails today) |
| AC-PTS-33 | Given a staff member with Last Working Day 31 March, 120 points and one reward In wallet, then from the day the date is saved HR's list marks the reward "Leaving on 31 March"; on 1 April (Malaysia time) a "Points lapsed" row takes the balance to 0 and nothing is paid; the reward stays on the list until delivered or cancelled. | 23, 37 | No (new) |
| AC-PTS-34 | Given someone whose Last Working Day has passed, when anyone grants them points, then it's refused. | 50 | No (new) |
| AC-PTS-35 | Given the earning-rule form (add or edit), then the child-safety hint shows. | 27, 41 | No (new) |
| AC-PTS-36 | Given nine staff on the board with 50, 40, 40, 30, 20, 20, 10, 0 and 0 points this month, when anyone opens the Leaderboard, then the list shows six rows ranked 1st, 2nd, 2nd, 4th, 5th, 5th; the 10-point and 0-point staff aren't listed. | 42, 43 | No (new) |
| AC-PTS-37 | Given the same month, when the 10-point staff member opens This month, then their own place shows under the list as 7th with 10 points; when a 0-point staff member opens it, their place reads "No points yet this month", with no rank, medal or movement. | 44, 45 | No (new) |
| AC-PTS-38 | *Changed 2026-12-16.* Given a listed colleague who was 1st on last month's board and is 3rd this month, then on This month no drop shows on their row for others; when that colleague opens This month, they see their own drop (worked out from last month, though Last month can't be picked). | 18, 45 | No (new) |
| AC-PTS-39 | Given a staff member not on the board (outside a career path or in Management), when they open the Leaderboard tab, then it opens, says who is included and that they aren't. | 44, 47 | No (new) |
| AC-PTS-40 | Given points granted this month to staff on the board and to staff not on it, then the team total counts only those on the board. | 46 | No (new) |
| AC-PTS-41 | *Changed 2026-12-16.* Given a staff member on the board with a display name that differs from their real name, then the Leaderboard shows the display name as the main name with the real name smaller below it, on the podium, in the list and in their own place. Given one with no display name, or a display name the same as their real name, then only one name shows. | 49 | No (new) |
| AC-PTS-42 | Given the release on the test site, then whole-school HR can grant, deduct, correct and remove points and see, deliver and cancel redemptions from screens, before staff can reach Rewards or the Leaderboard. | 38 | No (release check) |
| AC-PTS-45 | Given staff member A on the board was granted 30 in October and 20 this month, then had 10 deducted, a redemption of 15 and a cancelled redemption refunding 15, and B on the board was granted 40 this month only, when anyone opens All time, then A is 1st with 50 and B 2nd with 40; on This month, B is 1st with 40 and A 2nd with 20. A's All time figure equals A's "points earned in total" on Rewards. | 18, 52 | No (new) |
| AC-PTS-46 | Given a grant of 30 later corrected to 20, and another grant removed, then All time counts 20 for the first and nothing for the removed one. | 8, 52 | No (new) |
| AC-PTS-47 | Given a staff member with 200 points granted whose Last Working Day has passed, and another with 150 points granted who has since been promoted past the third career step (or into Management), when anyone opens All time, then neither is listed nor counted in the team total; each still sees their points in their own history. Given a staff member on the board today, part of whose points were granted while they were in a position not on the board, then all of them count on All time. | 52, 53 | No (new) |
| AC-PTS-48 | Given All time, then no row (yours included) shows a rise, drop or "New", no climbers show, and the team card shows the all-time total of the people on the board today with no "vs" comparison; medals still mark ranks 1 to 3. | 45, 46, 54 | No (new) |
| AC-PTS-49 | Given nine staff on the board with 50, 40, 40, 30, 20, 20, 10, 0 and 0 points all time, when anyone opens All time, then six rows show, ranked 1st, 2nd, 2nd, 4th, 5th, 5th; the 10-point staff member sees their own place as 7th with 10 points; a 0-point staff member sees "No points yet", with no rank or medal; no 0-point colleague is listed. | 42, 43, 44 | No (new) |
| AC-PTS-50 | Given it's 7 am Malaysia time on 1 January and points were granted in December, when a staff member opens the Leaderboard, then This month (January) shows no December points and All time still includes them. | 22, 52 | No (new) |
| AC-PTS-52 | Given at least three staff on the board with points in the period shown, when anyone opens the Leaderboard (This month or All time), then the top 3 show on a podium at the top, 2nd on the left, 1st in the middle, 3rd on the right; nobody with 0 points is on the podium. Shared ranks and fewer than three people: as the design specifies. | 42, 43, 56 | No (new) |
| AC-PTS-53 | Given staff on the board, A with a profile photo and B without, when anyone opens the Leaderboard, then A shows with A's photo and B with B's initial on B's colour, on the podium, in the list and in their own place. Given C is not shown to the viewer on any period they may open (not in the top 5, not themselves, or not on the board), when the viewer asks the server for C's photo, then it's refused. | 57, 58 | No (new) |
| AC-PTS-54 | Given a staff member on My Profile, then next to their photo it says the photo shows on the Ranking. | 59 | No (new) |
| AC-PTS-55 | Given a staff member with a profile photo whose Last Working Day has passed but who is still in This month's top 5, when anyone opens the Leaderboard, then they show with their initial on their colour, and asking the server for their photo is refused. | 58, 60 | No (new) |
| AC-PTS-56 | Given a staff member with one active redemption, when they open Rewards from Home, then they see, top to bottom: the balance card, the active rewards section, the switch reading "All rewards", "Past rewards", "Point history" in that order, and the All rewards tab chosen. | 61, 62, 64 | Yes: `rewardPages` “opens on All rewards with, top to bottom, the balance card, In progress and the switch…” |
| AC-PTS-57 | Given redemptions A "Requested", B "Being arranged", C "Received" and D "Cancelled", when the staff member opens Rewards, then the active rewards section lists A and B (newest redeemed first) and not C or D; Past rewards lists C and D and not A or B; All rewards lists neither A, B, C nor D, only catalogue rewards. | 63, 64, 65, 66 | Yes: `rewardPages` “lists only Requested and Being arranged rewards in In progress…” |
| AC-PTS-58 | Given the active rewards section shows A and B, when the staff member picks Past rewards, and then Point history, then A and B still show above the switch on both tabs. | 64 | Yes: `rewardPages` “keeps In progress above the switch on Past rewards and on Point history” |
| AC-PTS-59 | Given a staff member with no Requested or Being arranged redemptions (none at all, or only Received and Cancelled ones), when they open Rewards, then there is no active rewards section, no heading and no empty card for it, and the switch sits right under the balance card. | 64, 69 | Yes: `rewardPages` “shows no In progress section, heading or empty card…” |
| AC-PTS-60 | Given B is "Being arranged", when whole-school HR marks it Delivered and the staff member opens Rewards again, then B is no longer in the active rewards section and shows on Past rewards as "Received" with that day. | 63, 66 | Yes: `rewardPages` “moves a reward HR has delivered out of In progress and onto Past rewards as “Received”…” |
| AC-PTS-61 | *Changed 2026-12-16 (goal removed).* Given 200 points and active rewards costing 150 (in stock), 300 (in stock) and 100 (sold out), when the staff member opens All rewards, then it shows "can redeem" with the 150 reward, "save up for" with the 300 reward showing 100 more to go, and "sold out" with the 100 reward, and no "Saving for" or goal. | 65, 76 | Yes: `rewardPages` “lists what the balance covers now…”, “puts sold-out rewards in their own last group…”; “There is no reward goal” |
| AC-PTS-62 | Given the Rewards page, then the balance card has "How to earn" and no "Redeem rewards" or "See rewards" button; opening a reward on All rewards opens its page, where the owner can redeem; Back from it returns to Rewards with All rewards chosen. | 13, 62, 71 | Yes: `rewardPages` “has “How to earn” on the balance card and no “Redeem rewards”…” |
| AC-PTS-63 | Given the staff member is on Past rewards and opens a received reward, when they go back, then Rewards shows with Past rewards chosen. | 62 | Yes: `rewardPages` “comes back to Rewards on Past rewards after opening a received reward from it” |
| AC-PTS-64 | Given a 350-point redemption that whole-school HR cancelled with a reason, then on Past rewards it shows "Cancelled" with the day it was cancelled and that 350 pts were returned; its page shows the reason and not who cancelled it; Point history shows a "Redemption cancelled" row of +350; no RM figure shows anywhere. | 25, 30, 66, 67 | Yes: `rewardPages` “lists a cancelled reward greyed out…” (now on Past rewards), “shows its owner when it was cancelled, HR’s reason… never who cancelled it”, “shows the points that came back in Point history as “Redemption cancelled”, +100 in the neutral colour #334155…” |
| AC-PTS-65 | Given received rewards delivered on 3 December and 10 December (the earlier one redeemed later), when the staff member opens Past rewards, then the 10 December one is first. | 66 | Yes: `rewardPages` “lists past rewards newest first by the day they ended…” |
| AC-PTS-66 | Given a history of 12 rows including a grant, a deduction, a redemption, a redemption cancelled and points lapsed, when the staff member opens Point history, then all 12 can be seen, newest first, each with its word, day and + or − points. | 67 | Yes: `rewardPages` “shows every row newest first — a grant by its reason, then “Deduction”…” |
| AC-PTS-67 | Given a new staff member with no redemptions, no history, and a catalogue with active rewards, when they open Rewards, then there is no active rewards section, All rewards shows the catalogue, Past rewards says there are no past rewards yet, Point history says there are no points yet, and all three tabs can be picked. Given no active rewards in the catalogue, then All rewards says there are no rewards yet. | 61, 69 | Yes: `rewardPages` “shows someone new no In progress, the catalogue on All rewards…”, “says “No rewards to redeem yet.”…” |
| AC-PTS-68 | *Changed 2026-12-16.* Given a notification of a grant (or a deduction, or a correction or removal of a grant), when the staff member opens it, then Rewards opens with Point history chosen; given a notification that a reward was delivered (or cancelled), then that reward's own page opens, showing its voucher code and instructions (or the cancel reason); Back returns to where they opened the notification. | 68 | Yes: `notifications.logic` “opens your own requests, reports, appraisal and rewards — points you were given on Rewards’ Point history”, “…taken off… opening Rewards on Point history”, “…removed… opening Rewards on Point history”, “tells someone their reward was cancelled…”; `notifications.personal` “tells a teacher when they’re granted points…”, “…points are taken off…” and the two reward tests. The tap itself isn't tested |
| AC-PTS-70 | Given a grant of 30 that whole-school HR removes with a reason, when the staff member opens Point history, then there is no row for it and the balance and running balances are 30 lower; they were notified with the reason; whole-school HR sees the removal in the correction log. | 8, 36, 72 | No (new) |
| AC-PTS-71 | Given a grant of 30 corrected to 20, when the staff member, or a manager in their reporting line, opens Point history, then the row shows +20 and nothing shows the old 30; when whole-school HR or an admin looks, they may see it was 30. | 36, 73 | Server, Yes: `security.pointsRead` “shows a grant of 30 corrected to 20 as +20 only to the person and their Team Lead… (AC-PTS-71)”. Screen: not built (HR's screens come later) |
| AC-PTS-72 | ~~Given a goal set on a 300-point reward and 350 points, when the staff member redeems that reward, then the goal is still that reward and "Saving for" shows 50 of 300 pts.~~ **Removed 2026-12-16, user** ("remove the save for, no need the set goal feature, remove it"; BR-PTS-76). | — | — |
| AC-PTS-73 | Given a reward cancelled three years ago and one received three years ago, when the staff member opens Past rewards, then both are still listed. | 66, 75 | Yes: `rewardPages` “still lists a reward cancelled and one received three years ago” |
| AC-PTS-74 | Given a staff member opens Rewards and a reward's page (as owner, viewer or Settings preview), then there is no "Saving for", no goal progress, no "Goal" mark and no control to set or clear a goal; asking the server to set a goal is refused. Given goals saved before release, then after release none is shown or kept. | 76 | No (new) |
| AC-PTS-69 | Given whole-school HR (or a manager in the reporting line, an admin, or Settings → Preview teacher view) opens a staff member's Rewards, then the view-only band shows above the same layout: balance, that person's active rewards section (when they have any), the switch on All rewards; Redeem is off with the reason; a received reward with a voucher code shows no voucher code or instructions to them, but does to the owner. | 33, 34, 70 | Yes: `rewardPages` “shows a manager and the Settings preview the same page under the view-only band…” |
| AC-PTS-75 | Given the test tools are off (production), or the user isn't an admin, when someone asks to seed dummy points, then it's refused and nothing changes. | 77 | Yes: `hr.pointsDummy` “refuses anyone who isn’t an admin — HR and staff included — and writes nothing”, “answers “not found” on a server without the test tools (production), even for an admin, and writes nothing” |
| AC-PTS-76 | Given a staff member with real grants and an earlier dummy seed, when an admin seeds dummy points again, then the real rows are unchanged, the old dummy rows are gone, and no running balance is below zero (an "Opening points" grant is added where a real spend needs it). | 78, 80, 3 | Yes: `hr.pointsDummy` “replaces only its own rows on a second run…”, “adds “Opening points” before the first row…”; `pointsDummy.logic` “never leaves anyone below zero, whatever the draw” |
| AC-PTS-77 | Given current staff and rewards on offer, when an admin seeds twice on the same Malaysian day, then both runs give the same rows: grants last month and this month for everyone who hasn't left, no deduction or redemption that the person's points don't cover, and at most 4 redemptions each. | 79, 81 | Yes: `hr.pointsDummy` “gives points to everyone who hasn’t left…”, “makes four redemptions — in the wallet, pending, delivered and cancelled…”; `pointsDummy.logic` “makes at most four… one in each state…”, “never leaves anyone below zero, whatever the draw” |
| AC-PTS-78 | Given no current staff, when an admin seeds, then it's refused with "No current staff to give points to. Add staff first."; given staff but no rewards on offer, then grants are seeded and the result notes that no redemptions were made. | 82 | Yes: `hr.pointsDummy` “says there is nobody to give points to…”, “notes that no redemptions were made…” |
| AC-PTS-79 | Given a Pending redemption, when HR moves it to Pending again, then it's refused as already pending and nothing changes. Given a Delivered (or Cancelled) one, when HR tries to move or cancel it, then the refusal names who delivered (or cancelled) it and when. | 83 | Yes: `hr.pointsRedemptions` “refuses “moving” a reward to the state it’s already in…” and the four “Delivered and Cancelled are final” tests |
| AC-PTS-80 | Given whole-school HR whose account has a name, when they deliver a redemption, then its delivery day and time and their name are recorded; given an account with no name, then no name is recorded and never their email. The same for a cancel, with the reason. No staff page shows who did it. | 84, 66 | Yes: `hr.pointsRedemptions` “moves In wallet → Pending → Delivered…”, “cancels a 350-point Pending reward…”, “keeps no name at all — never the email…”; `rewardPages` “…never who cancelled it” |
| AC-PTS-81 | Given a Pending redemption that HR gave a voucher code and instructions, when HR cancels it, then the voucher code is cleared; the owner's page shows neither the code nor the instructions, and the server sends no code to anyone. | 85 | Yes: `hr.pointsRedemptions` “clears a voucher code HR typed before the cancel…”; `security.pointsRead` “clears a cancelled reward’s voucher code and never sends it…”, “never sends its owner the voucher code of a cancelled reward…”; `rewardPages` “shows no voucher code, Copy, … on a cancelled reward…” |
| AC-PTS-82 | Given a 100-point reward cancelled on 5 December with a reason, when the owner opens Rewards, then the reward shows a red "Cancelled" pill and "5 Dec · 100 pts back"; its page shows "Cancelled on 5 Dec.", the reason and "100 pts went back to your balance."; Point history shows the +100 "Redemption cancelled" row in the neutral colour, not green. When a manager in the owner's reporting line opens the same page, it reads "⟨the owner's name⟩'s balance". | 86, 87, 70 | Yes: `rewardPages` “lists a cancelled reward greyed out…” (now on Past rewards), “shows its owner when it was cancelled…”, “tells someone looking at another person’s reward…”, “shows the points that came back in Point history as “Redemption cancelled”, +100 in the neutral colour #334155…”, “is a red “Cancelled” pill with the ban icon”. The viewer's sight of the reason waits for Q18 |
| AC-PTS-83 | Given a reward delivered before release whose last change was on 3 December, when the release starts, then its delivery day is 3 December; a reward not delivered gets no delivery day. | 88 | Yes: `startup.pointsKinds` “lets a reward be cancelled and keeps who and when, and dates a reward delivered before then by its last change… (AC-PTS-83)” |
| AC-PTS-84 | Given a 100-point "Coffee voucher" redemption, when HR cancels it with a reason, then the owner is notified "Reward cancelled: Coffee voucher — 100 points back" with the reason as its text, and opening it opens that reward's page. Given the owner turned "Your rewards" off, then they aren't notified. | 68, 89 | Yes: `hr.pointsRedemptions` “cancels a reward still in the wallet the same way, telling the owner “Reward cancelled: Coffee voucher — 100 points back””, “still cancels and gives the points back, but tells nobody, when the owner turned “Your rewards” off”; `notifications.personal` “tells a teacher their reward was cancelled…”. The tap itself isn't tested |
| AC-PTS-85 | Given a cancel with a blank reason or one of 501 characters, then it's refused and nothing changes; with 500 characters it's accepted. | 25 | Yes: `hr.pointsRedemptions` “refuses a cancel with no reason, a blank one or one of 501 characters… (AC-PTS-85)”, “takes a reason of exactly 500 characters… (AC-PTS-85)” |
| AC-PTS-86 | Given two HR staff cancel the same redemption at the same moment (or one cancels while the other delivers it), then only one succeeds, the other is refused as already cancelled (or delivered), and the points come back at most once. | 14, 25 | Yes: `hr.pointsRedemptions` “gives the points back only once when two people cancel the same reward at the same moment”, “ends with one outcome when HR delivers and cancels the same reward at the same moment — never both” |
| AC-PTS-87 | Given a manager in staff member A's reporting line grants A 30 points, A redeems a 20-point reward, and whole-school HR cancels it, then the grant row keeps the manager's name, the "Redeemed" row A's own name and the "Redemption cancelled" row the HR person's name; no row keeps an email in its place. Given the one who grants has an account with no name, then the row keeps no name, never their email. Given HR corrects the grant, then the row still keeps the manager's name. | 90 | Yes (server): `security.pointsRead` “records the granter on a grant, the owner on a redemption…”, “records nothing as who granted a row when the granter’s account has no name…”, “sends the grant and correction replies with who wrote the row by name…” |
| AC-PTS-88 | Given A's history with a grant that has a note, when A reads their own history (also when A is whole-school HR or an admin), then no row says who wrote it, the note, or what it said before; when a manager in A's reporting line reads it, each row says who wrote it by name and shows the note, and no email is sent to anyone. | 91, 73 | Yes (server): `security.pointsRead` “shows the person why they got points but not who wrote the row…”, “shows whole-school HR and an admin nothing… on their own history…”. Screen: not built |
| AC-PTS-89 | Given history rows written before release, one by an account with a name, one by an account with no name, one whose email has no account, and dummy rows, when the release starts, then the first takes that account's name, the second and third stay with no name, and the dummy rows read "Dummy data". | 92 | Yes (server): `startup.pointsKinds` “names who wrote each history row on the first start…”, “on later starts, names only rows still without a name…”; `hr.pointsDummy` “names “Dummy data” as who wrote every dummy history row…” |
| AC-PTS-90 | Given a grant of 30 "Training" corrected to 20 and later to 25, when whole-school HR or an admin reads the history, then the row is +25 and says it was 30 "Training" (what it first said). Given a grant corrected from 30 to 20 and back to 30 with the same reason, then nothing says what it was before. Given a manager in the reporting line who isn't whole-school HR, then nothing says what it was before. | 73 | Yes (server): `security.pointsRead` “shows HR and an admin a grant of 30 “Training” corrected to 20 and then 25…”, “shows no “was” to HR for a row corrected back…”, “shows HR the first version of a row corrected twice…”; `points.logic` the `firstVersions` tests. Screen: not built |
| AC-PTS-91 | Given an old link to the Redeem rewards page (also from the Settings preview), when it's opened, then Rewards opens on All rewards (still as the preview); the balance card has "How to earn" on its first line and no Redeem button. Given a reward that is no longer on the list, when its page is opened, then it offers "Back to rewards", which returns to Rewards. | 61, 71 | Yes: `rewardPages` “sends the old Redeem rewards address to Rewards on All rewards…”; `rewardPagesBack` “on a reward that is gone, “Back to rewards” — never “Back to catalog”…” |
| AC-PTS-92 | Given 45 history rows, when the staff member opens Point history, then the newest 20 show; scrolling to the end shows the next 20, then the last 5. The same for 45 past rewards on Past rewards. | 66, 67 | Yes: `rewardPages` “shows the newest 20 of 45 history rows…”, “shows 45 past rewards the same way…” |
| AC-PTS-93 | Given the staff member picks Past rewards and then Point history, when they press Back, then they leave Rewards (picking a tab added no step); given a link that opens Rewards on Point history, then Point history is chosen. | 62, 68 | Yes: `rewardPages` “switches views in place — picking Past rewards and then Point history adds no step…”, “opens Point history from a link with ?view=history…” |

AC-PTS-15, 16, 43, 44 and 51 are in §15. The tester adds every criterion marked "No" before release; AC-PTS-14, 18, 21 and 32 fail
on the build as it is today.

## 8. Data, privacy and audit
- **Recorded:** each history row (grant, deduction, redemption, redemption cancelled, points lapsed) with who it's for,
  points, reason, note, who wrote it and its date. Who wrote it is kept twice: **by name** (shown to those in BR-PTS-91;
  none for a lapse, BR-PTS-90) and **by email**, kept on the server for the record and **never sent to any screen** (B8,
  2026-12-17); the correction log (BR-PTS-36); each redemption (reward copy with RM value,
  cost, code, state, voucher code, instructions, cancel reason, when and by whom it was delivered or cancelled: their name
  only, never their email, BR-PTS-84; a cancelled one's voucher code is cleared, BR-PTS-85); each reward's RM value; ~~each person's goal~~ (removed 2026-12-16, BR-PTS-76);
  when they last looked at their points.
- **Who sees it:** a staff member sees their own; a manager with "Grant points" or the HR module sees their team's,
  read-only; whole-school HR and admins see everyone's. The RM values and the correction log: whole-school HR and admins only.
  On a history row, the staff member never sees who wrote it, HR's note or what a corrected row said before; a manager in
  the line sees who wrote it (by name) and the note; only whole-school HR and admins also see what a corrected row first
  said (BR-PTS-73, 91). Nobody is sent the writer's email.
- **The Leaderboard** shows the names and points (this month's, and every point since the start on All time) of the top 5 (and each viewer
  their own place) to all staff. Leavers are never ranked on All time (BR-PTS-53). That is
  recognition data about named people shared with colleagues. Staff should be told about it in the staff privacy notice
  (PDPA 2010, notice and choice ⚠, to confirm with JPDP guidance). Showing only the top 5 keeps it small.
- **Staff photos on the Leaderboard (BR-PTS-57 to 59).** A staff photo is personal data. Staff uploaded it on My Profile for
  their own profile, not to be shown to colleagues, so showing it on the Leaderboard is a new use. Under the PDPA's notice
  and choice principle ⚠ (PDPA 2010; to confirm with JPDP guidance) staff should be told before it's shown (BR-PTS-59). **The user decided
  (2026-12-16, Q15) that staff can't opt out**, so there is notice but no choice: whether that meets the PDPA's choice
  duty for staff photos (for example, covered by the staff privacy notice or the employment terms) is ⚠ **to confirm with
  JPDP guidance** before production. Because there's no opt-out, **the school's staff privacy notice should say that staff
  photos show on the Ranking** (PDPA notice principle ⚠; the school's own action, §14 item 13). Each viewer may load only
  the photos of people the Leaderboard shows them, and never a leaver's photo (BR-PTS-58, 60; ADR 0038).
- **Audit:** who granted, deducted, redeemed, cancelled and corrected is recorded (by name, BR-PTS-84, 90; the correction
  log keeps who corrected); corrections keep the before and after.
- **Keep for:** if rewards are a taxable benefit (Q6), the grant and redemption records with their RM values back the year's
  EA form, and tax records are commonly kept 7 years ⚠ (LHDN, to confirm with the accountant).

## 9. Notifications and reports
| When | Who is told | Built? |
|---|---|---|
| Points granted | The staff member; opens Rewards on Point history (BR-PTS-68) | Yes; opens Point history since 2026-12-17 (not yet committed) |
| Points deducted | The staff member, with the reason (BR-PTS-35); opens Rewards on Point history | Server sends it, opening Point history (2026-12-17); no screen to deduct yet (§14 item 1) |
| A grant corrected or removed | The staff member, with the reason (BR-PTS-36); opens Rewards on Point history | Server sends it, opening Point history (2026-12-17); no screen to correct or remove yet (§14 item 1) |
| A reward redeemed | Every whole-school HR staff member except the one who redeemed (BR-PTS-24) | No; waits for HR's redemptions list |
| A reward delivered | The staff member ("Your rewards" setting); opens the reward's own page (BR-PTS-68) | Yes; the link to the reward's page built in B7 (2026-12-17, not yet committed) |
| A redemption cancelled | The staff member, "Reward cancelled: ⟨reward⟩ — ⟨N⟩ points back" with the reason ("Your rewards" setting; BR-PTS-25, 89) | Built in B7 (2026-12-17, not yet committed) |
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
| Someone wants to see last month's board | Not offered since 2026-12-16 (BR-PTS-18); last month only feeds This month's movement, climbers and team comparison |
| All time favours long service: a new joiner may never reach the top 5 | Only the top 5 and your own place are shown, so being low isn't seen by others (BR-PTS-42, 44); This month stays the default, where everyone starts at 0 each month. *Default, not asked* |
| A leaver with the most points ever | Not ranked on All time once their Last Working Day has passed (BR-PTS-53); their history is kept |
| Promoted past the third career step, or into Management | Drops off both boards, All time included; all their points stay in their history (BR-PTS-53) |
| Leaves and is later re-hired | If on the board again, All time counts every grant since the start, from before they left too (BR-PTS-52). *Default, not asked* |
| Nobody on the board has ever been granted a point | The All time list is empty; each viewer sees "No points yet" (BR-PTS-44) |
| A reward is redeemed and delivered the same day | It shows in the active rewards section until HR marks it Delivered, then only on Past rewards (BR-PTS-63) |
| A staff member has many rewards waiting at once | All are listed in the active rewards section, above the switch, newest first (BR-PTS-64); how a long list is kept short is the designer's call. *Default, not asked* |
| A redemption still waiting after the person's Last Working Day | Their points lapse (Point history shows "Points lapsed"); the redemption stays in the active rewards section, and on HR's list, until delivered or cancelled (BR-PTS-37, 64) |
| A cancellation after the points lapsed | Point history shows the "Redemption cancelled" row; what happens to those returned points is the lapse piece's rule (architect's plan: a matching "Points lapsed" row). *Default, not asked* |
| The person who wrote a history row has no name on their account | The row keeps no name, never their email (BR-PTS-90) |
| The person who wrote a row changes their name later, or leaves | The row keeps the name as it was when written (BR-PTS-90). *As built* |
| Whole-school HR or an admin looks at their own Point history | They see it as any staff member does: no writer, note or earlier version (BR-PTS-91, 73) |

## 12. Open questions
| # | Question | Options | Recommendation | Answer (date) |
|---|---|---|---|---|
| 6 | **Tax treatment of rewards — for the school's accountant.** The user's direction is set (in kind only, RM value on each reward, BR-PTS-26). Still to confirm: rewards with an RM value are likely a taxable benefit in kind (perquisite) under the Income Tax Act ⚠, with a possible exemption for service-excellence or productivity awards up to RM2,000 a year (LHDN Public Ruling on perquisites ⚠); whether an extra leave day has a value to report; what the accountant needs from KinderCore at year end (e.g. a list of delivered rewards' RM value per person) | The accountant confirms the EA-form treatment and what report they need | Confirm **before production**; record the accountant's answer and the date here. Doesn't block building | Waiting for the accountant |
| 11 | **May staff see a reward's face value in RM?** BR-PTS-30 and §10 say staff screens show no RM figure, but today's catalogue detail lines say "RM 15 value", "RM 500 electronics store". | a) Never: HR rewrites detail lines without RM (the RM value field stays HR-only); b) a reward's own description may name its face value ("RM15 coffee voucher"), since that is what the person gets; no computed RM total or points-to-RM rate anywhere | **b**: it's honest about the reward and isn't pay; staff can work out a rate either way. Doesn't change the build (the RM value field is HR-only either way); until answered, detail lines stay as HR types them | |
| 18 | **Who reads HR's reason for cancelling a reward?** (Raised by the designer, 2026-12-17.) BR-PTS-70 gives anyone viewing a staff member's Rewards (a manager in their reporting line, whole-school HR, an admin, the Settings preview) the same content as the owner, so as built they also read the cancel reason. But the agreed hint on HR's cancel dialog (not built yet) says only the staff member sees it. The two disagree; one must change. HR may write something personal in a reason (e.g. leaving, a disciplinary matter, a personal circumstance). | a) **Keep as built (the current default):** everyone who may view the person's rewards reads the reason; the cancel dialog's hint is reworded to say so ("The staff member and anyone who may view their rewards, such as their managers, see this reason"). No server change. b) **The owner, whole-school HR and admins only:** a manager in the reporting line sees "Cancelled on ⟨day⟩" and the points back, but not the reason; the hint says "The staff member and HR see this reason". A small server change, like the voucher code (BR-PTS-70). | **b**: the reason is written to the staff member; a manager doesn't need it to run the team, and keeping it to the person and HR is the PDPA habit of showing personal data only to those who need it ⚠ (PDPA 2010, to confirm with JPDP guidance). Until answered, the default **a** stands (built). Either way, the dialog's hint must say what is built. Doesn't block B7's commit; must be settled before the HR cancel screen is built | Default until answered: **a** (built 2026-12-17) |

### 12.1 Answered (2026-12-16)
| # | Question | Answer | Rules |
|---|---|---|---|
| 1 | Release without the HR screens? | **Default, not asked:** the grant screen and the redemptions list ship with the staff pages; HR is told of each redemption | BR-PTS-24, 38 |
| 2 | How much of the Leaderboard do staff see? | **User:** top 5 + your own place. Nobody else's 0 points or drop shown; equal points share a rank; no medals or movement at 0 | BR-PTS-42 to 45 |
| 3 | Who is on it? | **Default, not asked:** never a Management department; the page says who is included | BR-PTS-19, 47 |
| 4 | One board or per branch? | **Default, not asked:** one school-wide board | BR-PTS-48 |
| 5 | Who may grant? | **User:** a new "Grant points" access function, scoped to the reporting line; nobody grants to themselves, admins included. **User:** only the owner redeems, sets or clears a goal (goal removed 2026-12-16, Q17), or marks points seen; managers and HR view; the Settings preview is view-only | BR-PTS-4, 5, 31 to 34 |
| 6 | Tax and HR records | **Default, not asked:** in kind only, never cash, RM value per reward. Accountant still to confirm (§12) | BR-PTS-26 |
| 7 | Points when someone leaves | **Default, not asked:** lapse on the Last Working Day; undelivered rewards delivered first | BR-PTS-23, 37, 50 |
| 8 | Cancel a redemption? | **User:** whole-school HR cancels an undelivered one with a reason; points back; staff told | BR-PTS-14, 25, 39 |
| 9 | Made-up voucher codes | **Default, not asked:** none; HR types the code at delivery | BR-PTS-16 (removed), 40 |
| 10 | Earning rules and child safety | **Default, not asked:** never reward the absence of incidents, complaints or sick days; hint on the form | BR-PTS-27, 41 |
| 12 | Where do Rewards and the Leaderboard live? | **User, 2026-12-16 (first answer): Home tiles only**, both in "Pay & growth". **User, 2026-12-16 (changed): "make leaderboard in a tab".** The Leaderboard is a tab in the tab bar; Rewards stays a Home tile. **Default, not asked:** no Leaderboard tile on Home, so there's one way in (the designer is confirming). **User, 2026-12-16 (asked directly): the tab is labelled "Ranking"** ("Leaderboard" doesn't fit a fifth of the tab bar at 360 to 375 px); the page title stays "Leaderboard". Designer's call, following it: the desktop Navbar's staff link also reads "Ranking" | BR-PTS-28 to 30, 51, 55 |
| 13 | Which periods does the Leaderboard show? | **Before (as built, kept when the doc was agreed earlier on 2026-12-16):** This month and Last month. **User, 2026-12-16 (changed):** "ranking should only show this month and overall (total since beginning)". Last month can't be picked; it still feeds This month's comparisons. **User, 2026-12-16 (asked directly):** the period is called **"All time"**, not "Overall". **Default, not asked:** All time counts grants only (as corrected), like the month board; it ranks the people on the board today, never leavers or those who've moved off it; no movement or climbers on All time, and its team card is today's board's all-time total with no comparison; top 5 + own place, shared ranks and no one else's 0 unchanged for both | BR-PTS-18, 19, 42 to 46, 52 to 54 |
| 14 | How are the top places shown? | **Before:** a ranked list with medals for 1st to 3rd (as built). **User, 2026-12-16:** the top 3 on a **podium at the top**, arranged 2-1-3 (2nd left, 1st middle, 3rd right), as the first staff app had. Details left to the design (the designer is speccing it). **Default, not asked:** on both periods | BR-PTS-56 |
| 15 | Photos on the Leaderboard? | **Before:** names only; nobody could see another staff member's photo. **User, 2026-12-16:** "the leaderboard should use their profile picture"; no photo shows the initial on the person's colour. **Default, not asked:** a photo loads only for people shown to you on the board (pending the architect's ADR); My Profile tells staff it shows on the Ranking. **Asked 2026-12-16, "May staff keep their photo off the Leaderboard?"** (options: notice only, or notice plus a switch; the BA recommended the switch). **User, 2026-12-16:** "they cannot choose, must show the profile picture": no switch, no opt-out; the My Profile notice is information only | BR-PTS-57 to 59 |
| 16 | Which name shows on the Leaderboard? | **Before (default, not asked):** the display name only. **User, 2026-12-16:** "show the name they set as main name, and a small one below them is their real name". **Default, not asked:** with no display name, or one that matches the real name, just the one name | BR-PTS-49 |
| 17 | Where does "Saving for" (the goal) sit on the new Rewards page? | Options were: top of All rewards (BA's recommendation), above the switch, or inside the balance card (the designer's spec). **User, 2026-12-16:** "remove the save for, no need the set goal feature, remove it". The goal is removed altogether: no setting a goal, no "Saving for", no progress, no "Goal" mark | BR-PTS-17 (removed), 65, 74 (removed), 76 |
| — | Earlier working defaults | **Default, not asked:** deductions their own kind, off the board, staff told with the reason; corrections logged; display names; Malaysian months | BR-PTS-22, 35, 36, 49 |

## 13. Implementation notes (for developers)
- Server: `kindercore-backend/src/controllers/points.controller.ts`, `routes/points.routes.ts`. Access today:
  `selfOrTeam()` (read, own or team), `teamMember()` (grant), `wholeSchoolHr()` (rules, catalogue, correct or remove grants,
  all redemptions, move a redemption). ADRs: 0002 (access by roles), 0006 (manual grant, three states), 0007 (honest money).
- **What the agreed rules change in the build:**
  - "Grant points": a new entry in `constants/accessRoles.ts` `ACCESS_FUNCTIONS` (HR module) and on the built-in roles
    (BR-PTS-31, 32); the grant route checks it instead of the HR module alone. Self-grant check: `grantPoints` lets admins
    grant to themselves today (`isOwnTeacher && !isAdminRole`) — BR-PTS-5.
  - Goal removed (BR-PTS-76, 2026-12-16): the `goal` routes (PUT, DELETE), `TeacherRewardGoal` (`teacherRewardGoals` in
    `db/schema.ts`), the `goal` in the points reply and every goal control and card on the staff pages go; the architect
    plans it.
  - Owner only (BR-PTS-33): `redeem`, ~~`goal` (PUT, DELETE)~~ and `points/seen` use `selfOrTeam()` today, so managers, HR and
    admins can act for someone. The Settings preview links to the first staff member's live Rewards page
    (`PointsRewardsSettingsPage.tsx`, "Preview teacher view") — BR-PTS-34.
  - Ledger kinds: `PointsTransaction.kind` is `earned | redeemed`; deductions are negative `earned` rows today. New kinds are
    needed for deduction, redemption cancelled and points lapsed (BR-PTS-9, 18, 23, 25, 35). `computeBalance` counts every
    positive row as earned, so a cancellation refund would count as earned unless its kind is excluded. *(Stale by
    2026-12-17: `kind` is now `earned | redeemed | deducted | refunded | lapsed`; only `earned` is a grant. No code writes
    `lapsed` yet.)*
  - Correction log (BR-PTS-36): ~~nothing records the old amount today~~ *(stale by 2026-12-17)*: `PointsTransactionChange`
    (`pointsTransactionChanges` in `db/schema.ts`) records it, with who changed it by name; B8 reads its `corrected` rows
    for `was` (BR-PTS-73).
  - Redemption: ~~`RewardRedemption.status` has no `cancelled`; no cancel reason~~ (done in B7, below); no RM value. `PointsRewardItem` has no RM
    value (`sub` is the free-text detail line, Q11). On `dev` some redemptions carry made-up voucher codes
    (`redeemReward`, `/voucher|merch/i`) — BR-PTS-40.
  - Leaderboard (`getStandings`): `new Date()` (server clock) instead of Malaysia time (`todayISO` adds 8 hours itself;
    `KNOWN-DEBT.md`, "Malaysia time is worked out in more than one place"); ranks by position in the sorted list, not shared
    ranks; returns every eligible row down to 0 with movement, so the trimming to top 5 + own place must happen on the
    server, not only on screen (others' drops and 0s must not be sent); names by `teachers.name`, not `displayName`; "team
    total" adds every staff member's points; `entryTiers()` in `services/orgStructure.logic.ts` doesn't skip Management
    departments; `LEADERBOARD_ENTRY_TIERS = 3`.
  - Periods (BR-PTS-18, 52 to 54, changed 2026-12-16): the in-progress build (`services/pointsStandings.service.ts`,
    `points.controller.ts` `?period=current|previous`; `TeacherLeaderboardPage.tsx` segments "This month" / "Last month")
    offers Last month. It needs an All time period instead, ranked on the same figure as `lifetimeEarned` in
    `points.logic.ts`, with today's board as the people; the previous month is still needed for This month's movement,
    climbers and team comparison. The All time reply carries no movement, "New" or climbers.
  - Lapse (BR-PTS-23): needs a daily job or a check when the Last Working Day passes.
  - Notifications: grant, deduction, correction, delivery and (B7) cancellation exist (`notifyOwner`); the redemption
    notification to whole-school HR (BR-PTS-24) doesn't.
- **B7, cancelling (as built 2026-12-17, not yet committed):**
  - `POST /api/redemptions/:id/cancel` (`cancelRedemption`, `wholeSchoolHr()`), body `{ reason }` (`reasonField`,
    `REASON_MAX` = 500 in `services/points.logic.ts`). Own reward: 403. Delivered or cancelled: 409 with
    `deliveredByName` / `deliveredAt` or `cancelledByName` / `cancelledAt`. One transaction under the person's ledger lock,
    then the redemption's row lock; writes a `refunded` ledger row (label = the reward's name, `redemptionId` set) and clears
    `voucherCode`.
  - `PATCH /api/redemptions/:id` (`updateRedemption`): row-locked; own: 403; delivered or cancelled: 409 with who and when;
    same state: 409 ("already …"); backwards: 400. Delivered sets `deliveredAt`, `deliveredByName` (`nameOf(…, '')` or
    null, never the email) and `deliveredByUserId`.
  - `RewardRedemption` (`server.ts` migrations, `db/schema.ts`): status enum gains `cancelled`; new `cancelReason`
    (500), `cancelledAt`, `cancelledByName`, `cancelledByUserId`, `deliveredAt`, `deliveredByName`, `deliveredByUserId`,
    index `(status, redeemedDate)`. One-off backfill: delivered rows with no `deliveredAt` take `updatedAt` (BR-PTS-88).
  - `ownView` / `withoutUserIds` in `points.controller.ts`: the `…ByUserId` columns never leave the server; the voucher
    code goes only to the owner and to nobody once cancelled. The `…ByName` columns and `cancelReason` are sent to
    viewers too (Q18).
  - `services/notifications.logic.ts`: `myRewardCancelledMessage` (kind `MY_REWARD_DELIVERED`, "Your rewards"; body = the
    reason clipped to 300 characters, the full reason is on the reward's page); `myRewardMessage` now links
    `rewards/my/:id`.
  - Staff app: `constants/pointsMeta.ts` (`cancelled` pill, `refunded` = "Redemption cancelled"),
    `pages/TeacherRewardsPage.tsx` (row text, neutral refund colour), `pages/TeacherRedeemedRewardPage.tsx` (cancelled
    block), `pages/rewards/rewardsUi.tsx` (`cancelledDay`), `components/common/notificationGroups.ts`.
  - Dummy seed (`pointsDummy.logic.ts`, `pointsDummy.service.ts`): also makes Cancelled redemptions with their refund row
    (BR-PTS-79).
- **B8, who wrote each history row (as built 2026-12-17, not yet committed; server only):**
  - `PointsTransaction.createdByName` (VARCHAR 191, `db/schema.ts`, `server.ts` migration) next to `createdBy` (the email,
    kept, never sent). Written by `grantPoints` (the granter), `redeemReward` (the owner) and `cancelRedemption`
    (`cancelledByName`), each `nameOf(req.user.id, '') || null` (the account's `User.name`); the dummy seed writes
    `DUMMY_BY_NAME` ("Dummy data"). `changeAdjustment` (correct / remove) doesn't touch it. No lapse is written yet.
  - One-off backfill in `server.ts`: dummy rows (`createdBy = DUMMY_CREATED_BY`) take "Dummy data"; every other row with no
    name takes the `User.name` of the account with that email, looked up one email at a time (BR-PTS-92).
  - `listTransactions` (`points.controller.ts`) selects `ledgerColumns` (every column but `createdBy`); the grant and
    correct replies use the same columns. Owner (`isOwnTeacher`): `note`, `createdByName` and `was` set to null.
    Others: `createdByName` and `note` as stored; `was` from `firstVersions()` (`services/points.logic.ts`) over the
    `PointsTransactionChange` rows with `action = 'corrected'`, oldest first, only when `isWholeSchoolHr(req)` (new in
    `middlewares/teamAccess.middleware.ts`, the check behind `wholeSchoolHr()`); otherwise `was` is null.
  - Frontend type: `PointTransaction` in `api/points.ts` has `createdByName` and `was` (no `createdBy`). No screen reads them.
- **Not called by any screen on `dev`:** `grantPoints`, `updateTransaction`, `deleteTransaction`, `markPointsSeen`, and the
  server's `GET /api/redemptions`, `PATCH /api/redemptions/:id`. An HR grant wizard (`pages/hr/GrantPointsPage.tsx`,
  `components/settings/PointsGrantPanel.tsx`) and a redemptions page were built on the `teacher-view` branch (commits
  `d3a1cfb`, `803fcfa`, May–June 2026) and never merged. `ARCHITECTURE.md` ("HR Points tab") and ADR 0006 ("HR → the person's
  Points tab") describe a screen `dev` doesn't have. ADR 0006 also says "supervisor" grants; it's now the "Grant points"
  function (architect to update).
- Staff pages: `TeacherRewardsPage` (with `pages/rewards/RewardCatalogList.tsx`), `TeacherRewardDetailsPage`,
  `TeacherRedeemedRewardPage`, `TeacherEarnPointsPage`, `TeacherLeaderboardPage` (`TeacherRedeemCatalogPage` deleted
  2026-12-17; `/rewards/catalog` is `pages/rewards/RewardCatalogRedirect.tsx`); routes in `App.tsx` (`/teachers/:id/rewards…`, `/leaderboard`). Settings:
  `pages/settings/PointsRewardsSettingsPage.tsx`, `PointsRewardsAddPage.tsx` (earning-rule form, BR-PTS-41).
- Entry points: no link to Rewards or the Leaderboard on `dev`. `TeacherMobileNav.tsx` `TABS` leaves them out; the
  Leaderboard joins `TABS` (BR-PTS-28), Rewards doesn't (§15). `teacherNavMatch` lights a 'rewards' / 'leaderboard' tab, and
  `TeacherTopBar.tsx` `MAIN_PAGES` treats both as tabs, so neither has a back chevron: right for the Leaderboard, wrong for
  Rewards (BR-PTS-29). The Rewards tile goes in `pages/teacherHome/QuickActions.tsx` (group 'hr', "Pay & growth"). The tab
  stays hidden until release, like the pages (BR-PTS-38).
- Tests: `kindercore-backend/src/tests/integration/hr.points.test.ts`; none for the Leaderboard.
- Dummy points (§6.8, BR-PTS-77 to 82): `POST /api/points/seed-dummy`; `src/services/pointsDummy.logic.ts` and
  `pointsDummy.service.ts`; the button is on `kindercore-frontend/src/pages/TestToolsPage.tsx`. Gated like the other test
  tools: `authMiddleware`, `adminMiddleware`, `testEnvOnly` in `routes/points.routes.ts` (never on production).
- **Rewards page layout, as built 2026-12-17 (not yet committed):** `pages/TeacherRewardsPage.tsx`: `Balance` ("How to
  earn ›" link beside the figure) → `InProgress` (`isInProgress`: `redeemed` or `pending`; newest `redeemedDate` first) →
  `SegmentedControl` (All rewards · Past rewards · Point history) → the chosen view. The view is `?view=past|history`
  (`parseView` in `pages/rewards/rewardsViewer.ts`; none or anything else = All rewards), set with `replace: true` and
  keeping `preview=1`. All rewards = `RewardCatalogList`; Past rewards sorts by `endedAt` (`deliveredAt ?? cancelledAt ??
  updatedAt`, `rewardsUi.tsx`) and shows `deliveredDay` / `cancelledDay`; Point history = `fetchTransactions`, all rows,
  shown `PAGE` = 20 at a time with `LoadMoreSentinel` (Past rewards too). In progress and Past rewards share the
  `['points-redemptions', id]` query. `App.tsx`: `/teachers/:id/rewards/catalog` → `RewardCatalogRedirect` (replace,
  keeps `?preview=1`). `TeacherRewardDetailsPage`: Back is `useGoBack('/teachers/:id/rewards')`, the `?from=rewards` param
  is gone. `TeacherTopBar.tsx`: the `rewards/catalog` title is gone. `services/notifications.logic.ts`: `myPointsMessage`,
  `myPointsDeductedMessage`, `myPointsCorrectedMessage` (correction and removal) link to `rewards?view=history`.
- *Plan as written before the build (2026-12-16), kept for the record:* `pages/TeacherRewardsPage.tsx` then showed balance → Saving
  for → My rewards (all redemptions, any state) → Activity (latest 5, "Show all"). It needs: the active section (states
  `redeemed` and `pending`) above a three-way switch; All rewards = the grouped catalogue now on
  `pages/TeacherRedeemCatalogPage.tsx` (that list page and the balance card's "Redeem rewards" button go; the reward page
  `/rewards/catalog/:rewardId` stays); Past rewards = `delivered` and `cancelled` (`RewardRedemption.status` in
  `db/schema.ts` has no `cancelled` yet; added by B7 of the architect's server plan); Point history = the Activity list in
  full. Past rewards sorts by the day received or cancelled: `deliveredAt` / `cancelledAt` from B7 (old delivered rows
  backfilled from `updatedAt`); `listMyRewards` sorts by `redeemedDate` today. `STAFF_REWARD_STATUS` in
  `constants/pointsMeta.ts` needs a "Cancelled" word. The chosen tab must survive Back (BR-PTS-62), e.g. in the URL. Points
  notifications all link to `teacherPage(id, 'rewards')` in `services/notifications.logic.ts`; BR-PTS-68 needs points
  changes to link to `rewards?view=history` and a delivered or cancelled reward to `rewards/my/:id` (the designer's spec). `TeacherTopBar.tsx` titles `rewards/catalog` pages.

## 14. Before release
| # | Item | Kind | Blocks release? |
|---|---|---|---|
| 1 | Screen to grant, deduct, correct and remove points. *B8 (2026-12-17): the server now sends HR each history row's writer by name and what a corrected row first said, for this screen to show (BR-PTS-73, 90, 91).* | Missing screen | **Yes** (BR-PTS-38) |
| 2 | Redemptions list for whole-school HR (deliver, cancel, leaving flag) and the redemption notification. *Cancelling and the delivery rules are built on the server (B7, 2026-12-17); the screen, the leaving flag and the notification to HR aren't. The cancel dialog's hint waits for Q18.* | Missing screen + notification | **Yes** (BR-PTS-24, 37, 38) |
| 3 | Leaderboard: top 5 + own place, shared ranks, no others' drops or 0s, sent that way by the server; periods This month and All time, no Last month | Decided (Q2, Q13) | **Yes** |
| 4 | Leaderboard uses the server clock (UTC) | Bug (BR-PTS-22) | Yes, fix with the release |
| 5 | Management departments on the Leaderboard | Decided (Q3) | **Yes** |
| 6 | Correction log | Decided (BR-PTS-36) | Yes |
| 7 | "Grant points" function; admins can't self-grant; owner-only spending; view-only preview | Decided (Q5) | **Yes** |
| 8 | Made-up voucher codes stopped and cleared on undelivered redemptions | Decided (Q9) | Yes |
| 9 | Tax treatment of rewards (Q6) | Regulatory ⚠ | **Before production** |
| 10 | Rewards tile on Home and Leaderboard tab (§15) | Decided | **Yes** |
| 11 | The catalogue on the test and production databases may be empty, and existing rewards need an RM value; HR sets up rules and rewards first | Set-up | Before staff see it |
| 12 | Scheme terms (no cash value, lapse on leaving) written into the staff handbook or a notice, so staff know in advance; the staff privacy notice mentions the Leaderboard | School's own action, outside the app | Before production (recommended) |
| 13 | Staff photos on the Leaderboard: who may load whose photo (ADR 0038, BR-PTS-58, 60), the My Profile notice (BR-PTS-59; no opt-out, Q15); the staff privacy notice mentions photos; PDPA with no choice ⚠ to confirm with JPDP (§8) | Decided (Q15); ADR in progress; PDPA ⚠ | **Yes**; PDPA check before production |
| 14 | Rewards page layout: active rewards above the switch, All rewards / Past rewards / Point history (§6.7); "Cancelled" on Past rewards needs cancelling built (B7, built 2026-12-17). **Built 2026-12-17 (not yet committed); tests being written** | Decided (user, 2026-12-16); Q17 answered (goal removed) | **Yes** (with the staff pages); done once tested and committed |

## 15. Where Rewards and the Leaderboard live (decided)
**User, 2026-12-16 (changed the same day): "make leaderboard in a tab".** The Leaderboard is a **tab in the staff app's tab
bar**, next to Home, Timetable, Notices and Guides. **Rewards stays a tile in Home's "Pay & growth" group.** This replaces the
first answer, "Home tiles only", for the Leaderboard. **Default, not asked:** the Leaderboard has no Home tile, so the tab is the
one way in (the designer is confirming). Both still reach staff only at release (BR-PTS-38).

**User, 2026-12-16 (asked directly): the tab is labelled "Ranking".** "Leaderboard" doesn't fit a fifth of the tab bar on a
360 to 375 px phone. The page and its top-bar title stay "Leaderboard". In this document "the Leaderboard tab" means the tab
labelled "Ranking".

| ID | Rule | Source |
|---|---|---|
| BR-PTS-55 | The Leaderboard's tab in the staff app's tab bar is labelled **"Ranking"**. The page and its top-bar title read "Leaderboard". The staff link in the desktop Navbar also reads "Ranking" (with "Leaderboard" there, a full admin + staff Navbar folds into ☰ at 1440 px). | Tab label: user (2026-12-16, Q12); Navbar label: designer's call, following the user's label |
| BR-PTS-28 | Rewards opens from its own tile in Home's "Pay & growth" group; it isn't a tab. The Leaderboard is a tab in the tab bar. The Rewards tile and the Leaderboard tab show for every staff member (BR-PTS-47). | User (2026-12-16, changed the same day) |
| BR-PTS-29 | Rewards is a page opened from Home: it has a back chevron to where the person came from, and Home stays lit in the tab bar while it's open, as for My pay. The Leaderboard behaves like the other tabs: its own tab is lit while it's open, and it has no back chevron. | User (2026-12-16); house rule (back goes to where you came from) |
| BR-PTS-30 | Neither the Rewards tile, the Leaderboard tab, nor the pages behind them shows an RM figure. The Leaderboard isn't reached from My pay. *(Whether a reward's own description may name its face value: Q11.)* | BR-PTS-21; honest-money rule |
| BR-PTS-51 | Home has no Leaderboard tile. The tab is the one way in. | Default, not asked (2026-12-16); the designer is confirming |

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-PTS-15 | *Changed 2026-12-16.* Given a signed-in staff member after release, then the tab bar shows Home, Timetable, Notices, Guides (when they have the Operation module) and **Ranking**; "Pay & growth" on Home shows a Rewards tile and no Leaderboard tile. | 28, 51, 55 |
| AC-PTS-16 | Given they open Rewards from Home, then Home stays lit in the tab bar and Back returns to Home. | 29 |
| AC-PTS-43 | *Changed 2026-12-16.* Given they tap the Ranking tab, then the page opens titled "Leaderboard", with the Ranking tab lit and no back chevron. | 29, 55 |
| AC-PTS-44 | Given the screen to grant points or HR's redemptions list isn't released yet, then staff see no Ranking tab and no Rewards tile. | 38 |
| AC-PTS-51 | Given a signed-in staff member on a desktop screen after release, then the Navbar's link to the Leaderboard reads "Ranking", and a full admin + staff Navbar at 1440 px doesn't fold into ☰. | 55 |

For the designer: "Pay & growth" then has four tiles (My pay, My appraisal, My training, Rewards), one row on a phone. The
tab bar has five tabs for staff with the Operation module and four without. Where the Leaderboard sits in the bar is the
designer's call. The old note "no peer comparison or leaderboards" was about the Pay pages. It doesn't conflict as long as
the Leaderboard never shows money and isn't reached from Pay (BR-PTS-30).

## Change log
| Date | Change |
|---|---|
| 2026-12-16 | Written from the code (as built, v1.158.0 to v1.237.0) when the user asked to release it. Rules BR-PTS-1 to 22 as built, 23 to 27 proposed; AC-PTS-1 to 14; open questions 1 to 10; release problems §14. Same day: the user chose **Home tiles only** for Rewards and the Leaderboard (§15, BR-PTS-28 to 30, AC-PTS-15, 16). The tab bar doesn't change. |
| 2026-12-16 | **Agreed.** User's answers: Q2 top 5 + own place; Q5 a "Grant points" function, no self-grants for anyone, only the owner spends, view-only preview; Q8 HR cancels undelivered redemptions. The BA's recommendations for Q1, Q3, Q4, Q6, Q7, Q9, Q10 and the working defaults adopted as defaults, not asked. Changed BR-PTS-2, 4, 5, 8, 9, 11, 13 to 15, 17 to 19, 22; removed BR-PTS-16, replaced BR-PTS-20; BR-PTS-23 to 27 agreed; new BR-PTS-31 to 50. AC-PTS-1, 2, 4, 5, 7, 12, 13 changed; new AC-PTS-17 to 42. Open: Q6 (accountant, before production), new Q11 (RM face value on staff screens). |
| 2026-12-16 | **Leaderboard moved to a tab.** User: "make leaderboard in a tab"; Rewards stays a Home tile. Replaces "Home tiles only" for the Leaderboard. Changed §3, UC-PTS-6, BR-PTS-28 to 30, 38 (names the tile and tab), 47, AC-PTS-15, 16, 39, §12.1 (new row 12), §13, §14 item 10, §15. New BR-PTS-51 (no Home Leaderboard tile; default, not asked), AC-PTS-43, 44. |
| 2026-12-16 | **Leaderboard periods: This month and Overall** (Q13). User: "ranking should only show this month and overall (total since beginning)"; replaces This month / Last month. Last month can't be picked but still feeds This month's comparisons. Defaults, not asked: Overall counts grants only; ranks today's board, never leavers; no movement, "New" or climbers on Overall; team card is the all-time total with no comparison. Changed §1, §3, UC-PTS-6, BR-PTS-18, 19, 42, 44 to 46, AC-PTS-12, 37, 38, §8, §11, §12.1 (new row 13), §13, §14 item 3. New BR-PTS-52 to 54, AC-PTS-45 to 50. |
| 2026-12-16 | **Tab label and podium.** User (asked directly): the tab is labelled **"Ranking"**; the page title stays "Leaderboard"; the desktop Navbar's staff link also reads "Ranking" (designer's call). User: the **top 3 on a podium** at the top, 3-1-2, details left to the design (Q14). Changed UC-PTS-6, AC-PTS-15, 43, 44, §12.1 rows 12 and 14, §15. New BR-PTS-55, 56, AC-PTS-51, 52. |
| 2026-12-16 | **Profile photos on the Leaderboard.** User: "the leaderboard should use their profile picture"; no photo shows the initial on the person's colour. Defaults, not asked: a photo loads only for people shown to you on the board (architect's ADR pending); My Profile tells staff. New open Q15 (opt-out or notice only). Changed Status, §8, §12, §12.1 (row 15), §14. New BR-PTS-57 to 59, AC-PTS-53, 54. |
| 2026-12-16 | **Q15 answered.** User: "they cannot choose, must show the profile picture". No switch, no opt-out; the My Profile notice is information only. Closed Q15 (§12 to §12.1 row 15); changed Status, BR-PTS-57, 59, §8 (PDPA with no choice ⚠, to confirm with JPDP), §14 item 13. |
| 2026-12-16 | **Names on the Leaderboard.** User: "show the name they set as main name, and a small one below them is their real name". Default, not asked: one name when there's no display name or it matches the real name. Changed BR-PTS-49, AC-PTS-41; §12.1 new row 16. |
| 2026-12-16 | **ADR 0038 (board photos by a viewer-bound signed link).** BR-PTS-58 cites it (and a photo link works only for the person it was given to). New BR-PTS-60 (a leaver still on This month's board shows their initial, never their photo; default, not asked), AC-PTS-55. §8: the staff privacy notice should mention photos on the Ranking (PDPA notice ⚠). §14 item 13 cites the ADR. |
| 2026-12-16 | **Rewards page layout.** User: "in the rewards can show [All Rewards \| Passed Rewards \| Point History] below show active rewards"; chose layout 2, "just like 2 but below only show active or pending"; **corrected the same day**: All rewards is only the catalogue; active (Requested or Being arranged) redemptions sit in their own section under the balance card and above the switch, on every tab, hidden when there are none. Past rewards = Received and Cancelled; Point history = the whole ledger. Defaults, not asked: opens on All rewards every time; Back returns to the tab you came from; notifications open the tab they're about; no "Redeem rewards" button or separate catalogue list page; a cancelled reward shows the points returned and, on its page, HR's reason; the same layout, read-only, for anyone else viewing (voucher code for the owner only). New §6.7, BR-PTS-61 to 71, AC-PTS-56 to 69, open Q17 (where "Saving for" sits). Changed Status, UC-PTS-2, §11, §13, §14 (item 14). |
| 2026-12-16 | **"Overall" renamed "All time".** User (asked directly): the Leaderboard's second period is called "All time". Renamed throughout (§1, UC-PTS-6, BR-PTS-18, 19, 42, 44 to 46, 52 to 54, AC-PTS-12, 45 to 50, 52, §8, §11, §12.1 row 13, §13, §14, GLOSSARY, BACKLOG); the user's own quotes and earlier change-log rows keep their words. **Designer's questions on the Rewards page, answered as defaults, not asked:** Past rewards newest first by the day it ended (already BR-PTS-66); a removed grant leaves no row in the person's history (BR-PTS-72, as built); staff and managers see only a corrected grant's current amount (BR-PTS-73); redeeming the goal reward doesn't clear the goal (BR-PTS-74, as built); past rewards are kept for ever (BR-PTS-75). **BR-PTS-68 changed** to the designer's links: a delivered or cancelled reward's notification opens that reward's own page, not Past rewards. New AC-PTS-70 to 73; changed AC-PTS-68. Q17 stays open. |
| 2026-12-16 | **Reward goal removed (Q17 answered).** User: "remove the save for, no need the set goal feature, remove it". No setting a goal, no "Saving for" card or progress, no "Goal" mark. Removed BR-PTS-17, 74, AC-PTS-72 and the goal part of BR-PTS-65; changed the Status, Non-negotiables, §2, §3, BR-PTS-33, 34, 69, 70, AC-PTS-21, 22, 61, 67, 69, §8, §11 (two goal rows dropped), §12 (Q17 to §12.1), §13. New BR-PTS-76 (default, not asked: goals saved before release are deleted), AC-PTS-74. The catalogue's "save up for" group stays. |
| 2026-12-16 | **Wording fix.** The podium order is 2-1-3 (2nd left, 1st middle, 3rd right), as its own description and the built page say; "3-1-2" was a slip. Changed BR-PTS-56, §12.1 row 14 and BACKLOG FB-102. No rule changed. |
| 2026-12-17 | **As built: "Seed dummy points" test tool** (Settings → Test tools; admin only, dev and test sites only). Replaces earlier dummy rows only; grants last month and this month for everyone who hasn't left, a covered deduction for about one in six, up to 4 affordable redemptions (Redeemed, Pending, Delivered); an "Opening points" grant where a real spend would otherwise go below zero; the same set on the same day. New §6.8, BR-PTS-77 to 82, AC-PTS-75 to 78; §13 note. Built and reviewed, not yet committed. *(Committed later the same day, 321f8b9.)* |
| 2026-12-17 | **As built: B7, cancelling a reward** (server and staff pages; built and reviewed, not yet committed; no HR screen yet). Whole-school HR cancels a reward In wallet or Pending with a reason of up to 500 characters, never their own; the cost comes back as a "Redemption cancelled" row, never a grant; the voucher code is cleared. The owner is notified "Reward cancelled: ⟨reward⟩ — ⟨N⟩ points back" with the reason, under "Your rewards", opening the reward's page; the delivered notification now opens the reward's page too. Moves: Delivered and Cancelled final (HR told who and when), same state refused, backwards refused, never one's own; delivery keeps its day and the HR person's name (never their email). Staff pages: red "Cancelled" pill, "⟨day⟩ · ⟨N⟩ pts back", "Cancelled on ⟨day⟩." with the reason and "⟨N⟩ pts went back to your balance" (a viewer: "⟨name⟩'s balance"); the refund is neutral, not green, in Point history. Rewards delivered before B7 take their last change as their delivery day. New BR-PTS-83 to 89, AC-PTS-79 to 86; changed Status, UC-PTS-4, BR-PTS-14, 24 (not built: waits for HR's list), 25, 39, 66, 68 (both partly built), 79 (the dummy seed makes Cancelled ones too), AC-PTS-11, 28 to 30, 64, 68 (later the same day, the tester's test names replaced the "Tester to confirm" markers on these, on AC-PTS-79 to 86 and on the dummy-seed AC-PTS-76 to 78; AC-PTS-75 keeps its marker), §8, §9, §13, §14 items 2 and 14. **New open Q18** (designer): viewers read the cancel reason as built (BR-PTS-70), but the agreed HR cancel-dialog hint says only the owner sees it; the default stays as built. Not in B7: HR's notification of each redemption (BR-PTS-24), what staff see of who delivered or cancelled (B9). |
| 2026-12-17 | **As built: B8, who wrote each history row** (server built, screen not built; not yet committed). Each history row keeps who wrote it by name only: the granter for a grant or deduction, the owner for a redemption, the canceller for a refund, nobody for a lapse; never an email (the email stays on the server for the record, never sent). Rows written before release take the name of the account behind the stored email where there is one; dummy rows "Dummy data". The staff member never sees who wrote a row, the note or an earlier version; a manager in the line sees the name and the note; what a corrected row first said goes to whole-school HR and admins only (BR-PTS-73, AC-PTS-71). HR's screens that show it come later. New BR-PTS-90 to 92, AC-PTS-87 to 90; changed BR-PTS-6, 73, 79, AC-PTS-71, §8, §11, §13, §14 item 1. **As built: the staff Rewards page layout** (not yet committed; tests being written): balance card with "How to earn ›" on its first line and no Redeem button; "In progress · ⟨N⟩", hidden at 0; the switch All rewards · Past rewards · Point history, kept in the page address; Past rewards newest first by the day received or cancelled; Point history the whole ledger, 20 at a time as you scroll (Past rewards too); the Redeem rewards page is gone and its address opens Rewards; grant, deduction and correction or removal notifications open Rewards on Point history; a missing reward's page offers "Back to rewards". Changed §6.7 intro, UC-PTS-2, BR-PTS-61, 62, 64 to 71 ("Partly built" notes on 66 and 68 replaced), §9, §13, §14 item 14. New AC-PTS-91 to 93; AC-PTS-56 to 63, 65 to 67, 69, 73 and the new parts of 64 and 68 marked "Tester to confirm". **AC-PTS-75** filled in from `hr.pointsDummy`. Stale §13 notes on ledger kinds and the correction log marked. No agreed rule changed. Later the same day, the tester's test names replaced the "Tester to confirm" markers on AC-PTS-56 to 69, 71 (server; screen not built), 73, 82 and 87 to 93, all Yes. |
