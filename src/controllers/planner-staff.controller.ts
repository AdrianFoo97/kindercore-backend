import type { Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { scheduleBlocks } from '../db/schema.js';
import { z } from 'zod';
import { plannerStaff, saveStaffToPlan, staffToPlanView } from '../services/planner/plannerStaff.service.js';
import { WORKING_WEEK } from '../services/planner/plannedWhere.service.js';
import { peopleOf } from '../services/planner/plannerStaff.logic.js';
import { teachersOn } from '../services/planner/rules.logic.js';

// Who the Planner plans (BR-PLAN-60–68; ADR 0041). Planners only. The Planner's own read never sends positions; only
// the Staff to plan list does (the name, Q31). A Last Working Day only while it's still ahead (BR-PLAN-71, AC-PLAN-90).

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

/** GET /api/planner/staff-to-plan — the Planner's Staff to plan: every current staff member with their tick (ADR 0041). */
export async function getStaffToPlan(_req: Request, res: Response) {
  res.json(await staffToPlanView());
}

const staffToPlanSchema = z.object({
  changes: z.array(z.object({ teacherId: z.string().min(1).max(36), planned: z.boolean() }).strict()).min(1).max(500)
    .refine(cs => new Set(cs.map(x => x.teacherId)).size === cs.length, { message: 'Each person only once.' }),
}).strict();

/** PUT /api/planner/staff-to-plan — switch people on or off; answers with the list plus anyone skipped (BR-PLAN-75). */
export async function putStaffToPlan(req: Request, res: Response) {
  const parsed = staffToPlanSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Validation error', errors: parsed.error.issues }); return; }
  const skipped = await saveStaffToPlan(parsed.data.changes);
  if (!skipped) { res.status(400).json({ message: 'Not a staff member.' }); return; }
  res.json({ ...(await staffToPlanView()), skipped });
}
