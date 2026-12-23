// Medical claims (medical-claims.md BR-MED-1 to 31; ADR 0059): the one copy of the rules — periods, limits, what is left,
// what a claim approves, its status and every refusal's reason. Pure; the service runs it under the person's lock and the
// screens mirror the limits (api/medicalClaims.ts, kept in step by a parity test).

/** Whole sen, so money is exact (no floating point): RM 99,999.99 is the most any amount may be (BR-MED-1, 3, 8). */
export const MAX_SEN = 9_999_999;
export const CLINIC_MAX = 120;
export const NOTE_MAX = 500;
export const REFERENCE_MAX = 60;
export const NOT_PAID_REASON_MAX = 500;

/** Receipts (BR-MED-8): optional, up to 3, each a photo or a PDF of at most 10 MB. */
const MB = 1024 * 1024;
export const MAX_RECEIPTS = 3;
export const MAX_RECEIPT_BYTES = 10 * MB;
export const RECEIPT_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const RECEIPT_DOCUMENT_TYPES = ['application/pdf'] as const;
export const RECEIPT_TYPE_MESSAGE = 'Only photos (JPG, PNG, WebP) or PDF documents can be added.';
export const RECEIPTS_TOO_MANY = `Add up to ${MAX_RECEIPTS} files.`;
export const RECEIPT_TOO_BIG = `A photo or document must be under ${MAX_RECEIPT_BYTES / MB} MB.`;

export const PERIODS = ['MONTH', 'QUARTER', 'YEAR'] as const;
export type Period = typeof PERIODS[number];

/** The school's limit (setting `medical_claim_limit`). Missing = not set up: no claim can be recorded (BR-MED-4). */
export interface SchoolLimit { amountSen: number; period: Period }

export const MEDICAL_CLAIM_LIMIT_SETTING = 'medical_claim_limit';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** One calendar period (BR-MED-2): its key ("2026-12", "2026-Q4", "2026"), first and last day, and its name. */
export interface PeriodWindow { key: string; from: string; to: string; label: string }

const pad = (n: number) => String(n).padStart(2, '0');
const lastDayOf = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** The Malaysian calendar month, quarter or year holding this day ('YYYY-MM-DD') — by the visit date (BR-MED-9). */
export function periodOf(day: string, period: Period): PeriodWindow {
  const y = Number(day.slice(0, 4));
  const m = Number(day.slice(5, 7));
  if (period === 'YEAR') return { key: String(y), from: `${y}-01-01`, to: `${y}-12-31`, label: String(y) };
  if (period === 'MONTH') {
    return { key: `${y}-${pad(m)}`, from: `${y}-${pad(m)}-01`, to: `${y}-${pad(m)}-${pad(lastDayOf(y, m))}`, label: `${MONTHS[m - 1]} ${y}` };
  }
  const q = Math.ceil(m / 3);
  const first = q * 3 - 2;
  const last = q * 3;
  return {
    key: `${y}-Q${q}`, from: `${y}-${pad(first)}-01`, to: `${y}-${pad(last)}-${pad(lastDayOf(y, last))}`,
    label: `${MONTHS[first - 1]} to ${MONTHS[last - 1]} ${y}`,
  };
}

/** The window a period key names ("2026-12", "2026-Q4", "2026"), or null when it isn't one of this period's keys. */
export function periodFromKey(key: string, period: Period): PeriodWindow | null {
  const first = period === 'YEAR' ? (/^(\d{4})$/.exec(key) && `${key}-01-01`)
    : period === 'MONTH' ? (/^(\d{4})-(0[1-9]|1[0-2])$/.exec(key) && `${key}-01`)
    : (() => { const q = /^(\d{4})-Q([1-4])$/.exec(key); return q && `${q[1]}-${pad(Number(q[2]) * 3 - 2)}-01`; })();
  return first ? periodOf(first, period) : null;
}

/** The person's limit: their own (0 allowed: not covered), else the school's (BR-MED-3). */
export const limitOf = (school: SchoolLimit, ownSen: number | null): number => ownSen ?? school.amountSen;

/** What the person's claims in one period have used: their approved amounts (BR-MED-10). */
export const usedIn = (claims: readonly { approvedSen: number }[]): number => claims.reduce((s, c) => s + c.approvedSen, 0);

/** What is left: the limit less what is used, never below nothing (BR-MED-6, 10). */
export const leftOf = (limitSen: number, usedSen: number): number => Math.max(0, limitSen - usedSen);

/** Pay up to the limit (BR-MED-11): the amount claimed, or what is left if that is less. */
export const approvedFor = (amountSen: number, leftSen: number): number => Math.min(amountSen, leftSen);

export type ClaimStatus = 'TO_PAY' | 'PAID' | 'NOTHING_TO_PAY';

/** Worked out, never stored (BR-MED-15): nothing approved = Nothing to pay; paid = Paid; else To pay. */
export function statusOf(c: { approvedSen: number; paidOn: string | null }): ClaimStatus {
  if (c.approvedSen === 0) return 'NOTHING_TO_PAY';
  return c.paidOn ? 'PAID' : 'TO_PAY';
}

/** BR-MED-12's fact, worded by the screen: all of it approved, or less because the limit was reached. */
export type Approval = 'FULL' | 'LIMIT_REACHED';
export const approvalOf = (c: { amountSen: number; approvedSen: number }): Approval =>
  (c.approvedSen < c.amountSen ? 'LIMIT_REACHED' : 'FULL');

/** A typed day is a real one only if it round-trips ('2027-02-31' doesn't). */
export function isRealDay(d: unknown): d is string {
  return typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
}

const isSen = (n: unknown, min: number): n is number => typeof n === 'number' && Number.isInteger(n) && n >= min && n <= MAX_SEN;

/** The facts a claim's visit date is checked against (BR-MED-9), all Malaysian days. */
export interface VisitFacts { today: string; joinDate: string; lastWorkingDay: string | null }

export interface ClaimInput { visitDate: string; clinic: string; amountSen: number; note: string }

/** Why this claim can't be saved (BR-MED-8, 9), or null. Refused with the reason, never clamped. */
export function claimProblem(c: ClaimInput, f: VisitFacts): string | null {
  if (!isRealDay(c.visitDate)) return 'Add the date of visit.';
  if (c.visitDate > f.today) return 'The date of visit can’t be in the future.';
  if (c.visitDate < f.joinDate) return 'The visit is before their join date.';
  if (f.lastWorkingDay && c.visitDate > f.lastWorkingDay) return 'The visit is after their last working day.';
  const clinic = c.clinic.trim();
  if (!clinic) return 'Add the clinic.';
  if (clinic.length > CLINIC_MAX) return `Use ${CLINIC_MAX} characters or fewer for the clinic.`;
  if (!isSen(c.amountSen, 1)) return 'Enter an amount between RM 0.01 and RM 99,999.99.';
  if (c.note.length > NOTE_MAX) return `Use ${NOTE_MAX} characters or fewer for the note.`;
  return null;
}

/** Why the school's limit can't be saved (BR-MED-1, 2), or null. */
export function limitProblem(l: { amountSen: unknown; period: unknown }): string | null {
  if (!isSen(l.amountSen, 1)) return 'Enter a limit between RM 0.01 and RM 99,999.99.';
  if (!PERIODS.includes(l.period as Period)) return 'Choose a period.';
  return null;
}

/** Why a person's own limit can't be saved (BR-MED-3; RM 0 = not covered), or null. Null clears it. */
export function ownLimitProblem(amountSen: unknown): string | null {
  if (amountSen === null) return null;
  return isSen(amountSen, 0) ? null : 'Enter a limit between RM 0.00 and RM 99,999.99.';
}

/** Why a claim can't be marked paid (BR-MED-15, 16), or null. */
export function paidProblem(p: { paidOn: string; reference: string }, c: { approvedSen: number; paidOn: string | null; visitDate: string }, today: string): string | null {
  if (c.approvedSen === 0) return 'Nothing to pay on this claim.';
  if (c.paidOn) return 'This claim is already paid.';
  if (!isRealDay(p.paidOn)) return 'Add the date paid.';
  if (p.paidOn > today) return 'The date paid can’t be in the future.';
  if (p.paidOn < c.visitDate) return 'The date paid can’t be before the visit date.';
  if (p.reference.trim().length > REFERENCE_MAX) return `Use ${REFERENCE_MAX} characters or fewer for the reference.`;
  return null;
}

/** Nobody records or changes their own claim or limit, holders and admins included (BR-MED-20). Checked before anything else. */
export function ownClaimRefusal(actorTeacherId: string | null | undefined, teacherId: string): string | null {
  return actorTeacherId && actorTeacherId === teacherId ? 'You can’t record or change your own medical claims.' : null;
}

export type ReceiptKind = 'image' | 'pdf';

export function receiptKind(mime: string): ReceiptKind | null {
  if ((RECEIPT_PHOTO_TYPES as readonly string[]).includes(mime)) return 'image';
  if ((RECEIPT_DOCUMENT_TYPES as readonly string[]).includes(mime)) return 'pdf';
  return null;
}

/** Why these receipts can't go with a claim (count with those kept, type, size), or null. */
export function receiptsProblem(files: readonly { mimetype: string; size: number }[], kept = 0): string | null {
  if (files.length + kept > MAX_RECEIPTS) return RECEIPTS_TOO_MANY;
  for (const f of files) {
    if (!receiptKind(f.mimetype)) return RECEIPT_TYPE_MESSAGE;
    if (f.size > MAX_RECEIPT_BYTES) return RECEIPT_TOO_BIG;
  }
  return null;
}
