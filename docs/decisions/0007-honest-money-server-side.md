# 0007. Pay screens show real money only, worked out on the server

- **Status:** Accepted. One exception proposed: 0031 (the promotion set-aside in My Pay). Amended by 0069 (2026-12-29):
  Finance may publish a month's pool and bonus different from the server's suggestion, with a reason. Staff still see
  only the published amounts.
- **Recorded:** 2026-11-29

## Context
Staff pay is sensitive and must be trusted. Mixing points or game scores into salary screens blurs what is
real money; sending finance data to the browser to compute a share leaks the school's figures.

## Decision
- The staff app's **Pay** area (breakdown, grow my pay, benefits, pools) shows **real RM amounts only** —
  no XP, points or scores on salary numbers. Gamification lives in Rewards / Leaderboard, kept separate.
- Pay figures are **worked out on the server** and sent ready to show (e.g. `GET /teachers/:id/pay-pools`
  rather than the finance summary). A month's profit-sharing pool is shown to staff only once Finance publishes it.
- Every read of pay, finance, appraisal or applicant records is written to the access log.

## Consequences
- Staff can trust the Pay tab; finance data never reaches people who shouldn't see it.
- A new pay view needs a server endpoint, not just a new screen.

## Alternatives rejected
- **Gamified salary display** — undermines trust in the numbers.
- **Send the finance summary and compute in the browser** — exposes school-wide figures.
