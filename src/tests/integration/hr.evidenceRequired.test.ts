import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  notifications, pointsEarningRules, pointsRequestFiles, pointsRequests, pointsTransactions, systemSettings, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { POINTS_REQUEST_FILES_DIR } from '../../services/pointsRequestFiles.service.js';
import { APP_REQUEST_HEADER, APP_REQUEST_VALUE } from '../../services/session.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Evidence an activity requires (ADR 0081; points-rewards.md BR-PTS-362 to 365), over real HTTP: HR marks an earning rule
// Optional or Required; a nomination under a Required one needs at least one photo, video or PDF — refused with
// EVIDENCE_REQUIRED and nothing kept otherwise — for a colleague and for yourself. A bad file is still named first, and a
// nomination already waiting can still be approved. Made-up people:
//
//   Priya Prakash (t-priya, HR Manager: whole-school HR) ← Siti Rahman (t-siti, Team Lead) ← Nurul Aisyah (t-ai), Mei Ling (t-mei).

const NOW = new Date('2026-01-01T00:00:00Z');
const NOTE = 'Ran the reading corner on her own all week.';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
type Upload = { data: Buffer; type: string; name: string };
const PHOTO: Upload = { data: PNG, type: 'image/png', name: 'reading-corner.png' };
const WORD: Upload = { data: Buffer.from('PK'), type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', name: 'notes.docx' };
const REQUIRED_MESSAGE = 'Add a photo, video or PDF. “Love children” needs evidence.';

const teacher = (id: string, name: string, reportsToTeacherId: string | null) =>
  ({ id, name, color: '#7c3aed', reportsToTeacherId, branchIds: ['b-kl'] as never, createdAt: NOW, updatedAt: NOW });

let server: LiveServer;
let mei: Caller; let siti: Caller; let priya: Caller;

beforeAll(async () => {
  await resetTables(notifications, pointsRequestFiles, pointsTransactions, pointsRequests, pointsEarningRules, userAuthRoles, users, teachers);
  await db.delete(systemSettings);
  await db.insert(systemSettings).values({ id: 's-values', key: 'company_core_values', value: [{ id: 'cv-1', name: 'Kindness', icon: 'hand-heart' }] as never, updatedAt: NOW });
  await db.insert(teachers).values([
    teacher('t-priya', 'Priya Prakash', null), teacher('t-siti', 'Siti Rahman', 't-priya'), teacher('t-ai', 'Nurul Aisyah', 't-siti'), teacher('t-mei', 'Mei Ling', 't-siti'),
  ]);
  const user = (id: string, name: string, teacherId: string, more: Record<string, unknown> = {}) =>
    activeUser({ id, email: `${id.slice(2)}@kindertech.test`, name, role: 'USER', teacherId, ...more });
  await db.insert(users).values([
    await user('u-mei', 'Mei Ling', 't-mei'), await user('u-ai', 'Nurul Aisyah', 't-ai'),
    await user('u-siti', 'Siti Rahman', 't-siti', { authRoleId: 'builtin:TEAM_LEAD' }),
    await user('u-priya', 'Priya Prakash', 't-priya', { authRoleId: 'builtin:HR_MANAGER' }),
  ]);
  server = await startLiveServer();
  const as = (who: string) => signIn(server.base, `${who}@kindertech.test`, PASSWORD);
  [mei, siti, priya] = [await as('mei'), await as('siti'), await as('priya')];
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
    id: 'rule-love', icon: 'heart', label: 'Love children', amount: 20, coreValueIds: ['cv-1'] as never, evidenceRequired: true,
    staffCanRequest: true, staffCanRequestSelf: true, requestLimit: null, selfRequestLimit: null, createdAt: NOW, updatedAt: NOW,
  });
});

async function nominate(body: Record<string, unknown>, files: Upload[] = []) {
  const form = new FormData();
  form.append('data', JSON.stringify({ teacherId: 't-ai', ruleId: 'rule-love', note: NOTE, receiverToldNote: true, ...body }));
  for (const f of files) form.append('files', new Blob([f.data], { type: f.type }), f.name);
  const res = await fetch(`${server.base}/api/teachers/t-mei/points/requests`, {
    method: 'POST', body: form, headers: { cookie: mei.cookie!, [APP_REQUEST_HEADER]: APP_REQUEST_VALUE },
  });
  return { status: res.status, body: await res.json() as Record<string, any> };
}
const setRequired = (on: boolean) => db.update(pointsEarningRules).set({ evidenceRequired: on }).where(eq(pointsEarningRules.id, 'rule-love'));
const onDisk = () => fs.readdirSync(POINTS_REQUEST_FILES_DIR).length;

describe('Evidence an activity requires — sending a nomination (ADR 0081; BR-PTS-364, 365)', () => {
  it('refuses a nomination with no file under a Required activity — for a colleague and for yourself — saying what to add, with nothing kept', async () => {
    for (const teacherId of ['t-ai', 't-mei']) {
      expect(await nominate({ teacherId }), teacherId).toEqual({ status: 400, body: { message: REQUIRED_MESSAGE, code: 'EVIDENCE_REQUIRED' } });
    }
    expect(await db.select().from(pointsRequests)).toEqual([]);
    expect(await db.select().from(notifications)).toEqual([]);
  });

  it('takes it with one file — and an Optional activity with none', async () => {
    const before = onDisk();
    expect((await nominate({}, [PHOTO])).status).toBe(201);
    expect(onDisk()).toBe(before + 1);
    await setRequired(false);
    expect((await nominate({ teacherId: 't-mei' })).status).toBe(201);
    expect(await db.select().from(pointsRequests)).toHaveLength(2);
  });

  it('names a bad file first, even under a Required activity — and keeps none of what was sent', async () => {
    const before = onDisk();
    const r = await nominate({}, [WORD]);
    expect(r.status).toBe(400);
    expect(r.body.code).toBe('FILE_PROBLEM');
    expect(onDisk()).toBe(before);
    expect(await db.select().from(pointsRequestFiles)).toEqual([]);
  });

  it('discards the uploads when a refusal comes after them — no file left on the disk or in the database', async () => {
    // Refused for the colleague (nobody may nominate an unknown person): the photo sent with it isn't kept.
    const before = onDisk();
    const r = await nominate({ teacherId: 't-nobody' }, [PHOTO]);
    expect(r.status).toBeGreaterThanOrEqual(400);
    // Deleted just after the answer (best effort): wait for it.
    await vi.waitFor(() => expect(onDisk()).toBe(before), { timeout: 3_000 });
    expect(await db.select().from(pointsRequestFiles)).toEqual([]);
  });

  it('still lets a nomination sent while the activity was Optional be approved after it became Required (BR-PTS-365)', async () => {
    await setRequired(false);
    const sent = await nominate({});
    expect(sent.status).toBe(201);
    await setRequired(true);
    const approved = await siti.call('POST', `/api/points/requests/${sent.body.id}/approve`, { amount: 20 });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
  });

  it('tells the Nominate form which activities need evidence', async () => {
    const options = (await mei.call('GET', '/api/teachers/t-mei/points/requests/options')).body as { rules: { id: string; evidenceRequired: boolean }[] };
    expect(options.rules.find(r => r.id === 'rule-love')?.evidenceRequired).toBe(true);
    await setRequired(false);
    const after = (await mei.call('GET', '/api/teachers/t-mei/points/requests/options')).body as { rules: { id: string; evidenceRequired: boolean }[] };
    expect(after.rules.find(r => r.id === 'rule-love')?.evidenceRequired).toBe(false);
  });
});

describe('Evidence an activity requires — in Settings (ADR 0081; BR-PTS-362)', () => {
  it('saves Optional or Required on a new rule and on an edit — Optional when not said — and lists it to HR', async () => {
    const base = { icon: 'heart', label: 'Class photo day', amount: 10, staffCanRequest: true };
    const required = await priya.call('POST', '/api/points/rules', { ...base, evidenceRequired: true });
    expect(required.status, JSON.stringify(required.body)).toBeLessThan(300);
    const optional = await priya.call('POST', '/api/points/rules', { ...base, label: 'Garden day' });
    expect(optional.status).toBeLessThan(300);
    const stored = async (id: string) => (await db.select().from(pointsEarningRules).where(eq(pointsEarningRules.id, id)))[0].evidenceRequired;
    expect(await stored(required.body.id)).toBe(true);
    expect(await stored(optional.body.id)).toBe(false);
    expect((await priya.call('PATCH', `/api/points/rules/${optional.body.id}`, { evidenceRequired: true })).status).toBe(200);
    expect(await stored(optional.body.id)).toBe(true);
    const managed = (await priya.call('GET', '/api/points/manage/rules')).body as { id: string; evidenceRequired: boolean }[];
    expect(managed.find(r => r.id === required.body.id)?.evidenceRequired).toBe(true);
    // Only HR sets it.
    expect((await mei.call('PATCH', `/api/points/rules/${optional.body.id}`, { evidenceRequired: false })).status).toBe(403);
    expect((await priya.call('PATCH', `/api/points/rules/${optional.body.id}`, { evidenceRequired: 'yes' })).status).toBe(400);
  });
});
