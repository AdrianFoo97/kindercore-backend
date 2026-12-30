import { randomUUID } from 'crypto';
import { and, eq, gte } from 'drizzle-orm';
import { db } from '../db/client.js';
import { lockedTransaction } from '../db/lockedTransaction.js';
import { packages, schoolNews, students, systemSettings } from '../db/schema.js';
import { notifyEachPerson } from './notifications.service.js';
import { currentStaff } from './staffAudience.service.js';
import { malaysiaMonthIndex, malaysiaMonthStart } from './staffAccess.service.js';
import { NOTICE_KINDS, switchOn } from './noticeKinds.logic.js';
import { schoolNewsMessage } from './notifications.logic.js';
import { ENROLMENT_NEWS_SETTING, NEWS_SHOW_DAYS_SETTING, enrolmentNews, monthTotalSentence, newsShowDays, newsShowsFrom, visibleNews } from './schoolNews.logic.js';

// School news on everyone's Home. Posted where a child actually becomes a
// student (a package assigned) — once per child — and every staff member is
// told. Only the class and start date are shared.

const DUPLICATE_KEY = 'ER_DUP_ENTRY';

async function settingValue(key: string): Promise<unknown> {
  const [row] = await db.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, key));
  if (!row) return undefined;
  try { return typeof row.value === 'string' ? JSON.parse(row.value) : row.value; } catch { return row.value; }
}

/** "Show school news for" as days (default 3) — read once per request by Home and the board (BR-NB-77, 80). */
export async function newsShowDaysSetting(): Promise<number> {
  return newsShowDays(await settingValue(NEWS_SHOW_DAYS_SETTING));
}

/**
 * Post the news that this student has enrolled — unless switched off, not news (an old start), or already posted. Never throws.
 * `announce` is the enrolling admin's choice: false = don't post, true = post even for an old start, not given (imports) = the usual rule.
 */
export async function postEnrolmentNews(studentId: string, opts: { actorUserId?: string | null; announce?: boolean; now?: Date } = {}): Promise<void> {
  if (opts.announce === false) return;
  try {
    if (!switchOn(await settingValue(ENROLMENT_NEWS_SETTING))) return;
    const [s] = await db.select({ startDate: students.startDate, enrolledAt: students.enrolledAt, programme: packages.programme, age: packages.age })
      .from(students).innerJoin(packages, eq(packages.id, students.packageId)).where(eq(students.id, studentId));
    if (!s) return;
    const now = opts.now ?? new Date();
    const news = enrolmentNews({ programme: s.programme, age: s.age }, s.startDate ?? s.enrolledAt, now, opts.announce);
    if (!news) return;
    const newsId = randomUUID();
    let body: string;
    try {
      body = await lockedTransaction(async tx => {
        // The month's posts, locked, so two enrolments at once never get the same number (BR-NB-86): the second waits for
        // the first to commit and then counts it. Hidden before this post = not counted (BR-NB-84). Malaysia month (BR-NB-85).
        const month = await tx.select({ hiddenAt: schoolNews.hiddenAt }).from(schoolNews)
          .where(and(eq(schoolNews.kind, 'ENROLMENT'), gte(schoolNews.postedAt, malaysiaMonthStart(now)))).for('update');
        const total = month.filter(r => !r.hiddenAt).length + 1;
        const withTotal = `${news.body} ${monthTotalSentence(total, malaysiaMonthIndex(now))}`;
        await tx.insert(schoolNews).values({ id: newsId, kind: 'ENROLMENT', sourceId: studentId, title: news.title, body: withTotal, postedAt: now });
        return withTotal;
      });
    } catch (e: any) {
      if (e?.code === DUPLICATE_KEY || e?.cause?.code === DUPLICATE_KEY) return; // already posted for this child
      throw e;
    }
    // After the commit, so nobody is told about a post that was rolled back.
    // Everyone on the staff now (not people who have left) — the same people the Notices board shows it to.
    const staff = await currentStaff(now);
    await notifyEachPerson('SCHOOL_NEWS', teacherId => schoolNewsMessage({ teacherId, newsId, title: news.title, body }),
      staff.map(p => p.userId), { actorUserId: opts.actorUserId });
  } catch (e) {
    console.warn('[school-news] Enrolment post skipped:', e instanceof Error ? e.message : e);
  }
}

/**
 * What Home shows: the newest post while it's pinned on the board (ADR 0075), and none while New enrolment is switched off
 * (BR-NB-114). Only the post itself — not which child it came from — plus the New students look (colour, icon, name), so
 * Home dresses it as the board does (UI-CONVENTIONS "School news is a welcome").
 */
export async function recentNews(now = new Date()) {
  if (!switchOn(await settingValue(ENROLMENT_NEWS_SETTING))) return [];
  const days = await newsShowDaysSetting();
  const rows = await db.select().from(schoolNews).where(gte(schoolNews.postedAt, newsShowsFrom(now, days)));
  const category = NOTICE_KINDS.NEW_STUDENTS;
  return visibleNews(rows, now, days).map(r => ({ id: r.id, kind: r.kind, title: r.title, body: r.body, postedAt: r.postedAt, category }));
}

/** Hide a post for everyone. False when there's no such post. */
export async function hideNews(id: string, by: { id: string }): Promise<boolean> {
  const [row] = await db.select({ id: schoolNews.id }).from(schoolNews).where(eq(schoolNews.id, id));
  if (!row) return false;
  await db.update(schoolNews).set({ hiddenAt: new Date(), hiddenByUserId: by.id }).where(eq(schoolNews.id, id));
  return true;
}
