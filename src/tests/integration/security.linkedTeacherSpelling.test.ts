import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoles, authRoleViews, careerRecords, medicalClaims, notifications, pointsTransactions, positions,
  teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PERSONA_PASSWORD, PERSONAS, personaRows } from '../fixtures/personas.js';

// A sign-in's staff link must be the stored teacher id (ADR 0093). MySQL compares teacher ids without regard to case or
// trailing spaces, so a link saved as "T-HANA" or "t-hana " still joins to Hana's record — while every "is it your own?"
// check compares strings and says no. So an admin's link (PATCH /api/auth/users/:id/teacher) is saved as the record spells
// its id, or refused when no record has it; and whatever spelling a link row already holds, the signed-in person is
// treated as the record's own id, so they still can't grant themselves points or record their own medical claim.
// Over real HTTP and the real login.

const NOW = new Date('2026-01-01T00:00:00Z');
const GONE = { status: 404, body: { message: 'This staff member is no longer there.' } };
const HANA = 't-hana';
const ADA = 't-ada';

let server: LiveServer;
let admin: Caller, hr: Caller;

/** The link as the User row holds it, byte for byte. */
const linkOf = async (userId: string) => (await db.select({ teacherId: users.teacherId }).from(users).where(eq(users.id, userId)))[0]?.teacherId;
const answer = (r: { status: number; body: unknown }) => ({ status: r.status, body: r.body });
const link = (userId: string, teacherId: string | null) => admin.call('PATCH', `/api/auth/users/${userId}/teacher`, { teacherId });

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
  server = await startLiveServer();
  admin = await signIn(server.base, PERSONAS.admin.email, PERSONA_PASSWORD);
  hr = await signIn(server.base, PERSONAS.hr.email, PERSONA_PASSWORD);
}, 120_000);
beforeEach(async () => {
  await resetTables(pointsTransactions, notifications, medicalClaims);
  await db.update(users).set({ teacherId: HANA }).where(eq(users.id, PERSONAS.hr.id));
  await db.update(users).set({ teacherId: ADA }).where(eq(users.id, PERSONAS.admin.id));
});
afterAll(async () => {
  await server?.close();
  await pool.end();
});

describe('A sign-in’s staff link — only the stored teacher id (ADR 0093)', () => {
  it('saves a staff link typed in capitals or with a trailing space as the record’s own id — or refuses it as no longer there — never as typed', async () => {
    const got: string[] = [];
    for (const spelled of [HANA.toUpperCase(), `${HANA} `]) {
      await db.update(users).set({ teacherId: null }).where(eq(users.id, PERSONAS.hr.id));
      const r = answer(await link(PERSONAS.hr.id, spelled));
      const saved = await linkOf(PERSONAS.hr.id);
      const ok = (r.status === 200 && saved === HANA) || (JSON.stringify(r) === JSON.stringify(GONE) && saved === null);
      if (!ok) got.push(`"${spelled}": ${r.status} ${JSON.stringify(r.body).slice(0, 80)}, saved as ${JSON.stringify(saved)}`);
    }
    expect(got).toEqual([]);
  });

  it('answers “This staff member is no longer there.” (404) for a link to a staff id no record has, and leaves the link as it was', async () => {
    expect(answer(await link(PERSONAS.hr.id, 't-nobody'))).toEqual(GONE);
    expect(await linkOf(PERSONAS.hr.id)).toBe(HANA);
  });

  it('still refuses an admin granting themselves points, and HR recording their own medical claim, when their link row holds another spelling of their id — and writes nothing', async () => {
    // Saved before links were checked: the row's spelling differs from the record's, but MySQL still joins them.
    await db.update(users).set({ teacherId: ADA.toUpperCase() }).where(eq(users.id, PERSONAS.admin.id));
    await db.update(users).set({ teacherId: `${HANA} ` }).where(eq(users.id, PERSONAS.hr.id));
    expect(answer(await admin.call('POST', `/api/teachers/${ADA}/points/grant`, { amount: 10, label: 'Great week' })))
      .toEqual({ status: 403, body: { message: 'You can’t change your own happiness points.' } });
    const claim = await hr.call('POST', `/api/medical-claims/staff/${HANA}/claims`, { visitDate: '2026-01-02', clinic: 'Klinik Mesra', amountSen: 8000, note: '' });
    expect([claim.status, (claim.body as { message?: string }).message]).toEqual([403, 'You can’t record or change your own medical claims.']);
    expect(await db.select().from(pointsTransactions)).toEqual([]);
    expect(await db.select().from(medicalClaims)).toEqual([]);
  });
});
