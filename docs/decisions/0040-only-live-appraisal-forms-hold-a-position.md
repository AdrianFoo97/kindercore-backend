# 0040. Only a live appraisal form holds a position; a retired form keeps its positions as a record

- **Status:** Accepted (user 2026-12-17); built 2026-12-17 (`18492d8`), in production. Requirement: `requirements/appraisal-forms.md` (Agreed 2026-12-17;
  BR-AF-1 to 11).
- **Recorded:** 2026-12-17

## Context
Who an appraisal form is for is kept per form, not per version. It lives in `AppraisalAssignment` rows (`templateFamilyId`,
`positionId`), so it carries across versions. Only a live form is used: scheduling and a one-off appraisal need a live form
whose positions include the person's (`appraisalSchedules.service.ts`).

The old rule (`setFamilyPositions`, `appraisalTemplates.service.ts`) worked like this:
- A position could be on only one form "still in use", **live or draft**. Ticking a position that another draft had was
  refused with 409 "That position already uses …".
- A position left only on fully retired forms was **deleted from them** when another form took it (the stale-delete).

This broke two ways:
- **A draft blocked other drafts.** With no live appraisal forms at all, the user couldn't save a new form's draft until
  they unticked a position that another draft had ticked. A draft is work in progress and appraises nobody.
- **The stale-delete erased history.** A retired form lost the record of which positions it had been for.

The user chose: only a live form holds a position.

## Decision
- **Only a live form holds a position.** "Live" means a non-legacy template with status `ACTIVE`. A position is on at most
  one live form.
- **A draft-only form may list any position**, including one that a live form holds. Save draft always saves it. A clash is
  shown on the editor's Basics step as a problem (`clashProblems` → `clashProblem`): "X is on the live form “F” — untick it,
  or take it off that form first." That problem stops Make live.
- **Make live refuses while another live form holds one of its positions** (`activateTemplate`, same words in its
  problems). The check is locked, so two forms going live with the same position at once can't both pass:
  - first the positions' `AppraisalAssignment` rows, this form's too, `FOR UPDATE`;
  - then the holding forms' templates, `FOR UPDATE` (not `FOR SHARE`: MariaDB on production has none);
  - always in that order (links, then templates), inside `retryOnDeadlock` (ADR 0021).
- **A form with a live version can't take a position that another live form holds.** Positions are per form, so this covers
  its next draft too.
  - `PUT` of its positions is refused with a 409 and the `clashRefusal` words: "X is already on the live form “F”. Take it
    off there first."
  - In the picker, such a position is shown **disabled, with the reason** (user).
- **A retired form keeps its positions as a record.** `setFamilyPositions` changes only its own form's links. The
  stale-delete is removed. Kept positions hold nothing. If a retired form gets a new version, Make live checks them again
  like any other draft.
- **Deleting a draft is unchanged.** A form that was only ever that draft loses its links.
- **The words are one copy.** The pure `services/appraisalForms.logic.ts` holds `clashGroups` (one group per live form, in
  the position list's order), `clashProblem`, `clashRefusal` and `joinNames`. The browser mirrors the words in
  `pages/settings/appraisalForms/formSteps.ts`, kept in step by a parity test (as `plannerStaff.parity.test.ts` does).
- **No migration.** Any duplicate forms already in the data are deleted by the user in the app (user's choice), not by a
  start-up step.

## Consequences
- Several drafts may list the same position. The first to go live takes it; the others show the clash on Basics until
  someone unticks it, or takes it off the live form.
- Moving a position from one live form to another takes two steps: take it off the old form, then tick it on the new one.
  There is no "move it here" action.
- A retired form's positions are a record only. **Anything that picks a form by position must look only at live forms.**
  Today every reader of `AppraisalAssignment` either needs a live form (scheduling; one-off appraisals through `createRun`,
  `appraisalRuns.service.ts`) or shows the form's own list (the forms list and editor). A new reader must do the same.
- Every Make live and every change to a live form's positions takes row locks on those positions' links. They are small
  and short. *Note (2026-12-17):* `AppraisalAssignment` has no index on `templateFamilyId` yet, so the locked read of a
  form's own links locks the whole table and these writes run one at a time. Correct, but coarser; see `KNOWN-DEBT.md`.

## Alternatives rejected
- **Drafts hold positions too** (the old rule). One unfinished draft blocks every other form, which is the error the user
  hit.
- **Retiring a form releases its positions** (delete its links on retire, or keep the stale-delete). Simple, but the record
  of who a retired form was for is lost. The user chose to keep it.
- **Refuse a draft's clashing position at save time.** It brings back the "can't save my draft" error. The clash belongs at
  Make live.
- **Hide positions held by another live form in the picker.** House rule: never hide a choice. It is shown disabled, with
  the reason.
- **A start-up step that removes existing duplicates.** It would guess which form the school meant. The user deletes them
  in the app.
