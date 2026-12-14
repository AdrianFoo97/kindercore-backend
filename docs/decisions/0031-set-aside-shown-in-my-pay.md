# 0031. My Pay shows one kind of money that isn't pay yet: the promotion set-aside

- **Status:** Proposed (`requirements/promotion-set-aside.md`, not built). An exception to 0007, which otherwise stands.
- **Recorded:** 2026-12-08

## Context
0007 says the Pay area shows real RM only, so staff can trust every number there. A promotion set-aside is RM worked out
each month for someone waiting for a higher position. It's paid only if they're promoted, and lost if they resign or are
dismissed for misconduct. The BA recommended not showing it to staff. The user decided that staff see it every month in My Pay
(2026-12-08, BR-PSA-22).

The law is unsettled: an amount shown monthly and then taken away may be treated as wages earned (requirement §14).

## Decision
- **My Pay may show a person's own promotion set-aside**, and no other money that isn't pay yet. A second exception needs its
  own record.
- **It's kept apart from pay:**
  - The condition is always on screen with the amount, with no tap (BR-PSA-35).
  - It's never added to Total Monthly Pay or any other pay figure, and it's never called pay, salary or wages. Only an
    instalment HR has marked Paid is called paid (BR-PSA-37).
  - Only months that have ended are shown, plus the part month of a spell of waiting that has ended (0032). Nothing is forecast,
    and nothing counts down or warns of losing it.
- **It has its own endpoint, for the person themselves only.** It never sends HR's reasons or who else is waiting. It doesn't
  go through `compensationData` or the salary endpoints, so it can't reach a pay total by accident.
- **It's off until an employment adviser has checked the written terms, the My Pay wording and the rule that unpaid
  instalments are lost.** A system setting, `promotion_set_aside_on`, is off when missing, and only an admin can change it.
  While it's off, the server refuses to start a set-aside, so no one has one to see.

0007's other rules apply unchanged: worked out on the server, sent ready to show, other people's looks logged.

## Consequences
- The Pay area holds one figure a person may never receive. The wording carries that, so a change to it is a business and
  legal change, not a copy tweak.
- The switch is per database: on for dev and test, off on production until the user turns it on.

## Alternatives rejected
- **Don't show it to staff** (the BA's recommendation). The user wants people to see it building up.
- **Show it only once it's being paid.** The same objection.
- **Add it to the pay breakdown.** It would read as pay, in law as well as to the person.
- **An environment variable instead of a setting.** It can't be turned on by accident from a screen, but it needs a hosting
  change and a way to tell the browser. Starting is already refused on the server, and only an admin can change the setting.
