import { asc } from 'drizzle-orm';
import { db } from '../db/client.js';
import { staffNoticeCategories } from '../db/schema.js';
import type { BuiltIn } from './staffNoticeCategories.logic.js';

// Notice categories — reading (ADR 0020). Every notice payload carries its category's look (name, icon, colour), read
// live, so a rename or recolour shows on every notice at once without touching the notices. School news is New students.

export type CategoryRow = typeof staffNoticeCategories.$inferSelect;
/** What a notice carries of its category. */
export interface CategoryTag { id: string; name: string; icon: string; color: string }

export const tagOf = (c: Pick<CategoryRow, 'id' | 'name' | 'icon' | 'color'>): CategoryTag => ({ id: c.id, name: c.name, icon: c.icon, color: c.color });

/** The list in the school's order. */
export const categoryList = () =>
  db.select().from(staffNoticeCategories).orderBy(asc(staffNoticeCategories.sortOrder), asc(staffNoticeCategories.createdAt));

/** Looks up a notice's category by id — an unknown id falls back to the default — plus New students for school news. */
export async function categoryLookup() {
  const rows = await categoryList();
  const byId = new Map(rows.map(r => [r.id, r]));
  const builtIn = (b: BuiltIn) => rows.find(r => r.builtIn === b);
  const fallback = builtIn('DEFAULT') ?? rows[0];
  return {
    of: (id: string | null | undefined): CategoryTag | null => {
      const row = (id && byId.get(id)) || fallback;
      return row ? tagOf(row) : null;
    },
    schoolNews: (): CategoryTag | null => { const row = builtIn('SCHOOL_NEWS'); return row ? tagOf(row) : null; },
    /** What school events show as (BR-NB-62). */
    events: (): CategoryTag | null => { const row = builtIn('EVENTS'); return row ? tagOf(row) : null; },
  };
}
