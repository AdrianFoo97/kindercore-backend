import { parseList } from '../utils/jsonList.js';
import { nameKey } from './branches.logic.js';

// The company's core values (Settings → Company; ADR 0044). Each has a lasting id, so earning rules stay linked to it when
// it's renamed or moved, and one icon from a fixed set, looked up by id on every read (ADR 0056; BR-PTS-270 to 278). Pure
// rules, unit-tested — no database here.

/** The icons a core value can have, in the picker's order (UI-CONVENTIONS §5 "Core value icons"). The only server copy. */
export const CORE_VALUE_ICONS = [
  'heart', 'hand-heart', 'helping-hand', 'open-hands', 'warm-drink',
  'child', 'children', 'child-reaching', 'baby', 'pram', 'family',
  'people', 'handshake', 'carry', 'clapping', 'puzzle', 'speech', 'ear',
  'scales', 'anchor', 'fingerprint', 'raised-hand',
  'seedling', 'stairs', 'book', 'reader', 'pencil', 'graduation-cap', 'brain', 'flask', 'bulb',
  'gem', 'target', 'compass', 'peak', 'rocket', 'flame', 'stopwatch',
  'smile', 'laughing-face', 'sun', 'rainbow', 'palette', 'paintbrush', 'music', 'shapes', 'blocks',
  'dove', 'lotus', 'leaf', 'heartbeat', 'apple', 'water-drop', 'umbrella', 'first-aid',
  'globe', 'hands-circle', 'universal-access', 'languages', 'bridge', 'tree', 'recycle',
] as const;
export type CoreValueIcon = (typeof CORE_VALUE_ICONS)[number];
/** What every value has until an admin picks another, and what one shows when its icon is missing or unknown (BR-PTS-272, 278). */
export const DEFAULT_CORE_VALUE_ICON: CoreValueIcon = 'heart';
const ICONS: ReadonlySet<string> = new Set(CORE_VALUE_ICONS);

export const isCoreValueIcon = (icon: unknown): icon is CoreValueIcon => typeof icon === 'string' && ICONS.has(icon);

/** The icon to show for a stored key: itself when it's in the set, else the heart (missing, or taken out of the set). */
export const iconOf = (key: unknown): CoreValueIcon => (isCoreValueIcon(key) ? key : DEFAULT_CORE_VALUE_ICON);

/**
 * A value as stored. `icon` is the key as saved: kept even once it's no longer in the set, as nothing changes it by itself
 * (BR-PTS-278) — show it through `iconOf`. A value saved before icons existed reads as the heart.
 */
export interface CoreValue {
  id: string; name: string; icon: string;
  /** The Chinese name, shown under the English (ADR 0070); null or left out = none (coreValuesOf always fills it). */
  nameZh?: string | null;
}
/** What a grant keeps of its values: the name as it was given (BR-PTS-159), never the icon (BR-PTS-276). */
export type GrantValue = Pick<CoreValue, 'id' | 'name'>;
/**
 * A value as a reply sends it: its icon always one of the set, and its Chinese name — on a grant only while the name it
 * was given in is still the value's name (BR-PTS-285), so an old English name is never paired with a new Chinese one.
 */
export interface ShownValue extends GrantValue { icon: CoreValueIcon; nameZh: string | null }

export const CORE_VALUES_SETTING = 'company_core_values';
export const MAX_CORE_VALUE_NAME = 191;
/** The refusal when a save sends an icon that isn't in the set (BR-PTS-271). */
export const CORE_VALUE_ICON_PROBLEM = 'Choose each core value’s icon from the list.';

type StoredValue = GrantValue & { icon?: unknown; nameZh?: unknown };
const isCoreValue = (v: unknown): v is StoredValue => {
  const { id, name } = (v ?? {}) as Partial<CoreValue>;
  return typeof id === 'string' && id !== '' && typeof name === 'string';
};

/** The stored list (a list, or its text on MariaDB) with every value given an id; null when they all have one already. */
export function withCoreValueIds(raw: unknown, newId: () => string): StoredValue[] | null {
  const list = storedList(raw);
  if (list.every(isCoreValue)) return null;
  return list.flatMap((v): StoredValue[] => {
    if (isCoreValue(v)) return [v];
    const name = String((typeof v === 'object' ? (v as Partial<CoreValue> | null)?.name : v) ?? '').trim();
    return name ? [{ id: newId(), name }] : [];
  });
}

/** The stored core values, in the company's order, each with its icon key. Any still without an id (the start-up step failed) are left out. */
export const coreValuesOf = (raw: unknown): CoreValue[] => storedList(raw).filter(isCoreValue)
  .map(({ id, name, icon, nameZh }) => ({
    id, name, icon: typeof icon === 'string' && icon ? icon : DEFAULT_CORE_VALUE_ICON,
    nameZh: typeof nameZh === 'string' && nameZh.trim() ? nameZh : null,
  }));

/** The values a grant carries as stored (a list of {id, name}, or its text on MariaDB); anything unreadable is left out. */
export const grantValuesOf = (raw: unknown): GrantValue[] => storedList(raw).filter(isCoreValue).map(({ id, name }) => ({ id, name }));

/**
 * The one look-up of a value's icon and Chinese name by id, from today's list (ADR 0056, 0070): each value gets its icon
 * now; one no longer in the list gets the heart (BR-PTS-276) and no Chinese name. A value carrying a `name` (a grant's,
 * as it was given) gets the Chinese name only while that is still the value's name (BR-PTS-285).
 */
export function withIcons<T extends { id: string; name?: string }>(values: T[], company: CoreValue[]): (T & { icon: CoreValueIcon; nameZh: string | null })[] {
  const now = new Map(company.map(v => [v.id, v]));
  return values.map(v => {
    const current = now.get(v.id);
    const sameName = !!current && (v.name === undefined || v.name === current.name);
    return { ...v, icon: iconOf(current?.icon), nameZh: sameName ? current!.nameZh ?? null : null };
  });
}

/** A grant's stored values (`PointsTransaction.coreValues`) as a reply sends them: each with its icon now; none stays null. */
export const grantValuesWithIcons = (raw: unknown, company: CoreValue[]): ShownValue[] | null =>
  (raw === null || raw === undefined ? null : withIcons(grantValuesOf(raw), company));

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
 * A value as the screen sends it to be saved: no id is a new one, which must bring its icon (ADR 0070); `icon` already
 * checked against the set. `nameZh` left out keeps the stored Chinese name; null or blank clears it.
 */
export interface SentValue { id?: string; name: string; icon?: CoreValueIcon; nameZh?: string | null }
/** A value as the screen loaded it: no icon is how a value saved before icons reads (the heart); no `nameZh`, none. */
export interface BeforeValue { id: string; name: string; icon?: string; nameZh?: string | null }

/** A new value needs its icon chosen — none is picked for it (ADR 0070). Values saved before still read as the heart. */
export const newValueIconProblem = (values: SentValue[]): string | null =>
  (values.some(v => v.id === undefined && v.icon === undefined) ? 'Choose an icon.' : null);

/** Why these Chinese names can't be saved, or null: each under the same limit as the English, and no two alike (compared as the English are). */
export function coreValueZhNamesProblem(values: Pick<CoreValue, 'nameZh'>[]): string | null {
  const seen = new Set<string>();
  for (const zh of values.map(v => v.nameZh?.trim() ?? '').filter(Boolean)) {
    if (zh.length > MAX_CORE_VALUE_NAME) return `Keep each Chinese name under ${MAX_CORE_VALUE_NAME + 1} characters.`;
    if (seen.has(nameKey(zh))) return `${zh} is already a core value.`;
    seen.add(nameKey(zh));
  }
  return null;
}

const zhOrNull = (v: string | null | undefined): string | null => (v && v.trim() ? v.trim() : null);

/**
 * The list to store for a save: a known id keeps it (a new name is a rename, a new icon a new look), no id is a new value.
 * Null when the list changed since the screen loaded it (`before`), its icons included (BR-PTS-273), or the screen sends an
 * id that isn't there.
 */
export function nextCoreValues(stored: CoreValue[], before: BeforeValue[], values: SentValue[], newId: () => string): CoreValue[] | null {
  const unchanged = stored.length === before.length && stored.every((v, i) =>
    v.id === before[i].id && v.name === before[i].name && v.icon === (before[i].icon ?? DEFAULT_CORE_VALUE_ICON)
    && (v.nameZh ?? null) === zhOrNull(before[i].nameZh));
  if (!unchanged) return null;
  const known = new Map(stored.map(v => [v.id, v]));
  const next: CoreValue[] = [];
  for (const { id, name, icon, nameZh } of values) {
    // A new value brings its icon (newValueIconProblem refuses one without, before this runs).
    const was = id === undefined ? { icon: icon ?? DEFAULT_CORE_VALUE_ICON, nameZh: null } : known.get(id);
    // Each known id once: a repeated one would give two values the same links.
    if (was === undefined) return null;
    if (id !== undefined) known.delete(id);
    const own = was.icon;
    next.push({
      id: id ?? newId(), name: name.trim(),
      // Sent back as it shows (or not sent): untouched, so a key since taken out of the set stays stored (BR-PTS-278).
      icon: icon === undefined || icon === iconOf(own) ? own : icon,
      nameZh: nameZh === undefined ? was.nameZh ?? null : zhOrNull(nameZh),
    });
  }
  return next;
}

/** The values a rule is linked to, in the company's order, each with its icon; a link to a value not in the list is left out. */
export function linkedCoreValues(values: CoreValue[], ids: unknown): ShownValue[] {
  const linked = new Set(parseList(ids));
  return values.filter(v => linked.has(v.id)).map(v => ({ id: v.id, name: v.name, icon: iconOf(v.icon), nameZh: v.nameZh ?? null }));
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

/** What a grant keeps: the values' names as they are now, never their icons (ADR 0056), and null rather than an empty list. */
export const valuesOrNone = (values: GrantValue[]): GrantValue[] | null =>
  (values.length ? values.map(({ id, name }) => ({ id, name })) : null);

/** Links as stored: each id once, and null rather than an empty list. */
export const idsOrNone = (ids: string[]): string[] | null => (ids.length ? [...new Set(ids)] : null);
