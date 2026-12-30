import { and, asc, eq, gte, isNull } from 'drizzle-orm';
import { db } from '../db/client.js';
import { leads } from '../db/schema.js';
import { NOTICE_KINDS, type CategoryTag } from './noticeKinds.logic.js';
import { BOARD_VISITS_LIMIT, visitRows, visitsShowFrom, type BoardVisit } from './schoolVisits.logic.js';

// Booked school visits on the staff board (staff-noticeboard.md §18; ADR 0060) — read live from the leads on every board
// load, never copied: a moved visit shows its new time, and a lead no longer Appt Confirmed, made a tentative slot or
// deleted drops off at once (BR-NB-90). Only the start time is read — the lead's personal data never loads (BR-NB-89).

/**
 * The board's visits, nearest first: Appt Confirmed, not deleted, not a tentative slot, on today (Malaysia) or later. Every
 * staff member the board serves sees them all — a lead has no branch (BR-NB-91). Each carries the School visits kind (ADR 0075).
 */
export async function boardVisitsFor(now: Date): Promise<(BoardVisit & { category: CategoryTag })[]> {
  const rows = await db.select({ start: leads.appointmentStart }).from(leads).where(and(
    eq(leads.status, 'APPOINTMENT_BOOKED'), isNull(leads.deletedAt), eq(leads.appointmentIsPlaceholder, false),
    gte(leads.appointmentStart, visitsShowFrom(now)),
  )).orderBy(asc(leads.appointmentStart)).limit(BOARD_VISITS_LIMIT);
  return visitRows(rows.flatMap(r => (r.start ? [r.start] : []))).map(v => ({ ...v, category: NOTICE_KINDS.SCHOOL_VISITS }));
}
