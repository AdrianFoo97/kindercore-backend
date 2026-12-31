import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { inArray } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { systemSettings } from '../../db/schema.js';
import { BOARD_SWITCH_KEYS } from '../../services/noticeKinds.logic.js';
import { SHOW_DAYS_SETTING } from '../../services/staffNotices.logic.js';
import { NOW, call, cancel, confirmedEvent, fresh, ok, see, setUp, tearDown, to, type Who } from './schoolEventsHttp.js';

// School events on the staff Notices board with Settings → Staff notices → "Upcoming events" switched off
// (staff-noticeboard.md §24, Q35 (b): BR-NB-115, 139 to 141; AC-NB-135, 136), over real HTTP with the clock faked. Off,
// there's no Upcoming events group: every upcoming event, and a cancelled one until its due day, is a Latest row, placed
// by when staff were last told, kept until it ends whatever "Keep in Latest for" says, and unread until opened. Switched
// on again, the next 2 are pinned and no event is in Latest.

const SETTING_KEYS = [BOARD_SWITCH_KEYS.EVENTS, SHOW_DAYS_SETTING];
const boardOf = async (who: Who) => (await call(who, 'GET', '/api/staff-notices')).body as any[];
const eventsOn = async (who: Who) => (await boardOf(who)).filter(i => i.type === 'EVENT');
const pastOf = async (who: Who) => (await call(who, 'GET', '/api/staff-notices/past')).body as any[];
const unread = async (who: Who) => (await call(who, 'GET', '/api/staff-notices/summary')).body.unread as number;
/** HR switches Settings → Staff notices → "Upcoming events" on or off. */
async function upcomingEvents(on: boolean) {
  const r = await call('hana', 'PATCH', `/api/settings/${BOARD_SWITCH_KEYS.EVENTS}`, { value: on });
  expect(r.status, JSON.stringify(r.body)).toBe(200);
}
/** "Event 1" to "Event 4", confirmed, a week apart from Thursday 3 December — soonest first. */
async function fourEvents(): Promise<string[]> {
  const ids: string[] = [];
  for (const [n, day] of ['2026-12-03', '2026-12-10', '2026-12-17', '2026-12-24'].entries()) {
    ids.push(await confirmedEvent({ title: `Event ${n + 1}`, firstDay: day, lastDay: day }));
  }
  return ids;
}
const clearSettings =() => db.delete(systemSettings).where(inArray(systemSettings.key, SETTING_KEYS));

beforeAll(setUp, 120_000);
beforeEach(async () => { await fresh(); await clearSettings(); });
afterEach(() => { vi.useRealTimers(); });
afterAll(async () => { await clearSettings(); await tearDown(); });

describe('School events — in Latest with Upcoming events switched off', () => {
  it('shows every upcoming event and a cancelled one still to come as Latest rows, newest told first among the other rows — none pinned, the completed one in Past notices (AC-NB-135)', async () => {
    to('2026-11-20T02:00:00Z');
    await confirmedEvent({ title: 'Open day', firstDay: '2026-11-25', lastDay: '2026-11-25' });
    // Told one by one on 1 December (Malaysia 9:00 to 9:50 AM); the Picnic's cancellation tells staff last.
    to('2026-12-01T01:00:00Z');
    await confirmedEvent({ title: 'Sports day' });
    to('2026-12-01T01:10:00Z');
    await confirmedEvent({ title: 'Concert', firstDay: '2026-12-03', lastDay: '2026-12-03' });
    to('2026-12-01T01:20:00Z');
    const picnic = await confirmedEvent({ title: 'Picnic', firstDay: '2026-12-14', lastDay: '2026-12-14' });
    to('2026-12-01T01:30:00Z');
    await confirmedEvent({ title: 'Fair', firstDay: '2026-12-28', lastDay: '2026-12-28' });
    to('2026-12-01T01:35:00Z');
    const posted = await call('hana', 'POST', '/api/staff-notices', {
      title: 'Staff meeting', body: 'Friday 3pm in the hall.', audience: { everyone: true, branchIds: [], departmentIds: [] },
      pinned: false, asksConfirm: false, showUntil: null, effectiveFrom: null, action: 'post',
    });
    expect(posted.status, JSON.stringify(posted.body)).toBe(201);
    to('2026-12-01T01:40:00Z');
    await confirmedEvent({ title: 'Carols', firstDay: '2026-12-23', lastDay: '2026-12-23' });
    to('2026-12-01T01:50:00Z');
    ok(await cancel(picnic, 'Rain'));
    to(NOW);
    await upcomingEvents(false);

    const board = (await boardOf('anna')).filter(i => i.type === 'EVENT' || i.type === 'NOTICE');
    expect(board.map(i => i.title)).toEqual(['Picnic', 'Carols', 'Staff meeting', 'Fair', 'Concert', 'Sports day']);
    for (const e of board.filter(i => i.type === 'EVENT')) {
      expect({ title: e.title, pinned: e.pinned, latest: e.latest, rank: 'upcomingRank' in e }).toEqual({ title: e.title, pinned: false, latest: true, rank: false });
    }
    expect(board.find(i => i.title === 'Picnic')).toMatchObject({ status: 'CANCELLED', phase: 'CANCELLED', reason: 'Rain' });
    expect((await pastOf('anna')).map(i => i.title)).toEqual(['Open day']);
  }, 30_000);

  it('counts each unopened event in Latest in the Notices tab’s number — 2 of 4 with the cancelled one opened, 3 for someone who hasn’t opened it (AC-NB-135)', async () => {
    const [first, second] = await fourEvents();
    const picnic = await confirmedEvent({ title: 'Picnic', firstDay: '2026-12-14', lastDay: '2026-12-14' });
    ok(await cancel(picnic, 'Rain'));
    await upcomingEvents(false);
    // Anna opened 2 of the 4 and the cancelled one; Ben the same 2 but not the cancelled one.
    await see(first, 'anna', 'ben');
    await see(second, 'anna', 'ben');
    await see(picnic, 'anna');
    expect(await unread('anna')).toBe(2);
    expect(await unread('ben')).toBe(3);
  }, 30_000);

  it('keeps an event told 20 days ahead in Latest past “Keep in Latest for” 7 days, until its day ends — then it’s in Past notices (AC-NB-135; BR-NB-141)', async () => {
    const party = await confirmedEvent({ title: 'Christmas party', firstDay: '2026-12-21', lastDay: '2026-12-21' });
    await upcomingEvents(false);
    for (const moment of ['2026-12-15T02:00:00Z', '2026-12-21T10:00:00Z']) { // 14 days on; 6 PM on its day in Malaysia
      to(moment);
      expect((await eventsOn('anna')).map(e => [e.id, e.latest]), moment).toEqual([[party, true]]);
    }
    to('2026-12-22T02:00:00Z');
    expect(await eventsOn('anna')).toEqual([]);
    expect((await pastOf('anna')).map(i => [i.title, i.endedOn])).toEqual([['Christmas party', '2026-12-21']]);
  }, 30_000);

  it('pins the next 2 again and puts no event in Latest once switched back on — the tab counts the pinned 2, and still 2 when the first ends (AC-NB-135, 136)', async () => {
    await fourEvents();
    await upcomingEvents(false);
    await upcomingEvents(true);
    const shape = async () => (await eventsOn('anna')).map(e => [e.title, e.pinned, e.upcomingRank ?? null, e.latest]).sort();
    expect(await shape()).toEqual([['Event 1', true, 0, false], ['Event 2', true, 1, false], ['Event 3', false, null, false], ['Event 4', false, null, false]]);
    expect(await unread('anna')).toBe(2);
    to('2026-12-04T02:00:00Z'); // Event 1 ended yesterday
    expect(await shape()).toEqual([['Event 2', true, 0, false], ['Event 3', true, 1, false], ['Event 4', false, null, false]]);
    expect(await unread('anna')).toBe(2);
  }, 30_000);
});
