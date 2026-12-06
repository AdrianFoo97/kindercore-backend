// A staff member's employment dates (staff-records.md §14, BR-STAFF-19..22): the confirmation date — the day probation
// ended and they were confirmed — sits between their join date and their last working day, and is never in the
// future. Days are Malaysian 'YYYY-MM-DD'; callers pass `today`. Pure, unit-tested; the browser has a copy with the same
// words (pages/teachers/staffDates.ts).

/** Why this confirmation date can't be saved with these other dates, or null. A missing confirmation date is fine. */
export function confirmationProblem(confirmed: string | null, joined: string | null, lastDay: string | null, today: string): string | null {
  if (!confirmed) return null;
  if (confirmed > today) return 'The confirmation date can’t be in the future.';
  if (joined && confirmed < joined) return 'The confirmation date can’t be before the join date.';
  if (lastDay && confirmed > lastDay) return 'The confirmation date can’t be after the last working day.';
  return null;
}

/** A stored date (a Date at midnight UTC, or 'YYYY-MM-DD…') as its 'YYYY-MM-DD' day; null stays null. */
export const dayOf = (d: Date | string | null | undefined): string | null =>
  !d ? null : typeof d === 'string' ? d.slice(0, 10) : d.toISOString().slice(0, 10);
