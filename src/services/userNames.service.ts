import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { users } from '../db/schema.js';

// Who did something, as a record keeps it ("Reported by", "Posted by", a history line) — the person's name at that
// moment, or `fallback` (usually their email) when they have none. The one copy.

export async function nameOf(userId: string, fallback: string): Promise<string> {
  const [u] = await db.select({ name: users.name }).from(users).where(eq(users.id, userId));
  return u?.name || fallback;
}
