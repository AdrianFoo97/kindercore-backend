import { Request, Response } from 'express';
import { z } from 'zod';
import { lessonsOutsideWindow } from '../services/planner/subjectTime.service.js';

// Planner → a subject's allowed time (ADR 0058): before Save, how many planned lessons a new window would put outside it
// (BR-PLAN-121 (1)). The subject forms ask this, then save anyway or cancel. Counts only — no names, no blocks.

const periodCheckSchema = z.object({
  start: z.number().int().min(0).max(1440).nullable(),
  end: z.number().int().min(0).max(1440).nullable(),
}).strict();

export async function postSubjectPeriodCheck(req: Request, res: Response): Promise<void> {
  const parsed = periodCheckSchema.safeParse(req.body ?? {});
  if (!parsed.success) { res.status(400).json({ message: 'Send the allowed time as a start and an end (minutes), or both empty.' }); return; }
  const { start, end } = parsed.data;
  // Half a window, or one that ends first, counts nothing — the form refuses it before asking (BR-PLAN-120).
  const window = start != null && end != null && end > start ? { start, end } : null;
  const r = await lessonsOutsideWindow(req.params.id, window);
  if (!r) { res.status(404).json({ message: 'That subject isn’t there any more.' }); return; }
  res.json(r);
}
