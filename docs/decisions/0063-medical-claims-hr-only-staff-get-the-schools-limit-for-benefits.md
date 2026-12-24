# 0063. Medical claims are for HR only; staff get just the school's limit and period, from one signed-in read, for the Benefits & Perks card

- **Status:** Proposed (the user, 2026-12-24: "this should not shown in the staff app. the medical claim record is for hr
  used only"; asked about the Benefits card, "Card uses the medical limit". Design by the architect, 2026-12-24. HR only is
  built on `dev` for 1.268.0, with the card's read). `requirements/medical-claims.md` BR-MED-31, 34 to 36, AC-MED-20.
  **Supersedes 0059 in part:** its "Staff read their own only" and its two bells. Follows 0007 (honest money only).
  **Superseded in part by 0065:** the card shows the person's own limit, used and left, from a self-only read.
  `GET /api/medical-claims/benefit` goes. HR only stays for everything else.
- **Recorded:** 2026-12-24

## Context
0059 let a staff member read their own claims, limit and what's left (`GET /api/teachers/:teacherId/medical-claims` and its
receipt route, `ownTeacher()`). It also rang two bells, `MEDICAL_CLAIM_RECORDED` and `MEDICAL_CLAIM_PAID`. The user then made
claims HR only.

The staff app's Benefits & Perks "Medical benefit" card shows a hard-coded "RM 50 / quarter", locked by an appraisal score
(`medicalQuarterlyAllowance` in `TeacherCompensationPage.tsx`, used by `teacherPay/benefits/benefitsCatalog.ts`). The user
wants it to show the school's limit from Settings → Medical claims. Staff can't read that limit: `GET
/api/medical-claims/settings` is `hrWithPay()`, and the setting is kept off `GET /api/settings`.

## Decision

### HR only (BR-MED-34 to 36)
- The staff routes go: `GET /api/teachers/:teacherId/medical-claims` and `…/:claimId/files/:fileId`. No server reply gives a
  staff member any claim, approved amount, status, receipt, own limit or what's left about themselves.
- No notification is sent about claims. The two kinds are retired (`RETIRED_NOTIFICATION_KINDS` in
  `notifications.logic.ts`). A start-up step in `server.ts` deletes the stored ones and their mutes. It runs again harmlessly
  on every start (0009).
- Holders keep everything under `/api/medical-claims…` (0059, 0061).

### The one thing staff get: the school's limit, as a benefit
- **`GET /api/medical-claims/benefit`** — `authMiddleware` only, so any signed-in person can read it. It is listed in
  `APPROVED_ANY_SIGNED_IN` (`src/tests/securityPolicy.ts`) with a reason naming the HR module: the school's medical benefit,
  a policy figure that is the same for everyone.
- It returns `{ limit: { amountSen, period } | null }` from `readSchoolLimit()` (`medicalClaimLimits.service.ts`, the one
  copy). `null` means not set up, or unreadable (BR-MED-4).
- It never sends an own limit, whether one exists, a claim, a used amount or what's left, or `claimsRecorded`. It reads no
  person, so it takes no `:teacherId` and has no access-log entry (BR-MED-27 is about records of people).
- The frontend reads it under its own key, `['medical-benefit']`. It goes into the card as data and is never kept in
  `benefitRules`. Saving the school's limit (Settings → Medical claims) invalidates the key too.

### The card (BR-MED-31, AC-MED-20)
- `benefitTiers` takes the limit as an input: `medicalLimit: { amountSen, period } | null`. `medicalQuarterlyAllowance`
  leaves `BenefitRules` and `TeacherCompensationPage.tsx`.
- The card shows the amount and period with the medical words already in the app (`senText`, `perPeriod` in
  `pages/medicalClaims/claimWords.ts`), e.g. "Up to RM 200.00 a quarter". It is never locked by an appraisal score, because
  claims don't depend on one. It links to no claims page.
- **No limit saved → no amount.** The card stays and shows no figure (BR-MED-31). The exact words are the designer's. The
  same applies while the read is loading or has failed: never the old RM 50, never a guess.
- The same for every staff member, those with an own limit included (BR-MED-31).

## Consequences
- One small read reaches the staff app, and it carries nothing about any person. The rest of the medical area stays behind
  `teamPay()` / `hrWithPay()`.
- Someone with an own limit sees the school's figure on the card. The user chose this; the words may say it is the school's.
- The legacy pay page (`TeacherCompensationPage.tsx`, otherwise never edited) changes in one place: the constant goes. The
  user agreed to change this card.

## Alternatives rejected
- **Open `GET /api/medical-claims/settings` to everyone.** It also sends `claimsRecorded`, and it is the HR settings page's
  read.
- **Put the limit back on `GET /api/settings`.** 0059 kept it off on purpose: that read sends every key to everyone, and the
  setting has its own write path and history.
- **A `/teachers/:teacherId/…` read with `ownTeacher()`.** The figure isn't the person's, so a person in the path adds a
  check for nothing. HR's compensation page reads the same figure.
- **The person's own limit on the card.** The user asked for the school's limit, and own limits are HR only (BR-MED-34).
