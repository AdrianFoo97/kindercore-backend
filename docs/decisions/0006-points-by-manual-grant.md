# 0006. Points only by a supervisor's manual grant; three redemption states

- **Status:** Accepted
- **Recorded:** 2026-11-29

## Context
Points and rewards motivate staff. Automatic earning (on a mission, an appraisal score) is easy to game,
hard to explain, and turns every data fix into a points dispute.

## Decision
- Points enter a balance **only** when a supervisor grants them by hand (HR → the person's Points tab).
  "Earning rules" are admin-curated grant *templates*, not triggers — no mission or appraisal hook grants points.
- A redemption moves through exactly three states: `redeemed` (in the teacher's account) → `pending`
  (they applied to use it) → `delivered` (HR delivered / approved — final). No `expired` or `used`.
- A grant refreshes the balance, the ledger and the leaderboard together (React Query keys
  `points-teacher`, `points-tx`, `points-standings`).

## Consequences
- Every point has a person who decided it; disputes are simple.
- Supervisors must actually grant — there's no automatic recognition.

## Alternatives rejected
- **Auto-earn from missions / appraisals** — gameable, opaque, couples points to unrelated data changes.
- **More redemption states** — tracking what happens after delivery isn't the school's business.
