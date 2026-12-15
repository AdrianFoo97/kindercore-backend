import { describe, it, expect, vi, beforeAll, beforeEach, afterEach, afterAll } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  leads, notifications, packages, schoolNews, studentEnrollments, students, systemSettings, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { ENROLMENT_NEWS_SETTING } from '../../services/schoolNews.logic.js';
import { postEnrolmentNews } from '../../services/schoolNews.service.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';
import { PKG, seedPackages } from '../fixtures/students.js';

// The month's total on enrolment posts (staff-noticeboard.md §17, BR-NB-83 to 87, AC-NB-85 to 90), over real HTTP: each
// new post ends with how many enrolment posts have been made that Malaysian month, this one included, not counting posts
// hidden before it — fixed in the text when it's made, never two the same at the same moment. The clock is faked (Date
// only), so the front desk signs in again after each move of the clock (sessions last 8 hours).

const T0 = new Date('2026-01-01T00:00:00Z');
const CHILD = 'Aisha Rahman';
const JAN_4 = 'Starts Mon 4 Jan 2027.'; // posted in December 2026 for Mon 4 Jan 2027 (BR-NB-34)

let server: LiveServer;
let desk: Caller; // Front Desk Officer (Students)
let leadSeq = 0;

/** Malaysia time → the faked clock, and the front desk signed in under it. */
async function at(myt: string) {
  vi.setSystemTime(new Date(`${myt}+08:00`));
  desk = await signIn(server.base, 'desk@kindertech.test', PASSWORD);
}
/** The front desk enrols a child from a lead — announced unless told otherwise. Returns the student id. */
async function enrol(startDate: string, extra: { announce?: boolean } = { announce: true }): Promise<string> {
  vi.setSystemTime(new Date(Date.now() + 1000)); // the clock is frozen: a second between posts keeps them in order
  leadSeq += 1;
  const leadId = `lead-total-${leadSeq}`;
  await db.insert(leads).values({ id: leadId, submittedAt: T0, childName: CHILD, parentPhone: `01377${leadSeq}`, childDob: new Date('2021-06-01'), enrolmentYear: 2026 });
  const r = await desk.call('POST', '/api/students', { leadId, enrolmentYear: 2026, enrolmentMonth: 12, packageId: PKG.standard, startDate, ...extra });
  expect(r.status, JSON.stringify(r.body)).toBe(201);
  return r.body.id as string;
}
/** Every enrolment post's text, oldest first. */
const posts = async () => (await db.select().from(schoolNews).orderBy(asc(schoolNews.postedAt), asc(schoolNews.id))).map(p => p.body);
const lastPost = async () => (await posts()).at(-1);

beforeAll(async () => {
  await resetTables(notifications, userAuthRoles, users, teachers);
  await db.insert(teachers).values({ id: 't-tina', name: 'Tina Teacher', color: '#7c3aed', createdAt: T0, updatedAt: T0 });
  await db.insert(users).values([
    await activeUser({ id: 'u-desk', email: 'desk@kindertech.test', name: 'Dana Desk', role: 'USER' }),
    await activeUser({ id: 'u-tina', email: 'tina@kindertech.test', name: 'Tina Teacher', role: 'USER', teacherId: 't-tina' }),
  ]);
  await db.insert(userAuthRoles).values([
    { id: 'uar-desk', userId: 'u-desk', authRoleId: 'builtin:FRONT_DESK_OFFICER', createdAt: T0 },
    { id: 'uar-tina', userId: 'u-tina', authRoleId: 'builtin:TEACHER', createdAt: T0 },
  ]);
  server = await startLiveServer();
}, 120_000);
beforeEach(async () => {
  await resetTables(schoolNews, notifications, studentEnrollments, students, leads, packages);
  await db.delete(systemSettings).where(eq(systemSettings.key, ENROLMENT_NEWS_SETTING));
  await seedPackages();
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => { vi.useRealTimers(); });
afterAll(async () => {
  await db.delete(systemSettings).where(eq(systemSettings.key, ENROLMENT_NEWS_SETTING));
  await server?.close();
  await pool.end();
});

describe('School news — the month’s total on each enrolment post', () => {
  it('counts first, 2, then 3 through December, leaves earlier posts as written, and the bell says the same (AC-NB-85)', async () => {
    await at('2026-12-03T10:00:00');
    await enrol('2027-01-04');
    expect(await lastPost()).toBe(`${JAN_4} Our first new enrolment in December!`);
    await at('2026-12-05T10:00:00');
    await enrol('2027-01-04');
    await at('2026-12-09T10:00:00');
    await enrol('2027-01-04');
    expect(await posts()).toEqual([
      `${JAN_4} Our first new enrolment in December!`,
      `${JAN_4} That's 2 new enrolments in December so far!`,
      `${JAN_4} That's 3 new enrolments in December so far!`,
    ]);
    const bells = await db.select().from(notifications).where(eq(notifications.kind, 'SCHOOL_NEWS')).orderBy(asc(notifications.createdAt));
    expect(bells.map(b => b.body)).toEqual(await posts());
    expect(JSON.stringify([await posts(), bells])).not.toContain('Aisha');
  });

  it('counts only children announced to staff — not unticked, not while news is off, not an old import — and still counts a child withdrawn later (AC-NB-86)', async () => {
    await at('2026-12-02T10:00:00');
    const firstChild = await enrol('2027-01-04');
    await enrol('2027-01-04');
    await enrol('2027-01-04', { announce: false });
    await db.insert(systemSettings).values({ id: 'set-news-off', key: ENROLMENT_NEWS_SETTING, value: false, updatedAt: T0 });
    await enrol('2027-01-04');
    await db.delete(systemSettings).where(eq(systemSettings.key, ENROLMENT_NEWS_SETTING));
    await enrol('2026-10-23', {}); // an import: no choice sent, first day 40 days past
    expect(await posts()).toHaveLength(2);
    await enrol('2027-01-04');
    expect(await lastPost()).toMatch(/That's 3 new enrolments in December so far!$/);
    // Twins: two posts, each counted once.
    await enrol('2027-01-04');
    await enrol('2027-01-04');
    expect((await posts()).slice(-2).map(p => p!.match(/That's (\d+) new/)?.[1])).toEqual(['4', '5']);
    // The first child leaves: their post still counts.
    expect((await desk.call('PATCH', `/api/students/${firstChild}/withdraw`, { withdrawReason: 'Moved away' })).status).toBe(200);
    await enrol('2027-01-04');
    expect(await lastPost()).toMatch(/That's 6 new enrolments in December so far!$/);
  });

  it('leaves out a post hidden before the next one, and changes no earlier post (AC-NB-87)', async () => {
    await at('2026-12-02T10:00:00');
    for (let i = 0; i < 3; i++) await enrol('2027-01-04');
    const before = await posts();
    const [, second] = await db.select().from(schoolNews).orderBy(asc(schoolNews.postedAt), asc(schoolNews.id));
    expect((await desk.call('POST', `/api/school-news/${second.id}/hide`)).status).toBe(200);
    await enrol('2027-01-04');
    expect(await lastPost()).toBe(`${JAN_4} That's 3 new enrolments in December so far!`);
    expect((await posts()).slice(0, 3)).toEqual(before);
  });

  it('counts the month the post is made in Malaysia, not the child’s start month — 12:30 AM on 1 January is January’s first (AC-NB-88)', async () => {
    await at('2026-12-01T09:00:00');
    for (let i = 0; i < 3; i++) await enrol('2026-12-07');
    await at('2026-12-10T10:00:00');
    await enrol('2027-01-04');
    expect(await lastPost()).toBe(`${JAN_4} That's 4 new enrolments in December so far!`);
    await at('2027-01-01T00:30:00'); // still 31 December in UTC
    await enrol('2027-01-04');
    expect(await lastPost()).toBe('Starts Mon 4 Jan. Our first new enrolment in January!'); // posted in 2027 now: no year
  });

  it('never gives two enrolments made at the same moment the same number (AC-NB-89)', async () => {
    await at('2026-12-02T10:00:00');
    for (let i = 0; i < 4; i++) await enrol('2027-01-04');
    await Promise.all([enrol('2027-01-04'), enrol('2027-01-04')]);
    const numbers = (await posts()).slice(-2).map(p => Number(p!.match(/That's (\d+) new/)?.[1])).sort();
    expect(numbers).toEqual([5, 6]);
    // Closer still: two children already enrolled, announced in the same instant (the post step itself, side by side).
    const twins = [await enrol('2027-01-04', { announce: false }), await enrol('2027-01-04', { announce: false })];
    await Promise.all(twins.map(id => postEnrolmentNews(id, { announce: true })));
    const last = (await posts()).slice(-2).map(p => Number(p!.match(/That's (\d+) new/)?.[1])).sort();
    expect(last).toEqual([7, 8]);
  });

  it('keeps a post made before the total as it was, and counts it (AC-NB-90)', async () => {
    await at('2026-12-02T10:00:00');
    const old = 'Starting Mon 4 Jan 2027. Let\'s give them a warm welcome.'; // the wording before the total and before 2026-12-15
    await db.insert(schoolNews).values({ id: 'news-before', kind: 'ENROLMENT', sourceId: 'stu-before', title: 'Great news — a new student is joining Kindergarten (5Y)!', body: old, postedAt: new Date('2026-12-01T03:00:00Z') });
    await enrol('2027-01-04');
    expect(await posts()).toEqual([old, `${JAN_4} That's 2 new enrolments in December so far!`]);
  });

  it('keeps a “Great news” post made before the shorter wording as written, while the next post says neither “Great news” nor “warm welcome” (AC-NB-91)', async () => {
    await at('2026-12-15T10:00:00');
    const before = { title: 'Great news — a new student is joining Kindergarten (5Y)!', body: 'Starting Mon 4 Jan 2027. Let\'s give them a warm welcome. Our first new enrolment in December!' };
    await db.insert(schoolNews).values({ id: 'news-great', kind: 'ENROLMENT', sourceId: 'stu-great', ...before, postedAt: new Date('2026-12-14T03:00:00Z') });
    await enrol('2026-12-15');
    await enrol('2026-11-30');
    const rows = (await db.select().from(schoolNews).orderBy(asc(schoolNews.postedAt))).map(p => ({ title: p.title, body: p.body }));
    expect(rows).toEqual([
      before,
      { title: 'New student joining Kindergarten (5Y)', body: 'Starts Tue 15 Dec. That\'s 2 new enrolments in December so far!' },
      { title: 'New student joined Kindergarten (5Y)', body: 'Started Mon 30 Nov. That\'s 3 new enrolments in December so far!' },
    ]);
    const bells = await db.select().from(notifications).where(eq(notifications.kind, 'SCHOOL_NEWS'));
    for (const said of [...rows.slice(1), ...bells].flatMap(r => [r.title, r.body])) expect(said).not.toMatch(/great news|warm welcome/i);
    expect(bells.map(b => b.title).sort()).toEqual(['New student joined Kindergarten (5Y)', 'New student joining Kindergarten (5Y)']);
  });
});
