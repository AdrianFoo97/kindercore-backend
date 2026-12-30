import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  authRoleModules, authRoles, authRoleViews, departments, leads, notificationMutes, notifications, positions, schoolEvents, schoolNews,
  staffNoticeCategories, staffNoticeDeletions, staffNoticeEvents, staffNoticeSeen, staffNotices, students, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import * as visitsService from '../../services/schoolVisits.service.js';
import { boardVisitsFor } from '../../services/schoolVisits.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { NB, NB_PASSWORD, nbRows } from '../fixtures/staffNotices.js';

// Booked school visits on the staff board (staff-noticeboard.md §18, BR-NB-88 to 95; AC-NB-92 to 99; ADR 0060), with the
// real leads table: only Appt Confirmed visits from today (Malaysia) on — never a tentative slot, a deleted lead or one at
// another status — soonest first, at most 30; two at the same minute are one row; nothing about the family leaves the
// server; and the Notices badge never reads them (so they're never unread).

vi.mock('../../services/schoolVisits.service.js', async orig => {
  const real = await orig<typeof import('../../services/schoolVisits.service.js')>();
  return { ...real, boardVisitsFor: vi.fn(real.boardVisitsFor) };
});

const DAY = 86_400_000;
/** An instant given as Malaysia local time. */
const myt = (date: string, time: string) => new Date(`${date}T${time}+08:00`);
const malaysiaDay = (d: Date) => new Date(d.getTime() + 8 * 3600_000).toISOString().slice(0, 10);
const inDays = (n: number) => malaysiaDay(new Date(Date.now() + n * DAY));
// Its kind's tag too (ADR 0075): School visits' fixed name, icon and colour — nothing about the visit.
const PDPA_KEYS = ['category', 'count', 'day', 'id', 'pinned', 'seen', 'startMinute', 'type', 'waiting'];

let server: LiveServer;
let anna: Caller, ben: Caller, pat: Caller;
let seq = 0;

/** A lead with a visit, with a child's name and phone that must never reach the board. */
async function lead(start: Date | null, over: Record<string, unknown> = {}) {
  seq += 1;
  const id = `lead-visit-${seq}`;
  await db.insert(leads).values({
    id, submittedAt: new Date('2026-01-01T00:00:00Z'), childName: `Secret Child ${seq}`, parentPhone: `0129990${String(seq).padStart(3, '0')}`,
    childDob: new Date('2021-06-01'), enrolmentYear: 2027, status: 'APPOINTMENT_BOOKED', appointmentStart: start,
    appointmentEnd: start ? new Date(start.getTime() + 3600_000) : null, ...over,
  } as never);
  return id;
}
const visits = (board: { type: string }[]) => board.filter(i => i.type === 'VISIT') as unknown as { id: string; day: string; startMinute: number; count: number }[];

beforeAll(async () => {
  await resetTables(staffNotices, staffNoticeSeen, staffNoticeEvents, staffNoticeDeletions, notifications, notificationMutes,
    userAuthRoles, users, teachers, positions, departments, authRoleViews, authRoleModules, authRoles, staffNoticeCategories);
  const rows = await nbRows();
  await db.insert(departments).values(rows.departments);
  await db.insert(positions).values(rows.positions);
  await db.insert(teachers).values(rows.teachers);
  await db.insert(users).values(rows.users);
  await db.insert(userAuthRoles).values(rows.userAuthRoles);
  await db.insert(authRoles).values(rows.authRoles);
  await db.insert(authRoleModules).values(rows.authRoleModules);
  await db.insert(authRoleViews).values(rows.authRoleViews);
  server = await startLiveServer();
  [anna, ben, pat] = await Promise.all([NB.anna, NB.ben, NB.pat].map(p => signIn(server.base, p.email, NB_PASSWORD)));
}, 120_000);
beforeEach(async () => {
  // Students first: a Student row (left by another suite) points at its lead, so the leads can only be cleared after.
  await resetTables(students, leads, staffNotices, staffNoticeSeen, staffNoticeEvents, staffNoticeDeletions, schoolNews, schoolEvents, notifications);
  vi.mocked(visitsService.boardVisitsFor).mockClear();
});
afterAll(async () => {
  await resetTables(students, leads);
  await server?.close();
  await pool.end();
});

describe('School visits on the board — which visits show (BR-NB-88, 90; AC-NB-94, 95)', () => {
  it('shows only Appt Confirmed visits from today on — never a tentative slot, a deleted lead, another status or yesterday', async () => {
    await lead(myt(inDays(3), '10:00:00'));
    await lead(myt(inDays(1), '09:00:00'), { appointmentIsPlaceholder: true });
    await lead(myt(inDays(1), '11:00:00'), { status: 'CONTACTED' });
    for (const status of ['FOLLOW_UP', 'ENROLLED', 'LOST', 'REJECTED']) await lead(myt(inDays(2), '10:00:00'), { status });
    await lead(myt(inDays(2), '14:30:00'), { deletedAt: new Date() });
    await lead(myt(inDays(-1), '10:00:00'));
    await lead(null);
    const shown = await boardVisitsFor(new Date());
    expect(shown.map(v => [v.day, v.startMinute, v.count])).toEqual([[inDays(3), 600, 1]]);
  });

  it('keeps a visit today on the board all day — and drops it from 12:00 AM the next Malaysian day', async () => {
    await lead(myt('2027-01-08', '09:00:00'));
    expect((await boardVisitsFor(myt('2027-01-08', '23:59:00'))).map(v => v.day)).toEqual(['2027-01-08']);
    expect(await boardVisitsFor(myt('2027-01-09', '00:00:00'))).toEqual([]);
  });

  it('lists them soonest first, two at the same minute as one row of 2, and reads at most the 30 soonest visits', async () => {
    const tenth = await lead(myt('2027-01-10', '10:00:00'));
    await lead(myt('2027-01-07', '10:00:00'));
    await lead(myt('2027-01-07', '10:00:00'));
    await lead(myt('2027-01-07', '14:30:00'));
    const now = myt('2027-01-05', '10:00:00');
    expect((await boardVisitsFor(now)).map(v => [v.day, v.startMinute, v.count])).toEqual([
      ['2027-01-07', 600, 2], ['2027-01-07', 870, 1], ['2027-01-10', 600, 1],
    ]);
    // Moved on Leads: the next load shows the new time, in its new place (live, never a copy).
    await db.update(leads).set({ appointmentStart: myt('2027-01-11', '14:30:00') }).where(eq(leads.id, tenth));
    expect((await boardVisitsFor(now)).map(v => v.day)).toEqual(['2027-01-07', '2027-01-07', '2027-01-11']);
    for (let i = 0; i < 35; i++) await lead(new Date(myt('2027-02-01', '08:00:00').getTime() + i * DAY));
    // 39 visits: the 30 soonest are read — two of them share a minute, so 29 rows holding 30 visits.
    const capped = await boardVisitsFor(now);
    expect([capped.length, capped.reduce((n, v) => n + v.count, 0)]).toEqual([29, 30]);
    expect(capped.at(-1)!.day).toBe('2027-02-26');
  });
});

describe('School visits on the board — over HTTP (BR-NB-89, 91, 92; AC-NB-93, 96, 97)', () => {
  it('sends staff at every branch the visit’s day, time and count only — nothing about the family, nor the lead’s id (PDPA)', async () => {
    const leadId = await lead(myt(inDays(3), '10:00:00'));
    for (const who of [anna, ben]) {
      const board = await who.call('GET', '/api/staff-notices');
      expect(board.status).toBe(200);
      const [v] = visits(board.body);
      expect(Object.keys(v).sort()).toEqual(PDPA_KEYS);
      expect(v).toMatchObject({ day: inDays(3), startMinute: 600, count: 1, pinned: false, waiting: false, seen: true, category: { id: 'SCHOOL_VISITS', name: 'School visits' } });
      const text = JSON.stringify(board.body);
      for (const secret of ['Secret Child', '0129990', leadId, 'enrolmentYear', 'parentPhone']) expect(text).not.toContain(secret);
    }
  });

  it('never counts a visit in the Notices badge — the badge doesn’t even read them — and sends no bell', async () => {
    const before = (await anna.call('GET', '/api/staff-notices/summary')).body;
    await lead(myt(inDays(2), '10:00:00'));
    await lead(myt(inDays(4), '15:00:00'));
    vi.mocked(visitsService.boardVisitsFor).mockClear();
    const after = (await anna.call('GET', '/api/staff-notices/summary')).body;
    expect(after).toEqual(before);
    expect((await pat.call('GET', '/api/staff-notices/summary')).status).toBe(200);
    expect(visitsService.boardVisitsFor).not.toHaveBeenCalled();
    // The board itself does read them.
    expect(visits((await anna.call('GET', '/api/staff-notices')).body)).toHaveLength(2);
    expect(visitsService.boardVisitsFor).toHaveBeenCalled();
    expect(await db.select().from(notifications)).toEqual([]);
  });
});
