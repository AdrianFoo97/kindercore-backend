import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { authRoleModules, authRoles, authRoleViews, careerRecords, positions, teachers, userAuthRoles, users } from '../../db/schema.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { OWNER_TEACHER_ID, PERSONA_PASSWORD, PERSONAS, personaRows } from '../fixtures/personas.js';

// A position can give an access role (Settings → Positions), so moving a staff record onto a position is a way to give
// that person access. Only an Admin grants access (threat model, invariant I6): HR with pay may move other people, but
// never their own record — or they could put themselves on the Principal's position and get the Principal's access.
// Three routes write a record's position: the staff record (PUT /api/planner/teachers/:id), a new career record
// (POST /api/teachers/:teacherId/career) and an edited one (PUT /api/career/:id) — and deleting the latest career record
// puts them back on the one before it (DELETE /api/career/:id).

const NOW = new Date('2026-01-01T00:00:00Z');
const PLAIN = 'P-PLAIN';
const PRINCIPAL_POSITION = 'P-PRIN';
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
  await db.insert(positions).values({ positionId: PRINCIPAL_POSITION, name: 'Principal', titleWeight: 6, basicSalary: 6000, maxLevel: 5, authRoleId: 'builtin:PRINCIPAL', createdAt: NOW, updatedAt: NOW });
  await db.insert(teachers).values(rows.teachers);
  // HR (whole-school, with pay) and the Admin each have a staff record of their own.
  await db.insert(teachers).values([
    { id: HANA, name: 'Hana HR', color: '#7c3aed', positionId: PLAIN, createdAt: NOW, updatedAt: NOW },
    { id: ADA, name: 'Ada Admin', color: '#2563eb', positionId: PLAIN, createdAt: NOW, updatedAt: NOW },
  ]);
  await db.insert(users).values(rows.users);
  await db.update(users).set({ teacherId: HANA }).where(eq(users.id, PERSONAS.hr.id));
  await db.update(users).set({ teacherId: ADA }).where(eq(users.id, PERSONAS.admin.id));
  server = await startLiveServer();
  admin = await signIn(server.base, PERSONAS.admin.email, PERSONA_PASSWORD);
  hr = await signIn(server.base, PERSONAS.hr.email, PERSONA_PASSWORD);
}, 120_000);

/** Everyone back on the plain position, each with one career record there. */
async function startOver() {
  await resetTables(careerRecords);
  for (const id of [HANA, ADA, OWNER_TEACHER_ID]) await db.update(teachers).set({ positionId: PLAIN, level: 0 }).where(eq(teachers.id, id));
  await db.insert(careerRecords).values([HANA, ADA, OWNER_TEACHER_ID].map(teacherId => (
    { id: `cr-${teacherId}`, teacherId, positionId: PLAIN, level: 0, effectiveDate: NOW, notes: null, createdAt: NOW }
  )));
}
beforeEach(startOver);

afterAll(async () => {
  await server?.close();
  await pool.end();
});

const positionOf = async (teacherId: string) => (await db.select().from(teachers).where(eq(teachers.id, teacherId)))[0].positionId;
const recordsOf = async (teacherId: string) => db.select().from(careerRecords).where(eq(careerRecords.teacherId, teacherId));

/** The three ways to put someone on a position. */
const MOVES: { how: string; move: (who: Caller, teacherId: string, positionId: string) => ReturnType<Caller['call']> }[] = [
  { how: 'the staff record', move: (who, teacherId, positionId) => who.call('PUT', `/api/planner/teachers/${teacherId}`, { positionId }) },
  { how: 'a new career record', move: (who, teacherId, positionId) => who.call('POST', `/api/teachers/${teacherId}/career`, { positionId, level: 0, effectiveDate: '2026-12-01' }) },
  { how: 'an edited career record', move: (who, teacherId, positionId) => who.call('PUT', `/api/career/cr-${teacherId}`, { positionId }) },
];

describe('Moving your own staff record onto a position — only an Admin may (I6)', () => {
  it('refuses HR with pay moving their own staff record onto the Principal’s position, and their position stays as it was', async () => {
    const r = await MOVES[0].move(hr, HANA, PRINCIPAL_POSITION);
    expect(r.status, JSON.stringify(r.body)).toBe(403);
    expect(await positionOf(HANA)).toBe(PLAIN);
  });

  it('refuses HR with pay adding a career record that puts themselves on the Principal’s position — no record added, position unchanged', async () => {
    const r = await MOVES[1].move(hr, HANA, PRINCIPAL_POSITION);
    expect(r.status, JSON.stringify(r.body)).toBe(403);
    expect(await positionOf(HANA)).toBe(PLAIN);
    expect(await recordsOf(HANA)).toHaveLength(1);
  });

  it('refuses HR with pay moving their own record onto the Principal’s position when the address spells their id in capitals or with a trailing space — on the staff record and by a new career record — and nothing changes', async () => {
    // The database compares ids without regard to case, so "T-HANA" finds Hana's row: it is still her own record.
    for (const spelled of [HANA.toUpperCase(), `${HANA} `]) {
      for (const { how, move } of MOVES.slice(0, 2)) {
        const r = await move(hr, encodeURIComponent(spelled), PRINCIPAL_POSITION);
        const said = `${how} as ${JSON.stringify(spelled)}: ${r.status} ${JSON.stringify(r.body)}`;
        // Refused as her own (403) — or, if the address finds no record at all, not found (404). Never saved.
        expect([403, 404], said).toContain(r.status);
        if (r.status === 403) expect(r.body.message, said).toBe('Only an Admin can change your own position.');
        expect(await positionOf(HANA), said).toBe(PLAIN);
        expect(await recordsOf(HANA), said).toHaveLength(1);
      }
    }
  });

  it('refuses HR with pay editing their own career record onto the Principal’s position — the record and their position stay as they were', async () => {
    const r = await MOVES[2].move(hr, HANA, PRINCIPAL_POSITION);
    expect(r.status, JSON.stringify(r.body)).toBe(403);
    expect(await positionOf(HANA)).toBe(PLAIN);
    expect((await recordsOf(HANA))[0].positionId).toBe(PLAIN);
  });

  it('refuses HR with pay deleting their own latest career record when that puts them back on the Principal’s position — the record stays — while someone else’s goes', async () => {
    // An earlier record on the Principal's position, under the latest one on the plain position.
    const EARLIER = new Date('2025-01-01T00:00:00Z');
    for (const teacherId of [HANA, OWNER_TEACHER_ID]) {
      await db.insert(careerRecords).values({ id: `cr-old-${teacherId}`, teacherId, positionId: PRINCIPAL_POSITION, level: 0, effectiveDate: EARLIER, notes: null, createdAt: EARLIER });
    }
    const own = await hr.call('DELETE', `/api/career/cr-${HANA}`);
    expect(own.status, JSON.stringify(own.body)).toBe(403);
    expect(await recordsOf(HANA)).toHaveLength(2);
    expect(await positionOf(HANA)).toBe(PLAIN);

    const other = await hr.call('DELETE', `/api/career/cr-${OWNER_TEACHER_ID}`);
    expect(other.status, JSON.stringify(other.body)).toBe(200);
    expect(await positionOf(OWNER_TEACHER_ID)).toBe(PRINCIPAL_POSITION);
  });

  it('refuses HR with pay re-saving their own latest career step when that would put them back on its Principal position — after an admin moved their record without a new step', async () => {
    // Their latest step is on the Principal's position; an admin later moved the record itself to the plain one.
    await db.update(careerRecords).set({ positionId: PRINCIPAL_POSITION }).where(eq(careerRecords.id, `cr-${HANA}`));
    const moved = await admin.call('PUT', `/api/planner/teachers/${HANA}`, { positionId: PLAIN });
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    expect(await positionOf(HANA)).toBe(PLAIN);

    // Saving the step again re-applies it: only its notes change, but they'd land on the Principal's position.
    const r = await hr.call('PUT', `/api/career/cr-${HANA}`, { notes: 'x' });
    expect(r.status, JSON.stringify(r.body)).toBe(403);
    expect(await positionOf(HANA)).toBe(PLAIN);
    expect((await recordsOf(HANA))[0].notes).toBeNull();
  });

  it('still lets HR with pay edit an older career step of their own when that doesn’t change where they are', async () => {
    const EARLIER = new Date('2025-01-01T00:00:00Z');
    await db.insert(careerRecords).values({ id: `cr-old-${HANA}`, teacherId: HANA, positionId: PLAIN, level: 0, effectiveDate: EARLIER, notes: null, createdAt: EARLIER });
    const r = await hr.call('PUT', `/api/career/cr-old-${HANA}`, { notes: 'Joined as a trainee' });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    expect(await positionOf(HANA)).toBe(PLAIN);
    expect((await db.select().from(careerRecords).where(eq(careerRecords.id, `cr-old-${HANA}`)))[0].notes).toBe('Joined as a trainee');
  });

  it('still lets HR with pay move someone else onto a position, each of the three ways, with their id as stored — and answers “This staff member is no longer there.” to it spelled in capitals or with a trailing space, changing nothing (ADR 0093)', async () => {
    for (const { how, move } of MOVES) {
      await startOver();
      const r = await move(hr, OWNER_TEACHER_ID, PRINCIPAL_POSITION);
      expect(r.status, `${how}: ${JSON.stringify(r.body)}`).toBeLessThan(300);
      expect(await positionOf(OWNER_TEACHER_ID), how).toBe(PRINCIPAL_POSITION);
    }
    // The two ways that name the person in the address (an edited career record is named by the record's own id).
    await startOver();
    for (const { how, move } of MOVES.slice(0, 2)) {
      for (const spelled of [OWNER_TEACHER_ID.toUpperCase(), `${OWNER_TEACHER_ID} `]) {
        const r = await move(hr, encodeURIComponent(spelled), PRINCIPAL_POSITION);
        expect({ status: r.status, body: r.body }, `${how} as "${spelled}"`).toEqual({ status: 404, body: { message: 'This staff member is no longer there.' } });
      }
    }
    expect(await positionOf(OWNER_TEACHER_ID)).toBe(PLAIN);
    expect((await recordsOf(OWNER_TEACHER_ID)).map(r => r.id)).toEqual([`cr-${OWNER_TEACHER_ID}`]);
  });

  it('still lets an Admin move their own staff record onto a position, each of the three ways', async () => {
    for (const { how, move } of MOVES) {
      await startOver();
      const r = await move(admin, ADA, PRINCIPAL_POSITION);
      expect(r.status, `${how}: ${JSON.stringify(r.body)}`).toBeLessThan(300);
      expect(await positionOf(ADA), how).toBe(PRINCIPAL_POSITION);
    }
  });
});
