import { malaysiaToday } from './appraisalSchedule.logic.js';

// Pay incentives HR sets up (Settings → Compensation & Benefits → Training & qualification): the required training
// behind the per-semester allowance, and the qualification incentive tiers. Pure — the shapes, their checks and the
// semesters. Courses and tiers are kept in the order HR puts them; a removed course stays in the list (hidden) so the
// completions recorded against it are never lost.

export const REQUIRED_TRAINING_SETTING = 'required_training';
export const QUALIFICATION_TIERS_SETTING = 'qualification_tiers';

export const COURSE_NAME_MAX = 120;
export const TIER_NAME_MAX = 120;
export const TIER_CONDITION_MAX = 120;
/** More than any school lists; keeps a hand-made request small. */
export const MAX_COURSES = 100;
export const MAX_TIERS = 20;
/** RM 99,999.99 — as the medical limit; far above any allowance, and stops a typo of many zeros. */
export const MAX_AMOUNT_SEN = 9_999_999;
/** How many semesters back the staff record's picker goes. */
export const PAST_SEMESTERS = 5;

/** How often a course is needed (external-training.md BR-TRN-4): each semester, each calendar year, or once while employed. */
export type Frequency = 'SEMESTER' | 'YEAR' | 'ONCE';
export const FREQUENCIES: readonly Frequency[] = ['SEMESTER', 'YEAR', 'ONCE'];
/** Every position, or the chosen ones (never none). */
export type CoursePositions = 'ALL' | string[];

export interface Course {
  id: string; name: string; mandatory: boolean; removed: boolean;
  frequency: Frequency; positionIds: CoursePositions; countsToAllowance: boolean;
}
export interface RequiredTraining { allowanceSen: number; minOptional: number; courses: Course[] }
export interface Tier { id: string; name: string; condition: string; amountSen: number }

export const NO_TRAINING: RequiredTraining = { allowanceSen: 0, minOptional: 0, courses: [] };

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const parsed = (raw: unknown): unknown => {
  if (typeof raw !== 'string') return raw;
  try { return JSON.parse(raw); } catch { return null; }
};
const isAmount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_AMOUNT_SEN;

const frequencyOf = (v: unknown): Frequency => (FREQUENCIES.includes(v as Frequency) ? v as Frequency : 'SEMESTER');
/** A stored list of position ids, or All positions for anything else (what every course stored before positions reads as). */
const positionIdsOf = (v: unknown): CoursePositions =>
  (Array.isArray(v) && v.length > 0 && v.every(id => typeof id === 'string') ? [...v] : 'ALL');

/** The optional courses still listed that count toward the allowance — the most "at least N optional" can ask for. */
export const countedOptional = (courses: Pick<Course, 'mandatory' | 'removed' | 'countsToAllowance'>[]): number =>
  courses.filter(c => !c.removed && !c.mandatory && c.countsToAllowance).length;

/**
 * The stored setting, or none set up when it isn't there or isn't readable (bad rows are dropped, never guessed at).
 * A course stored before external training reads as Once a semester, All positions and counted (BR-TRN-7) — nothing is
 * rewritten. The minimum of optional courses is clamped to the counted optional ones still listed.
 */
export function requiredTrainingOf(raw: unknown): RequiredTraining {
  const v = parsed(raw);
  if (!isObject(v)) return NO_TRAINING;
  const courses = Array.isArray(v.courses) ? v.courses.flatMap((c): Course[] => (
    isObject(c) && typeof c.id === 'string' && typeof c.name === 'string'
      ? [{
        id: c.id, name: c.name, mandatory: c.mandatory === true, removed: c.removed === true,
        frequency: frequencyOf(c.frequency), positionIds: positionIdsOf(c.positionIds), countsToAllowance: c.countsToAllowance !== false,
      }] : []
  )) : [];
  const min = typeof v.minOptional === 'number' && Number.isInteger(v.minOptional) ? v.minOptional : 0;
  return { allowanceSen: isAmount(v.allowanceSen) ? v.allowanceSen : 0, minOptional: Math.max(0, Math.min(min, countedOptional(courses))), courses };
}

export function tiersOf(raw: unknown): Tier[] {
  const v = parsed(raw);
  const list = isObject(v) ? v.tiers : null;
  if (!Array.isArray(list)) return [];
  return list.flatMap((t): Tier[] => (
    isObject(t) && typeof t.id === 'string' && typeof t.name === 'string' && isAmount(t.amountSen)
      ? [{ id: t.id, name: t.name, condition: typeof t.condition === 'string' ? t.condition : '', amountSen: t.amountSen }] : []
  ));
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function duplicateOf(names: string[]): string | null {
  for (let i = 0; i < names.length; i++) {
    if (names.slice(0, i).some(n => sameName(n, names[i]))) return names[i].trim();
  }
  return null;
}

function amountProblem(sen: unknown, what: string): string | null {
  if (typeof sen !== 'number' || !Number.isFinite(sen)) return `Enter the ${what}.`;
  if (!Number.isInteger(sen)) return `Enter the ${what} in ringgit and sen.`;
  if (sen < 0) return `The ${what} can’t be below RM 0.`;
  if (sen > MAX_AMOUNT_SEN) return `The ${what} can’t be more than RM 99,999.99.`;
  return null;
}

/** A course as it's checked before saving: a list from before external training has no positions or allowance tick. */
export interface CourseToCheck { name: string; mandatory: boolean; positionIds?: CoursePositions; countsToAllowance?: boolean }

/** "Choose the positions for “Phonics”, or All positions." — or "for course 4" while it has no name. */
export const positionsMissingText = (name: string, index: number): string =>
  `Choose the positions for ${name.trim() ? `“${name.trim()}”` : `course ${index + 1}`}, or All positions.`;

/** "There are only 2 optional courses, so at most 2 can be needed." — "…courses that count…" when some optional ones don't. */
export function tooManyOptionalText(counted: number, someDontCount: boolean): string {
  const that = someDontCount ? (counted === 1 ? ' that counts' : ' that count') : '';
  return counted === 1 ? `There’s only 1 optional course${that}, so at most 1 can be needed.`
    : `There are only ${counted} optional courses${that}, so at most ${counted} can be needed.`;
}

/**
 * What's wrong with the courses being saved (the ones still listed), or null. The minimum of optional courses is checked
 * against the optional courses that count toward the allowance (a course without the tick counts, as before).
 */
export function requiredTrainingProblem(next: { allowanceSen: unknown; minOptional: unknown; courses: CourseToCheck[] }): string | null {
  const amount = amountProblem(next.allowanceSen, 'allowance');
  if (amount) return amount;
  if (next.courses.length > MAX_COURSES) return `List at most ${MAX_COURSES} courses.`;
  if (next.courses.some(c => !c.name.trim())) return 'Give every course a name.';
  const long = next.courses.find(c => c.name.trim().length > COURSE_NAME_MAX);
  if (long) return `Course names can be at most ${COURSE_NAME_MAX} characters.`;
  const twice = duplicateOf(next.courses.map(c => c.name));
  if (twice) return `Two courses are called “${twice}”.`;
  const noPositions = next.courses.findIndex(c => Array.isArray(c.positionIds) && c.positionIds.length === 0);
  if (noPositions >= 0) return positionsMissingText(next.courses[noPositions].name, noPositions);
  const optional = next.courses.filter(c => !c.mandatory);
  const counted = optional.filter(c => c.countsToAllowance !== false).length;
  const min = next.minOptional;
  if (typeof min !== 'number' || !Number.isInteger(min) || min < 0) return 'Enter how many optional courses are needed, 0 or more.';
  if (min > counted) return tooManyOptionalText(counted, counted < optional.length);
  return null;
}

export function tiersProblem(tiers: { name: string; condition: string; amountSen: unknown }[]): string | null {
  if (tiers.length > MAX_TIERS) return `List at most ${MAX_TIERS} tiers.`;
  if (tiers.some(t => !t.name.trim())) return 'Give every tier a qualification name.';
  if (tiers.some(t => t.name.trim().length > TIER_NAME_MAX)) return `Qualification names can be at most ${TIER_NAME_MAX} characters.`;
  if (tiers.some(t => t.condition.trim().length > TIER_CONDITION_MAX)) return `Conditions can be at most ${TIER_CONDITION_MAX} characters.`;
  for (const t of tiers) {
    const amount = amountProblem(t.amountSen, `amount for ${t.name.trim()}`);
    if (amount) return amount;
  }
  const twice = duplicateOf(tiers.map(t => t.name));
  if (twice) return `Two tiers are called “${twice}”.`;
  return null;
}

// ── Semesters: January–June and July–December, by the Malaysian date ───────────────────────────────────────────────

/** `2026-S1` (January–June) or `2026-S2` (July–December). */
export type Semester = string;
const SEMESTER = /^(\d{4})-S([12])$/;

export function semesterOn(now: Date = new Date()): Semester {
  const { year, month } = malaysiaToday(now);
  return `${year}-S${month < 6 ? 1 : 2}`;
}

/** A semester as a count of half-years, so semesters compare and step; null when it isn't one. */
export const semesterIndex = (s: Semester): number | null => {
  const m = SEMESTER.exec(s);
  return m ? Number(m[1]) * 2 + Number(m[2]) - 1 : null;
};
const semesterAt = (i: number): Semester => `${Math.floor(i / 2)}-S${(i % 2) + 1}`;

/** This semester and the ones before it, newest first. */
export function recentSemesters(current: Semester, back = PAST_SEMESTERS): Semester[] {
  const at = semesterIndex(current);
  if (at === null) return [current];
  return Array.from({ length: back + 1 }, (_, i) => semesterAt(at - i));
}

/** Why a semester can't be recorded, or null: it must be a real one, and not after this one. */
export function semesterProblem(s: unknown, current: Semester): string | null {
  if (typeof s !== 'string' || semesterIndex(s) === null) return 'Choose a semester.';
  if (semesterIndex(s)! > semesterIndex(current)!) return 'Training can’t be recorded for a semester that hasn’t started.';
  return null;
}

/** Why training can't be saved for a semester, or null: as above, and no more than PAST_SEMESTERS back (older ones are read-only). */
export function recordSemesterProblem(s: unknown, current: Semester): string | null {
  const problem = semesterProblem(s, current);
  if (problem) return problem;
  if (semesterIndex(s as Semester)! < semesterIndex(current)! - PAST_SEMESTERS) return `Training can only be recorded for this semester and the ${PAST_SEMESTERS} before it.`;
  return null;
}

export const OWN_INCENTIVE_REFUSAL = 'You can’t change your own training or tier.';

/** 403 wording when someone changes their own training or tier — admins included (as medical claims' ownClaimRefusal). */
export function ownIncentiveRefusal(actorTeacherId: string | null | undefined, teacherId: string): string | null {
  return actorTeacherId && actorTeacherId === teacherId ? OWN_INCENTIVE_REFUSAL : null;
}
