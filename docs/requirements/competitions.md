# In-house staff competitions with points for the winners — Requirements

> **Non-negotiables**
> - **Staff vote; only whole-school HR and admins confirm the winners and grant the points** (user, 2026-12-30: "staff
>   votes, but only hr/admin grant marks").
> - **Announced on the Notices board and by notification only, no banner on Home** (user, 2026-12-30).
> - **By default one prize, for 1st place.** More places only if switched on in Settings (user, 2026-12-30).
> - **Secret ballot.** Nobody sees who voted for whom; nobody but HR sees the tally before results.
> - Points are granted through the normal grant, so they are logged, correctable and removable like any grant. Points
>   have no cash value (BR-PTS-23).
> - No child appears in a competition photo unless the school's parent-consent policy covers it (BR-PTS-232).

- **Status:** **Draft, recommended defaults; agreed outline 2026-12-30, not built.** No question blocks the build (§12).
- **Owner (business):** HR (whole-school) / the Principal
- **Last updated:** 2026-12-30
- **Related:** `points-rewards.md` (grants, Point history, the Leaderboard, My strengths; BR-PTS-183, 286 to 294),
  `staff-noticeboard.md` (notices, categories, BR-NB-27 photos), backlog FB-151.

## 1. Business context and goal
The user, 2026-12-30: "sometimes, our school might have some inhouse competition e.g. best costume competition. so for the
winner we will give points. i need a function to "announce" and can grant points for that compeititon."

Today, HR would post a notice by hand, count votes on paper or in a chat, then grant each winner points with an "Other
reason". This feature puts all of that in one place: Rewards → Competitions. HR announces a competition and staff vote in
the app. HR then confirms the winners, and publishing the results grants the points and tells everyone.

**Goal:** an in-house competition (best costume, best classroom corner, Teachers' Day games) runs from announcement to
points in one place, fairly and openly.
*Measure:* winners get their points the day results are published, with nothing done by hand.

## 2. Actors
| Actor | What they do |
|---|---|
| Whole-school HR and admins (who keep earning rules, BR-PTS-12) | Create, announce, close voting, confirm winners, publish and take back results, cancel |
| Every current staff member with a staff app account | Reads the announcement, votes, sees the results |
| Admins | Settings → Competitions (how many places can have a prize) |

## 3. Scope
**In:**
- Rewards → Competitions, a separate card.
- Create, announce, vote, close, confirm winners, publish results, take back, cancel.
- The Settings choice of how many places get a prize.

**Out / later:**
- Entering a competition (entrants only).
- Competitions for one branch or department.
- Prizes other than points (vouchers, RM).
- Judges' scores.
- Photos of entries.
- A banner on Home (the user said no).

## 4. User stories
- As HR, I want to announce a competition and let staff vote, so the winner is the staff's choice.
- As HR, I want publishing the results to give the winners their points and tell everyone, so nothing is done twice.
- As a staff member, I want to vote in secret and see who won, so it's fair and fun.

## 5. Use cases
### UC-COMP-1 HR runs a competition
1. Rewards → Competitions → **New competition**:
   - name, description, date, voting close (date and time);
   - the prize points for each place offered (BR-COMP-4);
   - optional core values;
   - an optional cover photo.
   It saves as a **draft**, seen only by HR and admins.
2. **Announce** → the competition is posted on the Notices board, every current staff member is notified, and voting opens.
3. At the close time (or when HR presses **Close voting**), voting stops and HR is notified to confirm the winners.
4. HR sees the tally, confirms the winners (the top of the vote by default) and presses **Publish results**. The winners
   are granted their points, a results notice is posted, every staff member is told the results, and each winner is told
   their points.
- *Alt:* HR picks someone other than the top of the vote → a reason is required.
- *Alt:* HR **takes back** published results, with a reason → the points are removed, the results notice is withdrawn, and the
  winners are told. HR may then publish again.
- *Alt:* HR **cancels** a competition before results, with a reason → those who were told are told it's cancelled.

### UC-COMP-2 A staff member votes
Notice or notification → the competition → picks one colleague → **Vote**. They may change it until voting closes.

## 6. Business rules
| ID | Rule | Source |
|---|---|---|
| BR-COMP-1 | **Where.** Rewards has a separate **Competitions** card. HR and admins manage competitions there; staff open a competition from its notice, its notification or that card. | User 2026-12-30 ("seperte card") |
| BR-COMP-2 | **Who manages.** Only whole-school HR and admins (the people who keep earning rules, BR-PTS-12) create, edit, announce, close, confirm, publish, take back and cancel. The server refuses anyone else. | User 2026-12-30 ("only hr/admin grant marks") |
| BR-COMP-3 | **A competition has:** a name (required, up to 100 characters); a description (required, up to 1,000); the competition date; the voting close (a date and time, Malaysia time, after the announcement); the prize points per place (BR-COMP-4); optional core values from Settings → Company; an optional cover photo (BR-COMP-20). | Outline agreed 2026-12-30; limits: BA default |
| BR-COMP-4 | **Prizes.** By default a competition has **one prize, for 1st place**. **Settings → Competitions** sets how many places can have a prize: **1st only** (default), **up to 2nd**, or **up to 3rd**. Each competition then sets the points for each place offered. Each prize is a whole number of points of 1 or more. Changing the setting affects only competitions not yet published. | User 2026-12-30 ("one prize for the winenrs only, or if best, allow user to set in settings, by default only 1st"); up to 3rd: BA default |
| BR-COMP-5 | **Stages:** **Draft** (HR only) → **Announced** (voting open) → **Voting closed** → **Results published**. From Results published it may be **taken back** (to Voting closed). Before results it may be **cancelled**. Each change is logged: who, when, and the reason where one is needed. | Outline agreed 2026-12-30 |
| BR-COMP-6 | **Announcing** posts a notice on the Notices board to all staff, in the built-in **Competitions** category (HR doesn't pick one), with the name, description, date, close time and prizes, while Settings → Staff notices → **Competitions** is on (`staff-noticeboard.md` BR-NB-109, 117). It notifies every current staff member: "New competition: ⟨name⟩. Vote by ⟨day, time⟩.", whether the switch is on or off. **No banner on Home.** *Changed 2026-12-30: was the Events category, or another HR picks.* | User 2026-12-30 ("notifce board and notification. no banner on home"); Competitions category and switch: user 2026-12-30 (`staff-noticeboard.md` §20: "set it only system only notice", "Competitions") |
| BR-COMP-7 | **Who votes:** every current staff member with a staff app account, HR and admins included. **One vote each** per competition. **Never for yourself.** A vote may be changed or taken back until voting closes. | User 2026-12-30 ("staff votes"); one vote, not for yourself, may change: BA defaults |
| BR-COMP-8 | **Who can be voted for:** every current staff member (has a staff record and hasn't left), except the voter. Entrants-only competitions are a later option. | BA default, not asked |
| BR-COMP-9 | **Secret ballot.** Nobody, HR and admins included, sees who voted for whom. Before results, only HR and admins see the tally (votes per person) and how many have voted. Staff see only whether they've voted and for whom. Results show the winners, never vote counts. | BA default, not asked (fair, and nobody is shown to have few votes) |
| BR-COMP-10 | **The voting window** opens on announcing and closes at the close time, or earlier when HR presses Close voting. HR may move the close time while voting is open. After close, no vote can be cast or changed. | BA default, not asked |
| BR-COMP-11 | **Confirming the winners.** After voting closes, HR sees the tally and the suggested winners: the most votes for 1st, then the next for 2nd and 3rd where offered. **The vote guides; HR confirms.** HR may pick someone else for a place, and must give a reason, which is kept in the log and never shown to staff. | User 2026-12-30 ("only hr/admin grant marks"); a reason for a change: BA default |
| BR-COMP-12 | **Ties.** People with equal votes share the place, and **each gets that place's full prize**. The next place is skipped (two 1sts, then 3rd), as on the Leaderboard (BR-PTS-43). HR may break a tie only with a reason (BR-COMP-11). | BA reading of the user's answer, recorded by the main session; skipping: follows BR-PTS-43 |
| BR-COMP-13 | **No votes at all:** HR may close with **no winner** (it is closed and the results notice says so), or pick winners with a reason. | BA default, not asked |
| BR-COMP-14 | **Publishing grants the points through the normal grant.** Each winner gets one grant: the place's points, the reason "⟨Competition name⟩ · 1st place", the competition's core values, "By" the publisher. It is a **competition award, not under an earning rule**, so no earning rule's limits apply (BR-PTS-220 to 226, 244, 245, 286 to 294). It counts like any grant: balance, "earned", Point history and the Leaderboard. | Outline agreed 2026-12-30 |
| BR-COMP-15 | **Core values count.** A competition award with core values is a **moment** for each value on My strengths, as a grant from an earning rule with that value is (changes `points-rewards.md` BR-PTS-183). With none, it's not a moment. | Outline agreed 2026-12-30 ("optional core values") |
| BR-COMP-16 | **Nobody grants themselves.** If the person publishing is among the winners, publishing is refused with the reason: another HR person or admin must publish. | Follows the no self-grant rule (BR-PTS-99, 248) |
| BR-COMP-17 | **Results.** Publishing posts a results notice on the board (Competitions, under the same switch, BR-COMP-6), naming the winners and their places, and notifies every current staff member: "Results: ⟨name⟩". Each winner is also told: "You won ⟨place⟩ in ⟨name⟩: +⟨N⟩ points." | User 2026-12-30 (notice board and notification) |
| BR-COMP-18 | **Taking back results** needs a reason. The winners' grants are **removed** as any grant is (logged, BR-PTS-36), the results notice is withdrawn, and each winner is told their points were removed. It goes back to Voting closed; the votes are kept; HR may confirm and publish again. Nothing is taken back without HR doing it. | Outline agreed 2026-12-30; as BR-PTS-36, 187 |
| BR-COMP-19 | **Cancelling** (from Draft, Announced or Voting closed) needs a reason, except for a draft. The announcement notice is withdrawn, and if it was announced, every staff member is told it's cancelled. No points are given. | BA default, not asked |
| BR-COMP-20 | **The cover photo** is optional, one image, shown on the competition and its notices. **Children may appear only where the school's parent-consent policy covers photos for internal staff use**, and the form asks the uploader to confirm it, as on points requests (BR-PTS-232) and notices (BR-NB-27). | Follows BR-PTS-232; ⚠ PDPA 2010 (JPDP guidance, to confirm) |
| BR-COMP-21 | **Leavers.** Someone who has left can't vote or be voted for from the day after their Last Working Day. Votes **for** them don't count, and the tally shows why. A vote cast **by** someone who has since left stays counted: it was cast while they were staff. A winner who leaves after publishing keeps the grant, and it lapses with their points (BR-PTS-23). Nobody can be granted after leaving (BR-PTS-50). | BA default, not asked |
| BR-COMP-22 | **Changing a competition.** A draft can be changed freely. Once announced, the name, description, date, close time and cover photo can still change (the notice shows "Edited", BR-NB-20), and so can the prizes until results are published. Its core values can change until results. | BA default, not asked |
| BR-COMP-23 | **Who sees what.** All staff: announced, closed and published competitions, their own vote, and the winners. HR and admins also see drafts, the tally, the log and the reasons. | BA default, not asked |

## 7. Acceptance criteria
| ID | Given / When / Then | Rules |
|---|---|---|
| AC-COMP-1 | Given someone who isn't whole-school HR or an admin, then they see no New competition and the server refuses to create, announce or publish one. Given HR, then a new competition saves as a draft that staff don't see. | 2, 5, 23 |
| AC-COMP-2 | Given Settings → Competitions on "1st only" (the default), then a new competition has one prize, for 1st. Given "up to 3rd", then it asks for points for 1st, 2nd and 3rd. A prize of 0 or "2.5" keeps Save off with the reason. | 4 |
| AC-COMP-3 | Given HR announces "Best costume", then a notice appears on the Notices board in Events for all staff, every current staff member is notified "New competition: Best costume. Vote by ⟨day, time⟩.", Home shows no banner, and voting opens. | 6, 10 |
| AC-COMP-4 | Given voting is open, when Aisyah opens it, then she can pick any current colleague but not herself, and vote once; she can change her vote until close. After close, she can't vote or change it. | 7, 8, 10 |
| AC-COMP-5 | Given votes are in, then HR sees votes per person and how many voted, but never who voted for whom. A staff member sees only their own vote. The results notice names the winners, without counts. | 9, 17 |
| AC-COMP-6 | Given Mei has 9 votes and Ali 7, when voting closes, then HR is notified and Mei is suggested for 1st. When HR picks Ali instead, then a reason is required and kept in the log, not shown to staff. | 10, 11 |
| AC-COMP-7 | Given Mei and Ali tie on 9 with 1st only offered, then both are suggested for 1st, and publishing gives each the full 1st prize. Given places up to 3rd and a tie for 1st, then the next place is 3rd. | 12, 4 |
| AC-COMP-8 | Given HR publishes with Mei as 1st for 50 points and core value Creativity, then Mei is granted 50 points with "Best costume · 1st place", "By" the publisher; her balance, Point history and the Leaderboard include it, and My strengths counts one Creativity moment. Every staff member is notified of the results, and Mei is told "You won 1st place in Best costume: +50 points." No earning rule's limit is checked. | 14, 15, 17 |
| AC-COMP-9 | Given the HR person publishing is a winner, then publishing is refused with the reason; another HR person or an admin can publish. | 16 |
| AC-COMP-10 | Given published results, when HR takes them back with a reason, then each winner's grant is removed and logged, the results notice is withdrawn, each winner is told, and the competition is back at Voting closed with its votes. Without a reason, it can't be taken back. | 18 |
| AC-COMP-11 | Given an announced competition, when HR cancels it with a reason, then the notice is withdrawn, everyone is told it's cancelled, and no points are given. | 19 |
| AC-COMP-12 | Given no votes at all, then HR can close with no winner, and the results notice says there's no winner; or HR can pick a winner with a reason. | 13 |
| AC-COMP-13 | Given a colleague with 5 votes leaves before results, then the tally shows their votes don't count and why, and they can't be chosen. Given a voter leaves after voting, then their vote still counts. | 21 |
| AC-COMP-14 | Given HR adds a cover photo, then the form asks them to confirm that anyone shown agreed and that children appear only where the parent-consent policy covers it; it shows on the competition and its notices. | 20 |
| AC-COMP-15 | Given an announced competition, when HR changes the close time or the description, then the notice shows "Edited" and the new close time applies at once. Given published results, then the prizes can't be changed until they are taken back. | 22, 10 |

## 8. Data, privacy and audit
- **Recorded:** the competition, each stage change (who, when, reason), each vote (voter, candidate, when), the confirmed
  winners and any reason for a change, and the grants (as any grant).
- **Secret ballot:** who voted for whom is stored only to count and to stop double votes. No screen or report shows it,
  for HR and admins included (BR-COMP-9). ⚠ Treat it as personal data under PDPA 2010; keep it only as long as needed
  (recommend: deleted 12 months after results; to confirm with JPDP guidance).
- **Photos:** BR-COMP-20.

## 9. Notifications and reports
| When | Who | Words |
|---|---|---|
| Announced | Every current staff member | "New competition: ⟨name⟩. Vote by ⟨day, time⟩." + notice |
| Voting closed | HR and admins | "Voting closed for ⟨name⟩. Confirm the winners." |
| Results published | Every current staff member; each winner also | "Results: ⟨name⟩" + notice; winner: "You won ⟨place⟩ in ⟨name⟩: +⟨N⟩ points." |
| Taken back | Each winner | "Results for ⟨name⟩ were taken back. Your ⟨N⟩ points were removed." |
| Cancelled | Every staff member who was told | "⟨name⟩ is cancelled." |

## 10. Non-functional needs
- Phone first (390 px) for voting.
- A vote and a publish count once, even if pressed twice or by two HR people at once (as BR-PTS-179).

## 11. Edge cases
| Case | Outcome |
|---|---|
| Two HR people publish at once | The first publishes; the second is told |
| A winner's points corrected later | As any grant (BR-PTS-115); the competition shows the corrected award |
| Only one staff member | They can't vote (not for themselves); HR picks with a reason or closes with no winner |
| Settings changed from up to 3rd to 1st only while a competition is announced | That competition keeps its places; the change applies to new ones |

## 12. Open questions
None needs the user before building. Each BA default above is marked "not asked" and may be changed. Two to mention to the
user when convenient:
1. **Should results show vote counts?** Default: no (BR-COMP-9), so no one is shown with few votes.
2. **Should a competition be for one branch?** Default: the whole school; branches later.

## 13. Implementation notes (for developers)
- Grants: reuse the grant path and log (`points.controller.ts`); a competition award is a grant with no earning rule and its
  own reason, carrying core values (BR-COMP-14, 15). My strengths' moment rule must accept it (BR-PTS-183).
- Notices: shown on the board in a built-in **Competitions** category (ADR 0072's `COMPETITIONS` marker), under the
  Competitions switch (`staff-noticeboard.md` BR-NB-105, 109, 112, 113, 117). *Changed 2026-12-30: was the Events category.*

## Change log
| Date | Change |
|---|---|
| 2026-12-30 | **First version, Draft with recommended defaults.** From the user's request and answers of 2026-12-30 (separate card; one prize for 1st by default, more places in Settings; staff vote, HR / admin confirm and grant; Notices board and notification, no Home banner). BR-COMP-1 to 23, AC-COMP-1 to 15. |
| 2026-12-30 | **The board category is Competitions, with a switch** (user, `staff-noticeboard.md` §20: notice categories become system-only; "Competitions" is one of the switches in Settings → Staff notices). BR-COMP-6 and 17: announcement and results show in the built-in Competitions category, not Events, and HR doesn't pick; off, neither shows on the board, the bells still go. Implementation note updated. |
