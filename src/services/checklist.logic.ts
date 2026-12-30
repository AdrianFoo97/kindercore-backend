import { z } from 'zod';
import { isFullWebLink } from '../validators/webLink.js';

// Onboarding checklists (students, HR's list for a new joiner, the joiner's
// own list). Each item is a line of text, optionally a description (shown on
// hover / tap), and, if the admin chose, a button with a link — e.g. "Fill in the EPF form" + [Open form](https://…).
// Templates live in settings; each student / new joiner gets a copy with ticks.
// Mirrored for the screens in kindercore-frontend/src/pages/checklistItems.ts.

export const CHECKLIST_SETTING_KEYS = ['onboarding_tasks', 'staff_onboarding_tasks', 'staff_self_onboarding_tasks'];

export const MAX_CHECKLIST_ITEMS = 50;
export const MAX_TASK_LENGTH = 300;
export const MAX_LINK_LABEL_LENGTH = 40;
export const MAX_LINK_URL_LENGTH = 2000;
export const MAX_DESCRIPTION_LENGTH = 500;

/** The units a When can count in, and the highest number each takes (BR-ONB-50): every period ends within the first year. */
export const WHEN_UNITS = { day: 365, week: 52, month: 12 } as const;
export type WhenUnit = keyof typeof WHEN_UNITS;

/**
 * When a staff onboarding task is due (FB-109, FB-141; ADR 0043, 0062; BR-ONB-49 to 54), as stored: Before start (HR's
 * list only), Week N (`weekN`), Month N (`monthN`), or Day N (the number N). `'firstDay'` is never written again but is
 * still read, as Day 1 — values saved before FB-141 are a subset of this form and are never rewritten. Missing means Any
 * time. Only staff lists carry it — student lists come out exactly as before.
 */
export type When = 'beforeStart' | 'firstDay' | `week${number}` | `month${number}` | number;

/**
 * One key per meaning (ADR 0062): `'firstDay'` and `1` are both `'day1'`; `'week1'` and `'day7'` stay different
 * (BR-ONB-59). Grouping and "the same step" compare this — never the stored value (only the steps key reads that).
 */
export type WhenKey = 'any' | 'beforeStart' | `${WhenUnit}${number}`;

export function whenKey(when: When | undefined): WhenKey {
  if (when === undefined) return 'any';
  if (when === 'firstDay') return 'day1';
  if (typeof when === 'number') return `day${when}`;
  return when;
}

/** What `parseWhen` read: the value to store (undefined = Any time), or the reason it can't be saved. */
export type ParsedWhen = { when?: When; problem: string | null };

const WHEN_TEXT = /^(day|week|month)(.*)$/;
const DIGITS = /^\d+$/;
const whenOk = (when: When | undefined): ParsedWhen => ({ when, problem: null });
const whenRefused = (problem: string): ParsedWhen => ({ problem });
const outOfRange = (unit: WhenUnit) => whenRefused(`Use a whole number from 1 to ${WHEN_UNITS[unit]}.`);

/**
 * The one reader of a When (ADR 0062): the value to store, or the reason it can't be saved on this kind of list. A value
 * already stored reads back exactly as it is; `dayN` is stored as the number N, and `weekN` / `monthN` lose any leading
 * zeros ("06" is 6, BR-ONB-51).
 */
export function parseWhen(raw: unknown, kind: ChecklistKind): ParsedWhen {
  if (raw === undefined || raw === null) return whenOk(undefined);
  if (raw === 'beforeStart') return kind.beforeStart ? whenOk(raw) : whenRefused('Before start is only for HR’s tasks.');
  if (raw === 'firstDay') return whenOk(raw);
  if (typeof raw === 'number') return Number.isInteger(raw) && raw >= 1 && raw <= WHEN_UNITS.day ? whenOk(raw) : outOfRange('day');
  const match = typeof raw === 'string' ? WHEN_TEXT.exec(raw) : null;
  if (!match) return whenRefused('Choose when this task is due.');
  const unit = match[1] as WhenUnit;
  const digits = match[2];
  if (digits === '') return whenRefused('Enter a number.');
  if (!DIGITS.test(digits)) return outOfRange(unit);
  const n = Number(digits);
  if (n < 1 || n > WHEN_UNITS[unit]) return outOfRange(unit);
  return whenOk(unit === 'day' ? n : `${unit}${n}`);
}

export interface ChecklistItem { task: string; description?: string; linkLabel?: string; linkUrl?: string; when?: When }
export interface ChecklistProgressItem extends ChecklistItem { done: boolean }

/** Which list a checklist is: staff lists are timed; only HR's offers Before start (BR-ONB-11). */
export interface ChecklistKind { timed?: boolean; beforeStart?: boolean }
export const STUDENT_LIST: ChecklistKind = {};
export const HR_LIST: ChecklistKind = { timed: true, beforeStart: true };
export const OWN_LIST: ChecklistKind = { timed: true };

/** The kind of list a checklist setting holds. */
export function checklistKindOf(settingKey: string): ChecklistKind {
  return settingKey === 'staff_onboarding_tasks' ? HR_LIST : settingKey === 'staff_self_onboarding_tasks' ? OWN_LIST : STUDENT_LIST;
}

/** Why a When can't be saved on this kind of list — or null when it can (missing = Any time). */
export function whenProblem(when: unknown, kind: ChecklistKind): string | null {
  return parseWhen(when, kind).problem;
}

const isAppPage = (u: string) => u.startsWith('/') && !u.startsWith('//');

/**
 * Why a new or changed link can't be used — or null when it can. An https web address (SECURITY.md: stored links are
 * https only) or a page in this app ("/…"). A link already saved may stay as it is (checklistItemProblem's `stored`).
 */
export function checklistLinkProblem(url: string): string | null {
  const u = url.trim();
  if (!u) return 'Add the link the button opens.';
  if (u.length > MAX_LINK_URL_LENGTH) return 'That link is too long.';
  if (isAppPage(u) || isFullWebLink(u)) return null;
  return 'Use a web address starting with https:// (or a page in the app starting with /).';
}

/**
 * Whether a saved link is kept when a list is read: anything the rule took before links had to be https — an http or
 * https web address, or a page in the app. A link that could run code (javascript:, data:) never was.
 */
function linkKept(url: string): boolean {
  if (url.length > MAX_LINK_URL_LENGTH) return false;
  if (isAppPage(url)) return true;
  try { return ['http:', 'https:'].includes(new URL(url).protocol); } catch { return false; }
}

/** The links already saved on a list (or someone's copy of it): sent back unchanged they are kept, even an http one. */
export type StoredLinks = Pick<ReadonlySet<string>, 'has'>;
const NO_STORED_LINKS: StoredLinks = new Set<string>();
/** For a check that can't see what's saved (a request body's shape): every link that would be kept passes here, and the
 *  caller then checks the list against what's saved (updateOnboardingProgress). */
export const ANY_STORED_LINK: StoredLinks = { has: () => true };

/** The links on saved lists, as `stored` for checklistItemProblem / checklistTemplateProblem. */
export function storedLinksOf(...lists: readonly (readonly ChecklistItem[])[]): Set<string> {
  return new Set(lists.flat().flatMap(i => (i.linkUrl ? [i.linkUrl] : [])));
}

/** Why one checklist item can't be saved — or null when it can. */
export function checklistItemProblem(
  item: { task?: unknown; description?: unknown; linkLabel?: unknown; linkUrl?: unknown; when?: unknown }, kind: ChecklistKind = STUDENT_LIST,
  stored: StoredLinks = NO_STORED_LINKS,
): string | null {
  const task = typeof item.task === 'string' ? item.task.trim() : '';
  if (!task) return 'Every item needs some text.';
  if (kind.timed) {
    const late = whenProblem(item.when, kind);
    if (late) return `“${task}”: ${late}`;
  }
  if (task.length > MAX_TASK_LENGTH) return `Keep each item under ${MAX_TASK_LENGTH} characters.`;
  const description = typeof item.description === 'string' ? item.description.trim() : '';
  if (description.length > MAX_DESCRIPTION_LENGTH) return `Keep the description of “${task}” under ${MAX_DESCRIPTION_LENGTH} characters.`;
  const label = typeof item.linkLabel === 'string' ? item.linkLabel.trim() : '';
  const url = typeof item.linkUrl === 'string' ? item.linkUrl.trim() : '';
  if (!label && !url) return null;
  if (!label) return `Give the button on “${task}” a label.`;
  if (label.length > MAX_LINK_LABEL_LENGTH) return `Keep button labels under ${MAX_LINK_LABEL_LENGTH} characters.`;
  // A link already saved stays as it is (an http one from before the https rule); only a new or changed one is judged.
  const problem = stored.has(url) && linkKept(url) ? null : checklistLinkProblem(url);
  return problem ? `“${task}”: ${problem}` : null;
}

/** One item in its clean stored form (the link only when it's complete and safe). */
function cleanItem(raw: unknown, kind: ChecklistKind = STUDENT_LIST): ChecklistItem | null {
  if (typeof raw === 'string') return raw.trim() ? { task: raw.trim() } : null;
  if (!raw || typeof raw !== 'object' || !('task' in raw)) return null;
  const r = raw as { task: unknown; description?: unknown; linkLabel?: unknown; linkUrl?: unknown; when?: unknown };
  const task = String(r.task ?? '').trim();
  if (!task) return null;
  const item: ChecklistItem = { task };
  const description = typeof r.description === 'string' ? r.description.trim() : '';
  if (description) item.description = description;
  const label = typeof r.linkLabel === 'string' ? r.linkLabel.trim() : '';
  const url = typeof r.linkUrl === 'string' ? r.linkUrl.trim() : '';
  // A saved http link is kept and drawn as before; only a new or changed link must be https (checklistItemProblem).
  if (label && url && linkKept(url)) { item.linkLabel = label; item.linkUrl = url; }
  // A When only on a staff list, and only a valid one for that list — anything else reads as Any time. A stored value
  // comes back exactly as stored (the steps key hashes it, ADR 0062).
  if (kind.timed) {
    const parsed = parseWhen(r.when, kind);
    if (!parsed.problem && parsed.when !== undefined) item.when = parsed.when;
  }
  return item;
}

function parseJson(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  try { return JSON.parse(raw); } catch { return null; }
}

/** A checklist template from settings — old plain-text lists and lists with links alike. */
export function parseChecklistTemplate(raw: unknown, kind: ChecklistKind = STUDENT_LIST): ChecklistItem[] {
  const value = parseJson(raw);
  if (!Array.isArray(value)) return [];
  return value.map(r => cleanItem(r, kind)).filter((x): x is ChecklistItem => !!x);
}

/** Why a whole template (or someone's copy) can't be saved — or null when it can. `stored`: the links already saved. */
export function checklistTemplateProblem(raw: unknown, kind: ChecklistKind = STUDENT_LIST, stored: StoredLinks = NO_STORED_LINKS): string | null {
  if (!Array.isArray(raw)) return 'A checklist is a list of items.';
  if (raw.length > MAX_CHECKLIST_ITEMS) return `A checklist can hold up to ${MAX_CHECKLIST_ITEMS} items.`;
  for (const item of raw) {
    const problem = checklistItemProblem(typeof item === 'string' ? { task: item } : (item ?? {}), kind, stored);
    if (problem) return problem;
  }
  return null;
}

/** A fresh, all-unticked copy of a template for a new student / joiner. */
export function freshChecklist(items: ChecklistItem[]): ChecklistProgressItem[] {
  return items.map(i => ({ ...i, done: false }));
}

/** Someone's ticked copy (JSON column — string or array) as a clean list, links kept. */
export function parseChecklistProgress(raw: unknown, kind: ChecklistKind = STUDENT_LIST): ChecklistProgressItem[] {
  const value = parseJson(raw);
  if (!Array.isArray(value)) return [];
  return value
    .map(r => {
      const item = cleanItem(r, kind);
      return item ? { ...item, done: !!(r && typeof r === 'object' && (r as { done?: unknown }).done === true) } : null;
    })
    .filter((x): x is ChecklistProgressItem => !!x);
}

/**
 * Request body item for saving a student's ticks — the link, if sent, must be one a list may hold. Student lists only.
 * Whether a link is new (and so must be https) needs what's saved: updateOnboardingProgress checks that.
 */
export const checklistProgressItemSchema = z.object({
  task: z.string().trim().min(1).max(MAX_TASK_LENGTH),
  done: z.boolean(),
  description: z.string().trim().max(MAX_DESCRIPTION_LENGTH).optional(),
  linkLabel: z.string().trim().max(MAX_LINK_LABEL_LENGTH).optional(),
  linkUrl: z.string().trim().max(MAX_LINK_URL_LENGTH).optional(),
}).superRefine((item, ctx) => {
  const problem = checklistItemProblem(item, STUDENT_LIST, ANY_STORED_LINK);
  if (problem) ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem });
});
