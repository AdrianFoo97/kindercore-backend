// A school-kept list in its own order (task categories, notice categories, event stages…): the rules any such list
// shares. Pure.

import { nameKey } from './branches.logic.js';

/**
 * Why this name can't be used in the list, or null: blank, over `max` once trimmed, or another item has it (capitals and
 * spaces at either end don't count). `noun` names the item in the message ("stage"). Notice categories and event stages
 * use it; task categories still have their own wording (KNOWN-DEBT).
 */
export function listNameProblem(name: string, others: { id: string; name: string }[], selfId: string | null | undefined, rules: { max: number; noun: string }): string | null {
  const { max, noun } = rules;
  const trimmed = name.trim();
  if (!trimmed) return `Give the ${noun} a name.`;
  if (trimmed.length > max) return `Keep the name to ${max} characters (now ${trimmed.length}).`;
  if (others.some(o => o.id !== selfId && nameKey(o.name) === nameKey(name))) return `There's already a ${noun} called “${trimmed}”.`;
  return null;
}

/** Where a new item goes to be last: after the highest place (deletes leave gaps, so never the count). */
export const nextSortOrder = (list: { sortOrder: number }[]): number => Math.max(-1, ...list.map(c => c.sortOrder)) + 1;

/** A new order must list exactly the items there are now — else someone changed the list meanwhile. */
export const reorderIssue = (orderedIds: string[], current: { id: string }[]): string | null =>
  orderedIds.length === current.length && new Set(orderedIds).size === orderedIds.length && current.every(c => orderedIds.includes(c.id))
    ? null
    : 'The list changed — reload and try again.';
