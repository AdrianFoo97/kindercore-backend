import { describe, it, expect } from 'vitest';
import {
  MAX_RECEIPT_BYTES, MAX_SEN, RECEIPT_TOO_BIG, RECEIPT_TYPE_MESSAGE, RECEIPTS_TOO_MANY, approvalOf, approvedFor, claimProblem, leftOf, limitOf,
  limitProblem, ownClaimRefusal, ownLimitProblem, paidProblem, periodFromKey, periodOf, receiptKind, receiptsProblem, statusOf, usedIn,
} from '../../services/medicalClaims.logic.js';
import { schoolLimitOf } from '../../services/medicalClaimLimits.service.js';
import { dayText, rmText } from '../../utils/bellText.js';
import { medicalClaimPaidMessage, medicalClaimRecordedMessage } from '../../services/notifications.logic.js';

// Medical claims — the one copy of the rules (medical-claims.md BR-MED-1 to 33; ADR 0059): Malaysian calendar periods by
// the visit date, what is left (never below nothing), what a claim approves, its status, every refusal's words, and the
// bells, which never name the clinic.

const FACTS = { today: '2026-12-24', joinDate: '2026-01-05', lastWorkingDay: null };
const claim = (over: Partial<{ visitDate: string; clinic: string; amountSen: number; note: string }> = {}) =>
  ({ visitDate: '2026-11-05', clinic: 'Klinik Sentosa', amountSen: 12000, note: '', ...over });

describe('Medical claims — periods are calendar months, quarters and years, by the visit date', () => {
  it('puts a visit on 31 January in January, whenever it is recorded', () => {
    expect(periodOf('2026-01-31', 'MONTH')).toEqual({ key: '2026-01', from: '2026-01-01', to: '2026-01-31', label: 'January 2026' });
    expect(periodOf('2026-02-03', 'MONTH').key).toBe('2026-02');
  });

  it('knows each month’s last day — February in a leap year included', () => {
    expect(periodOf('2028-02-10', 'MONTH').to).toBe('2028-02-29');
    expect(periodOf('2027-02-10', 'MONTH').to).toBe('2027-02-28');
  });

  it('splits the year into January to March, April to June, July to September and October to December', () => {
    expect(['2026-01-01', '2026-04-30', '2026-09-30', '2026-12-28'].map(d => periodOf(d, 'QUARTER').key)).toEqual(['2026-Q1', '2026-Q2', '2026-Q3', '2026-Q4']);
    expect(periodOf('2026-11-05', 'QUARTER')).toEqual({ key: '2026-Q4', from: '2026-10-01', to: '2026-12-31', label: 'October to December 2026' });
  });

  it('counts a visit on 31 December 2026 in 2026 and one on 1 January 2027 in 2027', () => {
    expect(periodOf('2026-12-31', 'YEAR')).toEqual({ key: '2026', from: '2026-01-01', to: '2026-12-31', label: '2026' });
    expect(periodOf('2027-01-01', 'YEAR').key).toBe('2027');
    expect(periodOf('2027-01-03', 'QUARTER').label).toBe('January to March 2027');
  });

  it('reads a period from the list filter’s key only when it is one of the school’s kind', () => {
    expect(periodFromKey('2026-Q4', 'QUARTER')?.from).toBe('2026-10-01');
    expect(periodFromKey('2026-12', 'MONTH')?.to).toBe('2026-12-31');
    expect(periodFromKey('2026', 'YEAR')?.label).toBe('2026');
    expect(periodFromKey('2026-12', 'QUARTER')).toBeNull();
    expect(periodFromKey('2026-Q5', 'QUARTER')).toBeNull();
    expect(periodFromKey('2026-13', 'MONTH')).toBeNull();
    expect(periodFromKey('abc', 'YEAR')).toBeNull();
  });
});

describe('Medical claims — limits, what is left and what a claim approves', () => {
  it('uses the person’s own limit when there is one — RM 0 included — else the school’s', () => {
    const school = { amountSen: 20000, period: 'QUARTER' as const };
    expect(limitOf(school, null)).toBe(20000);
    expect(limitOf(school, 50000)).toBe(50000);
    expect(limitOf(school, 0)).toBe(0);
  });

  it('counts what is used from the approved amounts, and never leaves less than nothing', () => {
    expect(usedIn([{ approvedSen: 12000 }, { approvedSen: 8000 }])).toBe(20000);
    expect(leftOf(20000, 12000)).toBe(8000);
    // The limit lowered to RM 150 after RM 200 was approved: RM 0.00 left, never -RM 50.00.
    expect(leftOf(15000, 20000)).toBe(0);
  });

  it('approves the amount claimed, or only what is left — a claim over the limit is never refused', () => {
    expect(approvedFor(12000, 20000)).toBe(12000);
    expect(approvedFor(12000, 8000)).toBe(8000);
    expect(approvedFor(5000, 0)).toBe(0);
  });

  it('is To pay with something approved and unpaid, Paid once paid, and Nothing to pay at RM 0 approved', () => {
    expect(statusOf({ approvedSen: 8000, paidOn: null })).toBe('TO_PAY');
    expect(statusOf({ approvedSen: 8000, paidOn: '2026-12-01' })).toBe('PAID');
    expect(statusOf({ approvedSen: 0, paidOn: null })).toBe('NOTHING_TO_PAY');
    expect(approvalOf({ amountSen: 12000, approvedSen: 12000 })).toBe('FULL');
    expect(approvalOf({ amountSen: 12000, approvedSen: 8000 })).toBe('LIMIT_REACHED');
    expect(approvalOf({ amountSen: 5000, approvedSen: 0 })).toBe('LIMIT_REACHED');
  });
});

describe('Medical claims — what can be saved, with the reason', () => {
  it('takes a claim with a past visit date, a clinic and an amount of RM 0.01 to RM 99,999.99', () => {
    expect(claimProblem(claim(), FACTS)).toBeNull();
    expect(claimProblem(claim({ amountSen: 1 }), FACTS)).toBeNull();
    expect(claimProblem(claim({ amountSen: MAX_SEN }), FACTS)).toBeNull();
    expect(claimProblem(claim({ visitDate: FACTS.today }), FACTS)).toBeNull();
  });

  it('refuses a visit tomorrow, before the join date or after the last working day', () => {
    expect(claimProblem(claim({ visitDate: '2026-12-25' }), FACTS)).toBe('The date of visit can’t be in the future.');
    expect(claimProblem(claim({ visitDate: '2026-01-04' }), FACTS)).toBe('The visit is before their join date.');
    expect(claimProblem(claim({ visitDate: '2026-12-02' }), { ...FACTS, lastWorkingDay: '2026-11-30' })).toBe('The visit is after their last working day.');
    expect(claimProblem(claim({ visitDate: '2026-11-28' }), { ...FACTS, lastWorkingDay: '2026-11-30' })).toBeNull();
    expect(claimProblem(claim({ visitDate: '2027-02-31' }), FACTS)).toBe('Add the date of visit.');
  });

  it('refuses a missing or too-long clinic, an amount of nothing or too much, and a note past 500 characters', () => {
    expect(claimProblem(claim({ clinic: '   ' }), FACTS)).toBe('Add the clinic.');
    expect(claimProblem(claim({ clinic: 'x'.repeat(120) }), FACTS)).toBeNull();
    expect(claimProblem(claim({ clinic: 'x'.repeat(121) }), FACTS)).toBe('Use 120 characters or fewer for the clinic.');
    for (const amountSen of [0, -500, MAX_SEN + 1, 12.5]) expect(claimProblem(claim({ amountSen }), FACTS), String(amountSen)).toBe('Enter an amount between RM 0.01 and RM 99,999.99.');
    expect(claimProblem(claim({ note: 'x'.repeat(501) }), FACTS)).toBe('Use 500 characters or fewer for the note.');
  });

  it('takes the school’s limit only above RM 0 with a period, and an own limit from RM 0 (or none)', () => {
    expect(limitProblem({ amountSen: 20000, period: 'QUARTER' })).toBeNull();
    for (const amountSen of [0, -500, 1234.5, 'abc', MAX_SEN + 1]) expect(limitProblem({ amountSen, period: 'QUARTER' }), String(amountSen)).toBe('Enter a limit between RM 0.01 and RM 99,999.99.');
    expect(limitProblem({ amountSen: 20000, period: 'WEEK' })).toBe('Choose a period.');
    expect(ownLimitProblem(0)).toBeNull();
    expect(ownLimitProblem(null)).toBeNull();
    expect(ownLimitProblem(-1)).toBe('Enter a limit between RM 0.00 and RM 99,999.99.');
  });

  it('treats a stored school limit it can’t read as not set up — never as no limit', () => {
    expect(schoolLimitOf({ amountSen: 20000, period: 'QUARTER' })).toEqual({ amountSen: 20000, period: 'QUARTER' });
    expect(schoolLimitOf('{"amountSen":20000,"period":"YEAR"}')).toEqual({ amountSen: 20000, period: 'YEAR' });
    for (const raw of [null, undefined, '', 'not json', {}, { amountSen: 0, period: 'QUARTER' }, { amountSen: 20000, period: 'DAY' }]) expect(schoolLimitOf(raw), JSON.stringify(raw)).toBeNull();
  });

  it('marks paid only a To pay claim, on a day from the visit to today, with a reference of up to 60 characters', () => {
    const toPay = { approvedSen: 8000, paidOn: null, visitDate: '2026-11-10' };
    expect(paidProblem({ paidOn: '2026-11-10', reference: 'TRX123' }, toPay, FACTS.today)).toBeNull();
    expect(paidProblem({ paidOn: '2026-11-09', reference: '' }, toPay, FACTS.today)).toBe('The date paid can’t be before the visit date.');
    expect(paidProblem({ paidOn: '2026-12-25', reference: '' }, toPay, FACTS.today)).toBe('The date paid can’t be in the future.');
    expect(paidProblem({ paidOn: 'x', reference: '' }, toPay, FACTS.today)).toBe('Add the date paid.');
    expect(paidProblem({ paidOn: '2026-12-01', reference: 'x'.repeat(61) }, toPay, FACTS.today)).toBe('Use 60 characters or fewer for the reference.');
    expect(paidProblem({ paidOn: '2026-12-01', reference: '' }, { ...toPay, approvedSen: 0 }, FACTS.today)).toBe('Nothing to pay on this claim.');
    expect(paidProblem({ paidOn: '2026-12-01', reference: '' }, { ...toPay, paidOn: '2026-12-01' }, FACTS.today)).toBe('This claim is already paid.');
  });

  it('refuses anyone acting on their own claim or limit — and nobody else', () => {
    expect(ownClaimRefusal('t-hana', 't-hana')).toBe('You can’t record or change your own medical claims.');
    expect(ownClaimRefusal('t-hana', 't-aisyah')).toBeNull();
    // A sign-in with no staff record (an admin) is never "their own".
    expect(ownClaimRefusal(null, 't-aisyah')).toBeNull();
    expect(ownClaimRefusal(undefined, '')).toBeNull();
  });

  it('takes up to 3 receipts, each a photo or a PDF of at most 10 MB — and refuses a 4th, a 12 MB file or a Word document', () => {
    const pdf = { mimetype: 'application/pdf', size: 1000 };
    expect(receiptsProblem([])).toBeNull();
    expect(receiptsProblem([pdf, { mimetype: 'image/jpeg', size: MAX_RECEIPT_BYTES }, { mimetype: 'image/png', size: 5 }])).toBeNull();
    expect(receiptsProblem([pdf, pdf, pdf, pdf])).toBe(RECEIPTS_TOO_MANY);
    expect(receiptsProblem([pdf], 3)).toBe(RECEIPTS_TOO_MANY);
    expect(receiptsProblem([{ mimetype: 'application/pdf', size: 12 * 1024 * 1024 }])).toBe(RECEIPT_TOO_BIG);
    expect(receiptsProblem([{ mimetype: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 10 }])).toBe(RECEIPT_TYPE_MESSAGE);
    expect([receiptKind('image/webp'), receiptKind('application/pdf'), receiptKind('text/plain')]).toEqual(['image', 'pdf', null]);
  });
});

describe('Medical claims — the bells', () => {
  it('writes money as "RM 1,234.50" and a day as "12 Dec 2026"', () => {
    expect([rmText(0), rmText(8000), rmText(123450), rmText(9999999)]).toEqual(['RM 0.00', 'RM 80.00', 'RM 1,234.50', 'RM 99,999.99']);
    expect([dayText('2026-12-12'), dayText('2027-01-03')]).toEqual(['12 Dec 2026', '3 Jan 2027']);
  });

  it('says what was approved and when the visit was — never the clinic — and opens the person’s Medical claims', () => {
    const recorded = medicalClaimRecordedMessage({ teacherId: 't-a', visitDate: '2026-12-20', amountSen: 12000, approvedSen: 8000 });
    expect(recorded).toEqual({ kind: 'MEDICAL_CLAIM_RECORDED', title: 'Medical claim recorded: RM 80.00 of RM 120.00 approved.', body: 'Visit on 20 Dec 2026', link: '/teachers/t-a/my-compensation/medical' });
    const paid = medicalClaimPaidMessage({ teacherId: 't-a', approvedSen: 8000, visitDate: '2026-12-20' });
    expect(paid).toEqual({ kind: 'MEDICAL_CLAIM_PAID', title: 'Medical claim paid: RM 80.00.', body: 'Visit on 20 Dec 2026', link: '/teachers/t-a/my-compensation/medical' });
  });
});
