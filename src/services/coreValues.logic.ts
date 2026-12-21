import { parseList } from '../utils/jsonList.js';
import { nameKey } from './branches.logic.js';

// The company's core values (Settings → Company; ADR 0044). Each has a lasting id, so earning rules stay linked to it when
// it's renamed or moved. Pure rules, unit-tested — no database here.

export interface CoreValue { id: string; name: string }

export const CORE_VALUES_SETTING = 'company_core_values';
export const MAX_CORE_VALUE_NAME = 191;

const isCoreValue = (v: unknown): v is CoreValue => {
  const { id, name } = (v ?? {}) as Partial<CoreValue>;
  return typeof id === 'string' && id !== '' && typeof name === 'string';
};

/** The stored list (a list, or its text on MariaDB) with every value given an id; null when they all have one already. */
export function withCoreValueIds(raw: unknown, newId: () => string): CoreValue[] | null {
  const list = storedList(raw);
  if (list.every(isCoreValue)) return null;
  return list.flatMap((v): CoreValue[] => {
    if (isCoreValue(v)) return [v];
    const name = String((typeof v === 'object' ? (v as Partial<CoreValue> | null)?.name : v) ?? '').trim();
    return name ? [{ id: newId(), name }] : [];
  });
}

/** The stored core values, in the company's order. Any still without an id (the start-up step failed) are left out. */
export const coreValuesOf = (raw: unknown): CoreValue[] => storedList(raw).filter(isCoreValue).map(({ id, name }) => ({ id, name }));

/** Something is stored, but not as a list: nothing here can read it, so a save must not replace it. */
export const isUnreadable = (raw: unknown): boolean => raw !== undefined && raw !== null && parsedList(raw) === null;

const storedList = (raw: unknown): unknown[] => parsedList(raw) ?? [];

function parsedList(raw: unknown): unknown[] | null {
  let value = raw;
  if (typeof value === 'string') { try { value = JSON.parse(value); } catch { return null; } }
  return Array.isArray(value) ? value : null;
}

/** Why these names can't be saved — or null when they can. Names are compared the way people read them (BR-PTS-158). */
export function coreValueNamesProblem(names: string[]): string | null {
  const seen = new Set<string>();
  for (const name of names.map(n => n.trim())) {
    if (!name) return 'Every core value needs a name.';
    if (name.length > MAX_CORE_VALUE_NAME) return `Keep each core value under ${MAX_CORE_VALUE_NAME + 1} characters.`;
    if (seen.has(nameKey(name))) return `“${name}” is already in the list.`;
    seen.add(nameKey(name));
  }
  return null;
}

/**
 * The list to store for a save: a known id keeps it (a new name is a rename), no id is a new value. Null when the list
 * changed since the screen loaded it (`before`), or the screen sends an id that isn't there.
 */
export function nextCoreValues(
  stored: CoreValue[], before: CoreValue[], values: { id?: string; name: string }[], newId: () => string,
): CoreValue[] | null {
  const unchanged = stored.length === before.length && stored.every((v, i) => v.id === before[i].id && v.name === before[i].name);
  if (!unchanged) return null;
  const known = new Set(stored.map(v => v.id));
  const next: CoreValue[] = [];
  for (const { id, name } of values) {
    // Each known id once: a repeated one would give two values the same links.
    if (id !== undefined && !known.delete(id)) return null;
    next.push({ id: id ?? newId(), name: name.trim() });
  }
  return next;
}

/** The values a rule is linked to, in the company's order; a link to a value that isn't in the list is left out. */
export function linkedCoreValues(values: CoreValue[], ids: unknown): CoreValue[] {
  const linked = new Set(parseList(ids));
  return values.filter(v => linked.has(v.id));
}

export interface RuleLinks { id: string; coreValueIds: unknown }
export interface CoreValueInUse extends CoreValue { rules: number }

/**
 * What removing `removed` does to the rules linked to them: the values still in use that the admin hasn't agreed to take
 * off (`confirmed`), and each linked rule with the links it keeps (null = none left).
 */
export function removalFromRules(removed: CoreValue[], rules: RuleLinks[], confirmed: string[]) {
  const links = rules.map(r => ({ id: r.id, ids: parseList(r.coreValueIds) }));
  const gone = new Set(removed.map(v => v.id));
  const agreed = new Set(confirmed);
  const inUse: CoreValueInUse[] = removed
    .filter(v => !agreed.has(v.id))
    .map(v => ({ ...v, rules: links.filter(r => r.ids.includes(v.id)).length }))
    .filter(v => v.rules > 0);
  const changed = links
    .filter(r => r.ids.some(id => gone.has(id)))
    .map(r => ({ id: r.id, coreValueIds: idsOrNone(r.ids.filter(id => !gone.has(id))) }));
  return { inUse, changed };
}

/** What a grant keeps: the values as they are now, and null rather than an empty list. */
export const valuesOrNone = (values: CoreValue[]): CoreValue[] | null => (values.length ? values : null);

/** Links as stored: each id once, and null rather than an empty list. */
export const idsOrNone = (ids: string[]): string[] | null => (ids.length ? [...new Set(ids)] : null);
