// The two deliberate exceptions to "every endpoint is locked down", in one
// place. Read by the static route checks (security.publicEndpoints /
// security.accessRules) AND the live HTTP sweep (security.httpSweep), so an
// approval here is the only way an endpoint may be reachable without a role.
//
// To approve an endpoint, add it WITH a reason, and make sure the handler
// protects itself (validation, rate limit, one-time token, "own rows only"…).

/** Reachable without signing in. */
export const APPROVED_PUBLIC: Record<string, string> = {
  'POST /api/auth/login': 'The login form — you are not signed in yet. Rate-limited in server.ts.',
  'POST /api/auth/logout': 'Clears the caller\'s own session cookie — it can only ever sign the caller out.',
  'GET /api/auth/invite/:token': 'Invite link check before an account exists; the long random token is the credential.',
  'POST /api/auth/activate': 'Sets a password from an invite; needs the one-time, expiring invite token.',
  'POST /api/leads': 'Public enquiry form on the website. Honeypot-protected.',
  'GET /api/marketing-campaigns/check': 'Enquiry form checks a promo code is valid.',
  'POST /api/candidates': 'Public job application form.',
  'GET /api/candidates/form-options': 'Job application form loads its dropdown options.',
  'POST /api/staff-joins': 'Public "New staff" form for joiners who skipped Recruitment. Honeypot-protected, rate-limited in server.ts, echoes nothing back; HR approval is signed-in.',
  'POST /api/candidates/:id/resume': 'Applicant attaches a resume right after applying; one upload only, within a short window.',
  'GET /api/google/auth': 'Starts Google Calendar connection; the redirect carries a signed state token.',
  'GET /api/google/callback': 'Google redirects back here; verified by the signed state token.',
  // No user login, but guarded by readerOrStaffMiddleware: the reader's
  // X-Reader-Key or a signed-in staff member. Only enforced once
  // ATTENDANCE_READER_KEY is set on the server (see reader.middleware.ts).
  'POST /api/attendance/scan': 'Physical RFID readers at the door have no user login — they use a reader key instead.',
  'GET /api/attendance/speech/:clipId/:exp/:sig': 'The attendance reader has no login: it plays the greeting clip from the HMAC-signed, 5-minute link the reader-key-gated scan hands out (speechClips.service.ts).',
};

/** Reachable by ANY signed-in person (no role/module/ownership gate). Read-only reference data, or scoped to the caller inside the handler. */
export const APPROVED_ANY_SIGNED_IN: Record<string, string> = {
  'GET /api/me/permissions': 'Your own permissions — scoped to the caller.',
  'GET /api/notifications': 'Your own notifications only — filtered to the caller.',
  'GET /api/medical-claims/benefit': 'The school’s medical claim limit and period for the Benefits & Perks card (BR-MED-31; ADR 0063) — a policy figure about nobody, the same for everyone; never anyone’s own limit, a claim, or what is used or left.',
  'GET /api/grow-my-pay': 'The school’s pay policy that the “Ways your earnings can grow” cards in My pay show (grow-my-pay.md BR-GMP-1 to 19): which cards are on, their words, the promotion mark and supervisor switch, the allowance a training day and drive bonus, and the commission tiers — the same for everyone, nothing in it about one person (no salary, level, appraisal or pay record).',
  'GET /api/school-news': 'School news on everyone\'s Home — only the celebratory text (a new child\'s class and start date) and the New students category\'s id, name, colour and icon (as every staff member sees on the board), never the child\'s name or record.',
  'GET /api/auth/me/photo': 'Your own profile photo — always the caller\'s, no user id in the address.',
  'PUT /api/auth/me/photo': 'Sets your own profile photo — always the caller\'s.',
  'PUT /api/auth/me/display-name': 'Sets your own display name — always the caller\'s.',
  'DELETE /api/auth/me/photo': 'Removes your own profile photo — always the caller\'s.',
  'POST /api/notifications/read-all': 'Marks only the caller\'s own notifications read.',
  'GET /api/notifications/settings': 'Which events the caller receives — their own choices only.',
  'PUT /api/notifications/settings': 'Saves the caller\'s own notification choices; unknown events are refused.',
  'POST /api/notifications/:id/read': 'Marks one of the caller\'s own notifications read; anyone else\'s answers 404.',
  'GET /api/settings': 'App-wide settings the whole app reads; secret.* settings are filtered out.',
  'GET /api/settings/vision-banner/:imageId': 'The school’s vision banner photo from Settings → Company, on every staff member’s Our culture page (ADR 0077) — only the current photo’s id answers (404 otherwise); no person in it, not a sensitive read.',
  'GET /api/packages': 'Fee package catalog (reference data).',
  'GET /api/packages/years': 'Package years (reference data).',
  'GET /api/packages/config': 'Package configuration (reference data).',
  'GET /api/allowance-types': 'Allowance type names (reference data, no per-person amounts).',
  'GET /api/auth-roles': 'Access role names for pickers (no permissions are granted by reading them).',
  'POST /api/bug-reports': 'Anyone signed in can report a bug.',
  'POST /api/feature-requests': 'Anyone signed in can send an idea for the app.',
  'GET /api/career-missions': 'Mission catalog the teacher career page lists.',
  'GET /api/mission-categories': 'Mission categories for the teacher career badges.',
  'GET /api/points/rules': 'Earning rules shown on the teacher "Earn points" page, live ones only, with their core values — never how often they are given (hr.pointsUsage pins the exact fields).',
  'GET /api/points/rewards': 'Reward catalog teachers redeem from, live ones only — never the RM value, how often they are redeemed or what is waiting (hr.pointsUsage pins the exact fields).',
  'GET /api/points/requests/:id/files/:fileId': 'A nomination\'s file — the handler serves it only by the request-owned file rule (ADR 0054/0055), 404 otherwise.',
  'GET /api/redemptions/:id': 'One redemption — its owner, an admin, or HR for someone in their team; 404 for anyone else, so a code can\'t be probed.',
  'GET /api/timetable/classes': 'Classes that have a published timetable — names only, for the staff app\'s "By class" picker.',
  'GET /api/timetable/classes/:classId': 'A class\'s published timetable (subjects, times, who teaches) — shared with every staff member; placeholder teachers are never named.',
  'GET /api/planner/teachers': 'Staff list — the handler returns colleagues as name/colour only; a planning row (never phone, date of birth or pay) to whoever may plan the timetable; full rows only to HR in scope, Finance or Analysis, and each person their own (BR-PLAN-53).',
  'GET /api/salary/departments': 'Department names (reference data).',
  'GET /api/salary/positions': 'Positions for pickers, recruitment and career pages — names, ranks and career details for every signed-in person; the basic salary, pay range and access role only to whoever may read school-wide pay (seesPayroll: admin, Finance, Analysis, HR with “See pay & salaries”; security.positionsPay).',
  'GET /api/salary/level-incentives': 'Level incentives by position and level — the whole matrix to whoever may read school-wide pay (seesPayroll: admin, Finance, Analysis, HR with “See pay & salaries”); anyone else only the rows for their own career ladder, from their linked staff record, never the address; no staff record or no position: none (ADR 0096; security.positionsPay).',
  'GET /api/sop-templates': 'How-to guide library every staff member reads — the handler leaves out guides whose categories are closed to the reader\'s position (ADR 0076).',
  'GET /api/sop-templates/:id': 'One how-to guide — 404 when it is missing or its categories are closed to the reader, unless they are its trainee or trainer (then trainingOnly; ADR 0076).',
  'GET /api/sop-steps': 'Steps of one how-to guide — 404 when the reader may not open it (ADR 0076).',
  'GET /api/sop-sections': 'Guide section names.',
  'GET /api/sop-categories': 'Guide category labels — only those open to the reader\'s position; who sees each only for guide managers (ADR 0076).',
  'GET /api/sop-revisions': 'Guide improvement proposals — the handler shows non-reviewers only their own.',
  'GET /api/sop-revisions/:id': 'One proposal — scoped in the handler like the list.',
  'POST /api/sop-revisions': 'Any staff member can propose an improvement to a guide.',
  'POST /api/sop-steps/images': 'A photo for a guide step — anyone who can propose a guide change can add one; it only shows once a step uses it.',
  'GET /api/sop-templates/:id/poster/image/:imageId': 'A How-To Guide poster picture — guides are read by all staff.',
  'GET /api/sop-steps/images/:id': 'A guide step photo — guides are read by all staff.',
  'POST /api/sop-revisions/:id/resubmit': 'Resending your own suggestion after a send-back — the handler only allows the person who sent it.',
  'POST /api/sop-revisions/:id/submit': 'Sending your own draft for review — the handler only allows its author, and only while it is a draft.',
  'POST /api/upload/bug-report-photos': 'Screenshots attached to a bug report (anyone signed in can report a bug).',
  'POST /api/incidents': 'Any staff member must be able to report an incident with a child, straight away.',
  'GET /api/incidents/mine': 'The caller\'s own incident reports only.',
  'GET /api/incidents/student-options': 'Current students\' names (id + name only) for picking who was involved in an incident.',
  'POST /api/facility-issues': 'Any staff member can report something broken in the building (door, leaking pipe…).',
  'GET /api/facility-issues/mine': 'The caller\'s own facility reports only.',
  'POST /api/purchase-requests': 'Any staff member can ask for something to be bought for their class.',
  'GET /api/purchase-requests/mine': 'The caller\'s own purchase requests only (cost and receipt left out).',
  'PATCH /api/purchase-requests/:id': 'Editing your own purchase request — the handler allows only the requester, and only before approval.',
  'DELETE /api/purchase-requests/:id': 'Withdrawing your own purchase request — the handler allows only the requester, and only before approval.',
  'POST /api/purchase-requests/:id/bought-myself': 'Marking your own self-buy as bought (cost + receipt) — the handler allows only the requester, only for "I\'ll buy it myself" requests, and only once approved.',
  'GET /api/purchase-requests/:id/photos/:fileId': 'A purchase request\'s photo — the handler only serves it to the requester, shopping-list managers or Admins.',
  'GET /api/facility-issues/:id/attachments/:fileId': 'A report\'s photo / video — the handler only serves it to the reporter, facility managers or Admins.',
  // Staff noticeboard (ADR 0018): every staff member reads it. The handlers filter to the caller — only posted, current notices
  // whose audience includes them now, and only their own seen / confirmed state; drafts and withdrawn notices only for posters.
  'GET /api/staff-notices': 'The caller\'s Notices board — only notices whose audience includes them now, plus school news; their own seen / confirmed state only.',
  'GET /api/staff-notices/summary': 'The caller\'s own unread and waiting counts for the Notices tab.',
  'GET /api/staff-notices/past': 'The caller\'s own past notices — only those whose audience includes them now.',
  'GET /api/staff-notices/:id': 'One notice — the handler answers 404 unless it\'s posted and the caller is in its audience (posters see any); only the caller\'s own status.',
  'POST /api/staff-notices/:id/seen': 'Marks a notice seen for the caller only — 404 unless it\'s posted and they are in its audience.',
  'POST /api/staff-notices/:id/confirm': '"I\'ve read this" for the caller only — 404 unless they are in its audience; can\'t be undone.',
  'GET /api/staff-notices/:id/attachments/:fileId': 'A notice\'s photo / PDF — the handler serves it only to its audience while posted, posters and admins.',
  'POST /api/school-news/seen': 'Marks school news posts seen for the caller only — only posts still on the board.',
  // Notice categories (ADR 0020): the board filter needs every category's name, icon and colour.
  'GET /api/staff-notice-categories': 'The board filter\'s fixed notice kinds that are switched on (id, name, icon, colour; ADR 0075) — no personal data, the same for everyone.',
  // School events (ADR 0022): every staff member sees the events meant for them. The handlers filter to the caller — never a
  // Planning event, only events whose audience includes them now, only what they were told; managers see everything.
  'GET /api/school-events/:id': 'One event — planners get the full event, and trackers do too unless it\'s Planning (unless they ask ?view=staff; ADR 0026); anyone else gets 404 unless it isn\'t Planning and they are in its audience, and then only what staff were told (no audience, history or who changed it).',
  'POST /api/school-events/:id/seen': 'Marks an event seen for the caller only — 404 unless it isn\'t Planning and they are in its audience.',
  'POST /api/school-events/:id/stage': 'Moves an event\'s stage — planners, trackers (never a Planning event: 404; ADR 0026), or the event\'s person in charge while the Settings switch is on and the event is visible to them; 404 if they can\'t read it, 403 otherwise (BR-EV-41, 51).',
};
