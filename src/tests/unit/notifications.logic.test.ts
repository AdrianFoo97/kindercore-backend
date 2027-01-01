import { describe, it, expect } from 'vitest';
import {
  NOTIFICATION_EVENTS, annualBonusPublishedMessage, appraisalSignOffMessage, grantsAudience, notificationSettings, bugReportedMessage, facilityMessage, guideSuggestedMessage, incidentMessage,
  itemRequestedMessage, newApplicationMessage, newLeadMessage, newStaffJoinMessage, onboardingSelfDoneMessage,
  costsRecordedMessage, itemBoughtMessage, mayReceive, newStudentMessage, studentWithdrawnMessage,
  myAppraisalMessage, myPointsCorrectedMessage, myPointsDeductedMessage, myPointsMessage, myReportMessage, myRequestMessage, myRewardCancelledMessage, myRewardMessage, myRewardNotPaidMessage, myRewardPaidMessage, myRewardUseAnsweredMessage, rewardUseRequestedMessage, schoolEventMessage, schoolNewsMessage, staffNoticeMessage,
  rewardRedeemedMessage, pointsRequestedMessage, myPointsRequestMessage, profitSharePublishedMessage,
  shadowAddedMessage,
} from '../../services/notifications.logic.js';

describe('Notifications — what each one says and where it opens', () => {
  it('opens the lead, the applicant, the approval queue or the incident', () => {
    expect(newLeadMessage({ id: 'l1', childName: 'Aisha', programme: 'Full Day' }))
      .toEqual({ kind: 'NEW_LEAD', title: 'New lead: Aisha', body: 'Enquiry for Full Day', link: '/leads?edit=l1' });
    expect(newApplicationMessage({ id: 'c1', fullName: 'Siti Aminah', desiredPosition: 'Assistant Teacher' }).link).toBe('/hr/candidates?candidate=c1');
    expect(newStaffJoinMessage({ fullName: 'Lim Wei' })).toMatchObject({ title: 'New staff joining: Lim Wei', body: 'Waiting for your approval', link: '/hr/new-staff' });
    expect(incidentMessage({ id: 'i1', location: 'Playground', reportedByName: 'Tina' })).toMatchObject({ body: 'Playground · reported by Tina', link: '/operations/incidents/i1' });
  });

  it('keeps titles within what the database holds', () => {
    expect(newLeadMessage({ id: 'l1', childName: 'x'.repeat(400) }).title.length).toBeLessThanOrEqual(191);
  });

  it('opens the right place for appraisals, onboarding, facilities, the shopping list, guide reviews and bugs', () => {
    expect(appraisalSignOffMessage({ id: 'a1', teacherName: 'Tina', formName: 'Monthly EI', scoredByName: 'Sam' }))
      .toMatchObject({ title: 'Appraisal ready for sign-off: Tina', body: 'Monthly EI · scored by Sam', link: '/appraisals/a1' });
    expect(onboardingSelfDoneMessage({ id: 't 1', name: 'Tina' }).link).toBe('/hr/onboarding/t%201');
    expect(facilityMessage({ title: 'Door won’t lock', location: 'Toilet', reportedByName: 'Tina' }).link).toBe('/operations/facilities');
    expect(itemRequestedMessage({ item: 'Glue sticks', quantity: 10, requestedByName: 'Tina' }).title).toBe('Item requested: Glue sticks × 10');
    expect(guideSuggestedMessage({ id: 'r1', title: 'Pick-up', byName: 'Tina', isNewGuide: false }).title).toBe('Guide change suggested: Pick-up');
    expect(guideSuggestedMessage({ id: 'r1', title: 'Pick-up', byName: 'Tina', isNewGuide: false, resubmitted: true }).link).toBe('/hr/sop-revisions/r1');
    expect(bugReportedMessage({ title: 'Save does nothing', reportedByName: 'Tina' }).link).toBe('/tools/bug-reports');
  });

  it('opens a published month on its own period — the team pool on the month’s quarter, the annual bonus on its year, whatever the year (BR-POOL-53; ADR 0092)', () => {
    expect(profitSharePublishedMessage({ teacherId: 't 1', year: 2025, month: 4 })).toEqual({
      kind: 'PROFIT_SHARE_PUBLISHED', title: 'Profit sharing for May 2025 is published', body: 'See the team pool on Pay.',
      link: '/teachers/t%201/my-compensation/pools?quarter=2025-Q2',
    });
    expect(profitSharePublishedMessage({ teacherId: 't1', year: 2026, month: 11 }).link).toBe('/teachers/t1/my-compensation/pools?quarter=2026-Q4');
    expect(profitSharePublishedMessage({ teacherId: 't1', year: 2027, month: 0 }).link).toBe('/teachers/t1/my-compensation/pools?quarter=2027-Q1');
    expect(annualBonusPublishedMessage({ teacherId: 't 1', year: 2026, month: 11 })).toEqual({
      kind: 'ANNUAL_BONUS_PUBLISHED', title: 'Annual bonus for December 2026 is published', body: 'See the annual bonus pool on Pay.',
      link: '/teachers/t%201/my-compensation/annual-bonus?year=2026',
    });
  });

  it('lists every event once, each under a category, for Settings → Notifications', () => {
    const kinds = NOTIFICATION_EVENTS.map(e => e.kind);
    expect(new Set(kinds).size).toBe(kinds.length);
    expect(NOTIFICATION_EVENTS.every(e => e.category && e.label && e.description)).toBe(true);
  });

  it('lets a role receive an event only with one of its modules — and the function, when the page needs one', () => {
    expect(grantsAudience({ modules: ['MARKETING'], functions: [] }, { anyOf: [{ module: 'MARKETING' }] })).toBe(true);
    expect(grantsAudience({ modules: ['OPERATION'], functions: [] }, { anyOf: [{ module: 'HR' }, { module: 'OPERATION' }] })).toBe(true);
    expect(grantsAudience({ modules: ['OPERATION'], functions: [] }, { anyOf: [{ module: 'OPERATION', fn: 'OPERATION_INCIDENT_MANAGE' }] })).toBe(false);
    expect(grantsAudience({ modules: ['OPERATION'], functions: ['OPERATION_INCIDENT_MANAGE'] }, { anyOf: [{ module: 'OPERATION', fn: 'OPERATION_INCIDENT_MANAGE' }] })).toBe(true);
  });

  it('offers appraisal sign-off to HR and Operation managers, never to a plain teacher', () => {
    const teacher = { modules: ['OPERATION'], functions: [] };
    const supervisor = { modules: ['OPERATION'], functions: ['OPERATION_SOP_APPROVE'] };
    expect(mayReceive('APPRAISAL_SIGN_OFF', [teacher], false, true)).toBe(false);
    expect(mayReceive('APPRAISAL_SIGN_OFF', [supervisor], false, true)).toBe(true);
    expect(mayReceive('APPRAISAL_SIGN_OFF', [{ modules: ['HR'], functions: [] }], false, true)).toBe(true);
    expect(mayReceive('APPRAISAL_SIGN_OFF', [], true, true)).toBe(true);
  });

  it('opens the student, operating costs or the cost report for the Students, Finance and Analysis events', () => {
    expect(newStudentMessage({ id: 's1', childName: 'Aisha' })).toMatchObject({ title: 'New student: Aisha', link: '/students/s1' });
    expect(studentWithdrawnMessage({ id: 's1', childName: 'Aisha', reason: 'Moving away' })).toMatchObject({ body: 'Moving away', link: '/students/s1' });
    expect(itemBoughtMessage({ item: 'Glue', quantity: 2, cost: '12.50' })).toMatchObject({ title: 'Bought: Glue × 2 — RM 12.50', link: '/operations/operating-costs' });
    expect(costsRecordedMessage({ year: 2026, month: 10 })).toMatchObject({ title: 'Operating costs recorded: October 2026', link: '/analysis/operating-cost' });
  });

  it('offers the “about you” notifications to every staff member, whatever their roles — and to no one without a staff record', () => {
    const personal = ['MY_REQUEST_UPDATE', 'MY_REPORT_UPDATE', 'MY_APPRAISAL_READY', 'MY_POINTS', 'MY_POINTS_REQUEST', 'SCHOOL_NEWS', 'STAFF_NOTICE', 'SCHOOL_EVENT', 'TIMETABLE_PUBLISHED', 'SHADOW_ADDED', 'PROFIT_SHARE_PUBLISHED', 'ANNUAL_BONUS_PUBLISHED', 'MY_TRAINING_PROOF', 'MY_REWARD_DELIVERED']; // medical claims tell nobody (BR-MED-35, 36)
    const teacher = notificationSettings([{ name: 'Teacher', modules: ['OPERATION'], functions: [] }], false, [], true);
    expect(teacher.map(e => e.kind)).toEqual(personal);
    // School news, staff notices, school events and a new timetable come from being on the staff; the rest are about your own work.
    const staffWide = ['SCHOOL_NEWS', 'STAFF_NOTICE', 'SCHOOL_EVENT', 'TIMETABLE_PUBLISHED'];
    expect(teacher.every(e => e.from[0] === (staffWide.includes(e.kind) ? 'Being on the staff' : 'Your own work'))).toBe(true);
    expect(notificationSettings([], true, [], false).some(e => personal.includes(e.kind))).toBe(false);
    expect(mayReceive('MY_POINTS', [], false, true)).toBe(true);
    expect(mayReceive('MY_POINTS', [], true, false)).toBe(false);
  });

  it('opens your own requests, reports, appraisal and rewards — points you were given on the Point history screen', () => {
    expect(myRequestMessage({ teacherId: 't1', item: 'Glue', quantity: 2, outcome: 'NOT_BUYING', reason: 'We have some' }))
      .toEqual({ kind: 'MY_REQUEST_UPDATE', title: 'Not buying: Glue × 2', body: 'We have some', link: '/teachers/t1/purchases' });
    expect(myReportMessage({ teacherId: 't1', what: 'facility', place: 'Door · Toilet', status: 'RESOLVED' }))
      .toMatchObject({ title: 'Your facility issue: Resolved', link: '/teachers/t1/facilities' });
    expect(myReportMessage({ teacherId: 't1', what: 'incident', place: 'Playground', status: 'PARENT_INFORMED' }).link).toBe('/teachers/t1/incidents');
    expect(myAppraisalMessage({ id: 'a1', formName: 'Monthly' }).link).toBe('/appraisals/a1');
    expect(myPointsMessage({ teacherId: 't1', amount: 1, label: 'Helped out' }))
      .toEqual({ kind: 'MY_POINTS', title: 'You received 1 happiness point', body: 'Helped out', link: '/teachers/t1/rewards/history' });
    expect(myRewardMessage({ teacherId: 't1', redemptionId: 'rd-1', label: 'Lunch voucher' }))
      .toEqual({ kind: 'MY_REWARD_DELIVERED', title: 'Reward delivered: Lunch voucher', body: null, link: '/teachers/t1/rewards/my/rd-1' });
  });

  it('says who nominated them when points come from a nomination — a colleague by name, or that it was their own — never with an icon (BR-PTS-171, 253, 277)', () => {
    const base = { teacherId: 't1', amount: 5, label: 'Tidied the playroom', coreValues: ['Kindness'] };
    expect(myPointsMessage({ ...base, suggestedBy: 'Siti' }).body).toBe('Tidied the playroom · Kindness. Nominated by Siti.');
    expect(myPointsMessage({ ...base, selfRequested: true }).body).toBe('Tidied the playroom · Kindness. Your nomination.');
    expect(myPointsMessage({ ...base, selfRequested: true, suggestedBy: 'Siti' }).body).toBe('Tidied the playroom · Kindness. Your nomination.');
  });

  it('tells a decider of a nomination who it is for, the rule and who nominated them — or that they nominated themselves — opening that nomination', () => {
    expect(pointsRequestedMessage({ requestId: 'rq 1', requesterName: 'Siti', colleagueName: 'Ali', ruleLabel: 'Helped a parent' }))
      .toEqual({ kind: 'POINTS_REQUESTED', title: 'Nomination: Ali', body: 'Helped a parent · nominated by Siti', link: '/hr/points/requests?r=rq%201' });
    expect(pointsRequestedMessage({ requestId: 'rq-2', requesterName: 'Ali', colleagueName: 'Ali', ruleLabel: 'Helped a parent', self: true }).body)
      .toBe('Helped a parent · self-nominated');
  });

  it('tells the sender what became of their nomination, naming “yourself” for their own, and never who decided', () => {
    const sent = { teacherId: 't1', colleague: 'Ali', ruleLabel: 'Helped a parent' };
    expect(myPointsRequestMessage({ ...sent, outcome: 'approved', amount: 1 }))
      .toEqual({ kind: 'MY_POINTS_REQUEST', title: 'Nomination approved: Ali', body: 'Helped a parent · 1 happiness point', link: '/teachers/t1/rewards/requests' });
    expect(myPointsRequestMessage({ ...sent, outcome: 'declined', reason: 'Not this month' })).toMatchObject({ title: 'Nomination declined: Ali', body: 'Why: Not this month' });
    expect(myPointsRequestMessage({ ...sent, outcome: 'declined', reason: 'Not this month', self: true }).title).toBe('Nomination declined: yourself');
    expect(myPointsRequestMessage({ ...sent, outcome: 'closed' }).body).toBe('Ali has left.');
  });

  it('says what points were for, then the core values they came with, as far as it fits; with none, only what for', () => {
    const body = (label: string, coreValues?: string[]) => myPointsMessage({ teacherId: 't1', amount: 20, label, coreValues }).body;
    expect(body('Helped a colleague', ['Kindness', 'Respect'])).toBe('Helped a colleague · Kindness · Respect');
    expect([body('Helped a colleague', []), body('Helped a colleague')]).toEqual(['Helped a colleague', 'Helped a colleague']);
    const long = body('x'.repeat(191), ['y'.repeat(191)])!;
    expect(long.length).toBeLessThanOrEqual(300);
    expect(long.startsWith(`${'x'.repeat(191)} · yyy`)).toBe(true);
  });

  it('tells someone their reward was cancelled and how many points came back — “1 point” or “350 points” — with HR’s reason, opening that reward’s page', () => {
    expect(myRewardCancelledMessage({ teacherId: 't1', redemptionId: 'rd-1', label: 'Lunch voucher', points: 350, reason: 'The café has closed' }))
      .toEqual({ kind: 'MY_REWARD_DELIVERED', title: 'Reward cancelled: Lunch voucher — 350 happiness points back', body: 'The café has closed', link: '/teachers/t1/rewards/my/rd-1' });
    expect(myRewardCancelledMessage({ teacherId: 't1', redemptionId: 'rd-2', label: 'Sticker', points: 1, reason: 'Out of stock' }).title)
      .toBe('Reward cancelled: Sticker — 1 happiness point back');
  });

  it('keeps a reward notification’s link whole when the redemption id has characters a web address can’t hold', () => {
    expect(myRewardMessage({ teacherId: 't1', redemptionId: 'a/b c', label: 'x' }).link).toBe('/teachers/t1/rewards/my/a%2Fb%20c');
    expect(myRewardCancelledMessage({ teacherId: 't1', redemptionId: 'a/b c', label: 'x', points: 5, reason: 'y' }).link).toBe('/teachers/t1/rewards/my/a%2Fb%20c');
  });

  it('shortens a long cancel reason and reward name to fit the notification, ending the reason with “…”', () => {
    const { body, title } = myRewardCancelledMessage({ teacherId: 't1', redemptionId: 'rd-1', label: 'L'.repeat(300), points: 5, reason: 'x'.repeat(500) });
    expect(body).toHaveLength(300);
    expect(body!.endsWith('x…')).toBe(true);
    expect(title.length).toBeLessThanOrEqual(191);
  });

  it('tells whole-school HR a reward was redeemed — which reward, by whom, how many points — “to deliver”, opening HR’s rewards list at that reward (B11)', () => {
    const msg = { redemptionId: 'rd-1', name: 'Tina Teacher', label: 'Lunch voucher', points: 350, lastWorkingDay: null, hasLeft: false };
    expect(rewardRedeemedMessage(msg)).toEqual({
      kind: 'REWARD_REDEEMED', title: 'Reward redeemed: Lunch voucher — Tina Teacher', body: '350 happiness points spent · to deliver', link: '/hr/rewards?r=rd-1',
    });
    expect(rewardRedeemedMessage({ ...msg, points: 1 }).body).toBe('1 happiness point spent · to deliver');
    // A removed record with no Last Working Day saved has no day to show.
    expect(rewardRedeemedMessage({ ...msg, hasLeft: true }).body).toBe('350 happiness points spent · to deliver');
  });

  it('tells HR the last day of someone leaving — “Last day 31 Dec” — or the day someone left — “Left 30 Nov” — so the reward is delivered in time (B11, BR-PTS-37)', () => {
    const msg = { redemptionId: 'rd-1', name: 'Tina Teacher', label: 'Lunch voucher', points: 80 };
    expect(rewardRedeemedMessage({ ...msg, lastWorkingDay: '2026-12-31', hasLeft: false }).body).toBe('80 happiness points spent · Last day 31 Dec');
    expect(rewardRedeemedMessage({ ...msg, lastWorkingDay: '2026-11-30', hasLeft: true }).body).toBe('80 happiness points spent · Left 30 Nov');
    // The day as saved — never moved by a time zone: 1 January stays 1 Jan.
    expect(rewardRedeemedMessage({ ...msg, lastWorkingDay: '2027-01-01', hasLeft: false }).body).toBe('80 happiness points spent · Last day 1 Jan');
  });

  it('keeps the redeemed-reward link whole when the id has characters a web address can’t hold, and its title within 191 characters (B11)', () => {
    const msg = { redemptionId: 'a/b c', name: 'Tina', label: 'L'.repeat(300), points: 5, lastWorkingDay: null, hasLeft: false };
    expect(rewardRedeemedMessage(msg).link).toBe('/hr/rewards?r=a%2Fb%20c');
    expect(rewardRedeemedMessage(msg).title.length).toBeLessThanOrEqual(191);
  });

  it('offers “Reward redeemed” only to whole-school HR and admins — not a Team Lead with “Grant points” — under Recruitment & HR in Settings → Notifications (B11)', () => {
    expect(NOTIFICATION_EVENTS.find(e => e.kind === 'REWARD_REDEEMED')).toMatchObject({
      label: 'Reward redeemed', category: 'Recruitment & HR', description: 'A staff member redeems a reward for you to deliver.',
    });
    const teamLead = { modules: ['HR'], functions: ['HR_POINTS_GRANT'] };
    const wholeSchoolHr = { modules: ['HR'], functions: ['HR_SEE_ALL_STAFF'] };
    expect(mayReceive('REWARD_REDEEMED', [wholeSchoolHr], false, true)).toBe(true);
    expect(mayReceive('REWARD_REDEEMED', [teamLead], false, true)).toBe(false);
    expect(mayReceive('REWARD_REDEEMED', [], false, true)).toBe(false);
    expect(mayReceive('REWARD_REDEEMED', [], true, false)).toBe(true);
  });

  it('names the rewards notification “Your rewards” in Settings → Notifications, covering a reward delivered, approved, paid or cancelled', () => {
    expect(NOTIFICATION_EVENTS.find(e => e.kind === 'MY_REWARD_DELIVERED')).toMatchObject({
      label: 'Your rewards', description: 'A reward you redeemed is delivered, approved, paid or cancelled.', category: 'About you',
    });
  });

  it('tells whole-school HR “⟨name⟩ sent a receipt to use ⟨reward⟩” — never the amount — opening Asked to use at that reward; a plain ask keeps its words and day (ADR 0073)', () => {
    expect(rewardUseRequestedMessage({ redemptionId: 'rd-1', name: 'Mia Member', label: 'RM 15 treat', useOn: null, receipt: true })).toEqual({
      kind: 'REWARD_REDEEMED', title: 'Mia Member sent a receipt to use RM 15 treat', body: null, link: '/hr/rewards?view=use&r=rd-1',
    });
    expect(rewardUseRequestedMessage({ redemptionId: 'rd-2', name: 'Mia Member', label: 'Half-day leave', useOn: '2027-01-08' })).toMatchObject({
      title: 'Asked to use: Half-day leave — Mia Member', body: 'For 8 Jan',
    });
  });

  it('tells the owner an approved receipt reward’s amount to be paid, then “Paid: RM 12.00 for ⟨reward⟩” with the day, and “marked not paid” with HR’s reason — each opening the reward (ADR 0073)', () => {
    const link = '/teachers/t1/rewards/my/rd-1';
    expect(myRewardUseAnsweredMessage({ teacherId: 't1', redemptionId: 'rd-1', label: 'RM 15 treat', approved: true, payable: 'RM 12.00' }))
      .toEqual({ kind: 'MY_REWARD_DELIVERED', title: 'Your RM 15 treat was approved: RM 12.00 to be paid', body: null, link });
    expect(myRewardUseAnsweredMessage({ teacherId: 't1', redemptionId: 'rd-1', label: 'Half-day leave', approved: true }).title).toBe('Your Half-day leave use was approved');
    expect(myRewardPaidMessage({ teacherId: 't1', redemptionId: 'rd-1', label: 'RM 15 treat', amount: 'RM 12.00', paidOn: '2027-01-08' }))
      .toEqual({ kind: 'MY_REWARD_DELIVERED', title: 'Paid: RM 12.00 for RM 15 treat', body: 'Paid on 8 Jan', link });
    expect(myRewardNotPaidMessage({ teacherId: 't1', redemptionId: 'rd-1', label: 'RM 15 treat', amount: 'RM 12.00', reason: 'Wrong bank account — paying again next week' }))
      .toEqual({ kind: 'MY_REWARD_DELIVERED', title: 'Your RM 12.00 for RM 15 treat is marked not paid', body: 'Wrong bank account — paying again next week', link });
  });

  it('tells someone how many points were taken off — “1 point” or “5 points” — with the reason, opening the Point history screen', () => {
    expect(myPointsDeductedMessage({ teacherId: 't1', amount: 1, label: 'Late for duty' }))
      .toEqual({ kind: 'MY_POINTS', title: '1 happiness point taken off', body: 'Late for duty', link: '/teachers/t1/rewards/history' });
    expect(myPointsDeductedMessage({ teacherId: 't1', amount: 5, label: 'Grant made by mistake' }))
      .toEqual({ kind: 'MY_POINTS', title: '5 happiness points taken off', body: 'Grant made by mistake', link: '/teachers/t1/rewards/history' });
  });

  it('tells someone a grant or a deduction was removed — how many points it was — with what it was for and why, opening the Point history screen', () => {
    expect(myPointsCorrectedMessage({ teacherId: 't1', label: 'Great parent feedback', before: 30, after: null, reason: 'Given to the wrong person' }))
      .toEqual({ kind: 'MY_POINTS', title: 'A grant of 30 happiness points was removed', body: 'Great parent feedback: Given to the wrong person', link: '/teachers/t1/rewards/history' });
    expect(myPointsCorrectedMessage({ teacherId: 't1', label: 'Late for duty', before: -10, after: null, reason: 'It was a public holiday' }))
      .toEqual({ kind: 'MY_POINTS', title: 'A deduction of 10 happiness points was removed', body: 'Late for duty: It was a public holiday', link: '/teachers/t1/rewards/history' });
  });

  it('tells someone a grant or a deduction was corrected from one amount to another, never with a minus sign', () => {
    expect(myPointsCorrectedMessage({ teacherId: 't1', label: 'Great parent feedback', before: 30, after: 20, reason: 'Counted the trip twice' }).title)
      .toBe('A grant was corrected from 30 happiness points to 20 happiness points');
    expect(myPointsCorrectedMessage({ teacherId: 't1', label: 'Late for duty', before: -10, after: -5, reason: 'Only five minutes late' }).title)
      .toBe('A deduction was corrected from 10 happiness points to 5 happiness points');
    expect(myPointsCorrectedMessage({ teacherId: 't1', label: 'x', before: 30, after: 20, reason: 'y' }).link).toBe('/teachers/t1/rewards/history');
  });

  it('says only the reason was corrected when the amount stayed the same', () => {
    expect(myPointsCorrectedMessage({ teacherId: 't1', label: 'Helped at Sports Day', before: 30, after: 30, reason: 'It was Sports Day, not the concert' }))
      .toEqual({ kind: 'MY_POINTS', title: 'The reason for a grant of 30 happiness points was corrected', body: 'Helped at Sports Day: It was Sports Day, not the concert', link: '/teachers/t1/rewards/history' });
    expect(myPointsCorrectedMessage({ teacherId: 't1', label: 'Late twice', before: -10, after: -10, reason: 'Typo' }).title)
      .toBe('The reason for a deduction of 10 happiness points was corrected');
  });

  it('says “1 point”, not “1 points”, in every kind of correction', () => {
    const say = (before: number, after: number | null) => myPointsCorrectedMessage({ teacherId: 't1', label: 'x', before, after, reason: 'y' }).title;
    expect(say(1, null)).toBe('A grant of 1 happiness point was removed');
    expect(say(-1, null)).toBe('A deduction of 1 happiness point was removed');
    expect(say(2, 1)).toBe('A grant was corrected from 2 happiness points to 1 happiness point');
    expect(say(1, 2)).toBe('A grant was corrected from 1 happiness point to 2 happiness points');
    expect(say(-1, -1)).toBe('The reason for a deduction of 1 happiness point was corrected');
  });

  it('shortens a long reason to fit the notification, ending it with “…”', () => {
    const { body } = myPointsCorrectedMessage({ teacherId: 't1', label: 'Great parent feedback', before: 30, after: 20, reason: 'x'.repeat(500) });
    expect(body).toHaveLength(300);
    expect(body!.startsWith('Great parent feedback: xxx')).toBe(true);
    expect(body!.endsWith('x…')).toBe(true);
  });

  it('names the points notification “Your happiness points” in Settings → Notifications, covering grants, points taken off and corrections', () => {
    expect(NOTIFICATION_EVENTS.find(e => e.kind === 'MY_POINTS')).toMatchObject({
      label: 'Your happiness points', description: 'You’re granted happiness points, some are taken off, or one of these is corrected.', category: 'About you',
    });
  });

  it('lists only the events someone’s roles give, naming every role that gives each', () => {
    const roles = [{ name: 'Marketing Executive', modules: ['MARKETING'], functions: [] }, { name: 'Principal', modules: ['MARKETING', 'HR'], functions: ['HR_SEE_ALL_STAFF'] }];
    const shown = notificationSettings(roles, false, ['NEW_APPLICATION']);
    expect(shown.find(e => e.kind === 'NEW_LEAD')).toMatchObject({ from: ['Marketing Executive', 'Principal'], enabled: true });
    expect(shown.find(e => e.kind === 'NEW_APPLICATION')).toMatchObject({ from: ['Principal'], enabled: false });
    expect(shown.some(e => e.kind === 'INCIDENT_REPORTED')).toBe(false);
  });

  it('says “New notice”, “Updated notice” or “Please confirm you’ve read” with the title, and opens that notice in the staff app', () => {
    expect(staffNoticeMessage({ teacherId: 't1', noticeId: 'n1', title: 'Pick-up', why: 'NEW' }))
      .toEqual({ kind: 'STAFF_NOTICE', title: 'New notice: Pick-up', body: null, link: '/teachers/t1/notices/n1' });
    expect(staffNoticeMessage({ teacherId: 't1', noticeId: 'n1', title: 'Pick-up', why: 'UPDATED' }).title).toBe('Updated notice: Pick-up');
    expect(staffNoticeMessage({ teacherId: 't1', noticeId: 'n1', title: 'Pick-up', why: 'REMIND' }).title).toBe('Please confirm you’ve read: Pick-up');
    expect(staffNoticeMessage({ teacherId: 't1', noticeId: 'n1', title: 'x'.repeat(400), why: 'NEW' }).title.length).toBeLessThanOrEqual(191);
    expect(NOTIFICATION_EVENTS.find(e => e.kind === 'STAFF_NOTICE')).toMatchObject({ label: 'Staff notices', category: 'School' });
  });

  it('words a school event bell for what happened — confirmed, changed, cancelled, 7 days and 1 day before — and opens the event (BR-EV-29)', () => {
    const say = (why: Parameters<typeof schoolEventMessage>[0]['why']) => schoolEventMessage({ teacherId: 't1', eventId: 'e1', title: 'Sports day', when: 'Sat 12 Dec, 9:00 AM', why });
    expect(say('CONFIRMED')).toEqual({ kind: 'SCHOOL_EVENT', title: 'School event: Sports day, Sat 12 Dec, 9:00 AM', body: null, link: '/teachers/t1/notices/events/e1' });
    expect(say('CHANGED').title).toBe('Changed: Sports day, now Sat 12 Dec, 9:00 AM');

    expect(say('CANCELLED').title).toBe('Cancelled: Sports day');
    expect(say('REMIND_WEEK').title).toBe('Sports day is in 7 days');
    expect(say('REMIND_DAY').title).toBe('Sports day is tomorrow');
    expect(schoolEventMessage({ teacherId: 't 1', eventId: 'e/1', title: 'x'.repeat(400), when: 'Sat 12 Dec', why: 'CONFIRMED' })).toMatchObject({
      link: '/teachers/t%201/notices/events/e%2F1',
    });
    expect(schoolEventMessage({ teacherId: 't1', eventId: 'e1', title: 'x'.repeat(400), when: 'Sat 12 Dec', why: 'CONFIRMED' }).title.length).toBeLessThanOrEqual(191);
    // The bell settings say only what can happen now — no postponed or back on (school-events.md §15.1).
    expect(NOTIFICATION_EVENTS.find(e => e.kind === 'SCHOOL_EVENT')).toMatchObject({
      label: 'School events', category: 'School', source: 'Being on the staff',
      description: 'A school event for you is confirmed, changed or cancelled — and reminders 7 days and 1 day before.',
    });
  });

  it('opens a school news post on the Notices board, never the child it came from', () => {
    expect(schoolNewsMessage({ teacherId: 't1', newsId: 'p1', title: 'Great news — a new student is joining Full Day (4Y)!', body: 'Starting Tue 5 Jan 2027. Let\'s give them a warm welcome.' }))
      .toEqual({ kind: 'SCHOOL_NEWS', title: 'Great news — a new student is joining Full Day (4Y)!', body: 'Starting Tue 5 Jan 2027. Let\'s give them a warm welcome.', link: '/teachers/t1/notices?news=p1' });
  });

  it('tells someone newly set to shadow a colleague whose lessons they can now see, opening their own Timetable with that colleague chosen — the name kept whole up to the title’s limit (ADR 0079; BR-PLAN-141)', () => {
    expect(shadowAddedMessage({ teacherId: 't 1', shadowedTeacherId: 'b&2', shadowedName: 'Nurul Aisyah' })).toEqual({
      kind: 'SHADOW_ADDED', title: 'You can now see Nurul Aisyah’s lessons on your Timetable.', body: null, link: '/teachers/t%201/timetable?view=shadow&who=b%262',
    });
    expect(shadowAddedMessage({ teacherId: 't1', shadowedTeacherId: 'b1', shadowedName: 'x'.repeat(300) }).title.length).toBeLessThanOrEqual(191);
  });
});
