import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { BRANCH } from '../fixtures/staffNotices.js';
import {
  API, STAFF, add, addMonth, bells, bellsTo, branch, but, call, confirm, fresh, history, ok, row, seenBy, setUp, tearDown, type Form, type Who,
} from './schoolEventsHttp.js';

// Confirm with fields (school-events.md BR-EV-58, UC-EV-2, AC-EV-55; ADR 0025 "Confirm with fields"), over real HTTP with
// the clock faked (1 December 2026, 10 AM in Malaysia). The Confirm pop-up sends the whole event plus its version to
// POST /:id/confirm: the fields are checked as an Edit, then "can it be confirmed as it will be?", and it's saved and
// confirmed in ONE write — one version step, one CONFIRMED history line (with what changed), one "School event" bell each to
// the audience as saved, no Changed bell. `{ version }` alone still confirms the event as stored.

/** The full edit body (strict, every field) for the Confirm pop-up, from the event as stored plus `over`. */
async function confirmBody(id: string, over: Partial<Form> & { version?: number } = {}) {
  const e = await row(id);
  const when = e.monthOnly ? { month: e.firstDay.slice(0, 7), firstDay: null, lastDay: null } : { firstDay: e.firstDay, lastDay: e.lastDay };
  const body: Record<string, unknown> = {
    title: e.title, body: e.body, place: e.place, ...when, startMinute: e.startMinute, endMinute: e.endMinute,
    audience: { everyone: e.audienceEveryone, branchIds: e.audienceBranchIds ?? [], departmentIds: e.audienceDepartmentIds ?? [] },
    inChargeTeacherId: e.inChargeTeacherId, version: e.version, ...over,
  };
  if (('firstDay' in over || 'lastDay' in over) && !('month' in over)) body.month = null;
  return body;
}
const confirmWith = async (id: string, over: Partial<Form> & { version?: number } = {}, who: Who = 'pat') =>
  call(who, 'POST', `${API}/${id}/confirm`, await confirmBody(id, over));

beforeAll(setUp, 120_000);
beforeEach(fresh);
afterEach(() => { vi.useRealTimers(); });
afterAll(tearDown);

describe('School events — Confirm with the missing fields in one press', () => {
  it('saves the dates and place of a December month and confirms it in one step — one version, one history line, the School event bell, no Changed mark (BR-EV-58, AC-EV-55)', async () => {
    const id = await addMonth('2026-12', { title: 'Concert', place: null });
    expect((await row(id)).version).toBe(1);
    ok(await confirmWith(id, { firstDay: '2026-12-20', lastDay: '2026-12-20', place: 'Hall' }));
    expect(await row(id)).toMatchObject({
      status: 'CONFIRMED', version: 2, monthOnly: false, firstDay: '2026-12-20', lastDay: '2026-12-20', place: 'Hall',
      changedFrom: null, announced: { firstDay: '2026-12-20', lastDay: '2026-12-20', place: 'Hall' },
    });
    const lines = await history(id);
    expect(lines.map(h => h.kind)).toEqual(['CONFIRMED', 'ADDED']);
    expect(lines[0].detail).toEqual({
      told: STAFF.length, dates: { from: { month: '2026-12' }, to: ['2026-12-20', '2026-12-20'] }, place: { from: null, to: 'Hall' },
    });
    expect(await bells()).toEqual(bellsTo(but(STAFF, 'pat'), 'School event: Concert, Sun 20 Dec'));
    expect(await seenBy(id)).toEqual(['pat']);
  });

  it('still confirms an event as stored with its version alone', async () => {
    const id = await add();
    ok(await confirm(id));
    expect(await row(id)).toMatchObject({ status: 'CONFIRMED', version: 2 });
    expect((await history(id))[0]).toMatchObject({ kind: 'CONFIRMED', detail: { told: STAFF.length } });
  });

  it('refuses a body that keeps a month with “Choose the exact dates to confirm.” — saving nothing, telling nobody (BR-EV-11)', async () => {
    const id = await addMonth('2027-11', { title: 'Concert', place: null });
    const before = await row(id);
    expect(await confirmWith(id, { place: 'Hall' })).toMatchObject({ status: 400, body: { message: 'Choose the exact dates to confirm.' } });
    expect(await row(id)).toEqual(before);
    expect(await bells()).toEqual([]);
  });

  it('refuses no place, a blank place or a date before today — saving none of the other fields and telling nobody (BR-EV-7, 11)', async () => {
    const id = await addMonth('2026-12', { title: 'Concert', place: null });
    const before = await row(id);
    const refused = [
      [{ firstDay: '2026-12-20', lastDay: '2026-12-20', place: null, title: 'Year-end concert' }, 'Add the place to confirm.'],
      [{ firstDay: '2026-12-20', lastDay: '2026-12-20', place: '   ' }, 'Add the place to confirm.'],
      [{ firstDay: '2026-11-30', lastDay: '2026-11-30', place: 'Hall' }, 'The date can’t be before today.'],
    ] as const;
    for (const [over, message] of refused) expect(await confirmWith(id, over), message).toMatchObject({ status: 400, body: { message } });
    expect(await row(id)).toEqual(before);
    expect((await history(id)).map(h => h.kind)).toEqual(['ADDED']);
    expect(await bells()).toEqual([]);
  });

  it('refuses a stale version with 409 and the event as it is now — saving nothing, telling nobody', async () => {
    const id = await addMonth('2026-12', { title: 'Concert', place: null });
    ok(await call('pat', 'PATCH', `${API}/${id}`, { ...(await confirmBody(id, { title: 'Year-end concert' })) }));
    const r = await confirmWith(id, { firstDay: '2026-12-20', lastDay: '2026-12-20', place: 'Hall', version: 1 });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ message: 'Someone else changed this event while you were editing.', event: { id, title: 'Year-end concert', status: 'PLANNING', version: 2 } });
    expect(await row(id)).toMatchObject({ status: 'PLANNING', version: 2, monthOnly: true, place: null });
    expect(await bells()).toEqual([]);
  });

  it('tells only the audience as saved in the same press — a Branch A event widened to Branch B rings each person once, the history counting them (BR-EV-29)', async () => {
    const id = await add({ title: 'Concert', audience: branch(BRANCH.A) });
    ok(await confirmWith(id, { audience: branch(BRANCH.B) }));
    const atB: Who[] = ['hana', 'ben', 'bo', 'lead', 'cus'];
    expect(await bells()).toEqual(bellsTo(atB, 'School event: Concert, Sun 20 Dec, 9:00 AM'));
    expect((await history(id))[0].detail).toMatchObject({ told: atB.length, audience: { from: branch(BRANCH.A), to: branch(BRANCH.B) } });
  });

  it('refuses a body with a field left out or a stray field with 400 — saving nothing', async () => {
    const id = await add({ place: null });
    const before = await row(id);
    const full = await confirmBody(id, { place: 'Hall' });
    const { inChargeTeacherId: _left, ...partial } = full;
    expect((await call('pat', 'POST', `${API}/${id}/confirm`, partial)).status).toBe(400);
    expect((await call('pat', 'POST', `${API}/${id}/confirm`, { ...full, status: 'CONFIRMED' })).status).toBe(400);
    expect((await call('pat', 'POST', `${API}/${id}/confirm`, { ...full, notes: 'x' })).status).toBe(400);
    expect((await call('pat', 'POST', `${API}/${id}/confirm`, { place: 'Hall', version: 1 })).status).toBe(400);
    expect(await row(id)).toEqual(before);
    expect(await bells()).toEqual([]);
  });

  it('claims the reminder for the new first day — moved to 8 December on 1 December, its 7-day reminder is this bell (BR-EV-28)', async () => {
    const id = await add(); // stored for 20 December
    ok(await confirmWith(id, { firstDay: '2026-12-08', lastDay: '2026-12-08' }));
    expect(await row(id)).toMatchObject({ status: 'CONFIRMED', firstDay: '2026-12-08', remindedWeekFor: '2026-12-08', remindedDayFor: null });
  });

  it('refuses staff without “Plan school events” and leaves the event as it was', async () => {
    const id = await add({ place: null });
    const before = await row(id);
    expect((await confirmWith(id, { place: 'Hall' }, 'anna')).status).toBe(403);
    expect(await row(id)).toEqual(before);
  });
});
