import type { Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { scheduleBlocks } from '../db/schema.js';
import { z } from 'zod';
import { plannerStaff, saveStaffToPlan, staffToPlanView } from '../services/planner/plannerStaff.service.js';
import { nameOf } from '../services/userNames.service.js';
import { WORKING_WEEK } from '../services/planner/plannedWhere.service.js';
import { peopleOf } from '../services/planner/plannerStaff.logic.js';
import { teachersOn } from '../services/planner/rules.logic.js';

// Who the Planner plans (BR-PLAN-60–68; ADR 0039). Planners only — never positions, and a Last Working Day only for
// planned staff while it's still ahead (BR-PLAN-71, AC-PLAN-90).

/** GET /api/planner/staff — the planned ids, upcoming last days, and why the people on working-copy blocks aren't planned. */
export async function getPlannerStaff(_req: Request, res: Response) {
  const [staff, onBlocks] = await Promise.all([
    plannerStaff(),
    db.select({ teacherId: scheduleBlocks.teacherId, assignedTeacherIds: scheduleBlocks.assignedTeacherIds })
      .from(scheduleBlocks).where(eq(scheduleBlocks.weekDate, WORKING_WEEK)),
  ]);
  const onABlock = new Set(onBlocks.flatMap(b => teachersOn(peopleOf(b))));
  res.json({
    plannedIds: staff.planned.map(t => t.id),
    lastDays: Object.fromEntries(staff.lastDays),
    notPlanned: [...staff.notPlanned].filter(([id]) => onABlock.has(id)).map(([id, { reason }]) => ({ id, reason })),
  });
}

/** GET /api/planner/staff-to-plan — Settings → Operations → Staff to plan: positions (no pay) with staff counts. */
export async function getStaffToPlan(_req: Request, res: Response) {
  res.json(await staffToPlanView());
}

const staffToPlanSchema = z.object({
  unplannedPositionIds: z.array(z.string().max(10)).max(200),
  noPositionPlanned: z.boolean(),
}).strict();

/** PUT /api/planner/staff-to-plan — which positions the Planner plans (BR-PLAN-64–67). */
export async function putStaffToPlan(req: Request, res: Response) {
  const parsed = staffToPlanSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Validation error', errors: parsed.error.issues }); return; }
  const view = await saveStaffToPlan(parsed.data, await nameOf(req.user!.id, req.user!.email));
  if (!view) { res.status(400).json({ message: 'A position was deleted meanwhile — the list is updated, so save again.' }); return; }
  res.json(view);
}
