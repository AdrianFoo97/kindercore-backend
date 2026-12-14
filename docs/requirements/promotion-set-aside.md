# Promotion set-aside — Requirements

- **Status:** **Agreed (2026-12-08), not built.** The user settled what it's for, when it's paid, when it's lost, who decides,
  who sees it and that it has no limit. Everything marked *Working default* is the BA's; the user may change it. No open
  question blocks building. **Not to go to production until the written terms are checked (§14).**
- **Owner (business):** the school's owner, with whole-school HR
- **Last updated:** 2026-12-08

> **Non-negotiables**
> - Until it's paid it's a **conditional bonus, not pay**. It's never called salary or wages, in the app or in letters, and
>   never added into a pay total (§14).
> - Staff see their own set-aside, and **the condition always shows beside the amount** (BR-PSA-35).
> - Nobody loses it **except by resigning or being dismissed for misconduct**, or by HR's recorded choice when they leave for a
>   reason the rules don't name (BR-PSA-18, 19).
> - Nobody who **already does the higher job** is put on one. They're promoted, or paid for the work now.
> - The app never starts one, pays one or takes one away by itself, and never changes a month already recorded.

## 1. Business context and goal
User, 2026-12-08: "i need another function which is to save money for a employee. e.g. if right now we have 1 supervisro. and
we only have 1 branch, if amother employee can promoted to supervisor, but right now only 1 supervisor is needed, the extra
salary will be saved". Then: "yes your understanging is correct, the 500 is saved for them. when we have vacancy for
supervisor, the money will slowly distribute to the supervisor e.g. may be 6 months".

**How it works.** Someone is good enough for the next position, but the school doesn't need another person in it yet. Each month
they wait, the extra pay they would have had is set aside for them. When a place opens and they're promoted, the school pays
it out in equal monthly parts, usually over 6 months, on top of their new pay.

**Why.** A small school has few senior places, and a good teacher with nowhere to go leaves. **Goal:** keep staff who are ready
until there's a place. Measure: how many people with a set-aside are still here a year later.

*Made-up example used throughout: a Senior teacher is paid RM 2,400 (position and level). A Supervisor starts at RM 2,900. The
gap is **RM 500 a month**. After 10 months of waiting, **RM 5,000** is set aside. Promoted, she's paid it over 6 months: five
of **RM 833.33** and a last one of **RM 833.35**.*

### 1.1 What the app has today (checked 2026-12-08)
| Needed | Today | Gap |
|---|---|---|
| **The next position** for a person | **Yes.** The career path: their department's positions by rank up to its head, then up the reporting line | None |
| **Who is ready for promotion** | **Partly, one person at a time.** The career page checks required missions and the 12-month appraisal average (75% or more). The third check, supervisor approval, is a placeholder that's never given, so **the app never calls anyone fully ready**. There's no list of who's ready | HR decides instead (BR-PSA-4); FB-2 later |
| **How many of a position each branch needs** | **No.** The app can only count who holds it at each branch | HR decides instead (BR-PSA-5) |
| **The pay gap** | **Yes.** Grow My Pay in the staff app works out "+RM x / month" for the next position | It isn't stored, and position pay has **no history** |
| **A balance or one-off payment for a person** | **No.** There are no payslips, leave records or one-off payments | All of it |
| **Why someone left** | **No.** Only a Last Working Day | HR says why, here (BR-PSA-39) |
| **The Talent matrix** box number | The school's standard for decisions (1 the best), but it feeds nothing by itself (`appraisal-analysis.md` BR-AA-37) | Stays so; HR may look at it. The owner ranks values above performance (2026-12-08, about the box order); no rule here is built on that |
| **Profit sharing and annual bonus** | Monthly pools, not counted in staff cost. A month pays only if costs stay within the target share of revenue | §11 |

## 2. Actors
| Actor | What they do here |
|---|---|
| Whole-school HR with "See pay & salaries", or an admin | Starts, pauses, stops, corrects and pays out a set-aside. In short, **HR** below |
| Those who see a person's pay ("See pay & salaries", for staff in their scope) | See that person's set-aside |
| Finance and Analysis (those who see staff cost) | See the totals |
| The staff member | Sees their own in My Pay, every month |

## 3. Scope
**In:** HR starts a set-aside for one person; the app adds the gap each month; payout by instalments after promotion; leaving;
corrections; the Set-aside section on the staff record's Salary tab; HR's list with totals; a card in the staff app's My Pay.
Full-time staff paid by position and level.

**Out / later:** the number of people needed per branch, and alerts when a place opens; starting by itself; part-time, hourly and
fixed-pay staff; postponing an instalment for unpaid leave, or holding one (BR-PSA-32, 33); feeding staff cost, profit or the pools; making the payment (the school pays through its own payroll and
records it here); a separate bank account (it's a figure in the app; having the cash is up to the school).

## 4. User stories
- As HR, I want to set money aside for someone ready but waiting, so that they have a reason to stay.
- As a staff member waiting for a place, I want to see each month what's been set aside and what it depends on.
- As the owner, I want to see how much is set aside in total, so that I can afford to pay it.
- As HR, I want every amount and change on record with a reason, so that I can explain it if someone disputes it.

## 5. Use cases
### UC-PSA-1 Start a set-aside
Actor: HR · Where: staff record → Salary
1. HR presses **Start set-aside**. The app shows the next position, the monthly gap, the readiness checks, and who holds that
   position now at each of the person's branches.
2. HR picks the start month and writes why the person is ready.
3. HR ticks all three: "There's no opening for this position", "They aren't already doing this job", "They've been given the
   written terms".
4. It's **Waiting**, and the person sees it in My Pay.

*Errors:* no next position, no gap, or a pay type not covered → Start is off, with the reason. A readiness check not met → a
warning only.

### UC-PSA-2 A month passes
After a month ends, the app records that month's amount for each Waiting set-aside. A promotion, another move or leaving
records its part month as soon as the last day of waiting has passed. HR's list and My Pay show it.

### UC-PSA-3 Promotion and payout
1. HR records the promotion in Career History, as today. Adding stops on its effective date, and HR's list says **Promoted: start
   the payout**.
2. HR presses **Start payout**. The number of months (6, from Settings) and the first month (the month after the promotion) are
   filled in and can be changed. The app shows every instalment and the total.
3. Each month HR pays the instalment with the salary and marks it **Paid**. After the last, the set-aside is **Paid in full**.

### UC-PSA-4 The person leaves
1. After the Last Working Day, HR's list says **Left: decide**.
2. HR picks why they left. Resigned or dismissed for misconduct: what's unpaid is lost. Redundancy, retirement, illness or
   death: it's paid in one payment. Anything else: HR chooses, with a reason.

## 6. Business rules
| ID | Rule | Source |
|---|---|---|
| **Starting** | | |
| BR-PSA-1 | A set-aside is started, changed and paid out only by whole-school HR with "See pay & salaries", or an admin, **person by person**. It never starts by itself. | **User, 2026-12-08** (HR, per person); access: working default |
| BR-PSA-2 | Nobody starts, changes or pays out **their own**. | Working default |
| BR-PSA-3 | It's for the **next position on the person's career path**, whatever it's called. No rule names a position. | As built (career path); `decisions/0002` |
| BR-PSA-4 | Before starting, HR sees the readiness checks the app really has (missions, appraisal average). One not met is a warning, not a block: **HR's decision, with a written reason, is the approval**. | User, 2026-12-08 (HR decides); warning: working default |
| BR-PSA-5 | HR confirms three things: **there's no opening**, **the person isn't already doing the job**, and **they've been given the written terms**. Start stays off until all are ticked. | Working default; §14 |
| BR-PSA-6 | It starts from this month or a later one, never a past one, and **the first month counts in full**. Starting again after it ended never counts a month twice: it begins after the month it ended in. | Working default; ADR 0032 |
| BR-PSA-7 | A person has one set-aside being built up at a time. Several people may wait for the same position; each has their own. | Working default |
| **The amount** | | |
| BR-PSA-8 | Monthly amount = **the higher position's basic pay at its starting level − the person's basic and level pay now**: the same sum as Grow My Pay. Allowances and Seniority wages are left out, because the person keeps them on promotion (BR-STAFF-43). *RM 2,900 − RM 2,400 = RM 500.* | User, 2026-12-08 ("the extra salary"); the sum as built |
| BR-PSA-9 | No gap (RM 0 or less) → it can't start. | Working default |
| BR-PSA-10 | Each month uses the pay in force at the end of **that month** (in the month of promotion or leaving, the last day of waiting) and is then **fixed**. A raise for the person makes later months smaller; a raise for the higher position makes them bigger; recorded months never change. If the gap closes, RM 0 is recorded and HR sees "No gap". | Working default |
| BR-PSA-11 | In a month the person is promoted or leaves, the amount is by calendar days: days waiting ÷ days in the month, to the sen. *Promoted 16 June: 15 of 30 days = RM 250.* | Working default; as profit sharing counts days |
| BR-PSA-12 | While waiting, paid leave (annual, sick, maternity, paternity) doesn't reduce it ⚠. For long unpaid leave HR pauses it; the app has no leave records. | Working default |
| BR-PSA-38 | **No limit** on how long it builds up or how much it reaches. | **User, 2026-12-08** (against the recommendation) |
| **Pausing and stopping** | | |
| BR-PSA-13 | While it's Waiting, HR may pause and resume it from a month, with a reason. Nothing is added while paused; the balance stays. | Working default |
| BR-PSA-14 | Adding stops by itself on the **effective date** of any change of position, or after the last working day. **Once the last day of waiting has passed, that spell is closed for good** and its part month recorded at once. Changing the date afterwards (a withdrawn departure, a deleted promotion) doesn't reopen it: HR starts adding again (BR-PSA-6), **the months in between aren't added**, and any amount that's wrong is fixed with a Correction (BR-PSA-26). A date changed before it passes leaves no trace. HR may also stop adding any time with a reason. A change of level doesn't stop it. **Stopping never loses the balance.** | Working default; closing: the architect, ADR 0032 |
| BR-PSA-15 | If an appraisal average drops below the pass mark, HR's list says "No longer meets the checks". Nothing pauses by itself. | Working default |
| BR-PSA-16 | If the opening goes to **someone else** (staff or a new hire), the others keep waiting and adding. If the person is **offered the place and declines**, or **moves down or sideways**, adding stops and the balance is kept for a later promotion. | Working default, following BR-PSA-18 |
| **Paying out** | | |
| BR-PSA-17 | It's paid out **after the person is promoted** to the position they waited for, or one above it, in **monthly instalments** on top of their new pay. HR may also start a payout at another time, with a reason. | **User, 2026-12-08** ("slowly distribute to the supervisor"); other times: working default |
| BR-PSA-28 | The number of months is **filled in from a school setting, 6 to start**, and HR may change it for each payout, 1 to 24 months. The setting is changed by those who set pay. | User, 2026-12-08 ("may be 6 months"); setting and range: working default |
| BR-PSA-29 | The first instalment is for the **month after the promotion** (filled in) or a later one. The payout can be started **from the promotion's effective date**. For a payout started at another time, the first instalment is for this month or a later one. | Working default; ADR 0032 |
| BR-PSA-30 | Instalments are **equal**, rounded down to the sen, and the **last takes what's left**, so they add up to exactly the balance. *RM 5,000 over 6 = 5 × RM 833.33 + RM 833.35.* | Working default |
| BR-PSA-31 | An instalment is **Due** on the last day of its month and **Paid** only when HR marks it, with the date. One not marked stays Due; it's never skipped or lost, and later ones don't move. | Working default |
| BR-PSA-32 | **Later (not in the first version).** For a **full calendar month of unpaid leave**, HR may postpone that instalment: it and those after it move one month later, with the total unchanged. Paid leave postpones nothing ⚠. Until then instalments fall due as usual. | Working default |
| BR-PSA-33 | Once a payout has started, **moving up, down or sideways doesn't change it**: the rest is still paid. **Later (not in the first version):** HR may hold instalments only while looking into misconduct ⚠, with a reason; they're then paid or lost (BR-PSA-18). | Working default |
| BR-PSA-34 | Once a payout has started, HR may pay the rest **sooner**, but not stretch it longer. A correction (BR-PSA-26) is spread over the instalments not yet paid, by BR-PSA-30. | Working default |
| BR-PSA-20 | Payments never add up to more than the balance. Marking one Paid sends no money. | Working default |
| **Leaving** | | |
| BR-PSA-18 | If the person **resigns** or is **dismissed for misconduct**, they lose whatever isn't paid, **including the rest of a payout part-way through**. | **User, 2026-12-08** ("No if they resign") |
| BR-PSA-19 | If they leave through **redundancy, retirement, illness or death**, all that's left is paid in one payment ⚠. For any other reason (e.g. a contract ending), HR chooses and says why. | **User, 2026-12-08**; one payment, other reasons: working default |
| BR-PSA-39 | Nothing is lost until **after the last working day, when HR records why they left**. Until then the balance and any instalments are unchanged. A resignation withdrawn **before** the last working day passes changes nothing; withdrawn after, the balance is kept but adding has ended (BR-PSA-14). Instalments due on or before the last working day are still paid. | Working default; ⚠ §14 |
| **Seeing it** | | |
| BR-PSA-21 | Someone else's set-aside is seen only by those who see their pay. Every look is written to the access log. | As built for pay |
| BR-PSA-22 | **The staff member sees their own in My Pay, every month**: the total set aside so far, the months, each month's amount, and the position. Only months that have ended, and the part month of a spell that has ended, straight away; nothing forecast. Never HR's reasons, and never who else is waiting. | **User, 2026-12-08** (against the recommendation); what's shown: working default |
| BR-PSA-35 | While waiting, the **condition shows right under the amount**, always, with no tap. In substance: "**Set aside, not paid yet.** If you're promoted to Supervisor, it's paid over several months. There's no set date for that. If you resign or are dismissed for misconduct, you lose what hasn't been paid." Paused or stopped: "Nothing is being added at the moment." Final words: the designer's, then the adviser's (§14). | Working default; `decisions/0007` |
| BR-PSA-36 | During a payout it shows what's **paid so far**, what's **still to come** and each instalment with its month, marked Paid or not. The resignation and misconduct condition stays until the last is paid. | Working default |
| BR-PSA-37 | It's **never added into Total Monthly Pay** or any other pay figure, and only instalments marked Paid are called paid. It's stated plainly: no countdowns, warnings or "don't lose it" wording. | `decisions/0007`; the user's rule for pay screens (May 2026: no loss framing) |
| BR-PSA-23 | HR's list shows each set-aside (person, position, since when, monthly amount, balance, status) with **what needs doing** first (Promoted: start the payout · Instalment due · Left: decide), and two totals: **added last month** and **balance not yet paid**. Those who see staff cost see the totals only. | Working default |
| BR-PSA-24 | It **isn't counted** in staff cost, profit, the profit-sharing pool or the annual bonus, while building up or when paid. The totals say "plus employer contributions when paid". | Working default; as profit sharing and bonus today |
| **Corrections and record** | | |
| BR-PSA-25 | The balance is always the sum of its entries, never typed, never below RM 0. | Working default |
| BR-PSA-26 | A mistake is fixed by a **new entry** (plus or minus, with a reason). No entry is edited or deleted. The person sees "Correction" and the amount. | Working default |
| BR-PSA-27 | Every entry (started, month added, paused, resumed, stopped, corrected, payout started, paid, lost; later also postponed and held) keeps who, when and why, and stays after the person leaves. | Working default; retention ⚠ §8 |

## 7. Acceptance criteria
| ID | Given / When / Then | Rules |
|---|---|---|
| AC-PSA-1 | **Given** HR without "See pay & salaries", a manager, or the person themselves (even whole-school HR or an admin), **when** they try to start, change or pay it out, **then** it's refused, on screen and by the server. | BR-PSA-1, 2 |
| AC-PSA-2 | **Given** pay of RM 2,400 and a next position at RM 2,900, with RM 150 of allowances, **then** the amount is RM 500. | BR-PSA-3, 8 |
| AC-PSA-3 | **Given** someone at the top of their path, or with no gap, or paid hourly, **then** Start is off and says why. | BR-PSA-3, 9 |
| AC-PSA-4 | **Given** one of the three confirmations isn't ticked, or no reason is written, **then** Start is off. **Given** missions aren't finished, **then** there's a warning and HR can still start. | BR-PSA-4, 5 |
| AC-PSA-5 | **Given** a start in March at RM 500, **when** their level pay rises by RM 60 from June, **then** March to May stay RM 500 each, and June on is RM 440. | BR-PSA-10 |
| AC-PSA-6 | **Given** someone promoted on 16 June, **then** from 16 June the RM 250 for June is recorded and shows in My Pay, adding has stopped, and HR's list says to start the payout. HR can start it that day, with July the first instalment. Nothing is paid by itself. | BR-PSA-11, 14, 17, 22, 29 |
| AC-PSA-7 | **Given** it's paused from July to August, **then** those months add nothing, the balance is unchanged, and My Pay says nothing is being added. | BR-PSA-13, 35 |
| AC-PSA-8 | **Given** two people waiting for one position, **when** one is promoted, **then** the other keeps adding. **When** someone declines the place, or moves down, **then** theirs stops adding and the balance is kept. | BR-PSA-7, 14, 16 |
| AC-PSA-9 | **Given** RM 5,000 and the setting at 6, **when** HR starts the payout, **then** 6 months is filled in, the first month is the one after the promotion, and the instalments are 5 × RM 833.33 and RM 833.35. An earlier month, 0 or 25 months is refused. | BR-PSA-28, 29, 30 |
| AC-PSA-10 | **Given** 2 of 6 instalments paid (RM 1,666.66), **when** they resign, their last working day passes before another is due, and HR records "Resigned", **then** the other RM 3,333.34 is lost, and every entry is still there. Before HR records it, nothing has changed. | BR-PSA-18, 27, 39 |
| AC-PSA-11 | **Given** someone waiting, **then** their My Pay shows RM 5,000, 10 months and the condition together on a phone with no tap, and Total Monthly Pay is the same as without it. Staff with none see no card. | BR-PSA-22, 35, 37 |
| AC-PSA-12 | **Given** a set-aside is started, grows and is paid, **then** staff cost, profit, the pools and Grow My Pay are the same as without it. | BR-PSA-24 |
| AC-PSA-13 | **Given** RM 5,000 waiting, **when** HR corrects it by −RM 100 with a reason, **then** both entries show and the balance is RM 4,900. During a payout with 4 instalments left, the RM 100 comes off those 4. A correction taking it below RM 0 is refused. | BR-PSA-25, 26, 34 |
| AC-PSA-14 | **Given** someone opens another person's set-aside or HR's list, **then** it's in the access log. A colleague, or a manager without pay access, gets nothing from the screen or the server. | BR-PSA-21 |
| AC-PSA-15 | **Given** the monthly recording runs twice, or was missed for two months, **then** each month is recorded exactly once. | BR-PSA-10 |
| AC-PSA-16 | **Given** an instalment for March that HR hasn't marked by 5 April, **then** it's still Due, April's is unchanged, and My Pay doesn't call March's paid. | BR-PSA-31, 37 |
| AC-PSA-17 | **Later, with BR-PSA-32.** **Given** a full month of unpaid leave in March, **when** HR postpones it, **then** March's instalment and all later ones move a month later and the total is the same. | BR-PSA-32 |
| AC-PSA-18 | **Given** a payout part-way, **when** they're promoted again, moved sideways or moved down, **then** the instalments carry on. **When** HR pays the rest at once, **then** it's Paid in full. HR can't make it longer. | BR-PSA-33, 34 |
| AC-PSA-19 | **Given** RM 3,333.34 left and the job ends through redundancy, **when** HR records it, **then** it's one payment of RM 3,333.34. For "another reason" HR must choose pay or not pay and say why. | BR-PSA-19 |
| AC-PSA-20 | **Given** a resignation date is entered and cleared **before it passes**, **then** the set-aside is as it was. **Given** it's cleared 2 months after it passed, **then** the balance is kept and nothing is added for those months; when HR starts adding again, it adds from then on. The same goes for a deleted promotion. | BR-PSA-6, 14, 39 |
| AC-PSA-21 | **Given** 5 years of waiting at RM 500, **then** it has reached RM 30,000 and is still adding. | BR-PSA-38 |

## 8. Data, privacy and audit
Recorded: the person, the position waited for, start month, reason, status, the entries and instalments, why they left. It's
**pay data**, and "ready but not promoted" is an opinion about a person: both are personal data under PDPA ⚠, so write reasons as
if the person will read them. Keep entries as long as payroll records (7 years ⚠). The staff change log (FB-8) isn't built, so
this keeps its own.

## 9. Notifications and reports
No notifications; My Pay is the place. Reports: BR-PSA-23. With only one person on it, the total **is** that person's figure,
which is why only those who see staff cost see it.

## 10. Non-functional needs
A handful of people at a time. Amounts to the sen. Months are Malaysia time. My Pay works at phone width.

## 11. Conflicts, risks and edge cases
**Where the user's answers pull against each other**

| Clash | What it means | How the rules handle it |
|---|---|---|
| **Seen every month × lost on resigning** | The more it looks like the person's own money, the harder it is to take away, for morale and in law | The condition always beside the amount (BR-PSA-35); written terms first (BR-PSA-5) |
| **Seen × real money only** (`decisions/0007`) | It's money that can still be lost, on a page that shows only real pay. A deliberate exception, by the user | Never in a pay total (BR-PSA-37); ADR 0031 |
| **Lost on resigning × no loss framing** on pay screens | The condition has to be visible, but not used as pressure | Stated plainly, once (BR-PSA-37) |
| **No limit × 6 months** | RM 500 for 5 years is RM 30,000: over 6 months, **RM 5,000 a month on top of pay** | HR may choose up to 24 months (BR-PSA-28); the total is always in view (BR-PSA-23) |
| **No limit × paid on retirement or redundancy** | Someone never promoted may still be owed everything at once. Closing a branch makes several due together | The total; the accountant (§14) |
| **No limit × not counted as a cost** (BR-PSA-24) | Profit sharing is worked out on a profit that ignores a growing bill | HR's and Finance's totals show the bill; revisit if it gets large |
| **Seen × the opening may go to someone else** | My Pay tells someone the school thinks they're ready. Choosing another person then needs explaining | "No set date" in the wording; they keep waiting (BR-PSA-16) |

**Others**
- **Counting it as a cost** has its own price: a month's pool pays only if costs stay within target, so one large payment could
  lose **everyone** that month's pool. Hence BR-PSA-24.
- **The P&L import** skips salary lines, so a payment booked under salaries never reaches the app's profit.
- **The gap can be small.** Level pay doesn't carry over, so someone at the top level gains least.
- **Only the pay gap.** A promotion also raises the person's share of profit sharing. That isn't set aside.
- **Who's in charge.** Someone "ready for Supervisor" mustn't slide into doing the job unofficially: children's safety needs a
  clear person in charge, and the law may treat it as the job (§14).
- **A promotion dated in the future** changes the person's current position in the app at once. The set-aside follows the
  effective date.
- **A date entered by mistake** (a promotion or last working day already past) ends the waiting at once. Undoing the date doesn't
  undo that: HR starts adding again, and corrects the amount for any month missed (BR-PSA-14).

## 12. Questions
None open. Those asked:

| # | Question | Recommended | Answer (user, 2026-12-08) |
|---|---|---|---|
| Q1 | What happens to the money? | Yearly bonus | **Saved until promoted, then paid slowly, e.g. 6 months** → BR-PSA-17, 28 |
| Q2 | If they leave first? | Lost on resigning or misconduct | **The same, part-way through the payout too** → BR-PSA-18, 19 |
| Q3 | Who decides? | HR, per person | **HR, per person** → BR-PSA-1, 4 |
| Q4 | Does the employee see it? | No | **Yes, every month in My Pay** → BR-PSA-22 |
| Q10 | A limit? | Yes, if it builds up until promotion | **No limit** → BR-PSA-38 |

Q5 to Q9 (cost, two people waiting, how much of the gap, pay types, payment month) became working defaults, or no longer apply.

## 13. Implementation notes (for developers)
- Readiness and next position: `getTeacherCareer` in `controllers/career-missions.controller.ts` (`overallReady` is always
  false; `supervisorApproval`, `safety` and `sopCompliance` are mocks, see `KNOWN-DEBT.md`); `careerLadder` / `nextOnLadder` in
  `services/orgStructure.logic.ts`; pass mark `APPRAISAL_PASS_THRESHOLD` in `services/appraisal.service.ts`.
- The gap is worked out in the **browser** today (`basicSalaryUplift`, `useCompensationData` in `TeacherCompensationPage.tsx`).
  This needs a server copy; a parity test keeps them in step.
- My Pay is `TeacherPayPage.tsx` (may be edited). `TeacherCompensationPage.tsx`, its data layer and the older
  `TeacherMyCompensation*` pages are **untouchable** (user, 2026-05-15), so the card needs its own endpoint, never
  `compensationData`.
- Point-in-time position and level: `CareerRecord` by `effectiveDate`, as in `payroll.service.ts`. `career.controller.ts` sets
  the current position from the newest record by **created** date (§11). `Position.basicSalary` and `LevelIncentive` have no
  history, so each month's amount must be stored.
- Design: ADR 0032 (append-only entries, money in whole sen, when a spell closes) and ADR 0031 (My Pay).
- Access: `wholeSchoolHr()` + `hrWithPay()` to change (career records use `payrollAccess()`, which also admits Finance and
  Analysis); `teamPay()` to read one person; self-only for My Pay, with no HR reasons in it; `payrollAccess()` for the totals.
  None of these keeps whole-school HR or an admin off **their own** record, so BR-PSA-2 needs its own check;
  `logSensitiveAccess('STAFF_PAY' | 'PAYROLL')`.
- Setting: the number of payout months, changed with `HR_PAY` (`settingKeyAccess.ts`). Any signed-in user can read settings.
- Holders per branch: `Teacher.branchIds` with the current position, current staff only.

## 14. Malaysian law and tax ⚠ (to confirm before production)
General knowledge, **not checked against a current source and not legal advice**. To confirm with the school's HR / employment
adviser, payroll provider and accountant; record the source and date here.

**The main risk is now stronger.** A sum worked out from salary, shown every month with no limit, and then taken away, looks a lot
like **wages earned and held back**. The weakest point is the **payout**: once someone is promoted they've met the condition, so
taking back unpaid instalments because they resign is the part most likely to be challenged. **Before production:** an adviser
checks the written terms, the My Pay wording and that rule.

| Topic | What we believe | What it means here | Confirm with |
|---|---|---|---|
| When wages must be paid | Employment Act 1955: a wage period is at most a month, and wages are due within 7 days after it ends (s.18, 19). Only listed deductions are allowed (s.24) | If it counts as wages, holding it is late payment and losing it is an unlawful deduction | JTKSM (Labour Department) / employment adviser |
| Does it count as wages? | "Wages" (s.2) covers cash payable for work done under the contract, and leaves out an **annual bonus**. Monthly amounts paid in instalments **aren't an annual bonus**, so that exception probably doesn't help | Terms in writing **before it starts**: a conditional bonus, no right to it until promoted, and when it's lost | Employment adviser |
| Losing it on resigning | A rule that costs someone a large sum for resigning may be challenged as a penalty (Contracts Act 1950 s.75). Someone pushed out may claim they didn't really resign | HR records why they left (BR-PSA-39). The larger the sum, the likelier a dispute | Employment adviser |
| Already doing the higher job | The employee can say they were underpaid for the work done, or claim constructive dismissal. Unequal treatment can be raised with the Labour Department (s.69F) | BR-PSA-5; promote or pay an acting allowance | Employment adviser |
| When the job ends | Wages earned are due at or soon after the end (s.20 to 22). If it's wages, it could also raise termination benefits, overtime and leave pay | BR-PSA-19, 39. On death, who may receive it is set by law | Employment adviser |
| Minimum wage | RM1,700 a month (`DOMAIN.md`; may have changed) | A set-aside never counts towards it | JTKSM |
| EPF, SOCSO, EIS | Monthly instalments paid with salary **probably count for all three** in the month paid. They may take someone over RM5,000, where the employer's EPF rate changes | Budget about 15% on top. If it were wages all along, contributions would have been due monthly | KWSP, PERKESO / payroll provider |
| PCB (income tax) | Taxed when received. Instalments spread the deduction | Tell the person before the first one | LHDN |
| The school's books | Likely to be paid, so a **liability** as it builds up; tax relief usually comes when it's paid | "Balance not yet paid" is the accountant's figure | Accountant / tax agent |

## Change log
| Date | Change |
|---|---|
| 2026-12-08 | First draft, from the user's request. |
| 2026-12-08 | **Agreed.** The user: saved until promoted, then paid out slowly (6 months to start); lost on resigning or misconduct, part-way through too; HR decides per person; staff see it monthly in My Pay; no limit. The yearly bonus is out. BR-PSA-28 to 39 and AC-PSA-16 to 21 added; BR-PSA-5, 13, 14, 16 to 20, 22 to 24, 26, 27 and most criteria rewritten; example now RM 500; clashes (§11) and the stronger legal risk (§14) recorded. |
| 2026-12-08 | From the architect's design (ADR 0032): once the last day of waiting has passed, the spell is closed for good and its part month recorded at once; undoing the date needs a restart, with any amount fixed by a Correction (BR-PSA-6, 14, 22, 29, 39; AC-PSA-6, 20; §11). Postponing and holding instalments left for later (BR-PSA-32, part of 33, AC-PSA-17). |
