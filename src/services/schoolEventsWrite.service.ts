import { randomUUID } from 'crypto';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { schoolEventHistory, schoolEventStages, schoolEvents, staffNoticeSeen, type EventTold } from '../db/schema.js';
import { schoolEventMessage, schoolPlanMessage, type SchoolEventWhy } from './notifications.logic.js';
import { notifyEachPerson } from './notifications.service.js';
import { malaysiaDate } from './staffAccess.service.js';
import { audienceMembers, audienceOf, currentStaff, type StaffMember } from './staffAudience.service.js';
import { inAudience, newlyInAudience, type NoticeAudience } from './staffNotices.logic.js';
import type { Actor } from './staffNoticesWrite.service.js';
import { categoryLookup } from './staffNoticeCategories.service.js';
import {
  EVENT_TEXT_MAX, actionProblem, announces, boardUntilOnCancel, cancelReasonProblem, claimsOnTell, eventInputProblem, eventWhenLabel, monthBounds,
  monthNextYear, monthOf, moveStageRefusal, phaseOf, postponeReasonProblem, whenOf,
  type EventInput, type EventStatus, type EventWhen,
} from './schoolEvents.logic.js';
import { STAGE_ORDER, filedDay, inChargeMayMoveStage, loadEvent, stageNameOf, staffMayRead, type EventRow } from './schoolEvents.service.js';

// School events — writing (school-events.md; ADR 0022). Every rule is checked here, not only on screen. Edit and Confirm
// carry the version the manager started from (a stale one gets 409 with who changed it); Postpone, Cancel and Delete are
// single intents checked by from-status inside the write. Lock order (ADR 0024): stage rows, then the event row, then its seen rows. Each change that
// tells staff clears the event's seen rows (unread again), records the acting manager as seen, and sends bells after the
// commit — never to the actor. A Planning event tells nobody; a Tentative one is shown but its moves send no bell
// (BR-EV-37).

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

/** The first stage, locked for share so a delete can't take it away meanwhile (BR-EV-40) — every new event starts on it. */
async function firstStage(tx: Tx): Promise<string | null> {
  const [first] = await tx.select({ id: schoolEventStages.id }).from(schoolEventStages)
    .orderBy(...STAGE_ORDER).limit(1).for('share');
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
 * Edit (a full replace). Planning and Postponed: silent. Confirmed: a change of dates, times or place is announced
 * (Changed, unread again, a bell — BR-EV-13); staff newly in the audience get the confirmation (BR-EV-15); wording only
 * tells nobody (BR-EV-14). Tentative: a change of month, dates, times or place shows Changed and makes it unread again,
 * with no bell; staff newly in the audience see it unread, no bell (BR-EV-37).
 */
export async function editEvent(id: string, input: EventInput, version: number, by: Actor, now = new Date()): Promise<EventWriteResult> {
  const before = await loadEvent(id);
  if (!before) return { status: 'missing' };
  const today = malaysiaDate(now);
  const staff = await currentStaff(now);
  const problem = actionProblem(before, 'edit', today) ?? eventInputProblem(input, today, before) ?? inChargeProblem(input, staff, before);
  if (problem) return { status: 'problem', message: problem };
  const confirmed = before.status === 'CONFIRMED';
  const tentative = before.status === 'TENTATIVE';
  const shown = confirmed || tentative;
  const told = whenOf({ ...input, place: input.place });
  const changed = shown && announces(whenOf(before), told);
  const wasIn = audienceMembers(staff, audienceOf(before));
  const nowIn = audienceMembers(staff, input.audience);
  // Staff new to a shown event's audience see it unread (BR-EV-15, 37) — told with a bell only when it's Confirmed.
  const newcomers = shown ? newlyInAudience(wasIn, nowIn) : [];
  const detail = changesOf(before, input);
  // Nothing changed: no write, no new version (it would only cause needless 409s and stale seen calls).
  if (!Object.keys(detail).length) return { status: 'ok' };
  const ok = await db.transaction(async tx => {
    const r = await tx.update(schoolEvents).set({
      ...columnsOf(input), version: sql`${schoolEvents.version} + 1`, ...stamp(by, now),
      ...(changed ? { announced: told, changedFrom: before.announced ?? whenOf(before), lastToldAt: now, ...(confirmed ? claimsOnTell(told.firstDay, today) : {}) } : {}),
      ...(shown && !changed ? { announced: told } : {}),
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
  if (!confirmed) return { status: 'ok' }; // a Tentative move rings no bell (BR-EV-37)
  const e = { id, title: input.title.trim(), ...told };
  const isNew = new Set(newcomers.map(p => p.id));
  if (newcomers.length) await tell(newcomers, e, 'CONFIRMED', by, today);
  if (changed) await tell(nowIn.filter(p => !isNew.has(p.id)), e, 'CHANGED', by, today);
  return { status: 'ok' };
}

/**
 * Confirm (BR-EV-11) — Planning or Tentative → Confirmed, or Postponed → Confirmed ("back on", BR-EV-17). Announces the
 * current when and where; back on with new dates shows Changed with the postponed ones. From Tentative there's no
 * Changed mark — its month or tentative date was never firm.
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
  await tell(people, { id, title: before.title, ...told }, backOn ? 'BACK_ON' : 'CONFIRMED', by, today);
  return { status: 'ok' };
}

/** Most events one Share takes — a year's plan fits; anything bigger is a mistake. */
export const SHARE_MAX = 100;

/**
 * Share (BR-EV-36): Planning → Tentative, one event or a plan at once — all or nothing. Each event is locked in id order
 * (two overlapping shares can't deadlock), must still exist, be at the version the manager saw and still shareable; any
 * that isn't refuses the whole share, naming it (404 / 409 / 400), so the manager checks the plan again. Then, after the commit, each staff
 * member in at least one shared audience gets ONE bell for the whole share, counting only the events meant for them;
 * the manager isn't told and has seen them (BR-EV-23).
 */
export async function shareEvents(items: { id: string; version: number }[], by: Actor, now = new Date()): Promise<{ status: 'ok'; shared: number } | { status: 400 | 404 | 409; message: string }> {
  const today = malaysiaDate(now);
  const wanted = new Map(items.map(i => [i.id, i.version]));
  const ids = [...wanted.keys()].sort();
  const staff = await currentStaff(now);
  const result = await db.transaction(async (tx): Promise<{ status: 'ok'; rows: EventRow[] } | { status: 400 | 404 | 409; message: string }> => {
    const rows = await tx.select().from(schoolEvents).where(inArray(schoolEvents.id, ids)).orderBy(asc(schoolEvents.id)).for('update');
    if (rows.length !== ids.length) return { status: 404, message: 'One of the events was deleted meanwhile. Check the plan again.' };
    for (const e of rows) {
      if (e.version !== wanted.get(e.id)) return { status: 409, message: `${e.title} was changed meanwhile. Check the plan again.` };
      const problem = actionProblem(e, 'share', today);
      if (problem) return { status: 400, message: `${e.title}: ${problem}` };
    }
    for (const e of rows) {
      const told = whenOf(e);
      const audience = audienceOf(e);
      await tx.update(schoolEvents).set({
        status: 'TENTATIVE', announced: told, changedFrom: null, lastToldAt: now, version: sql`${schoolEvents.version} + 1`, ...stamp(by, now),
      }).where(eq(schoolEvents.id, e.id));
      // No seen rows to clear: staff never see a Planning event, and nothing goes back to Planning (BR-EV-9).
      await markOwnSeen(tx, e.id, audience, by, now);
      await addHistory(tx, e.id, 'SHARED', by, now, { told: audienceMembers(staff, audience).length, together: rows.length });
    }
    return { status: 'ok', rows };
  });
  if (result.status !== 'ok') return result;
  await tellShared(result.rows, staff, by, today);
  return { status: 'ok', shared: result.rows.length };
}

/** After a share: each staff member in at least one shared audience gets ONE bell, counting only the events meant for them. */
async function tellShared(shared: EventRow[], staff: StaffMember[], by: Actor, today: string) {
  const eventsFor = new Map<string, EventRow[]>();
  for (const e of shared) {
    for (const p of audienceMembers(staff, audienceOf(e))) {
      const list = eventsFor.get(p.id);
      if (list) list.push(e); else eventsFor.set(p.id, [e]);
    }
  }
  const eventsCategoryId = (await categoryLookup()).events()?.id ?? null;
  await notifyEachPerson('SCHOOL_EVENT', teacherId => {
    const theirs = eventsFor.get(teacherId) ?? [];
    if (theirs.length === 1) {
      const e = theirs[0];
      return schoolEventMessage({ teacherId, eventId: e.id, title: e.title, when: eventWhenLabel(whenOf(e), today), why: 'SHARED' });
    }
    return schoolPlanMessage({ teacherId, count: theirs.length, eventsCategoryId });
  }, staff.filter(p => eventsFor.has(p.id)).map(p => p.userId), { actorUserId: by.userId });
}

/**
 * Move an event's stage (BR-EV-40..42). Managers, or the person in charge while the Settings switch is on and the event is
 * visible to them. Quiet: no bell, no Changed mark, not unread again, no new version (a manager's open edit isn't
 * refused for it — last move wins, both are in the history). Lock order: the stage FOR SHARE, then the event FOR UPDATE.
 */
export async function moveEventStage(id: string, stageId: string, by: Actor & { isManager: boolean }, now = new Date()): Promise<{ status: 'ok' } | { status: 400 | 403 | 404; message: string }> {
  const today = malaysiaDate(now);
  const switchOn = await inChargeMayMoveStage();
  return db.transaction(async tx => {
    const [stage] = await tx.select({ id: schoolEventStages.id, name: schoolEventStages.name }).from(schoolEventStages).where(eq(schoolEventStages.id, stageId)).for('share');
    const [e] = await tx.select().from(schoolEvents).where(eq(schoolEvents.id, id)).for('update');
    if (!e) return { status: 404, message: 'This event isn’t available.' };
    const refusal = moveStageRefusal({
      isManager: by.isManager, switchOn, isInCharge: !!by.staff && e.inChargeTeacherId === by.staff.id,
      mayRead: !!by.staff && staffMayRead(e, by.staff, today), status: e.status, phase: phaseOf(e, today),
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
 * (its month's "not before this month" rule doesn't apply — the manager moves it before sharing).
 */
export async function copyPlan(year: number, ids: string[], by: Actor, now = new Date()): Promise<{ status: 'ok'; copied: number } | { status: 400 | 404; message: string }> {
  const staff = await currentStaff(now);
  const current = new Set(staff.map(p => p.id));
  return db.transaction(async tx => {
    const stageId = await firstStage(tx);
    const rows = await tx.select().from(schoolEvents).where(inArray(schoolEvents.id, ids)).orderBy(asc(schoolEvents.id)).for('share');
    if (rows.length !== ids.length) return { status: 404, message: 'One of the events was deleted meanwhile. Check the plan again.' };
    const outside = rows.find(e => !filedDay(e).startsWith(`${year}-`));
    if (outside) return { status: 400, message: `${outside.title} isn’t in the ${year} plan any more. Check the plan again.` };
    for (const e of rows) {
      const id = randomUUID();
      const fromMonth = monthOf(filedDay(e));
      const inChargeTeacherId = e.inChargeTeacherId && current.has(e.inChargeTeacherId) ? e.inChargeTeacherId : null;
      await tx.insert(schoolEvents).values({
        id, status: 'PLANNING', title: e.title, body: e.body, place: e.place, ...monthBounds(monthNextYear(filedDay(e))), monthOnly: true,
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
    // A cancelled event shows no stage (BR-EV-40) — its last one stays here.
    const stage = action === 'cancel' ? await stageNameOf(before.stageId, tx) : null;
    await addHistory(tx, id, status, by, now, reason || stage ? { ...(reason ? { reason } : {}), ...(stage ? { stage } : {}) } : null);
    return { status: 'ok', before };
  });
  if (result.status !== 'ok') return result;
  const { before } = result;
  const told = before.announced ?? whenOf(before);
  await tell(audienceMembers(await currentStaff(now), audienceOf(before)), { id, title: before.title, ...told }, status === 'POSTPONED' ? 'POSTPONED' : 'CANCELLED', by, today);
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
    if (!e || !staffMayRead(e, me, malaysiaDate(now))) return 'missing';
    if (e.version !== version) return 'stale';
    await tx.insert(staffNoticeSeen).values({ id: randomUUID(), itemKind: 'EVENT', itemId: id, teacherId: me.id, seenAt: now })
      .onDuplicateKeyUpdate({ set: { seenAt: sql`${staffNoticeSeen.seenAt}` } });
    return 'ok';
  });
}
