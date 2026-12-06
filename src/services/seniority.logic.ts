// Seniority wages (staff-records.md §14.6, §15; BR-STAFF-29..50): basic pay never changes — each yearly increment is a
// dated RM amount that raises a person's "Seniority wages" allowance. A month's seniority wages is the sum of the
// increments effective in or before that month (an increment counts for the whole month it starts in, so past months
// never change); for hourly staff each increment is per hour, × their monthly hours. When the next increment is due is
// worked out from a school-wide setting (count from the confirmation or join date, + N months, then every 12 months) —
// never stored. Pure, unit-tested; payroll, staff cost, EPF / SOCSO / EIS and the salary breakdown all use these.

export interface Increment { amount: number; effectiveDate: Date | string }
/** A school's setting: which date it counts from and how many months after it the first increment falls. */
export interface IncrementSetting { basis: 'confirmation' | 'join'; offsetMonths: number }

export const SENIORITY_BASIS_SETTING = 'seniority_increment_basis';
export const SENIORITY_OFFSET_SETTING = 'seniority_increment_offset_months';
export const SENIORITY_OFFSET_MAX = 24;
/** The pay line's name — HR and the person themselves both see it named. */
export const SENIORITY_LABEL = 'Seniority Wages';

const dayOf = (d: Date | string) => (typeof d === 'string' ? d.slice(0, 10) : d.toISOString().slice(0, 10));
/** A local Date's month as 'YYYY-MM' (payroll builds its month dates locally). */
const monthOfLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/** The seniority rate as of a month: the increments effective in or before it, summed (RM a month, or RM an hour). */
export function seniorityRate(increments: Increment[], asOf: Date): number {
  const month = monthOfLocal(asOf);
  return increments.reduce((s, i) => (dayOf(i.effectiveDate).slice(0, 7) <= month ? s + i.amount : s), 0);
}

/** Planned monthly hours — the one copy of hourly pay's hours: (end − start), less 1 h on a 6 h+ day, × days × 4.33. */
export function monthlyHoursOf(t: { workStartMinute: number | null; workEndMinute: number | null; workDays: unknown }): number {
  const raw = t.workStartMinute != null && t.workEndMinute != null ? (t.workEndMinute - t.workStartMinute) / 60 : 0;
  const perDay = raw >= 6 ? raw - 1 : raw;
  const days = Array.isArray(t.workDays) ? t.workDays.length : 0;
  return perDay * days * 4.33;
}

/** A month's seniority wages in RM: the rate, × monthly hours for hourly staff (BR-STAFF-42). */
export function seniorityPay(t: { salaryType: string | null; isFixedSalary?: boolean | null; workStartMinute: number | null; workEndMinute: number | null; workDays: unknown }, increments: Increment[], asOf: Date): number {
  const rate = seniorityRate(increments, asOf);
  if (!rate) return 0;
  const type = t.salaryType ?? (t.isFixedSalary ? 'fixed' : 'formula');
  return type === 'hourly' ? rate * monthlyHoursOf(t) : rate;
}

/** `day` moved by `months`, keeping the day of month — or the month's last day when it has no such day (31 Jan + 1 → 28/29 Feb). */
export function addMonthsClamped(day: string, months: number): string {
  const [y, m, d] = day.slice(0, 10).split('-').map(Number);
  const total = (y * 12 + (m - 1)) + months;
  const ny = Math.floor(total / 12);
  const nm = total % 12;
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return `${ny}-${String(nm + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

export type NextDue =
  | { kind: 'DUE'; day: string }
  | { kind: 'NO_SETTING' }
  | { kind: 'NO_CONFIRMATION' }
  | { kind: 'LEFT' };

/**
 * When their next seniority wages increment is due (BR-STAFF-29..35): the first falls N months after the chosen date,
 * then every 12 months; the next is the first of those on or after `today`. Not set up → NO_SETTING; counting from
 * confirmation with none → NO_CONFIRMATION (never falls back to the join date); past their last working day → LEFT.
 */
export function nextIncrementDue(
  setting: IncrementSetting | null, dates: { joined: string | null; confirmed: string | null; lastDay: string | null }, today: string,
): NextDue {
  if (!setting) return { kind: 'NO_SETTING' };
  const base = setting.basis === 'confirmation' ? dates.confirmed : dates.joined;
  if (!base) return setting.basis === 'confirmation' ? { kind: 'NO_CONFIRMATION' } : { kind: 'NO_SETTING' };
  let due = addMonthsClamped(base, setting.offsetMonths);
  for (let n = 1; due < today && n < 200; n++) due = addMonthsClamped(base, setting.offsetMonths + 12 * n);
  if (dates.lastDay && due > dates.lastDay) return { kind: 'LEFT' };
  return { kind: 'DUE', day: due };
}

/** The school's setting from stored values, or null until both are set (no default is assumed — BR-STAFF-30). */
export function incrementSettingOf(basis: unknown, offset: unknown): IncrementSetting | null {
  const b = basis === 'confirmation' || basis === 'join' ? basis : null;
  const n = typeof offset === 'number' ? offset : typeof offset === 'string' && offset.trim() !== '' ? Number(offset) : NaN;
  if (!b || !Number.isInteger(n) || n < 0 || n > SENIORITY_OFFSET_MAX) return null;
  return { basis: b, offsetMonths: n };
}

/** Why this increment can't be saved, or null: an amount above 0 and a real date. */
export function incrementProblem(amount: unknown, effectiveDate: unknown): string | null {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) return 'Enter an amount above RM 0.';
  if (amount > 100000) return 'That amount looks too large — check it.';
  if (typeof effectiveDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) return 'Choose the date it starts.';
  return null;
}
