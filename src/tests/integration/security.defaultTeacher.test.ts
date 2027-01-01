import bcrypt from 'bcryptjs';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoles, authRoleViews, bugReports, careerMissions, featureRequests, positions, purchaseRequestLogs, purchaseRequests,
  sensitiveAccessLogs, sopFavorites, sopSteps, sopTemplateRevisions, sopTemplates, teacherMissionProgress, teachers, users,
} from '../../db/schema.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';

// A teacher set up exactly the way real teachers are: their position carries
// the "Teacher" access role — the Operation module and NO approval views. Over
// real HTTP, through the real login: everything a teacher does day to day
// works, and nothing that approves, decides or manages for others does.

const NOW = new Date('2026-01-01T00:00:00Z');
const PASSWORD = 'Default-Teacher-42';
const ME = { userId: 'u-dee', teacherId: 't-dee', email: 'dee@kindertech.test' };
const GUIDE = 'g-dropoff';
const MISSION = 'm-routines';
/** Another teacher at the same level — a default teacher can't give them points or take any off. */
const COLLEAGUE = 't-cara';

let server: LiveServer;
let dee: Caller;

beforeAll(async () => {
  await resetTables(sensitiveAccessLogs, purchaseRequestLogs, purchaseRequests, bugReports, featureRequests, sopFavorites, sopTemplateRevisions, sopSteps,
    sopTemplates, teacherMissionProgress, careerMissions, users, teachers, positions, authRoleViews, authRoleModules, authRoles);
  await db.insert(authRoles).values({ id: 'role-teacher', name: 'Teacher', createdAt: NOW, updatedAt: NOW });
  await db.insert(authRoleModules).values({ id: 'arm-teacher-op', authRoleId: 'role-teacher', module: 'OPERATION', createdAt: NOW });
  await db.insert(positions).values({ positionId: 'EI', name: 'Junior EI', authRoleId: 'role-teacher', createdAt: NOW, updatedAt: NOW });
  await db.insert(teachers).values([
    { id: ME.teacherId, name: 'Dee Default', color: '#7c3aed', positionId: 'EI', createdAt: NOW, updatedAt: NOW },
    { id: COLLEAGUE, name: 'Cara Colleague', color: '#2563eb', positionId: 'EI', createdAt: NOW, updatedAt: NOW },
  ]);
  await db.insert(users).values({
    id: ME.userId, email: ME.email, name: 'Dee Default', passwordHash: await bcrypt.hash(PASSWORD, 4),
    role: 'USER', activated: true, teacherId: ME.teacherId, createdAt: NOW, updatedAt: NOW,
  });
  await db.insert(sopTemplates).values({ id: GUIDE, title: 'Morning drop-off', createdAt: NOW, updatedAt: NOW });
  await db.insert(sopSteps).values({ id: 's1', sopTemplateId: GUIDE, section: 'Arrival', title: 'Greet the parent', createdAt: NOW, updatedAt: NOW });
  await db.insert(careerMissions).values({ id: MISSION, positionId: 'EI', title: 'Master routines', category: 'CLASSROOM', createdAt: NOW, updatedAt: NOW });
  server = await startLiveServer();
  dee = await signIn(server.base, ME.email, PASSWORD);
}, 120_000);
afterAll(async () => {
  await server?.close();
  await pool.end();
});

const ok = (status: number) => status >= 200 && status < 300;

describe('Security — a default teacher can do their everyday work', () => {
  it('has the Operation module and no approval views, exactly as real teachers are set up', async () => {
    const r = await dee.call('GET', '/api/me/permissions');
    expect(r.body).toMatchObject({ isAdmin: false, modules: ['OPERATION'], views: [] });
  });

  it('reads guides, suggests a new one, stars one, and follows their own suggestions', async () => {
    for (const [method, path, body] of [
      ['GET', '/api/sop-templates'],
      ['GET', `/api/sop-steps?sopTemplateId=${GUIDE}`],
      ['POST', '/api/sop-revisions', { title: 'Fire drill', goal: 'Everyone out safely', steps: [{ section: 'Main', title: 'Line up' }] }],
      ['GET', '/api/sop-revisions'],
      ['PUT', `/api/sop-favorites/${GUIDE}`],
      ['GET', '/api/sop-favorites'],
    ] as [string, string, unknown?][]) {
      const r = await dee.call(method, path, body);
      expect(ok(r.status), `${method} ${path} → ${r.status} ${JSON.stringify(r.body)}`).toBe(true);
    }
  });

  it('requests an item, reports a bug, sends a feature idea, and sees their own incidents, facility reports and requests', async () => {
    for (const [method, path, body] of [
      ['POST', '/api/purchase-requests', { item: 'Glue sticks', quantity: '10', purpose: 'Class 2' }],
      ['GET', '/api/purchase-requests/mine'],
      ['POST', '/api/bug-reports', { title: 'Save does nothing', message: 'Tapped save on Steps and nothing happened.' }],
      ['POST', '/api/feature-requests', { title: 'Dark mode', message: 'A darker look for evening planning.' }],
      ['GET', '/api/incidents/mine'],
      ['GET', '/api/facility-issues/mine'],
    ] as [string, string, unknown?][]) {
      const r = await dee.call(method, path, body);
      expect(ok(r.status), `${method} ${path} → ${r.status} ${JSON.stringify(r.body)}`).toBe(true);
    }
  });

  it('works on their own quests — pins one and submits it for review — and sees their own points and appraisals', async () => {
    for (const [method, path, body] of [
      ['PUT', `/api/teachers/${ME.teacherId}/missions/${MISSION}/target`, { isTargeted: true }],
      ['PUT', `/api/teachers/${ME.teacherId}/missions/${MISSION}/progress`, { status: 'UNDER_REVIEW' }],
      ['GET', `/api/teachers/${ME.teacherId}/points`],
      ['GET', `/api/teachers/${ME.teacherId}/appraisals`],
    ] as [string, string, unknown?][]) {
      const r = await dee.call(method, path, body);
      expect(ok(r.status), `${method} ${path} → ${r.status} ${JSON.stringify(r.body)}`).toBe(true);
    }
  });
});

describe('Security — a default teacher cannot approve, decide or manage', () => {
  /** Every approval / decision / management action — each must be refused. */
  const MANAGER_ACTIONS: [string, string, unknown?][] = [
    // How-To Guides — reviewing suggestions and editing the live guides.
    ['POST', '/api/sop-revisions/any/approve'],
    // How-To Guides — making (or replacing) a guide's AI poster.
    ['POST', '/api/sop-templates/any/poster/draft'],
    ['POST', '/api/sop-templates/any/poster/accept'],
    // Practice observations — certifying a trainee, or sending them back for more training.
    ['POST', '/api/sop-observations/any/advance', {}],
    ['POST', '/api/sop-observations/any/send-back', { stepResults: [] }],
    ['POST', '/api/sop-revisions/any/reject', { reviewNote: 'no' }],
    ['POST', '/api/sop-revisions/any/trial'],
    ['POST', '/api/sop-revisions/any/return', { reviewNote: 'change it' }],
    ['PATCH', '/api/sop-revisions/any', { title: 'x', steps: [] }],
    ['POST', '/api/sop-templates', { title: 'x' }],
    ['PATCH', `/api/sop-templates/${GUIDE}`, { title: 'Renamed' }],
    ['DELETE', `/api/sop-templates/${GUIDE}`],
    ['POST', '/api/sop-steps', { sopTemplateId: GUIDE, section: 'x', title: 'x' }],
    // Shopping list.
    ['GET', '/api/purchase-requests/shopping-list'],
    ['POST', '/api/purchase-requests/approve-all'],
    ['POST', '/api/purchase-requests/any/approve'],
    ['POST', '/api/purchase-requests/any/not-buying', { reason: 'no' }],
    // Incidents and facilities — the office's queues.
    ['GET', '/api/incidents'],
    ['PATCH', '/api/incidents/any', { status: 'CLOSED' }],
    ['GET', '/api/facility-issues'],
    ['PATCH', '/api/facility-issues/any/status', { status: 'DONE' }],
    // Points, rewards, appraisals, quests — HR's decisions about people (including themselves).
    ['POST', `/api/teachers/${ME.teacherId}/points/grant`, { amount: 100, label: 'self' }],
    ['POST', `/api/teachers/${COLLEAGUE}/points/grant`, { amount: 100, label: 'Helped me out' }],
    ['POST', `/api/teachers/${COLLEAGUE}/points/grant`, { amount: -100, label: 'Took my stickers' }],
    ['PATCH', '/api/redemptions/any', { status: 'delivered' }],
    ['POST', '/api/redemptions/any/cancel', { reason: 'x' }],
    // Answering an ask to use a received reward — whole-school HR’s; asking for a colleague’s — only they may.
    ['POST', '/api/redemptions/any/approve-use'],
    ['POST', '/api/redemptions/any/decline-use', { reason: 'x' }],
    ['POST', `/api/teachers/${COLLEAGUE}/rewards/any/use`, {}],
    ['POST', `/api/teachers/${COLLEAGUE}/rewards/any/withdraw-use`],
    // Paying a receipt reward back, undoing it, its payment record and a reward's switch-off count — whole-school HR's (ADR 0073).
    ['POST', '/api/redemptions/any/mark-paid', { paidOn: '2026-12-01' }],
    ['POST', '/api/redemptions/any/mark-not-paid', { reason: 'Paid twice' }],
    ['GET', '/api/redemptions/any/payments'],
    ['GET', '/api/redemptions?view=pay&paid=0'],
    ['GET', '/api/points/rewards/any/freed-by-use-approval-off'],
    // Correcting or removing anyone's grant — whole-school HR with “Grant points” only (BR-PTS-8).
    ['PATCH', '/api/transactions/any', { amount: 1, reason: 'Entered wrongly' }],
    ['POST', '/api/transactions/any/remove', { reason: 'Entered wrongly' }],
    // Spending a colleague's points — only the person themselves may (BR-PTS-33).
    ['POST', `/api/teachers/${COLLEAGUE}/rewards/redeem`, { rewardId: 'any' }],
    ['POST', `/api/teachers/${COLLEAGUE}/points/seen`],
    // Deciding a colleague's points request — whoever may grant that person points (ADR 0045).
    ['GET', '/api/points/requests'],
    ['POST', '/api/points/requests/any/approve', { amount: 10 }],
    ['POST', '/api/points/requests/any/decline', { reason: 'No' }],
    // Taking a nomination's photo or video down — whole-school HR's (ADR 0054 C).
    ['POST', '/api/points/request-files/any/remove'],
    ['POST', `/api/teachers/${ME.teacherId}/appraisals`, { score: 100 }],
    // A new joiner's onboarding — HR's page, ticking HR's tasks, "Mark all done", "Update to latest steps" and completing it
    // are whole-school HR's, even on their own record (staff-onboarding.md BR-ONB-21, 25; AC-ONB-17).
    ['GET', `/api/staff-onboarding/${ME.teacherId}`],
    ['PUT', `/api/teachers/${ME.teacherId}/onboarding/tick`, { index: 0, done: true, stepsKey: 'x' }],
    ['POST', `/api/teachers/${ME.teacherId}/onboarding/mark-all`, { list: 'own' }],
    ['POST', `/api/teachers/${ME.teacherId}/onboarding/update-steps`, { lists: ['own'] }],
    ['POST', `/api/teachers/${ME.teacherId}/onboarding/complete`],
    // Appraising with a form: running the schedule, and signing off someone else's.
    ['GET', '/api/appraisal-schedules'],
    ['GET', '/api/appraisal-schedules/created'],
    ['GET', '/api/performance/staff'],
    ['POST', '/api/appraisals/start', { teacherId: ME.teacherId, familyId: 'any', year: 2026, month: 0 }],
    ['POST', '/api/appraisal-schedules', { familyId: 'any', teacherIds: [ME.teacherId], repeat: 'MONTHLY', dayOfMonth: 1, monthOfYear: null, startsOn: '2026-01-01' }],
    ['DELETE', '/api/appraisal-schedules/any'],
    ['POST', '/api/appraisal-schedules/any/create-now'],
    ['POST', '/api/appraisal-runs/any/approve'],
    ['POST', '/api/appraisal-runs/any/send-back', { reason: 'redo' }],
    ['DELETE', '/api/appraisal-runs/any'],
    ['POST', '/api/staff-joins/any/approve'],
    ['POST', '/api/career-missions', { title: 'x' }],
    // Bug reports are fixed by the Tools team.
    ['POST', '/api/bug-reports/any/resolve'],
    // Publishing (or taking back) a month's profit sharing — the Finance Manager's.
    ['POST', '/api/profit-sharing/publications/2025/0/publish'],
    ['POST', '/api/profit-sharing/publications/2025/0/unpublish', { reason: 'x' }],
    // …and the annual bonus, on its own (ADR 0090).
    ['POST', '/api/annual-bonus/publications/2025/0/publish', { hit: false, amount: 0, seen: { hit: false, amount: 0 } }],
    ['POST', '/api/annual-bonus/publications/2025/0/unpublish', { reason: 'x' }],
    // Hiding school news — whoever runs enrolment (Students).
    ['POST', '/api/school-news/any/hide'],
    // Staff notices — posting, managing, reminding and seeing who read one need "Post staff notices"; so does its setting.
    ['GET', '/api/staff-notices/manage'],
    ['GET', '/api/staff-notices/drafts'],
    ['GET', '/api/staff-notices/audience-count?everyone=true'],
    ['POST', '/api/staff-notices', { title: 'x', body: 'x', audience: { everyone: true }, showUntil: null, action: 'post' }],
    ['PATCH', '/api/staff-notices/any', { title: 'x', body: 'x', audience: { everyone: true }, showUntil: null, version: 1 }],
    ['DELETE', '/api/staff-notices/any'],
    ['POST', '/api/staff-notices/any/post', { version: 1 }],
    ['POST', '/api/staff-notices/any/pin', { pinned: true }],
    ['POST', '/api/staff-notices/any/withdraw'],
    ['POST', '/api/staff-notices/any/restore'],
    ['POST', '/api/staff-notices/any/remind'],
    ['GET', '/api/staff-notices/any/read-list'],
    ['GET', '/api/staff-notices/any/history'],
    ['PATCH', '/api/settings/staff_notice_show_days', { value: 10 }],
    // …and, since the notice kinds are fixed (ADR 0075), the pin days for new enrolments and the board switches.
    ['PATCH', '/api/settings/school_news_show_days', { value: 5 }],
    ['PATCH', '/api/settings/school_news_enrolments', { value: false }],
    ['PATCH', '/api/settings/notice_board_profit_sharing', { value: false }],
    ['PATCH', '/api/settings/notice_board_annual_bonus', { value: false }],
    ['PATCH', '/api/settings/notice_board_visits', { value: false }],
    ['PATCH', '/api/settings/notice_board_events', { value: false }],
    // School events — listing, checking, the staff picker, adding, changing, confirming, cancelling, deleting and the
    // history need "Manage school events" (ADR 0022). Postpone and Share are gone (ADR 0025).
    ['GET', '/api/school-events'],
    ['GET', '/api/school-events/check?firstDay=2026-12-12&lastDay=2026-12-12&everyone=true'],
    ['GET', '/api/school-events/staff'],
    ['POST', '/api/school-events', { title: 'x', body: null, place: null, firstDay: '2099-01-01', lastDay: '2099-01-01', startMinute: null, endMinute: null, audience: { everyone: true, branchIds: [], departmentIds: [] }, inChargeTeacherId: null }],
    ['PATCH', '/api/school-events/any', { title: 'x', body: null, place: null, firstDay: '2099-01-01', lastDay: '2099-01-01', startMinute: null, endMinute: null, audience: { everyone: true, branchIds: [], departmentIds: [] }, inChargeTeacherId: null, version: 1 }],
    ['DELETE', '/api/school-events/any'],
    ['POST', '/api/school-events/any/confirm', { version: 1 }],
    ['POST', '/api/school-events/any/cancel', { reason: 'x' }],
    ['GET', '/api/school-events/any/history'],
    // …the year view, copying a year's plan, managers' notes (BR-EV-43, 45, 46)…
    ['GET', '/api/school-events?view=year&year=2026'],
    ['GET', '/api/school-events/copy-plan?year=2026'],
    ['POST', '/api/school-events/copy-plan', { year: 2026, ids: ['any'] }],
    ['PUT', '/api/school-events/any/notes', { notes: 'x', notesUpdatedAt: null }],
    // …and Settings → Event stages (BR-EV-39).
    ['GET', '/api/school-event-stages'],
    ['POST', '/api/school-event-stages', { name: 'x' }],
    ['PUT', '/api/school-event-stages/any', { name: 'x' }],
    ['POST', '/api/school-event-stages/reorder', { orderedIds: ['any'] }],
    ['DELETE', '/api/school-event-stages/any?moveTo=other'],
    // Medical claims (ADR 0059): recording, editing, deleting, paying and the limits are HR with pay, on their staff.
    ['GET', '/api/medical-claims'],
    ['PUT', '/api/medical-claims/settings', { amountSen: 20000, period: 'QUARTER' }],
    ['POST', '/api/medical-claims/staff/any/claims', { visitDate: '2026-12-01', clinic: 'x', amountSen: 100 }],
    ['PATCH', '/api/medical-claims/staff/any/claims/any', { visitDate: '2026-12-01', clinic: 'x', amountSen: 100, version: 1 }],
    ['DELETE', '/api/medical-claims/staff/any/claims/any?version=1'],
    ['POST', '/api/medical-claims/staff/any/claims/any/paid', { paidOn: '2026-12-01', reference: '', version: 1 }],
    ['POST', '/api/medical-claims/staff/any/claims/any/not-paid', { reason: 'x', version: 1 }],
    // A person's own limit: read for the staff record's Edit, changed with the record's one Save (ADR 0061).
    ['GET', '/api/medical-claims/staff/any/limit'],
    ['PUT', '/api/planner/teachers/any', { medicalOwnLimitSen: 0 }],
    ['PATCH', '/api/settings/medical_claim_limit', { value: { amountSen: 20000, period: 'QUARTER' } }],
    // Training & qualification (1.268.0): the settings are HR with pay; a person's training and tier are changed by HR with
    // pay on their team — never a colleague, never through the general settings save.
    ['GET', '/api/pay-incentives/settings'],
    ['PUT', '/api/pay-incentives/settings/training', { allowanceSen: 0, minOptional: 0, courses: [] }],
    ['PUT', '/api/pay-incentives/settings/tiers', { tiers: [] }],
    ['GET', `/api/teachers/${COLLEAGUE}/pay-incentives`],
    ['PUT', `/api/teachers/${COLLEAGUE}/pay-incentives/training`, { semester: '2026-S2', courseIds: [] }],
    // External training (ADR 0095 §5): a colleague's training record is ticked and read only by whoever records for them.
    ['PUT', `/api/teachers/${COLLEAGUE}/training/records`, { semester: '2026-S2', courseIds: [], baseCourseIds: [] }],
    ['GET', `/api/teachers/${COLLEAGUE}/training/records`],
    // …and a colleague's training proof is approved or rejected only by whoever records for them (ADR 0095 §4).
    ['POST', `/api/teachers/${COLLEAGUE}/training/proofs/any/approve`],
    ['POST', `/api/teachers/${COLLEAGUE}/training/proofs/any/reject`, { reason: 'no' }],
    ['PUT', `/api/teachers/${COLLEAGUE}/pay-incentives/tier`, { tierId: null }],
    ['PATCH', '/api/settings/required_training', { value: [] }],
    ['PATCH', '/api/settings/qualification_tiers', { value: [] }],
    // Feature requests are read and reviewed by admins.
    ['GET', '/api/feature-requests'],
    ['POST', '/api/feature-requests/any/review'],
  ];

  it('is refused every approval and manager action', async () => {
    const allowed: string[] = [];
    for (const [method, path, body] of MANAGER_ACTIONS) {
      const r = await dee.call(method, path, body);
      // Refused (403) — or, for a made-up staff id in the address, “no longer there” before any gate (ADR 0093).
      const goneId = r.status === 404 && r.body?.message === 'This staff member is no longer there.';
      if (r.status !== 403 && !goneId) allowed.push(`${method} ${path} → ${r.status}`);
    }
    expect(allowed).toEqual([]);
  }, 60_000); // ~90 calls over HTTP — ~2 s alone, past the 5-second default when the machine is busy (timed out 2026-12-15, just after a MySQL restart)

  it('cannot mark their own quest complete — HR or a supervisor approves it', async () => {
    const r = await dee.call('PUT', `/api/teachers/${ME.teacherId}/missions/${MISSION}/progress`, { status: 'COMPLETED' });
    expect(r.status).toBe(403);
    expect(r.body.message).toMatch(/submit it for review/);
  });
});
