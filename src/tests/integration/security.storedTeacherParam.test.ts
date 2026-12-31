import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoles, authRoleViews, careerRecords, medicalClaims, notifications, pointsTransactions, positions,
  teacherQualificationTiers, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { resetTables } from './testDb.js';
import { anonymous, signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { OWNER_TEACHER_ID, PERSONA_PASSWORD, PERSONAS, personaRows } from '../fixtures/personas.js';

// A teacher id in the address must be the stored id (ADR 0093). Teacher ids are compared by the database without regard
// to case or trailing spaces, so "T-HANA" or "t-hana " finds Hana's own record while every "is it your own?" check in
// the code says no — which let HR and admins act on their own points, pay incentives, medical claims and position. One
// check straight after sign-in answers 404 "This staff member is no longer there." for any spelling but the stored one,
// before any gate or handler runs; the stored spelling behaves as before; a signed-out caller still gets 401, never a
// hint of which ids exist. Over real HTTP and the real login.

const NOW = new Date('2026-01-01T00:00:00Z');
const GONE = { status: 404, body: { message: 'This staff member is no longer there.' } };
const HANA = 't-hana';
const ADA = 't-ada';

let server: LiveServer;
let admin: Caller, hr: Caller;

beforeAll(async () => {
  await resetTables(userAuthRoles, users, careerRecords, teachers, positions, authRoleViews, authRoleModules, authRoles);
  const rows = await personaRows();
  await db.insert(authRoles).values(rows.authRoles);
  await db.insert(authRoleModules).values(rows.authRoleModules);
  await db.insert(authRoleViews).values(rows.authRoleViews);
  await db.insert(positions).values(rows.positions);
  await db.insert(teachers).values(rows.teachers);
  // HR (whole-school, with pay) and the Admin each have a staff record of their own.
  await db.insert(teachers).values([
    { id: HANA, name: 'Hana HR', color: '#7c3aed', positionId: 'P-PLAIN', createdAt: NOW, updatedAt: NOW },
    { id: ADA, name: 'Ada Admin', color: '#2563eb', positionId: 'P-PLAIN', createdAt: NOW, updatedAt: NOW },
  ]);
  await db.insert(users).values(rows.users);
  await db.update(users).set({ teacherId: HANA }).where(eq(users.id, PERSONAS.hr.id));
  await db.update(users).set({ teacherId: ADA }).where(eq(users.id, PERSONAS.admin.id));
  server = await startLiveServer();
  admin = await signIn(server.base, PERSONAS.admin.email, PERSONA_PASSWORD);
  hr = await signIn(server.base, PERSONAS.hr.email, PERSONA_PASSWORD);
}, 120_000);
beforeEach(async () => {
  await resetTables(pointsTransactions, notifications, teacherQualificationTiers, medicalClaims);
  for (const id of [HANA, ADA]) await db.update(teachers).set({ phone: null }).where(eq(teachers.id, id));
});
afterAll(async () => {
  await server?.close();
  await pool.end();
});

const at = (spelled: string) => encodeURIComponent(spelled);
const answer = (r: { status: number; body: unknown }) => ({ status: r.status, body: r.body });
/** The ways in: one representative route each for points, pay incentives, medical claims and the staff record. */
const WAYS: { what: string; who: () => Caller; own: string; send: (who: Caller, spelled: string) => ReturnType<Caller['call']> }[] = [
  { what: 'an admin granting points', who: () => admin, own: ADA,
    send: (who, id) => who.call('POST', `/api/teachers/${at(id)}/points/grant`, { amount: 10, label: 'Great week' }) },
  { what: 'HR with pay setting a tier', who: () => hr, own: HANA,
    send: (who, id) => who.call('PUT', `/api/teachers/${at(id)}/pay-incentives/tier`, { tierId: null }) },
  { what: 'HR with pay recording a medical claim', who: () => hr, own: HANA,
    send: (who, id) => who.call('POST', `/api/medical-claims/staff/${at(id)}/claims`, { visitDate: '2026-01-02', clinic: 'Klinik Mesra', amountSen: 8000, note: '' }) },
  { what: 'HR with pay saving a staff record', who: () => hr, own: HANA,
    send: (who, id) => who.call('PUT', `/api/planner/teachers/${at(id)}`, { phone: '012-000 0000' }) },
];

describe('A teacher id in the address — only the stored spelling (ADR 0093)', () => {
  it('answers “This staff member is no longer there.” (404) when HR or an admin spell their own id in capitals or with a trailing space — on points, pay incentives, medical claims and the staff record — and nothing is written', async () => {
    const got: string[] = [];
    for (const way of WAYS) {
      for (const spelled of [way.own.toUpperCase(), `${way.own} `]) {
        const r = answer(await way.send(way.who(), spelled));
        if (JSON.stringify(r) !== JSON.stringify(GONE)) got.push(`${way.what} as "${spelled}": ${r.status} ${JSON.stringify(r.body).slice(0, 100)}`);
      }
    }
    expect(got).toEqual([]);
    expect(await db.select().from(pointsTransactions)).toEqual([]);
    expect(await db.select().from(teacherQualificationTiers)).toEqual([]);
    expect(await db.select().from(medicalClaims)).toEqual([]);
    const phones = await db.select({ phone: teachers.phone }).from(teachers).where(eq(teachers.id, HANA));
    expect(phones).toEqual([{ phone: null }]);
  });

  it('answers the same 404 for a colleague’s id spelled in capitals — and works as before with the stored spelling', async () => {
    expect(answer(await hr.call('PUT', `/api/planner/teachers/${at(OWNER_TEACHER_ID.toUpperCase())}`, { phone: '012-111 1111' }))).toEqual(GONE);
    const stored = await hr.call('PUT', `/api/planner/teachers/${OWNER_TEACHER_ID}`, { phone: '012-111 1111' });
    expect(stored.status, JSON.stringify(stored.body)).toBe(200);
    const granted = await admin.call('POST', `/api/teachers/${OWNER_TEACHER_ID}/points/grant`, { amount: 10, label: 'Great week' });
    expect(granted.status, JSON.stringify(granted.body)).toBe(201);
    // Their own, spelled as stored: still the own-record refusal, not "no longer there".
    expect(answer(await admin.call('POST', `/api/teachers/${ADA}/points/grant`, { amount: 10, label: 'Great week' })))
      .toEqual({ status: 403, body: { message: 'You can’t change your own happiness points.' } });
    expect((await admin.call('GET', `/api/teachers/${ADA}/pay-incentives`)).status).toBe(200);
  });

  it('still tells a signed-out caller to sign in (401) for any spelling — never which staff ids exist', async () => {
    const nobody = anonymous(server.base);
    for (const path of [`/api/teachers/${at('T-HANA')}/points/transactions`, `/api/teachers/${at('t-hana ')}/pay-incentives`, '/api/teachers/T-NOBODY/points/transactions']) {
      expect((await nobody.call('GET', path)).status, path).toBe(401);
    }
    expect((await nobody.call('PUT', `/api/planner/teachers/${at('T-HANA')}`, { phone: '1' })).status).toBe(401);
  });
});
