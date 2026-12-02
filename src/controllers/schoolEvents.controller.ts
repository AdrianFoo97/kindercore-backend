import { Request, Response } from 'express';
import { z } from 'zod';
import { staffMemberFor } from '../services/staffAudience.service.js';
import {
  checkEvent, comingUpFor, eventForManager, eventForStaff, eventHistory, inChargeOptions, loadEvent, managersList, mayManageEvents, staffMayRead,
} from '../services/schoolEvents.service.js';
import {
  cancelEvent, confirmEvent, createEvent, deleteEvent, editEvent, markEventSeen, postponeEvent, type EventWriteResult,
} from '../services/schoolEventsWrite.service.js';
import type { EventInput } from '../services/schoolEvents.logic.js';
import { nameOf } from '../services/userNames.service.js';
import type { Actor } from '../services/staffNoticesWrite.service.js';
import { parseList } from '../utils/jsonList.js';

// School events (school-events.md; ADR 0022). Staff: Home's Coming up, an event's page and "seen" — open to any signed-in
// account and filtered to the caller on the server. Managers (OPERATION_EVENTS_MANAGE; admins always — the routes check
// it): the list, the live form check, add / edit / confirm / postpone / cancel / delete and the history. Every rule is
// checked again in schoolEventsWrite.service; this file only reads the request and shapes the answer.

export const EVENT_NOT_AVAILABLE = 'This event isn’t available.';

const audienceSchema = z.object({
  everyone: z.boolean(),
  branchIds: z.array(z.string().max(36)).max(100),
  departmentIds: z.array(z.string().max(20)).max(100),
});
const day = z.string().max(10);
const minute = z.number().int().nullable();
// Lengths and dates are checked with the form's own words (eventInputProblem); these caps only stop absurd requests.
// Every field is required: the edit is a full replace, so a field left out is refused, never quietly cleared.
const eventFields = {
  title: z.string().max(2000),
  body: z.string().max(50000).nullable(),
  place: z.string().max(2000).nullable(),
  firstDay: day,
  lastDay: day,
  startMinute: minute,
  endMinute: minute,
  audience: audienceSchema,
  inChargeTeacherId: z.string().max(36).nullable(),
};
const createSchema = z.object(eventFields);
const editSchema = z.object({ ...eventFields, version: z.number().int().min(1) });
const versionSchema = z.object({ version: z.number().int().min(1) });
const reasonSchema = z.object({ reason: z.string().max(5000).nullable().optional() });

/** The form's fields as the service takes them — a field sent as null stays null. */
const inputOf = (d: z.infer<typeof createSchema>): EventInput => ({
  title: d.title, body: d.body ?? null, place: d.place ?? null, firstDay: d.firstDay, lastDay: d.lastDay,
  startMinute: d.startMinute ?? null, endMinute: d.endMinute ?? null, audience: d.audience, inChargeTeacherId: d.inChargeTeacherId ?? null,
});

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
    event: await eventForManager(r.event), updatedByName: r.event.updatedByName, updatedAt: r.event.updatedAt,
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
  if (e && req.query.view !== 'staff' && await mayManageEvents(req.user!)) { res.json(await eventForManager(e)); return; }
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

/** GET /school-events?view=upcoming|past */
export async function getEvents(req: Request, res: Response): Promise<void> {
  res.json(await managersList(req.query.view === 'past' ? 'past' : 'upcoming'));
}

/** GET /school-events/check?firstDay&lastDay&everyone&branchIds&departmentIds&excludeId — the form's staff count and clashes. */
export async function getEventCheck(req: Request, res: Response): Promise<void> {
  const q = req.query;
  const firstDay = String(q.firstDay ?? '');
  const lastDay = String(q.lastDay ?? firstDay);
  const audience = { everyone: q.everyone === 'true', branchIds: parseList(String(q.branchIds ?? '').split(',').filter(Boolean)), departmentIds: parseList(String(q.departmentIds ?? '').split(',').filter(Boolean)) };
  const day = /^\d{4}-\d{2}-\d{2}$/;
  // No date yet: the staff count only (the form shows it straight away); clashes need dates.
  if (firstDay && (!day.test(firstDay) || !day.test(lastDay))) { res.status(400).json({ message: 'Choose the date.' }); return; }
  res.json(await checkEvent({ dates: firstDay ? { firstDay, lastDay } : null, audience, excludeId: q.excludeId ? String(q.excludeId) : undefined }));
}

/** GET /school-events/staff — current staff for the "Person in charge" picker (name and position only). */
export async function getInChargeOptions(_req: Request, res: Response): Promise<void> {
  res.json(await inChargeOptions());
}

/** POST /school-events — a new Planning event. */
export async function postEvent(req: Request, res: Response): Promise<void> {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  const r = await createEvent(inputOf(parsed.data), await actorOf(req));
  await answer(res, r, () => res.status(201).json({ id: (r as { id: string }).id }));
}

/** PATCH /school-events/:id — the whole event, with the version it started from. */
export async function patchEvent(req: Request, res: Response): Promise<void> {
  const parsed = editSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  const { version, ...input } = parsed.data;
  await answer(res, await editEvent(String(req.params.id), inputOf(input), version, await actorOf(req)), () => res.status(204).end());
}

/** POST /school-events/:id/confirm { version } — publish (or put back on) to its audience. */
export async function postConfirmEvent(req: Request, res: Response): Promise<void> {
  const parsed = versionSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  await answer(res, await confirmEvent(String(req.params.id), parsed.data.version, await actorOf(req)), () => res.status(204).end());
}

/** POST /school-events/:id/postpone { reason? } */
export async function postPostponeEvent(req: Request, res: Response): Promise<void> {
  const parsed = reasonSchema.safeParse(req.body ?? {});
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  await answer(res, await postponeEvent(String(req.params.id), parsed.data.reason ?? null, await actorOf(req)), () => res.status(204).end());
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
  const e = await loadEvent(String(req.params.id));
  if (!e) { res.status(404).json({ message: EVENT_NOT_AVAILABLE }); return; }
  res.json(await eventHistory(e.id));
}
