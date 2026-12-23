// Booked school visits on the staff board (staff-noticeboard.md §18, BR-NB-88..95; ADR 0060). A lead whose visit is
// booked ("Appt Confirmed") shows staff that a family is coming — its Malaysian day and start time, nothing else: no
// lead id, no child's or parent's name, phone or notes ever leaves the server (PDPA, BR-NB-89). Pure, unit-tested.

import { MALAYSIA_OFFSET_MS, malaysiaDate } from './staffAccess.service.js';

/** The most visits one board read looks at, nearest first (ADR 0060). */
export const BOARD_VISITS_LIMIT = 30;

/**
 * One row on the board: a day and start time (Malaysia), and how many visits start then ("2 school visits"). Never
 * unread, never pinned, never waiting — a visit is looked at, not read (BR-NB-92, 95). `id` is only a list key.
 */
export interface BoardVisit {
  type: 'VISIT';
  id: string;
  /** 'YYYY-MM-DD', Malaysia. */
  day: string;
  /** Minutes after midnight, Malaysia. */
  startMinute: number;
  count: number;
  pinned: false;
  waiting: false;
  seen: true;
}

/** Visits starting from here show: midnight today in Malaysia, so one stays all its day and is gone the next (BR-NB-88). */
export const visitsShowFrom = (now: Date): Date => new Date(`${malaysiaDate(now)}T00:00:00+08:00`);

const malaysiaMinute = (at: Date): number => {
  const local = new Date(at.getTime() + MALAYSIA_OFFSET_MS);
  return local.getUTCHours() * 60 + local.getUTCMinutes();
};

/** The board's visit rows from start times in order, nearest first; visits at the same day and minute share one row. */
export function visitRows(starts: Date[]): BoardVisit[] {
  const rows: BoardVisit[] = [];
  for (const at of starts) {
    const day = malaysiaDate(at);
    const startMinute = malaysiaMinute(at);
    const last = rows.at(-1);
    if (last && last.day === day && last.startMinute === startMinute) { last.count += 1; continue; }
    rows.push({ type: 'VISIT', id: `visit-${day}-${startMinute}`, day, startMinute, count: 1, pinned: false, waiting: false, seen: true });
  }
  return rows;
}
