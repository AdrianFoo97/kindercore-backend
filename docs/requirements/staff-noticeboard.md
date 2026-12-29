# Staff noticeboard — Requirements

- **Status:** **Built, on production.** The board and §14 notice categories (v1.221.0 to v1.224.0) since 2026-12-02; BR-NB-62
  (Events a built-in category, v1.225.0) and §15 board length (BR-NB-63 to 69, v1.228.0) since 2026-12-08 (v1.233.1).
  **Also in production:** the Enroll Student form's first day (BR-NB-70) and the **Announce to staff** tick box on the enrolment
  forms (BR-NB-72 to 75, in place of BR-NB-71), school news dressed as a welcome (BR-NB-76), since 2026-12-14 (v1.234.0); how long
  school news shows, set in Settings (§16, BR-NB-77 to 82), the month's total on enrolment posts (§17, BR-NB-83 to 87) and the
  shorter school news wording (BR-NB-34), since 2026-12-15 (v1.235.0 to v1.237.0). **Built, on the test site since 2026-12-24 (v1.267.0), not in production:** booked
  school visits on the board (§18, BR-NB-88 to 96, FB-138); questions 29 to 31 have working answers.
  Differences from the rules: §14.11. §15's details are BA working defaults the user may change. As built: §15.1.
- **Owner (business):** Whoever may post staff notices (through their access roles; by default the Principal, HR Manager and
  HR Director roles)
- **Last updated:** 2026-12-24
- **Related:** `UI-CONVENTIONS.md` (staff tab bar, decided 2026-12-01: Career opens from Home's identity card); backlog FB-19
  (this feature) and FB-102 (Rewards and Leaderboard tabs held back, five tabs at most); ADR 0002 (access by roles, never by
  job title); school news (Settings → Students → School news, the automatic "New student joining …" posts on staff Home); How-to
  guides (SOPs). Notice categories (§14): `task-categories.md` (the model followed) and `item-colours.md` (BR-COLOUR-2, 12).

## 1. Business context and goal
Management needs one place to tell staff what they need to know: a new pick-up procedure, a school closure, a staff meeting,
a training day, a KPM or JKM inspection, a hand-foot-and-mouth disease alert, the year-end concert rehearsals. Today this
goes through WhatsApp groups (outside the app). There a message sinks under the chat within hours. A new joiner never sees
what was said before they joined. Nobody can tell who has read a new policy.

The user, 2026-12-01:
> "the career can be swapped with a new function called staff noticeboard, only principal, hr manager above can announce".
> "the new enrolment should show in the board too".

Why enrolments belong on the board, the user, 2026-12-01:
> "new enrolment actually tied to the staff profit sharing, more enrolment mens more to share. it's for motivaiton".

Every new child adds fee revenue, and revenue feeds the monthly profit-sharing pool staff share in. So staff should notice
each new enrolment, which is why school news counts as unread on the board until it's opened (BR-NB-39).

**What exists today** (checked in the code, 2026-12-01):

| Where | What it does | How the noticeboard relates |
|---|---|---|
| School news (staff Home) | An automatic post when a child is given a package ("New student joining Full Day (4Y)" and "Starts Tue 5 Jan 2027." with the month's total; wording shortened 2026-12-15, BR-NB-34). Only the programme, age group and start date; never the child's name. Shown on every staff member's Home for 14 days (fixed in the code; from §16, a setting, 4 days unless changed). Since 2026-12-15 Home shows only the newest post (BR-NB-32). Each staff member gets a bell notification. Anyone with the Students module can hide a post for everyone. Switched on or off in Settings → Students → School news. Only one kind today: new enrolments. | Also shown on the noticeboard (Q8, §6 BR-NB-32 to 40). Nobody can write a school news post. |
| Notifications (the bell) | One message per event to the people it concerns, kept 180 days. Each person can switch any kind off in Settings → Notifications. **In the app only: nothing reaches a phone that isn't using the app.** | Tells staff a notice was posted; the notice itself lives on the board. |
| How-to guides (Guides tab) | The school's lasting procedures (SOPs), with suggestions and approval. | A guide says how things are done, always. A notice says what's new or happening now. |
| Staff tab bar | Decided 2026-12-01: Home · Timetable · Career · Guides, with Pay a Home tile and Career also on Home's identity card (built, v1.220.0). *Changed 2026-12-29 (the user: "Every staff member gets Guides"; ADR 0068):* Guides shows for **every staff member**, whatever their access role; writing and approving guides keep their gates. ~~Guides shows only with the Operation module.~~ | **Notices** takes Career's tab; Career opens from Home's identity card (BR-NB-25). |

**Goal:** a **Notices** tab in the staff app, in Career's place, where staff read the school's notices and the school news.
Only people given the right to post may post. Where a notice matters (a policy, a procedure), the poster can ask staff to
confirm they've read it and can see who hasn't.

**How we'll know it works:**
- Every staff member can find any current notice in two taps from Home.
- For a notice that asks for confirmation, the poster sees at a glance who has and hasn't confirmed, without asking around.
- A new joiner sees the current notices, and confirms the ones that ask for it, in their first week.
- Fewer policy announcements in WhatsApp groups (the user can judge this; the app can't measure it).

## 2. Actors
| Actor | What they do here |
|---|---|
| Anyone who may post staff notices (the access function "Post staff notices", through their access roles; by default the Principal, HR Manager and HR Director roles) | Writes, posts, edits, pins, withdraws, puts back and deletes notices, theirs or anyone's; sees each notice's read list and history; reminds staff who haven't confirmed; sets the default show-for length. |
| Admin | Everything above (admins have every function). |
| Anyone with the Students module | Hides a school news post for everyone (as today, from Home or from the board); switches school news on or off and sets how many days it shows (BR-NB-78). |
| Staff member (a sign-in linked to a staff record) | Reads the notices and school news meant for them; confirms "I've read this" when asked. Sees only their own status. |
| A sign-in with no staff record (an admin-only account) | Receives no notices and no school news notifications. If they may post, they manage notices as above. |
| The system | Posts school news when a child enrols (no person posts it). |

## 3. Scope
**In:**
- a Notices tab in the staff app, replacing Career in the bottom tab bar, for every staff member;
- writing, posting, editing, pinning, withdrawing and deleting notices, on the phone and on the desktop;
- who a notice is for: everyone, or chosen branches and / or departments;
- photos and PDFs attached to a notice, stored privately;
- seen records for every notice; optional "I've read this" confirmation, the read list and Remind;
- a "Show until" date on every new notice, pre-filled from a school-wide default length kept in Settings; the poster may
  change or clear it; past notices;
- school news (new enrolments) shown on the board as well as on Home, for a number of days set in Settings (§16);
- a bell notification when a notice is posted or re-sent;
- drafts.

**Out / later:**
- **Phone push, WhatsApp or email.** The app has none today. A notice reaches staff only when they open the app (see §11).
- Replies, comments or reactions. A noticeboard is one-way; questions go to the poster directly.
- Posting at a set future time (scheduling).
- A "confirm by" deadline, or automatic reminders.
- Audiences by position or by named people.
- Notices to parents. Parent communication is a different product (WhatsApp templates exist for leads).
- Translation. A notice is in whatever language the poster writes.
- Rich formatting (bold, lists, headings). Plain text with line breaks; web links can be tapped.
- Picking a How-to guide to link to (a web link to the guide in the text works).
- Search across notices.
- A set keep-time after which notices are removed by themselves.
- New kinds of school news (withdrawals, birthdays, staff joining). Today there is only one kind, new enrolments.
- School news that names the child's branch, or goes only to that branch's staff. A child's branch isn't recorded today,
  and the user chose to keep school news as it is (Q9 a, 2026-12-01).

## 4. User stories
- As someone who may post, I want to post "New pick-up procedure from 5 January" to every teacher, so everyone works the same
  way from day one.
- As someone who may post, I want to tell only one branch's staff that their branch is closed on a state holiday, so other
  branches aren't confused.
- As someone who may post, I want to see who hasn't confirmed reading the new safety policy, so I can follow up before an
  inspection.
- As someone who may post, I want event notices to end by themselves after a sensible time, so the board doesn't fill with
  old news.
- As a staff member, I want one place to find what management told us, and who's joining the school, so I don't scroll back
  through WhatsApp.
- As a new joiner, I want to see the notices that still apply, so I know what everyone else already knows.
- As a staff member, I want to see at once what's new and what I still need to confirm.

## 5. Use cases
### UC-NB-1 Post a notice
Actor: anyone who may post. Staff app → Notices (or the desktop page).
1. They start a new notice. Its Show until date is already filled in: today plus the school's default length (BR-NB-30).
2. They write a title and the text, and attach up to 5 photos or PDFs if needed (BR-NB-8).
3. They choose who it's for: everyone, or chosen branches and / or departments (BR-NB-5). The form says how many staff that
   is ("12 staff").
4. They choose whether to pin it and whether to ask staff to confirm they've read it. They keep, change or clear the Show
   until date (cleared = no end).
5. The form reminds them, quietly, not to put children's or staff's personal details in a notice (BR-NB-26).
6. They press Post. The notice appears at once for everyone in its audience, and each of them gets a bell notification.

*Alt:* the audience has nobody in it → Post stays off, with the reason (BR-NB-7).
*Alt:* the Show until date is before today → Post stays off, with the reason (BR-NB-19).
*Alt:* they press Save draft → it's kept as a draft, seen only by those who may post, and nobody is told (BR-NB-10).
*Alt:* a required field is empty or too long → Post stays off, with the reason.

### UC-NB-2 Read notices
Actor: staff member. Staff app → Notices tab.
1. The list shows the notices meant for them: those waiting for their confirmation first, then pinned ones, then the rest
   (notices and school news together), newest first (BR-NB-12). Unread notices and unread school news are marked. The tab
   shows how many of them are unread.
2. They open a notice: title, when it was posted, "Edited" if it was (not who posted it, BR-NB-9), the text and the attachments. Opening it marks it
   seen (BR-NB-13).
3. If it asks for confirmation, they press "I've read this" (wording: the designer's). It's recorded with the time
   (BR-NB-14).
4. School news in the list is marked as automatic, with no poster's name (BR-NB-33). Being shown in their Notices list
   marks a school news post seen (BR-NB-39).
5. Past notices (after their Show until date) are in a separate list, still readable (BR-NB-19).

### UC-NB-3 Follow up on a notice
Actor: anyone who may post.
1. They open a posted notice. They see how many in the audience have seen it and (if asked) confirmed it, and the read list:
   each person, with Seen, Confirmed (with the time) or Not yet (BR-NB-16).
2. On a notice that asks for confirmation, they press Remind. Everyone who hasn't confirmed gets a bell notification
   (BR-NB-17).

### UC-NB-4 Change, withdraw or delete a notice
Actor: anyone who may post, on any notice, theirs or another's (BR-NB-23).
1. **Edit:** they change any part of it, audience and Show until included. The notice shows "Edited" with the date. If it
   asks for confirmation, they choose: keep the confirmations (a small fix), or ask everyone again (an important change),
   which makes it unread and Not yet for everyone again (BR-NB-20). Switching on "Ask staff to confirm" on a posted notice
   does the same (BR-NB-41); switching it off stops asking (BR-NB-42).
2. **Pin / unpin:** at once, nobody is told.
3. **Withdraw:** the notice leaves every staff list at once. It's kept, with its read list, in the history that those who
   may post can see, marked withdrawn, with who and when. It can be put back (BR-NB-21).
4. **Delete:** any notice, draft or posted, confirmed or not. A confirmation dialog first; where staff have confirmed it,
   the dialog says how many and that the record of it will be lost (BR-NB-22). The notice, its attachments and its read list
   are removed for good; a short deletion record stays in the history (BR-NB-31).

### UC-NB-5 School news on the board
Actor: the system; staff member; anyone with the Students module.
1. A child is given a package with a start date no more than 30 days past (or the person enrolling ticked Announce to
   staff, BR-NB-72), and school news is switched on (Settings → Students → School news). The system posts "New student
   joining <programme> (<age>Y)" with the start date and the month's total (BR-NB-34, 35, 83).
2. It shows on every staff member's Home and on their Notices board, marked as automatic school news (shown as the New
   students category, BR-NB-50, and in both places dressed as a welcome, BR-NB-76), for the days set in Settings → Students →
   School news (4 unless changed, BR-NB-77, 79) (BR-NB-32, 33, 36). It counts in each staff member's Notices tab unread number until it's shown to them in their Notices
   list (BR-NB-39); seeing it on Home doesn't count.
3. Each staff member gets the School news bell notification, as today; it opens the board, which shows the post and so
   marks it seen (BR-NB-38, 39).
4. Someone with the Students module may hide it, from Home or from the board; it comes off both for everyone (BR-NB-37).

## 6. Business rules
Rules on school news (BR-NB-32 to 40) describe today's school news as built and add only where it shows; a change to school
news itself is a change to these rules. Rules on notice categories and the board's category filter are BR-NB-43 to 61, in
§14.5.

| ID | Rule | Source |
|---|---|---|
| BR-NB-1 | **What it is.** The staff noticeboard is where the school posts notices to its own staff, and where staff also see the school news. It's one-way: staff read notices and, when asked, confirm them. They don't reply, comment or react. | User 2026-12-01 ("staff noticeboard … can announce"; "the new enrolment should show in the board too"); one-way: BA |
| BR-NB-2 | **Who may post.** Anyone whose access roles include the function **"Post staff notices"** may write, post and manage notices, and so may admins. It comes from access roles (configurable), never from a job title or position name. The server refuses the same actions from anyone else. The function sits under the **HR** module: a role given it also opens the HR module, including the staff records of the holder's team. The school accepts this; a role meant only for posting can't be made without HR. | User 2026-12-01 (Q1: "configurable access function, never tied to a job title"); HR module: user 2026-12-01, on the architect's plan, chosen knowingly; ADR 0002 |
| BR-NB-3 | **Who has it by default.** The built-in **Principal**, **HR Manager** and **HR Director** roles. No other built-in role has it. A role the school builds in Settings → Access roles may include it. Anyone who holds one of these roles (directly or through their position) may post. | User 2026-12-01 (Q1 a) |
| BR-NB-4 | **Who receives notices.** Only a staff member: an activated sign-in linked to a staff record who hasn't left. A sign-in without a staff record receives none. Staff who have left drop out of every audience; the seen and confirmed records they made stay on the notice. | BA, as school news and the new-timetable notification (staff only) |
| BR-NB-5 | **Who a notice is for.** Each notice has an **audience**: **Everyone**, or one or more **branches**, one or more **departments**, or both. With branches chosen, a staff member is in it if they work at any of them. With departments chosen, if their position is in any of them. With both, they must match both (e.g. "Academic staff at Branch A"). Someone at two branches gets a notice once. | User 2026-12-01 (Q2 c) |
| BR-NB-6 | **The audience is worked out now, not when the notice was posted.** Someone who joins, or moves into the audience (a new branch, a new position), sees its current notices, including those asking for confirmation, and is asked to confirm. Someone who moves out no longer sees it and leaves its read list; confirmations they gave are kept in the notice's history. Nobody gets a notification for a notice just because they moved into its audience. | User 2026-12-01 (Q2 c, "worked out live") |
| BR-NB-7 | **No empty audience.** A notice can't be posted, or saved with an audience change, while its audience has nobody in it. The form shows how many staff are in the audience, and the reason when it's none. | BA; house rule (disable until valid) |
| BR-NB-8 | **What a notice holds.** A **title** (required; up to 120 characters); a **text** (required; plain text with line breaks, up to 5,000 characters; web links can be tapped); **attachments** (optional; up to 5, each a photo or a PDF of up to 10 MB); **Pinned** (on / off, off by default); **"Ask staff to confirm they've read it"** (on / off, off by default); **Show until** (a date, pre-filled, may be cleared; BR-NB-19, 30). | Attachments: user 2026-12-01 (Q4 b); title and text limits: BA proposal, the user may change them |
| BR-NB-9 | **When it was posted** shows on every notice: staff see the date and time it was posted (Malaysia time) and, if edited, "Edited" with the date; board and Past notices rows show only the date. **Staff never see who posted it.** Those who may post, and admins, see the poster (and who edited it) in HRMS → Staff notices: the list, the notice page, the history, and Drafts ("Edited by …"). | User 2026-12-01 ("no need to show who publish"); BA |
| BR-NB-10 | **Drafts.** A notice can be saved as a draft before posting. A draft is seen only by those who may post. Nobody is told about it, and it has no read list. | BA |
| BR-NB-11 | **Telling staff.** Posting a notice sends a bell notification to everyone in its audience except the poster: "New notice: <title>", opening the notice. Like every notification, a staff member may switch this one off in Settings → Notifications. That stops only the bell: the notice still shows as unread in Notices, and a confirmation is still asked for. | BA; switch-off: as built for every notification |
| BR-NB-12 | **Order in Notices.** First, notices waiting for this person's confirmation; then pinned notices; then the rest, notices and school news together. Newest first within each group. Unread notices and unread school news are marked, and the Notices tab shows how many of them are unread (school news counts, BR-NB-39, 40; the look is the designer's). How many rows show at once: §15 (BR-NB-63 to 69). | BA; school news in the count: user 2026-12-01 (Q10) |
| BR-NB-13 | **Seen.** Opening a notice marks it seen for that person, with the time. It's recorded for every notice, happens by itself and can't be undone. Seen isn't the same as confirmed. | User 2026-12-01 (Q3 b: "seen is always tracked") |
| BR-NB-14 | **Confirming.** On a notice that asks for it, each person in the audience can press "I've read this" once. It's recorded with the time and can't be undone by them. Until they press it, the notice stays at the top of their Notices list. Asking for confirmation is chosen per notice. | User 2026-12-01 (Q3 b) |
| BR-NB-15 | **Confirming means "I've read it", never "I agree".** The button and its record say only that the person has read the notice. A notice can't change anyone's terms of employment (hours, pay, leave): such a change needs the employee's own agreement, made separately. | ⚠ Employment Act 1955: a change to contract terms generally needs the employee's agreement. To confirm with the user; BA |
| BR-NB-16 | **The read list.** For each posted notice, those who may post (and admins) see everyone in its current audience with their status: **Not yet**, **Seen** (with the time) or **Confirmed** (with the time), and the totals ("9 of 12 confirmed"; on a notice not asking for confirmation, "10 of 12 seen"). A staff member sees only their own status, never anyone else's. | User 2026-12-01 (Q3 b); privacy: BA |
| BR-NB-17 | **Remind.** On a notice that asks for confirmation, those who may post can press Remind. Everyone in the audience who hasn't confirmed gets a bell notification: "Please confirm you've read: <title>". Remind can be pressed at most once a day for each notice; the button says when it was last used. | User 2026-12-01 (Q3 b: "with a read list and Remind"); once a day: BA |
| BR-NB-18 | **Pinned.** A pinned notice stays above unpinned ones (BR-NB-12) until it's unpinned or its Show until date passes. Pinning and unpinning tells nobody. | BA |
| BR-NB-19 | **Show until.** A notice with a Show until date is current until the end of that day (Malaysia time). Then it moves to **Past notices**, still readable by its audience, no longer pinned, and no longer asking for confirmation; its read list is kept as it was. A notice whose date was cleared stays current until it's withdrawn or deleted. The date can't be before today when the notice is posted or saved. | User 2026-12-01 (Q5: "optional show until, but default to a fixed end"); cut-off: BA |
| BR-NB-20 | **Editing a posted notice.** Every part may be changed. The notice shows "Edited" with the date. Nobody is told by default. On a notice that asks for confirmation, the editor chooses: **keep the confirmations** (for a small fix), or **ask everyone again**, which clears both Seen and Confirmed: the notice is unread again for everyone in its audience and shows Not yet for each of them on the read list. The earlier seen and confirmed records go to the notice's history, and the audience (except the editor) is told "Updated notice: <title>". When the audience grows, the people newly in it are told "New notice: <title>"; people taken out of it stop seeing it. | BA; "ask everyone again" clears Seen: user 2026-12-01, on the architect's plan |
| BR-NB-41 | **Switching on "Ask staff to confirm" for a posted notice** counts as asking everyone again (BR-NB-20): Seen is cleared, the notice is unread again and Not yet for everyone in its audience, earlier seen records go to the history, and the audience (except the editor) is told "Updated notice: <title>". | User 2026-12-01, on the architect's plan |
| BR-NB-42 | **Switching off "Ask staff to confirm" for a posted notice**: the notice stops asking. Nobody is told. Seen records stay as they are, the confirmations already given stay in the notice's history, and the read list shows Seen or Not yet. Remind is no longer offered. | User 2026-12-01 (Q11: "Stops asking, quietly") |
| BR-NB-21 | **Withdrawing.** A withdrawn notice leaves every staff member's lists (current and past) at once. It's kept, read-only, with its read list, in the history that those who may post can see, marked withdrawn with who and when. It can be put back; putting it back tells nobody. | User 2026-12-01 (Q6: "Withdraw still exists") |
| BR-NB-22 | **Deleting.** Anyone who may post can delete any notice at any time: a draft, a posted notice, a withdrawn one, a past one, whether or not staff have confirmed it. Deleting asks for confirmation first. When staff have confirmed it, the dialog says so ("9 staff confirmed reading this. Deleting it removes that record for good."). Deleting removes the notice, its attachments and every seen and confirmed record on it, for good; it can't be put back. **Risk, accepted by the user:** deleting a confirmed notice loses the record that staff were told; Withdraw keeps it. | User 2026-12-01 (Q6: "Delete any time"); dialog wording: BA, the designer's to finalise |
| BR-NB-23 | **Who manages a notice.** Anyone who may post may edit, pin, remind, withdraw, put back and delete **any** notice, not only their own (so one can cover for another). The notice records who made each change. | User 2026-12-01 (Q7 a) |
| BR-NB-24 | **History.** Each notice records: who posted it and when; each edit (who, when, and the earlier title and text when confirmations were asked again); pin and unpin; each Remind; withdraw and put back; and each person's seen and confirmed times. Records can't be edited. Those who may post, and admins, can read it. | BA |
| BR-NB-25 | **Where staff find it.** In the staff app's bottom tab bar, **Notices** (the tab's name; user 2026-12-01: keep "Notices", not "Board") takes Career's place, for every staff member: no module or function is needed to read. Career opens from Home's identity card. Those who may post also reach notices from the desktop. | User 2026-12-01 ("the career can be swapped"); tab order and desktop entry: the designer's |
| BR-NB-26 | **No personal details in a notice.** A notice is read by many staff, so the posting form reminds the poster not to put in children's personal details (a name with health, family or behaviour details) or staff's pay, health or disciplinary matters. The app can't check this; the poster is responsible. A matter about one child belongs in that child's record; a matter about one staff member goes to them directly. | ⚠ PDPA 2010 (amended 2024): personal data used only for its purpose and seen only by those who need it. To confirm with the user; BA |
| BR-NB-27 | **Attachments stay private.** Attachments are opened only by signed-in people who can see the notice (its audience, those who may post, admins), never through a public link. A photo that shows children may be attached only where the school's own parent-consent policy allows staff-internal use; the posting form says so. | User 2026-12-01 (Q4 b: "stored privately"); ⚠ PDPA (children's photos need parents' consent), to confirm |
| BR-NB-28 | **Phone first.** Reading, confirming, posting and following up all work on a phone-width screen, as well as on the desktop. | User 2026-12-01 ("in the staff app"); house rule (phone view) |
| BR-NB-29 | **The default show-for length** is one school-wide setting, **"Show new notices for"**, a number of days, on a **Staff notices** page in Settings (proposed under HRMS → Employee Relations; the place is the designer's). Those who may post staff notices, and admins, may change it; the server refuses anyone else. Allowed: a whole number from **1 to 365** days. Starting value: **30 days**. A value outside the range isn't saved: Save stays off with the reason (it's never changed silently). The setting itself can't be "no end"; a single notice can (BR-NB-30). | User 2026-12-01 (Q5: "default to a fixed end that can be set in a settings"); name, range, 30 days: BA recommendation |
| BR-NB-30 | **Pre-filling Show until.** When a new notice is started, its Show until date is filled in as the day it's started plus the setting's days (e.g. started 1 December, 30 days → 31 December). The poster may change it to any date from today on, or clear it (no end). Once filled in, the date is the notice's own: it never moves by itself, including when a draft is posted days later, and changing the setting changes no existing notice or draft. | User 2026-12-01 (Q5: "The poster can change or clear it"); fixed once filled: house rule (no silent changes) |
| BR-NB-31 | **What deleting keeps.** The notice's history keeps one short **deletion record** for a deleted posted notice: its title, who posted it and when, who deleted it and when, and how many staff had seen and confirmed it at that moment ("9 of 12 confirmed"). It keeps no text, no attachments and no names of who read it. Those who may post, and admins, see it in the history marked deleted. A deleted draft leaves no record. | BA (so the school can still tell a notice existed and was deleted; what's wanted gone is gone) |
| BR-NB-32 | **School news on the board.** Every school news post shows on the Notices board as well as on Home, for the same staff and the same show-for period (BR-NB-77, 79). On Home **only the newest** post still in the period and not hidden shows (user, 2026-12-15: "always show the latest only. no need show the past"; was at most 5); with none, Home shows none. It's dressed as a welcome since 2026-12-09 (BR-NB-76), and "See all" opens the board. On the board every school news post still within that period is listed (no limit), 15 rows at a time with the rest of Latest (BR-NB-63, 64). It's the same post in both places, not a copy. | User 2026-12-01 (Q8: "show school news in Notices too"; "the new enrolment should show in the board too"); no limit on the board: BA; Home shows only the newest: user 2026-12-15 |
| BR-NB-33 | **School news is marked as automatic.** On the board a school news post shows as the built-in category **New students** (BR-NB-50: the children icon, its colour and name; this replaces the "School news" label) and shows no poster's name, only when it was posted. It's never shown as written by a person. | User 2026-12-01 (Q8); New students: user 2026-12-01 (§14, Q14); BA |
| BR-NB-34 | **What school news says.** Only the programme and age group the child is enrolled in, and the start date. **Start date today or later:** title "New student joining Full Day (4Y)", text "Starts Tue 15 Dec." **Start date passed:** title "New student joined Full Day (4Y)", text "Started Mon 30 Nov." The date shows the weekday, day and short month. The year is added only when it isn't the year the post is made in, Malaysia time ("Starts Mon 4 Jan 2027." when posted in December 2026). With no start date recorded, the enrolment date is used. The month's total follows (BR-NB-83 to 87). Posts made before this wording keep their words. How school news looks: BR-NB-76. **Never** the child's name, photo, parents, fees, health or any other detail. A staff-wide post shows nothing more than this. | As built (school news, v1.20x); earlier wording ("Great news — …", "warm welcome"): user 2026-12-09 ("new enrolment should be a excited news, and why new 'friends'"); shorter wording: **user**, 2026-12-15 (designer's proposal: the School news card was the tallest on staff Home for one sentence); year only when different: user, 2026-12-15, Q27 (b); "joined" once started: user, 2026-12-15, Q28 (a); enrolment date when no start date: as built; ⚠ PDPA (children's names and photos only with parent consent; minimum data), to confirm |
| BR-NB-35 | **When school news is posted.** Once per child, when the child is given a package (enrolled), while Settings → Students → School news ("Share new enrolments") is on. On the enrolment forms, **whoever enrols the child chooses** (BR-NB-72 to 75). Children added by an import are posted unless the start date is more than 30 days past (old records aren't news). Switching the setting off stops new posts on both Home and the board; posts already made stay for the show-for period (BR-NB-77). New enrolments are the only kind of school news. | As built; the choice: user, 2026-12-08 |
| BR-NB-70 | **The first day the Enroll Student form fills in.** On the Leads page, First Day of School starts as the **latest** of three Malaysia dates: **7 days after the visit** (or after the enquiry, with no visit), **today**, and **1 January of the lead's Enrollment Year**. So it's never past, and a child for next year's intake starts on 1 January, with that year's package and no fee before it. It's only a starting value: the admin may type any date, a past one included. The first day matters twice: fees count as revenue from it, and it decides how Announce to staff starts (BR-NB-73). (An enrolment rule, kept here until Students has its own document.) | Fix, 2026-12-08: the user enrolled a child and staff saw no school news; the form had filled in 28 April. 1 January: **user**, 2026-12-08 ("yes, next year childern default to 1 January"; question 20). Built, in production since 2026-12-14 (v1.234.0), the 1 January part included |
| BR-NB-71 | ~~The Enroll Student form says when staff won't be told.~~ **Removed 2026-12-08**, before it was built: replaced by BR-NB-72 to 75, when the user asked to choose. | — |
| BR-NB-72 | **Whoever enrols a child chooses whether to announce it.** The three enrolment forms (Enroll Student on Leads, Add Student, and Add sibling) each have an **Announce to staff** tick box (wording: the designer's). **Ticked:** it's posted as school news, with its bell, whatever the first day. **Not ticked:** no post and no school news bell. Either way the child is enrolled the same, and the "new student" bell to those who get it is unaffected. The choice is made once, when enrolling. | **User**, 2026-12-08: "when someone enrolle a student, allow the user to choose whether to announce the good news". All three forms: main session's reading |
| BR-NB-73 | **How it starts.** Ticked when the first day is later, today or up to **30 days past** (Malaysia date; with no first day, the payment date); not ticked when it's older. It follows the date until the person clicks the box; from then on it stays as they set it, whatever the date. | Main session's reading, 2026-12-08; BA agrees |
| BR-NB-74 | **An old first day is pointed out.** While the first day is more than 30 days past, a line by the box says so, e.g. "The first day was more than 30 days ago." It shows whether or not the box is ticked, and blocks nothing. It's why the box starts off, and often the first sign of a mistyped date, which also miscounts fees. | BA, keeping the point of question 19 (c), which the user agreed |
| BR-NB-75 | **School news switched off.** The box still shows, not ticked and disabled, with the reason: "School news is off in Settings." The server posts nothing then, whatever it's sent. | Main session's reading, 2026-12-08; house rule (never hide a control) |
| BR-NB-36 | **School news never asks for anything.** It never asks for confirmation, is never pinned, has no read list (nobody sees who opened it), and doesn't go to Past notices: when its show-for period ends (BR-NB-79, 80) it leaves the board and Home together. Nobody can edit, withdraw or delete it; it can only be hidden (BR-NB-37). | User 2026-12-01 (Q8; Q10: "never-confirmable and never-pinned"); no Past notices: BA |
| BR-NB-37 | **Hiding school news.** Anyone with the Students module (and admins) may hide a school news post, from Home or from the board, after a confirmation dialog. Hiding takes it off Home and the board for every staff member, at once. Who hid it and when is recorded. It can't be put back. Having "Post staff notices" alone doesn't allow hiding. | As built (school news); board: BA |
| BR-NB-38 | **School news audience and bell.** School news goes to every staff member (every activated sign-in linked to a staff record), whatever their branch or department, as today; it doesn't name a branch. Each gets the **School news** bell notification (its own kind in Settings → Notifications, separate from Staff notices), which now opens the post on the board instead of Home. | As built (audience, notification kind); user 2026-12-01 (Q9 a: as today); opens the board: BA |
| BR-NB-39 | **School news counts as unread until seen on the board.** Each staff member has their own seen record for each school news post, with the time. It's recorded when the post is shown to them in their Notices list (opening the Notices tab, or the bell opening the board); a school news post has nothing more to open. Until then it counts in the Notices tab's unread number. Seeing it on Home doesn't count as seen. Switching off the School news bell doesn't change this. A staff member who joins while a post is shown has it unread too. | User 2026-12-01 (Q10: "new enrolment actually tied to the staff profit sharing, more enrolment mens more to share. it's for motivaiton"); seen when shown in the Notices list, not on Home: user 2026-12-01, on the architect's plan |
| BR-NB-40 | **School news leaves the unread count when it leaves the board.** When its show-for period ends (or a shorter period set in Settings takes it off, BR-NB-80), or when it's hidden, a school news post no longer counts as unread for anyone, whether they opened it or not. Its seen records are kept with the post and shown to nobody. | BA, as recommended to the user 2026-12-01 |

## 7. Acceptance criteria
| ID | Given / When / Then | Rules |
|---|---|---|
| AC-NB-1 | Given a staff member with the built-in Principal role, and another with HR Manager, and another with HR Director, then each can post a notice. Given a staff member whose only role is Teacher or Supervisor, then they see no way to post, and a post sent straight to the server is refused. | 2, 3 |
| AC-NB-2 | Given a custom access role with "Post staff notices", when it's given to a staff member, then they can post, and the role also opens the HR module for them (the function can't be picked without HR). When it's taken away, then they can't post, and the notices they posted stay. | 2, 3 |
| AC-NB-3 | Given an admin, then they can post and manage notices. Given an admin account with no staff record, then no notice is ever sent to it. | 2, 4 |
| AC-NB-4 | Given a notice for Everyone, when it's posted, then every staff member who hasn't left sees it in Notices and gets "New notice: <title>" in the bell, except the poster. | 4, 5, 11 |
| AC-NB-5 | Given staff at Branch A and Branch B, and one at both, when a notice for Branch A is posted, then Branch A's staff and the one at both see it (once) and are told; Branch B-only staff neither see it nor are told. | 5 |
| AC-NB-6 | Given a notice for Branch A and the Academic department, then an Academic staff member at Branch A sees it; a Support staff member at Branch A and an Academic staff member at Branch B don't. | 5 |
| AC-NB-7 | Given an audience that matches nobody (e.g. a department with no staff), then the form shows "0 staff" and Post stays off with the reason. A post sent straight to the server with that audience is refused. | 7 |
| AC-NB-8 | Given a current notice for Branch A that asks for confirmation, when a new staff member joins at Branch A, then they see it at the top of Notices waiting for their confirmation, and they get no notification for it. When a Branch A staff member moves to Branch B, then they no longer see it and they leave its read list, and the confirmation they gave is still in its history. | 6, 14 |
| AC-NB-9 | Given the form, then Post stays off until there's a title (at most 120 characters) and text (at most 5,000), with the reason shown. A sixth attachment, a file over 10 MB, or a file that isn't a photo or PDF is refused with the reason. | 8 |
| AC-NB-10 | Given a posted notice, then a staff member sees the date and time it was posted, in Malaysia time, and no poster name on the notice or on its board or Past notices row (only the date). After an edit, it also shows "Edited" with the date. Someone who may post sees the poster in HRMS → Staff notices (list, notice page, history) and "Edited by …" in Drafts. | 9, 20 |
| AC-NB-11 | Given a notice saved as a draft, then only those who may post see it, nobody is told, and a staff member sending a request straight to the server can't read it. When it's posted, then it behaves as AC-NB-4. | 10 |
| AC-NB-12 | Given a staff member who switched off notice notifications, when a notice for them is posted, then no bell notification arrives, but the notice shows as unread in Notices and the tab's unread count goes up. | 11, 12 |
| AC-NB-13 | Given three notices for a staff member: one asking for their confirmation, one pinned, one plain and newer, then Notices lists them in that order: confirmation, pinned, plain. | 12, 18 |
| AC-NB-14 | Given an unread notice that doesn't ask for confirmation, when the staff member opens it, then it's marked seen with the time, the unread count drops by one, and the read list shows them as Seen. | 13, 16 |
| AC-NB-15 | Given a notice asking for confirmation, when the staff member presses "I've read this", then the read list shows them Confirmed with the time, the notice leaves the top group, and they can't undo it. The button never says "I agree". | 14, 15 |
| AC-NB-16 | Given a notice for 12 staff, 9 of whom confirmed, then someone who may post sees "9 of 12 confirmed" and each person's status. A staff member in the audience sees only their own status; asking the server for the read list as a staff member without the function is refused. | 16 |
| AC-NB-17 | Given that notice, when someone who may post presses Remind, then only the 3 who haven't confirmed get "Please confirm you've read: <title>". Remind is then off for that notice until the next day, and says when it was last used. | 17 |
| AC-NB-18 | Given a notice with Show until 31 December, then on 31 December it's current; on 1 January (Malaysia time) it's under Past notices, not pinned, not asking for confirmation, and its read list is as it was on 31 December. | 19 |
| AC-NB-19 | Given a notice asking for confirmation with 5 confirmations, when someone who may post fixes a typo and keeps the confirmations, then the 5 stay and nobody is told. When they change it again and choose "ask everyone again", then everyone is Not yet (no one Seen or Confirmed), the notice is unread again for everyone and raises their Notices tab count, the earlier seen and confirmed records and the earlier text are in its history, and the audience, except the editor, gets "Updated notice: <title>". | 20, 24 |
| AC-NB-20 | Given a notice for Branch A, when it's edited to Everyone, then Branch B's staff see it and get "New notice: <title>", and Branch A's staff aren't told again. When it's edited back to Branch A, then Branch B's staff no longer see it. | 20, 6 |
| AC-NB-21 | Given a posted notice, when it's withdrawn, then no staff member sees it (current or past), and the history shows it withdrawn with who and when, with its read list. When it's put back, then its audience sees it again and nobody is told. | 21, 24 |
| AC-NB-22 | Given a posted notice that 9 of 12 staff confirmed, when someone who may post presses Delete, then the dialog says 9 staff confirmed it and that the record will be lost. When they confirm, then no staff member sees it, its attachments can't be opened (even with the address), its seen and confirmed records are gone, and the history shows one deletion record: title, posted by and when, deleted by and when, "9 of 12 confirmed", with no text and no names. Given a draft, when it's deleted, then it's gone and leaves no record. | 22, 31 |
| AC-NB-23 | Given a notice posted by one person who may post, then another person who may post can edit, pin, remind, withdraw, put back and delete it, and the history shows who did each. | 23, 24 |
| AC-NB-24 | Given any staff member on a phone, then the bottom tab bar shows Notices and no Career tab, whatever their access roles (the order is the designer's); Career opens from Home's identity card, with Home highlighted. A staff member with no Operation module sees Notices too (no Guides). | 25 |
| AC-NB-25 | Given the posting form, then it shows the reminder not to include children's or staff's personal details, and that photos showing children need the school's parent consent. | 26, 27 |
| AC-NB-26 | Given a notice with an attachment, then a staff member in its audience can open the attachment; a signed-in staff member outside the audience, and anyone not signed in, can't (even with the address). | 27 |
| AC-NB-27 | Given a phone-width screen, then a staff member can read and confirm a notice, and someone who may post can post one with a photo, choose its audience, and see its read list, without sideways scrolling. | 28 |
| AC-NB-28 | Given a fresh school, then Settings → Staff notices shows "Show new notices for" as 30 days. Someone who may post can change it to 14; a staff member without the function doesn't see the page, and a change sent straight to the server is refused. Typing 0, 366, 2.5 or leaving it empty keeps what was typed, shows the reason, and keeps Save off. | 29 |
| AC-NB-29 | Given the setting is 30 days, when someone starts a new notice on 1 December, then Show until is already 31 December. When they clear it and post, then the notice has no end and is still current a year later. When they set it to 30 November instead, then Post stays off with the reason. | 19, 30 |
| AC-NB-30 | Given a draft started on 1 December with Show until 31 December, when the setting is changed to 14 days and the draft is posted on 5 December, then its Show until is still 31 December; no existing notice's date has changed. | 30 |
| AC-NB-31 | Given school news is on and today is in December 2026 (Malaysia), when a child is given a Full Day (4Y) package starting 5 January 2027, then every staff member sees "New student joining Full Day (4Y)" with "Starts Tue 5 Jan 2027." followed by the month's total, on Home and on the Notices board, shown as New students with no poster's name, and gets the School news bell, which opens the post on the board. Given a Full Day (4Y) package that started on Monday 30 November 2026, then it reads "New student joined Full Day (4Y)" with "Started Mon 30 Nov." followed by the month's total. Given a package starting today, Tuesday 15 December 2026, then it reads "New student joining Full Day (4Y)" with "Starts Tue 15 Dec." (no year). The post shows no name, photo, parent, fee or other detail of the child, on the screen or in what the server sends. | 32, 33, 34, 38 |
| AC-NB-32 | Given a school news post, then on the board it has no "I've read this" button, no pin and no read list (someone who may post can't see who opened it). Someone who may post sees no Edit, Withdraw or Delete on it. With school news showing for 14 days (BR-NB-77), 15 days after it was posted, it's on neither Home nor the board, and not under Past notices. | 36 |
| AC-NB-33 | Given school news shows for 14 days (BR-NB-77) and 7 posts in the last 14 days, then Home shows only the newest and the board shows all 7, among the other notices by date, below pinned notices and notices waiting for confirmation. | 12, 32 |
| AC-NB-34 | Given a staff member with the Students module, when they hide a school news post from the board and confirm, then it's off the board and Home for every staff member, and who hid it and when is recorded. Given someone with "Post staff notices" but no Students module, then they see no Hide on school news, and a hide sent straight to the server is refused. | 37 |
| AC-NB-35 | Given school news is switched off in Settings → Students → School news, when a child enrols, then no post appears on Home or the board and nobody is told. Given a child imported with a start date 40 days ago, then no post is made. Given the same child given a package a second time, then no second post is made. | 35 |
| AC-NB-68 | Given today is 8 December (Malaysia), when the admin opens Enroll Student for a lead with Enrollment Year 2026 (or earlier) who visited on 21 April, then First Day of School is 8 December. Visited 5 December: 12 December. No visit, enquired 6 December: 13 December. At 7 AM on 8 December in Malaysia, it's never 7 December. Given the first case, when the admin enrols the child without changing anything and school news is on, then it's posted to staff, and revenue counts no fee before December. | 35, 70 |
| AC-NB-69 | Given the same form, when the admin types a first day 10 days ago, then it's accepted as typed, Announce to staff stays ticked, and school news says "Started …". When they type one 31 days ago, then it's accepted, the box unticks, the child is enrolled, and no school news is posted. | 35, 70, 73 |
| AC-NB-70 | Given today is 8 December 2026 (Malaysia) and a lead with Enrollment Year **2027** who visited on 21 April or 5 December 2026, when the admin opens Enroll Student, then First Day of School is **1 January 2027**, and the packages offered are 2027's. Visit on 28 December 2026: 4 January 2027. Opened on 10 January 2027 for the first lead: 10 January 2027. When the admin types 14 December 2026 instead, then it's kept as typed, with 2026's packages. | 70 |
| AC-NB-71 | ~~The note that staff won't be told.~~ **Removed 2026-12-08** with BR-NB-71. | — |
| AC-NB-72 | Given each of the three forms with school news on and a first day of today, then Announce to staff is ticked. When the child is enrolled as it is, then school news is posted once and staff get its bell. When it's unticked first, then the child is enrolled, there's no post on Home or the board and no school news bell, and those who get "new student" bells still get theirs. | 72, 35 |
| AC-NB-73 | Given today is 8 December 2026 (Malaysia) and the box not clicked, then a first day of 8 November (30 days past) has it ticked, 7 November (31 days) not ticked, and changing back to 8 November ticks it again. When the admin ticks it on 7 November and enrols, then school news is posted, saying "Started Sat 7 Nov." followed by the month's total. When they untick it on 8 December and then change the date to 1 January 2027, then it stays unticked. | 72, 73 |
| AC-NB-74 | Given a first day 31 days past, then the line saying so shows, ticked or not, and the form can still be saved. At 30 days there's no line. | 74 |
| AC-NB-75 | Given school news is off in Settings, then the box shows unticked and disabled with the reason, the child can be enrolled, and nothing is posted, even if the server is sent "announce". | 75, 35 |
| AC-NB-76 | Given an import (leads or students), then there's no choice: a start date 40 days past isn't posted; today's is. | 35 |
| AC-NB-36 | Given a staff member at Branch B only, when a child enrols, then they see the school news post (school news isn't limited by branch or department), and the post names no branch. | 38 |
| AC-NB-37 | Given a staff member with 2 unread notices, when a child enrols, then the Notices tab shows 3. When they see the post on Home, then the count stays 3. When they open the Notices tab (or the bell opens the board) and the post is shown in their list, then it's marked seen with the time and the count is 2. Given a staff member who switched off the School news bell, then the post still raises the count. | 12, 39 |
| AC-NB-38 | Given a staff member who hasn't opened a school news post, when its show-for period ends, then the post is gone and the count drops by one. Given another unopened post, when someone with the Students module hides it, then the count drops by one for every staff member who hadn't opened it, at once. | 40 |
| AC-NB-39 | Given a school news post posted 3 days ago, when a new staff member's account is activated, then it counts in their Notices tab until it's shown in their Notices list. | 39 |
| AC-NB-40 | Given a posted notice not asking for confirmation, 8 of 12 seen, when someone who may post switches on "Ask staff to confirm" and saves, then all 12 are Not yet, the notice is unread for each of them and at the top of their list waiting for confirmation, the 8 earlier seen records are in its history, and everyone in the audience except the editor gets "Updated notice: <title>". | 41 |
| AC-NB-41 | Given a posted notice asking for confirmation, 5 of 12 confirmed, when someone who may post switches it off and saves, then nobody is told, it no longer asks anyone to confirm, Remind isn't offered, the 5 confirmations are in its history, and the read list shows Seen or Not yet. | 42 |

## 8. Data, privacy and audit
- **What's recorded:** each notice (title, text, attachments, audience, pinned, confirmation asked, Show until, status:
  draft / posted / withdrawn), who posted it and when; each person's seen and confirmed times; the history (BR-NB-24); a
  deletion record for a deleted posted notice (BR-NB-31); the school-wide setting "Show new notices for". School news keeps
  what it records today (the post's text, when, and who hid it), plus each staff member's seen time for each post
  (BR-NB-39). Those seen records only drive the unread mark and count; no screen lists them (BR-NB-36, 40).
- **Who may see what:**
  - A notice and its attachments: its audience while it's posted; those who may post, and admins, always.
  - The read list, the history and deletion records: those who may post, and admins. A staff member sees only their own
    status.
  - School news: every staff member, for the show-for period set in Settings (4 days unless changed, BR-NB-77). Which child a post came from is kept only to avoid posting
    twice and is never shown or sent to a screen.
- **Personal data:** the read list is a record about staff (when each person read and confirmed). It's used to follow up a
  notice and as evidence that staff were told a policy. It isn't used for appraisals or pay unless the user decides so.
- **Children's data:** notices must not carry it (BR-NB-26); the app can't stop a poster typing it, so the form reminds them.
  School news carries only the programme, age group and start date (BR-NB-34).
- **Retention:** notices and their read lists are kept until someone who may post deletes them; there's no set keep-time and
  nothing is removed by itself. Deleting removes the notice, its attachments and its read records for good, leaving only the
  deletion record (BR-NB-22, 31). **Risk, accepted by the user (2026-12-01):** a deleted confirmed notice can no longer show
  that staff were told; withdrawing keeps that evidence.
- **Logging reads:** the read list is not pay, finance, appraisal or applicant data, so opening it isn't added to the access
  log (say if you want it to be).

## 9. Notifications and reports
| When | Who is told | Bell message | Kind (Settings → Notifications) | Opens |
|---|---|---|---|---|
| A notice is posted | Its audience, except the poster | "New notice: <title>" | Staff notices | The notice |
| An edit widens the audience | Only the people newly in it | "New notice: <title>" | Staff notices | The notice |
| An edit asks everyone to confirm again | Its audience, except the editor | "Updated notice: <title>" | Staff notices | The notice |
| Remind | Those in the audience who haven't confirmed | "Please confirm you've read: <title>" | Staff notices | The notice |
| A child enrols (school news on) | Every staff member, except whoever enrolled the child | The post's title and text, as today | School news (as today) | The post on the board (today: Home) |

The four notice kinds are one setting in Settings → Notifications ("Staff notices", from "Being on the staff"), as the
new-timetable notification. School news keeps its own setting. Switching either off stops the bell only (BR-NB-11).

No reports beyond the read list. Later, if asked: confirmation rate by notice or by branch.

## 10. Non-functional needs
- The server checks every rule (who may post or manage, who may read, who may hide school news, empty audience, Show until
  not in the past, the setting's range, Remind once a day), not only the screen.
- Reading is mobile-first; staff open Notices daily. The list must load fast on a phone with a weak signal; attachments load
  only when opened.
- **Volume:** a few notices a week; up to a few hundred staff; years of history. In a January intake, dozens of school news
  posts in a few weeks. The read list of one notice fits on one screen with scrolling.
- Dates and times in Malaysia time; months named.

## 11. Edge cases
- **Urgent news** (a flood closure tonight, a child-safety alert): the app has no phone push, so a notice reaches staff only
  when they open the app. Urgent matters still need a phone call or WhatsApp; the notice is the record that follows.
  Worth telling posters.
- **A child-specific safety matter** (e.g. a person not allowed to collect a child): this belongs in the child's record and
  pick-up list, seen by those who need it, not on a board every staff member reads (BR-NB-26).
- **State holidays differ by state.** A school with branches in different states posts holiday notices to the branch, not
  to Everyone (BR-NB-5).
- **"Confirm" isn't agreement.** A notice announcing new working hours doesn't change anyone's contract by being confirmed
  (BR-NB-15). HR still needs each person's agreement.
- **A lasting policy with the default end.** Every new notice ends after the default length unless the poster clears the
  date. A policy asking for confirmation that reaches its date goes to Past notices and stops asking, so a joiner after that
  date isn't asked to confirm it. Posters should clear the date on lasting policies; the form should make the date easy to
  see next to "Ask staff to confirm" (the designer's). Once §14 is built, new Policy & procedure notices start with no
  end date (BR-NB-51).
- **Deleting a confirmed notice** loses the record of who was told (BR-NB-22). The dialog says how many confirmed; Withdraw
  is the way to take it down and keep the evidence.
- **A poster loses the function or leaves:** their notices stay (posters still see their name in HRMS → Staff notices); others who may post manage them.
- **A branch or department is removed:** notices aimed only at it reach nobody; they stay in the history. Editing one asks
  for a new audience (BR-NB-7).
- **Someone at two branches** gets one copy of a notice aimed at both, and one notification.
- **The poster is in the audience:** they aren't notified of their own notice, and aren't counted as Not yet on its read
  list (they wrote it). *Recommendation; the architect may count them as Seen.*
- **Show until in the past** when posting or saving: refused, with the reason (BR-NB-19). A draft whose pre-filled date has
  passed keeps that date until the poster changes it; it's never moved silently (BR-NB-30).
- **Show until passes on a pinned notice** waiting for confirmations: it moves to Past notices; outstanding confirmations
  are no longer asked (BR-NB-19). If it still matters, the poster changes or clears the date.
- **Editing a past notice's Show until to a later date** (or clearing it) brings it back to current, and its confirmations
  are asked again only if the editor chooses to.
- **A staff member on long leave** (e.g. maternity) stays in the audience, shows Not yet, and sees everything on return.
- **Two people edit the same notice at once:** the later save must not silently overwrite the earlier one; the second
  person is told it changed (the architect's design).
- **Long titles** are shortened in the bell (the notice itself shows the full title).
- **Shadow Principal** (today's data): that position carries the built-in Principal role, so whoever holds it can post. If
  that's not wanted, give that position a different role.
- **January intake:** dozens of school news posts in a few weeks, each counting as unread until opened (BR-NB-39). That's
  wanted: each enrolment feeds the profit-sharing pool, and staff should notice it. They still sit below notices waiting
  for confirmation and pinned notices (BR-NB-12), so those aren't buried; and each post leaves the count when its show-for period ends
  (BR-NB-40).
- **School news is staff-wide in a multi-branch school:** a post doesn't say which branch the child joins, and goes to
  every staff member (BR-NB-38; user's choice, Q9).
- **A staff member who reads school news only on Home** still has it counted as unread until they open the Notices tab
  and it's shown in their list (BR-NB-39), or until its show-for period ends.
- **A custom role for a branch head who should only post notices** also opens HR, including their team's staff records
  (BR-NB-2). If that's too much for someone, give the posting to a role that already has HR, or post on their behalf.
- **A child enrolled and withdrawn while the post is shown:** the post stays until it's hidden or its show-for period ends (as today); someone
  with the Students module can hide it.

## 12. Open questions
| # | Question | Options | Recommendation | Answer (date) |
|---|---|---|---|---|
| 1 | **Who may post by default?** | (a) Principal, HR Manager, HR Director. (b) Only Principal and HR Manager. (c) (a) plus Operations Manager. | (a) | **(a)**, a configurable access function, never tied to a job title; admins can always post (user, 2026-12-01) |
| 2 | **Can a notice go to only some staff?** | (a) Everyone only. (b) Everyone, or chosen branches. (c) Everyone, or chosen branches and / or departments. (d) (c) plus positions or named people. | (c) | **(c)**, worked out live (user, 2026-12-01) |
| 3 | **"I've read this" confirmation?** | (a) Seen only. (b) Seen always, plus optional confirmation per notice, with a read list and Remind. (c) Every notice confirmed. | (b) | **(b)** (user, 2026-12-01) |
| 4 | **Attachments?** | (a) Text only. (b) Up to 5 photos or PDFs, 10 MB each. (c) (b) plus videos. | (b) | **(b)**, stored privately (user, 2026-12-01) |
| 5 | **Should notices end by themselves?** | (a) Optional Show until. (b) No end dates. (c) Every notice ends after a set time. | (a) | "Optional show until, but default to a fixed end that can be set in a settings" (user, 2026-12-01): BR-NB-19, 29, 30. Starting value 30 days, 1 to 365, no "no end" as the default (BA) |
| 6 | **Delete or withdraw, and how long to keep notices?** | (a) Delete only while nobody confirmed. (b) Delete any notice at any time. | (a) | **(b)** "Delete any time"; Withdraw still exists (user, 2026-12-01): BR-NB-22, 31 |
| 7 | **Who may change someone else's notice?** | (a) Anyone who may post, recorded who. (b) Only the poster, and admins. | (a) | **(a)** (user, 2026-12-01) |
| 8 | **School news and Notices.** | (a) Keep them separate. (b) Show school news in Notices too. | (a) | **(b)**, "the new enrolment should show in the board too" (user, 2026-12-01): BR-NB-32 to 40 |
| 9 | **Should school news say which branch the child joins?** Today a child has no branch recorded (only a package: programme and age group), so the post can't say the branch, and goes to every staff member. In a multi-branch school, staff at one branch learn of children joining another. | (a) As today: programme, age group and start date, to every staff member. (b) Record a child's branch (a separate change to enrolment), then add the branch to the post, still to everyone. (c) As (b), and send it only to that branch's staff. | **(a) now**. The board shouldn't wait on recording a child's branch. If you want (b) or (c), it becomes a backlog item for Students. | **(a)** as today (user, 2026-12-01): BR-NB-38 |
| 10 | **Does school news count as "new" on the Notices tab?** | (a) No: no seen record, not in the unread number, and gone after 14 days (not in Past notices). (b) Yes: it raises the unread number until opened. | (a). In a January intake it would keep the number high and hide the notices that need reading. | **(b) Yes** (user, 2026-12-01): "new enrolment actually tied to the staff profit sharing, more enrolment mens more to share. it's for motivaiton". Still never confirmable, never pinned. BR-NB-39, 40; it leaves the count when its 14 days end or it's hidden |
| 11 | **Switching off "Ask staff to confirm" on a posted notice.** The opposite case (switching it on) is decided: it asks everyone again (BR-NB-41). | (a) It stops asking, nobody is told, confirmations already given stay in the history, Seen stays. (b) Not allowed once posted: withdraw and post a new one. | **(a)**. Posters sometimes switch it on by mistake; undoing that shouldn't need a new notice. | **(a)** "Stops asking, quietly" (user, 2026-12-01): BR-NB-42 |
| 12 to 18 | **Notice categories** (2026-12-01). | See §14.9 | See §14.9 | Answered 2026-12-01, §14.9 |
| 19 | **A child enrolled today whose first day really was more than 30 days ago: should staff be told?** Today they aren't, and the admin isn't told that. | (a) As today. (b) Announce every child enrolled on the form; imports of old records stay silent. (c) Don't announce, but say so under the date, e.g. "More than 30 days ago, so staff won't be told. Fees count from April." | **(c).** Staff already know a child who has been in class for a month, so "a new friend is joining" would read wrong. More often the date is a mistake, and the line catches it before it also miscounts fees. | **(c)**, 2026-12-08 (user: "yes"); then, the same day, whoever enrols the child chooses → BR-NB-72 to 75 |
| 20 | **A lead for next year's intake.** The form takes the year, fees and age group from the first day. Enrolling a January 2027 child in December 2026 fills in a December date, so a 2026 package and a December fee unless the admin changes it. | (a) As built. (b) For a lead whose Enrollment Year is later than the filled-in date's, fill in that year's first school day (or 1 January). | **(b).** September to January is the main intake, so this is the common case now. | **(b), 1 January**, 2026-12-08 (user: "yes, next year childern default to 1 January") → BR-NB-70 |
| 21 | **How long may school news be set to show?** (§16) | (a) 1 to 30 days. (b) 1 to 14 days. (c) 1 to 60 days. | **(a).** Long enough to cover the year-end break; any longer and a January intake keeps dozens of old posts in everyone's unread count. | **(a)**, as recommended (user, 2026-12-15: "the open one follow what you suggest") |
| 22 | **How are the days counted?** (§16) | (a) From the moment of posting, days × 24 hours, as built (4 days: posted Monday 3:00 PM, gone Friday 3:00 PM). (b) Calendar days, to the end of a day, Malaysia time, as a notice's Show until (posted Monday, shown to the end of Friday). | **(a).** It's how it works today, and every post gets the same length whatever the hour it was made. | **(a)**, as recommended (user, 2026-12-15: "the open one follow what you suggest") |
| 23 | **What does the month's total count?** (§17) | (a) The school news posts made in the month: children announced to staff. (b) Every child given a package in the month, announced or not. (c) Children whose first day is in the month. | **(a).** It's what staff have seen, so it never disagrees with the posts. (b) counts children enrolled without the tick on purpose (an old first day, a data catch-up), and an import month would read "50 new enrolments": a student record doesn't say it came from an import. (c) makes a post in October count towards January. | **(a)**, as recommended (user, 2026-12-15: "the open one follow what you suggest") |
| 24 | **Which month?** (§17) | (a) The month the post is made, Malaysia time. (b) The child's start month. | **(a).** "In December" then means "signed up in December". Under (b), September to December enrolments for the January intake would all say "in January". | **(a)**, as recommended (user, 2026-12-15: "the open one follow what you suggest") |
| 25 | **Is the number fixed in the post, or worked out each time it's shown?** (§17) | (a) Fixed when the post is made. (b) Live: every post shows the month's current total. | **(a).** Each post stays true to its moment, reads as a running count (1, 2, 3 …), and the post stays one stored text, as the bell has. Under (b), all of December's posts would say the same number. | **(a)**, as recommended (user, 2026-12-15: "the open one follow what you suggest") |
| 26 | **Wording of the total.** (§17) | (a) "Our first new enrolment in December!" / "That's 3 new enrolments in December so far!" (b) The same with "new students". (c) The same with "new friends". | **(a).** "Enrolments" matches the month counted (the signing-up month, Q24): "3 new students in December" next to "Starting Mon 4 Jan 2027" reads as if they start in December. | **(a)**, as recommended (user, 2026-12-15: "the open one follow what you suggest") |
| 27 | **The year in the start date** (shorter wording, 2026-12-15). The approved example "Starts Tue 15 Dec." has no year. | (a) Never show it. (b) Show it only when the start date is in a different year from the posting date, Malaysia time. (c) Always show it, as before. | **(b).** The common case stays as short as approved; January-intake posts made from September to December stay clear ("Starts Mon 4 Jan 2027."). | **(b)**, as recommended (user, 2026-12-15): BR-NB-34 |
| 28 | **Title once the start date has passed** (shorter wording, 2026-12-15). The proposal gave only "joining". | (a) "New student joined Full Day (4Y)". (b) "New student in Full Day (4Y)". (c) "New student joining Full Day (4Y)" in every case. | **(a).** Keeps the joining / joined split and tells staff the child is already in class, which "Say hello" used to carry. | **(a)**, as recommended (user, 2026-12-15): BR-NB-34 |

## 13. Implementation notes (for developers)
- **Access:** modules in `src/constants/authModules.ts`; functions and built-in roles in `src/constants/accessRoles.ts`
  (`ACCESS_FUNCTIONS`, `BUILT_IN_ROLES`). The built-in **Principal** role takes every function except profit publishing
  (`ACCESS_FUNCTION_KEYS.filter(…)`), so a new function reaches it automatically; **HR Manager** and **HR Director** list
  their functions by hand and need it added. The function belongs to the **HR** module (user, 2026-12-01; BR-NB-2), so the
  new setting's access in `settingKeyAccess.ts` is HR + this function. Checked with `requireView` / `hasView`; a person's roles
  (their own plus their position's) are worked out in `services/accessRoles.service.ts` `rolesHeldBy`.
- **The default-length setting:** a system setting; who may change it goes in `src/constants/settingKeyAccess.ts`
  (`SETTING_KEY_ACCESS`, which supports a module plus a function, so it can need "Post staff notices"). A key not listed
  there stays admin-only. The Settings page goes in `kindercore-frontend/src/pages/settings/settingsNav.ts`
  (`SETTINGS_GROUPS`; its access list `SETTINGS_ACCESS`); the "Employee Relations" HR group doesn't exist yet. Key name: the
  architect's.
- **Readers:** reading notices is open to every staff member, filtered by audience on the server, so the read endpoints go in
  `src/tests/securityPolicy.ts` with the reason (ADR 0002).
- **Audience data:** a staff member's branches are `Teacher.branchIds` (JSON); their department is through
  `Teacher.positionId` → `Position.departmentId`; staff accounts are `User.teacherId` set and `User.activated`; leavers have
  `Teacher.resignedAt`. Branches are kept in a system setting (`services/branches.service.ts` `readBranches`).
- **Notifications:** `services/notifications.logic.ts` (`NOTIFICATION_EVENTS`; a staff-wide kind like `TIMETABLE_PUBLISHED`:
  `audience: PERSONAL`, `source: 'Being on the staff'`), sent with `notifyPeople` in `notifications.service.ts` (skips the
  actor and anyone who switched it off). Title is cut at 191 characters, body at 300. In-app only; no push.
- **School news as built:** `services/schoolNews.logic.ts` (`NEWS_SHOW_DAYS` 14, `NEWS_LIST_LIMIT` 1 since 2026-12-15, was 5,
  `NEWS_MAX_PAST_START_DAYS` 30, `ENROLMENT_NEWS_SETTING` `school_news_enrolments`, the only kind `ENROLMENT`) and
  `schoolNews.service.ts` (`postEnrolmentNews`, called from `students.controller.ts` where a package is assigned;
  `recentNews`; `hideNews`). `SchoolNews` table (unique `kind` + `sourceId`; `sourceId` never sent). Routes in
  `routes/schoolNews.routes.ts`: `GET /school-news` (any signed-in user; applies that limit, so the board needs the
  full list without it), `POST /school-news/:id/hide` (Students module). Bell: `SCHOOL_NEWS` kind, `schoolNewsMessage`
  links to `/teachers/:id/home` today (BR-NB-38 moves it to the board). Home card `pages/teacherHome/SchoolNewsCard.tsx`;
  settings page `pages/settings/SchoolNewsSettingsPage.tsx`. Since 2026-12-09 (BR-NB-76) `recentNews` also returns
  `category` (New students' id, name, icon, colour, from `categoryLookup`); the welcome tile is
  `pages/staffNotices/WelcomeTile.tsx` (used by `SchoolNewsRow` and `SchoolNewsCard`). A `Student` has no branch field; `Package` is programme + age +
  year. School news has no per-person record today: BR-NB-39 needs a seen record per staff member per post, and the unread
  count must include only school news still on the board (not hidden, within the show-for period; BR-NB-40, 77).
- **Attachments:** private storage as for facility issues (`services/privateUploads.service.ts`,
  `facilityAttachments.service.ts`): never under the public `/uploads` mount; served by an authenticated endpoint. The
  Hostinger CDN trap applies (no `.jpg` / `.png` at the end of signed-in API URLs). Deleting a notice must remove its files
  too (BR-NB-22).
- **Tab bar:** `kindercore-frontend/src/components/common/TeacherMobileNav.tsx` `TABS` (Career is `my-career`; Guides is
  gated by the Operation module) and `teacherNavMatch` (`activeSeg`: Career's pages become Home spokes);
  `UI-CONVENTIONS.md` "Staff tab bar".
- **Dev data, 2026-12-01:** 3 departments (Academic, Management, Support Team); the Principal and Shadow Principal positions
  both carry the built-in Principal role.

## 14. Notice categories
Agreed 2026-12-01 (the user answered questions 12 to 18, §14.9); **built** 2026-12-01 (v1.222.0 to v1.224.0; as built and differences in §14.11).
**BR-NB-62 and AC-NB-59** (the Events category becomes built in, for school events; `school-events.md` Q5): agreed
2026-12-01; **built v1.225.0**, on production since 2026-12-08. The rules sit here, not in §6, so the change
reads as one piece; they bind as §6 does. Where they change an earlier rule (BR-NB-33, school news's label on the board),
that rule says so.

### 14.1 Business context and goal
The user, 2026-12-01, looking at the built board, where every row looks the same (title, preview, "poster · date"):
> "do you think the notice can be categorized, then can have their own icon".

And, choosing the starting list, on the new-enrolment posts:
> "maybe e.g. when student enrol? that one should be what kind of category".

On a kindergarten's board, notices come in a few recurring kinds: a new or changed **policy or procedure** (pick-up,
medication, child protection), **health and safety** (a hand-foot-and-mouth disease case, haze, a fire drill), a
**holiday or closure** (public and state holidays, a flood closure), a **school event** (concert, graduation, sports day,
festive celebrations), a **staff meeting or training**, **reminders and deadlines** (lesson plans, progress reports,
portfolios), and the automatic **new students** posts. Staff scan the board between classes, on a phone. Without
categories they must read every title to tell a fire drill from a concert rehearsal.

**Goal:** every notice, and every school news post on the board, shows one **category**: an icon, a colour and a name, so
staff can tell the kind at a glance, and can show one kind only. The school keeps its own list of categories in Settings.

**How we'll know it works:**
- On a phone, a staff member can point to the health and safety notices on the board without opening any.
- After three months, fewer than half of the posted notices are in General. If most are, posters aren't using categories
  and the list needs a rethink. (Someone who may post can count this from the desktop list.)

**What exists that this follows** (checked in the code, 2026-12-01):

| Where | What it does | How notice categories relate |
|---|---|---|
| Task categories (Settings → Operations → Task categories, `task-categories.md`) | School-wide list: name, colour (set by the system, Change colour), order, a setting that's only a starting value. Deleting one in use asks where its tasks move, in one step (BR-TCAT-13). No behaviour depends on a category's name (BR-TCAT-11). | The model followed. Differences: the icon belongs to the category here, and new notices start on a fixed default (General), not the first in the list. |
| Item colours (`item-colours.md`) | Colours set by the system, never picked; Change colour gives a random free colour, kept apart from those in use (BR-COLOUR-12). | Notice categories are a **third colour group** (BR-NB-46; `item-colours.md` BR-COLOUR-2). |
| Icon pickers | Mission categories and How-to guides offer a fixed, short set of Font Awesome icons. The Planner's task icons are a fixed set of 12. | The same: a fixed set, picked, Font Awesome only. |
| School news on the board (as built) | A children icon in a tinted tile, "School news · <when>" (BR-NB-33). | Now shown as the built-in category **New students**, with the same children icon (BR-NB-50). |

### 14.2 Scope
**In:**
- one school-wide list of notice categories in Settings: name, icon, colour, order, and two starting values for new notices;
- **General**, the school's default category, which new notices start on and which can't be deleted;
- **New students**, a built-in category that the school news posts show as on the board;
- every notice in exactly one category, picked on the notice form, shown wherever a notice is listed or opened;
- renaming, changing, reordering and deleting categories; the starting list, made once;
- a **category filter** on the staff Notices board (one category at a time).

**Out / later:**
- Filtering by more than one category at once; a filter remembered between visits; a filter on Past notices or on the
  desktop list (the designer may add the same dropdown to the desktop list; not required).
- Staff switching off notifications for one category. A safety notice must never be one a staff member has muted.
- The category in the bell notification. It stays "New notice: <title>" (BR-NB-11).
- The category's name on Home's school news card. Home shows the same posts as today (BR-NB-32); since 2026-12-09 it
  takes New students' colour and icon (BR-NB-76).
- A category deciding who a notice goes to. The audience is always chosen on the notice (BR-NB-5).
- A category making a notice urgent or pinning it. The app has no phone push (§11): an emergency still needs a phone call
  or WhatsApp.
- More than one category on a notice; categories per branch; reports by category beyond the count above.

### 14.3 User stories
- As a staff member, I want to see at a glance which notices are about health and safety, so I act on those first.
- As a staff member, I want to show only one kind of notice (e.g. Events before the concert), so I find what I need fast.
- As a staff member in the January intake, I want to show only New students, or hide them by picking another category, so
  dozens of enrolment posts don't bury the rest.
- As someone who may post, I want to mark a notice as a policy, so staff know it's a lasting rule and not news.
- As someone who may post, I want new policy notices to ask for confirmation and have no end date unless I change them, so
  I don't forget and a new joiner is still asked to confirm next year.
- As someone who may post, I want to add an "Inspection & compliance" category before a KPM or JKM visit season, without a
  developer.

### 14.4 Use cases
#### UC-NB-6 Keep the category list
Actor: anyone who may post staff notices, and admins. Settings → HRMS → Employee Relations (the page is the designer's; a
section on the Staff notices page is the BA's suggestion).
1. The list shows each category in order: its icon in its colour, its name, and how many notices use it. **General** is
   marked as the default; **New students** is marked as built in, for school news (wording: the designer's).
2. They add a category: a name and an icon picked from the set. The colour is already set by the system; Change colour gives
   another (BR-NB-46). The two starting values start off. It goes to the end of the list.
3. They edit a category: the same fields. Before saving, the form says how many notices use it, and that the change shows
   on all of them. For **New students**, only the name and colour (Change colour) can be changed: the icon is fixed and it
   has no starting values (BR-NB-50).
4. They change the order (e.g. drag a row). The notice form and the board's filter offer categories in this order.

*Alt:* a name already used (ignoring capitals and spaces at either end) → Save stays off, with the reason.
*Alt:* an icon or colour another category has → the form says so quietly; saving is allowed (BR-NB-45, 46).
*For the designer:* the notice form's category dropdown can end with "Manage categories" (everyone who may post may manage
them), as the How-to guides category menu does.

#### UC-NB-7 Delete a category
Actor: as UC-NB-6.
1. No notice uses it → a confirmation → it's deleted.
2. Notices use it (drafts, posted, withdrawn or past) → the dialog says how many and asks which other category to move them
   to (any but New students) → on confirm, they move and the category is deleted, together (BR-NB-49).

*Alt:* General or New students → no Delete is offered; a delete sent straight to the server is refused, with the reason.

#### UC-NB-8 Give a notice its category
Actor: anyone who may post. The notice form (UC-NB-1).
1. A new notice starts on **General** (BR-NB-44). The poster may pick another from a dropdown showing each category's icon,
   colour and name. New students isn't offered.
2. "Ask staff to confirm" and "Show until" start as the picked category says, and follow the category picked until the
   poster sets that field by hand (BR-NB-51).
3. Posting or saving shows the notice in its category's icon, colour and name.

#### UC-NB-9 Scan and filter the board
Actor: staff member. Notices tab (UC-NB-2).
1. Each notice shows its category's icon in its colour, and the category name with the date (e.g. "Health &
   safety · 3 Dec"; no poster, BR-NB-9). School news shows as New students, with no poster (BR-NB-50). The order doesn't change
   (BR-NB-12).
2. They pick a category in the filter. The board shows only that category, still grouped as To confirm, Pinned and Latest
   (BR-NB-57). The tab's unread number doesn't change.
3. If notices waiting for their confirmation are in other categories, the board says so, with a way to show all
   (BR-NB-58).
4. They open a notice and come back: the filter is still on. They leave the tab and come back later: it's back on All
   categories (BR-NB-60).

*Alt:* nothing in that category → "No notices in Events." with a way to show all categories (BR-NB-61).

### 14.5 Business rules
| ID | Rule | Source |
|---|---|---|
| BR-NB-43 | **Notice categories are a list kept in Settings**, school-wide (not per branch), not fixed in the app. Every notice (draft, posted, withdrawn or past) has **exactly one** category from the list, filled in on the form, never empty. Every school news post shows on the board as the built-in category New students (BR-NB-50). | User 2026-12-01 ("can be categorized"; Q12: required, pre-filled); kept in Settings: house rule (lists that grow are configurable) |
| BR-NB-44 | **General, the default.** The list always has one **default category**, General, made at the start (BR-NB-53). A new notice starts on it, wherever it sits in the list; the poster may pick another. It **can't be deleted**, and the default can't be moved to another category. It can be renamed, recoloured, given another icon or starting values, and moved in the list like any other; renamed, it's still the default (renamed "Announcements", new notices start on Announcements). | User 2026-12-01 (Q13: "start on general"); can't be deleted, only one default: BA, as suggested by the coordinator |
| BR-NB-45 | **What a category holds.** A **name** (required; up to 30 characters, so it fits beside the poster and date on a phone; unique, ignoring capitals and spaces at either end, New students included); an **icon** (required; from a fixed set, BR-NB-47); a **colour** (always set, by the system, BR-NB-46); a **place in the list**; two **starting values** (BR-NB-51). Two categories may share an icon: the form says so quietly ("Events has this icon too"), and saving is allowed. | BA; 30 characters: BA, the user may change it; shared icon allowed: as BR-COLOUR-10 for colours |
| BR-NB-46 | **Colour.** Set by the system, never picked from a grid; changed only with **Change colour** (`item-colours.md` BR-COLOUR-1, 5, 6), which keeps it apart from the colours in use (BR-COLOUR-12). Notice categories, New students included, are **their own colour group** (`item-colours.md` BR-COLOUR-2, group C): "used" means used by another notice category, not by subjects, task categories or teachers. Two categories may share a colour; the form says so quietly and saving is allowed (BR-COLOUR-10). The starting list's colours are set once by meaning (BR-NB-53, §14.10). | User 2026-12-01 (Q17: set by the app, own group, Change colour; starting colours by meaning) |
| BR-NB-47 | **Icons are Font Awesome only, from a fixed set** of about 30 that suit a school's notices (the set is the designer's; examples in §14.10). The set is fixed in the app, so it's shown as a grid of icons to pick from, not a dropdown. The children icon belongs to New students only and isn't in the set; nor is the pin. The server refuses an icon not in the set. | User 2026-12-01 ("their own icon"); house rule (Font Awesome only); children icon reserved: user 2026-12-01 |
| BR-NB-48 | **Renaming, recolouring or changing the icon** of a category changes it at once on everything in it, for every staff member: current, past and withdrawn notices, drafts, and (for New students) the school news posts on the board and, for its colour and icon, Home's School news card (BR-NB-76). The notices themselves don't change: no "Edited", no change to Seen or Confirmed, nobody is told, nothing in their history. | BA, as BR-TCAT-7, 8 |
| BR-NB-49 | **Deleting a category.** One no notice uses: after a confirmation. One notices use (any status): the dialog says how many and asks which other category to move them to (any but New students); on confirm, they move and the category is deleted, together (both or neither). Moved notices don't show "Edited", get **no line in their history** (as BR-NB-48), keep their Seen and Confirmed records, and nobody is told. The server refuses to delete a category in use unless the category to move to is given. **General and New students can't be deleted** (BR-NB-44, 50), so the list is never empty; nor can the built-in **Events** (BR-NB-62). Deletion records of deleted notices (BR-NB-31) hold no category and aren't affected. | User 2026-12-01 (Q16: move, then delete, in one step; no history line on moved notices), as BR-TCAT-13 |
| BR-NB-50 | **New students, the category for school news.** Made by the app at the start (BR-NB-53). Every school news post shows on the board as it: the children icon in its colour, its name and when it was posted, never a poster's name (this replaces the "School news" label in BR-NB-33). It **can't be deleted**, **can't be picked for any notice** (the form doesn't offer it and the server refuses it), its **icon is fixed** and offered to no other category, and it has **no starting values**. It **can be renamed** (e.g. "New friends") and **recoloured** with Change colour, and moved in the list. School news keeps every other rule (BR-NB-32, 34 to 40): never asks for confirmation, never pinned, the show-for period (BR-NB-77), Hide; Home's school news card shows the same posts as before (BR-NB-32). Since 2026-12-09 both the board and Home's card show school news in New students' colour and icon, as a welcome (BR-NB-76). With school news switched off, New students stays in the list, with nothing new in it. | User 2026-12-01 ("when student enrol? that one should be what kind of category"; named "New students", children icon, can't be deleted, can't be picked, icon not offered to others); renaming and recolouring allowed: BA (the school's own words; the reserved icon keeps it recognisable) |
| BR-NB-51 | **Starting values on a category.** Each category except New students has two settings, both off for a new category: **"New notices ask staff to confirm"** and **"New notices have no end date"**. On a **new** notice, "Ask staff to confirm" starts as the category's setting, and Show until starts cleared (no end) or as the school default (BR-NB-30); each follows the category picked until the poster sets that field by hand. They're **only starting values**: the notice's own fields decide. Changing a category's settings changes no existing notice or draft. Moving a notice to another category (by an edit or a delete, BR-NB-49) never changes its own fields. **No category or name gets any other behaviour:** none is pinned by itself, none goes higher in the list, none is sent differently. | User 2026-12-01 (Q15 b: "starting values only"; nothing pins itself); as BR-TCAT-10, 11 |
| BR-NB-52 | **Where the category shows.** Wherever a notice is listed or opened: the staff board (current and past), the notice itself, the desktop list of notices, the read list and the history; and New students on school news posts on the board. Always as the **icon in its colour and the name** (the name may be read out rather than shown in a tight row, the designer's call): never colour alone. Not in the bell. Home's school news card shows New students' colour and icon but not its name; there the card's heading ("School news") and each post's title say what it is (BR-NB-76). The board's order doesn't depend on the category (BR-NB-12). A school event's row shows a date tile instead (`school-events.md` BR-EV-22). | BA; never colour alone: as BR-COLOUR-11 |
| BR-NB-53 | **The starting list.** When the release starts, the list is made once, in this order: General, Policy & procedure, Health & safety, Holidays & closures, Events, Meetings & training, Reminders & deadlines, New students, with the icons, colours and starting values in §14.10. General is the default. Every notice that already exists goes into General (categories ship with the board, so on the test and production sites there are none). A restart doesn't redo it, and a category the school deleted doesn't come back. | User 2026-12-01 (Q14: the seven recommended; New students added); once at start-up: ADR 0009 practice, as BR-TCAT-15 |
| BR-NB-54 | **Changing a notice's category** is an edit (BR-NB-20): the notice shows "Edited", the history records who, when, and the earlier category. On its own it never asks "ask everyone again": confirmations stay and nobody is told. | BA (a category isn't what staff confirmed reading) |
| BR-NB-55 | **Who manages the list:** anyone whose access roles include "Post staff notices", and admins (as BR-NB-29). The server refuses changes from anyone else. Everyone who can see a notice sees its category's name, icon and colour; the list itself (with how many notices use each) is shown only to those who manage it. | User 2026-12-01 (coordinator's brief); BR-NB-2 |
| BR-NB-56 | **The category filter.** The staff Notices board has a filter: a **dropdown** with **All categories** (the starting choice) and then every category in list order, each with its icon, New students included. **One category at a time.** Every staff member has it. | User 2026-12-01 (Q18: "a category filter on the board"); dropdown: house rule (lists that grow); one at a time: BA |
| BR-NB-57 | **What the filter does.** With a category chosen, the board shows only what's in it, still in the groups To confirm, Pinned and Latest, in the usual order (BR-NB-12); a group with nothing left isn't shown. New students shows only school news; any other category shows no school news. The **unread number on the Notices tab doesn't change**: it counts everything unread, whatever the filter. Unread marks on the rows shown don't change. | User 2026-12-01 (Q18); count unaffected: coordinator's suggestion, BA agrees |
| BR-NB-58 | **A filter never hides a confirmation silently.** With a category chosen, when notices waiting for this person's confirmation are in other categories, the board says how many ("2 notices waiting for your confirmation in other categories"), with a way to show all categories. | BA (a policy or safety confirmation mustn't be missed behind a filter) |
| BR-NB-59 | **Hidden school news isn't seen.** A school news post the filter hides isn't shown, so it isn't marked seen (BR-NB-39) and still counts as unread, until it's shown in the list. | BA, from BR-NB-39 |
| BR-NB-60 | **The filter isn't remembered.** Each time the Notices tab is entered (the tab bar, Home, a bell notification), it starts on All categories. Opening a notice from the filtered board and going back keeps the choice. It isn't kept between visits, devices or sign-ins. | BA (a filter kept from yesterday could hide today's safety notice) |
| BR-NB-61 | **Empty filter.** With nothing in the chosen category, the board says so ("No notices in Events."; for New students, "No new students in the last 4 days.", the number following the show-for setting, BR-NB-77, and "day" for 1), with a way to show all categories. Wording: the designer's. | User 2026-12-01 (coordinator's brief: "No notices in Events."); BA |
| BR-NB-62 | **Events, the built-in category for school events.** *Built (v1.225.0).* School events (`school-events.md`) show on the board as themselves in **Events**, the third built-in category, known by a marker, not by name (ADR 0020). **Made at the release, once:** if a category named "Events" exists (ignoring capitals and spaces at either end), it gets the marker and keeps its name, icon, colour, place in the list, starting values and notices; otherwise one named **Events** is made at the end of the list, with the star icon and a colour set by the system (BR-NB-46): pink if no other notice category has it, else the first free colour from a list of far-apart hues (cyan, amber, violet, …), never a near-copy of a colour in use such as rose next to pink (BR-COLOUR-12). **If General or New students has been renamed "Events"** (and no ordinary category is named Events), the new one takes the **first free name** of "Events", "School events", "School events 2", "School events 3", … (ignoring capitals and spaces at either end), so no two categories share a name (BR-NB-45); the renamed built-in keeps its own marker and name. A restart never makes a second one; if the marked one goes missing (only possible outside the app), the start-up repair puts it back, as for General and New students. **Its rules:** it **can't be deleted** (no Delete; the server refuses); it **can** be renamed, recoloured (Change colour), given another icon from the set, moved in the list, and given starting values, like any category, and stays the events' category under its new name; its icon isn't reserved. Unlike New students, it **can still be picked for an ordinary notice** (e.g. "Costumes due Friday"). The filter's Events choice shows school events **and** the notices in Events; every other category shows no school events (as BR-NB-57 for school news). A category the school added and named "Events" after the release is an ordinary one (the names must differ anyway, BR-NB-45). | Main session 2026-12-01 on the user's standing instruction (`school-events.md` Q5 a: "a fixed built-in Events category… if a category named Events exists, it gets the marker; otherwise one is created"); still pickable, renameable, icon not reserved: BA |
| BR-NB-76 | **School news looks like a welcome, not a notice.** *Built 2026-12-09, in production since 2026-12-14 (v1.234.0).* On the board (each school news row) and on Home (the School news card), school news is set apart from notices: tinted in the **New students** category's colour, with that category's icon on a stronger tile that wears a **small heart** ("a warm welcome"). Both places take the colour and icon from New students, so a recolour (BR-NB-48) changes both at once; Home shows the colour and icon, not the category's name (the card's heading is "School news"). The words still carry the meaning (the title; on the board, the category name): colour and heart only dress it, never alone (BR-NB-52). **Motion:** on the board, an **unread** post's heart pops once when drawn; nothing moves on Home (Home doesn't know what each person has read, BR-NB-39), and nothing moves for anyone who has asked their device for reduced motion. **If New students is ever missing** (only possible outside the app; the start-up repair puts it back, §14.11), Home shows the staff app's violet and the children icon. What school news says, who sees it, how long and Hide don't change (BR-NB-32 to 40). Home's list of posts also carries New students' id, name, icon and colour, the same as every staff member already sees on the board (BR-NB-55): no personal data. | **User**, 2026-12-09 ("they should be special when showing in the notice e.g. maybe better color? or design?"; chose the designer's "Tinted + heart", `UI-CONVENTIONS.md` §5 "School news is a welcome"); why special: enrolments feed staff profit sharing (§1, `DOMAIN.md` §8); motion and fallback: as built |

### 14.6 Acceptance criteria
| ID | Given / When / Then | Rules |
|---|---|---|
| AC-NB-42 | Given the release starts, then the category list shows General (marked default), Policy & procedure, Health & safety, Holidays & closures, Events, Meetings & training, Reminders & deadlines and New students (marked built in), in that order, with their icons and colours, and every existing notice is in General. When the app restarts after someone deleted Events, then Events doesn't come back. *(Since BR-NB-62 was built, Events can't be deleted: use Meetings & training in this example.)* | 43, 53 |
| AC-NB-43 | Given General is first, when someone who may post starts a new notice, then its category is already General. When General is moved to the bottom of the list, then a new notice still starts on General. When General is renamed "Announcements", then a new notice starts on Announcements. | 44 |
| AC-NB-44 | Given the form, then the category is never empty and New students isn't offered. A notice sent straight to the server without a category, with one not in the list, or with New students, is refused. | 43, 50 |
| AC-NB-45 | Given someone who may post adds "Inspection & compliance", then the form shows a colour no other notice category has (whatever subjects or task categories use), with Change colour and no colour grid; they pick an icon from the set; once saved it's at the end of the list, of the form's dropdown and of the board's filter. Adding " general " or "new students" is refused as a duplicate with Save off and the reason. A name of 31 characters keeps what was typed, shows the reason and keeps Save off. | 45, 46, 47 |
| AC-NB-46 | Given Events uses the star icon, when another category is given the star, then the form says Events has this icon too, and Save works. The children icon isn't offered. An icon not in the set, or the children icon, sent straight to the server is refused. | 45, 47, 50 |
| AC-NB-47 | Given 4 notices in Events (one draft, two posted, one past), 3 of 12 confirmed on one, when Events is renamed "School events" and its colour changed, then all 4 show the new name and colour at once on the board, past notices and the desktop list; none shows "Edited", the 3 confirmations stay, and nobody gets a notification. | 48 |
| AC-NB-48 | Given 4 notices in Events, when someone deletes Events, then the dialog says 4 notices use it and asks where to move them, without offering New students. When they pick General and confirm, then the 4 are in General, none shows "Edited", none has a new line in its history, their Seen and Confirmed records are unchanged, nobody is told, and Events is gone. On Cancel nothing changes. A delete sent straight to the server without a category to move to, or moving to New students, is refused. General and New students show no Delete, and a delete of either sent straight to the server is refused. *(Since BR-NB-62 was built, Events can't be deleted: use Meetings & training in this example, and Events joins General and New students in the last sentence.)* | 49 |
| AC-NB-49 | Given the board on a phone, then every notice row shows its category's icon in its colour and the category name; a school news post shows the children icon, "New students" and when, with no poster's name, dressed as a welcome (AC-NB-77). Home's school news card shows only the newest post (BR-NB-32), in New students' colour and icon (AC-NB-77). Given notices in different categories, the order is still: waiting for confirmation, pinned, then the rest by date. | 50, 52, 12, 76 |
| AC-NB-50 | Given Policy & procedure with "New notices ask staff to confirm" and "New notices have no end date" on, and General with both off, when a poster starts a notice and picks Policy & procedure, then "Ask staff to confirm" is on and Show until is cleared; picking General turns confirm off and fills Show until from the default. When the poster sets either by hand and then picks another category, then what they set stays. When Policy & procedure's settings are turned off, then no existing notice or draft changes. No notice is ever pinned by its category. | 51 |
| AC-NB-51 | Given a posted notice asking for confirmation, 5 of 12 confirmed, when someone who may post changes only its category and saves, then it shows "Edited", the 5 confirmations stay, nobody is told, and the history shows who changed it, when, and the earlier category. | 54, 20 |
| AC-NB-52 | Given a staff member without "Post staff notices" who isn't an admin, then they see categories on notices and in the filter but not the category list, and adding, changing, reordering or deleting a category sent straight to the server is refused. | 55 |
| AC-NB-53 | Given New students, when someone who may post renames it "New friends" and presses Change colour, then every school news post on the board shows "New friends" in the new colour, and the filter offers "New friends". Its edit form offers no icon and no starting values. | 50, 48 |
| AC-NB-54 | Given a board with 2 Health & safety notices, 3 Events notices and 4 school news posts, and an unread count of 5, when the staff member picks Health & safety, then only the 2 show, in their groups, with no school news, and the count is still 5. When they pick New students, then only the 4 school news posts show. | 56, 57 |
| AC-NB-55 | Given a notice in Policy & procedure waiting for the staff member's confirmation, when they pick Events, then the board says 1 notice is waiting for their confirmation in another category, with a way to show all. | 58 |
| AC-NB-56 | Given an unread school news post, when the staff member opens the tab and picks Events before it was drawn (or the board opens on a filter that hides it), then it isn't marked seen and still counts as unread. When it's shown in their list, then it's marked seen. | 59, 39 |
| AC-NB-57 | Given the board filtered to Events, when the staff member opens an Events notice and goes back, then the board is still on Events. When they go to Home and tap Notices again, or a bell notification opens the board or a notice, then the board is on All categories. | 60 |
| AC-NB-58 | Given no notice in Events, when the staff member picks Events, then the board says "No notices in Events." with a way to show all categories. Given school news shows for 4 days and none was posted in the last 4 days, picking New students says "No new students in the last 4 days." | 61 |
| AC-NB-59 | Given the release with an ordinary "Events" category holding 2 notices, then Events is marked built in, keeps its name, icon, colour, place and its 2 notices, and offers no Delete (a delete sent straight to the server is refused). Given no category named Events, then one is made at the end of the list with the star and pink (or, with pink taken, a far-apart free colour, not rose); a restart doesn't make another. Given New students was renamed "Events" and no ordinary category is named Events, then the new built-in is named "School events", and New students keeps the name "Events"; with an ordinary "school events" also in the list, the new one is "School events 2". When Events is renamed "School events" and given the music icon, then confirmed school events show under "School events" with the music icon. A poster can still pick it for a notice. Picking it in the board's filter shows the school events and its notices; picking Health & safety shows no school events. | 62 |
| AC-NB-77 | Given school news on and two school news posts, one unread by this staff member, then on the board both rows are tinted in New students' colour, each with the New students icon on a stronger tile wearing a heart, and only the unread row's heart pops, once. On Home the School news card is tinted in the same colour, its one post (the newest) with the same tile and heart, and no heart pops. Notice rows on the board aren't tinted and have no heart. When New students is recoloured with Change colour, then the board rows and Home's card both show the new colour. Given the device asks for reduced motion, then no heart pops. Given New students is missing, then Home's card shows violet and the children icon, and still lists the posts. | 76, 48, 39 |

### 14.7 Data, privacy and audit
- No personal data. A category is a name, an icon, a colour, a place in the list and two settings.
- A notice's category changes are in its history (BR-NB-54). Changes to the list itself aren't logged, as for task
  categories (say if you want them to be).
- The filter choice isn't stored (BR-NB-60).
- Posters still mustn't use a category to point at a person: a category named after a child or a staff matter breaks
  BR-NB-26 as a title would.

### 14.8 Edge cases
- **"Emergency" as a category name.** Not in the starting list: the board has no phone push, so a category called
  "Emergency" suggests a speed it can't give. A real emergency still goes by phone or WhatsApp first, with the notice as the
  record that follows (§11).
- **A lasting policy with the default end** (§11): new Policy & procedure notices start with no end date (BR-NB-51), so
  joiners after the default length are still asked to confirm, unless the poster sets a date.
- **A poster puts everything in General.** The feature then adds little; the three-month check in §14.1 shows it.
- **Too many categories.** No limit is set; past about 8 to 10, icons stop helping staff scan. The dropdowns still work.
- **A category deleted while a poster has the form open on it:** the form asks them to pick again; Post stays off until
  they do. The server refuses the unknown category.
- **A category deleted while a staff member has the board filtered on it:** the board goes back to All categories.
- **Holidays differ by state:** a Holidays & closures notice still needs its branch audience (§11).
- **January intake:** dozens of New students posts. Picking another category hides them; they stay unread (BR-NB-59)
  until shown, or until their show-for period ends (BR-NB-40). That's intended: enrolments are meant to be noticed (§1).
- **School news switched off** (Settings → Students → School news): New students stays in the list and in the filter, with
  nothing new in it (BR-NB-50, 61).
- **A past or withdrawn notice** keeps its category; deleting that category moves it too (BR-NB-49).
- **Unread mark next to the icon:** the designer keeps the unread dot and the category tile distinct (e.g. the dot stays
  outside the tile).

### 14.9 Questions answered (2026-12-01)
| # | Question | BA recommendation | Answer (user, 2026-12-01) |
|---|---|---|---|
| 12 | Must every notice have a category? | Required, pre-filled | **As recommended** → BR-NB-43 |
| 13 | Which category does a new notice start on? | The first in the list | **"start on general"** → BR-NB-44: General is the default, can't be deleted, may be renamed |
| 14 | The starting list | The seven in §14.10 | **The seven**, plus **New students** for school news (the user: "maybe e.g. when student enrol? that one should be what kind of category") → BR-NB-50, 53 |
| 15 | Should Health & safety (or any category) behave differently? | Starting values for confirm and end date; nothing tied to a name; no auto-pin | **As recommended** → BR-NB-51 |
| 16 | Deleting a category notices use | Move, then delete, in one step | **As recommended** → BR-NB-49 |
| 17 | Colours | Set by the system, own colour group, Change colour; starting colours by meaning | **As recommended** → BR-NB-46; `item-colours.md` BR-COLOUR-2 group C |
| 18 | A filter on the board? | Not now | **Yes, a category filter on the board** (against the recommendation) → BR-NB-56 to 61 |

**Decided by the BA, working defaults the user may change:** New students can be renamed and recoloured (BR-NB-50); the
filter picks one category at a time, isn't remembered, isn't on Past notices, and says when it hides a confirmation
(BR-NB-56 to 60). No open questions.

### 14.10 The starting list and implementation notes (for the designer and developers)
**Starting list** (BR-NB-53). Colours are palette colours chosen by meaning and kept at least 30 degrees apart
(BR-COLOUR-12); the designer may change them before release.

| Order | Name | Icon | Colour | New notices ask to confirm | New notices have no end |
|---|---|---|---|---|---|
| 1 | General (default) | `faBullhorn` | teal `#14b8a6` | off | off |
| 2 | Policy & procedure | `faFileLines` | blue `#3b82f6` | **on** | **on** |
| 3 | Health & safety | `faShieldHalved` | red `#ef4444` | **on** | off |
| 4 | Holidays & closures | `faCalendarXmark` | green `#22c55e` | off | off |
| 5 | Events (built in since v1.225.0, BR-NB-62) | `faStar` | pink `#ec4899` | off | off |
| 6 | Meetings & training | `faUsers` | purple `#a855f7` | off | off |
| 7 | Reminders & deadlines | `faClock` | amber `#f59e0b` | off | off |
| 8 | New students (built in) | `faChildren` (fixed) | lime `#84cc16` (the free hue farthest from the seven) | none | none |

**Icon set as built** (BR-NB-47; the designer's set of **33**, Font Awesome free solid), shown in six rows by meaning:
notices (`faBullhorn`, `faFileLines`, `faClipboardCheck`, `faScaleBalanced`, `faListCheck`, `faLightbulb`, `faClock`);
safety and health (`faShieldHalved`, `faKitMedical`, `faFireExtinguisher`, `faHandsBubbles`, `faVirus`, `faSmog`,
`faCloudShowersHeavy`); dates (`faCalendarCheck`, `faUmbrellaBeach`, `faCalendarXmark`, `faDoorClosed`); events
(`faStar`, `faMusic`, `faGraduationCap`, `faTrophy`, `faCakeCandles`, `faPaintbrush`, `faFutbol`); people (`faUsers`,
`faChalkboardUser`, `faHandshake`, `faUserPlus`); day to day (`faBus`, `faUtensils`, `faBroom`, `faScrewdriverWrench`).
Against the BA's examples the designer dropped `faTriangleExclamation`, `faCalendarDays`, `faBell` and `faCircleInfo`,
and added `faHandsBubbles`, `faVirus`, `faCalendarCheck`, `faPaintbrush` and `faFutbol`. Not in the set: `faChildren`
(New students only) and `faThumbtack`. One copy: `NOTICE_CATEGORY_ICONS` in `services/staffNoticeCategories.logic.ts`
(the server's check, sent to the picker); the picker's rows are in the frontend's `pages/staffNotices/noticeIcons.ts`. Precedents: `ALLOWED_ICONS` in `controllers/mission-categories.controller.ts` and `sop-templates.controller.ts`;
`pages/planner/taskIcons.ts`. One copy of the set, shared by the server's check and the picker (the architect's call).

**Where it touched the build** (the plan, 2026-12-01; what was built is in §14.11):
- `StaffNotice` (`db/schema.ts`) has no category; it needs one (required) and a category table like `PlannerTaskCategory`,
  with a way to know General (the default) and New students (built in) that doesn't depend on their names, since both can
  be renamed (the architect's design). School news posts (`SchoolNews`) need no column: they're always New students.
- Rows: `pages/staffNotices/NoticeParts.tsx` `NoticeRow` (today: unread dot, title, preview, "poster · when") and
  `SchoolNewsRow` (children icon in a 36 px tinted tile, "School news · when"; becomes New students in its colour and
  name). Desktop list `StaffNoticesAdminPage.tsx`; form `NoticeFormPage.tsx`; history `NoticeHistory.tsx`.
- Board: `TeacherNoticesPage.tsx` marks school news seen once it's drawn (BR-NB-39); with the filter, only posts actually
  shown may be marked (BR-NB-59). The tab's unread count is unaffected by the filter (BR-NB-57).
- Settings: `settingsNav.ts` group `employee-relations` (one page today, `staff-notices`, access
  `only('HR', 'HR_NOTICES_POST')`); page `StaffNoticesSettingsPage.tsx`. Search keywords should include "category".
- Colour: `utils/freeColor.ts` (`freeColor`, `ITEM_COLORS`) with a new, separate colour group (BR-NB-46).
- The starting list is made once at start-up (ADR 0009), as BR-TCAT-15.
- Edit flow: a category-only change must not offer or force "ask everyone again" (BR-NB-54).

### 14.11 As built (2026-12-01)
Backend `062d4c1` (v1.222.0, server); frontend `3ccba00` (v1.223.0, Settings → HRMS → Employee Relations → Notice
categories); staff screens v1.224.0. Design: ADR 0020 (the built-ins known by a marker).

**Built as the rules say:** BR-NB-43 to 55 and 57 to 61, including:
- a notice without a usable category (none, unknown, or New students) is refused with "Pick a category." (BR-NB-43, 50);
- General and New students are known by a marker, not by name, so both can be renamed (BR-NB-44, 50);
- the edit form shows how many notices use the category ("Changes show on all of them."); General's says why it can't be
  deleted; New students' form has name and colour only, and the server refuses any other change to it (BR-NB-45, 50);
- a category-only edit shows Edited and never asks staff again; the history reads "Edited by <name> — category changed
  from General to Events" (BR-NB-54);
- delete: "Move and delete", with "Move them to" (General first, New students not offered), one step, no history line
  (BR-NB-49);
- the filter is kept in the address, so Back from a notice keeps it, and the tab, Home and the bell open the board on
  All categories (BR-NB-60); a category deleted while chosen puts the board back on All categories (§14.8);
- the banner "1 notice is waiting for your confirmation in another category." with Show all (BR-NB-58); hidden school
  news isn't marked seen (BR-NB-59); "No notices in Events." / "No new students in the last 14 days." with Show all
  categories (BR-NB-61).

**Built differently from, or beyond, the rules:**

| Rule | As built | Status |
|---|---|---|
| BR-NB-56 | The filter is a plain dropdown: its options show **names only**; the chosen category shows its icon in the pill beside the title. The filter isn't shown while the board itself has nothing on it. | Difference: for the user (open question, not asked yet) |
| BR-NB-52 | As built: the read list, and the staff app's History page, show no category. Both are opened from one notice, and the title already says which notice it is (the designer's call, 2026-12-01); the staff History page shows only the "category changed from X to Y" lines. The HRMS notice page shows the category above its history. On the board, Past notices, the notice itself and the desktop list the icon and name show. | Difference from the rule (the rule lists the read list): designer's call; for the user, who may ask for it back |
| BR-NB-45 | A new category's form opens with an icon already chosen (the first one no other category has), as its colour is. | As built; may be changed before saving |
| §14.2 ("desktop filter not required") | The desktop list (HRMS → Staff notices) has the category on every row and a category filter (one at a time; New students not offered; the view counts follow it; empty: "Nothing here in this category." with Show all categories). | Built beyond the minimum; the "fewer than half in General" check (§14.1) can be read from it |
| BR-NB-53 | Beyond making the list once: at **every start**, a built-in (General or New students) found missing, which only happens outside the app, is put back at the end of the list with its starting name, icon and colour; and any notice with no category, an unknown one or New students is put in General. | Beyond the rule (a repair); users see no change |
| BR-NB-51 | Under the Category field a new notice says what the category starts it with ("New Policy & procedure notices ask staff to confirm and have no end date."). | Designer's addition |
| UC-NB-8 | "Manage categories" opens the Settings page in a new tab, so the notice being written isn't lost; the list is read again on return. A category deleted meanwhile: "That category was deleted. Choose another." under the field, Post and Save off (§14.8). | As §14.8 |
| BR-NB-55 | Every signed-in staff member can read the categories' names, icons and colours (the filter needs them); the notice counts and starting values go only to those who may post. The Settings page is open to the HR module with "Post staff notices", and admins. | Within the rule |

## 15. Board length: 15 rows at a time
**Agreed 2026-12-02; built (v1.228.0), as §15.1.** The user, 2026-12-02, looking at the staff board (To confirm, Pinned, then a long Latest
list of notices and school events):
> "i think it's too much, show at most 15 line, then only show when scroll to the bottom".

In a January intake, Latest can hold dozens of New students posts, events and notices. The rules below keep the board
short. Nothing that needs the staff member to act is ever hidden.

**Scope.** In: the staff app's Notices board, and its Past notices page, at any screen width. Out: the desktop list
(HRMS → Staff notices), Drafts, the read list, Home's cards and the managers' events list (already 50 at a time).

| ID | Rule | Source |
|---|---|---|
| BR-NB-63 | **At most 15 Latest rows at first.** When the board opens, it shows **all** of To confirm and **all** of Pinned. Below them it shows at most the **15 newest rows of Latest** (notices, school news and school events together, in the usual order, BR-NB-12). One row is one notice, one school news post or one event. | User 2026-12-02 ("show at most 15 line"). Limit on Latest only: BA. To confirm and Pinned are what staff must act on, and are few. |
| BR-NB-64 | **More as they scroll.** When the staff member scrolls to the bottom of the rows shown, the **next 15** of Latest appear below. This repeats until every row is shown, and then nothing more loads. The rows already shown never move or disappear. **Past notices** (and Drafts, for posters) can be reached without loading the whole board. Where those links go is the designer's call. | User 2026-12-02 ("then only show when scroll to the bottom"). 15 each time and the links: BA |
| BR-NB-65 | **The limit applies after the filter.** With a category chosen (BR-NB-57), it's that category's Latest rows that show 15 at a time. Changing the filter starts again at 15, at the top. The banner for confirmations hidden in other categories (BR-NB-58) and the tab's unread number (BR-NB-57) count everything, whatever is shown. | BA, from BR-NB-57 and 58 |
| BR-NB-66 | **Only rows shown are seen.** A school news post that hasn't appeared yet (below the rows shown) **isn't marked seen** and still counts in the unread number. It's marked seen once it appears in the list (BR-NB-39, 59). Notices and events are still seen only when opened (BR-NB-13; BR-EV-23). | BA, from BR-NB-39 |
| BR-NB-67 | **The bell shows its post.** When a School news bell opens the board on a post that isn't among the rows shown, the board shows enough rows to include it, takes the staff member to it and highlights it. Then it's marked seen. | BA, from BR-NB-38 and 39 |
| BR-NB-68 | **Back keeps the place.** Opening a row and going back returns to the same rows and the same place on the board, as the filter is kept (BR-NB-60). Entering the tab afresh (the tab bar, Home, a bell) starts again at 15, at the top. | BA (house rule: Back returns to where you came from) |
| BR-NB-69 | **Past notices too.** The Past notices page shows its 15 most recent first, and the next 15 each time the staff member scrolls to the bottom. It still holds at most the **100** most recently ended (as built). | BA (the same pattern everywhere on the board) |

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-NB-60 | Given a staff member with 2 notices to confirm, 1 pinned and 40 Latest rows, when they open Notices, then they see the 2, the 1 and the 15 newest Latest rows. When they scroll to the bottom, then 30 Latest rows show. After that, 40 show, and further scrolling loads nothing. | 63, 64 |
| AC-NB-61 | Given 4 notices to confirm and 3 pinned, then all 7 show, plus 15 Latest rows. To confirm and Pinned are never cut short. | 63 |
| AC-NB-62 | Given 20 New students posts and 5 Events rows, when the staff member picks New students, then 15 show and scrolling shows the other 5. When they pick Events, then 5 show, at the top. Back on All categories, the board shows 15 Latest rows again. Throughout, the unread number and the "waiting in other categories" banner don't change. | 65 |
| AC-NB-63 | Given 25 unread school news posts and nothing else, the tab shows 25. When the staff member opens Notices, then the 15 shown are marked seen and the tab shows 10. If they leave without scrolling, it stays 10. When they come back and scroll to the bottom, then the other 10 appear, are marked seen, and the tab shows 0. | 66 |
| AC-NB-64 | Given a school news post that is the 20th Latest row, when its bell is tapped, then the board opens showing it, scrolled to it and highlighted, and it's marked seen. | 67 |
| AC-NB-65 | Given 30 Latest rows showing, when the staff member opens the 27th and goes back, then 30 rows show and the 27th is in view. When they go to Home and tap Notices, then the board shows 15 Latest rows, from the top. | 68 |
| AC-NB-66 | Given 40 Latest rows, then Past notices can be reached without scrolling through all 40 (and Drafts, for a poster with drafts). | 64 |
| AC-NB-67 | Given 60 past notices and events, then Past notices shows 15 at first, and 15 more each time the staff member scrolls to the bottom, up to 60. Given 150, it never shows more than 100. | 69 |

**For the designer and architect:** the rows may all come in one load and be shown 15 at a time, or come in pages (the
architect's call). Either way, a school news post counts as seen only once it's drawn. If more rows can't load (a weak
signal), the rows already shown stay, with a Retry at the end, never a blank board. Whether a "Show more" button stands
in as a fallback for scrolling is the designer's call.

### 15.1 As built (v1.228.0)

| Rule | As built |
|---|---|
| BR-NB-63 | To confirm and Pinned show in full; Latest shows its 15 newest rows. |
| BR-NB-64 | The next 15 appear as the staff member nears the end of the rows shown: no "Show more" button, no spinner. **Drafts (n)** (posters with drafts) and **Past notices** are links at the top right of the first group's heading, or above the empty state when the board is empty. There is no card at the end of the board. |
| BR-NB-65, 68 | A filter change, or entering the board afresh (the tab bar, Home, a bell, **or tapping the Notices tab while already on it**), shows 15 Latest rows, at the top. Back from a row returns to the same rows and the same place. |
| BR-NB-66 | Only school news actually drawn on screen is marked seen, each post once. If marking seen fails, it isn't tried again on the same visit; it's tried again on the next visit (the post stays unread until then). |
| BR-NB-67 | A School news bell, whether tapped on the way in or while the staff member is already on the board, shows enough rows to reach its post, scrolls to it and flashes it. |
| §15 (weak signal) | A failed refresh keeps the rows already shown, with "Couldn't refresh notices. Retry" at the end. |
| BR-NB-69 | Past notices shows 15 at a time, the same way, within its 100. |

## 16. How long school news shows: set in Settings
**Agreed 2026-12-15 (questions 21, 22 answered); built v1.235.0, in production since 2026-12-15.** The user, 2026-12-15, looking at a school news post on Home that was "5 days ago":
> "for school news allow to set the duration to show, by default set it as 4 days".

Today every post shows for 14 days, fixed in the code. The school wants the period short by default and its own to change.
The 4-day default is the user's. The limits (1 to 30) and counting from the moment of posting are the BA's recommendations,
accepted by the user on 2026-12-15 (§12 questions 21, 22).

**What a shorter period means for the school (BA):**
- A staff member who doesn't open the app for 4 days (a long weekend, leave, the year-end break) never sees that post, and
  it leaves their unread count unseen. Enrolments are meant to be noticed, because they feed profit sharing (§1). Many of
  the January intake's enrolments come in November and December, so the school may want to raise the period over the
  year-end break. The setting can be changed at any time.
- When it's released, posts older than 4 days leave Home and the board at once, on every site.

**Scope.** In: one setting for how long school news shows, on Home and on the board. Out: a period per branch or per staff
member, a separate period for Home, and keeping a post up until each staff member has seen it.

| ID | Rule | Source |
|---|---|---|
| BR-NB-77 | **"Show school news for": one setting for Home and the board.** One school-wide setting, a number of days, on Settings → Students → School news, with "Share new enrolments". It decides how long every school news post shows, on Home and on the Notices board alike. Neither place has a separate period. Home shows only the newest (BR-NB-32). **Allowed:** a whole number from **1 to 30**. **Starting value:** **4 days**, also used while none has been saved. Anything else typed (0, 31, 2.5, empty, letters) is kept as typed, never rounded or changed: the reason shows by the field and Save stays off. Whenever the value is valid, Save is on, even if it hasn't changed (saving the same number changes nothing). The server refuses any other value, from anyone. | **User** 2026-12-15 (the setting; 4 days). One period for both places: main session's brief, BA agrees. 1 to 30: user, 2026-12-15 ("the open one follow what you suggest"), Q21 (a). Typing and Save: house rules (no silent changes; disable until valid; Save on when unchanged) |
| BR-NB-78 | **Who may change it:** anyone with the Students module, and admins. These are the people who may switch school news on or off today. The server refuses anyone else. "Post staff notices" alone doesn't allow it (as BR-NB-37). It can be changed while school news is switched off, because posts already up still follow it. | As built for "Share new enrolments" (Students module); main session's brief; BA |
| BR-NB-79 | **How the period is counted.** From the moment the post was made, for the number of days × 24 hours, as built today with 14. Example: with 4 days, a post made Monday at 3:00 PM shows until Friday at 3:00 PM, then on neither Home nor the board. Unlike a notice's Show until (BR-NB-19), it doesn't run to the end of a day. | As built (counted from posting); kept: user, 2026-12-15 ("the open one follow what you suggest"), Q22 (a) |
| BR-NB-80 | **A change applies at once, to every post.** Once saved, Home and the board follow the new period the next time they load, for every staff member. **Shortening** takes off every post older than the new period. **Lengthening** brings back every post still within it, **except one hidden with Hide**: a hidden post stays hidden whatever the period (BR-NB-37). No post's text or time changes. Nobody is told, and no bell is sent or sent again. Bells already sent stay for their 180 days. Tapped after their post has gone (its period ended or shortened, or hidden), they open the board without it, with no error. | Main session's brief 2026-12-15 (applies to posts already up; Hide wins; bell unchanged); BA agrees |
| BR-NB-81 | **The unread count follows what's shown.** A school news post counts as unread (BR-NB-39) only while it's shown. Shortening the period takes the posts it removes out of the count for everyone, at once (as BR-NB-40). A post brought back by lengthening is unread again only for staff who never had it shown in their Notices list. For those who did, it stays read, because their seen record is kept (BR-NB-82). | Main session's brief; BA, from BR-NB-39, 40 |
| BR-NB-82 | **Seen records outlast the longest period.** A staff member's seen record for a school news post is kept until the post is **60 days** old (twice the longest period of 30 days), whatever the period is now. Only then may it be removed. So lengthening the period never shows an already-seen post as unread. *Today these records are removed once the post is 28 days old (twice the fixed 14). With a period over 28 days, a post someone had seen would come back as unread.* | BA (keeps BR-NB-39 true for every period) |

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-NB-78 | Given a school that has never saved the period, then Settings → Students → School news shows "Show school news for" 4 days. A post made 3 days ago shows on Home and the board; one made 5 days ago shows on neither, and isn't under Past notices. | 77, 79 |
| AC-NB-79 | Given the field, when 0, 31, 2.5, nothing, or "four" is typed, then it stays as typed, the reason shows and Save is off. A value outside 1 to 30, or not whole, sent straight to the server, is refused. 1 and 30 save. With 4 showing and nothing changed, Save is on, and pressing it changes nothing. | 77 |
| AC-NB-80 | Given someone with the Students module, or an admin, then they can change the period. Given someone with "Post staff notices" and the HR module but no Students module, then they don't see the page, and a change sent straight to the server is refused. Given school news is switched off, the period can still be changed. | 78 |
| AC-NB-81 | Given the period is 4 days and a post made Monday at 3:00 PM (Malaysia time), then on Friday at 2:59 PM it's on Home and the board, and at 3:01 PM on neither. | 79 |
| AC-NB-82 | Given a period of 14 days, posts made 2, 6 and 10 days ago, and a staff member who has had the 6-day post shown in Notices but not the 10-day post, when the period is set to 4, then only the 2-day post shows on Home and the board, their unread count drops by one (the 10-day post), and nobody gets a notification. When it's then set to 30, then the 6-day and 10-day posts show again: the 6-day post is read for that staff member, and the 10-day post is unread, so the count rises by one. No bell is sent. A 3-day-old post hidden with Hide shows at no setting. | 80, 81, 37 |
| AC-NB-83 | Given a period of 30 days and a 29-day-old post that a staff member had shown in Notices on its first day, when the server restarts (its clean-up runs), then the post is still read for them. Given a period of 1 day, when the server restarts and the period is then raised to 30, then no post they had seen shows as unread. A 61-day-old post's seen records may be removed. | 82 |
| AC-NB-84 | Given a School news bell whose post is no longer shown (its period ended, the period was shortened, or it was hidden), when it's tapped, then the board opens without the post and with no error. Given no school news in the last 4 days with the period at 4, picking New students on the board says "No new students in the last 4 days."; at 1, "… in the last day." (wording: the designer's). | 80, 61 |

**For the architect and developers:** the fixed `NEWS_SHOW_DAYS` (14) in `services/schoolNews.logic.ts` is read in
three places: `recentNews` (`schoolNews.service.ts`, Home), `recentSchoolNews` (`staffNotices.service.ts`, the board and
the unread count) and `NEWS_SEEN_KEEP_DAYS` (`staffNoticesWrite.service.ts`, the start-up clean-up `purgeOldNewsSeen`).
The first two must read the setting. The clean-up must **not** read it: it keeps 60 days, fixed (BR-NB-82). The new key
goes in `settingKeyAccess.ts` beside `school_news_enrolments` (Students module); the key's name is the architect's. Read
the setting once per request, so Home, the board and the count agree. The empty-filter wording is in the frontend's
`pages/staffNotices/noticeDisplay.ts`. The page is `pages/settings/SchoolNewsSettingsPage.tsx`; its layout is the
designer's (today it has only the on/off switch, which saves at once).

## 17. The month's total on school news
**Agreed 2026-12-15 (questions 23 to 26 answered); built, in production since 2026-12-15.** The user, 2026-12-15:
> "for the great news, can show the total enrolment for the current month? e.g. good news _ a new student .... total
> .... this months for exmaple".

Each enrolment feeds the profit-sharing pool (§1, `DOMAIN.md` §8). A running total shows staff the month's momentum. The
user asked for the total. What it counts, which month, whether it's fixed, and the words are the BA's recommendations,
accepted by the user on 2026-12-15 (§12 questions 23 to 26).

**What exists (checked in the code and dev data, 2026-12-15):**
- A post's title and text are written once, when it's made, and kept as written. The bell carries the same text.
- A child gets one student record when enrolled. The year rollover doesn't make new ones.
- An import also makes student records, and a record doesn't say it came from an import. In the dev data, one month has
  50 records from an import.
- A child's branch isn't recorded (Q9), so a total can only be for the whole school.

**Scope.** In: the total on each new enrolment post. Out: a total per branch or per programme; changing posts made
before the release; a total anywhere else (Home's card heading, a report); a switch to turn the total off.

| ID | Rule | Source |
|---|---|---|
| BR-NB-83 | **An enrolment post tells the month's total.** Every new school news post for an enrolment ends with how many new enrolments have been announced to staff that month so far, this one included. Posts made before this change keep their text, with no total. | **User** 2026-12-15 ("can show the total enrolment for the current month") |
| BR-NB-84 | **What counts: the posts.** The total is the number of enrolment school news posts made in the month, this one included, not counting posts hidden before this one is made. A child enrolled without "Announce to staff" (BR-NB-72), while school news is off, or by an import with an old start date isn't counted, because staff weren't told. Siblings each have their own post, so each counts once. A child withdrawn later still counts, because the post was true when it was made. | user, 2026-12-15 ("the open one follow what you suggest"), Q23 (a) |
| BR-NB-85 | **Which month: the month the post is made, in Malaysia time**, not the child's start month. A child enrolled on 10 December to start on 4 January counts in December. The count starts again at 1 each month. A post made at 12:30 AM on 1 January in Malaysia is January's. | user, 2026-12-15 ("the open one follow what you suggest"), Q24 (a) |
| BR-NB-86 | **The number is fixed when the post is made.** It's written into the post's text and never changes: a later post, a hide or a withdrawal changes no earlier post. Two enrolments announced at the same moment never get the same number: each counts every post made before it. After a hide, a later post may repeat an earlier post's number. Example: three posts, the 2nd hidden; the next says 3. That's right for a running total, so earlier posts aren't corrected. | user, 2026-12-15 ("the open one follow what you suggest"), Q25 (a) |
| BR-NB-87 | **The words.** A sentence added at the end of the post's text, with the month named, never "this month" (a post shows for days and may be read the next month). **First of the month:** "Our first new enrolment in December!" **From the second:** "That's 3 new enrolments in December so far!" (digits). In full: "Starts Mon 4 Jan 2027. That's 3 new enrolments in December so far!" or "Started Mon 30 Nov. Our first new enrolment in December!" (wording of the rest: BR-NB-34). The title carries no total. Whether the sentence starts a new line is the designer's call. Like the rest of the post (BR-NB-34, 38), it never names a child, branch, parent or fee, and it's the same whole-school total for every staff member. | User 2026-12-15 (the request); words: user, 2026-12-15 ("the open one follow what you suggest"), Q26 (a); whole school: Q9 (a) |

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-NB-85 | Given no enrolment post yet in December 2026 (Malaysia), when a child is enrolled with "Announce to staff" on 3 December, then the post's text ends "Our first new enrolment in December!". When two more children are announced on 5 and 9 December, then their texts end "That's 2 new enrolments in December so far!" and "That's 3 new enrolments in December so far!", and the first post still says "first". The bell for each carries the same text. | 83, 86, 87 |
| AC-NB-86 | Given 2 posts in December, when a child is enrolled with "Announce to staff" unticked, or while school news is off, or by an import with a start date 40 days past, then there's no post, and the next announced child's post says 3. When twins are enrolled and announced, then there are two posts, saying 4 and 5. When the child from the first post is withdrawn, then the next post still counts them. | 84 |
| AC-NB-87 | Given 3 posts in December, when the 2nd is hidden and another child is announced, then the new post says "That's 3 new enrolments in December so far!", and no earlier post's text changes. | 84, 86 |
| AC-NB-88 | Given 3 posts in December 2026, when a child is enrolled on 10 December to start on Monday 4 January 2027, then the post reads "Starts Mon 4 Jan 2027. That's 4 new enrolments in December so far!". When a child is announced at 12:30 AM on 1 January 2027, Malaysia time, then it says "Our first new enrolment in January!". | 85, 87 |
| AC-NB-89 | Given 4 posts in the month, when two children are announced at the same moment, then one post says 5 and the other 6, never both 5. | 86 |
| AC-NB-90 | Given a post made before this change, then its text is as it was, with no total. Given any new post, then neither the post nor its bell names a child, branch, parent or fee, and staff at every branch see the same total. | 83, 87, 34, 38 |
| AC-NB-91 | Given a post made before the shorter wording, then its title and text stay as written ("Great news — …"). On the board it sits beside new posts, and any total in either is still shown in bold. Given any new post, then neither its title nor its text contains "Great news" or "warm welcome". Given a child announced on Tuesday 5 January 2027 who started on Monday 28 December 2026, then the text reads "Started Mon 28 Dec 2026." followed by the month's total. | 34, 87 |

**For the architect and developers:** the text is built in `enrolmentNews` (`services/schoolNews.logic.ts`) and stored by
`postEnrolmentNews` (`schoolNews.service.ts`), so the total is counted there: `SchoolNews` rows of kind `ENROLMENT`
posted in the same Malaysia month and not hidden. Count and insert must not race (BR-NB-86). The text column holds 300
characters; the longest text with the total fits. `NEWS_MAX_PAST_START_DAYS` and the "Announce to staff" choice are
unchanged.

## 18. Booked school visits on the board
**Agreed 2026-12-23; built, on the test site since 2026-12-24 (v1.267.0), not in production (FB-138).** The user, 2026-12-23: "i need another function, if there's a 'confirmed' enquiry,
show it in the notice board as well". Asked what "confirmed" means: a lead whose school visit is booked, shown as **Appt
Confirmed** on Leads ("Yes, booked visits"). Asked what staff see: **"Date & time only"**. Rules not marked as the user's are
BA defaults, not asked.

**Why it matters.** A family visiting is the step before an enrolment (`DOMAIN.md` §2), and enrolments feed the staff
profit-sharing pool (§1). Staff who know a family is coming can have the classroom ready and greet them well, and see that
the school is growing. Today only whoever books the visit knows about it.

**What exists today** (checked in the code 2026-12-23): a lead is booked from the Leads page (Marketing module). A confirmed
visit has the status **Appt Confirmed** and a start and end time. A tentative slot ("placeholder") has a time but stays
**Contacted**. **A lead has no branch**, so a visit can't be shown only to one branch's staff (Q29).

**Scope.** In: a row on the Notices board for each booked visit, date and time only, while the visit is still to come; its
own group with a fixed heading, not a notice category. Out / later: a switch in Settings (BR-NB-96, dropped 2026-12-23); anything about the family; staff Home; a bell; a branch for each
visit (Q29, FB-139); visits on the staff timetable; who is showing the family round.

| ID | Rule | Source |
|---|---|---|
| BR-NB-88 | **Which visits show.** A lead shows as a visit on the board while all hold: its status is **Appt Confirmed**; it has a visit date and time; it isn't deleted; and the end of the visit's day (Malaysia time) hasn't passed. A tentative slot (status Contacted) never shows. A visit booked for a day already past never shows. | User (2026-12-23): "if there's a 'confirmed' enquiry, show it in the notice board as well"; "Yes, booked visits". The rest: default, not asked |
| BR-NB-89 | **Date and time only.** Each visit is one row: title **"School visit"** and when it is, counted from today, e.g. "In 3 days · Thu, 10:00 AM" or "Today · 10:00 AM" (exact wording for each case: the designer's spec). **Two or more visits on the same day at the same time are one row**, e.g. "2 school visits". *Changed 2026-12-23, as built (the designer's spec): was the date in full, "Thu 8 Jan, 10:00 AM".* **Never** the child's or parents' names, phone, age, programme, enrolment year, where they heard of the school, notes or anything else from the lead, on the board, in the row's details or in what the server sends staff. | User (2026-12-23): "Date & time only"; wording and one row for the same time: the designer's spec, as built; ⚠ PDPA 2010 (personal data seen only by those who need it), to confirm |
| BR-NB-90 | **It follows the lead, live.** The row is worked out from the lead each time the board loads, never a copy: a visit moved to another date or time shows the new one at once, with no "Edited" mark. It leaves the board at once when the lead stops being Appt Confirmed (Follow-up, Enrolled, Lost, Rejected, back to Contacted, its visit cleared), is deleted, or the visit's day ends. | Default, not asked |
| BR-NB-91 | **Who sees it.** Every staff member who receives notices (BR-NB-4), at every branch, as school news (BR-NB-38), because a lead has no branch today. When visits get a branch (**Q29**), only that branch's staff. | Default, not asked; leads have no branch (checked 2026-12-23) |
| BR-NB-92 | **No bell, not unread.** A visit sends no bell notification. It doesn't count in the Notices tab's unread number and has no seen record. | No bell: the main session's default (2026-12-23). Not unread: default, not asked (**Q30**: in the September to January intake, visits would keep the number high and hide notices that need reading) |
| BR-NB-93 | **Visits aren't a notice category.** There is **no** "School visits" notice category: nothing is stored or made for visits, nothing appears in Settings → Notice categories, and nothing can be renamed, recoloured, deleted or picked for a notice because of visits. A school's own category that happens to be named "School visits" is an ordinary category and has nothing to do with booked visits. On the board, visits show only in their own group (BR-NB-94) under a **fixed "School visits" heading**, with a **fixed icon and colour** that no one can change (look: the designer's); each row has a date tile and no category tile or name. **They aren't offered in the board's category filter** (BR-NB-56 to 61), and **with any category chosen in the filter, no visits show**; they show only with the filter on all. *Changed 2026-12-24 (main session decision, as built): was a hidden built-in "School visits" category used as a marker; before that a visible category whose name and colour could change.* | Main session decision 2026-12-24, as built; the filter and the look: the designer's spec, as built |
| BR-NB-94 | **Where it sits: its own group, soonest first.** Visits are a **School visits** group of their own, **between Pinned and Latest** (BR-NB-12), the soonest visit first. Moving a visit moves its row to its new place in the group. They're never above notices waiting for confirmation or pinned ones, aren't mixed into Latest, aren't on staff Home and never go to Past notices. *Supersedes 2026-12-23 (as built, the designer's spec) "in Latest by when the visit was confirmed, newest first".* | The designer's spec, as built 2026-12-23 (**Q31** answered (b)) |
| BR-NB-95 | **Nothing to do with it on the board.** A visit row never asks for confirmation, is never pinned, has no read list, and can't be edited, withdrawn, deleted or hidden from the board. It's changed only on Leads, by whoever may manage leads. | Default, not asked |
| BR-NB-96 | ~~**A switch in Settings.** "Show booked school visits on the board" (on by default) in the leads settings (Settings → Marketing → CRM; the place is the designer's). Anyone with the Marketing module, and admins, may switch it; the server refuses anyone else. Off: no visit shows on the board. On again: every visit that BR-NB-88 allows shows again.~~ **Dropped 2026-12-23, not built** (main session decision: the user didn't ask for a switch). Booked visits always show as BR-NB-88 says. | Was: default, not asked. Dropped: main session decision, 2026-12-23 |

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-NB-92 | Given a lead booked and confirmed for Friday 8 January 2027 at 10:00 AM, when any staff member opens Notices on Tuesday 5 January 2027, then the School visits group, between Pinned and Latest, shows a row "School visit" with "In 3 days · Fri, 10:00 AM", with a date tile and no category tile. On 8 January it reads "Today · 10:00 AM". Given a second visit confirmed for the same day at 10:00 AM, then the group shows one row "2 school visits". | 88, 89, 93, 94 |
| AC-NB-93 | Given that row, then neither the board nor the server's answer to the staff member holds the child's or parents' names, phone, age, programme, enrolment year, source, notes or the lead's id. | 89 |
| AC-NB-94 | Given a tentative slot (status Contacted) for tomorrow, then no row shows. Given a visit confirmed for yesterday, then no row shows. Given a visit today at 9:00 AM, then the row shows all day and is gone on the board from 12:00 AM tomorrow, Malaysia time. | 88 |
| AC-NB-95 | Given a visit row, when the visit is moved to Monday 11 January at 2:30 PM on Leads, then on its next load the board shows the new day and time, with no "Edited", in its new place in the School visits group (soonest first). When the lead is set to Follow-up, Enrolled, Lost or Rejected, or deleted, then the row is gone. | 90, 94 |
| AC-NB-96 | Given a visit row, then no bell is sent when it's confirmed or moved, the Notices tab's unread number doesn't change, and it never shows "To confirm", a pin or a read list. A poster sees no Edit, Withdraw, Delete or Hide on it. | 92, 95 |
| AC-NB-97 | Given a school with two branches, then staff at both see the row. | 91 |
| AC-NB-98 | Given the board's category filter, then School visits isn't one of its options. Given the filter on all, then visits show; given any category chosen (e.g. New students or General), then no visit shows. Given a fresh start-up of the system, then Settings → Notice categories lists no "School visits" category and no category is made or marked for visits; the category list when writing a notice offers none either. Given a school adds its own category named "School visits" and posts a notice in it, then that notice shows in Latest like any other, the filter offers that category, and choosing it shows that notice and no booked visit. Given a visit row, then it sits under the group's fixed "School visits" heading with the fixed icon and colour and a date tile, and no category tile or name. | 93 |
| AC-NB-99 | Given a notice waiting for confirmation, a pinned notice, a notice in Latest, and visits on 10 January and 7 January, then the order is: the notice to confirm, the pinned one, the School visits group (7 January, then 10 January), then Latest. | 94 |
| AC-NB-100 | ~~Given a user with the Marketing module, when they switch "Show booked school visits on the board" off, then no visit shows on any staff member's board; on again, then they're back. Given a user without the Marketing module (not an admin), then the server refuses the change.~~ **Dropped 2026-12-23** with BR-NB-96. | 96 |

**Open questions** (29 and 30 have working answers; none blocks the build; 31 is answered):

| # | Question | Options | Recommendation | Answer |
|---|---|---|---|---|
| 29 | **Which branch is the visit for?** A lead has no branch, so every branch's staff see every visit. In a school with two or more branches, staff at one branch see the other's visits. | (a) Everyone, as now. (b) Add a branch to the visit when booking it on Leads (a change to Leads), then show it only to that branch's staff. | **(b)** if you run more than one branch: the staff at that branch are the ones who get ready. It's a change to Leads, so it's a backlog item (FB-139); until then (a). | Open. **Working answer: (a)** → BR-NB-91 |
| 30 | **Should a visit count as unread?** | (a) No (default). (b) Yes, like school news, until it's shown on the board. | **(a).** There's no bell and nothing to do; in the intake season the number would stay high and hide notices that need reading. | Open. **Working answer: (a)** → BR-NB-92 |
| 31 | **Order on the board.** | (a) By when the visit was confirmed, newest first, in Latest. (b) Soonest visit first, together in one group. | **(a)** keeps one rule for the whole board; (b) suits a school with many visits a week. | **(b)**, as built 2026-12-23: the designer's spec, a School visits group between Pinned and Latest, soonest first (main session) → BR-NB-94 |

**For the architect and developers:** leads are `Lead` (`status` `APPOINTMENT_BOOKED`, `appointmentStart`, `appointmentEnd`,
`appointmentIsPlaceholder`, `deletedAt`, `statusChangedAt`); there's no branch column. Booking and confirming:
`leads.controller.ts` (a placeholder slot stays `CONTACTED`). "Appt Confirmed" is the Leads page's label
(`LeadsPage.tsx`). The staff payload must carry only the date-time and a row key that isn't the lead's id (BR-NB-89).
Visits have **no** `StaffNoticeCategory` row and **no** `builtIn` value (no `VISITS` in the enum, no start-up seed); the
group's heading, icon and colour are fixed in the staff screen (BR-NB-93). A `VISITS` row made on an earlier dev build must be
cleared before the enum value is dropped.

## Change log
| Date | Change |
|---|---|
| 2026-12-01 | First draft from the user's request: a staff noticeboard in the staff app, in Career's place; "only principal, hr manager above can announce". Today's school news, notifications, guides and tab bar checked in the code. Open questions 1–8. |
| 2026-12-01 | **Agreed.** The user's answers: Q1 (a), Q2 (c), Q3 (b), Q4 (b), Q7 (a) as recommended. Q5: Show until pre-filled from a school-wide default in Settings, may be changed or cleared (BR-NB-19 changed; BR-NB-29, 30 added; AC-NB-28 to 30). Q6: delete any time, Withdraw stays (BR-NB-22 rewritten; BR-NB-31 deletion record; AC-NB-22 rewritten; risk noted). Q8 and "the new enrolment should show in the board too": school news shown on the board as well as Home (BR-NB-32 to 38, UC-NB-5, AC-NB-31 to 36; school news rules taken from the code). New Q9 (branch on school news) and Q10 (school news and the unread count), each with a working default. |
| 2026-12-01 | Q9 and Q10 answered by the user; no open questions. Q9 (a): school news stays as today, no branch, to every staff member (BR-NB-38). Q10 (b), against the recommendation: school news counts as unread until opened, because enrolments feed staff profit sharing ("it's for motivaiton"); reason recorded in §1 and `DOMAIN.md` §8. BR-NB-12, 36, 38 changed; BR-NB-39 (seen record, unread until opened on the board) and BR-NB-40 (leaves the count when its 14 days end or it's hidden) added; AC-NB-32, 36 changed; AC-NB-37 to 39 added; UC-NB-2, UC-NB-5, §8, §11 updated. |
| 2026-12-01 | The user's answers on the architect's plan: "Post staff notices" sits under the HR module, so a role with it also opens HR (BR-NB-2, AC-NB-2); school news is seen when shown in the Notices list, not on Home (BR-NB-39, AC-NB-37, 39); "ask everyone again" also clears Seen (BR-NB-20, AC-NB-19); switching on "Ask staff to confirm" for a posted notice counts as asking everyone (BR-NB-41, AC-NB-40). Switching it off: BR-NB-42 and AC-NB-41, a working default (new Q11). UC-NB-2, 4, 5 and §11 updated. |
| 2026-12-01 | Q11 answered by the user: "Stops asking, quietly" (the working default). BR-NB-42 confirmed; no open questions. |
| 2026-12-01 | **Notice categories proposed (Draft, §14).** The user, on the built board: "do you think the notice can be categorized, then can have their own icon". New §14: context, scope, UC-NB-6 to 9, BR-NB-43 to 55 (proposed), AC-NB-42 to 52 (proposed), starting list and icon set, open questions 12 to 18. Status line updated: the board is built, not yet committed. Nothing in §1 to §13 changed. |
| 2026-12-01 | **Notice categories agreed (§14).** The user's answers: Q12 required and pre-filled; Q13 "start on general" (General is the default, can't be deleted, may be renamed and stays the default); Q14 the seven recommended plus **New students**, a built-in category (children icon) that school news shows as on the board, can't be deleted or picked for a notice, icon reserved; Q15 starting values only, no auto-pin; Q16 move then delete; Q17 system-set colours in their own group; Q18 **a category filter on the board**, against the recommendation. §14 rewritten: BR-NB-43 to 55 final (44, 49, 50, 53 changed), BR-NB-56 to 61 added (filter); AC-NB-42 to 58. BA working defaults: New students may be renamed and recoloured; the filter is one category at a time, not remembered, not on Past notices, and says when it hides a confirmation. BR-NB-33 and AC-NB-31: school news shows as New students instead of "School news". UC-NB-5, §11 (lasting policy) touched. `item-colours.md` BR-COLOUR-2 gets group C. |
| 2026-12-01 | User, on the notice page: "no need to show who publish". Staff no longer see who posted a notice (notice page: posted time and "Edited" only; board and Past rows: date only); posters still see it in HRMS → Staff notices and Drafts. BR-NB-9, AC-NB-10, UC-NB-2, UC-NB-9, §11 updated. |
| 2026-12-01 | User: notices moved by deleting a category get no history line and aren't marked Edited (BR-NB-49, AC-NB-48); categories ship in the same release as the board (§14 intro, BR-NB-53). |
| 2026-12-01 | **As built.** Board committed (v1.221.0); §14 built (server v1.222.0, Settings page v1.223.0, staff screens v1.224.0 in review); not yet on test. New §14.11 (as built, differences); §14.10's icon set replaced by the designer's 33 in six groups. User: the tab keeps the name "Notices", not "Board" (BR-NB-25). No rule changed. Reported, not changed: the filter's options show names only (BR-NB-56 says "each with its icon"); the read list and the staff app's History page show no category at all (History shows only "category changed from X to Y" lines), the designer's call because the title already says which notice it is (BR-NB-52 lists both; the difference is for the user). |
| 2026-12-01 | **School events** (`school-events.md`, agreed the same day by the main session on the user's standing instruction): Events becomes the third built-in category. BR-NB-62 and AC-NB-59 added (not built); BR-NB-49 notes Events can't be deleted once built; AC-NB-42 and AC-NB-48 note their Events examples move to Meetings & training then; §14.10 row 5 and the status line noted. |
| 2026-12-01 | Settled in the build (code review): BR-NB-62 and AC-NB-59. If General or New students was renamed "Events", the new built-in is named "School events" (BR-NB-45). If pink is taken, its colour comes from far-apart hues, never a near-copy (BR-COLOUR-12). |
| 2026-12-01 | The new built-in Events takes the first free name of "Events", "School events", "School events 2", … (BR-NB-62, AC-NB-59; as fixed in the build). |
| 2026-12-01 | BR-NB-62 and AC-NB-59 **built (on dev, not yet on test)**, v1.225.0. BR-NB-49, AC-NB-42, AC-NB-48 and §14.10 notes now read as built. |
| 2026-12-02 | **Board length agreed (§15, not built).** The user: "show at most 15 line, then only show when scroll to the bottom". BR-NB-63 to 69 and AC-NB-60 to 67 added. To confirm and Pinned are always shown in full. Latest shows 15 rows, then 15 more each time the staff member scrolls to the bottom. The limit applies after the filter. School news is seen only once drawn, and a School news bell shows its post. Back keeps the place. Past notices shows 15 at a time, within its 100. The desktop list is out of scope. BR-NB-12 and 32 point to §15. BR-NB-52 notes that event rows show a date tile (the user, 2026-12-02; `school-events.md` BR-EV-22). |
| 2026-12-03 | **§15 built (v1.228.0).** New §15.1 (as built): the next 15 appear as the end nears (no button, no spinner); a filter change or a fresh entry, including tapping the Notices tab while on it, starts at 15 at the top; Back keeps the rows and place; a School news bell, on arrival or while on the board, reaches its post, scrolls to it and flashes it; only school news drawn is marked seen, each once, and a failed seen call is tried again on the next visit; Drafts (n) and Past notices are links at the top right of the first group's heading (or above the empty state), with no card at the end; a failed refresh keeps the rows with "Couldn't refresh notices. Retry"; Past notices 15 at a time. No rule changed. Event rows built in the same version (`school-events.md` §14.1). |
| 2026-12-08 | Statuses updated from git: the board and categories have been on production since 2026-12-02 (v1.224.0); BR-NB-62 and §15 since 2026-12-08 (v1.233.1). |
| 2026-12-08 | **First Day of School on the Enroll Student form** is never filled in as a past date: new BR-NB-70, AC-NB-68, 69 (built, not yet released). The 30-day rule (BR-NB-35) is unchanged. New open questions 19 (say when staff won't be told) and 20 (next year's intake). |
| 2026-12-08 | **Questions 19 and 20 answered by the user.** 20: the first day filled in is the latest of 7 days after the visit or enquiry, today, and 1 January of the lead's Enrollment Year (BR-NB-70 rewritten, AC-NB-68 adjusted, new AC-NB-70). 19 (c): a first day more than 30 days past still isn't announced, and the form says so without blocking (new BR-NB-71, AC-NB-71; AC-NB-69 updated). No open questions. |
| 2026-12-08 | **Announce to staff, chosen when enrolling** (user: "when someone enrolle a student, allow the user to choose whether to announce the good news"). New BR-NB-72 to 75 and AC-NB-72 to 76; BR-NB-71 and AC-NB-71 removed unbuilt; BR-NB-35, 70 and AC-NB-68, 69 updated. Imports unchanged. |
| 2026-12-09 | **School news wording** (user: "new enrolment should be a excited news, and why new 'friends'"; chose "Great news"): "Great news — a new student is joining Full Day (4Y)!" / "Starting Tue 5 Jan 2027. Let's give them a warm welcome."; once started, "Great news — a new student has joined Full Day (4Y)!" / "Started Mon 30 Nov 2026. Say hello and give them a warm welcome." BR-NB-34, AC-NB-31, AC-NB-73, §2 and UC examples updated. The user also wants school news to look special on the board; the designer is specifying it. |
| 2026-12-09 | **School news dressed as a welcome** (user: "they should be special when showing in the notice e.g. maybe better color? or design?"; chose the designer's "Tinted + heart", `UI-CONVENTIONS.md` §5). Built, not released. New BR-NB-76 and AC-NB-77: the board's school news rows and Home's School news card are tinted in New students' colour, its icon on a stronger tile wearing a small heart; an unread post's heart pops once, on the board only; Home falls back to violet and the children icon if New students is missing; Home's school news list now also carries New students' id, name, icon and colour. BR-NB-50 and AC-NB-49 no longer say Home is unchanged; BR-NB-32, 34, 48, 52, UC-NB-5, §14.2, §13 and the status line updated. |
| 2026-12-15 | **How long school news shows, set in Settings (§16, Draft).** User: "for school news allow to set the duration to show, by default set it as 4 days". New BR-NB-77 to 82 and AC-NB-78 to 84. One setting for Home and the board, 1 to 30 days, 4 by default. It's counted from posting and applies at once to posts already up. Hide always wins, the bell is unchanged and the unread count follows what's shown. Seen records are kept 60 days whatever the setting: today's clean-up keeps 28, which would break a period over 28 days. The fixed 14 days replaced by the setting in §1, UC-NB-5, BR-NB-32, 35, 36, 39, 40, 50, 61, AC-NB-32, 33, 38, 58, §8, §11, §14.8, §13. New open questions 21, 22. |
| 2026-12-15 | **The month's total on enrolment posts (§17, Draft).** User: "for the great news, can show the total enrolment for the current month?". New BR-NB-83 to 87 and AC-NB-85 to 90. The total counts the school news posts made in the month (Malaysia time) and is fixed in the post's text, e.g. "That's 3 new enrolments in December so far!". BR-NB-34 points to it. New open questions 23 to 26. |
| 2026-12-15 | **Questions 21 to 26 answered by the user** ("the open one follow what you suggest"): every recommendation accepted. Q21 1 to 30 days; Q22 counted from the moment of posting; Q23 the announced enrolment posts are counted; Q24 the posting month, Malaysia time; Q25 the number is fixed in the post; Q26 "new enrolments". §16 and §17 **Agreed**; sources of BR-NB-77, 79, 84 to 87 now name the user. §16 built 2026-12-15, in review, not released; §17 being built. No open questions. |
| 2026-12-15 | **Home shows only the newest school news post** (user, with a screenshot of the card showing two posts: "for the school news, always show the latest only. no need show the past"). Built (`NEWS_LIST_LIMIT` 5 → 1), not released. The board still lists every post in the period. BR-NB-32 and 77, AC-NB-33, 49 and 77, the §1 row and §13 updated. |
| 2026-12-15 | **Shorter school news wording** (designer's proposal: the School news card was the tallest on staff Home for one sentence; approved by the user). "Great news —" and the "warm welcome" lines are dropped: title "New student joining Full Day (4Y)" / "New student joined Full Day (4Y)"; text "Starts Tue 15 Dec." / "Started Mon 30 Nov.", then the month's total, unchanged. Reverses the 2026-12-09 "Great news" choice, with the user's approval; the welcome dressing (BR-NB-76) and the total's "!" carry the excitement. Posts already made keep their words. What the post shows about the child is unchanged. New Q27 (year only when different from the posting year, Malaysia time) and Q28 ("joined" once started), both answered (b) and (a) as recommended. BR-NB-34 rewritten (enrolment date used when no start date recorded, as built); AC-NB-31, 73, 88, BR-NB-87, UC-NB-5 (also now mentions Announce to staff), the §1 row, the Related line and the status line updated; new AC-NB-91. Agreed, building. |
| 2026-12-15 | **Shorter school news wording built** (backend bbda8f1, frontend 981d180), pushed to the test site, not on production. Status line: Built 2026-12-15. No rule changed. |
| 2026-12-20 | Statuses corrected: BR-NB-34, 70, 72 to 87 are built and in production (v1.234.0 to v1.237.0). No rule changed. |
| 2026-12-23 | **Booked school visits on the board (§18, Agreed, not built; FB-138).** User (2026-12-23): "i need another function, if there's a 'confirmed' enquiry, show it in the notice board as well"; "Yes, booked visits"; "Date & time only". New BR-NB-88 to 96, AC-NB-92 to 100, questions 29 to 31 (working answers). BA defaults, not asked: shown while Appt Confirmed until the end of the visit day; live from the lead; every staff member (a lead has no branch, Q29); no bell (main session) and not unread; a built-in School visits category; placed by when confirmed; nothing to manage on the board; a Settings switch for the Marketing module. Found: leads have no branch (FB-139). |
| 2026-12-23 | **BR-NB-96 dropped, not built** (main session decision: the user didn't ask for a Settings switch); AC-NB-100 dropped with it. Booked visits always show as BR-NB-88 says. |
| 2026-12-23 | **§18 aligned with the build** (the designer's spec, via the main session). BR-NB-94 superseded: visits are their own School visits group between Pinned and Latest, soonest first (Q31 now (b)). BR-NB-93: the category isn't in the board's filter and no visits show with a category chosen; only its name and colour can change. BR-NB-89: two visits at the same day and time are one row ("2 school visits"); the row reads "In 3 days · Thu, 10:00 AM" / "Today · 10:00 AM". AC-NB-92, 95, 98, 99 rewritten; AC-NB-92's and 95's dates corrected (8 January 2027 is a Friday; 9 January a Saturday). |
| 2026-12-23 | **BR-NB-93: School visits is an internal marker only** (main session decision): not listed in Settings → Notice categories, nothing about it visible on the board (fixed group heading, date tile, no category tile); can't be deleted or hold notices. AC-NB-92 and 98 updated. |
| 2026-12-24 | **BR-NB-93: no "School visits" notice category at all** (main session decision during the build, the user away with "do anything you think suitable"). Nothing stored or seeded for visits and nothing in Settings → Notice categories; visits are worked out from leads at Appt Confirmed on each read and shown in their own group under a fixed "School visits" heading with a fixed icon and colour; the filter leaves them out. Replaces the hidden built-in marker of the entry above. AC-NB-98 rewritten (fresh start-up makes no such category; a school's own "School visits" category is ordinary). Scope line and the architect note updated. Unchanged: date and time only, a count for several at the same minute, no lead name, phone, notes or id (BR-NB-89); no bell, never unread (BR-NB-92). |
| 2026-12-24 | **Release status:** §18 (booked school visits, FB-138) built, on the test site since 2026-12-24 (v1.267.0), not in production (checked against the test and production branches). No rule changed. |
| 2026-12-29 | Every staff member gets the Guides tab and may read guides and keep favourites, whatever their access role (the user; ADR 0068; built on dev, not committed). Writing and approving guides keep the Operation module gate. |
