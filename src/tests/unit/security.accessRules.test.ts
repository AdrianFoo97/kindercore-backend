import { describe, it, expect } from 'vitest';
import { ARCHITECTURE } from '../../architecture/architecture.generated.js';
import { APPROVED_ANY_SIGNED_IN } from '../securityPolicy.js';

// Every endpoint that requires sign-in must ALSO say who among signed-in
// users may use it — admin, a module (HR, Finance…), a view, or "this
// teacher's own record" — unless it's on this list with a reason. Before
// this, 183 endpoints let any signed-in account through (any teacher could
// grant themselves points, change allowances, read resumes, invite admins).
//
// To add a new endpoint for every signed-in user: list it here WITH the
// reason, and make sure it's read-only reference data or scoped to the
// caller inside the handler.

// The approved list lives in ../securityPolicy.ts (shared with the live HTTP sweep).

// …plus the HRMS team / pay rules (teamAccess.middleware).
const GATES = /^(adminMiddleware|superadminMiddleware|requireModule\(|requireAnyModule\(|requireView\(|selfOrModule\(|selfOrTeam\(|selfOrLineManager\(|teamMember\(|selfOrTeamPay\(|teamPay\(|payrollAccess\(|wholeSchoolHr\(|hrWithPay\(|trainingListAccess\(|trainingRecorder\(|selfOrTrainingRecorder\(|settingKeyOwner\(|ownTeacher\(|selfOrLineAbove\(|plannerOrHr\(|pointsGranter\(|pointsCorrector\(|pointsReader\(|strengthsReader\(|boardPhotoLink\(|guidesReader\(|selfOrWholeSchoolHr\(|shadowingSetter\()/;
const endpoints = ARCHITECTURE.routeGroups.flatMap(g => g.endpoints);
const key = (e: { method: string; path: string }) => `${e.method} ${e.path}`;
const signedInOnly = endpoints.filter(e => e.middleware.includes('authMiddleware') && !e.middleware.some(m => GATES.test(m)));

describe('Security — every sensitive area is limited to the right role', () => {
  it('every signed-in endpoint has a role/module/ownership rule, or an approved reason not to', () => {
    const unapproved = signedInOnly.map(key).filter(k => !(k in APPROVED_ANY_SIGNED_IN));
    expect(unapproved, 'Add a role/module gate, or approve with a reason in APPROVED_ANY_SIGNED_IN').toEqual([]);
  });

  it('the approved list has nothing stale', () => {
    const actual = new Set(signedInOnly.map(key));
    expect(Object.keys(APPROVED_ANY_SIGNED_IN).filter(k => !actual.has(k))).toEqual([]);
  });

  it('nothing open to every signed-in user can change data, except filing a bug report or a feature request, an incident report, a facility issue, a purchase request (or editing your own), a guide proposal (or resending your own) and its step photos, choosing and reading your own notifications, seeing and confirming staff notices, seeing school news and marking a school event seen (your own records), moving the stage of an event you’re in charge of (the server checks who), or your own profile photo and display name', () => {
    const writes = signedInOnly.filter(e => e.method !== 'GET').map(key).sort();
    expect(writes).toEqual([
      'DELETE /api/auth/me/photo', 'DELETE /api/purchase-requests/:id', 'PATCH /api/purchase-requests/:id',
      'POST /api/bug-reports', 'POST /api/facility-issues', 'POST /api/feature-requests', 'POST /api/incidents',
      'POST /api/notifications/:id/read', 'POST /api/notifications/read-all', 'POST /api/purchase-requests',
      'POST /api/purchase-requests/:id/bought-myself', 'POST /api/school-events/:id/seen', 'POST /api/school-events/:id/stage', 'POST /api/school-news/seen', 'POST /api/sop-revisions', 'POST /api/sop-revisions/:id/resubmit', 'POST /api/sop-revisions/:id/submit', 'POST /api/sop-steps/images',
      'POST /api/staff-notices/:id/confirm', 'POST /api/staff-notices/:id/seen', 'POST /api/upload/bug-report-photos',
      'PUT /api/auth/me/display-name', 'PUT /api/auth/me/photo', 'PUT /api/notifications/settings',
    ]);
  });

  it('only shopping-list managers can see the shopping list, approve it, tick items off or see receipts', () => {
    for (const [m, p] of [
      ['POST', '/api/purchase-requests/approve-all'], ['POST', '/api/purchase-requests/:id/approve'],
      ['GET', '/api/purchase-requests/shopping-list'], ['POST', '/api/purchase-requests/:id/bought'],
      ['POST', '/api/purchase-requests/:id/not-buying'], ['POST', '/api/purchase-requests/:id/back-to-list'],
      ['GET', '/api/purchase-requests/:id/receipt'], ['PUT', '/api/purchase-requests/:id/note'],
    ] as const) {
      expect(gateOf(m, p)?.[0], `${m} ${p}`).toBe("requireView('OPERATION_PURCHASE_MANAGE')");
    }
  });

  it('only facility managers can see every facility issue or change its status', () => {
    expect(gateOf('GET', '/api/facility-issues')).toEqual(["requireView('OPERATION_FACILITY_MANAGE')"]);
    expect(gateOf('PATCH', '/api/facility-issues/:id/status')).toEqual(["requireView('OPERATION_FACILITY_MANAGE')"]);
  });

  it('only holders of “Publish the annual bonus” can publish or take back a month’s annual bonus, and only the Analysis module reads the months (ADR 0090)', () => {
    expect(gateOf('GET', '/api/annual-bonus/publications')).toEqual(['requireModule(MODULES.ANALYSIS)']);
    // One function gate each (which function is proven over HTTP: finance.annualBonusPublish — a role with only
    // "Publish profit sharing" is refused).
    for (const action of ['publish', 'unpublish']) {
      const gate = gateOf('POST', `/api/annual-bonus/publications/:year/:month/${action}`);
      expect(gate, action).toHaveLength(1);
      expect(gate![0], action).toMatch(/^requireView\(/);
    }
  });

  it('only incident managers can see every incident report or follow one up', () => {
    expect(gateOf('GET', '/api/incidents')).toEqual(["requireView('OPERATION_INCIDENT_MANAGE')"]);
    expect(gateOf('PATCH', '/api/incidents/:id')).toEqual(["requireView('OPERATION_INCIDENT_MANAGE')"]);
    expect(gateOf('POST', '/api/incidents/:id/log')).toEqual(["requireView('OPERATION_INCIDENT_MANAGE')"]);
  });

  // The access gate(s) only — not sign-in, and not the access-log recorder. A route that names a teacher first checks the
  // id is the stored one (ADR 0093): that is asserted here, right after sign-in, and the gates after it are returned.
  const storedCheckOf = (path: string) => (/\/:teacherId(\/|$)/.test(path) ? 'storedTeacherParam()' : /\/planner\/teachers\/:id$/.test(path) ? "storedTeacherParam('id')" : null);
  const gateOf = (method: string, path: string) => {
    const chain = endpoints.find(e => e.method === method && e.path === path)?.middleware
      .filter(m => m !== 'authMiddleware' && !m.startsWith('logSensitiveAccess(')) ?? null;
    const stored = storedCheckOf(path);
    if (!chain || !stored) return chain;
    expect(chain[0], `${method} ${path}: the stored-id check comes first`).toBe(stored);
    return chain.slice(1);
  };

  it('every read of pay, finance, appraisal or applicant records is written to the access log', () => {
    const logged: [string, string, string][] = [
      ['GET', '/api/finance/summary', 'FINANCE'], ['GET', '/api/profit-sharing/publications', 'FINANCE'], ['GET', '/api/annual-bonus/publications', 'FINANCE'],
      ['POST', '/api/operating-cost/import/read', 'FINANCE'], ['GET', '/api/operating-cost/import/notices', 'FINANCE'], ['GET', '/api/operating-cost/import/history', 'FINANCE'],
      ['GET', '/api/salary/teachers', 'PAYROLL'], ['GET', '/api/salary/payroll-by-month', 'PAYROLL'],
      ['GET', '/api/salary/teacher-weights-by-month', 'PAYROLL'], ['GET', '/api/salary/employer-contributions', 'PAYROLL'],
      ['GET', '/api/teachers/:teacherId/allowances', 'STAFF_PAY'], ['GET', '/api/teachers/:teacherId/pay-pools', 'STAFF_PAY'], ['GET', '/api/salary/teachers/:teacherId', 'STAFF_PAY'],
      ['GET', '/api/salary/teachers/:teacherId/seniority', 'STAFF_PAY'],
      ['GET', '/api/teachers/:teacherId/appraisals', 'APPRAISALS'], ['GET', '/api/appraisals/overview', 'APPRAISALS'],
      ['GET', '/api/appraisal-schedules', 'APPRAISALS'], ['GET', '/api/appraisal-schedules/created', 'APPRAISALS'], ['GET', '/api/appraisal-runs/tasks', 'APPRAISALS'], ['GET', '/api/appraisal-runs/:id', 'APPRAISALS'],
      ['GET', '/api/candidates/:id/resume', 'APPLICANTS'],
      // Reward receipts (ADR 0073): HR's lists carry spends and paid references; the payment record; a receipt's file.
      ['GET', '/api/redemptions', 'REWARD_RECEIPTS'], ['GET', '/api/redemptions/:id/payments', 'REWARD_RECEIPTS'],
      ['GET', '/api/teachers/:teacherId/rewards/:id/receipts/:receiptId/files/:fileId', 'REWARD_RECEIPTS'],
    ];
    for (const [m, p, area] of logged) {
      const mw = endpoints.find(e => e.method === m && e.path === p)?.middleware ?? [];
      expect(mw, `${m} ${p}`).toContain(`logSensitiveAccess('${area}')`);
      // Recorded only after the gate has let the request through.
      expect(mw.indexOf(`logSensitiveAccess('${area}')`), `${m} ${p}`).toBe(mw.length - 1);
    }
  });

  it('your favourite guides are for every staff member, or an office login with the Operation module — and nothing else uses that rule (ADR 0068)', () => {
    const favourites = ['GET /api/sop-favorites', 'PUT /api/sop-favorites/:sopTemplateId', 'DELETE /api/sop-favorites/:sopTemplateId'];
    for (const k of favourites) { const [m, path] = k.split(' '); expect(gateOf(m, path), k).toEqual(['guidesReader()']); }
    expect(endpoints.filter(e => e.middleware.includes('guidesReader()')).map(key).sort()).toEqual([...favourites].sort());
  });

  it('only Admins can invite users, see the user list or delete users', () => {
    expect(gateOf('POST', '/api/auth/invite')).toEqual(['adminMiddleware']);
    expect(gateOf('GET', '/api/auth/users')).toEqual(['adminMiddleware']);
    expect(gateOf('DELETE', '/api/auth/users/:id')).toEqual(['adminMiddleware']);
  });

  it('pay data is limited to HR with “See pay & salaries” (for their team), Finance / Analysis, or the teacher\'s own record', () => {
    expect(gateOf('GET', '/api/salary/teachers')).toEqual(['payrollAccess()']);
    expect(gateOf('GET', '/api/salary/payroll-by-month')).toEqual(['payrollAccess()']);
    expect(gateOf('GET', '/api/salary/teachers/:teacherId')).toEqual(['selfOrTeamPay()']);
    expect(gateOf('GET', '/api/teachers/:teacherId/allowances')).toEqual(['selfOrTeamPay()']);
    expect(gateOf('PUT', '/api/teachers/:teacherId/allowances')).toEqual(['teamPay()']);
  });

  it('the training and qualification settings are HR with “See pay & salaries”; a person’s training and tier are read by them or HR with pay on their team — logged as staff pay — and changed only by HR with pay on their team (1.268.0)', () => {
    const incentives = endpoints.filter(e => e.path.includes('pay-incentives'));
    expect(incentives.map(key).sort()).toEqual([
      'GET /api/pay-incentives/settings', 'GET /api/teachers/:teacherId/pay-incentives',
      'PUT /api/pay-incentives/settings/tiers', 'PUT /api/pay-incentives/settings/training',
      'PUT /api/teachers/:teacherId/pay-incentives/tier', 'PUT /api/teachers/:teacherId/pay-incentives/training',
    ]);
    for (const [m, p] of [['GET', '/api/pay-incentives/settings'], ['PUT', '/api/pay-incentives/settings/training'], ['PUT', '/api/pay-incentives/settings/tiers']] as const) {
      expect(gateOf(m, p), `${m} ${p}`).toEqual(['hrWithPay()']);
    }
    expect(gateOf('GET', '/api/teachers/:teacherId/pay-incentives')).toEqual(['selfOrTeamPay()']);
    // Changing them: never the person themselves — teamPay() lets no one through as "self"; the handler refuses admins' own too.
    // The training ticks' old save stays behind teamPay() and answers 409 to everyone let in (ADR 0095 §6).
    expect(gateOf('PUT', '/api/teachers/:teacherId/pay-incentives/training')).toEqual(['teamPay()']);
    expect(gateOf('PUT', '/api/teachers/:teacherId/pay-incentives/tier')).toEqual(['teamPay()']);
    expect(incentives.filter(e => e.middleware.includes("logSensitiveAccess('STAFF_PAY')")).map(key)).toEqual(['GET /api/teachers/:teacherId/pay-incentives']);
  });

  it('the external training course list is read and saved only behind trainingListAccess() — the list function or pay, in the HR module, or an admin (ADR 0095)', () => {
    const list = endpoints.filter(e => e.path.startsWith('/api/training/'));
    expect(list.map(key).sort()).toEqual(['GET /api/training/courses', 'PUT /api/training/courses']);
    for (const [m, p] of [['GET', '/api/training/courses'], ['PUT', '/api/training/courses']] as const) {
      expect(gateOf(m, p), `${m} ${p}`).toEqual(['trainingListAccess()']);
    }
  });

  it('a person’s external training record is ticked only behind trainingRecorder() and read only behind selfOrTrainingRecorder() — “Record staff training” for their scope, or an admin; never pay (ADR 0095 §5)', () => {
    const records = endpoints.filter(e => e.path === '/api/teachers/:teacherId/training/records');
    expect(records.map(key).sort()).toEqual(['GET /api/teachers/:teacherId/training/records', 'PUT /api/teachers/:teacherId/training/records']);
    expect(gateOf('PUT', '/api/teachers/:teacherId/training/records')).toEqual(['trainingRecorder()']);
    expect(gateOf('GET', '/api/teachers/:teacherId/training/records')).toEqual(['selfOrTrainingRecorder()']);
  });

  it('a person’s training proofs are decided only behind trainingRecorder(), and their files opened only behind selfOrTrainingRecorder() and written to the access log as Training proofs (ADR 0095 §3 to §5)', () => {
    const proofs = endpoints.filter(e => e.path.startsWith('/api/teachers/:teacherId/training/proofs'));
    expect(proofs.map(key).sort()).toEqual([
      'DELETE /api/teachers/:teacherId/training/proofs/:proofId',
      'GET /api/teachers/:teacherId/training/proofs/:proofId/files/:fileId',
      'POST /api/teachers/:teacherId/training/proofs',
      'POST /api/teachers/:teacherId/training/proofs/:proofId/approve',
      'POST /api/teachers/:teacherId/training/proofs/:proofId/reject',
    ]);
    for (const decide of ['approve', 'reject']) {
      expect(gateOf('POST', `/api/teachers/:teacherId/training/proofs/:proofId/${decide}`), decide).toEqual(['trainingRecorder()']);
    }
    const file = '/api/teachers/:teacherId/training/proofs/:proofId/files/:fileId';
    expect(gateOf('GET', file)).toEqual(['selfOrTrainingRecorder()']);
    expect(endpoints.find(e => e.method === 'GET' && e.path === file)?.middleware).toContain("logSensitiveAccess('TRAINING_PROOFS')");
    // Sending and withdrawing are the person's own: each has a gate of its own (the first test refuses one without).
    // (The staff's own reads are pinned in the next test.)
    // The owner gate runs before the upload, so nobody else's files reach the disk.
    expect(gateOf('POST', '/api/teachers/:teacherId/training/proofs')).toEqual(["ownTeacher('teacherId', OWN_PROOFS_ONLY)", 'trainingProofFilesUpload']);
    expect(gateOf('DELETE', '/api/teachers/:teacherId/training/proofs/:proofId')).toEqual(["ownTeacher('teacherId', OWN_WITHDRAW_ONLY)"]);
  });

  it('a person’s own training pages are read only behind ownTeacher() with “You can only open your own training here.” — never recorders or admins, and not in the access log (ADR 0095 §8)', () => {
    const own = endpoints.filter(e => e.path.startsWith('/api/teachers/:teacherId/training/external'));
    expect(own.map(key).sort()).toEqual(['GET /api/teachers/:teacherId/training/external', 'GET /api/teachers/:teacherId/training/external/:courseId']);
    for (const e of own) {
      expect(gateOf(e.method, e.path), key(e)).toEqual(["ownTeacher('teacherId', OWN_TRAINING_ONLY)"]);
      expect(e.middleware.some(m => m.startsWith('logSensitiveAccess(')), key(e)).toBe(false);
    }
  });

  it('the school\'s finance figures are Finance / Analysis only; a teacher gets just their own pool figures', () => {
    expect(gateOf('GET', '/api/finance/summary')).toEqual(['requireAnyModule(MODULES.FINANCE, MODULES.ANALYSIS)']);
    expect(gateOf('GET', '/api/salary/teacher-weights-by-month')).toEqual(['payrollAccess()']);
    expect(gateOf('GET', '/api/teachers/:teacherId/pay-pools')).toEqual(['selfOrTeamPay()']);
  });

  it('only “Grant points” holders grant or take off points (for their team, never their own), only whole-school HR with “Grant points” corrects or removes one and only whole-school HR reads the correction log; a teacher\'s points are read by them or their team HR, but spent — redeem, seen — only by them (BR-PTS-8, 33, 36)', () => {
    expect(gateOf('POST', '/api/teachers/:teacherId/points/grant')).toEqual(['pointsGranter()']);
    expect(gateOf('PATCH', '/api/transactions/:id')).toEqual(['pointsCorrector()']);
    expect(gateOf('POST', '/api/transactions/:id/remove')).toEqual(['pointsCorrector()']);
    expect(gateOf('GET', '/api/teachers/:teacherId/points/changes')).toEqual(['wholeSchoolHr()']);
    // No way left to delete a ledger row outright — a removal carries its reason; and nothing else corrects points unnoticed.
    expect(endpoints.some(e => e.method === 'DELETE' && e.path === '/api/transactions/:id')).toBe(false);
    // Approving or declining a colleague's request has the same first gate, "Grant points"; the line rule is the service's (ADR 0045).
    expect(gateOf('POST', '/api/points/requests/:id/approve')).toEqual(['pointsCorrector()']);
    expect(gateOf('POST', '/api/points/requests/:id/decline')).toEqual(['pointsCorrector()']);
    // A rule’s limit per person received (ADR 0071): one person’s counts behind the same gate as granting them points; one
    // rule’s counts for everyone behind “Grant points”, the service leaving out anyone outside the reader’s line.
    expect(gateOf('GET', '/api/teachers/:teacherId/points/received-this-month')).toEqual(['pointsGranter()']);
    expect(gateOf('GET', '/api/points/received-this-month')).toEqual(['pointsCorrector()']);
    expect(endpoints.filter(e => e.middleware.includes('pointsCorrector()')).map(key).sort()).toEqual([
      'GET /api/points/received-this-month', 'PATCH /api/transactions/:id', 'POST /api/points/requests/:id/approve',
      'POST /api/points/requests/:id/decline', 'POST /api/transactions/:id/remove',
    ]);
    expect(endpoints.filter(e => e.middleware.includes('pointsGranter()')).map(key).sort())
      .toEqual(['GET /api/teachers/:teacherId/points/received-this-month', 'POST /api/teachers/:teacherId/points/grant']);
    expect(gateOf('GET', '/api/teachers/:teacherId/points')).toEqual(['selfOrTeam()']);
    expect(gateOf('GET', '/api/teachers/:teacherId/rewards')).toEqual(['selfOrTeam()']);
    expect(gateOf('GET', '/api/teachers/:teacherId/points/standings')).toEqual(['selfOrTeam()']);
    for (const [m, p] of [
      ['POST', '/api/teachers/:teacherId/rewards/redeem'], ['POST', '/api/teachers/:teacherId/points/seen'],
    ] as const) {
      expect(gateOf(m, p), `${m} ${p}`).toEqual(['ownTeacher()']);
    }
    // The reward goal is gone (BR-PTS-76): no route sets or clears one, for anyone.
    expect(endpoints.filter(e => e.path.includes('/points/goal')).map(key)).toEqual([]);
  });

  it('HR’s staff points list — everyone’s balance and last grant — and the waiting points requests are only for HR with “Grant points” or whole-school HR, and admins; nothing else uses that rule (B10; ADR 0045)', () => {
    expect(gateOf('GET', '/api/points/staff')).toEqual(['pointsReader()']);
    expect(gateOf('GET', '/api/points/requests')).toEqual(['pointsReader()']);
    expect(endpoints.filter(e => e.middleware.includes('pointsReader()')).map(key).sort()).toEqual(['GET /api/points/requests', 'GET /api/points/staff']);
  });

  it('a colleague’s photo on the Leaderboard opens only by the link the board gave you, after signing in, and nothing else uses that rule (BR-PTS-58; ADR 0038)', () => {
    const photo = '/api/points/board-photos/:teacherId/:photoId/:exp/:sig';
    expect(endpoints.filter(e => e.middleware.includes('boardPhotoLink()')).map(key)).toEqual([`GET ${photo}`]);
    // Sign-in comes first: the link is checked against the account, it never stands in for one.
    expect(endpoints.find(e => e.path === photo)!.middleware).toEqual(['authMiddleware', 'storedTeacherParam()', 'boardPhotoLink()']);
  });

  it('HR’s redemptions list and its “To deliver” card are whole-school HR’s only, and the card’s address is registered before one redemption’s, so “summary” is never read as an id (B11)', () => {
    expect(gateOf('GET', '/api/redemptions')).toEqual(['wholeSchoolHr()']);
    expect(gateOf('GET', '/api/redemptions/summary')).toEqual(['wholeSchoolHr()']);
    const at = (p: string) => endpoints.findIndex(e => e.method === 'GET' && e.path === p);
    expect(at('/api/redemptions/summary')).toBeGreaterThanOrEqual(0);
    expect(at('/api/redemptions/summary')).toBeLessThan(at('/api/redemptions/:id'));
  });

  it('asking to use a received reward, and taking the ask back, are the person’s own — the receipt upload only after the owner check; approving or declining it is whole-school HR’s (1.268.0)', () => {
    // A receipt's files (ADR 0073) are read only once the owner gate has passed, so nobody else's files reach the disk.
    expect(gateOf('POST', '/api/teachers/:teacherId/rewards/:id/use')).toEqual(['ownTeacher()', 'rewardReceiptsUpload']);
    expect(gateOf('POST', '/api/teachers/:teacherId/rewards/:id/withdraw-use')).toEqual(['ownTeacher()']);
    expect(gateOf('POST', '/api/redemptions/:id/approve-use')).toEqual(['wholeSchoolHr()']);
    expect(gateOf('POST', '/api/redemptions/:id/decline-use')).toEqual(['wholeSchoolHr()']);
  });

  it('paying a receipt reward back, undoing it and its payment record are whole-school HR’s; a receipt’s file opens only for its owner or whole-school HR; the switch-off count is HR’s, registered before one reward’s address (ADR 0073)', () => {
    expect(gateOf('POST', '/api/redemptions/:id/mark-paid')).toEqual(['wholeSchoolHr()']);
    expect(gateOf('POST', '/api/redemptions/:id/mark-not-paid')).toEqual(['wholeSchoolHr()']);
    expect(gateOf('GET', '/api/redemptions/:id/payments')).toEqual(['wholeSchoolHr()']);
    expect(gateOf('GET', '/api/teachers/:teacherId/rewards/:id/receipts/:receiptId/files/:fileId')).toEqual(['selfOrWholeSchoolHr()']);
    expect(gateOf('GET', '/api/points/rewards/:id/freed-by-use-approval-off')).toEqual(['wholeSchoolHr()']);
    // Nothing else may use the owner-or-whole-school-HR rule unnoticed: a new user is a new decision.
    expect(endpoints.filter(e => e.middleware.includes('selfOrWholeSchoolHr()')).map(key))
      .toEqual(['GET /api/teachers/:teacherId/rewards/:id/receipts/:receiptId/files/:fileId']);
    // The count’s address is a fixed word after :id, so it’s registered apart from PATCH / DELETE /points/rewards/:id — check it’s a GET of its own.
    expect(endpoints.filter(e => e.path === '/api/points/rewards/:id/freed-by-use-approval-off').map(e => e.method)).toEqual(['GET']);
  });

  it('personal tasks are written only by the person themselves, and read only by them and the people above them in the reporting line — never the timetable’s wider rule (ADR 0033); only spending points, reading one’s own medical benefit, using a received reward, asking for points for a colleague, and sending, withdrawing and reading one’s own external training share the owner-only rule (ADR 0037, 0045, 0065, 0095)', () => {
    expect(gateOf('GET', '/api/teachers/:teacherId/personal-tasks')).toEqual(['selfOrLineAbove()']);
    for (const [m, p] of [
      ['POST', '/api/teachers/:teacherId/personal-tasks'], ['PATCH', '/api/teachers/:teacherId/personal-tasks/:taskId'],
      ['DELETE', '/api/teachers/:teacherId/personal-tasks/:taskId'],
      // A points request for a colleague (ADR 0045): `:teacherId` is the one asking — only they see, send and withdraw theirs.
      ['GET', '/api/teachers/:teacherId/points/requests/options'], ['GET', '/api/teachers/:teacherId/points/requests'],
      ['POST', '/api/teachers/:teacherId/points/requests/:id/withdraw'],
    ] as const) {
      expect(gateOf(m, p), `${m} ${p}`).toEqual(['ownTeacher()']);
    }
    // Sending one carries files (ADR 0054): the owner gate runs before the upload, so nobody else's files reach the disk.
    expect(gateOf('POST', '/api/teachers/:teacherId/points/requests')).toEqual(['ownTeacher()', 'pointsRequestFilesUpload']);
    // A nomination's file is opened by its own rule in the handler (404 otherwise); taking one down is whole-school HR's.
    expect(gateOf('GET', '/api/points/requests/:id/files/:fileId')).toEqual([]);
    expect(gateOf('POST', '/api/points/request-files/:fileId/remove')).toEqual(['wholeSchoolHr()']);
    expect(gateOf('GET', '/api/teachers/:teacherId/strengths/moments/:momentId/files/:fileId')).toEqual(['strengthsReader()']);
    // A moment's sheet carries the nominator's words (ADR 0080): the same readers as the moments.
    expect(gateOf('GET', '/api/teachers/:teacherId/strengths/moments/:momentId')).toEqual(['strengthsReader()']);
    // Nothing else may use these two rules unnoticed: a new user is a new decision.
    const users = endpoints.filter(e => e.middleware.some(m => /^(ownTeacher|selfOrLineAbove)\(/.test(m))).map(key).sort();
    expect(users).toEqual([
      'DELETE /api/teachers/:teacherId/personal-tasks/:taskId',
      // One’s own external training (ADR 0095 §4, §8): sending and withdrawing a proof, and the staff pages.
      'DELETE /api/teachers/:teacherId/training/proofs/:proofId',
      'GET /api/teachers/:teacherId/medical-benefit', 'GET /api/teachers/:teacherId/personal-tasks', 'GET /api/teachers/:teacherId/points/requests',
      'GET /api/teachers/:teacherId/points/requests/options', 'GET /api/teachers/:teacherId/timetable/shadowing',
      'GET /api/teachers/:teacherId/training/external', 'GET /api/teachers/:teacherId/training/external/:courseId',
      'PATCH /api/teachers/:teacherId/personal-tasks/:taskId',
      'POST /api/teachers/:teacherId/personal-tasks', 'POST /api/teachers/:teacherId/points/requests',
      'POST /api/teachers/:teacherId/points/requests/:id/withdraw', 'POST /api/teachers/:teacherId/points/seen',
      // Using a received reward (1.268.0): the owner only, no HR or admin shortcut.
      'POST /api/teachers/:teacherId/rewards/:id/use', 'POST /api/teachers/:teacherId/rewards/:id/withdraw-use',
      'POST /api/teachers/:teacherId/rewards/redeem',
      'POST /api/teachers/:teacherId/training/proofs',
    ]);
  });

  it('shadowing is set and listed through its one either-or gate, and read only by the person themselves — never selfOrLineManager (ADR 0079; BR-PLAN-131, 139)', () => {
    expect(gateOf('GET', '/api/staff-shadowing')).toEqual(['shadowingSetter()']);
    expect(gateOf('PUT', '/api/staff-shadowing/:teacherId')).toEqual(['shadowingSetter()']);
    expect(gateOf('GET', '/api/teachers/:teacherId/timetable/shadowing')).toEqual(['ownTeacher()']);
    // A gate named for this one case (ADR 0026 superseded here only): nothing else may use it unnoticed.
    expect(endpoints.filter(e => e.middleware.includes('shadowingSetter()')).map(key).sort())
      .toEqual(['GET /api/staff-shadowing', 'PUT /api/staff-shadowing/:teacherId']);
  });

  it('every Planner request needs “Plan the timetable” — never the Tools module; only saving a staff record is shared with HR, the class and subject lists are planners’ (BR-PLAN-47, 55, 91; ADR 0034, 0051)', () => {
    const planner = endpoints.filter(e => e.path.startsWith('/api/planner/'));
    const shared = ['PUT /api/planner/teachers/:id'];
    // Staff records are HR's to add and remove; the list is for everyone signed in (the handler shapes each row).
    const hrOrEveryone = ['DELETE /api/planner/teachers/:id', 'GET /api/planner/teachers', 'POST /api/planner/teachers'];
    for (const k of shared) {
      const [m, p] = k.split(' ');
      expect(gateOf(m, p), k).toEqual(['plannerOrHr()']);
    }
    expect(gateOf('POST', '/api/planner/teachers')).toEqual(['wholeSchoolHr()']);
    expect(gateOf('DELETE', '/api/planner/teachers/:id')).toEqual(['wholeSchoolHr()']);
    expect(gateOf('GET', '/api/planner/teachers')).toEqual([]);
    const rest = planner.filter(e => !shared.includes(key(e)) && !hrOrEveryone.includes(key(e)));
    expect(rest.length).toBe(45);
    // Counting the lessons a subject's new allowed time would leave outside (BR-PLAN-121): planners only, like the rest.
    expect(gateOf('POST', '/api/planner/subjects/:id/period-check')).toEqual(["requireView('OPERATION_TIMETABLE_PLAN')"]);
    // The class and subject lists: planners and admins only (ADR 0051).
    for (const p of ['/api/planner/classrooms', '/api/planner/subjects']) expect(gateOf('GET', p), p).toEqual(["requireView('OPERATION_TIMETABLE_PLAN')"]);
    for (const e of rest) expect(gateOf(e.method, e.path), key(e)).toEqual(["requireView('OPERATION_TIMETABLE_PLAN')"]);
    // e.g. publishing, Auto-plan and the task categories
    expect(gateOf('POST', '/api/planner/timetables/:id/publish')).toEqual(["requireView('OPERATION_TIMETABLE_PLAN')"]);
    // No planner route mentions Tools any more.
    expect(planner.filter(e => e.middleware.some(m => /TOOLS/.test(m))).map(key)).toEqual([]);
    // Anyone's published timetable: the person, the line above them, planners and whole-school HR (the rule itself: HTTP tests).
    expect(gateOf('GET', '/api/teachers/:teacherId/timetable')).toEqual(['selfOrLineManager()']);
    // Only this one uses the shared gate: a new user is a new decision.
    expect(endpoints.filter(e => e.middleware.some(m => /^plannerOrHr\(/.test(m))).map(key).sort()).toEqual(shared);
  });

  it('job applicants\' details and resumes are for whole-school HR only', () => {
    expect(gateOf('GET', '/api/candidates')).toEqual(['wholeSchoolHr()']);
    expect(gateOf('GET', '/api/candidates/:id/resume')).toEqual(['wholeSchoolHr()']);
  });

  it('settings-type templates are changed only by the area whose Settings page they’re on (reward catalog and missions → HR Manager and above, positions → HR with pay, cost categories → Finance)', () => {
    for (const [m, p, gate] of [
      ['POST', '/api/points/rewards', 'wholeSchoolHr()'], ['PATCH', '/api/points/rules/:id', 'wholeSchoolHr()'],
      ['POST', '/api/points/manage/rewards/rm-values', 'wholeSchoolHr()'], ['GET', '/api/points/manage/rules', 'wholeSchoolHr()'], ['GET', '/api/points/manage/rewards', 'wholeSchoolHr()'],
      ['PUT', '/api/salary/positions/:positionId', 'hrWithPay()'], ['POST', '/api/allowance-types', 'hrWithPay()'],
      ['POST', '/api/operating-cost/categories', 'requireModule(MODULES.FINANCE)'], ['DELETE', '/api/career-missions/:id', 'wholeSchoolHr()'],
      ['POST', '/api/appraisal-templates', 'wholeSchoolHr()'], ['PUT', '/api/packages/programmes', 'requireModule(MODULES.MARKETING)'],
      ['PATCH', '/api/settings/:key', 'settingKeyOwner()'],
    ] as const) {
      expect(gateOf(m, p), `${m} ${p}`).toEqual([gate]);
    }
  });

  it('the company, integrations, AI, departments and team & access stay Admin-only', () => {
    for (const [m, p] of [
      ['PUT', '/api/ai/settings'], ['PUT', '/api/settings/company_core_values'], ['PATCH', '/api/google/calendar'], ['PUT', '/api/salary/departments/:departmentId'],
      ['POST', '/api/auth/invite'], ['PUT', '/api/auth/users/:id/auth-roles'], ['POST', '/api/auth-roles'],
    ] as const) {
      expect(gateOf(m, p), `${m} ${p}`).toEqual(['adminMiddleware']);
    }
  });

  it('only those who may post staff notices write, manage, remind or see who read a notice (Post staff notices) — and nobody can write the notice kinds, only read them (ADR 0075)', () => {
    for (const [m, p] of [
      ['GET', '/api/staff-notices/manage'], ['GET', '/api/staff-notices/drafts'], ['GET', '/api/staff-notices/audience-count'], ['POST', '/api/staff-notices'],
      ['PATCH', '/api/staff-notices/:id'], ['DELETE', '/api/staff-notices/:id'], ['POST', '/api/staff-notices/:id/post'],
      ['POST', '/api/staff-notices/:id/pin'], ['POST', '/api/staff-notices/:id/withdraw'], ['POST', '/api/staff-notices/:id/restore'],
      ['POST', '/api/staff-notices/:id/remind'], ['GET', '/api/staff-notices/:id/read-list'], ['GET', '/api/staff-notices/:id/history'],
    ] as const) {
      expect(gateOf(m, p)?.[0], `${m} ${p}`).toMatch(/^requireView\((POST_NOTICES|'HR_NOTICES_POST')\)$/);
    }
    expect(endpoints.filter(e => e.path.startsWith('/api/staff-notice-categories')).map(key)).toEqual(['GET /api/staff-notice-categories']);
  });

  it('medical claims are HR with “See pay & salaries” on their own staff, the staff app reads none of them, the Benefits card the school’s limit and only the person themselves their own totals — and every HR read of a claim or own limit is written to the access log (BR-MED-27, 31, 34; ADR 0059, 0061, 0063, 0065)', () => {
    const medical = endpoints.filter(e => e.path.startsWith('/api/medical-claims') || /^\/api\/teachers\/:teacherId\/medical-claims/.test(e.path));
    expect(medical.map(key).sort()).toEqual([
      'DELETE /api/medical-claims/staff/:teacherId/claims/:claimId',
      'GET /api/medical-claims', 'GET /api/medical-claims/benefit', 'GET /api/medical-claims/settings', 'GET /api/medical-claims/staff',
      'GET /api/medical-claims/staff/:teacherId',
      'GET /api/medical-claims/staff/:teacherId/claims/:claimId/files/:fileId', 'GET /api/medical-claims/staff/:teacherId/claims/:claimId/history',
      'GET /api/medical-claims/staff/:teacherId/limit', 'GET /api/medical-claims/staff/:teacherId/room',
      'PATCH /api/medical-claims/staff/:teacherId/claims/:claimId',
      'POST /api/medical-claims/staff/:teacherId/claims', 'POST /api/medical-claims/staff/:teacherId/claims/:claimId/not-paid',
      'POST /api/medical-claims/staff/:teacherId/claims/:claimId/paid',
      'PUT /api/medical-claims/settings',
    ]);
    // The whole list, the school's limit and the people to pick: HR with pay (whole school or their scope, in the handler).
    for (const [m, p] of [['GET', '/api/medical-claims'], ['GET', '/api/medical-claims/settings'], ['PUT', '/api/medical-claims/settings'], ['GET', '/api/medical-claims/staff']] as const) {
      expect(gateOf(m, p), `${m} ${p}`).toEqual(['hrWithPay()']);
    }
    // One person's claims: HR with pay, and that person in their scope — the receipts' upload runs only after the gate.
    for (const e of medical.filter(x => x.path.startsWith('/api/medical-claims/staff/:teacherId'))) {
      const gate = gateOf(e.method, e.path) ?? [];
      expect(gate[0], key(e)).toBe('teamPay()');
      expect(gate.slice(1), key(e)).toEqual(/\/claims(\/:claimId)?$/.test(e.path) && e.method !== 'DELETE' ? ['medicalClaimFilesUpload'] : []);
    }
    // The Benefits card: any signed-in person (APPROVED_ANY_SIGNED_IN), the school's limit only — no other gate.
    expect(gateOf('GET', '/api/medical-claims/benefit')).toEqual([]);
    // Under a staff member's own address only their Medical benefit card's totals — the person themselves, nobody else: not
    // their team lead, not HR (ADR 0065). No claim is ever there: claims are for HR only (BR-MED-34).
    expect(endpoints.filter(e => /medical/i.test(e.path) && !e.path.startsWith('/api/medical-claims')).map(key)).toEqual(['GET /api/teachers/:teacherId/medical-benefit']);
    expect(gateOf('GET', '/api/teachers/:teacherId/medical-benefit')).toEqual(['ownTeacher()']);
    // HR's reads of a claim, a record, the own limit, the room, the history or a receipt are logged as medical.
    const logged = medical.filter(e => e.middleware.includes("logSensitiveAccess('MEDICAL')")).map(key).sort();
    expect(logged).toEqual([
      'GET /api/medical-claims', 'GET /api/medical-claims/staff/:teacherId', 'GET /api/medical-claims/staff/:teacherId/claims/:claimId/files/:fileId',
      'GET /api/medical-claims/staff/:teacherId/claims/:claimId/history', 'GET /api/medical-claims/staff/:teacherId/limit',
      'GET /api/medical-claims/staff/:teacherId/room',
    ]);
    // No path ends in a file extension (the CDN would cache a private receipt).
    expect(medical.filter(e => /\.[a-z0-9]{2,4}$/i.test(e.path))).toEqual([]);
  });
});
