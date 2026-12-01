// A school-kept list in its own order (task categories, notice categories…): the rules any such list shares. Pure.

/** Where a new item goes to be last: after the highest place (deletes leave gaps, so never the count). */
export const nextSortOrder = (list: { sortOrder: number }[]): number => Math.max(-1, ...list.map(c => c.sortOrder)) + 1;

/** A new order must list exactly the items there are now — else someone changed the list meanwhile. */
export const reorderIssue = (orderedIds: string[], current: { id: string }[]): string | null =>
  orderedIds.length === current.length && new Set(orderedIds).size === orderedIds.length && current.every(c => orderedIds.includes(c.id))
    ? null
    : 'The list changed — reload and try again.';
