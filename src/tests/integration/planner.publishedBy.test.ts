import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import { classrooms, notifications, savedTimetables, subjects, systemSettings, teachers, users } from '../../db/schema.js';
import { BRANCHES_SETTING } from '../../services/branches.logic.js';
import { activateDueTimetables } from '../../services/planner/publishing.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer, type Reply } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';

// Who published a timetable (operations-planner.md BR-PLAN-59, AC-PLAN-70 to 72; ADR 0034), over real HTTP: publishing now,
// scheduling, unpublishing and cancelling a schedule record the person and the moment on the timetable — the latest only —
// and the Planner's list (GET /api/planner/timetables) shows it as lastAction { kind, byName, at }, never the user id.
// A schedule going live by itself keeps "scheduled by"; a timetable becoming past keeps who published it. Staff never see it.
//
// Sam (Supervisor; his account is named "Samira Publisher", his staff record "Sam") and Oli (Operations Manager) plan;
// Ada is an admin login; Bea is a teacher at branch A who reports to Sam. The clock is faked (Date only), and everyone signs
// in again after it moves (sessions last 8 hours, checked against the faked clock).

const A = 'branch-a';
const T0 = '2026-12-13T16:30:00.000Z'; // 00:30 on 14 December 2026 in Malaysia — still the 13th in UTC (AC-PLAN-70)
const SAM = 'Samira Publisher';
const MADE = new Date('2026-01-01T00:00:00Z');
const block = { dayOfWeek: 0, startMinute: 540, durationMinutes: 60, teacherId: 't-bea', assignedTeacherIds: null, subjectId: 'math', taskId: null, classroomId: 'a-n1', notes: null };
const timetable = (id: string, over: Partial<typeof savedTimetables.$inferInsert> = {}) =>
  ({ id, name: id, branchId: A, status: 'draft' as never, blocks: [block] as never, createdAt: MADE, updatedAt: MADE, ...over });

let server: LiveServer;
const signedIn = new Map<string, Caller>();
async function call(who: 'sam' | 'oli' | 'ada' | 'bea', method: string, path: string, body?: unknown): Promise<Reply> {
  if (!signedIn.has(who)) signedIn.set(who, await signIn(server.base, `${who}@kindertech.test`, PASSWORD));
  return signedIn.get(who)!.call(method, path, body);
}
/** Moves the clock; everyone signs in again when next used. */
function to(iso: string) { vi.setSystemTime(new Date(iso)); signedIn.clear(); }
const publish = (who: 'sam' | 'oli' | 'ada', id: string, at?: string) => call(who, 'POST', `/api/planner/timetables/${id}/publish`, at ? { at } : {});
const unpublish = (who: 'sam' | 'oli' | 'ada', id: string) => call(who, 'POST', `/api/planner/timetables/${id}/unpublish`);
const list = async () => (await call('sam', 'GET', `/api/planner/timetables?branchId=${A}`)).body as { id: string; status: string; lastAction: unknown }[];
const shown = async (id: string) => (await list()).find(t => t.id === id)!;
const row = async (id: string) => (await db.select().from(savedTimetables).where(eq(savedTimetables.id, id)))[0];

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(T0));
  await resetTables(users, teachers);
  await db.insert(teachers).values([
    { id: 't-sam', name: 'Sam', color: '#7c3aed', branchIds: [A] as never, isActive: true, createdAt: MADE, updatedAt: MADE },
    { id: 't-bea', name: 'Bea', color: '#2563eb', branchIds: [A] as never, reportsToTeacherId: 't-sam', isActive: true, createdAt: MADE, updatedAt: MADE },
  ]);
  await db.insert(users).values([
    await activeUser({ id: 'u-sam', email: 'sam@kindertech.test', name: SAM, role: 'USER', teacherId: 't-sam', authRoleId: 'builtin:SUPERVISOR' }),
    await activeUser({ id: 'u-oli', email: 'oli@kindertech.test', name: 'Oli Ops', role: 'USER', authRoleId: 'builtin:OPERATIONS_MANAGER' }),
    await activeUser({ id: 'u-ada', email: 'ada@kindertech.test', name: 'Ada Admin', role: 'ADMIN' }),
    await activeUser({ id: 'u-bea', email: 'bea@kindertech.test', name: 'Bea', role: 'USER', teacherId: 't-bea' }),
  ]);
  server = await startLiveServer();
}, 120_000);

beforeEach(async () => {
  to(T0);
  await resetTables(savedTimetables, classrooms, subjects, notifications);
  await db.delete(systemSettings).where(eq(systemSettings.key, BRANCHES_SETTING));
  await db.insert(systemSettings).values({ id: 'set-branches', key: BRANCHES_SETTING, value: [{ id: A, name: 'Bukit Indah', address: 'x' }] as never, updatedAt: MADE });
  await db.insert(classrooms).values({ id: 'a-n1', name: 'N1', branchId: A, createdAt: MADE, updatedAt: MADE });
  await db.insert(subjects).values({ id: 'math', name: 'Math', color: '#ef4444', branchId: A, createdAt: MADE });
  await db.insert(savedTimetables).values([timetable('tt-1'), timetable('tt-2'), timetable('tt-3')]);
});

afterAll(async () => {
  vi.useRealTimers();
  await resetTables(savedTimetables, classrooms, subjects, notifications);
  await db.delete(systemSettings).where(eq(systemSettings.key, BRANCHES_SETTING));
  await server?.close();
  await pool.end();
});

describe('Who published a timetable — recorded', () => {
  it('records who published a timetable now and when; the list shows “published by” them — never their user id — and the answer stays as it was (AC-PLAN-70, 72)', async () => {
    const r = await publish('sam', 'tt-1');
    expect(r.body).toEqual({ id: 'tt-1', status: 'published', publishAt: null });
    expect((await shown('tt-1')).lastAction).toEqual({ kind: 'PUBLISHED', byName: SAM, at: T0 });
    const listed = JSON.stringify(await list());
    expect(listed).not.toContain('u-sam');
    expect(listed).not.toContain('lastActionByUserId');
    // Kept for the record, in the table only.
    expect(await row('tt-1')).toMatchObject({ lastActionKind: 'PUBLISHED', lastActionByUserId: 'u-sam', lastActionByName: SAM, lastActionAt: new Date(T0) });
  }, 60_000);

  it('keeps who published a timetable once a newer one replaces it — the past one still names them (AC-PLAN-70)', async () => {
    await publish('sam', 'tt-1');
    to('2026-12-20T03:00:00Z');
    await publish('oli', 'tt-2');
    expect(await shown('tt-1')).toMatchObject({ status: 'past', lastAction: { kind: 'PUBLISHED', byName: SAM, at: T0 } });
    expect(await shown('tt-2')).toMatchObject({ status: 'published', lastAction: { kind: 'PUBLISHED', byName: 'Oli Ops', at: '2026-12-20T03:00:00.000Z' } });
  }, 60_000);

  it('records who scheduled a timetable — and when it goes live by itself it still names them, its live day kept apart (AC-PLAN-71)', async () => {
    to('2026-12-14T02:00:00Z');
    const r = await publish('sam', 'tt-1', '2027-01-01T00:00:00+08:00');
    expect(r.body).toEqual({ id: 'tt-1', status: 'scheduled', publishAt: '2026-12-31T16:00:00.000Z' });
    expect(await shown('tt-1')).toMatchObject({ status: 'scheduled', lastAction: { kind: 'SCHEDULED', byName: SAM, at: '2026-12-14T02:00:00.000Z' } });
    // The hourly check at 00:30 on 1 January in Malaysia puts it live, dated its day (midnight, 1 January in Malaysia).
    expect(await activateDueTimetables(new Date('2026-12-31T16:30:00Z'))).toBe(1);
    to('2027-01-01T01:00:00Z');
    expect(await shown('tt-1')).toMatchObject({
      status: 'published', publishedAt: '2026-12-31T16:00:00.000Z', lastAction: { kind: 'SCHEDULED', byName: SAM, at: '2026-12-14T02:00:00.000Z' },
    });
  }, 60_000);

  it('records a cancelled schedule as “unscheduled”, and unpublishing a live or a past timetable as “unpublished”, by whoever did it (AC-PLAN-70, 71)', async () => {
    await publish('sam', 'tt-1', '2099-01-01T00:00:00+08:00');
    await publish('sam', 'tt-2');
    to('2026-12-19T23:00:00Z'); // 7 AM on 20 December in Malaysia
    await publish('sam', 'tt-3'); // tt-2 becomes past
    expect((await row('tt-2')).status).toBe('past');
    for (const id of ['tt-1', 'tt-2', 'tt-3']) expect((await unpublish('oli', id)).body, id).toEqual({ id, status: 'draft' });
    const at = '2026-12-19T23:00:00.000Z';
    expect(await shown('tt-1')).toMatchObject({ status: 'draft', lastAction: { kind: 'UNSCHEDULED', byName: 'Oli Ops', at } });
    expect(await shown('tt-2')).toMatchObject({ status: 'draft', lastAction: { kind: 'UNPUBLISHED', byName: 'Oli Ops', at } });
    expect(await shown('tt-3')).toMatchObject({ status: 'draft', lastAction: { kind: 'UNPUBLISHED', byName: 'Oli Ops', at } });
    expect(await row('tt-2')).toMatchObject({ publishedAt: null, publishAt: null });
  }, 60_000);

  it('records nothing more on a second unpublish of the same timetable (a double click, a second tab) — the first person stays (AC-PLAN-70)', async () => {
    await publish('sam', 'tt-1');
    to('2026-12-20T03:00:00Z');
    expect((await unpublish('oli', 'tt-1')).status).toBe(200);
    to('2026-12-20T04:00:00Z');
    expect((await unpublish('ada', 'tt-1')).body).toEqual({ id: 'tt-1', status: 'draft' });
    expect((await shown('tt-1')).lastAction).toEqual({ kind: 'UNPUBLISHED', byName: 'Oli Ops', at: '2026-12-20T03:00:00.000Z' });
    // A draft that was never published: unpublishing it records nothing at all.
    expect((await unpublish('oli', 'tt-2')).status).toBe(200);
    expect((await shown('tt-2')).lastAction).toBeNull();
  }, 60_000);

  it('answers 404 to publishing or unpublishing a timetable that isn’t there', async () => {
    for (const r of [await publish('sam', 'nope'), await unpublish('sam', 'nope')]) {
      expect([r.status, r.body.message]).toEqual([404, 'That timetable isn’t there any more.']);
    }
  }, 60_000);

  it('shows no name for a timetable published before this was recorded, or one never published (AC-PLAN-71, 72)', async () => {
    await db.insert(savedTimetables).values(timetable('tt-old', { status: 'published' as never, publishedAt: MADE }));
    expect((await shown('tt-old')).lastAction).toBeNull();
    expect((await shown('tt-1')).lastAction).toBeNull();
  }, 60_000);

  it('keeps the name as it was when the account is renamed later, and shows an admin login by its account name (BR-PLAN-59)', async () => {
    await publish('sam', 'tt-1');
    await db.update(users).set({ name: 'Someone Else' }).where(eq(users.id, 'u-sam'));
    try {
      expect((await shown('tt-1')).lastAction).toMatchObject({ byName: SAM });
    } finally {
      await db.update(users).set({ name: SAM }).where(eq(users.id, 'u-sam'));
    }
    await publish('ada', 'tt-2');
    expect((await shown('tt-2')).lastAction).toMatchObject({ kind: 'PUBLISHED', byName: 'Ada Admin' });
  }, 60_000);

  it('never takes who published from a save — a save naming someone else changes nothing recorded (AC-PLAN-72)', async () => {
    await publish('sam', 'tt-1');
    const forged = { kind: 'UNPUBLISHED', byName: 'Mallory', at: '2020-01-01T00:00:00Z' };
    const r = await call('oli', 'POST', '/api/planner/timetables', {
      id: 'tt-1', name: 'tt-1', weekDate: '2000-01-03', branchId: A, lastAction: forged, lastActionKind: 'UNPUBLISHED', lastActionByName: 'Mallory', lastActionByUserId: 'u-oli',
    });
    expect(r.status).toBe(200);
    expect((await shown('tt-1')).lastAction).toEqual({ kind: 'PUBLISHED', byName: SAM, at: T0 });
    expect(await row('tt-1')).toMatchObject({ lastActionByUserId: 'u-sam' });
  }, 60_000);
});

describe('Who published a timetable — never shown to staff (AC-PLAN-72)', () => {
  it('leaves the publisher’s name out of a staff member’s own timetable, the class timetable and the team view', async () => {
    await publish('sam', 'tt-1');
    const replies = [
      await call('bea', 'GET', '/api/teachers/t-bea/timetable'), await call('bea', 'GET', '/api/timetable/classes/a-n1'),
      await call('sam', 'GET', '/api/teachers/t-sam/timetable/team'), await call('sam', 'GET', '/api/teachers/t-bea/timetable'),
    ];
    expect(replies.map(r => r.status)).toEqual([200, 200, 200, 200]);
    expect(replies[0].body.blocks).toHaveLength(1); // the published lesson is there
    for (const r of replies) {
      expect(JSON.stringify(r.body)).not.toContain(SAM);
      expect(JSON.stringify(r.body)).not.toMatch(/lastAction/);
    }
  }, 60_000);
});
