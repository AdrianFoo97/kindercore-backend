import { DEFAULT_LESSON_MINUTES, clockText, placementFits, placementProblems, branchTimeProblems, subjectWindow, teacherProblems, teachersOn, overlaps, type PlanBlock, type PlanClass, type PlanContext, type PlanSubject, type PlanTask, type PlanTeacher } from './rules.logic.js';

// Operations Planner → "Auto-plan": plan a branch's week — exactly the
// lessons each class has per week (Settings → Subjects), never more, spread
// over the week. Every lesson gets a teacher who is
// allowed, working and free across every branch. Pure and deterministic, so
// it's unit-tested. What it can't place comes back with the reason.
// Each run can come out different: `seed` breaks ties between equally good
// choices (which teacher, which day, which subject next) — the same seed gives
// the same plan, so tests stay exact. Every choice still passes every rule.
// Locked lessons missing a subject or teacher are completed first — their
// start and class stay; the missing part is filled (a subject brings its own
// length), within the rules.
// A subject's preferred days for a class (FB-121, ADR 0048) are never a rule: they only come first in the day order,
// and a run that uses them is never allowed to cost a lesson — if it leaves one unplaced, the week is planned
// again without them and the one that places more is kept. What it couldn't meet comes back as codes.

/** Lessons, tasks and lunch parts start on the quarter hour (BR-PLAN-112; ADR 0057). */
export const SLOT_MINUTES = 15;
/** Weekdays (0 = Monday) when a class has no days set. */
export const DEFAULT_DAYS = [0, 1, 2, 3, 4];
/** A class's hours when it has none set. */
export const DEFAULT_START = 8 * 60;
export const DEFAULT_END = 15 * 60;
export { DEFAULT_LESSON_MINUTES };
/** Without time windows, every-teacher tasks (e.g. lunch) are staggered across this much of the middle of the day. */
export const STAGGER_MINUTES = 120;

/** How full a class's week is after planning — so the person sees what's left free. */
export interface ClassLoad {
  classId: string; className: string; plannedMinutes: number; openMinutes: number;
  /** No subject is set for this class (Settings → Subjects), so there's nothing to fill its week with. */
  noSubjects: boolean;
}

/** SUBJECT_TIME: the subject's allowed time held no free place for it (ADR 0058). */
export type UnplacedCode = 'NO_TEACHER_ALLOWED' | 'NO_FREE_TIME' | 'SUBJECT_TIME';
/** A teacher's day where not every lunch part could be placed (ADR 0053): placed of parts, and the first rule in the way. */
export interface LunchUnplaced { teacherId: string; teacherName: string; day: number; placed: number; parts: number; partMinutes: number; reason: string }
export interface Unplaced { classId: string; className: string; subjectId: string; subjectName: string; missing: number; code: UnplacedCode; reason: string }

/**
 * Why a preferred day wasn't used, checked in this order (ADR 0048). SUBJECT_TIME (ADR 0058): the class's time that day
 * inside the subject's allowed time is taken (or there is none), where TIME_TAKEN would be said without a window.
 */
export type MissCode = 'CLASS_DAY_OFF' | 'BRANCH_CLOSED' | 'SUBJECT_TIME' | 'TIME_TAKEN' | 'NO_TEACHER_WORKS' | 'NO_TEACHER_FREE' | 'FOR_OTHER_LESSONS';
/** A class and subject that missed the class's preferred days (BR-PLAN-83, 84). */
export interface MissedPreference {
  classId: string; className: string; subjectId: string; subjectName: string;
  /** How many lessons missed (BR-PLAN-83); only lessons Auto-plan placed. */
  lessons: number;
  preferred: number[];
  /** The other days those lessons went on. */
  used: number[];
  /** One for each preferred day not used to the full. */
  reasons: { day: number; code: MissCode }[];
  /** The lessons placed off the preferred days. */
  blockIds: string[];
  /** The subject's allowed time, when it has one — the words of a SUBJECT_TIME reason name it (ADR 0058). */
  allowedTime?: { start: number; end: number };
}

/** A class's preferred days for a subject that act: one to four (none, or all five, means any day — BR-PLAN-79). */
export function activePreferredDays(subject: PlanSubject, classId: string): number[] {
  const days = [...new Set(subject.classPreferredDays?.[classId] ?? [])].filter(d => DEFAULT_DAYS.includes(d)).sort((a, b) => a - b);
  return days.length > 0 && days.length < DEFAULT_DAYS.length ? days : [];
}

/** A small seeded random number source (mulberry32) — the same seed gives the same numbers. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A locked lesson Auto-plan completed: what it filled in. */
export interface Completed { id: string; subjectId: string | null; teacherId: string | null; durationMinutes: number }

interface Need {
  cls: PlanClass; subject: PlanSubject; duration: number; missing: number; teachers: PlanTeacher[]; days: number;
  /** A subject with an allowed time: how many starts its class still has free inside it (null = any time). */
  room: number | null;
}

/** How many of the class's days at least one of these teachers works: the fewer, the sooner it must be placed. */
const openDays = (cls: PlanClass, teachers: readonly PlanTeacher[]) =>
  (cls.daysOfWeek.length ? cls.daysOfWeek : DEFAULT_DAYS).filter(d => teachers.some(t => !t.workDays.length || t.workDays.includes(d))).length;

/** When in the day a lesson of this subject may be in this class: the class's hours inside the subject's allowed time (ADR 0058). */
function lessonSpan(cls: PlanClass, subject: PlanSubject): { start: number; end: number } {
  const w = subjectWindow(subject);
  const start = cls.startMinute ?? DEFAULT_START, end = cls.endMinute ?? DEFAULT_END;
  return w ? { start: Math.max(start, w.start), end: Math.min(end, w.end) } : { start, end };
}

/** Why the subject's allowed time left lessons unplaced (BR-PLAN-122): the class has no room in it, or nobody free then. */
function subjectTimeReason(cls: PlanClass, subject: PlanSubject, duration: number): string {
  const w = subjectWindow(subject)!;
  const span = lessonSpan(cls, subject);
  const window = `${clockText(w.start)}–${clockText(w.end)}`;
  if (span.end - span.start < duration) {
    return `${cls.name} runs ${clockText(cls.startMinute ?? DEFAULT_START)}–${clockText(cls.endMinute ?? DEFAULT_END)}, outside ${subject.name}’s ${window}.`;
  }
  return `${subject.name} is taught only ${window}, and no teacher who may teach it is free then.`;
}

/** Teachers who could ever take this lesson (branch, subject, class) — before time is considered. */
function candidates(cls: PlanClass, subject: PlanSubject, branchId: string, ctx: PlanContext): PlanTeacher[] {
  return [...ctx.teachers.values()].filter(t =>
    t.branchIds.includes(branchId)
    && (!t.allowedSubjectIds.length || t.allowedSubjectIds.includes(subject.id))
    && (!t.allowedClassroomIds.length || t.allowedClassroomIds.includes(cls.id)));
}

/**
 * Plan `branchId`'s week. `existing` is every block of the week (all
 * branches — so a teacher busy elsewhere isn't double-booked). `fill`: after
 * the minimum lessons, fill the rest of each class's hours too.
 */
export function autoPlan(branchId: string, existing: PlanBlock[], ctx: PlanContext, opts: { seed?: number; newId?: () => string } = {}) {
  const withPrefs = planWeek(branchId, existing, ctx, opts, true);
  const anyPrefs = [...ctx.subjects.values()].some(s => s.branchId === branchId && [...ctx.classes.values()].some(c => c.branchId === branchId && activePreferredDays(s, c.id).length));
  // A preference never leaves a lesson unplaced that could have been placed without it (BR-PLAN-81).
  // Only lessons short of free time can gain from a run without them; "no teacher allowed" is the same in both.
  // (A lesson held to its allowed time is short of free time too.)
  if (!anyPrefs || !withPrefs.unplaced.some(u => u.code === 'NO_FREE_TIME' || u.code === 'SUBJECT_TIME')) return finish(withPrefs, null);
  const without = planWeek(branchId, existing, ctx, opts, false);
  const short = (r: Run) => r.unplaced.reduce((n, u) => n + u.missing, 0);
  return short(without) < short(withPrefs) ? finish(without, 'FOR_OTHER_LESSONS') : finish(withPrefs, null);
}

type Run = ReturnType<typeof planWeek>;
/** The run's result, with what it couldn't meet of the preferred days. `roomCode`: a day that had room (the run without preferences was kept). */
function finish(r: Run, roomCode: MissCode | null) {
  const { missedOf, ...rest } = r;
  return { ...rest, missedPreferences: missedOf(roomCode) };
}

function planWeek(branchId: string, existing: PlanBlock[], ctx: PlanContext, opts: { seed?: number; newId?: () => string }, usePrefs: boolean) {
  // Tie-breaks: a fixed random rank per teacher / subject / day for this run (no seed → by name, the old order).
  // A fresh source each run, so the run without preferences is the week it would have been without them.
  const random = opts.seed == null ? null : seeded(opts.seed);
  const ranks = new Map<string, number>();
  const rank = (key: string) => { if (!random) return 0; if (!ranks.has(key)) ranks.set(key, random()); return ranks.get(key)!; };
  const byRank = (a: string, b: string) => rank(a) - rank(b);
  const placed: PlanBlock[] = [];
  const unplaced: Unplaced[] = [];
  // A working copy — completing a locked lesson changes it in place.
  const kept = existing.map(b => ({ ...b }));
  const all = () => [...kept, ...placed];
  /** Real teachers before placeholders (stand-ins only take what's left). */
  const realFirst = (a: PlanTeacher, b: PlanTeacher) => Number(!!a.placeholder) - Number(!!b.placeholder);
  const minutesOf = (teacherId: string) => all().filter(b => teachersOn(b).includes(teacherId)).reduce((s, b) => s + b.durationMinutes, 0);
  const classes = [...ctx.classes.values()].filter(c => c.branchId === branchId).sort((a, b) => a.name.localeCompare(b.name));
  const branchSubjects = [...ctx.subjects.values()].filter(s => s.branchId === branchId);
  const durationOf = (s: PlanSubject) => s.defaultDuration ?? DEFAULT_LESSON_MINUTES;
  const perDayOf = (s: PlanSubject) => s.maxPerDay ?? 1;
  /** A new block gets its id here, so the report can point at it ("Show"). */
  const withId = (b: PlanBlock): PlanBlock => (opts.newId ? { ...b, id: opts.newId() } : b);
  /** Each class and subject's preferred days that missed, with why — the first reason found for each day. */
  const reasonsFor = new Map<string, Map<number, MissCode>>();
  const whyMissed = (cls: PlanClass, subject: PlanSubject) => {
    const key = `${cls.id}:${subject.id}`;
    if (!reasonsFor.has(key)) reasonsFor.set(key, new Map());
    return reasonsFor.get(key)!;
  };

  /** Why a preferred day can't take one more lesson of `subject` for `cls`, in the week `week` (the order of ADR 0048). */
  const missCode = (cls: PlanClass, subject: PlanSubject, day: number, teachers: PlanTeacher[], week: PlanBlock[], roomCode: MissCode | null): MissCode => {
    const classDays = cls.daysOfWeek.length ? cls.daysOfWeek : DEFAULT_DAYS;
    if (!classDays.includes(day)) return 'CLASS_DAY_OFF';
    const duration = durationOf(subject);
    const windowed = subjectWindow(subject) != null;
    const { start, end } = lessonSpan(cls, subject);
    const at = (m: number): PlanBlock => ({ branchId, dayOfWeek: day, startMinute: m, durationMinutes: duration, teacherId: null, assignedTeacherIds: [], subjectId: subject.id, taskId: null, classroomId: cls.id });
    const starts: number[] = [];
    for (let m = start; m + duration <= end; m += SLOT_MINUTES) starts.push(m);
    if (!starts.length && windowed) return 'SUBJECT_TIME';
    const open = starts.filter(m => !branchTimeProblems(at(m), ctx).length);
    if (!open.length) return 'BRANCH_CLOSED';
    const free = open.filter(m => !week.some(o => o.branchId === branchId && o.classroomId === cls.id && overlaps(o, at(m))));
    if (!free.length) return windowed ? 'SUBJECT_TIME' : 'TIME_TAKEN';
    if (!free.some(m => teachers.some(t => !teacherProblems(t, { ...at(m), teacherId: t.id }).length))) return 'NO_TEACHER_WORKS';
    if (roomCode && free.some(m => teachers.some(t => placementFits({ ...at(m), teacherId: t.id }, week, ctx)))) return roomCode;
    return 'NO_TEACHER_FREE';
  };

  /**
   * One lesson of `subject` for `cls`: spread over the week (days without this
   * subject yet first, then the class's emptiest days), the earliest free
   * time, the least-booked allowed teacher. Null when nothing fits.
   */
  const placeOne = (cls: PlanClass, subject: PlanSubject, teachers: PlanTeacher[]): PlanBlock | null => {
    const duration = durationOf(subject);
    const days = cls.daysOfWeek.length ? [...cls.daysOfWeek].sort() : DEFAULT_DAYS;
    // Only inside the subject's allowed time (ADR 0058) — placementProblems would refuse the rest anyway.
    const { start, end } = lessonSpan(cls, subject);
    const lessonsOn = (d: number) => all().filter(b => b.classroomId === cls.id && b.subjectId === subject.id && b.dayOfWeek === d).length;
    const classMinutesOn = (d: number) => all().filter(b => b.classroomId === cls.id && b.dayOfWeek === d).reduce((s, b) => s + b.durationMinutes, 0);
    const preferred = usePrefs ? activePreferredDays(subject, cls.id) : [];
    // Days another subject of this class prefers come later, so both can get theirs (BR-PLAN-88).
    const wantedByOthers = (d: number) => usePrefs ? branchSubjects.filter(s => s.id !== subject.id && (s.classLessons[cls.id] ?? 0) > 0 && activePreferredDays(s, cls.id).includes(d)).length : 0;
    const dayOrder = [...days].sort((a, b) => Number(preferred.includes(b)) - Number(preferred.includes(a)) || lessonsOn(a) - lessonsOn(b) || wantedByOthers(a) - wantedByOthers(b)
      || classMinutesOn(a) - classMinutesOn(b) || byRank(`day:${cls.id}:${a}`, `day:${cls.id}:${b}`) || a - b);
    const byLoad = [...teachers].sort((a, b) => realFirst(a, b) || minutesOf(a.id) - minutesOf(b.id) || byRank(`t:${a.id}`, `t:${b.id}`) || a.name.localeCompare(b.name));
    // The week as it is (nothing is placed while looking), read once for every place tried.
    const week = all();
    for (const day of dayOrder) {
      for (let m = start; m + duration <= end; m += SLOT_MINUTES) {
        for (const t of byLoad) {
          const block: PlanBlock = { branchId, dayOfWeek: day, startMinute: m, durationMinutes: duration, teacherId: t.id, assignedTeacherIds: [], subjectId: subject.id, taskId: null, classroomId: cls.id };
          if (!placementFits(block, week, ctx)) continue;
          // Off the preferred days: why each one not used to the full couldn't take it, as the week is now (ADR 0048).
          if (preferred.length && !preferred.includes(day)) {
            const why = whyMissed(cls, subject);
            for (const d of preferred) if (!why.has(d) && lessonsOn(d) < perDayOf(subject)) why.set(d, missCode(cls, subject, d, teachers, all(), null));
          }
          return block;
        }
      }
    }
    return null;
  };

  // ── 1. Complete the lessons already here that miss a subject or a teacher (in practice: locked ones) ──
  const completed: Completed[] = [];
  const countIn = (classId: string, subjectId: string) => all().filter(b => b.branchId === branchId && b.classroomId === classId && b.subjectId === subjectId).length;
  const incomplete = kept
    .filter(b => b.branchId === branchId && !b.taskId && b.classroomId && (!b.subjectId || teachersOn(b).length === 0))
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startMinute - b.startMinute);
  for (const b of incomplete) {
    const cls = ctx.classes.get(b.classroomId!);
    if (!cls) continue;
    // The subject: the one it has, or the class's subject still most needed (then the one it has least of).
    const subjectOptions = b.subjectId
      ? branchSubjects.filter(s => s.id === b.subjectId)
      : branchSubjects.filter(s => (s.classLessons[cls.id] ?? 0) > 0)
        .sort((x, y) => ((y.classLessons[cls.id] ?? 0) - countIn(cls.id, y.id)) - ((x.classLessons[cls.id] ?? 0) - countIn(cls.id, x.id))
          || countIn(cls.id, x.id) - countIn(cls.id, y.id) || byRank(`s:${cls.id}:${x.id}`, `s:${cls.id}:${y.id}`) || x.name.localeCompare(y.name));
    const others = all().filter(o => o !== b);
    let done: PlanBlock | null = null;
    for (const s of subjectOptions) {
      // The teacher: the one it has, or the least-booked allowed one.
      const teacherOptions = teachersOn(b).length ? [b.teacherId] : candidates(cls, s, branchId, ctx).sort((x, y) => realFirst(x, y) || minutesOf(x.id) - minutesOf(y.id) || byRank(`t:${x.id}`, `t:${y.id}`) || x.name.localeCompare(y.name)).map(t => t.id);
      for (const teacherId of teacherOptions) {
        // Same start, but always the subject's own length — and only if that still fits every rule.
        const next: PlanBlock = { ...b, subjectId: s.id, teacherId, durationMinutes: durationOf(s) };
        if (placementFits(next, others, ctx)) { done = next; break; }
      }
      if (done) break;
    }
    if (!done) continue;
    Object.assign(b, { subjectId: done.subjectId, teacherId: done.teacherId, durationMinutes: done.durationMinutes });
    if (b.id) completed.push({ id: b.id, subjectId: b.subjectId, teacherId: b.teacherId, durationMinutes: b.durationMinutes });
  }

  // ── 2. Tasks with a weekly number — each teacher's own (e.g. a lunch break) or the branch's —
  //       on their days, as near the middle of the teacher's working day as fits. Before lessons, so they get their time. ──
  const branchTeachers = [...ctx.teachers.values()].filter(t => t.branchIds.includes(branchId) && t.workStartMinute != null && t.workEndMinute != null);
  const taskCount = (task: PlanTask, teacherId?: string) =>
    all().filter(b => b.taskId === task.id && (teacherId ? teachersOn(b).includes(teacherId) : b.branchId === branchId)).length;
  /** Days a teacher could do this task (its days ∩ their working days). */
  const taskDays = (task: PlanTask, t: PlanTeacher) => (task.days.length ? task.days : DEFAULT_DAYS).filter(d => !t.workDays.length || t.workDays.includes(d));
  /** `part`/`parts`: the k-th of several a day — aims at the middle of that part of the day, so they're spread out. */
  /**
   * `part`/`parts`: the k-th of several a day (spread over the day). `slot`/`slots`: this teacher's place among
   * everyone who needs it — so teachers are STAGGERED (not all at lunch at once), in a shuffled order each run.
   */
  const placeTask = (task: PlanTask, t: PlanTeacher, onlyDay?: number, part = 0, parts = 1, slot = 0, slots = 1, duration = task.defaultDuration): PlanBlock | null => {
    const days = onlyDay != null ? [onlyDay] : taskDays(task, t);
    const onDay = (d: number) => all().filter(b => b.taskId === task.id && teachersOn(b).includes(t.id) && b.dayOfWeek === d).length;
    const dayOrder = [...days].sort((a, b) => onDay(a) - onDay(b) || byRank(`k:${task.id}:${t.id}:${a}`, `k:${task.id}:${t.id}:${b}`) || a - b);
    // Aim inside the allowed part of the day: its time windows (if any) within the teacher's hours.
    const windows = task.windows ?? [];
    const from = windows.length ? Math.max(t.workStartMinute!, Math.min(...windows.map(w => w.start))) : t.workStartMinute!;
    const to = windows.length ? Math.min(t.workEndMinute!, Math.max(...windows.map(w => w.end))) : t.workEndMinute!;
    const segment = (to - from) / parts;
    // With time windows, teachers spread across the window; without, around the middle of their day (a band of STAGGER_MINUTES).
    const bandFrom = windows.length ? from + segment * part : from + segment * (part + 0.5) - STAGGER_MINUTES / 2;
    const bandLength = windows.length ? segment : STAGGER_MINUTES;
    const mid = bandFrom + bandLength * ((slot + 0.5) / slots);
    const starts: number[] = [];
    for (let m = t.workStartMinute!; m + duration <= t.workEndMinute!; m += SLOT_MINUTES) starts.push(m);
    starts.sort((a, b) => Math.abs(a + duration / 2 - mid) - Math.abs(b + duration / 2 - mid) || a - b);
    const week = all();
    for (const day of dayOrder) {
      // A teacher's parts of one task that day go apart when they can (two lunch parts back to back are one break).
      const mine = all().filter(b => b.taskId === task.id && b.dayOfWeek === day && teachersOn(b).includes(t.id));
      const touches = (m: number) => mine.some(b => m <= b.startMinute + b.durationMinutes && b.startMinute <= m + duration);
      for (const m of [...starts.filter(x => !touches(x)), ...starts.filter(touches)]) {
        const block: PlanBlock = { branchId, dayOfWeek: day, startMinute: m, durationMinutes: duration, teacherId: t.id, assignedTeacherIds: [], subjectId: null, taskId: task.id, classroomId: null };
        if (placementFits(block, week, ctx)) return block;
      }
    }
    return null;
  };
  const onDayCount = (task: PlanTask, day: number, teacherId?: string) =>
    all().filter(b => b.taskId === task.id && b.dayOfWeek === day && (teacherId ? teachersOn(b).includes(teacherId) : b.branchId === branchId)).length;
  // ── 2a. Each teacher's lunch, in their own parts (ADR 0053): `parts` blocks of `partMinutes` on each of their working
  //        days (and the lunch task's days), inside its times and its "at most N at once", staggered as before. Parts
  //        already placed at another branch that day count. The task's own length and counts are ignored. First of the
  //        tasks, so lunch gets its window; the lessons after can't take the last room for it (lunchFitProblems). ──
  const lunchUnplaced: LunchUnplaced[] = [];
  const lunchTask = ctx.lunchTaskId ? ctx.tasks?.get(ctx.lunchTaskId) : undefined;
  if (lunchTask?.autoPlanned) {
    const staggerOrder = [...branchTeachers].sort((a, b) => byRank(`st:${lunchTask.id}:${a.id}`, `st:${lunchTask.id}:${b.id}`) || a.name.localeCompare(b.name));
    for (const t of staggerOrder) {
      const parts = t.lunchParts ?? (t.lunchMinutes > 0 ? 1 : 0);
      const partMinutes = t.lunchPartMinutes ?? t.lunchMinutes;
      if (parts <= 0 || partMinutes <= 0) continue;
      for (const day of taskDays(lunchTask, t)) {
        const have = () => onDayCount(lunchTask, day, t.id);
        while (have() < parts) {
          const done = placeTask(lunchTask, t, day, have(), parts, staggerOrder.indexOf(t), staggerOrder.length, partMinutes);
          if (!done) break;
          placed.push(withId(done));
        }
        if (have() < parts) {
          const probe: PlanBlock = { branchId, dayOfWeek: day, startMinute: t.workStartMinute!, durationMinutes: partMinutes, teacherId: t.id, assignedTeacherIds: [], subjectId: null, taskId: lunchTask.id, classroomId: null };
          // Try every start in the lunch times: one reason everywhere is worth saying; mixed reasons mean no free time.
          const windows = lunchTask.windows?.length ? lunchTask.windows : [{ start: t.workStartMinute!, end: t.workEndMinute! }];
          const reasons = new Set<string>();
          for (const w of windows) {
            for (let m = Math.max(w.start, t.workStartMinute!); m + partMinutes <= Math.min(w.end, t.workEndMinute!); m += SLOT_MINUTES) {
              const r = placementProblems({ ...probe, startMinute: m }, all(), ctx)[0];
              if (r) reasons.add(r);
            }
          }
          lunchUnplaced.push({ teacherId: t.id, teacherName: t.name, day, placed: have(), parts, partMinutes,
            reason: reasons.size === 1 ? [...reasons][0] : 'No free time for it inside the lunch times.' });
        }
      }
    }
  }
  for (const task of [...(ctx.tasks?.values() ?? [])].filter(k => k.id !== lunchTask?.id && (k.timesPerWeek || k.timesPerDay) && k.autoPlanned).sort((a, b) => a.name.localeCompare(b.name))) {
    // Times a day (blank = once) on that many days a week (blank = every allowed day).
    const perDay = task.timesPerDay ?? 1;
    const groups = task.requiredForAll ? branchTeachers.map(t => [t]) : [branchTeachers];
    // Each teacher's place in the stagger: a shuffled order (by seed), so runs differ.
    const staggerOrder = [...branchTeachers].sort((a, b) => byRank(`st:${task.id}:${a.id}`, `st:${task.id}:${b.id}`) || a.name.localeCompare(b.name));
    for (const group of groups) {
      const owner = task.requiredForAll ? group[0] : undefined;
      const allowed = owner ? taskDays(task, owner) : (task.days.length ? task.days : DEFAULT_DAYS);
      const dayCap = Math.min(task.timesPerWeek ?? allowed.length, allowed.length);
      const usedDays = () => new Set(allowed.filter(d => onDayCount(task, d, owner?.id) > 0));
      // Days it's already on first, then spread over the others.
      const dayOrder = [...allowed].sort((a, b) => Number(onDayCount(task, b, owner?.id) > 0) - Number(onDayCount(task, a, owner?.id) > 0) || byRank(`k:${task.id}:${owner?.id ?? ''}:${a}`, `k:${task.id}:${owner?.id ?? ''}:${b}`) || a - b);
      for (const day of dayOrder) {
        if (!usedDays().has(day) && usedDays().size >= dayCap) break;
        while (onDayCount(task, day, owner?.id) < perDay) {
          const order = owner ? [owner] : [...group].sort((a, b) => realFirst(a, b) || minutesOf(a.id) - minutesOf(b.id) || a.name.localeCompare(b.name));
          let done: PlanBlock | null = null;
          const part = onDayCount(task, day, owner?.id);
          for (const t of order) { done = placeTask(task, t, day, part, perDay, task.requiredForAll ? Math.max(0, staggerOrder.indexOf(t)) : 0, task.requiredForAll ? staggerOrder.length : 1); if (done) break; }
          if (!done) break;
          placed.push(withId(done));
        }
      }
    }
  }

  // ── 3. The lessons each class still needs ──
  /** Starts (each day, each quarter hour) where a lesson of `subject` would find `cls` free inside its allowed time. */
  const freeStarts = (cls: PlanClass, subject: PlanSubject, duration: number) => {
    const { start, end } = lessonSpan(cls, subject);
    const week = all().filter(b => b.branchId === branchId && b.classroomId === cls.id);
    let n = 0;
    for (const day of cls.daysOfWeek.length ? cls.daysOfWeek : DEFAULT_DAYS) {
      for (let m = start; m + duration <= end; m += SLOT_MINUTES) {
        if (!week.some(o => overlaps(o, { dayOfWeek: day, startMinute: m, durationMinutes: duration }))) n += 1;
      }
    }
    return n;
  };
  const needs: Need[] = [];
  for (const cls of [...ctx.classes.values()].filter(c => c.branchId === branchId)) {
    for (const subject of [...ctx.subjects.values()].filter(s => s.branchId === branchId)) {
      const wanted = subject.classLessons[cls.id] ?? 0;
      if (wanted <= 0) continue;
      const have = countIn(cls.id, subject.id);
      if (have >= wanted) continue;
      const teachers = candidates(cls, subject, branchId, ctx);
      const duration = durationOf(subject);
      needs.push({ cls, subject, duration, missing: wanted - have, teachers, days: openDays(cls, teachers), room: subjectWindow(subject) ? freeStarts(cls, subject, duration) : null });
    }
  }
  // Hardest first: a subject held to an allowed time, the least room left in it first (ADR 0058 — else lessons that may
  // go any time take its few hours first); then the fewest teachers who could take it, then the fewest days it could go
  // on (so a lesson whose teachers work one day gets that day before one that could go elsewhere, AC-PLAN-105), then the
  // most lessons to place.
  const roomOf = (n: Need) => n.room ?? Number.MAX_SAFE_INTEGER;
  needs.sort((a, b) => roomOf(a) - roomOf(b) || a.teachers.length - b.teachers.length || a.days - b.days || b.missing - a.missing
    || byRank(`n:${a.cls.id}:${a.subject.id}`, `n:${b.cls.id}:${b.subject.id}`) || a.cls.name.localeCompare(b.cls.name) || a.subject.name.localeCompare(b.subject.name));

  /** Whether one more lesson would have had a place if the subject could go any time — only then is its allowed time the reason (BR-PLAN-122). */
  const fitsWithoutWindow = (cls: PlanClass, subject: PlanSubject, teachers: PlanTeacher[]) => {
    const anyTime = { ...ctx, subjects: new Map(ctx.subjects).set(subject.id, { ...subject, allowedStartMinute: null, allowedEndMinute: null }) };
    const duration = durationOf(subject), week = all();
    const start = cls.startMinute ?? DEFAULT_START, end = cls.endMinute ?? DEFAULT_END;
    return (cls.daysOfWeek.length ? cls.daysOfWeek : DEFAULT_DAYS).some(day => {
      for (let m = start; m + duration <= end; m += SLOT_MINUTES) {
        if (teachers.some(t => placementFits({ branchId, dayOfWeek: day, startMinute: m, durationMinutes: duration, teacherId: t.id, assignedTeacherIds: [], subjectId: subject.id, taskId: null, classroomId: cls.id }, week, anyTime))) return true;
      }
      return false;
    });
  };

  for (const need of needs) {
    const { cls, subject, duration } = need;
    if (!need.teachers.length) {
      unplaced.push({ classId: cls.id, className: cls.name, subjectId: subject.id, subjectName: subject.name, missing: need.missing, code: 'NO_TEACHER_ALLOWED', reason: 'No teacher at this branch is allowed to teach it.' });
      continue;
    }
    let left = need.missing;
    while (left > 0) {
      const done = placeOne(cls, subject, need.teachers);
      if (!done) break;
      placed.push(withId(done));
      left -= 1;
    }
    if (left > 0) {
      const base = { classId: cls.id, className: cls.name, subjectId: subject.id, subjectName: subject.name, missing: left };
      unplaced.push(subjectWindow(subject) && fitsWithoutWindow(cls, subject, need.teachers)
        ? { ...base, code: 'SUBJECT_TIME', reason: subjectTimeReason(cls, subject, duration) }
        : { ...base, code: 'NO_FREE_TIME', reason: 'No free time when an allowed teacher is working and the class is free.' });
    }
  }
  const subjectsOf = (cls: PlanClass) => branchSubjects.filter(s => (s.classLessons[cls.id] ?? 0) > 0);

  // How full each class's week is now.
  const load: ClassLoad[] = classes.map(c => {
    const days = c.daysOfWeek.length ? c.daysOfWeek : DEFAULT_DAYS;
    const openMinutes = ((c.endMinute ?? DEFAULT_END) - (c.startMinute ?? DEFAULT_START)) * days.length;
    const plannedMinutes = all().filter(b => b.branchId === branchId && b.classroomId === c.id).reduce((s, b) => s + b.durationMinutes, 0);
    return { classId: c.id, className: c.name, plannedMinutes, openMinutes, noSubjects: subjectsOf(c).length === 0 };
  });
  /**
   * Each class and subject that missed its preferred days (BR-PLAN-83, 84): "met" is the smaller of its lessons a week
   * and the daily limit × the preferred days the class runs on (all of them when it runs on none). Only lessons this
   * run placed count as missed; locked ones aren't listed (BR-PLAN-85).
   */
  const missedOf = (roomCode: MissCode | null): MissedPreference[] => {
    const out: MissedPreference[] = [];
    for (const cls of classes) {
      const classDays = cls.daysOfWeek.length ? cls.daysOfWeek : DEFAULT_DAYS;
      for (const subject of [...branchSubjects].sort((a, b) => a.name.localeCompare(b.name))) {
        const wanted = subject.classLessons[cls.id] ?? 0;
        const preferred = activePreferredDays(subject, cls.id);
        if (wanted <= 0 || !preferred.length) continue;
        const runsOn = preferred.filter(d => classDays.includes(d));
        const canMeet = Math.min(wanted, perDayOf(subject) * (runsOn.length || preferred.length));
        const lessonsOf = all().filter(b => b.branchId === branchId && b.classroomId === cls.id && b.subjectId === subject.id && !b.taskId);
        const onPreferred = lessonsOf.filter(b => preferred.includes(b.dayOfWeek)).length;
        const off = placed.filter(b => b.classroomId === cls.id && b.subjectId === subject.id && !preferred.includes(b.dayOfWeek));
        const lessons = Math.min(canMeet - onPreferred, off.length);
        if (lessons <= 0) continue;
        const shown = off.slice(0, lessons);
        const recorded = reasonsFor.get(`${cls.id}:${subject.id}`);
        const teachers = candidates(cls, subject, branchId, ctx);
        // "Could it have gone there?" asks about one of the lessons that went elsewhere — so that lesson is taken out
        // first, or the week's count (all planned) refuses every slot and the reason given is wrong.
        const without = all().filter(b => b !== shown[0]);
        const reasons = preferred
          .filter(d => lessonsOf.filter(b => b.dayOfWeek === d).length < perDayOf(subject))
          .map(d => ({ day: d, code: (!roomCode && recorded?.get(d)) || missCode(cls, subject, d, teachers, without, roomCode) }));
        out.push({
          classId: cls.id, className: cls.name, subjectId: subject.id, subjectName: subject.name, lessons, preferred,
          used: [...new Set(shown.map(b => b.dayOfWeek))].sort((a, b) => a - b), reasons, blockIds: shown.map(b => b.id).filter((id): id is string => !!id),
          ...(subjectWindow(subject) ? { allowedTime: subjectWindow(subject)! } : {}),
        });
      }
    }
    return out;
  };
  return { placed, unplaced, load, completed, missedOf, lunchUnplaced };
}
