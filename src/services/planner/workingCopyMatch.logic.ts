// Operations Planner → is the working copy exactly a saved timetable? The
// working copy (the branch's week in ScheduleBlock) is shared by every planner
// and browser, so only the server can tell. A timetable is saved as its
// blocks' data (no ids, no dates) — compare that, order-free. Pure, unit-tested.

export interface BlockLike {
  dayOfWeek: number; startMinute: number; durationMinutes: number;
  teacherId: string | null; subjectId: string | null; taskId: string | null; classroomId: string | null;
  assignedTeacherIds: unknown; notes: string | null; isLocked?: boolean | null;
}

const list = (v: unknown): string[] => {
  let x = v;
  if (typeof x === 'string') { try { x = JSON.parse(x); } catch { return []; } }
  return Array.isArray(x) ? x.map(String).sort() : [];
};

/** One block as saved — the fields a timetable keeps, in a fixed form. */
const canonical = (b: BlockLike): string => JSON.stringify([
  b.dayOfWeek, b.startMinute, b.durationMinutes, b.teacherId ?? null, b.subjectId ?? null, b.taskId ?? null, b.classroomId ?? null,
  list(b.assignedTeacherIds), (b.notes ?? '').trim() || null, !!b.isLocked,
]);

/** A week's fingerprint: the same blocks in any order give the same text. */
export const weekFingerprint = (blocks: BlockLike[]): string => blocks.map(canonical).sort().join('\n');

/** A saved timetable's blocks (stored JSON, maybe text) — as a fingerprint; malformed = no match. */
export function savedFingerprint(raw: unknown): string | null {
  let x = raw;
  if (typeof x === 'string') { try { x = JSON.parse(x); } catch { return null; } }
  return Array.isArray(x) ? weekFingerprint(x as BlockLike[]) : null;
}
