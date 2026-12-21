import type { Response } from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client.js';
import { teachers } from '../db/schema.js';
import { REASON_MAX } from '../services/points.logic.js';

// What the points and the redemptions controllers share: the person check and the reason field.

export async function ensureTeacher(teacherId: string, res: Response): Promise<boolean> {
  const [t] = await db.select().from(teachers).where(eq(teachers.id, teacherId));
  if (!t) { res.status(404).json({ message: 'Teacher not found' }); return false; }
  return true;
}

/** A reason HR must give (a correction, a cancel): 1 to REASON_MAX characters, trimmed. */
export const reasonField = z.string({ error: 'Give a reason.' }).trim().min(1, 'Give a reason.').max(REASON_MAX);
