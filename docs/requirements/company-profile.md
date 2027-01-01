# Company profile: vision, missions and core values on Settings → Company — Requirements

> **Non-negotiables**
> - Only admins change the vision, missions and core values; everyone else reads them.
> - Chinese text is optional and typed by a person, never translated by the app. Blank means none.
> - Never silently change what was typed: keep it, flag it, keep Save off with the reason.
> - The staff "Our culture" page is read-only for everyone. It opens in English; its own EN | 中文 switch shows only when
>   some item has Chinese text (BR-CO-13). Only admins add, replace or remove the banner
>   photo, in Settings → Company. The photo is school content: only signed-in staff see it, never at a public link.

- **Status:** **Agreed 2026-12-29, being built (1.268.9).** Open questions settled 2026-12-29 (§12).
  **§14, the staff "Our culture" page and the banner photo: Built (1.269.0; the language switch hidden with no Chinese in 1.271.0), released in 1.272.0** (on the test and production branches, checked in git 2027-01-01; FB-148). Q6 has a working answer.
- **Owner (business):** Principal / admins
- **Last updated:** 2026-12-30
- **Related:** `points-rewards.md` §6.13 (core values on earning rules), §6.13a (core value icons), §6.13b (Chinese
  names, adding, colour); backlog FB-147, FB-148.

## 1. Business context and goal
Settings → Company keeps the school's vision, its missions and its core values. Until now they were plain lists, in
English only. The user, 2026-12-29, with today's page and a mock-up: "alloww to add ffor chinese version. and for the core
values, it should not be auto selected before adding any。 see sample for new design". The mock-up has:
- a Vision banner with "Edit vision";
- a Mission card whose items have a title, an icon and text;
- a Core values card with soft coloured icon tiles.

Many Malaysian kindergarten families and staff read Chinese, so a school can now give each item a Chinese version.
**Goal:** the school's identity reads well in both languages, and the page looks like the mock-up.

## 2. Actors
| Actor | What they do |
|---|---|
| Admin | Adds, edits, reorders and removes the vision, missions and core values |
| Anyone else who can open Settings → Company | Reads them |
| Staff (staff app) | See core values, with their Chinese names, where values show today (`points-rewards.md` BR-PTS-282) |

## 3. Scope
**In:**
- The redesigned page.
- Optional Chinese text for the vision, each mission and each core value.
- A title and an icon for each mission.
- Adding a value with nothing preselected (`points-rewards.md` BR-PTS-283).
- Colour by list order (BR-PTS-284).

- *Added 2026-12-30 (agreed; built on dev 2026-12-30, not released):* the staff **"Our culture"** page and a **banner photo** (§14, FB-148).

**Out / later:**
- ~~Showing the vision and missions to staff (FB-148, an "Our school" page).~~ Moved in, 2026-12-30: §14.
- Other languages.
- Machine translation.

## 4. User stories
- As an admin, I want to add the Chinese version of our vision, missions and values, so Chinese readers see them in their language.
- As an admin, I want each mission to have a short title and an icon, so the card reads at a glance.

## 5. Use cases
### UC-CO-1 An admin edits the vision
Settings → Company → **Edit vision** → a pop-up with the English text and the Chinese text → Save. It saves at once; there is no page-level Save.
*Alt:* the English is empty or either text is too long → Save is off with the reason; what was typed stays.

### UC-CO-2 An admin adds or edits a mission
**Add mission** (or a mission's edit) → a pop-up with the title, an icon, the English text and the Chinese text → Save.
Reordering and deleting save at once, each on its own action.

## 6. Business rules
| ID | Rule | Source |
|---|---|---|
| BR-CO-1 | **Who.** Only admins add, edit, reorder or remove the vision, missions and core values. Anyone else who opens Settings → Company sees them read-only. The server refuses changes from anyone else. | As built (`CompanySettingsPage.tsx`, admins only) |
| BR-CO-2 | **The page** shows three cards: a **Vision** banner with "Edit vision", a **Mission** card with "Add mission", and a **Core values** card with "Add value". **Each action saves on its own** (add, edit, delete, reorder); there is no page-level Save. Layout and look: the designer's. | User 2026-12-29 ("see sample for new design"); saves per action: the designer's |
| BR-CO-3 | **Vision.** One text in English, required, up to **1,000 characters**, plus an optional **Chinese** text of up to 1,000 characters. Both are edited in the "Edit vision" pop-up. | User 2026-12-29 ("alloww to add ffor chinese version"); limits: the architect's |
| BR-CO-4 | **A mission** has text in English (required, up to **500 characters**), optional Chinese text (up to 500), an optional **short title** (up to **40 characters**, e.g. "Teachers") and an optional **icon**, all set in its pop-up, for adding and for editing. ~~With no icon, the screens show a **default mission icon**.~~ *Changed 2026-12-31 (BR-CO-22):* with no icon, a mission shows **its number**. The icons are the core values' set (`points-rewards.md` BR-PTS-271). Missions keep their order and may be reordered. **At most 10 missions.** | User 2026-12-29 (Q: "Yes, title + icon"); icon optional, 10 missions and limits: the architect and the designer; same icon set: Q5 |
| BR-CO-5 | **Existing missions** keep their text, with no title and no icon chosen (so they show ~~the default icon~~ *their number, from 2026-12-31, BR-CO-22*), until an admin edits them. Nothing else changes. | User 2026-12-29 |
| BR-CO-6 | **Chinese text** is optional on every item and is never filled in by the app (no machine translation). Blank means none. Text over a limit is kept as typed and flagged, with Save off, never cut. | User 2026-12-29; no auto-translate: BA default |
| BR-CO-7 | **Where it shows.** The vision and missions show **on Settings → Company only, for now** (Q1); there, a filled-in Chinese text shows under the English, in smaller text. Core values: `points-rewards.md` BR-PTS-282. *Changed 2026-12-30 (the user):* the staff app is English only for now; a language switch is FB-149. *Changed 2026-12-30 (the user; agreed; built on dev 2026-12-30, not released):* with §14, the vision and missions **also show to staff, on the "Our culture" page, in English only** (BR-CO-8 to 21). *Changed 2027-01-01 (as built, 1.269.0 and 1.271.0):* Our culture opens in English and has **its own EN | 中文 switch** (BR-CO-13); no other staff screen shows Chinese. | User 2026-12-29 (Q: "Under the English"); Settings only: Q1; Our culture: user 2026-12-30 |

## 7. Acceptance criteria
| ID | Given / When / Then | Rules |
|---|---|---|
| AC-CO-1 | Given someone who isn't an admin opens Settings → Company, then they see the three cards read-only, with no Edit or Add buttons, and the server refuses a change from them. | 1 |
| AC-CO-2 | Given an admin types a Chinese vision and saves, then it shows under the English on the banner. When they clear it and save, then only the English shows. Given 1,001 characters in either, then Save is off with the reason and the text is kept. | 3, 6, 7 |
| AC-CO-3 | Given the release, then each existing mission shows its old text with the default icon and no title. When an admin adds the title "Teachers", picks an icon, adds Chinese text and saves, then the card shows the icon, the title, the text and the Chinese text under it. When they remove the icon and save, then ~~the default icon~~ *its number (from 2026-12-31, AC-CO-14)* shows. | 4, 5, 7, 22 |
| AC-CO-4 | Given a mission pop-up with the English text empty, then Save is off with the reason. Given a 41-character title or 501-character text, then it's kept as typed and flagged, with Save off. Given 10 missions, then Add mission can't add an 11th, and says why. | 4, 6 |
| AC-CO-5 | Given an admin reorders the missions, or deletes one, then the change is saved at once, with no page Save, and is still there after reloading. | 2 |

## 8. Data, privacy and audit
- Kept: the vision (English, Chinese) and each mission (English, Chinese, title, icon key or none, order). No personal data.
- No change history in this version.

## 9. Notifications and reports
None.

## 10. Non-functional needs
- The pop-ups work at phone width. Chinese text shows in a font that has the characters.

## 11. Edge cases
| Case | Outcome |
|---|---|
| Chinese filled in, English cleared | Save is off: the English is required |
| A mission's icon is later taken out of the set | ~~Shows the default mission icon (as BR-PTS-278 for values)~~ *From 2026-12-31:* shows its number, as a mission with no icon (BR-CO-22) |

## 12. Open questions
None open. Settled 2026-12-29 (the main session's call on the BA's recommendations; the user didn't object):
- Q1: the vision and missions show only in Settings for now; an "Our school" page for staff is FB-148.
- Q5: missions use the core values' icon set.
- The rest concern core values: `points-rewards.md` §6.13b.

## 13. Implementation notes (for developers)
- Today `system_settings` `company_vision` (a string) and `company_missions` (a list of strings) are edited on
  `kindercore-frontend/src/pages/CompanySettingsPage.tsx`, for admins only. Both become structured to hold the Chinese
  text, the title and the icon (a null icon = the default).

## 14. The staff "Our culture" page and the banner photo (agreed 2026-12-30; built 1.269.0, released in 1.272.0; FB-148)
The user, 2026-12-30: "under around the school, i need 1 button to view our school vision mission and core value"; then,
of the page's vision banner, "for the banner allow user to upload a photo", "in settings". Answers the same day, to the
main session: core value tiles have **no tap and no ">"**; without a photo the banner is a **soft gradient with icons**
(not a drawn picture). **Why:** staff see the vision and missions only if they open Settings, which most can't. Having
them one tap from Home lets every teacher, new joiners included, see what the school stands for. The core values are
also what points are earned for (`points-rewards.md` §6.13).

### 14.1 Business rules
| ID | Rule | Source |
|---|---|---|
| BR-CO-8 | **The tile.** Home's **"Around school"** group has an **"Our culture"** tile, for every staff member. It is always shown, even when nothing has been filled in yet (the page then says so, BR-CO-14). Tapping it opens the Our culture page. Where it sits among the tiles, and its icon: the designer's. | User 2026-12-30 ("under around the school, i need 1 button"); always shown: BA default, not asked |
| BR-CO-9 | **The page** shows, in this order: the **vision** as a banner, the **missions**, then the **core values**. It is **read-only for everyone, admins included**: it has no Add, Edit or upload button, and nothing on it changes anything. Changes are made in Settings → Company. Layout and look: the designer's, from the user's mock-up. | User 2026-12-30 (and mock-up); read-only: BA default, not asked |
| BR-CO-10 | **The vision banner** shows the **banner photo** (BR-CO-17) with the vision's English text **below it, never on it**, so any photo stays readable. With no photo it shows a **soft gradient with Font Awesome icons**: no drawn picture, no other image. The whole vision shows, never cut short: a long vision makes the banner taller. | User 2026-12-30 ("for the banner allow user to upload a photo"; Q: "Soft gradient + icons"); text below the photo: the designer's, 2026-12-30; never cut: house rule |
| BR-CO-11 | **Missions** show in the order set in Settings → Company. Each has its icon, its title when it has one, and its English text. With no icon, or an icon since taken out of the set, it shows ~~the **default mission icon**~~ *its number (changed 2026-12-31, BR-CO-22)* (BR-CO-4, §11). A mission is not tappable. | Follows BR-CO-4; not tappable: BA default, not asked |
| BR-CO-12 | **Core values** show in the order set in Settings → Company. Each is a tile with its icon on its **colour by order** (`points-rewards.md` BR-PTS-284) and its English name. **No tap and no ">":** a tile is not a button and does nothing when tapped. A screen reader reads the value's name (BR-PTS-275). An icon taken out of the set shows as the heart (BR-PTS-278). | User 2026-12-30 (Q: "No tap, no >"); colour and icon: as agreed in `points-rewards.md` |
| BR-CO-13 | ~~**English only.** The page never shows Chinese text, even where it is filled in in Settings (BR-CO-7, `points-rewards.md` BR-PTS-282). A language switch is FB-149.~~ *Changed 2027-01-01 (as built: the switch in 1.269.0, hidden with no Chinese in 1.271.0; both released in 1.272.0):* **English first, with the page's own language switch.** (a) The page has an **EN \| 中文** switch at the top and **opens in English** until someone picks 中文. (b) The choice is **remembered on that device** (phone or browser), for this page only; it is not kept per person. This is the only staff page with a switch. (c) In 中文 the vision, each mission's text and each core value's name show their **Chinese in place of the English**; an item with no Chinese shows its English. Mission titles stay in English (one title is stored). The page title and section headings are in Chinese too. Empty, loading and error messages stay in English. (d) **With no Chinese text anywhere** (vision, missions and values), **the switch isn't shown** and the page is in English; the device's last choice is kept for when Chinese is added. This is the user's own exception to the house rule of never hiding a control. (e) No other staff screen shows Chinese (`points-rewards.md` BR-PTS-282); an app-wide switch is FB-149. | Switch: as built (1.269.0; the user asked for it, reported by the main session 2027-01-01); hidden with no Chinese: the user, 2026-12-31 (as built, 1.271.0); per device, headings in Chinese, titles and messages English: as built |
| BR-CO-14 | **Empty parts are left out.** With no vision there is no banner, and a photo alone is not shown. With no missions there is no Mission part, and with no core values no Core values part. When all three are empty, the page shows one line saying nothing has been added yet (words: the designer's). | BA default, not asked |
| BR-CO-15 | **Who sees it:** every staff member who signs in to the staff app sees the same page. There is **one for the whole school**, the same at every branch, as Settings → Company keeps one vision, one list of missions and one list of values. | As built (one company profile); BA default |
| BR-CO-16 | **Always current.** A change saved in Settings → Company (text, order, icon, photo) shows the next time a staff member opens or refreshes the page. Nobody is notified of a change. | BA default, not asked |
| BR-CO-17 | **The banner photo, in Settings → Company.** An **admin** can **upload** a photo for the vision banner, **replace** it or **remove** it, on Settings → Company's Vision banner (where the controls sit: the designer's). Each action saves at once (BR-CO-2). **Remove asks to confirm first** (house rule for destructive actions). Anyone else sees no photo controls, and the server refuses an upload, replacement or removal from them (BR-CO-1). | User 2026-12-30 ("for the banner allow user to upload a photo", "in settings"); admins: BR-CO-1 |
| BR-CO-18 | **One photo at a time, a photo file only.** The file types, the size limit and how the photo is cropped to fill the banner on a phone and on a computer are the architect's and the designer's. A file that is too large or isn't a photo is refused with the reason, and the photo already there stays. A replaced or removed photo is **not kept** (no history, §8). | BA default; limits: the architect's |
| BR-CO-19 | **Settings → Company shows the photo too**, in its Vision banner, in place of its drawing, so an admin sees what staff will see. With no photo, Settings keeps its drawing. *Working answer (Q6).* | BA default (Q6) |
| BR-CO-20 | **School content, for staff only.** The photo shows only to signed-in staff, in the staff app and in Settings. It is never reachable at a public link and never shown to parents. See §14.3 for photos of children or staff. | BA default; PDPA ⚠ (§14.3) |
| BR-CO-21 | **View Staff App.** In an admin's View Staff App window (`staff-records.md` §18) the tile and the page show as they would to the person (the page is the same for everyone). It is read-only anyway, and each page read is logged as "Viewed a staff app" (BR-STAFF-57, 58). | Follows BR-STAFF-56 to 58 |
| BR-CO-22 | *Added 2026-12-31 (agreed; the designer's spec).* **A mission with no icon shows its number.** In the tile where its icon would be, it shows **its place in the list of missions, 1 to 10**, on **Our culture** and on **Settings → Company's Mission card** (so admins see what staff see), in the same numerals in the Chinese view. The number is the place among **all** missions, with or without icons (mission 3 shows "3" even when mission 2 has an icon), so reordering renumbers them. **The default bullseye icon is gone** everywhere. In the mission's pop-up, with no icon chosen, the tile shows the number it will have (updating as its position changes), with "No icon, shows its number"; **"Remove icon"** sets a mission that has an icon back to no icon. The icon picker has no "None" choice. Nothing new is stored: no icon is still no icon. Core values never show a number. | User 2026-12-31 ("if no icon selected for the missions, use numbers, 1,2,3"); the designer's spec (2026-12-31) |

### 14.2 Acceptance criteria
| ID | Given / When / Then | Rules |
|---|---|---|
| AC-CO-6 | Given a staff member on Home, then "Around school" has an "Our culture" tile. When they tap it, then the page shows the vision banner, then the missions, then the core values, with no Add, Edit or upload button. Given the vision, a mission and a value all have Chinese text in Settings, then ~~no Chinese shows on the page~~ *(changed 2027-01-01)* the page opens in English on a device that hasn't picked 中文, with the EN \| 中文 switch (AC-CO-16). | 8, 9, 13 |
| AC-CO-7 | Given three core values, when a staff member taps a value's tile, then nothing happens, and no tile shows a ">". When an admin moves the third value to the top in Settings → Company and the staff member reopens the page, then it is first, with the first colour of the set. | 12, 16 |
| AC-CO-8 | Given a mission with no title and no icon, then the page shows it with ~~the default mission icon~~ *its number (from 2026-12-31, BR-CO-22)* and its text. Given a mission with the title "Teachers" and an icon, then it shows that icon, "Teachers" and the text. Given a value whose icon was taken out of the set, then its tile shows the heart. | 11, 12 |
| AC-CO-9 | Given no missions, then the page has no Mission part and still shows the vision and the values. Given no vision but a banner photo, then there is no banner. Given no vision, no missions and no values, then the tile still shows on Home and the page shows one "nothing added yet" line. | 8, 14 |
| AC-CO-10 | Given an admin on Settings → Company, when they upload a photo, then it shows on the Settings banner and, on reopening, on the staff page's banner, with the vision text below the photo, not on it. When they replace it, then only the new photo shows. When they press Remove, then they are asked to confirm; once confirmed, the staff banner shows the soft gradient with icons and Settings shows its drawing. | 10, 17, 18, 19 |
| AC-CO-11 | Given someone who isn't an admin opens Settings → Company, then there is no upload, replace or remove control, and the server refuses each from them. Given an admin picks a file that isn't a photo, or is over the size limit, then it is refused with the reason and the current photo stays. | 17, 18 |
| AC-CO-12 | Given a banner photo, when its address is opened by someone not signed in, then the photo is not served. | 20 |
| AC-CO-13 | Given an admin opens a staff member's View Staff App, when they open Our culture, then they see the same page the staff member sees, with nothing to change, and the Access Log records the read under the admin. | 21 |
| AC-CO-14 | *Added 2026-12-31.* Given four missions, the 2nd with a heart and the others with no icon, then Our culture and Settings → Company show 1, the heart, 3 and 4 in their tiles, and no bullseye anywhere. When an admin moves mission 4 to the top, then the numbers read 1, 2, the heart, 4 in the new order. Given only one mission, then it shows 1. | 22 |
| AC-CO-15 | *Added 2026-12-31.* Given a mission with an icon, when an admin opens it and presses "Remove icon" and saves, then it shows its number on both screens. Given a new mission with no icon, then its pop-up's tile shows the number it will have, and changes when its Position is changed. Given a mission whose icon was taken out of the set, then it shows its number. | 22, 11 |
| AC-CO-16 | *Added 2027-01-01 (as built).* Given the vision and one value have Chinese text and a titled mission doesn't, when a staff member picks 中文, then the vision and that value show in Chinese in place of the English, the mission shows its English text under its English title, and the page title and headings are in Chinese. When they leave and reopen the page on the same device, it opens in 中文; on another device it opens in English. | 13 |
| AC-CO-17 | *Added 2027-01-01 (as built).* Given no Chinese text on the vision, any mission or any value, then no switch shows and the page is in English, even on a device that last picked 中文. When an admin adds a Chinese name to a value and the staff member reopens the page, then the switch shows, on 中文 for that device. | 13 |

### 14.3 Data, privacy and edge cases
- **Kept:** one banner photo (the file and when it was uploaded), or none. No change history.
- **Privacy ⚠ (PDPA 2010; to confirm with JPDP guidance).** A school photo often shows **children or staff**, whose
  images are personal data. Every staff member will see it, and staff already see the children every day, so the risk is
  low. Still, a photo of identifiable children should be covered by the parents' photo consent the school takes at
  enrolment, and a staff photo by the staff privacy notice. The app doesn't check this, and the upload has **no advice
  line** (README convention): which photo is used is the admins' decision. The photo is never public (BR-CO-20).
- **Edge cases:**

| Case | Outcome |
|---|---|
| A 1,000-character vision on a phone | The whole text shows; the banner grows (BR-CO-10) |
| 10 missions, or many core values | All show, in order; the values' tiles wrap onto more rows |
| A tall (portrait) photo on a wide banner | Cropped to fill, never stretched (how: the designer's) |
| An admin removes the photo while a staff member has the page open | They see the old photo until they reopen or refresh (BR-CO-16) |
| Two admins: one edits the vision, the other uploads a photo | Each saves on its own; both are kept |

### 14.4 Open question
| # | Question | Options | Recommendation | Answer |
|---|---|---|---|---|
| 6 | **Should Settings → Company's banner show the uploaded photo too?** (BA, 2026-12-30.) Settings' banner has a drawing today (hills, a sun, trees); the staff page uses a soft gradient with icons (the user's choice for the staff page). | a) **Yes**: Settings shows the photo in place of its drawing, and keeps the drawing when there's none. b) No: Settings keeps its drawing; the photo shows only on the staff page, with a small preview by the upload control | **a**: the admin sees the result where they upload it, with no second preview | Working answer **a** (BR-CO-19), not asked |

**For the designer:** the staff banner without a photo uses Font Awesome icons only (the user's answer), while Settings'
banner uses a drawn picture. If the drawing breaks the "Font Awesome only" rule, it is the designer's to say whether
Settings changes to match.

## Change log
| Date | Change |
|---|---|
| 2026-12-29 | **First version, agreed 2026-12-29, being built (1.268.9).** From the user's request and answers. BR-CO-1 to 7, AC-CO-1 to 5. With the architect's and the designer's limits (vision 1,000 characters each, mission text 500, title 40; at most 10 missions; icon optional; saves per action). Q1 and Q5 settled. |
| 2026-12-30 | BR-CO-7: the staff app is English only for now (the user); FB-149 is the language switch. |
| 2026-12-30 | **§14 added, agreed, not built (FB-148):** the staff "Our culture" page from Home's Around school (vision banner, missions, core values; read-only, English only; core value tiles with no tap and no ">"), and a banner photo admins upload, replace or remove in Settings → Company (a soft gradient with icons when there's none). The user: "under around the school, i need 1 button to view our school vision mission and core value"; "for the banner allow user to upload a photo", "in settings". BR-CO-8 to 21, AC-CO-6 to 13; BR-CO-7 and the scope changed; a Non-negotiables line. BA defaults: tile always shown, empty parts left out, nobody notified of changes, photo for signed-in staff only, old photo not kept. Q6 (Settings shows the photo too) has a working answer. Same day: BR-CO-10 and AC-CO-10 put the vision text below the photo, never on it (the designer). |
| 2026-12-30 | **§14, the Our culture page and the banner photo: built on dev 2026-12-30, not released** (next push to test, 1.269.x): status, scope note, BR-CO-7 tag and heading updated. No rule changed. |
| 2026-12-31 | **Missions without an icon show their number (the user: "if no icon selected for the missions, use numbers, 1,2,3"; the designer's spec).** New BR-CO-22, AC-CO-14, 15: the place in the list (1 to 10) on Our culture and Settings → Company; the default bullseye gone; "Remove icon" sets a mission back to no icon. BR-CO-4, 5, 11, the §11 edge case, AC-CO-3 and 8 changed. |
| 2027-01-01 | **As-built: Our culture's own EN \| 中文 switch.** The code has had the switch since 1.269.0 and hides it when there's no Chinese anywhere since 1.271.0 (the user, 2026-12-31); both released in 1.272.0. The doc still said "English only". BR-CO-13 rewritten, BR-CO-7 and AC-CO-6 changed, AC-CO-16 and 17 added, the Non-negotiables line, status and §14 heading updated. No other staff screen shows Chinese. |
