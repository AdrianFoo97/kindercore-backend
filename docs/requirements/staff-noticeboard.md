# Staff noticeboard — Requirements

- **Status:** Agreed (2026-12-01), not built. Questions 1 to 11 answered by the user 2026-12-01; no open questions.
- **Owner (business):** Whoever may post staff notices (through their access roles; by default the Principal, HR Manager and
  HR Director roles)
- **Last updated:** 2026-12-01
- **Related:** `UI-CONVENTIONS.md` (staff tab bar, decided 2026-12-01: Career opens from Home's identity card); backlog FB-19
  (this feature) and FB-102 (Rewards and Leaderboard tabs held back, five tabs at most); ADR 0002 (access by roles, never by
  job title); school news (Settings → Students → School news, the automatic "new friend joining" posts on staff Home); How-to
  guides (SOPs).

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
| School news (staff Home) | An automatic post when a child is given a package ("A new friend is joining Full Day (4Y)!" and "Starting 5 Jan 2027 — let's make them welcome."). Only the programme, age group and start date; never the child's name. Shown on every staff member's Home for 14 days, at most 5. Each staff member gets a bell notification. Anyone with the Students module can hide a post for everyone. Switched on or off in Settings → Students → School news. Only one kind today: new enrolments. | Also shown on the noticeboard (Q8, §6 BR-NB-32 to 40). Nobody can write a school news post. |
| Notifications (the bell) | One message per event to the people it concerns, kept 180 days. Each person can switch any kind off in Settings → Notifications. **In the app only: nothing reaches a phone that isn't using the app.** | Tells staff a notice was posted; the notice itself lives on the board. |
| How-to guides (Guides tab) | The school's lasting procedures (SOPs), with suggestions and approval. | A guide says how things are done, always. A notice says what's new or happening now. |
| Staff tab bar | Decided 2026-12-01: Home · Timetable · Career · Guides, with Pay a Home tile and Career also on Home's identity card (being built). Guides shows only with the Operation module. | **Notices** takes Career's tab; Career opens from Home's identity card (BR-NB-25). |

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
| Anyone with the Students module | Hides a school news post for everyone (as today, from Home or from the board). |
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
- school news (new enrolments) shown on the board as well as on Home;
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
2. They open a notice: title, who posted it and when, "Edited" if it was, the text and the attachments. Opening it marks it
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
1. A child is given a package with a start date no more than 30 days past, and school news is switched on (Settings →
   Students → School news). The system posts "A new friend is joining <programme> (<age>Y)!" with the start date
   (BR-NB-34, 35).
2. It shows on every staff member's Home (as today) and on their Notices board, marked as automatic school news, for 14 days
   (BR-NB-32, 33, 36). It counts in each staff member's Notices tab unread number until it's shown to them in their Notices
   list (BR-NB-39); seeing it on Home doesn't count.
3. Each staff member gets the School news bell notification, as today; it opens the board, which shows the post and so
   marks it seen (BR-NB-38, 39).
4. Someone with the Students module may hide it, from Home or from the board; it comes off both for everyone (BR-NB-37).

## 6. Business rules
Rules on school news (BR-NB-32 to 40) describe today's school news as built and add only where it shows; a change to school
news itself is a change to these rules.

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
| BR-NB-9 | **Who posted and when** shows on every notice: the poster's name as the app shows it, and the date and time it was posted (Malaysia time). An edited notice also shows "Edited" with the date. | BA |
| BR-NB-10 | **Drafts.** A notice can be saved as a draft before posting. A draft is seen only by those who may post. Nobody is told about it, and it has no read list. | BA |
| BR-NB-11 | **Telling staff.** Posting a notice sends a bell notification to everyone in its audience except the poster: "New notice: <title>", opening the notice. Like every notification, a staff member may switch this one off in Settings → Notifications. That stops only the bell: the notice still shows as unread in Notices, and a confirmation is still asked for. | BA; switch-off: as built for every notification |
| BR-NB-12 | **Order in Notices.** First, notices waiting for this person's confirmation; then pinned notices; then the rest, notices and school news together. Newest first within each group. Unread notices and unread school news are marked, and the Notices tab shows how many of them are unread (school news counts, BR-NB-39, 40; the look is the designer's). | BA; school news in the count: user 2026-12-01 (Q10) |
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
| BR-NB-25 | **Where staff find it.** In the staff app's bottom tab bar, **Notices** takes Career's place, for every staff member: no module or function is needed to read. Career opens from Home's identity card. Those who may post also reach notices from the desktop. | User 2026-12-01 ("the career can be swapped"); tab order and desktop entry: the designer's |
| BR-NB-26 | **No personal details in a notice.** A notice is read by many staff, so the posting form reminds the poster not to put in children's personal details (a name with health, family or behaviour details) or staff's pay, health or disciplinary matters. The app can't check this; the poster is responsible. A matter about one child belongs in that child's record; a matter about one staff member goes to them directly. | ⚠ PDPA 2010 (amended 2024): personal data used only for its purpose and seen only by those who need it. To confirm with the user; BA |
| BR-NB-27 | **Attachments stay private.** Attachments are opened only by signed-in people who can see the notice (its audience, those who may post, admins), never through a public link. A photo that shows children may be attached only where the school's own parent-consent policy allows staff-internal use; the posting form says so. | User 2026-12-01 (Q4 b: "stored privately"); ⚠ PDPA (children's photos need parents' consent), to confirm |
| BR-NB-28 | **Phone first.** Reading, confirming, posting and following up all work on a phone-width screen, as well as on the desktop. | User 2026-12-01 ("in the staff app"); house rule (phone view) |
| BR-NB-29 | **The default show-for length** is one school-wide setting, **"Show new notices for"**, a number of days, on a **Staff notices** page in Settings (proposed under HRMS → Employee Relations; the place is the designer's). Those who may post staff notices, and admins, may change it; the server refuses anyone else. Allowed: a whole number from **1 to 365** days. Starting value: **30 days**. A value outside the range isn't saved: Save stays off with the reason (it's never changed silently). The setting itself can't be "no end"; a single notice can (BR-NB-30). | User 2026-12-01 (Q5: "default to a fixed end that can be set in a settings"); name, range, 30 days: BA recommendation |
| BR-NB-30 | **Pre-filling Show until.** When a new notice is started, its Show until date is filled in as the day it's started plus the setting's days (e.g. started 1 December, 30 days → 31 December). The poster may change it to any date from today on, or clear it (no end). Once filled in, the date is the notice's own: it never moves by itself, including when a draft is posted days later, and changing the setting changes no existing notice or draft. | User 2026-12-01 (Q5: "The poster can change or clear it"); fixed once filled: house rule (no silent changes) |
| BR-NB-31 | **What deleting keeps.** The notice's history keeps one short **deletion record** for a deleted posted notice: its title, who posted it and when, who deleted it and when, and how many staff had seen and confirmed it at that moment ("9 of 12 confirmed"). It keeps no text, no attachments and no names of who read it. Those who may post, and admins, see it in the history marked deleted. A deleted draft leaves no record. | BA (so the school can still tell a notice existed and was deleted; what's wanted gone is gone) |
| BR-NB-32 | **School news on the board.** Every school news post shows on the Notices board as well as on Home, for the same staff and the same 14 days. It stays on Home exactly as today (at most 5, newest first). On the board every school news post from the last 14 days is listed (no limit of 5). It's the same post in both places, not a copy. | User 2026-12-01 (Q8: "show school news in Notices too"; "the new enrolment should show in the board too"); no limit on the board: BA |
| BR-NB-33 | **School news is marked as automatic.** On the board a school news post is marked "School news" (look and wording: the designer's) and shows no poster's name, only when it was posted. It's never shown as written by a person. | User 2026-12-01 (Q8); BA |
| BR-NB-34 | **What school news says.** Only the programme and age group the child is enrolled in, and the start date: "A new friend is joining Full Day (4Y)!" with "Starting 5 Jan 2027 — let's make them welcome." (or "Started …" when the start date has passed). **Never** the child's name, photo, parents, fees, health or any other detail. A staff-wide post shows nothing more than this. | As built (school news, v1.20x); ⚠ PDPA (children's names and photos only with parent consent; minimum data), to confirm |
| BR-NB-35 | **When school news is posted.** Once per child, when the child is given a package (enrolled), while Settings → Students → School news ("Share new enrolments") is on. Not when the start date is more than 30 days past (an import of old records isn't news). Switching the setting off stops new posts on both Home and the board; posts already made stay for their 14 days. New enrolments are the only kind of school news. | As built |
| BR-NB-36 | **School news never asks for anything.** It never asks for confirmation, is never pinned, has no read list (nobody sees who opened it), and doesn't go to Past notices: after 14 days it leaves the board and Home together. Nobody can edit, withdraw or delete it; it can only be hidden (BR-NB-37). | User 2026-12-01 (Q8; Q10: "never-confirmable and never-pinned"); no Past notices: BA |
| BR-NB-37 | **Hiding school news.** Anyone with the Students module (and admins) may hide a school news post, from Home or from the board, after a confirmation dialog. Hiding takes it off Home and the board for every staff member, at once. Who hid it and when is recorded. It can't be put back. Having "Post staff notices" alone doesn't allow hiding. | As built (school news); board: BA |
| BR-NB-38 | **School news audience and bell.** School news goes to every staff member (every activated sign-in linked to a staff record), whatever their branch or department, as today; it doesn't name a branch. Each gets the **School news** bell notification (its own kind in Settings → Notifications, separate from Staff notices), which now opens the post on the board instead of Home. | As built (audience, notification kind); user 2026-12-01 (Q9 a: as today); opens the board: BA |
| BR-NB-39 | **School news counts as unread until seen on the board.** Each staff member has their own seen record for each school news post, with the time. It's recorded when the post is shown to them in their Notices list (opening the Notices tab, or the bell opening the board); a school news post has nothing more to open. Until then it counts in the Notices tab's unread number. Seeing it on Home doesn't count as seen. Switching off the School news bell doesn't change this. A staff member who joins during a post's 14 days has it unread too. | User 2026-12-01 (Q10: "new enrolment actually tied to the staff profit sharing, more enrolment mens more to share. it's for motivaiton"); seen when shown in the Notices list, not on Home: user 2026-12-01, on the architect's plan |
| BR-NB-40 | **School news leaves the unread count when it leaves the board.** When its 14 days end, or when it's hidden, a school news post no longer counts as unread for anyone, whether they opened it or not. Its seen records are kept with the post and shown to nobody. | BA, as recommended to the user 2026-12-01 |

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
| AC-NB-10 | Given a posted notice, then it shows the poster's name and the date and time it was posted, in Malaysia time. After an edit, it also shows "Edited" with the date. | 9, 20 |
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
| AC-NB-31 | Given school news is on, when a child is given a Full Day (4Y) package starting 5 January, then every staff member sees "A new friend is joining Full Day (4Y)!" with the start date on Home and on the Notices board, marked as school news with no poster's name, and gets the School news bell, which opens the post on the board. The post shows no name, photo, parent, fee or other detail of the child, on the screen or in what the server sends. | 32, 33, 34, 38 |
| AC-NB-32 | Given a school news post, then on the board it has no "I've read this" button, no pin and no read list (someone who may post can't see who opened it). Someone who may post sees no Edit, Withdraw or Delete on it. 15 days after it was posted, it's on neither Home nor the board, and not under Past notices. | 36 |
| AC-NB-33 | Given 7 school news posts in the last 14 days, then Home shows the 5 newest and the board shows all 7, among the other notices by date, below pinned notices and notices waiting for confirmation. | 12, 32 |
| AC-NB-34 | Given a staff member with the Students module, when they hide a school news post from the board and confirm, then it's off the board and Home for every staff member, and who hid it and when is recorded. Given someone with "Post staff notices" but no Students module, then they see no Hide on school news, and a hide sent straight to the server is refused. | 37 |
| AC-NB-35 | Given school news is switched off in Settings → Students → School news, when a child enrols, then no post appears on Home or the board and nobody is told. Given a child imported with a start date 40 days ago, then no post is made. Given the same child given a package a second time, then no second post is made. | 35 |
| AC-NB-36 | Given a staff member at Branch B only, when a child enrols, then they see the school news post (school news isn't limited by branch or department), and the post names no branch. | 38 |
| AC-NB-37 | Given a staff member with 2 unread notices, when a child enrols, then the Notices tab shows 3. When they see the post on Home, then the count stays 3. When they open the Notices tab (or the bell opens the board) and the post is shown in their list, then it's marked seen with the time and the count is 2. Given a staff member who switched off the School news bell, then the post still raises the count. | 12, 39 |
| AC-NB-38 | Given a staff member who hasn't opened a school news post, when its 14 days end, then the post is gone and the count drops by one. Given another unopened post, when someone with the Students module hides it, then the count drops by one for every staff member who hadn't opened it, at once. | 40 |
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
  - School news: every staff member, for 14 days (as today). Which child a post came from is kept only to avoid posting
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
  see next to "Ask staff to confirm" (the designer's).
- **Deleting a confirmed notice** loses the record of who was told (BR-NB-22). The dialog says how many confirmed; Withdraw
  is the way to take it down and keep the evidence.
- **A poster loses the function or leaves:** their notices stay, still showing their name; others who may post manage them.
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
  for confirmation and pinned notices (BR-NB-12), so those aren't buried; and each post leaves the count after 14 days
  (BR-NB-40).
- **School news is staff-wide in a multi-branch school:** a post doesn't say which branch the child joins, and goes to
  every staff member (BR-NB-38; user's choice, Q9).
- **A staff member who reads school news only on Home** still has it counted as unread until they open the Notices tab
  and it's shown in their list (BR-NB-39), or until its 14 days end.
- **A custom role for a branch head who should only post notices** also opens HR, including their team's staff records
  (BR-NB-2). If that's too much for someone, give the posting to a role that already has HR, or post on their behalf.
- **A child enrolled and withdrawn within 14 days:** the post stays until it's hidden or its 14 days end (as today); someone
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
- **School news as built:** `services/schoolNews.logic.ts` (`NEWS_SHOW_DAYS` 14, `NEWS_LIST_LIMIT` 5,
  `NEWS_MAX_PAST_START_DAYS` 30, `ENROLMENT_NEWS_SETTING` `school_news_enrolments`, the only kind `ENROLMENT`) and
  `schoolNews.service.ts` (`postEnrolmentNews`, called from `students.controller.ts` where a package is assigned;
  `recentNews`; `hideNews`). `SchoolNews` table (unique `kind` + `sourceId`; `sourceId` never sent). Routes in
  `routes/schoolNews.routes.ts`: `GET /school-news` (any signed-in user; applies the limit of 5, so the board needs the
  14-day list without it), `POST /school-news/:id/hide` (Students module). Bell: `SCHOOL_NEWS` kind, `schoolNewsMessage`
  links to `/teachers/:id/home` today (BR-NB-38 moves it to the board). Home card `pages/teacherHome/SchoolNewsCard.tsx`;
  settings page `pages/settings/SchoolNewsSettingsPage.tsx`. A `Student` has no branch field; `Package` is programme + age +
  year. School news has no per-person record today: BR-NB-39 needs a seen record per staff member per post, and the unread
  count must include only school news still on the board (not hidden, within 14 days; BR-NB-40).
- **Attachments:** private storage as for facility issues (`services/privateUploads.service.ts`,
  `facilityAttachments.service.ts`): never under the public `/uploads` mount; served by an authenticated endpoint. The
  Hostinger CDN trap applies (no `.jpg` / `.png` at the end of signed-in API URLs). Deleting a notice must remove its files
  too (BR-NB-22).
- **Tab bar:** `kindercore-frontend/src/components/common/TeacherMobileNav.tsx` `TABS` (Career is `my-career`; Guides is
  gated by the Operation module) and `teacherNavMatch` (`activeSeg`: Career's pages become Home spokes);
  `UI-CONVENTIONS.md` "Staff tab bar".
- **Dev data, 2026-12-01:** 3 departments (Academic, Management, Support Team); the Principal and Shadow Principal positions
  both carry the built-in Principal role.

## Change log
| Date | Change |
|---|---|
| 2026-12-01 | First draft from the user's request: a staff noticeboard in the staff app, in Career's place; "only principal, hr manager above can announce". Today's school news, notifications, guides and tab bar checked in the code. Open questions 1–8. |
| 2026-12-01 | **Agreed.** The user's answers: Q1 (a), Q2 (c), Q3 (b), Q4 (b), Q7 (a) as recommended. Q5: Show until pre-filled from a school-wide default in Settings, may be changed or cleared (BR-NB-19 changed; BR-NB-29, 30 added; AC-NB-28 to 30). Q6: delete any time, Withdraw stays (BR-NB-22 rewritten; BR-NB-31 deletion record; AC-NB-22 rewritten; risk noted). Q8 and "the new enrolment should show in the board too": school news shown on the board as well as Home (BR-NB-32 to 38, UC-NB-5, AC-NB-31 to 36; school news rules taken from the code). New Q9 (branch on school news) and Q10 (school news and the unread count), each with a working default. |
| 2026-12-01 | Q9 and Q10 answered by the user; no open questions. Q9 (a): school news stays as today, no branch, to every staff member (BR-NB-38). Q10 (b), against the recommendation: school news counts as unread until opened, because enrolments feed staff profit sharing ("it's for motivaiton"); reason recorded in §1 and `DOMAIN.md` §8. BR-NB-12, 36, 38 changed; BR-NB-39 (seen record, unread until opened on the board) and BR-NB-40 (leaves the count when its 14 days end or it's hidden) added; AC-NB-32, 36 changed; AC-NB-37 to 39 added; UC-NB-2, UC-NB-5, §8, §11 updated. |
| 2026-12-01 | The user's answers on the architect's plan: "Post staff notices" sits under the HR module, so a role with it also opens HR (BR-NB-2, AC-NB-2); school news is seen when shown in the Notices list, not on Home (BR-NB-39, AC-NB-37, 39); "ask everyone again" also clears Seen (BR-NB-20, AC-NB-19); switching on "Ask staff to confirm" for a posted notice counts as asking everyone (BR-NB-41, AC-NB-40). Switching it off: BR-NB-42 and AC-NB-41, a working default (new Q11). UC-NB-2, 4, 5 and §11 updated. |
| 2026-12-01 | Q11 answered by the user: "Stops asking, quietly" (the working default). BR-NB-42 confirmed; no open questions. |
