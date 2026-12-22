import { randomUUID } from 'crypto';
import { Request, Response } from 'express';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { placeholderTeachers, scheduleBlocks } from '../db/schema.js';
import { applyBlockChanges, type BlockData } from '../services/planner/planner.service.js';
import { MAX_LUNCH_MINUTES } from '../services/planner/rules.logic.js';
import { MAX_LUNCH_PARTS, lunchPartsProblem } from '../services/planner/lunchParts.logic.js';
import { defaultLunchMinutes } from '../services/planner/planner.service.js';

// Operations Planner → placeholder teachers: stand-ins for planning ahead
// (a teacher not hired yet, "Teacher A"). They have what the planner needs —
// branches, subjects / classes they may teach, working hours, days, lunch —
// and nothing else: they never appear in HR, payroll or staff lists. Every
// planning rule and Auto-plan treat them like a teacher; later each one is
// swapped for a real teacher ("Replace with…").

const list = (v: unknown): string[] => {
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return []; } }
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
};
const nums = (v: unknown): number[] => {
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return []; } }
  return Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : [];
};

const fields = {
  name: z.string().trim().min(1).max(191),
  color: z.string().min(4).max(7),
  branchIds: z.array(z.string()).min(1),
  allowedSubjectIds: z.array(z.string()).nullable().optional(),
  allowedClassroomIds: z.array(z.string()).nullable().optional(),
  workStartMinute: z.number().int().min(0).max(1440),
  workEndMinute: z.number().int().min(0).max(1440),
  workDays: z.array(z.number().int().min(0).max(4)).min(1),
  lunchBreakMinutes: z.number().int().min(0).max(MAX_LUNCH_MINUTES).nullable().optional(),
  // How many equal parts its lunch is planned in (ADR 0053); null / left out = one break.
  lunchParts: z.number().int().min(1).max(MAX_LUNCH_PARTS).nullable().optional(),
};
const schema = z.object(fields).refine(d => d.workEndMinute > d.workStartMinute, { message: 'Working hours must end after they start.' });

const shape = (r: typeof placeholderTeachers.$inferSelect) => ({
  ...r, branchIds: list(r.branchIds), allowedSubjectIds: list(r.allowedSubjectIds), allowedClassroomIds: list(r.allowedClassroomIds), workDays: nums(r.workDays),
});

export async function getPlaceholders(_req: Request, res: Response): Promise<void> {
  const rows = await db.select().from(placeholderTeachers).orderBy(placeholderTeachers.name);
  res.json(rows.map(shape));
}

/** Why this placeholder's lunch split can't be saved with its length (its own, else the default) — or null. */
async function lunchSplitProblem(d: { lunchBreakMinutes?: number | null; lunchParts?: number | null }): Promise<string | null> {
  return lunchPartsProblem(d.lunchBreakMinutes ?? await defaultLunchMinutes(), d.lunchParts ?? 1);
}

export async function createPlaceholder(req: Request, res: Response): Promise<void> {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Validation error' }); return; }
  const id = randomUUID();
  const d = parsed.data;
  const lunchProblem = await lunchSplitProblem(d);
  if (lunchProblem) { res.status(400).json({ message: lunchProblem }); return; }
  await db.insert(placeholderTeachers).values({
    id, name: d.name, color: d.color, branchIds: d.branchIds, allowedSubjectIds: d.allowedSubjectIds?.length ? d.allowedSubjectIds : null,
    allowedClassroomIds: d.allowedClassroomIds?.length ? d.allowedClassroomIds : null, workStartMinute: d.workStartMinute, workEndMinute: d.workEndMinute,
    workDays: d.workDays, lunchBreakMinutes: d.lunchBreakMinutes ?? null, lunchParts: d.lunchParts ?? 1, createdAt: new Date(),
  });
  const [row] = await db.select().from(placeholderTeachers).where(eq(placeholderTeachers.id, id));
  res.status(201).json(shape(row));
}

export async function updatePlaceholder(req: Request, res: Response): Promise<void> {
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Validation error' }); return; }
  const d = parsed.data;
  // Checked only when the length or split changes, so HR changing the school default never blocks an unrelated save
  // (the saved split is then planned as one break — ADR 0053).
  const [saved] = await db.select({ lunchBreakMinutes: placeholderTeachers.lunchBreakMinutes, lunchParts: placeholderTeachers.lunchParts })
    .from(placeholderTeachers).where(eq(placeholderTeachers.id, req.params.id));
  if (!saved) { res.status(404).json({ message: 'That placeholder isn’t there any more.' }); return; }
  const nextParts = d.lunchParts !== undefined ? d.lunchParts ?? 1 : saved.lunchParts ?? 1;
  const lunchChanged = (d.lunchBreakMinutes ?? null) !== (saved.lunchBreakMinutes ?? null) || nextParts !== (saved.lunchParts ?? 1);
  const lunchProblem = lunchChanged ? await lunchSplitProblem({ lunchBreakMinutes: d.lunchBreakMinutes, lunchParts: nextParts }) : null;
  if (lunchProblem) { res.status(400).json({ message: lunchProblem }); return; }
  const r = await db.update(placeholderTeachers).set({
    name: d.name, color: d.color, branchIds: d.branchIds, allowedSubjectIds: d.allowedSubjectIds?.length ? d.allowedSubjectIds : null,
    allowedClassroomIds: d.allowedClassroomIds?.length ? d.allowedClassroomIds : null, workStartMinute: d.workStartMinute, workEndMinute: d.workEndMinute,
    workDays: d.workDays, lunchBreakMinutes: d.lunchBreakMinutes ?? null,
    // Left out = keep the saved split (an older form doesn't send it).
    ...(d.lunchParts !== undefined ? { lunchParts: d.lunchParts ?? 1 } : {}),
  }).where(eq(placeholderTeachers.id, req.params.id));
  if (!(r as unknown as [{ affectedRows: number }])[0]?.affectedRows) { res.status(404).json({ message: 'That placeholder isn’t there any more.' }); return; }
  const [row] = await db.select().from(placeholderTeachers).where(eq(placeholderTeachers.id, req.params.id));
  res.json(shape(row));
}

/** Delete a placeholder: its blocks stay, flagged as needing a teacher. */
export async function deletePlaceholder(req: Request, res: Response): Promise<void> {
  const id = req.params.id;
  await db.transaction(async tx => {
    await tx.update(scheduleBlocks).set({ teacherId: null, updatedAt: new Date() }).where(eq(scheduleBlocks.teacherId, id));
    const withIt = (await tx.select({ id: scheduleBlocks.id, assigned: scheduleBlocks.assignedTeacherIds }).from(scheduleBlocks)).filter(b => list(b.assigned).includes(id));
    for (const b of withIt) await tx.update(scheduleBlocks).set({ assignedTeacherIds: list(b.assigned).filter(x => x !== id) as never }).where(eq(scheduleBlocks.id, b.id));
    await tx.delete(placeholderTeachers).where(eq(placeholderTeachers.id, id));
  });
  res.json({ message: 'Deleted' });
}

const replaceSchema = z.object({ teacherId: z.string().min(1), weekDate: z.string().min(1), branchId: z.string().min(1) });

/** Hand every block of this placeholder (this branch's week) to a real teacher — one checked step; refused (with why) if any would break a rule. */
export async function replacePlaceholder(req: Request, res: Response): Promise<void> {
  const parsed = replaceSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Pick the teacher who takes over.' }); return; }
  const { teacherId, weekDate, branchId } = parsed.data;
  const id = req.params.id;
  const week = await db.select().from(scheduleBlocks).where(and(eq(scheduleBlocks.weekDate, new Date(weekDate)), eq(scheduleBlocks.branchId, branchId)));
  const updates = week
    .filter(b => b.teacherId === id || list(b.assignedTeacherIds).includes(id))
    .map(b => ({
      id: b.id,
      data: {
        dayOfWeek: b.dayOfWeek, startMinute: b.startMinute, durationMinutes: b.durationMinutes,
        teacherId: b.teacherId === id ? teacherId : b.teacherId, subjectId: b.subjectId, taskId: b.taskId, classroomId: b.classroomId,
        assignedTeacherIds: list(b.assignedTeacherIds).map(x => (x === id ? teacherId : x)), notes: b.notes, isLocked: !!b.isLocked,
      } satisfies BlockData,
    }));
  if (!updates.length) { res.json({ replaced: 0 }); return; }
  const r = await applyBlockChanges(new Date(weekDate), branchId, { deletes: [], updates, creates: [] });
  if ('problem' in r) { res.status(409).json({ message: r.problem }); return; }
  res.json({ replaced: updates.length });
}
