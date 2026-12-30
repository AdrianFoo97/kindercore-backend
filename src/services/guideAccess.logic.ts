// Who may see which how-to guide (ADR 0076; how-to-guides.md §6, BR-GUIDE-3 to 7). Pure: the service reads the data.

/** What a reader may see: everything (`all`: guide managers and admins), or only `categoryIds`, those open to their position. */
export interface GuideAccess { all: boolean; categoryIds: ReadonlySet<string> }

export const SEES_EVERYTHING: GuideAccess = { all: true, categoryIds: new Set() };

/** Whether one category is open to the reader. */
export function categoryOpen(access: GuideAccess, categoryId: string): boolean {
  return access.all || access.categoryIds.has(categoryId);
}

/**
 * The guide's categories the reader may see, given its live ones (soft-deleted categories already left out), or null
 * when the guide is hidden from them: every one of its categories is closed. A guide with no category is open to all.
 */
export function visibleCategories<C extends { id: string }>(access: GuideAccess, liveCategories: readonly C[]): C[] | null {
  if (access.all || !liveCategories.length) return [...liveCategories];
  const open = liveCategories.filter(c => access.categoryIds.has(c.id));
  return open.length ? open : null;
}

/** The ids among `ids` the reader may not use (a suggestion may only file a guide under categories open to them). */
export function closedCategoryIds(access: GuideAccess, ids: readonly string[]): string[] {
  return access.all ? [] : [...new Set(ids)].filter(id => !access.categoryIds.has(id));
}

/**
 * What a suggestion files the guide under: the categories the suggester chose, plus the guide's current ones that are
 * closed to them (they can neither see nor remove those; BR-GUIDE-15). Their order: chosen first.
 */
export function withClosedKept(access: GuideAccess, chosen: readonly string[], current: readonly string[]): string[] {
  const kept = access.all ? [] : current.filter(id => !access.categoryIds.has(id));
  return [...new Set([...chosen, ...kept])];
}
