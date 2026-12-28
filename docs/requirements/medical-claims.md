# Medical claims — Requirements

- **Status:** **Agreed 2026-12-23; built, on the test site since 2026-12-24 (v1.267.0), not in production** (FB-137). The test site still has the staff page and the two notifications; the HR-only change below is being built on dev, not committed. **Changed 2026-12-24 by the
  user: HR only** ("this should not shown in the staff app. the medical claim record is for hr used only"): staff see no
  claim, no own limit and nothing left, and get no notification (BR-MED-34 to 36). *Changed again 2026-12-24 (the user):* the Benefits & Perks card shows what they've used this
  period against **their** limit, and what's left, with no claim detail (BR-MED-38 to 41, Q9; superseding BR-MED-31). The user answered the main questions on 2026-12-23. The rest are the
  BA's defaults (marked "default, not asked") for the user to check on return. Open questions Q1 to Q5 and Q7 each have a
  working answer, so none blocks the build (Q6 is answered). Q1 (PDPA consent) and Q7 (the accountant) are ⚠ to confirm
  before production; Q2 (statutory examinations) ⚠ too.
- **Owner (business):** whoever holds "See pay & salaries" (by default the HR Director and Principal roles), and admins
- **Last updated:** 2026-12-24 (HR only: BR-MED-22, 23, 25 removed, BR-MED-34 to 37 added, the own limit on the staff
  record's Edit page. Earlier the same day, after code review: BR-MED-19, 26 reworded; BR-MED-32, 33, AC-MED-22 to 24 added)
- **Related:** `points-rewards.md` §6.17 (files on a request: the file limits followed here); `pay-pools.md` (the staff Pay
  hub; the "honest money only" rule for staff Pay screens); `staff-records.md` (Join Date, Last Working Day); backlog FB-137.

## 1. Business context and goal
The user, 2026-12-23: "for each staff, need a function to record ther medcal claim, there should be a limit set in setting,
either monthly, quarterly or yearly."

Staff see a clinic or a doctor, pay, and hand the receipt to HR. The school pays them back up to a limit. Today this is kept
outside KinderCore (paper or a spreadsheet). HR has to work out by hand how much of each person's limit is used, staff don't
know what's left, and nobody can see at a glance what is still to be paid.

The staff app's **Benefits & Perks** page also shows a "Medical benefit RM 50 / quarter" card. That figure is fixed in the
code, matches no setting, and is shown as locked until an appraisal score is reached (§14, conflict 1).

**Goal:** HR records every medical claim in one place. The system works out how much is approved against each person's limit
for the period, and HR marks each claim paid. *Changed 2026-12-24:* it is **for HR only**; staff see nothing of it in the
staff app (BR-MED-34).

**How we'll know it works:**
- HR never works out a remaining limit by hand: every claim shows how much was approved and why.
- ~~Every staff member can see what's left this period in two taps from Home, without asking HR.~~ (Removed 2026-12-24: HR only.)
- HR sees at once which approved claims are still to be paid, and the total.

## 2. Actors
| Actor | What they do here |
|---|---|
| **Medical claims holder:** anyone whose access roles include **"See pay & salaries"** (by default the built-in **HR Director** and **Principal** roles), for the staff they can see in HR; and admins | Records, edits and deletes claims; marks them paid or not paid; sets the school's limit and period in Settings, and a staff member's own limit on their staff record; sees every claim of the staff they can see |
| Staff member (a sign-in linked to a staff record) | *Changed 2026-12-24:* sees nothing of medical claims in the staff app, their own included, and is told nothing (BR-MED-34 to 36); only, on the Benefits & Perks card, what they've used this period against their limit and what's left (BR-MED-38 to 41). Hands receipts to HR outside the app. Records nothing |
| Anyone else (HR without "See pay & salaries", line managers, planners, Finance) | Sees no claim, no limit and no receipt |

## 3. Scope
**In:**
- one school-wide limit (an amount in RM) and one period (monthly, quarterly or yearly), in Settings;
- an optional own limit for a staff member, on their staff record's Edit page (BR-MED-37);
- recording a claim for a staff member, with an optional receipt (photo or PDF);
- working out the approved amount against what's left in the period ("pay up to the limit");
- marking a claim paid (paid separately, not through payroll), and undoing that;
- editing and deleting a claim before it's paid;
- HR's list of claims, with what's to pay;
- ~~the staff member's own claims and what's left, in the staff app;~~ (removed 2026-12-24)
- ~~a bell notification to the staff member when a claim is recorded and when it's paid;~~ (removed 2026-12-24)
- a history of every change (stored for all; shown only for a claim that still exists, BR-MED-26), and a log of every read
  by HR.

**Out / later (not asked for):**
- A screen for the history of limit changes and deleted claims (stored now; FB-140).
- Staff submitting claims themselves in the app (the user chose "HR records only").
- Paying claims through payroll, or showing them on the payslip (the user chose "Paid separately").
- Claims for family members (spouse, children).
- Panel clinics billing the school directly.
- Different limits by position or length of service (the user chose one limit with an override per staff member).
- Carrying an unused limit into the next period, or pro-rating it for someone who joins mid-period.
- Sick leave and medical certificates (there's no leave module).
- Sending paid claims to Finance → Operating costs, or an export.
- A deadline for handing in a receipt (Q4).
- *Removed 2026-12-24 (the user: HR only):* any staff-app view of claims, limits or what's left, and any notification to the
  staff member about a claim.

## 4. User stories
- As HR, I want to record a staff member's claim and have the system tell me how much of it is approved, so I never work out
  a remaining limit by hand.
- As HR, I want to see which approved claims are still to be paid, and mark them paid, so nobody is paid twice or forgotten.
- As HR, I want to give one staff member a different limit, so special cases don't need a second process.
- ~~As a staff member, I want to see my claims and what's left of my medical limit, so I know before I see a doctor.~~
  (Removed 2026-12-24: HR only.)
- As the owner, I want claims kept to the limit we set, so medical benefits stay within budget.

## 5. Use cases
### UC-MED-1 Set the limit
Actor: medical claims holder. Settings → HRMS → Compensation & Benefits → **Medical claims** (the place is the designer's).
1. They enter the limit in RM and choose the period: Monthly, Quarterly or Yearly (BR-MED-1, 2).
2. They save. The limit applies at once to every claim recorded from then on (BR-MED-6).
- *Alt:* an amount that isn't valid (0, negative, letters, more than 2 decimals) → Save stays off with the reason, and what was
  typed stays as typed.

### UC-MED-2 Give one staff member their own limit
Actor: medical claims holder, on the staff member's record → **Edit** (the one Edit page that now holds Personal and
Operations, with one Save; BR-MED-37). Only those with pay access see the field.
1. They switch on "Own limit" and enter an amount in RM (RM 0 allowed: not covered).
2. They save. That person's claims use it from then on, with the school's period (BR-MED-3).
- *Alt:* they switch it off → the school's limit applies again.

### UC-MED-3 Record a claim
Actor: medical claims holder. HR's Medical claims list (desktop; phone width must work), or the staff member's record.
1. They choose the staff member, then enter the date of the visit, the clinic, the amount claimed, and optionally the receipt
   (up to 3 photos or PDFs) and a note (BR-MED-8).
2. Before saving, the form shows how much will be approved: the amount, or what's left in the period if that's less, e.g.
   "RM 40.00 of RM 120.00 will be approved: limit reached." (BR-MED-11, 12).
3. They save. The claim is recorded as **To pay** (or **Nothing to pay** when RM 0 is approved). Nobody is notified
   (BR-MED-35).
- *Alt:* no limit is set in Settings → recording is off, with the reason (BR-MED-4).
- *Alt:* the visit date is in the future, before the person's Join Date or after their Last Working Day → Save stays off with
  the reason (BR-MED-9).
- *Alt:* the limit for that period is used up → it can still be saved; RM 0 is approved, "Nothing to pay: limit reached"
  (BR-MED-12).
- *Alt:* the answer to Record claim is lost and the holder presses it again → the claim is recorded once (BR-MED-33).

### UC-MED-4 Pay claims
Actor: medical claims holder.
1. They open the Medical claims list, filtered to **To pay**, with the total.
2. They pay the staff member outside KinderCore (bank transfer or cash), then mark the claim **Paid**, with the date paid
   (today by default) and an optional reference (BR-MED-16).
3. Nobody is notified (BR-MED-35); HR tells the staff member outside the app if it wants to.
- *Alt:* the date paid is before the visit date → Save stays off with "The date paid can’t be before the visit date."
  (BR-MED-32).
- *Alt:* marked paid by mistake → **Mark as not paid**, with a reason; it's To pay again (BR-MED-17).

### UC-MED-5 Change or delete a claim
Actor: medical claims holder.
1. On a claim that isn't paid, they change any field, or delete it after a confirmation (BR-MED-18, 19).
2. Saving an edit works out its approved amount again (BR-MED-13).
- *Alt:* the claim is paid → it can't be changed or deleted until it's marked as not paid.

### ~~UC-MED-6 See my claims~~
*Removed 2026-12-24.* The user: "this should not shown in the staff app. the medical claim record is for hr used only"
(BR-MED-34).

## 6. Business rules
| ID | Rule | Source |
|---|---|---|
| BR-MED-1 | **One school-wide limit.** The school sets one medical claim limit: an amount in RM, more than RM 0 and at most RM 99,999.99, in ringgit and sen. It applies to every staff member who has no own limit (BR-MED-3). | User (2026-12-23): "there should be a limit set in setting"; "One limit, override per staff". Range: default, not asked |
| BR-MED-2 | **One period: Monthly, Quarterly or Yearly.** The limit is for a **calendar** period in Malaysia time: a month (1st to last day), a quarter (January to March, April to June, July to September, October to December) or a year (1 January to 31 December). There is one period for the whole school, own limits included. | User (2026-12-23): "either monthly, quarterly or yearly". Calendar periods, not from each person's Join Date: default, not asked (Q1) |
| BR-MED-3 | **An own limit per staff member.** A staff member's record may carry an own limit, an amount in RM from RM 0 to RM 99,999.99. It replaces the school's limit for that person, with the school's period. RM 0 means nothing is approved (not covered). With no own limit, the school's applies. | User (2026-12-23): "One limit, override per staff". RM 0 and the school's period: default, not asked |
| BR-MED-4 | **No limit, no claims.** Until the school's limit is saved, claims can't be recorded: "Record a claim" is off, with the reason "Set the medical claim limit in Settings first." The server refuses a claim too. There's never an unlimited claim by default. | Default, not asked |
| BR-MED-5 | **Who sets limits.** Only medical claims holders (BR-MED-20) set the school's limit and period and a staff member's own limit. The server refuses anyone else. | User (2026-12-23): "HR with pay access" |
| BR-MED-6 | **Changing a limit or the period.** A change applies at once to every claim saved from then on, past periods included. It never changes an approved amount already recorded. When claims already recorded add up to more than the new limit, "left" shows RM 0.00, never a negative amount. A change of period (e.g. Quarterly to Yearly) counts every approved claim whose visit date falls in the new period. Example: Yearly RM 600 from July, with RM 300 approved for January to June visits, leaves RM 300. | Default, not asked: approved amounts never change by themselves (house rule) |
| BR-MED-7 | **Whose claim.** A claim is for one staff member, for their own treatment. It's recorded on their record, also after they've left. Placeholder teachers and sign-ins with no staff record have no claims. | Default, not asked (family members: out of scope) |
| BR-MED-8 | **What a claim holds.** **Date of visit** (required); **Clinic** (required, the clinic, hospital or pharmacy, up to 120 characters); **Amount claimed** (required, RM, more than RM 0, at most RM 99,999.99, 2 decimals); **Receipt** (optional; up to 3 files, each a photo (JPG, PNG, HEIC) or a PDF of at most 10 MB); **Note** (optional, up to 500 characters, shown to the staff member). There's **no field for a diagnosis, illness or medicine.** What's typed is kept as typed; anything invalid keeps Save off, with the reason. | Receipt optional: user (2026-12-23, "Optional"). Fields: the main session's list. No diagnosis: default, not asked (PDPA: collect the minimum, §8). File limits: as `points-rewards.md` BR-PTS-229 |
| BR-MED-9 | **When a visit can be.** The date of visit can't be after today (Malaysia), before the staff member's Join Date, or after their Last Working Day. The visit date, not the day it's recorded, decides the period. | Default, not asked |
| BR-MED-10 | **Used in a period** is the sum of the **approved** amounts of the person's claims (paid or not, not deleted) whose visit dates fall in that period. **Left** is the person's limit (own, else school) less used, never below RM 0.00. | Default, not asked |
| BR-MED-11 | **Pay up to the limit.** A claim's **approved amount** is the amount claimed, or what's left in the period of its visit date if that's less. A claim is never refused for being over the limit: it's accepted, and only what's left is approved. | User (2026-12-23): "Pay up to the limit" |
| BR-MED-12 | **Saying it.** Whenever less is approved than claimed, the claim says so on HR's screens (*changed 2026-12-24:* no longer to the staff member): "RM 40.00 of RM 120.00 approved: limit reached." When nothing is left: "RM 0.00 of RM 120.00 approved: limit reached.", and its status is **Nothing to pay**. Before saving, the form shows what will be approved (UC-MED-3). Wording: the designer's. | User (2026-12-23), the main session's example "RM 40 of RM 120 approved — limit reached" |
| BR-MED-13 | **An approved amount is fixed when the claim is saved.** It's worked out when the claim is recorded, and again when that claim is edited, counting every other claim in the period. It never changes by itself afterwards. Deleting or lowering one claim frees room for claims saved later, but doesn't raise a claim already recorded. To use the freed room, HR edits that claim and saves it again. | Default, not asked: an approved amount is a promise to the staff member, so it doesn't move under them |
| BR-MED-14 | **Two claims saved at once** for the same person and period never both use the same room: the second is worked out after the first. | Default, not asked |
| BR-MED-15 | **Statuses.** **To pay** (approved more than RM 0, not paid yet), **Paid**, and **Nothing to pay** (RM 0 approved; never marked paid). ~~In the staff app, To pay reads "To be paid".~~ (No staff-app screen since 2026-12-24.) | Default, not asked |
| BR-MED-16 | **Paid separately.** Medical claims are paid outside KinderCore's payroll: they never show on the payslip or in payroll, and no EPF, SOCSO, EIS or PCB is worked out on them. A holder marks a To pay claim **Paid**, with the **date paid** (today in Malaysia by default; not in the future) and an optional **reference** (up to 60 characters, e.g. a transfer number). | User (2026-12-23): "Paid separately". No statutory deductions ⚠: an employer's reimbursement of an employee's medical costs is generally not wages for EPF and is an exempt benefit for income tax (LHDN). To confirm with the accountant (§12) |
| BR-MED-17 | **Undoing Paid.** A holder may mark a paid claim **as not paid**, with a reason (required). It's To pay again. Both steps stay in its history. | Default, not asked |
| BR-MED-18 | **Editing.** A claim that isn't paid may be edited in full, the staff member excepted (to move a claim to someone else, delete it and record it again). A paid claim can't be edited. Mark it as not paid first. | Default, not asked |
| BR-MED-19 | **Deleting.** A claim that isn't paid may be deleted after a confirmation that names the person, date and amount. It leaves every total and list, and its receipts are removed. A short record is stored in the history: who deleted it, when, and the person, date and amounts. No screen shows deleted claims' records yet (BR-MED-26; FB-140). A paid claim can't be deleted. | Default, not asked. Stored now, shown later: the main session, 2026-12-24, after code review |
| BR-MED-20 | **Who records and sees claims.** Claims and limits come with the access function **"See pay & salaries"** (HR module), for the staff the holder can see in HR, and with admin access. By default that's the built-in HR Director and Principal roles. An admin gives it to or takes it from other roles in Settings → Access roles. The function's description says it covers medical claims (exact words: the designer's). Nobody records or changes their **own** claim, holders and admins included. The server enforces all of this. | User (2026-12-23): "HR with pay access". Not your own: default, not asked (as points, BR-PTS-4) |
| BR-MED-21 | **Nobody else sees them.** HR without "See pay & salaries", line managers, planners, Finance and Analysis see no claim, limit, amount or receipt, and the server sends none. Claims never feed appraisals, points, the Talent matrix or any staff ranking. | Default, not asked (PDPA: health data only to those who need it, §8) |
| BR-MED-22 | ~~**What the staff member sees.** In the staff app, only their own: what's left in the current period, their limit, and their claims.~~ **Removed 2026-12-24**, replaced by BR-MED-34. | User (2026-12-23); removed by the user, 2026-12-24 |
| BR-MED-23 | ~~**Where staff find it.** Under My Pay in the staff app.~~ **Removed 2026-12-24** (BR-MED-34). | Removed by the user, 2026-12-24 |
| BR-MED-24 | **HR's list.** Holders see a list of claims for the staff they can see, filtered by status (To pay first by default), staff member, branch and period of visit, with the total claimed, approved and to pay for what's shown. On a staff member's record, holders see that person's claims and what's left; the own limit is set on the record's Edit page (BR-MED-37). | Default, not asked; the Edit page: the main session, 2026-12-24 |
| BR-MED-25 | ~~**Telling the staff member.** A bell notification when a claim is recorded and when it's paid.~~ **Removed 2026-12-24**, replaced by BR-MED-35, 36. | Default (2026-12-23); removed by the user, 2026-12-24 |
| BR-MED-26 | **History.** Every claim keeps a record that can't be changed: who recorded it and when; each edit (who, when, before and after); Paid and Not paid (who, when, date paid, reference, reason); and deletion (BR-MED-19). Changes to the school's limit and period, and to any own limit, are recorded the same way. All of this is **stored** from the start. **Shown** in this version: only the history of a claim that still exists, to holders and admins (the claim's row menu → History). The history of limit and period changes and of deleted claims is stored but not shown on any screen yet (FB-140). The staff member never sees the history. | Default, not asked (money and health data: normal audit practice). Stored now, shown later: the main session, 2026-12-24, after code review |
| BR-MED-32 | **Paid on or after the visit.** The date paid can't be before the claim's date of visit. Save stays off with the reason "The date paid can’t be before the visit date.", and the server refuses it with the same words. | The main session, 2026-12-24, after code review |
| BR-MED-33 | **Recording is safe to retry.** If a holder presses Record claim again because the answer was lost (a dropped connection, a double press), the same claim isn't recorded twice: the retry returns the claim already recorded, with the same approved amount, and the staff member gets one notification, not two. Two different claims entered one after the other (even with the same date, clinic and amount) are both recorded. | The main session, 2026-12-24, after code review |
| BR-MED-34 | **HR only.** The staff app shows nothing of medical claims: no Medical claims page, no tile or line on My Pay or Home, and no claim, approved amount, status, receipt, or claim detail, the person's own included. *Changed 2026-12-24:* the one exception is the Benefits & Perks card, which shows their own **used, limit and left** for the current period (BR-MED-38 to 41), and no claim. Otherwise the server sends a staff member none of it about themselves. (A holder who is also a staff member sees other people's claims in HR, BR-MED-20, never their own in the staff app.) The staff page's old address opens My Pay. | User (2026-12-24): "this should not shown in the staff app. the medical claim record is for hr used only"; the old address: default |
| BR-MED-35 | **No notifications about claims.** Recording, editing, marking paid or not paid and deleting a claim notify nobody, the staff member included. The two kinds (claim recorded, claim paid) are gone from Settings → Notifications. | User (2026-12-24), as BR-MED-34 |
| BR-MED-36 | **Notifications already sent are removed.** Every stored "claim recorded" or "claim paid" notification is deleted from every bell, read or not, and never shown again. | The main session, from the user's decision (2026-12-24) |
| BR-MED-37 | **The own limit is set on the staff record's Edit page** (Personal and Operations together, with one Save), shown only to medical claims holders (BR-MED-20). It saves with the rest of the page. Without pay access the field isn't there, and the server refuses a change to it. | The main session, from the user's decision to merge Edit and Operations (2026-12-24) |
| BR-MED-27 | **Reads are logged.** Every time someone opens a claim list, a staff member's claims or a receipt, it's written to the sensitive-access log, as for pay records. (*Changed 2026-12-24:* staff can't open their own any more, so every read is a holder's.) | House rule (`DOMAIN.md` §5: log every read of pay records) |
| BR-MED-28 | **Receipts stay private.** Receipt files open only for the holders who may see that claim, signed in, never through a public link. (*Changed 2026-12-24:* not for the staff member.) | As notice attachments (`staff-noticeboard.md` BR-NB-27) |
| BR-MED-29 | **Leavers.** A leaver keeps their claims. Holders may still record a claim for a visit on or before their Last Working Day, and mark claims paid, after they've left. The leaver can't sign in, so sees nothing. | Default, not asked (receipts are often handed in late) |
| BR-MED-30 | **Kept for 7 years** after the end of the year the claim was paid, with its receipts and history ⚠, then removed. Deleted claims leave only BR-MED-19's record. | ⚠ Income Tax Act 1967 s.82 record keeping (7 years), LHDN: to confirm with the accountant. Removal job: later (§13) |
| BR-MED-31 | ~~**The Benefits & Perks card shows the school's limit.** The card shows the school's limit and period from Settings → Medical claims, e.g. "Up to RM 200.00 a quarter", never a person's own limit, nor any claim, used amount or what's left.~~ **Superseded 2026-12-24 by BR-MED-38 to 41** (the user: "here should show their utilization"). Still holds: never locked by an appraisal score, never the old hard-coded RM 50, no link to a claims page. | User (2026-12-24, Q8, then "no need" to the own limit); superseded by the user the same day |
| BR-MED-38 | **The card shows what they've used this period, against their limit.** The staff app's "Medical benefit" card on Benefits & Perks shows, for the person signed in: **used**, **their limit**, the **period** and **left**, with a thin bar, e.g. **"RM 120.00 used of RM 500.00 this quarter · RM 380.00 left"** ("this month" / "this year" with the school's period; exact words and the bar's look: the designer's). *Their limit* is their own limit when HR has set one, else the school's (BR-MED-3), with no word on which it is. *Used* and *left* are BR-MED-10's: the **approved** amounts (paid or still to pay) of their claims whose visit dates fall in the **current** period. | User (2026-12-24), on the card: "here should show their utilization. e.g. this quarter already use how much"; asked what to show: "Used + left, their limit" |
| BR-MED-39 | **Only the totals, never the claims.** The card shows no claim list, no visit dates, no clinics, no amounts per claim, no statuses, no receipts and no notes, and links to no claims page. A partly approved claim counts at its approved amount, not what was claimed; a Nothing to pay claim adds RM 0.00. The server sends the staff app only the four figures (used, limit, left, period), never a claim. | User (2026-12-24), as BR-MED-38 ("Used + left"); BR-MED-34 otherwise unchanged |
| BR-MED-40 | **The edge cases.** (1) **Used more than the limit** (after HR lowered a limit, BR-MED-6): "RM 300.00 used of RM 150.00 this quarter · RM 0.00 left", the bar full; never a negative left. (2) **Own limit RM 0.00** (not covered): the card says they aren't covered and shows no bar (words: the designer's). (3) **No school limit saved and no own limit:** the card shows no amount and no bar. (4) **Nothing used:** "RM 0.00 used of RM 500.00 this quarter · RM 500.00 left". (5) A new period starts at RM 0.00 used at midnight, Malaysia time; earlier periods are never shown. (6) A claim recorded, edited or deleted changes the card the next time it's opened; no notification is sent (BR-MED-35). (7) A **leaver** can't sign in, so sees nothing; someone with a Last Working Day still ahead sees the card as usual. | Default, not asked (BR-MED-6, 10; house rule: never a negative amount) |
| BR-MED-41 | **Only the person themselves.** The figures on the card are sent only to the staff member they're about. Anyone else who can open that person's staff app pages (a manager above them, HR without pay access) sees the card with no amount. Holders see the same figures in HR as today (BR-MED-24). The person reading their own figures isn't written to the sensitive-access log (as before, BR-MED-27). *Exception, 2026-12-28 (ADR 0067):* an admin's **View Staff App** window shows the card as the person sees it, read-only; each view is logged under the admin (`staff-records.md` BR-STAFF-56 to 58). | Default, not asked (PDPA: health-related data only to the person and those who need it, §8) |

## 7. Acceptance criteria
Made-up examples. Dates are Malaysia time.

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-MED-1 | Given no limit is saved, when a holder opens Medical claims, then "Record a claim" is off with "Set the medical claim limit in Settings first.", and a claim sent straight to the server is refused. | 4 |
| AC-MED-2 | Given a holder in Settings → Medical claims, when they type 0, -5, 12.345 or "abc", then Save is off with the reason and the text stays as typed. When they enter RM 200.00, Quarterly, and save, then it's saved and the history records who, when, and before and after. | 1, 2, 5, 26 |
| AC-MED-3 | Given Quarterly RM 200, staff member A with nothing claimed, when a holder records A's visit on 5 November 2026 for RM 120.00, then RM 120.00 is approved, status To pay, and nobody is notified (*changed 2026-12-24*). When a second visit on 20 December for RM 120.00 is recorded, then before saving the form shows RM 80.00 will be approved, and once saved the claim reads "RM 80.00 of RM 120.00 approved: limit reached." | 10, 11, 12, 35 |
| AC-MED-4 | Given A's limit for October to December 2026 is used up, when a claim for 28 December for RM 50.00 is recorded, then it's saved with RM 0.00 approved, "RM 0.00 of RM 50.00 approved: limit reached.", status Nothing to pay, and it can't be marked paid. When a claim for 3 January 2027 is recorded, then it counts in January to March 2027, with RM 200.00 left. | 2, 9, 12, 15 |
| AC-MED-5 | Given Monthly RM 100 and a claim for a visit on 31 January recorded on 3 February, then it counts in January, not February. Given Yearly, then a visit on 31 December 2026 counts in 2026 and one on 1 January 2027 in 2027. | 2, 9 |
| AC-MED-6 | Given staff member B with an own limit of RM 500 and the school's Quarterly RM 200, when a claim of RM 300 is recorded, then RM 300 is approved. Given C with an own limit of RM 0, then any claim for C is approved at RM 0.00, Nothing to pay. When B's own limit is switched off, then B's next claim uses RM 200 a quarter. | 3, 11 |
| AC-MED-7 | Given A's claims of RM 120 and RM 80 approved this quarter (limit RM 200), when the school's limit is lowered to RM 150, then both keep their approved amounts, and A's left reads RM 0.00, not -RM 50.00. When it's raised to RM 300, then the next claim for A this quarter may have up to RM 100 approved. Given Quarterly RM 200 with RM 300 approved for January to June visits, when the period is changed to Yearly RM 600 in July, then A has RM 300 left for 2026. | 6, 10, 13 |
| AC-MED-8 | Given A's RM 120 claim (To pay) and a later RM 120 claim with RM 80 approved, when the first is deleted, then the second still shows RM 80 approved. When a holder opens the second and saves it again, then RM 120 is approved. | 13, 19 |
| AC-MED-9 | Given a visit date tomorrow, before A's Join Date, or after A's Last Working Day, then Save is off with the reason, and the server refuses it too. | 9 |
| AC-MED-10 | Given a claim with no receipt, then it saves. Given a 4th file, a 12 MB file, or a Word document, then it's refused with the reason. Given a claim, then its form has no field for a diagnosis, illness or medicine. | 8 |
| AC-MED-11 | Given a To pay claim, when a holder marks it Paid with today's date and the reference "TRX123", then it's Paid, nobody is notified, and the history records it. Given a date paid in the future, then it can't be saved. When the holder marks it as not paid without a reason, then they can't; with a reason, it's To pay again, nobody is notified, and both steps are in its history. | 15, 16, 17, 26, 35 |
| AC-MED-12 | Given a Paid claim, when a holder tries to edit or delete it, by the screen or straight to the server, then it's refused until it's marked as not paid. Given a To pay claim, when it's deleted after the confirmation, then it leaves every total, its receipts are gone, and the history keeps who deleted it, when, and the person, date and amounts. | 18, 19, 26 |
| AC-MED-13 | Given a user holding only the built-in HR Manager role (no "See pay & salaries"), a Supervisor, a Team Lead above A, or a Finance Manager, when they look for A's claims, limit or receipts, by any screen or straight to the server, then they see none and the server sends none. Given the HR Director, the Principal or an admin, then they see and record them. Given a school-built role given "See pay & salaries", then its holder can too, for the staff they can see in HR. | 20, 21 |
| AC-MED-14 | Given the HR Director is also a staff member, when they try to record, edit or mark paid a claim for themselves, then it's refused. | 20 |
| AC-MED-15 | *Changed 2026-12-24.* Given A (no pay access) signed in on the staff app with claims recorded, then My Pay, Home and every other staff screen show no Medical claims tile, page, amount, limit or what's left. When A opens the old staff Medical claims address, then My Pay opens. When A asks the server for their own claims, what's left or a receipt, or for B's, then it's refused and nothing is sent. | 34, 28 |
| AC-MED-16 | Given a holder opens A's claims, or a receipt, then an entry is written to the sensitive-access log. | 27 |
| AC-MED-17 | Given a holder's Medical claims list, then it opens on To pay with the total to pay, and can be filtered by staff member, branch and period of visit; the totals follow the filter. | 24 |
| AC-MED-18 | Given A left on 30 November, when a holder records A's visit of 28 November in December, then it's saved and counts in A's limit; a visit of 2 December is refused. | 29, 9 |
| AC-MED-19 | Given a claim marked paid, then it doesn't appear in payroll or on A's payslip, and no EPF, SOCSO, EIS or PCB is worked out on it. | 16 |
| AC-MED-20 | ~~Given Settings → Medical claims holds RM 200.00, Quarterly, then the card reads "Up to RM 200.00 a quarter"; an own limit isn't shown.~~ **Superseded 2026-12-24 by AC-MED-29 to 34.** Still checked: the card isn't locked by an appraisal score, links to no claims page and never shows RM 50 / quarter. | 31 |
| AC-MED-21 | Given two holders record claims for A in the same quarter at the same moment, with RM 100 left, then the two approved amounts together are never more than RM 100. | 14 |
| AC-MED-22 | Given a To pay claim for a visit on 10 November 2026, when a holder marks it Paid with the date paid 9 November 2026, then Save is off with "The date paid can’t be before the visit date.", and the same request sent straight to the server is refused with those words. With 10 November 2026 (the visit day) it's saved. | 32, 16 |
| AC-MED-23 | Given a holder presses Record claim for A and the answer is lost, when the same submission is sent again, then A has one claim, not two, the retry returns that claim with the same approved amount, A's used amount counts it once, and nobody is notified. Given the holder then fills in the form again and records a second claim with the same date, clinic and amount, then it's recorded as a second claim. | 33, 10, 35 |
| AC-MED-24 | Given a school limit change, an own-limit change and a deleted claim, then each is stored in the history (who, when, before and after or the deleted claim's details), and no screen shows them in this version. Given a claim that still exists, when a holder or admin opens its row menu → History, then they see its history; the staff member can't. | 19, 26 |
| AC-MED-25 | Given A's bell holds "claim recorded" and "claim paid" notifications from before this change, read and unread, when the change is released, then they're gone from A's bell and its unread count, and never come back. Settings → Notifications lists neither kind. | 35, 36 |
| AC-MED-26 | Given a holder records, edits, marks paid, marks not paid or deletes A's claim, then nobody gets a notification, A included. | 35 |
| AC-MED-27 | Given a holder opens A's staff record → Edit, then the own limit is on that page and saves with its one Save. Given an HR user without "See pay & salaries" opens it, then the field isn't there, and a change to the own limit sent straight to the server is refused while the rest of the page saves. | 37, 5 |
| AC-MED-28 | ~~Given own limits of RM 500.00 and RM 0.00, then each card reads the school's "Up to RM 200.00 a quarter" and nothing about the own limit is sent.~~ **Superseded 2026-12-24 by AC-MED-29 to 34** (the user: the card shows their own limit, used and left). | 31, 3 |
| AC-MED-29 | Given the school's limit is RM 200.00, Quarterly, and A has an own limit of RM 500.00 with two claims this quarter approved at RM 80.00 (paid) and RM 40.00 (To pay), when A opens Benefits & Perks on 20 December 2026, then the Medical benefit card reads "RM 120.00 used of RM 500.00 this quarter · RM 380.00 left" (or the designer's words) with a bar about a quarter full, and says nothing about it being an own limit. A claim with a visit on 30 September 2026 doesn't count. | 38, 10, 3 |
| AC-MED-30 | Given B has no own limit (school RM 200.00, Quarterly) and three claims this quarter: RM 120.00 claimed and approved; RM 120.00 claimed, RM 80.00 approved (limit reached); RM 50.00 claimed, Nothing to pay, then B's card reads "RM 200.00 used of RM 200.00 this quarter · RM 0.00 left", the bar full (the approved amounts, not the RM 290.00 claimed). The card shows no claim, date, clinic, per-claim amount, status, receipt or note, and nothing the server sends B's staff app contains them. | 39, 10, 11, 12 |
| AC-MED-31 | Given A's limit is RM 500.00 with RM 300.00 used this quarter, when HR lowers A's own limit to RM 150.00, then A's card reads "RM 300.00 used of RM 150.00 this quarter · RM 0.00 left", the bar full, never a negative amount. | 40 (1), 6 |
| AC-MED-32 | Given C has an own limit of RM 0.00, then C's card says C isn't covered, with no bar. Given no school limit is saved and D has no own limit, then D's card shows no amount and no bar. Given E has used nothing, then it reads "RM 0.00 used of RM 200.00 this quarter · RM 200.00 left". | 40 (2) to (4) |
| AC-MED-33 | Given A used RM 120.00 in October to December 2026, when A opens the card on 1 January 2027, then it reads "RM 0.00 used of RM 500.00 this quarter". Given a holder records a claim for A, then A's card counts it next time it's opened and A gets no notification. Given A left on 30 November, then A can't sign in and sees nothing; given F's Last Working Day is 31 January 2027, then F sees the card as usual on 20 December. | 40 (5) to (7), 35 |
| AC-MED-34 | Given a manager above A, or HR without "See pay & salaries", opens A's Benefits & Perks, then the card shows no amount and the server sends none. Given A opens it, then A's read isn't in the sensitive-access log; given a holder opens A's claims in HR, then that read is logged as before. | 41, 27 |

## 8. Data, privacy and audit
- **Medical data is sensitive personal data.** Under the PDPA 2010, information about a person's physical or mental health is
  "sensitive personal data", which may be processed only with the person's explicit consent or under an exception, such as
  employment law duties ⚠ (s.4, s.40; to confirm with the user and JPDP / their adviser). The school's staff privacy notice
  and consent should cover medical claims before this goes live (§12 item 1).
- **Collect the minimum.** A claim holds the visit date, clinic, amounts, statuses, optional receipts and a note: no diagnosis,
  illness or medicine field (BR-MED-8). A receipt can still show a diagnosis or medicine, which is why it's optional, private
  and logged (BR-MED-27, 28).
- **The staff member sees** only their own totals for the current period on the Benefits & Perks card: used, limit and left (BR-MED-38 to 41; the user, 2026-12-24), never a claim.
- **Who sees it:** holders of "See pay & salaries" for the staff they can see in HR, and admins (BR-MED-20, 21). *Changed
  2026-12-24:* not the staff member, not even their own (BR-MED-34). Never in the staff app, staff-wide screens, the
  Planner, appraisals, points or analysis. A staff member may still ask HR for their data (PDPA access right ⚠, s.30; to
  confirm with JPDP guidance); HR answers outside the app.
- **Logged:** every change (BR-MED-26) and every read (BR-MED-27).
- **Kept:** 7 years after the year paid ⚠ (BR-MED-30), then removed with the receipts.
- **Money:** RM with sen; amounts in the database exact to the sen (no floating-point rounding).

## 9. Notifications and reports
- ~~Bell notifications to the staff member on Recorded and Paid.~~ *Changed 2026-12-24:* none; those already sent are
  removed (BR-MED-35, 36).
- HR's list with totals (BR-MED-24). No export and no Finance report in this version (out of scope).

## 10. Non-functional needs
- Every access rule is checked on the server; hiding a button is never the only guard.
- Phone width works for the staff screens and HR's list (house rule).
- Periods turn over at midnight Malaysia time.
- Volume: a few claims per staff member a month; 30 to 60 staff. No special performance need.

## 11. Edge cases
- **Join mid-period:** the full limit applies from the Join Date (not pro-rated; out of scope). Use an own limit for anyone
  who should get less, e.g. staff on probation, if the school's policy says so.
- **Several claims on one day** (doctor and pharmacy): separate claims, or one with both receipts. Both work.
- **A claim recorded for a past period** after the limit changed uses the limit as it is now (BR-MED-6).
- **Rehire as a new staff record:** a new record, with nothing used.
- **A staff record removed** (deleted from the staff list): its claims stay, read-only, for the retention period.
- **Part-time staff:** the same limit unless given an own limit.
- **Claim over RM 99,999.99:** refused as invalid (no real claim is that large).
- **Clinic typed differently** ("Klinik ABC", "ABC clinic"): free text; no clinic list in this version.

## 12. Open questions
| # | Question | Options | Recommendation | Answer |
|---|---|---|---|---|
| 1 | ⚠ **Consent for medical data.** Does the school's staff privacy notice / consent cover recording medical claims and receipts? (PDPA 2010: health data is sensitive personal data; explicit consent or an employment-law exception ⚠, to confirm with JPDP or your adviser.) | (a) Yes, it does. (b) Update the notice and ask staff to agree before go-live. | **(b)**, if you aren't sure: it's a short paragraph in the staff notice. | Open. **Before production.** Doesn't block the build |
| 2 | ⚠ **Statutory medical examinations.** Under the Employment Act 1955, where an employer appoints a doctor, the employer generally bears the cost of an examination for sick leave (s.60F, my understanding; to confirm with JTK or your HR adviser). Should such visits count against the limit? | (a) They count, like any claim. (b) HR records them with a tick "Not counted in the limit" (always approved in full). (c) They're kept outside this feature. | **(b)** if your schools appoint a clinic; otherwise (a). | Open. **Working answer: (a)** |
| 3 | **Calendar periods, or from each person's Join Date?** | (a) Calendar months / quarters / years (as built in this doc). (b) Each person's year from their Join Date. | **(a).** Simple to explain and to check, and the same for everyone. | Open. **Working answer: (a)** → BR-MED-2 |
| 4 | **A deadline for handing in a receipt?** e.g. within 30 days of the visit, or within the same period. | (a) None; HR decides. (b) A setting: a claim can't be recorded more than N days after the visit. | **(a)** for now. HR is the only one recording, so it can apply its own policy. | Open. **Working answer: (a)** |
| 5 | **Should staff be told on the bell?** | (a) Yes, on Recorded and Paid (default). (b) Only on Paid. (c) No bell. | **(a).** They see at once what was approved, including "limit reached". | **Answered (c), no bell:** the user, 2026-12-24, "this should not shown in the staff app. the medical claim record is for hr used only" → BR-MED-35 |
| 6 | **Who else may hold it?** Medical claims come with "See pay & salaries". An admin clerk who processes claims would then also see salaries. | (a) As answered: one function, pay and claims together. (b) A separate function "Medical claims" given by default to the same roles. | **(a)** as you chose. If you later want a clerk to handle claims without seeing salaries, (b) can be added without changing who has it today. | **(a) "HR with pay access"**: the user, 2026-12-23 → BR-MED-20 |
| 7 | **Accountant check** ⚠: medical reimbursements paid separately carry no EPF, SOCSO, EIS or PCB, and don't go on the EA form. (General understanding: medical treatment benefits are exempt for income tax, LHDN, and a reimbursement of medical costs isn't wages under the EPF Act; to confirm.) | Confirm · change | Confirm with your accountant before production. | Open. **Before production.** → BR-MED-16 |
| 8 | **The "Medical benefit" card on Benefits & Perks** (staff app, in production, today a hard-coded "RM 50 / quarter", locked by appraisal score). Now that claims are HR only, what should it say? | (a) No amount: "Medical claims are paid back up to a limit. Ask HR." (b) The person's real limit and period (own, else the school's), with no claims, no "left" and no link. (c) Remove the card | **(b)** if staff should know their benefit before seeing a doctor: it's a term of their package, not a claim record. **(a)** if you read "HR only" as covering the limit too. Never the hard-coded RM 50 | **Answered, the user, 2026-12-24:** "Make it editable under settings, the amount, the period e.g. per year/per month/per quarter or all"; asked whether that meant a new setting or the medical limit: "Card uses the medical limit"; asked whether someone with an own limit should see theirs instead: "no need". So the card shows **the school's** limit and period from Settings → Medical claims, never an own limit → BR-MED-31. **Superseded the same day (Q9)** |
| 9 | **What the card shows, again** (the user, 2026-12-24, on a screenshot of the card: "here should show their utilization. e.g. this quarter already use how much"). It changes two earlier answers: claims HR only, and the card showing only the school's limit | (a) Used and left against their limit (own, else the school's), totals only. (b) Used against the school's limit. (c) Keep the school's limit only | **(a)**: the only figures that are true for each person | **Answered (a), the user, 2026-12-24:** "Used + left, their limit". Supersedes BR-MED-31 and AC-MED-20, 28 and the "no need" answer → BR-MED-38 to 41 |

## 13. Implementation notes (for developers)
- Nothing exists today: no claim table, no setting (checked 2026-12-23). The only medical item is the hard-coded
  `medicalQuarterlyAllowance: 50` in `kindercore-frontend/src/pages/TeacherCompensationPage.tsx` (`benefitRules`), shown by
  `pages/teacherPay/benefits/benefitsCatalog.ts` as "Medical benefit … / quarter" in the Standard tier, which unlocks at
  the appraisal score `minimumAppraisalForEligibility` (BR-MED-31 replaces this). The Pay hub lists Benefits & Perks
  (`pages/TeacherPayPage.tsx`, `spokes`), where a Medical claims entry would sit (the designer's).
- Access: `HR_SEE_PAY` in `kindercore-backend/src/constants/accessRoles.ts` ("See pay & salaries"; held by built-in
  HR Director and, through every function, Principal). Its description is to mention medical claims (BR-MED-20).
- Settings: `pages/settings/settingsNav.ts`, group `compensation` (Compensation & Benefits), beside Payroll.
- Files: follow the private file storage used for points requests (`PointsRequestFile`, ADR 0054) and notices.
- Reads: `SensitiveAccessLog` (`logSensitiveAccess`).
- Removal after 7 years (BR-MED-30): a later job; record in `KNOWN-DEBT.md` if not built with the feature.
- New table: add a `dbTableNotes.ts` line; run `npm run arch:gen` (house rules).
- **HR only (2026-12-24), as found on dev:** the staff page `pages/medicalClaims/TeacherMyMedicalClaimsPage.tsx`, routed at
  `/teachers/:id/my-compensation/medical` (`App.tsx`), and the "Medical Claims" spoke on `pages/TeacherPayPage.tsx`
  (`fetchMyClaims`, `leftSummary`) are what BR-MED-34 removes; the server's own-claims read must go too, not only the screen.
  `notifications.logic.ts` already lists `MEDICAL_CLAIM_RECORDED`, `MEDICAL_CLAIM_PAID` as retired kinds (BR-MED-35, 36).
  The Benefits card is still the hard-coded `medicalQuarterlyAllowance: 50`; BR-MED-31 has it read the school's limit
  and period (the staff app needs only those two values, never claims or an own limit).
- **The own limit (BR-MED-37):** the staff record's tabs today are Personal, Operations, Career History, Strengths, Salary,
  Medical claims, Appraisals (`EditTeacherPage.tsx`, `SECTION_LABELS`); Personal and Operations merge into one Edit with one
  Save, and the own limit moves there from the Medical claims section.

## 14. Conflicts and risks found
1. **The Benefits & Perks card (in production).** It shows "Medical benefit RM 50 / quarter", fixed in the code, matching
   no setting, and as locked until the appraisal score reaches the Standard tier. Once limits are in Settings, it would
   promise staff an amount that isn't theirs. BR-MED-31 (Q8 answered): the card shows the school's limit and period from
   Settings, with no appraisal gate and no link. Same "honest money only" rule as the pool cards (`pay-pools.md`).
2. **Staff with "See pay & salaries" for their team only** (a school-built role) would see their team's medical claims.
   That's by design (the function's scope), but the school should know before giving it to a team-level role.
3. ~~**Own limits on the Benefits card.**~~ *Resolved 2026-12-24:* the card now shows each person's own limit, used and left (BR-MED-38), so nobody sees a figure that isn't theirs. *Before that:* the card showed the school's limit to everyone (the user's answer). Someone with an
   own limit sees a figure that isn't theirs: more than they get (an own limit of RM 0, "not covered", still reads "Up to
   RM 200.00 a quarter") or less. HR should tell those people directly. *Decided 2026-12-24:* the user, asked whether to show the own limit instead, said "no need"; the card stays the school's figure (BR-MED-31).

## Change log
| Date | Change |
|---|---|
| 2026-12-23 | **First version, Agreed (FB-137).** User (2026-12-23): "for each staff, need a function to record ther medcal claim, there should be a limit set in setting, either monthly, quarterly or yearly." The user's answers: HR records only; one limit with an override per staff member; pay up to the limit; paid separately; receipt optional; HR with pay access ("See pay & salaries"). BA defaults, not asked: calendar periods by visit date; no claims until a limit is set; approved amount fixed when saved; statuses To pay / Paid / Nothing to pay; edit and delete only before paid; Mark as not paid with a reason; no diagnosis field; bell on Recorded and Paid; history and read log; 7 years ⚠; leavers' late receipts allowed. BR-MED-1 to 31, AC-MED-1 to 21, Q1 to Q7. Conflict found: the hard-coded "Medical benefit RM 50 / quarter" card on Benefits & Perks (§14). |
| 2026-12-23 | BR-MED-15: in the staff app, To pay reads "To be paid" (the designer's wording); HR's screens keep "To pay". |
| 2026-12-24 | Decisions by the main session after code review (the user away: "do anything you think suitable"), for the user to check on return. **BR-MED-19, 26 reworded:** the history of limit and period changes, own-limit changes and deleted claims is stored, but no screen shows it yet; only a claim that still exists shows its history (row menu → History). Showing the rest is backlog FB-140. **New BR-MED-32:** the date paid can't be before the visit date ("The date paid can’t be before the visit date."). **New BR-MED-33:** recording a claim is safe to retry; a lost answer and a second press don't record it twice. **New AC-MED-22 to 24.** UC-MED-3, UC-MED-4 and scope updated. |
| 2026-12-24 | **HR only (the user):** "this should not shown in the staff app. the medical claim record is for hr used only". Removed BR-MED-22, 23, 25 and UC-MED-6; changed BR-MED-12, 15, 24, 27, 28, 31, goal, actors, scope, §8, §9; Q5 answered (c). **New BR-MED-34** (nothing in the staff app, the old address opens My Pay), **35** (no notifications), **36** (those already sent removed, the main session), **37** (the own limit on the staff record's merged Edit page, pay access only, the main session). AC-MED-3, 11, 15, 16, 18, 20, 23 changed; new AC-MED-25 to 27; new Q8 (the Benefits card). |
| 2026-12-24 | **Q8 answered (the user):** "Make it editable under settings, the amount, the period…", then "Card uses the medical limit". **BR-MED-31 rewritten:** the Benefits & Perks card shows the school's limit and period from Settings → Medical claims ("Up to RM 200.00 a quarter"), changes with the setting, never an own limit, claims, used or left; no amount while no limit is saved. AC-MED-20 rewritten; §14 risk 3 added (own limits see the school's figure). |
| 2026-12-24 | **Release status:** built, on the test site since 2026-12-24 (v1.267.0), not in production, with the staff page and notifications; the HR-only change is on dev only (checked against the test and production branches). |
| 2026-12-24 | **The Benefits card never shows an own limit (the user):** asked whether a person with an own limit should see it on the card, "no need". BR-MED-31 and Q8's answer record it; §14 risk 3 closed; new AC-MED-28. |
| 2026-12-24 | **The card shows their use (the user, superseding the school-limit card):** on a screenshot of the card, "here should show their utilization. e.g. this quarter already use how much"; asked, "Used + left, their limit" (Q9). **BR-MED-31, AC-MED-20 and AC-MED-28 superseded** (struck, kept for reference) with the "no need" answer. **New BR-MED-38** (used of their limit this period · left, with a bar; own limit else the school's), **39** (totals only, approved amounts, no claim detail), **40** (over the limit, own limit RM 0, none set, nothing used, a new period, changes, leavers), **41** (sent only to the person; not logged for them). BR-MED-34's exception, the actors, §8, §14 risk 3 and the status updated. New **AC-MED-29 to 34**. |
| 2026-12-28 | BR-MED-41: the one exception, an admin's View Staff App window shows the person's card, read-only and logged (`staff-records.md` §18, ADR 0067). |
