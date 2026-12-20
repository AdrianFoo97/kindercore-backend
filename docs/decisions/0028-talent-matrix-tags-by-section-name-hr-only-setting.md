# 0028. Talent matrix: sections tagged by name per form, in one HR-only setting kept off `GET /api/settings`; scores worked out on read

- **Status:** Accepted (built 2026-12-06, `bbd6b12`, in production; requirement `requirements/appraisal-analysis.md` Part B; extended by
  0029 — built 2026-12-06: ticked forms with one place per person per form, a one-month period outside the 12-month window, and legacy appraisals no longer
  counted as "on a form not set up"; how it is **saved** — one PUT for everything, refused until nine names — replaced
  by 0030, built 2026-12-06: cut-offs + names and each form's tags saved separately, merged on the server)
- **Recorded:** 2026-12-06

## Context
HRMS → Appraisal analysis gets a **Talent matrix**: each staff member on a 3 × 3 grid, Values across and Performance up,
from their completed appraisals (user, 2026-12-06: the nine boxes are named in settings with no default names, same name
= one group; Values are scored in the same appraisal form, its sections tagged Performance / Values / Not counted; no
movement arrow). Two questions shape the data:

1. **Where a section's tag lives.** Appraisal forms are versioned: a new version copies the sections (new ids), and only a
   DRAFT can be edited. Completed appraisals point at the exact (often RETIRED) version they were scored on. The matrix
   reads those past appraisals, so a tag must apply to versions that can no longer be edited. The X–Y analysis already
   treated a section NAME as stable across versions (`sectionNames`, first in `appraisalAnalysis.logic.ts`; the X–Y view
   was removed 2026-12-06 and `sectionNames` moved to `talentMatrix.logic.ts`).
2. **Who may read the setting.** `GET /api/settings` is answered to every signed-in user, and staff pages load it. Staff
   also see their own section scores once an appraisal is signed off. Box names, cut-offs and tags in that response would
   let any staff member work out their own box — which the user ruled staff never see.

## Decision
- **One setting row**, `SystemSetting` key `talent_matrix` (`TALENT_MATRIX_SETTING`, `services/talentMatrix.logic.ts`):
  `{ performance: {low, high}, values: {low, high}, boxes: string[9], sections: { [familyId]: { [sectionName]:
  'PERFORMANCE' | 'VALUES' | 'NOT_COUNTED' } }, changedByName, changedAt }`; cut-offs are whole numbers 0–100. Boxes run row by row from the top (high
  Performance), each row from low to high Values; no default names (blank until HR names all nine). `NOT_COUNTED` is
  stored when HR chose it, so a name with **no entry** on an otherwise tagged form is "New, not counted yet". No schema change.
- **Tags are by section name, per form family**, so they reach every version of a form, past and future, without
  editing a version. A section renamed in a new version is a new, untagged name until HR tags it.
- **The setting never goes out on `GET /api/settings` and `PATCH /api/settings/talent_matrix` is refused (403)**, as for
  `secret.*` keys (`settings.controller.ts`). It has its own endpoints: `GET` / `PUT /api/appraisal-analysis/matrix-setting`
  behind `wholeSchoolHr()` (`middlewares/teamAccess.middleware.ts`: admins, or the HR module + `HR_SEE_ALL_STAFF`). The
  `PUT` is the strict zod schema `parseMatrixSetting` (the one copy of the check), refused with the reason, never clamped;
  tags for forms or names that no longer exist are dropped (`knownTags`); saved as an upsert on the key.
- **Scores are worked out on read**, the one way appraisals are scored: `scoreRun` per appraisal (`scoredAppraisals`), then
  an axis score = `weightedSectionTotal` over its scored sections carrying that tag — the same function as the total.
  Only COMPLETED, non-legacy appraisals in the 12 months ending this month (Malaysia), for current staff in the asker's
  `staffScopeFor` scope, never the asker; "latest" looks only inside those 12 months (`countedRows`). Legacy
  appraisals count as "on a form not set up". Scores are rounded to whole numbers (`matrixPoints`) and the band is judged
  on that shown score. The box is worked out on the server and sent.

## Consequences
- No migration; retagging changes every past placement at once (that is the point — it's an analysis view, not a record).
- A renamed section drops out of the axis until re-tagged; the settings page marks it "New, not counted yet". Two
  sections with the same name in one version share their tag.
- A second kept-off key exists besides `secret.*` (today matched by key in `getSettings` / `updateSetting`); any future
  setting staff could use to work out their own appraisal standing goes the same way (`SECURITY.md`).
- Every request re-scores the appraisals in the window. Fine at kindergarten size (staff × 12 months); if it gets slow,
  the next step is stored section scores on completion — not a cache of the matrix.

## Alternatives rejected
- **An `axis` column on `AppraisalSection`** — copied per version, but RETIRED versions (where past appraisals live) can't be
  edited, so history couldn't be tagged without breaking the "only a draft is edited" rule, and changing a tag would need
  a new form version.
- **The generic `PATCH /api/settings/talent_matrix`** — its body schema takes no plain object, and the value would be
  readable by every signed-in user (see Context).
- **A table of its own** — one JSON row doesn't need a table, a migration and a Database Design entry.
- **A separate `matrix-forms` endpoint** — the forms and their section names come with `GET matrix-setting`, one request.
