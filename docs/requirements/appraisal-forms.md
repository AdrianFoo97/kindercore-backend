# Appraisal forms: who a form is for — Requirements

- **Status:** **Built (v1.244.0), in production since 2026-12-18** (agreed 2026-12-17). No open questions.
- **Owner (business):** whole-school HR
- **Last updated:** 2026-12-20

> **Non-negotiables**
> - A position is appraised on **one live form** at a time. Only a **live** form holds a position.
> - A **draft** never holds a position and never fails to save because of one.
> - A **retired** form keeps its positions as the record of who it was for, and never holds them.
> - Never change or move a form's positions by itself: the school takes a position off one form before another form uses it.

## 1. Business context and goal
Settings → Appraisals → Appraisal forms. Each form says **who it's for**: the positions whose staff are appraised on it.

The problem (user, 2026-12-17): "no one has appraisal at the moment, but I'm getting error". Saving a draft failed because a
position was already on another form, which was only a draft. The user had to untick the position to save. Today a **draft**
holds a position as firmly as a **live** form. So the school can't prepare next year's form for its teachers while the
current one is still in use. Duplicate forms were made while trying to get round the error.

**Goal:** a draft can be for any positions and always saves. The one-form-per-position check happens only where it matters:
when a form **goes live**, and on a **live** form. Success: no "already uses" error on Save draft. No form goes live for a
position that another live form already covers.

## 2. Actors
| Actor | What they do here |
|---|---|
| Whole-school HR (as built: the only access to Settings → Appraisal forms) | Creates, edits, makes live, retires and deletes forms; picks who each form is for. |
| HR who schedule appraisals (HRMS → Appraisal schedule) | Put staff on a **live** form meant for their position (as built). Not changed here. |

## 3. Scope
**In:** which forms hold a position (live only); what a draft, live and retired form may tick; the Basics step's problem and
the Make live refusal; the refusal on a live form; the forms list's "who it's for" line; a blank new form's wording.

**Out / later:**
- Moving staff's **appraisal schedules** when their position moves to another form. HR moves them by hand (Q2); FB-107.
- Who a form is for **per version**. It stays per form, across all its versions (Q3).
- Cleaning up the duplicate forms in the database. The user deletes them in the app (Q1).
- Scoring, steps, sections and the Talent matrix (unchanged; `appraisal-analysis.md`).

## 4. User stories
- As HR, I want to draft next year's form for Junior EI while this year's form is still live, so it's ready in time.
- As HR, I want to be told, before Make live, which positions are still on another live form, so I fix it in one place.
- As HR, I want a retired form to still say who it was for, so the record of past appraisals makes sense.

## 5. Use cases
### UC-AF-1 Draft a replacement form while the current one is live
Actor: HR. Preconditions: "Junior Teacher Appraisal" is live for Junior EI.
1. HR adds a new form (or duplicates one). The Junior EI chip carries "Live on “Junior Teacher Appraisal”", and can be
   ticked (BR-AF-1, 6). Ticked, it shows amber.
2. HR presses Save draft. It saves (BR-AF-1). A new form is created with its content and positions in one go (BR-AF-7).
3. The Basics step shows: `Junior EI is on the live form “Junior Teacher Appraisal” — untick it, or take it off that form
   first.` Make live stays off (BR-AF-3, 4).
4. When it's time, HR takes Junior EI off "Junior Teacher Appraisal" (or retires it). The problem goes; HR makes the new form
   live.
5. HR moves the Junior EI staff's appraisal schedules to the new form by hand (out of scope; FB-107).
- *Alt:* another draft also ticked Junior EI and went live first → step 3 names that form instead.

### UC-AF-2 Change who a live form is for
Actor: HR. Preconditions: a live form, or the draft of its next version, is open.
1. HR ticks or unticks positions. A position live on another form is greyed with a lock and "Live on “…”"; it can't be
   ticked (BR-AF-6).
2. On a live form the change saves as soon as it's tapped. On the next-version draft it saves with Save draft (as built).
- *Error:* the server refuses a position that's live elsewhere (e.g. another form went live meanwhile): `Junior EI is already
  on the live form “Junior Teacher Appraisal”. Take it off there first.` Nothing changes (BR-AF-5).

## 6. Business rules
| ID | Rule | Source |
|---|---|---|
| BR-AF-1 | **A draft holds nothing.** A form that isn't live (a new form, or a draft of a retired form) may tick any position, also one that's live on another form or ticked on another draft. Save draft always saves it: it never fails because of its positions. Drafts and retired forms never block another form. | User 2026-12-17 ("Only live forms hold") |
| BR-AF-2 | **One live form per position.** Only a **live** form **holds** a position. A position is on at most one live form at a time. | User 2026-12-17 |
| BR-AF-3 | **A clash is a Basics problem.** On a form that isn't live, the Basics step shows one problem line per live form holding one of its positions: `Junior EI is on the live form “Junior Teacher Appraisal” — untick it, or take it off that form first.` With several positions on one form: `Senior EI and Junior EI are on the live form “…” — untick them, or take them off that form first.` Positions are named in the Settings → Positions order. | User 2026-12-17; wording: the designer, 2026-12-17 |
| BR-AF-4 | **Make live is refused while a clash remains** (BR-AF-3), and while the form has no position ("Pick who it’s for — at least one position.", as built). Make live stays off. If it's tried anyway (e.g. another form went live meanwhile), the server refuses with the same words and the form stays a draft. Two forms going live with the same position at the same moment can't both succeed. | User 2026-12-17; one position at least: as built |
| BR-AF-5 | **A form with a live version can't take a position another live form holds.** This covers its next-version draft too (positions are per form, BR-AF-8). The server refuses with a 409: `Junior EI is already on the live form “Junior Teacher Appraisal”. Take it off there first.` Nothing changes. | User 2026-12-17 (BR-AF-2); wording: the designer, 2026-12-17 |
| BR-AF-6 | **The picker shows the clash, never hides it.** A position live on another form carries "Live on “⟨form⟩”". On a live form or its next-version draft it's greyed with a lock and can't be ticked. On a form that isn't live it can be ticked, and shows amber when ticked. A ticked chip can always be unticked. | Designer, 2026-12-17; house rule: never hide a choice |
| BR-AF-7 | **A new form isn't saved until Save draft.** A blank new form's header reads "Not saved yet" and its button reads "Discard"; a copy reads "Not saved yet — a copy of “…”" with "Discard copy". Discard leaves without creating anything. Save draft creates the form with its content and positions in one go, so a refused or failed save never leaves a form behind. Once saved, the button is "Delete draft" (confirmed first). | Designer, 2026-12-17; the copy wording and Delete draft: as built |
| BR-AF-8 | **Who it's for is per form**, the same for all its versions. Saving the draft of a live form's next version changes the live form's positions at once. A live form may be left with no position; the list then warns (BR-AF-10). | As built; kept by the user 2026-12-17 (Q3) |
| BR-AF-9 | **A retired form keeps its positions** as the record of who it was for, and never holds them. Ticking that position on another form doesn't take it off the retired form. Retiring a live form frees its positions for other forms at once. A retired form's positions can't be changed (as built). If it gets a new version, the draft starts with those positions, and BR-AF-4 applies at Make live. | User 2026-12-17, on the experts' advice (today the position was taken off the retired form) |
| BR-AF-10 | **The forms list says who each form is for.** **Live:** "Used for ⟨positions⟩"; with none, the amber "Not used by any position yet". **Draft:** "For ⟨positions⟩", plus a separate amber line per clashing live form: "⟨positions⟩ is / are live on “⟨form⟩”"; with none, "No positions picked yet" (muted, no icon). **Retired:** "Not used — was for ⟨positions⟩"; with none, "Not used". | Designer, 2026-12-17 |
| BR-AF-11 | **A form and its versions.** A form has at most one **live** version and at most one **draft** at a time. A live version is never changed: "Edit as new version" opens a draft copy. Making the draft live retires the previous live version. Appraisals keep the version they were made on. Deleting the only draft of a form that was never live also removes its positions. | As built |

## 7. Acceptance criteria
Made-up forms; positions as in Settings → Positions.

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-AF-1 | Given "Junior Teacher Appraisal" (L) is live for Junior EI, when HR adds form D, ticks Junior EI and presses Save draft, then it saves with no error. The list shows D as "For Junior EI" with the amber line "Junior EI is live on “Junior Teacher Appraisal”". | 1, 6, 10 |
| AC-AF-2 | Given drafts D1 and D2, neither ever live, when both tick Assistant EI and save, then both save. | 1 |
| AC-AF-3 | Given AC-AF-1, then D's Basics step shows `Junior EI is on the live form “Junior Teacher Appraisal” — untick it, or take it off that form first.` and Make live is off. When Make live is sent straight to the server, then it's refused with the same words and D stays a draft. With Senior EI and Junior EI both on L, the line reads "Senior EI and Junior EI are on … untick them, or take them off …". When Junior EI is unticked on D, or taken off L, then D can go live. | 3, 4 |
| AC-AF-4 | Given AC-AF-2, when D1 goes live, then D2's Basics step shows the problem naming D1, and D2's Make live is refused. When both are made live at the same moment, then only one succeeds. | 2, 4 |
| AC-AF-5 | Given L is live for Junior EI, when HR opens live form L2 (or its next-version draft), then Junior EI is greyed with a lock and "Live on “Junior Teacher Appraisal”", and can't be ticked. When the change is sent straight to the server, then it's refused (409) with `Junior EI is already on the live form “Junior Teacher Appraisal”. Take it off there first.` and nothing changes. A position ticked on L can be unticked on L; after that, L2 can tick it. | 2, 5, 6 |
| AC-AF-6 | Given a live form for Senior EI and Junior EI, then its list line reads "Used for Senior EI, Junior EI". Given a live form with every position unticked, then it reads "Not used by any position yet" in amber. Given a draft with none, then "No positions picked yet", muted, no icon, and Make live is off with "Pick who it’s for — at least one position." | 4, 8, 10 |
| AC-AF-7 | Given retired form R was for Supervisor, when form E ticks Supervisor and saves (as a draft, or on a live form), then E saves fine, and R still lists it: "Not used — was for Supervisor". Given live form L for Junior EI is retired, then another form can go live with Junior EI, and L reads "Not used — was for Junior EI". A retired form with no positions reads "Not used". | 1, 9, 10 |
| AC-AF-8 | Given HR presses "New form", then the header reads "Not saved yet" and the button reads "Discard". When HR presses Discard, then the list shows and no form was created. When HR picks positions and presses Save draft, then the form is created with them; if the save fails, then no form is left behind. After saving, the button reads "Delete draft". | 7 |

## 8. Data, privacy and audit
- A form's "who it's for" holds positions only, no personal data.
- Changes to forms and their positions aren't logged (as built). Who made a form live isn't recorded.
- Retired forms keep their positions for as long as the form is kept (BR-AF-9).

## 9. Notifications and reports
None. Appraisal schedules on a form keep running while that form is live, even after a position is taken off it (§11).

## 10. Non-functional needs
- Whole-school HR only, as today (Settings → Appraisal forms).
- The server makes every check (BR-AF-4, 5), so two people saving at once can't put one position on two live forms.

## 11. Edge cases
- *A position moves from form A (live) to form B.* HR unticks it on A, then B can tick it or go live. Staff in that position
  keep their **schedules on A**, and the scheduler keeps making A appraisals while A is live. HR removes those schedules and
  adds them on B by hand (Q2; FB-107).
- *Two drafts for the same position.* Both save. The first to go live wins; the other shows the clash (AC-AF-4).
- *A retired form brought back* with "Edit as new version" starts with its kept positions. Any now live elsewhere show as a
  Basics problem (BR-AF-9, 3).
- *The draft of a live form's next version* changes the live form's positions when saved (BR-AF-8). It follows the live
  rules (BR-AF-5, 6), not the draft ones.
- *Duplicate forms made to get round the old error* (Q1): the user deletes them in the app. Nothing is cleaned in the database.
- *The legacy one-score form* has no positions and isn't affected.

## 12. Open questions
| # | Question | Options | Recommendation | Answer (date) |
|---|---|---|---|---|
| 1 | The duplicate forms made to get round the error: clean up in the database, or in the app? | (a) The user deletes them in the app. (b) A one-off database clean-up. | (a) | **(a)**, no database delete (user, 2026-12-17) |
| 2 | When a position moves to another form, do its staff's appraisal schedules move too? | (a) By hand for now; a helper later. (b) Moved by the system on Make live. | (a) | **(a)**; the helper is FB-107 (user, 2026-12-17) |
| 3 | Is who a form is for kept per form or per version? | (a) Per form, all versions (today). (b) Per version. | (a) | **(a)** (user, 2026-12-17) |

## 13. Implementation notes (for developers)
- Design: ADR 0040 (`../decisions/0040-only-live-appraisal-forms-hold-a-position.md`).
- `services/appraisalTemplates.service.ts`: `setFamilyPositions` (refuses only a form with a live version, BR-AF-5; no longer
  deletes a retired form's positions, BR-AF-9); `activateTemplate` (locked clash check, BR-AF-4); `loadTemplate` →
  `problemsByArea.basics` (BR-AF-3); `createTemplate` takes the positions in the same save (BR-AF-7).
- Words: `services/appraisalForms.logic.ts` (`clashProblem`, `clashRefusal`), mirrored in the browser's
  `pages/settings/appraisalForms/formSteps.ts`.
- Frontend: `AppraisalFormsPage.tsx` `FormRow` (BR-AF-10); `AppraisalFormEditPage.tsx` and `PositionChips.tsx` (BR-AF-6, 7).
- Schedules: `services/appraisalSchedules.service.ts` checks the position only when a schedule is **added**; `createRun`
  (`appraisalRuns.service.ts`) doesn't check it (§11).
- Dev data 2026-12-17: one form has a draft (version 9) older than its live version (10), made by an SOP refresh
  (`publishRevision` leaves an open draft alone). Not changed here.

## Change log
| Date | Change |
|---|---|
| 2026-12-17 | Created and Agreed: the user's decision "Only live forms hold", the experts' advice (a retired form keeps its positions, BR-AF-9) and the designer's wording (BR-AF-3, 5, 6, 7, 10). Q1 to Q3 answered. Rule numbers follow the draft the build started from. Backlog FB-107. |
| 2026-12-20 | Status corrected: built in v1.244.0 and in production. No rule changed. |
