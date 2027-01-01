// What one happiness point is worth and the monthly budget (points-rewards.md FB-165; ADR 0098 §1–2). Pure rules, no I/O.

/** The SystemSetting row that holds them. Kept off GET /api/settings: staff never see a point's RM value (BR-PTS-386). */
export const POINTS_VALUE_SETTING = 'points_value';

/** Whole sen. Both null = not set: no monthly cap and no suggested cost (BR-PTS-379). */
export interface PointsValue {
  pointValueSen: number | null;
  budgetSen: number | null;
  changedByName: string | null;
  changedAt: string | null;
}

export const POINTS_VALUE_LIMITS = { pointMinSen: 1, pointMaxSen: 10_000, budgetMinSen: 1, budgetMaxSen: 9_999_999 } as const;

const NOT_SET: PointsValue = { pointValueSen: null, budgetSen: null, changedByName: null, changedAt: null };
const wholeIn = (v: unknown, min: number, max: number): v is number => Number.isInteger(v) && (v as number) >= min && (v as number) <= max;

/** The setting as stored; anything missing or broken reads as not set, and the pair is always both set or both null. */
export function pointsValueOf(stored: unknown): PointsValue {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return NOT_SET;
  const s = stored as Record<string, unknown>;
  const { pointMinSen, pointMaxSen, budgetMinSen, budgetMaxSen } = POINTS_VALUE_LIMITS;
  // Who changed it last and when, whether they set it or cleared it.
  const stamp = {
    changedByName: typeof s.changedByName === 'string' ? s.changedByName : null,
    changedAt: typeof s.changedAt === 'string' ? s.changedAt : null,
  };
  if (!wholeIn(s.pointValueSen, pointMinSen, pointMaxSen) || !wholeIn(s.budgetSen, budgetMinSen, budgetMaxSen)) {
    return { pointValueSen: null, budgetSen: null, ...stamp };
  }
  return { pointValueSen: s.pointValueSen, budgetSen: s.budgetSen, ...stamp };
}

/**
 * Why a point value and budget can't be saved, in a plain sentence; null when they can (BR-PTS-378). Both set or both
 * cleared; a budget of at least one point, so the cap is never 0. Refused, never clamped.
 */
export function pointValueProblem(pointValueSen: number | null, budgetSen: number | null): string | null {
  if (pointValueSen === null && budgetSen === null) return null;
  if (pointValueSen === null || budgetSen === null) return 'Enter both the value of one point and the monthly budget, or clear both.';
  const { pointMinSen, pointMaxSen, budgetMinSen, budgetMaxSen } = POINTS_VALUE_LIMITS;
  if (!wholeIn(pointValueSen, pointMinSen, pointMaxSen)) return 'One point must be worth RM 0.01 to RM 100.00.';
  if (!wholeIn(budgetSen, budgetMinSen, budgetMaxSen)) return 'The monthly budget must be RM 0.01 to RM 99,999.99.';
  if (budgetSen < pointValueSen) return 'The monthly budget must be at least the value of one point.';
  return null;
}

/** The most happiness points one person may be given in a Malaysian month: the budget over one point's value, rounded
 *  down; null (no cap) unless both are set (BR-PTS-379, 380). */
export function monthlyCap(pointValueSen: number | null, budgetSen: number | null): number | null {
  return pointValueSen && budgetSen ? Math.floor(budgetSen / pointValueSen) : null;
}

/**
 * A reward's suggested cost in points: its RM value over one point's value, rounded UP to the next 50 (the user,
 * 2027-01-01: "round up instead of down"), in whole numbers; 0 for RM 0.00. Null unless both the point value and the
 * budget are set (BR-PTS-379: a point value alone suggests nothing), or with no RM value.
 */
export function suggestedCost(rmSen: number | null, pointValueSen: number | null, budgetSen: number | null): number | null {
  if (rmSen === null || !pointValueSen || !budgetSen) return null;
  return Math.ceil(rmSen / (pointValueSen * 50)) * 50;
}
