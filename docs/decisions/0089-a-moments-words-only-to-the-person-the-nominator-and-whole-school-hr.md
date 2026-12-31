# 0089. A moment's nominator words go only to the person (as 0080 allows), the nominator, and whole-school HR and admins

- **Status:** Accepted 2026-12-31 (the user, answering the security review: "Only HR and the person"; then "Leave Staff
  points as is"). Being built on `dev` (Builder4). Requirement `requirements/points-rewards.md` BR-PTS-371 (BR-PTS-356,
  357 and AC-PTS-401 changed; AC-PTS-423 to 425). **Supersedes 0080 in part:** the line "managers in the line … already
  see this note on Staff points, so for them nothing new is shown", and with it `mayReadMomentNote` returning true for
  every reader who isn't the owner. Everything else in 0080 stands: who may open a moment, the files, `receiverSeesNote`.
- **Recorded:** 2026-12-31

## Context
0080 let whoever may read a person's moments (`strengthsReader()`: those above them in Reports-to, whole-school HR,
admins, and the person) open a nominated moment's sheet. Every reader except the person got the nominator's words,
because those readers already see grant notes on Staff points (BR-PTS-91). The security review raised this as a
privacy question: a line manager outside HR reads what a colleague wrote about someone on their team. The user chose
that on moments only the person and HR (with admins) read the words, plus the nominator's own words back to them.
Staff points stays as it is, by the user's choice.

## Decision
- **One pure rule, `mayReadMomentNote`** (`services/strengths.logic.ts`), now takes
  `{ isOwner, selfRequested, receiverSeesNote, isNominator, seesWholeSchool }`:
  - the person: their own self-nomination, or a colleague's sent with `receiverSeesNote` (0080, unchanged);
  - anyone else: only the nominator (`suggestedByUserId` equals the reader's user id) or whole-school HR / an admin
    (`isWholeSchoolHr(req)`: an admin role, or the HR module with the see-all-staff view).
- **`momentFor`** (`strengths.service.ts`) sends `note: null` otherwise. The sheet still opens with the activity, the
  day, "Nominated by" (or self-nominated) and the files. Nothing in the reply says words were held back.
- **Unchanged:** the route and its gate (`GET /teachers/:teacherId/strengths/moments/:momentId`, `strengthsReader()`),
  the files rule (`grantFileFor`, 0054), the list (`momentsFor` never carries a note), Point history, and Staff points
  (BR-PTS-91: those above the person still read every grant note there, nominations included).

## Consequences
- The same words are hidden from a non-HR line manager on Moments but shown to them on Staff points. The user chose
  this knowingly (requirement Q52, answered "Leave Staff points as is" on 2026-12-31). So a later change to Staff points
  is a new decision, not a bug fix.
- The nominator counts as a reader only where `strengthsReader()` already lets them open the moment (e.g. they are
  above the person). This record never widens who opens a moment.
- Tests: the pure rule's cases (owner, nominator, whole-school HR, admin, a line manager outside HR), and an
  integration case where the line manager's reply has `note: null` while HR's carries the words (AC-PTS-423).

## Alternatives rejected
- **Hide the words on Staff points too** (Q52 (b), the BA's recommendation). The user chose to leave Staff points as it is.
- **Drop the line manager from moments altogether.** BR-PTS-357 keeps them as viewers: only the words are private.
