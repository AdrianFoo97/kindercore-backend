// A subject's preferred days, per class (FB-121; BR-PLAN-78 to 89; ADR 0048): a wish Auto-plan tries first, never a rule.
// Stored as a map of class id → weekdays (0 = Monday … 4 = Friday); a class with none isn't in it, and an empty map is null.

/** The days a preference can name: Monday to Friday. */
export const PREFERRED_DAYS = [0, 1, 2, 3, 4] as const;

export type PreferredDays = Record<string, number[]>;

/** As saved: each class's days sorted, once each; classes with none dropped; nothing left → null. All five stay five. */
export function cleanPreferredDays(map: PreferredDays | null | undefined): PreferredDays | null {
  const out: PreferredDays = {};
  for (const [classId, days] of Object.entries(map ?? {})) {
    const clean = [...new Set(days)].filter(d => (PREFERRED_DAYS as readonly number[]).includes(d)).sort((a, b) => a - b);
    if (clean.length) out[classId] = clean;
  }
  return Object.keys(out).length ? out : null;
}

/** Read from the database (MySQL gives JSON as an object, MariaDB as text); anything unreadable is no preference. */
export function readPreferredDays(v: unknown): PreferredDays {
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return {}; } }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  const map: PreferredDays = {};
  for (const [classId, days] of Object.entries(v as Record<string, unknown>)) {
    if (Array.isArray(days)) map[classId] = days.filter((d): d is number => Number.isInteger(d));
  }
  return cleanPreferredDays(map) ?? {};
}
