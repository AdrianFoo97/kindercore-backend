// Branches (Settings → Company → Branches) and the classes / subjects that
// belong to one. Pure rules, unit-tested — no database here.

import { isWebLink } from '../validators/webLink.js';

/** One branch as stored in the `company_branches` setting. `id` never changes, so renaming a branch keeps its classes. */
export interface Branch {
  id?: string; name: string; address?: string; mapsUrl?: string;
  /** Opening days (0 = Monday … 6 = Sunday) and hours (minutes from midnight). Not set = no branch limit. Settings → Working day. */
  openDays?: number[] | null; openMinute?: number | null; closeMinute?: number | null;
}

const MINUTES_A_DAY = 24 * 60;

/** What's wrong with a branch's opening days / hours (null = fine, or not set). Never silently fixed — refused with the reason. */
export function branchHoursProblem(b: Branch): string | null {
  const { openDays, openMinute, closeMinute } = b;
  if (openDays != null && (!Array.isArray(openDays) || !openDays.length || openDays.some(d => !Number.isInteger(d) || d < 0 || d > 6))) return `${b.name}: pick at least one opening day.`;
  if ((openMinute == null) !== (closeMinute == null)) return `${b.name}: set both the opening and the closing time.`;
  if (openMinute == null || closeMinute == null) return null;
  if (!Number.isInteger(openMinute) || !Number.isInteger(closeMinute) || openMinute < 0 || closeMinute > MINUTES_A_DAY) return `${b.name}: those times aren’t valid.`;
  if (closeMinute <= openMinute) return `${b.name}: closing time must be after opening time.`;
  return null;
}

/**
 * What's wrong with a branch's map link (null = fine, or none): https only, as the page draws no other. Refused, never
 * dropped. No length cap — the link is built from the address and kept in a JSON setting, so a long address is fine.
 */
export function branchMapsProblem(b: Branch): string | null {
  const url = typeof b.mapsUrl === 'string' ? b.mapsUrl.trim() : '';
  if (!url) return null;
  return isWebLink(url) ? null : `${b.name}: use a map link that starts with https://`;
}

export const BRANCHES_SETTING = 'company_branches';

/** The list with every branch given a lasting id (new ones get `newId()`); everything else kept as is. */
export function withBranchIds<T extends Branch>(list: T[], newId: () => string): (T & { id: string })[] {
  return list.map(b => ({ ...b, id: b.id && b.id.trim() ? b.id : newId() }));
}

/** Branch ids in `before` that are gone from `after`. */
export function removedBranchIds(before: Branch[], after: Branch[]): string[] {
  const kept = new Set(after.map(b => b.id).filter(Boolean));
  return before.map(b => b.id).filter((id): id is string => !!id && !kept.has(id));
}

export interface CopyClass { id: string; name: string; capacity: number | null; startMinute: number | null; endMinute: number | null; daysOfWeek: unknown }
export interface CopySubject {
  id: string; name: string; color: string; lessonsPerWeek: number | null; defaultDuration: number | null; classLessons: Record<string, number> | null;
  maxPerDay: number | null;
  /** Each class's preferred days (FB-121): they follow the class by name, as its lessons a week do. */
  classPreferredDays: Record<string, number[]> | null;
  /** Its allowed time (ADR 0058): copied as it is (BR-PLAN-124). */
  allowedStartMinute?: number | null;
  allowedEndMinute?: number | null;
}

/** Names compared the way people read them: spaces and case don't make a different item (class, subject, task category). */
export const nameKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();
const key = nameKey;

/** Only these classes / subjects (by id); a list left out means all of them, an empty list means none. */
export interface CopyPick { classIds?: string[]; subjectIds?: string[] }

/**
 * Copy the classes and subjects of one branch (all, or the picked ones) to
 * another, adding only what's missing there (same name = already there, left
 * as it is). A copied subject's "lessons per class" point at the target
 * branch's class of the same name — dropped for a class it doesn't have — and so do its preferred days. The daily
 * limit comes along as it is.
 */
export function planBranchCopy(
  source: { classes: CopyClass[]; subjects: CopySubject[] },
  target: { classes: CopyClass[]; subjects: CopySubject[] },
  newId: () => string,
  pick: CopyPick = {},
) {
  const picked = <T extends { id: string }>(list: T[], ids?: string[]) => (ids ? list.filter(x => ids.includes(x.id)) : list);
  const sourceClasses = picked(source.classes, pick.classIds);
  const sourceSubjects = picked(source.subjects, pick.subjectIds);
  const targetClassByName = new Map(target.classes.map(c => [key(c.name), c.id]));
  const classes: CopyClass[] = [];
  for (const c of sourceClasses) {
    if (targetClassByName.has(key(c.name))) continue;
    const copy = { ...c, id: newId() };
    classes.push(copy);
    targetClassByName.set(key(c.name), copy.id);
  }
  const sourceClassName = new Map(source.classes.map(c => [c.id, key(c.name)]));
  const targetSubjects = new Set(target.subjects.map(s => key(s.name)));
  const subjects: CopySubject[] = [];
  for (const s of sourceSubjects) {
    if (targetSubjects.has(key(s.name))) continue;
    targetSubjects.add(key(s.name));
    const toTarget = (classId: string) => { const name = sourceClassName.get(classId); return name ? targetClassByName.get(name) : undefined; };
    let classLessons: Record<string, number> | null = null;
    for (const [classId, lessons] of Object.entries(s.classLessons ?? {})) {
      const to = toTarget(classId);
      if (to) (classLessons ??= {})[to] = lessons;
    }
    let classPreferredDays: Record<string, number[]> | null = null;
    for (const [classId, days] of Object.entries(s.classPreferredDays ?? {})) {
      const to = toTarget(classId);
      if (to && days.length) (classPreferredDays ??= {})[to] = [...days];
    }
    subjects.push({ ...s, id: newId(), classLessons, classPreferredDays });
  }
  return {
    classes,
    subjects,
    skippedClasses: sourceClasses.length - classes.length,
    skippedSubjects: sourceSubjects.length - subjects.length,
  };
}
