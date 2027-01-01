// For "this never shows an amount" checks over a whole reply or row. A moment's digits are the clock's — a row made at
// 02:00:01.300 holds "300" — so a check for RM 300 on the raw JSON fails whenever the clock happens to agree. Each moment
// (an ISO date-time, or a Date, which JSON writes as one) is blanked; every other field is kept and checked.

const ISO_MOMENT = /^\d{4}-\d\d-\d\dT\d\d:\d\d/;

/** `value` as JSON with each moment written as "<moment>". */
export const jsonWithoutMoments = (value: unknown): string =>
  JSON.stringify(value, (_key, v: unknown) => (typeof v === 'string' && ISO_MOMENT.test(v) ? '<moment>' : v));
