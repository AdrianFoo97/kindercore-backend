# 0014. What a teacher may teach is set per branch; "Any" is stored, "Nothing allowed yet" is never confused with it

- **Status:** Accepted 2026-11-30 (FB-14, `requirements/school-lists.md` BR-LIST-16 to 21, 32, 37; the user approved the plan)
- **Recorded:** 2026-11-30

## Context
Today `Teacher` / `PlaceholderTeacher` hold `allowedSubjectIds` and `allowedClassroomIds` as one list each, across every branch,
and **an empty list means "Any"** (`rules.logic.ts` `teacherProblems`). The user decided the choice is per branch, with three
states: "Any", "Only these", and "Nothing allowed yet" (a newly given branch; the last ticked item unassigned or deleted).
Under "empty = Any", removing the last ticked item would silently widen a teacher to every class — the opposite of what the
user asked for (BR-LIST-20).

## Decision
- **Two tables.** `StaffBranchChoice` — one row per (person, branch): `teacherId` or `placeholderTeacherId` (exactly one),
  `branchId`, `subjectsMode` and `classesMode`, each `'any' | 'only'`. `StaffBranchChoiceItem` — (`choiceId`, `kind` =
  `'subject' | 'class'`, `itemId`), one row per ticked item.
- **The third state is derived, never stored, and never means "Any":** a mode is "Nothing allowed yet" when there's **no row**
  for that branch, or the mode is `'only'` with **no items**. Removing items can only narrow. Giving someone a new branch
  creates nothing, so it starts at "Nothing allowed yet" (BR-LIST-21). Taking a branch away deletes its row and items, so
  giving it back starts fresh.
- **One service writes them:** `services/planner/teacherChoices.service.ts`.
  - `setChoices(owner, branchId, { subjects?, classes? })` — the user can only pick `any`, or `only` with at least one item
    that's assigned to that branch.
  - `syncChoicesToBranches(owner, branchIds, tx)` — every path that changes `branchIds` calls it: `updateTeacher`,
    `createTeacher`, `createStaffRecord`, placeholders, branch removal, `ensureBranchIds`.
  - Unassign / delete remove the item's rows.
- **Choices have their own endpoint** (`PUT /api/planner/teachers/:id/choices/:branchId`, and one for placeholders). The general
  teacher save stops taking `allowedSubjectIds` / `allowedClassroomIds` (400 with the reason if sent). So the per-branch rule and
  the move's read-only gate (decision 0015) sit on one route.
- **One copy of the state:** pure `allowedAt(choiceRow, items)` in `schoolLists.logic.ts` gives `any | only(ids) | none`.
  `teacherProblems` refuses a **lesson** at a branch where the state is `none`, with "Nothing allowed at this branch yet: set
  what they may teach." Tasks aren't affected (BR-LIST-37 (4)). The same state feeds Auto-plan (leaves them out, says why) and
  the setup flag (BR-PLAN-40). `GET /api/planner/teachers` sends each full row's `choices` per branch, already resolved.

## Consequences
- "Empty list = any" disappears from the rules. A test pins that no path turns `none` into `any`.
- Every hire, and every branch HR adds, needs a planner to set choices before lessons can be given there. The Planner's warning
  is the hand-off (BR-LIST-37); nobody is notified.
- Tools can still change `branchIds` (`KNOWN-DEBT.md`, "Tools can rename staff…"). With this decision that also wipes the
  choices at a branch taken away. That's one more reason to settle that open question.
- The legacy list columns stay until the clean-up release.

## Alternatives rejected
- **A `'none'` mode value as well.** That's a third stored state to keep in step with "only + no items". Deriving it means
  removals can't forget to flip it.
- **JSON id lists on the choice row.** Unassigning or deleting would have to rewrite JSON on every teacher. Item rows are one
  `DELETE … WHERE kind = ? AND itemId = ?`, and the move re-points them with one `UPDATE`.
- **Keep "empty = Any" and add a per-branch "decided" flag.** The ambiguity that BR-LIST-20 forbids stays in the data.
