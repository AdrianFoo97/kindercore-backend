// Staff app → the PUBLISHED timetable, read-only:
//  • "My timetable" — one person's own lessons and tasks, across every branch
//    they work at. Only their blocks ever leave the server (never a colleague's).
//  • "By class" — one class's lessons, with who teaches each. A lesson still on
//    a placeholder teacher shows no name (the placeholder isn't a real person).
// Pure, unit-tested — the service feeds it the published timetables.

/** One block as stored in a published SavedTimetable's `blocks`. */
export interface PublishedBlock {
  dayOfWeek: number; startMinute: number; durationMinutes: number;
  teacherId: string | null; assignedTeacherIds?: string[] | null;
  subjectId: string | null; taskId: string | null; classroomId: string | null;
}

/** The branch's opening hours (minutes from midnight; null = not set) — the staff app's day grid spans them. */
export interface OpenHours { openMinute: number | null; closeMinute: number | null }
export interface PublishedTimetable { branchId: string; branchName: string; name: string; publishedAt: Date | null; blocks: PublishedBlock[]; hours: OpenHours }

export interface Lookups {
  subjects: Map<string, { name: string; color: string }>;
  classes: Map<string, { name: string }>;
  tasks: Map<string, { name: string; color: string; icon: string | null }>;
  /** Real staff only — placeholder teachers are not in here, so they never get a name. */
  staff: Map<string, { name: string }>;
}

export interface MyBlock {
  dayOfWeek: number; startMinute: number; durationMinutes: number;
  kind: 'lesson' | 'task';
  /** Subject or task name ("Lesson" when the subject isn't set yet). */
  title: string; color: string; icon: string | null;
  /** The class it's for (two branches may each have an "N1", so By class picks by id). */
  classId: string | null; className: string | null; branchName: string;
}

export interface ClassBlock {
  dayOfWeek: number; startMinute: number; durationMinutes: number;
  subject: string; color: string;
  /** Real teachers on it; empty = not named yet (a placeholder, or none). */
  teachers: string[];
}

const NO_SUBJECT_COLOR = '#94a3b8';

export const teachersOnBlock = (b: Pick<PublishedBlock, 'teacherId' | 'assignedTeacherIds'>): string[] =>
  [...new Set([b.teacherId, ...(b.assignedTeacherIds ?? [])].filter((x): x is string => !!x))];

const byTime = <T extends { dayOfWeek: number; startMinute: number }>(a: T, b: T) => a.dayOfWeek - b.dayOfWeek || a.startMinute - b.startMinute;

/** Everything one person does in the published timetables (every branch), in day / time order. */
export function myTimetable(teacherId: string, published: PublishedTimetable[], l: Lookups): MyBlock[] {
  const out: MyBlock[] = [];
  for (const t of published) {
    for (const b of t.blocks) {
      if (!teachersOnBlock(b).includes(teacherId)) continue;
      const task = b.taskId ? l.tasks.get(b.taskId) : undefined;
      const subject = b.subjectId ? l.subjects.get(b.subjectId) : undefined;
      const cls = b.classroomId ? l.classes.get(b.classroomId) : undefined;
      out.push({
        dayOfWeek: b.dayOfWeek, startMinute: b.startMinute, durationMinutes: b.durationMinutes,
        kind: b.taskId ? 'task' : 'lesson',
        title: task?.name ?? subject?.name ?? (b.taskId ? 'Task' : 'Lesson'),
        color: task?.color ?? subject?.color ?? NO_SUBJECT_COLOR,
        icon: task?.icon ?? null,
        classId: cls ? b.classroomId : null, className: cls?.name ?? null,
        branchName: t.branchName,
      });
    }
  }
  return out.sort(byTime);
}

/** One of a shadowed colleague's lessons (BR-PLAN-136): what a lesson says, nothing else of their day. */
export interface ShadowLesson {
  dayOfWeek: number; startMinute: number; durationMinutes: number;
  title: string; color: string; classId: string | null; className: string | null; branchName: string;
}

/**
 * A colleague's published lessons for someone who shadows them (ADR 0079): their own timetable with every task left out
 * (lunch is a task block too, ADR 0053), each field copied by name — never a spread — so nothing added to MyBlock later
 * can reach the shadower. Personal tasks and working hours are never read here.
 */
export function shadowLessons(teacherId: string, published: PublishedTimetable[], l: Lookups): ShadowLesson[] {
  return myTimetable(teacherId, published, l).filter(b => b.kind === 'lesson').map(b => ({
    dayOfWeek: b.dayOfWeek, startMinute: b.startMinute, durationMinutes: b.durationMinutes,
    title: b.title, color: b.color, classId: b.classId, className: b.className, branchName: b.branchName,
  }));
}

/** One class's lessons in its branch's published timetable, with the real teachers' names. */
export function classTimetable(classId: string, published: PublishedTimetable[], l: Lookups): ClassBlock[] {
  return published
    .flatMap(t => t.blocks)
    .filter(b => b.classroomId === classId && !b.taskId)
    .map(b => {
      const subject = b.subjectId ? l.subjects.get(b.subjectId) : undefined;
      return {
        dayOfWeek: b.dayOfWeek, startMinute: b.startMinute, durationMinutes: b.durationMinutes,
        subject: subject?.name ?? 'To be confirmed', color: subject?.color ?? NO_SUBJECT_COLOR,
        teachers: teachersOnBlock(b).map(id => l.staff.get(id)?.name).filter((n): n is string => !!n),
      };
    })
    .sort(byTime);
}

/** The classes that appear in a published timetable, by branch then name. */
export function classesInTimetables(published: PublishedTimetable[], l: Lookups): { id: string; name: string; branchName: string }[] {
  const seen = new Map<string, { id: string; name: string; branchName: string }>();
  for (const t of published) {
    for (const b of t.blocks) {
      const cls = b.classroomId ? l.classes.get(b.classroomId) : undefined;
      if (b.classroomId && cls && !b.taskId && !seen.has(b.classroomId)) seen.set(b.classroomId, { id: b.classroomId, name: cls.name, branchName: t.branchName });
    }
  }
  return [...seen.values()].sort((a, b) => a.branchName.localeCompare(b.branchName) || a.name.localeCompare(b.name));
}

/** A published timetable's blocks, from the stored JSON (anything malformed is left out, never guessed). */
export function blocksFromJson(raw: unknown): PublishedBlock[] {
  let v = raw;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return []; } }
  if (!Array.isArray(v)) return [];
  return v.filter((b): b is PublishedBlock =>
    !!b && typeof b === 'object' && Number.isInteger((b as PublishedBlock).dayOfWeek)
    && Number.isFinite((b as PublishedBlock).startMinute) && Number.isFinite((b as PublishedBlock).durationMinutes));
}
