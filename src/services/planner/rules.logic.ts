// Operations Planner — the rules a timetable block must meet. Pure (no
// database), unit-tested, and the one place they live: the block endpoints
// and Auto-plan both use them.
//
//   • Branch: a block belongs to one branch; its class and subject must be
//     that branch's, and every teacher on it must work at that branch.
//   • A teacher's own limits: only the subjects / classes they're allowed
//     (empty list = any), only on their working days, inside their hours.
//   • No double-booking: a teacher can't be in two places at once — across
//     every branch — and a class can't have two things at once.

import { notPlannedMessage, type NotPlannedReason } from './plannerStaff.logic.js';
import { lunchShape } from './lunchParts.logic.js';

export interface PlanTeacher {
  id: string;
  name: string;
  /** Branches they work at. */
  branchIds: string[];
  /** Subjects they may teach — empty = any. */
  allowedSubjectIds: string[];
  /** Classes they may teach — empty = any. */
  allowedClassroomIds: string[];
  /** Minutes from midnight; null = no limit. */
  workStartMinute: number | null;
  workEndMinute: number | null;
  /** 0 = Monday; empty = any weekday. */
  workDays: number[];
  /** Their lunch break (theirs, or the default) — not bookable time. */
  lunchMinutes: number;
  /** How their lunch is planned (ADR 0053): this many parts a working day, each this long (lunchParts.logic's lunchPlanOf). */
  lunchParts?: number;
  lunchPartMinutes?: number;
  /** A stand-in for planning ahead — Auto-plan uses real teachers first. */
  placeholder?: boolean;
}

export interface PlanClass { id: string; name: string; branchId: string | null; startMinute: number | null; endMinute: number | null; daysOfWeek: number[] }
export interface PlanSubject {
  id: string; name: string; branchId: string | null; defaultDuration: number | null; classLessons: Record<string, number>;
  /** Most lessons of it a class has in one day; null / absent = 1. */
  maxPerDay?: number | null;
  /** Each class's preferred days (0 = Monday): Auto-plan tries them first; never a rule (ADR 0048). */
  classPreferredDays?: Record<string, number[]>;
  /** Its allowed time (ADR 0058): one window, every class and day, minutes from midnight; both null / absent = any time. */
  allowedStartMinute?: number | null;
  allowedEndMinute?: number | null;
}

export interface PlanBlock {
  id?: string;
  branchId: string | null;
  dayOfWeek: number;
  startMinute: number;
  durationMinutes: number;
  teacherId: string | null;
  assignedTeacherIds: string[];
  subjectId: string | null;
  taskId: string | null;
  classroomId: string | null;
}

/** A task's planning rules (Settings → Tasks / the planner's task pop-up). */
export interface PlanTask {
  id: string; name: string; defaultDuration: number;
  /** Times a week — per teacher when `requiredForAll`, else for the branch. Null = no set number. */
  timesPerWeek: number | null;
  /** Days it may be done (0 = Monday); empty = any. */
  days: number[];
  requiredForAll: boolean;
  /** False for e.g. a lunch break — it doesn't use up the teacher's working time. */
  usesWorkTime: boolean;
  /** Auto-plan plans it; false = by hand only (its rules still apply). */
  autoPlanned: boolean;
  /** Times on each of its days (per teacher when `requiredForAll`); null = no set number. */
  timesPerDay?: number | null;
  /** When in the day it may be done; empty / absent = any time. */
  windows?: { start: number; end: number }[];
  /** At most this many doing it at once (at this branch); null / absent = no limit. */
  maxAtOnce?: number | null;
  /** The lunch break (ADR 0053): each teacher's lunch parts are its blocks. At most one task. */
  isLunch?: boolean;
}

export interface PlanContext {
  teachers: Map<string, PlanTeacher>;
  classes: Map<string, PlanClass>;
  subjects: Map<string, PlanSubject>;
  /** Tasks with their rules (absent = no task rules apply). */
  tasks?: Map<string, PlanTask>;
  /** Branches' opening days / hours (Settings → Working day); absent or not set = no branch limit. */
  branches?: Map<string, PlanBranch>;
  /** Staff with a record the Planner doesn't plan, with why (BR-PLAN-62) — absent = only the generic refusal. */
  notPlanned?: Map<string, { name: string; reason: NotPlannedReason }>;
  /** The task marked as the lunch break (ADR 0053); null / absent = none marked, so lunch is only a budget. */
  lunchTaskId?: string | null;
}

export interface PlanBranch { name: string; openDays: number[]; openMinute: number | null; closeMinute: number | null }

/** Nothing is planned while the branch is closed — not on a day it's shut, nor before it opens or after it closes. */
export function branchTimeProblems(b: PlanBlock, ctx: PlanContext): string[] {
  const br = b.branchId ? ctx.branches?.get(b.branchId) : undefined;
  if (!br) return [];
  if (br.openDays.length && !br.openDays.includes(b.dayOfWeek)) return [`${br.name} is closed on ${DAY[b.dayOfWeek] ?? 'that day'}.`];
  if (br.openMinute != null && br.closeMinute != null && (b.startMinute < br.openMinute || b.startMinute + b.durationMinutes > br.closeMinute)) {
    return [`${br.name} is open ${time(br.openMinute)}–${time(br.closeMinute)}.`];
  }
  return [];
}

/** A person's name — planned, or kept on a block though they aren't planned any more (so a clash still names them). */
const nameOf = (id: string, ctx: PlanContext): string | undefined => ctx.teachers.get(id)?.name ?? ctx.notPlanned?.get(id)?.name;

/** Every teacher on a block (the main one and any added to a task). */
export const teachersOn = (b: Pick<PlanBlock, 'teacherId' | 'assignedTeacherIds'>): string[] =>
  [...new Set([b.teacherId, ...(b.assignedTeacherIds ?? [])].filter((x): x is string => !!x))];

export const overlaps = (a: Pick<PlanBlock, 'dayOfWeek' | 'startMinute' | 'durationMinutes'>, b: Pick<PlanBlock, 'dayOfWeek' | 'startMinute' | 'durationMinutes'>) =>
  a.dayOfWeek === b.dayOfWeek && a.startMinute < b.startMinute + b.durationMinutes && b.startMinute < a.startMinute + a.durationMinutes;

type AtOnceBlock = Pick<PlanBlock, 'dayOfWeek' | 'startMinute' | 'durationMinutes' | 'teacherId' | 'assignedTeacherIds'>;

/**
 * The most PEOPLE on `others` at one moment during `b` (same day; BR-PLAN-11 — a block with teachers added counts each).
 * "N at the same time" is at one moment, so a chain (12:00, 12:45, 1:30 for an hour each) is 2 at once, never 3. The
 * count only rises where one starts, so `b`'s start and each start inside it are the moments to check. The browser's
 * copy: taskRules.ts `mostAtOnce`.
 */
export function mostAtOnce(b: Pick<PlanBlock, 'dayOfWeek' | 'startMinute' | 'durationMinutes'>, others: AtOnceBlock[]): number {
  const during = others.filter(o => overlaps(o, b));
  const moments = [b.startMinute, ...during.map(o => o.startMinute).filter(m => m > b.startMinute)];
  return Math.max(0, ...moments.map(m => during
    .filter(o => o.startMinute <= m && m < o.startMinute + o.durationMinutes)
    .reduce((people, o) => people + teachersOn(o).length, 0)));
}

/** 60 → "1 h", 90 → "1 h 30 min", 30 → "30 min". */
const length = (m: number) => [Math.floor(m / 60) ? `${Math.floor(m / 60)} h` : '', m % 60 ? `${m % 60} min` : ''].filter(Boolean).join(' ');

const DAY = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** "9 AM", "2:30 PM" — how people read a time. */
const time = (m: number) => { const h = Math.floor(m / 60), mm = m % 60, h12 = h % 12 === 0 ? 12 : h % 12; return `${h12}${mm ? `:${String(mm).padStart(2, '0')}` : ''} ${h < 12 || h === 24 ? 'AM' : 'PM'}`; }; // 1440 = midnight at the day's end: "12 AM"
export { time as clockText };

export const NO_HOURS = (name: string) => `${name} has no working hours set.`;
/** The lunch break everyone gets unless their own is set (Settings → Operations → Working day). */
export const LUNCH_SETTING = 'planner_lunch_minutes';
export const DEFAULT_LUNCH_MINUTES = 60;
export const MAX_LUNCH_MINUTES = 240;
/** A task is done at most this many times a week. */
export const MAX_TASKS_PER_WEEK = 20;
/** …and at most this many times a day. */
export const MAX_TASKS_PER_DAY = 10;
/** A task can have at most this many time windows. */
export const MAX_TIME_WINDOWS = 5;
/** "At most N at the same time" goes up to this. */
export const MAX_AT_ONCE = 50;
/** A subject can be allowed at most this many times a day in one class. */
export const MAX_LESSONS_PER_DAY = 6;
/** A block placed is at least this long (BR-PLAN-113; ADR 0057) — a placing rule, so nothing already planned is marked. */
export const MIN_BLOCK_MINUTES = 15;
/** A lesson's or a task's length: at most this (BR-PLAN-113). */
export const MAX_BLOCK_MINUTES = 240;
/** A task that doesn't count as working time (e.g. a lunch break) doesn't use up the teacher's hours. */
const isBreak = (b: PlanBlock, ctx: PlanContext) => !!b.taskId && ctx.tasks?.get(b.taskId)?.usesWorkTime === false;
const dayList = (days: number[]) => days.map(d => (DAY[d] ?? '').slice(0, 3)).join(', ');

/** Minutes a teacher can be booked in a day: working hours minus lunch. */
export const teachableMinutes = (t: PlanTeacher) =>
  t.workStartMinute == null || t.workEndMinute == null ? 0 : Math.max(0, t.workEndMinute - t.workStartMinute - t.lunchMinutes);

/** Can this teacher take this block, by their own rules (branch, subject, class, days, hours)? Problems in plain words; [] = yes. */
export function teacherProblems(t: PlanTeacher, b: PlanBlock): string[] {
  const out: string[] = [];
  if (b.branchId && !t.branchIds.includes(b.branchId)) out.push(`${t.name} doesn’t work at this branch.`);
  if (b.subjectId && t.allowedSubjectIds.length && !t.allowedSubjectIds.includes(b.subjectId)) out.push(`${t.name} can’t teach this subject.`);
  if (b.classroomId && t.allowedClassroomIds.length && !t.allowedClassroomIds.includes(b.classroomId)) out.push(`${t.name} can’t teach this class.`);
  if (t.workDays.length && !t.workDays.includes(b.dayOfWeek)) out.push(`${t.name} doesn’t work on ${DAY[b.dayOfWeek] ?? 'that day'}.`);
  // No working hours → they can't be planned at all (hours are required for everyone).
  if (t.workStartMinute == null || t.workEndMinute == null) out.push(NO_HOURS(t.name));
  else if (b.startMinute < t.workStartMinute || b.startMinute + b.durationMinutes > t.workEndMinute) {
    out.push(`${t.name} works ${time(t.workStartMinute)}–${time(t.workEndMinute)}.`);
  }
  return out;
}

/** The block's own rules — its class / subject at its branch, and every teacher on it. [] = fine. */
export function eligibilityProblems(b: PlanBlock, ctx: PlanContext): string[] {
  const out: string[] = [...branchTimeProblems(b, ctx)];
  const cls = b.classroomId ? ctx.classes.get(b.classroomId) : undefined;
  if (b.classroomId && !cls) out.push('That class no longer exists.');
  if (cls && b.branchId && cls.branchId && cls.branchId !== b.branchId) out.push(`${cls.name} is at another branch.`);
  // Nothing is planned in a class outside its own days and hours.
  if (cls && cls.daysOfWeek.length && !cls.daysOfWeek.includes(b.dayOfWeek)) out.push(`${cls.name} doesn’t meet on ${DAY[b.dayOfWeek] ?? 'that day'}.`);
  else if (cls && cls.startMinute != null && cls.endMinute != null && (b.startMinute < cls.startMinute || b.startMinute + b.durationMinutes > cls.endMinute)) {
    out.push(`${cls.name} runs ${time(cls.startMinute)}–${time(cls.endMinute)}.`);
  }
  const subject = b.subjectId ? ctx.subjects.get(b.subjectId) : undefined;
  if (b.subjectId && !subject) out.push('That subject no longer exists.');
  // A deleted task can't come back (BR-PLAN-35) — only checked when the context lists the tasks.
  if (b.taskId && ctx.tasks && !ctx.tasks.has(b.taskId)) out.push('That task no longer exists.');
  if (subject && b.branchId && subject.branchId && subject.branchId !== b.branchId) out.push(`${subject.name} is taught at another branch.`);
  // A lesson is always its subject's set length (Settings → Subjects).
  if (subject?.defaultDuration && !b.taskId && b.durationMinutes !== subject.defaultDuration) out.push(`${subject.name} lessons are ${length(subject.defaultDuration)} long.`);
  for (const id of teachersOn(b)) {
    const t = ctx.teachers.get(id);
    if (!t) { const n = ctx.notPlanned?.get(id); out.push(n ? notPlannedMessage(n.name, n.reason) : 'That teacher isn’t available any more.'); continue; }
    out.push(...teacherProblems(t, b));
  }
  return out;
}

/**
 * Double-booking against the other blocks of the week (every branch). A
 * teacher clash counts wherever the other block is; a class clash only within
 * a branch (classes are a branch's own). `sameBranchToo: false` skips clashes
 * inside this branch — for drag-swaps that pass through a brief overlap —
 * but never a clash with another branch.
 */
export function clashProblems(b: PlanBlock, others: PlanBlock[], ctx: PlanContext, opts: { sameBranchToo?: boolean } = {}): string[] {
  const sameBranchToo = opts.sameBranchToo ?? true;
  const mine = teachersOn(b);
  const out = new Set<string>();
  for (const o of others) {
    if (b.id && o.id === b.id) continue;
    if (!overlaps(b, o)) continue;
    const otherBranch = o.branchId !== b.branchId;
    if (!otherBranch && !sameBranchToo) continue;
    for (const id of teachersOn(o)) {
      if (!mine.includes(id)) continue;
      const name = nameOf(id, ctx) ?? 'That teacher';
      out.add(otherBranch ? `${name} is already at another branch then.` : `${name} is already booked then.`);
    }
    if (!otherBranch && b.classroomId && o.classroomId === b.classroomId) {
      out.add(`${ctx.classes.get(b.classroomId)?.name ?? 'That class'} already has something then.`);
    }
  }
  return [...out];
}

/**
 * A whole week for one branch (undo / redo / load) checked for double-booking:
 * each block against the rest of the week and the other branches. The first
 * problem, with when it is ("Monday 9 AM: Amy is already booked then."), or null.
 */
export function weekClash(week: PlanBlock[], otherBranches: PlanBlock[], ctx: PlanContext): string | null {
  for (let i = 0; i < week.length; i++) {
    const rest = [...week.slice(i + 1), ...otherBranches];
    const problem = clashProblems({ ...week[i], id: undefined }, rest, ctx)[0];
    if (problem) return `${DAY[week[i].dayOfWeek] ?? ''} ${time(week[i].startMinute)}: ${problem}`;
  }
  return null;
}

/** A whole week holding a task that no longer exists — the first one, with when it is — or null (BR-PLAN-35). */
export function deletedTaskIn(week: PlanBlock[], ctx: PlanContext): string | null {
  if (!ctx.tasks) return null;
  const b = week.find(x => x.taskId && !ctx.tasks!.has(x.taskId));
  return b ? `${DAY[b.dayOfWeek] ?? ''} ${time(b.startMinute)}: That task no longer exists.` : null;
}

type Rule = (b: PlanBlock, others: PlanBlock[], ctx: PlanContext, opts: { sameBranchToo?: boolean }) => string[];
/** The block's own rules, in the order their words are said. */
const BLOCK_RULES: Rule[] = [
  (b, _o, ctx) => eligibilityProblems(b, ctx), (b, o, ctx, opts) => clashProblems(b, o, ctx, opts), (b, o, ctx) => lunchProblems(b, o, ctx),
  (b, o, ctx) => lessonCountProblems(b, o, ctx), (b, o, ctx) => taskProblems(b, o, ctx),
];

/** Everything wrong with a block, in plain words. [] = it can go in. */
export function blockProblems(b: PlanBlock, others: PlanBlock[], ctx: PlanContext, opts: { sameBranchToo?: boolean } = {}): string[] {
  return BLOCK_RULES.flatMap(rule => rule(b, others, ctx, opts));
}

/** A task only on its days, and no more often than its times a week (per teacher, or for the branch). */
export function taskProblems(b: PlanBlock, others: PlanBlock[], ctx: PlanContext): string[] {
  const task = b.taskId ? ctx.tasks?.get(b.taskId) : undefined;
  if (!task) return [];
  if (task.days.length && !task.days.includes(b.dayOfWeek)) return [`${task.name} is only on ${dayList(task.days)}.`];
  // When in the day: inside one of its time windows (e.g. lunch 11 AM–3 PM).
  const windows = task.windows ?? [];
  if (windows.length && !windows.some(w => b.startMinute >= w.start && b.startMinute + b.durationMinutes <= w.end)) {
    return [`${task.name} is only between ${windows.map(w => `${time(w.start)}–${time(w.end)}`).join(' or ')}.`];
  }
  // At the same time: at most `maxAtOnce` people on it at one moment at this branch (e.g. 2 teachers on lunch).
  if (task.maxAtOnce) {
    const atOnce = mostAtOnce(b, others.filter(o => !sameBlock(o, b) && o.taskId === task.id && o.branchId === b.branchId));
    if (atOnce + teachersOn(b).length > task.maxAtOnce) return [`Only ${task.maxAtOnce} can have ${task.name} at the same time.`];
  }
  // How often: `timesPerDay` (blank = once) on `timesPerWeek` days a week (blank = every allowed day). Neither set = any number.
  // The lunch task's own counts are ignored: each teacher's parts are its blocks (ADR 0053; lunchPartProblems).
  if (task.id === ctx.lunchTaskId) return [];
  if (!task.timesPerDay && !task.timesPerWeek) return [];
  const perDay = task.timesPerDay ?? 1;
  const daysAllowed = task.timesPerWeek ?? (task.days.length || 5);
  const same = others.filter(o => !sameBlock(o, b) && o.taskId === task.id);
  const day = DAY[b.dayOfWeek] ?? 'that day';
  const plural = (n: number) => `${n} day${n === 1 ? '' : 's'}`;
  // Whose count: each teacher's own (every teacher needs it), or the branch's.
  const owners: { label: string; mine: PlanBlock[] }[] = task.requiredForAll
    ? teachersOn(b).map(id => ({ label: nameOf(id, ctx) ?? 'This teacher', mine: same.filter(o => teachersOn(o).includes(id)) }))
    : [{ label: '', mine: same.filter(o => o.branchId === b.branchId) }];
  for (const o of owners) {
    if (o.mine.filter(x => x.dayOfWeek === b.dayOfWeek).length >= perDay) {
      return [task.requiredForAll ? `${o.label} already has ${task.name} ${perDay}× on ${day}.` : `${task.name} is ${perDay}× a day — that’s all planned for ${day}.`];
    }
    const daysUsed = new Set(o.mine.map(x => x.dayOfWeek));
    if (!daysUsed.has(b.dayOfWeek) && daysUsed.size >= daysAllowed) {
      return [task.requiredForAll ? `${o.label} already has ${task.name} on ${plural(daysAllowed)} this week.` : `${task.name} is on ${plural(daysAllowed)} a week — that’s all planned.`];
    }
  }
  return [];
}

/** A class gets exactly its lessons per week of a subject (Settings → Subjects) — never more. */
export function lessonCountProblems(b: PlanBlock, others: PlanBlock[], ctx: PlanContext): string[] {
  if (!b.subjectId || !b.classroomId || b.taskId) return [];
  // (Also: a class has a subject at most `maxPerDay` times in one day.)
  const subject = ctx.subjects.get(b.subjectId);
  if (!subject) return [];
  const cls = ctx.classes.get(b.classroomId);
  const same = others.filter(o => !sameBlock(o, b) && o.branchId === b.branchId && o.classroomId === b.classroomId && o.subjectId === b.subjectId);
  // In one day: no repeats unless the subject allows more (Settings → Subjects → most per day).
  const perDay = subject.maxPerDay ?? 1;
  if (same.filter(o => o.dayOfWeek === b.dayOfWeek).length >= perDay) {
    return [`${cls?.name ?? 'This class'} already has ${subject.name} ${perDay === 1 ? '' : `${perDay}× `}on ${DAY[b.dayOfWeek] ?? 'that day'}.`];
  }
  const limit = subject.classLessons[b.classroomId] ?? 0;
  if (limit <= 0 || same.length < limit) return [];
  return [`${cls?.name ?? 'This class'} has ${subject.name} ${limit}× a week — that’s all planned.`];
}

/** The same block: the same object, or the same saved id (Auto-plan's new blocks carry the id it gave them, if any). */
const sameBlock = (a: PlanBlock, b: PlanBlock) => a === b || (a.id != null && a.id === b.id);

/** A teacher's day can't be booked so full there's no time left for lunch (counting every branch). */
export function lunchProblems(b: PlanBlock, others: PlanBlock[], ctx: PlanContext): string[] {
  const out: string[] = [];
  for (const id of teachersOn(b)) {
    const t = ctx.teachers.get(id);
    if (!t || t.workStartMinute == null || t.workEndMinute == null) continue;
    if (isBreak(b, ctx)) continue;
    const booked = others.filter(o => !sameBlock(o, b) && !isBreak(o, ctx) && o.dayOfWeek === b.dayOfWeek && teachersOn(o).includes(id)).reduce((s, o) => s + o.durationMinutes, 0);
    if (booked + b.durationMinutes > teachableMinutes(t)) out.push(`${t.name} would have no time for lunch on ${DAY[b.dayOfWeek] ?? 'that day'}.`);
  }
  return out;
}

// ── Lunch in parts (FB-126; ADR 0053) — placement rules only ─────────────────────────────────────────────────────────
// Hard where a block is placed or moved (placementProblems), never on blocks already in the week: a saved lunch block
// that no longer fits the split is only flagged (lunchMismatches), and Publish still works (user, 2026-12-22).

const lunchTaskOf = (ctx: PlanContext) => (ctx.lunchTaskId ? ctx.tasks?.get(ctx.lunchTaskId) : undefined);
const lunchOf = (t: PlanTeacher) => ({ parts: t.lunchParts ?? (t.lunchMinutes > 0 ? 1 : 0), partMinutes: t.lunchPartMinutes ?? t.lunchMinutes });

/** A block of the lunch task: one teacher, their part's length, and no more than their parts that day (every branch). */
export function lunchPartProblems(b: PlanBlock, others: PlanBlock[], ctx: PlanContext): string[] {
  const task = lunchTaskOf(ctx);
  if (!task || b.taskId !== task.id) return [];
  const ids = teachersOn(b);
  if (ids.length !== 1) return [`Each ${task.name} is one teacher’s.`];
  const t = ctx.teachers.get(ids[0]);
  if (!t) return [];
  const { parts, partMinutes } = lunchOf(t);
  if (parts <= 0) return [`${t.name} has no lunch break.`];
  if (b.durationMinutes !== partMinutes) return [`${t.name}’s lunch is planned as ${lunchShape(parts, partMinutes)}.`];
  const sameDay = others.filter(o => !sameBlock(o, b) && o.taskId === task.id && o.dayOfWeek === b.dayOfWeek && teachersOn(o).includes(t.id)).length;
  if (sameDay >= parts) return [parts === 1 ? `${t.name} already has lunch on ${DAY[b.dayOfWeek] ?? 'that day'}.` : `${t.name} already has all ${parts} lunch parts on ${DAY[b.dayOfWeek] ?? 'that day'}.`];
  return [];
}

/** How many parts of `partMinutes` still fit in this teacher's free time inside the lunch windows that day. */
function lunchRoom(t: PlanTeacher, day: number, blocks: PlanBlock[], task: PlanTask, partMinutes: number): number {
  if (t.workStartMinute == null || t.workEndMinute == null || partMinutes <= 0) return 0;
  const windows = task.windows?.length ? task.windows : [{ start: t.workStartMinute, end: t.workEndMinute }];
  const busy = blocks.filter(o => o.dayOfWeek === day && teachersOn(o).includes(t.id))
    .map(o => ({ from: o.startMinute, to: o.startMinute + o.durationMinutes })).sort((a, b) => a.from - b.from);
  let room = 0;
  for (const w of windows) {
    let from = Math.max(w.start, t.workStartMinute);
    const to = Math.min(w.end, t.workEndMinute);
    for (const x of busy) {
      if (x.to <= from || x.from >= to) continue;
      room += Math.floor(Math.max(0, x.from - from) / partMinutes);
      from = Math.max(from, x.to);
    }
    room += Math.floor(Math.max(0, to - from) / partMinutes);
  }
  return room;
}

/**
 * A working block may not take the last room for a teacher's unplaced lunch parts that day: after it, each part still to
 * place must fit a free stretch of their hours inside the lunch task's times (every branch counts; BR-PLAN-105). Only a
 * block that TAKES that room is refused — a day that already had no room isn't made unplannable by it.
 */
export function lunchFitProblems(b: PlanBlock, others: PlanBlock[], ctx: PlanContext): string[] {
  const task = lunchTaskOf(ctx);
  if (!task || isBreak(b, ctx)) return [];
  if (task.days.length && !task.days.includes(b.dayOfWeek)) return [];
  const rest = others.filter(o => !sameBlock(o, b));
  const out: string[] = [];
  for (const id of teachersOn(b)) {
    const t = ctx.teachers.get(id);
    if (!t || t.workStartMinute == null || t.workEndMinute == null) continue;
    if (t.workDays.length && !t.workDays.includes(b.dayOfWeek)) continue;
    const { parts, partMinutes } = lunchOf(t);
    if (parts <= 0) continue;
    const placedParts = rest.filter(o => o.taskId === task.id && o.dayOfWeek === b.dayOfWeek && teachersOn(o).includes(id)).length;
    const need = parts - placedParts;
    if (need <= 0) continue;
    const before = lunchRoom(t, b.dayOfWeek, rest, task, partMinutes);
    const after = lunchRoom(t, b.dayOfWeek, [...rest, b], task, partMinutes);
    if (before >= need && after < need) {
      const where = task.windows?.length ? `between ${task.windows.map(w => `${time(w.start)}–${time(w.end)}`).join(' or ')}` : 'in their hours';
      out.push(`That leaves ${t.name} no room for lunch on ${DAY[b.dayOfWeek] ?? 'that day'} (${need === parts ? lunchShape(parts, partMinutes) : `${need} more ${need === 1 ? 'part' : 'parts'} of ${partMinutes} min`} ${where}).`);
    }
  }
  return out;
}

/** The lunch rules for a block being placed or moved (ADR 0053). */
export const lunchPlacementProblems = (b: PlanBlock, others: PlanBlock[], ctx: PlanContext): string[] =>
  [...lunchPartProblems(b, others, ctx), ...lunchFitProblems(b, others, ctx)];

/**
 * Everything wrong with PLACING or MOVING this block: every rule of `blockProblems`, plus the placing rules — the
 * subject's allowed time (ADR 0058), the shortest block (ADR 0057) and lunch (ADR 0053).
 * Use it wherever a block is placed or moved (one block, a swap, a bulk change, Auto-plan); never for blocks already in
 * the week (loading, whole-week replace, undo / redo's `restore`, publish), which keep `blockProblems`.
 */
export function placementProblems(b: PlanBlock, others: PlanBlock[], ctx: PlanContext, opts: { sameBranchToo?: boolean } = {}): string[] {
  return PLACEMENT_RULES.flatMap(rule => rule(b, others, ctx, opts));
}
const PLACEMENT_RULES: Rule[] = [
  ...BLOCK_RULES, (b, _o, ctx) => subjectTimeProblems(b, ctx), (b, _o, ctx) => blockLengthProblems(b, ctx), (b, o, ctx) => lunchPlacementProblems(b, o, ctx),
];

/**
 * `placementProblems(…)` is empty — the same rules, stopping at the first that refuses. Auto-plan tries thousands of
 * places and only asks "does it fit?", so it skips the rest (ADR 0057: 15-minute steps made it try more).
 */
export const placementFits = (b: PlanBlock, others: PlanBlock[], ctx: PlanContext): boolean =>
  PLACEMENT_RULES.every(rule => rule(b, others, ctx, {}).length === 0);

/**
 * An edit that keeps the block's place but gives it another subject (a subject dropped on a block): the block's own
 * rules, plus the new subject's allowed time — a lesson never gets a subject outside its window (ADR 0058).
 */
export const resubjectProblems = (b: PlanBlock, others: PlanBlock[], ctx: PlanContext, opts: { sameBranchToo?: boolean } = {}): string[] =>
  [...blockProblems(b, others, ctx, opts), ...subjectTimeProblems(b, ctx)];

/** A block placed is at least MIN_BLOCK_MINUTES long; the lunch task's parts keep HR's split (ADR 0053, 0057). */
export function blockLengthProblems(b: Pick<PlanBlock, 'durationMinutes' | 'taskId'>, ctx: Pick<PlanContext, 'lunchTaskId'>): string[] {
  if (b.durationMinutes >= MIN_BLOCK_MINUTES || (b.taskId != null && b.taskId === ctx.lunchTaskId)) return [];
  return [`A block is at least ${MIN_BLOCK_MINUTES} min long.`];
}

// ── A subject's allowed time (FB-135; ADR 0058) ─────────────────────────────────────────────────────────────────────
// A placing rule (placementProblems) — refused wherever a lesson is placed, moved or given the subject — and a broken
// rule for lessons already outside it: never moved, but Publish, Schedule and Copy week refuse them (outsideSubjectTime).

/** A lesson's length when its subject has none set — Auto-plan's too. */
export const DEFAULT_LESSON_MINUTES = 60;

/** The subject's allowed time, or null when it may be taught at any time. */
export function subjectWindow(s: Pick<PlanSubject, 'allowedStartMinute' | 'allowedEndMinute'> | null | undefined): { start: number; end: number } | null {
  return s && s.allowedStartMinute != null && s.allowedEndMinute != null ? { start: s.allowedStartMinute, end: s.allowedEndMinute } : null;
}

/** "Music is taught only 8 AM–10 AM." — word for word in the browser (plannerRules.ts `subjectTimeProblem`). */
export const subjectTimeText = (name: string, w: { start: number; end: number }) => `${name} is taught only ${time(w.start)}–${time(w.end)}.`;

/** A lesson (a subject, no task) starts and ends inside its subject's allowed time — with a teacher and class or without. */
export function subjectTimeProblems(b: Pick<PlanBlock, 'subjectId' | 'taskId' | 'startMinute' | 'durationMinutes'>, ctx: Pick<PlanContext, 'subjects'>): string[] {
  if (!b.subjectId || b.taskId) return [];
  const subject = ctx.subjects.get(b.subjectId);
  const w = subjectWindow(subject);
  if (!subject || !w) return [];
  return b.startMinute < w.start || b.startMinute + b.durationMinutes > w.end ? [subjectTimeText(subject.name, w)] : [];
}

/**
 * What's wrong with a subject's allowed time as it would be saved — both times or neither, the end after the start, and
 * room for one lesson (its length, else DEFAULT_LESSON_MINUTES) — or null. Refused, never clamped (BR-PLAN-120). The
 * browser says the same (pages/planner/subjectPeriod.ts).
 */
export function subjectWindowProblem(start: number | null, end: number | null, lessonMinutes: number | null): string | null {
  if (start == null && end == null) return null;
  if (start == null || end == null) return 'Set both the start and the end time.';
  if (end <= start) return 'End after the start time.';
  const lesson = lessonMinutes ?? DEFAULT_LESSON_MINUTES;
  return end - start < lesson ? `The allowed time is shorter than one lesson (${length(lesson)}).` : null;
}

/** Lessons of a week outside their subject's allowed time: how many, which subjects, and the first (day, time, then class). */
export interface OutsideSubjectTime {
  count: number;
  subjectIds: string[];
  first: { dayOfWeek: number; startMinute: number; classroomId: string | null; subjectId: string } | null;
}

type WeekLesson = Pick<PlanBlock, 'dayOfWeek' | 'startMinute' | 'durationMinutes' | 'subjectId' | 'taskId' | 'classroomId'>;

export function outsideSubjectTime(week: WeekLesson[], ctx: Pick<PlanContext, 'subjects' | 'classes'>): OutsideSubjectTime {
  const outside = week.filter(b => subjectTimeProblems(b, ctx).length > 0);
  const className = (b: WeekLesson) => (b.classroomId ? ctx.classes.get(b.classroomId)?.name ?? '' : '');
  const first = [...outside].sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startMinute - b.startMinute || className(a).localeCompare(className(b)))[0];
  return {
    count: outside.length,
    subjectIds: [...new Set(outside.map(b => b.subjectId!))],
    first: first ? { dayOfWeek: first.dayOfWeek, startMinute: first.startMinute, classroomId: first.classroomId, subjectId: first.subjectId! } : null,
  };
}

/** The refusal in words: "3 Music lessons are outside their allowed time — move them to publish." (`to`: what waits). */
export function outsideSubjectTimeMessage(r: OutsideSubjectTime, ctx: Pick<PlanContext, 'subjects'>, to: string): string {
  const one = r.subjectIds.length === 1 ? ctx.subjects.get(r.subjectIds[0])?.name : undefined;
  const lessons = `${r.count} ${one ? `${one} ` : ''}${r.count === 1 ? 'lesson is' : 'lessons are'}`;
  return `${lessons} outside ${r.count === 1 ? 'its' : 'their'} allowed time — move ${r.count === 1 ? 'it' : 'them'} to ${to}.`;
}

/** The 409 code for a timetable or week holding lessons outside their subject's allowed time (ADR 0058). */
export const OUTSIDE_SUBJECT_TIME = 'OUTSIDE_SUBJECT_TIME';
