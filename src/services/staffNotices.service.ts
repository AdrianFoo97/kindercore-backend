import { randomUUID } from 'crypto';
import { and, desc, eq, gte, inArray, isNull, lt, or, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { schoolNews, staffNoticeDeletions, staffNoticeEvents, staffNoticeSeen, staffNotices, systemSettings, teachers } from '../db/schema.js';
import { NOTICE_KINDS, type BoardSwitches } from './noticeKinds.logic.js';
import { boardSwitches } from './noticeKinds.service.js';
import { boardPoolFor, poolRowsFor } from './profitSharePublish.service.js';
import { boardBonusFor, bonusRowsFor } from './annualBonusPublish.service.js';
import { isAdminRole, resolveGrants } from '../middlewares/auth.middleware.js';
import { fileStem } from './privateUploads.service.js';
import { malaysiaDate } from './staffAccess.service.js';
import { BOARD_NEWS_LIMIT, newsPinned, newsShowsFrom } from './schoolNews.logic.js';
import { newsShowDaysSetting } from './schoolNews.service.js';
import { audienceMembers, audienceOf, currentStaff, type StaffMember } from './staffAudience.service.js';
import { boardEventsFor, pastEventsFor } from './schoolEvents.service.js';
import { boardVisitsFor } from './schoolVisits.service.js';
import {
  SHOW_DAYS_SETTING, boardOrder, canConfirm, inAudience, lastConfirmedAt, latestEndedOn, noticeEndedOn, poolRowEndedOn, readList, remindable, showDays, stillShowing,
  stillOnBoard, unreadCount,
  type BoardItem, type NoticeAudience,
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

/** The school-wide "Keep in Latest for" (days) — the Latest age limit and a new notice's prefilled Show until (ADR 0075). */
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

type SeenRow = Awaited<ReturnType<typeof seenRows>>[number];
type AudienceCols = Pick<NoticeRow, 'id' | 'asksConfirm' | 'audienceEveryone' | 'audienceBranchIds' | 'audienceDepartmentIds'>;

/**
 * Per notice: how many of its audience (now) have seen / confirmed it — the rows grouped once, not scanned per notice.
 * `rows`: the notices' seen rows when the caller has already read them.
 */
async function countsFor(notices: AudienceCols[], staff: StaffMember[], rows?: SeenRow[]) {
  const byNotice = new Map<string, SeenRow[]>();
  for (const r of rows ?? await seenRows('NOTICE', notices.map(n => n.id))) {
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
  id: staffNotices.id, title: staffNotices.title, preview: sql<string>`LEFT(${staffNotices.body}, ${PREVIEW_CHARS})`,
  postedAt: staffNotices.postedAt, postedByName: staffNotices.postedByName, editedAt: staffNotices.editedAt, showUntil: staffNotices.showUntil,
  effectiveFrom: staffNotices.effectiveFrom,
  pinned: staffNotices.pinned, asksConfirm: staffNotices.asksConfirm, attachments: staffNotices.attachments,
  audienceEveryone: staffNotices.audienceEveryone, audienceBranchIds: staffNotices.audienceBranchIds, audienceDepartmentIds: staffNotices.audienceDepartmentIds,
};

/**
 * Posted notices that may still be on someone's board (BR-NB-19, 134, 137): Show until not passed, pinned (whatever its
 * date, until unpinned), or asking for confirmation (whoever hasn't confirmed keeps it). Filtered in SQL; each person's
 * board then keeps what stillOnBoard says.
 */
function boardPosted(now: Date) {
  return db.select(LIST_COLUMNS).from(staffNotices).where(and(eq(staffNotices.status, 'POSTED'), or(
    isNull(staffNotices.showUntil), gte(staffNotices.showUntil, malaysiaDate(now)), eq(staffNotices.pinned, true), eq(staffNotices.asksConfirm, true),
  ))).orderBy(desc(staffNotices.postedAt));
}

/**
 * Posted notices whose Show until has passed and that are neither pinned nor asking for confirmation — boardPosted's
 * other half — the most recently ended first (enough to fill PAST_LIMIT after the audience filter).
 */
function pastPosted(now: Date) {
  return db.select(LIST_COLUMNS).from(staffNotices).where(and(eq(staffNotices.status, 'POSTED'), lt(staffNotices.showUntil, malaysiaDate(now)),
    eq(staffNotices.pinned, false), eq(staffNotices.asksConfirm, false)))
    .orderBy(desc(staffNotices.showUntil)).limit(PAST_SCAN_LIMIT);
}

/** The settings the board and Past notices both cut by — read once, so the two lists agree (ADR 0075). */
interface BoardContext { switches: BoardSwitches; latestDays: number; pinDays: number }

async function boardContext(): Promise<BoardContext> {
  const [switches, latestDays, pinDays] = await Promise.all([boardSwitches(), showDaysSetting(), newsShowDaysSetting()]);
  return { switches, latestDays, pinDays };
}

/** School news's one cut date (ADR 0075): on or after it, the board (pinned, then Latest); before it, Past notices. */
const newsCut = (now: Date, c: BoardContext) => newsShowsFrom(now, Math.max(c.pinDays, c.latestDays));

const NEWS_COLUMNS = { id: schoolNews.id, title: schoolNews.title, body: schoolNews.body, postedAt: schoolNews.postedAt };

/**
 * School news nobody hid, posted on or after `from` (the board's cut, or the pin window for the badge), newest first —
 * BOARD_NEWS_LIMIT only as a safety bound. None while New enrolment is off.
 */
async function boardSchoolNews(on: boolean, from: Date) {
  if (!on) return [];
  return db.select(NEWS_COLUMNS).from(schoolNews).where(and(isNull(schoolNews.hiddenAt), gte(schoolNews.postedAt, from)))
    .orderBy(desc(schoolNews.postedAt)).limit(BOARD_NEWS_LIMIT);
}

/** School news in Past notices: not hidden, before the board's cut date, newest first, bounded. None while switched off. */
async function pastSchoolNews(on: boolean, cut: Date) {
  if (!on) return [];
  return db.select(NEWS_COLUMNS).from(schoolNews).where(and(isNull(schoolNews.hiddenAt), lt(schoolNews.postedAt, cut)))
    .orderBy(desc(schoolNews.postedAt)).limit(PAST_LIMIT);
}

/**
 * The board for one staff member (BR-NB-9 / 11, 32–40; ADR 0075): notices whose audience includes them, school news,
 * school events and the team pool published — each kind only while its switch is on (events always: their switch only
 * pins the next 2, off they're Latest rows) — that are still on the board (stillOnBoard: waiting for them, pinned, or
 * inside Show until and "Keep in Latest for"), in board order, each with THEIR seen state as it was before this visit
 * (reading never marks anything). Posters also get each notice's counts. Without the booked school visits (boardFor
 * adds them), so the tab badge never reads them.
 * `badge`: only what can be unread or waiting — school news in its pin window, no team pool row (never unread).
 */
// Staff aren't sent who posted a notice (BR-NB-9, user 2026-12-01) — only those who may post are.
async function noticeItemsFor(me: StaffMember | null, poster: boolean, now: Date, c: BoardContext, badge = false) {
  if (!me) return [];
  const { switches, latestDays, pinDays } = c;
  const [notices, news, staff, pool, bonus] = await Promise.all([
    boardPosted(now), boardSchoolNews(switches.NEW_STUDENTS, badge ? newsShowsFrom(now, pinDays) : newsCut(now, c)),
    poster ? currentStaff(now) : Promise.resolve([]), switches.TEAM_POOL && !badge ? boardPoolFor(now) : Promise.resolve([]),
    switches.ANNUAL_BONUS && !badge ? boardBonusFor(now) : Promise.resolve([]),
  ]);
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
        type: 'NOTICE' as const, id: n.id, title: n.title, preview: n.preview, category: NOTICE_KINDS.ANNOUNCEMENT,
        at: n.postedAt!, ...(poster ? { postedByName: n.postedByName } : {}), editedAt: n.editedAt, showUntil: n.showUntil,
        // Shown on the Action required card only (BR-NB-145) — never moves or orders anything (147).
        effectiveFrom: n.effectiveFrom,
        pinned: n.pinned, asksConfirm: n.asksConfirm,
        seen: !!r, confirmed, waiting: n.asksConfirm && !confirmed,
        attachmentCount: (n.attachments ?? []).length, counts: counts.get(n.id) ?? null,
      };
    }),
    // Pinned while new; after that a Latest row that never counts as unread (BR-NB-131).
    ...news.map(p => {
      const pinned = newsPinned(p.postedAt, now, pinDays);
      return {
        type: 'SCHOOL_NEWS' as const, id: p.id, title: p.title, body: p.body, at: p.postedAt, category: NOTICE_KINDS.NEW_STUDENTS,
        pinned, waiting: false, seen: !pinned || seenNews.has(p.id),
      };
    }),
    // School events as themselves (BR-EV-22; ADR 0022), the next 2 pinned while Upcoming events is on (BR-NB-97).
    ...(await boardEventsFor(me, now, { pinUpcoming: switches.EVENTS })),
    ...pool,
    ...bonus,
  ];
  return boardOrder(items.filter(i => stillOnBoard(i, now, latestDays)));
}

/**
 * The staff board: what noticeItemsFor gives, then the booked school visits — soonest first, outside board order: their
 * own group, never paged, never unread (BR-NB-88..95; ADR 0060).
 */
export async function boardFor(me: StaffMember | null, poster: boolean, now = new Date()) {
  if (!me) return [];
  const c = await boardContext();
  const [items, visits] = await Promise.all([
    noticeItemsFor(me, poster, now, c), c.switches.SCHOOL_VISITS ? boardVisitsFor(now) : Promise.resolve([]),
  ]);
  return [...items, ...visits];
}

/** The Notices tab badge: unread board items, and how many wait for their confirmation. Visits never count, so aren't read. */
export async function summaryFor(me: StaffMember | null, now = new Date()) {
  const c = await boardContext(); // read once: the count and the board's "last N days" agree
  const items = await noticeItemsFor(me, false, now, c, true);
  return { unread: unreadCount(items), waiting: items.filter(i => i.waiting).length };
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

/**
 * Past notices for one staff member (ADR 0075) — what their board no longer shows, cut by the board's own rules
 * (stillOnBoard, newsCut), the most recently ended first, each with `endedOn` (the Malaysian day it left the board):
 * - HR notices in their audience past their Show until or the Latest age limit — not pinned, not waiting for them;
 * - enrolment news before the board's cut date, and every team pool and annual bonus row the board doesn't show (one per month still
 *   published) — each while its switch is on;
 * - past and cancelled events (BR-EV-19, 21).
 */
export async function pastFor(me: StaffMember | null, now = new Date()) {
  if (!me) return [];
  const c = await boardContext();
  const [expired, live] = await Promise.all([pastPosted(now), boardPosted(now)]);
  const candidates = [...expired, ...live].filter(n => inAudience(me, audienceOf(n)));
  const [seenNotices, events, news, poolRows, bonusRows] = await Promise.all([
    seenRows('NOTICE', candidates.map(n => n.id), me.id), pastEventsFor(me, now),
    pastSchoolNews(c.switches.NEW_STUDENTS, newsCut(now, c)), c.switches.TEAM_POOL ? poolRowsFor(now) : Promise.resolve([]),
    c.switches.ANNUAL_BONUS ? bonusRowsFor(now) : Promise.resolve([]),
  ]);
  const seen = new Map(seenNotices.map(r => [r.itemId, r]));
  const confirmedAt = (id: string) => seen.get(id)?.confirmedAt ?? null;
  // The board's own test, so a notice is on exactly one of the two lists.
  const past = candidates.filter(n => !stillOnBoard(
    { type: 'NOTICE', at: n.postedAt!, pinned: n.pinned, waiting: n.asksConfirm && !confirmedAt(n.id), showUntil: n.showUntil }, now, c.latestDays));
  // Dated and sorted before the cut, so the cut keeps the most recently ended — none falls off both lists.
  const notices = past.map(n => ({
    type: 'NOTICE' as const, id: n.id, title: n.title, preview: n.preview, category: NOTICE_KINDS.ANNOUNCEMENT, at: n.postedAt!,
    showUntil: n.showUntil, endedOn: noticeEndedOn(n.postedAt!, n.showUntil, confirmedAt(n.id), c.latestDays), asksConfirm: n.asksConfirm,
    seen: seen.has(n.id), confirmed: !!confirmedAt(n.id), attachmentCount: (n.attachments ?? []).length,
  })).sort(endedFirst).slice(0, PAST_LIMIT);
  // The latest calendar month is the board's while inside its days; every other month still published is here.
  const pastMonths = <T extends BoardItem>(rows: T[]) => rows.flatMap((p, i) => (i === 0 && stillOnBoard(p, now, c.latestDays) ? [] : [{
    ...p, endedOn: poolRowEndedOn(p.at, rows.slice(0, i).map(later => later.at), c.latestDays),
  }]));
  const items = [
    ...notices,
    ...news.map(p => ({
      type: 'SCHOOL_NEWS' as const, id: p.id, title: p.title, body: p.body, at: p.postedAt, category: NOTICE_KINDS.NEW_STUDENTS,
      endedOn: latestEndedOn(p.postedAt, Math.max(c.pinDays, c.latestDays)), pinned: false, waiting: false, seen: true,
    })),
    ...pastMonths(poolRows),
    ...pastMonths(bonusRows),
    ...events,
  ];
  return items.sort(endedFirst).slice(0, PAST_LIMIT);
}

/** Past notices' order: the most recently ended first, then the newest. */
const endedFirst = (a: { endedOn: string; at: Date }, b: { endedOn: string; at: Date }) =>
  b.endedOn.localeCompare(a.endedOn) || b.at.getTime() - a.at.getTime();

/** May this caller read this notice? Posters: any. Staff: a posted notice whose audience includes them now. */
export const mayRead = (n: NoticeRow, me: StaffMember | null, poster: boolean) =>
  poster || (n.status === 'POSTED' && !!me && inAudience(me, audienceOf(n)));

/** One notice as the caller may see it: their own status; posters also its counts and audience. */
export async function noticeFor(n: NoticeRow, me: StaffMember | null, poster: boolean, now = new Date()) {
  const [[mine], days] = await Promise.all([me ? seenRows('NOTICE', [n.id], me.id) : Promise.resolve([]), showDaysSetting()]);
  const inIt = !!me && inAudience(me, audienceOf(n));
  const mineCurrent = stillShowing(n, now, inIt && n.asksConfirm && !mine?.confirmedAt ? 1 : 0, days);
  const base = {
    id: n.id, status: n.status, title: n.title, body: n.body, attachments: attachmentsOf(n), category: NOTICE_KINDS.ANNOUNCEMENT,
    postedAt: n.postedAt, editedAt: n.editedAt, showUntil: n.showUntil, effectiveFrom: n.effectiveFrom,
    current: mineCurrent, pinned: n.pinned, asksConfirm: n.asksConfirm,
    /** The Malaysian day it left Latest (Show until or the age limit, whichever came first) — the "Ended" pill; null while current. */
    endedOn: n.status === 'POSTED' && n.postedAt && !mineCurrent ? noticeEndedOn(n.postedAt, n.showUntil, mine?.confirmedAt ?? null, days) : null,
    seenAt: mine?.seenAt ?? null, confirmedAt: mine?.confirmedAt ?? null,
    /** The version read — "I've read this" sends it back, so a confirmation is never for words the person didn't see. */
    version: n.version,
    canConfirm: canConfirm(n, inIt, !!mine?.confirmedAt),
  };
  if (!poster) return base;
  // One read of its seen rows, for the counts and the last confirmation.
  const [rows, staff] = await Promise.all([seenRows('NOTICE', [n.id]), currentStaff(now)]);
  const counts = (await countsFor([n], staff, rows)).get(n.id)!;
  const current = n.status === 'POSTED' && stillShowing(n, now, counts.total - counts.confirmed, days);
  // For the poster it ended when it left Latest — or, asking to confirm, when the last person confirmed, if later
  // (BR-NB-142). Known limits: unpinning has no stored date, so a notice kept current only by its pin still dates from
  // Show until / the age limit; and every confirmation counts, so when the last person still to confirm left the school
  // instead, it dates from the last confirmation before that (accepted).
  const endedOn = !current && n.status === 'POSTED' && n.postedAt
    ? noticeEndedOn(n.postedAt, n.showUntil, n.asksConfirm ? lastConfirmedAt(rows) : null, days)
    : null;
  return {
    // Still showing to someone (BR-NB-134, 137): pinned, asking anyone who hasn't confirmed, or still in Latest.
    ...base, current, endedOn,
    postedByName: n.postedByName, counts, pinnedFlag: n.pinned, audience: audienceOf(n),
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
    const [n] = await tx.select({ status: staffNotices.status, version: staffNotices.version, asksConfirm: staffNotices.asksConfirm })
      .from(staffNotices).where(eq(staffNotices.id, noticeId)).for('update');
    if (!n || n.version !== version) return 'stale' as const;
    if (!canConfirm(n, true, false)) return 'not-asking' as const;
    await tx.insert(staffNoticeSeen).values({ id: randomUUID(), itemKind: 'NOTICE', itemId: noticeId, teacherId: me.id, seenAt: now, confirmedAt: now })
      .onDuplicateKeyUpdate({ set: { confirmedAt: sql`COALESCE(${staffNoticeSeen.confirmedAt}, VALUES(\`confirmedAt\`))` } });
    return 'ok' as const;
  });
}

/** School-news posts shown on the caller's board are now seen (BR-NB-39) — only posts still on it (none while switched off). */
export async function markNewsSeen(ids: string[], me: StaffMember, now = new Date()): Promise<void> {
  const c = await boardContext();
  const showing = new Set((await boardSchoolNews(c.switches.NEW_STUDENTS, newsCut(now, c))).map(p => p.id));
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
  const [notices, deletions, staff, days] = await Promise.all([
    db.select({
      id: staffNotices.id, status: staffNotices.status, title: staffNotices.title, pinned: staffNotices.pinned, asksConfirm: staffNotices.asksConfirm,
      showUntil: staffNotices.showUntil, effectiveFrom: staffNotices.effectiveFrom, postedAt: staffNotices.postedAt, postedByName: staffNotices.postedByName, updatedAt: staffNotices.updatedAt,
      updatedByName: staffNotices.updatedByName, withdrawnAt: staffNotices.withdrawnAt,
      audienceEveryone: staffNotices.audienceEveryone, audienceBranchIds: staffNotices.audienceBranchIds, audienceDepartmentIds: staffNotices.audienceDepartmentIds,
    }).from(staffNotices).orderBy(desc(staffNotices.updatedAt)),
    db.select({
      id: staffNoticeDeletions.id, title: staffNoticeDeletions.title, postedByName: staffNoticeDeletions.postedByName, postedAt: staffNoticeDeletions.postedAt,
      deletedByName: staffNoticeDeletions.deletedByName, deletedAt: staffNoticeDeletions.deletedAt, audienceCount: staffNoticeDeletions.audienceCount,
      seenCount: staffNoticeDeletions.seenCount, confirmedCount: staffNoticeDeletions.confirmedCount, asksConfirm: staffNoticeDeletions.asksConfirm,
    }).from(staffNoticeDeletions).orderBy(desc(staffNoticeDeletions.deletedAt)),
    currentStaff(now),
    showDaysSetting(),
  ]);
  const counts = await countsFor(notices, staff);
  const stillToConfirm = (id: string) => counts.get(id)!.total - counts.get(id)!.confirmed;
  return {
    notices: notices.map(n => ({
      id: n.id, status: n.status, title: n.title, category: NOTICE_KINDS.ANNOUNCEMENT, audience: audienceOf(n), pinned: n.pinned, asksConfirm: n.asksConfirm,
      // Still showing to someone (BR-NB-134, 137): pinned, asking anyone who hasn’t confirmed, or still in Latest — as staff see it.
      showUntil: n.showUntil, current: n.status === 'POSTED' && stillShowing(n, now, stillToConfirm(n.id), days), postedAt: n.postedAt, postedByName: n.postedByName,
      effectiveFrom: n.effectiveFrom, updatedAt: n.updatedAt, updatedByName: n.updatedByName, withdrawnAt: n.withdrawnAt, counts: counts.get(n.id)!,
    })),
    deletions,
  };
}

/** How many staff an audience reaches now (the form's live "12 staff"). */
export async function audienceCount(a: NoticeAudience, now = new Date()): Promise<number> {
  return audienceMembers(await currentStaff(now), a).length;
}
