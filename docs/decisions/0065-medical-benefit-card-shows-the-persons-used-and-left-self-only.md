# 0065. The Medical benefit card shows the person's own limit, used and left this period, from a self-only read; no claim rows

- **Status:** Proposed (the user, 2026-12-24: "here should show their utilization. e.g. this quarter already use how
  much"; asked what staff should see, "Used + left, their limit". Design by the architect, not built; builds after 1.268.0).
  **Supersedes 0063 in part:** the card's "school's limit only" and its any-signed-in read. 0063's HR only stays for
  everything else: no claims page, no claim rows, no bells. Follows 0059 (one way to work out used and left), 0007.
  **Superseded in part by 0067** (2026-12-28): an admin's View Staff App window reads the person's card, read-only and
  logged, despite "no admin shortcut". Everywhere else the self-only read stands.
- **Recorded:** 2026-12-24

## Context
0063 gave staff only the school's limit and period, through `GET /api/medical-claims/benefit` (any signed-in, `{ limit }`),
built in 1.268.0. The user now wants the card to say what the person has used, e.g. "RM 120.00 used of RM 500.00 this
quarter · RM 380.00 left". That figure is about one person's health claims, so it is that person's sensitive data, not a
policy figure.

HR's figures for one person already exist: `figuresOf` in `services/medicalClaimsRead.service.ts`. It applies the limit
(own, else the school's) through `limitOf`, uses the current period of the Malaysian day (`periodOf`), adds the approved
amounts of claims with a visit date in that period (`usedIn`), and never goes below 0 (`leftOf`).

## Decision
- **`GET /api/teachers/:teacherId/medical-benefit`** — `authMiddleware`, `ownTeacher()`. Only the person themselves can
  read it: no admin, manager or HR shortcut (HR reads the person through `/api/medical-claims/staff/:teacherId`).
- **Reply:**
  - `{ benefit: null }` while no school limit is saved.
  - Otherwise `{ benefit: { period, label, from, to, limitSen, usedSen, leftSen } }` for the current period.
    `label` is e.g. "October to December 2026"; `from` and `to` are the period's first and last days.
  - It never sends claim rows, a count, amounts claimed, statuses, receipts, an own limit, or whether the limit is the
    school's or their own.
  - `usedSen` counts the **approved** amount of every claim with a visit date in the period, whether paid or still to pay.
    This is the same figure HR sees.
- **One copy of the sums.** A new `currentFigures(teacherId, now)` in `medicalClaimsRead.service.ts` reads the school's
  limit, the own limit and only that period's approved amounts. It calls `figuresOf`, which gains `from` and `to` and is
  reused, not copied. `personMedicalClaims` keeps using `figuresOf` too.
- **Access log:** none. Only the person can call it, and BR-MED-27 logs reads by someone *other than* the staff member.
  `logSensitiveAccess` skips own reads anyway, so a call to it would never write. The route's comment says why.
- **`GET /api/medical-claims/benefit` goes**, with `getBenefit` and its `APPROVED_ANY_SIGNED_IN` entry in
  `src/tests/securityPolicy.ts`. No screen would use it. `ownTeacher()` is a "who" gate, so the new route needs no list
  entry.
- **Frontend:**
  - The key is `['medical-benefit', teacherId]`, on the `ON_RETURN` tier (HR changes it from another device).
  - Saving the school's limit, a claim or an own limit in the same browser also invalidates `['medical-benefit']`.
  - The card's words are the designer's. The money uses `senText` / `perPeriod`.
  - It is never locked by appraisal and links to no claims page.
  - With `benefit: null`, or while loading, or on an error, it shows no amount.
- **HR's compensation page** (`TeacherCompensationPage.tsx`, `/teachers/:id/compensation`, HR with "See pay & salaries")
  draws the same card for another person, so it can't use the self-only read. It reads `current` from
  `GET /api/medical-claims/staff/:teacherId` (`teamPay()`, logged `MEDICAL`), the record's existing read. Someone without
  that person in scope gets 403 there, and the card then shows no amount.

## Consequences
- Health-related figures about a person reach the staff app again, only theirs and only three sums. The rest of HR only
  stands.
- One more self route in the medical area. `security.accessRules` and `security.httpMatrix` list it, allowed for the person
  only.
- The figures can change without the person doing anything (HR records or edits a claim, or changes a limit). The card shows
  them as of its last read.

## Alternatives rejected
- **Keep `/api/medical-claims/benefit` and answer for the signed-in person.** A person's data on a route with no person in
  it, behind no "who" gate, is easy to widen by mistake. The `/teachers/:teacherId/…` pattern with `ownTeacher()` is how
  every other private figure is read.
- **Bring back the old staff claims read** (`/teachers/:teacherId/medical-claims`). It sends claim rows, which the user took
  out of the staff app.
- **Work out used and left in the browser.** It would need the claims, and it would be a second copy of the sums.
