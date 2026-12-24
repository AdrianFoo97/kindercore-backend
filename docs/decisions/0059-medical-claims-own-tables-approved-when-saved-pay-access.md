# 0059. Medical claims: own tables in whole sen, the approved amount worked out under the person's lock when a claim is saved, "See pay & salaries" on the holder's staff scope, staff read their own only

- **Status:** Proposed (design by the architect, 2026-12-23; built and committed on `dev` in 1.267.0; BR-MED-30 and 31 not
  built, `KNOWN-DEBT.md`). **Amended by 0061:** the own limit is changed on the staff record's Edit and saved with the
  record, and read from `GET …/staff/:teacherId/limit`. Its own `PUT` goes. **Superseded in part by 0063:** claims are for HR
  only. The staff routes and both bells go, and staff get only the school's limit for the Benefits & Perks card. The requirement is `requirements/medical-claims.md`
  (FB-137, BR-MED-1 to 31, AC-MED-1 to 21), **Agreed 2026-12-23**. The user's answers there: HR records only; one limit with
  an override per staff member; pay up to the limit; paid separately (not payroll); receipt optional; "HR with pay access" —
  claims come with "See pay & salaries" itself (Q6 (a)). Follows 0002 (a function, never a title), 0003, 0004, 0007 (money
  worked out on the server), 0009, 0050 (lock, check, then write) and 0054's private-file pattern.
- **Recorded:** 2026-12-23

## Context
Health information is **sensitive personal data** under the PDPA 2010, and a claim moves money. Nothing in the app holds either
today; the only trace is a hard-coded "Medical benefit RM 50 / quarter" card on Benefits & Perks (BR-MED-31). Staff record rows
(`Teacher`) leave the server in many shapes (`asSeenBy`, planning rows, payroll rows), so a field added there is at risk of
leaking. "See pay & salaries" (`HR_SEE_PAY`) already has a team-scoped gate pair (`teamPay()` / `selfOrTeamPay()`,
`middlewares/teamAccess.middleware.ts`) and a school-wide one (`hrWithPay()`).

## Decision

### Data (own tables; never a `Teacher` column)
- **`MedicalClaim`**: `id` (uuid), `teacherId`, `visitDate` (DATE), `clinic` (≤ 120), `amountSen`, `approvedSen` (INT, whole
  sen), `note` (≤ 500; shown to the person), `paidOn` (DATE) / `paidReference` (≤ 60) / `paidAt` / `paidByUserId` /
  `paidByName`, `recordedAt` / `recordedByUserId` / `recordedByName`, `updatedAt`, `version`. Index (`teacherId`,
  `visitDate`). **The status is worked out, never stored** (`statusOf`): approved 0 = Nothing to pay; paid = Paid; else To pay.
- **`MedicalClaimFile`**: `id` (the stored file name's stem — the id in the download address, `fileStem`), `fileName` (the
  stored name, extension included), `claimId`, `kind`, `mime`, `size`, `name`, `position`, `createdAt`. Optional, up to
  3 per claim, a photo (JPG, PNG, WebP) or a PDF, 10 MB each, in `privateFolder('medical-claims')` through
  `privateUploads.service.ts`; served only by extension-less signed-in routes. Deleting a claim deletes its files after commit.
- **`MedicalClaimLimit`**: a person's own limit — `teacherId` (PK), `amountSen` (0 allowed = not covered). The period is
  always the school's.
- **`MedicalClaimHistory`** (append-only): `id`, `kind` (`RECORDED`, `EDITED`, `PAID`, `NOT_PAID`, `DELETED`, `SCHOOL_LIMIT`,
  `OWN_LIMIT`), `teacherId` (null for the school's limit), `claimId` (no foreign key, so it outlives a deleted claim),
  `before` / `after` (JSON: the claim's or limit's fields, never a file), `reason`, `byUserId`, `byName`, `at`. Written in the
  same transaction as the change.
- **The school's limit** is the setting `medical_claim_limit` = `{ amountSen, period: 'MONTH' | 'QUARTER' | 'YEAR' }`
  (missing = not set up: no claim can be recorded, BR-MED-4). Written only by its own `PUT`, which also writes the history;
  `PATCH /api/settings/medical_claim_limit` is 409, as for `company_core_values`. It is **left off `GET /api/settings`**
  (`settings.controller.ts`); holders read it through the medical-claims settings route and staff get their own limit from
  their own endpoint.

### The one rule (pure `services/medicalClaims.logic.ts`)
- `periodOf(visitDate, period)`: the Malaysian calendar month, quarter or year holding the **visit date** (first / last day,
  label). `limitOf(setting, own)`; `usedIn(claims)` = the sum of `approvedSen` in that period; `leftOf` never below 0;
  `approvedFor(amount, left)` = the smaller; `statusOf(claim)`; `approvalWords` (BR-MED-12's facts as a code, worded by the
  screen).
- `claimProblem(input, facts)`: amount above 0 and at most RM 99,999.99 (whole sen); visit date not after today (Malaysia),
  not before the Join Date, not after the Last Working Day; clinic 1–120; note ≤ 500. `limitProblem`, `paidProblem` (date not in
  the future; reference ≤ 60) likewise. Refused with the reason, never clamped. The browser mirrors the limits and words
  (parity test).

### Saving works out the approved amount, once
- Record and edit run in `lockedTransaction` (0050): the person's `Teacher` row `FOR UPDATE` first, then their claims in the
  period, then `approvedSen = approvedFor(amount, left)` counting **every other** claim in the period, then the write and its
  history row. Two holders saving at once can't both use the same room (BR-MED-14).
- **An approved amount never changes by itself** (BR-MED-13): a later limit, period or own-limit change, or a deleted or
  lowered claim, changes only what is left for claims saved from then on. Saving a claim again works it out again.
- **Editing** is in full (the person excepted) and **deleting** after a confirmation, both only while not paid (409 when paid).
  "Mark as not paid" needs a reason. Edits carry `version`; a stale save is 409.

### Who
- **Holders = HR module + "See pay & salaries", on the holder's staff scope** (BR-MED-20): `teamPay('teacherId')` on every
  per-person route, `hrWithPay()` plus a `staffScopeFor` filter on the list. No new function (Q6 (a)). Admins too.
  `HR_SEE_PAY`'s description names medical claims.
- **Never one's own**, holders and admins included: recording, editing, deleting, marking paid / not paid and an own limit
  are refused (403) by one pure check (`ownClaimRefusal`) before anything else.
- **The school's limit** (`PUT /api/medical-claims/settings`): `hrWithPay()`.
- **Staff** read their own only, under `/api/teachers/:teacherId/medical-claims` — the person only, no admin, manager or HR
  shortcut (HR reads through the HR routes). They get the limit (never whether it is their own), the period and its label,
  used and left, and their claims: visit date, clinic, claimed, approved, the approval code, status, paid date, note and their
  own receipts. Never the reference, who recorded or paid it, the history or a user id.

### Access log, bells and what leaves the server
- Every holder read (list, a person's claims, a receipt) ends with `logSensitiveAccess('MEDICAL')` — a new area, "Medical
  claims". The person's own reads aren't logged.
- Two bell kinds, `MEDICAL_CLAIM_RECORDED` and `MEDICAL_CLAIM_PAID` (mutable, after the commit, to the person only; amounts,
  never the clinic), opening their Medical claims. Edits, deletes and Mark as not paid send none.
- "Who did it" leaves as a name only (SECURITY.md). There is no diagnosis field.

### Not payroll
Paid outside payroll; nothing here touches `payroll.service.ts` or pay totals. Staff reach their claims from the Pay hub's
third row and from the two bells. **Not built:** BR-MED-31 (the Benefits & Perks "Medical benefit" card showing the real limit,
unlocked): that card lives on pages the user said are never to be edited (`TeacherCompensationPage.tsx`,
`pages/teacherPay/benefits/benefitsCatalog.ts`, the legacy Benefits page), so it still shows the hard-coded RM 50 / quarter
(`KNOWN-DEBT.md`).

## Consequences
- What a person was approved stays as it was promised; HR sees why in the history.
- Order matters inside a period: room freed by a deleted claim goes to the next claim saved, not to one already recorded.
- Retention (7 years after the year paid, BR-MED-30) isn't built: no job removes old claims or their receipts
  (`KNOWN-DEBT.md`).
- A school-made role with "See pay & salaries" for a team sees that team's claims (requirement §14.2) — by design.
- Receipt files are private but not encrypted at rest, like every private upload. iPhone HEIC photos are converted to JPEG by
  the picker; a HEIC file sent anyway is refused with the type message.

## Alternatives rejected
- **Work approved amounts out on read by replaying the period.** A limit change would silently change what was approved — and
  may already have been paid.
- **Own limit as a `Teacher` column.** Every staff-row shape would have to drop it.
- **A separate "Medical claims" function.** The user chose claims with pay access (Q6 (a)); it can be split later without
  changing who has it today.
- **Through payroll.** The user chose paid separately.
