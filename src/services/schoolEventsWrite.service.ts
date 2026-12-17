import { randomUUID } from 'crypto';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { schoolEventHistory, schoolEventStages, schoolEvents, staffNoticeSeen, type EventTold } from '../db/schema.js';
import { schoolEventMessage, type SchoolEventWhy } from './notifications.logic.js';
import { notifyEachPerson } from './notifications.service.js';
import { malaysiaDate } from './staffAccess.service.js';
import { audienceMembers, audienceOf, currentStaff, type StaffMember } from './staffAudience.service.js';
import { inAudience, newlyInAudience, type NoticeAudience } from './staffNotices.logic.js';
import type { Actor } from './staffNoticesWrite.service.js';
import {
  EVENT_TEXT_MAX, actionProblem, announces, cancelReasonProblem, claimsOnTell, eventInputProblem, eventWhenLabel, monthBounds,
  monthNextYear, monthOf, moveStageRefusal, phaseOf, visibleTo, whenOf,
  type EventsAccess,
  type EventInput, type EventWhen,
} from './schoolEvents.logic.js';
import { STAGE_ORDER, inChargeMayMoveStage, loadEvent, stageNameOf, staffMayRead, type EventRow } from './schoolEvents.service.js';

// School events — writing (school-events.md; ADR 0022). Every rule is checked here, not only on screen. Edit and Confirm
// carry the version the manager started from (a stale one gets 409 with who changed it); Cancel and Delete are single
// intents checked by from-status inside the write. Lock order (ADR 0024): stage rows, then the event row, then its seen
// rows. Each change that tells staff clears the event's seen rows (unread again), records the acting manager as seen, and
// sends bells after the commit — never to the actor. A Planning event tells nobody (ADR 0025).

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
  firstDay: i.firstDay, lastDay: i.lastDay, startMinute: i.startMinute, endMinute: i.endMinute, monthOnly: !!i.monthOnly,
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

function tell(people: StaffMember[], e: { id: string; title: string } & Pick<EventTold, 'firstDay' | 'lastDay' | 'startMinute' | 'monthOnly'>, why: SchoolEventWhy, by: Actor | null, today: string) {
  const when = eventWhenLabel(e, today);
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
  // A month and its days are stored alike, so a switch between month and dates is a change of its own (BR-EV-37). The
  // history keeps a month as its month ({ month }), never its stored days.
  if (was.firstDay !== now.firstDay || was.lastDay !== now.lastDay || !!was.monthOnly !== !!now.monthOnly) {
    const slot = (w: EventWhen) => (w.monthOnly ? { month: monthOf(w.firstDay) } : [w.firstDay, w.lastDay]);
    out.dates = { from: slot(was), to: slot(now) };
  }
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

/** The first stage, locked (FOR UPDATE — MariaDB has no FOR SHARE) so a delete can't take it away meanwhile (BR-EV-40) — every new event starts on it. */
async function firstStage(tx: Tx): Promise<string | null> {
  const [first] = await tx.select({ id: schoolEventStages.id }).from(schoolEventStages)
    .orderBy(...STAGE_ORDER).limit(1).for('update');
  return first?.id ?? null;
}

/** A new event — always Planning, on the first stage; nobody is told (BR-EV-10, 40). */
export async function createEvent(input: EventInput, by: Actor, now = new Date()): Promise<EventWriteResult<{ id: string }>> {
  const staff = await currentStaff(now);
  const problem = eventInputProblem(input, malaysiaDate(now)) ?? inChargeProblem(input, staff);
  if (problem) return { status: 'problem', message: problem };
  const id = randomUUID();
  await db.transaction(async tx => {
    const stageId = await firstStage(tx);
    await tx.insert(schoolEvents).values({ id, status: 'PLANNING', ...columnsOf(input), stageId, version: 1, createdByUserId: by.userId, createdAt: now, ...stamp(by, now) });
    await addHistory(tx, id, 'ADDED', by, now);
  });
  return { status: 'ok', id };
}

/**
 * Edit (a full replace). Planning: silent. Confirmed: a change of dates, times or place is announced (Changed, unread
 * again, a bell — BR-EV-13) — a new date is just this, there's no Postponed (ADR 0025); staff newly in the audience get the
 * confirmation (BR-EV-15); wording only tells nobody (BR-EV-14).
 */
export async function editEvent(id: string, input: EventInput, version: number, by: Actor, now = new Date()): Promise<EventWriteResult> {
  const before = await loadEvent(id);
  if (!before) return { status: 'missing' };
  // A stale version is a conflict whatever the rules say — otherwise the answer depends on timing (409 vs 400).
  if (before.version !== version) return { status: 'conflict', event: before };
  const today = malaysiaDate(now);
  const staff = await currentStaff(now);
  const problem = actionProblem(before, 'edit', today) ?? eventInputProblem(input, today, before) ?? inChargeProblem(input, staff, before);
  if (problem) return { status: 'problem', message: problem };
  const confirmed = before.status === 'CONFIRMED';
  const told = whenOf({ ...input, place: input.place });
  const changed = confirmed && announces(whenOf(before), told);
  const wasIn = audienceMembers(staff, audienceOf(before));
  const nowIn = audienceMembers(staff, input.audience);
  // Staff new to a Confirmed event's audience are told it's on (BR-EV-15).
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
  if (!confirmed) return { status: 'ok' };
  const e = { id, title: input.title.trim(), ...told };
  const isNew = new Set(newcomers.map(p => p.id));
  if (newcomers.length) await tell(newcomers, e, 'CONFIRMED', by, today);
  if (changed) await tell(nowIn.filter(p => !isNew.has(p.id)), e, 'CHANGED', by, today);
  return { status: 'ok' };
}

/**
 * Confirm (BR-EV-11, 58; UC-EV-2) — Planning → Confirmed, telling its audience. With `input` (the Confirm pop-up), the
 * fields are saved and the event confirmed in ONE write: the same checks as Edit, then "can this be confirmed as it
 * will be?", one version step, one history line (CONFIRMED with what changed), one bell each — no Changed bell. Without
 * it, the event is confirmed as stored.
 */
export async function confirmEvent(id: string, version: number, by: Actor, input?: EventInput, now = new Date()): Promise<EventWriteResult> {
  const before = await loadEvent(id);
  if (!before) return { status: 'missing' };
  // A stale version is a conflict whatever the rules say — otherwise the answer depends on timing (409 vs 400).
  if (before.version !== version) return { status: 'conflict', event: before };
  const today = malaysiaDate(now);
  const staff = await currentStaff(now);
  if (input) {
    const fieldProblem = eventInputProblem(input, today, before) ?? inChargeProblem(input, staff, before);
    if (fieldProblem) return { status: 'problem', message: fieldProblem };
  }
  const after: EventRow = input ? { ...before, ...columnsOf(input) } : before;
  const problem = actionProblem(after, 'confirm', today);
  if (problem) return { status: 'problem', message: problem };
  const told = whenOf(after);
  const audience = audienceOf(after);
  const people = audienceMembers(staff, audience);
  const changes = input ? changesOf(before, input) : {};
  const ok = await db.transaction(async tx => {
    const r = await tx.update(schoolEvents).set({
      ...(input ? columnsOf(input) : {}),
      status: 'CONFIRMED', announced: told, changedFrom: null, reason: null, lastToldAt: now,
      confirmedAt: before.confirmedAt ?? now, version: sql`${schoolEvents.version} + 1`, ...stamp(by, now), ...claimsOnTell(told.firstDay, today),
    }).where(and(eq(schoolEvents.id, id), eq(schoolEvents.version, version), eq(schoolEvents.status, 'PLANNING')));
    if (!affected(r)) return false;
    await clearSeen(tx, id);
    await markOwnSeen(tx, id, audience, by, now);
    await addHistory(tx, id, 'CONFIRMED', by, now, { told: people.length, ...changes });
    return true;
  });
  if (!ok) return conflictOrMissing(id);
  await tell(people, { id, title: after.title, ...told }, 'CONFIRMED', by, today);
  return { status: 'ok' };
}

/**
 * Move an event's stage (BR-EV-40..42). Managers, or the person in charge while the Settings switch is on and the event is
 * visible to them. Quiet: no bell, no Changed mark, not unread again, no new version (a manager's open edit isn't
 * refused for it — last move wins, both are in the history). Lock order: the stage, then the event (both FOR UPDATE — MariaDB has no FOR SHARE).
 */
export async function moveEventStage(id: string, stageId: string, by: Actor & { access: EventsAccess | null }, now = new Date()): Promise<{ status: 'ok' } | { status: 400 | 403 | 404; message: string }> {
  const today = malaysiaDate(now);
  const switchOn = await inChargeMayMoveStage();
  return db.transaction(async tx => {
    const [stage] = await tx.select({ id: schoolEventStages.id, name: schoolEventStages.name }).from(schoolEventStages).where(eq(schoolEventStages.id, stageId)).for('update');
    const [e] = await tx.select().from(schoolEvents).where(eq(schoolEvents.id, id)).for('update');
    if (!e) return { status: 404, message: 'This event isn’t available.' };
    const refusal = moveStageRefusal({
      // A planner, or a tracker on an event they may see (BR-EV-51) — a tracker on a Planning event gets 404, as staff do.
      isManager: !!by.access && visibleTo(by.access, e), switchOn, isInCharge: !!by.staff && e.inChargeTeacherId === by.staff.id,
      mayRead: !!by.staff && staffMayRead(e, by.staff), status: e.status, phase: phaseOf(e, today),
    });
    if (refusal) return refusal;
    if (!stage) return { status: 400, message: 'Pick a stage from the list.' };
    if (e.stageId === stage.id) return { status: 'ok' };
    const from = await stageNameOf(e.stageId, tx);
    await tx.update(schoolEvents).set({ stageId: stage.id }).where(eq(schoolEvents.id, id));
    await addHistory(tx, id, 'STAGE', by, now, { from, to: stage.name });
    return { status: 'ok' };
  });
}

/**
 * Copy plan (BR-EV-45): each chosen event of `year` becomes a new Planning event in the next year — the same title, text,
 * place, audience, person in charge (left out if they've left) and managers' notes; the month of its first day one year
 * on, no dates or times; the first stage. Nobody is told. One transaction: all copied or none. A copy may be made late
 * (its month's "not before this month" rule doesn't apply — the manager sets its date before confirming).
 */
export async function copyPlan(year: number, ids: string[], by: Actor, now = new Date()): Promise<{ status: 'ok'; copied: number } | { status: 400 | 404; message: string }> {
  const staff = await currentStaff(now);
  const current = new Set(staff.map(p => p.id));
  return db.transaction(async tx => {
    const stageId = await firstStage(tx);
    const rows = await tx.select().from(schoolEvents).where(inArray(schoolEvents.id, ids)).orderBy(asc(schoolEvents.id)).for('update');
    if (rows.length !== ids.length) return { status: 404, message: 'One of the events was deleted meanwhile. Check the plan again.' };
    const outside = rows.find(e => !e.firstDay.startsWith(`${year}-`));
    if (outside) return { status: 400, message: `${outside.title} isn’t in the ${year} plan any more. Check the plan again.` };
    for (const e of rows) {
      const id = randomUUID();
      const fromMonth = monthOf(e.firstDay);
      const inChargeTeacherId = e.inChargeTeacherId && current.has(e.inChargeTeacherId) ? e.inChargeTeacherId : null;
      await tx.insert(schoolEvents).values({
        id, status: 'PLANNING', title: e.title, body: e.body, place: e.place, ...monthBounds(monthNextYear(e.firstDay)), monthOnly: true,
        startMinute: null, endMinute: null, audienceEveryone: e.audienceEveryone, audienceBranchIds: e.audienceBranchIds, audienceDepartmentIds: e.audienceDepartmentIds,
        inChargeTeacherId, notes: e.notes, notesUpdatedAt: e.notes ? now : null, notesUpdatedByName: e.notes ? by.name : null,
        stageId, copiedFromId: e.id, version: 1, createdByUserId: by.userId, createdAt: now, ...stamp(by, now),
      });
      await addHistory(tx, id, 'COPIED', by, now, { from: e.title, fromMonth, ...(e.inChargeTeacherId && !inChargeTeacherId ? { inChargeLeft: true } : {}) });
    }
    return { status: 'ok', copied: rows.length };
  });
}

/**
 * Managers' notes (BR-EV-46): any status, past and cancelled included. `notesUpdatedAt` is the save the manager started
 * from — another's save since is refused (409) with the notes as they are now. The history says they changed, not how.
 */
export async function setEventNotes(id: string, rawNotes: string, startedFrom: string | null, by: Actor, now = new Date()): Promise<{ status: 'ok'; notesUpdatedAt: Date | null; notesUpdatedByName: string | null } | { status: 400 | 404; message: string } | { status: 409; message: string; notes: string; notesUpdatedAt: Date | null; notesUpdatedByName: string | null }> {
  const notes = rawNotes.trim() ? rawNotes : null;
  if ((notes ?? '').length > EVENT_TEXT_MAX) return { status: 400, message: `Keep the notes to ${EVENT_TEXT_MAX.toLocaleString('en-US')} characters (now ${(notes ?? '').length.toLocaleString('en-US')}).` };
  return db.transaction(async tx => {
    const [e] = await tx.select({ notes: schoolEvents.notes, notesUpdatedAt: schoolEvents.notesUpdatedAt, notesUpdatedByName: schoolEvents.notesUpdatedByName })
      .from(schoolEvents).where(eq(schoolEvents.id, id)).for('update');
    if (!e) return { status: 404, message: 'This event isn’t available.' };
    if ((e.notesUpdatedAt?.toISOString() ?? null) !== startedFrom) {
      return { status: 409, message: `${e.notesUpdatedByName ?? 'Someone'} changed the notes meanwhile.`, notes: e.notes ?? '', notesUpdatedAt: e.notesUpdatedAt, notesUpdatedByName: e.notesUpdatedByName };
    }
    // The stamp goes back with the answer, so the next save starts from it (no 409 against its own save).
    if ((e.notes ?? null) === notes) return { status: 'ok', notesUpdatedAt: e.notesUpdatedAt, notesUpdatedByName: e.notesUpdatedByName };
    await tx.update(schoolEvents).set({ notes, notesUpdatedAt: now, notesUpdatedByName: by.name }).where(eq(schoolEvents.id, id));
    await addHistory(tx, id, 'NOTES_CHANGED', by, now);
    return { status: 'ok', notesUpdatedAt: now, notesUpdatedByName: by.name };
  });
}

/** Cancel — a single intent, checked by from-status in the write (BR-EV-18, 19). Staff see it on the board until its last day. */
export async function cancelEvent(id: string, rawReason: string | null, by: Actor, now = new Date()): Promise<EventWriteResult> {
  const reason = rawReason?.trim() || null;
  const reasonProblem = cancelReasonProblem(reason);
  if (reasonProblem) return { status: 'problem', message: reasonProblem };
  const today = malaysiaDate(now);
  // Read and checked under the row lock (event first, then seen rows), so an edit can't slip in between.
  const result = await db.transaction(async (tx): Promise<EventWriteResult<{ before: EventRow }>> => {
    const [before] = await tx.select().from(schoolEvents).where(eq(schoolEvents.id, id)).for('update');
    if (!before) return { status: 'missing' };
    const problem = actionProblem(before, 'cancel', today);
    if (problem) return { status: 'problem', message: problem };
    await tx.update(schoolEvents).set({
      status: 'CANCELLED', reason, lastToldAt: now, version: sql`${schoolEvents.version} + 1`, ...stamp(by, now), cancelledAt: now, boardUntil: before.lastDay,
    }).where(eq(schoolEvents.id, id));
    await clearSeen(tx, id);
    await markOwnSeen(tx, id, audienceOf(before), by, now);
    // A cancelled event shows no stage (BR-EV-40) — its last one stays here.
    const stage = await stageNameOf(before.stageId, tx);
    await addHistory(tx, id, 'CANCELLED', by, now, reason || stage ? { ...(reason ? { reason } : {}), ...(stage ? { stage } : {}) } : null);
    return { status: 'ok', before };
  });
  if (result.status !== 'ok') return result;
  const { before } = result;
  const told = before.announced ?? whenOf(before);
  await tell(audienceMembers(await currentStaff(now), audienceOf(before)), { id, title: before.title, ...told }, 'CANCELLED', by, today);
  return { status: 'ok' };
}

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
 * seen yet isn't marked seen. Locks the event first, FOR UPDATE — MariaDB has no FOR SHARE (lock order: event, then seen rows).
 */
export async function markEventSeen(id: string, version: number, me: StaffMember, now = new Date()): Promise<'ok' | 'stale' | 'missing'> {
  return db.transaction(async tx => {
    const [e] = await tx.select().from(schoolEvents).where(eq(schoolEvents.id, id)).for('update');
    if (!e || !staffMayRead(e, me)) return 'missing';
    if (e.version !== version) return 'stale';
    await tx.insert(staffNoticeSeen).values({ id: randomUUID(), itemKind: 'EVENT', itemId: id, teacherId: me.id, seenAt: now })
      .onDuplicateKeyUpdate({ set: { seenAt: sql`${staffNoticeSeen.seenAt}` } });
    return 'ok';
  });
}
