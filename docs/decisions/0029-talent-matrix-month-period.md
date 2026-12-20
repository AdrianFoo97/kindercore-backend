# 0029. Talent matrix: ticked forms, one place per person per form, and a one-month period; the server lists the forms and months and resolves what is shown

- **Status:** Accepted (built 2026-12-06, `bbd6b12`, in production; extends 0028 and replaces its "legacy appraisals count as on a form
  not set up" rule; requirement `requirements/appraisal-analysis.md` BR-AA-50 to 53 and 55 to 60)
- **Recorded:** 2026-12-06

## Context
The Talent matrix (0028) placed everyone from all set-up forms together, for "Latest appraisal" or the "12-month average".
The user then decided (2026-12-06): (1) a period can also be one month — a person's COMPLETED appraisals for exactly that
month, any month back; (2) the viewer ticks one or more appraisal forms (families), no "All", the first listed form by
default; (3) forms are never averaged together — someone appraised on two ticked forms is placed once per form. The page has
one Period dropdown ("Latest appraisal", "12-month average", then a "One month" group, newest first) and a Form pill; its
address holds `period` (absent = latest, `year`, or `2026-11`) and `forms`. A form or month in the address that can't be
used must be ignored the same way every time, never an error (BR-AA-53, 58) — without the browser repeating server rules.

## Decision
- **API = the page's words:** `GET /api/appraisal-analysis/matrix?forms=<familyId>,<familyId>&period=latest|year|YYYY-MM`.
  Same route and chain as today (`authMiddleware`, `requireModule(HR)`, `logSensitiveAccess('APPRAISALS')`). One pure check,
  `parseMatrixQuery` in `talentMatrix.logic.ts`, reads the query and **drops what it can't use instead of refusing it** (the
  values come from the page address): a `period` of none of the three shapes (month 01–12) reads as latest; form ids over
  36 characters, and any past the first 50, are dropped. Only a value that isn't a single string (e.g. a repeated
  parameter) is a 400. Inside, a month is a `YearMonth` (0–11); on the wire it is always `'YYYY-MM'` (`monthParam`,
  `periodParam`).
- **The server lists what can be picked and resolves what is shown**, in this order, echoing each:
  - `formList: {familyId, name, retired}[]` — forms set up for the matrix (`setUpForms`): those with a live version first,
    then retired ones with a completed appraisal, each A–Z; the same for every viewer (BR-AA-57). `forms` = the asked ids
    that are listed, in list order; none left → the first listed. *Amended 2026-12-06, before release (the user):* the
    viewer may untick every form — `forms=` exactly empty = none ticked, an empty grid with no points and no not-placed
    list; `forms` absent, or only unusable ids, = the first listed (`resolveForms`). The page writes `forms=none` in its own
    address.
  - `months: string[]` (`'YYYY-MM'`) — newest first, every month up to this one (Malaysia time) with a COMPLETED appraisal
    on **any ticked form** for current staff in the asker's `staffScopeFor` scope, never the asker; no limit back; not
    narrowed by the page's filters. `period` is echoed as `'latest' | 'year' | 'YYYY-MM'`: latest / year as asked; a month
    that isn't listed falls back to **latest** (BR-AA-53).
  - No endpoint and no query key of their own.
- **One place per person per ticked form.** Points are keyed by teacher + form family and carry `familyId`; each is worked
  out from that form's appraisals only (every version), for the period. Box counts count points. Legacy appraisals never
  enter: they aren't on a set-up form.
- **The period range is one pure function**, `periodRange`, used by the service's SQL and by `countedRows`: latest / year = 0028's 12
  months ending this month; a month = that month only, filed under `periodYear` / `periodMonth` (a quarterly or yearly
  appraisal under its first month only, BR-AA-51).
- **Who is listed (not placed, staff filter) = people on the ticked forms:** current, in scope, not the asker, with an
  `AppraisalSchedule` row whose `templateFamilyId` is ticked (a stopped schedule is deleted, so a row = active) or any
  appraisal, any status, on a ticked form. Not placed = such a person with no point: `NOT_SCORED` if they have a completed
  appraisal on a ticked form in the period, otherwise `NOT_APPRAISED`. `FORM_NOT_SET_UP` goes. For a month, someone whose
  join date (`Teacher.createdAt`, Malaysia month) is after it and who has no appraisal for it is left out (BR-AA-55) — the
  pure `countsForPeriod` in `talentMatrix.logic.ts`.
- **`selfExcluded`** ("You aren't included on your own matrix") is true only when the viewer would otherwise be on it:
  current staff in their own scope **and** on the ticked forms (BR-AA-36 with BR-AA-60). The `onForms` check is asked about
  the viewer too, but only that yes / no is kept; the viewer is taken out before the result is used for anything else.
- **One appraisal per person, form and month** is already the rule (`createRun`, `appraisalRuns.service.ts`, 409 on a second
  for the same family), so a point never has a same-month tie; should two ever exist, `matrixPoints` averages them.

## Consequences
- One scope pass feeds the grid, the not-placed list, the staff filter and the month list.
- A person on two ticked forms is two points (two boxes, two list rows); counts are of places, not people. Nothing is ever
  averaged across forms, so a change of form never blends two scoring schemes.
- A stale address form or month costs one extra fetch: the page rewrites the address to the echoed `forms` / `period`.
- The family-level "one per month" is enforced in `createRun`, not by the database: the unique index
  `Appraisal_teacher_period_uq` is per form **version** (`templateId`). Fine for the matrix (it averages if it happens).
- "Live" means the family has an ACTIVE version — not the latest version's status (`formSections` reports the latest, which
  is DRAFT while a new version is being edited).
- Past months are seen through today's staff, scope, branches, positions and tags (BR-AA-55). HRMS → Appraisals lists a
  quarterly / yearly appraisal under every month it covers (`periodCovers`); the matrix uses only its first month (BR-AA-51).

## Alternatives rejected
- **`?period=month&month=YYYY-MM`** — two parameters that can disagree, and a mapping between the page address and the API.
- **Separate endpoints for the forms or months** — a second scope rule to keep in step, and requests the page must wait on.
- **400 for an unknown form or an unlisted / future month** — an error for a stale link (against BR-AA-53, 58) unless the
  browser repeated the server's Malaysia "this month" and scope rules.
- **400 for a malformed period or an over-long form id** (as first planned) — a hand-edited or damaged address would show an
  error instead of the matrix; dropping it and echoing what was shown puts the address right (changed at review, 2026-12-06).
- **One place per person, averaged across the ticked forms** — the user ruled forms are never mixed.
- **Every in-scope person in the not-placed list, whatever their form** — picking the teachers' form would count every cook
  and admin as "not appraised".
- **Month limited to the last 12 months** — rules out "this December beside last December" (BR-AA-52).
