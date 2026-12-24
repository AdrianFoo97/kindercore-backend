import { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client.js';
import { allowanceTypes, teacherAllowances } from '../db/schema.js';
import { patchOf } from '../validators/patchOf.js';
import { lockedTransaction } from '../db/lockedTransaction.js';
import {
  QUALIFICATION_ALLOWANCE, isQualificationAllowanceName, lockTeacher, tierHolderCount, tierSetAllowanceTypeId, withTiersLocked,
} from '../services/payIncentives.service.js';

// ── Allowance Types CRUD ─────────────────────────────────────────────────────

export async function getAllowanceTypes(_req: Request, res: Response): Promise<void> {
  const rows = await db.select().from(allowanceTypes).orderBy(allowanceTypes.sortOrder);
  res.json(rows);
}

const typeSchema = z.object({
  name: z.string().min(1),
  isDefault: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
  icon: z.string().min(1).max(50).optional(),
  isGuaranteed: z.boolean().optional(),
  parentId: z.string().nullable().optional(),
});

/** "Qualification Allowance" belongs to the type qualification tiers set (found by that name) — no other type takes it. */
const RESERVED_NAME = 'Qualification Allowance is the allowance qualification tiers set. Choose another name.';

export async function createAllowanceType(req: Request, res: Response): Promise<void> {
  const parsed = typeSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Validation error' }); return; }
  if (isQualificationAllowanceName(parsed.data.name)) { res.status(409).json({ message: RESERVED_NAME }); return; }
  const id = randomUUID();
  await db.insert(allowanceTypes).values({
    id,
    name: parsed.data.name,
    isDefault: parsed.data.isDefault ?? false,
    sortOrder: parsed.data.sortOrder ?? 0,
    icon: parsed.data.icon ?? 'gift',
    isGuaranteed: parsed.data.isGuaranteed ?? true,
    parentId: parsed.data.parentId ?? null,
    createdAt: new Date(),
  });
  const [created] = await db.select().from(allowanceTypes).where(eq(allowanceTypes.id, id));
  res.status(201).json(created);
}

export async function updateAllowanceType(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const parsed = patchOf(typeSchema).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Validation error' }); return; }
  // Qualification tiers find the allowance they set by this name, so it keeps it.
  const [current] = await db.select({ name: allowanceTypes.name }).from(allowanceTypes).where(eq(allowanceTypes.id, id));
  if (current?.name === QUALIFICATION_ALLOWANCE && parsed.data.name !== undefined && parsed.data.name !== QUALIFICATION_ALLOWANCE) {
    res.status(409).json({ message: 'Qualification Allowance can’t be renamed: qualification tiers set it.' });
    return;
  }
  if (current?.name !== QUALIFICATION_ALLOWANCE && parsed.data.name !== undefined && isQualificationAllowanceName(parsed.data.name)) {
    res.status(409).json({ message: RESERVED_NAME });
    return;
  }
  await db.update(allowanceTypes).set(parsed.data).where(eq(allowanceTypes.id, id));
  const [updated] = await db.select().from(allowanceTypes).where(eq(allowanceTypes.id, id));
  res.json(updated);
}

export async function deleteAllowanceType(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  // With the tiers locked, so nobody is given a tier between the check and the delete.
  const refused = await withTiersLocked(async tx => {
    const [current] = await tx.select({ name: allowanceTypes.name }).from(allowanceTypes).where(eq(allowanceTypes.id, id));
    if (current?.name === QUALIFICATION_ALLOWANCE && await tierHolderCount(tx) > 0) return true;
    // Delete all teacher allowances of this type
    await tx.delete(teacherAllowances).where(eq(teacherAllowances.allowanceTypeId, id));
    await tx.delete(allowanceTypes).where(eq(allowanceTypes.id, id));
    return false;
  });
  if (refused) {
    res.status(409).json({ message: 'Qualification Allowance can’t be deleted while staff have a qualification tier — it’s their pay.' });
    return;
  }
  res.json({ ok: true });
}

// ── Teacher Allowances ───────────────────────────────────────────────────────

export async function getTeacherAllowances(req: Request, res: Response): Promise<void> {
  const { teacherId } = req.params;
  const rows = await db.select().from(teacherAllowances).where(eq(teacherAllowances.teacherId, teacherId));
  res.json(rows);
}

const upsertSchema = z.object({
  allowances: z.array(z.object({
    allowanceTypeId: z.string().min(1),
    amount: z.number().min(0),
  })),
});

export async function upsertTeacherAllowances(req: Request, res: Response): Promise<void> {
  const { teacherId } = req.params;
  const parsed = upsertSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: 'Validation error' }); return; }
  const incoming = parsed.data.allowances;
  const incomingIds = new Set(incoming.map(a => a.allowanceTypeId));
  if (incomingIds.size !== incoming.length) { res.status(400).json({ message: 'Each allowance can be sent once.' }); return; }

  const now = new Date();
  // One transaction, with the person's Teacher row locked first — as a tier change takes it — so the tier read here is
  // the tier as it is while this saves.
  const refusal = await lockedTransaction(async tx => {
    if (!await lockTeacher(tx, teacherId)) return { status: 404, message: 'This staff member no longer exists.' };
    const existing = await tx.select().from(teacherAllowances).where(eq(teacherAllowances.teacherId, teacherId));
    const existingMap = new Map(existing.map(r => [r.allowanceTypeId, r]));

    // A person with a qualification tier: their Qualification Allowance is the tier's amount, changed only through the
    // tier. Sent unchanged (or left out) it's kept as it is; a different amount is refused, and nothing is saved.
    const tierSet = await tierSetAllowanceTypeId(teacherId, tx);
    if (tierSet) {
      const stored = existing.filter(r => r.allowanceTypeId === tierSet).reduce((sum, r) => sum + r.amount, 0);
      const sent = incoming.find(a => a.allowanceTypeId === tierSet);
      if (sent && Math.round(sent.amount * 100) !== Math.round(stored * 100)) {
        return { status: 409, message: 'Qualification Allowance is set by their qualification tier. Change the tier instead.' };
      }
    }

    // Delete any existing allowances not in the incoming payload
    for (const ex of existing) {
      if (ex.allowanceTypeId === tierSet) continue;
      if (!incomingIds.has(ex.allowanceTypeId)) {
        await tx.delete(teacherAllowances).where(eq(teacherAllowances.id, ex.id));
      }
    }

    for (const entry of incoming) {
      if (entry.allowanceTypeId === tierSet) continue;
      const ex = existingMap.get(entry.allowanceTypeId);
      if (ex) {
        if (ex.amount !== entry.amount) {
          await tx.update(teacherAllowances).set({ amount: entry.amount, updatedAt: now }).where(eq(teacherAllowances.id, ex.id));
        }
      } else if (entry.amount > 0) {
        await tx.insert(teacherAllowances).values({
          id: randomUUID(), teacherId, allowanceTypeId: entry.allowanceTypeId,
          amount: entry.amount, updatedAt: now,
        });
      }
    }
    return null;
  });
  if (refusal) { res.status(refusal.status).json({ message: refusal.message }); return; }

  const updated = await db.select().from(teacherAllowances).where(eq(teacherAllowances.teacherId, teacherId));
  res.json(updated);
}
