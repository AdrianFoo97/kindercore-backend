import { blockProblems, teachersOn, type PlanBlock, type PlanClass, type PlanContext, type PlanSubject, type PlanTask, type PlanTeacher } from './rules.logic.js';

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

/** Lessons start on the half hour. */
export const SLOT_MINUTES = 30;
/** Weekdays (0 = Monday) when a class has no days set. */
export const DEFAULT_DAYS = [0, 1, 2, 3, 4];
/** A class's hours when it has none set. */
export const DEFAULT_START = 8 * 60;
export const DEFAULT_END = 15 * 60;
export const DEFAULT_LESSON_MINUTES = 60;
/** Without time windows, every-teacher tasks (e.g. lunch) are staggered across this much of the middle of the day. */
export const STAGGER_MINUTES = 120;

/** How full a class's week is after planning — so the person sees what's left free. */
export interface ClassLoad {
  classId: string; className: string; plannedMinutes: number; openMinutes: number;
  /** No subject is set for this class (Settings → Subjects), so there's nothing to fill its week with. */
  noSubjects: boolean;
}

export interface Unplaced { classId: string; className: string; subjectId: string; subjectName: string; missing: number; reason: string }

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

interface Need { cls: PlanClass; subject: PlanSubject; duration: number; missing: number; teachers: PlanTeacher[] }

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
export function autoPlan(branchId: string, existing: PlanBlock[], ctx: PlanContext, opts: { seed?: number } = {}) {
  // Tie-breaks: a fixed random rank per teacher / subject / day for this run (no seed → by name, the old order).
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

  /**
   * One lesson of `subject` for `cls`: spread over the week (days without this
   * subject yet first, then the class's emptiest days), the earliest free
   * time, the least-booked allowed teacher. Null when nothing fits.
   */
  const placeOne = (cls: PlanClass, subject: PlanSubject, teachers: PlanTeacher[]): PlanBlock | null => {
    const duration = durationOf(subject);
    const days = cls.daysOfWeek.length ? [...cls.daysOfWeek].sort() : DEFAULT_DAYS;
    const start = cls.startMinute ?? DEFAULT_START;
    const end = cls.endMinute ?? DEFAULT_END;
    const lessonsOn = (d: number) => all().filter(b => b.classroomId === cls.id && b.subjectId === subject.id && b.dayOfWeek === d).length;
    const classMinutesOn = (d: number) => all().filter(b => b.classroomId === cls.id && b.dayOfWeek === d).reduce((s, b) => s + b.durationMinutes, 0);
    const dayOrder = [...days].sort((a, b) => lessonsOn(a) - lessonsOn(b) || classMinutesOn(a) - classMinutesOn(b) || byRank(`day:${cls.id}:${a}`, `day:${cls.id}:${b}`) || a - b);
    const byLoad = [...teachers].sort((a, b) => realFirst(a, b) || minutesOf(a.id) - minutesOf(b.id) || byRank(`t:${a.id}`, `t:${b.id}`) || a.name.localeCompare(b.name));
    for (const day of dayOrder) {
      for (let m = start; m + duration <= end; m += SLOT_MINUTES) {
        for (const t of byLoad) {
          const block: PlanBlock = { branchId, dayOfWeek: day, startMinute: m, durationMinutes: duration, teacherId: t.id, assignedTeacherIds: [], subjectId: subject.id, taskId: null, classroomId: cls.id };
          if (!blockProblems(block, all(), ctx).length) return block;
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
        if (!blockProblems(next, others, ctx).length) { done = next; break; }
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
  const placeTask = (task: PlanTask, t: PlanTeacher, onlyDay?: number, part = 0, parts = 1, slot = 0, slots = 1): PlanBlock | null => {
    const duration = task.defaultDuration;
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
    for (const day of dayOrder) {
      for (const m of starts) {
        const block: PlanBlock = { branchId, dayOfWeek: day, startMinute: m, durationMinutes: duration, teacherId: t.id, assignedTeacherIds: [], subjectId: null, taskId: task.id, classroomId: null };
        if (!blockProblems(block, all(), ctx).length) return block;
      }
    }
    return null;
  };
  const onDayCount = (task: PlanTask, day: number, teacherId?: string) =>
    all().filter(b => b.taskId === task.id && b.dayOfWeek === day && (teacherId ? teachersOn(b).includes(teacherId) : b.branchId === branchId)).length;
  for (const task of [...(ctx.tasks?.values() ?? [])].filter(k => (k.timesPerWeek || k.timesPerDay) && k.autoPlanned).sort((a, b) => a.name.localeCompare(b.name))) {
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
          placed.push(done);
        }
      }
    }
  }

  // ── 3. The lessons each class still needs ──
  const needs: Need[] = [];
  for (const cls of [...ctx.classes.values()].filter(c => c.branchId === branchId)) {
    for (const subject of [...ctx.subjects.values()].filter(s => s.branchId === branchId)) {
      const wanted = subject.classLessons[cls.id] ?? 0;
      if (wanted <= 0) continue;
      const have = countIn(cls.id, subject.id);
      if (have >= wanted) continue;
      needs.push({ cls, subject, duration: subject.defaultDuration ?? DEFAULT_LESSON_MINUTES, missing: wanted - have, teachers: candidates(cls, subject, branchId, ctx) });
    }
  }
  // Hardest first: the fewest teachers who could take it, then the most lessons to place.
  needs.sort((a, b) => a.teachers.length - b.teachers.length || b.missing - a.missing
    || byRank(`n:${a.cls.id}:${a.subject.id}`, `n:${b.cls.id}:${b.subject.id}`) || a.cls.name.localeCompare(b.cls.name) || a.subject.name.localeCompare(b.subject.name));

  for (const need of needs) {
    const { cls, subject, duration } = need;
    if (!need.teachers.length) {
      unplaced.push({ classId: cls.id, className: cls.name, subjectId: subject.id, subjectName: subject.name, missing: need.missing, reason: 'No teacher at this branch is allowed to teach it.' });
      continue;
    }
    let left = need.missing;
    while (left > 0) {
      const done = placeOne(cls, subject, need.teachers);
      if (!done) break;
      placed.push(done);
      left -= 1;
    }
    if (left > 0) {
      unplaced.push({ classId: cls.id, className: cls.name, subjectId: subject.id, subjectName: subject.name, missing: left, reason: 'No free time when an allowed teacher is working and the class is free.' });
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
  return { placed, unplaced, load, completed };
}
