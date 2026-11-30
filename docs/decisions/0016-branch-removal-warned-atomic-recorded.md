# 0016. Removing a branch: warned first, done in one transaction, recorded append-only

- **Status:** Accepted 2026-11-30 (FB-14, BR-LIST-7 to 9, 24, 25 and `branches.md` BR-BRANCH-11, 13; the user approved the plan)
- **Recorded:** 2026-11-30

## Context
Today a branch is removed by saving the `company_branches` setting through the generic `PATCH /api/settings/:key`. It's
refused while the branch has classes or subjects (`branchesInUse`). The user chose a different flow: warn, then on confirm
- unassign everything;
- end the published timetable (it becomes past);
- cancel a scheduled one;
- delete the working copy and drafts;
- keep past timetables, shown under the branch's name;
- take the branch off every teacher and placeholder, never widening anyone;
- record who did it, when and what went (append-only, admins only).

One Save may also change other branches' opening hours, and both warnings show together (BR-BRANCH-11).

## Decision
- **The branch list gets its own admin endpoints.** The generic settings route refuses `company_branches`.
  - `POST /api/settings/branches/preview` takes the edited list and returns, for each removed branch: what's assigned, its
    timetables by status, and its staff and placeholders (marking anyone for whom it's their only branch). It also returns the
    opening-hours impact (BR-BRANCH-10, through decision 0011's `/impact` logic). One confirmation shows both.
  - `PUT /api/settings/branches` saves. A removal without `confirmRemoval: true` is answered 409 with the same preview.
- **The save is one transaction** in `services/branchRemoval.service.ts`:
  1. write the list;
  2. delete the branch's `SubjectBranch` / `ClassroomBranch` / `PlannerTaskBranch` rows;
  3. published → `past`; scheduled → deleted; drafts deleted; the branch's `ScheduleBlock` rows deleted;
  4. remove the branch from every `branchIds` through `syncChoicesToBranches` (decision 0014), leaving `[]`, never null;
  5. insert a `BranchRemoval` row: branch id and name, who (user id + name at the time), when, and the counts.

  Anything failing rolls it all back.
- **`BranchRemoval` is append-only:** no update or delete endpoint, and no foreign key cascades onto it. It's read by
  `GET /api/settings/branch-removals` (`adminMiddleware`). It's also where a removed branch's name comes from: past timetables
  keep their `branchId`, and one helper, `branchNameOf(id)` (live list, else the removal record), names them.
- **A removed branch's past timetables stay readable, read-only, by Tools and admins** through a snapshot view
  (`GET /api/planner/timetables/:id/view`). Loading one into a working copy is refused, because the branch no longer exists.
  Staff never see past timetables (BR-PLAN-16), so the staff app needs no change.
- **`ensureBranchIds` no longer gives a teacher whose `branchIds` is `[]` a branch.** It still fills `null` (a never-set
  record). Removal writes `[]` (BR-LIST-9).

## Consequences
- Removing a branch is irreversible except from a backup. The warning and the record are the safeguard; there's no undo.
- The removal preview and the save read the same counts (one service), so what was promised is what happens.
- The Company settings page changes its save call. Any script that wrote `company_branches` through the generic route must
  use the new endpoint.

## Alternatives rejected
- **Keep refusing removal until it's empty** (question 8 (a)). The user chose the warning.
- **Close the branch instead** (hidden, reopenable; question 8 (d)). Not chosen.
- **Several requests from the browser** (unassign, then delete drafts, then save). A failure half-way would leave a
  half-removed branch; BR-LIST-25 and the "fully or not at all" need rule it out.
- **Stamp the branch name onto each past `SavedTimetable`.** That's a column and a rewrite. The removal record already
  holds the name.
