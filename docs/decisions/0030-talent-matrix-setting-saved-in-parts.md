# 0030. Talent matrix setting saved in parts: cut-offs + box names, and one form's tags; merged on the server under a row lock

- **Status:** Accepted (built 2026-12-06, `bbd6b12`, in production; amends how 0028's setting is saved — the stored row, its key, who may
  read / save it and how scores are worked out are unchanged; requirement `requirements/appraisal-analysis.md` Part B)
- **Recorded:** 2026-12-06

## Context
0028 saves the whole Talent matrix setting with one `PUT /api/appraisal-analysis/matrix-setting`, and that PUT refuses until
all nine boxes are named (BR-AA-17, 21). The user (2026-12-06) split Settings → Talent matrix into **two pages**: the
main page keeps the cut-offs, the box names and the list of forms (Section tags) at the bottom, with its own Save for the
cut-offs and names; each form opens **its own page** (that form's sections, Performance / Values / Not counted, weights,
share lines, the one-axis warning) with its own Save. With one all-or-nothing PUT, a new school could not tag a form before
naming the boxes, and a page that saves only part of the setting would have to send the rest from its (possibly stale)
copy.

## Decision
- **Two writes, one read.** `GET /api/appraisal-analysis/matrix-setting` stays the only read (both pages share it).
  - `PUT /api/appraisal-analysis/matrix-setting` — the cut-offs and box names only: `{ performance, values, boxes }`,
    strict (a `sections` key is a 400). Still refused until all nine boxes are named (BR-AA-17, 21).
  - `PUT /api/appraisal-analysis/matrix-setting/forms/:familyId` — one form's tags: `{ tags: { [sectionName]: Axis } }`.
    No box requirement. The form must be one Settings lists (not legacy, has section names), else **404**. The tag names
    must be **exactly** that form's section names (every version's — `formSections`); any missing or extra name is a
    **409** "This form has changed since you opened it." and nothing is saved. So every name is written, `NOT_COUNTED`
    included (BR-AA-14), and a stale page never writes a half set.
  - Both: `authMiddleware`, `wholeSchoolHr()`; both answer with the same body as the GET.
- **The server merges.** Each PUT reads the row, replaces only its part, prunes tags and stamps for forms / names that no
  longer exist (`prunedTo`, through `knownTags`), and writes it back — inside `retryOnDeadlock(() => db.transaction(…))`:
  make sure the row exists (insert on the unique `SystemSetting_key_key`, a no-op if it's there), `SELECT … FOR UPDATE` on
  it, then update. One copy, `changeSetting` (`talentMatrix.service.ts`), called by `saveMatrixGrid` and `saveFormTags`
  with the pure `withGrid` / `withFormTags`. `MatrixSettingError` carries the status (400 / 404 / 409); the 400s have
  plain wording (a key that isn't allowed, a tag that isn't one of the three, a section name over 191 characters).
  The client never sends a part it didn't edit.
- **Who changed what, per part.** The top-level `changedByName` / `changedAt` stamp the cut-offs and box names; a new
  `formChanges: { [familyId]: { changedByName, changedAt } }` stamps each form's tags. Each page shows its own
  "Last changed". Read leniently by `matrixSettingOf`, like the rest of the value.
- **"New" starts once any form's tags are saved** (the BA's ruling on BR-AA-15, 2026-12-06; planned as per form). Until
  then nothing is "new"; after that, on every form, a name with no entry is "New, not counted yet". Saving the cut-offs and
  box names doesn't count. The test is "`formChanges` isn't empty" (`anyTagsSaved`, frontend
  `pages/appraisals/analysis/talentMatrix.ts`).
- **Not set up** depends on two independent facts — all nine names saved, and at least one form in the Form list
  (`matrixFormList`) — so the service always works out the form list and `notSetUpReason(boxes, listedForms)` returns
  `NO_NAMES` (a form is ready, names missing), `NO_FORM_BOTH_AXES` (names saved, no form ready), `NO_NAMES_OR_FORM`
  (neither) or null. A form can be tagged and saved long before the matrix is set up.

## Consequences
- Tagging a form on a new school works before the boxes are named; the matrix still says "not set up" until both are done.
- Two people saving different parts at the same moment both keep their change. Two people saving the **same** part:
  the last save wins, as on other settings pages — no version token (a whole-school setting kept by one or two people).
- A form edited between loading and saving its tags page (a draft version's sections changed) gives a 409 and a reload,
  never a half-written form.
- The two pages share one query key (`MATRIX_SETTING_KEY`); each PUT returns the whole view, put straight into that cache,
  and refreshes the grid (`TALENT_MATRIX_GRID_KEY`). Both pages warn before the tab closes with unsaved changes
  (`hooks/useWarnOnUnload.ts`).
- The parts are separate checks: `parseMatrixGrid` (cut-offs + names; was `parseMatrixSetting`) and the form-tags check.

## Alternatives rejected
- **Keep one PUT and drop the box requirement** — the matrix would accept a half-named grid, against BR-AA-17; and a page
  showing one form would still send every form's tags from its cached copy.
- **One PUT with partial bodies (send only the part you changed)** — one schema with optional parts is harder to read and
  test than two narrow ones, and a missing part would mean "keep" in one place and "clear" in another.
- **`JSON_SET` on the one part in a single UPDATE (no read)** — atomic without a lock, but section names are user text
  inside a JSON path (quotes, dots), the merge and pruning rules would live in SQL, and the row may not exist yet.
- **A version number with 409 on any stale save** — protects the same-part case too, but every save from two tabs would
  fail for the second one; not worth it for this setting.
- **A per-form GET** — the main page needs every form's summary anyway; one small GET keeps both pages instant from cache.
