// A teacher's lunch break in parts (FB-126; ADR 0053; BR-PLAN-100 to 106). HR sets the length; a planner picks how
// many equal parts it's planned in — 1, 2 or 3, each at least 15 minutes. A saved split that no longer fits HR's length
// is planned as one break, and the saved choice is kept (never rewritten), so it comes back if the length does.
// Pure; mirrored in the browser by kindercore-frontend/src/pages/planner/lunchParts.ts (ADR 0010) — change both.

/** The most parts a lunch break can be planned in. */
export const MAX_LUNCH_PARTS = 3;
/** The shortest part a lunch break can be split into, in minutes. */
export const MIN_LUNCH_PART_MINUTES = 15;

/** The part counts offered for this length: n in 1..3 where it divides evenly into parts of 15 min or more. 0 → none. */
export function lunchSplitsFor(minutes: number | null | undefined): number[] {
  if (!minutes || minutes <= 0 || !Number.isInteger(minutes)) return [];
  const out: number[] = [];
  for (let n = 1; n <= MAX_LUNCH_PARTS; n++) if (minutes % n === 0 && minutes / n >= MIN_LUNCH_PART_MINUTES) out.push(n);
  // A break shorter than 15 min is still one break (it can't be split, but it isn't refused here).
  return out.length ? out : [1];
}

export interface LunchPlan {
  /** How many parts to plan on each working day (0 when there's no lunch break). */
  parts: number;
  /** Each part's length in minutes (0 when there's no lunch break). */
  partMinutes: number;
  /** The saved split no longer fits the length, so it's planned as one break (BR-PLAN-103). */
  fellBack: boolean;
}

/** How this teacher's lunch is planned: their saved split while it's still offered, else one break. */
export function lunchPlanOf(t: { lunchMinutes: number; lunchParts: number | null | undefined }): LunchPlan {
  const minutes = t.lunchMinutes;
  if (!minutes || minutes <= 0) return { parts: 0, partMinutes: 0, fellBack: false };
  const saved = t.lunchParts ?? 1;
  const offered = lunchSplitsFor(minutes);
  if (offered.includes(saved)) return { parts: saved, partMinutes: minutes / saved, fellBack: false };
  return { parts: 1, partMinutes: minutes, fellBack: true };
}

/** Why this split can't be saved for this length — or null when it can. */
export function lunchPartsProblem(minutes: number, parts: number): string | null {
  if (minutes <= 0) return parts === 1 ? null : 'There’s no lunch break to split.';
  if (lunchSplitsFor(minutes).includes(parts)) return null;
  return `${minutes} min can’t be split into ${parts} equal parts of at least ${MIN_LUNCH_PART_MINUTES} min.`;
}

// ── Quiet flags (ADR 0053; BR-PLAN-105) — never refused, Publish still works ─────────────────────────────────────────

const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const WEEKDAYS = [0, 1, 2, 3, 4];

/** What the flags need of a teacher: their working days (empty = any weekday) and how their lunch is planned. */
export interface LunchTeacher { id: string; name: string; workDays: number[]; parts: number; partMinutes: number }
/** What the flags need of a block. */
export interface LunchBlock { id?: string | null; dayOfWeek: number; startMinute: number; durationMinutes: number; taskId: string | null; teacherId: string | null; assignedTeacherIds?: string[] | null }

const on = (b: Pick<LunchBlock, 'teacherId' | 'assignedTeacherIds'>) => [...(b.teacherId ? [b.teacherId] : []), ...(b.assignedTeacherIds ?? [])];

/** This teacher's lunch-task blocks on one day, every branch, earliest first. */
export function lunchBlocksOn<B extends LunchBlock>(teacherId: string, day: number, blocks: B[], lunchTaskId: string): B[] {
  return blocks.filter(b => b.taskId === lunchTaskId && b.dayOfWeek === day && on(b).includes(teacherId))
    .sort((a, b) => a.startMinute - b.startMinute);
}

/** A working day with fewer lunch parts placed than planned (`taskDays`: the lunch task's days; empty = any). */
export interface MissingLunch { day: number; placed: number; parts: number }
export function missingLunchParts(t: LunchTeacher, blocks: LunchBlock[], lunchTaskId: string | null | undefined, taskDays: number[] = []): MissingLunch[] {
  if (!lunchTaskId || t.parts <= 0) return [];
  const days = (t.workDays.length ? t.workDays : WEEKDAYS).filter(d => !taskDays.length || taskDays.includes(d));
  return [...days].sort((a, b) => a - b)
    .map(day => ({ day, placed: Math.min(lunchBlocksOn(t.id, day, blocks, lunchTaskId).length, t.parts), parts: t.parts }))
    .filter(m => m.placed < m.parts);
}

/** "one 60-min break" / "2 × 30 min". */
export const lunchShape = (parts: number, partMinutes: number) => (parts === 1 ? `one ${partMinutes}-min break` : `${parts} × ${partMinutes} min`);

/**
 * Placed lunch blocks that no longer fit the teacher's split — the wrong length, or one more than their parts that day
 * (the later ones) — e.g. after HR changes the length. Block id → the reason.
 */
export function lunchMismatches(t: LunchTeacher, blocks: LunchBlock[], lunchTaskId: string | null | undefined): Map<string, string> {
  const out = new Map<string, string>();
  if (!lunchTaskId) return out;
  for (const day of [0, 1, 2, 3, 4, 5, 6]) {
    const mine = lunchBlocksOn(t.id, day, blocks, lunchTaskId);
    mine.forEach((b, i) => {
      if (!b.id) return;
      if (t.parts <= 0) out.set(b.id, `${t.name} has no lunch break now.`);
      else if (b.durationMinutes !== t.partMinutes) out.set(b.id, `${t.name}’s lunch is now planned as ${lunchShape(t.parts, t.partMinutes)}.`);
      else if (i >= t.parts) out.set(b.id, `${t.name} has more lunch parts than planned on ${DAY_NAMES[day]}.`);
    });
  }
  return out;
}
