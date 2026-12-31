# Staff view and Manager view (signing in, the view switch, phone and computer) — Requirements

- **Status:** Agreed (2026-12-31), not built. Every rule is the user's or as built; Q1 to Q9 were answered on 2026-12-31
  (§12). The phone rules marked *As built* describe the app today. Takes in FB-104 (the Upcoming Events and Event
  Planning tiles, BR-VIEW-20).
- **Owner (business):** Admin (the school's owner / Principal)
- **Last updated:** 2026-12-31

> **Non-negotiables**
> - **The switch changes what is shown, never what anyone may do.** Every admin page stays guarded by access roles, and the
>   server answers the same whichever view someone is in (BR-VIEW-10).
> - **A linked account is staff first.** After signing in it opens on its own staff app, on a phone and on a computer,
>   whatever its access roles, Admin included (BR-VIEW-3).
> - **The page decides the view.** A staff app page always shows in the staff view, every other page in the manager view
>   (BR-VIEW-2).
> - **Someone else's staff app (View Staff App) never offers a view switch** (BR-VIEW-13).

## 1. Business context and goal
The Principal, admins and supervisors are staff too. They have their own timetable, notices, pay, points and career, the
same as every teacher. On a phone this works already: a **linked account** (a sign-in account linked to a staff record)
opens on the staff app, and the staff app's ⋯ menu has **"Manager view"** for the pages they manage.

On a computer it doesn't. The staff pages open inside the admin desktop, with the admin menu bar around them and the staff
links (Home, Timetable, Notices, Ranking, Guides) mixed in with the admin menus. A linked admin never sees the staff app
the way their teachers do, and has no view switch.

The user, 2026-12-31: *"if someone is linked to a staff, it should show the pages like all staff will see. and can switch
to manager view to view other pages that not all staff can see."* On the admin Users page, the screenshot showed an
account with the Admin access role linked to a staff record.

**Goal:** on a computer as on a phone, a linked person first sees exactly what every staff member sees. They switch to the
manager view only when they want to manage something, and switch back in one step.

**Success:** a linked admin who signs in on a computer opens on their staff app Home, in the staff app's look. One click
takes them to the admin desktop, and one click brings them back. Nobody gains or loses access to any page.

## 2. Actors
| Actor | What they do here |
|---|---|
| **Linked person who manages something**: a linked account with at least one area to manage (e.g. the Admin access role, HR, "Plan the timetable") | Opens on the staff app; switches to the manager view and back |
| **Linked person with nothing to manage**: a linked account whose access roles give no area to manage (e.g. only the built-in Teacher role) | Uses the staff app only; no switch |
| **Unlinked account**: a sign-in account with no staff record (e.g. an owner's or an outside accountant's account) | Uses the admin desktop as today; no staff app, no switch |
| **Admin using View Staff App**: an Admin looking at another person's staff app, read-only (ADR 0067) | Sees that person's app; no switch |
| **Admin linking accounts** (Admin → Users) | Links an account to a staff record. The link takes effect at that person's next sign-in |

## 3. Scope
**In:**
- After signing in, on a phone and a computer.
- The staff view on a computer, in the staff app's own look.
- The switch both ways on a computer: "Manager view" in the staff app's ⋯, and "Staff view" in the admin desktop.
- Which view a page opens in, for bell items, bookmarks and other links.
- What changes for unlinked accounts, for linked people with nothing to manage, and for View Staff App (proposed: nothing,
  except as stated).
- The Upcoming Events and Event Planning tiles on the Manager view page (FB-104, Q7).

**Out / later:**
- Signing the staff view out by itself on a computer (the user, 2026-12-31, Q9: "No"). Only the admin desktop does, as
  today (BR-VIEW-18).
- Any change to what an access role may open or do.
- Any change to the staff app's pages themselves (their content and order).
- The phone's Manager view, apart from the Upcoming Events and Event Planning tiles (BR-VIEW-20).
- A link to a staff record taking effect at once, without signing in again (it stays "at the next sign-in", BR-VIEW-16).

## 4. User stories
- As a **linked admin**, I want to open on my own staff app on my computer, so that I see the school the way my teachers do
  and keep up with my own notices, timetable and pay.
- As a **linked admin**, I want "Manager view" in the staff app's ⋯ on my computer, so that I can reach the admin pages in
  one click.
- As a **linked admin**, I want "Staff view" in the admin desktop, so that I can return to my staff app in one click.
- As a **linked person with nothing to manage**, I want my computer to show the same staff app as my phone, so that I
  don't see admin menus that aren't for me.
- As an **unlinked account**, I want nothing to change, so that I keep working on the admin desktop as before.

## 5. Use cases

### UC-VIEW-1 Sign in on a computer (linked person)
**Actor:** linked person (either kind). **Preconditions:** the account is linked to a staff record from before this
sign-in.
1. The person signs in on a computer.
2. Their staff app Home opens in the staff app's look: a phone-width column centred in the window, with the staff app's own
   top bar and tabs. There is no admin menu bar.

**Alternative flows:**
- 1a. The sign-in was to return to a page (they were signed out after a stretch with nobody using the app, or opened a link
  while signed out). That page opens, in the view it belongs to (BR-VIEW-2, 3).
- 1b. The account was linked after they last signed in. They still see what they saw before the link (an unlinked account's
  admin desktop) until they sign out and in again (BR-VIEW-16).

**Result:** the person is on their staff app.

### UC-VIEW-2 Switch to the manager view on a computer
**Actor:** linked person who manages something. **Preconditions:** on their own staff app.
1. They open ⋯ in the staff app's top bar. The first item is "Manager view".
2. They choose it. The admin desktop opens: the admin menu bar with every menu their access roles allow, on the Manager
   view page (the tiles of everything they manage).

**Alternative flow:**
- 1a. They have nothing to manage. ⋯ has no "Manager view" (BR-VIEW-5, 12).

**Result:** they are in the manager view.

### UC-VIEW-3 Switch back to the staff view on a computer
**Actor:** linked person. **Preconditions:** in the admin desktop.
1. They open the account menu (their name in the admin menu bar). The first item is "Staff view".
2. They choose it. Their staff app Home opens in the staff app's look.

**Result:** they are back in the staff view.

### UC-VIEW-4 Open a bell item or a link
**Actor:** linked person. **Preconditions:** signed in, in either view.
1. They open a notification, a bookmark or a link in a message.
2. The page opens in the view it belongs to: a staff app page in the staff view, any other page in the manager view. No
   question is asked.
3. From there they can switch back as in UC-VIEW-2 and 3.

**Alternative flow:**
- 2a. Their access roles don't allow the page. The No access page shows, as today.

### UC-VIEW-5 On a phone (as built, unchanged)
1. A linked person signs in. Their staff app Home opens.
2. ⋯ → "Manager view" opens the Manager view page, with a tile for each area they manage.
3. Each manager page has the Manager view header: Back, the bell, and ⋯ whose first item is "Staff view".
4. "Staff view" opens their staff app Home.

## 6. Business rules
| ID | Rule | Source |
|---|---|---|
| BR-VIEW-1 | **Two views for a linked account.** The **staff view** is the staff app. It has the same pages for every staff member, whatever their position. The **manager view** has the pages their access roles let them manage. An unlinked account has only the admin desktop (BR-VIEW-11). | As built (phone); the user, 2026-12-31 (computer) |
| BR-VIEW-2 | **The page decides the view.** Staff app pages always show in the staff view: Home, Timetable, Notices, Ranking, Guides opened from the staff app, My Pay, My Career, Rewards, the person's own incidents, facility issues and purchase requests, and every page opened from these. Every other page shows in the manager view. This is the same on a phone and a computer, and nothing else (a saved choice, the last view) changes it. | As built (phone); The user, 2026-12-31 (Q2, Q3: computer) — **agreed, not built** |
| BR-VIEW-3 | **After signing in, a linked account opens on its own staff app Home**, on a phone and on a computer, whatever its access roles (the Admin role included). The one exception: when signing in was to return to a page (after being signed out for a stretch with nobody using the app, or opening a link while signed out), that page opens instead, in its own view (BR-VIEW-2). | The user, 2026-12-31 ("Staff app"); as built (the landing page, the return page) — **agreed, not built** (the computer look) |
| BR-VIEW-4 | **On a computer, the staff view has the staff app's own look.** It is a phone-width column centred in the window, with the staff app's own top bar (title, Back, bell, ⋯) and its tabs. There is no admin menu bar and no admin footer. Pages, content and order are the same as on a phone. The designer sets the look. | The user, 2026-12-31 ("Same on a computer") — **agreed, not built** |
| BR-VIEW-5 | **"Manager view" is the first item in the staff app's ⋯**, on the person's own staff app only, when they have something to manage. "Something to manage" is at least one tile on the Manager view page, which lists every admin page they may open (BR-VIEW-20). | As built (phone); The user, 2026-12-31 (computer; Q7 the wider list) — **agreed, not built** |
| BR-VIEW-6 | **On a phone, "Manager view" opens the Manager view page**: a tile for each area the person manages, grouped as the admin menus are. Each manager page has the Manager view header (Back, the bell, ⋯) instead of the admin menu bar, and ⋯'s first item is **"Staff view"**. | As built |
| BR-VIEW-7 | **On a computer, "Manager view" opens the admin desktop**: the admin menu bar with every menu the person's access roles allow, as for an unlinked account with the same access roles. It opens on the **Manager view page** (the tiles of everything they manage, the same page as on a phone). | The user, 2026-12-31; first page Q1 — **agreed, not built** |
| BR-VIEW-8 | **On a computer, the admin desktop has "Staff view" for a linked account**, as the first item of the account menu (the person's name in the menu bar). It opens their staff app Home in the staff app's look. Unlinked accounts don't get it. | The user, 2026-12-31 (Q8: the account menu) — **agreed, not built**; the look is the designer's |
| BR-VIEW-9 | **"Staff view" always opens the person's staff app Home**, on a phone and a computer. | As built (phone); The user, 2026-12-31 (computer) — **agreed, not built** |
| BR-VIEW-10 | **The switch never changes access.** It changes only which pages are shown and how. Every admin page keeps its own access check. The server answers the same whichever view the request comes from. A page opened by its address shows in its own view if the person may open it, and otherwise the No access page shows, as today. | BA (as built: pages and the server are guarded by access roles) |
| BR-VIEW-11 | **Unlinked accounts don't change.** On a computer they get the admin desktop as today, with no "Staff view". On a phone they get the admin pages as today. After signing in they open where they open today (Admin → Leads; otherwise their first module's page; with no module, No access). | The user, 2026-12-31 (Q5); as built |
| BR-VIEW-12 | **A linked person with nothing to manage sees only the staff view.** On a computer that is the staff app's look with no admin menu bar, and ⋯ has no "Manager view". If they open an admin page by its address that their access roles allow (e.g. Operation → Incident Reports through a bookmark), it shows in the manager view, with "Staff view" to return. | The user, 2026-12-31 (Q6: "Staff app only") — **agreed, not built** |
| BR-VIEW-13 | **On someone else's staff app there is no view switch.** That means a View Staff App window, or a staff page of another person opened by its address: neither "Manager view" nor "Staff view" shows. View Staff App otherwise doesn't change: it opens in its own phone-sized window, read-only, showing the person's data and the "View only" pill (ADR 0067). If that window is made computer-wide, it shows the staff app's computer look (BR-VIEW-4), never the admin menu bar. | As built (no switch on others' apps); The user, 2026-12-31 (Q4: the wide window) — **agreed, not built** |
| BR-VIEW-14 | **A link opens in its page's view.** A bell item, a bookmark, a link in a message, or the return page after signing in opens the page in the view it belongs to (BR-VIEW-2), without asking. | The user, 2026-12-31 (Q3); as built (phone) — **agreed, not built** (computer) |
| BR-VIEW-15 | **The view isn't remembered beyond the page.** Refreshing keeps the page, so the view stays the same. Signing in again, opening the app with no page in the address, or a "back to my start" link (e.g. on No access) opens the staff app Home. Two browser tabs may be in different views. | The user, 2026-12-31 (Q2); as built (the landing page) |
| BR-VIEW-16 | **A new or removed staff link takes effect at the person's next sign-in.** Until then they see the views of how the account was when they signed in. | As built |
| BR-VIEW-17 | **The admin menu bar has no staff links.** For a linked account on a computer, the admin menu bar no longer shows Home, Timetable, Notices, Ranking or Guides. "Staff view" replaces them (BR-VIEW-8). | The user, 2026-12-31 (Q8: "staff links out") — **agreed, not built** |
| BR-VIEW-18 | **On a computer, the staff view doesn't sign out by itself**, the same as on a phone. Only the admin desktop signs out after 15 minutes with nobody using it, with the "Still there?" warning, as today. | The user, 2026-12-31 (Q9: "No"); as built |
| BR-VIEW-19 | **Phone or computer is decided by the window's width.** Narrower than 768 px gets the phone look; 768 px or wider gets the computer look. A tablet held sideways counts as a computer. Changing the window's width changes only the look: the person stays on the same page and in the same view. | As built (the app's phone width) |
| BR-VIEW-20 | **The Manager view page lists every admin page the person may open.** It gains the missing Upcoming Events and Event Planning tiles (FB-104), on the same functions as the Operation menu links (BR-EV-48 to 54): Upcoming Events for anyone who may track or plan school events, Event Planning for planners only. They sit in the Planning group with the Planner, and so the phone's Manager view reaches all that the computer's admin desktop does. | The user, 2026-12-31 (Q7: "Yes, add them"; FB-104 taken in) — **agreed, not built** |
| BR-VIEW-21 | **The Planner still opens full screen** in either view. Its Back returns to the page it was opened from (the Manager view page on a phone, the admin desktop page on a computer). | As built (`operations-planner.md` BR-PLAN-58) |

## 7. Acceptance criteria
| ID | Given / When / Then | Rules |
|---|---|---|
| AC-VIEW-1 | Given an account with the Admin access role linked to a staff record, when it signs in on a computer, then its staff app Home opens: a phone-width column centred in the window, with the staff app's top bar and tabs, and no admin menu bar or admin footer. | 3, 4 |
| AC-VIEW-2 | Given the same account on its staff app on a computer, when it opens ⋯, then the first item is "Manager view". When it chooses it, then the admin desktop opens on the Manager view page, with every menu an unlinked Admin account has. | 5, 7 |
| AC-VIEW-3 | Given a linked account on the admin desktop, when it opens the account menu, then the first item is "Staff view". When it chooses it, then its staff app Home opens in the staff app's look. Given an unlinked Admin account, then the account menu has no "Staff view". | 8, 9, 11 |
| AC-VIEW-4 | Given a linked Admin in either view, when it opens an admin page and then a staff app page, then each page's admin data and actions are exactly as before the change, and the server answers its requests the same. | 10 |
| AC-VIEW-5 | Given a linked account on its staff app on a computer, when it opens a bell item linking to an admin page (e.g. a points request to decide), then that page opens on the admin desktop. When it opens a bell item linking to a staff app page (e.g. a notice), then that page opens in the staff app's look. | 2, 14 |
| AC-VIEW-6 | Given a linked Admin who signed out after a stretch with nobody using the app while on an admin page, when they sign in again, then that admin page opens on the admin desktop. | 3, 14 |
| AC-VIEW-7 | Given a linked account on an admin page, when it refreshes, then it stays on the same page on the admin desktop. When it signs out and in again, then its staff app Home opens. | 3, 15 |
| AC-VIEW-8 | Given a linked account whose only access role is the built-in Teacher, when it signs in on a computer, then its staff app Home opens in the staff app's look, and ⋯ has no "Manager view". | 4, 5, 12 |
| AC-VIEW-9 | Given an unlinked Admin account, when it signs in on a computer, then Leads opens on the admin desktop, as today, with no staff links and no "Staff view". | 11, 17 |
| AC-VIEW-10 | Given an Admin who opens View Staff App for a staff member, then the person's app opens in its own phone-sized window, read-only, and its ⋯ has no "Manager view". When the window is made computer-wide, then it shows the staff app's computer look, with no admin menu bar. | 13 |
| AC-VIEW-11 | Given a linked Admin signed in on a computer, when an admin removes the link to their staff record, then nothing changes until they sign in again. After signing in again, they open on the admin desktop and have no "Staff view". | 16, 11 |
| AC-VIEW-12 | Given a linked Admin on the admin desktop of a computer, then the admin menu bar shows no Home, Timetable, Notices, Ranking or Guides links. | 17 |
| AC-VIEW-13 | Given a linked account on its staff app on a computer, when nobody uses it for 20 minutes, then it is still signed in and shows no "Still there?". Given an account on the admin desktop of a computer, when nobody uses it for 14 minutes, then "Still there?" shows, and after 1 more minute it signs out, as today. | 18 |
| AC-VIEW-14 | Given a linked account on its staff app Home on a computer, when the window is narrowed below 768 px, then the same page shows in the phone look. When it is widened again, then it shows in the computer look. It stays on the same page throughout. | 19 |
| AC-VIEW-15 | Given a linked account on a phone (as built), when it chooses ⋯ → "Manager view", then the Manager view page opens. On a manager page, the header's ⋯ has "Staff view" first, and choosing it opens staff app Home. | 6, 9 |
| AC-VIEW-16 | Given a linked account whose only manager function is "Track upcoming school events", then its Manager view page lists Upcoming Events and not Event Planning, and its staff app ⋯ has "Manager view" on a phone and a computer. Given a linked account with "Plan school events", then the page lists both Upcoming Events and Event Planning. Given the built-in Teacher role only, then neither tile shows and there is no "Manager view". Each tile opens its page; a person without the function who opens the page by its address gets No access, as today. | 5, 20 |

## 8. Data, privacy and audit
- Nothing new is recorded. The view is not saved anywhere (BR-VIEW-15).
- **Who sees what doesn't change** (BR-VIEW-10). The access log still records reads of pay, finance and appraisal records
  as today, whichever view they come from.
- **Shared office computers (PDPA):** the staff view shows the person's own pay, points and personal details. For a linked
  admin, the admin desktop with every record is one click away. Today the staff pages never sign out by themselves, while
  the admin desktop signs out after 15 minutes "so an office computer left unattended doesn't stay open on payroll or
  finance". The user chose on 2026-12-31 (Q9, "No") that the staff view on a computer keeps not signing out by itself (BR-VIEW-18); this risk is accepted by the user.

## 9. Notifications and reports
- No new notification. The bell is the same one in both views. Each item opens in its page's view (BR-VIEW-14).
- No reports.

## 10. Non-functional needs
- **Access:** unchanged (BR-VIEW-10).
- **Speed:** switching views shouldn't sign the person in again or reload the whole app.
- **Accessibility:** "Manager view" and "Staff view" are reachable with the keyboard, the same as the menus they sit in.

## 11. Edge cases
| Case | What happens |
|---|---|
| Two tabs, one in each view | Allowed. Each tab follows its page (BR-VIEW-2). Only admin desktop activity counts, so someone working only in a staff tab can be signed out of an open admin tab after 15 minutes. |
| A linked Admin opens their own staff record (HRMS → Staff → them) | It's an admin page, so it shows on the admin desktop. |
| Guides and an appraisal open both ways | From the staff app they show in the staff view; from the admin menus they show on the admin desktop (as built, by the address). |
| The Mission Board opened by HR from a staff member's Career Path | Admin desktop (as built). |
| The window is resized across 768 px | Same page and view, other look (BR-VIEW-19). |
| The account is linked or unlinked while signed in | Takes effect at the next sign-in (BR-VIEW-16). |
| A linked person who has left | Can't sign in (as built), so there is no view. |
| View Staff App for an account with the Admin role | Refused, as built (ADR 0067: admins' apps can't be viewed). |
| Event Planning opened from the tile on a phone | Opens the Event Planning page at phone width; like every screen it must at least work there (the house rule). The designer checks it with the tile |
| A linked person whose access roles change while signed in | Pages and the server follow the new access at once (as built, the account is re-read on each request). Whether "Manager view" shows follows their access as the app reads it. |

## 12. Open questions
| # | Question | Options | Recommendation | Answer (date) |
|---|---|---|---|---|
| Q1 | On a computer, which page does "Manager view" open on? | (a) The Manager view page (the list of everything they manage, the same page as on a phone), inside the admin desktop. (b) Their admin start page, as an unlinked account with the same access would land (Admin → Leads). (c) The last admin page they used since signing in, else (a). | (a): one page, the same on both devices, and it never lands someone on a page they can't use || (a) "Manager view tiles page" (2026-12-31) |
| Q2 | Is the view remembered beyond the page? | (a) No: the page decides; signing in again or opening the app's start opens the staff app. (b) Remember the last view on that computer and open there next time. | (a), BR-VIEW-15; it matches the user's answer that sign-in opens the staff app || (a), accepted (2026-12-31) |
| Q3 | Does a link to an admin page (bell item, bookmark, message) open the admin desktop directly? | (a) Yes: every link opens in its page's view, without asking. (b) Ask "Open in manager view?" first. | (a), BR-VIEW-14; already so on a phone || (a), accepted (2026-12-31) |
| Q4 | Does View Staff App stay as it is? | (a) Yes: own phone-sized window, read-only, no switch; made computer-wide, it shows the staff app's computer look. (b) Unchanged, including the admin menu bar that shows today when the window is widened. | (a), BR-VIEW-13 || (a), accepted (2026-12-31) |
| Q5 | Do accounts with no staff link stay as they are? | (a) Yes, no change. (b) Something else. | (a), BR-VIEW-11 || (a), accepted (2026-12-31) |
| Q6 | A linked person with nothing to manage: staff view only on a computer, no switch? | (a) Yes. They lose the admin menu bar they see on a computer today (e.g. Operation → Incident Reports, Facility Issues) and use the staff app's own Incidents and Facilities pages, as on a phone. (b) Keep their admin menus on a computer. | (a), BR-VIEW-12; "pages like all staff will see" || (a) "Staff app only" (2026-12-31) |
| Q7 | Does "Manager view" show for anyone who may open any admin page, with the Manager view page listing them all? | (a) Yes: add the missing Upcoming Events and Event Planning tiles (FB-104), so someone whose only manager page is Upcoming Events still gets the switch. (b) Keep today's list; such a person gets no switch and loses Upcoming Events on a computer. | (a), BR-VIEW-5, 20 || (a) "Yes, add them" (2026-12-31) |
| Q8 | On the admin desktop, is "Staff view" the first item of the account menu, and do the staff links (Home, Timetable, Notices, Ranking, Guides) leave the admin menu bar? | (a) Yes to both. (b) "Staff view" as its own button in the menu bar. (c) Keep the staff links too. | (a), BR-VIEW-8, 17: two clear views, and a less crowded menu bar || (a) "In the account menu; staff links out" (2026-12-31) |
| Q9 | On a computer, does the staff view sign out after 15 minutes with nobody using it, like the admin desktop? | (a) Yes, for everyone on a computer; phones unchanged. (b) Only for linked people who can switch to the manager view. (c) No. | (a), BR-VIEW-18: office computers are shared, the staff view shows pay, and for admins the whole admin desktop is one click away || (c) **"No"** (2026-12-31): the staff view on a computer doesn't sign out by itself |

## 13. Implementation notes (for developers)
- Layout: `kindercore-frontend/src/App.tsx` `ProtectedLayout`. Today `showTeacherChrome = teacherSurface && isMobile`, and
  `managerTeacherId` (the phone's Manager view header) is set only when `isMobile`. On a computer, staff pages render inside
  `Navbar` with `--teacher-content-top: 0px`. `IdleSignOut` is mounted only when `!teacherSurface`.
- Which pages are the staff app: `src/teacherSurface.ts` `isTeacherSurface` (address plus `?app=teacher` / `?view=hr`).
- Sign-in landing: `src/utils/landingPath.ts` (`landingPathFor`, `resolveLandingPath`); a return page wins
  (`LoginPage.tsx` `nextPathFrom`). `teacherId` is stored in `localStorage.user` at login (BR-VIEW-16).
- The switches: `src/components/common/TeacherTopBar.tsx` (`viewSwitch`, `canManage = managerGroups.length > 0`, off when
  `othersApp`); `src/pages/manage/ManagerTopBar.tsx` ("Staff view"); `src/components/common/StaffMoreMenu.tsx`.
- Manager view list: `src/pages/manage/managerAreas.ts`, `useManagerAreas.ts` (`MANAGER_HOME = '/manage'`). There are
  no Upcoming Events / Event Planning tiles (FB-104).
- Admin desktop: `src/components/common/Navbar.tsx`. `STAFF_LINKS` are shown when `user.teacherId` is set; the account
  menu is `profileOpen`.
- View Staff App: `src/pages/TeachersPage.tsx` opens `window.open(…, staffAppWindowName(id), 'popup,width=420,height=860')`;
  `src/utils/staffAppWindow.ts`; ADR 0067.
- Phone width: `src/hooks/useIsMobile.ts` `MOBILE = 768`. Idle time: `src/utils/idleTimeout.ts` `ADMIN_IDLE_MINUTES = 15`.

## Change log
| Date | Change |
|---|---|
| 2026-12-31 | Created from the user's request (a linked account sees the staff app like all staff, and switches to the manager view for the rest), with the user's answers: "Same on a computer" and "Staff app" after signing in. BR-VIEW-1 to 21, AC-VIEW-1 to 16, UC-VIEW-1 to 5. BR-VIEW-3, 4, 7, 8 agreed, not built; BR-VIEW-6, 9, 16, 19, 21 record the phone and other behaviour as built; open questions Q1 to Q9. |
| 2026-12-31 | **Agreed.** The user answered Q1 to Q9: the Manager view tiles page on a computer (Q1); Q2 to Q5 as recommended; "Staff app only" for linked staff with nothing to manage (Q6); the Upcoming Events and Event Planning tiles added now, taking in FB-104 (Q7, BR-VIEW-20, AC-VIEW-16); "Staff view" in the account menu and the staff links out of the admin bar (Q8); **Q9 "No"**: the staff view on a computer doesn't sign out by itself, only the admin desktop does, as today (BR-VIEW-18 rewritten, AC-VIEW-13 changed; the shared-computer risk and the two-tab gap stay noted in §8 and §11). Every rule agreed, not built. |
