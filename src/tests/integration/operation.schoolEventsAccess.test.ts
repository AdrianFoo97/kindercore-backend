import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { STAGE } from '../fixtures/schoolEventStages.js';
import {
  API, add, addMonth, bells, call, cancel, confirm, confirmedEvent, edit, fresh, history, ok, row, setUp, tearDown, type Who,
} from './schoolEventsHttp.js';

// Planning and tracking school events (school-events.md §15.2: BR-EV-48 to 52, 56, AC-EV-46 to 52; ADR 0026), over real
// HTTP with the clock faked (1 December 2026). "Plan school events" includes "Track upcoming school events"; someone who may
// only track (the Supervisor and Operations Manager roles, or a school-made role with Track alone) sees Confirmed, Completed
// and cancelled events — lists, the event, its history, notes and stage — and never a Planning event: not in a list, a clash
// mark, by its address, its history, its notes or a stage move. They can't add, change, confirm, cancel or delete.

const NOT_AVAILABLE = { status: 404, body: { message: 'This event isn’t available.' } };
const TRACKERS: Who[] = ['tracker', 'sam', 'oli'];
const list = async (who: Who, view = 'upcoming') => (await call(who, 'GET', `${API}?view=${view}`)).body.events as any[];
const view = async (who: Who, id: string) => call(who, 'GET', `${API}/${id}`);
const saveNotes = (who: Who, id: string, notes: string, notesUpdatedAt: string | null) => call(who, 'PUT', `${API}/${id}/notes`, { notes, notesUpdatedAt });

beforeAll(setUp, 120_000);
beforeEach(fresh);
afterEach(() => { vi.useRealTimers(); });
afterAll(tearDown);

describe('School events — who plans and who tracks', () => {
  it('lets a school-made role with only “Plan school events” plan and track — the year’s plan, adding, confirming and moving a stage (AC-EV-47, BR-EV-49)', async () => {
    expect((await call('planner', 'GET', `${API}?view=year&year=2026`)).status).toBe(200);
    expect((await call('planner', 'GET', API)).status).toBe(200);
    const id = await add({ title: 'Concert' }, 'planner');
    ok(await confirm(id, 'planner'));
    ok(await call('planner', 'POST', `${API}/${id}/stage`, { stageId: STAGE.program }));
    expect(await row(id)).toMatchObject({ status: 'CONFIRMED', stageId: STAGE.program });
  });

  it('lets a role with only “Track upcoming school events” see the list but not the year’s plan, the form check, the staff picker or Copy plan, and refuses every change (AC-EV-47, AC-EV-46)', async () => {
    const plan = await add({ title: 'Plan' });
    const shown = await confirmedEvent({ title: 'Concert' });
    for (const who of TRACKERS) {
      expect((await call(who, 'GET', API)).status, who).toBe(200);
      expect(await call(who, 'GET', `${API}?view=year&year=2026`), who).toMatchObject({ status: 403, body: { message: 'Only planners see the year’s plan.' } });
      for (const path of [`${API}/check?everyone=true`, `${API}/staff`, `${API}/copy-plan?year=2026`]) expect((await call(who, 'GET', path)).status, `${who} ${path}`).toBe(403);
      expect((await call(who, 'POST', API, { title: 'x' })).status, who).toBe(403);
      expect((await edit(shown, { title: 'Concert (hall)' }, who)).status, who).toBe(403);
      expect((await confirm(plan, who)).status, who).toBe(403);
      expect((await cancel(shown, 'Rain', who)).status, who).toBe(403);
      expect((await call(who, 'DELETE', `${API}/${plan}`)).status, who).toBe(403);
      expect((await call(who, 'POST', `${API}/copy-plan`, { year: 2026, ids: [shown] })).status, who).toBe(403);
    }
    expect(await row(shown)).toMatchObject({ title: 'Concert', status: 'CONFIRMED', version: 2 });
    expect(await row(plan)).toMatchObject({ status: 'PLANNING', version: 1 });
    expect(await bells()).toEqual([]);
  }, 60_000);

  it('lets someone who only tracks move a Confirmed event’s stage — no bell, recorded with who — and shows them its page with no Edit, Confirm, Cancel or Delete (AC-EV-49)', async () => {
    const id = await confirmedEvent({ title: 'Concert' });
    await call('pat', 'POST', `${API}/${id}/stage`, { stageId: STAGE.program });
    ok(await call('tracker', 'POST', `${API}/${id}/stage`, { stageId: STAGE.students }));
    expect((await row(id)).stageId).toBe(STAGE.students);
    expect(await bells()).toEqual([]);
    expect((await history(id))[0]).toMatchObject({ kind: 'STAGE', byName: 'Theo Tracker', detail: { from: 'Program design', to: 'Student preparation & material readiness' } });
    const page = await view('tracker', id);
    expect(page.status).toBe(200);
    expect(page.body).toMatchObject({ id, title: 'Concert', status: 'CONFIRMED', canEdit: false, canConfirm: false, canCancel: false, canDelete: false });
    // The same event for a planner offers Edit and Cancel.
    expect((await view('pat', id)).body).toMatchObject({ canEdit: true, canCancel: true });
  });
});

describe('School events — the role editor’s catalog', () => {
  it('tells the role editor that “Plan school events” includes “Track upcoming school events” — admins only (ADR 0026)', async () => {
    const r = await call('admin', 'GET', '/api/auth-roles/catalog');
    expect(r.status).toBe(200);
    expect(r.body.functionIncludes).toEqual({ OPERATION_EVENTS_MANAGE: ['OPERATION_EVENTS_TRACK'] });
    expect(r.body.functions.map((f: any) => f.key)).toEqual(expect.arrayContaining(['OPERATION_EVENTS_MANAGE', 'OPERATION_EVENTS_TRACK']));
    expect((await call('pat', 'GET', '/api/auth-roles/catalog')).status).toBe(403);
  });
});

describe('School events — Planning events stay with planners', () => {
  it('keeps a Planning “Concert” held as November 2027 from someone who only tracks — not in a list, and its address, history, notes and stage answer “not available” without its title (AC-EV-50, BR-EV-52)', async () => {
    const concert = await addMonth('2027-11', { title: 'Concert' });
    const notes = await saveNotes('pat', concert, 'Book the hall.', null);
    expect(notes.status).toBe(200);
    for (const who of TRACKERS) {
      for (const v of ['upcoming', 'past']) expect((await list(who, v)).map(e => e.id), `${who} ${v}`).not.toContain(concert);
      const page = await view(who, concert);
      expect(page, who).toMatchObject(NOT_AVAILABLE);
      expect(JSON.stringify(page.body), who).not.toContain('Concert');
      expect(await call(who, 'GET', `${API}/${concert}/history`), who).toMatchObject(NOT_AVAILABLE);
      // Refused before the notes' own "changed meanwhile" check — so the notes never come back.
      const r = await saveNotes(who, concert, 'Mine.', null);
      expect(r, who).toMatchObject(NOT_AVAILABLE);
      expect(JSON.stringify(r.body), who).not.toContain('Book the hall');
      expect(await call(who, 'POST', `${API}/${concert}/stage`, { stageId: STAGE.venue }), who).toMatchObject(NOT_AVAILABLE);
    }
    expect(await row(concert)).toMatchObject({ notes: 'Book the hall.', stageId: STAGE.initial });
    // Planners see it.
    expect((await list('pat')).map(e => e.id)).toContain(concert);
    expect((await list('planner')).map(e => e.id)).toContain(concert);
  }, 60_000);

  it('marks a Confirmed event clashing with a Planning one on the same day for the planner, not for the tracker — two Confirmed ones clash for both (AC-EV-50, BR-EV-12)', async () => {
    const fair = await confirmedEvent({ title: 'Fair', firstDay: '2026-12-14', lastDay: '2026-12-14' });
    await add({ title: 'Plan', firstDay: '2026-12-14', lastDay: '2026-12-14' });
    const marks = async (who: Who) => Object.fromEntries((await list(who)).map(e => [e.title, e.clashes.map((c: any) => c.title)]));
    expect((await marks('pat')).Fair).toEqual(['Plan']);
    expect(await marks('tracker')).toEqual({ Fair: [] });
    expect((await view('tracker', fair)).body.clashes).toEqual([]);
    await confirmedEvent({ title: 'Book fair', firstDay: '2026-12-14', lastDay: '2026-12-14' });
    expect(await marks('tracker')).toEqual({ Fair: ['Book fair'], 'Book fair': ['Fair'] });
  });

  it('shows the tracker “Concert” once the planner confirms it — on the list with its whole history, the planning steps included (AC-EV-50, BR-EV-52)', async () => {
    const concert = await addMonth('2026-12', { title: 'Concert', place: null });
    ok(await edit(concert, { firstDay: '2026-12-20', lastDay: '2026-12-20', place: 'Hall' }));
    expect((await list('tracker')).map(e => e.id)).not.toContain(concert);
    ok(await confirm(concert));
    expect((await list('tracker')).map(e => e.id)).toContain(concert);
    const r = await call('tracker', 'GET', `${API}/${concert}/history`);
    expect(r.status).toBe(200);
    expect(r.body.events.map((h: any) => h.kind)).toEqual(['CONFIRMED', 'EDITED', 'ADDED']);
  });
});

describe('School events — what tracking reads and keeps', () => {
  it('shows someone who only tracks Past and cancelled with each outcome and reason, and lets them read and change the notes — the history saying “notes changed” (AC-EV-51)', async () => {
    const trip = await confirmedEvent({ title: 'Trip', firstDay: '2026-12-10', lastDay: '2026-12-10' });
    ok(await cancel(trip, 'Bus broke down'));
    expect((await list('tracker', 'past')).find(e => e.id === trip)).toMatchObject({ status: 'CANCELLED', title: 'Trip' });
    expect((await view('tracker', trip)).body).toMatchObject({ status: 'CANCELLED', reason: 'Bus broke down' });
    const first = await saveNotes('tracker', trip, 'Book two buses next year.', null);
    expect(first).toMatchObject({ status: 200, body: { notesUpdatedByName: 'Theo Tracker' } });
    expect((await view('tracker', trip)).body).toMatchObject({ notes: 'Book two buses next year.' });
    expect((await history(trip))[0]).toMatchObject({ kind: 'NOTES_CHANGED', byName: 'Theo Tracker', detail: null });
    // A tracker's save from older notes still gets the 409 on an event they may see.
    expect((await saveNotes('sam', trip, 'Other.', null)).status).toBe(409);
  });
});
