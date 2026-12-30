import { Request, Response } from 'express';
import { replaceDummyPoints } from '../services/pointsDummy.service.js';
import { dummyPointsMessage } from '../services/pointsDummy.logic.js';

// Settings → Test → Dummy points: fill last month and this month with points, a few deductions and redemptions, so
// the Leaderboard, Rewards and HR's screens have something to show. Admins only, and only where the test tools are on
// (testEnvOnly) — never production.
export async function seedDummyPoints(_req: Request, res: Response): Promise<void> {
  const r = await replaceDummyPoints();
  if (r === 'no-staff') {
    res.status(400).json({ message: 'No current staff to give happiness points to. Add staff first.' });
    return;
  }
  const { rewardsInCatalog, ...counts } = r;
  res.json({
    message: dummyPointsMessage(counts),
    ...(rewardsInCatalog ? {} : { note: 'No rewards on offer (active and in stock), so no redemptions.' }),
    ...counts,
  });
}
