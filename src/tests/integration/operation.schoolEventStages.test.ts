import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { schoolEventStages, schoolEvents, systemSettings } from '../../db/schema.js';
import { IN_CHARGE_MOVES_STAGE_SETTING } from '../../services/schoolEventStages.logic.js';
import { resetTables } from './testDb.js';
import { BRANCH } from '../fixtures/staffNotices.js';
import { STAGE, stageRows } from '../fixtures/schoolEventStages.js';
import {
  API, STAFF, add, addMonth, bells, branch, call, cancel, confirmedEvent, fresh, history, ok, row, see, seenBy, setUp,
  tearDown, to, type Who,
} from './schoolEventsHttp.js';

// Event stages (school-events.md BR-EV-39 to 42; AC-EV-35 to 37; ADR 0024), over real HTTP with the clock faked
// (1 December 2026): Settings → Event stages (list with how many live events are on each, add, rename, reorder, delete with
// the events moved in one step), and moving an event's stage — managers, or the event's person in charge from their
// staff app while the school's switch is on — quietly: no bell, no Changed mark, not unread again, recorded in the history.

const STAGES = '/api/school-event-stages';
const stages = async () => (await call('pat', 'GET', STAGES)).body.stages as { id: string; name: string; sortOrder: number; eventCount: number }[];
const names = async () => (await stages()).map(s => s.name);
const move = (id: string, stageId: string, who: Who = 'pat') => call(who, 'POST', `${API}/${id}/stage`, { stageId });
const staffView = async (who: Who, id: string) => (await call(who, 'GET', `${API}/${id}`)).body;
const managerView = async (id: string) => (await call('pat', 'GET', `${API}/${id}`)).body;
const setSwitch = (value: unknown, who: Who = 'pat') => call(who, 'PATCH', `/api/settings/${IN_CHARGE_MOVES_STAGE_SETTING}`, { value });
const onStage = (id: string, stageId: string) => db.update(schoolEvents).set({ stageId }).where(eq(schoolEvents.id, id));

beforeAll(setUp, 120_000);
beforeEach(async () => {
  await fresh();
  // This file changes the list and the switch: each test starts from the starting list and the switch unset (on).
  await resetTables(schoolEventStages, systemSettings);
  await db.insert(schoolEventStages).values(stageRows);
});
afterEach(() => { vi.useRealTimers(); });
afterAll(async () => {
  await resetTables(schoolEventStages, systemSettings);
  await db.insert(schoolEventStages).values(stageRows);
  await tearDown();
});

describe('Event stages — the list in Settings', () => {
  it('lists the starting stages in order, each with how many live events are on it — not past or cancelled ones (AC-EV-35)', async () => {
    to('2026-11-25T02:00:00Z');
    const ended = await confirmedEvent({ title: 'Ended', firstDay: '2026-11-28', lastDay: '2026-11-28' });
    to('2026-12-01T02:00:00Z');
    await add({ title: 'Planning' });
    await addMonth('2027-03', { title: 'Planning month' });
    await confirmedEvent({ title: 'Confirmed' });
    ok(await cancel(await confirmedEvent({ title: 'Cancelled' }), 'Rain'));
    expect((await row(ended)).stageId).toBe(STAGE.initial);
    expect((await stages()).map(s => [s.name, s.eventCount])).toEqual([
      ['Initial planning', 3], ['Program design', 0], ['Student preparation & material readiness', 0], ['Venue preparation', 0],
    ]);
  }, 60_000);

  it('adds a stage at the end, and refuses a blank or over-60 name and “Completed” (400) and a name already there, capitals and spaces ignored (409) (AC-EV-35)', async () => {
    expect((await call('pat', 'POST', STAGES, { name: ' Rehearsals ' })).status).toBe(201);
    expect((await names()).at(-1)).toBe('Rehearsals');
    const refused = async (name: string, status: number, message: string) =>
      expect(await call('planner', 'POST', STAGES, { name }), name).toMatchObject({ status, body: { message } });
    await refused('   ', 400, 'Give the stage a name.');
    await refused('x'.repeat(61), 400, 'Keep the name to 60 characters (now 61).');
    await refused(' completed ', 400, '“Completed” is shown on its own once an event has ended — pick another name.');
    await refused(' venue preparation ', 409, 'There\'s already a stage called “venue preparation”.');
    expect((await call('pat', 'POST', STAGES, { name: 'Dress rehearsal', sortOrder: 0 })).status).toBe(400);
    expect(await stages()).toHaveLength(5);
  });

  it('renames a stage everywhere at once, while the history keeps the name used at the time — and refuses one that’s gone, a clash or “Completed” (BR-EV-39)', async () => {
    const id = await add();
    ok(await move(id, STAGE.program));
    expect((await call('pat', 'PUT', `${STAGES}/${STAGE.program}`, { name: 'Programme design' })).status).toBe(200);
    expect(await managerView(id)).toMatchObject({ stageId: STAGE.program, stage: 'Programme design' });
    expect((await history(id))[0]).toMatchObject({ kind: 'STAGE', detail: { from: 'Initial planning', to: 'Program design' } });
    expect(await call('pat', 'PUT', `${STAGES}/no-such-stage`, { name: 'X' })).toMatchObject({ status: 404, body: { message: 'That stage no longer exists.' } });
    expect((await call('pat', 'PUT', `${STAGES}/${STAGE.program}`, { name: 'venue PREPARATION' })).status).toBe(409);
    expect((await call('pat', 'PUT', `${STAGES}/${STAGE.program}`, { name: 'Completed' })).status).toBe(400);
    expect((await call('pat', 'PUT', `${STAGES}/${STAGE.program}`, { name: 'PROGRAMME DESIGN' })).status).toBe(200);
  });

  it('reorders the list — a new event then starts on the new first stage — and refuses an order made from an old copy of the list (BR-EV-39, 40)', async () => {
    const order = [STAGE.venue, STAGE.initial, STAGE.program, STAGE.students];
    expect((await call('pat', 'POST', `${STAGES}/reorder`, { orderedIds: order })).status).toBe(200);
    expect((await stages()).map(s => s.id)).toEqual(order);
    expect((await row(await add())).stageId).toBe(STAGE.venue);
    expect((await call('pat', 'POST', `${STAGES}/reorder`, { orderedIds: order.slice(1) })).status).toBe(409);
    expect((await stages()).map(s => s.id)).toEqual(order);
  });

  it('keeps the last stage, asks where the events go, and moves 3 events on “Program design” to the chosen stage in one step — each event’s history saying so; past and cancelled ones keep none (AC-EV-35)', async () => {
    to('2026-11-25T02:00:00Z');
    const ended = await confirmedEvent({ title: 'Ended', firstDay: '2026-11-28', lastDay: '2026-11-28' });
    to('2026-12-01T02:00:00Z');
    const live = [await add({ title: 'One' }), await addMonth('2027-03', { title: 'Two' }), await confirmedEvent({ title: 'Three' })];
    const cancelled = await confirmedEvent({ title: 'Cancelled' });
    ok(await cancel(cancelled, 'Rain'));
    for (const id of [...live, cancelled, ended]) await onStage(id, STAGE.program);
    expect(await call('pat', 'DELETE', `${STAGES}/${STAGE.program}`)).toMatchObject({ status: 409, body: { message: '3 events are on it — pick a stage to move them to.' } });
    for (const moveTo of [STAGE.program, 'no-such-stage']) {
      expect(await call('pat', 'DELETE', `${STAGES}/${STAGE.program}?moveTo=${moveTo}`)).toMatchObject({ status: 400, body: { message: 'Pick another stage to move its events to.' } });
    }
    expect(await names()).toContain('Program design');
    const bellsBefore = await bells();
    const r = await call('pat', 'DELETE', `${STAGES}/${STAGE.program}?moveTo=${STAGE.venue}`);
    expect(r).toMatchObject({ status: 200, body: { moved: 3 } });
    for (const id of live) {
      expect((await row(id)).stageId, id).toBe(STAGE.venue);
      expect((await history(id))[0], id).toMatchObject({ kind: 'STAGE', detail: { from: 'Program design', to: 'Venue preparation', byDelete: true } });
    }
    expect([(await row(cancelled)).stageId, (await row(ended)).stageId]).toEqual([null, null]);
    expect(await names()).toEqual(['Initial planning', 'Student preparation & material readiness', 'Venue preparation']);
    expect(await bells()).toEqual(bellsBefore); // nobody is told

    // Down to one: it stays.
    for (const unused of [STAGE.initial, STAGE.students]) expect(await call('pat', 'DELETE', `${STAGES}/${unused}`), unused).toMatchObject({ status: 200, body: { moved: 0 } });
    expect(await call('pat', 'DELETE', `${STAGES}/${STAGE.venue}?moveTo=${STAGE.venue}`)).toMatchObject({ status: 409, body: { message: 'Keep at least one stage — every event is on one.' } });
    expect(await names()).toEqual(['Venue preparation']);
  }, 60_000);

  it('refuses every stage-list change to anyone who can’t plan — a Teacher, a Supervisor, an Operations Manager, a tracking-only role — and the list itself to a Teacher and to nobody signed in (AC-EV-35, AC-EV-52)', async () => {
    const writes: [string, string, unknown?][] = [
      ['POST', STAGES, { name: 'X' }], ['PUT', `${STAGES}/${STAGE.program}`, { name: 'X' }],
      ['POST', `${STAGES}/reorder`, { orderedIds: [STAGE.program] }], ['DELETE', `${STAGES}/${STAGE.program}?moveTo=${STAGE.venue}`],
    ];
    const notRefused: string[] = [];
    for (const [m, p, b] of [['GET', STAGES] as [string, string], ...writes]) {
      const who: Who[] = m === 'GET' ? ['anna'] : ['anna', 'sam', 'oli', 'tracker'];
      for (const w of who) { const r = await call(w, m, p, b); if (r.status !== 403) notRefused.push(`${w} ${m} ${p} → ${r.status}`); }
      const r = await call('nobody', m, p, b);
      if (r.status !== 401) notRefused.push(`nobody ${m} ${p} → ${r.status}`);
    }
    expect(notRefused).toEqual([]);
    expect(await stages()).toHaveLength(4);
  }, 60_000);

  it('lets those who only track read the stage names — to move a stage — but not how many events are on each, which counts plans (AC-EV-52, BR-EV-52)', async () => {
    await add({ title: 'Plan' });
    for (const who of ['sam', 'oli', 'tracker'] as const) {
      const r = await call(who, 'GET', STAGES);
      expect(r.status, who).toBe(200);
      expect(r.body.stages.map((s: any) => s.name), who).toEqual(['Initial planning', 'Program design', 'Student preparation & material readiness', 'Venue preparation']);
      for (const s of r.body.stages) expect(s, who).not.toHaveProperty('eventCount');
    }
    for (const who of ['pat', 'planner', 'admin'] as const) {
      expect((await call(who, 'GET', STAGES)).body.stages[0], who).toMatchObject({ name: 'Initial planning', eventCount: 1 });
    }
  });

  it('adds a name only once when two managers add it at the same moment — the second is told it’s taken, never a server error', async () => {
    for (let round = 0; round < 4; round++) {
      await resetTables(schoolEventStages);
      await db.insert(schoolEventStages).values(stageRows);
      const [a, b] = await Promise.all([call('pat', 'POST', STAGES, { name: 'Rehearsals' }), call('planner', 'POST', STAGES, { name: ' rehearsals ' })]);
      expect([a.status, b.status].sort(), `round ${round}: ${JSON.stringify([a.body, b.body])}`).toEqual([201, 409]);
      expect((await names()).filter(n => n.trim().toLowerCase() === 'rehearsals'), `round ${round}`).toHaveLength(1);
    }
  }, 60_000);

  it('never leaves an event on a deleted stage when a delete and a move to that stage happen at the same moment — and never a server error', async () => {
    for (let round = 0; round < 4; round++) {
      await resetTables(schoolEventStages, schoolEvents);
      await db.insert(schoolEventStages).values(stageRows);
      const id = await add();
      const [d, m] = await Promise.all([
        call('pat', 'DELETE', `${STAGES}/${STAGE.program}?moveTo=${STAGE.venue}`), move(id, STAGE.program, 'planner'),
      ]);
      expect(d.status, `round ${round}: ${JSON.stringify(d.body)}`).toBe(200);
      expect([204, 400], `round ${round}: ${JSON.stringify(m.body)}`).toContain(m.status);
      if (m.status === 400) expect(m.body.message).toBe('Pick a stage from the list.');
      // Moved first, then the delete took it on to Venue preparation — or the move came too late and it stayed put.
      expect((await row(id)).stageId, `round ${round}`).toBe(m.status === 204 ? STAGE.venue : STAGE.initial);
    }
  }, 60_000);
});

describe('Event stages — moving an event’s stage', () => {
  it('lets a manager move a Confirmed event from “Venue preparation” back to “Program design” — no bell, still read, same version, recorded in the history (AC-EV-36)', async () => {
    const id = await confirmedEvent();
    await onStage(id, STAGE.venue);
    await see(id, 'anna');
    const { version } = await row(id);
    ok(await move(id, STAGE.program, 'oli'));
    expect(await row(id)).toMatchObject({ stageId: STAGE.program, version, changedFrom: null });
    expect(await bells()).toEqual([]);
    expect(await seenBy(id)).toEqual(['anna', 'pat']);
    expect((await history(id))[0]).toMatchObject({ kind: 'STAGE', byName: 'Oli Operations', detail: { from: 'Venue preparation', to: 'Program design' } });
    expect(await staffView('anna', id)).toMatchObject({ stage: 'Program design', seen: true, changedFrom: null, stagePosition: { at: 2, of: 4 } });
    // A Planning event's stage moves too; moving to the stage it's on writes nothing.
    const plan = await add({ title: 'Plan' });
    ok(await move(plan, STAGE.students));
    ok(await move(plan, STAGE.students));
    expect((await history(plan)).map(h => h.kind)).toEqual(['STAGE', 'ADDED']);
  });

  it('lets the person in charge move a Confirmed event’s stage from their staff app — everyone else sees it read-only, with no bell, no Changed mark and not unread again (AC-EV-37)', async () => {
    const id = await confirmedEvent({ inChargeTeacherId: 't-anna' });
    await see(id, ...STAFF.filter(w => w !== 'pat'));
    const mine = await staffView('anna', id);
    expect(mine).toMatchObject({ canMoveStage: true, stage: 'Initial planning', stagePosition: { at: 1, of: 4 } });
    expect(mine.stageOptions.map((s: any) => s.id)).toEqual([STAGE.initial, STAGE.program, STAGE.students, STAGE.venue]);
    const theirs = await staffView('ben', id);
    expect(theirs.canMoveStage).toBe(false);
    expect(theirs).not.toHaveProperty('stageOptions');
    const { version } = await row(id);
    ok(await move(id, STAGE.venue, 'anna'));
    expect(await staffView('ben', id)).toMatchObject({ stage: 'Venue preparation', seen: true, changedFrom: null, version });
    expect(await seenBy(id)).toEqual([...STAFF].sort());
    expect(await bells()).toEqual([]);
    expect((await history(id))[0]).toMatchObject({ kind: 'STAGE', byName: 'Anna Academic', detail: { from: 'Initial planning', to: 'Venue preparation' } });
  }, 60_000);

  it('refuses the person in charge once the school turns the switch off — only planners may change it, and only to on or off (BR-EV-41, 56, AC-EV-37, 52)', async () => {
    const id = await confirmedEvent({ inChargeTeacherId: 't-anna' });
    expect((await setSwitch(false, 'anna')).status).toBe(403);
    expect(await setSwitch('false')).toMatchObject({ status: 400, body: { message: 'Choose on or off.' } });
    for (const who of ['oli', 'sam', 'tracker'] as const) expect((await setSwitch(false, who)).status, who).toBe(403);
    expect((await setSwitch(false, 'planner')).status).toBe(200);
    expect(await staffView('anna', id)).toMatchObject({ canMoveStage: false, stage: 'Initial planning' });
    expect(await move(id, STAGE.venue, 'anna')).toMatchObject({ status: 403, body: { message: 'Only managers can move the stage — the school has turned this off for the person in charge.' } });
    ok(await move(id, STAGE.venue, 'pat')); // managers still may
    expect((await setSwitch(true)).status).toBe(200);
    ok(await move(id, STAGE.program, 'anna'));
  });

  it('refuses other staff: 403 to one who can see the event, 404 to one who can’t — and 404 to the person in charge of a Planning, overdue or not-for-them event (AC-EV-37)', async () => {
    const id = await confirmedEvent({ inChargeTeacherId: 't-anna' });
    expect(await move(id, STAGE.venue, 'ben')).toMatchObject({ status: 403, body: { message: 'Only managers or the event’s person in charge can move its stage.' } });
    const forB = await confirmedEvent({ title: 'Branch B', audience: branch(BRANCH.B), inChargeTeacherId: 't-anna' });
    const planning = await add({ title: 'Plan', inChargeTeacherId: 't-anna' });
    to('2026-11-20T02:00:00Z');
    const november = await addMonth('2026-11', { title: 'November', inChargeTeacherId: 't-anna' }); // Planning, not confirmed in time by 1 December
    to('2026-12-01T02:00:00Z');
    const NOT_AVAILABLE = { status: 404, body: { message: 'This event isn’t available.' } };
    for (const target of [forB, planning, november]) expect(await move(target, STAGE.venue, 'anna'), target).toMatchObject(NOT_AVAILABLE);
    expect(await move(forB, STAGE.venue, 'dir')).toMatchObject(NOT_AVAILABLE);
    expect(await move('no-such-event', STAGE.venue, 'anna')).toMatchObject(NOT_AVAILABLE);
    // The access check comes before the stage check: an outsider can't learn whether a stage exists.
    expect(await move(forB, 'no-such-stage', 'dir')).toMatchObject(NOT_AVAILABLE);
    expect(await move(id, 'no-such-stage', 'pat')).toMatchObject({ status: 400, body: { message: 'Pick a stage from the list.' } });
    for (const e of [id, forB, planning, november]) expect((await row(e)).stageId).toBe(STAGE.initial);
  }, 60_000);

  it('refuses to move the stage of a cancelled event (none shown) or a past one (Completed) — managers and the person in charge alike (AC-EV-36)', async () => {
    const cancelled = await confirmedEvent({ inChargeTeacherId: 't-anna' });
    ok(await cancel(cancelled, 'Rain'));
    to('2026-11-25T02:00:00Z');
    const ended = await confirmedEvent({ title: 'Ended', firstDay: '2026-11-28', lastDay: '2026-11-28', inChargeTeacherId: 't-anna' });
    to('2026-12-01T02:00:00Z');
    for (const who of ['pat', 'anna'] as const) {
      expect(await move(cancelled, STAGE.venue, who), who).toMatchObject({ status: 400, body: { message: 'This event was cancelled.' } });
      expect(await move(ended, STAGE.venue, who), who).toMatchObject({ status: 400, body: { message: 'This event has ended.' } });
    }
    expect(await staffView('anna', cancelled)).toMatchObject({ stage: null, stagePosition: null, canMoveStage: false });
    expect(await staffView('anna', ended)).toMatchObject({ stage: 'Completed', stagePosition: null, canMoveStage: false });
    expect(await managerView(ended)).toMatchObject({ stage: 'Completed' });
  }, 60_000);
});

