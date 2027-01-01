import { randomUUID } from 'crypto';
import { Request, Response } from 'express';
import { z } from 'zod';
import { asc, eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { systemSettings } from '../db/schema.js';
import { SYSTEM_LOST_REASON_LABELS } from '../constants/lostReasons.js';
import { isAdminRole, resolveGrants } from '../middlewares/auth.middleware.js';
import { stripHiddenTemplates, visibleTemplateGroups } from '../services/messageTemplates.logic.js';
import { BRANCHES_SETTING, branchHoursProblem, branchMapsProblem, removedBranchIds, withBranchIds, type Branch } from '../services/branches.logic.js';
import { branchesInUse, ensureBranchIds, readBranches } from '../services/branches.service.js';
import { CHECKLIST_SETTING_KEYS, checklistKindOf, checklistTemplateProblem, parseChecklistTemplate, storedLinksOf } from '../services/checklist.logic.js';
import { SHOW_DAYS_SETTING, showDaysProblem } from '../services/staffNotices.logic.js';
import { NEWS_SHOW_DAYS_SETTING, newsShowDaysProblem } from '../services/schoolNews.logic.js';
import { SWITCH_VALUE_MESSAGE, isBoardSwitchKey } from '../services/noticeKinds.logic.js';
import { IN_CHARGE_MOVES_STAGE_SETTING } from '../services/schoolEventStages.logic.js';
import { TALENT_MATRIX_SETTING } from '../services/talentMatrix.logic.js';
import { LEGACY_STAFF_TO_PLAN_SETTING } from '../db/migrationSql.logic.js';
import {
  CORE_VALUE_ICONS, CORE_VALUE_ICON_PROBLEM, CORE_VALUES_SETTING, coreValueNamesProblem, newValueIconProblem,
} from '../services/coreValues.logic.js';
import { saveCoreValues } from '../services/coreValues.service.js';
import { VISION_BANNER_SETTING } from '../services/visionBanner.service.js';
import {
  COMPANY_MISSIONS_SETTING, COMPANY_VISION_SETTING, missionsProblem, storedMissions, storedVision, visionProblem,
} from '../services/companyProfile.logic.js';
import { STAFF_ONBOARDING_SETTING } from '../services/staffOnboarding.service.js';
import { meetsAny, settingKeyAccess } from '../constants/settingKeyAccess.js';
import { MEDICAL_CLAIM_LIMIT_SETTING } from '../services/medicalClaims.logic.js';
import { GROW_MY_PAY_SETTING } from '../services/growMyPay.logic.js';
import { REQUIRED_TRAINING_SETTING } from '../services/payIncentives.logic.js';
import { POINTS_VALUE_SETTING } from '../services/pointsValue.logic.js';
import { ANNUAL_BONUS_MIN_APPRAISAL_SETTING, PROFIT_SHARE_MIN_APPRAISAL_SETTING, minAppraisalProblem } from '../services/poolMath.service.js';

const updateSettingSchema = z.object({
  // An object only for the company vision ({ text, zh }; ADR 0070) — refused for every other key below.
  value: z.union([
    z.string(), z.number(), z.boolean(), z.null(), z.array(z.string()), z.array(z.record(z.string(), z.unknown())), z.record(z.string(), z.unknown()),
  ]),
});

// Enforce system-pinned lost reasons at the boundary: they always come first
// and can't be removed, whatever the client sent (or didn't send).
function normalizeLostReasons(value: unknown): string[] {
  const incoming = Array.isArray(value)
    ? value.map(v => String(v).trim()).filter(Boolean)
    : [];
  // Drop any duplicates of system labels from the user section.
  const userOnly = incoming.filter(r => !SYSTEM_LOST_REASON_LABELS.includes(r));
  // De-dupe while preserving order.
  const seen = new Set<string>();
  const deduped = userOnly.filter(r => (seen.has(r) ? false : (seen.add(r), true)));
  return [...SYSTEM_LOST_REASON_LABELS, ...deduped];
}

export async function getSettings(req: Request, res: Response): Promise<void> {
  const rows = await db.select().from(systemSettings).orderBy(asc(systemSettings.key));
  const result: Record<string, unknown> = {};
  for (const row of rows) {
    // `secret.*` rows (e.g. the attendance reader key hash) are never sent
    // to the browser — this endpoint is readable by every signed-in user.
    if (row.key.startsWith('secret.')) continue;
    // The talent matrix setting: whole-school HR only, through its own endpoint — staff could work out their own box from it (ADR 0028).
    if (row.key === TALENT_MATRIX_SETTING) continue;
    // The old Staff to plan setting (ADR 0039), moved onto staff records on start-up (ADR 0041) — never sent if one is left.
    if (row.key === LEGACY_STAFF_TO_PLAN_SETTING) continue;
    // The medical claim limit: holders read it through its own endpoint, staff see only their own (BR-MED-21, 22).
    if (row.key === MEDICAL_CLAIM_LIMIT_SETTING) continue;
    // The external-training course list: read through its own endpoint, with the allowance only for pay (ADR 0095 §1).
    if (row.key === REQUIRED_TRAINING_SETTING) continue;
    // What one happiness point is worth and the monthly budget: HR's own endpoint; staff never see them (ADR 0098 §1).
    if (row.key === POINTS_VALUE_SETTING) continue;
    const val = row.value;
    result[row.key] = typeof val === 'string' ? (() => { try { return JSON.parse(val); } catch { return val; } })() : val;
  }
  // Always surface the system lost reasons, even if the stored value is
  // missing, malformed, or was written before the constant existed.
  result.lost_reasons = normalizeLostReasons(result.lost_reasons);
  if (!isAdminRole(req.user?.role)) {
    const grants = await resolveGrants(req.user!.id);
    // Message templates: Common for everyone, each other group only with its module.
    stripHiddenTemplates(result, visibleTemplateGroups(m => grants.modules.has(m)));
    // HR's checklist for a new joiner: only whoever may change it — a joiner never sees HR's tasks (staff-onboarding.md).
    if (!meetsAny(settingKeyAccess(STAFF_ONBOARDING_SETTING) ?? [], grants)) delete result[STAFF_ONBOARDING_SETTING];
  }
  res.json(result);
}

/** A setting's key as the code writes it. The database also matches capitals and accents, which would slip past the checks below. */
const SETTING_KEY = /^[a-z0-9_.-]+$/;

export async function updateSetting(req: Request, res: Response): Promise<void> {
  const { key } = req.params;
  if (!SETTING_KEY.test(key)) { res.status(400).json({ message: 'That setting doesn’t exist.' }); return; }
  // `secret.*` settings have their own endpoints (e.g. /api/admin/attendance-reader)
  // that hash what they store — never write them raw through this generic route.
  if (key.startsWith('secret.') || key === TALENT_MATRIX_SETTING) {
    res.status(403).json({ message: 'This setting can only be changed from its own settings page.' });
    return;
  }

  // Core values keep lasting ids through their own save (ADR 0044): a page from before that would send bare names.
  // The medical claim limit too: only its own PUT writes the history line with it (ADR 0059).
  // Grow my pay too: its own PUT checks each card (Settings → Grow my pay).
  // The vision banner too: only its upload sets it, so it can never point at another image (ADR 0077).
  // The external-training course list too: its own PUT checks each part against the caller’s access (ADR 0095 §1).
  // The point value too: its own PUT checks the pair and stamps who changed it (ADR 0098 §1).
  if (key === CORE_VALUES_SETTING || key === MEDICAL_CLAIM_LIMIT_SETTING || key === GROW_MY_PAY_SETTING || key === VISION_BANNER_SETTING
    || key === REQUIRED_TRAINING_SETTING || key === POINTS_VALUE_SETTING) {
    res.status(409).json({ message: 'This page is out of date. Reload it and try again.' });
    return;
  }

  const parsed = updateSettingSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Validation error', errors: parsed.error.issues });
    return;
  }

  const now = new Date();
  let val = parsed.data.value as any;
  if (val !== null && typeof val === 'object' && !Array.isArray(val) && key !== COMPANY_VISION_SETTING) {
    res.status(400).json({ message: 'Validation error' }); return;
  }
  // The company vision and missions (ADR 0070): checked, refused with the reason, stored in the new shape.
  if (key === COMPANY_VISION_SETTING) {
    const problem = visionProblem(val);
    if (problem) { res.status(400).json({ message: problem }); return; }
    val = storedVision(val);
  }
  if (key === COMPANY_MISSIONS_SETTING) {
    const problem = missionsProblem(val);
    if (problem) { res.status(400).json({ message: problem }); return; }
    val = storedMissions(val);
  }
  if (key === 'lost_reasons') {
    val = normalizeLostReasons(val);
  }
  // Staff notices' "Keep in Latest for": whole days 1–365, refused with the reason — never clamped (BR-NB-29).
  if (key === SHOW_DAYS_SETTING) {
    const daysProblem = showDaysProblem(val);
    if (daysProblem) { res.status(400).json({ message: daysProblem }); return; }
    val = Number(val);
  }
  // School news' "Show school news for": whole days 1–30, refused with the reason — never clamped (BR-NB-77).
  if (key === NEWS_SHOW_DAYS_SETTING) {
    const daysProblem = newsShowDaysProblem(val);
    if (daysProblem) { res.status(400).json({ message: daysProblem }); return; }
    val = Number(val);
  }
  // The pools' minimum average appraisal: a whole number 1–100, refused with the reason — never clamped (ADR 0066).
  if (key === PROFIT_SHARE_MIN_APPRAISAL_SETTING || key === ANNUAL_BONUS_MIN_APPRAISAL_SETTING) {
    const minProblem = minAppraisalProblem(val);
    if (minProblem) { res.status(400).json({ message: minProblem }); return; }
    val = Number(val);
  }
  // The notice board's switches: on or off, nothing else (BR-NB-109; ADR 0075).
  if (isBoardSwitchKey(key) && typeof val !== 'boolean') { res.status(400).json({ message: SWITCH_VALUE_MESSAGE }); return; }
  // School events' "The person in charge may move the stage": on or off, nothing else (BR-EV-41).
  if (key === IN_CHARGE_MOVES_STAGE_SETTING && typeof val !== 'boolean') { res.status(400).json({ message: 'Choose on or off.' }); return; }
  // Branches: each keeps a lasting id (classes and subjects point at it) — and
  // one that still has classes or subjects can't be removed.
  if (key === BRANCHES_SETTING) {
    if (!Array.isArray(val)) { res.status(400).json({ message: 'Branches must be a list.' }); return; }
    const hoursProblem = (val as Branch[]).map(b => branchHoursProblem(b) ?? branchMapsProblem(b)).find(Boolean);
    if (hoursProblem) { res.status(400).json({ message: hoursProblem }); return; }
    const next = withBranchIds(val as Branch[], randomUUID);
    const inUse = await branchesInUse(removedBranchIds(await readBranches(), next));
    if (inUse.length) { res.status(409).json({ message: 'A branch you removed still has classes or subjects — move or delete them first (Settings → Classes / Subjects).' }); return; }
    val = next;
  }
  // Onboarding checklists: every item needs text; a button needs a label and a safe link.
  if (CHECKLIST_SETTING_KEYS.includes(key)) {
    // Staff lists keep each task's When; only HR's offers Before start (BR-ONB-1, 3, 11).
    const kind = checklistKindOf(key);
    // A link already on the list may stay as it is, even an http one from before links had to be https.
    const [current] = await db.select({ value: systemSettings.value }).from(systemSettings).where(eq(systemSettings.key, key)).limit(1);
    const problem = checklistTemplateProblem(val, kind, storedLinksOf(parseChecklistTemplate(current?.value, kind)));
    if (problem) { res.status(400).json({ message: problem }); return; }
    val = parseChecklistTemplate(val, kind);
  }

  // INSERT ... ON DUPLICATE KEY UPDATE (key has a UNIQUE constraint in DB)
  await db
    .insert(systemSettings)
    .values({ id: randomUUID(), key, value: val, updatedAt: now })
    .onDuplicateKeyUpdate({ set: { value: val, updatedAt: now } });

  // Classes, subjects, teachers and blocks with no branch go to the first branch straight away — not only at the
  // next server start (on a fresh install the Planner otherwise showed nothing after branches were added).
  if (key === BRANCHES_SETTING) {
    // The branches are saved either way; a failure here is logged (the next server start runs it again).
    try { await ensureBranchIds(); } catch (e) { console.warn('[branches] Assigning unassigned rows skipped:', e instanceof Error ? e.message : e); }
  }
  res.json({ key, value: val });
}

/** Room for a name typed long, so the check can say what's wrong instead of zod's words. */
const LOOSE_NAME = 2000;

const coreValuesSchema = z.object({
  values: z.array(z.object({
    id: z.string().optional(), name: z.string(),
    /** One of the set (BR-PTS-271); left out keeps the value's own. A new value must send one (ADR 0070). */
    icon: z.enum(CORE_VALUE_ICONS, { error: CORE_VALUE_ICON_PROBLEM }).optional(),
    /** The Chinese name (ADR 0070): left out keeps the stored one; null or blank clears it. Long ones are refused in words. */
    nameZh: z.string().max(LOOSE_NAME).nullable().optional(),
  })).max(100),
  /** The list as the screen loaded it, icons and Chinese names included, so a save never undoes someone else's change. */
  before: z.array(z.object({ id: z.string(), name: z.string(), icon: z.string().max(64).optional(), nameZh: z.string().max(LOOSE_NAME).nullable().optional() })),
  /** Removed values the admin agreed to take off the earning rules that use them. */
  takeOffRules: z.array(z.string()).max(100).optional(),
});

/**
 * PUT /api/settings/company_core_values — the whole list (Admins): 400 with the reason; 409 when it changed meanwhile, or
 * when earning rules use a removed value (`inUse` says how many; sent again with `takeOffRules`, it comes off them).
 */
export async function putCoreValues(req: Request, res: Response): Promise<void> {
  const parsed = coreValuesSchema.safeParse(req.body);
  if (!parsed.success) {
    // An icon outside the set is said in words (BR-PTS-271); anything else is a broken request.
    const iconRefused = parsed.error.issues.some(i => i.path.at(-1) === 'icon' && i.path[0] === 'values');
    res.status(400).json({ message: iconRefused ? CORE_VALUE_ICON_PROBLEM : 'Validation error', errors: parsed.error.issues });
    return;
  }
  const problem = coreValueNamesProblem(parsed.data.values.map(v => v.name)) ?? newValueIconProblem(parsed.data.values);
  if (problem) { res.status(400).json({ message: problem }); return; }
  const result = await saveCoreValues(parsed.data);
  if ('problem' in result) { res.status(400).json({ message: result.problem }); return; }
  if ('inUse' in result) {
    const names = result.inUse.map(v => `“${v.name}”`).join(', ');
    res.status(409).json({ code: 'CORE_VALUES_IN_USE', inUse: result.inUse, message: `Earning rules still use ${names}. Nothing was saved.` });
    return;
  }
  if ('changed' in result) {
    res.status(409).json({ code: 'CORE_VALUES_CHANGED', message: 'Someone else changed the core values. Cancel to see the latest list, then make your change again.' });
    return;
  }
  res.json({ key: CORE_VALUES_SETTING, value: result.saved });
}
