import { Request, Response } from 'express';
import { z } from 'zod';
import { malaysiaDate } from '../services/staffAccess.service.js';
import { staffMemberFor } from '../services/staffAudience.service.js';
import {
  checkEvent, comingUpFor, copyPlanList, eventForManager, eventForStaff, eventHistory, eventsAccessOf, inChargeOptions, loadEvent, managersList, staffMayRead,
} from '../services/schoolEvents.service.js';
import {
  cancelEvent, confirmEvent, copyPlan, createEvent, deleteEvent, editEvent, markEventSeen, moveEventStage, setEventNotes,
  type EventWriteResult,
} from '../services/schoolEventsWrite.service.js';
import { isMonth, monthBounds, visibleTo, type EventInput } from '../services/schoolEvents.logic.js';
import { nameOf } from '../services/userNames.service.js';
import type { Actor } from '../services/staffNoticesWrite.service.js';
import { parseList } from '../utils/jsonList.js';

// School events (school-events.md; ADR 0022). Staff: Home's Coming up, an event's page and "seen" — open to any signed-in
// account and filtered to the caller on the server. Managers (OPERATION_EVENTS_MANAGE; admins always — the routes check
// it): the list, the live form check, add / edit / confirm / cancel / delete and the history. Every rule is
// checked again in schoolEventsWrite.service; this file only reads the request and shapes the answer.

export const EVENT_NOT_AVAILABLE = 'This event isn’t available.';
/** The years a plan can be asked for — only to stop absurd requests. */
const YEAR_MIN = 2000;
const YEAR_MAX = 2100;

const audienceSchema = z.object({
  everyone: z.boolean(),
  branchIds: z.array(z.string().max(36)).max(100),
  departmentIds: z.array(z.string().max(20)).max(100),
});
const day = z.string().max(10);
const minute = z.number().int().nullable();
// Lengths and dates are checked with the form's own words (eventInputProblem); these caps only stop absurd requests.
// Every field is required: the edit is a full replace, so a field left out is refused, never quietly cleared. When:
// either `month` ('YYYY-MM', a Planning event — BR-EV-34) or the two days, never both.
const eventFields = {
  title: z.string().max(2000),
  body: z.string().max(50000).nullable(),
  place: z.string().max(2000).nullable(),
  month: z.string().max(7).nullable().optional(),
  firstDay: day.nullable(),
  lastDay: day.nullable(),
  startMinute: minute,
  endMinute: minute,
  audience: audienceSchema,
  inChargeTeacherId: z.string().max(36).nullable(),
};
// Strict: notes aren't part of the form — they have their own save (BR-EV-46); a stray field is refused, never dropped.
const createSchema = z.object(eventFields).strict();
// Strict: a stray field (a `status`, say) is refused, not quietly ignored.
const editSchema = z.object({ ...eventFields, version: z.number().int().min(1) }).strict();
const versionSchema = z.object({ version: z.number().int().min(1) });
/** Most events one Copy plan takes — a year's plan fits; anything bigger is a mistake. */
const COPY_MAX = 100;
const reasonSchema = z.object({ reason: z.string().max(5000).nullable().optional() });

/**
 * The form's fields as the service takes them — a field sent as null stays null. A month is stored as its first and last
 * day with `monthOnly` (ADR 0024); a month that isn't one, or a month with dates, is the reason it's refused.
 */
function inputOf(d: z.infer<typeof createSchema>): EventInput | string {
  if (d.month != null && (d.firstDay || d.lastDay)) return 'Choose a month or dates, not both.';
  if (d.month != null && !isMonth(d.month)) return 'Choose the month.';
  const when = d.month != null ? { ...monthBounds(d.month), monthOnly: true } : { firstDay: d.firstDay ?? '', lastDay: d.lastDay ?? '' };
  return {
    title: d.title, body: d.body ?? null, place: d.place ?? null, ...when,
    startMinute: d.startMinute ?? null, endMinute: d.endMinute ?? null, audience: d.audience, inChargeTeacherId: d.inChargeTeacherId ?? null,
  };
}

const badRequest = (res: Response, error: z.ZodError | null) =>
  res.status(400).json({ message: error?.issues[0]?.message ?? 'Couldn’t read the event.' });

async function actorOf(req: Request): Promise<Actor> {
  const [name, staff] = await Promise.all([nameOf(req.user!.id, req.user!.email), staffMemberFor(req.user!.id)]);
  return { userId: req.user!.id, name, staff };
}

/** Sends a write's answer: 409 with the event as it is now and who changed it, 404 when it's gone, 400 with the reason. */
async function answer(res: Response, r: EventWriteResult, ok: () => void): Promise<void> {
  if (r.status === 'ok') { ok(); return; }
  if (r.status === 'missing') { res.status(404).json({ message: EVENT_NOT_AVAILABLE }); return; }
  if (r.status === 'problem') { res.status(400).json({ message: r.message }); return; }
  res.status(409).json({
    message: 'Someone else changed this event while you were editing.',
    // Only planner routes answer a 409 (edit, confirm), so the copy sent back is the planner's.
    event: await eventForManager(r.event, 'plan'), updatedByName: r.event.updatedByName, updatedAt: r.event.updatedAt,
  });
}

// ── Staff ──

/** GET /school-events/coming-up — the caller's nearest 3 Confirmed events (Home). */
export async function getComingUp(req: Request, res: Response): Promise<void> {
  res.json(await comingUpFor(await staffMemberFor(req.user!.id)));
}

/**
 * GET /school-events/:id — a manager's full view, or a staff member's (only if it's for them; never a Planning one).
 * `?view=staff`: the staff view even for a manager — their own staff app shows what staff see, with their seen state.
 */
export async function getEvent(req: Request, res: Response): Promise<void> {
  const e = await loadEvent(String(req.params.id));
  // Planners: the full event; trackers: the full event unless it's Planning (then as staff — 404, no title; BR-EV-52).
  const access = e && req.query.view !== 'staff' ? await eventsAccessOf(req.user!) : null;
  if (e && access && visibleTo(access, e)) { res.json(await eventForManager(e, access)); return; }
  const me = await staffMemberFor(req.user!.id);
  if (!e || !me || !staffMayRead(e, me)) { res.status(404).json({ message: EVENT_NOT_AVAILABLE }); return; }
  res.json(await eventForStaff(e, me));
}

/** POST /school-events/:id/seen { version } — opened; recorded only for the version the page showed. */
export async function postEventSeen(req: Request, res: Response): Promise<void> {
  const parsed = versionSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  const me = await staffMemberFor(req.user!.id);
  const r = me ? await markEventSeen(String(req.params.id), parsed.data.version, me) : 'missing';
  if (r === 'missing') { res.status(404).json({ message: EVENT_NOT_AVAILABLE }); return; }
  // Changed since the page loaded: nothing recorded — the page reloads and sends seen again.
  if (r === 'stale') { res.status(409).json({ message: 'This event changed. Reload it.', code: 'EVENT_CHANGED' }); return; }
  res.status(204).end();
}

// ── Managers ──

/** GET /school-events?view=upcoming|past|year&year=YYYY — the managers' list (BR-EV-31, 43). */
export async function getEvents(req: Request, res: Response): Promise<void> {
  // The route lets trackers in; the year's plan (Event Planning) is planners' only (BR-EV-49).
  const access = (await eventsAccessOf(req.user!)) ?? 'track';
  if (req.query.view === 'year') {
    if (access !== 'plan') { res.status(403).json({ message: 'Only planners see the year’s plan.' }); return; }
    const year = yearOf(req.query.year);
    if (year === null) { res.status(400).json({ message: 'Choose the year.' }); return; }
    res.json(await managersList({ view: 'year', year }, 'plan'));
    return;
  }
  res.json(await managersList({ view: req.query.view === 'past' ? 'past' : 'upcoming' }, access));
}

/** The event when this manager may see it (a tracker never a Planning one), else null — answered 404 by the caller. */
async function visibleEvent(req: Request) {
  const e = await loadEvent(String(req.params.id));
  const access = e ? await eventsAccessOf(req.user!) : null;
  return e && access && visibleTo(access, e) ? e : null;
}

/**
 * GET /school-events/check?firstDay&lastDay|month&everyone&branchIds&departmentIds&excludeId — the form's staff count and
 * clashes (a month clashes with nothing — BR-EV-12).
 */
export async function getEventCheck(req: Request, res: Response): Promise<void> {
  const q = req.query;
  if (q.month && (q.firstDay || q.lastDay)) { res.status(400).json({ message: 'Choose a month or dates, not both.' }); return; }
  if (q.month && !isMonth(String(q.month))) { res.status(400).json({ message: 'Choose the month.' }); return; }
  const monthDays = q.month ? { ...monthBounds(String(q.month)), monthOnly: true } : null;
  const firstDay = monthDays?.firstDay ?? String(q.firstDay ?? '');
  const lastDay = monthDays?.lastDay ?? String(q.lastDay ?? firstDay);
  const audience = { everyone: q.everyone === 'true', branchIds: parseList(String(q.branchIds ?? '').split(',').filter(Boolean)), departmentIds: parseList(String(q.departmentIds ?? '').split(',').filter(Boolean)) };
  const day = /^\d{4}-\d{2}-\d{2}$/;
  // No date yet: the staff count only (the form shows it straight away); clashes need dates.
  if (firstDay && (!day.test(firstDay) || !day.test(lastDay))) { res.status(400).json({ message: 'Choose the date.' }); return; }
  res.json(await checkEvent({ dates: firstDay ? { firstDay, lastDay, monthOnly: !!monthDays } : null, audience, excludeId: q.excludeId ? String(q.excludeId) : undefined }));
}

const stageSchema = z.object({ stageId: z.string().min(1).max(36) }).strict();
const yearOf = (v: unknown) => { const y = Number(v); return Number.isInteger(y) && y >= YEAR_MIN && y <= YEAR_MAX ? y : null; };
const copyPlanSchema = z.object({
  year: z.number().int().min(YEAR_MIN).max(YEAR_MAX),
  ids: z.array(z.string().min(1).max(36)).min(1, 'Choose at least one event.').max(COPY_MAX)
    .refine(ids => new Set(ids).size === ids.length, 'Each event can be chosen once.'),
}).strict();
// The length is checked with the rule's own words (setEventNotes); this cap only stops absurd requests.
const notesSchema = z.object({ notes: z.string().max(50000), notesUpdatedAt: z.string().max(40).nullable() }).strict();

/** GET /school-events/copy-plan?year=YYYY — Copy plan's list for that year (BR-EV-45). */
export async function getCopyPlan(req: Request, res: Response): Promise<void> {
  const year = yearOf(req.query.year);
  if (year === null) { res.status(400).json({ message: 'Choose the year.' }); return; }
  res.json(await copyPlanList(year));
}

/** POST /school-events/copy-plan { year, ids } — each into a new Planning event next year, month only; nobody told. */
export async function postCopyPlan(req: Request, res: Response): Promise<void> {
  const parsed = copyPlanSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  const r = await copyPlan(parsed.data.year, parsed.data.ids, await actorOf(req));
  if (r.status === 'ok') { res.status(201).json({ copied: r.copied }); return; }
  res.status(r.status).json({ message: r.message });
}

/** PUT /school-events/:id/notes { notes, notesUpdatedAt } — managers' notes, any status (BR-EV-46); 409 with the notes now. */
export async function putEventNotes(req: Request, res: Response): Promise<void> {
  const parsed = notesSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  // Checked before the notes' own 409, so a tracker never gets a Planning event's notes back (BR-EV-51).
  if (!await visibleEvent(req)) { res.status(404).json({ message: EVENT_NOT_AVAILABLE }); return; }
  const r = await setEventNotes(String(req.params.id), parsed.data.notes, parsed.data.notesUpdatedAt, await actorOf(req));
  const { status, ...body } = r;
  res.status(status === 'ok' ? 200 : status).json(body);
}

/**
 * POST /school-events/:id/stage { stageId } — any signed-in account; the service decides (managers, or the person in
 * charge while the Settings switch is on): 404 when they can't read the event, 403 otherwise (BR-EV-41).
 */
export async function postEventStage(req: Request, res: Response): Promise<void> {
  const parsed = stageSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  const [actor, access] = await Promise.all([actorOf(req), eventsAccessOf(req.user!)]);
  const r = await moveEventStage(String(req.params.id), parsed.data.stageId, { ...actor, access });
  if (r.status === 'ok') { res.status(204).end(); return; }
  res.status(r.status).json({ message: r.message });
}

/** GET /school-events/staff — current staff for the "Person in charge" picker (name and position only). */
export async function getInChargeOptions(_req: Request, res: Response): Promise<void> {
  res.json(await inChargeOptions());
}

/** POST /school-events — a new Planning event. */
export async function postEvent(req: Request, res: Response): Promise<void> {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  const input = inputOf(parsed.data);
  if (typeof input === 'string') { res.status(400).json({ message: input }); return; }
  const r = await createEvent(input, await actorOf(req));
  await answer(res, r, () => res.status(201).json({ id: (r as { id: string }).id }));
}

/** PATCH /school-events/:id — the whole event, with the version it started from. */
export async function patchEvent(req: Request, res: Response): Promise<void> {
  const parsed = editSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  const { version, ...fields } = parsed.data;
  const input = inputOf(fields);
  if (typeof input === 'string') { res.status(400).json({ message: input }); return; }
  await answer(res, await editEvent(String(req.params.id), input, version, await actorOf(req)), () => res.status(204).end());
}

/**
 * POST /school-events/:id/confirm — Planning → Confirmed: tells its audience. `{ version }` confirms it as stored; the
 * whole event plus its version (as PATCH, strict) saves and confirms it in one go (the Confirm pop-up, BR-EV-58).
 */
export async function postConfirmEvent(req: Request, res: Response): Promise<void> {
  const body: unknown = req.body ?? {};
  const versionOnly = !!body && typeof body === 'object' && Object.keys(body).length === 1 && 'version' in body;
  if (versionOnly) {
    const parsed = versionSchema.safeParse(body);
    if (!parsed.success) { badRequest(res, parsed.error); return; }
    await answer(res, await confirmEvent(String(req.params.id), parsed.data.version, await actorOf(req)), () => res.status(204).end());
    return;
  }
  const parsed = editSchema.safeParse(body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  const { version, ...fields } = parsed.data;
  const input = inputOf(fields);
  if (typeof input === 'string') { res.status(400).json({ message: input }); return; }
  await answer(res, await confirmEvent(String(req.params.id), version, await actorOf(req), input), () => res.status(204).end());
}

/** POST /school-events/:id/cancel { reason } */
export async function postCancelEvent(req: Request, res: Response): Promise<void> {
  const parsed = reasonSchema.safeParse(req.body ?? {});
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  await answer(res, await cancelEvent(String(req.params.id), parsed.data.reason ?? null, await actorOf(req)), () => res.status(204).end());
}

/** DELETE /school-events/:id — Planning only. */
export async function removeEvent(req: Request, res: Response): Promise<void> {
  const r = await deleteEvent(String(req.params.id));
  if (r.status === 'problem') { res.status(409).json({ message: r.message }); return; }
  await answer(res, r, () => res.status(204).end());
}

/** GET /school-events/:id/history */
export async function getEventHistory(req: Request, res: Response): Promise<void> {
  // The whole history once it's confirmed — a tracker never a Planning event's (BR-EV-51).
  const e = await visibleEvent(req);
  if (!e) { res.status(404).json({ message: EVENT_NOT_AVAILABLE }); return; }
  res.json(await eventHistory(e.id));
}
