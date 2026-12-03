import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { notifications, schoolEventStages, schoolEvents } from '../../db/schema.js';
import { runEventReminders } from '../../services/schoolEventReminders.service.js';
import { BRANCH, NB } from '../fixtures/staffNotices.js';
import { STAGE } from '../fixtures/schoolEventStages.js';
import {
  API, FORM, NOW, STAFF, add, addMonth, bells, bellsTo, branch, but, call, cancel, confirm, confirmedEvent, edit, fresh, history, ok, postpone, row,
  see, seenBy, setUp, share, sharedEvent, tearDown, to, type Who,
} from './schoolEventsHttp.js';

// Yearly event planning on the server (school-events.md §15: AC-EV-28, 30 to 34, 36; BR-EV-4, 7, 9, 11, 12, 19, 20, 22,
// 23, 28, 33 to 38, 40; ADR 0024), over real HTTP with the clock faked (1 December 2026, 10 AM in Malaysia): an event held
// as a month only, what staff see of a Tentative event ("Date to be confirmed": board, event page, never Home), moving it
// (Changed, unread, no bell), Confirm needing exact dates and a place, no delete / postpone / way back, a Tentative event
// whose month passes unconfirmed (off staff's boards, flagged to managers), clashes, and the stage shown.

const AT_A: Who[] = ['pat', 'anna', 'sam', 'bo', 'oli'];
const AT_B: Who[] = ['hana', 'ben', 'bo', 'lead', 'cus'];
const sorted = (who: Who[]) => [...who].sort();
const boardOf = async (who: Who) => (await call(who, 'GET', '/api/staff-notices')).body as any[];
const eventsOn = async (who: Who) => (await boardOf(who)).filter(i => i.type === 'EVENT');
const itemOf = async (who: Who, id: string) => (await eventsOn(who)).find(i => i.id === id);
const pastOf = async (who: Who) => ((await call(who, 'GET', '/api/staff-notices/past')).body as any[]).filter(i => i.type === 'EVENT');
const unread = async (who: Who) => (await call(who, 'GET', '/api/staff-notices/summary')).body.unread as number;
const staffView = (who: Who, id: string) => call(who, 'GET', `${API}/${id}`);
const managerView = async (id: string) => (await call('pat', 'GET', `${API}/${id}`)).body;
const list = async () => (await call('pat', 'GET', `${API}?view=upcoming`)).body.events as any[];
const comingUp = async (who: Who) => (await call(who, 'GET', `${API}/coming-up`)).body.items as any[];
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
    expect(await managerView(id)).toMatchObject({
      ...asMonth('2027-11'), status: 'PLANNING', stageId: STAGE.initial, stage: 'Initial planning', overdue: false, canShare: true, canConfirm: false,
    });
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
    const check = (q: string) => call('oli', 'GET', `${API}/check?${q}`);
    expect((await check('firstDay=2026-12-20&lastDay=2026-12-20&everyone=true')).body.clashes).toHaveLength(1);
    expect((await check('month=2026-12&everyone=true')).body).toEqual({ audienceCount: STAFF.length, clashes: [] });
    expect(await check('month=2026-12&firstDay=2026-12-20&everyone=true')).toMatchObject({ status: 400, body: { message: 'Choose a month or dates, not both.' } });
    expect(await check('month=2026-13&everyone=true')).toMatchObject({ status: 400, body: { message: 'Choose the month.' } });
  });

  it('answers a stale save of a month-only event with 409 and the event as its month, never its days', async () => {
    const id = await addMonth('2027-11', { title: 'Concert' });
    const { version } = await row(id);
    ok(await edit(id, { title: 'Year-end concert' }, 'oli'));
    const r = await edit(id, { place: 'Gym' }, 'pat', version);
    expect(r.status).toBe(409);
    expect(r.body.event).toMatchObject({ id, title: 'Year-end concert', ...asMonth('2027-11', 'Hall') });
  });
});

describe('School events — a Tentative event, as staff see it', () => {
  it('shares a Planning December event: staff get “Date to be confirmed: Concert, December”, see it on the board as the month with no countdown, unread, never on Home — the manager who shared isn’t told and has seen it (AC-EV-28)', async () => {
    const id = await addMonth('2026-12', { title: 'Concert', place: null, body: 'Rehearsals start soon.' });
    expect(await itemOf('anna', id)).toBeUndefined();
    expect((await staffView('anna', id)).status).toBe(404);
    expect((await share([id])).body).toEqual({ shared: 1 });
    expect(await bells()).toEqual(bellsTo(but(STAFF, 'pat'), 'Date to be confirmed: Concert, December'));
    const [toAnna] = await db.select().from(notifications).where(eq(notifications.userId, NB.anna.userId));
    expect(toAnna.link).toBe(`/teachers/t-anna/notices/events/${id}`);
    expect(await itemOf('anna', id)).toMatchObject({ ...asMonth('2026-12'), type: 'EVENT', status: 'TENTATIVE', phase: 'TENTATIVE', seen: false, changed: false, changedFrom: null });
    expect(await unread('anna')).toBe(1);
    expect(await unread('pat')).toBe(0);
    expect(await seenBy(id)).toEqual(['pat']);
    expect(await comingUp('anna')).toEqual([]);
    const page = await staffView('anna', id);
    expect(page.status).toBe(200);
    expect(page.body).toMatchObject({ ...asMonth('2026-12'), status: 'TENTATIVE', phase: 'TENTATIVE', body: 'Rehearsals start soon.', stage: 'Initial planning', seen: false });
    expect(await row(id)).toMatchObject({ status: 'TENTATIVE', announced: { firstDay: '2026-12-01', lastDay: '2026-12-31', monthOnly: true }, remindedWeekFor: null, remindedDayFor: null });
  });

  it('shows a Tentative event with tentative dates by its days and times, and lets staff mark it seen (BR-EV-35)', async () => {
    const id = await sharedEvent({ title: 'Sports day' });
    expect(await itemOf('anna', id)).toMatchObject({ month: null, firstDay: '2026-12-20', lastDay: '2026-12-20', startMinute: 540, place: 'Hall', status: 'TENTATIVE' });
    await see(id, 'anna');
    expect((await staffView('anna', id)).body).toMatchObject({ seen: true, status: 'TENTATIVE', firstDay: '2026-12-20' });
    expect(await comingUp('anna')).toEqual([]);
  });

  it('never reminds anyone of a Tentative event a week or a day before — however near its tentative date (BR-EV-28, 33)', async () => {
    const id = await sharedEvent({ firstDay: '2026-12-08', lastDay: '2026-12-08' });
    expect(await runEventReminders(new Date('2026-11-30T23:00:00Z'))).toBe(0); // 07:00 on 1 December — 7 days before
    expect(await runEventReminders(new Date('2026-12-06T23:00:00Z'))).toBe(0); // 07:00 on 7 December — the day before
    expect(await bells()).toEqual([]);
    expect(await row(id)).toMatchObject({ remindedWeekFor: null, remindedDayFor: null });
    expect((await history(id)).map(h => h.kind)).not.toContain('REMINDED');
  });
});

describe('School events — moving a Tentative event', () => {
  it('moves “November” to October: Changed “Was November”, unread again for everyone but the manager who moved it, and no bell to anyone (AC-EV-30)', async () => {
    const id = await addMonth('2027-11', { title: 'Concert', place: null });
    expect((await share([id])).status).toBe(200);
    await db.delete(notifications);
    await see(id, ...but(STAFF, 'pat'));
    ok(await edit(id, { month: '2027-10' }));
    expect(await bells()).toEqual([]);
    expect(await seenBy(id)).toEqual(['pat']);
    expect((await staffView('anna', id)).body).toMatchObject({ ...asMonth('2027-10'), seen: false, changedFrom: asMonth('2027-11') });
    expect(await itemOf('ben', id)).toMatchObject({ changed: true, seen: false, changedFrom: asMonth('2027-11') });
    expect((await history(id))[0]).toMatchObject({ kind: 'CHANGED', detail: { dates: { from: { month: '2027-11' }, to: { month: '2027-10' } } } });

    // A title fix: nobody told, no new Changed mark, not unread again.
    await see(id, ...but(STAFF, 'pat'));
    ok(await edit(id, { title: 'Year-end concert' }));
    expect(await bells()).toEqual([]);
    expect(await seenBy(id)).toEqual(sorted(STAFF));
    expect((await staffView('anna', id)).body).toMatchObject({ title: 'Year-end concert', seen: true, changedFrom: asMonth('2027-11') });
    expect((await history(id))[0]).toMatchObject({ kind: 'EDITED', detail: { wording: ['title'] } });
  }, 60_000);

  it('counts a move from a month to dates, a new time or a new place as a change — Changed and unread, never a bell (BR-EV-37)', async () => {
    const id = await addMonth('2027-10', { title: 'Concert', place: null });
    expect((await share([id])).status).toBe(200);
    await db.delete(notifications);
    for (const [label, over] of [
      ['month to dates', { firstDay: '2027-10-01', lastDay: '2027-10-31' }], ['a time', { startMinute: 600 }], ['a place', { place: 'Hall' }],
    ] as const) {
      await see(id, 'anna');
      ok(await edit(id, over));
      expect((await staffView('anna', id)).body.seen, label).toBe(false);
      expect((await history(id))[0].kind, label).toBe('CHANGED');
    }
    expect((await staffView('anna', id)).body).toMatchObject({ month: null, firstDay: '2027-10-01', startMinute: 600, place: 'Hall', changedFrom: { place: null, startMinute: 600 } });
    expect(await bells()).toEqual([]);
  }, 60_000);

  it('claims no reminder when a Tentative event is moved on a reminder’s own day — the reminders start only once it’s confirmed (BR-EV-28, 37)', async () => {
    const id = await sharedEvent({ firstDay: '2026-12-08', lastDay: '2026-12-08' }); // 1 December is 7 days before
    ok(await edit(id, { place: 'Field' }));
    expect(await row(id)).toMatchObject({ remindedWeekFor: null, remindedDayFor: null });
    ok(await confirm(id));
    expect(await row(id)).toMatchObject({ status: 'CONFIRMED', remindedWeekFor: '2026-12-08' });
  });

  it('shows a Tentative event to staff new to its audience, unread and with no bell; staff taken out stop seeing it, untold (AC-EV-30)', async () => {
    const id = await sharedEvent({ audience: branch(BRANCH.A) });
    await see(id, ...but(AT_A, 'pat'));
    expect(await itemOf('ben', id)).toBeUndefined();
    ok(await edit(id, { audience: branch(BRANCH.A, BRANCH.B) }));
    expect(await bells()).toEqual([]);
    expect(await itemOf('ben', id)).toMatchObject({ status: 'TENTATIVE', seen: false });
    expect(await unread('ben')).toBe(1);
    // Those already in it keep it read — an audience change isn't a change of date.
    expect(await seenBy(id)).toEqual(sorted(AT_A));
    ok(await edit(id, { audience: branch(BRANCH.B) }));
    for (const who of ['anna', 'sam'] as const) expect((await staffView(who, id)).status, who).toBe(404);
    expect(await bells()).toEqual([]);
  });
});

describe('School events — confirming needs exact dates and a place', () => {
  it('confirms a Tentative month only once it has dates and a place — then the School event bell, unread, on Home, reminders set, and no Changed mark (AC-EV-31)', async () => {
    const id = await addMonth('2026-12', { title: 'Concert', place: null });
    expect((await share([id])).status).toBe(200);
    expect(await confirm(id)).toMatchObject({ status: 400, body: { message: 'Choose the exact dates to confirm.' } });
    ok(await edit(id, { firstDay: '2026-12-20', lastDay: '2026-12-20' }));
    expect(await confirm(id)).toMatchObject({ status: 400, body: { message: 'Add the place to confirm.' } });
    ok(await edit(id, { place: 'Hall' }));
    expect((await row(id)).status).toBe('TENTATIVE');
    await db.delete(notifications);
    await see(id, 'anna');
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

  it('lets a Confirmed or Postponed event’s place change but never be cleared (AC-EV-31)', async () => {
    const id = await confirmedEvent();
    const KEEP = { status: 400, body: { message: 'A confirmed event keeps a place — change it rather than clear it.' } };
    expect(await edit(id, { place: null })).toMatchObject(KEEP);
    expect(await edit(id, { place: '  ' })).toMatchObject(KEEP);
    ok(await edit(id, { place: 'Field' }));
    ok(await postpone(id));
    expect(await edit(id, { place: null })).toMatchObject(KEEP);
    expect((await row(id)).place).toBe('Field');
  });
});

describe('School events — a Tentative event can’t be deleted, postponed or taken back', () => {
  it('refuses Delete with “Cancel it instead”, Postpone and a change of status to Planning — and cancels with a reason: Cancelled bell, on the board until the day ends, then in Past notices (AC-EV-32)', async () => {
    const id = await sharedEvent();
    expect(await managerView(id)).toMatchObject({ status: 'TENTATIVE', canDelete: false, canPostpone: false, canShare: false, canCancel: true, canConfirm: true, canEdit: true });
    expect(await call('pat', 'DELETE', `${API}/${id}`)).toMatchObject({ status: 409, body: { message: 'Cancel it instead.' } });
    expect(await postpone(id)).toMatchObject({ status: 400, body: { message: 'Its date isn’t fixed yet — move it instead.' } });
    const { version } = await row(id);
    expect((await call('pat', 'PATCH', `${API}/${id}`, { ...FORM, status: 'PLANNING', version })).status).toBe(400);
    expect(await row(id)).toMatchObject({ status: 'TENTATIVE', version });
    expect(await bells()).toEqual([]);

    ok(await cancel(id, 'Hall booked'));
    expect(await bells()).toEqual(bellsTo(but(STAFF, 'pat'), 'Cancelled: Sports day'));
    expect(await row(id)).toMatchObject({ status: 'CANCELLED', boardUntil: '2026-12-01' });
    expect(await itemOf('anna', id)).toMatchObject({ status: 'CANCELLED', phase: 'CANCELLED', reason: 'Hall booked', seen: false });
    // A cancelled event shows no stage; its last stage is in the history.
    expect((await staffView('anna', id)).body.stage).toBeNull();
    expect((await managerView(id)).stage).toBeNull();
    expect((await history(id))[0]).toMatchObject({ kind: 'CANCELLED', detail: { reason: 'Hall booked', stage: 'Initial planning' } });
    to('2026-12-01T15:59:00Z'); // 11:59 PM
    expect(await itemOf('anna', id)).toBeDefined();
    to('2026-12-01T16:00:00Z'); // midnight — 2 December
    expect(await itemOf('anna', id)).toBeUndefined();
    expect((await pastOf('anna')).find(i => i.id === id)).toMatchObject({ status: 'CANCELLED', endedOn: '2026-12-01' });
  }, 60_000);
});

describe('School events — a Tentative event not confirmed in time', () => {
  /** Shared on 20 November: “Concert”, held as November 2026, and “Fair”, tentatively 20 to 21 November; plus a Planning and a Confirmed one in December. */
  async function novemberPlan() {
    to('2026-11-20T02:00:00Z');
    const concert = await addMonth('2026-11', { title: 'Concert', place: null });
    const fair = await add({ title: 'Fair', firstDay: '2026-11-20', lastDay: '2026-11-21' });
    expect((await share([concert, fair])).status).toBe(200);
    const plan = await add({ title: 'Plan', firstDay: '2026-12-05', lastDay: '2026-12-05' });
    const sports = await confirmedEvent({ title: 'Sports day' });
    await db.delete(notifications);
    return { concert, fair, plan, sports };
  }
  const titles = async (who: Who) => (await eventsOn(who)).map(i => i.title).sort();

  it('takes a Tentative November off staff boards on 1 December, and tentative 20–21 November on the 22nd — not into Past notices, no bell — and flags both to managers first (AC-EV-33)', async () => {
    const { concert, fair } = await novemberPlan();
    to('2026-11-21T02:00:00Z');
    expect(await titles('anna')).toEqual(['Concert', 'Fair', 'Sports day']);
    to('2026-11-22T02:00:00Z');
    expect(await titles('anna')).toEqual(['Concert', 'Sports day']);
    to('2026-11-30T15:59:00Z'); // 11:59 PM on 30 November
    expect(await titles('anna')).toEqual(['Concert', 'Sports day']);
    to(NOW);
    expect(await titles('anna')).toEqual(['Sports day']);
    expect(await pastOf('anna')).toEqual([]);
    for (const id of [concert, fair]) {
      expect((await staffView('anna', id)).status).toBe(404);
      expect((await call('anna', 'POST', `${API}/${id}/seen`, { version: (await row(id)).version })).status).toBe(404);
    }
    expect(await bells()).toEqual([]);
    expect((await list()).map(e => [e.title, e.overdue])).toEqual([['Concert', true], ['Fair', true], ['Plan', false], ['Sports day', false]]);
    expect(await managerView(concert)).toMatchObject({ status: 'TENTATIVE', phase: 'OVERDUE', overdue: true, canCancel: true, canEdit: true });
    expect((await row(concert)).status).toBe('TENTATIVE');
  }, 60_000);

  it('puts an overdue event moved to January 2027 back on staff boards — Changed “Was November”, unread, no bell — and cancels the other with the Cancelled bell, shown to the end of that day (AC-EV-33)', async () => {
    const { concert, fair } = await novemberPlan();
    to(NOW);
    ok(await edit(concert, { month: '2027-01' }));
    expect(await itemOf('anna', concert)).toMatchObject({ ...asMonth('2027-01'), status: 'TENTATIVE', changed: true, changedFrom: asMonth('2026-11'), seen: false });
    expect(await bells()).toEqual([]);
    expect((await list()).find(e => e.id === concert)).toMatchObject({ overdue: false });

    ok(await cancel(fair, 'Not this year'));
    expect(await bells()).toEqual(bellsTo(but(STAFF, 'pat'), 'Cancelled: Fair'));
    expect(await itemOf('anna', fair)).toMatchObject({ status: 'CANCELLED', reason: 'Not this year' });
    to('2026-12-02T02:00:00Z');
    expect(await itemOf('anna', fair)).toBeUndefined();
    expect((await pastOf('anna')).map(i => i.title)).toEqual(['Fair']);
  }, 60_000);
});

describe('School events — clashes with Tentative and month-only events', () => {
  it('names a Tentative event on 14 December for Everyone and a Planning one that day for Branch A as clashing, both ways — and a December-only event clashes with nothing (AC-EV-34)', async () => {
    const tentative = await sharedEvent({ title: 'Tentative 14th', firstDay: '2026-12-14', lastDay: '2026-12-14' });
    const planning = await add({ title: 'Planning 14th', firstDay: '2026-12-14', lastDay: '2026-12-14', audience: branch(BRANCH.A) });
    const december = await addMonth('2026-12', { title: 'December only' });
    expect((await share([december])).status).toBe(200);
    const marks = async () => Object.fromEntries((await list()).map(e => [e.title, e.clashes.map((c: any) => c.title)]));
    expect(await marks()).toEqual({ 'December only': [], 'Tentative 14th': ['Planning 14th'], 'Planning 14th': ['Tentative 14th'] });
    expect((await managerView(planning)).clashes.map((c: any) => c.id)).toEqual([tentative]);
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
