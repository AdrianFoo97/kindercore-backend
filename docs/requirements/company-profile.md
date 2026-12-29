# Company profile: vision, missions and core values on Settings → Company — Requirements

> **Non-negotiables**
> - Only admins change the vision, missions and core values; everyone else reads them.
> - Chinese text is optional and typed by a person, never translated by the app. Blank means none.
> - Never silently change what was typed: keep it, flag it, keep Save off with the reason.

- **Status:** **Agreed 2026-12-29, being built (1.268.9).** Open questions settled 2026-12-29 (§12).
- **Owner (business):** Principal / admins
- **Last updated:** 2026-12-29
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

**Out / later:**
- Showing the vision and missions to staff (FB-148, an "Our school" page).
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
| BR-CO-4 | **A mission** has text in English (required, up to **500 characters**), optional Chinese text (up to 500), an optional **short title** (up to **40 characters**, e.g. "Teachers") and an optional **icon**, all set in its pop-up, for adding and for editing. With no icon, the screens show a **default mission icon**. The icons are the core values' set (`points-rewards.md` BR-PTS-271). Missions keep their order and may be reordered. **At most 10 missions.** | User 2026-12-29 (Q: "Yes, title + icon"); icon optional, 10 missions and limits: the architect and the designer; same icon set: Q5 |
| BR-CO-5 | **Existing missions** keep their text, with no title and no icon chosen (so they show the default icon), until an admin edits them. Nothing else changes. | User 2026-12-29 |
| BR-CO-6 | **Chinese text** is optional on every item and is never filled in by the app (no machine translation). Blank means none. Text over a limit is kept as typed and flagged, with Save off, never cut. | User 2026-12-29; no auto-translate: BA default |
| BR-CO-7 | **Where it shows.** The vision and missions show **on Settings → Company only, for now** (Q1); there, a filled-in Chinese text shows under the English, in smaller text. Core values: `points-rewards.md` BR-PTS-282. | User 2026-12-29 (Q: "Under the English"); Settings only: Q1 |

## 7. Acceptance criteria
| ID | Given / When / Then | Rules |
|---|---|---|
| AC-CO-1 | Given someone who isn't an admin opens Settings → Company, then they see the three cards read-only, with no Edit or Add buttons, and the server refuses a change from them. | 1 |
| AC-CO-2 | Given an admin types a Chinese vision and saves, then it shows under the English on the banner. When they clear it and save, then only the English shows. Given 1,001 characters in either, then Save is off with the reason and the text is kept. | 3, 6, 7 |
| AC-CO-3 | Given the release, then each existing mission shows its old text with the default icon and no title. When an admin adds the title "Teachers", picks an icon, adds Chinese text and saves, then the card shows the icon, the title, the text and the Chinese text under it. When they remove the icon and save, then the default icon shows. | 4, 5, 7 |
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
| A mission's icon is later taken out of the set | Shows the default mission icon (as BR-PTS-278 for values) |

## 12. Open questions
None open. Settled 2026-12-29 (the main session's call on the BA's recommendations; the user didn't object):
- Q1: the vision and missions show only in Settings for now; an "Our school" page for staff is FB-148.
- Q5: missions use the core values' icon set.
- The rest concern core values: `points-rewards.md` §6.13b.

## 13. Implementation notes (for developers)
- Today `system_settings` `company_vision` (a string) and `company_missions` (a list of strings) are edited on
  `kindercore-frontend/src/pages/CompanySettingsPage.tsx`, for admins only. Both become structured to hold the Chinese
  text, the title and the icon (a null icon = the default).

## Change log
| Date | Change |
|---|---|
| 2026-12-29 | **First version, agreed 2026-12-29, being built (1.268.9).** From the user's request and answers. BR-CO-1 to 7, AC-CO-1 to 5. With the architect's and the designer's limits (vision 1,000 characters each, mission text 500, title 40; at most 10 missions; icon optional; saves per action). Q1 and Q5 settled. |
