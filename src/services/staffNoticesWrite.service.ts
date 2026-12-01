import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { and, eq, inArray, isNull, lt, ne, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../db/client.js';
import { staffNoticeCategories, staffNoticeDeletions, staffNoticeEvents, staffNoticeSeen, staffNotices } from '../db/schema.js';
import { staffNoticeMessage } from './notifications.logic.js';
import { notifyEachPerson } from './notifications.service.js';
import { fileStem } from './privateUploads.service.js';
import { categoryUsableForNotice } from './staffNoticeCategories.logic.js';
import { NEWS_SHOW_DAYS } from './schoolNews.logic.js';
import { malaysiaDate } from './staffAccess.service.js';
import { currentStaff, type StaffMember } from './staffAudience.service.js';
import { NOTICE_ATTACHMENTS_DIR, noticeAttachmentProblem, toAttachment } from './staffNoticeAttachments.service.js';
import {
  audienceShapeProblem, changesOnlyCategory, newlyInAudience, noticeTextProblem, readList, remindable, showUntilProblem, type NoticeAudience,
} from './staffNotices.logic.js';
import { audienceMembers, audienceOf, loadNotice, type NoticeRow } from './staffNotices.service.js';

// Staff noticeboard — writing (ADR 0018). Every rule is checked here, not only on screen. A write a form could clash
// with raises `version` and records who made it; a save from an older version is refused (409) with who changed it and
// when, and a deleted notice is a plain "missing". Bell notifications go out after the change is saved.

export interface NoticeInput {
  title: string;
  body: string;
  audience: NoticeAudience;
  pinned: boolean;
  asksConfirm: boolean;
  showUntil: string | null;
  /** Its category (required; never New students — ADR 0020). */
  categoryId: string;
}

/** Who is acting — their account, the name history keeps, and their staff record (null for an admin with none). */
export interface Actor { userId: string; name: string; staff: StaffMember | null }

export type WriteResult<T = object> =
  | ({ status: 'ok' } & T)
  | { status: 'problem'; message: string }
  | { status: 'missing' }
  | { status: 'conflict'; notice: NoticeRow }
  /** Remind was already used today (BR-NB-17). */
  | { status: 'already' };

const NO_MATCH = 'No staff match this audience.';
const WITHDRAWN_READ_ONLY = 'Put this notice back before changing it.';
/** School-news seen records are kept a while past the post leaving every board, then cleared at start-up. */
const NEWS_SEEN_KEEP_DAYS = NEWS_SHOW_DAYS * 2;
const affected = (r: unknown) => (r as [{ affectedRows?: number }])[0]?.affectedRows ?? 0;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** Why this notice can't be saved as it would stand, or null. Posting needs the text and an audience that reaches someone. */
function noticeProblem(input: NoticeInput, forPosting: boolean, staff: StaffMember[], checkDate: boolean, now: Date): string | null {
  return noticeTextProblem(input, forPosting)
    ?? (forPosting ? audienceShapeProblem(input.audience) ?? (audienceMembers(staff, input.audience).length ? null : NO_MATCH) : null)
    ?? (checkDate ? showUntilProblem(input.showUntil, now) : null);
}

const columnsOf = (i: NoticeInput) => ({
  title: i.title.trim(), body: i.body, pinned: i.pinned, asksConfirm: i.asksConfirm, showUntil: i.showUntil, categoryId: i.categoryId,
  audienceEveryone: i.audience.everyone,
  audienceBranchIds: i.audience.everyone ? null : i.audience.branchIds,
  audienceDepartmentIds: i.audience.everyone ? null : i.audience.departmentIds,
});

export const PICK_CATEGORY = 'Pick a category.';

/**
 * The notice's category, locked for this transaction — the FIRST lock in it (lock order: category list → notice → seen
 * rows, ADR 0020), so an edit can't cross a category's delete-and-move. Null when it's gone or is New students.
 */
async function lockCategory(tx: Tx, categoryId: string) {
  const [row] = await tx.select({ id: staffNoticeCategories.id, name: staffNoticeCategories.name, builtIn: staffNoticeCategories.builtIn })
    .from(staffNoticeCategories).where(eq(staffNoticeCategories.id, categoryId)).for('share');
  return categoryUsableForNotice(row) ? row : null;
}

async function addEvent(tx: Tx | typeof db, noticeId: string, kind: string, by: Actor, at: Date, detail: unknown = null) {
  await tx.insert(staffNoticeEvents).values({ id: randomUUID(), noticeId, kind, byUserId: by.userId, byName: by.name, at, detail });
}

/** The poster / editor counts as Seen — and Confirmed when it asks (ADR 0018). */
async function markOwn(tx: Tx | typeof db, noticeId: string, by: Actor, asksConfirm: boolean, at: Date) {
  if (!by.staff) return;
  await tx.insert(staffNoticeSeen).values({ id: randomUUID(), itemKind: 'NOTICE', itemId: noticeId, teacherId: by.staff.id, seenAt: at, confirmedAt: asksConfirm ? at : null })
    .onDuplicateKeyUpdate({ set: { confirmedAt: asksConfirm ? sql`COALESCE(${staffNoticeSeen.confirmedAt}, VALUES(\`confirmedAt\`))` : sql`${staffNoticeSeen.confirmedAt}` } });
}

function tell(people: StaffMember[], noticeId: string, title: string, why: 'NEW' | 'UPDATED' | 'REMIND', by: Actor): Promise<void> {
  return notifyEachPerson('STAFF_NOTICE', teacherId => staffNoticeMessage({ teacherId, noticeId, title, why }), people.map(p => p.userId), { actorUserId: by.userId });
}

/** Removes files nothing points to any more (after the change is saved). A failure is only logged — the file can't be reached. */
function removeFiles(fileIds: string[]) {
  for (const id of fileIds) {
    fs.rm(path.join(NOTICE_ATTACHMENTS_DIR, id), { force: true }, err => { if (err) console.warn(`[staff-notices] Couldn't remove ${id}: ${err.message}`); });
  }
}

/** The 409 answer: the notice as it is now — or "missing" when it was deleted meanwhile. */
async function conflictOrMissing(id: string): Promise<WriteResult<never>> {
  const now = await loadNotice(id);
  return now ? { status: 'conflict', notice: now } : { status: 'missing' };
}

/** When a notice goes up (inside its transaction): the poster's own record and the history line. */
async function recordPosting(tx: Tx, noticeId: string, asksConfirm: boolean, by: Actor, at: Date) {
  await markOwn(tx, noticeId, by, asksConfirm, at);
  await addEvent(tx, noticeId, 'POSTED', by, at);
}

/** A new notice — a draft, or posted straight away. */
export async function createNotice(input: NoticeInput, files: Express.Multer.File[], action: 'draft' | 'post', by: Actor, now = new Date()): Promise<WriteResult<{ id: string }>> {
  const staff = await currentStaff(now);
  const problem = noticeProblem(input, action === 'post', staff, true, now) ?? noticeAttachmentProblem(files);
  if (problem) return { status: 'problem', message: problem };
  const id = randomUUID();
  const posting = action === 'post';
  const created = await db.transaction(async tx => {
    if (!(await lockCategory(tx, input.categoryId))) return false;
    await tx.insert(staffNotices).values({
      id, status: posting ? 'POSTED' : 'DRAFT', ...columnsOf(input),
      attachments: files.length ? files.map(toAttachment) : null,
      version: 1, createdByUserId: by.userId, createdAt: now,
      ...(posting ? { postedByUserId: by.userId, postedByName: by.name, postedAt: now } : {}),
      updatedAt: now, updatedByUserId: by.userId, updatedByName: by.name,
    });
    if (posting) await recordPosting(tx, id, input.asksConfirm, by, now);
    return true;
  });
  if (!created) return { status: 'problem', message: PICK_CATEGORY };
  if (posting) await tell(audienceMembers(staff, input.audience), id, input.title.trim(), 'NEW', by);
  return { status: 'ok', id };
}

export interface EditOptions {
  version: number;
  /** Ids (with or without extension) of the attachments to keep; the rest are removed. */
  keepAttachmentIds: string[];
  /** On a posted notice that asks for confirmation: ask everyone again (clears Seen and Confirmed). */
  reconfirm: boolean;
}

/**
 * Edits a notice (BR-NB-20 / 41 / 42). On a posted one: "ask everyone again" — or switching confirmation on — saves the
 * earlier words and records to the history, clears Seen and Confirmed and sends "Updated notice"; otherwise people new to
 * the audience get "New notice". Switching confirmation off just stops asking (the confirmations stay in the history).
 */
export async function editNotice(id: string, input: NoticeInput, o: EditOptions, files: Express.Multer.File[], by: Actor, now = new Date()): Promise<WriteResult> {
  const existing = await loadNotice(id);
  if (!existing) return { status: 'missing' };
  if (existing.version !== o.version) return { status: 'conflict', notice: existing };
  // A withdrawn notice is kept read-only (BR-NB-21) — a change made then would reach nobody, and confirmation
  // switched on there would skip asking everyone (BR-NB-41).
  if (existing.status === 'WITHDRAWN') return { status: 'problem', message: WITHDRAWN_READ_ONLY };
  const keep = new Set(o.keepAttachmentIds.map(fileStem));
  const kept = (existing.attachments ?? []).filter(a => keep.has(fileStem(a.id)));
  const dropped = (existing.attachments ?? []).filter(a => !keep.has(fileStem(a.id))).map(a => a.id);
  const staff = await currentStaff(now);
  const posted = existing.status !== 'DRAFT';
  const problem = noticeProblem(input, posted, staff, input.showUntil !== existing.showUntil, now) ?? noticeAttachmentProblem(files, kept.length);
  if (problem) return { status: 'problem', message: problem };

  const live = existing.status === 'POSTED';
  // Only the category changed: an edit (Edited, history) — but it never asks staff again (BR-NB-54).
  const onlyCategory = changesOnlyCategory({ ...existing, audience: audienceOf(existing) }, input, dropped.length > 0 || files.length > 0);
  const askAgain = live && input.asksConfirm && !onlyCategory && (o.reconfirm || !existing.asksConfirm);
  const confirmOff = live && existing.asksConfirm && !input.asksConfirm;
  const attachments = [...kept, ...files.map(toAttachment)];

  const outcome = await db.transaction(async tx => {
    const category = await lockCategory(tx, input.categoryId);
    if (!category) return 'no-category' as const;
    // Its category as it is now (lock order still category → notice): a delete-and-move may have run since it was read.
    const [current] = await tx.select({ categoryId: staffNotices.categoryId }).from(staffNotices).where(eq(staffNotices.id, id)).for('update');
    const fromId = current?.categoryId ?? existing.categoryId;
    const fromName = fromId === input.categoryId ? null
      : (await tx.select({ name: staffNoticeCategories.name }).from(staffNoticeCategories).where(eq(staffNoticeCategories.id, fromId)))[0]?.name ?? null;
    const categoryChange = fromId === input.categoryId ? {} : { categoryFrom: fromName, categoryTo: category.name };
    const r = await tx.update(staffNotices).set({
      ...columnsOf(input), attachments: attachments.length ? attachments : null,
      version: sql`${staffNotices.version} + 1`, ...(posted ? { editedAt: now } : {}),
      updatedAt: now, updatedByUserId: by.userId, updatedByName: by.name,
    }).where(and(eq(staffNotices.id, id), eq(staffNotices.version, o.version), inArray(staffNotices.status, ['DRAFT', 'POSTED'])));
    if (!affected(r)) return 'stale' as const;
    const rows = await tx.select().from(staffNoticeSeen).where(and(eq(staffNoticeSeen.itemKind, 'NOTICE'), eq(staffNoticeSeen.itemId, id))).for('update');
    if (askAgain) {
      const names = new Map(staff.map(p => [p.id, p.name]));
      const before = readList(audienceMembers(staff, audienceOf(existing)), rows, existing.asksConfirm);
      await addEvent(tx, id, 'ASKED_AGAIN', by, now, {
        ...categoryChange, title: existing.title, body: existing.body, seen: before.seen, confirmed: before.confirmed,
        records: rows.map(x => ({ name: names.get(x.teacherId) ?? 'A former staff member', seenAt: x.seenAt, confirmedAt: x.confirmedAt })),
      });
      await tx.delete(staffNoticeSeen).where(and(eq(staffNoticeSeen.itemKind, 'NOTICE'), eq(staffNoticeSeen.itemId, id)));
      await markOwn(tx, id, by, true, now);
    } else {
      const detail = { ...categoryChange, ...(confirmOff ? { confirmationsKept: rows.filter(x => x.confirmedAt).length } : {}) };
      await addEvent(tx, id, confirmOff ? 'CONFIRM_OFF' : 'EDITED', by, now, Object.keys(detail).length ? detail : null);
    }
    return 'saved' as const;
  });
  if (outcome === 'no-category') return { status: 'problem', message: PICK_CATEGORY };
  if (outcome === 'stale') return conflictOrMissing(id);

  removeFiles(dropped);
  if (live) {
    const after = audienceMembers(staff, input.audience);
    if (askAgain) await tell(after, id, input.title.trim(), 'UPDATED', by);
    else await tell(newlyInAudience(audienceMembers(staff, audienceOf(existing)), after), id, input.title.trim(), 'NEW', by);
  }
  return { status: 'ok' };
}

/** Posts a draft (it must still be the version the form had). */
export async function postDraft(id: string, version: number, by: Actor, now = new Date()): Promise<WriteResult> {
  const existing = await loadNotice(id);
  if (!existing) return { status: 'missing' };
  if (existing.version !== version) return { status: 'conflict', notice: existing };
  if (existing.status !== 'DRAFT') return { status: 'problem', message: 'This notice is already posted.' };
  const staff = await currentStaff(now);
  const input: NoticeInput = { ...existing, audience: audienceOf(existing) };
  const problem = noticeProblem(input, true, staff, true, now);
  if (problem) return { status: 'problem', message: problem };
  const posted = await db.transaction(async tx => {
    const r = await tx.update(staffNotices).set({
      status: 'POSTED', postedByUserId: by.userId, postedByName: by.name, postedAt: now,
      version: sql`${staffNotices.version} + 1`, updatedAt: now, updatedByUserId: by.userId, updatedByName: by.name,
    }).where(and(eq(staffNotices.id, id), eq(staffNotices.version, version), eq(staffNotices.status, 'DRAFT')));
    if (!affected(r)) return false;
    await recordPosting(tx, id, existing.asksConfirm, by, now);
    return true;
  });
  if (!posted) return conflictOrMissing(id);
  await tell(audienceMembers(staff, input.audience), id, existing.title, 'NEW', by);
  return { status: 'ok' };
}

/**
 * A quick change (pin, withdraw, put back): only from the states in `from` — checked in the UPDATE itself, so two
 * people at once or a delete in between change nothing twice — then a history line. Raises the version.
 */
async function quickChange(id: string, from: NoticeRow['status'][], set: Partial<typeof staffNotices.$inferInsert>, kind: string, by: Actor, now: Date, refusal: string, changes?: SQL): Promise<WriteResult> {
  return db.transaction(async tx => {
    const r = await tx.update(staffNotices).set({ ...set, version: sql`${staffNotices.version} + 1`, updatedAt: now, updatedByUserId: by.userId, updatedByName: by.name })
      .where(and(eq(staffNotices.id, id), inArray(staffNotices.status, from), changes));
    if (!affected(r)) {
      const latest = await loadNotice(id);
      if (!latest) return { status: 'missing' } as const;
      // Already as asked (e.g. pinned twice at once): nothing to change, no second history line.
      return from.includes(latest.status) && changes ? { status: 'ok' } as const : { status: 'problem', message: refusal } as const;
    }
    await addEvent(tx, id, kind, by, now);
    return { status: 'ok' } as const;
  });
}

export const setPinned = (id: string, pinned: boolean, by: Actor, now = new Date()) =>
  quickChange(id, ['DRAFT', 'POSTED'], { pinned }, pinned ? 'PINNED' : 'UNPINNED', by, now, WITHDRAWN_READ_ONLY, ne(staffNotices.pinned, pinned));

export const withdrawNotice = (id: string, by: Actor, now = new Date()) =>
  quickChange(id, ['POSTED'], { status: 'WITHDRAWN', withdrawnAt: now, withdrawnByUserId: by.userId }, 'WITHDRAWN', by, now, 'Only a posted notice can be withdrawn.');

export const restoreNotice = (id: string, by: Actor, now = new Date()) =>
  quickChange(id, ['WITHDRAWN'], { status: 'POSTED', withdrawnAt: null, withdrawnByUserId: null }, 'RESTORED', by, now, 'Only a withdrawn notice can be put back.');

/** The start of today in Malaysia, as an instant. */
const malaysiaDayStart = (now: Date) => new Date(`${malaysiaDate(now)}T00:00:00+08:00`);

/**
 * Remind (BR-NB-17): "Please confirm you've read" to everyone in the audience who hasn't confirmed — at most once a
 * Malaysian day per notice (a conditional update, so two presses at once send once). Doesn't raise the version.
 */
export async function remindNotice(id: string, by: Actor, now = new Date()): Promise<WriteResult<{ reminded: number }>> {
  const n = await loadNotice(id);
  if (!n) return { status: 'missing' };
  if (!remindable({ ...n, lastRemindedAt: null }, now)) return { status: 'problem', message: 'Only a current notice that asks for confirmation can be reminded.' };
  const r = await db.update(staffNotices).set({ lastRemindedAt: now })
    // Still posted and asking, checked again here — a withdraw or "stop asking" just before must not still send it.
    .where(and(eq(staffNotices.id, id), eq(staffNotices.status, 'POSTED'), eq(staffNotices.asksConfirm, true),
      or(isNull(staffNotices.lastRemindedAt), lt(staffNotices.lastRemindedAt, malaysiaDayStart(now)))));
  if (!affected(r)) {
    const latest = await loadNotice(id);
    if (!latest) return { status: 'missing' };
    return latest.status === 'POSTED' && latest.asksConfirm ? { status: 'already' } : { status: 'problem', message: 'This notice no longer asks for confirmation.' };
  }
  const staff = await currentStaff(now);
  const rows = await db.select().from(staffNoticeSeen).where(and(eq(staffNoticeSeen.itemKind, 'NOTICE'), eq(staffNoticeSeen.itemId, id)));
  const waiting = readList(audienceMembers(staff, audienceOf(n)), rows, true).people.filter(p => p.state !== 'CONFIRMED');
  await addEvent(db, id, 'REMINDED', by, now, { count: waiting.length });
  await tell(waiting, id, n.title, 'REMIND', by);
  return { status: 'ok', reminded: waiting.length };
}

/**
 * Deletes a notice for good (BR-NB-22 / 31): the notice, its history and every seen / confirmed record, in one
 * transaction — leaving a deletion record (counts, no text, no names) if it was ever posted; a draft leaves nothing.
 * Its files are removed after.
 */
export async function deleteNotice(id: string, by: Actor, now = new Date()): Promise<WriteResult> {
  const staff = await currentStaff(now);
  const files = await db.transaction(async tx => {
    const [n] = await tx.select().from(staffNotices).where(eq(staffNotices.id, id)).for('update');
    if (!n) return null;
    const rows = await tx.select().from(staffNoticeSeen).where(and(eq(staffNoticeSeen.itemKind, 'NOTICE'), eq(staffNoticeSeen.itemId, id)));
    if (n.postedAt) {
      const list = readList(audienceMembers(staff, audienceOf(n)), rows, n.asksConfirm);
      await tx.insert(staffNoticeDeletions).values({
        id: randomUUID(), title: n.title, postedByUserId: n.postedByUserId, postedByName: n.postedByName, postedAt: n.postedAt,
        deletedByUserId: by.userId, deletedByName: by.name, deletedAt: now,
        audienceCount: list.total, seenCount: list.seen, confirmedCount: list.confirmed, asksConfirm: n.asksConfirm,
      });
    }
    await tx.delete(staffNoticeSeen).where(and(eq(staffNoticeSeen.itemKind, 'NOTICE'), eq(staffNoticeSeen.itemId, id)));
    await tx.delete(staffNoticeEvents).where(eq(staffNoticeEvents.noticeId, id));
    await tx.delete(staffNotices).where(eq(staffNotices.id, id));
    return (n.attachments ?? []).map(a => a.id);
  });
  if (!files) return { status: 'missing' };
  removeFiles(files);
  return { status: 'ok' };
}

/** Clears school-news seen records for posts long gone from every board (start-up housekeeping). */
export async function purgeOldNewsSeen(now = new Date()): Promise<void> {
  const cutoff = new Date(now.getTime() - NEWS_SEEN_KEEP_DAYS * 24 * 60 * 60 * 1000);
  await db.execute(sql`DELETE s FROM \`StaffNoticeSeen\` s JOIN \`SchoolNews\` n ON n.id = s.itemId
    WHERE s.itemKind = 'SCHOOL_NEWS' AND n.postedAt < ${cutoff}`);
}
