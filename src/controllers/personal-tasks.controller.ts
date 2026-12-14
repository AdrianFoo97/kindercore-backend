import type { Request, Response } from 'express';
import { z } from 'zod';
import { addPersonalTask, changePersonalTask, deletePersonalTask, personalTasksOf, type WriteResult } from '../services/personalTasks.service.js';

// Staff app → Timetable → personal tasks (personal-tasks.md, ADR 0033). Who may call each route is set in the routes file:
// the owner writes, the owner and the line above read. The rules themselves (day, times, working hours, the day's limit)
// are in personalTasks.logic, which answers with the reason in plain words.

// Shape only: lengths, days, steps and hours are checked by the rules so the reason reads well ("Keep the title to 80 characters").
const fieldsSchema = z.object({
  title: z.string().max(500),
  dayOfWeek: z.number().int(),
  startMinute: z.number().int(),
  durationMinutes: z.number().int(),
}).strict();

const send = (res: Response, r: WriteResult) => {
  if (r.status === 'ok') res.status(204).end();
  else res.status(r.status).json({ message: r.message });
};

// The first reason only — the app shows it as it is (a list of issues would be added on after it).
const invalid = (res: Response, issues: z.ZodIssue[]) => res.status(400).json({ message: issues[0]?.message ?? 'Check the task.' });

/** GET /teachers/:teacherId/personal-tasks */
export async function getPersonalTasks(req: Request, res: Response): Promise<void> {
  const r = await personalTasksOf(req.params.teacherId);
  if (!r) { res.status(404).json({ message: 'Staff member not found' }); return; }
  res.json(r);
}

/** POST /teachers/:teacherId/personal-tasks */
export async function postPersonalTask(req: Request, res: Response): Promise<void> {
  const parsed = fieldsSchema.safeParse(req.body);
  if (!parsed.success) { invalid(res, parsed.error.issues); return; }
  send(res, await addPersonalTask(req.params.teacherId, parsed.data));
}

/** PATCH /teachers/:teacherId/personal-tasks/:taskId — the full new values. */
export async function patchPersonalTask(req: Request, res: Response): Promise<void> {
  const parsed = fieldsSchema.safeParse(req.body);
  if (!parsed.success) { invalid(res, parsed.error.issues); return; }
  send(res, await changePersonalTask(req.params.teacherId, req.params.taskId, parsed.data));
}

/** DELETE /teachers/:teacherId/personal-tasks/:taskId */
export async function removePersonalTask(req: Request, res: Response): Promise<void> {
  send(res, await deletePersonalTask(req.params.teacherId, req.params.taskId));
}
