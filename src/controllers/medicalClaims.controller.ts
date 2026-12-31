import type { Request, Response } from 'express';
import { z } from 'zod';
import { discardUploads, filesOf, formData, keepFilesOnlyIfSaved, sendPrivateFile } from '../services/privateUploads.service.js';
import { MEDICAL_CLAIM_FILES_DIR, receiptOf } from '../services/medicalClaimFiles.service.js';
import { limitsFor, medicalActorOf, readSchoolLimit, saveSchoolLimit, schoolLimitSetting } from '../services/medicalClaimLimits.service.js';
import {
  deleteClaim, editClaim, markClaimNotPaid, markClaimPaid, recordClaim, type WriteResult,
} from '../services/medicalClaims.service.js';
import {
  LIST_STATUSES, claimHistory, claimRoom, claimStaffOptions, hrClaim, isClaimOf, listMedicalClaims, myMedicalBenefit, personMedicalClaims,
  type ListStatus,
} from '../services/medicalClaimsRead.service.js';
import {
  MAX_RECEIPTS, NOT_PAID_REASON_MAX, PERIODS, REFERENCE_MAX, limitProblem, ownClaimRefusal, type Period,
} from '../services/medicalClaims.logic.js';
import { STAFF_GONE, storedTeacherId } from '../services/storedTeacherId.service.js';
import { isRealDay } from '../utils/dateKey.js';

// Medical claims (medical-claims.md; ADR 0059). HR routes are /medical-claims…: the list, the school's limit and the staff
// options behind hrWithPay(); everything about one person under /medical-claims/staff/:teacherId behind teamPay(), so the
// holder's staff scope decides. Nobody acts on their own claim — checked first in every write (claimantOrRefuse), before
// the body is read. A person's own limit is changed on their staff record (updateTeacher; ADR 0061). Staff never read
// claims, not even their own: they are for HR only.

const LOOSE_TEXT = 1000;

const claimFields = {
  visitDate: z.string({ error: 'Add the date of visit.' }).max(10),
  clinic: z.string({ error: 'Add the clinic.' }).max(LOOSE_TEXT),
  amountSen: z.number({ error: 'Enter the amount.' }).int('Enter the amount in ringgit and sen.'),
  note: z.string().max(LOOSE_TEXT).default(''),
};
const recordSchema = z.object({
  ...claimFields,
  /** One per Record claim pop-up (BR-MED-33). */
  createKey: z.string().min(8).max(64).regex(/^[A-Za-z0-9-]+$/, 'Close the form and start again.').optional(),
});
const editSchema = z.object({
  ...claimFields,
  version: z.number().int(),
  keepFileIds: z.array(z.string().max(60)).max(MAX_RECEIPTS).default([]),
});
const paidSchema = z.object({
  paidOn: z.string({ error: 'Add the date paid.' }).max(10),
  reference: z.string().max(REFERENCE_MAX * 2).default(''),
  version: z.number().int(),
});
const notPaidSchema = z.object({ reason: z.string({ error: 'Add the reason.' }).max(NOT_PAID_REASON_MAX * 2), version: z.number().int() });
const schoolLimitSchema = z.object({ amountSen: z.number({ error: 'Enter the limit.' }), period: z.enum(PERIODS, { error: 'Choose a period.' }) });

/** zod's first reason, in words a person can act on. */
const badRequest = (res: Response, error: z.ZodError) => res.status(400).json({ message: error.issues[0]?.message ?? 'Check the form and try again.' });

const actorOf = (req: Request) => medicalActorOf(req.user!);

/**
 * The first check of every write: whose claims, by their id as stored (storedTeacherId), so a capital or a trailing space
 * in the address can't pass for someone else. Null once answered — 404 when nobody has that id, 403 when it's the caller's
 * own (BR-MED-20, admins included) — and a refused or failed send's uploads are thrown away.
 */
async function claimantOrRefuse(req: Request, res: Response): Promise<string | null> {
  let teacherId: string | null;
  try {
    teacherId = await storedTeacherId(req.params.teacherId);
  } catch (err) {
    discardUploads(filesOf(req));
    throw err;
  }
  const refusal = teacherId ? ownClaimRefusal(req.user!.teacherId, teacherId) : null;
  if (teacherId && !refusal) return teacherId;
  discardUploads(filesOf(req));
  res.status(teacherId ? 403 : 404).json({ message: refusal ?? STAFF_GONE });
  return null;
}

async function answer(res: Response, teacherId: string, r: WriteResult, status = 200): Promise<void> {
  if ('refusal' in r) {
    const { claimId, ...refusal } = r.refusal;
    res.status(refusal.status).json({ message: refusal.message, code: refusal.code, ...(claimId ? { claim: await hrClaim(teacherId, claimId) } : {}) });
    return;
  }
  res.status(status).json(await hrClaim(teacherId, r.id));
}

// ── The school's limit (Settings → Medical claims) ──────────────────────────────────────────────────────────────────

export async function getSchoolLimit(_req: Request, res: Response): Promise<void> {
  res.json(await schoolLimitSetting());
}

/**
 * The staff app's Medical benefit card (BR-MED-31; ADR 0063): the school's limit and period only, null when none is saved.
 * Never an own limit, a claim, what's used or left, or whether any claim is recorded.
 */
/** The school's limit as a policy figure (ADR 0063) — for the admin view of someone's pay page. */
export async function getBenefit(_req: Request, res: Response): Promise<void> {
  res.json({ limit: await readSchoolLimit() });
}

/** The person's own Medical benefit card: their limit, used and left this period (ADR 0065). */
export async function getMyBenefit(req: Request, res: Response): Promise<void> {
  res.json({ benefit: await myMedicalBenefit(req.params.teacherId) });
}

export async function putSchoolLimit(req: Request, res: Response): Promise<void> {
  const parsed = schoolLimitSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  const problem = limitProblem(parsed.data);
  if (problem) { res.status(400).json({ message: problem }); return; }
  res.json({ limit: await saveSchoolLimit(await actorOf(req), { amountSen: parsed.data.amountSen, period: parsed.data.period as Period }) });
}

// ── HR's list and pickers ───────────────────────────────────────────────────────────────────────────────────────────

const pick = (v: unknown, max = 40): string | null => (typeof v === 'string' && v && v.length <= max ? v : null);

/** Most staff one list filter takes; more are dropped. */
const MAX_STAFF_FILTER = 200;

/** `?teacherId=a&teacherId=b` (or `a,b`): the id-sized strings, the first 200 — anything else is dropped, never refused (an address filter). */
function pickIds(v: unknown): string[] {
  const raw = (Array.isArray(v) ? v : v === undefined ? [] : [v]).flatMap(x => (typeof x === 'string' ? x.split(',') : []));
  return [...new Set(raw.filter(x => pick(x) !== null))].slice(0, MAX_STAFF_FILTER);
}

export async function listClaims(req: Request, res: Response): Promise<void> {
  const status = LIST_STATUSES.includes(req.query.status as ListStatus) ? req.query.status as ListStatus : 'TO_PAY';
  const teacherIds = pickIds(req.query.teacherId);
  res.json(await listMedicalClaims(req.user!, {
    status, period: pick(req.query.period, 7), branchId: pick(req.query.branchId), teacherIds,
  }));
}

export async function listStaffOptions(req: Request, res: Response): Promise<void> {
  res.json(await claimStaffOptions(req.user!));
}

// ── One person (teamPay) ──────────────────────────────────────────────────────────────────────────────────────────────

export async function getPersonClaims(req: Request, res: Response): Promise<void> {
  const person = await personMedicalClaims(req.params.teacherId);
  if (!person) { res.status(404).json({ message: 'Teacher not found' }); return; }
  res.json(person);
}

export async function getClaimRoom(req: Request, res: Response): Promise<void> {
  const visitDate = req.query.visitDate;
  if (!isRealDay(visitDate)) { res.status(400).json({ message: 'Add the date of visit.' }); return; }
  res.json(await claimRoom(req.params.teacherId, visitDate, pick(req.query.claimId)));
}

/** The school's limit and this person's own, for the staff record's Edit (ADR 0061) — changed through the record's PUT. */
export async function getOwnLimit(req: Request, res: Response): Promise<void> {
  const limits = await limitsFor(req.params.teacherId);
  if (!limits) { res.status(404).json({ message: 'Teacher not found' }); return; }
  res.json(limits);
}

/** Multipart (the form as `data`, receipts under `files`) or plain JSON; a refused save throws its uploads away. */
export async function postClaim(req: Request, res: Response): Promise<void> {
  const teacherId = await claimantOrRefuse(req, res);
  if (!teacherId) return;
  const files = filesOf(req);
  const parsed = recordSchema.safeParse(formData(req));
  if (!parsed.success) { discardUploads(files); badRequest(res, parsed.error); return; }
  const actor = await actorOf(req);
  const r = await keepFilesOnlyIfSaved(files, async () => {
    const result = await recordClaim(actor, teacherId, parsed.data, files);
    // A retry already saved keeps none of this send's files: the claim has the first send's.
    return { status: result.ok && !result.replayed ? 'ok' : 'refused', result };
  });
  await answer(res, teacherId, r.result, r.result.ok && r.result.replayed ? 200 : 201);
}

export async function patchClaim(req: Request, res: Response): Promise<void> {
  const teacherId = await claimantOrRefuse(req, res);
  if (!teacherId) return;
  const files = filesOf(req);
  const parsed = editSchema.safeParse(formData(req));
  if (!parsed.success) { discardUploads(files); badRequest(res, parsed.error); return; }
  const actor = await actorOf(req);
  const r = await keepFilesOnlyIfSaved(files, async () => {
    const result = await editClaim(actor, teacherId, req.params.claimId, parsed.data, files);
    return { status: result.ok ? 'ok' : 'refused', result };
  });
  await answer(res, teacherId, r.result);
}

export async function removeClaim(req: Request, res: Response): Promise<void> {
  const teacherId = await claimantOrRefuse(req, res);
  if (!teacherId) return;
  const version = Number(req.query.version);
  if (!Number.isInteger(version)) { res.status(400).json({ message: 'Close this claim to see the latest, then try again.' }); return; }
  const r = await deleteClaim(await actorOf(req), teacherId, req.params.claimId, version);
  if ('refusal' in r) { res.status(r.refusal.status).json({ message: r.refusal.message, code: r.refusal.code }); return; }
  res.json({ ok: true });
}

export async function postPaid(req: Request, res: Response): Promise<void> {
  const teacherId = await claimantOrRefuse(req, res);
  if (!teacherId) return;
  const parsed = paidSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  await answer(res, teacherId, await markClaimPaid(await actorOf(req), teacherId, req.params.claimId, parsed.data));
}

export async function postNotPaid(req: Request, res: Response): Promise<void> {
  const teacherId = await claimantOrRefuse(req, res);
  if (!teacherId) return;
  const parsed = notPaidSchema.safeParse(req.body);
  if (!parsed.success) { badRequest(res, parsed.error); return; }
  await answer(res, teacherId, await markClaimNotPaid(await actorOf(req), teacherId, req.params.claimId, parsed.data));
}

export async function getClaimHistory(req: Request, res: Response): Promise<void> {
  if (!(await isClaimOf(req.params.teacherId, req.params.claimId))) { res.status(404).json({ message: 'This claim is no longer there.' }); return; }
  res.json(await claimHistory(req.params.teacherId, req.params.claimId));
}

/** A receipt, for a holder (the route's teamPay): only one of this person's claims. */
export async function getReceipt(req: Request, res: Response): Promise<void> {
  const file = (await isClaimOf(req.params.teacherId, req.params.claimId)) ? await receiptOf(req.params.claimId, req.params.fileId) : null;
  if (!file) { res.status(404).json({ message: 'File not found' }); return; }
  // The stored name comes from the table, never from the address, so it can't point outside the folder.
  sendPrivateFile(res, MEDICAL_CLAIM_FILES_DIR, file.fileName, file.mime);
}
