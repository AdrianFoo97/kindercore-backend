# 0096. Pay by position goes to whoever may read school-wide pay; anyone else gets only their own career ladder's, and a staff member with no position gets none

- **Status:** Accepted 2027-01-01 (the user's answers, below; design by the architect).
  - **Built:** `GET /api/salary/positions` and the career page's ladder for other people (backend `70329aa`); the
    level-incentive rows and no ladder pay for someone with no position (on `dev`, not committed, checked 2027-01-01).
  - **The user's answers, 2027-01-01:**
    - Confirmed: staff see the basic salary and pay range only for positions on their own career ladder. Team leads and HR
      without pay access see nobody else's.
    - Level incentives: "Own ladder only". Staff get the level-incentive amounts only for their own career ladder, which
      Grow my pay needs. The whole-school matrix goes only to whoever `seesPayroll`.
    - HR without pay access still sets the offered salary when hiring, as now.
    - A staff member with no position gets no ladder pay at all. This was option (a) of the plan, approved by the main
      session.
  - **Follows:** 0002 (access by roles, never job titles), 0004 (one copy), 0007 (pay worked out on the server).
- **Recorded:** 2027-01-01

## Context
Code review found that pay by position leaked to every signed-in user:
- `GET /api/salary/positions` (any signed-in user) sent each position's `basicSalary`, `payRangeMin` / `payRangeMax` and
  `authRoleId`.
- The career page (`GET /api/teachers/:teacherId/career-page`, `selfOrTeam()`) sent the ladder's pay to anyone its gate let
  in, including a team lead or HR without "See pay & salaries".
- `GET /api/salary/level-incentives` (any signed-in user) sends the whole RM matrix per position and level.

Staff need some of this. My Pay, the career map and Grow my pay show the person's own salary band, the next step's band and
their own level incentives. HR without pay hires people and types the offered salary.

## Decision
1. **Who reads all of it.** Whoever `seesPayroll` (`middlewares/teamAccess.middleware.ts`) gets every position's pay and
   the whole level-incentive matrix: admins, Finance, Analysis, and HR with "See pay & salaries". There is one copy of this
   rule. Nothing checks a job title.
2. **Everyone else gets only their own career ladder's pay:**
   - the positions on `careerLadder(all, heads, positionId)` (`services/orgStructure.logic.ts`) for their own current
     position, with each position's salary and pay range;
   - the level-incentive rows for those positions.

   "Own" means the caller's linked staff record (`req.user.teacherId`). It is never taken from the address or query, so
   nobody can ask for another person's ladder. A team lead or HR without pay who opens someone else's career page gets
   the positions without pay.

   **As built, the level-incentive read adds two positions that may not be on that ladder** (`ownLadderPositionIds`,
   `services/careerLadder.service.ts`), so nobody loses the rows their own pay uses:
   - **their own position itself,** even when it is on no career path (the ladder is then empty);
   - **the position of their career record in effect today** (`careerRecordInEffect`, `services/careerRecord.logic.ts`).
     A move to another department recorded for a later date keeps the rows of the position they are paid on now, as well
     as the new ladder's.

   No staff record, or neither a position nor a record in effect, means none (§3).
3. **No position, no ladder pay.** An account with no staff record gets no salary, pay range or level-incentive amounts.
   Nor does someone with no position, with one difference for level incentives (amended 2027-01-01, the main session
   accepting the rule as built):
   - **Level incentives:** `[]` only when the person has neither a position (`Teacher.positionId`) nor a career record in
     effect today. Someone with no position but a record in effect is paid on that record's position, so they get its
     rows.
   - **The career page** goes by `Teacher.positionId` alone: with no position, `positionWithoutPay`.
4. **The access role a position gives** (`authRoleId`) goes only to whoever `seesPayroll`. It is never sent with one's own
   ladder.
5. **One shaping copy.** Pure `services/positionPay.logic.ts` holds `positionWithoutPay`, `positionWithoutAccessRole` and
   the level-incentive filter `levelIncentivesSeen`. The ladder is read in one place, `careerLadderOf`
   (`services/careerLadder.service.ts`, over `careerLadder`), shared by the career page and the level-incentive read.
   Any new reply that carries positions or level incentives goes through them.
6. **Hiring is the exception.** HR without pay may still set the offered salary for a new hire (Fixed, Hourly, or Formula
   without a shown basic). They never receive the positions' bands or the matrix to do it.

## Consequences
- **Grow my pay, My Pay and the career map work unchanged.** They read only the person's own position and ladder.
- **The hire pop-up (`HireDetailsModal.tsx`) for HR without pay** shows no basic or level line for a Formula offer. That is
  already so, since it gets no `basicSalary`.
- **A staff member with no position** sees a career map without amounts until HR sets their position. As built, the
  career page sends the ladder's pay only when `(the person themselves and they have a position) or seesPayroll`.
- **The staff record (`EditTeacherPage.tsx`) and the hire pop-up for HR without pay** get only the caller's own ladder's
  level-incentive rows. Code review confirmed neither screen then shows a misleading amount or writes incentives back.
- **`securityPolicy.ts`** reasons for `GET /api/salary/positions` and `GET /api/salary/level-incentives` describe this rule.
  `security.positionsPay.test.ts` holds the cases. `careerRecordInEffect` has its own unit test,
  `careerRecord.logic.test.ts`, which includes the rule for two records on the same day.
- **The rule is written once,** in `SECURITY.md` ("A position's pay"). `ARCHITECTURE.md` §4 points at the code.

## Alternatives rejected
- **Put the routes behind `payrollAccess()`, with a self route for staff.** That needs a second endpoint and frontend
  changes, for the same result as shaping one reply per caller.
- **Only the person's own position, not their ladder.** The career map and Grow my pay's promotion card show the next
  step's salary, so the ladder is what the screens need. The user chose "own ladder".
- **Every career-path position when someone has no position,** as the career page did before. That shows a position-less
  staff member the pay of the whole path, which is wider than "own ladder".
- **Take the offered salary out of hiring for HR without pay.** The user chose to keep it.
