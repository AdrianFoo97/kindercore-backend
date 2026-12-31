# 0091. A half-written staff form is kept in memory until the page reloads: one shared draft store, keyed by person, form and record

- **Status:** Accepted 2027-01-01, built (checked in the code 2027-01-01: `utils/formDrafts.ts`, `hooks/useKeptDraft.ts` and
  every form in the table below). Proposed 2026-12-31 (the user: "keep it until refresh"; answer "Every staff app form";
  FB-160). Design by the architect. It generalises 0054 amendment A (the Nominate form's in-memory draft) to every staff app form.
  Requirement: the business analyst's, written in parallel. **The user's answers, the same day:**
  - "Cancel clears it";
  - an edit whose record changed starts from the new version, with one line: "Start from the new version + one line".
  The main session took the architect's recommendations for the rest:
  - a new personal task keeps one draft per tapped day and start time;
  - Suggest a guide and the notice form are included.
  The main session also accepted the designer's spec (2026-12-31):
  - Cancel asks first when something would be lost (`useDiscardConfirm`);
  - a draft-keeping pop-up closes on tapping outside or Escape (`FormModal` has no ✕);
  - the changed line is a shared `StaffNoteBand`.
- **Recorded:** 2026-12-31

## Context
In the staff app, going Back inside the app (or swiping back on an iPhone) from a half-written form loses what was typed.
Only a reload or a closing tab warns first, with the browser's own prompt (`hooks/useWarnOnUnload.ts`). The user wants
the form to come back as it was left, and to be cleared by a refresh.

One form already does this. Nominate (`pages/rewards/requestForm.ts` `saveDraft` / `loadDraft` / `clearDraft`, used by
`RequestPointsPage` and `NominationDetailsPage`) keeps a module-level `Map` per person. It holds the picked `File`
objects. A reload clears it, and so does signing out, because `signOut()` and the 401 auto-sign-out both reload the page
(0054 A). The words or photos may name a child, so nothing goes into browser storage.

The staff app's forms, from the code:

| Form | Where | New / edit | Files |
|---|---|---|---|
| Report an incident | `pages/TeacherReportIncidentPage.tsx` | new | none (names children) |
| Report a facility issue | `pages/facilities/TeacherReportFacilityPage.tsx` | new | `FacilityDraft.files` |
| Request an item | `pages/purchases/TeacherRequestItemPage.tsx` | new, and `…/purchases/:requestId/edit` | `photos`, plus `keptIds` when editing |
| Nominate (two steps) | `pages/rewards/RequestPointsPage.tsx`, `NominationDetailsPage.tsx` | new | `files` (already kept) |
| Use a reward (receipt) | `pages/rewards/UseRewardSheet.tsx` (a sheet) | one per reward | receipt `files` |
| Personal task | `pages/timetable/PersonalTaskSheet.tsx` (a sheet) | new, and per task | none |
| Suggest a guide | `pages/operations/SopProposePage.tsx` (`?app=teacher`) | new, a guide's improvement, a revision | step photos are uploaded on pick (ids) |
| Post or edit a notice (posters) | `pages/staffNotices/NoticeFormPage.tsx` | new, and `…/notices/:noticeId/edit` | `files`, plus `keep` |
| Report a bug | `pages/TeacherReportBugPage.tsx` | new | photos uploaded on pick (URLs) |
| Request a feature | `pages/featureRequests/TeacherRequestFeaturePage.tsx` | new | none |
| Display name (added as built) | `pages/profile/DisplayNameEditor.tsx` | edit, one per person (`recordId` `'mine'`) | none |

These are left out:
- Record training given (`TeacherMyTrainingPage` `RecordTrainingSheet`): one date that starts as today, so nothing is typed.
- Appraisal scoring: it already saves to the server when the person leaves (`pages/appraisals/useKeepDraftOnLeave.ts`).
- Notification settings: each switch saves at once.
- Search and filter boxes: these aren't forms.

## Decision
**One store, frontend only.** `kindercore-frontend/src/utils/formDrafts.ts` is a module-level
`Map<string, { value: unknown; base: string | null }>`.
- It never touches localStorage, sessionStorage or the server, and there is no endpoint.
- Its functions take everything they need as arguments, so they are unit-tested without React:
  - `draftKey({ userId, staffId, form, recordId })`, where `form` is a fixed name per form (`'incident'`, `'facility'`,
    `'purchase'`, `'nominate'`, `'reward-receipt'`, `'personal-task'`, `'guide'`, `'notice'`, `'bug'`, `'feature'`,
    `'display-name'`; the list is the `DraftForm` type) and
    `recordId` is `'new'` for a new one. A new personal task's `recordId` is `new:<dayOfWeek>:<startMinute>`, from the
    slot that was tapped, so only tapping that same day and start time again brings it back;
  - `keepDraft(key, value, base)`;
  - `readDraft<T>(key, base) → { value: T } | { changed: true } | null`;
  - `dropDraft(key)`.
- **Added 2027-01-01, built: the `'training-record'` form,** the staff record's Training section
  (`pages/externalTraining/StaffTrainingSection.tsx`, ADR 0095). It is a staff record section, not a staff app form. It
  uses the same store and the one hook, `useKeptDraft`, so there is one copy.
  - **One draft per person on the record, for one semester at a time.** Saving one semester can change another's Done set
    (a yearly or once-only course), so the section never keeps ticks for two semesters.
  - The value is the ticked course ids. The `base` is `{ semester, doneCourseIds }`, the semester and the Done set the
    page read. If the Done set read later differs, the draft is dropped and the line is shown once, as for any edit draft.
  - **Changing the semester with unsaved ticks asks first:** Save, Discard or Cancel. `ConfirmDialog` gains an optional
    third button for this (`altLabel` / `onAlt` / `altDestructive`).
  - A `keptDraftsOf` lookup (every kept draft of a form, by record id) was briefly added for one draft per semester. It
    has been removed, and the store keeps only the functions above.
- The key holds the signed-in user's id as well as the page's staff id. So even a switch of account without a reload
  could never show one person's draft to another.

**One hook.** `kindercore-frontend/src/hooks/useKeptDraft.ts`: `useKeptDraft(key, value, unsaved, base?) → { settled }`.
- After each change it keeps `value` while `unsaved` is true, and drops it when `unsaved` turns false (the form is back to
  empty, or to the record as it stands).
- `unsaved` is the same boolean each page already gives `useWarnOnUnload` (`hasWork(draft)`, `changed && !locked`, …), so
  one fact drives both.
- `settled()` drops the draft and stops any later keep. Like `useKeepDraftOnLeave`'s `settled`, it is called on a
  successful send, a save, a delete or a post, and on **Cancel**, before navigating or closing. A failed send keeps the
  draft.
- Unmounting keeps the draft. That is the point.

**Reading it back.** A page reads its draft in its `useState` initialiser (new forms), so the first paint is the kept form:
- this is also what lets `useScrollMemory` reach the remembered spot on Back;
- an edit form reads it where it now copies the record in (e.g. `TeacherRequestItemPage`'s `loaded` effect), with that
  record's `base`.

**Edit drafts are tied to the record as it was.** `base` is the record's own version:
- `Notice.version` for a notice;
- `updatedAt` for a purchase request or a guide revision;
- for a personal task (no stamp), the JSON of `draftOf(task)`;
- for the display name, the name as shown. Its line has its own words, `DISPLAY_NAME_CHANGED` in `DisplayNameEditor.tsx`:
  "Your display name was changed since you left it, so your changes weren’t kept."

If the record's base differs when the form opens, or the record can no longer be edited (a purchase no longer
`REQUESTED`), `readDraft` drops the draft and returns `changed`. The form starts from the record **as it is now** and
shows one line (the user's choice; the designer's spec, 2026-12-31):
- **The words.** One copy, `DRAFT_CHANGED` in `hooks/useKeptDraft.ts`: "This was changed since you left it, so your
  changes weren’t kept."
- **Where and how.** It shows in a new shared band, `components/common/StaffNoteBand.tsx`, at the top of the form,
  `role="status"`. It can't be dismissed and stays until the form is left. The line shows only on that opening.
  `TeacherRequestItemPage`'s existing lock band moves onto the same component.
- **A request that is now locked** (no longer `REQUESTED`) gets no second band. The lock band's words become "This request
  has been approved, so it can’t be changed and your changes weren’t kept. Ask your supervisor if something needs to
  change.", and only when a draft was dropped.
- **On the notice form**, the line is hidden while the 409 conflict band or the "deleted" band shows, so two bands never
  stack. The 409-on-save stays as the guard for a change made after the form opened.

**Nominate moves onto the store.**
- `requestForm.ts` keeps its pure `loadDraft` filtering (a colleague or rule no longer offered is dropped).
- It reads and writes through `formDrafts.ts` instead of its own `Map`, so there is one copy.
- `markJustSent` / `isJustSent` stay as they are.

**Files.** `File` objects stay in the draft as picked (0054 A):
- preview URLs are made from the restored `File` when the form mounts and are never kept;
- a file still being prepared (`preparing`) or still uploading isn't kept;
- photos already uploaded on pick (bug report, guide steps) are kept as their URL or id.

**What clears it.**
- A reload, closing the tab or app, signing out (`signOut()` reloads, and so do the 401 handler and `IdleSignOut` through
  it), a successful send, or **Cancel** (the user: "Cancel clears it").
  - Today Cancel is on Use a reward (`UseRewardSheet`), Suggest a guide (`SopProposePage`), the notice form
    (`NoticeFormPage`) and the personal task pop-up.
  - **Cancel asks first only when something would be lost** (designer's spec, accepted by the main session). There is one
    shared hook, `hooks/useDiscardConfirm.tsx`: `useDiscardConfirm()` → `{ askDiscard({ unsaved, savedName, onDiscard }), dialog }`.
    - With `unsaved` false it discards at once, with no dialog.
    - Otherwise it opens `ConfirmDialog` (`destructive`), with **Discard** in red and **Keep editing**:
      - a new form: "Discard what you typed?" / "This can’t be undone.";
      - an edit: "Discard your changes?" / "“⟨saved name⟩” stays as it was.".
    - `onDiscard` is `settled()` followed by closing or navigating. `unsaved` is the same boolean given to `useKeptDraft`.
  - **`components/common/FormModal.tsx`** has no ✕. With a primary button it ignores the background, so today Cancel is
    a form pop-up's only exit. It gains an optional `onCancel`:
    - the Cancel button calls `onCancel ?? onClose`;
    - only when `onCancel` is given, Escape and a press that starts and ends on the background close the pop-up
      through `onClose`, keeping the draft and never asking;
    - without `onCancel`, a form keeps today's rule (the background is ignored).
    So a draft-keeping pop-up has two plain exits: tapping outside (or Escape) puts it aside, and Cancel throws it away.
    No ✕ is added, and no other caller changes.
- Every other in-app way out keeps it and never asks: Back (the app's and the phone's), the tab bar, a link, and, on a
  pop-up that keeps a draft, Escape or tapping outside it.
- Forms with no Cancel (incident, facility, request an item, Nominate, bug, feature) gain no "Clear form". Emptying the
  fields drops the draft.
- A restored form shows no cue that it was restored: no line, tint or toast. Only a dropped draft is mentioned.

**View Staff App (0067).** It is a separate window (`kc-staff-app-<id>`), so it has its own memory and the admin's
main-window drafts never show there.
- The report forms are `OwnAppOnly`, so another person's form never opens there.
- The window is read-only, so it can't send.
- The `userId` in the key covers the rest.

**`useWarnOnUnload` is unchanged.** A reload still loses the draft, so the browser's prompt stays. No "Leave?" dialog is
added for leaving: only Cancel's discard question asks.

## Consequences
- Every form keeps its draft the same way, and a new staff form gets it from one hook. A source-scanning unit test can
  check that each staff page or sheet calling `useWarnOnUnload` also calls `useKeptDraft`.
- It is frontend only: no table, no setting, no endpoint, nothing for the security matrix. Privacy rests on 0054 A's facts,
  and they must stay true:
  - signing out always reloads the page;
  - drafts never go into browser storage.
- Memory: drafts live until a reload. A picked file is a reference to the file on the device, but a shrunk photo is a few
  MB held in memory. There is at most one draft per form per record, so this is accepted.
- Someone else using a device that is still signed in sees the draft, as they would see anything else open in the app.
  This is the same risk as today's Nominate.
- Only values are kept, not "touched" flags or problem lines. A restored form shows its lines afresh.
- Watch:
  - `SopProposePage` (about 20 pieces of state, and a prefill from a source revision): a restored draft must skip the
    prefill. Build it last, as its own slice;
  - the edit forms' load effects must read the draft at the moment they copy the record in, and not after.

## Alternatives rejected
- **sessionStorage / localStorage.** It survives a reload, which the user doesn't want. It can't hold `File` objects. It
  leaves a child's name on a shared tablet after signing out (0054 A).
- **Saving drafts on the server.** It outlives the session, needs tables and access rules, and the user asked for "until
  refresh".
- **Keying by history entry, like `useScrollMemory`.** Opening the form afresh (a new push) would lose the draft. The user
  wants it back on any return.
- **A "Leave without sending?" dialog on Back.** It blocks the person instead of keeping their work. The designer
  preferred keeping (FB-160).
- **Each form keeping its own `Map`, like `requestForm.ts`.** Ten copies of the same rule.
