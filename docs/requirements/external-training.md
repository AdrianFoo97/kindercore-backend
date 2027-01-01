# External training — Requirements

- **Status:** Agreed (2026-12-31), not built. The user settled the main rules, and on 2026-12-31 also decided D1 to D3
  (§12): any course may count toward the allowance, whatever its frequency; the card opens a list page; recording doesn't need
  pay access. The user left the smaller points to the main session ("I decide the rest"); those are the BA's defaults,
  marked *Default*. No open questions.
- **Owner (business):** HR
- **Last updated:** 2027-01-01

> **Non-negotiables**
> - **One list, one record.** There is one training list: the course list in Settings → Compensation & Benefits →
>   Training & qualification, extended. A Done mark is one record, whether HR ticked it or approved a staff member's proof.
>   The My training card, the staff record and Grow my pay's "Complete all required training" card all read that record
>   (BR-TRN-1, 2).
> - **The allowance rules don't change.** All mandatory linked courses plus at least the minimum of optional linked courses
>   in a semester, paid the following semester, as today. Only courses marked "Counts toward the training allowance" are
>   counted. A yearly or once-only course counts for the semesters BR-TRN-20 gives it (BR-TRN-20 to 23).
> - **Staff never mark their own training done.** They see the status and send a photo proof; someone allowed to record
>   for them decides. Nobody records or decides their own, admins included (BR-TRN-13, 16).
> - **Who may do what comes from access-role functions and the reporting line, never a job title** (BR-TRN-10 to 12).

## 1. Business context and goal
Schools send staff to outside courses: first aid and CPR, child protection, CPD workshops, KAP and the like (`DOMAIN.md` §4).
Some are needed every semester, some once a year, some once only. Today HR keeps a course list in Settings → Training &
qualification. Each course is per semester and either mandatory or optional. HR ticks Done or Not done for each staff
member on their record, behind the required-training allowance (RM per semester, paid the following semester; Grow my pay
BR-GMP-16, 17). Staff can't see what they still have to attend, except on the Grow my pay card. They can't show they
attended. Team leads can't record it for their team, because only HR with pay access can tick.

The user, 2026-12-31:
- "for this my training add another card just like onboarding is to show the external training they have attended."
- "hr / team lead or admin will set the external training list in the settings."
- "some need to attened once per sememester, while some can attend once a year."
- "hr/team lead/admin can tick to record the staff has attended the training."
- "in the staff view, they can only see the status, or they can attach photo to proof they have attended the training,
  then hr approve it". Then: "hr/admin/team approve it i mean".
- "the some of the training in the training list may link to the trianing allowance".

**Goal:** every staff member sees which outside trainings they must attend and what is done. They can prove attendance
with a photo. HR, team leads and admins record it once, and the allowance reads the same record.

**Success:**
- HR stops chasing paper certificates.
- Every staff member can see their own open trainings.
- The allowance card and the staff record never disagree.

## 2. Actors
| Actor (access role / function / reporting line) | What they do here |
|---|---|
| **Staff member** (any linked account) | Sees the trainings for their position and the status of each. Sends a photo proof, sends again after a rejection, or withdraws a proof still waiting |
| **Training list keeper**: holds "Manage the training list" (HR module; new), or an admin | Adds, renames, reorders and removes courses. Sets each course's positions, how often, and mandatory / optional |
| **Pay settings holder**: HR with "See pay & salaries", or an admin (as today) | Also sets whether a course counts toward the training allowance, the allowance amount and the minimum number of optional courses |
| **Training recorder**: holds "Record staff training" (HR module; new), or an admin | Ticks Done / Not done, and approves or rejects proofs, for the staff they may record for (BR-TRN-11) |

## 3. Scope
**In:**
- The course list extended with positions, how often, and "Counts toward the training allowance".
- The External training card on My training (Trainee tab) and its page.
- Photo proofs, with approval and rejection.
- Ticking by HR, team leads and admins, scoped by the reporting line.
- Notifications about proofs.
- The Grow my pay card reading the same records.

**Out / later:**
- Paying the allowance automatically. It stays display only, as built: nothing in payroll reads these records.
- Booking courses, course dates, providers, costs or certificates' expiry dates.
- The "Drive to approved training" card on Grow my pay (*renamed 2027-01-01* from "Attend approved training"; now the drive bonus only, no allowance a day: `grow-my-pay.md` BR-GMP-10, 24). It is separate from the courses here.
- The school's own SOP training (Trainee / Trainer on My training), which is unchanged.
- A queue page of all waiting proofs, for recorders: later (FB-164; The main session, 2026-12-31 (the user: "I'll let you decide"; ADR 0095)). Until then the notification and the staff record lead to each proof.
- Reports across the school (who is missing what). *Default:* later. The staff record and the recorder's view (UC-TRN-3)
  cover one person at a time.

## 4. User stories
- As a **staff member**, I want to see the outside trainings I must attend this semester and this year, and which are
  done, so that I don't miss one or lose my allowance.
- As a **staff member**, I want to send a photo of my certificate, so that I don't have to chase HR to tick it.
- As a **team lead**, I want to tick or approve my team's training, so that HR isn't the bottleneck.
- As **HR**, I want one list and one Done mark, so that the allowance and the records always agree.

## 5. Use cases

### UC-TRN-1 Set up a course
**Actor:** training list keeper (and a pay settings holder for the allowance fields). **Where:** Settings → Compensation &
Benefits → Training & qualification.
1. They add a course: name, positions ("All positions" or chosen positions), how often (Once a semester / Once a year /
   Once only), Mandatory or Optional.
2. A pay settings holder may also tick "Counts toward the training allowance", for a course of any frequency (BR-TRN-20).
3. They save. Staff in those positions see the course on their External training card from then on.

**Alternative flows:**
- 1a. The name is empty, too long, or already used. Save stays off, with the reason (as built).
- 1b. No position is picked. Save stays off: "Choose the positions, or All positions."

### UC-TRN-2 A staff member sends a photo proof
**Actor:** staff member. **Preconditions:** a course for their position is not done for its current period.
1. On My training → Trainee, they open the **External training** card.
2. They open the course. It shows its status: To do.
3. They choose **Send proof**. They add 1 to 3 photos or PDFs and the date they attended, then send.
4. The status becomes **Waiting for approval**. Everyone who may decide it is notified.

**Alternative flows:**
- 3a. A file is too big or of another kind. It is refused with the reason, and the other files are kept.
- 3b. The date is in the future, or in a period that can no longer be sent for. It is refused with the reason
  (BR-TRN-15).
- 4a. They withdraw the proof while it is waiting. The status is To do again.

### UC-TRN-3 Approve, reject or tick
**Actor:** training recorder, for someone they may record for.
1. They open the notification, or the person's staff record → Training.
2. For a waiting proof, they see the files and the date, then choose **Approve** or **Reject**. Rejecting needs a reason.
3. On Approve, the course is Done for the period of the date attended. The staff member is notified.
4. On Reject, the status is **Not approved**, with the reason. The staff member is notified and may send a new proof.
5. Without any proof, they may tick a course Done, or untick it, for this period or an earlier one (BR-TRN-17).

**Alternative flows:**
- 2a. Someone else decided first. The proof shows as decided, by whom, and nothing changes.
- 2b. It is their own training. There is no Approve, Reject or tick (BR-TRN-16).

### UC-TRN-4 See the allowance requirements
**Actor:** staff member. On Pay → Grow my pay, the "Complete all required training" card works as today. Each mandatory
linked course for their position shows Done or Not done for this semester. The optional line counts their done optional
linked courses. "See all" lists them. Approved proofs and ticks both count. Waiting proofs don't.

## 6. Business rules
| ID | Rule | Source |
|---|---|---|
| BR-TRN-1 | **One training list.** External training is the existing course list in Settings → Compensation & Benefits → Training & qualification, extended (BR-TRN-3 to 6). No second list. | The user, 2026-12-31 ("Extend the existing list") |
| BR-TRN-2 | **One Done record per person, course and period.** A course is Done for a period when there is a record of it. A record is made by a tick, or by approving a proof, and both are the same record. Every screen reads it: the External training card and page, the staff record, and Grow my pay's required-training card. | The user, 2026-12-31 ("one copy") |
| BR-TRN-3 | **Positions.** Each course applies to "All positions" or to chosen positions, at least one. A staff member sees, and is counted for, only the courses for their **current position, read live**, as how-to guides do (a position change shows at once, BR-TRN-27). | The user, 2026-12-31; live position: The main session, 2026-12-31 (the user: "I'll let you decide"; ADR 0095) |
| BR-TRN-4 | **How often.** Each course is **Once a semester** (January–June, July–December, by the Malaysian date, as the allowance uses), **Once a year** (January–December) or **Once only** (once while employed). A course's **period** is its semester, its year, or for Once only, all time. | The user, 2026-12-31; semesters as built (pay incentives) |
| BR-TRN-5 | **Mandatory or optional**, as today, for every course. Mandatory courses are the ones staff must attend; optional courses may be attended. | As built |
| BR-TRN-6 | **"Counts toward the training allowance"** is a tick on each course. Ticked, the course is part of the required-training allowance (BR-TRN-20 to 23). Unticked, it is only recorded. | The user, 2026-12-31 ("Counts toward the required-training allowance") |
| BR-TRN-7 | **The courses already on the list carry over unchanged in effect.** On the release day, every course becomes Once a semester, All positions and Counts toward the training allowance, keeping its mandatory / optional, its Done records and its order. So the allowance and every Done mark read the same as the day before. | *Default* (keeps the allowance as is) |
| BR-TRN-8 | **Changing a course keeps its records.** A rename, a change of positions or a change of frequency keeps every Done record and proof. **Each record keeps the semester it was done in**, whatever the course's frequency. The course's frequency, as it is now, decides which semesters a record counts for (BR-TRN-20). So changing the frequency changes how existing records count, and moves no record. A removed course is hidden from staff and from new records, and its records stay as history (as built). | As built (rename, remove); records and frequency: The main session, 2026-12-31 (the user: "I'll let you decide"; ADR 0095) |
| BR-TRN-9 | **List limits.** The limits are as today: at most 100 courses, names up to 120 characters, no two with the same name. | As built |
| BR-TRN-10 | **"Manage the training list"** is a new function in the HR module. With it, or as an admin, someone adds, renames, reorders and removes courses and sets their positions, frequency and mandatory / optional. **The allowance fields stay with pay access:** "Counts toward the training allowance", the allowance amount and the minimum of optional courses need HR with "See pay & salaries", or an admin, as today. Someone with only "Manage the training list" sees the page without the allowance fields, and **may not send any of them on a save, even unchanged**: the server refuses a save that carries the allowance amount, the minimum or any "Counts toward the training allowance" tick, with "Pay isn’t part of your access." Their own screen never sends them, so this changes nothing for them. | The user, 2026-12-31 (by access-role functions); pay fields: *Default* (as built, pay stays pay-gated); refused even unchanged: the main session, 2027-01-01 (as built) |
| BR-TRN-11 | **"Record staff training"** is a new function in the HR module. With it, someone ticks and unticks Done, and approves and rejects proofs, for the staff in their scope: the people below them in the reporting line (a team lead). With "Whole-school HR" as well, that is everyone. Admins may do this for everyone. It does not need "See pay & salaries", and shows no pay amount. | The user, 2026-12-31 (HR and admins everyone, team leads their own team; by functions); separate from pay access: The user, 2026-12-31 (D3, "No, recording is separate") |
| BR-TRN-12 | **Who gets the new functions.** The built-in **Team Lead** role gets "Record staff training" only. The built-in **HR Manager** and **Principal** roles get both "Manage the training list" and "Record staff training". Admins have both. A school may give either function to any role it builds. **Nobody loses what they can do today:** on the release day, every other access role that holds the HR module with "See pay & salaries" also gets both. | The main session, 2026-12-31 (the user: "I'll let you decide"; ADR 0095) (built-in roles); release-day grant: *Default* (as done for the Planner, BR-PLAN-58) |
| BR-TRN-13 | **Staff only see and send.** A staff member sees each of their courses and its status, and may send, withdraw or re-send a proof. They never tick their own training. | The user, 2026-12-31 |
| BR-TRN-14 | **A proof** is 1 to 3 files plus the **date attended**, which is required. Each file is a photo or a PDF of at most 10 MB. Photos are made smaller as JPEG on the phone or computer before sending, so a phone's HEIC photo is converted first. The server accepts JPG, PNG, WebP and PDF, the same as medical receipts. An optional note of up to 500 characters may go with it. Only one proof per course and period may wait at a time. | User ("attach photo"); file types: The main session, 2026-12-31 (the user: "I'll let you decide"; ADR 0095); count, size and note: *Default* (as medical receipts, `medical-claims.md`) |
| BR-TRN-15 | **The date attended decides the semester.** A proof is recorded in the semester its date falls in, and counts as BR-TRN-20 says. The date can't be in the future. Staff may send for the current period, and also: **Once a semester:** for the semester just before, so a course attended in late June and sent in July still counts for January–June. **Once a year:** during January–June, for last year, so a course attended in December and sent in January still counts for last year. A course already Done for that period can't take a proof. | *Default* (previous semester); late yearly proofs: The main session, 2026-12-31 (the user: "I'll let you decide"; ADR 0095) |
| BR-TRN-16 | **Deciding.** Anyone who may record for the person (BR-TRN-11) may approve or reject a waiting proof, never their own (admins included, as built: "You can't change your own training or tier"). **Approve** makes the course Done for the proof's period. **Reject** needs a reason (up to 500 characters). The staff member sees the reason and may send a new proof. The first decision wins. | The user, 2026-12-31 (reason required, can resend); own: as built |
| BR-TRN-17 | **Ticking directly.** A recorder may tick a course Done, or untick it, for the current period or an earlier one, up to 5 semesters back, as today. **A record older than 5 semesters can't be ticked or unticked.** The server refuses it with the reason: "Training can only be recorded for this semester and the 5 before it." Ticking a course that has a waiting proof approves that proof. Unticking makes it To do again. An approved proof stays as history. | The user, 2026-12-31 ("tick to record"); window: as built; refusing an old untick: The main session, 2026-12-31 (the user: "I'll let you decide"; ADR 0095) |
| BR-TRN-18 | **Statuses the staff member sees**, for each course's current period: **To do**, **Waiting for approval**, **Not approved** (with the reason) and **Done** (with the date). Done also says whether it was recorded by the school or approved from their proof; it doesn't name who. | *Default* |
| BR-TRN-19 | **Withdrawing.** A staff member may withdraw their proof while it waits. Its files are then deleted. | *Default* |
| BR-TRN-20 | **Any course may count toward the allowance, whatever its frequency.** The allowance is checked per semester (January–June, July–December). A linked course is **done for a semester** when: **Once a semester:** it is Done in that semester. **Once a year:** it is Done in that calendar year, in either semester, so a course done in March counts for both semesters of that year, and one done in October counts for January–June of that year too. **Once only:** it was Done in that semester or any earlier one; until then it is required every semester. Changing a course's frequency changes how its existing Done records count from then on (each record keeps its date and period). | The user, 2026-12-31 (D1: "for each training list, it should be set by the user whether count toward the allowance"; "Both semesters that year"; "Every semester after it's done") |
| BR-TRN-21 | **The allowance rule is unchanged.** A staff member completes the required training for a semester when, for that semester (BR-TRN-20), they have done every mandatory linked course and at least the minimum of optional linked courses. The allowance is paid the following semester. | As built (`grow-my-pay.md` BR-GMP-16, 17); the semesters a yearly or once-only course counts for: The user, 2026-12-31 |
| BR-TRN-22 | **Only the courses for their position count**, for the allowance too. If fewer optional linked courses apply to their position than the minimum, the minimum for them is the number that apply. | *Default*, from BR-TRN-3 (the user: staff see only trainings for their position) |
| BR-TRN-23 | **Grow my pay's card reads the same records.** "Complete all required training" lists the mandatory linked courses for their position, of any frequency, each Done or Not done for this semester by BR-TRN-20. A yearly course done in an earlier semester of this year shows Done, and so does a once-only course done in any earlier semester. It shows the optional line "At least N optional course(s) (k done)" and "See all" as today (BR-GMP-17), counted the same way. Unlinked courses never show there. A waiting proof isn't Done. | The user, 2026-12-31 |
| BR-TRN-24 | **The External training card** is a summary on My training → Trainee, like the Onboarding card. It has an icon, the title "External training", "k of n done", a progress bar, "m to do" and a chevron. **Tapping it opens the External training page** (BR-TRN-26), the list of the person's trainings. *n* counts the **mandatory** courses for their position in their current period; *k* counts those that are Done. Optional courses aren't counted. When some proofs are waiting, the line reads "m to do, w waiting" (e.g. "1 to do, 1 waiting"; a comma, no "·", by the staff copy rule). When every **mandatory** course is Done, it reads "Done" and "All attended", even if optional courses aren't done. That is intended, as the card counts mandatory courses only; optional ones show on the External training page. | The user, 2026-12-31 (D2: "The card should go to a new page, showing list of training"); mandatory-only count: the main session's call, under the user's delegation; wording and "All attended" with optional courses open: the main session, 2026-12-31 (designer's spec; the user: "I'll let you decide") |
| BR-TRN-25 | **No card without courses.** The card shows only when at least one course (mandatory or optional) applies to the person's position. Otherwise there is no card, and the Trainee tab is as today. | *Default* |
| BR-TRN-26 | **The External training page** is a page of its own, opened from the card. It lists the person's courses in three groups, **This semester** (Once a semester courses), **This year** (Once a year) and **Once only**, each split Mandatory then Optional. Each course shows its status (BR-TRN-18) and opens to its proofs and to Send proof. A period picker shows earlier periods, read-only, back to 5 semesters (as the staff record). Past periods show Done or Not done, and the proofs sent. | The user, 2026-12-31 (D2); groups and history: *Default*; look: the designer's |
| BR-TRN-27 | **A position change** applies from that day. Courses for the new position appear. Courses that no longer apply leave the counts, but their records and proofs stay in the history of earlier periods. A waiting proof for a course that no longer applies may still be decided. | *Default* |
| BR-TRN-28 | **Leavers.** After their last working day, a staff member can't send, re-send or withdraw proofs. Recorders may still tick, untick, approve and reject for them, within BR-TRN-17's window. Their records stay with their staff record. | The main session, 2026-12-31 (the user: "I'll let you decide"; ADR 0095); records kept: *Default* (as other staff records) |
| BR-TRN-29 | **On the staff record.** The training ticks move out of the Salary section into their own **Training** section. Anyone who may record for the person sees it there. The allowance amount still shows only with pay access. | *Default* (BR-TRN-11 lets team leads in without pay); placement: the designer's |

## 7. Acceptance criteria
| ID | Given / When / Then | Rules |
|---|---|---|
| AC-TRN-1 | Given the course list before release, when the release runs, then every course is Once a semester, All positions and counts toward the allowance. Every staff member's Grow my pay required-training card and Done marks read exactly as before. | 7, 21 |
| AC-TRN-2 | Given a keeper with "Manage the training list" but no "See pay & salaries", when they open Training & qualification, then they can add and change courses (positions, frequency, mandatory / optional) but see no allowance amount, minimum or "Counts toward" tick. Given a save from them that carries the allowance amount, the minimum or any "Counts toward" tick, even with the stored value unchanged, then the server refuses the whole save with "Pay isn’t part of your access." and nothing is saved. Given a save from their own screen, then it carries none of these and is saved. | 10 |
| AC-TRN-3 | Given a course for the position "Teacher" only, then a teacher sees it on their card and page, and a cook doesn't. Given "All positions", then both see it. | 3 |
| AC-TRN-4 | Given a teacher with 3 mandatory and 2 optional courses this period, 1 mandatory Done and 1 with a waiting proof, then the card reads "1 of 3 done" and "1 to do, 1 waiting". | 24 |
| AC-TRN-5 | Given a staff member, when they send a proof with 2 photos and a date this semester, then the status is Waiting for approval and the people who may decide are notified. Given a 4th file, a 12 MB file, a Word document or a date tomorrow, then it's refused with the reason and nothing is sent. | 14, 15 |
| AC-TRN-6 | Given a proof dated 28 June sent on 3 July for a Once a semester course, when it is approved, then the course is Done for January–June, not July–December. | 15, 16 |
| AC-TRN-7 | Given a team lead with "Record staff training", when a proof from someone below them waits, then they can approve or reject it. Given a proof from someone outside their line, then they can't see it and the server refuses. Given their own proof, then they have no Approve or Reject, admins included. | 11, 16 |
| AC-TRN-8 | Given a waiting proof, when it is rejected without a reason, then Reject stays off. When it is rejected with a reason, then the staff member is notified, sees Not approved with the reason, and can send a new proof. | 16 |
| AC-TRN-9 | Given a waiting proof, when a recorder ticks the course Done on the staff record, then the proof is approved and the staff member is notified. When it is unticked, then the status is To do. | 17 |
| AC-TRN-10 | Given a linked mandatory Once a semester course approved from a proof, then Grow my pay's required-training card shows it Done this semester. Given an unlinked course Done, then it doesn't appear on that card. Given a waiting proof, then the card shows Not done. | 2, 23 |
| AC-TRN-11 | Given a once-a-year mandatory linked course Done in March 2027, then it counts as done for both January–June and July–December 2027 on Grow my pay, and is To do again in January 2028. Given the same course Done in October 2027 instead, then it also counts for January–June 2027. Given a once-only mandatory linked course Done in July–December 2027, then January–June 2027 shows it Not done, and July–December 2027 and every later semester show it Done. Given a once-only linked course never done, then it is Not done in every semester. | 20, 21, 23 |
| AC-TRN-12 | Given a cook whose position has 1 optional linked course and a minimum of 2, when they have done that 1 with every mandatory linked course for cooks, then they have completed the required training for the semester. | 22 |
| AC-TRN-13 | Given a staff member whose position has no course, then My training → Trainee has no External training card. | 25 |
| AC-TRN-14 | Given a staff member moved to another position, then the courses for the new position show from that day. A course Done last semester under the old position still shows Done in that semester's history. | 27 |
| AC-TRN-15 | Given a staff member with a waiting proof, when they withdraw it, then the status is To do and its files are gone. | 19 |
| AC-TRN-17 | Given a staff member with courses, when they tap the External training card on My training, then the External training page opens with This semester, This year and Once only, each split Mandatory then Optional, with each course's status. | 24, 26 |
| AC-TRN-18 | Given a once-a-year course attended on 15 December 2026, when the staff member sends the proof on 10 January 2027, then it is accepted and, once approved, counts for 2026. Given the same sent on 10 July 2027, then it is refused with the reason. | 15 |
| AC-TRN-19 | Given a recorder, when they untick a record from 6 semesters ago, then it is refused with "Training can only be recorded for this semester and the 5 before it." and the record stays. | 17 |
| AC-TRN-20 | Given a staff member after their last working day, then they can't send or withdraw a proof, and a recorder can still approve their waiting proof or tick a course for them. | 28 |
| AC-TRN-21 | Given a HEIC photo picked on a phone, then it is sent as a JPEG. Given a request straight to the server with a HEIC or Word file, then it is refused. | 14 |
| AC-TRN-22 | Given the built-in roles after release, then Team Lead holds "Record staff training" only, and HR Manager and Principal hold both new functions. | 12 |
| AC-TRN-16 | Given an access role with the HR module and "See pay & salaries" on the release day, then afterwards it holds "Manage the training list" and "Record staff training", and its holders tick training as before. | 12 |

## 8. Data, privacy and audit
- **Recorded:** each Done record (who recorded it, when, and from a tick or a proof). Each proof: files, date attended,
  note, status, decision, reason, who decided and when.
- **Who sees a person's proofs and records:** the person, those who may record for them (BR-TRN-11), and admins. View
  Staff App shows them read-only (ADR 0067).
- **PDPA:** certificates often carry the IC number and sometimes health details (e.g. a first-aid assessment). They are
  personal data, used only to record the training. Files are private: they are never on the noticeboard and never
  public links. Files are deleted when a proof is withdrawn (BR-TRN-19). Proof files of approved or rejected proofs are
  kept with the staff record, like other staff records. ⚠ How long staff records are kept after someone leaves is the
  school's general retention rule, not set here.
- **Audit:** every tick, untick, approval and rejection keeps who and when.

## 9. Notifications and reports
| When | Who is told | Opens |
|---|---|---|
| A proof is sent | Everyone who may decide it (BR-TRN-11), not the sender | The proof on the staff record |
| A proof is approved, or the course ticked while a proof waited | The staff member | Their External training page |
| A proof is rejected | The staff member, with the reason | Their External training page |

*Default:* nobody is told about a plain tick without a proof, a withdrawal or an untick. No reports in this change.

## 10. Non-functional needs
- **Access:** every rule above is checked by the server, not only hidden on screen.
- **Phones:** sending a proof works from a phone camera (the house rule: every screen works at phone width).
- **Volume:** a school of up to a few hundred staff, up to 100 courses, a few proofs a person each semester.

## 11. Edge cases
| Case | What happens |
|---|---|
| Two recorders decide the same proof at once | The first wins; the second sees it already decided (BR-TRN-16). |
| A course is removed while a proof waits | The proof can still be decided, and its record joins the course's history (BR-TRN-8). |
| A Once only course was Done three years ago | Still Done; it never comes back (BR-TRN-4). |
| A Once a year course attended in March | Done for the whole year, January to December, and for the allowance of both semesters (BR-TRN-20). |
| A yearly linked course done in October, after the January–June allowance was already shown as not met | January–June now shows it met. The allowance is display only (nothing pays automatically), so HR settles any late payment by hand. |
| Someone with no position set | Sees only "All positions" courses. |
| The minimum of optional courses is 0 | The optional line doesn't show on Grow my pay, as built. |
| A person sends a proof for a course already Done | Not offered; the server refuses it (BR-TRN-15). |

## 12. Open questions
None open. The defaults D1 to D3 were put to the user, who decided them on 2026-12-31:

| # | Question | Answer (2026-12-31) | Rules |
|---|---|---|---|
| D1 | Can a course other than once a semester count toward the allowance? | **Yes, any course**: "for each training list, it should be set by the user whether count toward the allowance". A once-a-year course counts for both semesters of the year it's done in ("Both semesters that year"); a once-only course for that semester and every later one ("Every semester after it's done") | BR-TRN-20, 21, 23 |
| D2 | What does the card count? | "The card should go to a new page, showing list of training": the card is a summary that opens the list page. The count stays mandatory-only (the main session's call) | BR-TRN-24, 26 |
| D3 | Does recording need pay access? | **No**, "recording is separate" (the recommended option) | BR-TRN-11 |

## 13. Implementation notes (for developers)
- **The design is ADR 0095** (`docs/decisions/0095-external-training-records-keep-the-semester-done-proofs-own-tables-two-hr-functions.md`). Read it rather than this list for the reasons.
- **The course list** is still the `required_training` setting (`src/services/payIncentives.logic.ts`). Each course now
  carries `frequency` (`SEMESTER` / `YEAR` / `ONCE`), `positionIds` (`'ALL'` or a list) and `countsToAllowance`, beside
  `id`, `name`, `mandatory`, `removed`; `allowanceSen` and `minOptional` as before.
- **Reading and saving the list:** `GET` / `PUT /api/training/courses` (`src/routes/externalTraining.routes.ts`), behind
  `trainingListAccess()` (`teamAccess.middleware.ts`): admins, or the HR module with "Manage the training list" **or**
  "See pay & salaries", not `hrWithPay()`. Without pay access, `GET` leaves out the allowance fields, and
  `trainingChangeRefusal` (`src/services/externalTraining.logic.ts`) refuses any `PUT` that sends them (`NO_PAY_REFUSAL`,
  BR-TRN-10, AC-TRN-2). Without the list function, it refuses a change to the courses themselves.
- **Done records** stay the `TrainingCompletion` table (teacherId, courseId, semester; a row = Done) in `src/db/schema.ts`.
  **There is no stored period key per record** (ADR 0095): each record keeps its semester, and whether a course is done
  for a semester comes from the course's frequency as it is now, by `doneFor` / `recordsDoneFor`
  (`externalTraining.logic.ts`; BR-TRN-8, 20).
- Semesters are `semesterOn` / `recentSemesters` (`2026-S1` = January–June); `PAST_SEMESTERS = 5`.
- The person's ticks are still in `src/routes/payIncentives.routes.ts` (`teamPay()`; `ownIncentiveRefusal` refuses your own).
- **Screens:**
  - Settings page: `/settings/training-qualification`.
  - Staff record: `kindercore-frontend/src/pages/payIncentives/StaffIncentivesSection.tsx` (in Salary today).
  - Grow my pay card: `RequiredTrainingCard` and the "See all" pop-up in `src/pages/TeacherCompensationPage.tsx`.
  - My training: `src/pages/TeacherMyTrainingPage.tsx` (`OnboardingRow` is the card to match).
- **Proof files:** the private-file handling and limits of medical receipts (`medical-claims.md`) and points-request photos
  (ADR 0054). They must not be on a public URL (Hostinger CDN note in `SECURITY.md`).
- **New functions:** "Manage the training list" and "Record staff training" (HR module). Scope by `staffScopeFor` /
  `inStaffScope` (`performanceScope.service.ts`), as the team rules. Grant both on release to roles with HR and
  `HR_SEE_PAY` (BR-TRN-12).

## Change log
| Date | Change |
|---|---|
| 2026-12-31 | Created from the user's request and answers (chosen positions per training; per semester, per year or once; team leads their own team only; a rejection needs a reason and can be re-sent; extend the existing course list; "linked" means it counts toward the required-training allowance). BR-TRN-1 to 29, AC-TRN-1 to 16, UC-TRN-1 to 4. Smaller points are the BA's defaults under the user's delegation to the main session (§12 D1 to D3 worth a second look). FB-163. |
| 2026-12-31 | **D1 to D3 decided by the user.** BR-TRN-20 rewritten: any course may count toward the allowance (the semester-only limit dropped); a once-a-year course counts for both semesters of its year, a once-only course for its semester and every later one. BR-TRN-21, 23 follow; BR-TRN-24 and 26: the card opens the list page (count stays mandatory-only); BR-TRN-11 marked decided (recording separate from pay). UC-TRN-1 step 2, AC-TRN-11 rewritten, AC-TRN-17 new, an edge case on late yearly courses, §12 now records the answers. |
| 2026-12-31 | **Calls from the architect's plan (ADR 0095), decided by the main session** (the user: "I'll let you decide"). BR-TRN-15: late yearly proofs during January–June for last year. BR-TRN-8: records keep their semester, and the frequency decides which semesters they count for. BR-TRN-14: photos shrunk to JPEG before sending; the server takes JPG, PNG, WebP, PDF (no HEIC). BR-TRN-17: unticking older than 5 semesters is refused with a reason. BR-TRN-3: the current position, read live. BR-TRN-28: recorders may still act for a leaver. BR-TRN-12: Team Lead gets "Record staff training" only; HR Manager, Principal and admins both. A queue page of waiting proofs is out of scope (FB-164). New AC-TRN-18 to 22. |
| 2026-12-31 | BR-TRN-24, AC-TRN-4: the card reads "1 to do, 1 waiting" (comma, staff copy rule); "All attended" once every mandatory course is Done, even with optional ones open, as intended (the main session, from the designer's spec). |
| 2027-01-01 | To match the build on dev. BR-TRN-10, AC-TRN-2: a keeper without pay access may not send the allowance amount, the minimum or any "Counts toward" tick at all; the server refuses the save even when they're unchanged ("Pay isn’t part of your access."), not only a change. Their own screen never sends them. §13 brought up to date: `GET` / `PUT /api/training/courses` behind the list function or pay access; the course fields; no stored period key per record, per ADR 0095 (`doneFor`). |
