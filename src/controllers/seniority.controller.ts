import { randomUUID } from 'crypto';
import { Request, Response } from 'express';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client.js';
import { seniorityIncrements, teachers } from '../db/schema.js';
import { malaysiaDate } from '../services/staffAccess.service.js';
import { incrementSetting } from '../services/seniority.service.js';
import { incrementProblem, nextIncrementDue, seniorityPay, seniorityRate } from '../services/seniority.logic.js';
import { dayOf } from '../services/staffDates.logic.js';
import { nameOf } from '../services/userNames.service.js';

// Seniority wages (staff-records.md §14.6, §15): a person's dated increments and when the next is due (pay access for
// them), adding one (HR with pay for the person), changing or deleting one (whole-school HR with pay). The app never gives an increment itself — HR records it here.

const incrementSchema = z.object({
  amount: z.number(),
  effectiveDate: z.string().max(10),
  note: z.string().max(500).nullable().optional(),
}).strict();

const salaryTypeOf = (t: { salaryType: string | null; isFixedSalary: boolean | null }) => t.salaryType ?? (t.isFixedSalary ? 'fixed' : 'formula');

/** GET /salary/teachers/:teacherId/seniority — their increments (newest first), this month's amount and the next due date. */
export async function getSeniority(req: Request, res: Response): Promise<void> {
  const [t] = await db.select().from(teachers).where(eq(teachers.id, req.params.teacherId));
  if (!t) { res.status(404).json({ message: 'Staff member not found' }); return; }
  const [rows, setting] = await Promise.all([
    db.select().from(seniorityIncrements).where(eq(seniorityIncrements.teacherId, t.id)).orderBy(desc(seniorityIncrements.effectiveDate), desc(seniorityIncrements.createdAt)),
    incrementSetting(),
  ]);
  const now = new Date();
  const increments = rows.map(r => ({ amount: r.amount, effectiveDate: r.effectiveDate }));
  res.json({
    perHour: salaryTypeOf(t) === 'hourly',
    rateNow: seniorityRate(increments, now),
    monthlyNow: seniorityPay(t, increments, now),
    increments: rows.map(r => ({ id: r.id, amount: r.amount, effectiveDate: dayOf(r.effectiveDate), note: r.note, createdAt: r.createdAt, createdByName: r.createdByName })),
    setting,
    nextDue: nextIncrementDue(setting, { joined: dayOf(t.createdAt), confirmed: dayOf(t.confirmedAt), lastDay: dayOf(t.resignedAt) }, malaysiaDate(now)),
  });
}

/** POST /salary/teachers/:teacherId/seniority { amount, effectiveDate, note? } — record an increment (back-dating allowed). */
export async function postSeniority(req: Request, res: Response): Promise<void> {
  const parsed = incrementSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Couldn’t read the increment.' }); return; }
  const problem = incrementProblem(parsed.data.amount, parsed.data.effectiveDate);
  if (problem) { res.status(400).json({ message: problem }); return; }
  const [t] = await db.select({ id: teachers.id }).from(teachers).where(eq(teachers.id, req.params.teacherId));
  if (!t) { res.status(404).json({ message: 'Staff member not found' }); return; }
  const id = randomUUID();
  await db.insert(seniorityIncrements).values({
    id, teacherId: t.id, amount: parsed.data.amount, effectiveDate: new Date(parsed.data.effectiveDate), note: parsed.data.note?.trim() || null,
    createdAt: new Date(), createdByName: await nameOf(req.user!.id, 'Someone'),
  });
  res.status(201).json({ id });
}

/** PUT /salary/seniority/:id — correct an increment (whole-school HR with pay). */
export async function putSeniority(req: Request, res: Response): Promise<void> {
  const parsed = incrementSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: parsed.error.issues[0]?.message ?? 'Couldn’t read the increment.' }); return; }
  const problem = incrementProblem(parsed.data.amount, parsed.data.effectiveDate);
  if (problem) { res.status(400).json({ message: problem }); return; }
  const r = await db.update(seniorityIncrements).set({ amount: parsed.data.amount, effectiveDate: new Date(parsed.data.effectiveDate), note: parsed.data.note?.trim() || null })
    .where(eq(seniorityIncrements.id, req.params.id));
  if (!(r as unknown as [{ affectedRows: number }])[0]?.affectedRows) { res.status(404).json({ message: 'That increment no longer exists.' }); return; }
  res.status(204).end();
}

/** DELETE /salary/seniority/:id — remove a mistaken increment (whole-school HR with pay). */
export async function deleteSeniority(req: Request, res: Response): Promise<void> {
  await db.delete(seniorityIncrements).where(eq(seniorityIncrements.id, req.params.id));
  res.status(204).end();
}
