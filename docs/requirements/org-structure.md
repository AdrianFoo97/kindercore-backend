# Organisational structure (positions and who they report to) — Requirements

- **Status:** Built (v1.226.1), on production since 2026-12-08 (v1.233.1). BR-ORG-1 to 11 are all as built. Agreed by the main session on the user's
  "yes" to "a department without a head can report straight into Management"; the edge cases (§12 Q1 to 5) were decided
  with the analyst's recommendation and the user may revise them. §12 Q6 and Q7 stay open (not needed for this build).
- **Owner (business):** Principal / admin
- **Last updated:** 2026-12-08

## 1. Business context and goal
Settings → Positions sets who each position reports to. That line suggests each staff member's manager, and a person's
manager decides their **team** (`decisions/0003`), so it controls who can see and act on whose appraisals, training,
points and timetables.

Not every department has a head. A small support team (e.g. an admin and a kindergarten helper, both at the same rank) is
often managed directly by the Principal. Today a position in a department with no head can only report to "Nobody — top of
its line", so the team floats loose on the chart and can't be attached to Management. **Goal:** a department with no head
can be attached straight to Management, without giving up the rules that keep departments with a head tidy.

## 2. Actors
| Actor | What they do here |
|---|---|
| Admin | Sets each position's department, rank and "Reports to"; sets a department's head; marks departments as Management (as built) |
| HR (for the staff they look after) | Sets a staff member's own "Reports to" on their staff record (BR-ORG-11) |

## 3. Scope
**In:** the rules for a position's "Reports to" (Settings → Positions), including the new rule for departments with no head.
**Out / later:** a warning when setting a department's head would leave lines needing change (§12 Q2, later). Positions with
no department (§12 Q1). Career path and appraisal rules, which follow the lines and aren't changed here.

## 4. User stories
- As an admin, I want a department with no head to report straight into Management, so that the chart shows who manages
  the support team and the right managers see those staff.

## 5. Use cases
### UC-ORG-1 Attach a department with no head to Management
Actor: admin · Preconditions: the department has no head; at least one department is marked Management.
1. The admin opens a position in that department in Settings → Positions and opens "Reports to".
2. The choices are: Nobody, any higher-ranked position in the same department, and every position in a Management
   department (other than its own).
3. The admin picks a Management position (e.g. Principal) and saves. The chart shows the position under it.
**Alternative:** the admin picks a position in a non-Management department → it can't be picked (shown greyed, see
"How the choices are shown"); if sent anyway, it's refused with the reason (BR-ORG-6).

**How the choices are shown (as built, v1.226.1)** — the same for every position, head or not:
1. "Reports to" choices are **grouped by department**: the position's own department first, then the other departments in
   the order set in Settings (a department not in that order goes last).
2. A department the position can't report into at all is one **greyed group** labelled "<Department> · not Management".
3. A position that would make a loop is a **greyed choice** inside its group, marked "(already reports to this line)".
4. A position that isn't the head, in a department **with** a head, sees a last greyed line: "Only the head, <Head>,
   reports outside <Department>".
5. The position's edit page help text explains the same rules.

## 6. Business rules
| ID | Rule | Source |
|---|---|---|
| BR-ORG-1 | In a department **with a head**, every position other than the head reports to a **higher-ranked** position in its **own** department. | As built |
| BR-ORG-2 | A department's **head** reports to a position in **another** department, or to nobody (top of the organisation). Once any department is marked Management, only to a position in a Management department. No rank check. | As built |
| BR-ORG-3 | In a department **with no head**, any of its positions may report to **nobody**. | As built |
| BR-ORG-4 | A position never reports to itself, to a position that no longer exists, or in a loop (to a position that already reports to it, directly or further up). | As built |
| BR-ORG-5 | A saved "Reports to" that breaks these rules (e.g. set before a rule existed, or the department or head changed since) is shown as **needs changing**. It's never changed by itself, and the admin fixes it by picking again. | As built |
| BR-ORG-6 | In a department **with no head**, each of its positions may also report to a position in **another department marked Management**. It still may not report to a position in another department that isn't Management. | User 2026-12-02 |
| BR-ORG-7 | If **no department is marked Management**, a position in a department with no head may report to a position in **any other department**. This is the same fallback heads have (BR-ORG-2). | Decided 2026-12-02, analyst's recommendation (§12 Q5) |
| BR-ORG-8 | A position in a department with no head that reports to **another department** (BR-ORG-6, 7) has **no rank check**, the same as a head. Within its own department it still reports only to a higher-ranked position (BR-ORG-1's rank rule). | Decided 2026-12-02 (§12 Q2) |
| BR-ORG-9 | Each position in a department with no head chooses on its own: some may report into Management, some to a higher-ranked position in the department, some to nobody. | Decided 2026-12-02 (§12 Q3) |
| BR-ORG-10 | When a head is later **set** for that department, its other positions that report outside the department show **needs changing** (BR-ORG-1, 5) until the admin points them within the department (usually to the new head). Setting the head isn't refused, and nothing changes by itself. The head's own line into Management stays valid (BR-ORG-2). | Decided 2026-12-02 (§12 Q1) |
| BR-ORG-11 | A **person's** "Reports to" (staff record) is someone in a position above theirs in their position's line. If their position has no line yet: someone higher-ranked in their own department, or anyone in a Management department. Only staff in a Management department may report to nobody. **Unchanged by this change:** a support-team position reporting to the Principal means its staff report to someone holding Principal (or above). **Changed 2026-12-04 (built v1.232.0):** a person with **no position** may report to any current staff member (`staff-records.md` BR-STAFF-13); the person's manager is also asked when they're added (BR-STAFF-4 to 18). | As built; no change (§12 Q4). No-position case: user 2026-12-04 |

## 7. Acceptance criteria
Example: Management (marked Management; head Principal, rank 6); Academic (head Supervisor, rank 4; Junior EI, rank 2);
Support Team (no head; Admin rank 0, Helper rank 0, Clerk rank 1).

| ID | Given / When / Then | Rules |
|---|---|---|
| AC-ORG-1 | Given Support Team has no head, when the admin opens Admin's "Reports to", then the choices include Nobody and Principal, and don't include Supervisor or Junior EI. Saving Principal succeeds and the chart shows Admin under Principal. | 3, 6 |
| AC-ORG-2 | Given the same, when Admin is sent to report to Supervisor (a non-Management department) by any route, then it's refused with a reason naming Management, and nothing changes. | 6 |
| AC-ORG-3 | Given no department is marked Management, when the admin opens Admin's "Reports to", then positions in every other department are offered (e.g. Supervisor, Principal) and saving one succeeds. | 7 |
| AC-ORG-4 | Given a Management position ranked lower than or equal to Clerk, when Clerk is set to report to it, then it's accepted (no rank check across departments). | 8 |
| AC-ORG-5 | Given Support Team has no head, when Helper is set to report to Clerk (higher rank, same department) and Clerk to Principal, then both save. Helper reporting to Admin (same rank) is refused for rank. | 8, 9 |
| AC-ORG-6 | Given Admin reports to Principal, when Clerk is made Support Team's head, then the save succeeds; Admin shows "needs changing" and its saved line isn't changed; Clerk's own line to Principal is valid. Pointing Admin to Clerk clears the flag. | 5, 10 |
| AC-ORG-7 | Given Admin reports to Principal, when Principal is set to report to Admin, then it's refused and nothing changes. If **no** department is marked Management, the reason given is the loop (Admin shows greyed "(already reports to this line)"). While Management is marked, the head rule refuses it first (Admin isn't in a Management department, BR-ORG-2), so that reason is given instead. | 2, 4 |
| AC-ORG-8 | Given Support Team's positions saved as reporting to Principal before this change (shown "needs changing" today), when the change ships, then they show as valid with no action. | 5, 6 |
| AC-ORG-9 | Given Admin reports to Principal, when HR sets an Admin staff member's "Reports to", then only people holding Principal are accepted (the line above Admin); "nobody" is refused. | 11 |
| AC-ORG-10 | Given Academic has a head, when Junior EI is sent to report to Principal, then it's still refused (only the head reports outside a department with a head). | 1 |

## 8. Data, privacy and audit
No new data. The line feeds who sees whose HR records (`decisions/0003`); a support-team position attached to the Principal
puts its staff in the Principal's team once their own "Reports to" is set. No new log.

## 10. Non-functional needs
The same rules apply on the screen and on the server, by every route (one copy of the rule, `decisions/0004`).

## 11. Edge cases
- **A Management department with no head:** its positions may report to a position in *another* Management department
  (BR-ORG-6), or within their own department to a higher rank. "Another" — never across to itself as if it were outside.
- **A Management department unmarked later:** positions in a headless department reporting into it show "needs changing"
  (BR-ORG-5), unless no department is marked Management any more, when BR-ORG-7 makes them valid again.
- **The head is cleared again:** lines into Management become valid again; nothing changes by itself.
- **Same-rank positions in a headless department** (e.g. Admin and Helper both rank 0): neither can report to the other;
  both can go to Management or nobody.

## 12. Open questions
| # | Question | Options | Recommendation | Answer (date) |
|---|---|---|---|---|
| 1 | A head is set later: should positions already reporting into Management stay valid, or need changing? | Need changing · stay valid | **Need changing** (today's behaviour). A department with a head is meant to go through its head; otherwise the head isn't the gateway and the team view is split. Nothing breaks: the people's own "Reports to" stays valid while the position line is fixed. | Decided 2026-12-02 → BR-ORG-10 (user may revise) |
| 2 | Must a headless position reporting into Management be outranked by the Management position? | Rank check · none | **None**, the same as heads (BR-ORG-2). Rank is compared within a department; across departments it adds a rule that blocks nothing real and confuses. | Decided 2026-12-02 → BR-ORG-8 |
| 3 | Can positions in one headless department mix (one to Management, one within)? | Allow · all the same way | **Allow.** It's how a small team with a senior member really works; the within-department rank rule still applies. | Decided 2026-12-02 → BR-ORG-9 |
| 4 | Does a person's "Reports to" need changing? | Change · no change | **No change.** It follows the position's line, so it works as soon as the position points into Management. | Decided 2026-12-02 → BR-ORG-11 |
| 5 | No department marked Management: fallback? | Any other department · only nobody | **Any other department**, the same fallback heads have, so a school still setting up isn't stuck. | Decided 2026-12-02 → BR-ORG-7 |
| 6 | **For the user:** a position with **no department** today can only report to nobody (or a higher-ranked position also with no department). Treat it like a headless department? **Also (code review, v1.226.1):** with **no department marked Management**, a position in a headless department may report to a position that has **no department** (the "any other department" fallback, BR-ORG-7, counts "no department" as another department), the same as heads today (BR-ORG-2). Should a position with no department be a valid target? | Yes · no, leave | Leave it out of this change; a position should be given a department. Raise only if it comes up. Decide both halves together. | Open |
| 7 | **For the user (later):** when setting a department's head would leave positions needing change, warn and list them before saving? | Warn · no | Warn (not block). Small; can follow later. | Open |

## 13. Implementation notes (for developers)
- Rule: `reportingProblem()` in `kindercore-backend/src/services/orgStructure.logic.ts` and its twin in
  `kindercore-frontend/src/pages/settings/orgStructure.ts` (`reportsToOptions`, `reportingIssue`). As built (v1.226.1) a
  non-head in a department with a head is refused outside its department; a non-head in a headless department may go
  across departments with no rank check (BR-ORG-6 to 8), refused only when Management is marked and the target isn't in it
  ("A department without a head reports within itself or to a position in a Management department."). The check is
  skipped when `management.size === 0` (BR-ORG-7; see §12 Q6).
- Server checks: `setPositionReportsTo` and the position upsert in `controllers/salary.controller.ts` (call
  `reportingProblem`). Department head save doesn't re-check lines (BR-ORG-10 relies on that).
- Greyed-out choices with a reason: `blockedChoices` (formerly `blockedHeadChoices`) covers heads **and** positions in a
  department with no head (reasons "not Management" / "already reports to this line"). The page
  (`kindercore-frontend/src/pages/settings/PositionsPage.tsx`) renders `reportsToGroups` — the department groups, shut
  groups and greyed loops described under UC-ORG-1, plus the "Only the head …" hint line.
- `personReportsToProblem` needs no change (BR-ORG-11). Career path (`careerLadder`) for a headless department climbs from
  its highest-ranked on-path position and then follows that position's line, so it now continues into Management when that
  position reports there.
- Dev data had the support team's positions pointing at the Principal (shown "needs changing" before v1.226.1); AC-ORG-8.

## Change log
| Date | Change |
|---|---|
| 2026-12-02 | First version: as-built reporting rules (BR-ORG-1 to 5, 11) and the new rule that a department with no head can report into Management (BR-ORG-6 to 10), with edge cases decided. |
| 2026-12-02 | As built (v1.226.1; frontend 29ee39e, backend 54552e9): status Built; BR-ORG-6 to 10 built. Added how the "Reports to" choices are shown (grouped by department, greyed "not Management" groups, greyed loops, "Only the head …" line, edit-page help). AC-ORG-7 reworded: the loop reason shows only when no department is marked Management; otherwise the head rule refuses first. §12 Q6 extended with the reviewer's finding (no Management marked → a headless position may report to a position with no department). Implementation notes: `blockedChoices` / `reportsToGroups` replace the heads-only `blockedHeadChoices`. |
| 2026-12-08 | Released to production (v1.233.1). BR-ORG-11's no-position case is built (v1.232.0, `staff-records.md` BR-STAFF-13). |
