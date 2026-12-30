# 0076. Guide categories are opened to positions; the server filters every guide and category read

- **Status:** Accepted 2026-12-31: built on `dev` 2026-12-30, not yet committed or released (the main session, with the user's go-ahead to decide overnight). Was Proposed (user 2026-12-30: HR picks the positions per category; a guide shows if any of its categories is open;
  guide managers and admins see everything; a guide given to someone for training stays readable; no positions by default.
  Answered the same day: uncategorised guides open to all; guide manager = "Approve How-To Guide changes" + admins;
  "All positions" is its own choice that includes later positions; HR's guide pickers are filtered like everyone else's.
  Design by the architect; built 2026-12-30, not yet committed when this line was written). Supersedes 0068 in part (its consequence
  "a school can't hide guides from some staff"); 0068's gate `guidesReader()` is unchanged.
- **Recorded:** 2026-12-30

## Context
Every signed-in user reads every how-to guide (0068). The school wants some guides only for some staff, for example
a Principal's guide that teachers should not see. Guides are already filed under categories (`SopCategory`, many per
guide through `SopTemplateCategory`), managed in Settings → How-to guides → Categories. Today the browser gets the whole
library (`GET /sop-templates`) and every guide's steps (`GET /sop-steps`), so hiding in the browser would hide nothing.

## Decision
- **Data:** two parts.
  - `SopCategory.allPositions` (boolean, NOT NULL, default false). True = open to every position, now and later. The
    rows below are then ignored, but kept.
  - A join table `SopCategoryPosition` for "some positions" (`id` varchar 36, `categoryId` varchar 36, `positionId`
    varchar 10, `createdAt`; unique `(categoryId, positionId)`, index on `positionId`). A row means "this position may
    see the category". No foreign keys, like `SopTemplateCategory`.
  - The migration adds the column (default false) and creates the table with no rows. So the 3 existing categories,
    and every new one, start as some positions with none: closed to staff until HR picks.
  - Deleting a position (`deletePosition`) deletes its rows; soft-deleting a category leaves them.
- **Written with the category:**
  - `POST /sop-categories` and `PATCH /sop-categories/:id` accept an optional `allPositions` (boolean) and an optional
    `positionIds` (at most 50, each ≤ 10 characters, unknown ids 400 via `unknownPositionIds`).
  - When `positionIds` is present the rows are replaced, in the same transaction as the category.
  - Same gate as today: `requireView('OPERATION_SOP_APPROVE')`.
- **The positions for the Settings picker:** `GET /sop-categories/positions`, `requireView('OPERATION_SOP_APPROVE')`.
  - It returns `[{ positionId, name, departmentId, departmentName }]` in `sortOrder`, then `positionId` order. Nothing
    else: no pay, title weight or levels.
  - Settings → How-to guides is open to guide managers, not admins only, so `GET /salary/positions` (whole rows, pay
    included) must not be used there.
- **One copy of the rule:**
  - pure `services/guideAccess.logic.ts`: what a viewer may see of a guide, given the guide's live category ids;
  - `services/guideAccess.service.ts`:
    - `isGuideManager(user)`: admin, or holds `OPERATION_SOP_APPROVE`. The Operation module alone doesn't count. It
      replaces the three copies in `sop-revisions.controller.ts`.
    - `guideAccessOf(user)`: `{ all: true }` or `{ all: false, categoryIds }`. The categories open now are those with
      `allPositions`, plus those with a row for the person's position, read live from `Teacher.positionId`.
    - `inTrainingOn(user, guideId)`: trainee or trainer on any `SopObservation` of that guide, at any status.
  - Every endpoint below asks these; none works it out itself.
- **What a non-manager gets:**
  - A guide is visible when **any** of its live categories is open to them. It carries only the open categories.
  - A guide with **no** live category is open to every reader (a soft-deleted category does not count).
  - No position, or no staff record = no category is open, `allPositions` ones included. They see uncategorised
    guides only.
  - Position changes take effect on the next request, because nothing is stored per person.
- **Pickers are filtered too:** HR assigning training (`SopObservationNewPage`) and the appraisal scoring-form guide
  picker read the same filtered `GET /sop-templates` and `GET /sop-steps`. There is no wider read for assigning.
- **Training exception:** a trainee or trainer on an observation of the guide may still read that one guide, its steps,
  poster and step photos (`mayReadGuide`). The guide still stays out of their list, search, favourites and suggestions.
  - **No suggestion on a training-only guide** (the user, 2026-12-30: "No, keep it hidden"). The page shows no Suggest an
    improvement button when `trainingOnly` is true, and `POST /sop-revisions` answers 404 "How-To Guide not found", as for
    a hidden guide (it checks `visibleGuideIds`, never `mayReadGuide`). `requirements/how-to-guides.md` BR-GUIDE-16 and
    AC-GUIDE-25 match.
- **Endpoints:**
  - **Lists filtered:** `GET /sop-templates`, `GET /sop-categories` (`allPositions` / `positionIds` only for managers) and
    `GET /sop-favorites` (rows are kept, so a favourite comes back when its category reopens).
  - **Single reads give 404, the same as a missing guide:** `GET /sop-templates/:id`, `GET /sop-steps?sopTemplateId=` and
    `GET /sop-templates/:id/poster/image/:imageId`.
    - `GET /sop-templates/:id` is new. It returns the guide with `trainingOnly`.
    - Its gate is `authMiddleware` only, listed in `APPROVED_ANY_SIGNED_IN` (`src/tests/securityPolicy.ts`). The handler
      decides, through `readableGuide`.
    - It doesn't use `guidesReader()`: `security.accessRules` allows that gate only on the three favourites routes.
  - **Writes checked:**
    - `PUT /sop-favorites/:id`: 404 when the guide is not visible.
    - `POST /sop-revisions`: a hidden `sopTemplateId` gives 404, even in training.
    - `POST /sop-revisions/:id/resubmit`: the same category check as `POST /sop-revisions`.
    - **The category check** (both routes) is `suggestionCategories` in `sop-revisions.controller.ts`, over pure
      `closedCategoryIds` / `withClosedKept` in `guideAccess.logic.ts`:
      - A category id closed to the suggester gives 400. The exception is one the existing guide already has: the form
        kept it, the suggester didn't pick it, so it is accepted.
      - For an existing guide, its closed categories are added back to what is filed. Approving the suggestion keeps
        them, because the suggester can neither see nor remove them (BR-GUIDE-15).
      - Managers may use any category.
- **Left to the screen (on purpose):**
  - **A repeated category name** is caught only by the Settings pop-up (`pages/settings/sopCategories.ts`). The server
    doesn't check names.
  - **A step's link to another guide** (`linkedTemplateId`) in a suggestion isn't checked against what the suggester can
    see. The picker lists only guides they can see, and a reader never sees a link to a guide hidden from them (see
    Consequences).
- **Managers and admins** (`isGuideManager`) get everything, unchanged. View Staff App (0067) answers as the person.
- **Not filtered (on purpose):**
  - `GET /sop-steps/images/:id`: not checked, by design. The ids are unguessable and only reach someone who could read the
    step, and the steps read is checked. `requirements/how-to-guides.md` AC-GUIDE-7 was aligned to say so.
  - The proposer's own revisions (their own text).
  - Observations and scoring forms already saved with a guide: these HR reads are gated by HR. Only the pickers above
    are filtered.
  - `GET /sop-sections`: names only.

## Consequences
- A school can hide guides by position without a deploy. On release, every guide that has a category disappears from
  staff until HR opens its categories. Uncategorised guides stay open to everyone.
- A category now limits who sees a guide as well as labelling it: putting an open guide into a closed category hides it.
  The Settings screen must say who can see each category ("All positions", the names, or "No one yet").
- HR without "Approve How-To Guide changes" can only assign training on, or build a scoring form from, guides they
  can see. A scoring form already holding a guide the editor can't see must keep it and say so. It must never drop
  the guide silently.
- The guide pages read one guide (`['sop-template', id]`). They no longer find it in the list, so a training guide works
  and a hidden one shows "This guide isn't available".
- A step can still point at a guide the reader can't see. The page already shows only links it can resolve, so the
  title doesn't leak.
- Access by position is configured data, like appraisal stage positions (0040). It is not a job title in code, so 0002 holds.

## Alternatives rejected
- **Filter in the browser:** the whole library, steps included, would still reach everyone.
- **A position list on each guide:** many guides, one choice repeated; categories already group them.
- **A "Read category X" function on access roles:** a function per category would grow without limit. The user asked
  for positions.
- **"All positions" saved as every position's row:** a position added later would be left out. The user wants it
  included.
- **A wider read for HR's pickers:** the user chose to filter them like everyone else's.
- **All categories closed means hidden, even with none:** the user's rule, read literally. It would hide every
  uncategorised guide on release (17 of 21 on local dev).
