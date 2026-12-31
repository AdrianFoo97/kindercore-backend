# Keeping a half-written staff app form — Requirements

- **Status:** **Agreed 2026-12-31, not built** (was backlog FB-160). The architect plans it as an app-wide pattern.
- **Owner (business):** the school's owner
- **Last updated:** 2026-12-31

> **Non-negotiables**
> - **What someone typed is never lost by going Back inside the app.** They come back to the form as they left it.
> - **A draft lives only in the app's memory.** It is never saved on the phone or on the server, so a half-written incident
>   report, which may name a child, is stored nowhere. A refresh, closing the app or signing out clears it.
> - **A draft is never sent by itself**, and never carried into another person's app.

## 1. Business context and goal
Staff fill in short forms on their phones between classes: an incident, a broken tap, an item to buy, a nomination. Today,
going Back inside the app, or swiping back on an iPhone, from a half-written form loses everything typed. Only a reload or
closing the tab warns, with the browser's own prompt. Found by the designer reviewing the staff report forms, 2026-12-31. A
lost incident report has to be written again while the details are fresh; a teacher who gives up leaves an incident
unrecorded (child safety, `DOMAIN.md`).

The user, 2026-12-31: Back returns to where you left a page ("Everywhere"), and for forms **"keep it until refresh"**, for
**"Every staff app form"**. The designer prefers keeping the draft to a "leave?" dialog.

**Goal:** staff can step away from a form inside the app and come back to it as they left it, without anything about it being
stored.

## 2. Actors
| Actor | What they do here |
|---|---|
| Staff member, in their own staff app | Fills in a form, leaves it by Back or another way inside the app, comes back to it |
| An admin in View Staff App (ADR 0067) | Sees a staff member's app; never sees or gets that person's drafts (BR-DRAFT-9) |

## 3. Scope
**In:** every form in the staff app (BR-DRAFT-1).

**Out / later:**
- The admin desktop's forms (their own rules; e.g. the appraisal form's existing keep-on-leave).
- Search boxes, filters and switches that save at once: they aren't forms.
- Keeping a draft after a refresh, after closing the app, or on another device: never, by the user's choice.
- Server-side drafts that already exist (a notice poster's "Save draft", `staff-noticeboard.md`) are unchanged.

## 4. User stories
- As a staff member, I want to check something on another screen while writing a report and come back to what I wrote, so
  that I don't have to type it again.
- As the school, I want a half-written incident report never to be stored on a phone, so that a child's details aren't left
  on a device.

## 5. Use cases
### UC-DRAFT-1 Leave a form and come back
Actor: staff member · Preconditions: a staff app form with something typed or picked.
1. They leave it by Back, an iPhone swipe back, the tab bar, a link or a notification.
2. They go back to the same form (by Back, or by opening it again the usual way).
3. The form shows what they typed and picked, on the step they were on. Its checks run again (BR-DRAFT-7).
4. They send it. The draft is cleared (BR-DRAFT-5).

Alternative flows:
- **They refresh, close the app or sign out:** the draft is gone; the form opens empty. On a refresh or close with something
  typed, the browser's own warning shows first, as today (BR-DRAFT-4).
- **The send fails:** everything stays as it was, and the draft is kept (BR-DRAFT-5).
- **They press the form's Cancel:** with something typed it first asks to discard; Discard clears the draft, Keep editing goes back to the form (BR-DRAFT-6).

## 6. Business rules
| ID | Rule | Source |
|---|---|---|
| BR-DRAFT-1 | **Every staff app form keeps a draft.** Today (checked in the code 2026-12-31): **Report an incident**; **Report a facility issue**; **Request an item** (a new request, and editing one); **Nominate**, both steps (who and the activity; what they did and the evidence); **Personal task** (add or edit, on Timetable); **Suggest a guide** (a new guide, or an edit to a guide, every step); **Post or edit a staff notice** (for notice posters, in the staff app); **Report a bug** and **Request a feature** (Settings); **Use a reward** (the day and the note; and a receipt reward's receipt, `points-rewards.md` §6.23, once built); **the name others see** (My Profile). A form added later keeps a draft too. | **User (2026-12-31): "Every staff app form"**; the list: from the code |
| BR-DRAFT-2 | **Leaving keeps it; coming back restores it.** Leaving a form with anything typed or picked, by **any way inside the app** (the Back button, an iPhone swipe back, the tab bar, a link, a notification, a pop-up form closed by tapping outside it or by Escape), keeps it. *Pop-up forms have no ✕* (the designer, 2026-12-31): their only discarding exit is Cancel (BR-DRAFT-6). Going back to **the same form** shows everything as left: text, choices, the colleague and activity picked, the date, the step it was on, and files already added. A pop-up form isn't reopened by itself; opening it again for the same item (or a new one, for a new personal task) shows what was typed. **No "leave?" dialog** asks first. | **User (2026-12-31): "keep it until refresh"**; no dialog: the designer (2026-12-31), the user's choice; pop-ups: the designer (2026-12-31) |
| BR-DRAFT-3 | **One draft per form, per item.** A new incident report keeps one draft; editing a request keeps one for that request. *Added 2026-12-31 (the main session):* a **new personal task** keeps **one draft per day and start time tapped** on the timetable (tapping Monday 10:00 and Wednesday 14:00 gives two); editing a task keeps one for that task. A form opened for **a different item or person** than its draft (e.g. Nominate opened on another colleague, or another request's edit) starts as it would without a draft, and that draft is dropped: two drafts are never mixed. | BA default, not asked (no silent mixing; house rule: never change what someone typed silently); personal tasks: main session 2026-12-31 |
| BR-DRAFT-4 | **Only in the app's memory, until a refresh.** A draft is kept only while the app stays open. It is **never saved on the phone** (no browser storage) **and never sent to the server** because of the draft. A **refresh**, **closing the app or the tab**, the phone closing the app in the background, or a **new app version loading** clears every draft. The browser's own warning on a refresh or close with something typed stays as today. | **User (2026-12-31): "keep it until refresh"**; never on the phone: main session (2026-12-31), closing the PDPA point (an incident draft may name a child) |
| BR-DRAFT-5 | **Sent or saved: cleared.** Once a form is sent or saved successfully, its draft is cleared, so opening the form again starts empty (or from the saved item, for an edit). A send that fails or is refused keeps everything as it was, with the reason. | Main session (2026-12-31) |
| BR-DRAFT-6 | **Cancel is the only exit that discards, and it asks first.** A form's or pop-up's **Cancel**, with something typed or picked, first asks **"Discard what you typed?"** (a new item) or **"Discard your changes?"** (an edit), with **Discard** and **Keep editing**. Discard clears the draft and closes; Keep editing returns to the form as it was. With nothing typed, Cancel closes at once. Back, the tab bar, tapping outside a pop-up and Escape never discard (BR-DRAFT-2). | **User (2026-12-31): "Cancel clears it"**; the question, its words and the other exits: the designer (2026-12-31) |
| BR-DRAFT-7 | **Checked again on return, never sent by itself.** A restored form runs the checks it runs on opening and on each change: an activity switched off, a colleague who has left, a limit reached, a file taken down, a request already decided or locked, a required file missing. It shows the usual reason and keeps Send off; it never changes what was typed (house rule). A draft for an item that can no longer be edited (e.g. a request already approved) isn't shown over it: the form opens as it would, and that draft is dropped. *A locked purchase request* says so in its lock band: **"This request has been approved, so it can’t be changed and your changes weren’t kept. Ask your supervisor if something needs to change."** (the designer, 2026-12-31). | BA default, not asked; house rules (say why; never change a typed value silently) |
| BR-DRAFT-11 | **Changed by someone else meanwhile: start from the new version.** When an edit form's record (e.g. a purchase request, a staff notice, a personal task) was changed on the server after the person left it, coming back shows **the new version**, not the draft, with one line: **"This was changed since you left it, so your changes weren't kept."** The draft is dropped. Nothing is merged. A new form (nothing saved yet) is never affected. | **User (2026-12-31): "Start from the new version + one line"**; the words: the main session (2026-12-31) |
| BR-DRAFT-8 | **Signing out clears every draft**, as does the session ending and someone else signing in on the same phone. | Main session (2026-12-31) |
| BR-DRAFT-9 | **Drafts belong to the person who typed them, in their own app.** A draft is never shown in another person's app or in an admin's View Staff App, and one typed in View Staff App (where it allows typing at all) is never carried into the admin's own screens or another staff member's app. Leaving View Staff App clears drafts made in it. | BA default, not asked (privacy, ADR 0067) |
| BR-DRAFT-10 | **Nothing to keep, nothing kept.** A form left with nothing typed or picked, or with only what it was prefilled with, keeps no draft. | BA default, not asked |

## 7. Acceptance criteria
| ID | Given / When / Then | Rules |
|---|---|---|
| AC-DRAFT-1 | **Given** a staff member has typed a description and picked a child on Report an incident, **when** they go Back to Home and open Report an incident again, **then** the description and the child are as they left them, and no "leave?" dialog showed. The same holds for an iPhone swipe back and for leaving by the tab bar. | 1, 2 |
| AC-DRAFT-2 | **Given** step 2 of Nominate with words and a photo added, **when** they go Back to step 1 and forward again, **then** the words and the photo are there; **when** they leave for the Leaderboard and come back to Nominate, **then** step 1 shows the colleague and activity picked, and step 2 the words and the photo. | 1, 2 |
| AC-DRAFT-3 | **Given** a half-written Request an item, **when** the person refreshes the page, **then** the browser's own warning shows; **when** they go on, **then** the form opens empty. **Given** they close the app and open it again, **then** it opens empty. **Given** the phone's browser storage after leaving the form, **then** it holds nothing of the draft, and the server received nothing. | 4 |
| AC-DRAFT-4 | **Given** a Report a facility issue that was kept as a draft, **when** it is sent successfully, **then** opening the form again shows it empty. **Given** the send fails, **then** everything stays, with the reason. | 5 |
| AC-DRAFT-5 | **Given** a half-written personal task in its pop-up for Monday 10:00, **when** the person taps outside it (or presses Escape, Back or a tab) and taps Monday 10:00 again, **then** what they typed is there; the pop-up has no ✕. **When** they tap Wednesday 14:00, **then** the pop-up is empty, and Monday 10:00 still has its draft. **When** they press Cancel on Monday 10:00's draft, **then** it asks "Discard what you typed?" with Discard and Keep editing; Keep editing keeps it; Discard closes it, and opening Monday 10:00 again shows it empty. **Given** an edit of a task with changes, **then** Cancel asks "Discard your changes?". **Given** nothing typed, **then** Cancel closes at once with no question. | 2, 3, 6 |
| AC-DRAFT-6 | **Given** a Nominate draft for Ali, **when** the person opens Nominate on Mei from elsewhere, **then** the form starts on Mei with nothing from Ali's draft, and going back to Ali shows no draft. **Given** a draft while editing request A, **then** opening request B's edit shows B as saved. | 3 |
| AC-DRAFT-7 | **Given** a Nominate draft under "Help a colleague", **when** HR switches that activity off and the person comes back, **then** the draft shows with the usual reason and Send off; nothing is sent. **Given** a draft edit of a request that has meanwhile been approved, **then** the request opens as approved and the draft is gone. | 7 |
| AC-DRAFT-8 | **Given** drafts on two forms, **when** the person signs out and signs in again (or someone else signs in on that phone), **then** both forms open empty. | 8 |
| AC-DRAFT-9 | **Given** a staff member's draft, **when** an admin opens View Staff App for them, **then** the admin sees no draft; **given** the admin typed in a form there, **when** they leave View Staff App, **then** nothing of it shows anywhere. | 9 |
| AC-DRAFT-12 | *Added 2026-12-31.* **Given** a staff member left an edit of their purchase request with unsaved changes, **when** it is approved meanwhile and they come back, **then** the request shows as approved, the lock band reads "This request has been approved, so it can’t be changed and your changes weren’t kept. Ask your supervisor if something needs to change.", and none of their changes show. | 7 |
| AC-DRAFT-11 | *Added 2026-12-31.* **Given** a staff member left an edit of their purchase request with unsaved changes, **when** someone else changes that request and the staff member comes back, **then** the form shows the new version with "This was changed since you left it, so your changes weren't kept.", and none of their unsaved changes. **Given** nothing changed it meanwhile, **then** their changes are there (AC-DRAFT-1). | 11 |
| AC-DRAFT-10 | **Given** Report a bug opened and left without typing, **then** no draft is kept and no warning shows on refresh. | 10, 4 |

## 8. Data, privacy and audit
- **Nothing new is stored.** A draft is held only in the open app's memory and is gone on a refresh, close or sign-out
  (BR-DRAFT-4, 8). This closes the PDPA question raised for incident drafts that may name a child: no copy is left on a
  shared or lost phone. Files a form has already uploaded before sending (e.g. a nomination's evidence, `points-rewards.md`
  §6.17) are kept and deleted by their own rules, unchanged.
- Nothing is logged.

## 9. Notifications and reports
None.

## 10. Non-functional needs
- Works the same at phone width and on a computer, and with an iPhone swipe back.
- Restoring a form is instant, with no loading state.

## 11. Edge cases
| Case | What happens |
|---|---|
| A file was still uploading when they left | Its upload finishes or fails as it would on the form; coming back shows its state. It is never sent without the person pressing Send. (How: the architect.) |
| The form is reached by an old link or a notification while a draft exists | The same form for the same item shows the draft (BR-DRAFT-2); a different item starts fresh (BR-DRAFT-3). |
| Two tabs of the app | Each tab keeps its own drafts in its own memory. |
| Hours later, the app still open | The draft is still there (no time limit); its checks run again (BR-DRAFT-7). |

## 12. Open questions
None. Answered 2026-12-31 (the user, via the main session): Cancel clears (BR-DRAFT-6); a record changed meanwhile starts from
the new version with one line (BR-DRAFT-11); tapping outside, Escape, Back and the tab bar keep the draft, and Cancel asks first (BR-DRAFT-2, 6, the designer); a personal task keeps one draft
per day and start time (BR-DRAFT-3). Still a BA default: dropping a draft for a different item (BR-DRAFT-3).

## 13. Implementation notes
- Today the browser warning comes from `hooks/useWarnOnUnload.ts`, used by `TeacherReportIncidentPage.tsx`,
  `facilities/TeacherReportFacilityPage.tsx`, `purchases/TeacherRequestItemPage.tsx` and `rewards/NominationDetailsPage.tsx`
  (2026-12-31). The admin's appraisal form has `pages/appraisals/useKeepDraftOnLeave.ts` (out of scope).
- Staff forms found (2026-12-31): the four above, `rewards/RequestPointsPage.tsx` (Nominate step 1),
  `timetable/PersonalTaskSheet.tsx`, `operations/SopProposePage.tsx` (Suggest a guide), `staffNotices/NoticeFormPage.tsx`,
  `TeacherReportBugPage.tsx`, `featureRequests/TeacherRequestFeaturePage.tsx`, `rewards/UseRewardSheet.tsx`,
  `profile/DisplayNameEditor.tsx`.

## Change log
| Date | Change |
|---|---|
| 2026-12-31 | **Agreed, not built** (from backlog FB-160). The designer's finding; the user: "keep it until refresh", "Every staff app form". BR-DRAFT-1 to 10, AC-DRAFT-1 to 10. Kept only in memory, never on the phone (the PDPA point closed); cleared on a successful send, a Cancel or Discard, sign-out, a refresh or closing the app. |
| 2026-12-31 | **The user's answers:** "Cancel clears it" (BR-DRAFT-6); "Start from the new version + one line": new BR-DRAFT-11, "This was changed since you left it, so your changes weren't kept.", AC-DRAFT-11; ✕ and tapping outside keep the draft (BR-DRAFT-2, confirmed); a new personal task keeps one draft per day and start time tapped (BR-DRAFT-3, AC-DRAFT-5). §12 updated. |
| 2026-12-31 | **The designer's corrections:** pop-up forms have no ✕; tapping outside, Escape, Back and the tab bar keep the draft (BR-DRAFT-2); Cancel is the only exit that discards, asking "Discard what you typed?" (new) or "Discard your changes?" (edit) with Discard and Keep editing, closing at once with nothing typed (BR-DRAFT-6, UC-DRAFT-1). A locked purchase request's band: "This request has been approved, so it can’t be changed and your changes weren’t kept. Ask your supervisor if something needs to change." (BR-DRAFT-7). AC-DRAFT-5 rewritten; AC-DRAFT-12 added. |
