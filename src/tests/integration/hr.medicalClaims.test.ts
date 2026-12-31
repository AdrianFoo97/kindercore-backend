import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoleViews, authRoles, medicalClaimFiles, medicalClaimHistory, medicalClaimLimits, medicalClaims, notifications,
  sensitiveAccessLogs, systemSettings, teachers, users,
} from '../../db/schema.js';
import { resetAccessDedupe } from '../../services/accessLog.service.js';
import { MEDICAL_CLAIM_FILES_DIR } from '../../services/medicalClaimFiles.service.js';
import { MEDICAL_CLAIM_LIMIT_SETTING } from '../../services/medicalClaims.logic.js';
import { malaysiaDate } from '../../services/staffAccess.service.js';
import { APP_REQUEST_HEADER, APP_REQUEST_VALUE } from '../../services/session.service.js';
import { resetTables } from './testDb.js';
import { waitingOrDone } from './lockWaits.js';
import { anonymous, signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Medical claims over real HTTP (medical-claims.md BR-MED-1 to 37, AC-MED-1 to 28; ADR 0059, 0061, 0063). HR with "See pay
// & salaries" records a staff member's claims; what a claim approves (the amount, or only what's left of the limit in its
// visit date's period) is fixed when it's saved. Nobody records or changes their own claim or limit — admins included.
// HR's reads are in the access log; claims are for HR only: the staff app reads none of them, nobody is notified, and the
// Benefits card gets only the school's limit. A person's own limit is saved with their staff record (PUT
// /api/planner/teachers/:id) by a pay holder for them. A retry of the same Record send finds the claim it saved.
//
// Hana: whole-school HR with pay (her own record t-hana). Nora: whole-school HR without pay. Lena: HR with pay for her team
// only (Ann reports to her). Fiona: Finance. Sam: Bob's supervisor, no HR. Ada: an admin with her own staff record.

const NOW = new Date('2020-01-01T00:00:00Z');
const TODAY = malaysiaDate(new Date());
const LAST_YEAR = String(Number(TODAY.slice(0, 4)) - 1);
const day = (mmdd: string) => `${LAST_YEAR}-${mmdd}`;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF\n');
type Upload = { data: Buffer; type: string; name: string };
const RECEIPT: Upload = { data: PNG, type: 'image/png', name: 'receipt.png' };
const LETTER: Upload = { data: PDF, type: 'application/pdf', name: 'mc.pdf' };
const OWN_REFUSAL = 'You can’t record or change your own medical claims.';

let server: LiveServer;
let hana: Caller, nora: Caller, lena: Caller, fiona: Caller, sam: Caller, ada: Caller, ann: Caller, bob: Caller;

const person = (id: string, name: string, over: Record<string, unknown> = {}) =>
  ({ id, name, color: '#7c3aed', branchIds: ['br-1'] as never, isActive: true, createdAt: NOW, updatedAt: NOW, ...over });

beforeAll(async () => {
  await resetTables(users, teachers, authRoleViews, authRoleModules, authRoles);
  await db.insert(authRoles).values(['hr-pay', 'hr-nopay', 'hr-team-pay', 'finance'].map(id => ({ id: `role-${id}`, name: id, createdAt: NOW, updatedAt: NOW })) as never);
  await db.insert(authRoleModules).values([
    { id: 'arm-1', authRoleId: 'role-hr-pay', module: 'HR', createdAt: NOW }, { id: 'arm-2', authRoleId: 'role-hr-nopay', module: 'HR', createdAt: NOW },
    { id: 'arm-3', authRoleId: 'role-hr-team-pay', module: 'HR', createdAt: NOW }, { id: 'arm-4', authRoleId: 'role-finance', module: 'FINANCE', createdAt: NOW },
  ] as never);
  await db.insert(authRoleViews).values([
    { id: 'arv-1', authRoleId: 'role-hr-pay', view: 'HR_SEE_ALL_STAFF', createdAt: NOW }, { id: 'arv-2', authRoleId: 'role-hr-pay', view: 'HR_SEE_PAY', createdAt: NOW },
    { id: 'arv-3', authRoleId: 'role-hr-nopay', view: 'HR_SEE_ALL_STAFF', createdAt: NOW }, { id: 'arv-4', authRoleId: 'role-hr-team-pay', view: 'HR_SEE_PAY', createdAt: NOW },
  ] as never);
  await db.insert(teachers).values([
    person('t-hana', 'Hana Hassan'), person('t-lena', 'Lena Lim'), person('t-ann', 'Ann Tan', { reportsToTeacherId: 't-lena' }),
    person('t-sam', 'Sam Lee'), person('t-bob', 'Bob Ong', { reportsToTeacherId: 't-sam' }), person('t-ada', 'Ada Admin'),
    // A leaver: her last working day was 30 June last year.
    person('t-lea', 'Lea Left', { resignedAt: new Date(`${LAST_YEAR}-06-29T16:00:00Z`) }),
  ] as never);
  const u = (id: string, email: string, name: string, over: Record<string, unknown>) => activeUser({ id, email, name, role: 'USER', ...over });
  await db.insert(users).values([
    await u('u-hana', 'hana@kindertech.test', 'Hana Hassan', { teacherId: 't-hana', authRoleId: 'role-hr-pay' }),
    await u('u-nora', 'nora@kindertech.test', 'Nora Noh', { authRoleId: 'role-hr-nopay' }),
    await u('u-lena', 'lena@kindertech.test', 'Lena Lim', { teacherId: 't-lena', authRoleId: 'role-hr-team-pay' }),
    await u('u-fiona', 'fiona@kindertech.test', 'Fiona Fong', { authRoleId: 'role-finance' }),
    await u('u-sam', 'sam@kindertech.test', 'Sam Lee', { teacherId: 't-sam' }),
    await u('u-ada', 'ada@kindertech.test', 'Ada Admin', { teacherId: 't-ada', role: 'ADMIN' }),
    await u('u-ann', 'ann@kindertech.test', 'Ann Tan', { teacherId: 't-ann' }),
    await u('u-bob', 'bob@kindertech.test', 'Bob Ong', { teacherId: 't-bob' }),
  ] as never);
  server = await startLiveServer();
  [hana, nora, lena, fiona, sam, ada, ann, bob] = await Promise.all(['hana', 'nora', 'lena', 'fiona', 'sam', 'ada', 'ann', 'bob'].map(n => signIn(server.base, `${n}@kindertech.test`, PASSWORD)));
}, 120_000);

beforeEach(async () => {
  resetAccessDedupe();
  await resetTables(medicalClaimFiles, medicalClaims, medicalClaimHistory, medicalClaimLimits, notifications, sensitiveAccessLogs);
  await db.delete(systemSettings).where(eq(systemSettings.key, MEDICAL_CLAIM_LIMIT_SETTING));
});
afterAll(async () => {
  await db.delete(systemSettings).where(eq(systemSettings.key, MEDICAL_CLAIM_LIMIT_SETTING));
  await server?.close();
  await pool.end();
});

const setLimit = (amountSen: number, period: 'MONTH' | 'QUARTER' | 'YEAR') => hana.call('PUT', '/api/medical-claims/settings', { amountSen, period });
const claimBody = (over: Record<string, unknown> = {}) => ({ visitDate: day('03-10'), clinic: 'Klinik Mesra', amountSen: 8000, note: '', ...over });
const record = (who: Caller, teacherId: string, over: Record<string, unknown> = {}) =>
  who.call('POST', `/api/medical-claims/staff/${teacherId}/claims`, claimBody(over));
/** The Record claim form's send with receipts: the fields as JSON in "data", the files under "files". */
async function recordWithFiles(who: Caller, teacherId: string, body: Record<string, unknown>, files: Upload[]) {
  const form = new FormData();
  form.append('data', JSON.stringify(claimBody(body)));
  for (const f of files) form.append('files', new Blob([f.data], { type: f.type }), f.name);
  const res = await fetch(`${server.base}/api/medical-claims/staff/${teacherId}/claims`, {
    method: 'POST', body: form, headers: { cookie: who.cookie!, [APP_REQUEST_HEADER]: APP_REQUEST_VALUE },
  });
  return { status: res.status, body: await res.json() as Record<string, any> };
}
const openFile = (who: Caller, url: string) => fetch(`${server.base}${url}`, { headers: { cookie: who.cookie! } });
/** The staff record's one Save (ADR 0061): its fields, with or without the own medical limit. */
const saveRecord = (who: Caller, teacherId: string, body: Record<string, unknown>) => who.call('PUT', `/api/planner/teachers/${teacherId}`, body);
const setOwn = (who: Caller, teacherId: string, medicalOwnLimitSen: number | null) => saveRecord(who, teacherId, { medicalOwnLimitSen });
const ownLimits = () => db.select({ teacherId: medicalClaimLimits.teacherId, amountSen: medicalClaimLimits.amountSen }).from(medicalClaimLimits);
const ownLimitLines = (teacherId: string) => db.select().from(medicalClaimHistory).where(eq(medicalClaimHistory.teacherId, teacherId));
const phoneOf = async (id: string) => (await db.select({ phone: teachers.phone }).from(teachers).where(eq(teachers.id, id)))[0]?.phone;
const claimRow = async (id: string) => (await db.select().from(medicalClaims).where(eq(medicalClaims.id, id)))[0];
const bells = () => db.select({ userId: notifications.userId, kind: notifications.kind, title: notifications.title, body: notifications.body, link: notifications.link }).from(notifications);
const filesOnDisk = () => (fs.existsSync(MEDICAL_CLAIM_FILES_DIR) ? fs.readdirSync(MEDICAL_CLAIM_FILES_DIR).length : 0);

describe('Medical claims — the limit and what a claim approves (BR-MED-1 to 13; AC-MED-1 to 8)', () => {
  it('refuses a claim until the school’s limit is set — “Set the medical claim limit in Settings first.”', async () => {
    const r = await record(hana, 't-ann');
    expect([r.status, r.body.code, r.body.message]).toEqual([409, 'NO_LIMIT', 'Set the medical claim limit in Settings first.']);
    expect((await hana.call('GET', '/api/medical-claims/settings')).body).toEqual({ limit: null, claimsRecorded: false });
  });

  it('approves the full amount while there is room, then only what is left, then RM 0 — fixed when saved', async () => {
    expect((await setLimit(20000, 'YEAR')).body).toEqual({ limit: { amountSen: 20000, period: 'YEAR' } });
    const first = await record(hana, 't-ann', { amountSen: 12000 });
    expect([first.status, first.body.approvedSen, first.body.approval, first.body.status]).toEqual([201, 12000, 'FULL', 'TO_PAY']);
    const second = await record(hana, 't-ann', { visitDate: day('05-02'), amountSen: 12000 });
    expect([second.body.approvedSen, second.body.approval]).toEqual([8000, 'LIMIT_REACHED']);
    const third = await record(hana, 't-ann', { visitDate: day('06-02'), amountSen: 3000 });
    expect([third.status, third.body.approvedSen, third.body.status]).toEqual([201, 0, 'NOTHING_TO_PAY']);
    // Raising the limit later never changes an amount already approved (BR-MED-6).
    await setLimit(50000, 'YEAR');
    expect((await claimRow(second.body.id)).approvedSen).toBe(8000);
    expect((await hana.call('GET', '/api/medical-claims/settings')).body.claimsRecorded).toBe(true);
  });

  it('counts a claim in the Malaysian period of its visit date — a new quarter has the whole limit again', async () => {
    await setLimit(10000, 'QUARTER');
    expect((await record(hana, 't-ann', { visitDate: day('03-31'), amountSen: 10000 })).body.approvedSen).toBe(10000);
    const q1Again = await record(hana, 't-ann', { visitDate: day('01-02'), amountSen: 5000 });
    expect([q1Again.body.approvedSen, q1Again.body.periodLabel]).toEqual([0, `January to March ${LAST_YEAR}`]);
    const q2 = await record(hana, 't-ann', { visitDate: day('04-01'), amountSen: 5000 });
    expect([q2.body.approvedSen, q2.body.periodKey]).toEqual([5000, `${LAST_YEAR}-Q2`]);
  });

  it('uses a person’s own limit over the school’s — RM 0 included — and says how much is left for the visit date', async () => {
    await setLimit(20000, 'YEAR');
    expect((await setOwn(hana, 't-ann', 5000)).status).toBe(200);
    expect((await record(hana, 't-ann', { amountSen: 8000 })).body.approvedSen).toBe(5000);
    const room = await hana.call('GET', `/api/medical-claims/staff/t-ann/room?visitDate=${day('08-01')}`);
    expect(room.body).toEqual({ setUp: true, label: LAST_YEAR, limitSen: 5000, usedSen: 5000, leftSen: 0 });
    await setOwn(hana, 't-bob', 0);
    expect((await record(hana, 't-bob')).body.approvedSen).toBe(0);
    // Back to the school's limit with none.
    await setOwn(hana, 't-ann', null);
    expect((await hana.call('GET', `/api/medical-claims/staff/t-ann/room?visitDate=${day('08-01')}`)).body.limitSen).toBe(20000);
    expect((await hana.call('GET', '/api/medical-claims/staff/t-ann/room?visitDate=not-a-day')).status).toBe(400);
  });

  it('never lets two holders saving at the same moment approve more than the limit between them (BR-MED-14; AC-MED-21)', async () => {
    await setLimit(10000, 'YEAR');
    const [a, b] = await Promise.all([record(hana, 't-ann', { amountSen: 8000 }), record(ada, 't-ann', { amountSen: 8000, visitDate: day('03-11') })]);
    expect([a.status, b.status]).toEqual([201, 201]);
    expect([a.body.approvedSen, b.body.approvedSen].sort()).toEqual([2000, 8000]);
  });

  it('refuses a future visit, one before the join date or after the last working day, and a missing clinic — with the reason', async () => {
    await setLimit(20000, 'YEAR');
    const tomorrow = new Date(Date.parse(`${TODAY}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    expect((await record(hana, 't-ann', { visitDate: tomorrow })).status).toBe(400);
    expect((await record(hana, 't-ann', { visitDate: '2019-12-31' })).status).toBe(400);
    const afterLeft = await record(hana, 't-lea', { visitDate: day('07-01') });
    expect(afterLeft.status).toBe(400);
    expect((await record(hana, 't-lea', { visitDate: day('06-30') })).status).toBe(201);
    const noClinic = await record(hana, 't-ann', { clinic: '   ' });
    expect(noClinic.status).toBe(400);
    expect(await db.select().from(medicalClaims)).toHaveLength(1);
  });
});

describe('Medical claims — nobody acts on their own claim or limit, admins included (BR-MED-20; AC-MED-15)', () => {
  it('refuses HR and an admin recording, editing, deleting, paying or limiting their own — before reading the form', async () => {
    await setLimit(20000, 'YEAR');
    for (const [who, me] of [[hana, 't-hana'], [ada, 't-ada']] as const) {
      const writes = [
        who.call('POST', `/api/medical-claims/staff/${me}/claims`, claimBody()),
        who.call('POST', `/api/medical-claims/staff/${me}/claims`, {}),
        who.call('PATCH', `/api/medical-claims/staff/${me}/claims/any`, { ...claimBody(), version: 1 }),
        who.call('DELETE', `/api/medical-claims/staff/${me}/claims/any?version=1`),
        who.call('POST', `/api/medical-claims/staff/${me}/claims/any/paid`, { paidOn: TODAY, reference: '', version: 1 }),
        who.call('POST', `/api/medical-claims/staff/${me}/claims/any/not-paid`, { reason: 'x', version: 1 }),
        setOwn(who, me, 99999),
        // With other fields of their record too: nothing of the save goes through.
        saveRecord(who, me, { phone: '012-000 0000', medicalOwnLimitSen: 99999 }),
      ];
      for (const r of await Promise.all(writes)) expect([r.status, r.body.message], me).toEqual([403, OWN_REFUSAL]);
    }
    expect(await db.select().from(medicalClaims)).toEqual([]);
    expect(await db.select().from(medicalClaimLimits)).toEqual([]);
    expect(await db.select().from(medicalClaimHistory)).toHaveLength(1); // the school's limit only
    expect([await phoneOf('t-hana'), await phoneOf('t-ada')]).toEqual([null, null]);
  });

  it('refuses HR and an admin limiting, recording, editing, deleting or paying their own when the address spells their id in capitals or with a trailing space — and nothing changes (BR-MED-20)', async () => {
    await setLimit(20000, 'YEAR');
    // A real claim on each, recorded by the other, so a write that slipped through would change it.
    const hanas = await record(ada, 't-hana');
    const adas = await record(hana, 't-ada');
    expect([hanas.status, adas.status]).toEqual([201, 201]);
    const before = [await claimRow(hanas.body.id), await claimRow(adas.body.id)];
    const answers: string[] = [];
    for (const [who, me, claim] of [[hana, 't-hana', hanas.body], [ada, 't-ada', adas.body]] as const) {
      // The database compares ids without regard to case or trailing spaces, so these find their own record.
      for (const spelled of [me.toUpperCase(), `${me} `]) {
        const at = `/api/medical-claims/staff/${encodeURIComponent(spelled)}/claims`;
        // One at a time, so a refusal is never hidden behind another write's version clash.
        const writes: [string, () => Promise<{ status: number; body: any }>][] = [
          ['own limit', () => setOwn(who, encodeURIComponent(spelled), 99999)],
          ['record and phone', () => saveRecord(who, encodeURIComponent(spelled), { phone: '012-000 0000', medicalOwnLimitSen: 99999 })],
          ['new claim', () => who.call('POST', at, claimBody())],
          ['edit', () => who.call('PATCH', `${at}/${claim.id}`, { ...claimBody({ amountSen: 1000 }), version: claim.version })],
          ['paid', () => who.call('POST', `${at}/${claim.id}/paid`, { paidOn: TODAY, reference: '', version: claim.version })],
          ['not paid', () => who.call('POST', `${at}/${claim.id}/not-paid`, { reason: 'x', version: claim.version })],
          ['delete', () => who.call('DELETE', `${at}/${claim.id}?version=${claim.version}`)],
        ];
        for (const [what, sent] of writes) {
          const r = await sent();
          answers.push(`${me} as "${spelled}" ${what}: ${r.status} ${r.body?.message ?? ''}`);
        }
      }
    }
    const slipped = answers.filter(a => !a.endsWith(`: 403 ${OWN_REFUSAL}`) && !/: 404 /.test(a));
    expect(slipped, answers.join('\n')).toEqual([]);
    expect(await ownLimits()).toEqual([]);
    expect((await db.select().from(medicalClaims)).map(c => c.id).sort()).toEqual([hanas.body.id, adas.body.id].sort());
    expect([await claimRow(hanas.body.id), await claimRow(adas.body.id)]).toEqual(before);
    expect([await phoneOf('t-hana'), await phoneOf('t-ada')]).toEqual([null, null]);
  });

  it('lets each record the other’s claim, and throws away the receipts of a refused own claim', async () => {
    await setLimit(20000, 'YEAR');
    expect((await record(ada, 't-hana')).status).toBe(201);
    expect((await record(hana, 't-ada')).status).toBe(201);
    const before = filesOnDisk();
    const own = await recordWithFiles(hana, 't-hana', {}, [RECEIPT]);
    expect([own.status, own.body.message]).toEqual([403, OWN_REFUSAL]);
    // Its upload is removed (a moment after the answer).
    await vi.waitFor(() => expect(filesOnDisk()).toBe(before));
  });
});

describe('Medical claims — who may see and change them (BR-MED-21 to 24; AC-MED-16 to 19)', () => {
  it('lets HR with pay and admins in, refuses HR without pay, Finance, a supervisor and staff — with the reason', async () => {
    await setLimit(20000, 'YEAR');
    for (const who of [hana, ada]) expect((await who.call('GET', '/api/medical-claims?status=ALL')).status).toBe(200);
    expect((await nora.call('GET', '/api/medical-claims')).body.message).toBe('Pay isn’t part of your access.');
    for (const who of [fiona, sam, ann]) expect((await who.call('GET', '/api/medical-claims')).status).toBe(403);
    expect((await anonymous(server.base).call('GET', '/api/medical-claims')).status).toBe(401);
    // One person's claims: Nora has no pay, Sam is Bob's supervisor without HR, Fiona has Finance only.
    expect((await nora.call('GET', '/api/medical-claims/staff/t-ann')).body.message).toBe('Pay isn’t part of your access.');
    for (const who of [sam, fiona, bob]) expect((await who.call('GET', '/api/medical-claims/staff/t-bob')).status).toBe(403);
    expect((await sam.call('POST', '/api/medical-claims/staff/t-bob/claims', claimBody())).status).toBe(403);
  });

  it('keeps a team lead with pay to their own team: Ann yes, Bob no — in the list, the staff picker and each record', async () => {
    await setLimit(20000, 'YEAR');
    await record(hana, 't-ann');
    await record(hana, 't-bob');
    expect((await lena.call('GET', '/api/medical-claims/staff/t-ann')).status).toBe(200);
    expect((await lena.call('GET', '/api/medical-claims/staff/t-bob')).status).toBe(403);
    expect((await lena.call('POST', '/api/medical-claims/staff/t-bob/claims', claimBody())).status).toBe(403);
    expect((await lena.call('POST', '/api/medical-claims/staff/t-ann/claims', claimBody({ visitDate: day('04-04') }))).status).toBe(201);
    const list = await lena.call('GET', '/api/medical-claims?status=ALL&teacherId=t-bob&teacherId=t-ann');
    expect(list.body.claims.map((c: { teacherId: string }) => c.teacherId)).toEqual(['t-ann', 't-ann']);
    expect(list.body.applied.teacherIds).toEqual(['t-ann']);
    expect((await lena.call('GET', '/api/medical-claims/staff')).body.map((p: { id: string }) => p.id)).toEqual(['t-ann']);
  });

  it('opens a claim, its history or receipt only under the person it belongs to — another person’s id is “not there”', async () => {
    await setLimit(20000, 'YEAR');
    const c = await recordWithFiles(hana, 't-ann', {}, [RECEIPT]);
    const fileId = c.body.receipts[0].id as string;
    expect((await hana.call('GET', `/api/medical-claims/staff/t-bob/claims/${c.body.id}/history`)).status).toBe(404);
    expect((await openFile(hana, `/api/medical-claims/staff/t-bob/claims/${c.body.id}/files/${fileId}`)).status).toBe(404);
    expect((await hana.call('PATCH', `/api/medical-claims/staff/t-bob/claims/${c.body.id}`, { ...claimBody(), version: 1 })).status).toBe(404);
    expect((await hana.call('DELETE', `/api/medical-claims/staff/t-bob/claims/${c.body.id}?version=1`)).status).toBe(404);
    expect((await hana.call('POST', `/api/medical-claims/staff/t-bob/claims/${c.body.id}/paid`, { paidOn: TODAY, reference: '', version: 1 })).status).toBe(404);
    // Under Ann it opens for HR.
    expect((await openFile(hana, `/api/medical-claims/staff/t-ann/claims/${c.body.id}/files/${fileId}`)).status).toBe(200);
  });

  it('writes HR’s reads of the list, a record, the own limit, the history and a receipt to the access log as Medical claims', async () => {
    await setLimit(20000, 'YEAR');
    const c = await recordWithFiles(hana, 't-ann', {}, [RECEIPT]);
    resetAccessDedupe();
    await hana.call('GET', '/api/medical-claims?status=ALL');
    await hana.call('GET', '/api/medical-claims/staff/t-ann');
    await hana.call('GET', `/api/medical-claims/staff/t-ann/claims/${c.body.id}/history`);
    await openFile(hana, `/api/medical-claims/staff/t-ann/claims/${c.body.id}/files/${c.body.receipts[0].id}`);
    await vi.waitFor(async () => {
      const rows = await db.select().from(sensitiveAccessLogs);
      expect(rows.length).toBeGreaterThanOrEqual(4);
      expect(rows.every(r => r.area === 'MEDICAL' && r.userId === 'u-hana')).toBe(true);
      expect(rows.filter(r => r.subjectTeacherId === 't-ann').length).toBeGreaterThanOrEqual(3);
    });
    // The own limit's read, for the staff record's Edit, is logged too — Ada's, about Bob.
    await ada.call('GET', '/api/medical-claims/staff/t-bob/limit');
    await vi.waitFor(async () => {
      const rows = await db.select().from(sensitiveAccessLogs).where(eq(sensitiveAccessLogs.userId, 'u-ada'));
      expect(rows.map(r => [r.area, r.subjectTeacherId])).toEqual([['MEDICAL', 't-bob']]);
    });
  });
});

describe('Medical claims — for HR only: the staff app gets nothing of them (BR-MED-31, 34 to 36; AC-MED-15, 20, 25, 26, 28)', () => {
  it('answers the old staff-app addresses for one’s own claims and receipts “not found” — for Ann, HR and an admin alike — and sends nothing of them', async () => {
    await setLimit(20000, 'YEAR');
    const c = await recordWithFiles(hana, 't-ann', { clinic: 'Klinik Pakar Kulit' }, [RECEIPT]);
    for (const who of [ann, hana, ada]) {
      const mine = await who.call('GET', '/api/teachers/t-ann/medical-claims');
      expect(mine.status).toBe(404);
      expect(JSON.stringify(mine.body)).not.toContain('Kulit');
      expect((await openFile(who, `/api/teachers/t-ann/medical-claims/${c.body.id}/files/${c.body.receipts[0].id}`)).status).toBe(404);
    }
    // Nor HR's routes about herself: her claims, her own limit, what is left.
    for (const url of ['/api/medical-claims/staff/t-ann', '/api/medical-claims/staff/t-ann/limit', `/api/medical-claims/staff/t-ann/room?visitDate=${day('08-01')}`]) {
      expect((await ann.call('GET', url)).status, url).toBe(403);
    }
  });

  it('tells nobody when a claim is recorded, edited, paid, marked not paid or deleted — Ann included (AC-MED-3, 11, 26)', async () => {
    await setLimit(10000, 'YEAR');
    const c = await record(hana, 't-ann', { amountSen: 12000 });
    const url = `/api/medical-claims/staff/t-ann/claims/${c.body.id}`;
    expect((await hana.call('PATCH', url, { ...claimBody({ amountSen: 9000 }), version: 1 })).status).toBe(200);
    expect((await hana.call('POST', `${url}/paid`, { paidOn: TODAY, reference: 'TRX123', version: 2 })).status).toBe(200);
    expect((await hana.call('POST', `${url}/not-paid`, { reason: 'Wrong account', version: 3 })).status).toBe(200);
    expect((await hana.call('DELETE', `${url}?version=4`)).status).toBe(200);
    // Bells used to go after the commit: give one the time it took.
    await new Promise(r => setTimeout(r, 300));
    expect(await bells()).toEqual([]);
  });

  it('hides “claim recorded” and “claim paid” bells still stored from Ann’s list and unread count, and lists neither in her notification settings (BR-MED-36; AC-MED-25)', async () => {
    const at = new Date();
    await db.insert(notifications).values([
      { id: 'n-rec', userId: 'u-ann', kind: 'MEDICAL_CLAIM_RECORDED', title: 'Medical claim recorded', body: null, link: '/teachers/t-ann', createdAt: at, readAt: null },
      { id: 'n-paid', userId: 'u-ann', kind: 'MEDICAL_CLAIM_PAID', title: 'Medical claim paid', body: null, link: '/teachers/t-ann', createdAt: at, readAt: at },
      { id: 'n-pts', userId: 'u-ann', kind: 'MY_POINTS', title: 'Points', body: null, link: '/teachers/t-ann', createdAt: at, readAt: null },
    ] as never);
    const list = await ann.call('GET', '/api/notifications');
    expect([list.body.items.map((n: { id: string }) => n.id), list.body.unread]).toEqual([['n-pts'], 1]);
    const settings = await ann.call('GET', '/api/notifications/settings');
    expect(settings.status).toBe(200);
    expect(JSON.stringify(settings.body)).not.toMatch(/MEDICAL/);
  });

  it('gives every signed-in person the school’s limit for the Benefits card — no amount while none is saved, a change at once, signed out refused (AC-MED-20)', async () => {
    expect((await ann.call('GET', '/api/medical-claims/benefit')).body).toEqual({ limit: null });
    await setLimit(20000, 'QUARTER');
    for (const who of [ann, sam, fiona, nora, hana]) {
      expect((await who.call('GET', '/api/medical-claims/benefit')).body).toEqual({ limit: { amountSen: 20000, period: 'QUARTER' } });
    }
    await setLimit(100000, 'YEAR');
    expect((await ann.call('GET', '/api/medical-claims/benefit')).body).toEqual({ limit: { amountSen: 100000, period: 'YEAR' } });
    expect((await anonymous(server.base).call('GET', '/api/medical-claims/benefit')).status).toBe(401);
  });

  it('shows Bob and Ann the school’s limit on the Benefits card even with own limits of RM 500 and RM 0 — never their own, a claim or what is left (AC-MED-28)', async () => {
    await setLimit(20000, 'QUARTER');
    expect((await setOwn(hana, 't-bob', 50000)).status).toBe(200);
    expect((await setOwn(hana, 't-ann', 0)).status).toBe(200);
    await record(hana, 't-ann', { amountSen: 4000 });
    for (const who of [bob, ann]) {
      const card = await who.call('GET', '/api/medical-claims/benefit');
      expect(card.body).toEqual({ limit: { amountSen: 20000, period: 'QUARTER' } });
    }
    // HR takes Bob's own limit away: his card doesn't change.
    await setOwn(hana, 't-bob', null);
    expect((await bob.call('GET', '/api/medical-claims/benefit')).body).toEqual({ limit: { amountSen: 20000, period: 'QUARTER' } });
  });
});

describe('Medical claims — the person’s own Medical benefit card: their limit, used and left (ADR 0065)', () => {
  const card = (who: Caller, teacherId = 't-ann') => who.call('GET', `/api/teachers/${teacherId}/medical-benefit`);
  const YEAR = TODAY.slice(0, 4);

  it('gives Ann her limit, what she has used and what is left this period — her own limit once set, else the school’s — and nothing while no limit is saved', async () => {
    expect((await card(ann)).body).toEqual({ benefit: null });
    await setLimit(20000, 'YEAR');
    await record(hana, 't-ann', { visitDate: TODAY, amountSen: 4000 });
    await record(hana, 't-ann', { visitDate: day('03-10'), amountSen: 9000 }); // last year: another period
    await record(hana, 't-bob', { visitDate: TODAY, amountSen: 7000 }); // someone else's
    expect((await card(ann)).body.benefit).toMatchObject({ period: 'YEAR', from: `${YEAR}-01-01`, to: `${YEAR}-12-31`, limitSen: 20000, usedSen: 4000, leftSen: 16000 });
    expect(await setOwn(hana, 't-ann', 50000)).toMatchObject({ status: 200 });
    expect((await card(ann)).body.benefit).toMatchObject({ limitSen: 50000, usedSen: 4000, leftSen: 46000 });
    // Totals only: no claim, clinic or note goes to the phone.
    expect(JSON.stringify((await card(ann)).body)).not.toMatch(/Klinik|clinic|note|claimId/i);
  });

  it('refuses Ann’s card to anyone but Ann — her team lead, HR with pay, an admin, a colleague — with 403, and 401 signed out', async () => {
    await setLimit(20000, 'YEAR');
    for (const [name, who] of [['lena', lena], ['hana', hana], ['ada', ada], ['bob', bob], ['nora', nora]] as const) {
      const r = await card(who);
      expect([name, r.status]).toEqual([name, 403]);
      expect(r.body).not.toHaveProperty('benefit');
    }
    expect((await anonymous(server.base).call('GET', '/api/teachers/t-ann/medical-benefit')).status).toBe(401);
    expect((await card(ann)).status).toBe(200);
  });
});

describe('Medical claims — the own limit is saved with the staff record (BR-MED-37; AC-MED-27; ADR 0061)', () => {
  it('saves a holder’s own limit for Ann with the rest of her record in one save, with one history line — an unchanged limit writes none', async () => {
    await setLimit(20000, 'YEAR');
    expect((await hana.call('GET', '/api/medical-claims/staff/t-ann/limit')).body).toEqual({ schoolLimit: { amountSen: 20000, period: 'YEAR' }, ownLimitSen: null });
    const saved = await saveRecord(hana, 't-ann', { phone: '012-345 6789', medicalOwnLimitSen: 15000 });
    expect(saved.status).toBe(200);
    expect(await phoneOf('t-ann')).toBe('012-345 6789');
    expect(await ownLimits()).toEqual([{ teacherId: 't-ann', amountSen: 15000 }]);
    expect((await hana.call('GET', '/api/medical-claims/staff/t-ann/limit')).body).toEqual({ schoolLimit: { amountSen: 20000, period: 'YEAR' }, ownLimitSen: 15000 });
    const [line] = await ownLimitLines('t-ann');
    expect(line).toMatchObject({ kind: 'OWN_LIMIT', before: null, after: { amountSen: 15000 }, byName: 'Hana Hassan' });
    // The same limit sent again with the page's next save: no second line.
    expect((await saveRecord(hana, 't-ann', { phone: '012-345 6789', medicalOwnLimitSen: 15000 })).status).toBe(200);
    expect(await ownLimitLines('t-ann')).toHaveLength(1);
    // Cleared: back to the school's, one more line.
    expect((await setOwn(hana, 't-ann', null)).status).toBe(200);
    expect(await ownLimits()).toEqual([]);
    expect((await ownLimitLines('t-ann')).map(l => [l.before, l.after])).toContainEqual([{ amountSen: 15000 }, null]);
    // A team lead with pay sets it for her own team.
    expect((await setOwn(lena, 't-ann', 3000)).status).toBe(200);
    expect(await ownLimits()).toEqual([{ teacherId: 't-ann', amountSen: 3000 }]);
    // Never sent: nothing about the limit changes.
    expect((await saveRecord(hana, 't-ann', { phone: '012-345 0000' })).status).toBe(200);
    expect(await ownLimits()).toEqual([{ teacherId: 't-ann', amountSen: 3000 }]);
  });

  it('refuses the own limit from HR without pay and from a team lead outside her team — even re-sending what is saved — and writes nothing of the save (AC-MED-27)', async () => {
    await setLimit(20000, 'YEAR');
    const before = await phoneOf('t-ann');
    for (const value of [15000, null]) {
      const r = await saveRecord(nora, 't-ann', { phone: '019-999 9999', medicalOwnLimitSen: value });
      expect([r.status, r.body.message], String(value)).toEqual([403, 'Pay isn’t part of your access.']);
    }
    expect((await saveRecord(lena, 't-bob', { medicalOwnLimitSen: 15000 })).status).toBe(403);
    expect((await saveRecord(fiona, 't-ann', { medicalOwnLimitSen: 15000 })).status).toBe(403);
    expect(await phoneOf('t-ann')).toBe(before);
    expect(await ownLimits()).toEqual([]);
    expect((await db.select().from(medicalClaimHistory)).map(h => h.kind)).toEqual(['SCHOOL_LIMIT']);
    // Without the field, the rest of her page saves.
    expect((await saveRecord(nora, 't-ann', { phone: '019-999 9999' })).status).toBe(200);
    expect(await phoneOf('t-ann')).toBe('019-999 9999');
  });

  it('refuses an own limit below RM 0, above RM 99,999.99 or not in whole sen — with the reason — and saves nothing of the record', async () => {
    const before = await phoneOf('t-bob');
    for (const value of [-1, 10_000_000, 15.5]) {
      const r = await saveRecord(hana, 't-bob', { phone: '011-000 0000', medicalOwnLimitSen: value });
      expect([r.status, r.body.message], String(value)).toEqual([400, 'Enter a limit between RM 0.00 and RM 99,999.99.']);
    }
    expect(await phoneOf('t-bob')).toBe(before);
    expect(await ownLimits()).toEqual([]);
  });

  it('answers “Teacher not found” and writes no limit or history line when the person is removed while the save waits', async () => {
    await db.insert(teachers).values(person('t-gone', 'Gina Gone') as never);
    let saving!: Promise<{ status: number; body: any }>;
    await db.transaction(async tx => {
      // Someone removing her record holds her row; the save waits for it, then finds no one.
      await tx.execute(sql`SELECT \`id\` FROM \`Teacher\` WHERE \`id\` = 't-gone' FOR UPDATE`);
      saving = setOwn(hana, 't-gone', 5000);
      await waitingOrDone(saving);
      await tx.delete(teachers).where(eq(teachers.id, 't-gone'));
    });
    const r = await saving;
    expect([r.status, r.body.message]).toEqual([404, 'Teacher not found']);
    expect(await ownLimits()).toEqual([]);
    expect(await ownLimitLines('t-gone')).toEqual([]);
  });
});

describe('Medical claims — paying, changing and deleting (BR-MED-16 to 19; AC-MED-9 to 11, 14)', () => {
  it('marks a claim paid on a day from the visit to today — refusing a day before the visit — and not paid again with a reason', async () => {
    await setLimit(20000, 'YEAR');
    const c = await record(hana, 't-ann', { visitDate: day('03-10') });
    const early = await hana.call('POST', `/api/medical-claims/staff/t-ann/claims/${c.body.id}/paid`, { paidOn: day('03-09'), reference: '', version: 1 });
    expect([early.status, early.body.message]).toEqual([400, 'The date paid can’t be before the visit date.']);
    const paid = await hana.call('POST', `/api/medical-claims/staff/t-ann/claims/${c.body.id}/paid`, { paidOn: day('03-10'), reference: 'BANK-1', version: 1 });
    expect([paid.status, paid.body.status, paid.body.paidOn, paid.body.paidReference, paid.body.version]).toEqual([200, 'PAID', day('03-10'), 'BANK-1', 2]);
    const notPaid = await hana.call('POST', `/api/medical-claims/staff/t-ann/claims/${c.body.id}/not-paid`, { reason: 'Wrong account', version: 2 });
    expect([notPaid.status, notPaid.body.status, notPaid.body.paidOn]).toEqual([200, 'TO_PAY', null]);
    const again = await hana.call('POST', `/api/medical-claims/staff/t-ann/claims/${c.body.id}/not-paid`, { reason: 'x', version: 3 });
    expect([again.status, again.body.code]).toEqual([409, 'CLAIM_NOT_PAID']);
    const history = await hana.call('GET', `/api/medical-claims/staff/t-ann/claims/${c.body.id}/history`);
    expect(history.body.map((h: { kind: string }) => h.kind)).toEqual(['NOT_PAID', 'PAID', 'RECORDED']);
    expect(history.body[0]).toMatchObject({ byName: 'Hana Hassan', reason: 'Wrong account' });
    expect(JSON.stringify(history.body)).not.toContain('u-hana');
  });

  it('refuses editing or deleting a paid claim, an edit or delete of an older copy, and a delete without its version', async () => {
    await setLimit(20000, 'YEAR');
    const c = await record(hana, 't-ann');
    const url = `/api/medical-claims/staff/t-ann/claims/${c.body.id}`;
    const stale = await hana.call('PATCH', url, { ...claimBody({ amountSen: 5000 }), version: 9 });
    expect([stale.status, stale.body.code]).toEqual([409, 'CLAIM_CHANGED']);
    expect([(await hana.call('DELETE', `${url}?version=9`)).body.code]).toEqual(['CLAIM_CHANGED']);
    const noVersion = await hana.call('DELETE', url);
    expect([noVersion.status, noVersion.body.message]).toEqual([400, 'Close this claim to see the latest, then try again.']);
    const edited = await hana.call('PATCH', url, { ...claimBody({ amountSen: 5000 }), version: 1 });
    expect([edited.status, edited.body.amountSen, edited.body.approvedSen, edited.body.version]).toEqual([200, 5000, 5000, 2]);
    await hana.call('POST', `${url}/paid`, { paidOn: TODAY, reference: '', version: 2 });
    const editPaid = await hana.call('PATCH', url, { ...claimBody(), version: 3 });
    expect([editPaid.status, editPaid.body.code, editPaid.body.message]).toEqual([409, 'CLAIM_PAID', 'A paid claim can’t change. Mark it as not paid first.']);
    expect((await hana.call('DELETE', `${url}?version=3`)).body.code).toBe('CLAIM_PAID');
    await hana.call('POST', `${url}/not-paid`, { reason: 'Undo', version: 3 });
    expect((await hana.call('DELETE', `${url}?version=4`)).body).toEqual({ ok: true });
    expect(await claimRow(c.body.id)).toBeUndefined();
    // History outlives the claim.
    expect((await db.select().from(medicalClaimHistory).where(eq(medicalClaimHistory.claimId, c.body.id))).map(h => h.kind).sort())
      .toEqual(['DELETED', 'EDITED', 'NOT_PAID', 'PAID', 'RECORDED']);
  });

  it('keeps receipts private: stored outside the public folder, served by claim and file id with no extension in the address', async () => {
    await setLimit(20000, 'YEAR');
    const c = await recordWithFiles(hana, 't-ann', {}, [RECEIPT, LETTER]);
    expect(c.status, JSON.stringify(c.body)).toBe(201);
    expect(c.body.receipts.map((r: { kind: string; name: string }) => [r.kind, r.name])).toEqual([['image', 'receipt.png'], ['pdf', 'mc.pdf']]);
    for (const r of c.body.receipts as { id: string }[]) expect(r.id).not.toMatch(/\./);
    expect(path.resolve(MEDICAL_CLAIM_FILES_DIR).startsWith(path.resolve(process.env.PRIVATE_UPLOAD_ROOT!))).toBe(true);
    const res = await openFile(hana, `/api/medical-claims/staff/t-ann/claims/${c.body.id}/files/${c.body.receipts[0].id}`);
    expect(res.status).toBe(200);
    expect(Buffer.from(await res.arrayBuffer()).equals(PNG)).toBe(true);
    const four = await recordWithFiles(hana, 't-ann', { visitDate: day('03-12') }, [RECEIPT, RECEIPT, RECEIPT, LETTER]);
    expect(four.status).toBe(400);
  });
});

describe('Medical claims — a retry of the same Record send (BR-MED-33; AC-MED-24)', () => {
  const KEY = 'key-0001-abcdef';

  it('answers a retry with the same details and receipts with the claim it saved — no second claim, history line or file, and nobody told', async () => {
    await setLimit(20000, 'YEAR');
    const first = await recordWithFiles(hana, 't-ann', { createKey: KEY }, [RECEIPT]);
    expect(first.status).toBe(201);
    const files = filesOnDisk();
    const retry = await recordWithFiles(hana, 't-ann', { createKey: KEY }, [RECEIPT]);
    expect([retry.status, retry.body.id]).toEqual([200, first.body.id]);
    expect(await db.select().from(medicalClaims)).toHaveLength(1);
    expect(await db.select().from(medicalClaimHistory).where(eq(medicalClaimHistory.claimId, first.body.id))).toHaveLength(1);
    expect(await bells()).toEqual([]);
    await vi.waitFor(() => expect(filesOnDisk()).toBe(files));
  });

  it('refuses a retry that differs — another amount or another receipt — with the claim as saved, and changes nothing', async () => {
    await setLimit(20000, 'YEAR');
    const first = await recordWithFiles(hana, 't-ann', { createKey: KEY }, [RECEIPT]);
    for (const [body, files] of [[{ createKey: KEY, amountSen: 9000 }, [RECEIPT]], [{ createKey: KEY }, [LETTER]], [{ createKey: KEY }, []]] as const) {
      const r = await recordWithFiles(hana, 't-ann', body, [...files]);
      expect([r.status, r.body.code, r.body.claim?.id], JSON.stringify(body)).toEqual([409, 'CLAIM_ALREADY_RECORDED', first.body.id]);
      expect(r.body.message).toBe('This claim was already recorded as RM 80.00. Use Edit to change it.');
    }
    expect((await claimRow(first.body.id)).amountSen).toBe(8000);
    expect(await db.select().from(medicalClaimFiles)).toHaveLength(1);
  });

  it('refuses the same key for another person — one after the other or at the same moment — never a server error', async () => {
    await setLimit(20000, 'YEAR');
    await record(hana, 't-ann', { createKey: KEY });
    const other = await record(hana, 't-bob', { createKey: KEY });
    expect([other.status, other.body.code]).toEqual([409, 'CLAIM_KEY_USED']);
    const both = await Promise.all([record(hana, 't-ann', { createKey: 'key-0002-abcdef' }), record(ada, 't-bob', { createKey: 'key-0002-abcdef' })]);
    expect(both.map(r => r.status).sort()).toEqual([201, 409]);
    expect(both.find(r => r.status === 409)!.body.code).toBe('CLAIM_KEY_USED');
    // A new key is a new claim: filling the form again on purpose records a second one.
    expect((await record(hana, 't-ann', { createKey: 'key-0003-abcdef' })).status).toBe(201);
  });
});

describe('Medical claims — HR’s list and its filters (BR-MED-24, 29; AC-MED-20, 22)', () => {
  it('shows To pay first by default, filters by several people, drops ids it can’t use and says which it applied', async () => {
    await setLimit(10000, 'YEAR');
    await record(hana, 't-ann', { amountSen: 8000 });
    await record(hana, 't-bob', { amountSen: 3000, visitDate: day('04-01') });
    const ann0 = await record(hana, 't-ann', { amountSen: 9000, visitDate: day('05-01') }); // RM 20 left → 2000
    await hana.call('POST', `/api/medical-claims/staff/t-ann/claims/${ann0.body.id}/paid`, { paidOn: TODAY, reference: '', version: 1 });
    const toPay = await hana.call('GET', '/api/medical-claims');
    expect([toPay.body.applied.status, toPay.body.claims.length, toPay.body.totals]).toEqual(['TO_PAY', 2, { claimedSen: 11000, approvedSen: 11000, toPaySen: 11000 }]);
    const long = 'x'.repeat(41);
    const picked = await hana.call('GET', `/api/medical-claims?status=ALL&teacherId=t-ann,t-nobody&teacherId=${long}`);
    expect(picked.body.applied.teacherIds).toEqual(['t-ann']);
    expect(picked.body.claims.map((c: { teacherId: string }) => c.teacherId)).toEqual(['t-ann', 't-ann']);
    expect(picked.body.periods).toEqual([{ key: LAST_YEAR, label: LAST_YEAR }]);
    const many = Array.from({ length: 205 }, (_, i) => `teacherId=x${i}`).join('&');
    expect((await hana.call('GET', `/api/medical-claims?status=ALL&${many}&teacherId=t-bob`)).body.claims).toHaveLength(3);
  });

  it('offers current staff and leavers marked, each saying whether they have a claim', async () => {
    await setLimit(20000, 'YEAR');
    await record(hana, 't-lea', { visitDate: day('06-01') });
    const staff = (await hana.call('GET', '/api/medical-claims/staff')).body as { id: string; current: boolean; hasClaims: boolean; lastWorkingDay: string | null }[];
    const lea = staff.find(p => p.id === 't-lea')!;
    expect(lea).toMatchObject({ current: false, hasClaims: true, lastWorkingDay: `${LAST_YEAR}-06-30` });
    expect(staff.find(p => p.id === 't-ann')).toMatchObject({ current: true, hasClaims: false });
  });
});

describe('Medical claims — the school’s limit lives only behind its own page (BR-MED-1, 21; AC-MED-1)', () => {
  it('keeps the limit out of everyone’s settings, refuses writing it there, and refuses a limit of RM 0 or no period', async () => {
    await setLimit(20000, 'QUARTER');
    const settings = await ann.call('GET', '/api/settings');
    expect(JSON.stringify(settings.body)).not.toContain(MEDICAL_CLAIM_LIMIT_SETTING);
    const adminSettings = await ada.call('GET', '/api/settings');
    expect(JSON.stringify(adminSettings.body)).not.toContain(MEDICAL_CLAIM_LIMIT_SETTING);
    const write = await ada.call('PATCH', `/api/settings/${MEDICAL_CLAIM_LIMIT_SETTING}`, { value: { amountSen: 1, period: 'YEAR' } });
    expect([write.status, write.body.message]).toEqual([409, 'This page is out of date. Reload it and try again.']);
    expect((await setLimit(0, 'YEAR')).status).toBe(400);
    expect((await hana.call('PUT', '/api/medical-claims/settings', { amountSen: 100 })).status).toBe(400);
    expect((await hana.call('GET', '/api/medical-claims/settings')).body.limit).toEqual({ amountSen: 20000, period: 'QUARTER' });
    expect((await db.select().from(medicalClaimHistory)).map(h => h.kind)).toEqual(['SCHOOL_LIMIT']);
  });
});
