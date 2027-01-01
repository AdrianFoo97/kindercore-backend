import fs from 'fs';
import bcrypt from 'bcryptjs';
import path from 'path';
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import { eq, inArray } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoles, authRoleViews, pointsRequestFiles, pointsTransactions, staffShadows, rewardPayments, rewardReceiptFiles, rewardReceipts, rewardRedemptions, sopFavorites, pointsRequests, positions, userAuthRoles, schoolEventHistory, schoolEvents, sensitiveAccessLogs, speechClips, staffNoticeCategories, staffNoticeSeen,
  staffNotices, storedImages, systemSettings, teachers, trainingProofFiles, trainingProofs, users,
} from '../../db/schema.js';
import { REQUIRED_TRAINING_SETTING } from '../../services/payIncentives.logic.js';
import { POINTS_VALUE_SETTING } from '../../services/pointsValue.logic.js';
import { TRAINING_PROOF_FILES_DIR } from '../../services/trainingProofs.service.js';
import { HR_ONLY_TEACHER_FIELDS } from '../../controllers/planner.controller.js';
import { resetAccessDedupe } from '../../services/accessLog.service.js';
import { boardPhotoUrl } from '../../services/boardPhotoLink.logic.js';
import { POINTS_REQUEST_FILES_DIR } from '../../services/pointsRequestFiles.service.js';
import { REWARD_RECEIPTS_DIR } from '../../services/rewardReceipts.service.js';
import { NOTICE_ATTACHMENTS_DIR } from '../../services/staffNoticeAttachments.service.js';
import { SPEECH_DIR } from '../../services/speechClips.service.js';
import { resetTables } from './testDb.js';
import { anonymous, signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { OWNER_TEACHER_ID, PERSONA_PASSWORD, PERSONAS, personaRows, type Persona } from '../fixtures/personas.js';

// Who may open each kind of sensitive record — every person, over real HTTP,
// signed in through the real login. The sweep proves the wrong people are
// refused; this proves the RIGHT people get in (so "secure" isn't just
// "broken for everyone"), and that what each person receives holds nothing
// they shouldn't see.

type Who = Persona | 'nobody';
// Each test makes a call per persona and per address: room for a busy machine (four timed out at 5 s on 2026-12-24).
vi.setConfig({ testTimeout: 30_000 });

const EVERYONE: Who[] = ['nobody', 'teacher', 'owner', 'hr', 'finance', 'analysis', 'admin'];
const OWNER = OWNER_TEACHER_ID;
/** A staff notice for one branch (Tina works there, Olive doesn't), with a PDF attached. */
const NOTICE = 'matrix-notice';
const NOTICE_FILE = 'matrix-notice-file';
const NOTICE_BRANCH = 'br-matrix';
/** A school event still being planned — only those who manage events (here, the admin) may see it or the list. */
const EVENT = 'matrix-event';
/** A child with a greeting voice clip (a private file: the child's name in a voice). */
const CLIP_STUDENT = 'matrix-student';
const CLIP_FILE = 'matrix-greeting.wav';
/** Olive's profile photo: a Leaderboard link to it works only for the account it was signed for (here, her own). */
const PHOTO = 'matrix-photo';
/** A sign-in that may only track school events — sees Confirmed events, never a Planning one (ADR 0026, BR-EV-52). */
const TRACKER = { id: 'p-events-tracker', email: 'theo.tracker@kindertech.test' };
const TRACK_ROLE = 'role-events-track';
/** A sign-in with the HR module but not "See every staff member" — a team lead: the Talent matrix yes, its setting no. */
const TEAM_HR = { id: 'p-hr-team', email: 'lena.lead@kindertech.test' };
const TEAM_HR_ROLE = 'role-hr-team';

/** Olive's external training (ADR 0095): a course for every position, and her waiting proof of it with one file. */
const TRAINING = { course: 'matrix-course', proof: 'matrix-proof', file: 'matrix-proof-file', fileName: 'matrix-proof-file.pdf' };
/** Olive's RM 15 treat, sent to use with a receipt photo (ADR 0073): the redemption, the receipt, its file. */
const RECEIPT = { redemption: 'matrix-receipt-rd', receipt: 'matrix-receipt', file: 'matrix-receipt-file', fileName: 'matrix-receipt-file.jpg' };

/** Each sensitive read, and exactly who may open it. Everyone else must be refused. */
const MATRIX: { what: string; path: string; allowed: Who[] }[] = [
  { what: 'School finances', path: '/api/finance/summary', allowed: ['finance', 'analysis', 'admin'] },
  { what: 'Each month’s profit-share pool and who published it', path: '/api/profit-sharing/publications?year=2026', allowed: ['analysis', 'admin'] },
  { what: 'Each month’s annual-bonus contribution and who published it (ADR 0090)', path: '/api/annual-bonus/publications?year=2026', allowed: ['analysis', 'admin'] },
  { what: 'P&L lines an import left out (can include salaries)', path: '/api/operating-cost/import/notices?year=2026&month=8', allowed: ['finance', 'admin'] },
  { what: 'Every past P&L import (can include salaries)', path: '/api/operating-cost/import/history', allowed: ['finance', 'admin'] },
  { what: 'Everyone\'s salaries', path: '/api/salary/teachers', allowed: ['hr', 'finance', 'analysis', 'admin'] },
  { what: 'Payroll by month', path: '/api/salary/payroll-by-month', allowed: ['hr', 'finance', 'analysis', 'admin'] },
  { what: 'Profit-share weights of every staff member', path: '/api/salary/teacher-weights-by-month', allowed: ['hr', 'finance', 'analysis', 'admin'] },
  { what: 'Employer contributions', path: '/api/salary/employer-contributions', allowed: ['hr', 'finance', 'analysis', 'admin'] },
  { what: 'One person\'s allowances', path: `/api/teachers/${OWNER}/allowances`, allowed: ['owner', 'hr', 'admin'] },
  { what: 'One person\'s pay pools', path: `/api/teachers/${OWNER}/pay-pools`, allowed: ['owner', 'hr', 'admin'] },
  { what: 'One person’s required training done and qualification tier', path: `/api/teachers/${OWNER}/pay-incentives`, allowed: ['owner', 'hr', 'admin'] },
  { what: 'The school’s required training and qualification tiers, with their amounts (settings)', path: '/api/pay-incentives/settings', allowed: ['hr', 'admin'] },
  // Settings → External training (ADR 0095 §5): HR with "Manage the training list" or "See pay & salaries" (the HR persona), and admins.
  { what: 'The external training list, with the allowance amount and which courses count toward it', path: '/api/training/courses', allowed: ['hr', 'admin'] },
  // One person's external training record (ADR 0095 §5): the person, whoever holds "Record staff training" for them (no persona
  // here does — the HR persona has pay but not that function) and admins.
  { what: 'One person’s external training record — what they’ve done, by whom and how', path: `/api/teachers/${OWNER}/training/records`, allowed: ['owner', 'admin'] },
  // A proof's file (ADR 0095 §4): the person, their recorders (no persona here) and admins — certificates carry IC numbers.
  { what: 'A file of one person’s training proof (a certificate)', path: `/api/teachers/${OWNER}/training/proofs/${TRAINING.proof}/files/${TRAINING.file}`, allowed: ['owner', 'admin'] },
  // The staff's own training pages (ADR 0095 §8): the person only — recorders and admins read the record instead.
  { what: 'One person’s own external training list and card counts — themselves only', path: `/api/teachers/${OWNER}/training/external`, allowed: ['owner'] },
  { what: 'One person’s own external training course page, with their proofs — themselves only', path: `/api/teachers/${OWNER}/training/external/${TRAINING.course}`, allowed: ['owner'] },
  { what: 'One person’s own medical limit, used and left — themselves only (ADR 0065)', path: `/api/teachers/${OWNER}/medical-benefit`, allowed: ['owner'] },
  { what: 'One person\'s own pay record', path: `/api/salary/teachers/${OWNER}`, allowed: ['owner', 'hr', 'admin'] },
  { what: 'One person’s pay increments and when the next is due (not their own: BR-STAFF-37)', path: `/api/salary/teachers/${OWNER}/seniority`, allowed: ['hr', 'admin'] },
  { what: 'One person\'s appraisals', path: `/api/teachers/${OWNER}/appraisals`, allowed: ['owner', 'hr', 'admin'] },
  { what: 'Appraisals of all staff', path: '/api/appraisals/overview', allowed: ['hr', 'admin'] },
  // Personal tasks (ADR 0033): the person and those above them in the reporting line only — no persona here is above Olive,
  // so whole-school HR and the admin are refused too (unlike her school timetable).
  { what: 'One person’s personal tasks on their timetable (their own plans)', path: `/api/teachers/${OWNER}/personal-tasks`, allowed: ['owner'] },
  // A colleague's points request (ADR 0045): only the one asking sees theirs and the form — HR and the admin are refused too.
  { what: 'One person’s own points requests for colleagues, with what they wrote', path: `/api/teachers/${OWNER}/points/requests`, allowed: ['owner'] },
  { what: 'The points request form: the rules, the colleagues and what they asked for this month', path: `/api/teachers/${OWNER}/points/requests/options`, allowed: ['owner'] },
  // How often one person has been given each rule with a limit this month (ADR 0071): the same people as granting them points.
  { what: 'How often one person has been given each limited earning rule this month', path: `/api/teachers/${OWNER}/points/received-this-month`, allowed: ['admin'] },
  // Colleagues' waiting points requests, with what each requester wrote (ADR 0045): those who read staff points only.
  { what: 'Colleagues’ waiting points requests, with what the requester wrote', path: '/api/points/requests', allowed: ['hr', 'admin'] },
  { what: 'Who is scheduled for appraisal, on which form', path: '/api/appraisal-schedules', allowed: ['hr', 'admin'] },
  { what: 'Every appraisal the schedule has created', path: '/api/appraisal-schedules/created', allowed: ['hr', 'admin'] },
  // Talent matrix (ADR 0028): the grid for anyone with HR (their team, or everyone); its setting only for whole-school HR (HR + "See every staff member") and admins.
  { what: 'Each staff member’s Talent matrix box (Performance × Values)', path: '/api/appraisal-analysis/matrix', allowed: ['hr', 'admin'] },
  { what: 'One month of the Talent matrix, for ticked forms (ADR 0029)', path: '/api/appraisal-analysis/matrix?forms=none,other&period=2026-11', allowed: ['hr', 'admin'] },
  { what: 'The Talent matrix setting — tags, cut-offs and box names', path: '/api/appraisal-analysis/matrix-setting', allowed: ['hr', 'admin'] },
  // Every earning rule and reward, live or not (Settings): whole-school HR and admins. Staff read only the live ones.
  { what: 'Every earning rule, retired ones included', path: '/api/points/manage/rules', allowed: ['hr', 'admin'] },
  { what: 'Every reward, retired ones included', path: '/api/points/manage/rewards', allowed: ['hr', 'admin'] },
  // What a happiness point is worth and the monthly budget (ADR 0098 §1; BR-PTS-381): never to staff, whoever they are.
  { what: 'The point value and the monthly reward budget', path: '/api/points/value', allowed: ['hr', 'admin'] },
  // The teaching set-up's lists (ADR 0051): those who plan and admins only — HR no longer (no persona here plans but the admin).
  { what: 'The subject list, with each class’s preferred days', path: '/api/planner/subjects', allowed: ['admin'] },
  { what: 'The class list', path: '/api/planner/classrooms', allowed: ['admin'] },
  // The correction log — every grant corrected or removed, why and by whom (BR-PTS-36): not even the person themselves.
  { what: 'One person’s points correction log', path: `/api/teachers/${OWNER}/points/changes`, allowed: ['hr', 'admin'] },
  // My strengths (ADR 0052; BR-PTS-195): the person, those above them in the line (none here), whole-school HR and admins.
  { what: 'One person’s strengths — the values they were recognised for', path: `/api/teachers/${OWNER}/strengths`, allowed: ['owner', 'hr', 'admin'] },
  { what: 'One person’s strength moments — each grant that carried a value', path: `/api/teachers/${OWNER}/strengths/moments`, allowed: ['owner', 'hr', 'admin'] },
  // Staff onboarding (ADR 0043): HR's page about a joiner is whole-school HR's; their own list is theirs, and HR's.
  { what: 'A new joiner’s onboarding page — HR’s tasks about them and their own', path: `/api/staff-onboarding/${OWNER}`, allowed: ['hr', 'admin'] },
  { what: 'A new joiner’s own onboarding list', path: `/api/teachers/${OWNER}/my-onboarding`, allowed: ['owner', 'hr', 'admin'] },
  // HR's staff points list (B10): HR with "Grant points" or whole-school HR (the HR persona), and admins — both lists.
  { what: 'Every staff member’s points balance and last grant', path: '/api/points/staff', allowed: ['hr', 'admin'] },
  { what: 'The points of staff who have left', path: '/api/points/staff?left=1', allowed: ['hr', 'admin'] },
  // Whole-school HR's redemptions list and its "To deliver" card (B11): every staff member's rewards, with their RM value.
  { what: 'Every reward still to deliver, with its RM value', path: '/api/redemptions?view=open', allowed: ['hr', 'admin'] },
  { what: 'Every reward delivered', path: '/api/redemptions?view=delivered', allowed: ['hr', 'admin'] },
  { what: 'Every reward cancelled, and why', path: '/api/redemptions?view=cancelled', allowed: ['hr', 'admin'] },
  { what: 'Every reward someone asked to use, with their day and note', path: '/api/redemptions?view=use', allowed: ['hr', 'admin'] },
  { what: 'How many rewards are still to deliver, and how many for leavers', path: '/api/redemptions/summary', allowed: ['hr', 'admin'] },
  // To pay (ADR 0073): approved receipt rewards with what each spent and will be paid, and paid ones with HR's reference.
  { what: 'Every receipt reward to pay, with what each person spent and the total', path: '/api/redemptions?view=pay&paid=0', allowed: ['hr', 'admin'] },
  { what: 'Every receipt reward paid, with its date and HR’s payment reference', path: '/api/redemptions?view=pay&paid=1', allowed: ['hr', 'admin'] },
  { what: 'One receipt reward’s payment record — paid, not paid, by whom and why', path: `/api/redemptions/${RECEIPT.redemption}/payments`, allowed: ['hr', 'admin'] },
  // A Leaderboard photo link signed for Olive (BR-PTS-58; ADR 0038): nobody else may use it, HR and the admin included.
  { what: 'A photo on the Leaderboard, by the link one person was given', path: boardPhotoUrl(PERSONAS.owner.id, OWNER, PHOTO, new Date()), allowed: ['owner'] },
  { what: 'Job applicants', path: '/api/candidates', allowed: ['hr', 'admin'] },
  { what: 'User accounts', path: '/api/auth/users', allowed: ['admin'] },
  { what: 'The access log', path: '/api/admin/access-log', allowed: ['admin'] },
  // Staff notices: posters (HR here holds "Post staff notices") and admins manage them and see who read each one.
  { what: 'Every staff notice, drafts and deletion records', path: '/api/staff-notices/manage', allowed: ['hr', 'admin'] },
  // Notice categories: every signed-in person reads the list (the board filter) — the counts and starting values only posters (next test).
  { what: 'The notice category list', path: '/api/staff-notice-categories', allowed: ['teacher', 'owner', 'hr', 'finance', 'analysis', 'admin'] },
  { what: 'Staff notice drafts (not yet posted)', path: '/api/staff-notices/drafts', allowed: ['hr', 'admin'] },
  { what: 'Who has read a staff notice', path: `/api/staff-notices/${NOTICE}/read-list`, allowed: ['hr', 'admin'] },
  { what: 'A staff notice’s history (earlier words, who read it)', path: `/api/staff-notices/${NOTICE}/history`, allowed: ['hr', 'admin'] },
  // Its attachment: only its audience (Tina's branch), posters and admins — not staff outside it, nor office logins with no staff record.
  { what: 'A staff notice’s attachment', path: `/api/staff-notices/${NOTICE}/attachments/${NOTICE_FILE}`, allowed: ['teacher', 'hr', 'admin'] },
  // School events (ADR 0022): planning is private to those with “Manage school events” — no persona here holds it, so only the admin.
  { what: 'Every school event, planned ones included, with its audience', path: '/api/school-events', allowed: ['admin'] },
  { what: 'A school event’s history (who changed what)', path: `/api/school-events/${EVENT}/history`, allowed: ['admin'] },
  { what: 'The staff list for an event’s person in charge', path: '/api/school-events/staff', allowed: ['admin'] },
  { what: 'How many staff an event would reach, and its clashes', path: '/api/school-events/check?firstDay=2026-12-12&lastDay=2026-12-12&everyone=true', allowed: ['admin'] },
  { what: 'The year view — every event of a year, planned ones included', path: '/api/school-events?view=year&year=2099', allowed: ['admin'] },
  { what: 'Copy plan’s list — a year’s events and who was in charge', path: '/api/school-events/copy-plan?year=2099', allowed: ['admin'] },
  { what: 'The event stage list, with how many events are on each', path: '/api/school-event-stages', allowed: ['admin'] },
  // Who the Planner plans (ADR 0039): only those with “Plan the timetable” — no persona here holds it, so only the admin. It
  // carries upcoming Last Working Days (BR-PLAN-71), so HR without the function (the HR persona) is refused too.
  { what: 'Who the Planner may plan, and planned staff’s upcoming last days', path: '/api/planner/staff', allowed: ['admin'] },
  { what: 'Staff to plan — every current staff member with their position name, branches, tick and upcoming last day (ADR 0041)', path: '/api/planner/staff-to-plan', allowed: ['admin'] },
  { what: 'A child\'s greeting voice clip', path: `/api/students/${CLIP_STUDENT}/speech/audio`, allowed: ['admin'] },
  // Medical claims (ADR 0059, 0061, 0063): HR with “See pay & salaries” (the HR persona) and admins only — the person
  // themselves reads none of it, not even their own limit; the Benefits card gets the school's limit, for everyone.
  { what: 'Every staff member’s medical claims (clinics, amounts, receipts)', path: '/api/medical-claims?status=ALL', allowed: ['hr', 'admin'] },
  { what: 'The school’s medical claim limit', path: '/api/medical-claims/settings', allowed: ['hr', 'admin'] },
  { what: 'The staff a medical claim may be recorded for', path: '/api/medical-claims/staff', allowed: ['hr', 'admin'] },
  { what: 'One person’s medical claims, own limit and what is left', path: `/api/medical-claims/staff/${OWNER}`, allowed: ['hr', 'admin'] },
  { what: 'One person’s own medical limit, for their staff record’s Edit', path: `/api/medical-claims/staff/${OWNER}/limit`, allowed: ['hr', 'admin'] },
  { what: 'The school’s medical limit for the Benefits card (a policy figure about nobody)', path: '/api/medical-claims/benefit', allowed: ['teacher', 'owner', 'hr', 'finance', 'analysis', 'admin'] },
];

let server: LiveServer;
const callers = {} as Record<Who, Caller>;

beforeAll(async () => {
  resetAccessDedupe();
  await resetTables(storedImages, speechClips, sensitiveAccessLogs, schoolEventHistory, schoolEvents, staffNoticeSeen, staffNotices, staffNoticeCategories, users, teachers, positions, authRoleViews, authRoleModules, authRoles);
  await db.delete(systemSettings).where(eq(systemSettings.key, 'secret.matrix_probe'));
  const rows = await personaRows();
  await db.insert(authRoles).values(rows.authRoles);
  await db.insert(authRoleModules).values(rows.authRoleModules);
  await db.insert(authRoleViews).values(rows.authRoleViews);
  await db.insert(positions).values(rows.positions);
  await db.insert(teachers).values(rows.teachers);
  await db.insert(users).values(rows.users);
  await db.insert(storedImages).values({ id: PHOTO, kind: 'profile', mimeType: 'image/jpeg', data: Buffer.from('jpeg'), createdAt: new Date() });
  await db.update(users).set({ photoImageId: PHOTO }).where(eq(users.id, PERSONAS.owner.id));
  // The HR officer may post staff notices (as the HR Manager / Director roles do); Tina works at the notice's branch.
  await db.insert(authRoleViews).values({ id: 'arv-hr-notices', authRoleId: 'role-hr', view: 'HR_NOTICES_POST', createdAt: new Date() });
  await db.update(teachers).set({ branchIds: [NOTICE_BRANCH] }).where(eq(teachers.id, PERSONAS.teacher.teacherId));
  fs.writeFileSync(path.join(NOTICE_ATTACHMENTS_DIR, `${NOTICE_FILE}.pdf`), '%PDF-1.4 matrix');
  fs.writeFileSync(path.join(SPEECH_DIR, CLIP_FILE), 'RIFF-matrix-wav');
  await db.insert(speechClips).values({
    id: 'matrix-clip', studentId: CLIP_STUDENT, text: 'Good morning, Mia!', voiceId: 'v', filePath: CLIP_FILE, createdAt: new Date(), updatedAt: new Date(),
  });
  await db.insert(staffNotices).values({
    id: NOTICE, status: 'POSTED', title: 'Branch notice', body: 'For one branch.', audienceEveryone: false, audienceBranchIds: [NOTICE_BRANCH],
    attachments: [{ id: `${NOTICE_FILE}.pdf`, kind: 'pdf', mime: 'application/pdf', size: 15, name: 'map.pdf' }],
    createdByUserId: PERSONAS.hr.id, createdAt: new Date(), postedAt: new Date(), postedByName: 'HR', updatedAt: new Date(),
  });
  await db.insert(schoolEvents).values({
    id: EVENT, status: 'PLANNING', title: 'Staff retreat', firstDay: '2099-01-10', lastDay: '2099-01-10', audienceEveryone: true,
    createdByUserId: PERSONAS.admin.id, createdAt: new Date(), updatedAt: new Date(),
  });
  await db.insert(systemSettings).values({ id: 'set-secret-probe', key: 'secret.matrix_probe', value: JSON.stringify('do-not-leak'), updatedAt: new Date() });
  await resetTables(rewardPayments, rewardReceiptFiles, rewardReceipts, rewardRedemptions);
  const sent = new Date();
  await db.insert(rewardRedemptions).values({
    id: RECEIPT.redemption, teacherId: OWNER, rewardId: 'matrix-treat', label: 'RM 15 treat', icon: 'mug', pointsSpent: 100, rmValue: '15.00',
    status: 'use_requested', redemptionCode: 'RDM-MATRIX-RC', redeemedDate: '2026-12-01', deliveredAt: sent, useRequestedAt: sent,
    needsUseApproval: true, readyAtOnce: false, needsReceipt: true, createdAt: sent, updatedAt: sent,
  });
  await db.insert(rewardReceipts).values({ id: RECEIPT.receipt, redemptionId: RECEIPT.redemption, teacherId: OWNER, status: 'SUBMITTED', spentSen: 1250, receiptDate: '2026-12-02', submittedAt: sent });
  await db.insert(rewardReceiptFiles).values({ id: RECEIPT.file, fileName: RECEIPT.fileName, receiptId: RECEIPT.receipt, kind: 'image', mime: 'image/jpeg', size: 4, name: 'receipt.jpg', position: 0, createdAt: sent });
  fs.writeFileSync(path.join(REWARD_RECEIPTS_DIR, RECEIPT.fileName), 'jpeg');
  await db.delete(systemSettings).where(eq(systemSettings.key, REQUIRED_TRAINING_SETTING));
  await db.insert(systemSettings).values({ id: 'set-matrix-training', key: REQUIRED_TRAINING_SETTING, updatedAt: new Date(), value: {
    allowanceSen: 10000, minOptional: 0,
    courses: [{ id: TRAINING.course, name: 'First aid', mandatory: true, removed: false, frequency: 'SEMESTER', positionIds: 'ALL', countsToAllowance: true }],
  } });
  await resetTables(trainingProofFiles, trainingProofs);
  await db.insert(trainingProofs).values({
    id: TRAINING.proof, teacherId: OWNER, courseId: TRAINING.course, semester: '2026-S2', attendedOn: '2026-12-01', note: null, status: 'WAITING',
    reason: null, sentAt: sent, decidedByUserId: null, decidedByName: null, decidedAt: null, decidedByTick: false,
  } as never);
  await db.insert(trainingProofFiles).values({ id: TRAINING.file, fileName: TRAINING.fileName, proofId: TRAINING.proof, teacherId: OWNER, kind: 'pdf', mime: 'application/pdf', size: 8, name: 'cert.pdf', position: 0, createdAt: sent } as never);
  fs.writeFileSync(path.join(TRAINING_PROOF_FILES_DIR, TRAINING.fileName), '%PDF-1.4');
  // Someone who only tracks school events (ADR 0026): a school-made role with “Track upcoming school events” alone.
  await resetTables(userAuthRoles);
  await db.insert(authRoles).values({ id: TRACK_ROLE, name: 'Events tracking only', createdAt: new Date(), updatedAt: new Date() });
  await db.insert(authRoleModules).values({ id: 'arm-events-track', authRoleId: TRACK_ROLE, module: 'OPERATION', createdAt: new Date() });
  await db.insert(authRoleViews).values({ id: 'arv-events-track', authRoleId: TRACK_ROLE, view: 'OPERATION_EVENTS_TRACK', createdAt: new Date() });
  await db.insert(users).values({ id: TRACKER.id, email: TRACKER.email, name: 'Theo Tracker', passwordHash: await bcrypt.hash(PERSONA_PASSWORD, 4), role: 'USER', activated: true, createdAt: new Date(), updatedAt: new Date() });
  await db.insert(userAuthRoles).values({ id: 'uar-matrix-tracker', userId: TRACKER.id, authRoleId: TRACK_ROLE, createdAt: new Date() });
  server = await startLiveServer();
  callers.nobody = anonymous(server.base);
  for (const p of Object.keys(PERSONAS) as Persona[]) callers[p] = await signIn(server.base, PERSONAS[p].email, PERSONA_PASSWORD);
}, 60_000);
afterAll(async () => {
  await db.delete(systemSettings).where(eq(systemSettings.key, 'secret.matrix_probe'));
  fs.rmSync(path.join(NOTICE_ATTACHMENTS_DIR, `${NOTICE_FILE}.pdf`), { force: true });
  fs.rmSync(path.join(SPEECH_DIR, CLIP_FILE), { force: true });
  fs.rmSync(path.join(REWARD_RECEIPTS_DIR, RECEIPT.fileName), { force: true });
  fs.rmSync(path.join(TRAINING_PROOF_FILES_DIR, TRAINING.fileName), { force: true });
  await resetTables(trainingProofFiles, trainingProofs);
  await db.delete(systemSettings).where(eq(systemSettings.key, REQUIRED_TRAINING_SETTING));
  await server?.close();
  await pool.end();
});

describe('Security — who may open each kind of sensitive record (live HTTP)', () => {
  it('gives each sensitive record to exactly the people allowed, and refuses everyone else', async () => {
    const wrong: string[] = [];
    for (const row of MATRIX) {
      for (const who of EVERYONE) {
        const { status } = await callers[who].call('GET', row.path);
        const allowed = row.allowed.includes(who);
        const expected = allowed ? 200 : who === 'nobody' ? 401 : 403;
        if (status !== expected) wrong.push(`${row.what} — ${who}: got ${status}, expected ${expected}`);
      }
    }
    expect(wrong).toEqual([]);
  }, 120_000);

  it('sends a person’s own training pages nothing of pay, of who recorded or decided, or of how the files are stored (ADR 0095 §8)', async () => {
    for (const at of [`/api/teachers/${OWNER}/training/external`, `/api/teachers/${OWNER}/training/external/${TRAINING.course}`]) {
      const res = await callers.owner.call('GET', at);
      expect(res.status, at).toBe(200);
      expect(JSON.stringify(res.body), at).not.toMatch(/countsToAllowance|allowanceSen|minOptional|recordedBy|decidedBy|tooOld|fileName|"mime"|"size"|teacherId/);
    }
  });

  it('lets only whole-school HR and admins set the point value and the monthly budget — signed out is 401, everyone else 403 (ADR 0098 §1)', async () => {
    // Half a pair: those let in are told why, and nothing is saved.
    const answers: Record<string, number> = {};
    for (const who of EVERYONE) answers[who] = (await callers[who].call('PUT', '/api/points/value', { pointValueSen: 5, budgetSen: null })).status;
    expect(answers).toEqual({ nobody: 401, teacher: 403, owner: 403, hr: 400, finance: 403, analysis: 403, admin: 400 });
  });

  it('keeps the point value and the monthly budget off the general settings every signed-in person reads, and out of its save (BR-PTS-381, 403)', async () => {
    await db.delete(systemSettings).where(eq(systemSettings.key, POINTS_VALUE_SETTING));
    await db.insert(systemSettings).values({ id: 'set-matrix-points-value', key: POINTS_VALUE_SETTING, updatedAt: new Date(),
      value: { pointValueSen: 5, budgetSen: 4000, changedByName: 'Matrix HR', changedAt: '2027-01-01T00:00:00.000Z' } as never });
    try {
      for (const who of ['teacher', 'owner', 'hr', 'admin'] as const) {
        const settings = (await callers[who].call('GET', '/api/settings')).body as Record<string, unknown>;
        expect(settings, who).not.toHaveProperty(POINTS_VALUE_SETTING);
        expect(JSON.stringify(settings), who).not.toMatch(/pointValueSen|budgetSen/);
      }
      const r = await callers.admin.call('PATCH', `/api/settings/${POINTS_VALUE_SETTING}`, { value: { pointValueSen: 1, budgetSen: 1 } });
      expect(r.status).toBe(409);
      expect((await callers.hr.call('GET', '/api/points/value')).body).toMatchObject({ pointValueSen: 5, budgetSen: 4000 });
    } finally {
      await db.delete(systemSettings).where(eq(systemSettings.key, POINTS_VALUE_SETTING));
    }
  });

  it('lets only whole-school HR and admins set rewards’ RM values — signed out is 401, everyone else 403', async () => {
    // A reward that isn't there: those let in are told so, and nothing is changed.
    const body = { values: [{ id: 'matrix-no-such-reward', rmValue: '15' }] };
    const answers: Record<string, unknown> = {};
    for (const who of EVERYONE) {
      const r = await callers[who].call('POST', '/api/points/manage/rewards/rm-values', body);
      answers[who] = r.status === 200 ? r.body : r.status;
    }
    const done = { set: [], kept: [], gone: ['matrix-no-such-reward'] };
    expect(answers).toEqual({ nobody: 401, teacher: 403, owner: 403, hr: done, finance: 403, analysis: 403, admin: done });
  });

  it('lets only whole-school HR and admins update rewards’ costs to their suggestion — signed out is 401, everyone else 403 (ADR 0098 §5)', async () => {
    // A reward that isn't there: those let in are told so, and nothing is changed.
    const body = { rewards: [{ id: 'matrix-no-such-reward', cost: 100, suggested: 200 }] };
    const answers: Record<string, unknown> = {};
    for (const who of EVERYONE) {
      const r = await callers[who].call('POST', '/api/points/manage/rewards/costs', body);
      answers[who] = r.status === 200 ? r.body : r.status;
    }
    const done = { set: [], kept: [], gone: ['matrix-no-such-reward'] };
    expect(answers).toEqual({ nobody: 401, teacher: 403, owner: 403, hr: done, finance: 403, analysis: 403, admin: done });
  });

  it('lets only whole-school HR and admins approve or decline an ask to use a reward, and only the person themselves ask or take it back — signed out is 401, everyone else 403', async () => {
    // A redemption that isn't there: those let in are told so (404), and nothing is changed.
    const answers: Record<string, Record<string, number>> = {};
    for (const who of EVERYONE) {
      answers[who] = {
        approve: (await callers[who].call('POST', '/api/redemptions/matrix-no-such-reward/approve-use')).status,
        decline: (await callers[who].call('POST', '/api/redemptions/matrix-no-such-reward/decline-use', { reason: 'Not that day' })).status,
        use: (await callers[who].call('POST', `/api/teachers/${OWNER}/rewards/matrix-no-such-reward/use`, {})).status,
        withdraw: (await callers[who].call('POST', `/api/teachers/${OWNER}/rewards/matrix-no-such-reward/withdraw-use`)).status,
      };
    }
    const hrOnly = { approve: 404, decline: 404, use: 403, withdraw: 403 };
    const refused = { approve: 403, decline: 403, use: 403, withdraw: 403 };
    expect(answers).toEqual({
      nobody: { approve: 401, decline: 401, use: 401, withdraw: 401 }, teacher: refused,
      owner: { approve: 403, decline: 403, use: 404, withdraw: 404 }, hr: hrOnly, finance: refused, analysis: refused, admin: hrOnly,
    });
  });

  it('lets only whole-school HR and admins mark a receipt reward paid or not paid — signed out is 401, everyone else 403 (ADR 0073)', async () => {
    // A redemption that isn't there: those let in are told so (404), and nothing is changed.
    const answers: Record<string, Record<string, number>> = {};
    for (const who of EVERYONE) {
      answers[who] = {
        paid: (await callers[who].call('POST', '/api/redemptions/matrix-no-such-reward/mark-paid', { paidOn: '2026-12-01' })).status,
        notPaid: (await callers[who].call('POST', '/api/redemptions/matrix-no-such-reward/mark-not-paid', { reason: 'Paid twice' })).status,
        record: (await callers[who].call('GET', '/api/redemptions/matrix-no-such-reward/payments')).status,
      };
    }
    const hrOnly = { paid: 404, notPaid: 404, record: 404 };
    const refused = { paid: 403, notPaid: 403, record: 403 };
    expect(answers).toEqual({
      nobody: { paid: 401, notPaid: 401, record: 401 }, teacher: refused, owner: refused, hr: hrOnly, finance: refused, analysis: refused, admin: hrOnly,
    });
  });

  it('opens a reward receipt’s file for its owner, whole-school HR and an admin only — everyone else gets the same 404 as a missing file, signed out 401 (ADR 0073)', async () => {
    const at = `/api/teachers/${OWNER}/rewards/${RECEIPT.redemption}/receipts/${RECEIPT.receipt}/files/${RECEIPT.file}`;
    const answers: Record<string, number> = {};
    for (const who of EVERYONE) answers[who] = (await callers[who].call('GET', at)).status;
    expect(answers).toEqual({ nobody: 401, teacher: 404, owner: 200, hr: 200, finance: 404, analysis: 404, admin: 200 });
    // The bytes, for those let in.
    const res = await fetch(`${server.base}${at}`, { headers: { cookie: callers.owner.cookie! } });
    expect(await res.text()).toBe('jpeg');
  });

  it('lets only HR with “See pay & salaries” and admins save a Grow my pay card — a teacher, HR without pay and everyone else are refused (403), signed out 401', async () => {
    // HR with the whole school but not pay.
    const stamp = { createdAt: new Date(), updatedAt: new Date() };
    await db.insert(authRoles).values({ id: 'role-matrix-hr-nopay', name: 'HR, no pay', ...stamp });
    await db.insert(authRoleModules).values({ id: 'arm-matrix-hr-nopay', authRoleId: 'role-matrix-hr-nopay', module: 'HR', createdAt: new Date() });
    await db.insert(authRoleViews).values({ id: 'arv-matrix-hr-nopay', authRoleId: 'role-matrix-hr-nopay', view: 'HR_SEE_ALL_STAFF', createdAt: new Date() });
    await db.insert(users).values({ id: 'p-matrix-hr-nopay', email: 'nora.nopay@kindertech.test', name: 'Nora', passwordHash: await bcrypt.hash(PERSONA_PASSWORD, 4), role: 'USER', activated: true, authRoleId: 'role-matrix-hr-nopay', ...stamp });
    const noPay = await signIn(server.base, 'nora.nopay@kindertech.test', PERSONA_PASSWORD);
    const saved = () => db.select().from(systemSettings).where(eq(systemSettings.key, 'grow_my_pay'));
    const before = await saved();
    // A card that isn't there: those let in are told so (404), and nothing is saved.
    const body = { enabled: false, description: null, note: null };
    const answers: Record<string, number> = {};
    for (const who of EVERYONE) answers[who] = (await callers[who].call('PUT', '/api/grow-my-pay/matrix-no-such-card', body)).status;
    answers.hrWithoutPay = (await noPay.call('PUT', '/api/grow-my-pay/matrix-no-such-card', body)).status;
    // A real card too, for those refused: still refused before anything is read.
    expect((await callers.teacher.call('PUT', '/api/grow-my-pay/promotion', body)).status).toBe(403);
    expect((await noPay.call('PUT', '/api/grow-my-pay/promotion', body)).status).toBe(403);
    expect(answers).toEqual({ nobody: 401, teacher: 403, owner: 403, hr: 404, finance: 403, analysis: 403, admin: 404, hrWithoutPay: 403 });
    expect(await saved()).toEqual(before);
  });

  it('lets every staff member read and star their favourite guides whatever their access role; an office login without a staff record needs the Operation module (ADR 0068)', async () => {
    // An office login with no staff record but the Operation module.
    const stamp = { createdAt: new Date(), updatedAt: new Date() };
    await db.insert(authRoles).values({ id: 'role-matrix-ops', name: 'Operation only', ...stamp });
    await db.insert(authRoleModules).values({ id: 'arm-matrix-ops', authRoleId: 'role-matrix-ops', module: 'OPERATION', createdAt: new Date() });
    await db.insert(users).values({ id: 'p-matrix-ops', email: 'otto.ops@kindertech.test', name: 'Otto', passwordHash: await bcrypt.hash(PERSONA_PASSWORD, 4), role: 'USER', activated: true, authRoleId: 'role-matrix-ops', ...stamp });
    const ops = await signIn(server.base, 'otto.ops@kindertech.test', PERSONA_PASSWORD);
    const read: Record<string, number> = {};
    const star: Record<string, number> = {};
    for (const who of EVERYONE) {
      read[who] = (await callers[who].call('GET', '/api/sop-favorites')).status;
      // A guide that isn't there: those let in are told so (404); the rest are refused before anything is looked up.
      star[who] = (await callers[who].call('PUT', '/api/sop-favorites/matrix-no-such-guide')).status;
    }
    read.operationNoRecord = (await ops.call('GET', '/api/sop-favorites')).status;
    star.operationNoRecord = (await ops.call('PUT', '/api/sop-favorites/matrix-no-such-guide')).status;
    expect(read).toEqual({ nobody: 401, teacher: 200, owner: 200, hr: 403, finance: 403, analysis: 403, admin: 200, operationNoRecord: 200 });
    expect(star).toEqual({ nobody: 401, teacher: 404, owner: 404, hr: 403, finance: 403, analysis: 403, admin: 404, operationNoRecord: 404 });
    expect(await db.select().from(sopFavorites).where(eq(sopFavorites.sopTemplateId, 'matrix-no-such-guide'))).toEqual([]);
  });

  it('shows a teacher their colleagues by name only — never pay, phone or date of birth', async () => {
    const asTeacher = (await callers.teacher.call('GET', '/api/planner/teachers')).body as Record<string, unknown>[];
    const olive = asTeacher.find(t => t.id === OWNER)!;
    expect(Object.keys(olive).sort()).toEqual(['canEditRecord', 'color', 'id', 'isActive', 'name']);
    expect(olive.canEditRecord).toBe(false);
    // HR-only-to-CHANGE fields; "isActive" (still working here) is shown to colleagues on purpose, for scheduling.
    for (const f of HR_ONLY_TEACHER_FIELDS.filter(f => f !== 'isActive')) expect(olive, f).not.toHaveProperty(f);
    // HR does see them — so the redaction is deliberate, not missing data.
    const asHr = (await callers.hr.call('GET', '/api/planner/teachers')).body as Record<string, unknown>[];
    expect(asHr.find(t => t.id === OWNER)).toMatchObject({ phone: '012-3456789', fixedSalaryAmount: 4321 });
  });

  it('never sends secret settings to anyone, not even an Admin', async () => {
    for (const who of ['teacher', 'admin'] as const) {
      const settings = (await callers[who].call('GET', '/api/settings')).body as Record<string, unknown>;
      expect(Object.keys(settings).filter(k => k.startsWith('secret.')), who).toEqual([]);
      expect(JSON.stringify(settings), who).not.toContain('do-not-leak');
    }
  });

  it('gives a teacher only the team pool figures — no school finances, no weights and no personal share', async () => {
    const pools = (await callers.owner.call('GET', `/api/teachers/${OWNER}/pay-pools`)).body;
    expect(Object.keys(pools).sort()).toEqual(['annualBonus', 'quarterIdx', 'quarters', 'teamPool', 'year']);
    // Which quarters she may pick: only year and quarter, nothing about anyone (ADR 0064).
    for (const q of pools.quarters) expect(Object.keys(q).sort()).toEqual(['quarterIdx', 'year']);
    // Each pool: the team's figures and one answer on whether she's in the split (pay-pools.md BR-POOL-6, 9).
    for (const p of [pools.teamPool, pools.annualBonus]) {
      expect(Object.keys(p).sort()).toEqual(['appraisal', 'elapsedCount', 'eligibility', 'hitsCount', 'months', 'poolAmount']);
      // Her own average against the school's minimum — one whole score, no month-by-month marks (ADR 0066).
      expect(Object.keys(p.appraisal).sort()).toEqual(['average', 'met', 'min']);
      expect(['eligible', 'notThisPeriod', 'excluded']).toContain(p.eligibility);
      expect(p).not.toHaveProperty('myShare');
      expect(p).not.toHaveProperty('mySharePct');
    }
    for (const secret of ['revenue', 'staffCost', 'operatingCost', 'profit', 'weight', 'share', 'Share', 't-tina']) {
      expect(JSON.stringify(pools), secret).not.toContain(secret);
    }
  });

  it('refuses a change made with someone\'s session unless it comes from the app itself', async () => {
    const forged = await callers.teacher.call('POST', '/api/bug-reports', { title: 'x' }, { appHeader: false });
    expect(forged.status).toBe(403);
    const fromApp = await callers.teacher.call('POST', '/api/bug-reports', {});
    expect(fromApp.status).not.toBe(403);
  });

  it('cuts off an account the moment it is deactivated, even mid-session', async () => {
    const hr = await signIn(server.base, PERSONAS.hr.email, PERSONA_PASSWORD);
    expect((await hr.call('GET', '/api/salary/teachers')).status).toBe(200);
    await db.update(users).set({ activated: false }).where(eq(users.id, PERSONAS.hr.id));
    try {
      expect((await hr.call('GET', '/api/salary/teachers')).status).toBe(401);
    } finally {
      await db.update(users).set({ activated: true }).where(eq(users.id, PERSONAS.hr.id));
    }
  });

  it('writes each view of someone else\'s record to the access log, but not a person viewing their own', async () => {
    resetAccessDedupe();
    await resetTables(sensitiveAccessLogs);
    await callers.hr.call('GET', `/api/teachers/${OWNER}/allowances`);
    await callers.owner.call('GET', `/api/teachers/${OWNER}/allowances`);
    await new Promise(r => setTimeout(r, 200));
    const entries = await db.select().from(sensitiveAccessLogs);
    expect(entries.map(e => [e.userId, e.area, e.subjectTeacherId])).toEqual([[PERSONAS.hr.id, 'STAFF_PAY', OWNER]]);
  });

  it('writes HR opening someone’s pay increments to the access log — and nothing for someone who was refused', async () => {
    resetAccessDedupe();
    await resetTables(sensitiveAccessLogs);
    const increments = `/api/salary/teachers/${OWNER}/seniority`;
    expect((await callers.teacher.call('GET', increments)).status).toBe(403);
    expect((await callers.hr.call('GET', increments)).status).toBe(200);
    const entries = await vi.waitFor(async () => {
      const rows = await db.select().from(sensitiveAccessLogs);
      expect(rows.length).toBeGreaterThan(0);
      return rows;
    }, { timeout: 3_000 });
    expect(entries.map(e => [e.userId, e.area, e.action, e.subjectTeacherId]))
      .toEqual([[PERSONAS.hr.id, 'STAFF_PAY', 'GET /api/salary/teachers/:teacherId/seniority', OWNER]]);
  });

  it('lets someone who only tracks school events read the list, a Confirmed event and the stage names — never a Planning event, its history, the year’s plan, the form check, the staff picker, Copy plan or the stage counts (BR-EV-51, 52)', async () => {
    const tracker = await signIn(server.base, TRACKER.email, PERSONA_PASSWORD);
    const wrong: string[] = [];
    const expect200 = ['/api/school-events', '/api/school-events?view=past', '/api/school-event-stages'];
    const expect403 = ['/api/school-events?view=year&year=2099', '/api/school-events/staff', '/api/school-events/check?firstDay=2099-01-10&lastDay=2099-01-10&everyone=true', '/api/school-events/copy-plan?year=2099'];
    const expect404 = [`/api/school-events/${EVENT}`, `/api/school-events/${EVENT}/history`];
    for (const [paths, status] of [[expect200, 200], [expect403, 403], [expect404, 404]] as const) {
      for (const p of paths) { const r = await tracker.call('GET', p); if (r.status !== status) wrong.push(`${p}: got ${r.status}, expected ${status}`); }
    }
    expect(wrong).toEqual([]);
    const all = JSON.stringify([(await tracker.call('GET', '/api/school-events')).body, (await tracker.call('GET', `/api/school-events/${EVENT}`)).body]);
    expect(all).not.toContain(EVENT);
    expect(all).not.toContain('Staff retreat');
    for (const s of (await tracker.call('GET', '/api/school-event-stages')).body.stages) expect(s).not.toHaveProperty('eventCount');
  });

  it('lets someone with HR but not “See every staff member” open the Talent matrix (their team), never read or save its setting (ADR 0028)', async () => {
    await db.insert(authRoles).values({ id: TEAM_HR_ROLE, name: 'HR, own team only', createdAt: new Date(), updatedAt: new Date() });
    await db.insert(authRoleModules).values({ id: 'arm-matrix-team-hr', authRoleId: TEAM_HR_ROLE, module: 'HR', createdAt: new Date() });
    await db.insert(users).values({ id: TEAM_HR.id, email: TEAM_HR.email, name: 'Lena Lead', passwordHash: await bcrypt.hash(PERSONA_PASSWORD, 4), role: 'USER', activated: true, authRoleId: TEAM_HR_ROLE, createdAt: new Date(), updatedAt: new Date() });
    const lead = await signIn(server.base, TEAM_HR.email, PERSONA_PASSWORD);
    expect((await lead.call('GET', '/api/appraisal-analysis/matrix')).status).toBe(200);
    expect((await lead.call('GET', '/api/appraisal-analysis/matrix-setting')).status).toBe(403);
    expect((await lead.call('PUT', '/api/appraisal-analysis/matrix-setting', {})).status).toBe(403);
    // Nor one form's section tags (ADR 0030), whatever the form.
    expect((await lead.call('PUT', '/api/appraisal-analysis/matrix-setting/forms/any-form', { tags: {} })).status).toBe(403);
  });

  it('shows HR’s staff points list to a Team Lead with “Grant points” for their own team only, and to whole-school HR and an admin for everyone — never the reader themselves — and refuses a Team Lead with the HR module only (B10)', async () => {
    // Gil leads Mo (built-in Team Lead: HR + "Grant points"); Hal leads Hugo with the HR module only.
    const stamp = { createdAt: new Date(), updatedAt: new Date() };
    const extraTeachers = ['t-pts-gil', 't-pts-mo', 't-pts-hal', 't-pts-hugo'];
    const extraUsers = ['p-pts-gil', 'p-pts-hal'];
    await db.insert(teachers).values([
      { id: 't-pts-gil', name: 'Gil Granter', color: '#7c3aed', ...stamp },
      { id: 't-pts-mo', name: 'Mo Member', color: '#7c3aed', reportsToTeacherId: 't-pts-gil', ...stamp },
      { id: 't-pts-hal', name: 'Hal HR-only', color: '#7c3aed', ...stamp },
      { id: 't-pts-hugo', name: 'Hugo Helper', color: '#7c3aed', reportsToTeacherId: 't-pts-hal', ...stamp },
    ]);
    await db.insert(authRoles).values({ id: 'role-pts-hr-only', name: 'HR, no points', ...stamp });
    await db.insert(authRoleModules).values({ id: 'arm-pts-hr-only', authRoleId: 'role-pts-hr-only', module: 'HR', createdAt: new Date() });
    const passwordHash = await bcrypt.hash(PERSONA_PASSWORD, 4);
    await db.insert(users).values([
      { id: 'p-pts-gil', email: 'gil.granter@kindertech.test', name: 'Gil', passwordHash, role: 'USER', activated: true, teacherId: 't-pts-gil', authRoleId: 'builtin:TEAM_LEAD', ...stamp },
      { id: 'p-pts-hal', email: 'hal.hronly@kindertech.test', name: 'Hal', passwordHash, role: 'USER', activated: true, teacherId: 't-pts-hal', authRoleId: 'role-pts-hr-only', ...stamp },
    ]);
    try {
      const gil = await signIn(server.base, 'gil.granter@kindertech.test', PERSONA_PASSWORD);
      const hal = await signIn(server.base, 'hal.hronly@kindertech.test', PERSONA_PASSWORD);
      const idsSeenBy = async (who: Caller) => {
        const r = await who.call('GET', '/api/points/staff');
        expect(r.status).toBe(200);
        return (r.body.staff as { teacherId: string }[]).map(s => s.teacherId).sort();
      };
      const everyone = (await db.select({ id: teachers.id }).from(teachers)).map(t => t.id).sort();
      expect(await idsSeenBy(gil)).toEqual(['t-pts-mo']);
      expect(await idsSeenBy(callers.hr)).toEqual(everyone);
      expect(await idsSeenBy(callers.admin)).toEqual(everyone);
      for (const path of ['/api/points/staff', '/api/points/staff?left=1']) {
        expect(await hal.call('GET', path), path).toEqual({ status: 403, body: { message: 'Staff happiness points are for HR with “Grant happiness points” or whole-school HR.' } });
      }
    } finally {
      await db.delete(users).where(inArray(users.id, extraUsers));
      await db.delete(authRoleModules).where(eq(authRoleModules.id, 'arm-pts-hr-only'));
      await db.delete(authRoles).where(eq(authRoles.id, 'role-pts-hr-only'));
      await db.update(teachers).set({ reportsToTeacherId: null }).where(inArray(teachers.id, extraTeachers));
      await db.delete(teachers).where(inArray(teachers.id, extraTeachers));
    }
  });

  it('opens a waiting nomination’s photo to exactly those its rule lets in — for a colleague never the person it is about — and answers everyone else “not found”, signed out 401 (ADR 0054, 0055)', async () => {
    // Tina nominates Olive (a colleague); Olive nominates herself. Each has one photo, still the nomination's own.
    const stamp = new Date();
    const request = (id: string, by: Persona, about: string) => ({
      id, requesterUserId: PERSONAS[by].id, requesterTeacherId: (PERSONAS[by] as { teacherId: string }).teacherId, requesterName: by,
      teacherId: about, ruleId: 'matrix-rule', ruleLabel: 'Love children', note: 'Read to the class.', status: 'WAITING' as const,
      sentMonth: '2026-12', createdAt: stamp, updatedAt: stamp,
    });
    const file = (id: string, requestId: string) => ({
      id, fileName: `${id}.png`, requestId, teacherId: OWNER, kind: 'image' as const, mime: 'image/png', size: 4, name: 'photo.png', position: 0, createdAt: stamp,
    });
    await resetTables(pointsRequestFiles, pointsRequests);
    await db.insert(pointsRequests).values([request('matrix-colleague', 'teacher', OWNER), request('matrix-self', 'owner', OWNER)]);
    await db.insert(pointsRequestFiles).values([file('matrix-file-colleague', 'matrix-colleague'), file('matrix-file-self', 'matrix-self')]);
    for (const id of ['matrix-file-colleague', 'matrix-file-self']) fs.writeFileSync(path.join(POINTS_REQUEST_FILES_DIR, `${id}.png`), 'png!');
    try {
      const rows: { what: string; path: string; allowed: Who[] }[] = [
        { what: 'A colleague nomination’s photo', path: '/api/points/requests/matrix-colleague/files/matrix-file-colleague', allowed: ['teacher', 'hr', 'admin'] },
        { what: 'A nomination for yourself’s photo', path: '/api/points/requests/matrix-self/files/matrix-file-self', allowed: ['owner', 'hr', 'admin'] },
        // A file asked for under another nomination is never found.
        { what: 'A photo asked for under another nomination', path: '/api/points/requests/matrix-colleague/files/matrix-file-self', allowed: [] },
      ];
      const wrong: string[] = [];
      for (const row of rows) {
        for (const who of EVERYONE) {
          const { status } = await callers[who].call('GET', row.path);
          const expected = row.allowed.includes(who) ? 200 : who === 'nobody' ? 401 : 404;
          if (status !== expected) wrong.push(`${row.what} — ${who}: got ${status}, expected ${expected}`);
        }
      }
      expect(wrong).toEqual([]);
      // Nor may she decide her own (BR-PTS-248; a decider deciding their own: hr.pointsRequestsSelf.test.ts).
      for (const action of ['approve', 'decline']) {
        expect((await callers.owner.call('POST', `/api/points/requests/matrix-self/${action}`, { amount: 20, reason: 'No' })).status, action).toBe(403);
      }
      expect((await db.select().from(pointsRequests).where(eq(pointsRequests.id, 'matrix-self')))[0].status).toBe('WAITING');
    } finally {
      for (const id of ['matrix-file-colleague', 'matrix-file-self']) fs.rmSync(path.join(POINTS_REQUEST_FILES_DIR, `${id}.png`), { force: true });
      await resetTables(pointsRequestFiles, pointsRequests);
    }
  });

  it('lets only whoever plans the timetable, whole-school HR and admins list or set who shadows whom — signed out is 401, everyone else 403; someone who isn’t there is 404 to anyone signed in (ADR 0079, 0093)', async () => {
    const read: Record<string, number> = {};
    const set: Record<string, number> = {};
    const gone: Record<string, number> = {};
    for (const who of EVERYONE) {
      read[who] = (await callers[who].call('GET', '/api/staff-shadowing')).status;
      // A real person, set to shadow nobody: only those let in may (it writes nothing either way).
      set[who] = (await callers[who].call('PUT', `/api/staff-shadowing/${OWNER}`, { shadowedTeacherIds: [] })).status;
      // Someone who isn't there: anyone signed in is told so (404) before any gate (ADR 0093); signed out is still 401.
      gone[who] = (await callers[who].call('PUT', '/api/staff-shadowing/matrix-no-such-person', { shadowedTeacherIds: [] })).status;
    }
    expect(read).toEqual({ nobody: 401, teacher: 403, owner: 403, hr: 200, finance: 403, analysis: 403, admin: 200 });
    expect(set).toEqual({ nobody: 401, teacher: 403, owner: 403, hr: 204, finance: 403, analysis: 403, admin: 204 });
    expect(gone).toEqual({ nobody: 401, teacher: 404, owner: 404, hr: 404, finance: 404, analysis: 404, admin: 404 });
    // Nor may staff set their own, or a colleague's.
    expect((await callers.owner.call('PUT', `/api/staff-shadowing/${OWNER}`, { shadowedTeacherIds: ['t-tina'] })).status).toBe(403);
    expect(await db.select().from(staffShadows).where(eq(staffShadows.teacherId, OWNER))).toEqual([]);
  });

  it('opens a nominated moment’s sheet — what the nominator wrote — to the person, whole-school HR and admins only; a colleague who isn’t above them is refused (ADR 0080)', async () => {
    const stamp = new Date();
    await resetTables(pointsRequestFiles, pointsRequests, pointsTransactions);
    await db.insert(pointsTransactions).values({
      id: 'matrix-moment', teacherId: OWNER, kind: 'earned', label: 'Love children', delta: 20, balanceAfter: 20, date: '2026-12-01',
      coreValues: [{ id: 'cv-1', name: 'Kindness' }], selfRequested: false, createdAt: stamp,
    } as typeof pointsTransactions.$inferInsert);
    await db.insert(pointsRequests).values({
      id: 'matrix-moment-request', requesterUserId: PERSONAS.teacher.id, requesterTeacherId: PERSONAS.teacher.teacherId, requesterName: 'teacher',
      teacherId: OWNER, ruleId: 'matrix-rule', ruleLabel: 'Love children', note: 'Read to the class.', status: 'APPROVED', transactionId: 'matrix-moment',
      sentMonth: '2026-12', createdAt: stamp, updatedAt: stamp,
    });
    try {
      const answers: Record<string, number> = {};
      for (const who of EVERYONE) answers[who] = (await callers[who].call('GET', `/api/teachers/${OWNER}/strengths/moments/matrix-moment`)).status;
      // Tina nominated her: the nominator is a colleague, refused like any other.
      expect(answers).toEqual({ nobody: 401, teacher: 403, owner: 200, hr: 200, finance: 403, analysis: 403, admin: 200 });
    } finally {
      await resetTables(pointsRequestFiles, pointsRequests, pointsTransactions);
    }
  });
});
