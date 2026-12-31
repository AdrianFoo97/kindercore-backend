import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { teachers } from '../db/schema.js';

/** The answer when an address or a form names a teacher by an id nobody has, as stored (ADR 0093). */
export const STAFF_GONE = 'This staff member is no longer there.';

/**
 * The person's id exactly as stored, or null when no record has it. MySQL compares Teacher.id without regard to case or
 * trailing spaces (utf8mb4_unicode_ci, PAD SPACE), so "T-HANA " in an address finds t-hana's row: an own-record check
 * and every write use this id, never the address's spelling, or "T-HANA" would pass for someone else.
 */
export async function storedTeacherId(spelled: string): Promise<string | null> {
  const [row] = await db.select({ id: teachers.id }).from(teachers).where(eq(teachers.id, spelled)).limit(1);
  return row?.id ?? null;
}
