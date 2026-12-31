import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { schoolEvents, staffNotices, teachers } from '../../db/schema.js';
import { PAST_LIMIT } from '../../services/staffNotices.service.js';
import { BRANCH, NB } from '../fixtures/staffNotices.js';
import {
  API, EVERYONE, NOW, add, addMonth, bells, branch, call, cancel, confirmedEvent, edit, fresh, ok, see, setUp, tearDown, to, type Who,
} from './schoolEventsHttp.js';

// School events on the staff Notices board and in Past notices (school-events.md BR-EV-19, 21, 22, 23; AC-EV-7, 8, 9, 11,
// 14, 16, 17), over real HTTP with the clock faked: which events a staff member's board holds, what each item carries, the
// tab's unread count, unread again after a change that tells staff, past events merged with past notices by the day each
// ended, and a manager opening an event as staff.

const EVENTS_TAG = { id: 'EVENTS', name: 'Events', icon: 'faStar', color: '#ec4899' };
const boardOf = async (who: Who) => (await call(who, 'GET', '/api/staff-notices')).body as any[];
const eventsOn = async (who: Who) => (await boardOf(who)).filter(i => i.type === 'EVENT');
const pastOf = async (who: Who) => (await call(who, 'GET', '/api/staff-notices/past')).body as any[];
const unread = async (who: Who) => (await call(who, 'GET', '/api/staff-notices/summary')).body.unread as number;
const itemOf = async (who: Who, id: string) => (await eventsOn(who)).find(i => i.id === id);

beforeAll(setUp, 120_000);
beforeEach(fresh);
afterEach(() => { vi.useRealTimers(); });
afterAll(tearDown);

describe('School events — on the staff Notices board', () => {
  it('holds Confirmed events not yet ended, a moved one included, and Cancelled ones until their day — never Planning, ended, past their day or another audience’s (BR-EV-22)', async () => {
    to('2026-11-20T02:00:00Z');
    await confirmedEvent({ title: 'Ended', firstDay: '2026-11-25', lastDay: '2026-11-25' });
    const cancelledLongAgo = await confirmedEvent({ title: 'Cancelled long ago', firstDay: '2026-11-28', lastDay: '2026-11-28' });
    ok(await cancel(cancelledLongAgo, 'No hall'));
    to(NOW);
    await add({ title: 'Planning' });
    await addMonth('2027-11', { title: 'Planning month' });
    await confirmedEvent({ title: 'Confirmed' });
    await confirmedEvent({ title: 'Branch B only', audience: branch(BRANCH.B) });
    const moved = await confirmedEvent({ title: 'Moved' });
    ok(await edit(moved, { firstDay: '2027-01-09', lastDay: '2027-01-09' }));
    const cancelled = await confirmedEvent({ title: 'Cancelled', firstDay: '2026-12-10', lastDay: '2026-12-12' });
    ok(await cancel(cancelled, 'Rain'));
    const titles = async (who: Who) => (await eventsOn(who)).map(i => i.title).sort();
    expect(await titles('anna')).toEqual(['Cancelled', 'Confirmed', 'Moved']);
    expect(await titles('ben')).toEqual(['Branch B only', 'Cancelled', 'Confirmed', 'Moved']);
    // The nearest 2 Confirmed ones pinned, soonest first (same day: by title); never waiting for a confirmation (BR-NB-97).
    expect((await eventsOn('ben')).map(i => [i.title, i.pinned, i.upcomingRank ?? null, i.waiting])).toEqual(expect.arrayContaining([
      ['Branch B only', true, 0, false], ['Confirmed', true, 1, false], ['Moved', false, null, false], ['Cancelled', false, null, false],
    ]));
  }, 30_000);

  it('sends a board event with only what staff were told — no text, audience or who changed it (AC-EV-17)', async () => {
    const id = await confirmedEvent();
    const item = await itemOf('anna', id);
    // Since §15: the month (null for a dated event, BR-EV-34). No order key since §15.1 — nothing is shared together any more.
    // Since §24: `latest`, whether it's a Latest row — never while Upcoming events is on (BR-NB-138, 139).
    expect(Object.keys(item).sort()).toEqual([
      'at', 'category', 'changed', 'changedFrom', 'endMinute', 'firstDay', 'id', 'lastDay', 'latest', 'month', 'phase', 'pinned', 'place', 'reason', 'seen',
      'startMinute', 'status', 'title', 'type', 'upcomingRank', 'waiting',
    ]);
    expect(item).toMatchObject({
      type: 'EVENT', pinned: true, upcomingRank: 0, latest: false, title: 'Sports day', status: 'CONFIRMED', phase: 'UPCOMING', firstDay: '2026-12-20', startMinute: 540, place: 'Hall',
      category: EVENTS_TAG, seen: false, changed: false, changedFrom: null, reason: null,
    });
  });

  it('counts each unread event once in the tab’s number — and not for the manager who confirmed it (BR-EV-23)', async () => {
    const one = await confirmedEvent({ title: 'Concert' });
    const two = await confirmedEvent({ title: 'Fair' });
    expect(await unread('anna')).toBe(2);
    expect(await unread('pat')).toBe(0);
    await see(one, 'anna');
    expect(await unread('anna')).toBe(1);
    expect((await itemOf('anna', one)).seen).toBe(true);
    await see(two, 'anna');
    await see(two, 'anna');
    expect(await unread('anna')).toBe(0);
   }, 30_000);

  it('makes an event unread again after a change of date or place, but not after a wording fix (AC-EV-8, AC-EV-9)', async () => {
    const id = await confirmedEvent();
    await see(id, 'anna');
    ok(await edit(id, { title: 'Sports Day' }));
    expect(await unread('anna')).toBe(0);
    expect(await itemOf('anna', id)).toMatchObject({ title: 'Sports Day', seen: true, changed: false });
    ok(await edit(id, { place: 'Field' }));
    expect(await unread('anna')).toBe(1);
    expect(await itemOf('anna', id)).toMatchObject({ place: 'Field', seen: false, changed: true, changedFrom: { place: 'Hall', firstDay: '2026-12-20' } });
  });

  it('shows the event, unread and with no bell, to someone who joins its branch — and takes it off the board of someone who moves away (AC-EV-7)', async () => {
    const id = await confirmedEvent({ audience: branch(BRANCH.A) });
    expect(await itemOf('ben', id)).toBeUndefined();
    await db.update(teachers).set({ branchIds: [BRANCH.A, BRANCH.B] }).where(eq(teachers.id, NB.ben.teacherId));
    expect(await itemOf('ben', id)).toMatchObject({ seen: false });
    expect(await unread('ben')).toBe(1);
    await db.update(teachers).set({ branchIds: [BRANCH.B] }).where(eq(teachers.id, NB.anna.teacherId));
    expect(await itemOf('anna', id)).toBeUndefined();
    expect(await unread('anna')).toBe(0);
    expect(await bells()).toEqual([]);
  });

  it('shows a Confirmed event moved to a best-guess 9 January as still Confirmed, Changed “Was 20 December”, unread again, and pinned after the sooner Concert (AC-EV-41; BR-NB-97)', async () => {
    const id = await confirmedEvent({ title: 'Sports day' });
    await confirmedEvent({ title: 'Concert' });
    await see(id, 'anna');
    ok(await edit(id, { firstDay: '2027-01-09', lastDay: '2027-01-09' }));
    const board = await eventsOn('anna');
    expect(board.map(i => [i.title, i.upcomingRank])).toEqual([['Concert', 0], ['Sports day', 1]]);
    expect(board[1]).toMatchObject({
      status: 'CONFIRMED', phase: 'UPCOMING', firstDay: '2027-01-09', reason: null, seen: false, changed: true, changedFrom: { firstDay: '2026-12-20' },
    });
  });

  it('shows a cancelled event as Cancelled with its reason, unread again — no longer one of the pinned 2 — and pins the next one instead (AC-EV-13; AC-NB-103)', async () => {
    const id = await confirmedEvent({ title: 'Sports day' });
    await confirmedEvent({ title: 'Concert' });
    await see(id, 'anna');
    ok(await cancel(id, 'Haze: new date to come'));
    const board = await eventsOn('anna');
    expect(board.map(i => [i.title, i.pinned])).toEqual([['Concert', true], ['Sports day', false]]);
    expect(board[1]).toMatchObject({ status: 'CANCELLED', phase: 'CANCELLED', reason: 'Haze: new date to come', seen: false });
  });

  it('keeps a cancelled event on the board to the end of the day it was due — then in Past notices (AC-EV-14)', async () => {
    const due = await confirmedEvent({ title: 'Book fair', firstDay: '2026-12-10', lastDay: '2026-12-12' });
    ok(await cancel(due, 'Rain'));
    to('2026-12-02T02:00:00Z');
    expect((await eventsOn('anna')).map(i => i.title)).toEqual(['Book fair']);
    expect(await pastOf('anna')).toEqual([]);
    to('2026-12-12T15:59:00Z'); // 11:59 PM on 12 December
    expect((await eventsOn('anna')).map(i => i.title)).toEqual(['Book fair']);
    to('2026-12-12T16:00:00Z'); // midnight — 13 December
    expect(await eventsOn('anna')).toEqual([]);
    expect((await pastOf('anna')).find(i => i.id === due)).toMatchObject({ status: 'CANCELLED', endedOn: '2026-12-12' });
  });

  it('moves a one-day event to Past notices the day after — on the board through its day (AC-EV-16)', async () => {
    const id = await confirmedEvent({ firstDay: '2026-12-12', lastDay: '2026-12-12' });
    to('2026-12-12T04:00:00Z');
    expect(await itemOf('anna', id)).toMatchObject({ phase: 'ON' });
    expect((await pastOf('anna')).some(i => i.id === id)).toBe(false);
    to('2026-12-13T02:00:00Z');
    expect(await itemOf('anna', id)).toBeUndefined();
    expect((await pastOf('anna')).find(i => i.id === id)).toMatchObject({ type: 'EVENT', status: 'CONFIRMED', phase: 'PAST', endedOn: '2026-12-12' });
  });
});

describe('School events — in Past notices', () => {
  /** A notice that ended on `showUntil`, posted for everyone 2 days before — inside “Keep in Latest for” (7), so Show until ends it. */
  const pastNotice = (id: string, showUntil: string) => ({
    id, status: 'POSTED' as const, title: id, body: 'Text.', audienceEveryone: true, showUntil,
    createdByUserId: NB.pat.userId, createdAt: new Date('2026-10-01T00:00:00Z'), postedAt: new Date(Date.parse(`${showUntil}T00:00:00Z`) - 2 * 86_400_000), postedByName: 'Pat Principal',
    updatedAt: new Date('2026-10-01T00:00:00Z'),
  });
  /** A Confirmed event that ended on `day`, for `audience`. */
  const pastEvent = (id: string, day: string, audience = EVERYONE) => ({
    id, status: 'CONFIRMED' as const, title: id, firstDay: day, lastDay: day, audienceEveryone: audience.everyone,
    audienceBranchIds: audience.everyone ? null : audience.branchIds, audienceDepartmentIds: audience.everyone ? null : audience.departmentIds,
    announced: { firstDay: day, lastDay: day, startMinute: null, endMinute: null, place: null }, lastToldAt: new Date('2026-10-01T00:00:00Z'),
    createdByUserId: NB.pat.userId, createdAt: new Date('2026-10-01T00:00:00Z'), updatedAt: new Date('2026-10-01T00:00:00Z'),
  });

  it('lists past events among past notices by the day each ended, newest first — only those for the caller (BR-EV-21)', async () => {
    await db.insert(staffNotices).values([pastNotice('notice 28 Nov', '2026-11-28'), pastNotice('notice 26 Nov', '2026-11-26')]);
    await db.insert(schoolEvents).values([pastEvent('event 29 Nov', '2026-11-29'), pastEvent('event 27 Nov', '2026-11-27'), pastEvent('B event 30 Nov', '2026-11-30', branch(BRANCH.B))]);
    expect((await pastOf('anna')).map(i => i.title)).toEqual(['event 29 Nov', 'notice 28 Nov', 'event 27 Nov', 'notice 26 Nov']);
    expect((await pastOf('ben')).map(i => i.title)[0]).toBe('B event 30 Nov');
  });

  it('keeps Past notices to the 100 most recently ended, events and notices together', async () => {
    expect(PAST_LIMIT).toBe(100);
    const day = (n: number) => new Date(Date.parse('2026-11-30T00:00:00Z') - n * 86_400_000).toISOString().slice(0, 10);
    await db.insert(staffNotices).values(Array.from({ length: 60 }, (_, i) => pastNotice(`n${String(i * 2).padStart(3, '0')}`, day(i * 2))));
    await db.insert(schoolEvents).values(Array.from({ length: 60 }, (_, i) => pastEvent(`e${String(i * 2 + 1).padStart(3, '0')}`, day(i * 2 + 1))));
    const past = await pastOf('anna');
    expect(past).toHaveLength(PAST_LIMIT);
    // Ended 0 to 99 days before 30 November, alternating notice and event; the 20 oldest are left out.
    expect(past.map(i => i.title)).toEqual(Array.from({ length: PAST_LIMIT }, (_, n) => `${n % 2 ? 'e' : 'n'}${String(n).padStart(3, '0')}`));
  });

  it('sends a past event with only what staff were told and the day it ended — no text, audience or who changed it', async () => {
    await db.insert(schoolEvents).values(pastEvent('event 29 Nov', '2026-11-29'));
    const [item] = await pastOf('anna');
    expect(Object.keys(item).sort()).toEqual([
      'at', 'category', 'changed', 'changedFrom', 'endMinute', 'endedOn', 'firstDay', 'id', 'lastDay', 'latest', 'month', 'phase', 'pinned', 'place', 'reason', 'seen',
      'startMinute', 'status', 'title', 'type', 'waiting',
    ]);
    expect(item).toMatchObject({ type: 'EVENT', status: 'CONFIRMED', phase: 'PAST', endedOn: '2026-11-29', category: EVENTS_TAG, seen: false, latest: false });
  });
});

describe('School events — a manager opening one in their own staff app', () => {
  it('gives a manager in the audience the staff view with their seen state when asked — and 404 for an event they aren’t in', async () => {
    const forEveryone = await confirmedEvent();
    const bOnly = await confirmedEvent({ title: 'Branch B only', audience: branch(BRANCH.B) });
    const asStaff = await call('oli', 'GET', `${API}/${forEveryone}?view=staff`);
    expect(asStaff.status).toBe(200);
    expect(asStaff.body).toMatchObject({ id: forEveryone, seen: false, status: 'CONFIRMED' });
    expect(asStaff.body.audience).toBeUndefined();
    await see(forEveryone, 'oli');
    expect((await call('oli', 'GET', `${API}/${forEveryone}?view=staff`)).body.seen).toBe(true);
    expect((await call('pat', 'GET', `${API}/${forEveryone}?view=staff`)).body.seen).toBe(true); // Pat confirmed it
    expect((await call('oli', 'GET', `${API}/${bOnly}?view=staff`)).status).toBe(404);
    expect((await call('oli', 'GET', `${API}/${bOnly}`)).body).toMatchObject({ id: bOnly, audience: branch(BRANCH.B) });
  });

  it('never gives the staff view of a Planning event — not even to the manager who added it, though their manager view still opens it (BR-EV-4)', async () => {
    const planning = await add();
    expect((await call('pat', 'GET', `${API}/${planning}?view=staff`)).status).toBe(404);
    expect((await call('oli', 'GET', `${API}/${planning}?view=staff`)).status).toBe(404);
    expect((await call('anna', 'GET', `${API}/${planning}?view=staff`)).status).toBe(404);
    expect((await call('pat', 'GET', `${API}/${planning}`)).body).toMatchObject({ id: planning, status: 'PLANNING' });
  });
});
