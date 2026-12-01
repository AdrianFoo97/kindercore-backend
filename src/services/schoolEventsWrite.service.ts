import { randomUUID } from 'crypto';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { schoolEventHistory, schoolEvents, staffNoticeSeen, type EventTold } from '../db/schema.js';
import { schoolEventMessage, type SchoolEventWhy } from './notifications.logic.js';
import { notifyEachPerson } from './notifications.service.js';
import { malaysiaDate } from './staffAccess.service.js';
import { audienceMembers, audienceOf, currentStaff, type StaffMember } from './staffAudience.service.js';
import { inAudience, newlyInAudience, type NoticeAudience } from './staffNotices.logic.js';
import type { Actor } from './staffNoticesWrite.service.js';
import {
  actionProblem, announces, boardUntilOnCancel, cancelReasonProblem, claimsOnTell, eventInputProblem, eventWhenLabel, postponeReasonProblem, whenOf,
  type EventInput, type EventStatus,
} from './schoolEvents.logic.js';
import { loadEvent, staffMayRead, type EventRow } from './schoolEvents.service.js';

// School events — writing (school-events.md; ADR 0022). Every rule is checked here, not only on screen. Edit and Confirm
// carry the version the manager started from (a stale one gets 409 with who changed it); Postpone, Cancel and Delete are
// single intents checked by from-status inside the write. Lock order: event row, then its seen rows. Each change that
// tells staff clears the event's seen rows (unread again), records the acting manager as seen, and sends bells after the
// commit — never to the actor. A Planning event tells nobody.

export type EventWriteResult<T = object> =
  | ({ status: 'ok' } & T)
  | { status: 'problem'; message: string }
  | { status: 'missing' }
  | { status: 'conflict'; event: EventRow };

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const affected = (r: unknown) => (r as [{ affectedRows?: number }])[0]?.affectedRows ?? 0;
const IN_CHARGE_GONE = 'Choose a current staff member as the person in charge.';

const columnsOf = (i: EventInput) => ({
  title: i.title.trim(), body: i.body?.length ? i.body : null, place: i.place?.trim() || null,
  firstDay: i.firstDay, lastDay: i.lastDay, startMinute: i.startMinute, endMinute: i.endMinute,
  audienceEveryone: i.audience.everyone,
  audienceBranchIds: i.audience.everyone ? null : i.audience.branchIds,
  audienceDepartmentIds: i.audience.everyone ? null : i.audience.departmentIds,
  inChargeTeacherId: i.inChargeTeacherId || null,
});

const stamp = (by: Actor, now: Date) => ({ updatedAt: now, updatedByUserId: by.userId, updatedByName: by.name });

async function addHistory(tx: Tx | typeof db, eventId: string, kind: string, by: Actor | null, at: Date, detail: Record<string, unknown> | null = null) {
  await tx.insert(schoolEventHistory).values({ id: randomUUID(), eventId, kind, byUserId: by?.userId ?? null, byName: by?.name ?? null, at, detail });
}

/** Unread again for everyone (BR-EV-23): the event's seen rows go — for everyone, or just `teacherIds`. */
async function clearSeen(tx: Tx, eventId: string, teacherIds?: string[]) {
  if (teacherIds && !teacherIds.length) return;
  await tx.delete(staffNoticeSeen).where(and(
    eq(staffNoticeSeen.itemKind, 'EVENT'), eq(staffNoticeSeen.itemId, eventId),
    teacherIds ? inArray(staffNoticeSeen.teacherId, teacherIds) : undefined,
  ));
}

/** The acting manager counts as having seen it, when they're on the staff and in its audience (AC-EV-26). */
async function markOwnSeen(tx: Tx, eventId: string, audience: NoticeAudience, by: Actor, at: Date) {
  if (!by.staff || !inAudience(by.staff, audience)) return;
  await tx.insert(staffNoticeSeen).values({ id: randomUUID(), itemKind: 'EVENT', itemId: eventId, teacherId: by.staff.id, seenAt: at })
    .onDuplicateKeyUpdate({ set: { seenAt: sql`${staffNoticeSeen.seenAt}` } });
}

function tell(people: StaffMember[], e: { id: string; title: string } & Pick<EventTold, 'firstDay' | 'lastDay' | 'startMinute'>, why: SchoolEventWhy, by: Actor | null) {
  const when = eventWhenLabel(e);
  return notifyEachPerson('SCHOOL_EVENT', teacherId => schoolEventMessage({ teacherId, eventId: e.id, title: e.title, when, why }),
    people.map(p => p.userId), { actorUserId: by?.userId ?? null });
}

async function conflictOrMissing(id: string): Promise<EventWriteResult<never>> {
  const now = await loadEvent(id);
  return now ? { status: 'conflict', event: now } : { status: 'missing' };
}

/** A person in charge, when set or changed, must be on the staff now (BR-EV-5; unchanged is fine after they leave). */
const inChargeProblem = (input: EventInput, staff: StaffMember[], before?: EventRow) =>
  input.inChargeTeacherId && input.inChargeTeacherId !== before?.inChargeTeacherId && !staff.some(p => p.id === input.inChargeTeacherId)
    ? IN_CHARGE_GONE : null;

/** The before → after of each field that changed — the history's detail (BR-EV-32). */
function changesOf(before: EventRow, input: EventInput): Record<string, unknown> {
  const after = columnsOf(input);
  const out: Record<string, unknown> = {};
  const was = whenOf(before);
  const now = whenOf(after);
  if (was.firstDay !== now.firstDay || was.lastDay !== now.lastDay) out.dates = { from: [was.firstDay, was.lastDay], to: [now.firstDay, now.lastDay] };
  if (was.startMinute !== now.startMinute || was.endMinute !== now.endMinute) out.times = { from: [was.startMinute, was.endMinute], to: [now.startMinute, now.endMinute] };
  if (was.place !== now.place) out.place = { from: was.place, to: now.place };
  // Compared as stored (Everyone keeps no ids) and in a fixed order, so leftovers or a reorder aren't a change.
  const norm = (a: NoticeAudience) => JSON.stringify({ everyone: a.everyone, b: a.everyone ? [] : [...a.branchIds].sort(), d: a.everyone ? [] : [...a.departmentIds].sort() });
  const a = audienceOf(before);
  const b = audienceOf(after);
  if (norm(a) !== norm(b)) out.audience = { from: a, to: b };
  if ((before.inChargeTeacherId ?? null) !== after.inChargeTeacherId) out.inCharge = { from: before.inChargeTeacherId, to: after.inChargeTeacherId };
  const wording = [before.title !== after.title && 'title', (before.body ?? null) !== after.body && 'text'].filter(Boolean);
  if (wording.length) out.wording = wording;
  return out;
}

/** A new event — always Planning; nobody is told (BR-EV-10). */
export async function createEvent(input: EventInput, by: Actor, now = new Date()): Promise<EventWriteResult<{ id: string }>> {
  const staff = await currentStaff(now);
  const problem = eventInputProblem(input, malaysiaDate(now)) ?? inChargeProblem(input, staff);
  if (problem) return { status: 'problem', message: problem };
  const id = randomUUID();
  await db.transaction(async tx => {
    await tx.insert(schoolEvents).values({ id, status: 'PLANNING', ...columnsOf(input), version: 1, createdByUserId: by.userId, createdAt: now, ...stamp(by, now) });
    await addHistory(tx, id, 'ADDED', by, now);
  });
  return { status: 'ok', id };
}

/**
 * Edit (a full replace). Planning and Postponed: silent. Confirmed: a change of dates, times or place is announced
 * (Changed, unread again, a bell — BR-EV-13); staff newly in the audience get the confirmation (BR-EV-15); wording only
 * tells nobody (BR-EV-14).
 */
export async function editEvent(id: string, input: EventInput, version: number, by: Actor, now = new Date()): Promise<EventWriteResult> {
  const before = await loadEvent(id);
  if (!before) return { status: 'missing' };
  const today = malaysiaDate(now);
  const staff = await currentStaff(now);
  const problem = actionProblem(before, 'edit', today) ?? eventInputProblem(input, today, before) ?? inChargeProblem(input, staff, before);
  if (problem) return { status: 'problem', message: problem };
  const confirmed = before.status === 'CONFIRMED';
  const told = whenOf({ ...input, place: input.place });
  const changed = confirmed && announces(whenOf(before), told);
  const wasIn = audienceMembers(staff, audienceOf(before));
  const nowIn = audienceMembers(staff, input.audience);
  // Staff new to a Confirmed event's audience are told it's on (BR-EV-15) — even when the same save moves the date.
  const newcomers = confirmed ? newlyInAudience(wasIn, nowIn) : [];
  const detail = changesOf(before, input);
  // Nothing changed: no write, no new version (it would only cause needless 409s and stale seen calls).
  if (!Object.keys(detail).length) return { status: 'ok' };
  const ok = await db.transaction(async tx => {
    const r = await tx.update(schoolEvents).set({
      ...columnsOf(input), version: sql`${schoolEvents.version} + 1`, ...stamp(by, now),
      ...(changed ? { announced: told, changedFrom: before.announced ?? whenOf(before), lastToldAt: now, ...claimsOnTell(told.firstDay, today) } : {}),
      ...(confirmed && !changed ? { announced: told } : {}),
    }).where(and(eq(schoolEvents.id, id), eq(schoolEvents.version, version), eq(schoolEvents.status, before.status)));
    if (!affected(r)) return false;
    if (changed) {
      await clearSeen(tx, id);
      await markOwnSeen(tx, id, input.audience, by, now);
    } else if (newcomers.length) await clearSeen(tx, id, newcomers.map(p => p.id));
    await addHistory(tx, id, changed ? 'CHANGED' : 'EDITED', by, now, detail);
    return true;
  });
  if (!ok) return conflictOrMissing(id);
  const e = { id, title: input.title.trim(), ...told };
  const isNew = new Set(newcomers.map(p => p.id));
  if (newcomers.length) await tell(newcomers, e, 'CONFIRMED', by);
  if (changed) await tell(nowIn.filter(p => !isNew.has(p.id)), e, 'CHANGED', by);
  return { status: 'ok' };
}

/**
 * Confirm (BR-EV-11) — Planning → Confirmed, or Postponed → Confirmed ("back on", BR-EV-17). Announces the current when
 * and where; back on with new dates shows Changed with the postponed ones.
 */
export async function confirmEvent(id: string, version: number, by: Actor, now = new Date()): Promise<EventWriteResult> {
  const before = await loadEvent(id);
  if (!before) return { status: 'missing' };
  const today = malaysiaDate(now);
  const problem = actionProblem(before, 'confirm', today);
  if (problem) return { status: 'problem', message: problem };
  const backOn = before.status === 'POSTPONED';
  const told = whenOf(before);
  const changedFrom = backOn && before.announced && announces(before.announced, told) ? before.announced : null;
  const audience = audienceOf(before);
  const people = audienceMembers(await currentStaff(now), audience);
  const ok = await db.transaction(async tx => {
    const r = await tx.update(schoolEvents).set({
      status: 'CONFIRMED', announced: told, changedFrom, reason: null, lastToldAt: now,
      confirmedAt: before.confirmedAt ?? now, version: sql`${schoolEvents.version} + 1`, ...stamp(by, now), ...claimsOnTell(told.firstDay, today),
    }).where(and(eq(schoolEvents.id, id), eq(schoolEvents.version, version), eq(schoolEvents.status, before.status)));
    if (!affected(r)) return false;
    await clearSeen(tx, id);
    await markOwnSeen(tx, id, audience, by, now);
    await addHistory(tx, id, backOn ? 'BACK_ON' : 'CONFIRMED', by, now, { told: people.length });
    return true;
  });
  if (!ok) return conflictOrMissing(id);
  await tell(people, { id, title: before.title, ...told }, backOn ? 'BACK_ON' : 'CONFIRMED', by);
  return { status: 'ok' };
}

/** Postpone or cancel — single intents, checked by from-status in the write (BR-EV-16, 18, 19). */
async function stopEvent(id: string, action: 'postpone' | 'cancel', rawReason: string | null, by: Actor, now: Date): Promise<EventWriteResult> {
  const reason = rawReason?.trim() || null;
  const reasonProblem = action === 'cancel' ? cancelReasonProblem(reason) : postponeReasonProblem(reason);
  if (reasonProblem) return { status: 'problem', message: reasonProblem };
  const today = malaysiaDate(now);
  const status: EventStatus = action === 'postpone' ? 'POSTPONED' : 'CANCELLED';
  // Read and checked under the row lock (event first, then seen rows), so an edit can't slip in between.
  const result = await db.transaction(async (tx): Promise<EventWriteResult<{ before: EventRow }>> => {
    const [before] = await tx.select().from(schoolEvents).where(eq(schoolEvents.id, id)).for('update');
    if (!before) return { status: 'missing' };
    const problem = actionProblem(before, action, today);
    if (problem) return { status: 'problem', message: problem };
    await tx.update(schoolEvents).set({
      status, reason, lastToldAt: now, version: sql`${schoolEvents.version} + 1`, ...stamp(by, now),
      ...(action === 'cancel' ? { cancelledAt: now, boardUntil: boardUntilOnCancel(before, today) } : {}),
    }).where(eq(schoolEvents.id, id));
    await clearSeen(tx, id);
    await markOwnSeen(tx, id, audienceOf(before), by, now);
    await addHistory(tx, id, status, by, now, reason ? { reason } : null);
    return { status: 'ok', before };
  });
  if (result.status !== 'ok') return result;
  const { before } = result;
  const told = before.announced ?? whenOf(before);
  await tell(audienceMembers(await currentStaff(now), audienceOf(before)), { id, title: before.title, ...told }, status === 'POSTPONED' ? 'POSTPONED' : 'CANCELLED', by);
  return { status: 'ok' };
}

export const postponeEvent = (id: string, reason: string | null, by: Actor, now = new Date()) => stopEvent(id, 'postpone', reason, by, now);
export const cancelEvent = (id: string, reason: string | null, by: Actor, now = new Date()) => stopEvent(id, 'cancel', reason, by, now);

/** Only a Planning event can be deleted — for good, with its history (BR-EV-20). */
export async function deleteEvent(id: string): Promise<EventWriteResult> {
  const gone = await db.transaction(async tx => {
    const r = await tx.delete(schoolEvents).where(and(eq(schoolEvents.id, id), eq(schoolEvents.status, 'PLANNING')));
    if (!affected(r)) return false;
    await tx.delete(schoolEventHistory).where(eq(schoolEventHistory.eventId, id));
    return true;
  });
  if (gone) return { status: 'ok' };
  // The rule's own reason: "Cancel it instead." / "This event was cancelled." / "This event has ended." (BR-EV-20).
  const e = await loadEvent(id);
  return e ? { status: 'problem', message: actionProblem(e, 'delete', malaysiaDate(new Date())) ?? 'Cancel it instead.' } : { status: 'missing' };
}

/**
 * Opened by a staff member (BR-EV-23): recorded once, only for the version the page showed — a date change they haven't
 * seen yet isn't marked seen. Locks the event FOR SHARE first (lock order: event, then seen rows).
 */
export async function markEventSeen(id: string, version: number, me: StaffMember, now = new Date()): Promise<'ok' | 'stale' | 'missing'> {
  return db.transaction(async tx => {
    const [e] = await tx.select().from(schoolEvents).where(eq(schoolEvents.id, id)).for('share');
    if (!e || !staffMayRead(e, me)) return 'missing';
    if (e.version !== version) return 'stale';
    await tx.insert(staffNoticeSeen).values({ id: randomUUID(), itemKind: 'EVENT', itemId: id, teacherId: me.id, seenAt: now })
      .onDuplicateKeyUpdate({ set: { seenAt: sql`${staffNoticeSeen.seenAt}` } });
    return 'ok';
  });
}
