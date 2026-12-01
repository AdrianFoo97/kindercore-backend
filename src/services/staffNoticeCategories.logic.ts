// Notice categories (staff-noticeboard.md §14, BR-NB-43..61; ADR 0020): the school's list of kinds of notice, each with a
// name, an icon from a fixed set and a colour. Two are built in and known by a marker, never by name (both can be
// renamed): the default (General — new notices start on it, it can't be deleted) and New students (what school news
// shows as — the children icon, never picked for a notice). Pure, unit-tested.

import { nameKey } from './branches.logic.js';

export const NOTICE_CATEGORY_NAME_MAX = 30;
export type BuiltIn = 'DEFAULT' | 'SCHOOL_NEWS';

/** New students' icon — its own; never offered to another category or a notice. */
export const SCHOOL_NEWS_ICON = 'faChildren';

/**
 * The icons a category may have (Font Awesome free solid, by name) — the one copy of the allowed set: the server checks
 * against it and sends it to the picker. Order doesn't matter: the picker's grid order is the frontend's ICON_GROUPS
 * (noticeIcons.ts; ADR 0020). Not here: the children icon (New students) and the pin.
 */
export const NOTICE_CATEGORY_ICONS = [
  'faBullhorn', 'faFileLines', 'faClipboardCheck', 'faScaleBalanced', 'faListCheck', 'faLightbulb',
  'faShieldHalved', 'faKitMedical', 'faFireExtinguisher', 'faHandsBubbles', 'faVirus', 'faSmog', 'faCloudShowersHeavy',
  'faCalendarXmark', 'faCalendarCheck', 'faUmbrellaBeach', 'faDoorClosed',
  'faStar', 'faMusic', 'faGraduationCap', 'faTrophy', 'faCakeCandles', 'faPaintbrush', 'faFutbol',
  'faUsers', 'faChalkboardUser', 'faHandshake', 'faUserPlus',
  'faClock',
  'faBus', 'faUtensils', 'faBroom', 'faScrewdriverWrench',
] as const;

export interface NoticeCategoryRow {
  id: string;
  name: string;
  icon: string;
  color: string;
  builtIn: BuiltIn | null;
  newNoticesAskConfirm: boolean;
  newNoticesNoEnd: boolean;
  sortOrder: number;
}

/** The list made once at release (BR-NB-53, §14.10), in order. */
export const STARTING_NOTICE_CATEGORIES: { name: string; icon: string; color: string; builtIn: BuiltIn | null; newNoticesAskConfirm: boolean; newNoticesNoEnd: boolean }[] = [
  { name: 'General', icon: 'faBullhorn', color: '#14b8a6', builtIn: 'DEFAULT', newNoticesAskConfirm: false, newNoticesNoEnd: false },
  { name: 'Policy & procedure', icon: 'faFileLines', color: '#3b82f6', builtIn: null, newNoticesAskConfirm: true, newNoticesNoEnd: true },
  { name: 'Health & safety', icon: 'faShieldHalved', color: '#ef4444', builtIn: null, newNoticesAskConfirm: true, newNoticesNoEnd: false },
  { name: 'Holidays & closures', icon: 'faCalendarXmark', color: '#22c55e', builtIn: null, newNoticesAskConfirm: false, newNoticesNoEnd: false },
  { name: 'Events', icon: 'faStar', color: '#ec4899', builtIn: null, newNoticesAskConfirm: false, newNoticesNoEnd: false },
  { name: 'Meetings & training', icon: 'faUsers', color: '#a855f7', builtIn: null, newNoticesAskConfirm: false, newNoticesNoEnd: false },
  { name: 'Reminders & deadlines', icon: 'faClock', color: '#f59e0b', builtIn: null, newNoticesAskConfirm: false, newNoticesNoEnd: false },
  { name: 'New students', icon: SCHOOL_NEWS_ICON, color: '#84cc16', builtIn: 'SCHOOL_NEWS', newNoticesAskConfirm: false, newNoticesNoEnd: false },
];

/** The status a name problem answers with: a duplicate is a clash with the list (409); blank or too long is bad input (400). */
export const nameProblemStatus = (name: string): 400 | 409 => (!name.trim() || name.trim().length > NOTICE_CATEGORY_NAME_MAX ? 400 : 409);

/** Why this name can't be used (blank, over 30, or another category has it — case and spaces don't count), or null. */
export function noticeCategoryNameProblem(name: string, others: Pick<NoticeCategoryRow, 'id' | 'name'>[], selfId?: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return 'Give the category a name.';
  if (trimmed.length > NOTICE_CATEGORY_NAME_MAX) return `Keep the name to ${NOTICE_CATEGORY_NAME_MAX} characters (now ${trimmed.length}).`;
  if (others.some(o => o.id !== selfId && nameKey(o.name) === nameKey(name))) return `There's already a category called “${trimmed}”.`;
  return null;
}

/** Why this icon can't be a category's, or null — only the fixed set (never the children icon or the pin). */
export const noticeCategoryIconProblem = (icon: string): string | null =>
  (NOTICE_CATEGORY_ICONS as readonly string[]).includes(icon) ? null : 'Pick an icon from the list.';

/** New students: only its name and colour can change (its icon is fixed; it has no starting values). */
export function builtInPatchProblem(row: Pick<NoticeCategoryRow, 'builtIn'>, patch: { icon?: unknown; newNoticesAskConfirm?: unknown; newNoticesNoEnd?: unknown }): string | null {
  if (row.builtIn !== 'SCHOOL_NEWS') return null;
  return patch.icon !== undefined || patch.newNoticesAskConfirm !== undefined || patch.newNoticesNoEnd !== undefined
    ? 'New students’ icon is fixed for school news, and it has no starting values.' : null;
}

/**
 * Why this category can't be deleted as asked, or null (BR-NB-49): the built-ins can't go; one that notices use needs
 * another category to move them to — not itself, not New students.
 */
export function noticeCategoryDeleteRefusal(id: string, moveTo: string | undefined, list: Pick<NoticeCategoryRow, 'id' | 'name' | 'builtIn'>[], usedBy: number): { status: 400 | 404 | 409; message: string } | null {
  const row = list.find(c => c.id === id);
  if (!row) return { status: 404, message: 'That category no longer exists.' };
  if (row.builtIn === 'DEFAULT') return { status: 409, message: `“${row.name}” is the default category — it can’t be deleted.` };
  if (row.builtIn === 'SCHOOL_NEWS') return { status: 409, message: `“${row.name}” is built in for school news — it can’t be deleted.` };
  if (!usedBy) return null;
  if (!moveTo) return { status: 409, message: `${usedBy === 1 ? '1 notice uses' : `${usedBy} notices use`} it — pick a category to move ${usedBy === 1 ? 'it' : 'them'} to.` };
  const target = list.find(c => c.id === moveTo);
  if (!target || moveTo === id || target.builtIn === 'SCHOOL_NEWS') return { status: 400, message: 'Pick another category to move its notices to.' };
  return null;
}

/** May a notice be in this category? Any that exists, except New students (school news only). */
export const categoryUsableForNotice = (row: Pick<NoticeCategoryRow, 'builtIn'> | undefined): boolean => !!row && row.builtIn !== 'SCHOOL_NEWS';
