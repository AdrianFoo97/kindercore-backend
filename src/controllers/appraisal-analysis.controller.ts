import type { Request, Response } from 'express';
import { z } from 'zod';
import { staffScopeFor } from '../services/performanceScope.service.js';
import { analysisForms, appraisalXY } from '../services/appraisalAnalysis.service.js';

// HRMS → Performance Management → Appraisal analysis: two appraisal sections
// on an X–Y grid, for the staff the asker may see (their team, or everyone).

const userOf = (req: Request) => ({ id: req.user!.id, role: req.user!.role, teacherId: req.user!.teacherId ?? null });

/** GET /appraisal-analysis/forms — forms with completed appraisals, and their sections. */
export async function getAnalysisForms(req: Request, res: Response): Promise<void> {
  res.json(await analysisForms(await staffScopeFor(userOf(req))));
}

const querySchema = z.object({
  familyId: z.string().min(1).max(36),
  x: z.string().min(1).max(191),
  y: z.string().min(1).max(191),
  period: z.enum(['latest', 'year']).default('latest'),
});

/** GET /appraisal-analysis?familyId&x&y&period — one dot per staff member. */
export async function getAppraisalXY(req: Request, res: Response): Promise<void> {
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) { res.status(400).json({ message: 'Pick a form and two sections.' }); return; }
  if (parsed.data.x === parsed.data.y) { res.status(400).json({ message: 'Pick two different sections.' }); return; }
  const { familyId, x, y, period } = parsed.data;
  res.json(await appraisalXY(await staffScopeFor(userOf(req)), { familyId: familyId!, x: x!, y: y!, period: period ?? 'latest' }));
}
