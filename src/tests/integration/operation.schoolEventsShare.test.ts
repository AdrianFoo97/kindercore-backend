import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { notificationMutes, notifications, schoolEventHistory, schoolEvents } from '../../db/schema.js';
import { BRANCH, NB } from '../fixtures/staffNotices.js';
import { NOTICE_CATEGORY as CAT } from '../fixtures/staffNoticeCategories.js';
import {
  API, NOW, PEOPLE, STAFF, add, addMonth, bells, bellsTo, branch, but, call, confirmedEvent, edit, fresh, history, ok, row, seenBy, setUp, share,
  sharedEvent, tearDown, to, type Who,
} from './schoolEventsHttp.js';

// Share and Share plan (school-events.md BR-EV-29, 36; AC-EV-28, 29; ADR 0024), over real HTTP with the clock faked: a
// manager makes Planning events Tentative, one or a whole plan at once — all or nothing — and each staff member in at
// least one shared audience gets ONE bell for the whole share, counting only the events meant for them. The preview
// (share-check) says what can be shared, what can't and why, how many staff (each once) and the clashes.

const AT_A: Who[] = ['pat', 'anna', 'sam', 'bo', 'oli'];
const AT_B: Who[] = ['hana', 'ben', 'bo', 'lead', 'cus'];
const unread = async (who: Who) => (await call(who, 'GET', '/api/staff-notices/summary')).body.unread as number;
const eventsOn = async (who: Who) => ((await call(who, 'GET', '/api/staff-notices')).body as any[]).filter(i => i.type === 'EVENT');
const shareCheck = async (ids: string[]) => call('pat', 'GET', `${API}/share-check?ids=${ids.join(',')}`);
const bellRowsTo = async (who: Who) => db.select().from(notifications).where(eq(notifications.userId, PEOPLE[who].userId));
/** Every event's status and version — to show a refused share changed nothing. */
const snapshot = async () => (await db.select({ id: schoolEvents.id, status: schoolEvents.status, version: schoolEvents.version }).from(schoolEvents)).sort((a, b) => a.id.localeCompare(b.id));

beforeAll(setUp, 120_000);
beforeEach(fresh);
afterEach(() => { vi.useRealTimers(); });
afterAll(tearDown);

describe('School events — sharing a plan', () => {
  /** On 3 December: 4 events for Everyone (two months, two dated) and 2 for Branch B only. */
  async function sixEvents() {
    to('2026-12-03T02:00:00Z');
    return [
      await addMonth('2027-03', { title: 'Sports day', place: null }),
      await addMonth('2027-11', { title: 'Concert', place: null }),
      await add({ title: 'Open day', firstDay: '2027-01-16', lastDay: '2027-01-16' }),
      await add({ title: 'Graduation', firstDay: '2026-12-19', lastDay: '2026-12-19' }),
      await addMonth('2027-02', { title: 'B: Chinese New Year', place: null, audience: branch(BRANCH.B) }),
      await add({ title: 'B: Parents’ day', firstDay: '2027-04-10', lastDay: '2027-04-10', audience: branch(BRANCH.B) }),
    ];
  }

  it('gives a Branch A person one bell counting 4 events and a Branch B person one counting 6 — exactly one bell each, 4 and 6 unread, and none to the manager who shared (AC-EV-29)', async () => {
    const ids = await sixEvents();
    const preview = (await shareCheck(ids)).body;
    expect(preview).toMatchObject({ leftOut: [], staffCount: STAFF.length, clashes: [] });
    expect(preview.shareable).toHaveLength(6);
    expect((await share(ids)).body).toEqual({ shared: 6 });
    const say = (n: number) => `School plan: ${n} events, dates to be confirmed`;
    expect(await bells()).toEqual([
      ...bellsTo(['anna', 'sam', 'oli', 'dir'], say(4)), ...bellsTo(AT_B, say(6)),
    ].sort());
    for (const who of ['anna', 'ben'] as const) expect(await bellRowsTo(who), who).toHaveLength(1);
    expect((await bellRowsTo('anna'))[0]).toMatchObject({ kind: 'SCHOOL_EVENT', body: null, link: `/teachers/t-anna/notices?category=${CAT.events}` });
    expect(await unread('anna')).toBe(4);
    expect(await unread('ben')).toBe(6);
    expect(await unread('pat')).toBe(0);
    expect(await bellRowsTo('pat')).toEqual([]);
    for (const id of ids) expect(await row(id), id).toMatchObject({ status: 'TENTATIVE', version: 2, changedFrom: null });
    // The manager who shared has seen the ones meant for them (Everyone), and nobody else has seen any.
    expect(await Promise.all(ids.map(seenBy))).toEqual([['pat'], ['pat'], ['pat'], ['pat'], [], []]);
    expect((await history(ids[0]))[0]).toMatchObject({ kind: 'SHARED', byName: (await row(ids[0])).updatedByName, detail: { told: STAFF.length, together: 6 } });
    expect((await history(ids[4]))[0]).toMatchObject({ kind: 'SHARED', detail: { told: AT_B.length, together: 6 } });
  }, 60_000);

  it('lists events shared together on the board by month or date, earliest first (BR-EV-36)', async () => {
    const ids = await sixEvents();
    expect((await share(ids)).status).toBe(200);
    expect((await eventsOn('ben')).map(i => i.title)).toEqual(['Graduation', 'Open day', 'B: Chinese New Year', 'Sports day', 'B: Parents’ day', 'Concert']);
    expect((await eventsOn('anna')).map(i => i.title)).toEqual(['Graduation', 'Open day', 'Sports day', 'Concert']);
  }, 60_000);

  it('words the bell for one event “Date to be confirmed: <title>, <date>” and opens that event — for someone only one shared event is meant for (AC-EV-28)', async () => {
    const everyone = await add({ title: 'Sports day' });
    const bOnly = await addMonth('2027-11', { title: 'Concert', place: null, audience: branch(BRANCH.B) });
    expect((await share([everyone, bOnly])).status).toBe(200);
    const [toAnna] = await bellRowsTo('anna');
    expect(toAnna).toMatchObject({ title: 'Date to be confirmed: Sports day, Sun 20 Dec, 9:00 AM', link: `/teachers/t-anna/notices/events/${everyone}` });
    expect((await bellRowsTo('ben'))[0].title).toBe('School plan: 2 events, dates to be confirmed');
    // One event, a month in another year: the month and its year.
    const concert = await addMonth('2027-11', { title: 'Concert 2', place: null });
    await db.delete(notifications);
    expect((await share([concert])).status).toBe(200);
    expect((await bellRowsTo('anna'))[0].title).toBe('Date to be confirmed: Concert 2, November 2027');
  });

  it('sends no bell to someone who switched School events off, but the shared events are still on their board, unread (BR-EV-29)', async () => {
    await db.insert(notificationMutes).values({ id: 'mute-anna', userId: NB.anna.userId, kind: 'SCHOOL_EVENT', createdAt: new Date(NOW) });
    const id = await add();
    expect((await share([id])).status).toBe(200);
    expect(await bellRowsTo('anna')).toEqual([]);
    expect(await unread('anna')).toBe(1);
    expect((await bells()).length).toBe(STAFF.length - 2);
  });

  it('tells nobody outside the shared audiences, and the Operations Manager who shares isn’t told and has seen it', async () => {
    const id = await add({ audience: branch(BRANCH.A) });
    expect((await share([id], 'oli')).status).toBe(200);
    expect(await bells()).toEqual(bellsTo(but(AT_A, 'oli'), 'Date to be confirmed: Sports day, Sun 20 Dec, 9:00 AM'));
    expect(await seenBy(id)).toEqual(['oli']);
    expect(await eventsOn('ben')).toEqual([]);
  });
});

describe('School events — a share is all or nothing', () => {
  it('leaves out an event held as October 2026 on 3 December 2026 with the reason — and refuses a share that includes it, changing nothing (AC-EV-29)', async () => {
    to('2026-10-05T02:00:00Z');
    const october = await addMonth('2026-10', { title: 'Sports day', place: null });
    to('2026-12-03T02:00:00Z');
    const concert = await addMonth('2027-11', { title: 'Concert', place: null });
    const preview = (await shareCheck([october, concert])).body;
    expect(preview.shareable).toEqual([{ id: concert, title: 'Concert', version: 1 }]);
    expect(preview.leftOut).toEqual([{ id: october, title: 'Sports day', reason: 'The month has passed. Change it to share.' }]);
    const before = await snapshot();
    expect(await share([october, concert])).toMatchObject({ status: 400, body: { message: 'Sports day: The month has passed. Change it to share.' } });
    expect(await snapshot()).toEqual(before);
    expect(await bells()).toEqual([]);
    expect((await history(concert)).map(h => h.kind)).toEqual(['ADDED']);
  });

  it('refuses the whole share with 404 when one event was deleted, and 409 naming the one changed meanwhile — nothing shared, nobody told', async () => {
    const a = await add({ title: 'Concert' });
    const b = await add({ title: 'Fair' });
    const before = await snapshot();
    expect(await call('pat', 'POST', `${API}/share`, { items: [{ id: a, version: 1 }, { id: 'no-such-event', version: 1 }] }))
      .toMatchObject({ status: 404, body: { message: 'One of the events was deleted meanwhile. Check the plan again.' } });
    expect(await snapshot()).toEqual(before);
    ok(await edit(b, { place: 'Field' }, 'oli'));
    const after = await snapshot();
    expect(await call('pat', 'POST', `${API}/share`, { items: [{ id: a, version: 1 }, { id: b, version: 1 }] }))
      .toMatchObject({ status: 409, body: { message: 'Fair was changed meanwhile. Check the plan again.' } });
    expect(await snapshot()).toEqual(after);
    expect(await bells()).toEqual([]);
    expect(await db.select().from(schoolEventHistory).where(eq(schoolEventHistory.kind, 'SHARED'))).toEqual([]);
  });

  it('refuses an event already shared, a confirmed one, no events, the same event twice, and over 100 at once (BR-EV-36)', async () => {
    const tentative = await sharedEvent({ title: 'Concert' });
    const confirmed = await confirmedEvent({ title: 'Fair' });
    const planning = await add({ title: 'Plan' });
    const before = await snapshot();
    const items = async (...ids: string[]) => Promise.all(ids.map(async id => ({ id, version: (await row(id)).version })));
    expect(await call('pat', 'POST', `${API}/share`, { items: await items(planning, tentative) })).toMatchObject({ status: 400, body: { message: 'Concert: This event is already shared.' } });
    expect(await call('pat', 'POST', `${API}/share`, { items: await items(confirmed) })).toMatchObject({ status: 400, body: { message: 'Fair: Only a planned event can be shared.' } });
    expect(await call('pat', 'POST', `${API}/share`, { items: [] })).toMatchObject({ status: 400, body: { message: 'Choose at least one event.' } });
    expect(await call('pat', 'POST', `${API}/share`, { items: [...await items(planning), ...await items(planning)] }))
      .toMatchObject({ status: 400, body: { message: 'Each event can be chosen once.' } });
    expect((await call('pat', 'POST', `${API}/share`, { items: Array.from({ length: 101 }, (_, i) => ({ id: `e${i}`, version: 1 })) })).status).toBe(400);
    expect(await snapshot()).toEqual(before);
    expect(await bells()).toEqual([]);
  }, 60_000);
});

describe('School events — Share plan’s preview', () => {
  it('counts each staff member once across the picked events, gives the reason for each one left out, and lists the clashes of the ones that can go (BR-EV-36)', async () => {
    const forA = await add({ title: 'A day', audience: branch(BRANCH.A) });
    const forB = await add({ title: 'B day', audience: branch(BRANCH.B), firstDay: '2026-12-21', lastDay: '2026-12-21' });
    const shared = await sharedEvent({ title: 'Already shared', firstDay: '2026-12-22', lastDay: '2026-12-22' });
    const confirmed = await confirmedEvent({ title: 'Confirmed', firstDay: '2026-12-20', lastDay: '2026-12-20' });
    const r = (await shareCheck([forA, forB, shared, confirmed, forA])).body;
    expect(r.shareable.map((e: any) => e.title).sort()).toEqual(['A day', 'B day']);
    expect(r.leftOut.sort((x: any, y: any) => x.title.localeCompare(y.title))).toEqual([
      { id: shared, title: 'Already shared', reason: 'This event is already shared.' },
      { id: confirmed, title: 'Confirmed', reason: 'Only a planned event can be shared.' },
    ]);
    // Branch A (5) and Branch B (5) share Bo: 9 people.
    expect(r.staffCount).toBe(new Set([...AT_A, ...AT_B]).size);
    expect(r.staffCount).toBe(9);
    expect(r.clashes).toEqual([{ id: forA, title: 'A day', clashes: [{ id: confirmed, title: 'Confirmed', status: 'CONFIRMED', firstDay: '2026-12-20', lastDay: '2026-12-20' }] }]);
    expect(await call('pat', 'GET', `${API}/share-check?ids=${Array.from({ length: 101 }, (_, i) => `e${i}`).join(',')}`))
      .toMatchObject({ status: 400, body: { message: 'Choose fewer events.' } });
    expect((await call('anna', 'GET', `${API}/share-check?ids=${forA}`)).status).toBe(403);
  }, 60_000);
});
