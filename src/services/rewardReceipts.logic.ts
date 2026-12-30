import { addDays } from './schoolEvents.logic.js';

// How long a reward receipt is kept (BR-PTS-319, 326; ADR 0073 §11): pure rules for the hourly job.

/** A declined receipt is deleted this many days after the decline. */
export const DECLINED_KEEP_DAYS = 30;
/** A paid receipt, its amounts and record are kept this many years after the end of the year it was paid ⚠ (LHDN s.82). */
export const PAID_KEEP_YEARS = 7;

/** Due for deletion: declined on `decidedDay`, and DECLINED_KEEP_DAYS have passed (Malaysian days). */
export const declinedReceiptDue = (decidedDay: string, today: string): boolean => today >= addDays(decidedDay, DECLINED_KEEP_DAYS);

/** Due for deletion from 1 January of the paid year + PAID_KEEP_YEARS + 1: paid in 2026, kept through 31 December 2033. */
export const paidReceiptDue = (paidOn: string, today: string): boolean =>
  today >= `${Number(paidOn.slice(0, 4)) + PAID_KEEP_YEARS + 1}-01-01`;
