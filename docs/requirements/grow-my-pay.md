# Grow my pay: the "Ways your earnings can grow" cards, set in Settings — Requirements

> **Non-negotiables**
> - **Nothing on these cards is hard-coded** (user, 2026-12-28: "ensure all these are not hardcoded"). Each card's words
>   and numbers come from Settings → Grow my pay, or from the setting that already owns them (Payroll, Training &
>   qualification, Score bands, Career missions), never from code.
> - **One source for each number.** A number set elsewhere is shown here as a link, never typed twice. The promotion
>   appraisal % is the same figure the server's promotion check uses.
> - **Honest money.** A card only explains how pay can grow. Hiding a card, or changing its words or numbers, changes
>   nobody's pay, payslip or payroll run.
> - Never silently change what HR typed: keep it, flag it, and keep Save off with the reason.

- **Status:** **Built (v1.268.4), in production** (agreed with the user 2026-12-28; checked against git tags 2027-01-01). Q1 and
  Q2 answered (2026-12-28). **2027-01-01 change, agreed, not built:** the training card becomes a drive bonus card only,
  "Drive to approved training" (BR-GMP-10, 14, 24, 25; AC-GMP-7, 19 to 22).
- **Owner (business):** HR (pay settings); the Principal decides the amounts.
- **Last updated:** 2027-01-01
- **Related:** `staff-records.md` (positions, levels), `pay-pools.md` (the pool cards below these on Pay → Pay Breakdown;
  their own appraisal minimum, BR-POOL-27), `appraisal-forms.md` / Settings → Score bands (the Performer and High
  Performer marks), `promotion-set-aside.md` (the same "+RM x / month" pay gap), backlog FB-146 (this) and FB-2 (recording
  supervisor approval).

## 1. Business context and goal
The staff app's Pay → "Ways your earnings can grow" (also reached from "Earn more") shows six cards that tell a staff member
how their pay can grow: get promoted, level up, attend approved training, enrol a new student, required training, and
qualification. Today the words on all six and several numbers are fixed in code. Examples: "Average appraisal ≥ 75%", a
training allowance of RM 20 a day, a drive bonus of RM 60, and commission of 15% to 30%. *(2027-01-01: attending approved
training no longer earns a daily allowance; only the drive bonus stays, BR-GMP-10.)* "Supervisor approval" is a gate
the app never records, so it always shows as not met. If the school's policy changes, the app says something wrong to
every staff member until a developer changes it.

The user, 2026-12-28:
- "for all the card in grow my pay, should allow user to enable / disable it meaning show or not showing the card";
- "allow user to edit the details, including the description and the numbers (unless it's set in other settings e.g. salary)";
- "ensure all these are not hardcoded";
- on the required-training card: "for optional, should show a link to show all the training group by compulsary and optional".

The user, 2027-01-01: "right now, we only have driver bonus, no more attend training to get bonus". The training card
becomes a drive bonus card only ("Drive bonus card only"), and is hidden while there is no drive bonus ("Card hidden").

**Goal:** HR keeps every card true to the school's real policy without a developer. Staff see only cards that apply, with
the real numbers. *Measure:* no card's words or numbers are in code (a code check), and HR can hide a card in one step.

## 2. Actors
| Actor | What they do |
|---|---|
| Whoever may open the pay settings (the same access as Settings → Payroll and Training & qualification; admins) | Shows or hides each card; edits its description, note and the numbers that live here |
| Any staff member (staff app) | Reads the cards that are shown, with their own figures |
| The server's promotion check | Reads the promotion appraisal % from here (one source) |

## 3. Scope
**In:**
- A new page, Settings → Compensation & Benefits → **Grow my pay**, with the six cards in the staff app's order, each with
  its own Save.
- For every card: show / hide; description; note.
- The numbers that have no other home:
  - Promotion: the appraisal % and a "Needs supervisor approval" switch;
  - Drive to approved training: the drive bonus per trip and the condition lines (*changed 2027-01-01:* no allowance per day);
  - Enrolment: the commission tiers and the condition lines.
- Level up uses the Score bands marks.
- A "See all" courses list on the required-training card.

**Out / later:**
- Recording a supervisor's approval (FB-2).
- Paying any of these amounts through payroll: they are display-only today.
- Per-branch or per-position wording.
- A change history of these settings.
- Translations.

## 4. User stories
- As HR, I want to hide a card the school doesn't offer (e.g. no enrolment commission this year), so staff aren't promised it.
- As HR, I want to change a card's words and numbers when policy changes, so the app never says something out of date.
- As a staff member, I want to see the real figures and conditions, so I know what to do to earn more.
- As a staff member, I want to see which courses count for the required-training allowance, so I know what's left to do.

## 5. Use cases
### UC-GMP-1 HR changes a card
1. HR opens Settings → Grow my pay and sees the six cards, in the staff app's order.
2. On one card they turn "Show on staff app" on or off, edit the description or the note, or edit a number that lives here.
3. Save on that card is on while what they typed is valid (BR-GMP-4, 5, 10, 13, 15). They press Save.
4. Staff see the change the next time the card loads.
- *Alt:* something can't be saved → Save is off, with the reason by the field; what they typed stays.
- *Alt:* "Use default text" → the description and note return to the app's default wording, saved with Save.
- *Alt:* a number set in another setting (salaries, level amounts, training amounts) → the card shows a link to that
  setting instead of a field.

### UC-GMP-2 A staff member reads the cards
Staff member → Pay → "Ways your earnings can grow" → sees the cards that are shown, with their own figures. On the
required-training card they press **See all** on the optional-courses line → a pop-up lists this period's courses, grouped
Mandatory and Optional, each marked Done or Not done.

## 6. Business rules
| ID | Rule | Source |
|---|---|---|
| BR-GMP-1 | **Six cards, one page.** Settings → Compensation & Benefits → Grow my pay holds the six cards in the order the staff app shows them: Get promoted, Level up, Drive to approved training (*renamed 2027-01-01*; was "Attend approved training"), Enrol new student, Required training, Qualification. Each card saves on its own. The name is the same on Settings and on the staff card. | User 2026-12-28; layout: the designer's; renamed: user 2027-01-01 |
| BR-GMP-2 | **Who.** Only people who may open the pay settings (the same access as Settings → Payroll) and admins open and change it. Everyone else is refused, by the page and by the server. | Default, not asked (same as the other pay settings) |
| BR-GMP-3 | **Show on staff app.** Each card has a switch. Off: the card is hidden from every staff member. Nothing else changes: pay, payslips, missions, appraisals and the other cards stay as they are. Its fields stay editable while it's off. A card may also hide itself for a person when it doesn't apply to them, as today (e.g. no next position; no level table for their position). The switch can only hide a card, never force one to show. | User 2026-12-28 ("enable / disable it meaning show or not showing the card") |
| BR-GMP-4 | **Description:** required, up to 300 characters. Longer text is kept as typed and flagged, with Save off, never cut. | User 2026-12-28 ("allow user to edit the details, including the description"); limits: the designer's |
| BR-GMP-5 | **Note** (the small line at the foot of the card, e.g. "Submit attendance and trip details to HR."): optional, one line, up to 150 characters. Blank means no note. | As BR-GMP-4 |
| BR-GMP-6 | **Defaults.** Every card starts with today's wording and numbers, so nothing changes for staff until HR changes it. "Use default text" puts the app's default description and note back. | Default, not asked (no change on release) |
| BR-GMP-7 | **A number set elsewhere is never typed here.** Salaries and level amounts come from Payroll, the required-training and qualification amounts from Training & qualification, the missions from Career missions, and the score marks from Score bands. The page shows a link to each instead of a field. | User 2026-12-28 ("unless it's set in other settings e.g. salary"); one-copy rule |
| BR-GMP-8 | **Get promoted: the appraisal %.** "Average appraisal needed" is a whole number from 0 to 100 (starts at 75). It is **the one figure** behind the card's line "Average appraisal ≥ N%" **and** the server's promotion check (the Career page's readiness and "what it takes" lists). Changing it changes both at once. It is separate from the pools' minimum appraisal (`pay-pools.md` BR-POOL-27). | User 2026-12-28 (Q: "Both set in Grow my pay"); one source: as agreed |
| BR-GMP-9 | **Get promoted: "Needs supervisor approval".** A switch, **starting off** (*changed 2026-12-28, Q1*; ~~starts on~~). On: the card lists "Supervisor approval" as a gate. Off: the card doesn't list it, **and** the server's promotion check drops its "Supervisor approval pending" blocker and the Career page drops that step: one switch for all (Q2). Nothing in the app records a supervisor's approval yet (FB-2), so while it's on, that gate shows as not met for everyone. With it off, the promotion card's default description doesn't mention supervisor approval: "Step up to the next career stage to permanently lift your base salary. Earned by clearing the required missions and sustaining a strong appraisal." With it off: (1) the staff Career page's completion message, once all required missions are done and the appraisal mark is met, reads **"Ready for promotion approval."** (not "Promotion requirements completed. Waiting for supervisor approval."); (2) the rank detail sheet's unlock checklist for the next rank drops "Receive supervisor approval" and doesn't count it in the "met" total. | User 2026-12-28 ("Both set in Grow my pay"); starts off: user 2026-12-28 (Q1, "swtched off"); the wording: as built; off removes it everywhere: as built 2026-12-28 (Q2) |
| BR-GMP-10 | *Changed 2027-01-01 (the user; agreed, not built).* **Drive to approved training: the drive bonus only.** The card is renamed **"Drive to approved training"** (was "Attend approved training"). It has **one amount, "Drive bonus a trip"** in RM (0 or more, sen allowed; starts at RM 60.00), shown on the staff card as the bonus for each trip for driving one's own vehicle and carpooling with other teachers, e.g. "RM 60.00 a trip" (words: the designer's). **"Allowance a day" is removed**: Settings has no field for it, and no staff card shows a daily amount. Attending training earns nothing by itself. **The Required training card's allowance is unchanged** (paid the next semester once the required courses are done, BR-GMP-16; the user 2027-01-01: "No, that one stays"). Blank or 0: BR-GMP-24. ~~"Allowance a day" in RM (required, 0 or more; starts at RM 20.00). Blank drive bonus: the card doesn't mention one.~~ *BA default, not asked:* a daily allowance HR saved before stays stored but is read and shown nowhere (nothing in pay read it, BR-GMP-19). | User 2026-12-28 ("the numbers"); **user 2027-01-01** ("right now, we only have driver bonus, no more attend training to get bonus"; "Drive bonus card only") |
| BR-GMP-11 | **Level up: the scores.** The card says a level-up of **+1 at the Performer mark** and **+2 at the High Performer mark** (Settings → Score bands), with the RM amount for each from the person's position and level (Payroll), e.g. "Score 60+ · +1 level · +RM 60". Nothing to type here; the marks are linked. Changing a mark in Score bands changes the card. It explains only: no level changes by itself. | User 2026-12-28 (Q: "Use the tier marks") |
| BR-GMP-12 | **Enrol new student: the commission tiers.** A list of tiers, each "from N enrolments in a month → P% of the monthly fees". It starts as 1 → 15%, 2 → 20%, 3 → 25%, 4 or more → 30%. Up to 10 tiers. The card's amount line ("15% – 30% of monthly fees") is worked out from the tiers, never typed. | User 2026-12-28 ("the numbers") |
| BR-GMP-13 | **Tiers must make sense, and are never re-ordered behind HR's back.** Enrolment counts are whole numbers of 1 or more, each higher than the one before. Percentages run from 0 to 100, with up to 2 decimals (e.g. 17.5% or 12.25%). A tier out of order, a repeated count or a figure out of range is kept as typed and flagged, with Save off and the reason; it is never sorted or changed by itself. At least one tier while the card is shown. | House rule (never silently change input; disabled until valid); limits: BA default |
| BR-GMP-14 | **Condition lines are editable.** The lines listed on the drive bonus card (*changed 2027-01-01:* default **"Drives own vehicle"** and **"Carpools with other teachers"**; "Attended approved training" is no longer a default line, and "(for drive bonus)" is dropped, as the whole card is the drive bonus; ~~"Attended approved training", "Drives own vehicle (for drive bonus)", "Carpools with other teachers (for drive bonus)"~~) and the enrolment card ("Successfully enrolled student", "Full payment received") are an editable list on each card: add, change, remove, reorder. They start as today's lines. They are information only: nothing ticks them. | User 2026-12-28 (Q: "Yes, editable list"); drive card's lines: user 2027-01-01 ("Attended approved training" no longer a condition; the wording "Drives own vehicle" / "Carpools with other teachers": "Use it") |
| BR-GMP-15 | **Condition line limits.** Each line is required once added (an empty one is flagged, never dropped by itself), up to **120 characters**; at most **10 lines** a card; none is fine. | As built 2026-12-28 |
| BR-GMP-16 | **Required training and Qualification:** description and note only here. Their amounts and courses come from Training & qualification (BR-GMP-7). | As agreed 2026-12-28 |
| BR-GMP-17 | **Required training: "See all".** On the card's "At least N optional course(s)" line, a **See all** link opens a pop-up, "Courses for ⟨period⟩" (e.g. "Courses for January – June 2026"), listing the period's courses grouped **Mandatory** then **Optional**, each marked **Done** or **Not done** for the person. It is read-only. | User 2026-12-28 ("for optional, should show a link to show all the training group by compulsary and optional"); look: the designer's |
| BR-GMP-18 | **Words and numbers reach staff as saved.** The staff app shows each card's saved description, note, lines and numbers, with the person's own figures (their next position's pay gap, their level amounts, their courses done). *Changed 2026-12-28 (as built):* **while the settings load, the section shows nothing**, so default wording never flashes before HR's. **If they can't be loaded**, the section shows **"Couldn't load the ways to earn more."** with **Try again**; the rest of Pay works as usual. ~~The cards show today's defaults.~~ | As built 2026-12-28 (never show wording HR may have changed) |
| BR-GMP-19 | **Display only.** The drive bonus and commission tiers (*2027-01-01:* no allowance a day any more, BR-GMP-10) are used nowhere else today: no payroll run, payslip or report reads them. Only the appraisal % (BR-GMP-8) also feeds the promotion check. If any of these is ever paid through payroll, it must read the same setting. | As built (spec 2026-12-28); one-copy rule |
| BR-GMP-20 | *Added 2026-12-29 (the user; built on dev, not committed).* **No required missions means the missions gate is met.** When the person's position has no required missions set up, the promotion check counts the missions gate as met: there's no "No required missions configured" blocker, and the Career page's "what it takes" list leaves out the "Complete all N required … missions" line. On the promotion card the row reads **"Required missions — None required"**, ticked. With missions set up, the gate is met only when every required one is completed, as before. | User 2026-12-29 |
| BR-GMP-21 | *Added 2026-12-29 (the user; built on dev, not committed).* **The promotion card's appraisal row** reads **"Average appraisal"** with the person's figure against the mark on the right ("74% / 75%"), a thin bar with a tick at the mark (BR-GMP-8), and under it **"N% to go"**, **"Met"** or, with no appraisal yet, **"No appraisal yet"**. | User 2026-12-29; look: the designer's |
| BR-GMP-22 | *Added 2026-12-29 (the user; built on dev, not committed).* **The promotion card has no default note.** The old "Promotion is recorded by admin once all gates are met." is gone; HR may still type a note (BR-GMP-5). | User 2026-12-29 |
| BR-GMP-23 | *Added 2026-12-29 (the user; built on dev, not committed).* *Related, on My Pay (not a Grow my pay setting).* *Changed 2026-12-30 (the user, "in my pay then no need show this, directly show the breakdown"; built on dev, not committed): My Pay no longer has a Performance score card; the score and tier show only on **Benefits & Perks** (the tier card), opened from Home's **My benefits** tile. The rule below now applies there.* **The performance score is the latest appraised month's score, not an average**, and says which month, e.g. "November 2026 appraisal" (shortened on screen, e.g. "Nov 2026 appraisal"). No appraisal yet: it says so. | User 2026-12-29 ("this should show the last appraisal, not average"; "if possible show which months") |
| BR-GMP-24 | *Added 2027-01-01 (the user; agreed, not built).* **No drive bonus, no card.** While "Drive bonus a trip" is blank or RM 0.00, the Drive to approved training card is **hidden from every staff member**, even with "Show on staff app" on (as BR-GMP-3: a card may hide itself when it doesn't apply). It shows again once a bonus above RM 0 is saved. HR's description, note and lines stay saved meanwhile. *BA default, not asked:* Settings says so beside the switch while the bonus is blank or 0, e.g. "Hidden from staff while there's no drive bonus." (words: the designer's), so HR isn't left wondering why staff don't see it; nothing is switched off by itself. | User 2027-01-01 ("Card hidden"); the Settings line: BA default, not asked (a must-know caveat) |
| BR-GMP-25 | *Added 2027-01-01 (the user; agreed, not built).* **New defaults, and HR's own words are never changed.** The card's **default** words change: description **"Drive your own vehicle to approved training and carpool with other teachers to earn a bonus for each trip, paid above petrol cost."**; note **"Submit trip details to HR."** (was "Earn an allowance for each approved training day. …" and "Submit attendance and trip details to HR."). A card still on the defaults shows the new words at once. **A description, note or list of lines HR saved before is kept exactly as saved**, even if it mentions a daily allowance or "Attended approved training": the app never changes typed text by itself. **HR rewrites it**, or presses "Use default text" (BR-GMP-6) for the new default description and note. | User 2027-01-01; never changing typed text: house rule; the default words: **user 2027-01-01** ("Use it"; proposed by the BA from the old default's drive-bonus sentence) |

## 7. Acceptance criteria
| ID | Given / When / Then | Rules |
|---|---|---|
| AC-GMP-1 | Given someone with pay-settings access, when they open Settings → Grow my pay, then the six cards show in the staff app's order, each with its own Save. Given someone without it, then the page isn't offered and the server refuses a change. | 1, 2 |
| AC-GMP-2 | Given HR turns "Show on staff app" off for Enrol new student and saves, then no staff member sees that card on Pay, the other five are unchanged, and no pay or payslip figure changes. Turning it back on brings it back with what was saved. | 3, 19 |
| AC-GMP-3 | Given a description of 301 characters, then it's kept as typed, flagged, and Save is off; at 300 Save is on. Given an empty description, then Save is off with the reason. Given a blank note, then the staff card shows no note. | 4, 5 |
| AC-GMP-4 | Given the release, before anyone changes anything, then every staff card reads and shows the same numbers as before (*2027-01-01:* except the drive card's intended change, AC-GMP-19). Given HR changed a card's words, when they press "Use default text" and Save, then today's default description and note come back. | 6, 18 |
| AC-GMP-5 | Given "Average appraisal needed" changed from 75 to 70 and saved, then the promotion card reads "Average appraisal ≥ 70%", and a staff member at 72% is shown as meeting it there **and** in the Career page's readiness; at 69% neither shows it as met. Given 101 or "7.5", then Save is off with the reason. | 8 |
| AC-GMP-6 | *Changed 2026-12-28.* Given the release, then the switch is off, the promotion card has no "Supervisor approval" line, its default description reads "… Earned by clearing the required missions and sustaining a strong appraisal.", a person with all required missions done and the appraisal mark met sees "Ready for promotion approval." on the Career page (not "… Waiting for supervisor approval."), and the rank detail sheet's checklist for the next rank has no "Receive supervisor approval" line and counts only the other items as met. Given "Needs supervisor approval" is turned on, then the promotion card lists "Supervisor approval", not met. Turned off and saved, the card no longer lists it, and the Career page no longer shows the "Supervisor approval" step or "Supervisor approval pending" for anyone. | 9 |
| AC-GMP-7 | *Changed 2027-01-01.* Given the drive bonus changed to RM 75.00 and saved, then the staff card "Drive to approved training" shows RM 75.00 a trip and no amount a day. Given a negative amount, then Save is off with the reason. Settings has no "Allowance a day" field. ~~Given the allowance changed to RM 25.00 and the drive bonus cleared, then the training card reads RM 25.00 a day and says nothing of a drive bonus.~~ | 10 |
| AC-GMP-8 | Given Score bands' Performer mark is 60 and High Performer 80, and a person whose next level adds RM 60 and the one after RM 120, then the level-up card shows "Score 60+ · +1 level · +RM 60" and the +2 line at 80; when HR changes the Performer mark to 65, then the card shows 65+. Nothing on Grow my pay has a field for these. | 11, 7 |
| AC-GMP-9 | Given tiers 1 → 15%, 2 → 20%, 3 → 25%, 4 → 30%, then the enrolment card's amount reads "15% – 30% of monthly fees". When HR changes the last to 35% and saves, then it reads "15% – 35% …". When they type a tier "from 2" after "from 3", then it stays where they put it, is flagged, and Save is off; nothing is re-sorted. An 11th tier can't be added. A rate of 17.25% saves; 17.255% has Save off with the reason. | 12, 13 |
| AC-GMP-10 | Given HR adds the line "Bring the enrolment form to the office" to the enrolment card and removes "Full payment received", then staff see exactly the lines saved, in that order, none ticked. An added empty line is flagged with Save off. | 14, 15 |
| AC-GMP-11 | Given the required-training and qualification cards, then Grow my pay offers only show / hide, description and note for them, with a link to Training & qualification for the amounts. | 16, 7 |
| AC-GMP-12 | Given a staff member with one of two mandatory courses and none of three optional courses done this period, when they press See all on the optional line, then a pop-up "Courses for ⟨period⟩" lists the two under Mandatory (one Done, one Not done) and the three under Optional (Not done), read-only; on a phone 390 px wide nothing runs off the screen. | 17 |
| AC-GMP-13 | *Changed 2026-12-28.* Given HR changed a card's description, when a staff member opens Pay, then while the settings load the section shows no card text, and the default wording never appears before HR's. Given the settings can't be loaded, then the section shows "Couldn't load the ways to earn more." with Try again, no default cards, and the rest of Pay works; Try again loads them once the server answers. | 18 |
| AC-GMP-14 | Given any amount here changes, then no payroll run, payslip or pay report changes. | 19 |
| AC-GMP-15 | *Added 2026-12-29.* Given a position with no required missions, a person in it with average appraisal 80% and the mark 75%, then the promotion card shows "Required missions — None required" ticked and the appraisal met; the Career page shows no "No required missions configured" blocker and no "Complete all … missions" line. Given a position with 3 required missions, 2 completed, then the missions gate isn't met. | 20 |
| AC-GMP-16 | *Added 2026-12-29.* Given the mark 75%, then a person at 74% sees "74% / 75%", a bar with a tick at 75 and "1% to go"; at 75% or more "Met"; with no appraisal "No appraisal yet". | 21, 8 |
| AC-GMP-17 | *Added 2026-12-29.* Given the release, then the promotion card shows no note; when HR types one and saves, then it shows. | 22, 5 |
| AC-GMP-18 | *Added 2026-12-29; changed 2026-12-30.* Given appraisals of 70 for October and 82 for November 2026, then the tier card on Benefits & Perks (from Home's My benefits tile) shows 82 and says it's from the November 2026 appraisal (not 76, the average). Given no appraisal yet, then it says so. My Pay shows no Performance score. | 23 |
| AC-GMP-19 | *Added 2027-01-01.* Given the card on its defaults and a drive bonus of RM 60.00, when a staff member opens Pay → Ways your earnings can grow, then the card is titled "Drive to approved training", shows RM 60.00 a trip and no amount a day, reads the new default description and note, and lists "Drives own vehicle" and "Carpools with other teachers", with no "Attended approved training" line. Settings → Grow my pay shows the same name. | 10, 14, 25, 1 |
| AC-GMP-20 | *Added 2027-01-01.* Given "Show on staff app" on, when HR clears the drive bonus (or sets RM 0.00) and saves, then no staff member sees the card, the other cards are unchanged, and Settings says the card is hidden from staff while there's no drive bonus. When HR saves RM 60.00 again, then the card shows again with the description, note and lines saved before. | 24, 3 |
| AC-GMP-21 | *Added 2027-01-01.* Given HR had saved the description "Earn RM 20 for each training day you attend." and the lines "Attended approved training" and "Drives own vehicle (for drive bonus)", when the change is released, then staff still see exactly those words and lines, and the server hasn't changed what was saved. When HR presses "Use default text" and saves, then the new default description and note show; the lines stay as saved until HR edits them. | 25, 6, 14 |
| AC-GMP-22 | *Added 2027-01-01.* Given a daily allowance of RM 25.00 saved before the change, then no staff screen, Settings field or pay figure shows it, and no payroll run, payslip or report changes. | 10, 19 |

## 8. Data, privacy and audit
- **Recorded:** per card, shown or hidden, the description and note (stored only when they differ from the default), and the
  card's numbers and lines. No personal data.
- **Who sees it:** HR with pay-settings access and admins change it; every staff member sees the cards that are shown.
- **Audit:** no change history in this version (as for the other pay settings). Worth adding if amounts start feeding payroll.

## 9. Notifications and reports
None. Staff aren't told when a card changes.

## 10. Non-functional needs
- Phone first on the staff side (390 px); the Settings page fits a 13" laptop as the other settings pages do.
- The page works with the cards in any state; one card's error doesn't stop another saving.

## 11. Edge cases
| Case | Outcome |
|---|---|
| Every card hidden | The "Ways your earnings can grow" section shows nothing to show (the designer's empty state); Pay works as usual |
| A person's position has no level table | Level up hides itself for them, as today, even when shown (BR-GMP-3) |
| Score bands have no Performer or High Performer mark | Level up shows only the line it has a mark for; with neither, the card hides itself (designer to confirm) |
| One tier only | The amount line reads that one percentage |
| Commission tiers on a hidden card | Saved and validated as usual; hidden from staff |
| HR edits while another HR saved the same card | To confirm with the architect: refuse the later save, or the later save wins |
| No courses this period | See all isn't shown; the card says so |

## 12. Open questions
| # | Question | Options | Recommendation | Answer |
|---|---|---|---|---|
| 1 | **While "Needs supervisor approval" is on, who records the approval?** Nothing in the app records it, so the gate is "not met" for everyone and the card never shows "ready". | a) Leave it until FB-2 builds an approval step; HR turns the switch off meanwhile if it confuses staff. b) Build FB-2 now. | **a**: it keeps this change small; but the school should decide soon, as a permanently unmet gate tells staff they can't be promoted | **User, 2026-12-28: "swtched off"**: the switch starts off until FB-2 records approval; HR may turn it on (BR-GMP-9) |
| 2 | **Does turning "Needs supervisor approval" off also take it out of the server's promotion check** (the Career page's "Supervisor approval pending")? | a) Yes, one switch for both, as for the appraisal %. b) No, the card only | **a**: one source, same as BR-GMP-8; otherwise the card and the Career page disagree | **a, as built 2026-12-28**: off removes the blocker and the Career page's step (BR-GMP-9) |

## 13. Implementation notes (for developers)
- Staff cards: `kindercore-frontend/src/pages/TeacherCompensationPage.tsx` `MoneyQuests` (the six `BenefitCard`s;
  `benefitRules.trainingAllowancePerDay` = 20 today), also hosted by `TeacherMyCompensationEarnMorePage.tsx`.
- *2027-01-01 (BR-GMP-10, 24, 25):* the card's title is fixed in `TeacherCompensationPage.tsx` and the Settings label in
  `GrowMyPaySettingsPage.tsx` (`trainingDay`); the defaults are `GROW_DEFAULTS.trainingDay` and `trainingDayConditions` in
  `growMyPay.logic.ts`. Stored `null` description, note or lines pick up the new defaults by themselves; anything stored
  non-null is left as it is. `perDaySen` stays stored, unused (the architect decides whether it stays in the shape). On dev on
  2027-01-01 nothing was saved for this card.
- Promotion check: `kindercore-backend/src/controllers/career-missions.controller.ts` uses `APPRAISAL_PASS_THRESHOLD`
  (`services/appraisal.service.ts`, 75) and always added "Supervisor approval pending". Both read the new setting (BR-GMP-8, 9).
- Score bands: Settings → Score bands (`ScoreBandsPage.tsx`) carries the Performer and High Performer marks.
- New page: `/settings/grow-my-pay`, under Compensation & Benefits after Training & qualification (`settingsNav.ts`).
- Stored values (BR-GMP-6), so changing a default reaches every school that hasn't edited it:
  - description: `null` = the default;
  - note: `null` = the default note, `''` = HR blanked it (no note line);
  - condition lines: `null` = the default lines, `[]` = none.

## Change log
| Date | Change |
|---|---|
| 2026-12-28 | **First version, Agreed, being built.** From the user's requests and answers of 2026-12-28 (show / hide each card; edit description and numbers unless set elsewhere; "ensure all these are not hardcoded"; promotion % and supervisor switch both set here; level-up uses the tier marks; condition lines editable; a See all courses list). BR-GMP-1 to 19, AC-GMP-1 to 14, Q1 and Q2 with working defaults. |
| 2026-12-28 | **As built.** BR-GMP-9: turning off "Needs supervisor approval" also removes the server's "Supervisor approval pending" blocker and the Career page's step (Q2 answered (a)). BR-GMP-13: rates may have 2 decimals. BR-GMP-15: up to 10 lines a card, 120 characters each (was the BA's 8 and 80). BR-GMP-18 / AC-GMP-13: nothing shows while loading; a load failure shows "Couldn't load the ways to earn more." with Try again, never the defaults. AC-GMP-6 updated. §13: stored null / '' / [] meanings. Q1 stays open. |
| 2026-12-28 | **Q1 answered (the user: "swtched off").** BR-GMP-9: "Needs supervisor approval" starts off, as nothing records approval yet. The promotion card's default description no longer mentions supervisor approval; with the switch off, the Career page's all-missions-done message reads "Waiting on your appraisal. Nothing more on your end right now." AC-GMP-6 changed. |
| 2026-12-28 | **Correction (as built):** the "Waiting on your appraisal. Nothing more on your end right now." line is never shown and was removed from BR-GMP-9 and AC-GMP-6. With the switch off, the Career page's completion message reads "Ready for promotion approval.", and the rank detail sheet drops "Receive supervisor approval" from its checklist and its "met" count. |
| 2026-12-29 | **The user's decisions of 2026-12-29, built on dev, not committed.** BR-GMP-20: no required missions = the missions gate met ("None required", ticked; no blocker; no "Complete all …" line). BR-GMP-21: the appraisal row "74% / 75%" with a bar and "N% to go" / "Met" / "No appraisal yet". BR-GMP-22: no default note on the promotion card. BR-GMP-23 (related): My Pay's Performance score is the latest month's, named. AC-GMP-15 to 18. |
| 2026-12-30 | **My Pay shows the breakdown directly (the user: "in my pay then no need show this, directly show the breakdown"; built on dev, not committed).** No Performance score card on My Pay; the score and tier show only on Benefits & Perks (the tier card), opened from Home's new **My benefits** tile. BR-GMP-23 and AC-GMP-18 now point there. My Pay shows the monthly pay, then the breakdown rows (**Guaranteed**, then **Conditional earnings**, the user's new name for "Subject to Criteria"), the Grow my pay link, and the team pools under "Team incentive pools" (`pay-pools.md` BR-POOL-1). |
| 2027-01-01 | **Drive bonus only (the user: "right now, we only have driver bonus, no more attend training to get bonus"; "Drive bonus card only"; "Card hidden"). Agreed, not built.** BR-GMP-10 changed: the card is renamed "Drive to approved training", "Allowance a day" removed, one amount (drive bonus a trip, for driving own vehicle and carpooling). BR-GMP-14 changed: default lines "Drives own vehicle" and "Carpools with other teachers"; "Attended approved training" no longer a line. New BR-GMP-24 (no bonus = card hidden from staff) and BR-GMP-25 (new default description and note; what HR saved is never changed, HR rewrites it). BR-GMP-1, 19, §1 and §3 updated. AC-GMP-7 changed; new AC-GMP-19 to 22. BA defaults, not asked: the old daily allowance stays stored but unused; a Settings line while the card is hidden. *Same day, the user:* the new default description, note ("Submit trip details to HR.") and lines ("Drives own vehicle", "Carpools with other teachers") approved ("Use it"); the Required training allowance stays ("No, that one stays"). Status corrected to Built (v1.268.4), in production. |
| 2026-12-31 | **Cross-reference, no rule changed here.** `external-training.md` (FB-163, agreed, not built) extends the course list behind the Required training card: courses gain positions, a frequency and "Counts toward the training allowance". The card (BR-GMP-16, 17) then lists only linked courses for the person's position, and Done marks may also come from approved photo proofs (BR-TRN-20 to 23). The allowance rule itself is unchanged. |
