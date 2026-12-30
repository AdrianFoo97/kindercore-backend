# How-to guides (SOPs) — Requirements

- **Status:** **§6 Category access by position: Agreed 2026-12-30 (the user); built on dev 2026-12-30, not released** (FB-155),
  except BR-GUIDE-28 (who last changed a category's positions: not built, later). Duplicate names are refused only in the
  pop-up (BR-GUIDE-31). No open questions
  (Q1 to Q4 answered 2026-12-30). **The redesigned guide page** (reading one guide, `UI-CONVENTIONS.md` §5; no category
  labels on the phone, BR-GUIDE-7): **built on dev 2026-12-30, not released** (next push to test, 1.269.x). The rest of How-to guides is built and in use; this document so far records only what §6 needs of it
  (§1.1, as built 2026-12-30). The rest is written up when it is next changed.
- **Owner (business):** Guide managers (the "Approve How-To Guide changes" function) and admins
- **Last updated:** 2026-12-30
- **Related:** ADR 0068 (every staff member reads guides, 2026-12-29); ADR 0067 (View Staff App); ADR 0002 (access by access
  roles, never by job title); `org-structure.md` (Settings → Positions); `staff-noticeboard.md` (a notice may carry a link to
  a guide); `GLOSSARY.md` (Guide category, Guide manager).

> **Non-negotiables (read before working on guides)**
> 1. **Who sees a category is set per category, by position**, picked in Settings. Never a hard-coded role or job title.
> 2. **One open category is enough.** A guide is hidden from someone only when *every* category it's in is closed to them.
> 3. **A category with no positions is hidden from staff.** That includes the existing categories on the day this ships:
>    their guides disappear for staff until positions are picked (§6.6).
> 4. **Guide managers and admins always see everything.**
> 5. **Training always wins.** A guide someone is given for training (My training) stays openable for the trainee and the
>    trainer, whatever its categories.
> 6. **The server enforces it**, on every read of a guide and its parts (a step photo through the steps that carry it,
>    ADR 0076). Hiding it on a screen is not enough. A guide someone may not see answers "not found", exactly like a deleted guide.
> 7. Someone never sees the name or colour of a category closed to them, anywhere.

## 1. Business context and goal
Every staff member can read every guide today (ADR 0068). Some guides are only for certain jobs: kitchen hygiene for the cook,
opening and closing the premises, handling fees at the counter, management procedures. Staff then scroll past guides that
aren't theirs, and procedures meant for some jobs are open to everyone.

The user, 2026-12-30: *"for the categories, should allow to select which position can access the category. those cannot
access should not show the category to them in suggest and view guide."*

**Goal:** each staff member's Guides tab shows the guides for their job and nothing else. A guide given to someone for
training never goes missing. **How we'll know:** after release, staff's guide lists only hold guides in categories open to
their position, guides with no category, and nothing else; no "guide not found" reports about guides given in training.

### 1.1 What's built today (as built, 2026-12-30)
| Area | Today |
|---|---|
| Who reads guides | Every staff member and every admin; anyone else with the Operation module (ADR 0068). All guides, for all of them |
| Categories | Settings → How-to guides → Categories: a name, a colour, an order. A guide may be in several categories or none ("No category") |
| Staff Guides tab and the desktop library | Favourites, All guides, Categories (a card per category with a count, plus a "No category" card); a category filter; search by title and goal; sort |
| A guide's page | Steps in sections, step photos, a step may link to another guide, the poster (AI or simple), a PDF |
| Suggest | With the Operation module: suggest a new guide or an improvement, with a category picker (every category). My guide ideas lists their own suggestions |
| Guide managers | The "Approve How-To Guide changes" function (Operation module), or an admin: write and edit guides directly, review suggestions, keep categories and sections in Settings |
| Training | HR assigns a practice observation of a guide to a trainee, with a trainer. My training (trainee and trainer) links to the guide |
| Other pickers | HR picks a guide when assigning an observation; appraisal scoring forms can be made from guides |
| Home | No list of guides: only the My guide ideas link and the My training tile |

Dev data, 2026-12-30 (counts only): 3 categories, 21 guides; 4 guides are in a category, 17 are in none.

## 2. Actors
| Actor | What they do here |
|---|---|
| Guide manager: holds "Approve How-To Guide changes" through their access role (Q1, the user) | Picks the positions for each category; sees every category and guide |
| Admin (the Admin or Super-admin access role) | The same as a guide manager |
| Staff member, by their **position** (Settings → Positions, on their staff record) | Sees the categories open to their position, and those categories' guides, plus guides with no category |
| Trainee or trainer on a practice observation | Opens that observation's guide from My training, whatever its categories |
| HR (HR module) assigning observations or building scoring forms | Picks guides for other people, from the guides they themselves may see (BR-GUIDE-22) |

## 3. Scope
**In:** a position list on each guide category; what each person sees in the Guides tab, the desktop library, search,
favourites, category cards and counts, the guide page and its parts (steps, photos, poster, PDF), links to a guide, the
suggest forms' category picker, My guide ideas, My training; the release of the existing categories.

**Out / later:**
- Access by branch, department, reporting line or a named person. Positions only.
- Hiding single steps or sections inside a guide.
- Telling staff when a category opens to them (no notification).
- Changing who may suggest or review (unchanged: suggesting needs the Operation module, reviewing the function).

## 4. User stories
- As a guide manager, I want to pick which positions see each category, so that staff see only the guides for their job.
- As a staff member, I want my Guides tab to hold only my guides, so that I find the right one quickly.
- As a trainee or trainer, I want the guide I'm training on to open from My training, even if it isn't in my categories.
- As a staff member suggesting a guide, I want to choose only from the categories I can see.

## 5. Use cases
### UC-GUIDE-1 Set who sees a category
Actor: guide manager or admin · Preconditions: at least one position exists.
1. Opens Settings → How-to guides → Categories. Each category shows the positions that see it, or "Hidden from staff".
2. Adds or edits a category and picks positions from a dropdown (several allowed), or "All positions" (every position, now
   and later).
3. Saves. From then on, staff in those positions see the category and its guides.
- *Alternative:* picks no position. The category saves and is hidden from staff (BR-GUIDE-2).
- *Alternative:* deletes a category. The confirmation says how many guides it's on, and how many of them would then have no
  category and so be seen by every staff member (BR-GUIDE-24).

### UC-GUIDE-2 A staff member browses guides
Actor: staff member · Main flow: opens Guides. Favourites, All guides, the category cards and search hold only guides they may
see (BR-GUIDE-5, 6, 9). The category cards and the filter list only categories open to them; a guide's chips show only those.

### UC-GUIDE-3 A staff member suggests a guide or an improvement
Actor: staff member with the Operation module · Main flow: the category picker lists only categories open to them (BR-GUIDE-14).
- *Alternative:* an improvement to a guide that is also in a category closed to them. That category isn't shown to them and is
  kept on the guide when the suggestion is approved (BR-GUIDE-15).

### UC-GUIDE-4 A trainee opens their training guide
Actor: trainee or trainer · Main flow: My training → the observation → the guide opens in full, though its categories are
closed to their position (BR-GUIDE-8). It still isn't in their Guides tab, search or favourites (BR-GUIDE-9), and they can't
suggest an improvement to it (BR-GUIDE-16).

## 6. Category access by position (FB-155) — Agreed 2026-12-30; built on dev 2026-12-30, not released (BR-GUIDE-28 not built)

### 6.1 Who sees a category
| ID | Rule | Source |
|---|---|---|
| BR-GUIDE-1 | Each guide category has a list of **positions** that may see it: none, one or several of the positions in Settings → Positions. | User, 2026-12-30 |
| BR-GUIDE-2 | A category with **no positions** is closed to every position: only guide managers and admins see it. This is the start for every new category and for every existing category at release. | User, 2026-12-30 ("None until picked") |
| BR-GUIDE-3 | A category is **open** to a person when their position is on its list, or they're a guide manager or an admin. Otherwise it's **closed** to them. | User, 2026-12-30 |
| BR-GUIDE-4 | **Guide managers** (anyone whose access role holds "Approve How-To Guide changes") and **admins** (the Admin or Super-admin access role) see every category and every guide, whatever their position. | User, 2026-12-30 (Q1: "Approve How-To Guide changes" + admins) |
| BR-GUIDE-19 | What a person sees follows their position **when they open the screen**. A new position opens its categories and closes the old position's at once; nothing carries over (except training, BR-GUIDE-8). | BA default |
| BR-GUIDE-20 | A person with **no position** (a staff record without one, or a sign-in with no staff record that reaches guides through the Operation module) has no category open to them: they see only guides with no category, and their training. Guide managers and admins excepted (BR-GUIDE-4). | BA default |
| BR-GUIDE-21 | A **new position** sees every category set to **All positions** at once (BR-GUIDE-23), and is on no other category's list until someone picks it there. A **removed position** drops off every list. | User, 2026-12-30 (Q3: "all now and later"); the rest BA default, follows BR-GUIDE-2 |
| BR-GUIDE-29 | Access is the same in every branch. It isn't set by branch, department or person. | User, 2026-12-30 (positions only) |

### 6.2 Which guides a person sees
| ID | Rule | Source |
|---|---|---|
| BR-GUIDE-5 | A guide in one or more categories is **visible** to a person when **at least one** of its categories is open to them. It is hidden only when every category it's in is closed to them. | User, 2026-12-30 |
| BR-GUIDE-6 | A guide with **no category** is visible to every staff member, as today. | User, 2026-12-30 (Q2: "Every staff member") |
| BR-GUIDE-7 | On a visible guide, a person sees only the categories open to them, wherever categories show: its card, its page on desktop, the category cards, the category filter and the counts. A closed category's name and colour never show to them. The **phone** guide page shows no category labels at all; they show in the library and on desktop. | User, 2026-12-30; phone guide page: the user, 2026-12-30 ("Remove on phone") |
| BR-GUIDE-30 | Every place that lists, counts or searches guides for a person follows BR-GUIDE-5 to 7 and 9: the staff Guides tab, the desktop library, the category cards and their counts, the "No category" card, and any future list of guides (e.g. on Home). | Caller's brief, 2026-12-30; BA |
| BR-GUIDE-12 | **Search** finds only guides the person may see (by title and goal, as today). Searching the category list finds only categories open to them. | User, 2026-12-30 |
| BR-GUIDE-27 | **View Staff App** (an admin seeing the app as a staff member) shows guides as that person sees them, by their position, not as the admin. | BA default, ADR 0067 |

### 6.3 Training
| ID | Rule | Source |
|---|---|---|
| BR-GUIDE-8 | The **trainee** and the **trainer** on a practice observation of a guide may open that guide in full (steps, photos, poster, PDF), whatever its categories, for as long as the observation exists, at any stage, certified included. | User, 2026-12-30 ("Training still shows it"); how long: BA default |
| BR-GUIDE-9 | A guide open to someone **only** through training (BR-GUIDE-8) is not in their Guides tab, category cards, search, favourites, counts or suggest pickers. Its page offers no favourite star. | User, 2026-12-30 |
| BR-GUIDE-22 | Pickers that choose a guide **for someone else** (assigning a practice observation, making a scoring form from guides) list only the guides the **picker** may see (BR-GUIDE-5, 6), so a guide manager or an admin is offered every guide. Once a guide is assigned for training, the trainee and the trainer may open it (BR-GUIDE-8), whatever their positions. *As built 2026-12-30:* a guide already saved in a scoring form that the person editing the form can't see **stays linked**: it isn't removed, isn't offered in the picker, and the form says "1 SOP in this form isn't one your position can see. It stays in the form." (the number counts such guides). | User, 2026-12-30 (Q4: "Only guides they can see"); the note: as built |

### 6.4 Links, favourites and suggestions
| ID | Rule | Source |
|---|---|---|
| BR-GUIDE-10 | A guide a person may not see, opened by its address (a link in a notice, an old bookmark, a link from a colleague), shows **"not found"**, the same as a deleted guide. It never shows the guide's title, or that it exists. | BA default (caller's brief) |
| BR-GUIDE-18 | A step that links to another guide shows the link only when the reader may open that guide. Otherwise the step shows without the link, as it does today when the linked guide is deleted. | BA default |
| BR-GUIDE-13 | A **favourite** of a guide that becomes hidden is kept, but not shown or counted. It comes back if the guide opens to them again. Nobody can add a favourite for a guide they can't see. | BA default |
| BR-GUIDE-14 | In **Suggest a guide** and **Suggest an improvement**, the category picker lists only the categories open to the person (all of them for guide managers and admins). Choosing no category stays allowed. Picking a guide to link a step to lists only guides they may see. | User, 2026-12-30 ("should not show the category to them in suggest") |
| BR-GUIDE-15 | An improvement to a guide that is also in categories closed to the person: those categories aren't shown to them, and they stay on the guide when the suggestion is approved. The person can neither see nor remove them. The reviewer sees all categories and decides. | BA default |
| BR-GUIDE-16 | A person may suggest an improvement only to a guide they **see** (BR-GUIDE-5, 6). A guide open to them **only through training** (BR-GUIDE-8) can't be suggested on: its page shows no Suggest an improvement button, and the server refuses such a suggestion as not found, the same as for a hidden guide. | User, 2026-12-30 ("No, keep it hidden"; replaces the BA default "a training guide included") |
| BR-GUIDE-17 | **My guide ideas** keeps listing the person's own suggestions, readable in full, even when the guide they're about becomes hidden. The link to the guide then opens only if they may still see it (else "not found", BR-GUIDE-10). | BA default |

### 6.5 Keeping the categories
| ID | Rule | Source |
|---|---|---|
| BR-GUIDE-23 | On Settings → How-to guides → Categories, a guide manager or an admin picks each category's positions when adding or editing it, from a dropdown that allows several, or picks **All positions**: every position now and every position added later (BR-GUIDE-21). Each category in the list shows "All positions", its positions, or "Hidden from staff" when it has none. | User, 2026-12-30 (Q3: "Yes, all now and later"); dropdown: the user's standing rule (choices that can grow many are a dropdown); the rest BA |
| BR-GUIDE-24 | **Deleting a category** goes through the app's confirmation dialog. It says how many guides are in the category, and how many of them would be left with no category and so seen by every staff member (BR-GUIDE-6). | BA default (risk: deleting a closed category would open its guides to everyone) |
| BR-GUIDE-25 | A category's positions decide only who **sees** it. Who may suggest (the Operation module), and who may write, edit, approve and keep categories (guide managers, admins), is unchanged. | User, 2026-12-30 (scope) |
| BR-GUIDE-28 | Who last changed a category's positions, and when, is kept and shown on the category. **Not built (2026-12-30): left for later, in the backlog (FB-158).** | BA default |
| BR-GUIDE-31 | *As built 2026-12-30.* Two categories can't have the same name. **Only the pop-up refuses it**; the server doesn't check, so a duplicate sent straight to the server would be saved (a gap, not a decision). | As built |
| BR-GUIDE-11 | These rules are enforced by the **server** on every read: guides, steps, posters, PDFs, the category list, favourites, and opening a guide by its address. The screens only follow. **Step photos** aren't checked one by one: a photo is reached only through the steps of a guide the person may read, and its address can't be guessed (ADR 0076). | BA (Non-negotiable 6); step photos: ADR 0076, 2026-12-30 |

### 6.6 Release
| ID | Rule | Source |
|---|---|---|
| BR-GUIDE-26 | At release every existing category has **no positions**. Every guide filed **only** in categories is then hidden from staff (not from guide managers or admins) until positions are picked. Guides with no category stay visible to all. The release note says so, and a guide manager or an admin (the user: HR) picks positions for the existing categories: first on the test site, then on production straight after the release. | User, 2026-12-30 ("None until picked"; "HR must set them") |

On dev that means 4 of the 21 guides go missing for staff at release, and 17 stay (Q2). On production it means every guide in
a category, however many there are: check the count before release.

## 7. Acceptance criteria
| ID | Given / When / Then | Rules |
|---|---|---|
| AC-GUIDE-1 | Given a new category saved with no positions, when a staff member in any position opens Guides, then the category and its guides aren't there; a guide manager and an admin see both. | 2, 3, 4 |
| AC-GUIDE-2 | Given category A open to position P, when a staff member in P opens Guides, then A's card, its guides and its chip show. A staff member in position Q sees none of them. | 1, 3, 5, 7 |
| AC-GUIDE-3 | Given a guide in A (open to P) and B (closed to P), when a staff member in P finds it in the library or opens it on desktop, then it shows with A's chip only; on the phone guide page it shows no category label; B's name and colour show nowhere on their screens. | 5, 7 |
| AC-GUIDE-4 | Given a guide whose every category is closed to P, when a staff member in P searches its exact title, then nothing is found. | 5, 12 |
| AC-GUIDE-5 | Given a guide with no category, when a staff member in any position (or with none) opens Guides, then they see it, under the "No category" card. | 6, 20 |
| AC-GUIDE-6 | Given a guide hidden from P, when a staff member in P opens its address, then they see "not found", the same as for a deleted guide, with no title; the server answers the same as for a guide that doesn't exist. | 10, 11 |
| AC-GUIDE-7 | Given a guide hidden from P, when a staff member in P asks the server directly for the guide, its steps or its poster image, then each is refused as not found, so no photo address or PDF content reaches them. (A step photo asked for by its own address isn't checked: by design, ADR 0076.) | 11 |
| AC-GUIDE-8 | Given a guide hidden from P and a practice observation of it with a trainee in P, when the trainee opens it from My training, then it opens in full; the same for the trainer, at every stage, certified included. | 8 |
| AC-GUIDE-9 | Given the trainee in AC-GUIDE-8, when they open Guides, search its title or open Favourites, then it isn't there, and its page shows no favourite star. | 9 |
| AC-GUIDE-10 | Given a favourite guide that becomes hidden (its category closes to the person's position), when they open Favourites, then it isn't listed or counted; when the category opens to them again, then it's back. | 13 |
| AC-GUIDE-11 | Given a staff member in P with the Operation module, when they open Suggest a guide, then the category picker lists only the categories open to P. | 14 |
| AC-GUIDE-12 | Given a guide in A (open to P) and B (closed to P), when a staff member in P suggests an improvement and a guide manager approves it, then the guide is still in B. | 15 |
| AC-GUIDE-13 | Given a staff member's suggestion about a guide that then becomes hidden from them, when they open My guide ideas, then the suggestion is listed and readable, and its link to the guide shows "not found". | 17, 10 |
| AC-GUIDE-14 | Given a visible guide whose step links to a guide hidden from the reader, when they open the visible guide, then the step shows without the link. | 18 |
| AC-GUIDE-15 | Given a staff member moved from position P to Q, when they next open Guides, then they see Q's categories and not P's. | 19 |
| AC-GUIDE-16 | Given a new position added in Settings → Positions, when someone in it opens Guides, then they see guides with no category, guides in categories set to All positions, and their training, and nothing else. | 21, 6, 8 |
| AC-GUIDE-17 | Given someone holding "Approve How-To Guide changes" in a position no category is open to, when they open Guides or Settings → Categories, then they see every category and every guide. | 4 |
| AC-GUIDE-18 | Given an HR staff member who isn't a guide manager, in position P, assigning a practice observation or making a scoring form from guides, when they pick the guide, then only guides P may see are offered; a guide manager doing the same is offered every guide. Once assigned, the trainee opens the guide from My training whatever their position. Given a scoring form holding 1 saved guide P can't see, when that HR staff member opens it, then the guide stays in the form and the form says "1 SOP in this form isn't one your position can see. It stays in the form." | 22, 8 |
| AC-GUIDE-19 | Given an admin in View Staff App as a staff member in P, when they open Guides, then they see what that staff member sees, not every guide. | 27 |
| AC-GUIDE-20 | Given Settings → Categories, when a category has no positions, then it shows "Hidden from staff"; when positions are picked, then it lists them. **Not built (2026-12-30), not to be tested yet:** "with who changed them and when" (BR-GUIDE-28, in the backlog as FB-158). | 23 (28 later) |
| AC-GUIDE-21 | Given a category set to All positions and another set to positions P and Q, when a new position R is added later, then staff in R see the first category and not the second. | 23, 21 |
| AC-GUIDE-22 | Given a category whose 3 guides include 2 in no other category, when a guide manager deletes it, then the confirmation says it's on 3 guides and that 2 would be seen by every staff member. | 24 |
| AC-GUIDE-23 | Given the release, when it's installed, then every existing category has no positions, its guides are hidden from staff, and guides with no category are unchanged. | 26, 2 |
| AC-GUIDE-24 | Given the counts on the category cards and the "No category" card, when a staff member in P opens them, then each counts only guides they may see. | 30, 7 |
| AC-GUIDE-25 | Given the trainee or trainer in AC-GUIDE-8, when they open the guide from My training, then there is no Suggest an improvement button; when they send a suggestion for it straight to the server, then it's refused as not found. A staff member who sees the guide (BR-GUIDE-5, 6) gets the button. | 16, 9 |

## 8. Data, privacy and audit
- New: each category's list of positions. Who last changed it and when (BR-GUIDE-28) isn't kept yet (not built, FB-158).
- Guides hold how-to steps, not personal data. A closed category isn't a security classification, but the server enforces it
  (BR-GUIDE-11), because the user asked that staff in other positions not see these guides.
- A guide's step photos may show children (as today). Hiding a guide from some positions doesn't change the consent rules for
  those photos.
- Favourites of hidden guides are kept (BR-GUIDE-13); nothing is deleted when access changes.

## 9. Notifications and reports
None. Nobody is told when a category opens or closes to them.

## 10. Non-functional needs
- Checked on every read, in the server (BR-GUIDE-11). A list of guides costs no more than one extra look-up of the person's
  position and the categories' positions.
- Volume: tens of categories, hundreds of guides, tens of positions.

## 11. Edge cases
| Case | What happens |
|---|---|
| A guide in two categories; one opens to P later | Visible to P from then on (BR-GUIDE-5) |
| A guide manager removes a guide's last category | It becomes visible to every staff member (BR-GUIDE-6). How the guide page shows this is the designer's call; no advice line under the field |
| A suggestion for a new guide with no category is approved | Visible to all, unless the reviewer adds a category before approving |
| The only category of a guide is deleted | The guide has no category and is visible to all: hence the confirmation (BR-GUIDE-24) |
| A notice links to a guide hidden from some readers | Those readers get "not found" (BR-GUIDE-10). The poster isn't warned |
| Someone holds the Operation module without the approve function (e.g. a timetable planner) | Treated as staff by their position (BR-GUIDE-4) |
| A trainer is changed on an observation | The new trainer may open the guide; the old one loses it unless their position sees it (BR-GUIDE-8) |
| A staff member resigns | Unchanged: they lose the app at the usual time |
| Every category closed to P and no guide without a category | P's Guides tab is empty, with the normal empty state |
| A scoring form made from a guide hidden from the appraisee | Unaffected: the appraisal form shows its own copy of the steps, not the guide |

## 12. Open questions
| # | Question | Options | Recommendation | Answer (date) |
|---|---|---|---|---|
| 1 | Who always sees every category? The brief says "guide managers (people who can write, edit or approve guides, i.e. the Operation module and its access)". In the app, writing, editing and approving guides is the "Approve How-To Guide changes" function. The Operation module alone only lets someone suggest, and it's held by others too (e.g. the timetable planner's role). | (a) The "Approve How-To Guide changes" function, plus admins. (b) Anyone with the Operation module, plus admins | **(a)**: with (b), everyone holding Operation for other work (planning, events, the shopping list) would see every category, whatever their position | **(a)**, the user, 2026-12-30 |
| 2 | A guide with **no category**: who sees it? 17 of the 21 guides on dev have none. | (a) Every staff member, as today. (b) Nobody but guide managers and admins, the same as a category with no positions | **(a)**: with (b), nearly every guide would vanish for staff at release; filing a guide in a category is how it's restricted | **(a)**, the user, 2026-12-30 |
| 3 | A category set to "All positions": are positions created later included? | (a) Yes, all now and later. (b) Only the positions there are now | (a) | **(a)**, the user, 2026-12-30 (BR-GUIDE-21, 23) |
| 4 | HR staff who assign training or build scoring forms but aren't guide managers: what do their guide pickers show? | (a) Every guide. (b) Only the guides they can see | (a) | **(b)**, the user, 2026-12-30 (BR-GUIDE-22 changed) |

## 13. Implementation notes (for developers)
- Tables: `SopCategory` (the position list in `SopCategoryPosition` and the `allPositions` marker, ADR 0076; who changed it and when: not built, FB-158);
  `SopTemplateCategory` (a guide's categories); `SopFavorite`; `SopObservation` (`teacherId` the trainee, `trainerId` the
  trainer, for BR-GUIDE-8); `Teacher.positionId` (nullable: BR-GUIDE-20); `Position`.
- Reads open to any signed-in user before FB-155, each now with the visibility check: `GET /api/sop-templates`, `/api/sop-steps`,
  `/api/sop-templates/:id/poster/image/:imageId`, `/api/sop-categories` (`/api/sop-steps/images/:id` left unchecked on purpose,
  ADR 0076; BR-GUIDE-11). BR-GUIDE-16: the Suggest button is hidden when the guide is `trainingOnly`
  (`SopTemplateStepsPage.tsx`) and `POST /sop-revisions` answers 404 for a hidden guide, even in training; favourites behind
  `guidesReader()` (ADR 0068). Revisions are already scoped to the proposer unless they hold `OPERATION_SOP_APPROVE`
  (`sop-revisions.controller.ts`); BR-GUIDE-15 touches `approveRevision`, which replaces all of a guide's categories from
  `categoryIdsJson`.
- Guide manager = `OPERATION_SOP_APPROVE` (`constants/accessRoles.ts`) or `isAdminRole`.
- Frontend: `pages/operations/SopLibraryPage.tsx` (tab and desktop library, cards, counts, search), `SopTemplateStepsPage.tsx`,
  `SopProposePage.tsx` (category picker `allCategories`, step links), `poster/*`, `utils/sopPdf.ts`, `TeacherMyTrainingPage.tsx`,
  `pages/settings/SopCategoriesPage.tsx`; pickers for others (filtered by the picker, BR-GUIDE-22): `SopObservationNewPage.tsx`, `settings/appraisalForms/SopPickerModal.tsx`.
- ADR 0068 ("a school can't hide guides from some staff") changes with this: the architect's call whether to amend it or add
  an ADR.

## Change log
| Date | Change |
|---|---|
| 2026-12-30 | Created. §1.1 as built; §6 Category access by position, BR-GUIDE-1 to 30, AC-GUIDE-1 to 24, agreed with the user (any category open is enough; guide managers and admins see all; training still shows; none until picked); BA defaults marked. Q1, Q2 with working answers. FB-155 |
| 2026-12-30 | The user answered Q1 to Q4: guide managers = "Approve How-To Guide changes" + admins; guides with no category seen by every staff member; "All positions" includes later positions (BR-GUIDE-21, 23, AC-GUIDE-16, 21 changed); pickers for others show only the picker's own guides (BR-GUIDE-22, AC-GUIDE-18 changed). No open questions |
| 2026-12-30 | **As built (on dev, not released):** §6 built except BR-GUIDE-28 (who last changed a category's positions; later, FB-158; AC-GUIDE-20 and §8 to match). BR-GUIDE-22 and AC-GUIDE-18: pickers for others list only guides the person can see; a guide already saved in a scoring form that they can't see stays linked, with "1 SOP in this form isn't one your position can see. It stays in the form." New BR-GUIDE-31: duplicate category names are refused only in the pop-up, not by the server (a gap). Status and §6 heading updated. |
| 2026-12-30 | After the code review and ADR 0076. **BR-GUIDE-16 changed** (the user: "No, keep it hidden"): a guide open only through training can't be suggested on; no button, the server answers not found; UC-GUIDE-4 and new AC-GUIDE-25 to match. **Step photos** aren't checked one by one (ADR 0076: unguessable ids, reached only through readable steps): BR-GUIDE-11, Non-negotiable 6 and AC-GUIDE-7 aligned. **BR-GUIDE-28** backlog id corrected to FB-158; AC-GUIDE-20 marks that part not built, not to be tested yet. **BR-GUIDE-7 and AC-GUIDE-3:** the phone guide page shows no category labels (the user: "Remove on phone"); the library and desktop still do. |
| 2026-12-30 | The redesigned guide page (reading one guide, `UI-CONVENTIONS.md` §5): built on dev 2026-12-30, not released (next push to test, 1.269.x); noted in the status. No rule changed. |
