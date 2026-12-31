import { asc, inArray } from 'drizzle-orm';
import { db } from '../db/client.js';
import { positions } from '../db/schema.js';

// Settings → Positions, as other features check against them: anything that stores position ids (appraisal and scoring
// forms, How-to guide categories) refuses one that no longer exists.

/** Every position, names only (no pay), in Settings → Positions order — for pickers open to people without pay access. */
export async function positionNames(): Promise<{ id: string; name: string }[]> {
  return db.select({ id: positions.positionId, name: positions.name }).from(positions).orderBy(asc(positions.sortOrder), asc(positions.positionId));
}

/** Positions in the input that don't exist (so nothing points at a deleted position). */
export async function unknownPositionIds(ids: string[]): Promise<string[]> {
  const unique = [...new Set(ids)];
  if (!unique.length) return [];
  const found = await db.select({ id: positions.positionId }).from(positions).where(inArray(positions.positionId, unique));
  const known = new Set(found.map(f => f.id));
  return unique.filter(id => !known.has(id));
}
