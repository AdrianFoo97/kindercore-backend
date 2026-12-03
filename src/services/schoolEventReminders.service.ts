import { randomUUID } from 'crypto';
import { and, eq, gte, inArray, isNull, ne, or } from 'drizzle-orm';
import { db } from '../db/client.js';
import { schoolEventHistory, schoolEvents } from '../db/schema.js';
import { schoolEventMessage } from './notifications.logic.js';
import { notifyEachPerson } from './notifications.service.js';
import { malaysiaDate } from './staffAccess.service.js';
import { audienceMembers, audienceOf, currentStaff } from './staffAudience.service.js';
import { addDays, eventWhenLabel, reminderDue, type ReminderKind } from './schoolEvents.logic.js';
// Lock order (ADR 0022): the event row only — reminders never touch seen rows.

// School events' reminders (BR-EV-28; ADR 0023): a bell to the audience 7 days and 1 day before the first day, from
// 07:00 Malaysia time. Run at start-up and every few minutes. Each reminder is CLAIMED by a conditional update on the event
// (remindedWeekFor / remindedDayFor = its first day) in the same transaction as its history line and bells, so it's sent
// once — across restarts and several server processes — and a move of the dates sends again. A passed day is never sent.

/** How often the job looks for reminders due (so 07:00 means 07:00–07:05). */
export const EVENT_REMINDERS_EVERY_MS = 5 * 60 * 1000;

const CLAIM: Record<ReminderKind, 'remindedWeekFor' | 'remindedDayFor'> = { WEEK: 'remindedWeekFor', DAY: 'remindedDayFor' };

/** Sends the reminders due at `now`; returns how many events were reminded. */
export async function runEventReminders(now = new Date()): Promise<number> {
  const today = malaysiaDate(now);
  // Only events starting in 7 days or tomorrow can be due today (lastDay first, so the index range bounds the read).
  const candidates = await db.select({ id: schoolEvents.id }).from(schoolEvents).where(and(
    eq(schoolEvents.status, 'CONFIRMED'), gte(schoolEvents.lastDay, today), inArray(schoolEvents.firstDay, [addDays(today, 7), addDays(today, 1)]),
  ));
  if (!candidates.length) return 0;
  const staff = await currentStaff(now);
  let sent = 0;
  for (const { id } of candidates) {
    const claimed = await db.transaction(async tx => {
      // Read under the row lock and decide on it, so the bell goes to the audience and dates as they are now.
      const [e] = await tx.select().from(schoolEvents).where(eq(schoolEvents.id, id)).for('update');
      const kind = e ? reminderDue(e, now) : null;
      if (!e || !kind) return false;
      // The claim: only one run wins, and only while it's still Confirmed on that first day.
      const column = schoolEvents[CLAIM[kind]];
      const r = await tx.update(schoolEvents).set({ [CLAIM[kind]]: e.firstDay }).where(and(
        eq(schoolEvents.id, e.id), eq(schoolEvents.status, 'CONFIRMED'), eq(schoolEvents.firstDay, e.firstDay),
        or(isNull(column), ne(column, e.firstDay)),
      ));
      if (!((r as unknown as [{ affectedRows?: number }])[0]?.affectedRows)) return false;
      const people = audienceMembers(staff, audienceOf(e));
      await tx.insert(schoolEventHistory).values({
        id: randomUUID(), eventId: e.id, kind: 'REMINDED', byUserId: null, byName: null, at: now, detail: { reminder: kind, told: people.length },
      });
      const when = eventWhenLabel(e, malaysiaDate(now));
      await notifyEachPerson('SCHOOL_EVENT', teacherId => schoolEventMessage({
        teacherId, eventId: e.id, title: e.title, when, why: kind === 'WEEK' ? 'REMIND_WEEK' : 'REMIND_DAY',
      }), people.map(p => p.userId), { tx });
      return true;
    });
    if (claimed) sent += 1;
  }
  return sent;
}
