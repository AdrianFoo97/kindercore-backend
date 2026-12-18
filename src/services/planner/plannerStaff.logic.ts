import { hasLeft, isCurrentStaff, malaysiaDate } from '../staffAccess.service.js';

// The general "current staff" rule lives with hasLeft; re-exported for the Planner's callers.
export { isCurrentStaff };

// Who the Planner plans (BR-PLAN-60–68; ADR 0041) — the one copy. Placeholders always count and aren't passed in here.
// Real staff count when their record is active, they haven't left (from the day after their Last Working Day, Malaysia
// time), and they aren't switched off in the Planner's Staff to plan (`excludeFromPlanner`). Position plays no part.

export type NotPlannedReason = 'left' | 'excluded' | 'removed';

export interface StaffFacts { isActive: boolean; resignedAt: Date | null; excludeFromPlanner: boolean }

/** Why someone isn't planned, or null when they are. Removed comes first, then left, then switched off. */
export function notPlannedReason(t: StaffFacts, now: Date): NotPlannedReason | null {
  if (!t.isActive) return 'removed';
  if (!isCurrentStaff(t, now)) return 'left';
  if (t.excludeFromPlanner) return 'excluded';
  return null;
}

/** A planned person's Last Working Day as a Malaysian date, only while it's today or later (BR-PLAN-71); else null. */
export function upcomingLastDay(resignedAt: Date | null, now: Date): string | null {
  return resignedAt && !hasLeft(resignedAt, now) ? malaysiaDate(resignedAt) : null;
}

/** The refusal for putting someone who isn't planned on a block. */
export function notPlannedMessage(name: string, reason: NotPlannedReason): string {
  if (reason === 'left') return `${name} has left.`;
  if (reason === 'excluded') return `${name} isn’t planned (Details → Staff to plan).`;
  return 'That teacher isn’t available any more.';
}

export interface NotPlannedPerson { id: string; name: string; reason: NotPlannedReason; count: number }
export interface NotPlannedResult { count: number; people: NotPlannedPerson[] }

export interface BlockPeople { teacherId: string | null; assignedTeacherIds?: string[] | null }

/** Who is on a block as stored anywhere (a row, or a saved timetable's JSON) — bad or missing values = nobody. */
export function peopleOf(raw: unknown): { teacherId: string | null; assignedTeacherIds: string[] } {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  let more = r.assignedTeacherIds;
  if (typeof more === 'string') { try { more = JSON.parse(more); } catch { more = []; } }
  return {
    teacherId: typeof r.teacherId === 'string' ? r.teacherId : null,
    assignedTeacherIds: Array.isArray(more) ? more.filter((x): x is string => typeof x === 'string') : [],
  };
}

/**
 * The blocks on people who aren't planned, by person — for publish, schedule, load and whole-week writes. `known` gives
 * a not-planned staff member's name and reason. An id with no record at all (a deleted placeholder) isn't counted: its
 * blocks just have no teacher, as before. A block counts once in `count` however many of its people aren't planned.
 */
export function notPlannedPeople(
  blocks: BlockPeople[],
  known: (id: string) => { name: string; reason: NotPlannedReason } | undefined,
): NotPlannedResult | null {
  const byPerson = new Map<string, NotPlannedPerson>();
  let count = 0;
  for (const b of blocks) {
    const ids = [...new Set([b.teacherId, ...(b.assignedTeacherIds ?? [])].filter((x): x is string => !!x))].filter(id => known(id));
    if (!ids.length) continue;
    count++;
    for (const id of ids) {
      const p = byPerson.get(id);
      if (p) { p.count++; continue; }
      const k = known(id)!;
      byPerson.set(id, { id, name: k.name, reason: k.reason, count: 1 });
    }
  }
  if (!count) return null;
  const people = [...byPerson.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return { count, people };
}

const blocksWord = (n: number) => (n === 1 ? '1 block is' : `${n} blocks are`);
const names = (ns: string[]) => (ns.length <= 1 ? ns.join('') : `${ns.slice(0, -1).join(', ')} and ${ns[ns.length - 1]}`);

/** The fallback sentence of a NOT_PLANNED refusal — screens word their own from `people`. */
export function notPlannedSentence(r: NotPlannedResult): string {
  if (r.people.length === 1) {
    const [p] = r.people;
    if (p.reason === 'left') return `${blocksWord(r.count)} on ${p.name}, who has left.`;
    if (p.reason === 'excluded') return `${blocksWord(r.count)} on ${p.name}, who isn’t planned.`;
    return `${blocksWord(r.count)} on a teacher who isn’t available any more.`;
  }
  return `${blocksWord(r.count)} on staff who aren’t planned: ${names(r.people.map(p => p.name))}.`;
}
