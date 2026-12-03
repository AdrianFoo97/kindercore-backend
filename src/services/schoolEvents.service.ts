import { and, asc, desc, eq, gte, inArray, lt, or, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { schoolEventHistory, schoolEventStages, schoolEvents, staffNoticeSeen, systemSettings, teachers } from '../db/schema.js';
import { IN_CHARGE_MOVES_STAGE_SETTING, inChargeMovesStage } from './schoolEventStages.logic.js';
import { isAdminRole, resolveGrants } from '../middlewares/auth.middleware.js';
import { hasLeft, malaysiaDate } from './staffAccess.service.js';
import { audienceMembers, audienceOf, currentStaff, type StaffMember } from './staffAudience.service.js';
import { categoryLookup } from './staffNoticeCategories.service.js';
import { inAudience, type NoticeAudience } from './staffNotices.logic.js';
import {
  actionProblem, clashesOf, comingUp, copyPlanTicked, hasEnded, isOn, monthNextYear, monthOf, moveStageRefusal, notConfirmedInTime, onAStage, onBoard, phaseOf,
  stageShown, whenOf, wireWhen,
  type EventAction, type EventWhen,
} from './schoolEvents.logic.js';

// School events — reading (requirement school-events.md; ADR 0022). Managers (OPERATION_EVENTS_MANAGE; admins always) see
// every event with its audience, clashes, allowed actions and history. Staff see only Tentative (not overdue) / Confirmed /
// Postponed / Cancelled / past events whose audience includes them now, and only what they were told (`announced`, the "Was …" note) — never the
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

/**
 * May this staff member read the event (BR-EV-4, 38)? Never a Planning one, nor a Tentative one whose month or date passed
 * unconfirmed (it left the board); only while they're in its audience.
 */
export const staffMayRead = (e: EventRow, me: StaffMember | null, today: string) =>
  e.status !== 'PLANNING' && phaseOf(e, today) !== 'OVERDUE' && !!me && inAudience(me, audienceOf(e));

/** The told when as screens get it (ADR 0024): a month-only one as its month, never its stored days; with the place. */
const wireTold = (w: EventWhen) => ({ ...wireWhen(w), place: w.place ?? null });

/** An event's stage name, from the list (null when it has none or it was deleted meanwhile); inside a write, pass its tx. */
export async function stageNameOf(stageId: string | null, exec: Pick<typeof db, 'select'> = db): Promise<string | null> {
  if (!stageId) return null;
  const [s] = await exec.select({ name: schoolEventStages.name }).from(schoolEventStages).where(eq(schoolEventStages.id, stageId));
  return s?.name ?? null;
}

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

/** Is the Settings switch "The person in charge may move the stage" on (BR-EV-41)? On by default. */
export async function inChargeMayMoveStage(): Promise<boolean> {
  const [row] = await db.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, IN_CHARGE_MOVES_STAGE_SETTING));
  return inChargeMovesStage(row?.value);
}

/** The stage list's order (BR-EV-39) — the one copy: the list, the first stage, Settings. */
export const STAGE_ORDER = [asc(schoolEventStages.sortOrder), asc(schoolEventStages.createdAt)] as const;

/** The stage list in order (id, name) — what a stage can be moved to. */
export const stageList = () => db.select({ id: schoolEventStages.id, name: schoolEventStages.name }).from(schoolEventStages).orderBy(...STAGE_ORDER);

/** SQL twin of onAStage (schoolEvents.logic): Planning, Tentative, Postponed, or Confirmed and not ended on `today`. */
export const onAStageSql = (today: string) => or(
  inArray(schoolEvents.status, ['PLANNING', 'TENTATIVE', 'POSTPONED']),
  and(eq(schoolEvents.status, 'CONFIRMED'), gte(schoolEvents.lastDay, today)),
);

/** What a staff member sees of an event (BR-EV-13, 16, 18; ADR 0022): the told dates, the latest "Was …", the reason. */
export async function eventForStaff(e: EventRow, me: StaffMember, now = new Date()) {
  const [categories, inCharge, seen, stages, switchOn] = await Promise.all([categoryLookup(), inChargeOf(e, now), seenBy([e.id], me.id), stageList(), inChargeMayMoveStage()]);
  const told = toldOf(e);
  const today = todayOf(now);
  const stageName = stages.find(s => s.id === e.stageId)?.name ?? null;
  // The person in charge may move it from here while the switch allows (BR-EV-41) — managers do it from their own view.
  const canMoveStage = !moveStageRefusal({
    isManager: false, switchOn, isInCharge: e.inChargeTeacherId === me.id, mayRead: staffMayRead(e, me, today), status: e.status, phase: phaseOf(e, today),
  });
  const at = stages.findIndex(s => s.id === e.stageId);
  // Listed field by field — a managers-only field (notes) must never reach staff (BR-EV-46).
  return {
    id: e.id, status: e.status, phase: phaseOf({ ...e, ...told }, today), title: e.title, body: e.body ?? '',
    ...wireTold(told), changedFrom: e.changedFrom ? wireTold(e.changedFrom) : null, reason: e.status === 'POSTPONED' || e.status === 'CANCELLED' ? e.reason : null,
    inChargeName: inCharge?.name ?? null, category: categories.events(), seen: seen.has(e.id), version: e.version,
    stage: stageShown(e, stageName, today),
    // "Stage 2 of 4" while live (BR-EV-42); the options only for the person in charge allowed to move it.
    stagePosition: at >= 0 && onAStage(e, today) ? { at: at + 1, of: stages.length } : null,
    canMoveStage, stageOptions: canMoveStage ? stages : undefined,
  };
}

/** The actions a manager may take now (the server checks each again). */
function actionsOf(e: EventRow, today: string): Record<`can${Capitalize<EventAction>}`, boolean> {
  const may = (a: EventAction) => actionProblem(e, a, today) === null;
  return { canEdit: may('edit'), canShare: may('share'), canConfirm: may('confirm'), canPostpone: may('postpone'), canCancel: may('cancel'), canDelete: may('delete') };
}

const clashCandidate = <T extends Pick<EventRow, 'audienceEveryone' | 'audienceBranchIds' | 'audienceDepartmentIds'>>(e: T) => ({ ...e, audience: audienceOf(e) });

/** Planning, Tentative and Confirmed events that haven't ended — what an event can clash with (BR-EV-12). */
async function liveEvents(today: string): Promise<EventRow[]> {
  return db.select().from(schoolEvents).where(and(inArray(schoolEvents.status, ['PLANNING', 'TENTATIVE', 'CONFIRMED']), gte(schoolEvents.lastDay, today)));
}

const clashRow = (c: Pick<EventRow, 'id' | 'title' | 'status' | 'firstDay' | 'lastDay'>) => ({ id: c.id, title: c.title, status: c.status, firstDay: c.firstDay, lastDay: c.lastDay });

/** A manager's view: everything, with the audience size, clashes, allowed actions and the person in charge. */
export async function eventForManager(e: EventRow, now = new Date()) {
  const today = todayOf(now);
  const [staff, live, inCharge, categories, stageName] = await Promise.all([currentStaff(now), liveEvents(today), inChargeOf(e, now), categoryLookup(), stageNameOf(e.stageId)]);
  const audience = audienceOf(e);
  const firstDayLocked = e.status === 'CONFIRMED' && isOn(e, today);
  return {
    id: e.id, status: e.status, phase: phaseOf(e, today), title: e.title, body: e.body ?? '', ...wireTold(whenOf(e)), audience,
    audienceCount: audienceMembers(staff, audience).length,
    clashes: clashesOf(clashCandidate(e), live.map(clashCandidate), staff, today).map(clashRow),
    inCharge, reason: e.reason, changedFrom: e.changedFrom ? wireTold(e.changedFrom) : null, announced: e.announced ? wireTold(e.announced) : null,
    confirmedAt: e.confirmedAt, cancelledAt: e.cancelledAt, updatedAt: e.updatedAt, updatedByName: e.updatedByName,
    version: e.version, firstDayLocked, category: categories.events(), ...actionsOf(e, today),
    // Managers' notes (BR-EV-46) — this manager view only, never a staff payload.
    notes: e.notes ?? '', notesUpdatedAt: e.notesUpdatedAt, notesUpdatedByName: e.notesUpdatedByName,
    stageId: e.stageId, stage: stageShown(e, stageName, today), overdue: notConfirmedInTime(e, today),
  };
}

/** What the managers' list needs — never the text or the notes (a year's plan grows every year). */
const LIST_COLUMNS = {
  id: schoolEvents.id, status: schoolEvents.status, title: schoolEvents.title, place: schoolEvents.place,
  firstDay: schoolEvents.firstDay, lastDay: schoolEvents.lastDay, startMinute: schoolEvents.startMinute, endMinute: schoolEvents.endMinute, monthOnly: schoolEvents.monthOnly,
  audienceEveryone: schoolEvents.audienceEveryone, audienceBranchIds: schoolEvents.audienceBranchIds, audienceDepartmentIds: schoolEvents.audienceDepartmentIds,
  announced: schoolEvents.announced, boardUntil: schoolEvents.boardUntil, stageId: schoolEvents.stageId, inChargeTeacherId: schoolEvents.inChargeTeacherId,
};
type ListRow = Pick<EventRow, keyof typeof LIST_COLUMNS>;

/** The day a row is filed under in the year view (BR-EV-43): its first day — a Postponed one's old first day (what staff were told). */
export const filedDay = (e: Pick<EventRow, 'status' | 'announced' | 'firstDay'>) => (e.status === 'POSTPONED' ? e.announced?.firstDay ?? e.firstDay : e.firstDay);

export type ManagersView = { view: 'upcoming' } | { view: 'past' } | { view: 'year'; year: number };

/**
 * Managers' list (BR-EV-31, 43): Upcoming (any not confirmed in time first, then Planning, Tentative and Confirmed not
 * ended by first day, Postponed last), Past (past and cancelled, latest first), or one calendar Year (every status, each
 * filed under the month of its first day — `month` — in order). Each row carries its stage and person in charge.
 */
export async function managersList(v: ManagersView, now = new Date()) {
  const today = todayOf(now);
  const [all, staff, stages] = await Promise.all([db.select(LIST_COLUMNS).from(schoolEvents).orderBy(asc(schoolEvents.firstDay)), currentStaff(now), stageList()]);
  const live = all.filter(e => e.status === 'PLANNING' || e.status === 'TENTATIVE' || (e.status === 'CONFIRMED' && !hasEnded(e, today)));
  const rank = (e: ListRow) => (notConfirmedInTime(e, today) ? -1 : e.status === 'POSTPONED' ? 1 : 0);
  const rows = v.view === 'upcoming'
    ? [...live, ...all.filter(e => e.status === 'POSTPONED')].sort((a, b) => rank(a) - rank(b) || a.firstDay.localeCompare(b.firstDay) || a.title.localeCompare(b.title))
    : v.view === 'past'
      ? all.filter(e => phaseOf(e, today) === 'PAST' || e.status === 'CANCELLED').sort((a, b) => b.lastDay.localeCompare(a.lastDay))
      : all.filter(e => filedDay(e).startsWith(`${v.year}-`)).sort((a, b) => filedDay(a).localeCompare(filedDay(b)) || a.title.localeCompare(b.title));
  const inChargeIds = [...new Set(rows.map(e => e.inChargeTeacherId).filter((id): id is string => !!id))];
  const people = inChargeIds.length
    ? await db.select({ id: teachers.id, name: teachers.name, resignedAt: teachers.resignedAt }).from(teachers).where(inArray(teachers.id, inChargeIds)) : [];
  const candidates = live.map(clashCandidate);
  return {
    events: rows.map(e => {
      const clashes = clashesOf(clashCandidate(e), candidates, staff, today);
      const person = people.find(p => p.id === e.inChargeTeacherId);
      const at = stages.findIndex(s => s.id === e.stageId);
      return {
        id: e.id, status: e.status, phase: phaseOf(e, today), title: e.title, ...wireTold(whenOf(e)), audience: audienceOf(e),
        audienceCount: audienceMembers(staff, audienceOf(e)).length, announced: e.announced ? wireTold(e.announced) : null,
        // `month` (from wireTold) marks a month-only event; `filedMonth` is the year view's group for every row.
        overdue: notConfirmedInTime(e, today), filedMonth: monthOf(filedDay(e)),
        stageId: e.stageId, stage: stageShown(e, stages[at]?.name ?? null, today), stagePosition: at >= 0 && onAStage(e, today) ? { at: at + 1, of: stages.length } : null,
        inCharge: person ? { id: person.id, name: person.name, left: hasLeft(person.resignedAt, now) } : null,
        clashes: clashes.map(clashRow),
      };
    }),
  };
}

/** The live form's check (BR-EV-8, 12): how many staff the audience reaches now, and the clashes for these dates. */
export async function checkEvent(q: { dates: { firstDay: string; lastDay: string; monthOnly?: boolean } | null; audience: NoticeAudience; excludeId?: string }, now = new Date()) {
  const today = todayOf(now);
  const staff = await currentStaff(now);
  const audienceCount = audienceMembers(staff, q.audience).length;
  // No dates yet: only the count — clashes need days.
  if (!q.dates) return { audienceCount, clashes: [] };
  const target = { id: q.excludeId, status: 'PLANNING' as const, ...q.dates, audience: q.audience };
  return { audienceCount, clashes: clashesOf(target, (await liveEvents(today)).map(clashCandidate), staff, today).map(clashRow) };
}

/**
 * Share plan's preview (BR-EV-36): of the asked events, which can be shared now and which can't (with the reason), how
 * many staff would be told (each counted once), and the clashes of the ones that can. Managers only.
 */
export async function shareCheck(ids: string[], now = new Date()) {
  const today = todayOf(now);
  const [rows, staff, live] = await Promise.all([
    ids.length ? db.select().from(schoolEvents).where(inArray(schoolEvents.id, ids)) : Promise.resolve([] as EventRow[]),
    currentStaff(now), liveEvents(today),
  ]);
  const shareable = rows.filter(e => !actionProblem(e, 'share', today));
  const leftOut = rows.filter(e => actionProblem(e, 'share', today)).map(e => ({ id: e.id, title: e.title, reason: actionProblem(e, 'share', today)! }));
  const told = new Set(shareable.flatMap(e => audienceMembers(staff, audienceOf(e)).map(p => p.id)));
  const candidates = live.map(clashCandidate);
  return {
    shareable: shareable.map(e => ({ id: e.id, title: e.title, version: e.version })),
    leftOut,
    staffCount: told.size,
    clashes: shareable
      .map(e => ({ id: e.id, title: e.title, clashes: clashesOf(clashCandidate(e), candidates, staff, today).map(clashRow) }))
      .filter(c => c.clashes.length),
  };
}

/**
 * Copy plan's list (BR-EV-45): one year's events, filed by month — each with whether it starts ticked, whether it was
 * already copied, the month its copy lands on, and a person in charge who can't be one any more (not current staff — the
 * same rule the copy drops them by, BR-EV-5).
 */
export async function copyPlanList(year: number, now = new Date()) {
  const today = todayOf(now);
  const rows = (await db.select(LIST_COLUMNS).from(schoolEvents)).filter(e => filedDay(e).startsWith(`${year}-`))
    .sort((a, b) => filedDay(a).localeCompare(filedDay(b)) || a.title.localeCompare(b.title));
  const copied = rows.length ? new Set((await db.select({ from: schoolEvents.copiedFromId }).from(schoolEvents)
    .where(inArray(schoolEvents.copiedFromId, rows.map(e => e.id)))).map(r => r.from as string)) : new Set<string>();
  const ids = [...new Set(rows.map(e => e.inChargeTeacherId).filter((id): id is string => !!id))];
  const [people, staff] = await Promise.all([
    ids.length ? db.select({ id: teachers.id, name: teachers.name }).from(teachers).where(inArray(teachers.id, ids)) : Promise.resolve([] as { id: string; name: string }[]),
    currentStaff(now),
  ]);
  const current = new Set(staff.map(p => p.id));
  return {
    year, intoYear: year + 1,
    events: rows.map(e => {
      const gone = !!e.inChargeTeacherId && !current.has(e.inChargeTeacherId);
      return {
        id: e.id, status: e.status, phase: phaseOf(e, today), title: e.title, ...wireTold(whenOf(e)), filedMonth: monthOf(filedDay(e)),
        intoMonth: monthNextYear(filedDay(e)), ticked: copyPlanTicked(e, copied), copied: copied.has(e.id),
        inChargeLeft: gone ? people.find(p => p.id === e.inChargeTeacherId)?.name ?? 'Someone who has left' : null,
      };
    }),
  };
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
    // Shared together, they sort by month or first day among themselves (BR-EV-36) — a month as 'YYYY-MM', never its days.
    sortKey: told.monthOnly ? monthOf(told.firstDay) : told.firstDay,
    seen, status: e.status, phase: phaseOf({ ...e, ...told }, today), ...wireTold(told), changed: !!e.changedFrom,
    changedFrom: e.changedFrom ? wireTold(e.changedFrom) : null,
    reason: e.status === 'POSTPONED' || e.status === 'CANCELLED' ? e.reason : null,
  };
}

/** What a board item needs — never the text (the board polls every minute). */
const BOARD_COLUMNS = {
  id: schoolEvents.id, status: schoolEvents.status, title: schoolEvents.title, place: schoolEvents.place,
  firstDay: schoolEvents.firstDay, lastDay: schoolEvents.lastDay, startMinute: schoolEvents.startMinute, endMinute: schoolEvents.endMinute, monthOnly: schoolEvents.monthOnly,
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
 * The events on a staff member's board (BR-EV-22, 35): Tentative and not overdue, Confirmed and not ended, Postponed, and
 * Cancelled until its board day ends — each with their own seen state. Bounded in SQL to what can still show. They're never pinned or waiting, so they
 * sit in Latest by when staff were told.
 */
export async function boardEventsFor(me: StaffMember, now = new Date()) {
  const today = todayOf(now);
  const [rows, categories] = await Promise.all([
    db.select(BOARD_COLUMNS).from(schoolEvents).where(or(
      eq(schoolEvents.status, 'POSTPONED'),
      and(inArray(schoolEvents.status, ['TENTATIVE', 'CONFIRMED']), gte(schoolEvents.lastDay, today)),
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
