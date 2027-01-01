import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoleViews, authRoles, positions, systemSettings, teachers, trainingCompletions, trainingHistory, trainingProofFiles, trainingProofs, users,
} from '../../db/schema.js';
import { REQUIRED_TRAINING_SETTING, recentSemesters, semesterOn } from '../../services/payIncentives.logic.js';
import { malaysiaDate } from '../../services/staffAccess.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// External training, slice 4 — the staff's own pages, over real HTTP (ADR 0095 §8; external-training.md BR-TRN-3, 18, 24 to
// 27). Two reads for the person only, never their recorders or admins (who read …/training/records):
//   GET /api/teachers/:teacherId/training/external[?semester=]            the My training card and the list page
//   GET /api/teachers/:teacherId/training/external/:courseId[?semester=]  the course page and Send proof
// Each course has the staff's status for the semester (staffCourseStatus), how it was done but never who, and the card's
// counts over the live courses. No pay field is ever sent, nor anyone's name but the person's, nor how files are stored.
//
// Tina (a teacher) reports to Lee, a Team Lead with "Record staff training". Nora: whole-school HR with pay. Ada: an admin
// with her own staff record.

vi.setConfig({ testTimeout: 30_000 });

const NOW = new Date('2026-01-01T00:00:00Z');
const TODAY = malaysiaDate(new Date());
const THIS = semesterOn();
const LAST = recentSemesters(THIS, 1)[1];
const OWN_ONLY = 'You can only open your own training here.';
const EXTERNAL = (teacherId: string, rest = '') => `/api/teachers/${teacherId}/training/external${rest}`;
/** Every field no staff page may carry: pay, who recorded or decided, the recorder's window, how files are stored. */
const NEVER_SENT = /countsToAllowance|allowanceSen|minOptional|recordedBy|decidedBy|decidedAt|tooOld|teacherId|fileName|"mime"|"size"|Lee Lim/;

/** First aid (mandatory, every position, once a semester), Phonics (teachers, yearly), Food (cooks), Child protection (once only), and a removed course. */
const TRAINING = {
  allowanceSen: 10000, minOptional: 1, courses: [
    { id: 'c-first-aid', name: 'First aid & CPR', mandatory: true, removed: false, frequency: 'SEMESTER', positionIds: 'ALL', countsToAllowance: true },
    { id: 'c-phonics', name: 'Phonics', mandatory: false, removed: false, frequency: 'YEAR', positionIds: ['P-TCH'], countsToAllowance: true },
    { id: 'c-food', name: 'Food handling', mandatory: true, removed: false, frequency: 'ONCE', positionIds: ['P-COOK'], countsToAllowance: true },
    { id: 'c-safeguard', name: 'Child protection', mandatory: false, removed: false, frequency: 'ONCE', positionIds: 'ALL', countsToAllowance: false },
    { id: 'c-old', name: 'Old workshop', mandatory: true, removed: true, frequency: 'SEMESTER', positionIds: 'ALL', countsToAllowance: true },
  ],
};

let server: LiveServer;
let tina: Caller, lee: Caller, nora: Caller, ada: Caller;

beforeAll(async () => {
  await resetTables(users, teachers, positions, authRoleViews, authRoleModules, authRoles);
  await db.insert(positions).values([
    { positionId: 'P-TCH', departmentId: 'ACADEMIC', name: 'Teacher', titleWeight: 1, basicSalary: 2500, sortOrder: 1, createdAt: NOW, updatedAt: NOW },
    { positionId: 'P-COOK', departmentId: 'OPS', name: 'Cook', titleWeight: 1, basicSalary: 1800, sortOrder: 2, createdAt: NOW, updatedAt: NOW },
  ] as never);
  await db.insert(authRoles).values(['team-lead', 'hr-pay'].map(id => ({ id: `role-${id}`, name: id, createdAt: NOW, updatedAt: NOW })) as never);
  await db.insert(authRoleModules).values([
    { id: 'arm-1', authRoleId: 'role-team-lead', module: 'HR', createdAt: NOW },
    { id: 'arm-2', authRoleId: 'role-hr-pay', module: 'HR', createdAt: NOW },
  ] as never);
  await db.insert(authRoleViews).values([
    { id: 'arv-1', authRoleId: 'role-team-lead', view: 'HR_TRAINING_RECORD', createdAt: NOW },
    { id: 'arv-2', authRoleId: 'role-hr-pay', view: 'HR_SEE_ALL_STAFF', createdAt: NOW },
    { id: 'arv-3', authRoleId: 'role-hr-pay', view: 'HR_SEE_PAY', createdAt: NOW },
  ] as never);
  const teacher = (id: string, name: string, reportsToTeacherId: string | null) =>
    ({ id, name, color: '#7c3aed', branchIds: ['br-1'], positionId: 'P-TCH', level: 1, isActive: true, reportsToTeacherId, createdAt: NOW, updatedAt: NOW });
  await db.insert(teachers).values([teacher('t-lee', 'Lee Lim', null), teacher('t-tina', 'Tina Tan', 't-lee'), teacher('t-ada', 'Ada Admin', null)] as never);
  await db.insert(users).values([
    await activeUser({ id: 'u-lee', email: 'lee@kindertech.test', name: 'Lee Lim', role: 'USER', teacherId: 't-lee', authRoleId: 'role-team-lead' }),
    await activeUser({ id: 'u-tina', email: 'tina@kindertech.test', name: 'Tina Tan', role: 'USER', teacherId: 't-tina' }),
    await activeUser({ id: 'u-nora', email: 'nora@kindertech.test', name: 'Nora Noh', role: 'USER', authRoleId: 'role-hr-pay' }),
    await activeUser({ id: 'u-ada', email: 'ada@kindertech.test', name: 'Ada Admin', role: 'ADMIN', teacherId: 't-ada' }),
  ] as never);
  server = await startLiveServer();
  [tina, lee, nora, ada] = await Promise.all(['tina', 'lee', 'nora', 'ada'].map(n => signIn(server.base, `${n}@kindertech.test`, PASSWORD)));
}, 120_000);

const clearList = () => db.delete(systemSettings).where(eq(systemSettings.key, REQUIRED_TRAINING_SETTING));
beforeEach(async () => {
  await resetTables(trainingProofFiles, trainingProofs, trainingHistory, trainingCompletions);
  await clearList();
  await db.insert(systemSettings).values({ id: 'ss-training', key: REQUIRED_TRAINING_SETTING, value: TRAINING, updatedAt: NOW });
});
afterAll(async () => {
  await resetTables(trainingProofFiles, trainingProofs, trainingHistory, trainingCompletions);
  await clearList();
  await server?.close();
  await pool.end();
});

const done = (courseId: string, semester: string, source: 'TICK' | 'PROOF' = 'TICK', attendedOn: string | null = null, teacherId = 't-tina') =>
  db.insert(trainingCompletions).values({ teacherId, courseId, semester, recordedBy: 'u-lee', recordedAt: new Date(`${TODAY}T02:00:00Z`), source, proofId: null, attendedOn });
let proofs = 0;
async function proofOf(courseId: string, semester: string, status: 'WAITING' | 'APPROVED' | 'REJECTED', over: { sentAt?: Date; reason?: string; attendedOn?: string } = {}) {
  const id = `p-${++proofs}`;
  await db.insert(trainingProofs).values({
    id, teacherId: 't-tina', courseId, semester, attendedOn: over.attendedOn ?? TODAY, note: 'From the course', status, reason: over.reason ?? null,
    sentAt: over.sentAt ?? new Date(), decidedByUserId: status === 'WAITING' ? null : 'u-lee', decidedByName: status === 'WAITING' ? null : 'Lee Lim',
    decidedAt: status === 'WAITING' ? null : new Date(), decidedByTick: false,
  } as never);
  await db.insert(trainingProofFiles).values({ id: `${id}-f`, fileName: `${id}-f.pdf`, proofId: id, teacherId: 't-tina', kind: 'pdf', mime: 'application/pdf', size: 10, name: 'certificate.pdf', position: 0, createdAt: new Date() } as never);
  return id;
}
const statusBody = (r: { status: number; body: unknown }) => ({ status: r.status, body: r.body });
const statuses = (body: { courses: { id: string; removed: boolean; status: string }[] }) => body.courses.map(c => [c.id, c.removed, c.status]);

describe('External training — the staff’s own pages: who may read them (ADR 0095 §8)', () => {
  it('lets only the person read their training list and course pages — their Team Lead, HR with pay and an admin are refused, “You can only open your own training here.” (403)', async () => {
    for (const path of [EXTERNAL('t-tina'), EXTERNAL('t-tina', '/c-first-aid')]) {
      expect((await tina.call('GET', path)).status, path).toBe(200);
      for (const [who, caller] of [['their Team Lead', lee], ['HR with pay', nora], ['admin', ada]] as const) {
        expect(statusBody(await caller.call('GET', path)), `${who} ${path}`).toEqual({ status: 403, body: { message: OWN_ONLY } });
      }
    }
  });

  it('never sends pay, who recorded or decided, or how files are stored — not even to someone who holds pay reading their own', async () => {
    await done('c-first-aid', THIS, 'PROOF', TODAY);
    await proofOf('c-phonics', THIS, 'REJECTED', { reason: 'Blurry' });
    await proofOf('c-safeguard', THIS, 'WAITING');
    for (const [who, caller, teacherId] of [['Tina', tina, 't-tina'], ['an admin, her own', ada, 't-ada']] as const) {
      for (const path of [EXTERNAL(teacherId), EXTERNAL(teacherId, '/c-first-aid'), EXTERNAL(teacherId, '/c-phonics')]) {
        const res = await caller.call('GET', path);
        expect(res.status, `${who} ${path}`).toBe(200);
        expect(JSON.stringify(res.body), `${who} ${path}`).not.toMatch(NEVER_SENT);
      }
    }
  });

  it('never tells a person reading their own training record who decided their proofs or who recorded their courses — staff are never told who decided', async () => {
    await done('c-first-aid', THIS);
    await proofOf('c-phonics', THIS, 'REJECTED', { reason: 'Blurry' });
    await proofOf('c-safeguard', THIS, 'APPROVED');
    const res = await tina.call('GET', `/api/teachers/t-tina/training/records?semester=${THIS}`);
    expect(res.status).toBe(200);
    expect(res.body.doneCourseIds).toContain('c-first-aid');
    // The staff record's read (ADR 0095 §2), opened by the person: how and when, never by whom (code review finding 6).
    expect(JSON.stringify(res.body)).not.toMatch(/decidedByName|decidedAt|byName|recordedByName|Lee Lim/i);
  });
});

describe('External training — the staff’s training list (ADR 0095 §8; BR-TRN-3, 18, 24, 27)', () => {
  it('sends the courses for their position in the list’s order, then — as history — a course no longer for them that is Done this semester, never another position’s', async () => {
    await done('c-old', THIS);
    const res = await tina.call('GET', EXTERNAL('t-tina'));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ firstName: 'Tina', semester: THIS, semesters: recentSemesters(THIS) });
    expect(statuses(res.body)).toEqual([
      ['c-first-aid', false, 'TO_DO'], ['c-phonics', false, 'TO_DO'], ['c-safeguard', false, 'TO_DO'], ['c-old', true, 'DONE'],
    ]);
  });

  it('gives each course the staff’s status for the semester — Done with how and on what day, Waiting, Not approved with the reason — and the card’s counts over the live courses', async () => {
    await done('c-first-aid', THIS, 'PROOF', TODAY);
    await proofOf('c-phonics', THIS, 'REJECTED', { reason: 'Blurry photo' });
    await proofOf('c-safeguard', THIS, 'WAITING');
    const { status, body } = await tina.call('GET', EXTERNAL('t-tina'));
    expect(status).toBe(200);
    const byId = Object.fromEntries(body.courses.map((c: { id: string }) => [c.id, c]));
    expect(byId['c-first-aid']).toMatchObject({ status: 'DONE', done: { source: 'PROOF', on: TODAY }, reason: null, waitingFor: null });
    expect(byId['c-phonics']).toMatchObject({ status: 'NOT_APPROVED', done: null, reason: 'Blurry photo' });
    expect(byId['c-safeguard']).toMatchObject({ status: 'WAITING', done: null, reason: null });
    expect(body.summary).toEqual({
      mandatory: { total: 1, done: 1, waiting: 0, toDo: 0 },
      optional: { total: 2, done: 0, waiting: 1, toDo: 1 },
    });
  });

  it('reads an earlier semester when asked — a once-a-semester course not done then is Not done — and refuses a semester that isn’t one (400)', async () => {
    const res = await tina.call('GET', EXTERNAL('t-tina', `?semester=${LAST}`));
    expect(res.status).toBe(200);
    expect(res.body.semester).toBe(LAST);
    expect(res.body.courses.find((c: { id: string }) => c.id === 'c-first-aid').status).toBe('NOT_DONE');
    expect((await tina.call('GET', EXTERNAL('t-tina', '?semester=last-week'))).status).toBe(400);
  });
});

describe('External training — the staff’s course page (ADR 0095 §8; BR-TRN-15, 18)', () => {
  it('sends the course with today, whether they may send, the period’s last day, their proofs newest first and the days a proof may be dated', async () => {
    const older = await proofOf('c-first-aid', THIS, 'REJECTED', { sentAt: new Date(Date.now() - 3_600_000), reason: 'Blurry photo' });
    const newer = await proofOf('c-first-aid', THIS, 'WAITING');
    const res = await tina.call('GET', EXTERNAL('t-tina', '/c-first-aid'));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      firstName: 'Tina', semester: THIS, today: TODAY, canSend: true,
      periodEnd: THIS.endsWith('S1') ? `${THIS.slice(0, 4)}-06-30` : `${THIS.slice(0, 4)}-12-31`,
      course: { id: 'c-first-aid', name: 'First aid & CPR', mandatory: true, frequency: 'SEMESTER', removed: false, status: 'WAITING' },
    });
    expect(res.body.proofs.map((p: { id: string; status: string; countsForShown: boolean }) => [p.id, p.status, p.countsForShown])).toEqual([[newer, 'WAITING', true], [older, 'REJECTED', true]]);
    expect(res.body.proofs[1]).toMatchObject({ reason: 'Blurry photo', note: 'From the course', files: [{ id: `${older}-f`, kind: 'pdf', name: 'certificate.pdf' }] });
    expect(res.body.sendFor.map((w: { semester: string; state: string }) => [w.semester, w.state])).toEqual([[LAST, 'OPEN'], [THIS, 'WAITING']]);
  });

  it('gives a once-only course no period end and no window — any day up to today', async () => {
    const res = await tina.call('GET', EXTERNAL('t-tina', '/c-safeguard'));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ periodEnd: null, sendFor: null, course: { status: 'TO_DO' } });
  });

  it('gives a course no longer on their list, with a record, its history and nothing to send', async () => {
    await done('c-old', THIS);
    const res = await tina.call('GET', EXTERNAL('t-tina', '/c-old'));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ course: { id: 'c-old', removed: true }, sendFor: [] });
  });

  it('answers a course that isn’t theirs — not on the list, or another position’s with nothing of theirs — “This course isn’t on your list.” (404)', async () => {
    for (const courseId of ['c-made-up', 'c-food', 'c-old']) {
      expect(statusBody(await tina.call('GET', EXTERNAL('t-tina', `/${courseId}`))), courseId).toEqual({ status: 404, body: { message: 'This course isn’t on your list.' } });
    }
  });
});
