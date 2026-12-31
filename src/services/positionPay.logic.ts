// A position's pay and access fields: the basic salary, the pay range and the access role it gives. Only whoever may read
// school-wide pay (seesPayroll — admins, Finance, Analysis, HR with "See pay & salaries") gets them; everyone else reads
// positions as names, ranks and career details. Pure.

/** The fields left out of a position for someone who may not read pay. */
export const POSITION_PAY_FIELDS = ['basicSalary', 'payRangeMin', 'payRangeMax', 'authRoleId'] as const;
type PayField = typeof POSITION_PAY_FIELDS[number];

/** The position without its pay and access fields. */
export function positionWithoutPay<T extends Partial<Record<PayField, unknown>>>(row: T): Omit<T, PayField> {
  const { basicSalary: _salary, payRangeMin: _min, payRangeMax: _max, authRoleId: _role, ...rest } = row;
  return rest;
}

/** The position without the access role it gives — for a person's own career ladder, which keeps its pay on purpose. */
export function positionWithoutAccessRole<T extends { authRoleId?: unknown }>(row: T): Omit<T, 'authRoleId'> {
  const { authRoleId: _role, ...rest } = row;
  return rest;
}

/**
 * The level-incentive rows a reader gets, in stored order: every row for whoever may read school-wide pay ('ALL'),
 * otherwise only the rows for the positions on their own career ladder (none with no ladder).
 */
export function levelIncentivesSeen<T extends { positionId: string }>(rows: T[], ladderIds: Set<string> | 'ALL'): T[] {
  return ladderIds === 'ALL' ? rows : rows.filter(r => ladderIds.has(r.positionId));
}
