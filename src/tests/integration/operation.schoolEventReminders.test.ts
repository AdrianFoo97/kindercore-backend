import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, vi } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { db } from '../../db/client.js';
import { notificationMutes, notifications, schoolEventHistory } from '../../db/schema.js';
import { runEventReminders } from '../../services/schoolEventReminders.service.js';
import { NB } from '../fixtures/staffNotices.js';
import {
  NOW, STAFF, add, bells, bellsTo, but, cancel, confirm, confirmedEvent, edit, fresh, history, ok, row, see, seenBy, setUp, tearDown, to,
} from './schoolEventsHttp.js';

// School events' reminders (school-events.md BR-EV-28, AC-EV-20; ADR 0023): the job the server runs every 5 minutes, run
// here at chosen moments on the real test database. A bell "<title> is in 7 days" on the day 7 days before the first day
// and "<title> is tomorrow" the day before, from 07:00 Malaysia time (23:00 UTC the evening before); each claimed on the
// event so it's sent once — across runs, restarts and processes — and sent again when the dates move. Bells go to the
// whole audience (no manager acted), never to someone who switched them off, and a reminder changes nothing else.

/** 07:00 in Malaysia on `day` (23:00 UTC the evening before), plus `minutes`. */
const at7 = (day: string, minutes = 0) => {
  const d = new Date(`${day}T00:00:00Z`);
  return new Date(d.getTime() - 60 * 60 * 1000 + minutes * 60 * 1000);
};
const reminded = async (id: string) => (await history(id)).filter(h => h.kind === 'REMINDED').map(h => h.detail);
/** Runs the job at 07:00 on each day from `from` to `to`, and lists "WEEK 2026-12-13"-style what each day sent (from the bells' words). */
async function dailyRuns(from: string, last: string): Promise<string[]> {
  const sent: string[] = [];
  for (let d = from; d <= last; d = new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)) {
    const before = (await bells()).length;
    await runEventReminders(at7(d));
    const now = await bells();
    if (now.length > before) sent.push(`${d}: ${[...new Set(now.slice().map(b => b.split(': ')[1]))].filter(t => / is (in 7 days|tomorrow)$/.test(t)).join(', ')}`);
    await db.delete(notifications);
  }
  return sent;
}

beforeAll(setUp, 120_000);
beforeEach(fresh);
afterEach(() => { vi.useRealTimers(); });
afterAll(tearDown);

describe('School events — reminders 7 days and 1 day before', () => {
  it('sends “is in 7 days” from 07:00 Malaysia time on the day a week before — not at 06:59 — to the whole audience, with a history line and the claim; a second run sends nothing (AC-EV-20)', async () => {
    const id = await confirmedEvent(); // 20 December, confirmed on 1 December
    expect(await runEventReminders(new Date('2026-12-12T22:59:00Z'))).toBe(0); // 06:59 on 13 December
    expect(await bells()).toEqual([]);
    expect(await runEventReminders(new Date('2026-12-12T23:00:00Z'))).toBe(1); // 07:00
    // Nobody acted, so the manager who confirmed it is reminded too.
    expect(await bells()).toEqual(bellsTo(STAFF, 'Sports day is in 7 days'));
    const [toAnna] = await db.select().from(notifications).where(eq(notifications.userId, NB.anna.userId));
    expect(toAnna).toMatchObject({ kind: 'SCHOOL_EVENT', body: null, link: `/teachers/t-anna/notices/events/${id}` });
    expect(await reminded(id)).toEqual([{ reminder: 'WEEK', told: STAFF.length }]);
    expect((await history(id))[0]).toMatchObject({ kind: 'REMINDED', byName: null });
    expect(await row(id)).toMatchObject({ remindedWeekFor: '2026-12-20', remindedDayFor: null });
    expect(await runEventReminders(new Date('2026-12-12T23:05:00Z'))).toBe(0);
    expect(await runEventReminders(new Date('2026-12-13T15:59:00Z'))).toBe(0); // late that night — still claimed
    expect((await bells()).length).toBe(STAFF.length);
    expect(await reminded(id)).toHaveLength(1);
  });

  it('sends a reminder exactly once when two runs look at the same moment', async () => {
    const id = await confirmedEvent();
    const runs = await Promise.all([runEventReminders(at7('2026-12-13')), runEventReminders(at7('2026-12-13')), runEventReminders(at7('2026-12-13'))]);
    expect(runs.reduce((a, b) => a + b, 0)).toBe(1);
    const sent = await bells();
    expect(sent).toEqual(bellsTo(STAFF, 'Sports day is in 7 days'));
    expect(await reminded(id)).toHaveLength(1);
  });

  it('reminds on 13 and 19 December for an event on the 20th — “is tomorrow” the day before — and on no other day (AC-EV-20)', async () => {
    const id = await confirmedEvent();
    expect(await dailyRuns('2026-12-01', '2026-12-31')).toEqual(['2026-12-13: Sports day is in 7 days', '2026-12-19: Sports day is tomorrow']);
    expect(await row(id)).toMatchObject({ remindedWeekFor: '2026-12-20', remindedDayFor: '2026-12-20' });
    expect(await reminded(id)).toEqual([{ reminder: 'DAY', told: STAFF.length }, { reminder: 'WEEK', told: STAFF.length }]);
  });

  it('sends only the day-before reminder for an event confirmed 4 days ahead — a passed reminder day is never sent late (AC-EV-20)', async () => {
    await confirmedEvent({ firstDay: '2026-12-05', lastDay: '2026-12-05' });
    expect(await dailyRuns('2026-12-01', '2026-12-06')).toEqual(['2026-12-04: Sports day is tomorrow']);
  });

  it('sends no reminder for a Planning or cancelled event (AC-EV-20)', async () => {
    const planning = await add({ title: 'Concert' });
    const cancelled = await confirmedEvent({ title: 'Fair' });
    ok(await cancel(cancelled, 'No hall'));
    await db.delete(notifications);
    expect(await dailyRuns('2026-12-12', '2026-12-20')).toEqual([]);
    expect([...(await reminded(planning)), ...(await reminded(cancelled))]).toEqual([]);
  });

  it('reminds again for new dates after the week reminder went — but not again when moved back to the dates already reminded (AC-EV-20)', async () => {
    const id = await confirmedEvent();
    expect(await runEventReminders(at7('2026-12-13'))).toBe(1);
    to('2026-12-13T02:00:00Z'); // 10 AM: moved to the 27th
    ok(await edit(id, { firstDay: '2026-12-27', lastDay: '2026-12-27' }));
    ok(await edit(id, { firstDay: '2026-12-20', lastDay: '2026-12-20' })); // …and straight back to the 20th
    expect(await runEventReminders(at7('2026-12-13', 185))).toBe(0); // the 20th's week reminder already went
    ok(await edit(id, { firstDay: '2026-12-27', lastDay: '2026-12-27' })); // the 27th after all
    await db.delete(notifications);
    expect(await dailyRuns('2026-12-14', '2026-12-31')).toEqual(['2026-12-20: Sports day is in 7 days', '2026-12-26: Sports day is tomorrow']);
  });

  it('reminds for a best-guess 9 January after the 20 December reminder went — and for 16 January once it moves again — never for the dates it left (AC-EV-41)', async () => {
    const id = await confirmedEvent(); // 20 December
    expect(await runEventReminders(at7('2026-12-13'))).toBe(1); // its week reminder went
    to('2026-12-14T02:00:00Z'); // haze: a best guess
    ok(await edit(id, { firstDay: '2027-01-09', lastDay: '2027-01-09' }));
    expect((await row(id)).status).toBe('CONFIRMED');
    await db.delete(notifications);
    expect(await dailyRuns('2026-12-15', '2027-01-02')).toEqual(['2027-01-02: Sports day is in 7 days']);
    to('2027-01-03T02:00:00Z'); // the real date is known
    ok(await edit(id, { firstDay: '2027-01-16', lastDay: '2027-01-16' }));
    await db.delete(notifications);
    expect(await dailyRuns('2027-01-04', '2027-01-20')).toEqual(['2027-01-09: Sports day is in 7 days', '2027-01-15: Sports day is tomorrow']);
    expect(await row(id)).toMatchObject({ remindedWeekFor: '2027-01-16', remindedDayFor: '2027-01-16' });
  }, 60_000);

  it('sends no separate reminder on the day it’s confirmed or changed — the bell stands in — but a change after 07:00 still sends Changed (AC-EV-20)', async () => {
    to('2026-12-13T02:00:00Z'); // 10 AM on 13 December, a week before the 20th
    const id = await add();
    ok(await confirm(id));
    expect(await bells()).toEqual(bellsTo(but(STAFF, 'pat'), 'School event: Sports day, Sun 20 Dec, 9:00 AM'));
    await db.delete(notifications);
    expect(await runEventReminders(new Date('2026-12-13T02:05:00Z'))).toBe(0);
    // The day before: the 07:00 reminder goes, then a change of place at 3 PM still sends Changed.
    expect(await runEventReminders(at7('2026-12-19'))).toBe(1);
    to('2026-12-19T07:00:00Z');
    ok(await edit(id, { place: 'Field' }));
    expect(await bells()).toEqual([...bellsTo(STAFF, 'Sports day is tomorrow'), ...bellsTo(but(STAFF, 'pat'), 'Changed: Sports day, now Sun 20 Dec, 9:00 AM')].sort());
    expect(await runEventReminders(new Date('2026-12-19T07:05:00Z'))).toBe(0);
  });

  it('sends no reminder bell to someone who switched School events off (AC-EV-21)', async () => {
    await db.insert(notificationMutes).values({ id: 'mute-anna', userId: NB.anna.userId, kind: 'SCHOOL_EVENT', createdAt: new Date(NOW) });
    await confirmedEvent();
    expect(await runEventReminders(at7('2026-12-13'))).toBe(1);
    expect(await bells()).toEqual(bellsTo(but(STAFF, 'anna'), 'Sports day is in 7 days'));
  });

  it('changes nothing else: seen stays seen, and the version and who last changed it are kept (BR-EV-23)', async () => {
    const id = await confirmedEvent();
    await see(id, 'anna', 'ben');
    const before = await row(id);
    expect(await runEventReminders(at7('2026-12-13'))).toBe(1);
    expect(await seenBy(id)).toEqual(['anna', 'ben', 'pat']);
    const after = await row(id);
    expect([after.version, after.updatedAt, after.updatedByName, after.lastToldAt]).toEqual([before.version, before.updatedAt, before.updatedByName, before.lastToldAt]);
  });

  it('keeps no claim or history line when its bells can’t be saved — the next run sends them', async () => {
    const id = await confirmedEvent();
    await db.execute(sql.raw('RENAME TABLE `Notification` TO `Notification_away`'));
    try {
      await expect(runEventReminders(at7('2026-12-13'))).rejects.toThrow();
    } finally {
      await db.execute(sql.raw('RENAME TABLE `Notification_away` TO `Notification`'));
    }
    expect(await row(id)).toMatchObject({ remindedWeekFor: null });
    expect(await db.select().from(schoolEventHistory).where(eq(schoolEventHistory.kind, 'REMINDED'))).toEqual([]);
    expect(await runEventReminders(at7('2026-12-13', 5))).toBe(1);
    expect(await bells()).toEqual(bellsTo(STAFF, 'Sports day is in 7 days'));
  });
});
