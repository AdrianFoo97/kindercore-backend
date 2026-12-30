import { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/client.js';
import {
  sopTemplateRevisions, sopTemplates, sopSteps, sopTemplateCategories, users,
} from '../db/schema.js';
import { notify } from '../services/notifications.service.js';
import { UNKNOWN_IMAGE_MESSAGE, unknownGuideImageIds } from '../services/guideStepImages.service.js';
import { guideSuggestedMessage } from '../services/notifications.logic.js';
import { guideAccessOf, isGuideManager, liveCategoriesOf, visibleGuideIds } from '../services/guideAccess.service.js';
import type { AuthUser } from '../middlewares/auth.middleware.js';
import { closedCategoryIds, withClosedKept } from '../services/guideAccess.logic.js';
import { videoUrlField, videoUrlProblem, videoUrlRefusal } from '../services/guideVideo.logic.js';

// mysql2 only auto-parses a JSON column if the server reports it as the
// real JSON wire type — MariaDB (what test/production actually run,
// unlike local dev's real MySQL 8) never does, since its "JSON" is just a
// CHECK-constrained LONGTEXT alias, so the driver hands back a raw string
// instead. Same gotcha already worked around in candidates/packages/
// planner/salary/settings/students controllers; sop-revisions never got
// it because it was only ever exercised against local dev.
function parseJsonField<T>(v: T | string): T {
  return typeof v === 'string' ? JSON.parse(v) : v;
}
function normalizeRevision<T extends { stepsJson: unknown; categoryIdsJson: unknown; improvementReasonsJson: unknown; reviewCommentsJson: unknown }>(row: T): T {
  return {
    ...row,
    stepsJson: parseJsonField(row.stepsJson),
    categoryIdsJson: row.categoryIdsJson == null ? null : parseJsonField(row.categoryIdsJson),
    improvementReasonsJson: row.improvementReasonsJson == null ? null : parseJsonField(row.improvementReasonsJson),
    reviewCommentsJson: row.reviewCommentsJson == null ? null : parseJsonField(row.reviewCommentsJson),
  };
}

const MAX_IMPROVEMENT_REASONS = 10;
const MAX_REASON_LENGTH = 300;

const MAX_REVIEW_NOTE_LENGTH = 1000;
const REASONS_REQUIRED = 'Say why this guide needs improving before suggesting changes.';
const ALREADY_REVIEWED = 'Revision has already been reviewed';
const TRY_IT_FIRST = 'Try it out first — start a trial before approving.';
/** Still to be decided by a reviewer: send back / reject work from either. */
const UNDECIDED: string[] = ['PENDING', 'TRIAL'];

const CATEGORY_NOT_OPEN = 'That category isn’t available — pick again.';

/**
 * What a suggestion files the guide under (ADR 0076): only categories open to the suggester, and an existing guide's
 * categories closed to them stay on it, unseen (BR-GUIDE-15). Undefined = leave the guide's categories as they are.
 */
async function suggestionCategories(user: { id: string; role: string; teacherId?: string | null }, sopTemplateId: string | null,
  chosen: string[] | undefined): Promise<{ ids: string[] | null } | { refused: string }> {
  if (!chosen) return { ids: null };
  const access = await guideAccessOf(user);
  const current = sopTemplateId ? ((await liveCategoriesOf([sopTemplateId])).get(sopTemplateId) ?? []).map(c => c.id) : [];
  // A closed id the guide already carries is one the form kept, not one the suggester picked.
  if (closedCategoryIds(access, chosen).some(id => !current.includes(id))) return { refused: CATEGORY_NOT_OPEN };
  return { ids: withClosedKept(access, chosen, current) };
}

/** Reasons with spacing tidied and blank entries dropped. */
function cleanReasons(raw: string[] | undefined): string[] {
  return (raw ?? []).map(r => r.replace(/\s+/g, ' ')).filter(Boolean);
}

/**
 * A teacher suggesting a change to an existing guide must first say why
 * (step 1 of the flow) — the reviewer weighs the change against the reason.
 */
async function missingReasons(sopTemplateId: string | null, reasons: string[], user: { id: string; role: string }): Promise<boolean> {
  return !!sopTemplateId && reasons.length === 0 && !(await isGuideManager(user));
}

async function reviewerStamp(reviewer: { id: string; email: string }) {
  const [row] = await db.select({ name: users.name }).from(users).where(eq(users.id, reviewer.id));
  const now = new Date();
  return { reviewedByUserId: reviewer.id, reviewedByName: row?.name ?? reviewer.email, reviewedAt: now, updatedAt: now };
}

async function loadRevision(id: string) {
  const [row] = await db.select().from(sopTemplateRevisions).where(eq(sopTemplateRevisions.id, id));
  return row;
}

const proposedStepSchema = z.object({
  section: z.string().min(1).max(100),
  title: z.string().min(1).max(191),
  detail: z.string().nullable().optional(),
  linkedTemplateId: z.string().min(1).max(36).nullable().optional(),
  /** A stored step photo (POST /sop-steps/images). */
  imageId: z.string().uuid().nullable().optional(),
});

/** True (and answered 400) when a step points at a photo that isn't a stored step photo. */
async function refusedImages(steps: { imageId?: string | null }[], res: Response): Promise<boolean> {
  if (!(await unknownGuideImageIds(steps.map(st => st.imageId))).length) return false;
  res.status(400).json({ message: UNKNOWN_IMAGE_MESSAGE });
  return true;
}

const createRevisionSchema = z.object({
  // Editing an existing SOP vs. proposing a brand-new one — a new proposal
  // has no live template to attach to until it's approved, so this is null.
  sopTemplateId: z.string().min(1).max(36).nullable().optional(),
  title: z.string().min(1).max(191),
  goal: z.string().nullable().optional(),
  videoUrl: videoUrlField,
  icon: z.string().max(50).nullable().optional(),
  steps: z.array(proposedStepSchema),
  categoryIds: z.array(z.string().min(1).max(36)).optional(),
  // Step 1 of a teacher's "Suggest an improvement": why this guide needs
  // changing. Required for a teacher improving an existing guide (checked in
  // createRevision); blank entries are dropped.
  improvementReasons: z.array(z.string().trim().max(MAX_REASON_LENGTH)).max(MAX_IMPROVEMENT_REASONS).optional(),
  // A supervisor authoring their own guide (not a teacher's proposal) can
  // save work-in-progress without it landing in anyone's review queue —
  // see the DRAFT status note on listRevisions below. Ignored (treated as
  // false) for a plain teacher; the frontend never shows this option to
  // anyone without OPERATION_SOP_APPROVE, but the field itself doesn't
  // need a permission check here since a DRAFT is only ever visible to
  // its own author regardless of who creates it.
  asDraft: z.boolean().optional(),
});

export async function listRevisions(req: Request, res: Response): Promise<void> {
  const { status, sopTemplateId } = req.query as Record<string, string | undefined>;
  const conditions = [];
  if (status) conditions.push(eq(sopTemplateRevisions.status, status as any));
  if (sopTemplateId) conditions.push(eq(sopTemplateRevisions.sopTemplateId, sopTemplateId));
  // This route only requires authMiddleware (any signed-in user can submit
  // a proposal, so any signed-in user needs to be able to list — if only
  // to see their own). Without this, that same low bar let anyone read
  // every OTHER teacher's proposals too — including ones still pending
  // review and any rejection notes on them — since a query-string filter
  // is a client-chosen narrowing, not a security boundary. Only the
  // Improvement Inbox's real reviewers (OPERATION_SOP_APPROVE, or admin)
  // get the unscoped list; everyone else is force-scoped to their own,
  // regardless of what they pass in the query string.
  const canSeeAll = await isGuideManager(req.user!);
  // DRAFT is always private to its own author, even for a reviewer who can
  // otherwise see everyone's PENDING queue — a draft is unfinished work,
  // never something waiting on someone else's decision, so "see all"
  // never applies to it. Force this scope regardless of canSeeAll.
  if (!canSeeAll || status === 'DRAFT') conditions.push(eq(sopTemplateRevisions.proposedByUserId, req.user!.id));
  const rows = await db.select().from(sopTemplateRevisions)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(desc(sopTemplateRevisions.createdAt));
  res.json(rows.map(normalizeRevision));
}

export async function getRevision(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const [revision] = await db.select().from(sopTemplateRevisions).where(eq(sopTemplateRevisions.id, id));
  if (!revision) { res.status(404).json({ message: 'Revision not found' }); return; }

  // Same visibility rule as listRevisions — a reviewer/admin can open any
  // revision from the Improvement Inbox; anyone else can only fetch their
  // own (guessing another teacher's revision id shouldn't expose it).
  const canSeeAll = await isGuideManager(req.user!);
  if (!canSeeAll && revision.proposedByUserId !== req.user!.id) {
    res.status(404).json({ message: 'Revision not found' });
    return;
  }
  res.json(normalizeRevision(revision));
}

const GUIDE_NOT_FOUND = 'How-To Guide not found';
const affected = (r: unknown) => (r as [{ affectedRows?: number }])[0]?.affectedRows ?? 0;

/**
 * The live guide a suggestion improves, or null when it's deleted or hidden from them. A hidden guide answers exactly as
 * a missing one, even one in their training (ADR 0076), so the answer never tells them it exists.
 */
async function improvableGuide(user: AuthUser, guideId: string) {
  const [guide] = await db.select({ id: sopTemplates.id, videoUrl: sopTemplates.videoUrl }).from(sopTemplates)
    .where(and(eq(sopTemplates.id, guideId), isNull(sopTemplates.deletedAt)));
  return guide && (await visibleGuideIds(user, [guide.id])).has(guide.id) ? guide : null;
}

export async function createRevision(req: Request, res: Response): Promise<void> {
  const parsed = createRevisionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  // An improvement carries the guide's video link along: that one may stay as it is (guideVideo.logic).
  let currentVideoUrl: string | null = null;
  if (parsed.data.sopTemplateId) {
    const guide = await improvableGuide(req.user!, parsed.data.sopTemplateId);
    if (!guide) { res.status(404).json({ message: GUIDE_NOT_FOUND }); return; }
    currentVideoUrl = guide.videoUrl;
  }
  const videoProblem = videoUrlProblem(parsed.data.videoUrl, currentVideoUrl);
  if (videoProblem) { res.status(400).json(videoUrlRefusal(videoProblem)); return; }
  const filed = await suggestionCategories(req.user!, parsed.data.sopTemplateId ?? null, parsed.data.categoryIds);
  if ('refused' in filed) { res.status(400).json({ message: filed.refused }); return; }

  const proposer = req.user!;
  const reasons = cleanReasons(parsed.data.improvementReasons);
  if (await missingReasons(parsed.data.sopTemplateId ?? null, reasons, proposer)) {
    res.status(400).json({ message: REASONS_REQUIRED });
    return;
  }
  if (await refusedImages(parsed.data.steps, res)) return;
  const [userRow] = await db.select({ name: users.name }).from(users).where(eq(users.id, proposer.id));

  const now = new Date();
  const id = randomUUID();
  await db.insert(sopTemplateRevisions).values({
    id,
    sopTemplateId: parsed.data.sopTemplateId ?? null,
    title: parsed.data.title,
    goal: parsed.data.goal ?? null,
    videoUrl: parsed.data.videoUrl || null,
    icon: parsed.data.icon ?? null,
    stepsJson: parsed.data.steps,
    improvementReasonsJson: parsed.data.sopTemplateId && reasons.length ? reasons : null,
    categoryIdsJson: filed.ids,
    status: parsed.data.asDraft ? 'DRAFT' : 'PENDING',
    proposedByUserId: proposer.id,
    proposedByName: userRow?.name ?? proposer.email,
    createdAt: now,
    updatedAt: now,
  });
  const [row] = await db.select().from(sopTemplateRevisions).where(eq(sopTemplateRevisions.id, id));
  // A suggestion sent for review (not a draft) needs a reviewer.
  if (!parsed.data.asDraft) {
    await notify(guideSuggestedMessage({ id, title: parsed.data.title, byName: row.proposedByName ?? 'A staff member', isNewGuide: !parsed.data.sopTemplateId }), { actorUserId: req.user!.id });
  }
  res.json(normalizeRevision(row));
}

// A reviewer edits the proposal's own content (fix a typo, tighten a step's
// wording, drop a step that doesn't belong) before approving it — no
// sopTemplateId here, that link is set at creation and never changes.
// approveRevision (below) reads stepsJson/title/etc. straight off this row,
// so whatever's saved here is exactly what goes live on approval.
const updateRevisionSchema = z.object({
  title: z.string().min(1).max(191),
  goal: z.string().nullable().optional(),
  videoUrl: videoUrlField,
  icon: z.string().max(50).nullable().optional(),
  steps: z.array(proposedStepSchema),
  categoryIds: z.array(z.string().min(1).max(36)).optional(),
});

export async function updateRevision(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const parsed = updateRevisionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const [revision] = await db.select().from(sopTemplateRevisions).where(eq(sopTemplateRevisions.id, id));
  if (!revision) { res.status(404).json({ message: 'Revision not found' }); return; }
  // Editable while undecided: PENDING, on TRIAL (fixing what the trial showed),
  // or a private DRAFT. Anything already APPROVED/REJECTED is final.
  if (!['PENDING', 'TRIAL', 'DRAFT'].includes(revision.status)) {
    res.status(409).json({ message: 'Revision has already been reviewed' });
    return;
  }
  const videoProblem = videoUrlProblem(parsed.data.videoUrl, revision.videoUrl);
  if (videoProblem) { res.status(400).json(videoUrlRefusal(videoProblem)); return; }
  if (await refusedImages(parsed.data.steps, res)) return;

  await db.update(sopTemplateRevisions).set({
    title: parsed.data.title,
    goal: parsed.data.goal ?? null,
    videoUrl: parsed.data.videoUrl || null,
    icon: parsed.data.icon ?? null,
    stepsJson: parsed.data.steps,
    categoryIdsJson: parsed.data.categoryIds ?? null,
    updatedAt: new Date(),
  }).where(eq(sopTemplateRevisions.id, id));

  const [row] = await db.select().from(sopTemplateRevisions).where(eq(sopTemplateRevisions.id, id));
  res.json(normalizeRevision(row));
}

export async function approveRevision(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const [revision] = await db.select().from(sopTemplateRevisions).where(eq(sopTemplateRevisions.id, id));
  if (!revision) { res.status(404).json({ message: 'Revision not found' }); return; }
  // A suggestion is approved only after it was tried in practice (TRIAL).
  // A DRAFT can go straight to APPROVED — "Publish Now" on a supervisor's
  // own draft skips the review queue entirely, since they already hold the
  // approval permission gating this whole endpoint.
  if (revision.status === 'PENDING') {
    res.status(409).json({ message: TRY_IT_FIRST });
    return;
  }
  if (revision.status !== 'TRIAL' && revision.status !== 'DRAFT') {
    res.status(409).json({ message: ALREADY_REVIEWED });
    return;
  }

  const reviewer = req.user!;
  const [reviewerRow] = await db.select({ name: users.name }).from(users).where(eq(users.id, reviewer.id));
  const now = new Date();
  const steps = parseJsonField(revision.stepsJson) as { section: string; title: string; detail?: string | null; linkedTemplateId?: string | null; imageId?: string | null }[];
  const categoryIds = revision.categoryIdsJson == null ? null : (parseJsonField(revision.categoryIdsJson) as string[]);

  let templateId = revision.sopTemplateId;
  let newVersion: number;

  const outcome = await db.transaction(async (tx) => {
    // Locked, so two approvals of this guide's suggestions raise its version one after the other, never both from one read.
    const [existing] = templateId
      ? await tx.select().from(sopTemplates).where(and(eq(sopTemplates.id, templateId), isNull(sopTemplates.deletedAt))).for('update')
      : [];
    // Deleted since it was suggested: nothing to improve, and nothing written.
    if (templateId && !existing) return 'guide gone' as const;
    // Claimed first, only while it's still as read above: of two approvals at once, or an approval racing the proposer's
    // Submit, one goes on and the other writes nothing.
    const claimed = await tx.update(sopTemplateRevisions).set({
      status: 'APPROVED',
      reviewedByUserId: reviewer.id,
      reviewedByName: reviewerRow?.name ?? reviewer.email,
      reviewedAt: now,
      updatedAt: now,
    }).where(and(eq(sopTemplateRevisions.id, id), eq(sopTemplateRevisions.status, revision.status)));
    if (!affected(claimed)) return 'decided meanwhile' as const;

    if (templateId) {
      // Editing an existing SOP — bump its version and swap in the
      // proposed content. Old steps are soft-deleted (not hard-deleted)
      // so historical SopObservationStepResult rows can still resolve
      // what they referred to at the time.
      newVersion = existing.currentVersion + 1;
      await tx.update(sopTemplates).set({
        title: revision.title,
        goal: revision.goal,
        videoUrl: revision.videoUrl,
        icon: revision.icon ?? existing.icon,
        currentVersion: newVersion,
        updatedAt: now,
      }).where(eq(sopTemplates.id, templateId));
      await tx.update(sopSteps).set({ deletedAt: now, updatedAt: now })
        .where(and(eq(sopSteps.sopTemplateId, templateId), isNull(sopSteps.deletedAt)));
    } else {
      // Brand-new SOP — create the live template now that it's approved.
      newVersion = 1;
      templateId = randomUUID();
      const [{ max }] = await tx
        .select({ max: sql<number>`COALESCE(MAX(${sopTemplates.displayOrder}), -1)` })
        .from(sopTemplates)
        .where(isNull(sopTemplates.deletedAt));
      await tx.insert(sopTemplates).values({
        id: templateId,
        title: revision.title,
        goal: revision.goal,
        videoUrl: revision.videoUrl,
        icon: revision.icon ?? 'faClipboardCheck',
        currentVersion: 1,
        displayOrder: (Number(max) ?? -1) + 1,
        createdAt: now,
        updatedAt: now,
      });
    }

    for (let i = 0; i < steps.length; i++) {
      const st = steps[i];
      await tx.insert(sopSteps).values({
        id: randomUUID(),
        sopTemplateId: templateId,
        section: st.section,
        title: st.title,
        detail: st.detail ?? null,
        linkedTemplateId: st.linkedTemplateId ?? null,
        imageId: st.imageId ?? null,
        displayOrder: i,
        createdAt: now,
        updatedAt: now,
      });
    }

    if (categoryIds) {
      await tx.delete(sopTemplateCategories).where(eq(sopTemplateCategories.sopTemplateId, templateId));
      for (const categoryId of [...new Set(categoryIds)]) {
        await tx.insert(sopTemplateCategories).values({ id: randomUUID(), sopTemplateId: templateId!, categoryId, createdAt: now });
      }
    }

    await tx.update(sopTemplateRevisions).set({ sopTemplateId: templateId, versionNumber: newVersion })
      .where(eq(sopTemplateRevisions.id, id));
    return 'approved' as const;
  });
  if (outcome === 'guide gone') { res.status(404).json({ message: GUIDE_NOT_FOUND }); return; }
  if (outcome === 'decided meanwhile') { res.status(409).json({ message: ALREADY_REVIEWED }); return; }

  const [row] = await db.select().from(sopTemplateRevisions).where(eq(sopTemplateRevisions.id, id));
  res.json(normalizeRevision(row));
}

const rejectSchema = z.object({
  reviewNote: z.string().max(1000).nullable().optional(),
});

export async function rejectRevision(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const parsed = rejectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const [revision] = await db.select().from(sopTemplateRevisions).where(eq(sopTemplateRevisions.id, id));
  if (!revision) { res.status(404).json({ message: 'Revision not found' }); return; }
  if (!UNDECIDED.includes(revision.status)) { res.status(409).json({ message: ALREADY_REVIEWED }); return; }

  const reviewer = req.user!;
  const [reviewerRow] = await db.select({ name: users.name }).from(users).where(eq(users.id, reviewer.id));
  const now = new Date();
  await db.update(sopTemplateRevisions).set({
    status: 'REJECTED',
    reviewedByUserId: reviewer.id,
    reviewedByName: reviewerRow?.name ?? reviewer.email,
    reviewedAt: now,
    reviewNote: parsed.data.reviewNote ?? null,
    updatedAt: now,
  }).where(eq(sopTemplateRevisions.id, id));

  const [row] = await db.select().from(sopTemplateRevisions).where(eq(sopTemplateRevisions.id, id));
  res.json(normalizeRevision(row));
}

// ── Send back for changes ──────────────────────────────────────────────────
// A reviewer returns a waiting suggestion to the person who sent it, with
// feedback (required — "change it" with no why helps nobody). It's then the
// proposer's turn: they edit and resubmit, which puts it back in review.

const MAX_STEP_COMMENTS = 100;

// Comments written step by step while going through the suggestion, plus an
// optional overall note. At least one of them is needed.
const returnSchema = z.object({
  reviewNote: z.string().trim().max(MAX_REVIEW_NOTE_LENGTH).nullable().optional(),
  comments: z.array(z.object({
    section: z.string().max(100),
    stepTitle: z.string().min(1).max(191),
    comment: z.string().trim().max(MAX_REVIEW_NOTE_LENGTH),
  })).max(MAX_STEP_COMMENTS).optional(),
});

export async function returnRevision(req: Request, res: Response): Promise<void> {
  const parsed = returnSchema.safeParse(req.body);
  const note = parsed.success ? (parsed.data.reviewNote || null) : null;
  const comments = parsed.success ? (parsed.data.comments ?? []).filter(c => c.comment) : [];
  if (!parsed.success || (!note && comments.length === 0)) {
    res.status(400).json({ message: 'Say what needs changing.', errors: parsed.success ? undefined : parsed.error.issues });
    return;
  }
  const { id } = req.params;
  const revision = await loadRevision(id);
  if (!revision) { res.status(404).json({ message: 'Revision not found' }); return; }
  if (!UNDECIDED.includes(revision.status)) { res.status(409).json({ message: ALREADY_REVIEWED }); return; }

  await db.update(sopTemplateRevisions).set({
    status: 'CHANGES_REQUESTED',
    reviewNote: note,
    reviewCommentsJson: comments.length ? comments : null,
    ...(await reviewerStamp(req.user!)),
  }).where(eq(sopTemplateRevisions.id, id));
  res.json(normalizeRevision(await loadRevision(id)));
}

/** What the proposer sends with their own suggestion going (back) into review — its guide never changes. */
const sendForReviewSchema = createRevisionSchema.omit({ sopTemplateId: true, asDraft: true });

/**
 * The proposer's changes after a send-back. Only they can resubmit, only
 * while it's with them (CHANGES_REQUESTED). The reviewer's feedback stays
 * on the row, so whoever reviews it next sees what was asked for.
 */
export const resubmitRevision = (req: Request, res: Response) => sendOwnForReview(req, res, 'CHANGES_REQUESTED');

/**
 * My own resumed DRAFT sent for review ("Submit" on it): the same row goes to PENDING, keeping the guide it improves,
 * and its video link is judged against the draft's own (guideVideo.logic) — never a new suggestion beside the draft.
 */
export const submitDraft = (req: Request, res: Response) => sendOwnForReview(req, res, 'DRAFT');

async function sendOwnForReview(req: Request, res: Response, from: 'CHANGES_REQUESTED' | 'DRAFT'): Promise<void> {
  const parsed = sendForReviewSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }
  const { id } = req.params;
  const revision = await loadRevision(id);
  // Someone else's suggestion looks the same as a missing one (no probing ids).
  if (!revision || revision.proposedByUserId !== req.user!.id) { res.status(404).json({ message: 'Revision not found' }); return; }
  const notWaiting = () => res.status(409).json({ message: from === 'DRAFT' ? 'This draft has already been sent.' : 'This suggestion isn’t waiting for your changes.' });
  if (revision.status !== from) { notWaiting(); return; }
  if (revision.sopTemplateId && !(await improvableGuide(req.user!, revision.sopTemplateId))) {
    res.status(404).json({ message: GUIDE_NOT_FOUND });
    return;
  }
  const videoProblem = videoUrlProblem(parsed.data.videoUrl, revision.videoUrl);
  if (videoProblem) { res.status(400).json(videoUrlRefusal(videoProblem)); return; }
  const reasons = cleanReasons(parsed.data.improvementReasons);
  if (await missingReasons(revision.sopTemplateId, reasons, req.user!)) {
    res.status(400).json({ message: REASONS_REQUIRED });
    return;
  }
  if (await refusedImages(parsed.data.steps, res)) return;
  const filed = await suggestionCategories(req.user!, revision.sopTemplateId, parsed.data.categoryIds);
  if ('refused' in filed) { res.status(400).json({ message: filed.refused }); return; }

  const sentNow = await db.update(sopTemplateRevisions).set({
    title: parsed.data.title,
    goal: parsed.data.goal ?? null,
    videoUrl: parsed.data.videoUrl || null,
    icon: parsed.data.icon ?? null,
    stepsJson: parsed.data.steps,
    improvementReasonsJson: revision.sopTemplateId && reasons.length ? reasons : null,
    categoryIdsJson: filed.ids,
    status: 'PENDING',
    // A fresh round: review again, then a new trial.
    trialStartedAt: null,
    trialStartedByName: null,
    updatedAt: new Date(),
    // Only while it's still waiting on them: of two sends at once, one goes through and one reviewer notice goes out.
  }).where(and(eq(sopTemplateRevisions.id, id), eq(sopTemplateRevisions.status, from)));
  if (!affected(sentNow)) { notWaiting(); return; }
  const sent = await loadRevision(id);
  await notify(guideSuggestedMessage({ id, title: parsed.data.title, byName: sent?.proposedByName ?? 'A staff member', isNewGuide: !revision.sopTemplateId, resubmitted: from === 'CHANGES_REQUESTED' }), { actorUserId: req.user!.id });
  res.json(normalizeRevision(sent));
}

// ── Trial ───────────────────────────────────────────────────────────────────
// Looks right on paper: the supervisor tries it in practice before deciding.
// From TRIAL they approve, reject, or send it back with what the trial showed.

export async function startTrial(req: Request, res: Response): Promise<void> {
  const { id } = req.params;
  const revision = await loadRevision(id);
  if (!revision) { res.status(404).json({ message: 'Revision not found' }); return; }
  if (revision.status !== 'PENDING') { res.status(409).json({ message: 'Only a suggestion in review can be put on trial.' }); return; }
  const stamp = await reviewerStamp(req.user!);
  await db.update(sopTemplateRevisions).set({
    status: 'TRIAL',
    trialStartedAt: stamp.reviewedAt,
    trialStartedByName: stamp.reviewedByName,
    updatedAt: stamp.updatedAt,
  }).where(eq(sopTemplateRevisions.id, id));
  res.json(normalizeRevision(await loadRevision(id)));
}
