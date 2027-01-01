import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoleViews, authRoles, notifications, positions, sensitiveAccessLogs, systemSettings, teachers, trainingCompletions,
  trainingHistory, trainingProofFiles, trainingProofs, users,
} from '../../db/schema.js';
import { TRAINING_PROOF_FILES_DIR } from '../../services/trainingProofs.service.js';
import { resetAccessDedupe } from '../../services/accessLog.service.js';
import { RECEIPTS_TOO_MANY, RECEIPT_TOO_BIG, RECEIPT_TYPE_MESSAGE } from '../../services/medicalClaims.logic.js';
import { REQUIRED_TRAINING_SETTING, recentSemesters, semesterOn } from '../../services/payIncentives.logic.js';
import { OUTSIDE_TEAM } from '../../services/performanceScope.service.js';
import { malaysiaDate } from '../../services/staffAccess.service.js';
import { APP_REQUEST_HEADER, APP_REQUEST_VALUE } from '../../services/session.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// External training, slice 3 — photo proofs, over real HTTP (external-training.md BR-TRN-11, 13 to 17, 28, §8, §9;
// AC-TRN-5, 7, 8, 9; ADR 0095 §3, §4, §5). A staff member sends a proof that they attended a course: 1 to 3 photos or PDFs
// and the date attended (medical receipts' limits). Whoever may record their training (`trainingRecordRefusal`: admins, or
// the HR module with "Record staff training" for the staff in their scope) approves it, which makes the course Done from
// the proof, or rejects it with a reason; the person may then send again. Ticking a course with a waiting proof approves
// it. Nobody decides their own proof, admins included. The files are private: only the person and their deciders open them.
//
// The addresses (the tester's proposal, slice 3 seams; ADR 0095 names only the file's):
//   POST /api/teachers/:teacherId/training/proofs                         multipart: "data" = { courseId, attendedOn, note? }, "files"
//   POST /api/teachers/:teacherId/training/proofs/:proofId/approve
//   POST /api/teachers/:teacherId/training/proofs/:proofId/reject         { reason }
//   GET  /api/teachers/:teacherId/training/proofs/:proofId/files/:fileId
// A send answers 201 with the proof: { id, courseId, semester, attendedOn, status: 'WAITING', files: [{ id, kind, name }] }.
//
// Lee: a Team Lead (HR module + "Record staff training", no pay), teacher t-lee; Tina reports to Lee; Olly reports to
// nobody. Rita: whole-school HR with "Record staff training". Nora: whole-school HR with pay, without "Record staff
// training". Vic: "Record staff training" in a role without the HR module. Ada: an admin with her own staff record.

vi.setConfig({ testTimeout: 30_000 });

// Who may decide a proof is looked up after the send is saved, to tell them. `failNext` makes that one lookup fail, to
// show a proof already saved keeps its files (code review, 2027-01-01). Otherwise the real lookup runs.
const recorders = vi.hoisted(() => ({ failNext: false }));
vi.mock('../../services/trainingRecorders.service.js', async orig => {
  const real = await orig<typeof import('../../services/trainingRecorders.service.js')>();
  return {
    ...real,
    trainingRecordersOf: async (teacherId: string) => {
      if (recorders.failNext) { recorders.failNext = false; throw new Error('The recorder lookup failed (test).'); }
      return real.trainingRecordersOf(teacherId);
    },
  };
});

const NOW = new Date('2026-01-01T00:00:00Z');
const TODAY = malaysiaDate(new Date());
const PROOFS = (teacherId: string) => `/api/teachers/${teacherId}/training/proofs`;
const RECORDS = (teacherId: string) => `/api/teachers/${teacherId}/training/records`;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');
type Upload = { data: Buffer; type: string; name: string };
const PHOTO: Upload = { data: PNG, type: 'image/png', name: 'certificate.png' };
const LETTER: Upload = { data: PDF, type: 'application/pdf', name: 'certificate.pdf' };
const WORD: Upload = { data: Buffer.from('not really a document'), type: 'application/msword', name: 'certificate.doc' };
const OWN = 'You can’t change your own training or tier.';
const NO_FUNCTION = 'Recording staff training isn’t part of your access.';
const LIST_CHANGED = 'The course list has changed. Reload the page and try again.';
const NOT_YOURS = 'You can only send proof of your own training.';
/** A decision or withdrawal that came too late: who decided first (their first name) and when, or that the person withdrew it. */
const ALREADY = (firstName: string, what: 'approved' | 'rejected') => ({ status: 409, body: { message: `${firstName} already ${what} this on ${dMon(TODAY)}.` } });
/** A withdraw that came too late: staff are never told who decided their proof (code review ruling, 2027-01-01). */
const DECIDED = (what: 'approved' | 'not approved') => ({ status: 409, body: { message: `This proof was already ${what}.` } });
const WITHDREW = (firstName: string) => ({ status: 409, body: { message: `${firstName} withdrew this proof.` } });

/** First aid (every position, once a semester), Phonics (teachers, once a year), a cooks-only course, and Child protection (once only). */
const TRAINING = {
  allowanceSen: 10000, minOptional: 0, courses: [
    { id: 'c-first-aid', name: 'First aid & CPR', mandatory: true, removed: false, frequency: 'SEMESTER', positionIds: 'ALL', countsToAllowance: true },
    { id: 'c-phonics', name: 'Phonics', mandatory: false, removed: false, frequency: 'YEAR', positionIds: ['P-TCH'], countsToAllowance: false },
    { id: 'c-food', name: 'Food handling', mandatory: true, removed: false, frequency: 'ONCE', positionIds: ['P-COOK'], countsToAllowance: true },
    { id: 'c-safeguard', name: 'Child protection', mandatory: false, removed: false, frequency: 'ONCE', positionIds: 'ALL', countsToAllowance: false },
  ],
};

let server: LiveServer;
let lee: Caller, tina: Caller, olly: Caller, rita: Caller, nora: Caller, vic: Caller, ada: Caller, leah: Caller;

beforeAll(async () => {
  await resetTables(users, teachers, positions, authRoleViews, authRoleModules, authRoles);
  await db.insert(positions).values([
    { positionId: 'P-TCH', departmentId: 'ACADEMIC', name: 'Teacher', titleWeight: 1, basicSalary: 2500, sortOrder: 1, createdAt: NOW, updatedAt: NOW },
    { positionId: 'P-COOK', departmentId: 'OPS', name: 'Cook', titleWeight: 1, basicSalary: 1800, sortOrder: 2, createdAt: NOW, updatedAt: NOW },
  ] as never);
  await db.insert(authRoles).values(['team-lead', 'hr-record', 'hr-pay', 'record-no-hr'].map(id => ({ id: `role-${id}`, name: id, createdAt: NOW, updatedAt: NOW })) as never);
  await db.insert(authRoleModules).values([
    { id: 'arm-1', authRoleId: 'role-team-lead', module: 'HR', createdAt: NOW },
    { id: 'arm-2', authRoleId: 'role-hr-pay', module: 'HR', createdAt: NOW },
    { id: 'arm-3', authRoleId: 'role-hr-record', module: 'HR', createdAt: NOW },
    { id: 'arm-4', authRoleId: 'role-record-no-hr', module: 'OPERATION', createdAt: NOW },
  ] as never);
  await db.insert(authRoleViews).values([
    { id: 'arv-1', authRoleId: 'role-team-lead', view: 'HR_TRAINING_RECORD', createdAt: NOW },
    { id: 'arv-2', authRoleId: 'role-hr-pay', view: 'HR_SEE_ALL_STAFF', createdAt: NOW },
    { id: 'arv-3', authRoleId: 'role-hr-pay', view: 'HR_SEE_PAY', createdAt: NOW },
    { id: 'arv-4', authRoleId: 'role-hr-record', view: 'HR_SEE_ALL_STAFF', createdAt: NOW },
    { id: 'arv-5', authRoleId: 'role-hr-record', view: 'HR_TRAINING_RECORD', createdAt: NOW },
    { id: 'arv-6', authRoleId: 'role-record-no-hr', view: 'HR_SEE_ALL_STAFF', createdAt: NOW },
    { id: 'arv-7', authRoleId: 'role-record-no-hr', view: 'HR_TRAINING_RECORD', createdAt: NOW },
  ] as never);
  const teacher = (id: string, name: string, reportsToTeacherId: string | null) =>
    ({ id, name, color: '#7c3aed', branchIds: ['br-1'], positionId: 'P-TCH', level: 1, isActive: true, reportsToTeacherId, createdAt: NOW, updatedAt: NOW });
  await db.insert(teachers).values([
    teacher('t-lee', 'Lee Lim', null), teacher('t-tina', 'Tina Tan', 't-lee'), teacher('t-olly', 'Olly Ong', null), teacher('t-ada', 'Ada Admin', null),
    teacher('t-leah', 'Leah Lau', 't-lee'),
  ] as never);
  await db.insert(users).values([
    await activeUser({ id: 'u-lee', email: 'lee@kindertech.test', name: 'Lee Lim', role: 'USER', teacherId: 't-lee', authRoleId: 'role-team-lead' }),
    await activeUser({ id: 'u-tina', email: 'tina@kindertech.test', name: 'Tina Tan', role: 'USER', teacherId: 't-tina' }),
    await activeUser({ id: 'u-olly', email: 'olly@kindertech.test', name: 'Olly Ong', role: 'USER', teacherId: 't-olly' }),
    await activeUser({ id: 'u-leah', email: 'leah@kindertech.test', name: 'Leah Lau', role: 'USER', teacherId: 't-leah' }),
    await activeUser({ id: 'u-rita', email: 'rita@kindertech.test', name: 'Rita Rao', role: 'USER', authRoleId: 'role-hr-record' }),
    await activeUser({ id: 'u-nora', email: 'nora@kindertech.test', name: 'Nora Noh', role: 'USER', authRoleId: 'role-hr-pay' }),
    await activeUser({ id: 'u-vic', email: 'vic@kindertech.test', name: 'Vic Voon', role: 'USER', authRoleId: 'role-record-no-hr' }),
    await activeUser({ id: 'u-ada', email: 'ada@kindertech.test', name: 'Ada Admin', role: 'ADMIN', teacherId: 't-ada' }),
  ] as never);
  server = await startLiveServer();
  [lee, tina, olly, rita, nora, vic, ada, leah] = await Promise.all(['lee', 'tina', 'olly', 'rita', 'nora', 'vic', 'ada', 'leah'].map(n => signIn(server.base, `${n}@kindertech.test`, PASSWORD)));
}, 120_000);

/** The proofs' own tables (ADR 0095 §3). */
const clearProofs = () => resetTables(trainingProofFiles, trainingProofs, trainingHistory);
/** How many proof files are stored. */
const filesOnDisk = () => (fs.existsSync(TRAINING_PROOF_FILES_DIR) ? fs.readdirSync(TRAINING_PROOF_FILES_DIR).length : 0);
const clearList = () => db.delete(systemSettings).where(eq(systemSettings.key, REQUIRED_TRAINING_SETTING));
beforeEach(async () => {
  resetAccessDedupe();
  await clearProofs();
  await resetTables(trainingCompletions, notifications, sensitiveAccessLogs);
  await clearList();
  await db.insert(systemSettings).values({ id: 'ss-training', key: REQUIRED_TRAINING_SETTING, value: TRAINING, updatedAt: NOW });
});
afterAll(async () => {
  await clearProofs();
  await resetTables(trainingCompletions, notifications);
  await clearList();
  await server?.close();
  await pool.end();
});

/** The Send proof page's send: the fields as JSON in "data", the files under "files". */
async function sendProof(who: Caller, teacherId: string, data: Record<string, unknown>, files: Upload[] = [PHOTO]) {
  const form = new FormData();
  form.append('data', JSON.stringify(data));
  for (const f of files) form.append('files', new Blob([f.data], { type: f.type }), f.name);
  const res = await fetch(`${server.base}${PROOFS(teacherId)}`, { method: 'POST', body: form, headers: { cookie: who.cookie!, [APP_REQUEST_HEADER]: APP_REQUEST_VALUE } });
  const text = await res.text();
  let body: any = text;
  try { body = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, body };
}
const firstAid = (over: Record<string, unknown> = {}) => ({ courseId: 'c-first-aid', attendedOn: TODAY, ...over });
/** Tina's proof of First aid, sent and waiting. */
async function tinasProof(files: Upload[] = [PHOTO]) {
  const sent = await sendProof(tina, 't-tina', firstAid(), files);
  expect(sent.status, JSON.stringify(sent.body)).toBe(201);
  return sent.body as { id: string; files: { id: string; kind: string; name: string }[] };
}
const approve = (who: Caller, teacherId: string, proofId: string) => who.call('POST', `${PROOFS(teacherId)}/${proofId}/approve`, {});
const withdraw = (who: Caller, teacherId: string, proofId: string) => who.call('DELETE', `${PROOFS(teacherId)}/${proofId}`);
const reject = (who: Caller, teacherId: string, proofId: string, reason: unknown) => who.call('POST', `${PROOFS(teacherId)}/${proofId}/reject`, { reason });
const openFile = (who: Caller, url: string) => fetch(`${server.base}${url}`, { headers: { cookie: who.cookie! } });
const fileUrl = (teacherId: string, proofId: string, fileId: string) => `${PROOFS(teacherId)}/${proofId}/files/${fileId}`;
const statusBody = (r: { status: number; body: unknown }) => ({ status: r.status, body: r.body });
/** Every Done record, as "person course semester by whom (how) attended". */
const records = async () => (await db.select().from(trainingCompletions))
  .map(r => `${r.teacherId} ${r.courseId} ${r.semester} by ${r.recordedBy} (${r.source}) ${r.attendedOn ?? '-'}`).sort();
const bells = () => db.select({ userId: notifications.userId, title: notifications.title, body: notifications.body, link: notifications.link }).from(notifications);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "26 Feb" — a date as the bells write it. */
const dMon = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
/** The bells of the designer's spec §8.7: titles "⟨what⟩: ⟨subject⟩", never who decided. */
/** The course page, opened on the semester the proof counts for (its date attended's, here today's). */
const COURSE_PAGE = `/teachers/t-tina/my-training/external/c-first-aid?semester=${semesterOn()}`;
const APPROVED_BELL = { userId: 'u-tina', title: 'Proof approved: First aid & CPR', body: `Attended ${dMon(TODAY)}`, link: COURSE_PAGE };
const rejectedBell = (reason: string) => ({ userId: 'u-tina', title: 'Proof not approved: First aid & CPR', body: `Why: ${reason}`, link: COURSE_PAGE });
const bellsFor = async (userId: string) => (await bells()).filter(b => b.userId === userId);

describe('External training — sending a proof (BR-TRN-13 to 15; AC-TRN-5)', () => {
  it('lets a staff member send a proof of a course for their position — photos or PDFs and the date attended — and it waits, with everyone who may decide it told, never the sender', async () => {
    const sent = await sendProof(tina, 't-tina', firstAid({ note: 'Red Crescent course' }), [PHOTO, LETTER]);
    expect(sent.status, JSON.stringify(sent.body)).toBe(201);
    expect(sent.body).toMatchObject({ courseId: 'c-first-aid', semester: semesterOn(), attendedOn: TODAY, status: 'WAITING' });
    expect(sent.body.files.map((f: { kind: string; name: string }) => [f.kind, f.name])).toEqual([['image', 'certificate.png'], ['pdf', 'certificate.pdf']]);
    // Waiting is not Done.
    expect(await records()).toEqual([]);
    // Lee (her Team Lead), Rita (whole-school recorder) and Ada (admin) may decide it; Nora and Vic may not; Tina sent it.
    expect([...new Set((await bells()).map(b => b.userId))].sort()).toEqual(['u-ada', 'u-lee', 'u-rita']);
    for (const bell of await bells()) {
      expect(bell, bell.userId).toEqual({
        userId: bell.userId, title: 'Training proof: Tina Tan', body: `First aid & CPR · attended ${dMon(TODAY)}`, link: `/teachers/t-tina?tab=training&proof=${sent.body.id}`,
      });
    }
  });

  it('lets only the person send their own proof — their Team Lead, whole-school HR, an admin or a colleague sending one for them is refused, “You can only send proof of your own training.” (403), and nothing is stored', async () => {
    for (const [who, caller] of [['their Team Lead', lee], ['whole-school recorder', rita], ['admin', ada], ['a colleague', olly]] as const) {
      expect(statusBody(await sendProof(caller, 't-tina', firstAid())), who).toEqual({ status: 403, body: { message: NOT_YOURS } });
    }
    expect(await bells()).toEqual([]);
    // Nothing waits: Tina's own proof is the first.
    expect((await sendProof(tina, 't-tina', firstAid())).status).toBe(201);
  });

  it('refuses a proof of a course that isn’t for their position, or isn’t on the list — “The course list has changed.” (409)', async () => {
    expect(statusBody(await sendProof(tina, 't-tina', { courseId: 'c-food', attendedOn: TODAY }))).toEqual({ status: 409, body: { message: LIST_CHANGED } });
    expect(statusBody(await sendProof(tina, 't-tina', { courseId: 'c-made-up', attendedOn: TODAY }))).toEqual({ status: 409, body: { message: LIST_CHANGED } });
    expect(await bells()).toEqual([]);
  });

  it('refuses more than 3 files, a file over 10 MB and a Word document with the medical receipts’ words, and no file or no date attended — and stores nothing', async () => {
    const big: Upload = { data: Buffer.alloc(10 * 1024 * 1024 + 1, 1), type: 'image/png', name: 'huge.png' };
    expect((await sendProof(tina, 't-tina', firstAid(), [PHOTO, PHOTO, PHOTO, LETTER])).body).toMatchObject({ message: RECEIPTS_TOO_MANY });
    expect((await sendProof(tina, 't-tina', firstAid(), [big])).body).toMatchObject({ message: RECEIPT_TOO_BIG });
    expect((await sendProof(tina, 't-tina', firstAid(), [WORD])).body).toMatchObject({ message: RECEIPT_TYPE_MESSAGE });
    for (const [what, data, files] of [
      ['more than 3 files', firstAid(), [PHOTO, PHOTO, PHOTO, LETTER]],
      ['no file', firstAid(), []],
      ['no date attended', { courseId: 'c-first-aid' }, [PHOTO]],
    ] as const) {
      expect((await sendProof(tina, 't-tina', data, [...files])).status, what).toBe(400);
    }
    expect(await bells()).toEqual([]);
    expect((await sendProof(tina, 't-tina', firstAid())).status).toBe(201);
  });

  it('keeps a sent proof and its files when telling whoever decides it fails after the proof is saved — it waits, and its file opens', async () => {
    const before = filesOnDisk();
    recorders.failNext = true;
    await sendProof(tina, 't-tina', firstAid());
    expect(recorders.failNext).toBe(false); // the lookup ran, and failed
    const saved = await db.select().from(trainingProofs);
    expect(saved.map(p => [p.teacherId, p.courseId, p.status])).toEqual([['t-tina', 'c-first-aid', 'WAITING']]);
    const files = await db.select().from(trainingProofFiles);
    expect(files).toHaveLength(1);
    expect(filesOnDisk()).toBe(before + 1);
    expect((await openFile(tina, fileUrl('t-tina', saved[0].id, files[0].id))).status).toBe(200);
  });

  it('lets only one proof wait per course and period — a second is refused (409) while the first waits', async () => {
    await tinasProof();
    expect((await sendProof(tina, 't-tina', firstAid())).status).toBe(409);
    expect(new Set((await bells()).map(b => b.userId)).size).toBe(3);
  });
});

describe('External training — deciding a proof (BR-TRN-16; AC-TRN-7, 8)', () => {
  it('lets whoever may record for the person approve a waiting proof — the course is Done from the proof in the semester of the date attended, and the person is told', async () => {
    const proof = await tinasProof();
    expect((await approve(lee, 't-tina', proof.id)).status).toBe(200);
    expect(await records()).toEqual([`t-tina c-first-aid ${semesterOn()} by u-lee (PROOF) ${TODAY}`]);
    const read = await lee.call('GET', `${RECORDS('t-tina')}?semester=${semesterOn()}`);
    expect(read.body.doneCourseIds).toContain('c-first-aid');
    expect(read.body.courses.find((c: { id: string }) => c.id === 'c-first-aid').done).toMatchObject({ source: 'PROOF', attendedOn: TODAY });
    expect(await bellsFor('u-tina')).toEqual([APPROVED_BELL]);
  });

  it('refuses a decision, with the reason, from someone who may not record for the person — and on one’s own proof, admins included — and changes nothing', async () => {
    const proof = await tinasProof();
    const ollys = (await sendProof(olly, 't-olly', firstAid())).body;
    const lees = (await sendProof(lee, 't-lee', firstAid())).body;
    const adas = (await sendProof(ada, 't-ada', firstAid())).body;
    const refused: [string, Promise<{ status: number; body: unknown }>, string][] = [
      ['HR with pay but without the function', approve(nora, 't-tina', proof.id), NO_FUNCTION],
      ['the function without the HR module', approve(vic, 't-tina', proof.id), NO_FUNCTION],
      ['a Team Lead, someone outside their team', approve(lee, 't-olly', ollys.id), OUTSIDE_TEAM],
      ['a Team Lead, their own proof', approve(lee, 't-lee', lees.id), OWN],
      ['an admin, their own proof', approve(ada, 't-ada', adas.id), OWN],
      ['a Team Lead rejecting their own proof', reject(lee, 't-lee', lees.id, 'Not clear'), OWN],
    ];
    for (const [who, reply, message] of refused) expect(statusBody(await reply), who).toEqual({ status: 403, body: { message } });
    expect(await records()).toEqual([]);
  });

  it('rejects a proof only with a reason of up to 500 characters — the person is told the reason, and may send a new proof', async () => {
    const proof = await tinasProof();
    expect((await reject(lee, 't-tina', proof.id, '')).status).toBe(400);
    expect((await reject(lee, 't-tina', proof.id, 'x'.repeat(501))).status).toBe(400);
    expect(await bellsFor('u-tina')).toEqual([]);
    expect((await reject(lee, 't-tina', proof.id, 'The photo is too blurry to read the date.')).status).toBe(200);
    expect(await bellsFor('u-tina')).toEqual([rejectedBell('The photo is too blurry to read the date.')]);
    expect(await records()).toEqual([]);
    expect((await sendProof(tina, 't-tina', firstAid())).status).toBe(201);
  });

  it('lets the first decision win — a second approve or reject is refused, “Lee already approved this on ⟨d Mon⟩.” or “… already rejected …” (409), and changes nothing', async () => {
    const proof = await tinasProof();
    expect((await approve(lee, 't-tina', proof.id)).status).toBe(200);
    expect(statusBody(await approve(rita, 't-tina', proof.id))).toEqual(ALREADY('Lee', 'approved'));
    expect(statusBody(await reject(rita, 't-tina', proof.id, 'Too late'))).toEqual(ALREADY('Lee', 'approved'));
    expect(await records()).toEqual([`t-tina c-first-aid ${semesterOn()} by u-lee (PROOF) ${TODAY}`]);
    expect(await bellsFor('u-tina')).toHaveLength(1);
    const phonics = (await sendProof(tina, 't-tina', { courseId: 'c-phonics', attendedOn: TODAY })).body;
    expect((await reject(lee, 't-tina', phonics.id, 'Wrong course on the certificate.')).status).toBe(200);
    expect(statusBody(await approve(rita, 't-tina', phonics.id))).toEqual(ALREADY('Lee', 'rejected'));
  });

  it('refuses an approve or reject after the person withdrew the proof — “Tina withdrew this proof.” (409) — and records nothing', async () => {
    const proof = await tinasProof();
    expect((await withdraw(tina, 't-tina', proof.id)).status).toBe(200);
    expect(statusBody(await approve(lee, 't-tina', proof.id))).toEqual(WITHDREW('Tina'));
    expect(statusBody(await reject(lee, 't-tina', proof.id, 'Blurry'))).toEqual(WITHDREW('Tina'));
    expect(await records()).toEqual([]);
  });
});

describe('External training — ticking a course with a waiting proof (BR-TRN-17; AC-TRN-9)', () => {
  it('approves the waiting proof when a recorder ticks its course Done — a record from the proof, with its date attended — the person is told, and it can’t be decided again or a new proof sent', async () => {
    const proof = await tinasProof();
    const semester = semesterOn();
    const base = (await lee.call('GET', `${RECORDS('t-tina')}?semester=${semester}`)).body.doneCourseIds;
    expect((await lee.call('PUT', RECORDS('t-tina'), { semester, courseIds: ['c-first-aid'], baseCourseIds: base })).status).toBe(200);
    expect(await records()).toEqual([`t-tina c-first-aid ${semester} by u-lee (PROOF) ${TODAY}`]);
    expect(await bellsFor('u-tina')).toEqual([APPROVED_BELL]);
    expect((await approve(rita, 't-tina', proof.id)).status).toBe(409);
    // Done for the semester: no proof to send.
    expect((await sendProof(tina, 't-tina', firstAid())).status).toBe(409);
  });
});

describe('External training — a proof’s files are private (§8; ADR 0095 §4)', () => {
  it('lets only the person, whoever may record for them and admins open a proof’s file — anyone else is refused — and logs a recorder’s opening as Training proofs', async () => {
    const proof = await tinasProof();
    const url = fileUrl('t-tina', proof.id, proof.files[0].id);
    expect(url).not.toMatch(/\.(png|jpe?g|webp|pdf)$/i);
    for (const [who, caller] of [['the person', tina], ['their Team Lead', lee], ['whole-school recorder', rita], ['admin', ada]] as const) {
      const res = await openFile(caller, url);
      expect(res.status, who).toBe(200);
      expect(Buffer.from(await res.arrayBuffer()).equals(PNG), who).toBe(true);
    }
    for (const [who, caller] of [['HR with pay, without the function', nora], ['the function without the HR module', vic], ['a colleague', olly]] as const) {
      expect((await openFile(caller, url)).status, who).toBe(403);
    }
    const logged = await db.select().from(sensitiveAccessLogs).where(eq(sensitiveAccessLogs.userId, 'u-lee'));
    expect(logged.map(l => [l.area, l.subjectTeacherId])).toEqual([['TRAINING_PROOFS', 't-tina']]);
  });

  it('keeps a proof’s files private — stored under the private upload folder, never the public one, and served back exactly as sent', async () => {
    expect(path.resolve(TRAINING_PROOF_FILES_DIR).startsWith(path.resolve(process.env.PRIVATE_UPLOAD_ROOT!))).toBe(true);
    const before = filesOnDisk();
    const proof = await tinasProof([LETTER]);
    expect(filesOnDisk()).toBe(before + 1);
    const res = await openFile(tina, fileUrl('t-tina', proof.id, proof.files[0].id));
    expect(Buffer.from(await res.arrayBuffer()).equals(PDF)).toBe(true);
  });

  it('serves a proof’s file only under its own person and proof — another person’s or proof’s address is “not there” (404)', async () => {
    const proof = await tinasProof();
    const ollys = (await sendProof(olly, 't-olly', firstAid())).body as { id: string };
    const fileId = proof.files[0].id;
    expect((await openFile(ada, fileUrl('t-olly', proof.id, fileId))).status).toBe(404);
    expect((await openFile(ada, fileUrl('t-tina', ollys.id, fileId))).status).toBe(404);
  });
});

// The date attended decides the semester (BR-TRN-15; AC-TRN-6, 18). It can't be in the future. Besides the current period,
// a once-a-semester course takes a proof for the semester just before; a once-a-year course, during January–June, for
// last year. A once-only course's period is all time. These dates are worked out from today, so they hold on any day.
const YEAR = Number(TODAY.slice(0, 4));
const THIS_SEMESTER = semesterOn();
const FIRST_HALF = THIS_SEMESTER.endsWith('S1');
const LAST_SEMESTER = recentSemesters(THIS_SEMESTER, 1)[1];
/** A day in the semester just before this one, and in the one before that. */
const LAST_SEMESTER_DAY = FIRST_HALF ? `${YEAR - 1}-12-28` : `${YEAR}-06-28`;
const TWO_BACK_DAY = FIRST_HALF ? `${YEAR - 1}-06-28` : `${YEAR - 1}-12-28`;
const TOMORROW = new Date(Date.parse(`${TODAY}T00:00:00Z`) + 24 * 3600 * 1000).toISOString().slice(0, 10);
const readFor = (who: Caller, teacherId: string, semester: string) => who.call('GET', `${RECORDS(teacherId)}?semester=${semester}`);

describe('External training — the date attended decides the semester (BR-TRN-15; AC-TRN-6, 18)', () => {
  it('refuses a date attended in the future (400) and stores nothing', async () => {
    expect((await sendProof(tina, 't-tina', firstAid({ attendedOn: TOMORROW }))).status).toBe(400);
    expect(await bells()).toEqual([]);
  });

  it('takes a once-a-semester course attended last semester and sent now — once approved it is Done for last semester, not this one', async () => {
    const sent = await sendProof(tina, 't-tina', firstAid({ attendedOn: LAST_SEMESTER_DAY }));
    expect(sent.status, JSON.stringify(sent.body)).toBe(201);
    expect(sent.body).toMatchObject({ semester: LAST_SEMESTER, attendedOn: LAST_SEMESTER_DAY });
    expect((await approve(lee, 't-tina', sent.body.id)).status).toBe(200);
    expect(await records()).toEqual([`t-tina c-first-aid ${LAST_SEMESTER} by u-lee (PROOF) ${LAST_SEMESTER_DAY}`]);
    expect((await readFor(lee, 't-tina', THIS_SEMESTER)).body.doneCourseIds).not.toContain('c-first-aid');
    expect((await readFor(lee, 't-tina', LAST_SEMESTER)).body.doneCourseIds).toContain('c-first-aid');
  });

  it('refuses a once-a-semester course attended two semesters ago (400)', async () => {
    expect((await sendProof(tina, 't-tina', firstAid({ attendedOn: TWO_BACK_DAY }))).status).toBe(400);
    expect(await bells()).toEqual([]);
  });

  it('takes a once-a-year course attended last December only during January–June, counted for last year — and refuses it from July', async () => {
    const lastDecember = `${YEAR - 1}-12-15`;
    const sent = await sendProof(tina, 't-tina', { courseId: 'c-phonics', attendedOn: lastDecember });
    if (FIRST_HALF) {
      expect(sent.status, JSON.stringify(sent.body)).toBe(201);
      expect(sent.body).toMatchObject({ semester: `${YEAR - 1}-S2`, attendedOn: lastDecember });
      // Two years ago is too late even now.
      expect((await sendProof(tina, 't-tina', { courseId: 'c-phonics', attendedOn: `${YEAR - 2}-12-15` })).status).toBe(400);
    } else {
      expect(sent.status).toBe(400);
      // This year's first half is this year's period.
      expect((await sendProof(tina, 't-tina', { courseId: 'c-phonics', attendedOn: `${YEAR}-03-15` })).status).toBe(201);
    }
  });

  it('records a once-a-year course attended this January in January–June, and a once-only course attended last semester in that semester — and both read Done this semester once approved', async () => {
    const yearly = await sendProof(tina, 't-tina', { courseId: 'c-phonics', attendedOn: `${YEAR}-01-01` });
    const once = await sendProof(tina, 't-tina', { courseId: 'c-safeguard', attendedOn: LAST_SEMESTER_DAY });
    expect([yearly.status, once.status], JSON.stringify([yearly.body, once.body])).toEqual([201, 201]);
    expect([yearly.body.semester, once.body.semester]).toEqual([`${YEAR}-S1`, LAST_SEMESTER]);
    for (const p of [yearly.body, once.body]) expect((await approve(lee, 't-tina', p.id)).status).toBe(200);
    expect(await records()).toEqual([
      `t-tina c-phonics ${YEAR}-S1 by u-lee (PROOF) ${YEAR}-01-01`,
      `t-tina c-safeguard ${LAST_SEMESTER} by u-lee (PROOF) ${LAST_SEMESTER_DAY}`,
    ].sort());
    expect((await readFor(lee, 't-tina', THIS_SEMESTER)).body.doneCourseIds).toEqual(expect.arrayContaining(['c-phonics', 'c-safeguard']));
  });
});

describe('External training — a once-only course already Done (BR-TRN-15)', () => {
  it('refuses a proof of a once-only course already Done in a later semester than the date attended — “This course is already Done for that period.” (409)', async () => {
    await db.insert(trainingCompletions).values({ teacherId: 't-tina', courseId: 'c-safeguard', semester: THIS_SEMESTER, recordedBy: 'u-lee', recordedAt: new Date(), source: 'TICK', proofId: null, attendedOn: null });
    expect(statusBody(await sendProof(tina, 't-tina', { courseId: 'c-safeguard', attendedOn: LAST_SEMESTER_DAY })))
      .toEqual({ status: 409, body: { message: 'This course is already Done for that period.' } });
    expect(statusBody(await sendProof(tina, 't-tina', { courseId: 'c-safeguard', attendedOn: TODAY })))
      .toEqual({ status: 409, body: { message: 'This course is already Done for that period.' } });
    expect(await bells()).toEqual([]);
  });
});

describe('External training — after the last working day (BR-TRN-28; AC-TRN-20)', () => {
  it('stops a leaver sending or withdrawing a proof after their last working day, while a recorder can still approve their waiting one', async () => {
    const sent = await sendProof(leah, 't-leah', firstAid());
    expect(sent.status, JSON.stringify(sent.body)).toBe(201);
    await db.update(teachers).set({ resignedAt: new Date(Date.now() - 3 * 24 * 3600 * 1000) }).where(eq(teachers.id, 't-leah'));
    try {
      expect((await sendProof(leah, 't-leah', { courseId: 'c-phonics', attendedOn: TODAY })).status).toBeGreaterThanOrEqual(400);
      expect((await withdraw(leah, 't-leah', sent.body.id)).status).toBeGreaterThanOrEqual(400);
      expect((await approve(lee, 't-leah', sent.body.id)).status).toBe(200);
      expect(await records()).toEqual([`t-leah c-first-aid ${THIS_SEMESTER} by u-lee (PROOF) ${TODAY}`]);
    } finally {
      await db.update(teachers).set({ resignedAt: null }).where(eq(teachers.id, 't-leah'));
    }
  });
});

describe('External training — withdrawing a proof (BR-TRN-19; AC-TRN-15)', () => {
  it('lets the person withdraw a waiting proof — its files are gone, nobody is told, and they may send a new one', async () => {
    const before = filesOnDisk();
    const proof = await tinasProof([PHOTO, LETTER]);
    expect(filesOnDisk()).toBe(before + 2);
    const told = (await bells()).length;
    const urls = proof.files.map(f => fileUrl('t-tina', proof.id, f.id));
    expect((await openFile(tina, urls[0])).status).toBe(200);
    expect((await withdraw(tina, 't-tina', proof.id)).status).toBe(200);
    for (const url of urls) expect((await openFile(tina, url)).status, url).toBe(404);
    expect(filesOnDisk()).toBe(before);
    expect((await bells()).length).toBe(told);
    expect(await records()).toEqual([]);
    expect((await sendProof(tina, 't-tina', firstAid())).status).toBe(201);
  });

  it('lets only the person withdraw, and only while it waits — their Team Lead or an admin is refused (403), and an approved or rejected proof is kept, saying it was already approved or not approved, never who decided it (409)', async () => {
    const proof = await tinasProof();
    for (const [who, caller] of [['their Team Lead', lee], ['admin', ada]] as const) expect((await withdraw(caller, 't-tina', proof.id)).status, who).toBe(403);
    expect((await approve(lee, 't-tina', proof.id)).status).toBe(200);
    expect(statusBody(await withdraw(tina, 't-tina', proof.id))).toEqual(DECIDED('approved'));
    expect(await records()).toEqual([`t-tina c-first-aid ${THIS_SEMESTER} by u-lee (PROOF) ${TODAY}`]);
    expect((await openFile(tina, fileUrl('t-tina', proof.id, proof.files[0].id))).status).toBe(200);
    const phonics = (await sendProof(tina, 't-tina', { courseId: 'c-phonics', attendedOn: TODAY })).body;
    expect((await reject(lee, 't-tina', phonics.id, 'Wrong course on the certificate.')).status).toBe(200);
    expect(statusBody(await withdraw(tina, 't-tina', phonics.id))).toEqual(DECIDED('not approved'));
  });
});

// The audit (requirement §8; ADR 0095 §3): every tick, untick, send, withdrawal, approval and rejection keeps a line in
// TrainingHistory — who, when, the course and semester, the proof, and a rejection's reason.
describe('External training — the history of a person’s training (§8; ADR 0095 §3)', () => {
  it('keeps a line for every proof sent, withdrawn, rejected (with its reason) and approved, and for every tick and untick — with who did it', async () => {
    const first = await tinasProof();
    expect((await reject(lee, 't-tina', first.id, 'Too blurry.')).status).toBe(200);
    const second = await tinasProof();
    expect((await withdraw(tina, 't-tina', second.id)).status).toBe(200);
    const third = await tinasProof();
    expect((await approve(lee, 't-tina', third.id)).status).toBe(200);
    // Unticked (the approved proof stays as history), then Phonics ticked.
    expect((await lee.call('PUT', RECORDS('t-tina'), { semester: THIS_SEMESTER, courseIds: [], baseCourseIds: ['c-first-aid'] })).status).toBe(200);
    expect((await lee.call('PUT', RECORDS('t-tina'), { semester: THIS_SEMESTER, courseIds: ['c-phonics'], baseCourseIds: [] })).status).toBe(200);
    const rows = await db.select().from(trainingHistory).where(eq(trainingHistory.teacherId, 't-tina'));
    const S = THIS_SEMESTER;
    expect(rows.map(r => `${r.action} ${r.courseId} ${r.semester} by ${r.byUserId}${r.proofId ? ' proof' : ''}${r.reason ? ` — ${r.reason}` : ''}`).sort()).toEqual([
      `PROOF_SENT c-first-aid ${S} by u-tina proof`,
      `PROOF_REJECTED c-first-aid ${S} by u-lee proof — Too blurry.`,
      `PROOF_SENT c-first-aid ${S} by u-tina proof`,
      `PROOF_WITHDRAWN c-first-aid ${S} by u-tina proof`,
      `PROOF_SENT c-first-aid ${S} by u-tina proof`,
      `PROOF_APPROVED c-first-aid ${S} by u-lee proof`,
      `UNTICKED c-first-aid ${S} by u-lee`,
      `TICKED c-phonics ${S} by u-lee`,
    ].sort());
  });
});

// The queue on the staff record names each proof's period, so its items carry the semester the proof counts for (the
// semester of its date attended) — the HR design review, 2027-01-01.
describe('External training — the proofs waiting, as the staff record reads them (ADR 0095 §2)', () => {
  it('sends each proof waiting with the semester it counts for — the semester of its date attended — oldest first', async () => {
    const older = await sendProof(tina, 't-tina', firstAid({ attendedOn: LAST_SEMESTER_DAY }));
    expect(older.status, JSON.stringify(older.body)).toBe(201);
    const newer = await sendProof(tina, 't-tina', { courseId: 'c-phonics', attendedOn: TODAY });
    expect(newer.status, JSON.stringify(newer.body)).toBe(201);
    const read = await lee.call('GET', `${RECORDS('t-tina')}?semester=${THIS_SEMESTER}`);
    expect(read.status).toBe(200);
    expect(read.body.waiting.map((w: { id: string; courseId: string; semester: string; attendedOn: string }) => [w.id, w.courseId, w.semester, w.attendedOn])).toEqual([
      [older.body.id, 'c-first-aid', LAST_SEMESTER, LAST_SEMESTER_DAY],
      [newer.body.id, 'c-phonics', THIS_SEMESTER, TODAY],
    ]);
  });
});
