import { grantValuesOf, iconOf, withIcons, type CoreValue, type CoreValueIcon } from './coreValues.logic.js';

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
  /** Approved from their own nomination (ADR 0055): a moment like any other, which they recognised themselves. */
  selfRequested: boolean;
}

/** What counting needs: a grant without its rule name or suggester's name. */
export type CountRow = Omit<GrantRow, 'label' | 'suggestedByName'>;

export interface Strength {
  id: string;
  /** Its name in the company list now; a removed value keeps the name of its latest moment (BR-PTS-190). */
  name: string;
  /** Its icon in the company list now; a removed value shows the heart (ADR 0056). */
  icon: CoreValueIcon;
  /** Its Chinese name in the company list now (ADR 0070); null when it has none or was removed. */
  nameZh: string | null;
  count: number;
  level: StrengthLevel | null;
  next: { level: StrengthLevel; more: number } | null;
  /** No longer in the company list: shown with its level, never the top value or a badge. */
  removed: boolean;
}

/** The values on a grant as stored: a list of {id, name}, or its text on MariaDB. */
const valuesOn = (row: { coreValues: unknown }) => grantValuesOf(row.coreValues);

/**
 * A grant is a moment: earned, carrying at least one core value (BR-PTS-183). The one test, for the moments list and for
 * opening a moment's files by id — a grant whose rule had no value makes no moment, so nobody sees its files (BR-PTS-241).
 */
export function isMoment(row: { kind: string; coreValues: unknown }): boolean {
  return row.kind === 'earned' && valuesOn(row).length > 0;
}

/**
 * A moment opens its sheet when it came from an approved nomination, with or without files (the user, 2026-12-30: "every
 * nominated moment"; ADR 0080). A direct grant has no nominator, words or files, so it doesn't (BR-PTS-354, 360).
 */
export function momentOpens(m: { nominated: boolean }): boolean {
  return m.nominated;
}

/**
 * Whether this reader gets the nominator's words in a moment's sheet. The person (BR-PTS-356; ADR 0080): their own
 * self-nomination always (the words are theirs); a colleague's only when it was sent after the form said they'd read it.
 * Anyone else (BR-PTS-371; ADR 0089): only the nominator (their own words) and whole-school HR or an admin. A line manager
 * without whole-school HR still sees the moment and "Nominated by", never the words.
 */
export function mayReadMomentNote(f: {
  isOwner: boolean; selfRequested: boolean; receiverSeesNote: boolean; isNominator: boolean; isWholeSchoolHr: boolean;
}): boolean {
  if (f.isOwner) return f.selfRequested || f.receiverSeesNote;
  return f.isNominator || f.isWholeSchoolHr;
}

/** Rows are one person's, so this stands for them as the recogniser of their own nominations — never an id. */
const THEMSELVES = '\u0000self';
/**
 * Who recognised them: they did, for their own nomination (Q43 b — once a day per value, as anyone); else whoever
 * suggested it, else whoever granted it directly (BR-PTS-185) — never the approver of their own.
 */
const recogniserOf = (row: CountRow) =>
  row.selfRequested ? THEMSELVES : row.suggestedByUserId ?? row.createdByUserId ?? row.createdBy ?? row.id;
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
      return {
        id, name: now?.name ?? s.lastName, icon: iconOf(now?.icon), nameZh: now?.nameZh ?? null, count: s.count, level: levelOf(s.count), next: nextOf(s.count), removed: !now,
      };
    });
}

/** The top value: the first of strengthsOf that's still in the list and has reached Starter; null otherwise. */
export const topValueOf = (strengths: Strength[]): Strength | null =>
  strengths.find(s => !s.removed && s.count >= TOP_VALUE_FROM) ?? null;

/**
 * A value a moment names: as it's called now, with its icon and Chinese name now (a removed one: its name then, the heart
 * and no Chinese name).
 */
export interface MomentValue { name: string; icon: CoreValueIcon; nameZh: string | null }

export interface Moment {
  id: string;
  /** The Malaysian day it was given. */
  date: string;
  /** When it was given (for a nomination, approved), ISO in UTC — the screen shows it in Malaysian time. */
  at: string;
  rule: string;
  values: MomentValue[];
  suggestedByName: string | null;
  selfRequested: boolean;
}

/** One row per grant that carried a value, newest first, naming its values as they're called now (BR-PTS-184, 193). */
export function momentsOf(rows: GrantRow[], company: CoreValue[]): Moment[] {
  const valueNow = new Map(company.map(v => [v.id, v]));
  return rows
    .map(row => ({ row, values: valuesOn(row) }))
    .filter(({ values }) => values.length > 0)
    .sort((a, b) => stamp(b.row).localeCompare(stamp(a.row)))
    .map(({ row, values }) => ({
      id: row.id, date: row.date, at: new Date(row.createdAt).toISOString(), rule: row.label,
      values: withIcons(values, company).map(v => {
        const now = valueNow.get(v.id);
        return { name: now?.name ?? v.name, icon: v.icon, nameZh: now?.nameZh ?? null };
      }),
      suggestedByName: row.suggestedByName, selfRequested: row.selfRequested,
    }));
}
