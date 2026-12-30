import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  notifications, pointsEarningRules, pointsRequestFiles, pointsRequests, pointsTransactions, systemSettings, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { POINTS_REQUEST_FILES_DIR } from '../../services/pointsRequestFiles.service.js';
import { endRequestFiles } from '../../services/pointsRequestFilesJob.service.js';
import { APP_REQUEST_HEADER, APP_REQUEST_VALUE } from '../../services/session.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Photos, videos and PDFs on a nomination (ADR 0054, amendments A to G; ADR 0055; points-rewards.md §6.17, BR-PTS-228 to
// 242, 257, 258; AC-PTS-264 to 276, 289, 290), over real HTTP and the real login, on the real test database, with the
// test run's own upload folder (vitest.config.ts) — and the hourly clean-up, on a folder of its own.
//
//   Priya Prakash (t-priya, HR Manager: whole-school HR, "Grant points"; no Reports-to)
//     ← Siti Rahman (t-siti, Team Lead: "Grant points") ← Nurul Aisyah (t-ai), Mei Ling (t-mei, who nominates).
//     ← Tom Tan (t-tom, Team Lead: "Grant points", nobody under him — a manager outside Aisyah's line).
//   Zara Zain (t-zara) is an admin with a staff record; Ada is an admin without one.

const NOW = new Date('2026-01-01T00:00:00Z');
const NOTE = 'Ran the reading corner on her own all week.';
/** A real 1×1 PNG, and the start of a PDF. */
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');
const PHOTO = { data: PNG, type: 'image/png', name: 'reading-corner.png' };
const PLAN = { data: PDF, type: 'application/pdf', name: 'lesson-plan.pdf' };
type Upload = { data: Buffer; type: string; name: string };

const teacher = (id: string, name: string, reportsToTeacherId: string | null) =>
  ({ id, name, color: '#7c3aed', reportsToTeacherId, branchIds: ['b-kl'] as never, createdAt: NOW, updatedAt: NOW });

let server: LiveServer;
let mei: Caller; let nurul: Caller; let siti: Caller; let priya: Caller; let tom: Caller; let zara: Caller; let ada: Caller;

beforeAll(async () => {
  await resetTables(notifications, pointsRequestFiles, pointsTransactions, pointsRequests, pointsEarningRules, userAuthRoles, users, teachers);
  await db.delete(systemSettings);
  await db.insert(systemSettings).values({ id: 's-values', key: 'company_core_values', value: [{ id: 'cv-1', name: 'Kindness', icon: 'hand-heart' }] as never, updatedAt: NOW });
  await db.insert(teachers).values([
    teacher('t-priya', 'Priya Prakash', null), teacher('t-siti', 'Siti Rahman', 't-priya'), teacher('t-ai', 'Nurul Aisyah', 't-siti'),
    teacher('t-mei', 'Mei Ling', 't-siti'), teacher('t-tom', 'Tom Tan', 't-priya'), teacher('t-zara', 'Zara Zain', null),
  ]);
  const user = (id: string, name: string, teacherId: string | null, more: Record<string, unknown> = {}) =>
    activeUser({ id, email: `${id.slice(2)}@kindertech.test`, name, role: 'USER', teacherId, ...more });
  await db.insert(users).values([
    await user('u-mei', 'Mei Ling', 't-mei'), await user('u-ai', 'Nurul Aisyah', 't-ai'),
    await user('u-siti', 'Siti Rahman', 't-siti', { authRoleId: 'builtin:TEAM_LEAD' }), await user('u-tom', 'Tom Tan', 't-tom', { authRoleId: 'builtin:TEAM_LEAD' }),
    await user('u-priya', 'Priya Prakash', 't-priya', { authRoleId: 'builtin:HR_MANAGER' }),
    await user('u-zara', 'Zara Zain', 't-zara', { role: 'ADMIN' }), await user('u-ada', 'Ada Admin', null, { role: 'ADMIN' }),
  ]);
  server = await startLiveServer();
  const as = (who: string) => signIn(server.base, `${who}@kindertech.test`, PASSWORD);
  [mei, nurul, siti, priya, tom, zara, ada] = [await as('mei'), await as('ai'), await as('siti'), await as('priya'), await as('tom'), await as('zara'), await as('ada')];
}, 120_000);
afterAll(async () => {
  for (const name of fs.readdirSync(POINTS_REQUEST_FILES_DIR)) fs.rmSync(path.join(POINTS_REQUEST_FILES_DIR, name), { force: true });
  await resetTables(notifications, pointsRequestFiles, pointsTransactions, pointsRequests, pointsEarningRules, userAuthRoles, users, teachers);
  await db.delete(systemSettings);
  await server?.close();
  await pool.end();
});
beforeEach(async () => {
  await resetTables(notifications, pointsRequestFiles, pointsTransactions, pointsRequests, pointsEarningRules);
  await db.insert(pointsEarningRules).values({
    id: 'rule-love', icon: 'heart', label: 'Love children', amount: 20, coreValueIds: ['cv-1'] as never,
    staffCanRequest: true, staffCanRequestSelf: true, requestLimit: null, selfRequestLimit: null, createdAt: NOW, updatedAt: NOW,
  });
});

/** The Nominate form's send: its fields as JSON in "data", the files under "files". */
async function nominate(who: Caller, asker: string, body: Record<string, unknown>, files: Upload[]) {
  const form = new FormData();
  form.append('data', JSON.stringify({ teacherId: 't-ai', ruleId: 'rule-love', note: NOTE, ...body }));
  for (const f of files) form.append('files', new Blob([f.data], { type: f.type }), f.name);
  const res = await fetch(`${server.base}/api/teachers/${asker}/points/requests`, {
    method: 'POST', body: form, headers: { cookie: who.cookie!, [APP_REQUEST_HEADER]: APP_REQUEST_VALUE },
  });
  return { status: res.status, body: await res.json() as Record<string, any> };
}
/** Mei's nomination of `teacherId` with a photo and a PDF; its id and the files' ids, in order. */
async function meiNominates(teacherId = 't-ai') {
  const r = await nominate(mei, 't-mei', { teacherId }, [PHOTO, PLAN]);
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  const files = await db.select().from(pointsRequestFiles).where(eq(pointsRequestFiles.requestId, r.body.id)).orderBy(pointsRequestFiles.position);
  return { id: r.body.id as string, fileIds: files.map(f => f.id) };
}
const openRequestFile = (who: Caller, requestId: string, fileId: string) =>
  fetch(`${server.base}/api/points/requests/${requestId}/files/${fileId}`, { headers: { cookie: who.cookie! } });
const openMomentFile = (who: Caller, teacherId: string, momentId: string, fileId: string) =>
  fetch(`${server.base}/api/teachers/${teacherId}/strengths/moments/${momentId}/files/${fileId}`, { headers: { cookie: who.cookie! } });
const filesOnDisk = () => fs.readdirSync(POINTS_REQUEST_FILES_DIR).length;
const approve = (who: Caller, id: string) => who.call('POST', `/api/points/requests/${id}/approve`, { amount: 20 });
const decline = (who: Caller, id: string) => who.call('POST', `/api/points/requests/${id}/decline`, { reason: 'Please say more.' });
/** A moment's sheet (ADR 0080): its files live here, not on the list. */
const momentSheet = async (who: Caller, teacherId: string, momentId: string) => (await who.call('GET', `/api/teachers/${teacherId}/strengths/moments/${momentId}`)).body as Record<string, any>;
const myNominations = async (who: Caller, teacherId: string) => (await who.call('GET', `/api/teachers/${teacherId}/points/requests`)).body as Record<string, any>[];

describe('Files on a nomination — sending them (ADR 0054; BR-PTS-228 to 231)', () => {
  it('sends a nomination with a photo and a PDF in one go: kept with it in the order picked, and listed to the sender while it waits (AC-PTS-264)', async () => {
    const before = filesOnDisk();
    const { id, fileIds } = await meiNominates();
    const rows = await db.select().from(pointsRequestFiles).where(eq(pointsRequestFiles.requestId, id)).orderBy(pointsRequestFiles.position);
    expect(rows.map(f => [f.kind, f.mime, f.name, f.size, f.teacherId, f.transactionId, f.goneAt])).toEqual([
      ['image', 'image/png', 'reading-corner.png', PNG.length, 't-ai', null, null], ['pdf', 'application/pdf', 'lesson-plan.pdf', PDF.length, 't-ai', null, null],
    ]);
    expect(filesOnDisk()).toBe(before + 2);
    const [row] = await myNominations(mei, 't-mei');
    // Never the stored name, type or path.
    expect(row.files).toEqual([
      { id: fileIds[0], kind: 'image', size: PNG.length, name: 'reading-corner.png' }, { id: fileIds[1], kind: 'pdf', size: PDF.length, name: 'lesson-plan.pdf' },
    ]);
  });

  it('refuses a Word file, or a fourth file, saying why with FILE_PROBLEM — no nomination is made and nothing stays on disk (AC-PTS-265, 266)', async () => {
    const before = filesOnDisk();
    const word = { data: Buffer.from('PK'), type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', name: 'notes.docx' };
    for (const [what, files] of [['a Word file', [PHOTO, word]], ['a fourth file', [PHOTO, PHOTO, PLAN, PHOTO]]] as const) {
      const r = await nominate(mei, 't-mei', {}, [...files]);
      expect([r.status, r.body.code], what).toEqual([400, 'FILE_PROBLEM']);
      expect(r.body.message, what).toEqual(expect.any(String));
    }
    expect(await db.select().from(pointsRequests)).toEqual([]);
    expect(await db.select().from(pointsRequestFiles)).toEqual([]);
    expect(filesOnDisk()).toBe(before);
  });

  it('keeps no file of a nomination the server refuses for another reason (all or nothing)', async () => {
    const before = filesOnDisk();
    const r = await nominate(mei, 't-mei', { ruleId: 'rule-gone' }, [PHOTO]);
    expect([r.status, r.body.code]).toEqual([409, 'RULE_OFF']);
    expect(await db.select().from(pointsRequestFiles)).toEqual([]);
    expect(filesOnDisk()).toBe(before);
  });
});

describe('Files on a nomination — who may open them while it waits (BR-PTS-233; ADR 0054 F)', () => {
  it('opens a colleague nomination’s file for its sender, the manager who may decide it, whole-school HR and an admin — the file itself', async () => {
    const { id, fileIds } = await meiNominates();
    for (const [name, who] of [['mei', mei], ['siti', siti], ['priya', priya], ['ada', ada], ['zara', zara]] as const) {
      const res = await openRequestFile(who, id, fileIds[0]);
      expect(res.status, name).toBe(200);
      expect(Buffer.from(await res.arrayBuffer()).equals(PNG), name).toBe(true);
    }
    const pdf = await openRequestFile(siti, id, fileIds[1]);
    expect([pdf.status, pdf.headers.get('content-type')]).toEqual([200, expect.stringContaining('application/pdf')]);
  });

  it('never opens a colleague nomination’s file for the person it is about — not even when they are whole-school HR or an admin — nor for a manager outside the line, each with the same 404 (AC-PTS-268)', async () => {
    const aboutAisyah = await meiNominates('t-ai');
    const aboutPriya = await meiNominates('t-priya');
    const aboutZara = await meiNominates('t-zara');
    for (const [what, who, { id, fileIds }] of [
      ['Aisyah, about her', nurul, aboutAisyah], ['Priya (whole-school HR), about her', priya, aboutPriya],
      ['Zara (an admin), about her', zara, aboutZara], ['Tom, outside the line', tom, aboutAisyah],
    ] as const) {
      const res = await openRequestFile(who, id, fileIds[0]);
      expect(res.status, what).toBe(404);
      expect(await res.json(), what).toEqual({ message: 'File not found' });
    }
    // The same 404 as a file that doesn't exist, so nobody learns of the nomination.
    expect((await openRequestFile(siti, aboutAisyah.id, 'no-such-file')).status).toBe(404);
    expect((await openRequestFile(siti, 'no-such-request', aboutAisyah.fileIds[0])).status).toBe(404);
  });

  it('opens a file only through its own nomination: another nomination’s id with it is a 404', async () => {
    const first = await meiNominates();
    const second = await meiNominates();
    expect((await openRequestFile(siti, second.id, first.fileIds[0])).status).toBe(404);
  });

  it('shows the decider each file in To approve, and Remove only to whole-school HR (ADR 0054 C)', async () => {
    const { id, fileIds } = await meiNominates();
    const [row] = (await siti.call('GET', '/api/points/requests')).body;
    expect([row.id, row.files.map((f: { id: string }) => f.id), row.canRemoveFiles]).toEqual([id, fileIds, false]);
    const [hr] = (await priya.call('GET', '/api/points/requests')).body;
    expect(hr.canRemoveFiles).toBe(true);
  });
});

describe('Files on a nomination — once it is decided or withdrawn (BR-PTS-238, 241, 242)', () => {
  it('opens a declined or withdrawn colleague nomination’s files for nobody, its sender included — and lists them to her as no longer available, or not at all (AC-PTS-272)', async () => {
    const declined = await meiNominates();
    const withdrawn = await meiNominates();
    expect((await decline(siti, declined.id)).status).toBe(200);
    expect((await mei.call('POST', `/api/teachers/t-mei/points/requests/${withdrawn.id}/withdraw`)).status).toBe(200);
    for (const [name, who] of [['mei', mei], ['siti', siti], ['priya', priya], ['ada', ada]] as const) {
      expect((await openRequestFile(who, declined.id, declined.fileIds[0])).status, `${name}, declined`).toBe(404);
      expect((await openRequestFile(who, withdrawn.id, withdrawn.fileIds[0])).status, `${name}, withdrawn`).toBe(404);
    }
    const byId = Object.fromEntries((await myNominations(mei, 't-mei')).map(r => [r.id, r]));
    expect(byId[declined.id].files).toEqual(declined.fileIds.map((fid, i) => ({ id: fid, kind: i ? 'pdf' : 'image', gone: true })));
    expect(byId[withdrawn.id]).not.toHaveProperty('files');
  });

  it('moves the files to the grant on approval: the receiver opens them from her moment, with whoever may see her strengths — never the sender any more, and My nominations shows none (AC-PTS-269, 274)', async () => {
    const { id, fileIds } = await meiNominates();
    const approved = await approve(siti, id);
    expect(approved.status).toBe(200);
    const grantId = approved.body.transactionId as string;
    expect((await db.select().from(pointsRequestFiles).where(eq(pointsRequestFiles.requestId, id))).map(f => f.transactionId)).toEqual([grantId, grantId]);
    // Her moment: the files, and when it was given.
    const moments = (await nurul.call('GET', '/api/teachers/t-ai/strengths/moments')).body as Record<string, any>[];
    expect(moments).toHaveLength(1);
    expect(moments[0]).toMatchObject({ id: grantId, at: expect.any(String), selfRequested: false, values: [{ name: 'Kindness', icon: 'hand-heart' }] });
    // The list counts the files; the sheet the moment opens has them (ADR 0080).
    expect(moments[0]).toMatchObject({ nominated: true, fileCount: 2, onlyPdf: false, canOpen: true });
    expect(moments[0]).not.toHaveProperty('files');
    expect(moments[0]).not.toHaveProperty('canRemoveFiles');
    expect(JSON.stringify(moments)).not.toContain(NOTE);
    expect((await momentSheet(nurul, 't-ai', grantId)).files.map((f: { id: string }) => f.id)).toEqual(fileIds);
    for (const [name, who, status] of [['nurul', nurul, 200], ['siti', siti, 200], ['priya', priya, 200], ['ada', ada, 200], ['mei', mei, 403]] as const) {
      expect((await openMomentFile(who, 't-ai', grantId, fileIds[0])).status, name).toBe(status);
    }
    // No longer the request's: nobody opens them that way.
    for (const who of [mei, siti]) expect((await openRequestFile(who, id, fileIds[0])).status).toBe(404);
    expect((await myNominations(mei, 't-mei'))[0]).not.toHaveProperty('files');
    // Never on the grant or the history.
    expect(JSON.stringify((await nurul.call('GET', '/api/teachers/t-ai/points/transactions')).body)).not.toContain(fileIds[0]);
  });

  it('opens a moment’s file only for that person’s own moment: another person’s address with it is a 404', async () => {
    const { id, fileIds } = await meiNominates();
    const grantId = (await approve(siti, id)).body.transactionId as string;
    expect((await openMomentFile(priya, 't-mei', grantId, fileIds[0])).status).toBe(404);
  });
});

describe('Files on a nomination — taking one down (BR-PTS-237)', () => {
  const remove = (who: Caller, fileId: string) => who.call('POST', `/api/points/request-files/${fileId}/remove`);

  it('lets whole-school HR take a file down from a waiting nomination: gone for everyone, the nomination and its other file stay, and who removed it is kept but never sent (AC-PTS-271)', async () => {
    const { id, fileIds } = await meiNominates();
    expect(await remove(priya, fileIds[0])).toEqual({ status: 200, body: { ok: true } });
    expect(await remove(priya, fileIds[0])).toEqual({ status: 200, body: { ok: true } }); // already gone counts as done
    const [row] = await db.select().from(pointsRequestFiles).where(eq(pointsRequestFiles.id, fileIds[0]));
    expect(row).toMatchObject({ goneAt: expect.any(Date), removedByUserId: 'u-priya', removedByName: 'Priya Prakash' });
    for (const who of [mei, siti, priya]) expect((await openRequestFile(who, id, fileIds[0])).status).toBe(404);
    expect((await openRequestFile(siti, id, fileIds[1])).status).toBe(200);
    expect((await db.select().from(pointsRequests).where(eq(pointsRequests.id, id)))[0].status).toBe('WAITING');
    const [mine] = await myNominations(mei, 't-mei');
    expect(mine.files[0]).toEqual({ id: fileIds[0], kind: 'image', gone: true });
    expect(JSON.stringify(mine)).not.toContain('Priya');
  });

  it('refuses the take-down to a manager who grants points but isn’t whole-school HR, and to the sender (403) — the file stays', async () => {
    const { id, fileIds } = await meiNominates();
    for (const [name, who] of [['siti', siti], ['mei', mei], ['nurul', nurul]] as const) expect((await remove(who, fileIds[0])).status, name).toBe(403);
    expect((await openRequestFile(siti, id, fileIds[0])).status).toBe(200);
  });

  it('gives whole-school HR the same 404 as a missing file for a waiting nomination about themselves, which they never learn of', async () => {
    const { id, fileIds } = await meiNominates('t-priya');
    expect(await remove(priya, fileIds[0])).toEqual({ status: 404, body: { message: 'File not found' } });
    expect((await openRequestFile(ada, id, fileIds[0])).status).toBe(200);
    expect(await remove(priya, 'no-such-file')).toEqual({ status: 404, body: { message: 'File not found' } });
  });

  it('takes a file down from a moment: the moment stays, the file reads as no longer available (AC-PTS-275)', async () => {
    const { id, fileIds } = await meiNominates();
    const grantId = (await approve(siti, id)).body.transactionId as string;
    expect((await remove(priya, fileIds[0])).status).toBe(200);
    const [listed] = (await nurul.call('GET', '/api/teachers/t-ai/strengths/moments')).body;
    expect(listed.fileCount).toBe(2); // a file taken down still counts
    const moment = await momentSheet(nurul, 't-ai', grantId);
    expect(moment.files).toEqual([{ id: fileIds[0], kind: 'image', gone: true }, expect.objectContaining({ id: fileIds[1], kind: 'pdf' })]);
    expect((await openMomentFile(nurul, 't-ai', grantId, fileIds[0])).status).toBe(404);
    expect((await openMomentFile(nurul, 't-ai', grantId, fileIds[1])).status).toBe(200);
  });
});

describe('Files on a nomination for yourself (ADR 0055; BR-PTS-257, 258)', () => {
  it('opens a waiting one for the person, whoever may decide it and whole-school HR — never a colleague — and for the person alone for a while after a decline (AC-PTS-289, 290)', async () => {
    const sent = await nominate(mei, 't-mei', { teacherId: 't-mei' }, [PHOTO]);
    expect(sent.status, JSON.stringify(sent.body)).toBe(201);
    const [file] = await db.select().from(pointsRequestFiles).where(eq(pointsRequestFiles.requestId, sent.body.id));
    expect(file.teacherId).toBe('t-mei');
    for (const [name, who, status] of [['mei', mei, 200], ['siti', siti, 200], ['priya', priya, 200], ['nurul', nurul, 404], ['tom', tom, 404]] as const) {
      expect((await openRequestFile(who, sent.body.id, file.id)).status, name).toBe(status);
    }
    expect((await decline(siti, sent.body.id)).status).toBe(200);
    for (const [name, who, status] of [['mei', mei, 200], ['siti', siti, 404], ['priya', priya, 404]] as const) {
      expect((await openRequestFile(who, sent.body.id, file.id)).status, `${name}, declined`).toBe(status);
    }
    expect((await myNominations(mei, 't-mei'))[0].files).toEqual([{ id: file.id, kind: 'image', size: PNG.length, name: 'reading-corner.png' }]);
  });

  it('moves them to the grant on approval, opened from the person’s own moment, marked self-nominated (AC-PTS-285, 290)', async () => {
    const sent = await nominate(mei, 't-mei', { teacherId: 't-mei' }, [PLAN]);
    const grantId = (await approve(siti, sent.body.id)).body.transactionId as string;
    const [listed] = (await mei.call('GET', '/api/teachers/t-mei/strengths/moments')).body;
    expect(listed).toMatchObject({ id: grantId, selfRequested: true, fileCount: 1, onlyPdf: true });
    const moment = await momentSheet(mei, 't-mei', grantId);
    expect(moment.selfRequested).toBe(true);
    expect((await openMomentFile(mei, 't-mei', grantId, moment.files[0].id)).status).toBe(200);
    expect((await myNominations(mei, 't-mei'))[0]).not.toHaveProperty('files');
  });
});

// The hourly clean-up (ADR 0054 "Clean-up: by state"; BR-PTS-238, 239). Rows are written as each state leaves them, and the
// files sit in a folder of the test's own.
describe('Files on a nomination — the hourly clean-up', () => {
  let dir: string;
  beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-request-files-')); });

  const request = (id: string, status: 'WAITING' | 'APPROVED' | 'DECLINED' | 'WITHDRAWN' | 'CLOSED', endedAt: Date | null = null, teacherId = 't-ai') => ({
    id, requesterUserId: 'u-mei', requesterTeacherId: 't-mei', requesterName: 'Mei Ling', teacherId, ruleId: 'rule-love', ruleLabel: 'Love children',
    note: NOTE, status, sentMonth: '2026-11', endedAt, createdAt: new Date('2026-11-01T02:00:00Z'), updatedAt: new Date('2026-11-01T02:00:00Z'),
  });
  const grant = (id: string, teacherId = 't-ai') => ({
    id, teacherId, kind: 'earned' as const, label: 'Love children', delta: 20, balanceAfter: 20, date: '2026-11-02', ruleId: 'rule-love',
    coreValues: [{ id: 'cv-1', name: 'Kindness' }] as never, createdAt: new Date('2026-11-02T02:00:00Z'),
  });
  /** A file row and its file on disk. */
  async function file(id: string, requestId: string, transactionId: string | null = null, teacherId = 't-ai') {
    fs.writeFileSync(path.join(dir, `${id}.png`), PNG);
    await db.insert(pointsRequestFiles).values({
      id, fileName: `${id}.png`, requestId, teacherId, transactionId, kind: 'image', mime: 'image/png', size: PNG.length, name: `${id}.png`,
      position: 0, createdAt: new Date('2026-11-01T02:00:00Z'),
    });
  }
  const state = async () => Object.fromEntries((await db.select().from(pointsRequestFiles)).map(f => [f.id, f.goneAt ? 'gone' : 'kept']));
  const onDisk = () => fs.readdirSync(dir).sort();

  it('ends a withdrawn nomination’s files at once and a declined or closed one’s 30 days after — by the Malaysian day — and keeps a waiting or approved one’s (AC-PTS-272)', async () => {
    // Declined at 11:59 PM on 1 December in Malaysia: its files end on 31 December.
    const declinedAt = new Date('2026-12-01T15:59:59Z');
    await db.insert(pointsRequests).values([
      request('r-withdrawn', 'WITHDRAWN', new Date('2026-12-20T02:00:00Z')), request('r-declined', 'DECLINED', declinedAt),
      request('r-closed', 'CLOSED', declinedAt), request('r-waiting', 'WAITING'), request('r-approved', 'APPROVED', declinedAt),
    ]);
    await db.insert(pointsTransactions).values(grant('tx-approved'));
    for (const r of ['withdrawn', 'declined', 'closed', 'waiting']) await file(`f-${r}`, `r-${r}`);
    await file('f-approved', 'r-approved', 'tx-approved');
    // 30 December, 11:30 PM in Malaysia: only the withdrawn one has ended.
    expect(await endRequestFiles(new Date('2026-12-30T15:30:00Z'), dir)).toMatchObject({ ended: 1, dropped: 0, orphans: 0 });
    expect(await state()).toEqual({ 'f-withdrawn': 'gone', 'f-declined': 'kept', 'f-closed': 'kept', 'f-waiting': 'kept', 'f-approved': 'kept' });
    // Midnight going into 31 December in Malaysia.
    expect(await endRequestFiles(new Date('2026-12-30T16:00:00Z'), dir)).toMatchObject({ ended: 2 });
    expect(await state()).toEqual({ 'f-withdrawn': 'gone', 'f-declined': 'gone', 'f-closed': 'gone', 'f-waiting': 'kept', 'f-approved': 'kept' });
    expect(onDisk()).toEqual(['f-approved.png', 'f-waiting.png']);
    // A second run changes nothing; a waiting one is still there 60 days on, an approved one forever.
    expect(await endRequestFiles(new Date('2027-03-01T00:00:00Z'), dir)).toMatchObject({ ended: 0, dropped: 0 });
    expect(onDisk()).toEqual(['f-approved.png', 'f-waiting.png']);
  });

  it('ends a leaver’s moment files 30 days after their Last Working Day, or after they were first found switched off without one (AC-PTS-273, 276)', async () => {
    await db.insert(pointsRequests).values([request('r-1', 'APPROVED', null, 't-ai'), request('r-2', 'APPROVED', null, 't-mei')]);
    await db.insert(pointsTransactions).values([grant('tx-ai', 't-ai'), grant('tx-mei', 't-mei')]);
    await file('f-ai', 'r-1', 'tx-ai', 't-ai');
    await file('f-mei', 'r-2', 'tx-mei', 't-mei');
    // Aisyah's Last Working Day: 1 December (Malaysia). Mei's record is switched off with none.
    await db.update(teachers).set({ resignedAt: new Date('2026-12-01T04:00:00Z') }).where(eq(teachers.id, 't-ai'));
    await db.update(teachers).set({ isActive: false }).where(eq(teachers.id, 't-mei'));
    try {
      // 30 December: not yet for Aisyah; Mei is noted as found switched off today.
      expect(await endRequestFiles(new Date('2026-12-30T04:00:00Z'), dir)).toMatchObject({ ended: 0 });
      expect((await db.select().from(pointsRequestFiles).where(eq(pointsRequestFiles.id, 'f-mei')))[0].leaverSeenAt).toEqual(new Date('2026-12-30T04:00:00Z'));
      // 31 December: 30 days after Aisyah's Last Working Day.
      expect(await endRequestFiles(new Date('2026-12-31T04:00:00Z'), dir)).toMatchObject({ ended: 1 });
      expect(await state()).toEqual({ 'f-ai': 'gone', 'f-mei': 'kept' });
      // 29 January: 30 days after Mei was found switched off.
      expect(await endRequestFiles(new Date('2027-01-29T04:00:00Z'), dir)).toMatchObject({ ended: 1 });
      expect(await state()).toEqual({ 'f-ai': 'gone', 'f-mei': 'gone' });
      expect(onDisk()).toEqual([]);
    } finally {
      await db.update(teachers).set({ resignedAt: null, isActive: true }).where(eq(teachers.id, 't-ai'));
      await db.update(teachers).set({ resignedAt: null, isActive: true }).where(eq(teachers.id, 't-mei'));
    }
  });

  it('starts the count again for someone switched back on before their files ended', async () => {
    await db.insert(pointsRequests).values(request('r-1', 'APPROVED', null, 't-mei'));
    await db.insert(pointsTransactions).values(grant('tx-mei', 't-mei'));
    await file('f-mei', 'r-1', 'tx-mei', 't-mei');
    await db.update(teachers).set({ isActive: false }).where(eq(teachers.id, 't-mei'));
    try {
      await endRequestFiles(new Date('2026-12-01T04:00:00Z'), dir);
      await db.update(teachers).set({ isActive: true }).where(eq(teachers.id, 't-mei'));
      await endRequestFiles(new Date('2026-12-10T04:00:00Z'), dir);
      expect((await db.select().from(pointsRequestFiles))[0].leaverSeenAt).toBeNull();
      expect(await endRequestFiles(new Date('2027-02-01T04:00:00Z'), dir)).toMatchObject({ ended: 0 });
      expect(await state()).toEqual({ 'f-mei': 'kept' });
    } finally {
      await db.update(teachers).set({ isActive: true }).where(eq(teachers.id, 't-mei'));
    }
  });

  it('deletes the files of a removed grant, and of a nomination deleted after 12 months, with their rows', async () => {
    await db.insert(pointsRequests).values(request('r-approved', 'APPROVED'));
    // The grant tx-removed is gone; the request r-purged is gone.
    await file('f-removed', 'r-approved', 'tx-removed');
    await file('f-purged', 'r-purged');
    expect(await endRequestFiles(new Date('2026-12-30T04:00:00Z'), dir)).toMatchObject({ dropped: 2 });
    expect(await db.select().from(pointsRequestFiles)).toEqual([]);
    expect(onDisk()).toEqual([]);
  });

  it('sweeps a file on disk that no row knows once it is a day old — never a newer one', async () => {
    const now = new Date();
    fs.writeFileSync(path.join(dir, 'old-orphan.png'), PNG);
    fs.utimesSync(path.join(dir, 'old-orphan.png'), new Date(now.getTime() - 25 * 3600_000), new Date(now.getTime() - 25 * 3600_000));
    fs.writeFileSync(path.join(dir, 'new-orphan.png'), PNG);
    expect(await endRequestFiles(now, dir)).toMatchObject({ orphans: 1 });
    expect(onDisk()).toEqual(['new-orphan.png']);
  });
});
