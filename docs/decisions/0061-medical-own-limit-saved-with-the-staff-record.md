# 0061. A person's medical claim limit is changed on the staff record's Edit and saved with it in one transaction; it is read from its own small medical route, never from a staff row

- **Status:** Proposed (design by the architect, 2026-12-24, not built). Asked by the user: merge the staff record's Personal
  and Operations into one Edit with one Save, and move the person's own medical claim limit into it. Amends 0059 (where the
  own limit is changed and read; its storage, rules and history are unchanged). Follows 0004, 0050.
- **Recorded:** 2026-12-24

## Context
Today the own limit (`MedicalClaimLimit`, BR-MED-3) has its own switch and Save on the record's Medical claims tab, through
`PUT /api/medical-claims/staff/:teacherId/limit` (`teamPay()`, then `ownClaimRefusal`, then `ownLimitProblem`, then
`saveOwnLimit` under the person's `Teacher` row lock, with an `OWN_LIMIT` history line). The merged Edit saves the record
through `PUT /api/planner/teachers/:id` (`plannerOrHr()`, field rules in `updateTeacher` and `staffRecordAccess.ts`). One
Save must not half-save: the record saved and the limit refused, or the other way round.

The designer proposed putting `medicalOwnLimitSen` on the staff row from `GET /api/planner/teachers`. That route is a list of
everyone, and its pay test (`staffViewOf(req).pay`) lets Finance and Analysis through, who must see no limit (BR-MED-21).
0059 already rejected the own limit on a staff row ("every staff-row shape would have to drop it").

## Decision

### Reading: a small medical route, never a staff row
- **`GET /api/medical-claims/staff/:teacherId/limit`** — `authMiddleware`, `teamPay()`, `logSensitiveAccess('MEDICAL')`.
  Returns `{ schoolLimit: { amountSen, period } | null, ownLimitSen: number | null }` (404 when there's no such staff
  member). It reuses `readSchoolLimit` and `ownLimitOf` (`services/medicalClaimLimits.service.ts`). The Edit page reads it
  only for callers who see pay. It gets the school's limit here too, not from `GET /api/medical-claims/settings`. That route
  is school-wide (`hrWithPay()`) and sends more.
- No staff row (`asSeenBy`, planning rows, payroll rows, the `PUT` reply) ever carries the own limit.

### Writing: one field on the record's PUT, one transaction
- `updateTeacherSchema` takes **`medicalOwnLimitSen`**: whole sen or `null` (= the school's), optional. Left out = not
  touched. `updateTeacher` takes it out of the body **before** any other check, so the field lists and `comparable` never
  see it.
- **If the field is sent at all**, these checks run first, in this order, before anything else is checked or saved:
  1. `ownClaimRefusal` → 403 "You can’t record or change your own medical claims." (admins included).
  2. `payChangeRefusal(req, id)` → 403 with its message. This is a new export from `teamAccess.middleware.ts`, the check
     form of `teamPay()`, built on the same `teamRefusal({ self: false, pay: true })`.
  3. `ownLimitProblem` → 400.
- **Refused even when unchanged.** Other pay fields are refused only when changed (a re-sent equal value passes). That
  would let a caller without pay access test a guess at someone's limit. So a non-holder sending the field is always 403,
  and the whole save is refused (nothing saved, as for other pay fields). The screen sends the field only when a holder
  changed it, and never on the caller's own record.
- **One transaction.** When the field is sent, `updateTeacher` runs the record update and the limit write together in
  `lockedTransaction` (0050). The limit write goes first, because it takes the person's `Teacher` row `FOR UPDATE`, the lock
  claims are saved under. All the other checks (reports to, dates, lunch) run before the transaction, as today. Without the
  field, the save is today's single update.
- **One copy of the write.** `saveOwnLimit`'s body becomes `writeOwnLimit(tx, actor, teacherId, amountSen, now)`. It locks
  the row, compares with the stored value, upserts or deletes, and writes the `OWN_LIMIT` history line. An unchanged value
  writes nothing, so there is no empty history line. It is called only inside `lockedTransaction`. `actorOf` moves from
  `medicalClaims.controller.ts` into `medicalClaimLimits.service.ts` (`medicalActorOf`) so both controllers name the actor
  the same way.
- **The old `PUT /api/medical-claims/staff/:teacherId/limit` is removed**, with `putOwnLimit`, `ownLimitSchema`,
  `saveOwnLimit` and the frontend's `saveOwnLimit`. Then there is one way to change a limit. Its tests move to the record's
  PUT.

### Unchanged
- No version or 409. Neither the staff record nor the own limit has one today: the last save wins, under the row lock. A
  claim saved at the same moment uses one limit or the other. Sending the field only when it was changed keeps an untouched
  limit from overwriting another holder's change.
- The access log records reads only (BR-MED-27). The new GET logs; the PUT doesn't (the history line records the change).
- No bell. BR-MED-25 rings only for Recorded and Paid.
- The `PUT` reply stays the staff row as `asSeenBy` shapes it. After a save that sent the field, the screen calls
  `invalidateMedical(qc)` (staff have no medical reads, ADR 0063).

## Consequences
- One Save, all or nothing. One way to change a limit, and the rule isn't written out twice: `ownClaimRefusal`,
  `teamRefusal`, `ownLimitProblem` and `writeOwnLimit` each exist once.
- Someone with the HR module, "See pay & salaries" and the person in scope may now change a limit through a route whose
  gate is `plannerOrHr()`. The check is in the controller, so the security tests must exercise the field itself, not just
  the gate.
- Opening Edit as a holder writes one `MEDICAL` access-log line (the GET), as opening the Medical claims tab does.

## Alternatives rejected
- **`medicalOwnLimitSen` on the staff row from `GET /api/planner/teachers`.** Finance and Analysis would get it (BR-MED-21).
  It would go out for everyone on every list read, and every row shape would have to drop it (0059).
- **Two calls from the page (record PUT, then limit PUT).** A refused or failed second call leaves half a save.
- **Ignore the field from a caller without pay access.** A silent drop looks like a save that worked. Refusing matches the
  other pay fields.
- **Keep the old limit endpoint.** No screen would use it, and it would be a second door for the same rule.
