import type { CoreValue } from './coreValues.logic.js';

// My strengths (FB-116; BR-PTS-183 to 199; ADR 0052): the core values a person has been recognised for, counted on read from
// their grants — nothing stored. Pure rules, unit-tested. Never used for pay, bonus, profit share, promotion or appraisal
// (BR-PTS-199): nothing outside the strengths screens imports this.

/** The levels, the same for every value (BR-PTS-189). The only copy of the numbers. */
export const STRENGTH_LEVELS = [
  { name: 'Starter', from: 3 },
  { name: 'Role Model', from: 8 },
  { name: 'Champion', from: 15 },
] as const;
export type StrengthLevel = (typeof STRENGTH_LEVELS)[number]['name'];
/** The top value needs at least this many moments (BR-PTS-188). */
export const TOP_VALUE_FROM = STRENGTH_LEVELS[0].from;

/** The level a count has reached, or null below Starter. */
export function levelOf(count: number): StrengthLevel | null {
  let level: StrengthLevel | null = null;
  for (const l of STRENGTH_LEVELS) if (count >= l.from) level = l.name;
  return level;
}

/** The next level and how many more moments to it; null at Champion — the count goes on (BR-PTS-192). */
export function nextOf(count: number): { level: StrengthLevel; more: number } | null {
  const next = STRENGTH_LEVELS.find(l => count < l.from);
  return next ? { level: next.name, more: next.from - count } : null;
}

/** A grant as the count needs it — never the points, the note or who granted it by name. */
export interface GrantRow {
  id: string;
  /** The Malaysian day it was given. */
  date: string;
  createdAt: Date | string;
  /** The rule's name when it was given. */
  label: string;
  /** The core values it carried when it was given (BR-PTS-159): a list, or its text on MariaDB. */
  coreValues: unknown;
  createdByUserId: string | null;
  createdBy: string | null;
  suggestedByUserId: string | null;
  suggestedByName: string | null;
}

/** What counting needs: a grant without its rule name or suggester's name. */
export type CountRow = Omit<GrantRow, 'label' | 'suggestedByName'>;

export interface Strength {
  id: string;
  /** Its name in the company list now; a removed value keeps the name of its latest moment (BR-PTS-190). */
  name: string;
  count: number;
  level: StrengthLevel | null;
  next: { level: StrengthLevel; more: number } | null;
  /** No longer in the company list: shown with its level, never the top value or a badge. */
  removed: boolean;
}

/** The values on a grant as stored: a list of {id, name}, or its text on MariaDB. */
function valuesOn(row: CountRow): CoreValue[] {
  let x: unknown = row.coreValues;
  if (typeof x === 'string') { try { x = JSON.parse(x); } catch { return []; } }
  if (!Array.isArray(x)) return [];
  return x.filter((v): v is CoreValue => !!v && typeof (v as CoreValue).id === 'string' && typeof (v as CoreValue).name === 'string')
    .map(({ id, name }) => ({ id, name }));
}

/** Who recognised them: whoever suggested it, else whoever granted it directly (BR-PTS-185). */
const recogniserOf = (row: CountRow) => row.suggestedByUserId ?? row.createdByUserId ?? row.createdBy ?? row.id;
const stamp = (row: CountRow) => `${row.date}|${new Date(row.createdAt).toISOString()}`;

/**
 * Each value they've been recognised for, with its count: one moment per value on a grant (BR-PTS-184), and one person
 * counts once a day for the same value (BR-PTS-185). Values still in the company list first, removed ones last; then most
 * moments; ties by the latest moment, then the company order (BR-PTS-188). Only values with a moment — never one they
 * haven't been recognised for (BR-PTS-194).
 */
export function strengthsOf(rows: CountRow[], company: CoreValue[]): Strength[] {
  const seen = new Set<string>();
  const byValue = new Map<string, { count: number; latest: string; lastName: string }>();
  // Oldest first, so the same answer whatever order the database returns the rows in.
  for (const row of [...rows].sort((a, b) => stamp(a).localeCompare(stamp(b)))) {
    for (const v of valuesOn(row)) {
      const once = `${v.id}|${recogniserOf(row)}|${row.date}`;
      if (seen.has(once)) continue;
      seen.add(once);
      const at = stamp(row);
      const s = byValue.get(v.id) ?? { count: 0, latest: '', lastName: v.name };
      s.count += 1;
      if (at >= s.latest) { s.latest = at; s.lastName = v.name; }
      byValue.set(v.id, s);
    }
  }
  const order = new Map(company.map((v, i) => [v.id, i]));
  const gone = (id: string) => (order.has(id) ? 0 : 1);
  return [...byValue.entries()]
    .sort(([a, x], [b, y]) => gone(a) - gone(b) || y.count - x.count || y.latest.localeCompare(x.latest)
      || (order.get(a) ?? 1e9) - (order.get(b) ?? 1e9))
    .map(([id, s]) => {
      const now = company.find(v => v.id === id);
      return { id, name: now?.name ?? s.lastName, count: s.count, level: levelOf(s.count), next: nextOf(s.count), removed: !now };
    });
}

/** The top value: the first of strengthsOf that's still in the list and has reached Starter; null otherwise. */
export const topValueOf = (strengths: Strength[]): Strength | null =>
  strengths.find(s => !s.removed && s.count >= TOP_VALUE_FROM) ?? null;

export interface Moment { id: string; date: string; rule: string; values: string[]; suggestedByName: string | null }

/** One row per grant that carried a value, newest first, naming its values as they're called now (BR-PTS-184, 193). */
export function momentsOf(rows: GrantRow[], company: CoreValue[]): Moment[] {
  const nameNow = new Map(company.map(v => [v.id, v.name]));
  return rows
    .map(row => ({ row, values: valuesOn(row) }))
    .filter(({ values }) => values.length > 0)
    .sort((a, b) => stamp(b.row).localeCompare(stamp(a.row)))
    .map(({ row, values }) => ({
      id: row.id, date: row.date, rule: row.label,
      values: values.map(v => nameNow.get(v.id) ?? v.name),
      suggestedByName: row.suggestedByName,
    }));
}
