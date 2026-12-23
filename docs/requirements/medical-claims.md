# Medical claims — Requirements

- **Status:** **Agreed 2026-12-23, not built** (FB-137). The user answered the main questions on 2026-12-23. The rest are the
  BA's defaults (marked "default, not asked") for the user to check on return. Open questions Q1 to Q5 and Q7 each have a
  working answer, so none blocks the build (Q6 is answered). Q1 (PDPA consent) and Q7 (the accountant) are ⚠ to confirm
  before production; Q2 (statutory examinations) ⚠ too.
- **Owner (business):** whoever holds "See pay & salaries" (by default the HR Director and Principal roles), and admins
- **Last updated:** 2026-12-24 (decisions after code review: BR-MED-19, 26 reworded; BR-MED-32, 33 and AC-MED-22 to 24 added)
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
for the period, and HR marks each claim paid. Each staff member sees their own claims and what's left in the staff app.

**How we'll know it works:**
- HR never works out a remaining limit by hand: every claim shows how much was approved and why.
- Every staff member can see what's left this period in two taps from Home, without asking HR.
- HR sees at once which approved claims are still to be paid, and the total.

## 2. Actors
| Actor | What they do here |
|---|---|
| **Medical claims holder:** anyone whose access roles include **"See pay & salaries"** (by default the built-in **HR Director** and **Principal** roles), for the staff they can see in HR; and admins | Records, edits and deletes claims; marks them paid or not paid; sets the school's limit and period in Settings, and a staff member's own limit on their staff record; sees every claim of the staff they can see |
| Staff member (a sign-in linked to a staff record) | Sees their own claims, what was approved and paid, and what's left this period, in the staff app. Records nothing |
| Anyone else (HR without "See pay & salaries", line managers, planners, Finance) | Sees no claim, no limit and no receipt |

## 3. Scope
**In:**
- one school-wide limit (an amount in RM) and one period (monthly, quarterly or yearly), in Settings;
- an optional own limit for a staff member, on their staff record;
- recording a claim for a staff member, with an optional receipt (photo or PDF);
- working out the approved amount against what's left in the period ("pay up to the limit");
- marking a claim paid (paid separately, not through payroll), and undoing that;
- editing and deleting a claim before it's paid;
- HR's list of claims, with what's to pay;
- the staff member's own claims and what's left, in the staff app;
- a bell notification to the staff member when a claim is recorded and when it's paid;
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

## 4. User stories
- As HR, I want to record a staff member's claim and have the system tell me how much of it is approved, so I never work out
  a remaining limit by hand.
- As HR, I want to see which approved claims are still to be paid, and mark them paid, so nobody is paid twice or forgotten.
- As HR, I want to give one staff member a different limit, so special cases don't need a second process.
- As a staff member, I want to see my claims and what's left of my medical limit, so I know before I see a doctor.
- As the owner, I want claims kept to the limit we set, so medical benefits stay within budget.

## 5. Use cases
### UC-MED-1 Set the limit
Actor: medical claims holder. Settings → HRMS → Compensation & Benefits → **Medical claims** (the place is the designer's).
1. They enter the limit in RM and choose the period: Monthly, Quarterly or Yearly (BR-MED-1, 2).
2. They save. The limit applies at once to every claim recorded from then on (BR-MED-6).
- *Alt:* an amount that isn't valid (0, negative, letters, more than 2 decimals) → Save stays off with the reason, and what was
  typed stays as typed.

### UC-MED-2 Give one staff member their own limit
Actor: medical claims holder, on the staff member's record (where on the record is the designer's).
1. They switch on "Own limit" and enter an amount in RM (RM 0 allowed: not covered).
2. They save. That person's claims use it from then on, with the school's period (BR-MED-3).
- *Alt:* they switch it off → the school's limit applies again.

### UC-MED-3 Record a claim
Actor: medical claims holder. HR's Medical claims list (desktop; phone width must work), or the staff member's record.
1. They choose the staff member, then enter the date of the visit, the clinic, the amount claimed, and optionally the receipt
   (up to 3 photos or PDFs) and a note (BR-MED-8).
2. Before saving, the form shows how much will be approved: the amount, or what's left in the period if that's less, e.g.
   "RM 40.00 of RM 120.00 will be approved: limit reached." (BR-MED-11, 12).
3. They save. The claim is recorded as **To pay** (or **Nothing to pay** when RM 0 is approved). The staff member gets a bell
   notification (BR-MED-25).
- *Alt:* no limit is set in Settings → recording is off, with the reason (BR-MED-4).
- *Alt:* the visit date is in the future, before the person's Join Date or after their Last Working Day → Save stays off with
  the reason (BR-MED-9).
- *Alt:* the limit for that period is used up → it can still be saved; RM 0 is approved, "Nothing to pay: limit reached"
  (BR-MED-12).
- *Alt:* the answer to Record claim is lost and the holder presses it again → the claim is recorded once, and the staff
  member is told once (BR-MED-33).

### UC-MED-4 Pay claims
Actor: medical claims holder.
1. They open the Medical claims list, filtered to **To pay**, with the total.
2. They pay the staff member outside KinderCore (bank transfer or cash), then mark the claim **Paid**, with the date paid
   (today by default) and an optional reference (BR-MED-16).
3. The staff member gets a bell notification (BR-MED-25).
- *Alt:* the date paid is before the visit date → Save stays off with "The date paid can’t be before the visit date."
  (BR-MED-32).
- *Alt:* marked paid by mistake → **Mark as not paid**, with a reason; it's To pay again (BR-MED-17).

### UC-MED-5 Change or delete a claim
Actor: medical claims holder.
1. On a claim that isn't paid, they change any field, or delete it after a confirmation (BR-MED-18, 19).
2. Saving an edit works out its approved amount again (BR-MED-13).
- *Alt:* the claim is paid → it can't be changed or deleted until it's marked as not paid.

### UC-MED-6 See my claims
Actor: staff member. Staff app → My Pay → **Medical claims** (the place is the designer's).
1. They see what's left this period, e.g. "RM 80.00 left of RM 200.00, October to December 2026" (BR-MED-22).
2. Below, their claims, newest visit first: date of visit, clinic, claimed, approved, To pay / Paid (with the date) /
   Nothing to pay, and the note. They can open their own receipts.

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
| BR-MED-12 | **Saying it.** Whenever less is approved than claimed, the claim says so, for HR and for the staff member: "RM 40.00 of RM 120.00 approved: limit reached." When nothing is left: "RM 0.00 of RM 120.00 approved: limit reached.", and its status is **Nothing to pay**. Before saving, the form shows what will be approved (UC-MED-3). Wording: the designer's. | User (2026-12-23), the main session's example "RM 40 of RM 120 approved — limit reached" |
| BR-MED-13 | **An approved amount is fixed when the claim is saved.** It's worked out when the claim is recorded, and again when that claim is edited, counting every other claim in the period. It never changes by itself afterwards. Deleting or lowering one claim frees room for claims saved later, but doesn't raise a claim already recorded. To use the freed room, HR edits that claim and saves it again. | Default, not asked: an approved amount is a promise to the staff member, so it doesn't move under them |
| BR-MED-14 | **Two claims saved at once** for the same person and period never both use the same room: the second is worked out after the first. | Default, not asked |
| BR-MED-15 | **Statuses.** **To pay** (approved more than RM 0, not paid yet), **Paid**, and **Nothing to pay** (RM 0 approved; never marked paid). In the staff app, To pay reads **"To be paid"** (the designer's wording, 2026-12-23); HR's screens keep "To pay". | Default, not asked; staff-app wording: the designer's |
| BR-MED-16 | **Paid separately.** Medical claims are paid outside KinderCore's payroll: they never show on the payslip or in payroll, and no EPF, SOCSO, EIS or PCB is worked out on them. A holder marks a To pay claim **Paid**, with the **date paid** (today in Malaysia by default; not in the future) and an optional **reference** (up to 60 characters, e.g. a transfer number). | User (2026-12-23): "Paid separately". No statutory deductions ⚠: an employer's reimbursement of an employee's medical costs is generally not wages for EPF and is an exempt benefit for income tax (LHDN). To confirm with the accountant (§12) |
| BR-MED-17 | **Undoing Paid.** A holder may mark a paid claim **as not paid**, with a reason (required). It's To pay again. Both steps stay in its history. | Default, not asked |
| BR-MED-18 | **Editing.** A claim that isn't paid may be edited in full, the staff member excepted (to move a claim to someone else, delete it and record it again). A paid claim can't be edited. Mark it as not paid first. | Default, not asked |
| BR-MED-19 | **Deleting.** A claim that isn't paid may be deleted after a confirmation that names the person, date and amount. It leaves every total and list, and its receipts are removed. A short record is stored in the history: who deleted it, when, and the person, date and amounts. No screen shows deleted claims' records yet (BR-MED-26; FB-140). A paid claim can't be deleted. | Default, not asked. Stored now, shown later: the main session, 2026-12-24, after code review |
| BR-MED-20 | **Who records and sees claims.** Claims and limits come with the access function **"See pay & salaries"** (HR module), for the staff the holder can see in HR, and with admin access. By default that's the built-in HR Director and Principal roles. An admin gives it to or takes it from other roles in Settings → Access roles. The function's description says it covers medical claims (exact words: the designer's). Nobody records or changes their **own** claim, holders and admins included. The server enforces all of this. | User (2026-12-23): "HR with pay access". Not your own: default, not asked (as points, BR-PTS-4) |
| BR-MED-21 | **Nobody else sees them.** HR without "See pay & salaries", line managers, planners, Finance and Analysis see no claim, limit, amount or receipt, and the server sends none. Claims never feed appraisals, points, the Talent matrix or any staff ranking. | Default, not asked (PDPA: health data only to those who need it, §8) |
| BR-MED-22 | **What the staff member sees.** In the staff app, only their own: what's left in the current period with the period named (e.g. "RM 80.00 left of RM 200.00, October to December 2026"); their limit, with no word on whether it's their own or the school's; and their claims (date of visit, clinic, claimed, approved with BR-MED-12's words, status, date paid, note, and their receipts). They see neither the reference nor who recorded it. They see claims from every period, newest visit first. | User (2026-12-23): staff see their own claims and what's left. Details: default, not asked |
| BR-MED-23 | **Where staff find it.** Under **My Pay** in the staff app (exact place and look: the designer's). | Default, not asked; the user put pay items under Pay (2026-12-23, for the team pools) |
| BR-MED-24 | **HR's list.** Holders see a list of claims for the staff they can see, filtered by status (To pay first by default), staff member, branch and period of visit, with the total claimed, approved and to pay for what's shown. A staff member's record shows their own claims, what's left and their own limit. | Default, not asked |
| BR-MED-25 | **Telling the staff member.** When a claim is recorded, the staff member gets a bell notification with the date of visit and the amount approved ("Medical claim recorded: RM 40.00 of RM 120.00 approved."); when it's marked paid, "Medical claim paid: RM 40.00." Neither names the clinic. Each opens their Medical claims. It's its own kind in Settings → Notifications, which they may switch off. Edits, deletes and Mark as not paid send nothing. | Default, not asked |
| BR-MED-26 | **History.** Every claim keeps a record that can't be changed: who recorded it and when; each edit (who, when, before and after); Paid and Not paid (who, when, date paid, reference, reason); and deletion (BR-MED-19). Changes to the school's limit and period, and to any own limit, are recorded the same way. All of this is **stored** from the start. **Shown** in this version: only the history of a claim that still exists, to holders and admins (the claim's row menu → History). The history of limit and period changes and of deleted claims is stored but not shown on any screen yet (FB-140). The staff member never sees the history. | Default, not asked (money and health data: normal audit practice). Stored now, shown later: the main session, 2026-12-24, after code review |
| BR-MED-32 | **Paid on or after the visit.** The date paid can't be before the claim's date of visit. Save stays off with the reason "The date paid can’t be before the visit date.", and the server refuses it with the same words. | The main session, 2026-12-24, after code review |
| BR-MED-33 | **Recording is safe to retry.** If a holder presses Record claim again because the answer was lost (a dropped connection, a double press), the same claim isn't recorded twice: the retry returns the claim already recorded, with the same approved amount, and the staff member gets one notification, not two. Two different claims entered one after the other (even with the same date, clinic and amount) are both recorded. | The main session, 2026-12-24, after code review |
| BR-MED-27 | **Reads are logged.** Every time someone other than the staff member opens a claim list, a staff member's claims or a receipt, it's written to the sensitive-access log, as for pay records. | House rule (`DOMAIN.md` §5: log every read of pay records) |
| BR-MED-28 | **Receipts stay private.** Receipt files open only for the staff member and the holders who may see that claim, signed in, never through a public link. | As notice attachments (`staff-noticeboard.md` BR-NB-27) |
| BR-MED-29 | **Leavers.** A leaver keeps their claims. Holders may still record a claim for a visit on or before their Last Working Day, and mark claims paid, after they've left. The leaver can't sign in, so sees nothing. | Default, not asked (receipts are often handed in late) |
| BR-MED-30 | **Kept for 7 years** after the end of the year the claim was paid, with its receipts and history ⚠, then removed. Deleted claims leave only BR-MED-19's record. | ⚠ Income Tax Act 1967 s.82 record keeping (7 years), LHDN: to confirm with the accountant. Removal job: later (§13) |
| BR-MED-31 | **The Benefits & Perks card tells the truth.** The staff app's "Medical benefit" card shows the person's real limit and period from BR-MED-1 to 3 and links to their Medical claims. It's never shown as locked by an appraisal score, because no score is a condition here. Until it does, it shows no amount. | House rule for staff Pay screens ("honest money only"); the user's one-limit answer (2026-12-23). §14 conflict 1 |

## 7. Acceptance criteria
Made-up examples. Dates are Malaysia time.

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-MED-1 | Given no limit is saved, when a holder opens Medical claims, then "Record a claim" is off with "Set the medical claim limit in Settings first.", and a claim sent straight to the server is refused. | 4 |
| AC-MED-2 | Given a holder in Settings → Medical claims, when they type 0, -5, 12.345 or "abc", then Save is off with the reason and the text stays as typed. When they enter RM 200.00, Quarterly, and save, then it's saved and the history records who, when, and before and after. | 1, 2, 5, 26 |
| AC-MED-3 | Given Quarterly RM 200, staff member A with nothing claimed, when a holder records A's visit on 5 November 2026 for RM 120.00, then RM 120.00 is approved, status To pay, and A is told "Medical claim recorded: RM 120.00 of RM 120.00 approved." (or the designer's words). When a second visit on 20 December for RM 120.00 is recorded, then before saving the form shows RM 80.00 will be approved, and once saved the claim reads "RM 80.00 of RM 120.00 approved: limit reached." | 10, 11, 12, 25 |
| AC-MED-4 | Given A's limit for October to December 2026 is used up, when a claim for 28 December for RM 50.00 is recorded, then it's saved with RM 0.00 approved, "RM 0.00 of RM 50.00 approved: limit reached.", status Nothing to pay, and it can't be marked paid. When a claim for 3 January 2027 is recorded, then it counts in January to March 2027, with RM 200.00 left. | 2, 9, 12, 15 |
| AC-MED-5 | Given Monthly RM 100 and a claim for a visit on 31 January recorded on 3 February, then it counts in January, not February. Given Yearly, then a visit on 31 December 2026 counts in 2026 and one on 1 January 2027 in 2027. | 2, 9 |
| AC-MED-6 | Given staff member B with an own limit of RM 500 and the school's Quarterly RM 200, when a claim of RM 300 is recorded, then RM 300 is approved. Given C with an own limit of RM 0, then any claim for C is approved at RM 0.00, Nothing to pay. When B's own limit is switched off, then B's next claim uses RM 200 a quarter. | 3, 11 |
| AC-MED-7 | Given A's claims of RM 120 and RM 80 approved this quarter (limit RM 200), when the school's limit is lowered to RM 150, then both keep their approved amounts, and A's left reads RM 0.00, not -RM 50.00. When it's raised to RM 300, then the next claim for A this quarter may have up to RM 100 approved. Given Quarterly RM 200 with RM 300 approved for January to June visits, when the period is changed to Yearly RM 600 in July, then A has RM 300 left for 2026. | 6, 10, 13 |
| AC-MED-8 | Given A's RM 120 claim (To pay) and a later RM 120 claim with RM 80 approved, when the first is deleted, then the second still shows RM 80 approved. When a holder opens the second and saves it again, then RM 120 is approved. | 13, 19 |
| AC-MED-9 | Given a visit date tomorrow, before A's Join Date, or after A's Last Working Day, then Save is off with the reason, and the server refuses it too. | 9 |
| AC-MED-10 | Given a claim with no receipt, then it saves. Given a 4th file, a 12 MB file, or a Word document, then it's refused with the reason. Given a claim, then its form has no field for a diagnosis, illness or medicine. | 8 |
| AC-MED-11 | Given a To pay claim, when a holder marks it Paid with today's date and the reference "TRX123", then it's Paid, A is told "Medical claim paid: RM 80.00.", and the history records it. Given a date paid in the future, then it can't be saved. When the holder marks it as not paid without a reason, then they can't; with a reason, it's To pay again, A isn't told, and both steps are in its history. | 15, 16, 17, 25, 26 |
| AC-MED-12 | Given a Paid claim, when a holder tries to edit or delete it, by the screen or straight to the server, then it's refused until it's marked as not paid. Given a To pay claim, when it's deleted after the confirmation, then it leaves every total, its receipts are gone, and the history keeps who deleted it, when, and the person, date and amounts. | 18, 19, 26 |
| AC-MED-13 | Given a user holding only the built-in HR Manager role (no "See pay & salaries"), a Supervisor, a Team Lead above A, or a Finance Manager, when they look for A's claims, limit or receipts, by any screen or straight to the server, then they see none and the server sends none. Given the HR Director, the Principal or an admin, then they see and record them. Given a school-built role given "See pay & salaries", then its holder can too, for the staff they can see in HR. | 20, 21 |
| AC-MED-14 | Given the HR Director is also a staff member, when they try to record, edit or mark paid a claim for themselves, then it's refused. | 20 |
| AC-MED-15 | Given A signed in on the staff app, when A opens My Pay → Medical claims, then A sees "RM 80.00 left of RM 200.00, October to December 2026", each of their claims with claimed and approved amounts and BR-MED-12's words, status and date paid, the note, and can open their own receipts. A doesn't see the reference or who recorded it. When A asks the server for B's claims or receipts, then it's refused. | 22, 23, 28 |
| AC-MED-16 | Given a holder opens A's claims, or a receipt, then an entry is written to the sensitive-access log. Given A opens their own, then they see them as usual. | 27 |
| AC-MED-17 | Given a holder's Medical claims list, then it opens on To pay with the total to pay, and can be filtered by staff member, branch and period of visit; the totals follow the filter. | 24 |
| AC-MED-18 | Given A left on 30 November, when a holder records A's visit of 28 November in December, then it's saved and counts in A's limit; a visit of 2 December is refused. A gets no notification they can read (A can't sign in). | 29, 9 |
| AC-MED-19 | Given a claim marked paid, then it doesn't appear in payroll or on A's payslip, and no EPF, SOCSO, EIS or PCB is worked out on it. | 16 |
| AC-MED-20 | Given the staff app's Benefits & Perks, then the Medical benefit card shows A's real limit and period (e.g. "RM 200 / quarter", or A's own limit), isn't shown as locked by an appraisal score, and opens A's Medical claims. | 31 |
| AC-MED-21 | Given two holders record claims for A in the same quarter at the same moment, with RM 100 left, then the two approved amounts together are never more than RM 100. | 14 |
| AC-MED-22 | Given a To pay claim for a visit on 10 November 2026, when a holder marks it Paid with the date paid 9 November 2026, then Save is off with "The date paid can’t be before the visit date.", and the same request sent straight to the server is refused with those words. With 10 November 2026 (the visit day) it's saved. | 32, 16 |
| AC-MED-23 | Given a holder presses Record claim for A and the answer is lost, when the same submission is sent again, then A has one claim, not two, the retry returns that claim with the same approved amount, A's used amount counts it once, and A gets one "Medical claim recorded" notification. Given the holder then fills in the form again and records a second claim with the same date, clinic and amount, then it's recorded as a second claim. | 33, 10, 25 |
| AC-MED-24 | Given a school limit change, an own-limit change and a deleted claim, then each is stored in the history (who, when, before and after or the deleted claim's details), and no screen shows them in this version. Given a claim that still exists, when a holder or admin opens its row menu → History, then they see its history; the staff member can't. | 19, 26 |

## 8. Data, privacy and audit
- **Medical data is sensitive personal data.** Under the PDPA 2010, information about a person's physical or mental health is
  "sensitive personal data", which may be processed only with the person's explicit consent or under an exception, such as
  employment law duties ⚠ (s.4, s.40; to confirm with the user and JPDP / their adviser). The school's staff privacy notice
  and consent should cover medical claims before this goes live (§12 item 1).
- **Collect the minimum.** A claim holds the visit date, clinic, amounts, statuses, optional receipts and a note: no diagnosis,
  illness or medicine field (BR-MED-8). A receipt can still show a diagnosis or medicine, which is why it's optional, private
  and logged (BR-MED-27, 28).
- **Who sees it:** the staff member (their own), holders of "See pay & salaries" for the staff they can see in HR, and admins
  (BR-MED-20 to 22). Never in staff-wide screens, the Planner, appraisals, points or analysis.
- **Logged:** every change (BR-MED-26) and every read by someone other than the staff member (BR-MED-27).
- **Kept:** 7 years after the year paid ⚠ (BR-MED-30), then removed with the receipts.
- **Money:** RM with sen; amounts in the database exact to the sen (no floating-point rounding).

## 9. Notifications and reports
- Bell notifications to the staff member on Recorded and Paid (BR-MED-25); a kind of its own, which they may switch off.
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
| 5 | **Should staff be told on the bell?** | (a) Yes, on Recorded and Paid (default). (b) Only on Paid. (c) No bell. | **(a).** They see at once what was approved, including "limit reached". | Open. **Working answer: (a)** → BR-MED-25 |
| 6 | **Who else may hold it?** Medical claims come with "See pay & salaries". An admin clerk who processes claims would then also see salaries. | (a) As answered: one function, pay and claims together. (b) A separate function "Medical claims" given by default to the same roles. | **(a)** as you chose. If you later want a clerk to handle claims without seeing salaries, (b) can be added without changing who has it today. | **(a) "HR with pay access"**: the user, 2026-12-23 → BR-MED-20 |
| 7 | **Accountant check** ⚠: medical reimbursements paid separately carry no EPF, SOCSO, EIS or PCB, and don't go on the EA form. (General understanding: medical treatment benefits are exempt for income tax, LHDN, and a reimbursement of medical costs isn't wages under the EPF Act; to confirm.) | Confirm · change | Confirm with your accountant before production. | Open. **Before production.** → BR-MED-16 |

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

## 14. Conflicts and risks found
1. **The Benefits & Perks card (in production).** It shows "Medical benefit RM 50 / quarter", fixed in the code, matching
   no setting, and as locked until the appraisal score reaches the Standard tier. Once limits are in Settings, staff could
   see one figure on Benefits and another on Medical claims. BR-MED-31 makes the card read the real limit, with no appraisal
   gate. Until it's built, the card should show no amount. Same "honest money only" rule as the pool cards (`pay-pools.md`).
2. **Staff with "See pay & salaries" for their team only** (a school-built role) would see their team's medical claims.
   That's by design (the function's scope), but the school should know before giving it to a team-level role.

## Change log
| Date | Change |
|---|---|
| 2026-12-23 | **First version, Agreed (FB-137).** User (2026-12-23): "for each staff, need a function to record ther medcal claim, there should be a limit set in setting, either monthly, quarterly or yearly." The user's answers: HR records only; one limit with an override per staff member; pay up to the limit; paid separately; receipt optional; HR with pay access ("See pay & salaries"). BA defaults, not asked: calendar periods by visit date; no claims until a limit is set; approved amount fixed when saved; statuses To pay / Paid / Nothing to pay; edit and delete only before paid; Mark as not paid with a reason; no diagnosis field; bell on Recorded and Paid; history and read log; 7 years ⚠; leavers' late receipts allowed. BR-MED-1 to 31, AC-MED-1 to 21, Q1 to Q7. Conflict found: the hard-coded "Medical benefit RM 50 / quarter" card on Benefits & Perks (§14). |
| 2026-12-23 | BR-MED-15: in the staff app, To pay reads "To be paid" (the designer's wording); HR's screens keep "To pay". |
| 2026-12-24 | Decisions by the main session after code review (the user away: "do anything you think suitable"), for the user to check on return. **BR-MED-19, 26 reworded:** the history of limit and period changes, own-limit changes and deleted claims is stored, but no screen shows it yet; only a claim that still exists shows its history (row menu → History). Showing the rest is backlog FB-140. **New BR-MED-32:** the date paid can't be before the visit date ("The date paid can’t be before the visit date."). **New BR-MED-33:** recording a claim is safe to retry; a lost answer and a second press don't record it twice. **New AC-MED-22 to 24.** UC-MED-3, UC-MED-4 and scope updated. |
