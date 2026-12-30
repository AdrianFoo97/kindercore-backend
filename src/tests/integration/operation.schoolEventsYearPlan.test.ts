import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { notifications, schoolEvents, teachers } from '../../db/schema.js';
import { BRANCH, NB } from '../fixtures/staffNotices.js';
import { STAGE } from '../fixtures/schoolEventStages.js';
import {
  API, FORM, add, addMonth, bells, branch, call, cancel, confirm, confirmedEvent, edit, fresh, history, ok, row, see, setUp,
  tearDown, to, type Who,
} from './schoolEventsHttp.js';

// The year plan (school-events.md BR-EV-43, 45, 46; AC-EV-38 to 40; ADR 0024), over real HTTP with the clock faked: the
// managers' Year view (every status filed by month — a moved event under its new month, a month-only event under its month),
// Copy plan (which start ticked, the copies as Planning month-only events a year on, nobody told, copying again allowed),
// managers' notes (any status, their own save guarded by the time they were last saved, history without the text) — and
// a sweep proving the notes never reach anything a staff member's app is sent.

const yearView = async (year: number | string) => call('pat', 'GET', `${API}?view=year&year=${year}`);
const copyList = async (year: number) => (await call('pat', 'GET', `${API}/copy-plan?year=${year}`)).body;
const copy = (year: number, ids: string[], who: Who = 'pat') => call(who, 'POST', `${API}/copy-plan`, { year, ids });
const saveNotes = (id: string, notes: string, notesUpdatedAt: string | null, who: Who = 'pat') => call(who, 'PUT', `${API}/${id}/notes`, { notes, notesUpdatedAt });
const managerView = async (id: string) => (await call('pat', 'GET', `${API}/${id}`)).body;
const copiesOf = async (id: string) => db.select().from(schoolEvents).where(eq(schoolEvents.copiedFromId, id));

beforeAll(setUp, 120_000);
beforeEach(fresh);
afterEach(() => { vi.useRealTimers(); });
afterAll(tearDown);

describe('School events — the year view', () => {
  it('files 2027’s events by month — Confirmed 12 December, Planning March, Planning 20 June, Cancelled July, a Confirmed one moved from May under August — each with its status and stage (AC-EV-38)', async () => {
    to('2026-12-03T02:00:00Z');
    await confirmedEvent({ title: 'Concert', firstDay: '2027-12-12', lastDay: '2027-12-12' });
    await addMonth('2027-03', { title: 'Sports day', place: null });
    await add({ title: 'Open day', firstDay: '2027-06-20', lastDay: '2027-06-20' });
    const may = await confirmedEvent({ title: 'Fair', firstDay: '2027-05-15', lastDay: '2027-05-15' });
    ok(await edit(may, { firstDay: '2027-08-01', lastDay: '2027-08-01' })); // a new date: still Confirmed, filed under its new month
    ok(await cancel(await confirmedEvent({ title: 'Trip', firstDay: '2027-07-10', lastDay: '2027-07-10' }), 'Bus'));
    // Across the year end: it belongs to the year of its first day. Not in 2027: one in 2026, one in 2028.
    await add({ title: 'New year camp', firstDay: '2027-12-30', lastDay: '2028-01-02' });
    await add({ title: 'This year', firstDay: '2026-12-20', lastDay: '2026-12-20' });
    await add({ title: 'Next year', firstDay: '2028-01-05', lastDay: '2028-01-05' });
    const r = await yearView(2027);
    expect(r.status).toBe(200);
    expect(r.body.events.map((e: any) => [e.filedMonth, e.title, e.status, e.stage])).toEqual([
      ['2027-03', 'Sports day', 'PLANNING', 'Initial planning'],
      ['2027-06', 'Open day', 'PLANNING', 'Initial planning'],
      ['2027-07', 'Trip', 'CANCELLED', null],
      ['2027-08', 'Fair', 'CONFIRMED', 'Initial planning'],
      ['2027-12', 'Concert', 'CONFIRMED', 'Initial planning'],
      ['2027-12', 'New year camp', 'PLANNING', 'Initial planning'],
    ]);
    const sports = r.body.events[0];
    expect(sports).toMatchObject({ month: '2027-03', firstDay: null, lastDay: null, overdue: false, stageId: STAGE.initial, stagePosition: { at: 1, of: 4 }, inCharge: null, clashes: [] });
    expect(r.body.events[2]).toMatchObject({ title: 'Trip', month: null, stagePosition: null });
    expect((await yearView(2026)).body.events.map((e: any) => e.title)).toEqual(['This year']);
  }, 60_000);

  it('refuses a year that isn’t one between 2000 and 2100', async () => {
    for (const year of ['1999', '2101', 'abc', '2026.5', '']) expect(await yearView(year), year).toMatchObject({ status: 400, body: { message: 'Choose the year.' } });
    expect((await yearView(2000)).status).toBe(200);
    expect((await yearView(2100)).status).toBe(200);
  });

  it('flags a Planning month not confirmed in time in its month, names the person in charge (and whether they’ve left), and never sends the text or notes in any list (BR-EV-31, 38, 43, 46)', async () => {
    to('2026-11-20T02:00:00Z');
    const november = await addMonth('2026-11', { title: 'Concert', inChargeTeacherId: 't-sam' });
    to('2026-12-03T02:00:00Z');
    expect((await saveNotes(november, 'Book the hall early.', null)).status).toBe(200);
    await db.update(teachers).set({ resignedAt: new Date('2026-12-01T00:00:00Z') }).where(eq(teachers.id, NB.sam.teacherId));
    const [row2026] = (await yearView(2026)).body.events;
    expect(row2026).toMatchObject({ status: 'PLANNING', filedMonth: '2026-11', month: '2026-11', overdue: true, phase: 'PLANNING', inCharge: { id: 't-sam', name: 'Sam Support', left: true } });
    for (const view of ['view=upcoming', 'view=past', 'view=year&year=2026']) {
      const rows = (await call('pat', 'GET', `${API}?${view}`)).body.events as any[];
      for (const e of rows) {
        expect(e, view).not.toHaveProperty('notes');
        expect(e, view).not.toHaveProperty('body');
      }
    }
  }, 60_000);
});

describe('School events — copying last year’s plan', () => {
  /**
   * 2026's plan, as on 3 December 2026 (AC-EV-39): a Completed Concert 12–13 Nov with notes (Sam in charge), a Confirmed
   * “Sports day” on 20 December for Branch A, a Planning “Prize day” held as October, a Cancelled “Open day”.
   */
  async function plan2026() {
    to('2026-02-10T02:00:00Z');
    const prizeDay = await addMonth('2026-10', { title: 'Prize day', place: null });
    to('2026-11-01T02:00:00Z');
    const concert = await add({ title: 'Concert', firstDay: '2026-11-12', lastDay: '2026-11-13', place: 'Hall', inChargeTeacherId: 't-sam' });
    ok(await confirm(concert));
    const r = await saveNotes(concert, 'Next year: more chairs.', null);
    expect(r.status).toBe(200);
    const sports = await confirmedEvent({ title: 'Sports day', firstDay: '2026-12-20', lastDay: '2026-12-20', place: 'Field', audience: branch(BRANCH.A) });
    const openDay = await confirmedEvent({ title: 'Open day', firstDay: '2026-11-20', lastDay: '2026-11-20' });
    ok(await cancel(openDay, 'Haze'));
    to('2026-12-03T02:00:00Z');
    await db.delete(notifications);
    return { sports, concert, openDay, prizeDay };
  }

  it('ticks the Completed Concert and the Confirmed Sports day but not the Planning Prize day or the Cancelled Open day, and copies them into November and December 2027 as Planning months on the first stage — same audience, place and notes, nobody told (AC-EV-39)', async () => {
    const { sports, concert, openDay, prizeDay } = await plan2026();
    const list = await copyList(2026);
    expect(list).toMatchObject({ year: 2026, intoYear: 2027 });
    expect(list.events.map((e: any) => [e.title, e.filedMonth, e.intoMonth, e.ticked, e.copied])).toEqual([
      ['Prize day', '2026-10', '2027-10', false, false], ['Concert', '2026-11', '2027-11', true, false], ['Open day', '2026-11', '2027-11', false, false],
      ['Sports day', '2026-12', '2027-12', true, false],
    ]);
    expect(list.events.find((e: any) => e.id === concert)).toMatchObject({ status: 'CONFIRMED', phase: 'PAST' });
    const before = [await row(concert), await row(sports), await row(openDay), await row(prizeDay)];
    expect(await copy(2026, [concert, sports])).toMatchObject({ status: 201, body: { copied: 2 } });
    const [concertCopy] = await copiesOf(concert);
    const [sportsCopy] = await copiesOf(sports);
    expect(concertCopy).toMatchObject({
      status: 'PLANNING', title: 'Concert', monthOnly: true, firstDay: '2027-11-01', lastDay: '2027-11-30', startMinute: null, endMinute: null,
      place: 'Hall', audienceEveryone: true, notes: 'Next year: more chairs.', stageId: STAGE.initial, inChargeTeacherId: 't-sam', version: 1,
    });
    expect(sportsCopy).toMatchObject({ status: 'PLANNING', monthOnly: true, firstDay: '2027-12-01', lastDay: '2027-12-31', audienceBranchIds: [BRANCH.A], place: 'Field', stageId: STAGE.initial });
    expect((await history(concertCopy.id)).map(h => [h.kind, h.detail])).toEqual([['COPIED', { from: 'Concert', fromMonth: '2026-11' }]]);
    expect(await bells()).toEqual([]);
    expect([await row(concert), await row(sports), await row(openDay), await row(prizeDay)]).toEqual(before);
    expect((await managerView(concertCopy.id))).toMatchObject({ month: '2027-11', status: 'PLANNING', notes: 'Next year: more chairs.' });

    // Opened again: both marked copied and unticked. Ticking one again makes a second copy (allowed).
    const again = await copyList(2026);
    expect(again.events.map((e: any) => [e.title, e.ticked, e.copied])).toEqual([['Prize day', false, false], ['Concert', false, true], ['Open day', false, false], ['Sports day', false, true]]);
    expect(await copy(2026, [concert])).toMatchObject({ status: 201, body: { copied: 1 } });
    expect(await copiesOf(concert)).toHaveLength(2);
  }, 60_000);

  it('leaves out a person in charge who has left — flagged on the list and in the copy’s history (AC-EV-39)', async () => {
    const { concert } = await plan2026();
    await db.update(teachers).set({ resignedAt: new Date('2026-12-01T00:00:00Z') }).where(eq(teachers.id, NB.sam.teacherId));
    expect((await copyList(2026)).events.find((e: any) => e.id === concert)).toMatchObject({ inChargeLeft: 'Sam Support' });
    expect((await copy(2026, [concert])).status).toBe(201);
    const [c] = await copiesOf(concert);
    expect(c.inChargeTeacherId).toBeNull();
    expect((await history(c.id))[0].detail).toEqual({ from: 'Concert', fromMonth: '2026-11', inChargeLeft: true });
  }, 60_000);

  it('makes a copy even when its month is already past — flagged “not confirmed in time” until it’s moved (BR-EV-45)', async () => {
    to('2025-01-10T02:00:00Z');
    const january = await add({ title: 'New year party', firstDay: '2025-01-20', lastDay: '2025-01-20' });
    ok(await confirm(january));
    to('2026-12-03T02:00:00Z');
    expect((await copy(2025, [january])).status).toBe(201);
    const [c] = await copiesOf(january);
    expect(c).toMatchObject({ firstDay: '2026-01-01', monthOnly: true, status: 'PLANNING' });
    expect((await call('pat', 'GET', `${API}?view=upcoming`)).body.events.find((e: any) => e.id === c.id)).toMatchObject({ overdue: true });
  });

  it('copies all or nothing — refusing an event deleted meanwhile (404) or one no longer in that year (400), the same event twice, none, or a stray field — and refuses staff (AC-EV-39)', async () => {
    const { concert, sports } = await plan2026();
    const later = await add({ title: 'Later', firstDay: '2027-02-02', lastDay: '2027-02-02' });
    const count = async () => (await db.select().from(schoolEvents)).length;
    const n = await count();
    expect(await copy(2026, [concert, 'no-such-event'])).toMatchObject({ status: 404, body: { message: 'One of the events was deleted meanwhile. Check the plan again.' } });
    expect(await copy(2026, [concert, later])).toMatchObject({ status: 400, body: { message: 'Later isn’t in the 2026 plan any more. Check the plan again.' } });
    expect((await copy(2026, [concert, concert])).status).toBe(400);
    expect((await copy(2026, [])).status).toBe(400);
    expect((await copy(1999, [concert])).status).toBe(400);
    expect((await call('pat', 'POST', `${API}/copy-plan`, { year: 2026, ids: [sports], into: 2028 })).status).toBe(400);
    expect((await copy(2026, [concert], 'anna')).status).toBe(403);
    expect((await call('anna', 'GET', `${API}/copy-plan?year=2026`)).status).toBe(403);
    expect(await count()).toBe(n);
    expect(await call('pat', 'GET', `${API}/copy-plan?year=nope`)).toMatchObject({ status: 400, body: { message: 'Choose the year.' } });
  }, 60_000);
});

describe('School events — managers’ notes', () => {
  it('lets managers keep notes on an event in any status — a past one included — each save starting from the last one’s time; the history says “notes changed” without the text (AC-EV-40)', async () => {
    to('2026-11-25T02:00:00Z');
    const id = await confirmedEvent({ firstDay: '2026-11-28', lastDay: '2026-11-28' });
    to('2026-12-03T02:00:00Z');
    const { version } = await row(id);
    const first = await saveNotes(id, 'Too few chairs.', null);
    expect(first).toMatchObject({ status: 200, body: { notesUpdatedByName: 'Pat Principal' } });
    expect(await managerView(id)).toMatchObject({ phase: 'PAST', notes: 'Too few chairs.', notesUpdatedAt: first.body.notesUpdatedAt, notesUpdatedByName: 'Pat Principal' });
    const second = await saveNotes(id, 'Too few chairs. Book 200.', first.body.notesUpdatedAt, 'oli');
    expect(second).toMatchObject({ status: 200, body: { notesUpdatedByName: 'Oli Operations' } });
    // Saving the same words again from the latest time changes nothing.
    expect((await saveNotes(id, 'Too few chairs. Book 200.', second.body.notesUpdatedAt)).status).toBe(200);
    const notesLines = (await history(id)).filter(h => h.kind === 'NOTES_CHANGED');
    expect(notesLines.map(h => [h.byName, h.detail])).toEqual([['Oli Operations', null], ['Pat Principal', null]]);
    expect(JSON.stringify(await history(id))).not.toContain('chairs');
    // Notes aren't part of the event's version — an open edit isn't made stale by them.
    expect((await row(id)).version).toBe(version);
    const cancelled = await confirmedEvent({ title: 'Cancelled' });
    ok(await cancel(cancelled, 'Rain'));
    expect((await saveNotes(cancelled, 'Next time: a rain plan.', null)).status).toBe(200);
  });

  it('refuses a save started from older notes with 409 and the notes as they are now, notes over 5,000 characters, notes from staff, and notes sent with a new event (AC-EV-40)', async () => {
    const id = await add();
    const first = await saveNotes(id, 'Ask the parents’ committee.', null);
    expect(first.status).toBe(200);
    expect(await saveNotes(id, 'Something else.', null)).toMatchObject({
      status: 409, body: { message: 'Pat Principal changed the notes meanwhile.', notes: 'Ask the parents’ committee.', notesUpdatedAt: first.body.notesUpdatedAt, notesUpdatedByName: 'Pat Principal' },
    });
    expect(await saveNotes(id, 'x'.repeat(5001), first.body.notesUpdatedAt)).toMatchObject({ status: 400, body: { message: 'Keep the notes to 5,000 characters (now 5,001).' } });
    expect((await saveNotes(id, 'x'.repeat(5000), first.body.notesUpdatedAt)).status).toBe(200);
    expect((await saveNotes(id, 'Mine.', null, 'anna')).status).toBe(403);
    expect((await saveNotes('no-such-event', 'x', null)).status).toBe(404);
    expect((await call('pat', 'POST', API, { ...FORM, notes: 'Sneaked in.' })).status).toBe(400);
  });

  it('deletes a Planning event’s notes with it (AC-EV-40)', async () => {
    const id = await add();
    expect((await saveNotes(id, 'Draft notes.', null)).status).toBe(200);
    ok(await call('pat', 'DELETE', `${API}/${id}`));
    expect(await row(id)).toBeUndefined();
    expect((await db.select().from(schoolEvents)).some(e => e.notes === 'Draft notes.')).toBe(false);
  });
});

describe('School events — managers’ notes never reach staff', () => {
  const MARKER = 'NOTES-LEAK-MARKER-7f3a';

  it('never sends the notes in the board, Past notices, the unread count, the pinned Upcoming events, an event page, a bell or a manager’s own staff view — the person in charge included, for every status and a copied event confirmed later (AC-EV-40)', async () => {
    const notes = async (id: string) => expect((await saveNotes(id, `${MARKER} for ${id}`, (await managerView(id)).notesUpdatedAt ?? null)).status).toBe(200);
    // A past Confirmed event, and a 2025 plan to copy from.
    to('2025-03-01T02:00:00Z');
    const old = await add({ title: 'Old fair', firstDay: '2025-03-10', lastDay: '2025-03-10', inChargeTeacherId: 't-anna' });
    await notes(old);
    ok(await confirm(old));
    to('2026-11-25T02:00:00Z');
    const ended = await add({ title: 'Ended', firstDay: '2026-11-28', lastDay: '2026-11-28', inChargeTeacherId: 't-anna' });
    await notes(ended);
    ok(await confirm(ended));
    to('2026-12-01T02:00:00Z');
    // Notes set before each step that tells staff, so a bell could carry them.
    const planningMonth = await addMonth('2027-11', { title: 'Concert', inChargeTeacherId: 't-anna' });
    const confirmed = await add({ title: 'Sports day', inChargeTeacherId: 't-anna' });
    const moved = await add({ title: 'Picnic', firstDay: '2026-12-05', lastDay: '2026-12-05' });
    const cancelled = await add({ title: 'Trip', firstDay: '2026-12-06', lastDay: '2026-12-06' });
    const planning = await add({ title: 'Plan', inChargeTeacherId: 't-anna' });
    for (const id of [planningMonth, confirmed, moved, cancelled, planning]) await notes(id);
    for (const id of [confirmed, moved, cancelled]) ok(await confirm(id));
    ok(await edit(confirmed, { place: 'Field' }));
    ok(await edit(moved, { firstDay: '2026-12-09', lastDay: '2026-12-09' })); // a new date: the Changed bell
    ok(await cancel(cancelled, 'Bus'));
    // Copied from 2025 (notes come with it), then given dates and confirmed.
    expect((await copy(2025, [old])).status).toBe(201);
    const [copied] = await copiesOf(old);
    expect(copied.notes).toContain(MARKER);
    ok(await edit(copied.id, { firstDay: '2026-12-21', lastDay: '2026-12-21' }));
    ok(await confirm(copied.id));
    await see(confirmed, 'anna');

    const events = [confirmed, moved, cancelled, ended, copied.id];
    const sent: string[] = [];
    const get = async (who: Who, path: string, status = 200) => { const r = await call(who, 'GET', path); expect(r.status, `${who} ${path}`).toBe(status); sent.push(JSON.stringify(r.body)); return r.body; };
    const board = (await get('anna', '/api/staff-notices') as any[]).filter(i => i.type === 'EVENT');
    expect(board.map(i => i.id).sort()).toEqual([confirmed, moved, cancelled, copied.id].sort());
    expect((await get('anna', '/api/staff-notices/past') as any[]).some(i => i.id === ended)).toBe(true);
    await get('anna', '/api/staff-notices/summary');
    // The board's Upcoming events (Home's Coming up is gone): the 2 nearest, from the same answer.
    expect(board.filter(i => i.pinned).map(i => i.id)).toEqual([moved, confirmed]);
    for (const id of events) {
      await get('anna', `${API}/${id}`);
      await get('pat', `${API}/${id}?view=staff`);
      await get('oli', `${API}/${id}?view=staff`);
    }
    // Planning events are managers only: staff, and managers' own staff view, get “not available” — with no notes either.
    for (const id of [planningMonth, planning]) {
      await get('anna', `${API}/${id}`, 404);
      await get('pat', `${API}/${id}?view=staff`, 404);
    }
    await get('anna', '/api/notifications');
    // …which holds the bells sent: confirmed, changed, cancelled.
    expect((await db.select().from(notifications).where(eq(notifications.userId, NB.anna.userId))).length).toBeGreaterThanOrEqual(5);
    // The person in charge's page offers the stage — still no notes.
    expect((await call('anna', 'GET', `${API}/${confirmed}`)).body.canMoveStage).toBe(true);
    const leaks = sent.filter(s => s.includes(MARKER));
    expect(leaks).toEqual([]);
    // The sweep can see a leak: the managers' own view carries the notes.
    expect(JSON.stringify(await managerView(confirmed))).toContain(MARKER);
    expect(await call('anna', 'GET', `${API}/${planning}`)).toMatchObject({ status: 404 });
  }, 60_000);
});
