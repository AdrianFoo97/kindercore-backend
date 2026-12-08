import type { Request, Response } from 'express';
import { staffScopeFor } from '../services/performanceScope.service.js';
import { parseMatrixQuery } from '../services/talentMatrix.logic.js';
import { MatrixSettingError, matrixSettingView, saveFormTags, saveMatrixGrid, talentMatrix } from '../services/talentMatrix.service.js';
import { nameOf } from '../services/userNames.service.js';

// HRMS → Performance Management → Appraisal analysis: the Talent matrix (ADR 0028, 0029), for the staff the asker may see
// (their team, or everyone with whole-school HR).

const userOf = (req: Request) => ({ id: req.user!.id, role: req.user!.role, teacherId: req.user!.teacherId ?? null });

// appraisal-analysis.md Part B; ADR 0028, 0029.

/** GET /appraisal-analysis/matrix?forms=<id>,<id>&period=latest|year|YYYY-MM — the 3 × 3 grid for the staff the asker may see (never themselves). */
export async function getTalentMatrix(req: Request, res: Response): Promise<void> {
  const parsed = parseMatrixQuery(req.query);
  if (parsed.problem !== undefined) { res.status(400).json({ message: parsed.problem }); return; }
  const user = userOf(req);
  res.json(await talentMatrix(await staffScopeFor(user), user.teacherId, parsed.data));
}

/** GET /appraisal-analysis/matrix-setting — Settings → Talent matrix (whole-school HR). */
export async function getMatrixSetting(_req: Request, res: Response): Promise<void> {
  res.json(await matrixSettingView());
}

/** A refused save's status and reason — nothing is changed for you. */
async function saving(res: Response, run: () => Promise<unknown>): Promise<void> {
  try {
    res.json(await run());
  } catch (e) {
    if (e instanceof MatrixSettingError) { res.status(e.status).json({ message: e.message }); return; }
    throw e;
  }
}

/** PUT /appraisal-analysis/matrix-setting — the cut-offs and box names; 400 with the reason if they aren't valid. */
export async function putMatrixSetting(req: Request, res: Response): Promise<void> {
  await saving(res, async () => saveMatrixGrid(req.body, await nameOf(req.user!.id, 'Someone')));
}

/** PUT /appraisal-analysis/matrix-setting/forms/:familyId — one form's tags; 404 no such form, 409 it changed, 400 bad tags. */
export async function putFormTags(req: Request, res: Response): Promise<void> {
  await saving(res, async () => saveFormTags(String(req.params.familyId), req.body, await nameOf(req.user!.id, 'Someone')));
}
