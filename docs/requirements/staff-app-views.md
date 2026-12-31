# Staff view and Manager view (signing in, the view switch, phone and computer) — Requirements

- **Status:** Agreed (2026-12-31), not built. The user's decisions of 2026-12-31 changed how a computer works: full width,
  one top bar with two views and a "Staff view ▾ / Manager view ▾" dropdown. BR-VIEW-4, 5, 7, 12, 13 and 17 were rewritten
  and BR-VIEW-3, 15 changed; BR-VIEW-8 was removed; BR-VIEW-22 is new. Phones are unchanged (*As built*). Takes in FB-104
  (the Upcoming Events and Event Planning tiles, BR-VIEW-20). No open questions: Q10 decided by the main session, as the user left it to the main session (2026-12-31: "i'll let you decide").
- **Owner (business):** Admin (the school's owner / Principal)
- **Last updated:** 2026-12-31

> **Non-negotiables**
> - **The switch changes what is shown, never what anyone may do.** Every admin page stays guarded by access roles, and the
>   server answers the same whichever view someone is in (BR-VIEW-10).
> - **Every linked account has its staff app.** On a phone it always opens there after signing in; on a computer it opens
>   there when the person has nothing to manage (BR-VIEW-3).
> - **The page decides the view.** A staff app page always shows in the staff view, every other page in the manager view
>   (BR-VIEW-2).
> - **Each view's top bar shows only its own links** on a computer: the staff links, or the admin menus, never both
>   (BR-VIEW-4, 7, 17).
> - **Someone else's staff app (View Staff App) never offers a view switch** (BR-VIEW-13).

## 1. Business context and goal
The Principal, admins and supervisors are staff too. They have their own timetable, notices, pay, points and career, the
same as every teacher. On a phone this works already: a **linked account** (a sign-in account linked to a staff record)
opens on the staff app, and the staff app's ⋯ menu has **"Manager view"** for the pages they manage.

On a computer it doesn't. The admin menu bar shows the staff links (Home, Timetable, Notices, Ranking, Guides) mixed in
with the admin menus. A linked admin never sees the staff app the way their teachers do, and there is no view switch.

The user, 2026-12-31: *"if someone is linked to a staff, it should show the pages like all staff will see. and can switch
to manager view to view other pages that not all staff can see."* On the admin Users page, the screenshot showed an
account with the Admin access role linked to a staff record.

**Goal:** on a computer, a linked person works in one of two clear views. The **staff view** has only what every staff
member sees. The **manager view** has only the admin menus. A dropdown beside their avatar switches between them in one
step. Pages keep the full-width desktop layout they have today.

**Success:**
- A linked admin who signs in on a computer opens in the manager view, on the admin start page they open on today.
- A linked teacher with nothing to manage opens on their staff app Home, with only the staff links in the bar.
- One choice in the dropdown switches the view. Nobody gains or loses access to any page.

## 2. Actors
| Actor | What they do here |
|---|---|
| **Linked person who manages something**: a linked account with at least one area to manage (e.g. the Admin access role, HR, "Plan the timetable") | On a computer, opens in the manager view and switches to the staff view and back with the dropdown. On a phone, opens on the staff app and uses ⋯ → "Manager view" |
| **Linked person with nothing to manage**: a linked account whose access roles give no area to manage (e.g. only the built-in Teacher role) | Uses the staff app only; no switch |
| **Unlinked account**: a sign-in account with no staff record (e.g. an owner's or an outside accountant's account) | Uses the admin desktop as today; no staff app, no switch |
| **Admin using View Staff App**: an Admin looking at another person's staff app, read-only (ADR 0067) | Sees that person's app; no switch |
| **Admin linking accounts** (Admin → Users) | Links an account to a staff record. The link takes effect at that person's next sign-in |

## 3. Scope
**In:**
- After signing in, on a phone and a computer.
- On a computer, the two views of the top bar and the view-switch dropdown beside the avatar.
- Which view a page opens in, for bell items, bookmarks and other links.
- What changes for unlinked accounts, for linked people with nothing to manage, and for View Staff App (nothing, except
  as stated).
- The Upcoming Events and Event Planning tiles on the Manager view page (FB-104).
- "Couldn't check your access" on the Manager view page when access can't be read (BR-VIEW-22).

**Out / later:**
- A phone-width staff app column on a computer (the user, 2026-12-31: staff pages keep their full-width desktop layout).
- Signing the staff view out by itself on a computer (the user, 2026-12-31, Q9: "No"). Only the admin desktop does, as
  today (BR-VIEW-18).
- Any change to what an access role may open or do.
- Any change to the staff app's pages themselves (their content, order or layout).
- The phone's Manager view, apart from the Upcoming Events and Event Planning tiles (BR-VIEW-20) and BR-VIEW-22.
- A link to a staff record taking effect at once, without signing in again (it stays "at the next sign-in", BR-VIEW-16).

## 4. User stories
- As a **linked admin**, I want to open in the manager view on my computer, so that I start where my admin work is.
- As a **linked admin**, I want a "Manager view ▾ / Staff view ▾" dropdown beside my avatar, so that I can see the staff
  app as my teachers do, and get back, in one step.
- As a **linked admin in the staff view**, I want the bar to show only the staff links, so that I see exactly what staff see.
- As a **linked person with nothing to manage**, I want my computer's bar to show only the staff links, so that I don't
  see admin menus that aren't for me.
- As an **unlinked account**, I want nothing to change, so that I keep working on the admin desktop as before.

## 5. Use cases

### UC-VIEW-1 Sign in on a computer (linked person)
**Actor:** linked person (either kind). **Preconditions:** the account is linked to a staff record from before this
sign-in.
1. The person signs in on a computer.
2. If they have something to manage, the manager view opens on their admin start page: the same page an unlinked account
   with the same access roles opens on (e.g. Leads for the Admin role). The bar shows only the admin menus, and
   "Manager view ▾" beside the avatar.
3. If they have nothing to manage, their staff app Home opens. The bar shows only the staff links, and there is no
   dropdown.

**Alternative flows:**
- 1a. The sign-in was to return to a page (they were signed out after a stretch with nobody using the app, or opened a link
  while signed out). That page opens, in the view it belongs to (BR-VIEW-2, 3).
- 1b. The account was linked after they last signed in. They still see what they saw before the link (an unlinked
  account's admin desktop) until they sign out and in again (BR-VIEW-16).
- 1c. Their access can't be read at sign-in. Their staff app Home opens; the dropdown appears once their access is known (Q10).

**Result:** the person is in the view that fits them.

### UC-VIEW-2 Switch views on a computer
**Actor:** linked person who manages something. **Preconditions:** on their own pages, in either view.
1. They open the dropdown beside their avatar. It reads the current view: "Staff view ▾" or "Manager view ▾".
2. They choose the other view.
   - **Staff view:** their staff app Home opens. The bar shows only Home, Timetable, Notices, Ranking and Guides.
   - **Manager view:** their admin start page opens (as in UC-VIEW-1 step 2). The bar shows only the admin menus.

**Alternative flow:**
- 1a. They have nothing to manage. There is no dropdown on their staff pages (BR-VIEW-5, 12).

**Result:** they are in the view they chose.

### UC-VIEW-3 Open a bell item or a link
**Actor:** linked person. **Preconditions:** signed in, in either view.
1. They open a notification, a bookmark or a link in a message.
2. The page opens in the view it belongs to: a staff app page in the staff view, any other page in the manager view. No
   question is asked.
3. From there they can switch with the dropdown (computer) or ⋯ (phone).

**Alternative flow:**
- 2a. Their access roles don't allow the page. The No access page shows, as today.

### UC-VIEW-4 On a phone (as built, unchanged)
1. A linked person signs in. Their staff app Home opens, whatever they manage.
2. ⋯ → "Manager view" opens the Manager view page, with a tile for each area they manage.
3. Each manager page has the Manager view header: Back, the bell, and ⋯ whose first item is "Staff view".
4. "Staff view" opens their staff app Home.

## 6. Business rules
| ID | Rule | Source |
|---|---|---|
| BR-VIEW-1 | **Two views for a linked account.** The **staff view** is the staff app. It has the same pages for every staff member, whatever their position. The **manager view** has the pages their access roles let them manage. An unlinked account has only the admin desktop (BR-VIEW-11). | As built (phone); the user, 2026-12-31 (computer) |
| BR-VIEW-2 | **The page decides the view.** Staff app pages always show in the staff view: Home, Timetable, Notices, Ranking, Guides opened from the staff app, My Pay, My Career, Rewards, the person's own incidents, facility issues and purchase requests, and every page opened from these. Every other page shows in the manager view. This is the same on a phone and a computer, and nothing else (a saved choice, the last view) changes it. | As built (phone); the user, 2026-12-31 (Q2, Q3: computer) — **agreed, not built** |
| BR-VIEW-3 | **Where a linked account opens after signing in.** **On a phone:** its staff app Home, always, whatever its access roles (as built). **On a computer:** if it has something to manage (BR-VIEW-5), the manager view on its admin start page (BR-VIEW-7); otherwise its staff app Home. If its access can't be read at sign-in on a computer, its staff app Home opens, and the dropdown appears once its access is known (Q10). The one exception, on both: when signing in was to return to a page (after being signed out for a stretch with nobody using the app, or opening a link while signed out), that page opens instead, in its own view (BR-VIEW-2). | The user, 2026-12-31 (changed the same day: was "staff app" on a computer too); as built (phone, the return page); the failed-access case decided by the main session, as the user left it to the main session (2026-12-31: "i'll let you decide") (Q10) — **agreed, not built** (computer) |
| BR-VIEW-4 | **On a computer, the staff view keeps the full-width desktop layout.** Staff pages show at full width, in their desktop layout, as today; there is no phone-width column. The top bar shows **only the staff links**: Home, Timetable, Notices, Ranking and Guides (Guides as today, for anyone with the Operation module). It also shows the bell, the dropdown (BR-VIEW-5) and the avatar. No admin menus. | The user, 2026-12-31 (replaces the phone-width column agreed earlier that day) — **agreed, not built** |
| BR-VIEW-5 | **The view switch.** **On a computer** it is a dropdown right beside the profile avatar in the top bar. It reads the current view, "Staff view ▾" or "Manager view ▾", and offers the two views. It shows on the person's own pages when they have something to manage: at least one tile on the Manager view page, which lists every admin page they may open (BR-VIEW-20). **On a phone**, "Manager view" stays the first item in the staff app's ⋯ (as built). | The user, 2026-12-31; as built (phone) — **agreed, not built** (computer) |
| BR-VIEW-6 | **On a phone, "Manager view" opens the Manager view page**: a tile for each area the person manages, grouped as the admin menus are. Each manager page has the Manager view header (Back, the bell, ⋯) instead of the admin menu bar, and ⋯'s first item is **"Staff view"**. | As built |
| BR-VIEW-7 | **On a computer, the manager view shows only the admin menus.** These are Marketing, Students, HRMS, Finance, Operation, Analysis, Tools, Settings and Developer, each as the person's access roles allow, as for an unlinked account with the same access roles. There are no staff links. Choosing "Manager view" opens the person's **admin start page**: the page an unlinked account with the same access roles opens on after signing in (the Admin role: Leads; otherwise the first module's page). It is not the Manager view tiles page. | The user, 2026-12-31 (replaces the tiles page of Q1) — **agreed, not built** |
| ~~BR-VIEW-8~~ | ~~"Staff view" as the first item of the admin desktop's account menu.~~ **Removed 2026-12-31:** the dropdown beside the avatar replaces it (BR-VIEW-5). | The user, 2026-12-31 |
| BR-VIEW-9 | **"Staff view" always opens the person's staff app Home**, on a phone (⋯) and a computer (the dropdown). | As built (phone); the user, 2026-12-31 (computer) — **agreed, not built** |
| BR-VIEW-10 | **The switch never changes access.** It changes only which pages are shown and how. Every admin page keeps its own access check. The server answers the same whichever view the request comes from. A page opened by its address shows in its own view if the person may open it, and otherwise the No access page shows, as today. | BA (as built: pages and the server are guarded by access roles) |
| BR-VIEW-11 | **Unlinked accounts don't change.** On a computer they get the admin menu bar as today, with no dropdown. On a phone they get the admin pages as today. After signing in they open where they open today (Admin → Leads; otherwise their first module's page; with no module, No access). | The user, 2026-12-31 (Q5, confirmed again); as built |
| BR-VIEW-12 | **A linked person with nothing to manage sees only the staff view.** On a computer the bar shows only the staff links, with no dropdown and no admin menus. On a phone ⋯ has no "Manager view". If they open an admin page by its address that their access roles allow (e.g. Operation → Incident Reports through a bookmark), it shows in the manager view. There the dropdown reads "Manager view ▾" so they can choose "Staff view" to return; on a phone, the Manager view header's "Staff view" does this. | The user, 2026-12-31 (Q6: "Staff app only") — **agreed, not built**; the way back is the BA's, from BR-VIEW-2 |
| BR-VIEW-13 | **On someone else's staff app there is no view switch.** That means a View Staff App window, or a staff page of another person opened by its address: no dropdown, and no "Manager view" or "Staff view". View Staff App otherwise doesn't change: it opens in its own phone-sized window, read-only, showing the person's data and the "View only" pill (ADR 0067). If that window is made computer-wide, it shows the person's staff view (BR-VIEW-4, staff links only), never the admin menus. | As built (no switch on others' apps); the user, 2026-12-31 (Q4, confirmed again) — **agreed, not built** (the wide window) |
| BR-VIEW-14 | **A link opens in its page's view.** A bell item, a bookmark, a link in a message, or the return page after signing in opens the page in the view it belongs to (BR-VIEW-2), without asking. | The user, 2026-12-31 (Q3); as built (phone) — **agreed, not built** (computer) |
| BR-VIEW-15 | **The view isn't remembered beyond the page.** Refreshing keeps the page, so the view stays the same. Signing in again, opening the app with no page in the address, or a "back to my start" link (e.g. on No access) opens where signing in does (BR-VIEW-3). Two browser tabs may be in different views. | The user, 2026-12-31 (Q2); as built (the landing page) |
| BR-VIEW-16 | **A new or removed staff link takes effect at the person's next sign-in.** Until then they see the views of how the account was when they signed in. | As built |
| BR-VIEW-17 | **Each view's top bar shows only its own links on a computer.** For a linked account, the manager view's bar never shows Home, Timetable, Notices, Ranking or Guides, and the staff view's bar never shows an admin menu. The bell and the avatar (with its account menu) show in both. | The user, 2026-12-31 — **agreed, not built** |
| BR-VIEW-18 | **On a computer, the staff view doesn't sign out by itself**, the same as on a phone. Only the admin desktop signs out after 15 minutes with nobody using it, with the "Still there?" warning, as today. | The user, 2026-12-31 (Q9: "No"); as built |
| BR-VIEW-19 | **Phone or computer is decided by the window's width.** Narrower than 768 px gets the phone look; 768 px or wider gets the computer look. A tablet held sideways counts as a computer. Changing the window's width changes only the look: the person stays on the same page and in the same view. Where to open after signing in (BR-VIEW-3) is decided by the width at sign-in. | As built (the app's phone width); the last sentence is the BA's, from BR-VIEW-3 |
| BR-VIEW-20 | **The Manager view page lists every admin page the person may open.** It gains the missing Upcoming Events and Event Planning tiles (FB-104), on the same functions as the Operation menu links (BR-EV-48 to 54): Upcoming Events for anyone who may track or plan school events, Event Planning for planners only. They sit in the Planning group with the Planner. So the phone's Manager view reaches all that the computer's admin menus do, and "something to manage" (BR-VIEW-5) counts them. On a computer the page still opens by its address but is not where "Manager view" goes (BR-VIEW-7). | The user, 2026-12-31 (Q7: "Yes, add them"; FB-104 taken in) — **agreed, not built** |
| BR-VIEW-21 | **The Planner still opens full screen** in either view. Its Back returns to the page it was opened from (the Manager view page on a phone, the admin page on a computer). | As built (`operations-planner.md` BR-PLAN-58) |
| BR-VIEW-23 | **My Notifications keeps the view it was opened from.** On a computer, the account menu's "My Notifications" opened in the staff view shows in the staff view (staff links only); opened in the manager view, it shows in the manager view. | The main session's design decision, as the user left it to the main session (2026-12-31: "i'll let you decide") — **agreed, not built** |
| BR-VIEW-22 | **A failed access check is never "Nothing to manage".** When the person's access can't be read, the Manager view page shows "Couldn't check your access" with Retry (the app's access-check-failed message), not "Nothing to manage". | The user, 2026-12-31 (relayed by the main session) — **agreed, not built** |

## 7. Acceptance criteria
| ID | Given / When / Then | Rules |
|---|---|---|
| AC-VIEW-1 | Given an account with the Admin access role linked to a staff record, when it signs in on a computer, then Leads opens. The top bar shows only the admin menus (no Home, Timetable, Notices, Ranking or Guides), and "Manager view ▾" beside the avatar. | 3, 5, 7, 17 |
| AC-VIEW-2 | Given the same account in the manager view on a computer, when it chooses "Staff view" in the dropdown, then its staff app Home opens at full width in its desktop layout. The bar shows only Home, Timetable, Notices, Ranking and Guides, with "Staff view ▾" beside the avatar. When it chooses "Manager view", then Leads opens with only the admin menus. | 4, 5, 7, 9, 17 |
| AC-VIEW-3 | Given a linked account with "Plan the timetable" and the Operation module only, when it signs in on a computer, then the same page opens as for an unlinked account with the same access roles, in the manager view, not the Manager view tiles page. | 3, 7 |
| AC-VIEW-4 | Given a linked Admin in either view, when it opens an admin page and then a staff app page, then each page's admin data and actions are exactly as before the change, and the server answers its requests the same. | 10 |
| AC-VIEW-5 | Given a linked Admin in the staff view on a computer, when it opens a bell item linking to an admin page (e.g. a points request to decide), then that page opens in the manager view. When it opens a bell item linking to a staff app page (e.g. a notice), then that page opens in the staff view. | 2, 14 |
| AC-VIEW-6 | Given a linked Admin who was signed out after a stretch with nobody using the app while on an admin page, when they sign in again, then that admin page opens in the manager view. | 3, 14 |
| AC-VIEW-7 | Given a linked Admin in the staff view on a computer, when it refreshes, then it stays on the same staff page in the staff view. When it signs out and in again on a computer, then it opens in the manager view on Leads. Given the same account signing in on a phone, then its staff app Home opens. | 3, 15 |
| AC-VIEW-8 | Given a linked account whose only access role is the built-in Teacher, when it signs in on a computer, then its staff app Home opens at full width. The bar shows only the staff links, with no dropdown and no admin menus. Given the same on a phone, then ⋯ has no "Manager view". | 3, 4, 5, 12 |
| AC-VIEW-9 | Given an unlinked Admin account, when it signs in on a computer, then Leads opens with the admin menu bar, as today, with no staff links and no dropdown. | 11 |
| AC-VIEW-10 | Given an Admin who opens View Staff App for a staff member, then the person's app opens in its own phone-sized window, read-only, with no "Manager view" in ⋯. When the window is made computer-wide, then it shows the person's staff links only, with no dropdown and no admin menus. | 13 |
| AC-VIEW-11 | Given a linked Admin signed in on a computer, when an admin removes the link to their staff record, then nothing changes until they sign in again. After signing in again, they get the unlinked admin menu bar, with no staff links and no dropdown. | 16, 11 |
| AC-VIEW-12 | Given a linked account with only the built-in Teacher role and the Operation module, when it opens Incident Reports by a bookmark, then the page shows in the manager view with "Manager view ▾" beside the avatar. When it chooses "Staff view", then its staff app Home opens. | 2, 12 |
| AC-VIEW-13 | Given a linked account in the staff view on a computer, when nobody uses it for 20 minutes, then it is still signed in and shows no "Still there?". Given an account on an admin page of a computer, when nobody uses it for 14 minutes, then "Still there?" shows, and after 1 more minute it signs out, as today. | 18 |
| AC-VIEW-14 | Given a linked Admin on its staff app Home on a computer, when the window is narrowed below 768 px, then the same page shows in the phone look. When it is widened again, then it shows in the computer look, still in the staff view. It stays on the same page throughout. | 19 |
| AC-VIEW-15 | Given a linked account on a phone (as built), when it chooses ⋯ → "Manager view", then the Manager view page opens. On a manager page, the header's ⋯ has "Staff view" first, and choosing it opens staff app Home. | 6, 9 |
| AC-VIEW-16 | Given a linked account whose only manager function is "Track upcoming school events", then its Manager view page lists Upcoming Events and not Event Planning, and it has the switch: the dropdown on a computer, "Manager view" in ⋯ on a phone. Given a linked account with "Plan school events", then the page lists both Upcoming Events and Event Planning. Given the built-in Teacher role only, then neither tile shows and there is no switch. Each tile opens its page; a person without the function who opens the page by its address gets No access, as today. | 5, 20 |
| AC-VIEW-19 | Given a linked Admin in the staff view on a computer, when it opens the account menu → "My Notifications", then the page shows with only the staff links and "Staff view ▾". Given the same from the manager view, then it shows with only the admin menus and "Manager view ▾". | 23, 2 |
| AC-VIEW-18 | Given a linked Admin signing in on a computer whose access can't be read at sign-in, then its staff app Home opens with no dropdown. When its access is read, then "Staff view ▾" appears beside the avatar. | 3, 5 |
| AC-VIEW-17 | Given a linked account whose access can't be read (the permissions request fails), when it opens the Manager view page, then "Couldn't check your access" shows with Retry, never "Nothing to manage". When Retry succeeds, then its tiles show. | 22 |

## 8. Data, privacy and audit
- Nothing new is recorded. The view is not saved anywhere (BR-VIEW-15).
- **Who sees what doesn't change** (BR-VIEW-10). The access log still records reads of pay, finance and appraisal records
  as today, whichever view they come from.
- **Shared office computers (PDPA):** the staff view shows the person's own pay, points and personal details, and for a
  linked admin the admin pages are one choice away in the dropdown. The admin pages sign out after 15 minutes "so an office
  computer left unattended doesn't stay open on payroll or finance". The user chose on 2026-12-31 (Q9, "No") that the
  staff view on a computer keeps not signing out by itself (BR-VIEW-18); the user accepts this risk.

## 9. Notifications and reports
- No new notification. The bell is the same one in both views. Each item opens in its page's view (BR-VIEW-14).
- No reports.

## 10. Non-functional needs
- **Access:** unchanged (BR-VIEW-10).
- **Speed:** switching views shouldn't sign the person in again or reload the whole app.
- **Accessibility:** the dropdown is reachable and usable with the keyboard, and announces the current view.

## 11. Edge cases
| Case | What happens |
|---|---|
| Two tabs, one in each view | Allowed. Each tab follows its page (BR-VIEW-2). Only admin-page activity counts towards staying signed in, so someone working only in a staff tab can be signed out of an open admin tab after 15 minutes. |
| A linked Admin opens their own staff record (HRMS → Staff → them) | It's an admin page, so it shows in the manager view. |
| Guides and an appraisal open both ways | From the staff app they show in the staff view; from the admin menus they show in the manager view (as built, by the address). |
| The Mission Board opened by HR from a staff member's Career Path | Manager view (as built). |
| The window is resized across 768 px | Same page and view, other look (BR-VIEW-19). |
| A linked admin signs in on a narrow window, then widens it | Opens on staff app Home (phone rule at sign-in, BR-VIEW-19); widened, it stays in the staff view, with the dropdown to switch. |
| The admin start page is a page shared with the staff app (e.g. the Guides library for someone whose first module is Operation) | It opens as the admin page (no `?app=teacher`), so in the manager view (BR-VIEW-2). The architect checks every module's start page is an admin page the person may open. |
| The account is linked or unlinked while signed in | Takes effect at the next sign-in (BR-VIEW-16). |
| A linked person who has left | Can't sign in (as built), so there is no view. |
| View Staff App for an account with the Admin role | Refused, as built (ADR 0067: admins' apps can't be viewed). |
| Event Planning opened from the tile on a phone | Opens the Event Planning page at phone width; like every screen it must at least work there (the house rule). The designer checks it with the tile. |
| A linked person whose access roles change while signed in | Pages and the server follow the new access at once (as built, the account is re-read on each request). Whether the switch shows follows their access as the app reads it. |
| Access can't be read at sign-in on a computer | Staff app Home; the dropdown appears once access is known (BR-VIEW-3, Q10). |

## 12. Open questions
| # | Question | Options | Recommendation | Answer (date) |
|---|---|---|---|---|
| Q1 | On a computer, which page does "Manager view" open on? | (a) The Manager view tiles page. (b) Their admin start page, as an unlinked account with the same access would land (Admin → Leads). (c) The last admin page used since signing in. | (a) | (a) "Manager view tiles page" (2026-12-31). **Changed the same day to (b)** (BR-VIEW-7) |
| Q2 | Is the view remembered beyond the page? | (a) No: the page decides. (b) Remember the last view on that computer. | (a), BR-VIEW-15 | (a), accepted (2026-12-31); confirmed again with the change |
| Q3 | Does a link to an admin page open the manager view directly? | (a) Yes, without asking. (b) Ask first. | (a), BR-VIEW-14 | (a), accepted (2026-12-31); confirmed again |
| Q4 | Does View Staff App stay as it is? | (a) Yes, read-only, no switch; computer-wide, it shows the staff view. (b) Unchanged, admin bar when widened. | (a), BR-VIEW-13 | (a), accepted (2026-12-31); confirmed again |
| Q5 | Do accounts with no staff link stay as they are? | (a) Yes. (b) Something else. | (a), BR-VIEW-11 | (a), accepted (2026-12-31); confirmed again |
| Q6 | A linked person with nothing to manage: staff view only on a computer, no switch? | (a) Yes. (b) Keep their admin menus. | (a), BR-VIEW-12 | (a) "Staff app only" (2026-12-31) |
| Q7 | Add the Upcoming Events and Event Planning tiles so the switch shows for anyone with an admin page? | (a) Yes (FB-104). (b) No. | (a), BR-VIEW-5, 20 | (a) "Yes, add them" (2026-12-31) |
| Q8 | Where does "Staff view" go on a computer, and do the staff links leave the admin bar? | (a) The account menu; staff links out. (b) Its own button. (c) Keep the staff links. | (a) | (a) "In the account menu; staff links out" (2026-12-31). **Changed the same day:** a "Staff view ▾ / Manager view ▾" dropdown beside the avatar, and each view's bar shows only its own links (BR-VIEW-5, 17; BR-VIEW-8 removed) |
| Q9 | On a computer, does the staff view sign out after 15 minutes unused? | (a) Yes, everyone. (b) Only those with a manager view. (c) No. | (a) | (c) **"No"** (2026-12-31) |
| Q10 | On a computer, if the person's access can't be read at sign-in (so it isn't known whether they have something to manage), where do they open? | (a) Their staff app Home, which needs no access read; the dropdown appears once their access is read. (b) The manager view, where the page shows "Couldn't check your access" with Retry. | (a): it is what every linked person may open, and the switch appears as soon as access is known | (a), decided by the main session on the BA's recommendation; the user left it to the main session (2026-12-31: "i'll let you decide") |

## 13. Implementation notes (for developers)
- Layout: `kindercore-frontend/src/App.tsx` `ProtectedLayout`. Today `showTeacherChrome = teacherSurface && isMobile`, and
  `managerTeacherId` (the phone's Manager view header) is set only when `isMobile`. On a computer, staff pages render inside
  `Navbar` with `--teacher-content-top: 0px`; that full-width layout stays (BR-VIEW-4). `IdleSignOut` is mounted only when
  `!teacherSurface` (BR-VIEW-18 keeps that).
- Which pages are the staff app: `src/teacherSurface.ts` `isTeacherSurface` (address plus `?app=teacher` / `?view=hr`).
  This decides the bar's view on a computer (BR-VIEW-2, 17).
- Sign-in landing: `src/utils/landingPath.ts`. Today `landingPathFor` / `resolveLandingPath` send every linked account to
  `/teachers/:id/home`. On a computer, a linked account with something to manage needs `landingPathFor(perms, null)` (the
  unlinked rule) instead, which means reading permissions at sign-in (BR-VIEW-3, 7; Q10). A return page wins
  (`LoginPage.tsx` `nextPathFrom`). `teacherId` is stored in `localStorage.user` at login (BR-VIEW-16).
- Admin bar: `src/components/common/Navbar.tsx`. `STAFF_LINKS` are shown today whenever `user.teacherId` is set, next to
  the module menus. They should show only in the staff view, and the module menus only in the manager view (BR-VIEW-17).
  The dropdown goes beside the account chip (`profileOpen`). In the staff view, the account menu's "My Notifications" link (`/notifications/settings`) carries `?app=teacher`, so `isTeacherSurface` keeps it in the staff view (BR-VIEW-23).
- Phone switches (unchanged): `src/components/common/TeacherTopBar.tsx` (`viewSwitch`,
  `canManage = managerGroups.length > 0`, off when `othersApp`); `src/pages/manage/ManagerTopBar.tsx` ("Staff view");
  `src/components/common/StaffMoreMenu.tsx`.
- Manager view page: `src/pages/manage/ManagerHomePage.tsx` (today `NothingToManage` when there are no groups, BR-VIEW-22);
  `managerAreas.ts`, `useManagerAreas.ts` (`MANAGER_HOME = '/manage'`). There are no Upcoming Events / Event Planning
  tiles yet (BR-VIEW-20). The access-check-failed message: `src/components/common/AccessCard.tsx` `AccessCheckFailed`.
- View Staff App: `src/pages/TeachersPage.tsx` opens `window.open(…, staffAppWindowName(id), 'popup,width=420,height=860')`;
  `src/utils/staffAppWindow.ts`; ADR 0067.
- Phone width: `src/hooks/useIsMobile.ts` `MOBILE = 768`. Idle time: `src/utils/idleTimeout.ts` `ADMIN_IDLE_MINUTES = 15`.

## Change log
| Date | Change |
|---|---|
| 2026-12-31 | Created from the user's request (a linked account sees the staff app like all staff, and switches to the manager view for the rest), with the user's answers: "Same on a computer" and "Staff app" after signing in. BR-VIEW-1 to 21, AC-VIEW-1 to 16, UC-VIEW-1 to 5; open questions Q1 to Q9. |
| 2026-12-31 | **Agreed.** The user answered Q1 to Q9 (tiles page on a computer; Q2 to Q5 as recommended; "Staff app only"; the two event tiles, taking in FB-104; "Staff view" in the account menu and the staff links out; Q9 "No", so BR-VIEW-18 rewritten and AC-VIEW-13 changed). |
| 2026-12-31 | **The computer view changed by the user.** No phone-width column: staff pages keep their full-width desktop layout. One top bar with two views, each showing only its own links (staff links, or the admin menus Marketing to Developer). A "Staff view ▾ / Manager view ▾" dropdown sits beside the avatar. After signing in on a computer, the manager view if the person has something to manage, else the staff view with no dropdown; phones unchanged (always the staff app; ⋯ → tiles page). Manager view opens on the admin start page an unlinked account with the same access gets, not the tiles page. **Rewritten:** BR-VIEW-3, 4, 5, 7, 12, 13, 15, 17, 19, 20; **removed:** BR-VIEW-8 (Staff view in the account menu); **new:** BR-VIEW-22 ("Couldn't check your access", never "Nothing to manage"). Unchanged: the event tiles, View Staff App, unlinked accounts, the page decides the view. Use cases rewritten (UC-VIEW-3 to 4 renumbered: the old UC-VIEW-3, Staff view from the account menu, merged into UC-VIEW-2). AC-VIEW-1 to 3, 5, 7 to 12, 14, 16 rewritten; AC-VIEW-17 new. Q1 and Q8 answers marked changed; Q10 open (where to open when access can't be read at sign-in). |
| 2026-12-31 | **Q10 working answer** (the main session, on the BA's recommendation; for the user to confirm): when access can't be read at sign-in on a computer, the staff app Home opens and the dropdown appears once access is known. Added to BR-VIEW-3, UC-VIEW-1 (1c), §11; new AC-VIEW-18. BR-VIEW-12's way back (the dropdown on an admin page opened by its address) accepted by the main session. |
| 2026-12-31 | **Q10 decided** by the main session, as the user left it to the main session (2026-12-31: "i'll let you decide"): staff app Home when access can't be read at sign-in, the dropdown once access is known. **New BR-VIEW-23 / AC-VIEW-19** (the main session's design decision under the same delegation): My Notifications keeps the view it was opened from (`?app=teacher` from the staff view). No open questions. |
