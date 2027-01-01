// In-app notifications — what each event says, where it takes you, and who
// may receive it. One function per event, so the wording and the link live in
// one place.
import { MODULES } from '../constants/authModules.js';
import { happinessPointsText } from '../utils/bellText.js';
import { quarterOf } from './profitSharePublish.logic.js';

export type NotificationKind =
  | 'NEW_LEAD' | 'NEW_STUDENT' | 'STUDENT_WITHDRAWN' | 'NEW_APPLICATION' | 'NEW_STAFF_JOIN' | 'INCIDENT_REPORTED'
  | 'APPRAISAL_SIGN_OFF' | 'ONBOARDING_SELF_DONE' | 'FACILITY_REPORTED' | 'ITEM_REQUESTED' | 'GUIDE_SUGGESTED'
  | 'ITEM_BOUGHT' | 'COSTS_RECORDED' | 'BUG_REPORTED' | 'FEATURE_REQUESTED'
  | 'REWARD_REDEEMED' | 'MY_REQUEST_UPDATE' | 'MY_REPORT_UPDATE' | 'MY_APPRAISAL_READY' | 'MY_POINTS' | 'MY_REWARD_DELIVERED' | 'POINTS_REQUESTED' | 'MY_POINTS_REQUEST' | 'PROFIT_SHARE_PUBLISHED' | 'ANNUAL_BONUS_PUBLISHED' | 'SCHOOL_NEWS' | 'TIMETABLE_PUBLISHED' | 'SHADOW_ADDED' | 'STAFF_NOTICE' | 'SCHOOL_EVENT'
  | 'TRAINING_PROOF_SENT' | 'MY_TRAINING_PROOF';

/**
 * Kinds no longer sent. Medical claims are for HR only, so nothing about them reaches the staff app: rows already
 * stored are deleted at start-up (server.ts) and never read back (notificationsFor).
 */
export const RETIRED_NOTIFICATION_KINDS = ['MEDICAL_CLAIM_RECORDED', 'MEDICAL_CLAIM_PAID'];

export interface NotificationMessage { kind: NotificationKind; title: string; body: string | null; link: string }

/** One kind of access: a module, plus a function inside it when the page needs one. */
export interface AccessNeed { module: string; fn?: string }

/**
 * Who may receive an event: the same access as the page it opens. Admins can
 * open everything, so they may receive every event. Nobody is told about
 * something they can't act on.
 */
export interface NotificationAudience {
  /** Any one of these is enough. */
  anyOf: AccessNeed[];
  /** Sent only to the people the event names (e.g. an appraisal's sign-off people), not everyone eligible. */
  targeted?: boolean;
  /**
   * About your own things (your request, your report, your appraisal, your
   * points) — offered to every staff member, whatever their roles, and sent
   * only to the person it's about.
   */
  personal?: boolean;
}

const PERSONAL: NotificationAudience = { anyOf: [], targeted: true, personal: true };

export interface NotificationEvent {
  kind: NotificationKind; category: string; label: string; description: string; audience: NotificationAudience;
  /** For an every-staff event: what Settings → Notifications says it comes from (default "Your own work"). */
  source?: string;
}

const only = (module: string, fn?: string): NotificationAudience => ({ anyOf: [{ module, fn }] });

/**
 * Who can sign off an appraisal: HR, or someone who manages something in
 * Operation (supervisors, managers). A plain Teacher role is left out — they
 * can't open someone else's appraisal.
 */
const SIGN_OFF_AUDIENCE: NotificationAudience = {
  anyOf: [
    { module: MODULES.HR },
    ...['OPERATION_SOP_APPROVE', 'OPERATION_INCIDENT_MANAGE', 'OPERATION_PURCHASE_MANAGE', 'OPERATION_FACILITY_MANAGE']
      .map(fn => ({ module: MODULES.OPERATION, fn })),
  ],
  targeted: true,
};

/** Every event someone can be notified about, grouped for Settings → Notifications. Order = display order. */
export const NOTIFICATION_EVENTS: NotificationEvent[] = [
  { kind: 'NEW_LEAD', category: 'Marketing', label: 'New lead', description: 'A parent sends the enquiry form on the website.', audience: only(MODULES.MARKETING) },
  { kind: 'NEW_STUDENT', category: 'Students', label: 'New student', description: 'A child is added as a student — ready for onboarding.', audience: only(MODULES.STUDENTS) },
  { kind: 'STUDENT_WITHDRAWN', category: 'Students', label: 'Student withdrawn', description: 'A student is withdrawn from the centre.', audience: only(MODULES.STUDENTS) },
  { kind: 'NEW_APPLICATION', category: 'Recruitment & HR', label: 'New job application', description: 'Someone applies through the job application form.', audience: only(MODULES.HR, 'HR_SEE_ALL_STAFF') },
  { kind: 'NEW_STAFF_JOIN', category: 'Recruitment & HR', label: 'New staff joining', description: 'A new joiner sends the New staff form and waits for approval.', audience: only(MODULES.HR, 'HR_SEE_ALL_STAFF') },
  { kind: 'ONBOARDING_SELF_DONE', category: 'Recruitment & HR', label: 'New staff finished their checklist', description: 'A new joiner ticks off their own onboarding checklist — ready for HR to complete.', audience: only(MODULES.HR, 'HR_SEE_ALL_STAFF') },
  { kind: 'REWARD_REDEEMED', category: 'Recruitment & HR', label: 'Reward redeemed', description: 'A staff member redeems a reward for you to deliver.', audience: only(MODULES.HR, 'HR_SEE_ALL_STAFF') },
  { kind: 'POINTS_REQUESTED', category: 'Recruitment & HR', label: 'Happiness points suggested for a colleague', description: 'A staff member suggests happiness points for someone you can grant them to.', audience: { anyOf: [{ module: MODULES.HR, fn: 'HR_POINTS_GRANT' }], targeted: true } },
  { kind: 'TRAINING_PROOF_SENT', category: 'Recruitment & HR', label: 'Training proof sent', description: 'A staff member whose training you record sends proof that they attended a course.', audience: { anyOf: [{ module: MODULES.HR, fn: 'HR_TRAINING_RECORD' }], targeted: true } },
  { kind: 'APPRAISAL_SIGN_OFF', category: 'Recruitment & HR', label: 'Appraisal ready for sign-off', description: 'An appraisal you sign off has been scored and is waiting for you.', audience: SIGN_OFF_AUDIENCE },
  { kind: 'INCIDENT_REPORTED', category: 'Operation', label: 'Incident reported', description: 'A staff member reports an incident involving a child.', audience: only(MODULES.OPERATION, 'OPERATION_INCIDENT_MANAGE') },
  { kind: 'FACILITY_REPORTED', category: 'Operation', label: 'Facility issue reported', description: 'Something broken or unsafe is reported (door, furniture, plumbing…).', audience: only(MODULES.OPERATION, 'OPERATION_FACILITY_MANAGE') },
  { kind: 'ITEM_REQUESTED', category: 'Operation', label: 'Item requested', description: 'A staff member asks for something to be bought (shopping list).', audience: only(MODULES.OPERATION, 'OPERATION_PURCHASE_MANAGE') },
  { kind: 'GUIDE_SUGGESTED', category: 'Operation', label: 'Guide change suggested', description: 'A staff member suggests a new How-To Guide or a change to one (or resubmits it).', audience: only(MODULES.OPERATION, 'OPERATION_SOP_APPROVE') },
  { kind: 'ITEM_BOUGHT', category: 'Finance', label: 'Item bought', description: 'A shopping-list item is bought and its cost entered — to add to operating costs.', audience: only(MODULES.FINANCE) },
  { kind: 'COSTS_RECORDED', category: 'Analysis', label: 'Month’s operating costs recorded', description: 'Operating costs are entered for a month for the first time — its reports now include them.', audience: only(MODULES.ANALYSIS) },
  { kind: 'BUG_REPORTED', category: 'System', label: 'Bug reported', description: 'Someone reports a problem with the app.', audience: only(MODULES.TOOLS) },
  { kind: 'FEATURE_REQUESTED', category: 'System', label: 'Feature requested', description: 'Someone sends an idea for the app.', audience: only(MODULES.TOOLS) },
  { kind: 'MY_REQUEST_UPDATE', category: 'About you', label: 'Your item requests', description: 'Something you asked to be bought is approved, bought or turned down.', audience: PERSONAL },
  { kind: 'MY_REPORT_UPDATE', category: 'About you', label: 'Your reports', description: 'An incident or facility issue you reported changes status.', audience: PERSONAL },
  { kind: 'MY_APPRAISAL_READY', category: 'About you', label: 'Your appraisal', description: 'Your appraisal is signed off and waiting for you to confirm.', audience: PERSONAL },
  { kind: 'MY_POINTS', category: 'About you', label: 'Your happiness points', description: 'You’re granted happiness points, some are taken off, or one of these is corrected.', audience: PERSONAL },
  { kind: 'MY_POINTS_REQUEST', category: 'About you', label: 'Happiness points you suggested', description: 'Happiness points you suggested for a colleague are approved or declined, or the request is closed because they left.', audience: PERSONAL },
  { kind: 'SCHOOL_NEWS', category: 'School', label: 'School news', description: 'A new child is joining the school — celebrate with everyone.', audience: PERSONAL, source: 'Being on the staff' },
  { kind: 'STAFF_NOTICE', category: 'School', label: 'Staff notices', description: 'A notice is posted for you, changed so it asks you again, or you’re reminded to confirm one.', audience: PERSONAL, source: 'Being on the staff' },
  { kind: 'SCHOOL_EVENT', category: 'School', label: 'School events', description: 'A school event for you is confirmed, changed or cancelled — and reminders 7 days and 1 day before.', audience: PERSONAL, source: 'Being on the staff' },
  { kind: 'TIMETABLE_PUBLISHED', category: 'School', label: 'New timetable', description: 'A new timetable goes live at a branch you work at — see your lessons and tasks.', audience: PERSONAL, source: 'Being on the staff' },
  { kind: 'SHADOW_ADDED', category: 'About you', label: 'Shadowing a colleague', description: 'You’re set to shadow a colleague — their lessons now show on your Timetable.', audience: PERSONAL },
  { kind: 'PROFIT_SHARE_PUBLISHED', category: 'About you', label: 'Profit sharing published', description: 'A month’s team pool is published — see it on Pay.', audience: PERSONAL },
  // Its own switch since the annual bonus is published on its own (ADR 0090; BR-POOL-48).
  { kind: 'ANNUAL_BONUS_PUBLISHED', category: 'About you', label: 'Annual bonus published', description: 'A month’s annual bonus is published — see the annual bonus pool on Pay.', audience: PERSONAL },
  { kind: 'MY_TRAINING_PROOF', category: 'About you', label: 'Your training proofs', description: 'A proof you sent that you attended a course is approved or not approved.', audience: PERSONAL },
  { kind: 'MY_REWARD_DELIVERED', category: 'About you', label: 'Your rewards', description: 'A reward you redeemed is delivered, approved, paid or cancelled.', audience: PERSONAL },
];
export const NOTIFICATION_KINDS = NOTIFICATION_EVENTS.map(e => e.kind);

/** True when this access (one role, or everything someone holds) is enough to receive the event. */
export function grantsAudience(access: { modules: Iterable<string>; functions: Iterable<string> }, audience: NotificationAudience): boolean {
  const modules = new Set(access.modules);
  const functions = new Set(access.functions);
  return audience.anyOf.some(n => modules.has(n.module) && (!n.fn || functions.has(n.fn)));
}

/**
 * True when someone may receive this kind at all: personal events need a
 * staff record (it's about their own work); the rest need their roles (or admin).
 */
export function mayReceive(kind: NotificationKind, roles: { modules: string[]; functions: string[] }[], isAdmin: boolean, isStaff: boolean): boolean {
  const event = NOTIFICATION_EVENTS.find(e => e.kind === kind);
  if (!event) return false;
  if (event.audience.personal) return isStaff;
  return isAdmin || grantsAudience({ modules: roles.flatMap(r => r.modules), functions: roles.flatMap(r => r.functions) }, event.audience);
}

/** Label used for admins in "From …" (they get every event by being an admin). */
export const ADMIN_SOURCE = 'Admin account';
/** Label used for personal events — they come from being on the staff, not a role. */
export const PERSONAL_SOURCE = 'Your own work';

/**
 * The events someone may receive, each with the role(s) that give it and
 * whether they've switched it off — what Settings → Notifications shows.
 */
export function notificationSettings(roles: { name: string; modules: string[]; functions: string[] }[], isAdmin: boolean, muted: Iterable<string>, isStaff = false) {
  const off = new Set(muted);
  return NOTIFICATION_EVENTS.flatMap(e => {
    const from = e.audience.personal ? (isStaff ? [e.source ?? PERSONAL_SOURCE] : [])
      : isAdmin ? [ADMIN_SOURCE] : roles.filter(r => grantsAudience(r, e.audience)).map(r => r.name);
    if (!from.length) return [];
    const { audience: _audience, source: _source, ...shown } = e;
    return [{ ...shown, from, enabled: !off.has(e.kind) }];
  });
}


/** How long a notification is kept before it's cleared away. */
export const NOTIFICATION_RETENTION_DAYS = 180;
/** How many of someone's latest notifications the bell shows. */
export const NOTIFICATION_LIST_LIMIT = 30;

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

export function newLeadMessage(lead: { id: string; childName: string; programme?: string | null }): NotificationMessage {
  return {
    kind: 'NEW_LEAD',
    title: clip(`New lead: ${lead.childName}`, 191),
    body: lead.programme ? `Enquiry for ${lead.programme}` : 'New enquiry from the website',
    link: `/leads?edit=${encodeURIComponent(lead.id)}`,
  };
}

export function newStudentMessage(s: { id: string; childName: string }): NotificationMessage {
  return {
    kind: 'NEW_STUDENT',
    title: clip(`New student: ${s.childName}`, 191),
    body: 'Ready for onboarding',
    link: `/students/${encodeURIComponent(s.id)}`,
  };
}

export function studentWithdrawnMessage(s: { id: string; childName: string; reason?: string | null }): NotificationMessage {
  return {
    kind: 'STUDENT_WITHDRAWN',
    title: clip(`Student withdrawn: ${s.childName}`, 191),
    body: s.reason ? clip(s.reason, 300) : null,
    link: `/students/${encodeURIComponent(s.id)}`,
  };
}

/** Cost is RM as stored (e.g. "12.50"). */
export function itemBoughtMessage(p: { item: string; quantity: number | string; cost: string }): NotificationMessage {
  return {
    kind: 'ITEM_BOUGHT',
    title: clip(`Bought: ${p.item} × ${p.quantity} — RM ${p.cost}`, 191),
    body: 'Add it to this month’s operating costs',
    link: '/operations/operating-costs',
  };
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** `month` is 1–12. */
export function costsRecordedMessage(m: { year: number; month: number }): NotificationMessage {
  const when = `${MONTH_NAMES[m.month - 1]} ${m.year}`;
  return {
    kind: 'COSTS_RECORDED',
    title: `Operating costs recorded: ${when}`,
    body: `The cost and profit reports for ${when} now include them`,
    link: '/analysis/operating-cost',
  };
}

const teacherPage = (teacherId: string, page: string) => `/teachers/${encodeURIComponent(teacherId)}/${page}`;

const REQUEST_OUTCOME = { APPROVED: 'Approved', BOUGHT: 'Bought', NOT_BUYING: 'Not buying' } as const;

export function myRequestMessage(r: { teacherId: string; item: string; quantity: number | string; outcome: keyof typeof REQUEST_OUTCOME; reason?: string | null }): NotificationMessage {
  return {
    kind: 'MY_REQUEST_UPDATE',
    title: clip(`${REQUEST_OUTCOME[r.outcome]}: ${r.item} × ${r.quantity}`, 191),
    body: r.reason ? clip(r.reason, 300) : null,
    link: teacherPage(r.teacherId, 'purchases'),
  };
}

const REPORT_STATUS: Record<string, string> = {
  OPEN: 'Open', IN_PROGRESS: 'In progress', PARENT_INFORMED: 'Parent informed', RESOLVED: 'Resolved',
};

export function myReportMessage(r: { teacherId: string; what: 'incident' | 'facility'; place: string; status: string }): NotificationMessage {
  const noun = r.what === 'incident' ? 'incident report' : 'facility issue';
  return {
    kind: 'MY_REPORT_UPDATE',
    title: clip(`Your ${noun}: ${REPORT_STATUS[r.status] ?? r.status}`, 191),
    body: clip(r.place, 300),
    link: teacherPage(r.teacherId, r.what === 'incident' ? 'incidents' : 'facilities'),
  };
}

export function myAppraisalMessage(a: { id: string; formName: string }): NotificationMessage {
  return {
    kind: 'MY_APPRAISAL_READY',
    title: 'Your appraisal is ready to confirm',
    body: clip(a.formName, 300),
    link: `/appraisals/${encodeURIComponent(a.id)}`,
  };
}

/**
 * Grants, deductions and their corrections open Rewards → Point history, where the row is (BR-PTS-68, 135). Links already
 * sent as rewards?view=history still land there (the Rewards page redirects).
 */
const POINT_HISTORY = (teacherId: string) => teacherPage(teacherId, 'rewards/history');

export function myPointsMessage(p: {
  teacherId: string; amount: number; label: string; coreValues?: string[]; suggestedBy?: string | null; selfRequested?: boolean;
}): NotificationMessage {
  const from = p.selfRequested ? '. Your nomination.' : p.suggestedBy ? `. Nominated by ${p.suggestedBy}.` : '';
  return {
    kind: 'MY_POINTS',
    title: `You received ${happinessPointsText(p.amount)}`,
    // What for, the core values it shows (BR-PTS-160), and who nominated them, a colleague (BR-PTS-171) or they
    // themselves (BR-PTS-253).
    body: clip([p.label, ...(p.coreValues ?? [])].join(' · ') + from, 300),
    link: POINT_HISTORY(p.teacherId),
  };
}

/**
 * A nomination, to whoever may decide it (ADR 0045, 0055): for whom, the rule, and who nominated them — or that they did
 * themselves. Never what they wrote, which may mention a child.
 */
export function pointsRequestedMessage(r: {
  requestId: string; requesterName: string; colleagueName: string; ruleLabel: string; self?: boolean;
}): NotificationMessage {
  return {
    kind: 'POINTS_REQUESTED',
    // "Subject: name", so grouped bells can list the names (subjectOf).
    title: clip(`Nomination: ${r.colleagueName}`, 191),
    body: clip(`${r.ruleLabel} · ${r.self ? 'self-nominated' : `nominated by ${r.requesterName}`}`, 300),
    link: `/hr/points/requests?r=${encodeURIComponent(r.requestId)}`,
  };
}

/**
 * What became of a nomination you sent (BR-PTS-172, 178): never who decided. For yourself only a decline is sent, naming
 * "yourself" — an approval is the MY_POINTS bell alone, and a close none (BR-PTS-253, 259).
 */
export function myPointsRequestMessage(r: {
  teacherId: string; outcome: 'approved' | 'declined' | 'closed'; colleague: string; ruleLabel: string;
  amount?: number; reason?: string | null; self?: boolean;
}): NotificationMessage {
  const body = r.outcome === 'declined' ? `Why: ${r.reason ?? ''}`
    : r.outcome === 'closed' ? `${r.colleague} has left.`
    : `${r.ruleLabel} · ${happinessPointsText(r.amount ?? 0)}`;
  return {
    kind: 'MY_POINTS_REQUEST',
    title: clip(`Nomination ${r.outcome}: ${r.self ? 'yourself' : r.colleague}`, 191),
    body: clip(body, 300),
    link: teacherPage(r.teacherId, 'rewards/requests'),
  };
}

/** A deduction tells the person how many points came off and why (BR-PTS-35). `amount` is the positive count. */
export function myPointsDeductedMessage(p: { teacherId: string; amount: number; label: string }): NotificationMessage {
  return {
    kind: 'MY_POINTS',
    title: `${happinessPointsText(p.amount)} taken off`,
    body: clip(p.label, 300),
    link: POINT_HISTORY(p.teacherId),
  };
}

/**
 * A grant or deduction was corrected or removed: what it was, what it is now, and why (BR-PTS-36). `after` is null when
 * it was removed.
 */
export function myPointsCorrectedMessage(p: {
  teacherId: string; label: string; before: number; after: number | null; reason: string;
}): NotificationMessage {
  const what = p.before < 0 ? 'deduction' : 'grant';
  const pts = (n: number) => happinessPointsText(Math.abs(n));
  const title = p.after === null ? `A ${what} of ${pts(p.before)} was removed`
    // Only the reason shown to them changed — the amount didn't.
    : p.after === p.before ? `The reason for a ${what} of ${pts(p.before)} was corrected`
    : `A ${what} was corrected from ${pts(p.before)} to ${pts(p.after)}`;
  return {
    kind: 'MY_POINTS',
    title: clip(title, 191),
    body: clip(`${p.label}: ${p.reason}`, 300),
    link: POINT_HISTORY(p.teacherId),
  };
}

/** A reward is delivered: opens its own page, where the voucher code and instructions are (BR-PTS-68). */
export function myRewardMessage(r: { teacherId: string; redemptionId: string; label: string }): NotificationMessage {
  return {
    kind: 'MY_REWARD_DELIVERED',
    title: clip(`Reward delivered: ${r.label}`, 191),
    body: null,
    link: teacherPage(r.teacherId, `rewards/my/${encodeURIComponent(r.redemptionId)}`),
  };
}

/** HR cancelled a reward: its points are back, and why (BR-PTS-25). Same setting as a delivered one; opens its own page, where the reason is (BR-PTS-68). */
export function myRewardCancelledMessage(r: { teacherId: string; redemptionId: string; label: string; points: number; reason: string }): NotificationMessage {
  return {
    kind: 'MY_REWARD_DELIVERED',
    title: clip(`Reward cancelled: ${r.label} — ${happinessPointsText(r.points)} back`, 191),
    body: clip(r.reason, 300),
    link: teacherPage(r.teacherId, `rewards/my/${encodeURIComponent(r.redemptionId)}`),
  };
}

/** Whole-school HR's redemptions list, where rewards are delivered or cancelled (BR-PTS-24). */
export const HR_REWARDS_PAGE = '/hr/rewards';

/** '2026-12-31' → '31 Dec'. */
export const dayMonth = (iso: string): string =>
  new Date(`${iso}T00:00:00Z`).toLocaleString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * Someone redeemed a reward: whole-school HR is told, to deliver it (BR-PTS-24) — before their Last Working Day, when one
 * is saved (BR-PTS-37). Opens HR's redemptions list at that reward.
 */
export function rewardRedeemedMessage(r: {
  redemptionId: string; name: string; label: string; points: number; lastWorkingDay: string | null; hasLeft: boolean;
}): NotificationMessage {
  const when = !r.lastWorkingDay ? 'to deliver' : `${r.hasLeft ? 'Left' : 'Last day'} ${dayMonth(r.lastWorkingDay)}`;
  return {
    kind: 'REWARD_REDEEMED',
    title: clip(`Reward redeemed: ${r.label} — ${r.name}`, 191),
    body: `${happinessPointsText(r.points)} spent · ${when}`,
    link: `${HR_REWARDS_PAGE}?r=${encodeURIComponent(r.redemptionId)}`,
  };
}

/**
 * Someone asked to use a received reward: whole-school HR is told, to approve or decline it. Same setting as a redeemed one.
 * With a receipt (ADR 0073): "⟨name⟩ sent a receipt to use ⟨reward⟩", never the amount.
 */
export function rewardUseRequestedMessage(r: { redemptionId: string; name: string; label: string; useOn: string | null; receipt?: boolean }): NotificationMessage {
  return {
    kind: 'REWARD_REDEEMED',
    title: clip(r.receipt ? `${r.name} sent a receipt to use ${r.label}` : `Asked to use: ${r.label} — ${r.name}`, 191),
    body: r.useOn ? `For ${dayMonth(r.useOn)}` : null,
    link: `${HR_REWARDS_PAGE}?view=use&r=${encodeURIComponent(r.redemptionId)}`,
  };
}

/**
 * HR approved or declined the owner's ask to use a reward (with why, when declined). Same setting as a delivered one. A
 * receipt reward's approval says what will be paid (`payable`, e.g. "RM 12.00"; BR-PTS-324).
 */
export function myRewardUseAnsweredMessage(r: {
  teacherId: string; redemptionId: string; label: string; approved: boolean; reason?: string; payable?: string;
}): NotificationMessage {
  return {
    kind: 'MY_REWARD_DELIVERED',
    title: clip(r.approved && r.payable ? `Your ${r.label} was approved: ${r.payable} to be paid`
      : `Your ${r.label} use was ${r.approved ? 'approved' : 'declined'}`, 191),
    body: r.approved ? null : clip(r.reason ?? '', 300) || null,
    link: teacherPage(r.teacherId, `rewards/my/${encodeURIComponent(r.redemptionId)}`),
  };
}

/** HR marked a receipt reward paid (BR-PTS-324): what, and the day. `amount` is e.g. "RM 12.00"; `paidOn` 'YYYY-MM-DD'. */
export function myRewardPaidMessage(r: { teacherId: string; redemptionId: string; label: string; amount: string; paidOn: string }): NotificationMessage {
  return {
    kind: 'MY_REWARD_DELIVERED',
    title: clip(`Paid: ${r.amount} for ${r.label}`, 191),
    body: `Paid on ${dayMonth(r.paidOn)}`,
    link: teacherPage(r.teacherId, `rewards/my/${encodeURIComponent(r.redemptionId)}`),
  };
}

/** HR marked a paid receipt reward not paid after all, with why (BR-PTS-321): the owner was told it was paid. */
export function myRewardNotPaidMessage(r: { teacherId: string; redemptionId: string; label: string; amount: string; reason: string }): NotificationMessage {
  return {
    kind: 'MY_REWARD_DELIVERED',
    title: clip(`Your ${r.amount} for ${r.label} is marked not paid`, 191),
    body: clip(r.reason, 300),
    link: teacherPage(r.teacherId, `rewards/my/${encodeURIComponent(r.redemptionId)}`),
  };
}

export function newApplicationMessage(c: { id: string; fullName: string; desiredPosition?: string | null }): NotificationMessage {
  return {
    kind: 'NEW_APPLICATION',
    title: clip(`New job application: ${c.fullName}`, 191),
    body: c.desiredPosition ? `Applied for ${c.desiredPosition}` : 'Applied through the job application form',
    link: `/hr/candidates?candidate=${encodeURIComponent(c.id)}`,
  };
}

export function newStaffJoinMessage(j: { fullName: string }): NotificationMessage {
  return {
    kind: 'NEW_STAFF_JOIN',
    title: clip(`New staff joining: ${j.fullName}`, 191),
    body: 'Waiting for your approval',
    link: '/hr/new-staff',
  };
}

export function incidentMessage(i: { id: string; location: string; reportedByName: string }): NotificationMessage {
  return {
    kind: 'INCIDENT_REPORTED',
    title: 'Incident reported',
    body: clip(`${i.location} · reported by ${i.reportedByName}`, 300),
    link: `/operations/incidents/${encodeURIComponent(i.id)}`,
  };
}

export function appraisalSignOffMessage(a: { id: string; teacherName: string; formName: string; scoredByName: string }): NotificationMessage {
  return {
    kind: 'APPRAISAL_SIGN_OFF',
    title: clip(`Appraisal ready for sign-off: ${a.teacherName}`, 191),
    body: clip(`${a.formName} · scored by ${a.scoredByName}`, 300),
    link: `/appraisals/${encodeURIComponent(a.id)}`,
  };
}

export function onboardingSelfDoneMessage(s: { id: string; name: string }): NotificationMessage {
  return {
    kind: 'ONBOARDING_SELF_DONE',
    title: clip(`${s.name} finished their onboarding checklist`, 191),
    body: 'Ready for HR to complete their onboarding',
    // Opens that joiner's page (BR-ONB-46).
    link: `/hr/onboarding/${encodeURIComponent(s.id)}`,
  };
}

export function facilityMessage(f: { title: string; location: string; reportedByName: string }): NotificationMessage {
  return {
    kind: 'FACILITY_REPORTED',
    title: clip(`Facility issue: ${f.title}`, 191),
    body: clip(`${f.location} · reported by ${f.reportedByName}`, 300),
    link: '/operations/facilities',
  };
}

export function itemRequestedMessage(r: { item: string; quantity: number | string; requestedByName: string }): NotificationMessage {
  return {
    kind: 'ITEM_REQUESTED',
    title: clip(`Item requested: ${r.item} × ${r.quantity}`, 191),
    body: clip(`Asked by ${r.requestedByName}`, 300),
    link: '/operations/shopping-list',
  };
}

export function guideSuggestedMessage(g: { id: string; title: string; byName: string; isNewGuide: boolean; resubmitted?: boolean }): NotificationMessage {
  const what = g.resubmitted ? 'Guide change resubmitted' : g.isNewGuide ? 'New guide suggested' : 'Guide change suggested';
  return {
    kind: 'GUIDE_SUGGESTED',
    title: clip(`${what}: ${g.title}`, 191),
    body: clip(`By ${g.byName} · waiting for review`, 300),
    link: `/hr/sop-revisions/${encodeURIComponent(g.id)}`,
  };
}

export function featureRequestedMessage(f: { title: string; requestedByName: string }): NotificationMessage {
  return {
    kind: 'FEATURE_REQUESTED',
    title: clip(`Feature requested: ${f.title}`, 191),
    body: clip(`From ${f.requestedByName}`, 300),
    link: '/tools/feature-requests',
  };
}

/** School news, to one staff member — opens their Notices board on that post (never the child it came from). */
export function schoolNewsMessage(n: { teacherId: string; newsId: string; title: string; body: string }): NotificationMessage {
  return {
    kind: 'SCHOOL_NEWS', title: clip(n.title, 191), body: clip(n.body, 300),
    link: `/teachers/${encodeURIComponent(n.teacherId)}/notices?news=${encodeURIComponent(n.newsId)}`,
  };
}

const NOTICE_TITLES = { NEW: 'New notice', UPDATED: 'Updated notice', REMIND: 'Please confirm you’ve read' } as const;

/** A staff notice, to one staff member (requirement §9) — opens the notice. */
export function staffNoticeMessage(n: { teacherId: string; noticeId: string; title: string; why: keyof typeof NOTICE_TITLES }): NotificationMessage {
  return {
    kind: 'STAFF_NOTICE',
    title: clip(`${NOTICE_TITLES[n.why]}: ${n.title}`, 191),
    body: null,
    link: `/teachers/${encodeURIComponent(n.teacherId)}/notices/${encodeURIComponent(n.noticeId)}`,
  };
}

export type SchoolEventWhy = 'CONFIRMED' | 'CHANGED' | 'CANCELLED' | 'REMIND_WEEK' | 'REMIND_DAY';

/** A school event, to one staff member (BR-EV-29) — `when` is its date label (eventWhenLabel); opens the event. */
export function schoolEventMessage(n: { teacherId: string; eventId: string; title: string; when: string; why: SchoolEventWhy }): NotificationMessage {
  const title = {
    CONFIRMED: `School event: ${n.title}, ${n.when}`,
    CHANGED: `Changed: ${n.title}, now ${n.when}`,
    CANCELLED: `Cancelled: ${n.title}`,
    REMIND_WEEK: `${n.title} is in 7 days`,
    REMIND_DAY: `${n.title} is tomorrow`,
  }[n.why];
  return {
    kind: 'SCHOOL_EVENT', title: clip(title, 191), body: null,
    link: `/teachers/${encodeURIComponent(n.teacherId)}/notices/events/${encodeURIComponent(n.eventId)}`,
  };
}

/** A branch's timetable went live — opens their own timetable. */
export function timetablePublishedMessage(t: { teacherId: string; branchName: string }): NotificationMessage {
  return {
    kind: 'TIMETABLE_PUBLISHED',
    title: clip(`New timetable for ${t.branchName}`, 191),
    body: 'See your lessons and tasks for the week.',
    link: `/teachers/${encodeURIComponent(t.teacherId)}/timetable`,
  };
}

/**
 * A was set to shadow B (ADR 0079; BR-PLAN-141): told once, for each newly added colleague; tapping it opens A's Timetable
 * with B chosen under Shadowing (UI-CONVENTIONS §5 "Shadowing": `?view=shadow&who=<B>`).
 */
export function shadowAddedMessage(t: { teacherId: string; shadowedTeacherId: string; shadowedName: string }): NotificationMessage {
  return {
    kind: 'SHADOW_ADDED',
    title: clip(`You can now see ${t.shadowedName}’s lessons on your Timetable.`, 191),
    body: null,
    link: `/teachers/${encodeURIComponent(t.teacherId)}/timetable?view=shadow&who=${encodeURIComponent(t.shadowedTeacherId)}`,
  };
}

/** The annual bonus's own bell (ADR 0090; BR-POOL-48) — like the team pool's, never an amount. `month` is 0–11. */
export function annualBonusPublishedMessage(p: { teacherId: string; year: number; month: number }): NotificationMessage {
  return {
    kind: 'ANNUAL_BONUS_PUBLISHED',
    title: `Annual bonus for ${MONTH_NAMES[p.month]} ${p.year} is published`,
    body: 'See the annual bonus pool on Pay.',
    link: `/teachers/${encodeURIComponent(p.teacherId)}/my-compensation/annual-bonus?year=${p.year}`, // on that month's year (BR-POOL-53)
  };
}

/** `month` is 0–11 (0 = January). */
export function profitSharePublishedMessage(p: { teacherId: string; year: number; month: number }): NotificationMessage {
  return {
    kind: 'PROFIT_SHARE_PUBLISHED',
    title: `Profit sharing for ${MONTH_NAMES[p.month]} ${p.year} is published`,
    body: 'See the team pool on Pay.',
    link: `/teachers/${encodeURIComponent(p.teacherId)}/my-compensation/pools?quarter=${quarterOf(p.year, p.month)}`, // on that month's quarter (BR-POOL-53)
  };
}

export function bugReportedMessage(b: { title: string; reportedByName: string }): NotificationMessage {
  return {
    kind: 'BUG_REPORTED',
    title: clip(`Bug reported: ${b.title}`, 191),
    body: clip(`Reported by ${b.reportedByName}`, 300),
    link: '/tools/bug-reports',
  };
}

/**
 * A proof of training sent, to whoever may decide it (BR-TRN-14; ADR 0095 §5): who, which course and the date attended —
 * never the note or the files. Opens their staff record's Training section on the proof.
 */
export function trainingProofSentMessage(p: { proofId: string; teacherId: string; personName: string; courseName: string; attendedOn: string }): NotificationMessage {
  return {
    kind: 'TRAINING_PROOF_SENT',
    // "Subject: name", so grouped bells can list the names (subjectOf).
    title: clip(`Training proof: ${p.personName}`, 191),
    body: clip(`${p.courseName} · attended ${dayMonth(p.attendedOn)}`, 300),
    link: `/teachers/${encodeURIComponent(p.teacherId)}?tab=training&proof=${encodeURIComponent(p.proofId)}`,
  };
}

/**
 * What became of the person's proof (BR-TRN-16, 17): approved, with the date attended, or not approved with the reason.
 * Never who decided. Opens the course's page in their External training.
 */
export function myTrainingProofMessage(p: {
  teacherId: string; courseId: string; courseName: string; attendedOn: string; approved: boolean; reason?: string | null;
  /** The semester the proof counts for: the course page opens on it. */
  semester: string;
}): NotificationMessage {
  return {
    kind: 'MY_TRAINING_PROOF',
    title: clip(`Proof ${p.approved ? 'approved' : 'not approved'}: ${p.courseName}`, 191),
    body: clip(p.approved ? `Attended ${dayMonth(p.attendedOn)}` : `Why: ${p.reason ?? ''}`, 300),
    link: teacherPage(p.teacherId, `my-training/external/${encodeURIComponent(p.courseId)}?semester=${encodeURIComponent(p.semester)}`),
  };
}
