# KinderCore — Known debt and gaps

> Maintained by the **`architect` agent**. Real smells in the current code: don't be surprised by them, don't make them
> worse, fix them when you're already in the area (and remove the entry when fixed).

## Debt

### `compensationData` is module-level mutable state
`TeacherCompensationPage.tsx` exports a `compensationData` object that `useCompensationData()` **mutates during render**;
`TeacherPayPage` reads from it — rendering one component mutates state another depends on (race conditions, stale reads,
untestable). **Fix direction:** each consumer owns its state via React Query; kill the module-level object.

### Paired admin / teacher pages drift independently
`TeacherCareerPage` ↔ `TeacherMyCareerPage`; `TeacherCompensationPage` ↔ `TeacherPayPage` — same data, two JSX trees, two
evolution paths. **Fix direction:** one data hook per domain + two thin views (admin desktop / teacher mobile).

### Per-file palettes / inline-style drift
Many pages define their own `const C = { violet: '#7c3aed', … }` with subtle drift. **Fix direction:** one source of truth —
CSS variables in a `tokens.css`, or one TS module everyone imports (see `kindercore-frontend/docs/UI-CONVENTIONS.md` §2).

### Nested component definitions cause subtree remount
Some pages (e.g. `TeacherProfitBonusPoolsPage`) declare child components inside the render function → React remounts the
subtree on every state change. The `kc-stagger` one-shot is a symptom patch. **Fix:** move them to module scope.

### `/teachers/:id/*` serves two audiences
`/teachers/:id` is the admin edit page; `/teachers/:id/home` is the staff app — same prefix, different audiences, kept apart
only by authorisation. **Future:** `/admin/teachers/:id` for editing, `/app/:teacherId/…` for the app. Big refactor — flag
risk before touching call sites.

### `mock: true` flags ship to production
Career readiness ships `supervisorApproval: { approved: false, mock: true }` (and similar on `safety`). **Either** build the
real feature **or** hide the gate when `mock` is true — never ship a visibly fake gate.

### Migrations live in `server.ts`
See decision record 0009 — no migration history, a very long `server.ts`. Revisit if the team or data grows.

### Deleting a planner task leaves blocks that point at it
`DELETE /api/planner/tasks/:id` (`planner.controller.ts` `deleteTask`) removes only the task row. Its blocks stay in the
working week and in saved / published snapshots (`SavedTimetable.blocks`) with a `taskId` that no longer exists (the delete
dialog says so). Those blocks then show as a nameless "Task" (`staffTimetable.logic.ts` falls back to it), and the task rules
in `rules.logic.ts` skip them: no time window or "at most N at once", and they count as work time even if the task was a break.
**Fix direction:** on delete, either take its blocks out of the working week (with Undo) or refuse while it's planned; keep
published snapshots readable (copy the name / colour into the snapshot, or soft-delete tasks).

### Changing a rule's inputs doesn't re-check blocks already placed
Decision 0010 checks every way a block *enters* the week. It doesn't cover changes to the rule inputs afterwards: a teacher's days,
hours, subjects or classes; a class's hours; a subject's length or daily limit; branch hours; a task's windows. Those change on
Edit Teacher, in Settings → Timetable, and now in the Planner's Details menu. Blocks already placed can then break a rule without
being flagged — the editor marks only clashes and missing subject / teacher (`plannerRules.ts` `clashesIn`, `missingIn`). Publish
doesn't re-check either (`publishTimetable`). **Fix:** decided in decision 0011 (flag broken blocks with `blockProblems` on the
server, refuse to publish them); remove this entry when it's built.

### Tools can rename staff and change their branches
`PUT /api/planner/teachers/:id` admits HR or Tools. The controller refuses `HR_ONLY_TEACHER_FIELDS` / `PAY_EDIT_FIELDS` to
callers without HR access to that person. That list includes `employmentType` and working days / hours (`WORK_HOURS_FIELDS`,
decision 0012). Tools can still change `name` and `branchIds` (identity, and where someone works). This waits on the user's
decision in [`requirements/operations-planner.md`](requirements/operations-planner.md) §12. **Fix direction:** once decided, add the
chosen fields to the gated list, with Tools-only security cases.

## Missing features
Moved to the product backlog — [`requirements/BACKLOG.md`](requirements/BACKLOG.md) (owned by the business-analyst).
