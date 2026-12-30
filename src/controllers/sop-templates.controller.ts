import { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client.js';
import { sopTemplates, sopTemplateCategories, sopSteps } from '../db/schema.js';
import { guideAccessOf, liveCategoriesOf, readableGuide } from '../services/guideAccess.service.js';
import { visibleCategories } from '../services/guideAccess.logic.js';
import { patchOf } from '../validators/patchOf.js';
import { webLink } from '../validators/webLink.js';
import { videoUrlField, videoUrlProblem, videoUrlRefusal } from '../services/guideVideo.logic.js';

// Flat, organization-wide library: ordering is global; who sees which guide follows its categories (ADR 0076).

// Curated FA icons admin can pick from. Kept short on purpose so the
// picker stays simple and design stays consistent.
const ALLOWED_ICONS = [
  'faClipboardCheck', 'faListCheck', 'faBookOpen', 'faRoad', 'faShieldHalved',
  'faUtensils', 'faBroom', 'faBoxOpen', 'faPersonWalking', 'faDoorOpen',
  'faTruck', 'faScrewdriverWrench', 'faFirstAid', 'faTriangleExclamation', 'faBell',
  'faFileLines', 'faGear', 'faCheckDouble', 'faUsers', 'faChalkboard',
  'faChild', 'faPhone', 'faEnvelope', 'faClock', 'faLightbulb',
  'faStar', 'faCamera', 'faLock', 'faClipboardList', 'faHandHoldingHeart',
  'faCalendarDays', 'faMoneyBillWave', 'faBus', 'faBed', 'faPuzzlePiece',
  'faPalette', 'faMusic', 'faBook', 'faGraduationCap', 'faUserShield',
  'faBoxesStacked', 'faTrash', 'faFire', 'faDroplet', 'faHandSparkles',
  'faTemperatureHalf', 'faSyringe', 'faBaby', 'faHouse', 'faKey',
] as const;

/** The library as the reader may see it (ADR 0076): hidden guides left out, each carrying only its open categories. */
export async function listTemplates(req: Request, res: Response): Promise<void> {
  const rows = await db.select().from(sopTemplates)
    .where(isNull(sopTemplates.deletedAt))
    .orderBy(asc(sopTemplates.displayOrder));
  const access = await guideAccessOf(req.user!);
  const categoriesOf = await liveCategoriesOf();

  // How many (live) steps each has — so pickers can leave out SOPs with nothing to check yet.
  const counts = await db.select({ sopTemplateId: sopSteps.sopTemplateId, n: sql<number>`COUNT(*)` })
    .from(sopSteps).where(isNull(sopSteps.deletedAt)).groupBy(sopSteps.sopTemplateId);
  const stepsOf = new Map(counts.map(c => [c.sopTemplateId, Number(c.n)]));

  res.json(rows.flatMap(r => {
    const categories = visibleCategories(access, categoriesOf.get(r.id) ?? []);
    return categories ? [{ ...r, categories, stepCount: stepsOf.get(r.id) ?? 0 }] : [];
  }));
}

/** One guide (ADR 0076): 404 when it's missing or hidden from the reader; `trainingOnly` when only their training opens it. */
export async function getTemplate(req: Request, res: Response): Promise<void> {
  const found = await readableGuide(req.user!, req.params.id);
  if (!found) { res.status(404).json({ message: 'How-To Guide not found' }); return; }
  const [{ n }] = await db.select({ n: sql<number>`COUNT(*)` }).from(sopSteps)
    .where(and(eq(sopSteps.sopTemplateId, found.guide.id), isNull(sopSteps.deletedAt)));
  res.json({ ...found.guide, categories: found.categories, stepCount: Number(n), trainingOnly: found.trainingOnly });
}

const setCategoriesSchema = z.object({
  categoryIds: z.array(z.string().min(1).max(36)),
});

// Full-replace, not incremental add/remove — same idiom as reorderSteps:
// delete everything this template currently has, then insert exactly the
// set the caller sent. Simpler and self-correcting vs. tracking diffs.
export async function setTemplateCategories(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const parsed = setCategoriesSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const [existing] = await db.select().from(sopTemplates).where(eq(sopTemplates.id, id));
  if (!existing || existing.deletedAt) {
    res.status(404).json({ message: 'How-To Guide not found' });
    return;
  }
  const now = new Date();
  const categoryIds = [...new Set(parsed.data.categoryIds)];
  await db.transaction(async (tx) => {
    await tx.delete(sopTemplateCategories).where(eq(sopTemplateCategories.sopTemplateId, id));
    for (const categoryId of categoryIds) {
      await tx.insert(sopTemplateCategories).values({ id: randomUUID(), sopTemplateId: id, categoryId, createdAt: now });
    }
  });
  res.json({ ok: true });
}

const upsertTemplateSchema = z.object({
  title: z.string().min(1).max(191),
  goal: z.string().nullable().optional(),
  videoUrl: webLink(500).nullable().optional(),
  icon: z.enum(ALLOWED_ICONS).optional(),
  displayOrder: z.number().int().min(0).optional(),
});

export async function createTemplate(req: Request, res: Response): Promise<void> {
  const parsed = upsertTemplateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const now = new Date();
  let displayOrder = parsed.data.displayOrder;
  if (displayOrder == null) {
    const [{ max }] = await db
      .select({ max: sql<number>`COALESCE(MAX(${sopTemplates.displayOrder}), -1)` })
      .from(sopTemplates)
      .where(isNull(sopTemplates.deletedAt));
    displayOrder = (Number(max) ?? -1) + 1;
  }
  const id = randomUUID();
  await db.insert(sopTemplates).values({
    id,
    title: parsed.data.title,
    goal: parsed.data.goal ?? null,
    videoUrl: parsed.data.videoUrl ?? null,
    icon: parsed.data.icon ?? 'faClipboardCheck',
    displayOrder,
    createdAt: now,
    updatedAt: now,
  });
  const [row] = await db.select().from(sopTemplates).where(eq(sopTemplates.id, id));
  res.json(row);
}

// A guide's old video link may be saved back unchanged, even an http one from before the https rule (guideVideo.logic);
// a new or changed one is judged in updateTemplate against the stored link.
const patchTemplateSchema = patchOf(upsertTemplateSchema).extend({ videoUrl: videoUrlField });

export async function updateTemplate(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const parsed = patchTemplateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const [existing] = await db.select().from(sopTemplates).where(eq(sopTemplates.id, id));
  if (!existing || existing.deletedAt) {
    res.status(404).json({ message: 'How-To Guide not found' });
    return;
  }
  const { videoUrl, ...rest } = parsed.data;
  const videoProblem = videoUrlProblem(videoUrl, existing.videoUrl);
  if (videoProblem) { res.status(400).json(videoUrlRefusal(videoProblem)); return; }
  const video = videoUrl === undefined ? {} : { videoUrl: videoUrl || null };
  await db.update(sopTemplates).set({ ...rest, ...video, updatedAt: new Date() }).where(eq(sopTemplates.id, id));
  const [row] = await db.select().from(sopTemplates).where(eq(sopTemplates.id, id));
  res.json(row);
}

// Soft-delete: keep the row so historical SopObservation rows can still
// resolve the template's title.
export async function deleteTemplate(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const [existing] = await db.select().from(sopTemplates).where(eq(sopTemplates.id, id));
  if (!existing) { res.status(404).json({ message: 'How-To Guide not found' }); return; }
  await db.update(sopTemplates).set({ deletedAt: new Date(), updatedAt: new Date() }).where(eq(sopTemplates.id, id));
  res.json({ ok: true });
}

const reorderSchema = z.object({
  orderedIds: z.array(z.string().min(1)),
});

export async function reorderTemplates(req: Request, res: Response): Promise<void> {
  const parsed = reorderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const now = new Date();
  await db.transaction(async (tx) => {
    for (let i = 0; i < parsed.data.orderedIds.length; i++) {
      await tx.update(sopTemplates)
        .set({ displayOrder: i, updatedAt: now })
        .where(eq(sopTemplates.id, parsed.data.orderedIds[i]));
    }
  });
  res.json({ ok: true });
}
