import { and, asc, desc, eq, gte, inArray, lt, or, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { schoolEventHistory, schoolEvents, staffNoticeSeen, teachers } from '../db/schema.js';
import { isAdminRole, resolveGrants } from '../middlewares/auth.middleware.js';
import { hasLeft, malaysiaDate } from './staffAccess.service.js';
import { audienceMembers, audienceOf, currentStaff, type StaffMember } from './staffAudience.service.js';
import { categoryLookup } from './staffNoticeCategories.service.js';
import { inAudience, type NoticeAudience } from './staffNotices.logic.js';
import {
  actionProblem, clashesOf, comingUp, hasEnded, isOn, onBoard, phaseOf, whenOf, type EventAction, type EventWhen,
} from './schoolEvents.logic.js';

// School events — reading (requirement school-events.md; ADR 0022). Managers (OPERATION_EVENTS_MANAGE; admins always) see
// every event with its audience, clashes, allowed actions and history. Staff see only Confirmed / Postponed / Cancelled /
// past events whose audience includes them now, and only what they were told (`announced`, the "Was …" note) — never the
// audience, the history or who changed it. Writes are in schoolEventsWrite.service.

export const MANAGE_EVENTS = 'OPERATION_EVENTS_MANAGE';
export type EventRow = typeof schoolEvents.$inferSelect;

/** May this account manage school events? */
export async function mayManageEvents(user: { id: string; role: string }): Promise<boolean> {
  return isAdminRole(user.role) || (await resolveGrants(user.id)).views.has(MANAGE_EVENTS);
}

export async function loadEvent(id: string): Promise<EventRow | null> {
  const [row] = await db.select().from(schoolEvents).where(eq(schoolEvents.id, id));
  return row ?? null;
}

const todayOf = (now: Date) => malaysiaDate(now);
const toldOf = (e: Pick<EventRow, 'announced' | keyof EventWhen>): EventWhen => e.announced ?? whenOf(e);

/** May this staff member read the event (BR-EV-4)? Never a Planning one; only while they're in its audience. */
export const staffMayRead = (e: EventRow, me: StaffMember | null) => e.status !== 'PLANNING' && !!me && inAudience(me, audienceOf(e));

async function inChargeOf(e: EventRow, now: Date) {
  if (!e.inChargeTeacherId) return null;
  const [t] = await db.select({ id: teachers.id, name: teachers.name, resignedAt: teachers.resignedAt }).from(teachers).where(eq(teachers.id, e.inChargeTeacherId));
  return t ? { id: t.id, name: t.name, left: hasLeft(t.resignedAt, now) } : null;
}

async function seenBy(eventIds: string[], teacherId: string): Promise<Set<string>> {
  if (!eventIds.length) return new Set();
  const rows = await db.select({ itemId: staffNoticeSeen.itemId }).from(staffNoticeSeen)
    .where(and(eq(staffNoticeSeen.itemKind, 'EVENT'), eq(staffNoticeSeen.teacherId, teacherId), inArray(staffNoticeSeen.itemId, eventIds)));
  return new Set(rows.map(r => r.itemId));
}

/** What a staff member sees of an event (BR-EV-13, 16, 18; ADR 0022): the told dates, the latest "Was …", the reason. */
export async function eventForStaff(e: EventRow, me: StaffMember, now = new Date()) {
  const [categories, inCharge, seen] = await Promise.all([categoryLookup(), inChargeOf(e, now), seenBy([e.id], me.id)]);
  const told = toldOf(e);
  return {
    id: e.id, status: e.status, phase: phaseOf({ ...e, ...told }, todayOf(now)), title: e.title, body: e.body ?? '',
    ...told, changedFrom: e.changedFrom ?? null, reason: e.status === 'POSTPONED' || e.status === 'CANCELLED' ? e.reason : null,
    inChargeName: inCharge?.name ?? null, category: categories.events(), seen: seen.has(e.id), version: e.version,
  };
}

/** The actions a manager may take now (the server checks each again). */
function actionsOf(e: EventRow, today: string): Record<`can${Capitalize<EventAction>}`, boolean> {
  const may = (a: EventAction) => actionProblem(e, a, today) === null;
  return { canEdit: may('edit'), canConfirm: may('confirm'), canPostpone: may('postpone'), canCancel: may('cancel'), canDelete: may('delete') };
}

const clashCandidate = (e: EventRow) => ({ ...e, audience: audienceOf(e) });

/** Planning and Confirmed events that haven't ended — what an event can clash with (BR-EV-12). */
async function liveEvents(today: string): Promise<EventRow[]> {
  return db.select().from(schoolEvents).where(and(inArray(schoolEvents.status, ['PLANNING', 'CONFIRMED']), gte(schoolEvents.lastDay, today)));
}

const clashRow = (c: EventRow) => ({ id: c.id, title: c.title, status: c.status, firstDay: c.firstDay, lastDay: c.lastDay });

/** A manager's view: everything, with the audience size, clashes, allowed actions and the person in charge. */
export async function eventForManager(e: EventRow, now = new Date()) {
  const today = todayOf(now);
  const [staff, live, inCharge, categories] = await Promise.all([currentStaff(now), liveEvents(today), inChargeOf(e, now), categoryLookup()]);
  const audience = audienceOf(e);
  const firstDayLocked = e.status === 'CONFIRMED' && isOn(e, today);
  return {
    id: e.id, status: e.status, phase: phaseOf(e, today), title: e.title, body: e.body ?? '', ...whenOf(e), audience,
    audienceCount: audienceMembers(staff, audience).length,
    clashes: clashesOf(clashCandidate(e), live.map(clashCandidate), staff, today).map(clashRow),
    inCharge, reason: e.reason, changedFrom: e.changedFrom ?? null, announced: e.announced ?? null,
    confirmedAt: e.confirmedAt, cancelledAt: e.cancelledAt, updatedAt: e.updatedAt, updatedByName: e.updatedByName,
    version: e.version, firstDayLocked, category: categories.events(), ...actionsOf(e, today),
  };
}

/** Managers' list (BR-EV-31): Upcoming (Planning, Confirmed not ended, Postponed last) or Past (past and cancelled, latest first). */
export async function managersList(view: 'upcoming' | 'past', now = new Date()) {
  const today = todayOf(now);
  const [all, staff] = await Promise.all([db.select().from(schoolEvents).orderBy(asc(schoolEvents.firstDay)), currentStaff(now)]);
  const live = all.filter(e => e.status === 'PLANNING' || (e.status === 'CONFIRMED' && !hasEnded(e, today)));
  const rank = (e: EventRow) => (e.status === 'POSTPONED' ? 1 : 0);
  const rows = view === 'upcoming'
    ? [...live, ...all.filter(e => e.status === 'POSTPONED')].sort((a, b) => rank(a) - rank(b) || a.firstDay.localeCompare(b.firstDay) || a.title.localeCompare(b.title))
    : all.filter(e => phaseOf(e, today) === 'PAST' || e.status === 'CANCELLED').sort((a, b) => b.lastDay.localeCompare(a.lastDay));
  const candidates = live.map(clashCandidate);
  return {
    events: rows.map(e => {
      const clashes = clashesOf(clashCandidate(e), candidates, staff, today);
      return {
        id: e.id, status: e.status, phase: phaseOf(e, today), title: e.title, ...whenOf(e), audience: audienceOf(e),
        audienceCount: audienceMembers(staff, audienceOf(e)).length, announced: e.announced ?? null,
        clashes: clashes.map(clashRow),
      };
    }),
  };
}

/** The live form's check (BR-EV-8, 12): how many staff the audience reaches now, and the clashes for these dates. */
export async function checkEvent(q: { dates: { firstDay: string; lastDay: string } | null; audience: NoticeAudience; excludeId?: string }, now = new Date()) {
  const today = todayOf(now);
  const staff = await currentStaff(now);
  const audienceCount = audienceMembers(staff, q.audience).length;
  // No dates yet: only the count — clashes need days.
  if (!q.dates) return { audienceCount, clashes: [] };
  const target = { id: q.excludeId, status: 'PLANNING' as const, ...q.dates, audience: q.audience };
  return { audienceCount, clashes: clashesOf(target, (await liveEvents(today)).map(clashCandidate), staff, today).map(clashRow) };
}

/** Who can be the person in charge (BR-EV-5): current staff — name and position only, alphabetical. Managers only. */
export async function inChargeOptions(now = new Date()) {
  const staff = await currentStaff(now);
  return { staff: staff.map(p => ({ id: p.id, name: p.name, positionName: p.positionName })).sort((a, b) => a.name.localeCompare(b.name)) };
}

/** An event's history, newest first (BR-EV-32) — managers only. */
export async function eventHistory(eventId: string) {
  const rows = await db.select().from(schoolEventHistory).where(eq(schoolEventHistory.eventId, eventId))
    .orderBy(desc(schoolEventHistory.at), desc(schoolEventHistory.id));
  return { events: rows.map(r => ({ id: r.id, kind: r.kind, byName: r.byName, at: r.at, detail: r.detail ?? null })) };
}

/** An event as a Notices-board item (BR-EV-22): what staff were told, its status and their own seen state. */
function boardItemOf(e: BoardRow, seen: boolean, today: string, category: ReturnType<Awaited<ReturnType<typeof categoryLookup>>['events']>) {
  const told = toldOf(e);
  return {
    type: 'EVENT' as const, id: e.id, title: e.title, at: e.lastToldAt ?? e.updatedAt, category, pinned: false as const, waiting: false as const,
    seen, status: e.status, phase: phaseOf({ ...e, ...told }, today), ...told, changed: !!e.changedFrom, changedFrom: e.changedFrom ?? null,
    reason: e.status === 'POSTPONED' || e.status === 'CANCELLED' ? e.reason : null,
  };
}

/** What a board item needs — never the text (the board polls every minute). */
const BOARD_COLUMNS = {
  id: schoolEvents.id, status: schoolEvents.status, title: schoolEvents.title, place: schoolEvents.place,
  firstDay: schoolEvents.firstDay, lastDay: schoolEvents.lastDay, startMinute: schoolEvents.startMinute, endMinute: schoolEvents.endMinute,
  audienceEveryone: schoolEvents.audienceEveryone, audienceBranchIds: schoolEvents.audienceBranchIds, audienceDepartmentIds: schoolEvents.audienceDepartmentIds,
  announced: schoolEvents.announced, changedFrom: schoolEvents.changedFrom, lastToldAt: schoolEvents.lastToldAt, updatedAt: schoolEvents.updatedAt,
  reason: schoolEvents.reason, boardUntil: schoolEvents.boardUntil,
};
type BoardRow = Pick<EventRow, keyof typeof BOARD_COLUMNS>;
/** Past events read to fill Past notices after the audience filter (a narrow audience is in only some of them). */
const PAST_EVENTS_SCAN = 500;

/** The day an event left the board: a cancelled one's board day, else its last day. */
const endedOnSql = sql<string>`CASE WHEN ${schoolEvents.status} = 'CANCELLED' THEN COALESCE(${schoolEvents.boardUntil}, ${schoolEvents.lastDay}) ELSE ${schoolEvents.lastDay} END`;

/**
 * The events on a staff member's board (BR-EV-22): Confirmed and not ended, Postponed, and Cancelled until its board day
 * ends — each with their own seen state. Bounded in SQL to what can still show. They're never pinned or waiting, so they
 * sit in Latest by when staff were told.
 */
export async function boardEventsFor(me: StaffMember, now = new Date()) {
  const today = todayOf(now);
  const [rows, categories] = await Promise.all([
    db.select(BOARD_COLUMNS).from(schoolEvents).where(or(
      eq(schoolEvents.status, 'POSTPONED'),
      and(eq(schoolEvents.status, 'CONFIRMED'), gte(schoolEvents.lastDay, today)),
      and(eq(schoolEvents.status, 'CANCELLED'), gte(schoolEvents.boardUntil, today)),
    )),
    categoryLookup(),
  ]);
  const shown = rows.filter(e => inAudience(me, audienceOf(e)) && onBoard(e, today));
  const seen = await seenBy(shown.map(e => e.id), me.id);
  return shown.map(e => boardItemOf(e, seen.has(e.id), today, categories.events()));
}

/** Past and cancelled events for Past notices (BR-EV-19, 21), the most recently ended first, with the day each ended. */
export async function pastEventsFor(me: StaffMember, now = new Date()) {
  const today = todayOf(now);
  const [rows, categories] = await Promise.all([
    db.select({ ...BOARD_COLUMNS, endedOn: endedOnSql }).from(schoolEvents).where(or(
      and(eq(schoolEvents.status, 'CONFIRMED'), lt(schoolEvents.lastDay, today)),
      and(eq(schoolEvents.status, 'CANCELLED'), lt(endedOnSql, today)),
    )).orderBy(desc(endedOnSql)).limit(PAST_EVENTS_SCAN),
    categoryLookup(),
  ]);
  const past = rows.filter(e => inAudience(me, audienceOf(e)));
  const seen = await seenBy(past.map(e => e.id), me.id);
  return past.map(e => ({ ...boardItemOf(e, seen.has(e.id), today, categories.events()), endedOn: String(e.endedOn) }));
}

/** Home's Coming up (BR-EV-26): the caller's nearest 3 Confirmed events that haven't ended. One light read. */
export async function comingUpFor(me: StaffMember | null, now = new Date()) {
  const today = todayOf(now);
  const categories = await categoryLookup();
  const eventsCategoryId = categories.events()?.id ?? null;
  if (!me) return { eventsCategoryId, items: [] };
  const rows = await db.select().from(schoolEvents).where(and(eq(schoolEvents.status, 'CONFIRMED'), gte(schoolEvents.lastDay, today)));
  const nearest = comingUp(rows.map(e => ({ ...e, audience: audienceOf(e) })), me, today);
  return {
    eventsCategoryId,
    items: nearest.map(e => ({
      id: e.id, title: e.title, firstDay: e.firstDay, lastDay: e.lastDay, startMinute: e.startMinute, changed: !!e.changedFrom,
    })),
  };
}
