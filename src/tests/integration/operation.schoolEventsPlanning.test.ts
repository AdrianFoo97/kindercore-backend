import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { notifications, schoolEventStages, schoolEvents } from '../../db/schema.js';
import { runEventReminders } from '../../services/schoolEventReminders.service.js';
import { BRANCH } from '../fixtures/staffNotices.js';
import { STAGE } from '../fixtures/schoolEventStages.js';
import {
  API, FORM, STAFF, add, addMonth, bells, bellsTo, branch, but, call, cancel, confirm, confirmedEvent, edit, fresh, history, ok, row,
  seenBy, setUp, tearDown, to, type Who,
} from './schoolEventsHttp.js';

// Yearly event planning on the server after the statuses were simplified (school-events.md §15 and §15.1: AC-EV-31, 32,
// 34, 36, 42, 43; BR-EV-4, 7, 9 to 12, 20, 28, 34, 38, 40; ADR 0024, 0025), over real HTTP with the clock faked
// (1 December 2026, 10 AM in Malaysia): an event held as a month only, a Planning event kept from every staff member
// whatever is done to it, Confirm needing exact dates and a place, no Postpone and no way back to Planning, a Planning
// event not confirmed in time (flagged to managers only), clashes, and the stage shown. Three statuses only — Planning,
// Confirmed, Cancelled; Completed is worked out.

const boardOf = async (who: Who) => (await call(who, 'GET', '/api/staff-notices')).body as any[];
const eventsOn = async (who: Who) => (await boardOf(who)).filter(i => i.type === 'EVENT');
const itemOf = async (who: Who, id: string) => (await eventsOn(who)).find(i => i.id === id);
const pastOf = async (who: Who) => ((await call(who, 'GET', '/api/staff-notices/past')).body as any[]).filter(i => i.type === 'EVENT');
const unread = async (who: Who) => (await call(who, 'GET', '/api/staff-notices/summary')).body.unread as number;
const staffView = (who: Who, id: string) => call(who, 'GET', `${API}/${id}`);
const managerView = async (id: string) => (await call('pat', 'GET', `${API}/${id}`)).body;
const list = async () => (await call('pat', 'GET', `${API}?view=upcoming`)).body.events as any[];
/** The board's Upcoming events: the 2 events it pins at the top, in the place Home's Coming up was (BR-NB-97; ADR 0075). */
const comingUp = async (who: Who) => (await eventsOn(who)).filter(i => i.pinned);
/** What a month-only event looks like on the wire (ADR 0024): its month, never its days or times. */
const asMonth = (month: string, place: string | null = null) => ({ month, firstDay: null, lastDay: null, startMinute: null, endMinute: null, place });

beforeAll(setUp, 120_000);
beforeEach(fresh);
afterEach(() => { vi.useRealTimers(); });
afterAll(tearDown);

describe('School events — an event held as a month', () => {
  it('adds an event held as November 2027 only: stored as the month’s first and last day, shown to managers as the month with no days, on the first stage (BR-EV-34, 40, AC-EV-36)', async () => {
    const id = await addMonth('2027-11', { title: 'Concert', place: null });
    expect(await row(id)).toMatchObject({
      status: 'PLANNING', monthOnly: true, firstDay: '2027-11-01', lastDay: '2027-11-30', startMinute: null, endMinute: null, stageId: STAGE.initial,
    });
    const view = await managerView(id);
    expect(view).toMatchObject({
      ...asMonth('2027-11'), status: 'PLANNING', stageId: STAGE.initial, stage: 'Initial planning', overdue: false, canConfirm: false, canDelete: true, canCancel: false,
    });
    expect(view).not.toHaveProperty('canShare');
    expect((await list()).find(e => e.id === id)).toMatchObject({ ...asMonth('2027-11'), status: 'PLANNING', overdue: false });
    expect((await history(id)).map(h => h.kind)).toEqual(['ADDED']);
  });

  it('refuses a month with dates, a month that isn’t one, a month before this one and a month with times — saving nothing (BR-EV-7, 34)', async () => {
    const monthOnly = { firstDay: null, lastDay: null, startMinute: null, endMinute: null };
    const refused = async (body: object, message: string) =>
      expect(await call('pat', 'POST', API, { ...FORM, ...body }), message).toMatchObject({ status: 400, body: { message } });
    await refused({ month: '2027-11' }, 'Choose a month or dates, not both.');
    await refused({ month: '2027-11', firstDay: null }, 'Choose a month or dates, not both.');
    await refused({ ...monthOnly, month: '2027-13' }, 'Choose the month.');
    await refused({ ...monthOnly, month: '2027-1' }, 'Choose the month.');
    await refused({ ...monthOnly, month: '2026-11' }, 'The month can’t be before this month.');
    await refused({ ...monthOnly, month: '2027-11', startMinute: 540 }, 'A month has no times — choose dates to add them.');
    expect(await db.select().from(schoolEvents)).toEqual([]);
    // This month is fine.
    expect((await row(await addMonth('2026-12'))).firstDay).toBe('2026-12-01');
  });

  it('refuses a stray field in an edit (a status, say) instead of ignoring it, and never makes a Confirmed event month-only (BR-EV-9, 34)', async () => {
    const id = await confirmedEvent();
    const before = await row(id);
    expect((await call('pat', 'PATCH', `${API}/${id}`, { ...FORM, status: 'PLANNING', version: before.version })).status).toBe(400);
    expect(await edit(id, { month: '2027-01' })).toMatchObject({ status: 400, body: { message: 'A confirmed event needs its exact dates.' } });
    expect(await row(id)).toMatchObject({ status: 'CONFIRMED', version: before.version, monthOnly: false });
  });

  it('keeps a month in the history as the month — never its 1st to 30th — when it’s moved to dates and back (BR-EV-32)', async () => {
    const id = await addMonth('2027-11', { title: 'Concert' });
    ok(await edit(id, { firstDay: '2027-11-14', lastDay: '2027-11-14' }));
    expect((await history(id))[0]).toMatchObject({ kind: 'EDITED', detail: { dates: { from: { month: '2027-11' }, to: ['2027-11-14', '2027-11-14'] } } });
    ok(await edit(id, { month: '2027-10' }));
    expect((await history(id))[0]).toMatchObject({ kind: 'EDITED', detail: { dates: { from: ['2027-11-14', '2027-11-14'], to: { month: '2027-10' } } } });
    expect(await row(id)).toMatchObject({ monthOnly: true, firstDay: '2027-10-01', lastDay: '2027-10-31', startMinute: null });
  });

  it('gives the form’s check the staff count but never a clash for a month — and refuses a month with dates, or one that isn’t a month (BR-EV-12)', async () => {
    await confirmedEvent({ title: 'Fair', firstDay: '2026-12-20', lastDay: '2026-12-20' });
    const check = (q: string) => call('pat', 'GET', `${API}/check?${q}`);
    expect((await check('firstDay=2026-12-20&lastDay=2026-12-20&everyone=true')).body.clashes).toHaveLength(1);
    expect((await check('month=2026-12&everyone=true')).body).toEqual({ audienceCount: STAFF.length, clashes: [] });
    expect(await check('month=2026-12&firstDay=2026-12-20&everyone=true')).toMatchObject({ status: 400, body: { message: 'Choose a month or dates, not both.' } });
    expect(await check('month=2026-13&everyone=true')).toMatchObject({ status: 400, body: { message: 'Choose the month.' } });
  });

  it('answers a stale save of a month-only event with 409 and the event as its month, never its days', async () => {
    const id = await addMonth('2027-11', { title: 'Concert' });
    const { version } = await row(id);
    ok(await edit(id, { title: 'Year-end concert' }));
    const r = await edit(id, { place: 'Gym' }, 'pat', version);
    expect(r.status).toBe(409);
    expect(r.body.event).toMatchObject({ id, title: 'Year-end concert', ...asMonth('2027-11', 'Hall') });
  });
});

describe('School events — a Planning event is managers only', () => {
  it('keeps a Planning “Concert” held as November 2027 from every staff member — not on the board, Home, Past notices or its page, no bell, no seen — and its person in charge can’t see it or move its stage (AC-EV-42)', async () => {
    const id = await addMonth('2027-11', { title: 'Concert', inChargeTeacherId: 't-anna' });
    for (const who of but(STAFF, 'pat')) {
      expect(await itemOf(who, id), who).toBeUndefined();
      expect((await staffView(who, id)).status, who).toBe(404);
    }
    expect(await comingUp('anna')).toEqual([]);
    expect(await pastOf('anna')).toEqual([]);
    expect(await unread('anna')).toBe(0);
    expect((await call('anna', 'POST', `${API}/${id}/seen`, { version: (await row(id)).version })).status).toBe(404);
    expect(await call('anna', 'POST', `${API}/${id}/stage`, { stageId: STAGE.venue })).toMatchObject({ status: 404, body: { message: 'This event isn’t available.' } });
    // Not even the manager who added it, as staff see it.
    expect((await call('pat', 'GET', `${API}/${id}?view=staff`)).status).toBe(404);
    expect(await seenBy(id)).toEqual([]);
    expect(await bells()).toEqual([]);
    expect(await row(id)).toMatchObject({ status: 'PLANNING', stageId: STAGE.initial, announced: null, lastToldAt: null });
  }, 60_000);

  it('never reminds anyone of a Planning event a week or a day before — however near its date (BR-EV-10, 28)', async () => {
    const id = await add({ firstDay: '2026-12-08', lastDay: '2026-12-08' });
    expect(await runEventReminders(new Date('2026-11-30T23:00:00Z'))).toBe(0); // 07:00 on 1 December — 7 days before
    expect(await runEventReminders(new Date('2026-12-06T23:00:00Z'))).toBe(0); // 07:00 on 7 December — the day before
    expect(await bells()).toEqual([]);
    expect(await row(id)).toMatchObject({ remindedWeekFor: null, remindedDayFor: null });
    expect((await history(id)).map(h => h.kind)).not.toContain('REMINDED');
  });

  it('moves a Planning “November” to October, to dates, a time, a place and another audience — nobody told, nothing unread, no Changed mark (BR-EV-10, AC-EV-3)', async () => {
    const id = await addMonth('2027-11', { title: 'Concert', place: null, audience: branch(BRANCH.A) });
    for (const [label, over] of [
      ['another month', { month: '2027-10' }], ['month to dates', { firstDay: '2027-10-01', lastDay: '2027-10-31' }], ['a time', { startMinute: 600 }],
      ['a place', { place: 'Hall' }], ['another audience', { audience: branch(BRANCH.A, BRANCH.B) }],
    ] as const) {
      ok(await edit(id, over));
      expect((await history(id))[0].kind, label).toBe('EDITED');
    }
    expect(await bells()).toEqual([]);
    expect(await seenBy(id)).toEqual([]);
    for (const who of ['anna', 'ben'] as const) {
      expect(await itemOf(who, id), who).toBeUndefined();
      expect(await unread(who), who).toBe(0);
    }
    expect(await row(id)).toMatchObject({ status: 'PLANNING', firstDay: '2027-10-01', startMinute: 600, place: 'Hall', announced: null, changedFrom: null, lastToldAt: null });
  }, 60_000);

  it('claims no reminder when a Planning event is moved on a reminder’s own day — the reminders start only once it’s confirmed (BR-EV-28)', async () => {
    const id = await add({ firstDay: '2026-12-08', lastDay: '2026-12-08', place: null }); // 1 December is 7 days before
    ok(await edit(id, { place: 'Field' }));
    expect(await row(id)).toMatchObject({ remindedWeekFor: null, remindedDayFor: null });
    ok(await confirm(id));
    expect(await row(id)).toMatchObject({ status: 'CONFIRMED', remindedWeekFor: '2026-12-08' });
  });
});

describe('School events — confirming needs exact dates and a place', () => {
  it('confirms a Planning month only once it has dates and a place — then the School event bell, unread, on Home, reminders set, and no Changed mark (AC-EV-31)', async () => {
    const id = await addMonth('2026-12', { title: 'Concert', place: null });
    expect(await confirm(id)).toMatchObject({ status: 400, body: { message: 'Choose the exact dates to confirm.' } });
    ok(await edit(id, { firstDay: '2026-12-20', lastDay: '2026-12-20' }));
    expect(await confirm(id)).toMatchObject({ status: 400, body: { message: 'Add the place to confirm.' } });
    ok(await edit(id, { place: 'Hall' }));
    expect((await row(id)).status).toBe('PLANNING');
    expect(await bells()).toEqual([]);
    ok(await confirm(id));
    expect(await bells()).toEqual(bellsTo(but(STAFF, 'pat'), 'School event: Concert, Sun 20 Dec'));
    expect((await staffView('anna', id)).body).toMatchObject({ status: 'CONFIRMED', phase: 'UPCOMING', firstDay: '2026-12-20', place: 'Hall', changedFrom: null, seen: false });
    expect(await itemOf('anna', id)).toMatchObject({ changed: false });
    expect((await comingUp('anna')).map(i => i.id)).toEqual([id]);
    await db.delete(notifications);
    expect(await runEventReminders(new Date('2026-12-12T23:00:00Z'))).toBe(1); // 07:00 on 13 December
    expect(await bells()).toEqual(bellsTo(STAFF, 'Concert is in 7 days'));
  }, 60_000);

  it('refuses to confirm a Planning event with dates but no place — a change from v1.228.0 — and confirms it once a place is set (AC-EV-31)', async () => {
    const id = await add({ place: null });
    expect(await confirm(id)).toMatchObject({ status: 400, body: { message: 'Add the place to confirm.' } });
    expect(await row(id)).toMatchObject({ status: 'PLANNING', version: 1 });
    expect(await managerView(id)).toMatchObject({ canConfirm: false });
    ok(await edit(id, { place: '   ' }));
    expect(await confirm(id)).toMatchObject({ status: 400, body: { message: 'Add the place to confirm.' } });
    ok(await edit(id, { place: 'Hall' }));
    ok(await confirm(id));
    expect(await bells()).toHaveLength(STAFF.length - 1);
  });

  it('lets a Confirmed event’s place change but never be cleared (AC-EV-31)', async () => {
    const id = await confirmedEvent();
    const KEEP = { status: 400, body: { message: 'A confirmed event keeps a place — change it rather than clear it.' } };
    expect(await edit(id, { place: null })).toMatchObject(KEEP);
    expect(await edit(id, { place: '  ' })).toMatchObject(KEEP);
    ok(await edit(id, { place: 'Field' }));
    expect(await edit(id, { place: null })).toMatchObject(KEEP);
    expect((await row(id)).place).toBe('Field');
  });
});

describe('School events — no Postpone and no way back to Planning', () => {
  it('refuses on a Confirmed event Delete with “Cancel it instead”, a Postpone and a change of status to Planning — and offers a Planning event Delete, not Cancel (AC-EV-32)', async () => {
    const id = await confirmedEvent();
    const view = await managerView(id);
    expect(view).toMatchObject({ status: 'CONFIRMED', canDelete: false, canCancel: true, canConfirm: false, canEdit: true });
    expect(view).not.toHaveProperty('canPostpone');
    expect(await call('pat', 'DELETE', `${API}/${id}`)).toMatchObject({ status: 409, body: { message: 'Cancel it instead.' } });
    expect((await call('pat', 'POST', `${API}/${id}/postpone`, { reason: 'Haze' })).status).toBe(404);
    const { version } = await row(id);
    expect((await call('pat', 'PATCH', `${API}/${id}`, { ...FORM, status: 'PLANNING', version })).status).toBe(400);
    expect(await row(id)).toMatchObject({ status: 'CONFIRMED', version });
    expect(await bells()).toEqual([]);

    const plan = await add({ title: 'Concert' });
    expect(await managerView(plan)).toMatchObject({ status: 'PLANNING', canDelete: true, canCancel: false });
    expect(await cancel(plan, 'Rain')).toMatchObject({ status: 400, body: { message: 'A planned event isn’t cancelled — delete it instead.' } });
    expect((await row(plan)).status).toBe('PLANNING');
    ok(await call('pat', 'DELETE', `${API}/${plan}`));
    expect(await row(plan)).toBeUndefined();
    expect(await bells()).toEqual([]);
  });
});

describe('School events — a Planning event not confirmed in time', () => {
  /** Added on 20 November: “Concert”, held as November 2026, and “Fair”, dated 20 to 21 November; plus a Planning and a Confirmed one in December. */
  async function novemberPlan() {
    to('2026-11-20T02:00:00Z');
    const concert = await addMonth('2026-11', { title: 'Concert', place: null });
    const fair = await add({ title: 'Fair', firstDay: '2026-11-20', lastDay: '2026-11-21' });
    const plan = await add({ title: 'Plan', firstDay: '2026-12-05', lastDay: '2026-12-05' });
    const sports = await confirmedEvent({ title: 'Sports day' });
    await db.delete(notifications);
    return { concert, fair, plan, sports };
  }
  const titles = async (who: Who) => (await eventsOn(who)).map(i => i.title).sort();
  const flags = async () => (await list()).map(e => [e.title, e.overdue]);

  it('flags tentative 20–21 November on the 22nd and a November month on 1 December — not on 30 November — to managers only, still Planning, with nobody told (AC-EV-43)', async () => {
    const { concert, fair } = await novemberPlan();
    to('2026-11-21T02:00:00Z');
    expect(await flags()).toEqual([['Concert', false], ['Fair', false], ['Plan', false], ['Sports day', false]]);
    to('2026-11-22T02:00:00Z');
    expect(await flags()).toEqual([['Fair', true], ['Concert', false], ['Plan', false], ['Sports day', false]]);
    to('2026-11-30T15:59:00Z'); // 11:59 PM on 30 November
    expect((await list()).find(e => e.id === concert)).toMatchObject({ overdue: false });
    to('2026-12-01T02:00:00Z');
    expect(await flags()).toEqual([['Concert', true], ['Fair', true], ['Plan', false], ['Sports day', false]]);
    expect(await managerView(concert)).toMatchObject({ status: 'PLANNING', phase: 'PLANNING', overdue: true, canEdit: true, canDelete: true, canCancel: false });
    // Staff saw nothing at any point, and nobody was told.
    expect(await titles('anna')).toEqual(['Sports day']);
    expect(await pastOf('anna')).toEqual([]);
    for (const id of [concert, fair]) {
      expect((await staffView('anna', id)).status).toBe(404);
      expect((await row(id)).status).toBe('PLANNING');
    }
    expect(await bells()).toEqual([]);
  }, 60_000);

  it('drops the flag when the overdue November is moved to January 2027 — still Planning, nobody told — and lets the other be deleted (AC-EV-43, BR-EV-38)', async () => {
    const { concert, fair } = await novemberPlan();
    to('2026-12-01T02:00:00Z');
    ok(await edit(concert, { month: '2027-01' }));
    expect((await list()).find(e => e.id === concert)).toMatchObject({ ...asMonth('2027-01'), status: 'PLANNING', overdue: false });
    expect((await staffView('anna', concert)).status).toBe(404);
    expect(await itemOf('anna', concert)).toBeUndefined();
    ok(await call('pat', 'DELETE', `${API}/${fair}`));
    expect(await row(fair)).toBeUndefined();
    expect(await bells()).toEqual([]);
  }, 60_000);
});

describe('School events — clashes with month-only events', () => {
  it('names a Confirmed event on 14 December for Everyone and a Planning one that day for Branch A as clashing, both ways — and a December-only event clashes with nothing (AC-EV-34)', async () => {
    const confirmed = await confirmedEvent({ title: 'Confirmed 14th', firstDay: '2026-12-14', lastDay: '2026-12-14' });
    const planning = await add({ title: 'Planning 14th', firstDay: '2026-12-14', lastDay: '2026-12-14', audience: branch(BRANCH.A) });
    const december = await addMonth('2026-12', { title: 'December only' });
    const marks = async () => Object.fromEntries((await list()).map(e => [e.title, e.clashes.map((c: any) => c.title)]));
    expect(await marks()).toEqual({ 'December only': [], 'Confirmed 14th': ['Planning 14th'], 'Planning 14th': ['Confirmed 14th'] });
    expect((await managerView(planning)).clashes.map((c: any) => c.id)).toEqual([confirmed]);
    expect((await managerView(december)).clashes).toEqual([]);
  });
});

describe('School events — the stage shown', () => {
  it('shows managers and staff the event’s stage while it’s on, and “Completed” once it has ended (BR-EV-40, 42, AC-EV-36)', async () => {
    const id = await confirmedEvent({ firstDay: '2026-12-01', lastDay: '2026-12-01' });
    expect((await staffView('anna', id)).body.stage).toBe('Initial planning');
    await db.update(schoolEvents).set({ stageId: STAGE.venue }).where(eq(schoolEvents.id, id));
    expect((await staffView('anna', id)).body.stage).toBe('Venue preparation');
    expect(await managerView(id)).toMatchObject({ stageId: STAGE.venue, stage: 'Venue preparation' });
    // Not on the board row (BR-EV-42).
    expect(await itemOf('anna', id)).not.toHaveProperty('stage');
    to('2026-12-02T02:00:00Z');
    expect((await staffView('anna', id)).body).toMatchObject({ phase: 'PAST', stage: 'Completed' });
    expect((await managerView(id)).stage).toBe('Completed');
  });

  it('puts a new event on whichever stage is first in the school’s order (BR-EV-40)', async () => {
    expect((await row(await add())).stageId).toBe(STAGE.initial);
    await db.update(schoolEventStages).set({ sortOrder: -1 }).where(eq(schoolEventStages.id, STAGE.venue));
    try {
      expect((await row(await add({ title: 'Concert' }))).stageId).toBe(STAGE.venue);
    } finally {
      await db.update(schoolEventStages).set({ sortOrder: 3 }).where(eq(schoolEventStages.id, STAGE.venue));
    }
  });
});
