import { isCoreValueIcon, type CoreValueIcon } from './coreValues.logic.js';

// The company's vision and missions (Settings → Company; ADR 0070): each with an optional Chinese text, and each mission
// with an optional short title and icon (a key from the core value set). Both are JSON settings saved through the generic
// PATCH /api/settings/:key; updateSetting checks them here. Readers take the old shapes (a plain string; a list of
// strings) and the new; a save always writes the new. Refused with a reason, never trimmed to fit. Pure — no database.

export const COMPANY_VISION_SETTING = 'company_vision';
export const COMPANY_MISSIONS_SETTING = 'company_missions';

export const VISION_MAX = 1000;
export const MISSION_TEXT_MAX = 500;
export const MISSION_ZH_MAX = 500;
export const MISSION_TITLE_MAX = 40;
export const MISSIONS_MAX = 10;

export interface Vision { text: string; zh: string | null }
export interface Mission { text: string; zh: string | null; title: string | null; icon: CoreValueIcon | null }

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** Stored text is parsed (MariaDB hands JSON back as text); a plain string that isn't JSON is the old vision itself. */
function parsed(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  try { return JSON.parse(raw); } catch { return raw; }
}

/** Blank (or not text) is none. */
const textOrNull = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/** The stored vision: an old plain string reads as `{ text, zh: null }`; anything unreadable as no vision. */
export function visionOf(raw: unknown): Vision {
  const v = parsed(raw);
  if (typeof v === 'string') return { text: v, zh: null };
  if (isObject(v)) return { text: typeof v.text === 'string' ? v.text : '', zh: textOrNull(v.zh) };
  return { text: '', zh: null };
}

/** One stored mission: an old plain string reads with no Chinese text, title or icon. Null when it can't be read. */
function missionOf(m: unknown): Mission | null {
  if (typeof m === 'string') return { text: m, zh: null, title: null, icon: null };
  if (!isObject(m) || typeof m.text !== 'string') return null;
  return { text: m.text, zh: textOrNull(m.zh), title: textOrNull(m.title), icon: isCoreValueIcon(m.icon) ? m.icon : null };
}

/** The stored missions in order; an item that can't be read is left out. */
export function missionsOf(raw: unknown): Mission[] {
  const v = parsed(raw);
  return Array.isArray(v) ? v.map(missionOf).filter((m): m is Mission => m !== null) : [];
}

const tooLong = (v: unknown, max: number) => typeof v === 'string' && v.trim().length > max;
const notText = (v: unknown) => v !== undefined && v !== null && typeof v !== 'string';

/** Why this vision can't be saved, or null. A plain string (the old shape) is the English text. */
export function visionProblem(value: unknown): string | null {
  if (typeof value === 'string') return tooLong(value, VISION_MAX) ? `Keep the vision to ${VISION_MAX} characters.` : null;
  if (!isObject(value) || notText(value.text) || notText(value.zh)) return 'Check the vision and try again.';
  if (tooLong(value.text, VISION_MAX)) return `Keep the vision to ${VISION_MAX} characters.`;
  if (tooLong(value.zh, VISION_MAX)) return `Keep the Chinese vision to ${VISION_MAX} characters.`;
  return null;
}

/** The vision as stored (checked first): trimmed, and a blank Chinese text as null. */
export function storedVision(value: unknown): Vision {
  if (typeof value === 'string') return { text: value.trim(), zh: null };
  const v = value as Record<string, unknown>;
  return { text: typeof v.text === 'string' ? v.text.trim() : '', zh: textOrNull(v.zh) };
}

/** Why these missions can't be saved, or null. An item may be a plain string (the old shape). */
export function missionsProblem(value: unknown): string | null {
  if (!Array.isArray(value)) return 'Check the missions and try again.';
  if (value.length > MISSIONS_MAX) return `Up to ${MISSIONS_MAX} missions.`;
  for (const [i, raw] of value.entries()) {
    const n = i + 1;
    const m = typeof raw === 'string' ? { text: raw } : raw;
    if (!isObject(m) || notText(m.text) || notText(m.zh) || notText(m.title)) return 'Check the missions and try again.';
    if (typeof m.text !== 'string' || !m.text.trim()) return `Enter mission ${n}, or remove it.`;
    if (tooLong(m.text, MISSION_TEXT_MAX)) return `Keep mission ${n} to ${MISSION_TEXT_MAX} characters.`;
    if (tooLong(m.zh, MISSION_ZH_MAX)) return `Keep mission ${n}’s Chinese text to ${MISSION_ZH_MAX} characters.`;
    if (tooLong(m.title, MISSION_TITLE_MAX)) return `Keep mission ${n}’s title to ${MISSION_TITLE_MAX} characters.`;
    if (m.icon !== undefined && m.icon !== null && !isCoreValueIcon(m.icon)) return 'Choose each mission’s icon from the list.';
  }
  return null;
}

/** The missions as stored (checked first): the new shape, trimmed, blank extras as null. */
export function storedMissions(value: unknown[]): Mission[] {
  return value.map(raw => {
    const m = (typeof raw === 'string' ? { text: raw } : raw) as Record<string, unknown>;
    return { text: String(m.text).trim(), zh: textOrNull(m.zh), title: textOrNull(m.title), icon: isCoreValueIcon(m.icon) ? m.icon : null };
  });
}
