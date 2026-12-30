// Staff who have left can't use the app. "Left" = their Last Working Day
// (Teacher.resignedAt) is before today — they can still sign in ON their last
// day, and are locked out from the day after. Days are the centre's own
// calendar (Malaysia, UTC+8), so the cut-off is midnight in Malaysia, not UTC.
// Used by login (refuses to sign in) and authMiddleware (ends sessions that
// are already open), so the rule lives in exactly one place.

export const MALAYSIA_OFFSET_MS = 8 * 60 * 60 * 1000;

/** The Malaysian calendar date of an instant, as 'YYYY-MM-DD'. */
export function malaysiaDate(at: Date): string {
  return new Date(at.getTime() + MALAYSIA_OFFSET_MS).toISOString().slice(0, 10);
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** The Monday of the week a 'YYYY-MM-DD' day is in — weeks run Monday to Sunday on the Malaysian calendar (the one copy). */
export function mondayOf(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  const sinceMonday = (d.getUTCDay() + 6) % 7; // Mon = 0 … Sun = 6
  return new Date(d.getTime() - sinceMonday * DAY_MS).toISOString().slice(0, 10);
}

/** The day before a 'YYYY-MM-DD' day. */
export const dayBefore = (day: string): string => new Date(Date.parse(`${day}T00:00:00Z`) - DAY_MS).toISOString().slice(0, 10);

/** The Malaysian calendar month `at` falls in, 0 = January. */
export const malaysiaMonthIndex = (at: Date): number => Number(malaysiaDate(at).slice(5, 7)) - 1;

/** The first instant of the Malaysian calendar month `at` falls in (midnight on the 1st, Malaysia time). */
export function malaysiaMonthStart(at: Date): Date {
  const [y, m] = malaysiaDate(at).split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1) - MALAYSIA_OFFSET_MS);
}

/** True once the day after the last working day has started in Malaysia. */
export function hasLeft(resignedAt: Date | null | undefined, now = new Date()): boolean {
  return !!resignedAt && malaysiaDate(resignedAt) < malaysiaDate(now);
}

/** A current member of staff: an active record whose Last Working Day hasn't passed — the one copy. */
export function isCurrentStaff(t: { isActive: boolean; resignedAt: Date | null | undefined }, now = new Date()): boolean {
  return t.isActive && !hasLeft(t.resignedAt, now);
}

/** Their Last Working Day as a Malaysian date ('YYYY-MM-DD'), or null when none is saved. */
export function lastWorkingDayOf(resignedAt: Date | null | undefined): string | null {
  return resignedAt ? malaysiaDate(resignedAt) : null;
}

export const STAFF_LEFT_CODE = 'STAFF_LEFT';

/** What a former staff member is told when they try to sign in — just that the account is inactive (not their dates). */
export const STAFF_LEFT_MESSAGE = 'This account is inactive. Please contact the office if this is a mistake.';
