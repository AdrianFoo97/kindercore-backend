import type { Request, Response } from 'express';
import { z } from 'zod';
import { setShadowing, shadowingList, shadowingOf } from '../services/planner/shadowing.service.js';
import { nameOf } from '../services/userNames.service.js';

// Shadowing (operations-planner.md §14; ADR 0079). Who may call each route is set in the routes file: the setters
// (shadowingSetter) list and save; only the person themselves reads their own (ownTeacher). The rules are in
// shadowing.logic, which answers with the reason in plain words.

// Shape only — who may be listed, and how many, is the rules' (shadowProblem). 20 is far past the cap of 3: a guard on size.
const listSchema = z.object({ shadowedTeacherIds: z.array(z.string().max(36)).max(20) }).strict();

/** GET /staff-shadowing — who shadows whom (live links only). */
export async function getStaffShadowing(_req: Request, res: Response): Promise<void> {
  res.json(await shadowingList());
}

/** PUT /staff-shadowing/:teacherId — the final list of whom this person shadows. */
export async function putStaffShadowing(req: Request, res: Response): Promise<void> {
  const parsed = listSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Choose who they shadow.' }); return; }
  // Their name only — never an email, which would then show as who added the link.
  const by = { userId: req.user!.id, name: (await nameOf(req.user!.id, '')) || null };
  const r = await setShadowing(req.params.teacherId, parsed.data.shadowedTeacherIds, by);
  if (r.status === 'ok') res.status(204).end();
  else res.status(r.status).json({ message: r.message });
}

/** GET /teachers/:teacherId/timetable/shadowing — the caller's own: whose lessons they see, and who shadows them. */
export async function getMyShadowing(req: Request, res: Response): Promise<void> {
  res.json(await shadowingOf(req.params.teacherId, req.user!.id));
}
