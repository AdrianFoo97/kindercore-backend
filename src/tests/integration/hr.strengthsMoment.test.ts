import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  notifications, pointsEarningRules, pointsRequestFiles, pointsRequests, pointsTransactions, sensitiveAccessLogs, systemSettings, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { POINTS_REQUEST_FILES_DIR } from '../../services/pointsRequestFiles.service.js';
import { APP_REQUEST_HEADER, APP_REQUEST_VALUE } from '../../services/session.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// A moment opens (ADR 0080; points-rewards.md BR-PTS-354 to 361; AC-PTS-399 to 412), over real HTTP and the real login:
// My strengths lists each moment with what it may open; a nominated one opens a sheet with its files and — for those who
// may read it — what the nominator wrote. The person reads a colleague's words only when the form told the nominator they
// would (receiverToldNote → receiverSeesNote); their own self-nomination's always; whole-school HR and admins always; a
// manager above them who isn't whole-school HR only their own words (BR-PTS-371; ADR 0089). Made-up people:
//
//   Priya Prakash (t-priya, HR Manager: whole-school HR) ← Siti Rahman (t-siti, Team Lead) ← Nurul Aisyah (t-ai), Mei Ling
//   (t-mei, who nominates). Tom Tan (t-tom, Team Lead outside Nurul's line). Zara Zain (t-zara) an admin with a staff record.

const NOW = new Date('2026-01-01T00:00:00Z');
const NOTE = 'Ran the reading corner on her own all week.';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');
type Upload = { data: Buffer; type: string; name: string };
const PHOTO: Upload = { data: PNG, type: 'image/png', name: 'reading-corner.png' };
const PLAN: Upload = { data: PDF, type: 'application/pdf', name: 'lesson-plan.pdf' };

const teacher = (id: string, name: string, reportsToTeacherId: string | null) =>
  ({ id, name, color: '#7c3aed', reportsToTeacherId, branchIds: ['b-kl'] as never, createdAt: NOW, updatedAt: NOW });

let server: LiveServer;
let mei: Caller; let nurul: Caller; let siti: Caller; let priya: Caller; let tom: Caller; let zara: Caller;

beforeAll(async () => {
  await resetTables(notifications, sensitiveAccessLogs, pointsRequestFiles, pointsTransactions, pointsRequests, pointsEarningRules, userAuthRoles, users, teachers);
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
    await user('u-zara', 'Zara Zain', 't-zara', { role: 'ADMIN' }),
  ]);
  server = await startLiveServer();
  const as = (who: string) => signIn(server.base, `${who}@kindertech.test`, PASSWORD);
  [mei, nurul, siti, priya, tom, zara] = [await as('mei'), await as('ai'), await as('siti'), await as('priya'), await as('tom'), await as('zara')];
}, 120_000);
afterAll(async () => {
  for (const name of fs.readdirSync(POINTS_REQUEST_FILES_DIR)) fs.rmSync(path.join(POINTS_REQUEST_FILES_DIR, name), { force: true });
  await resetTables(notifications, sensitiveAccessLogs, pointsRequestFiles, pointsTransactions, pointsRequests, pointsEarningRules, userAuthRoles, users, teachers);
  await db.delete(systemSettings);
  await server?.close();
  await pool.end();
});
beforeEach(async () => {
  await resetTables(notifications, pointsRequestFiles, pointsTransactions, pointsRequests, pointsEarningRules);
  await db.insert(pointsEarningRules).values([
    { id: 'rule-love', icon: 'heart', label: 'Love children', amount: 20, coreValueIds: ['cv-1'] as never,
      staffCanRequest: true, staffCanRequestSelf: true, requestLimit: null, selfRequestLimit: null, createdAt: NOW, updatedAt: NOW },
    // No core value: a grant under it is no moment.
    { id: 'rule-plain', icon: 'star', label: 'Tidy store room', amount: 10, coreValueIds: [] as never,
      staffCanRequest: true, staffCanRequestSelf: true, requestLimit: null, selfRequestLimit: null, createdAt: NOW, updatedAt: NOW },
  ]);
});

/** The Nominate form's send (fields as JSON in "data", files under "files"); `told` = the form said the colleague reads it. */
async function nominate(who: Caller, asker: string, body: Record<string, unknown>, files: Upload[] = []) {
  const form = new FormData();
  form.append('data', JSON.stringify({ teacherId: 't-ai', ruleId: 'rule-love', note: NOTE, ...body }));
  for (const f of files) form.append('files', new Blob([f.data], { type: f.type }), f.name);
  const res = await fetch(`${server.base}/api/teachers/${asker}/points/requests`, {
    method: 'POST', body: form, headers: { cookie: who.cookie!, [APP_REQUEST_HEADER]: APP_REQUEST_VALUE },
  });
  return { status: res.status, body: await res.json() as Record<string, any> };
}
/** A nomination sent and approved by Siti: the grant's (moment's) id. */
async function approvedMoment(who: Caller, asker: string, body: Record<string, unknown>, files: Upload[] = [], amount = 20): Promise<string> {
  const sent = await nominate(who, asker, body, files);
  expect(sent.status, JSON.stringify(sent.body)).toBe(201);
  const approved = await siti.call('POST', `/api/points/requests/${sent.body.id}/approve`, { amount });
  expect(approved.status, JSON.stringify(approved.body)).toBe(200);
  return approved.body.transactionId as string;
}
const listOf = async (who: Caller, teacherId = 't-ai') => (await who.call('GET', `/api/teachers/${teacherId}/strengths/moments`)).body as Record<string, any>[];
const sheet = (who: Caller, momentId: string, teacherId = 't-ai') => who.call('GET', `/api/teachers/${teacherId}/strengths/moments/${momentId}`);
const storedSees = async (requestTx: string) =>
  (await db.select({ sees: pointsRequests.receiverSeesNote }).from(pointsRequests).where(eq(pointsRequests.transactionId, requestTx)))[0].sees;
/** The admin's View Staff App window for `teacherId`. */
async function viewingAs(teacherId: string, url: string) {
  const res = await fetch(`${server.base}${url}`, { headers: { cookie: zara.cookie!, [APP_REQUEST_HEADER]: APP_REQUEST_VALUE, 'X-View-As': teacherId } });
  return { status: res.status, body: await res.json() as Record<string, any> };
}

describe('My strengths — which moments open (ADR 0080; AC-PTS-399 to 401)', () => {
  it('lists each moment with whether it was nominated, how many files it has — taken-down ones counted — whether they are all PDFs, and whether it opens; never the files themselves', async () => {
    const nominated = await approvedMoment(mei, 't-mei', { receiverToldNote: true }, [PHOTO, PLAN]);
    const direct = await siti.call('POST', '/api/teachers/t-ai/points/grant', { amount: 20, label: 'Love children', ruleId: 'rule-love' });
    expect(direct.status, JSON.stringify(direct.body)).toBe(201);
    const [file] = await db.select().from(pointsRequestFiles).where(eq(pointsRequestFiles.transactionId, nominated)).orderBy(pointsRequestFiles.position);
    expect((await priya.call('POST', `/api/points/request-files/${file.id}/remove`)).status).toBe(200);

    const list = await listOf(nurul);
    const byId = Object.fromEntries(list.map(m => [m.id, m]));
    expect(byId[nominated]).toMatchObject({ nominated: true, fileCount: 2, onlyPdf: false, canOpen: true });
    const directMoment = list.find(m => m.id !== nominated)!;
    expect(directMoment).toMatchObject({ nominated: false, fileCount: 0, onlyPdf: false, canOpen: false });
    for (const m of list) {
      expect(m).not.toHaveProperty('files');
      expect(m).not.toHaveProperty('canRemoveFiles');
      expect(m).not.toHaveProperty('note');
    }
    expect(JSON.stringify(list)).not.toContain(NOTE);
  });

  it('says a moment whose files are all PDFs is only PDFs', async () => {
    const id = await approvedMoment(mei, 't-mei', { receiverToldNote: true }, [PLAN]);
    expect((await listOf(nurul)).find(m => m.id === id)).toMatchObject({ fileCount: 1, onlyPdf: true, canOpen: true });
  });

  it('opens no sheet for a direct grant, a grant with no core value, another person’s moment, a removed grant or an unknown id — each the same 404', async () => {
    const direct = (await siti.call('POST', '/api/teachers/t-ai/points/grant', { amount: 20, label: 'Love children', ruleId: 'rule-love' })).body;
    const directId = (await db.select().from(pointsTransactions).where(eq(pointsTransactions.teacherId, 't-ai')))[0].id;
    expect(direct).toBeTruthy();
    const plain = await approvedMoment(mei, 't-mei', { ruleId: 'rule-plain', receiverToldNote: true }, [], 10);
    const meiOwn = await approvedMoment(mei, 't-mei', { teacherId: 't-mei' });
    const removed = await approvedMoment(mei, 't-mei', { receiverToldNote: true });
    expect((await priya.call('POST', `/api/transactions/${removed}/remove`, { reason: 'Given twice by mistake.' })).status).toBe(200);
    for (const [what, id, teacherId] of [['a direct grant', directId, 't-ai'], ['no core value', plain, 't-ai'], ['someone else’s', meiOwn, 't-ai'],
      ['removed', removed, 't-ai'], ['unknown', 'no-such-moment', 't-ai']] as const) {
      expect(await sheet(priya, id, teacherId), what).toMatchObject({ status: 404, body: { message: 'Moment not found' } });
    }
    expect((await sheet(mei, meiOwn, 't-mei')).status).toBe(200);
  });
});

describe('A moment’s sheet — what the nominator wrote, and who reads it (ADR 0080; BR-PTS-356; AC-PTS-402 to 408)', () => {
  it('shows the person a colleague’s words only when the form told the nominator they would — and their own self-nomination’s always', async () => {
    const told = await approvedMoment(mei, 't-mei', { receiverToldNote: true });
    const notTold = await approvedMoment(mei, 't-mei', {});
    expect((await sheet(nurul, told)).body.note).toBe(NOTE);
    expect((await sheet(nurul, notTold)).body.note).toBeNull();
    // Her own nomination for herself, sent without the flag: the words are hers.
    const self = await approvedMoment(nurul, 't-ai', { teacherId: 't-ai', note: 'Rearranged the book corner.' });
    expect((await sheet(nurul, self)).body).toMatchObject({ selfRequested: true, note: 'Rearranged the book corner.' });
  });

  it('shows the words to whole-school HR and an admin, but not to a manager in the person’s line, who still gets the moment and who nominated — and refuses a colleague outside the line and the nominator (403) (BR-PTS-371; AC-PTS-423)', async () => {
    const notTold = await approvedMoment(mei, 't-mei', {});
    for (const [name, who] of [['priya', priya], ['zara', zara]] as const) {
      expect(await sheet(who, notTold), name).toMatchObject({ status: 200, body: { note: NOTE } });
    }
    const asLineManager = await sheet(siti, notTold);
    expect(asLineManager).toMatchObject({ status: 200, body: { id: notTold, rule: 'Love children', suggestedByName: 'Mei Ling', selfRequested: false, note: null } });
    expect(JSON.stringify(asLineManager.body)).not.toContain(NOTE);
    for (const [name, who] of [['tom', tom], ['mei', mei]] as const) expect((await sheet(who, notTold)).status, name).toBe(403);
  });

  it('reads an admin’s own moment as its owner when the address spells their id in capitals or with a trailing space — no words they weren’t told (BR-PTS-356)', async () => {
    // Zara (an admin with a staff record) reports to Siti for this test, so Siti can approve Mei's nomination of her.
    await db.update(teachers).set({ reportsToTeacherId: 't-siti' }).where(eq(teachers.id, 't-zara'));
    try {
      const notTold = await approvedMoment(mei, 't-mei', { teacherId: 't-zara' });
      expect(await sheet(zara, notTold, 't-zara'), 'as stored: her own, so not the words').toMatchObject({ status: 200, body: { note: null } });
      for (const spelled of ['T-ZARA', 't-zara ']) {
        const r = await sheet(zara, notTold, encodeURIComponent(spelled));
        const label = `"${spelled}": ${r.status} ${JSON.stringify(r.body).slice(0, 160)}`;
        expect(JSON.stringify(r.body), label).not.toContain(NOTE);
        expect([200, 404], label).toContain(r.status);
        if (r.status === 200) expect(r.body.note, label).toBeNull();
      }
    } finally {
      await db.update(teachers).set({ reportsToTeacherId: null }).where(eq(teachers.id, 't-zara'));
    }
  });

  it('still shows a manager in the line their own words, on a moment they nominated before they became the person’s manager (BR-PTS-371; AC-PTS-425)', async () => {
    const hers = await approvedMoment(mei, 't-mei', {});
    // Nurul now reports to Mei: Mei is in her line (no longer refused), not whole-school HR, and wrote the words.
    await db.update(teachers).set({ reportsToTeacherId: 't-mei' }).where(eq(teachers.id, 't-ai'));
    try {
      expect(await sheet(mei, hers)).toMatchObject({ status: 200, body: { suggestedByName: 'Mei Ling', note: NOTE } });
    } finally {
      await db.update(teachers).set({ reportsToTeacherId: 't-siti' }).where(eq(teachers.id, 't-ai'));
    }
  });

  it('in View Staff App reads as the person: an admin viewing them gets no words the person may not read', async () => {
    const told = await approvedMoment(mei, 't-mei', { receiverToldNote: true });
    const notTold = await approvedMoment(mei, 't-mei', {});
    expect((await viewingAs('t-ai', `/api/teachers/t-ai/strengths/moments/${told}`)).body.note).toBe(NOTE);
    expect((await viewingAs('t-ai', `/api/teachers/t-ai/strengths/moments/${notTold}`)).body).toMatchObject({ note: null, canRemoveFiles: false });
  });

  it('gives the sheet exactly its fields — the files, taken-down ones included — never the points, who approved it, the grant’s note or an id beyond the moment’s; Remove only for whole-school HR', async () => {
    const id = await approvedMoment(mei, 't-mei', { receiverToldNote: true }, [PHOTO, PLAN]);
    const files = await db.select().from(pointsRequestFiles).where(eq(pointsRequestFiles.transactionId, id)).orderBy(pointsRequestFiles.position);
    expect((await priya.call('POST', `/api/points/request-files/${files[0].id}/remove`)).status).toBe(200);
    const mine = (await sheet(nurul, id)).body;
    expect(Object.keys(mine).sort()).toEqual(['canRemoveFiles', 'date', 'files', 'id', 'note', 'rule', 'selfRequested', 'suggestedByName']);
    expect(mine).toMatchObject({ id, rule: 'Love children', suggestedByName: 'Mei Ling', selfRequested: false, note: NOTE, canRemoveFiles: false });
    expect(mine.files).toEqual([{ id: files[0].id, kind: 'image', gone: true }, expect.objectContaining({ id: files[1].id, kind: 'pdf' })]);
    const text = JSON.stringify(mine);
    for (const leak of ['Siti', 'u-mei', 't-mei', '"amount"', 'approvedBy']) expect(text, leak).not.toContain(leak);
    expect((await sheet(siti, id)).body.canRemoveFiles).toBe(false);
    expect((await sheet(priya, id)).body.canRemoveFiles).toBe(true);
    expect((await sheet(zara, id)).body.canRemoveFiles).toBe(true);
  });
});

describe('Sending a nomination — whether the colleague will read the words (ADR 0080; BR-PTS-356)', () => {
  it('stores that the person may read the words when the form said so — for a colleague and for yourself — and not without it', async () => {
    const told = await approvedMoment(mei, 't-mei', { receiverToldNote: true });
    const selfTold = await approvedMoment(mei, 't-mei', { teacherId: 't-mei', receiverToldNote: true });
    const notTold = await approvedMoment(mei, 't-mei', {});
    expect(await storedSees(told)).toBe(true);
    expect(await storedSees(selfTold)).toBe(true);
    expect(await storedSees(notTold)).toBe(false);
  });

  it('takes the flag only as true or false — the text “true” is refused, with nothing sent — sent as JSON or inside the form’s “data” part', async () => {
    const refused = await nominate(mei, 't-mei', { receiverToldNote: 'true' });
    expect(refused.status).toBe(400);
    expect(await db.select().from(pointsRequests)).toEqual([]);
    const asJson = await mei.call('POST', '/api/teachers/t-mei/points/requests', { teacherId: 't-ai', ruleId: 'rule-love', note: NOTE, receiverToldNote: true });
    expect(asJson.status, JSON.stringify(asJson.body)).toBe(201);
    expect((await db.select().from(pointsRequests).where(eq(pointsRequests.id, asJson.body.id)))[0].receiverSeesNote).toBe(true);
  });

  it('opens a moment’s file only once the nomination behind it was approved', async () => {
    const sent = await nominate(mei, 't-mei', { receiverToldNote: true }, [PHOTO]);
    const [file] = await db.select().from(pointsRequestFiles).where(eq(pointsRequestFiles.requestId, sent.body.id));
    // Pointed at a grant while the request still waits: not a moment's file.
    const grant = (await siti.call('POST', '/api/teachers/t-ai/points/grant', { amount: 20, label: 'Love children', ruleId: 'rule-love' })).body;
    const grantId = (await db.select().from(pointsTransactions).where(eq(pointsTransactions.teacherId, 't-ai')))[0].id;
    expect(grant).toBeTruthy();
    await db.update(pointsRequestFiles).set({ transactionId: grantId }).where(eq(pointsRequestFiles.id, file.id));
    const res = await fetch(`${server.base}/api/teachers/t-ai/strengths/moments/${grantId}/files/${file.id}`, { headers: { cookie: nurul.cookie! } });
    expect(res.status).toBe(404);
  });
});
