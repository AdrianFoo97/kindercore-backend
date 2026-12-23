import { randomUUID } from 'crypto';
import { and, desc, eq, gte, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { schoolNews, staffNoticeDeletions, staffNoticeEvents, staffNoticeSeen, staffNotices, systemSettings, teachers } from '../db/schema.js';
import { isAdminRole, resolveGrants } from '../middlewares/auth.middleware.js';
import { fileStem } from './privateUploads.service.js';
import { malaysiaDate } from './staffAccess.service.js';
import { newsShowsFrom, recentVisibleNews } from './schoolNews.logic.js';
import { newsShowDaysSetting } from './schoolNews.service.js';
import { audienceMembers, audienceOf, currentStaff, type StaffMember } from './staffAudience.service.js';
import { categoryLookup } from './staffNoticeCategories.service.js';
import { boardEventsFor, pastEventsFor } from './schoolEvents.service.js';
import { boardVisitsFor } from './schoolVisits.service.js';
import {
  SHOW_DAYS_SETTING, boardOrder, canConfirm, effectivePinned, inAudience, isCurrent, readList, remindable, showDays, unreadCount,
  type NoticeAudience,
} from './staffNotices.logic.js';

// Staff noticeboard — reading (requirement staff-noticeboard.md, ADR 0018). Staff see only notices whose audience
// includes them now (worked out live), with only their own seen / confirmed state; those who may post (HR_NOTICES_POST,
// admins always) see every notice, its read list and history. Writes are in staffNoticesWrite.service.

export const POST_NOTICES = 'HR_NOTICES_POST';
const PREVIEW_CHARS = 160;
/** Past notices listed at once (newest ended first). */
export const PAST_LIMIT = 100;
/** How many recently ended notices are read to fill PAST_LIMIT — a narrow audience is in only some of them. */
const PAST_SCAN_LIMIT = PAST_LIMIT * 5;

export type NoticeRow = typeof staffNotices.$inferSelect;

/** May this account post, edit and manage notices? */
export async function mayPost(user: { id: string; role: string }): Promise<boolean> {
  return isAdminRole(user.role) || (await resolveGrants(user.id)).views.has(POST_NOTICES);
}

/** The school-wide "Show new notices for" (days). */
export async function showDaysSetting(): Promise<number> {
  const [row] = await db.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, SHOW_DAYS_SETTING));
  return showDays(row?.value);
}

export async function loadNotice(id: string): Promise<NoticeRow | null> {
  const [row] = await db.select().from(staffNotices).where(eq(staffNotices.id, id));
  return row ?? null;
}

/** Attachments as the app sees them — never a server path. */
export const attachmentsOf = (n: NoticeRow) => (n.attachments ?? []).map(a => ({ id: fileStem(a.id), kind: a.kind, mime: a.mime, size: a.size, name: a.name }));

async function seenRows(kind: 'NOTICE' | 'SCHOOL_NEWS', itemIds: string[], teacherId?: string) {
  if (!itemIds.length) return [];
  return db.select({ itemId: staffNoticeSeen.itemId, teacherId: staffNoticeSeen.teacherId, seenAt: staffNoticeSeen.seenAt, confirmedAt: staffNoticeSeen.confirmedAt })
    .from(staffNoticeSeen).where(and(
    eq(staffNoticeSeen.itemKind, kind), inArray(staffNoticeSeen.itemId, itemIds),
    ...(teacherId ? [eq(staffNoticeSeen.teacherId, teacherId)] : []),
  ));
}

type AudienceCols = Pick<NoticeRow, 'id' | 'asksConfirm' | 'audienceEveryone' | 'audienceBranchIds' | 'audienceDepartmentIds'>;

/** Per notice: how many of its audience (now) have seen / confirmed it — the rows grouped once, not scanned per notice. */
async function countsFor(notices: AudienceCols[], staff: StaffMember[]) {
  const byNotice = new Map<string, Awaited<ReturnType<typeof seenRows>>>();
  for (const r of await seenRows('NOTICE', notices.map(n => n.id))) {
    const list = byNotice.get(r.itemId);
    if (list) list.push(r); else byNotice.set(r.itemId, [r]);
  }
  return new Map(notices.map(n => {
    const list = readList(audienceMembers(staff, audienceOf(n)), byNotice.get(n.id) ?? [], n.asksConfirm);
    return [n.id, { total: list.total, seen: list.seen, confirmed: list.confirmed }];
  }));
}

/** What a list row needs — a short preview, never the whole text. */
const LIST_COLUMNS = {
  id: staffNotices.id, categoryId: staffNotices.categoryId, title: staffNotices.title, preview: sql<string>`LEFT(${staffNotices.body}, ${PREVIEW_CHARS})`,
  postedAt: staffNotices.postedAt, postedByName: staffNotices.postedByName, editedAt: staffNotices.editedAt, showUntil: staffNotices.showUntil,
  pinned: staffNotices.pinned, asksConfirm: staffNotices.asksConfirm, attachments: staffNotices.attachments,
  audienceEveryone: staffNotices.audienceEveryone, audienceBranchIds: staffNotices.audienceBranchIds, audienceDepartmentIds: staffNotices.audienceDepartmentIds,
};

/** Posted notices still current today (Malaysia) — filtered in SQL, so expired ones never load. */
function currentPosted(now: Date) {
  return db.select(LIST_COLUMNS).from(staffNotices).where(and(eq(staffNotices.status, 'POSTED'),
    or(isNull(staffNotices.showUntil), gte(staffNotices.showUntil, malaysiaDate(now))))).orderBy(desc(staffNotices.postedAt));
}

/** Posted notices whose Show until has passed, the most recently ended first (enough to fill PAST_LIMIT after the audience filter). */
function pastPosted(now: Date) {
  return db.select(LIST_COLUMNS).from(staffNotices).where(and(eq(staffNotices.status, 'POSTED'), lt(staffNotices.showUntil, malaysiaDate(now))))
    .orderBy(desc(staffNotices.showUntil)).limit(PAST_SCAN_LIMIT);
}

/** School news still showing with the period set now (BR-NB-80: a change applies at once to every post). */
async function recentSchoolNews(now: Date, days?: number) {
  days ??= await newsShowDaysSetting();
  const rows = await db.select().from(schoolNews).where(gte(schoolNews.postedAt, newsShowsFrom(now, days)));
  return recentVisibleNews(rows, now, days);
}

/**
 * The board for one staff member (BR-NB-9 / 11, 32–40): current notices whose audience includes them, then every
 * school-news post still showing — in board order, each with THEIR seen state as it was before this visit (reading
 * never marks anything). Posters also get each notice's counts. Without the booked school visits (boardFor adds them),
 * so the tab badge never reads them.
 */
// Staff aren't sent who posted a notice (BR-NB-9, user 2026-12-01) — only those who may post are.
async function noticeItemsFor(me: StaffMember | null, poster: boolean, now: Date, newsDays?: number) {
  if (!me) return [];
  const [notices, news, staff, categories] = await Promise.all([currentPosted(now), recentSchoolNews(now, newsDays), poster ? currentStaff(now) : Promise.resolve([]), categoryLookup()]);
  const mine = notices.filter(n => inAudience(me, audienceOf(n)));
  const [noticeSeen, newsSeen, counts] = await Promise.all([
    seenRows('NOTICE', mine.map(n => n.id), me.id),
    seenRows('SCHOOL_NEWS', news.map(n => n.id), me.id),
    poster ? countsFor(mine, staff) : Promise.resolve(new Map()),
  ]);
  const seenNotice = new Map(noticeSeen.map(r => [r.itemId, r]));
  const seenNews = new Set(newsSeen.map(r => r.itemId));
  const items = [
    ...mine.map(n => {
      const r = seenNotice.get(n.id);
      const confirmed = !!r?.confirmedAt;
      return {
        type: 'NOTICE' as const, id: n.id, title: n.title, preview: n.preview, category: categories.of(n.categoryId),
        at: n.postedAt!, ...(poster ? { postedByName: n.postedByName } : {}), editedAt: n.editedAt, showUntil: n.showUntil,
        pinned: effectivePinned(n, now), asksConfirm: n.asksConfirm,
        seen: !!r, confirmed, waiting: n.asksConfirm && !confirmed,
        attachmentCount: (n.attachments ?? []).length, counts: counts.get(n.id) ?? null,
      };
    }),
    ...news.map(p => ({
      type: 'SCHOOL_NEWS' as const, id: p.id, title: p.title, body: p.body, at: p.postedAt, category: categories.schoolNews(),
      pinned: false, waiting: false, seen: seenNews.has(p.id),
    })),
    // School events as themselves, in the built-in Events category (BR-EV-22; ADR 0022).
    ...(await boardEventsFor(me, now)),
  ];
  return boardOrder(items);
}

/**
 * The staff board: what noticeItemsFor gives, then the booked school visits — soonest first, outside board order: their
 * own group, never paged, never unread (BR-NB-88..95; ADR 0060).
 */
export async function boardFor(me: StaffMember | null, poster: boolean, now = new Date()) {
  if (!me) return [];
  const [items, visits] = await Promise.all([noticeItemsFor(me, poster, now), boardVisitsFor(now)]);
  return [...items, ...visits];
}

/** The Notices tab badge: unread board items, and how many wait for their confirmation. Visits never count, so aren't read. */
export async function summaryFor(me: StaffMember | null, now = new Date()) {
  const newsShowDays = await newsShowDaysSetting(); // read once: the count and the board's "last N days" agree
  const items = await noticeItemsFor(me, false, now, newsShowDays);
  // newsShowDays: for the board's "No new students in the last N days.", so the staff board needn't load every setting for one number.
  return { unread: unreadCount(items), waiting: items.filter(i => i.waiting).length, newsShowDays };
}

/** Drafts, newest edit first — what posters pick up again (no text). */
export function draftList() {
  return db.select({ id: staffNotices.id, title: staffNotices.title, updatedAt: staffNotices.updatedAt, updatedByName: staffNotices.updatedByName })
    .from(staffNotices).where(eq(staffNotices.status, 'DRAFT')).orderBy(desc(staffNotices.updatedAt));
}

/** How many drafts there are (the board's "Drafts" row, for posters). */
export async function draftCount(): Promise<number> {
  const [row] = await db.select({ n: sql<number>`COUNT(*)` }).from(staffNotices).where(eq(staffNotices.status, 'DRAFT'));
  return Number(row?.n ?? 0);
}

/** Past notices for one staff member: posted, in their audience, Show until passed — the most recently ended first. */
export async function pastFor(me: StaffMember | null, now = new Date()) {
  if (!me) return [];
  const [all, categories] = await Promise.all([pastPosted(now), categoryLookup()]);
  const past = all.filter(n => inAudience(me, audienceOf(n))).slice(0, PAST_LIMIT);
  const [seenNotices, events] = await Promise.all([seenRows('NOTICE', past.map(n => n.id), me.id), pastEventsFor(me, now)]);
  const seen = new Map(seenNotices.map(r => [r.itemId, r]));
  const notices = past.map(n => ({
    type: 'NOTICE' as const, id: n.id, title: n.title, preview: n.preview, category: categories.of(n.categoryId), at: n.postedAt!,
    showUntil: n.showUntil, asksConfirm: n.asksConfirm,
    seen: seen.has(n.id), confirmed: !!seen.get(n.id)?.confirmedAt, attachmentCount: (n.attachments ?? []).length,
  }));
  // Past and cancelled events join them, by the day each ended (newest first — BR-EV-19, 21).
  const endedOf = (i: (typeof notices)[number] | (typeof events)[number]) => (i.type === 'EVENT' ? i.endedOn : i.showUntil ?? '');
  return [...notices, ...events].sort((a, b) => endedOf(b).localeCompare(endedOf(a))).slice(0, PAST_LIMIT);
}

/** May this caller read this notice? Posters: any. Staff: a posted notice whose audience includes them now. */
export const mayRead = (n: NoticeRow, me: StaffMember | null, poster: boolean) =>
  poster || (n.status === 'POSTED' && !!me && inAudience(me, audienceOf(n)));

/** One notice as the caller may see it: their own status; posters also its counts and audience. */
export async function noticeFor(n: NoticeRow, me: StaffMember | null, poster: boolean, now = new Date()) {
  const [[mine], categories] = await Promise.all([me ? seenRows('NOTICE', [n.id], me.id) : Promise.resolve([]), categoryLookup()]);
  const inIt = !!me && inAudience(me, audienceOf(n));
  const base = {
    id: n.id, status: n.status, title: n.title, body: n.body, attachments: attachmentsOf(n), category: categories.of(n.categoryId),
    postedAt: n.postedAt, editedAt: n.editedAt, showUntil: n.showUntil,
    current: isCurrent(n.showUntil, now), pinned: effectivePinned(n, now), asksConfirm: n.asksConfirm,
    seenAt: mine?.seenAt ?? null, confirmedAt: mine?.confirmedAt ?? null,
    /** The version read — "I've read this" sends it back, so a confirmation is never for words the person didn't see. */
    version: n.version,
    canConfirm: canConfirm(n, inIt, !!mine?.confirmedAt, now),
  };
  if (!poster) return base;
  const counts = (await countsFor([n], await currentStaff(now))).get(n.id)!;
  return {
    ...base, postedByName: n.postedByName, counts, pinnedFlag: n.pinned, audience: audienceOf(n),
    updatedAt: n.updatedAt, updatedByName: n.updatedByName, withdrawnAt: n.withdrawnAt,
    lastRemindedAt: n.lastRemindedAt, canRemind: remindable(n, now),
  };
}

/** Records the caller has seen a notice (opening it). The first time is kept. */
export async function markNoticeSeen(noticeId: string, me: StaffMember, now = new Date()): Promise<void> {
  await db.insert(staffNoticeSeen).values({ id: randomUUID(), itemKind: 'NOTICE', itemId: noticeId, teacherId: me.id, seenAt: now })
    .onDuplicateKeyUpdate({ set: { seenAt: sql`${staffNoticeSeen.seenAt}` } });
}

/**
 * "I've read this" (BR-NB-14) — for the version the person read. Locks the notice first (the same order as an edit:
 * notice, then seen rows), so an edit that asks everyone again can't slip in between: a confirmation of older words is
 * refused ('stale'). Also counts as seen; can't be undone; the first time is kept.
 */
export async function confirmNotice(noticeId: string, version: number, me: StaffMember, now = new Date()): Promise<'ok' | 'stale' | 'not-asking'> {
  return db.transaction(async tx => {
    const [n] = await tx.select({ status: staffNotices.status, version: staffNotices.version, asksConfirm: staffNotices.asksConfirm, showUntil: staffNotices.showUntil })
      .from(staffNotices).where(eq(staffNotices.id, noticeId)).for('update');
    if (!n || n.version !== version) return 'stale' as const;
    if (!canConfirm(n, true, false, now)) return 'not-asking' as const;
    await tx.insert(staffNoticeSeen).values({ id: randomUUID(), itemKind: 'NOTICE', itemId: noticeId, teacherId: me.id, seenAt: now, confirmedAt: now })
      .onDuplicateKeyUpdate({ set: { confirmedAt: sql`COALESCE(${staffNoticeSeen.confirmedAt}, VALUES(\`confirmedAt\`))` } });
    return 'ok' as const;
  });
}

/** School-news posts shown on the caller's board are now seen (BR-NB-39) — only posts still showing. */
export async function markNewsSeen(ids: string[], me: StaffMember, now = new Date()): Promise<void> {
  const showing = new Set((await recentSchoolNews(now)).map(p => p.id));
  const wanted = [...new Set(ids)].filter(id => showing.has(id));
  if (!wanted.length) return;
  await db.insert(staffNoticeSeen).values(wanted.map(itemId => ({ id: randomUUID(), itemKind: 'SCHOOL_NEWS' as const, itemId, teacherId: me.id, seenAt: now })))
    .onDuplicateKeyUpdate({ set: { seenAt: sql`${staffNoticeSeen.seenAt}` } });
}

/** The read list (posters): everyone in the audience now with their state, and the totals. */
export async function readListFor(n: NoticeRow, now = new Date()) {
  const list = readList(audienceMembers(await currentStaff(now), audienceOf(n)), await seenRows('NOTICE', [n.id]), n.asksConfirm);
  return {
    asksConfirm: n.asksConfirm, lastRemindedAt: n.lastRemindedAt,
    canRemind: remindable(n, now),
    total: list.total, seen: list.seen, confirmed: list.confirmed,
    people: list.people.map(p => ({ id: p.id, name: p.name, positionName: p.positionName, branchIds: p.branchIds, state: p.state, seenAt: p.seenAt, confirmedAt: p.confirmedAt })),
  };
}

/** The history (posters): every event, newest first, and records of people no longer in the audience. */
export async function historyFor(n: NoticeRow, now = new Date()) {
  const [events, rows, staff] = await Promise.all([
    db.select().from(staffNoticeEvents).where(eq(staffNoticeEvents.noticeId, n.id)).orderBy(desc(staffNoticeEvents.at)),
    seenRows('NOTICE', [n.id]),
    currentStaff(now),
  ]);
  const inIt = new Set(audienceMembers(staff, audienceOf(n)).map(p => p.id));
  const outsideRows = rows.filter(r => !inIt.has(r.teacherId));
  // Their staff record's name — they may have left or moved since.
  const names = new Map(outsideRows.length
    ? (await db.select({ id: teachers.id, name: teachers.name }).from(teachers).where(inArray(teachers.id, outsideRows.map(r => r.teacherId)))).map(t => [t.id, t.name])
    : []);
  const outside = outsideRows.map(r => ({ name: names.get(r.teacherId) ?? 'A former staff member', seenAt: r.seenAt, confirmedAt: r.confirmedAt }));
  return { events: events.map(e => ({ id: e.id, kind: e.kind, byName: e.byName, at: e.at, detail: e.detail })), noLongerInAudience: outside };
}

/** Everything posters manage (HRMS → Staff notices): every notice with its counts (no text), and the deletion records. */
export async function manageList(now = new Date()) {
  const [notices, deletions, staff] = await Promise.all([
    db.select({
      id: staffNotices.id, categoryId: staffNotices.categoryId, status: staffNotices.status, title: staffNotices.title, pinned: staffNotices.pinned, asksConfirm: staffNotices.asksConfirm,
      showUntil: staffNotices.showUntil, postedAt: staffNotices.postedAt, postedByName: staffNotices.postedByName, updatedAt: staffNotices.updatedAt,
      updatedByName: staffNotices.updatedByName, withdrawnAt: staffNotices.withdrawnAt,
      audienceEveryone: staffNotices.audienceEveryone, audienceBranchIds: staffNotices.audienceBranchIds, audienceDepartmentIds: staffNotices.audienceDepartmentIds,
    }).from(staffNotices).orderBy(desc(staffNotices.updatedAt)),
    db.select({
      id: staffNoticeDeletions.id, title: staffNoticeDeletions.title, postedByName: staffNoticeDeletions.postedByName, postedAt: staffNoticeDeletions.postedAt,
      deletedByName: staffNoticeDeletions.deletedByName, deletedAt: staffNoticeDeletions.deletedAt, audienceCount: staffNoticeDeletions.audienceCount,
      seenCount: staffNoticeDeletions.seenCount, confirmedCount: staffNoticeDeletions.confirmedCount, asksConfirm: staffNoticeDeletions.asksConfirm,
    }).from(staffNoticeDeletions).orderBy(desc(staffNoticeDeletions.deletedAt)),
    currentStaff(now),
  ]);
  const [counts, categories] = await Promise.all([countsFor(notices, staff), categoryLookup()]);
  return {
    notices: notices.map(n => ({
      id: n.id, status: n.status, title: n.title, category: categories.of(n.categoryId), audience: audienceOf(n), pinned: effectivePinned(n, now), asksConfirm: n.asksConfirm,
      showUntil: n.showUntil, current: isCurrent(n.showUntil, now), postedAt: n.postedAt, postedByName: n.postedByName,
      updatedAt: n.updatedAt, updatedByName: n.updatedByName, withdrawnAt: n.withdrawnAt, counts: counts.get(n.id)!,
    })),
    deletions,
  };
}

/** How many staff an audience reaches now (the form's live "12 staff"). */
export async function audienceCount(a: NoticeAudience, now = new Date()): Promise<number> {
  return audienceMembers(await currentStaff(now), a).length;
}
