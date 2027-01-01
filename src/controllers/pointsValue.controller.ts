import type { Request, Response } from 'express';
import { z } from 'zod';
import { pointValueProblem } from '../services/pointsValue.logic.js';
import { readPointsValue, savePointsValue } from '../services/pointsValue.service.js';
import { nameOf } from '../services/userNames.service.js';

const sen = z.number().int().nullable();
const valueSchema = z.object({ pointValueSen: sen, budgetSen: sen });

/** GET /api/points/value — whole-school HR only (ADR 0098 §1). */
export async function getPointsValue(_req: Request, res: Response): Promise<void> {
  res.json(await readPointsValue());
}

/** PUT /api/points/value — both set or both cleared, refused with the reason, never clamped (BR-PTS-378). */
export async function putPointsValue(req: Request, res: Response): Promise<void> {
  const parsed = valueSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Enter the value of one point and the monthly budget in whole sen.' }); return; }
  const { pointValueSen, budgetSen } = parsed.data;
  const problem = pointValueProblem(pointValueSen, budgetSen);
  if (problem) { res.status(400).json({ message: problem }); return; }
  // Who changed it leaves the server as a name, never an email (SECURITY.md).
  res.json(await savePointsValue(pointValueSen, budgetSen, (await nameOf(req.user!.id, '')) || null));
}
