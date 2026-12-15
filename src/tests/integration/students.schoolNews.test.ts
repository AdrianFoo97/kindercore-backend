import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { db, pool } from '../../db/client.js';
import {
  leads, notifications, packages, schoolNews, studentEnrollments, students, systemSettings, teachers, userAuthRoles, users,
} from '../../db/schema.js';
import { postEnrolmentNews } from '../../services/schoolNews.service.js';
import { ENROLMENT_NEWS_SETTING } from '../../services/schoolNews.logic.js';
import { resetTables } from './testDb.js';
import { signIn, startLiveServer, type Caller, type LiveServer } from './liveServer.js';
import { PASSWORD, activeUser } from '../fixtures/users.js';
import { PKG, seedPackages } from '../fixtures/students.js';

// School news, over real HTTP: when the front desk enrols a child (a package
// assigned), everyone on the staff sees it on Home and is told — the class and
// start date only, never the child's name. Once per child; old imports aren't
// news; it can be switched off; the front desk can hide a post. The bell opens
// the post on the Notices board, and goes only to people still on the staff.

const NOW = new Date('2026-01-01T00:00:00Z');
const CHILD = 'Aisha Rahman';
const TINA_TEACHER = 't-tina';
const LEFT_TEACHER = 't-left';

let server: LiveServer;
let desk: Caller; // Front Desk Officer (Students)
let tina: Caller; // Teacher
let leadSeq = 0;

/** Today in Malaysia ('YYYY-MM-DD') — before 8 AM there, UTC's date is still yesterday. */
const today = () => new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10);

beforeAll(async () => {
  await resetTables(notifications, userAuthRoles, users, teachers);
  await db.insert(teachers).values([
    { id: TINA_TEACHER, name: 'Tina Teacher', color: '#7c3aed', createdAt: NOW, updatedAt: NOW },
    { id: LEFT_TEACHER, name: 'Leo Left', color: '#7c3aed', resignedAt: new Date('2025-06-30T00:00:00Z'), createdAt: NOW, updatedAt: NOW },
  ]);
  await db.insert(users).values([
    await activeUser({ id: 'u-left', email: 'left@kindertech.test', name: 'Leo Left', role: 'USER', teacherId: LEFT_TEACHER }),
    await activeUser({ id: 'u-desk', email: 'desk@kindertech.test', name: 'Dana Desk', role: 'USER' }),
    await activeUser({ id: 'u-dora', email: 'dora@kindertech.test', name: 'Dora Desk', role: 'USER' }),
    await activeUser({ id: 'u-tina', email: 'tina@kindertech.test', name: 'Tina Teacher', role: 'USER', teacherId: TINA_TEACHER }),
  ]);
  await db.insert(userAuthRoles).values([
    { id: 'uar-desk', userId: 'u-desk', authRoleId: 'builtin:FRONT_DESK_OFFICER', createdAt: NOW },
    { id: 'uar-dora', userId: 'u-dora', authRoleId: 'builtin:FRONT_DESK_OFFICER', createdAt: NOW }, // the colleague the “New student” bell tells
    { id: 'uar-tina', userId: 'u-tina', authRoleId: 'builtin:TEACHER', createdAt: NOW },
  ]);
  server = await startLiveServer();
  [desk, tina] = await Promise.all(['desk', 'tina'].map(n => signIn(server.base, `${n}@kindertech.test`, PASSWORD)));
}, 120_000);
beforeEach(async () => {
  await resetTables(schoolNews, notifications, studentEnrollments, students, leads, packages);
  await db.delete(systemSettings).where(eq(systemSettings.key, ENROLMENT_NEWS_SETTING));
  await seedPackages();
});
afterAll(async () => {
  await db.delete(systemSettings).where(eq(systemSettings.key, ENROLMENT_NEWS_SETTING));
  await server?.close();
  await pool.end();
});

/** The front desk enrols a new child (from a lead) on the standard package. */
async function enrol(startDate: string): Promise<string> {
  leadSeq += 1;
  const leadId = `lead-news-${leadSeq}`;
  await db.insert(leads).values({ id: leadId, submittedAt: NOW, childName: CHILD, parentPhone: `01299${leadSeq}`, childDob: new Date('2021-06-01'), enrolmentYear: 2026 });
  const r = await desk.call('POST', '/api/students', { leadId, enrolmentYear: 2026, enrolmentMonth: 1, packageId: PKG.standard, startDate });
  expect(r.status).toBe(201);
  return r.body.id as string;
}
const newsFor = async (who: Caller) => (await who.call('GET', '/api/school-news')).body as { id: string; title: string; body: string }[];

describe('School news — a new enrolment', () => {
  it('shows every staff member the class and start date — never the child’s name — and tells them', async () => {
    await enrol(today());
    const news = await newsFor(tina);
    expect(news).toHaveLength(1);
    expect(news[0].title).toBe('New student joining Kindergarten (5Y)');
    expect(JSON.stringify(news)).not.toContain('Aisha');
    const told = await db.select().from(notifications).where(eq(notifications.userId, 'u-tina'));
    expect(told.filter(n => n.kind === 'SCHOOL_NEWS').map(n => n.link)).toEqual([`/teachers/${TINA_TEACHER}/notices?news=${news[0].id}`]);
    expect(JSON.stringify(told.filter(n => n.kind === 'SCHOOL_NEWS'))).not.toContain('Aisha');
  });

  it('tells only people still on the staff — never someone who has left', async () => {
    await enrol(today());
    const told = await db.select().from(notifications).where(eq(notifications.kind, 'SCHOOL_NEWS'));
    expect(told.map(n => n.userId)).toEqual(['u-tina']);
  });

  it('posts once per child, and not for an old start date (an import of past students)', async () => {
    const id = await enrol(today());
    await postEnrolmentNews(id);
    expect(await db.select().from(schoolNews)).toHaveLength(1);
    await enrol('2020-01-06');
    expect(await db.select().from(schoolNews)).toHaveLength(1);
  });

  it('can be switched off', async () => {
    await db.insert(systemSettings).values({ id: 'set-news-off', key: ENROLMENT_NEWS_SETTING, value: JSON.stringify(false), updatedAt: NOW });
    await enrol(today());
    expect(await newsFor(tina)).toEqual([]);
  });

  it('words the post in Malaysia days — no first day and enrolled at 11 PM UTC on 15 Dec reads “Starts Wed 16 Dec.”; and a first day of 16 Dec posted at 7:30 AM on the 17th has started (BR-NB-34)', async () => {
    const quietly = async (extra: { enrolledAt?: string; startDate?: string }) => {
      const r = await desk.call('POST', '/api/students', { leadId: await newLead(), enrolmentYear: 2026, enrolmentMonth: 12, packageId: PKG.standard, announce: false, ...extra });
      expect(r.status, JSON.stringify(r.body)).toBe(201);
      return r.body.id as string;
    };
    const lastPost = async () => (await db.select().from(schoolNews).orderBy(schoolNews.postedAt)).map(p => ({ title: p.title, body: p.body })).at(-1);
    // No first day: the enrolment moment, 7 AM on Wed 16 Dec in Malaysia (an import's timestamp), posted that morning.
    const imported = await quietly({ enrolledAt: '2026-12-15T23:00:00.000Z' });
    expect((await db.select().from(students).where(eq(students.id, imported)))[0].startDate).toBeNull();
    await postEnrolmentNews(imported, { now: new Date('2026-12-16T02:00:00Z') });
    expect(await lastPost()).toEqual({ title: 'New student joining Kindergarten (5Y)', body: 'Starts Wed 16 Dec. Our first new enrolment in December!' });
    // A first day of Wed 16 Dec, posted at 7:30 AM on Thu 17 Dec in Malaysia — still the 16th in UTC, yet the day has passed.
    const early = await quietly({ startDate: '2026-12-16' });
    await postEnrolmentNews(early, { now: new Date('2026-12-16T23:30:00Z') });
    expect(await lastPost()).toEqual({ title: 'New student joined Kindergarten (5Y)', body: 'Started Wed 16 Dec. That\'s 2 new enrolments in December so far!' });
  });

  it('lets the front desk hide a post for everyone — a teacher can’t', async () => {
    await enrol(today());
    const [post] = await newsFor(tina);
    expect((await tina.call('POST', `/api/school-news/${post.id}/hide`)).status).toBe(403);
    expect((await desk.call('POST', `/api/school-news/${post.id}/hide`)).status).toBe(200);
    expect(await newsFor(tina)).toEqual([]);
    expect((await desk.call('POST', '/api/school-news/no-such/hide')).status).toBe(404);
  });
});

// “Announce the good news to staff” on the three forms that add a child (staff-noticeboard.md BR-NB-72 to 75; AC-NB-72 to
// 76). Each form has its own endpoint: ticked = announce true, unticked = false, and the imports send nothing.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MYT_MS = 8 * 60 * 60 * 1000;
/** The Malaysian day this many days ago ('YYYY-MM-DD') — the server judges days in Malaysia, whatever this computer's zone. */
const daysAgo = (n: number): string => new Date(Date.now() + MYT_MS - n * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** "Wed 9 Dec", or "Mon 6 Jan 2020" outside this Malaysian year — as the post says it (BR-NB-34). */
const inWords = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  const thisYear = new Date(Date.now() + MYT_MS).getUTCFullYear();
  return `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${d} ${MONTHS[m - 1]}${y === thisYear ? '' : ` ${y}`}`;
};
const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** What every post here ends with: each test starts with no posts, so it's the month's first (Malaysian month; §17, BR-NB-87). */
const FIRST = () => ` Our first new enrolment in ${FULL_MONTHS[new Date(Date.now() + 8 * 60 * 60 * 1000).getUTCMonth()]}!`;

async function newLead(): Promise<string> {
  leadSeq += 1;
  const id = `lead-news-${leadSeq}`;
  await db.insert(leads).values({ id, submittedAt: NOW, childName: CHILD, parentPhone: `01299${leadSeq}`, childDob: new Date('2021-06-01'), enrolmentYear: 2026 });
  return id;
}
type Extra = { announce?: unknown; startDate?: string | null; enrolledAt?: string };
const PACKAGE = { enrolmentYear: 2026, enrolmentMonth: 1, packageId: PKG.standard };
const FORMS: { form: string; send: (extra: Extra) => ReturnType<Caller['call']> }[] = [
  { form: 'Enroll Student (Leads)', send: async extra => desk.call('POST', '/api/students', { leadId: await newLead(), ...PACKAGE, ...extra }) },
  {
    form: 'Add Student', send: async extra => {
      leadSeq += 1;
      return desk.call('POST', '/api/students/with-lead', {
        childName: CHILD, parentPhone: `01299${leadSeq}`, childDob: '2021-06-01', howDidYouKnow: 'Facebook', programme: 'Kindergarten', ...PACKAGE, ...extra,
      });
    },
  },
  { form: 'Add sibling', send: async extra => desk.call('POST', '/api/students/sibling', { leadId: await newLead(), childName: CHILD, childDob: '2021-06-01', ...PACKAGE, ...extra }) },
];
const bells = async (kind: 'SCHOOL_NEWS' | 'NEW_STUDENT') => (await db.select().from(notifications).where(eq(notifications.kind, kind))).map(n => n.userId);
/** Everything there is to see after enrolling: the posts on staff's Home, who the news told, who the “New student” bell told, and the children enrolled. */
const outcome = async () => ({
  posts: (await newsFor(tina)).map(n => n.body), newsBells: await bells('SCHOOL_NEWS'), newStudentBells: await bells('NEW_STUDENT'),
  children: (await db.select().from(students)).length,
});
const switchNewsOff = () => db.insert(systemSettings).values({ id: 'set-news-off', key: ENROLMENT_NEWS_SETTING, value: JSON.stringify(false), updatedAt: NOW });

describe.each(FORMS)('School news — “Announce the good news to staff” on $form', ({ send }) => {
  it('ticked: posts a child starting today, once, with its bell (AC-NB-72)', async () => {
    const r = await send({ startDate: daysAgo(0), announce: true });
    expect(r.status).toBe(201);
    expect(await outcome()).toEqual({
      posts: [`Starts ${inWords(daysAgo(0))}.${FIRST()}`], newsBells: ['u-tina'], newStudentBells: ['u-dora'], children: 1,
    });
    expect(JSON.stringify(await newsFor(tina))).not.toContain('Aisha');
  });

  it('unticked: no post and no school news bell — but the child is enrolled and the “New student” bell still goes out (AC-NB-72)', async () => {
    for (const ago of [0, 10, -20]) expect((await send({ startDate: daysAgo(ago), announce: false })).status).toBe(201);
    expect(await outcome()).toEqual({ posts: [], newsBells: [], newStudentBells: ['u-dora', 'u-dora', 'u-dora'], children: 3 });
  });

  it('ticked by the admin for a first day 31 days ago, or years ago: posted as “Started …” (AC-NB-73)', async () => {
    for (const day of [daysAgo(31), '2020-01-06']) {
      await db.delete(schoolNews);
      expect((await send({ startDate: day, announce: true })).status).toBe(201);
      expect((await outcome()).posts, day).toEqual([`Started ${inWords(day)}.${FIRST()}`]);
    }
    expect(await bells('SCHOOL_NEWS')).toEqual(['u-tina', 'u-tina']);
  });

  it('with School news off, posts nothing even when sent “announce” — the child is still enrolled (AC-NB-75)', async () => {
    await switchNewsOff();
    for (const ago of [0, 31]) expect((await send({ startDate: daysAgo(ago), announce: true })).status).toBe(201);
    expect(await outcome()).toEqual({ posts: [], newsBells: [], newStudentBells: ['u-dora', 'u-dora'], children: 2 });
  });

  it('with no choice sent, as the imports do: today and 30 days ago are posted; 31 and 40 days ago aren’t (AC-NB-76)', async () => {
    for (const [ago, posted] of [[0, 1], [30, 1], [31, 0], [40, 0]] as const) {
      await db.delete(schoolNews);
      expect((await send({ startDate: daysAgo(ago) })).status).toBe(201);
      expect(await db.select().from(schoolNews), `${ago} days ago`).toHaveLength(posted);
    }
    expect((await outcome()).children).toBe(4);
  });

  it('goes by the payment date when there’s no first day (BR-NB-73)', async () => {
    const paid = (ago: number) => ({ enrolledAt: `${daysAgo(ago)}T00:00:00.000Z` });
    expect((await send(paid(40))).status).toBe(201);
    expect((await outcome()).posts).toEqual([]);
    expect((await send({ ...paid(40), announce: true })).status).toBe(201);
    expect((await outcome()).posts).toEqual([`Started ${inWords(daysAgo(40))}.${FIRST()}`]);
  });

  it('refuses a first day in the year 0026 (or before 2000) with “Check the year.” — no child, no post, no bell', async () => {
    for (const startDate of ['0026-12-08', '1999-12-31']) {
      const r = await send({ startDate, announce: true });
      expect(r.status, startDate).toBe(400);
      expect(r.body.errors.map((e: { path: string[]; message: string }) => [e.path[0], e.message])).toEqual([['startDate', 'Check the year.']]);
    }
    expect(await outcome()).toEqual({ posts: [], newsBells: [], newStudentBells: [], children: 0 });
    expect((await send({ startDate: '2000-01-01', announce: false })).status).toBe(201); // the earliest one taken
  });

  it('refuses a choice that isn’t yes or no, so “false” sent as a word can’t be taken as yes', async () => {
    expect((await send({ startDate: daysAgo(0), announce: 'false' })).status).toBe(400);
    expect((await outcome()).children).toBe(0);
  });
});
