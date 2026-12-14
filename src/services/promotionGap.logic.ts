// The monthly amount of a promotion set-aside (promotion-set-aside.md BR-PSA-8): what the next position pays over what the
// person is paid now. Money is whole sen. Pure, unit-tested. Grow My Pay in the staff app shows the same sum; a test keeps
// the two in step.

/** Ringgit as stored (a float) in whole sen. */
export const toSen = (ringgit: number): number => Math.round(ringgit * 100);

/** The next position's basic pay at its starting level, less the person's basic and level pay; never below 0. Ringgit in, sen out. */
export const monthlyGapSen = (pay: { targetBasic: number; ownBasic: number; ownLevelPay: number }): number =>
  Math.max(0, toSen(pay.targetBasic) - toSen(pay.ownBasic) - toSen(pay.ownLevelPay));

/** The part of a month's gap earned by waiting `days` of it, to the sen (BR-PSA-11). */
export const partMonthSen = (gapSen: number, days: number, daysInMonth: number): number => Math.round((gapSen * days) / daysInMonth);
