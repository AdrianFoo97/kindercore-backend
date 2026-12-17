import { hasLeft, malaysiaDate } from '../staffAccess.service.js';

// Who the Planner plans (BR-PLAN-60–68; ADR 0039) — the one copy. Placeholders always count and aren't passed in here.
// Real staff count when their record is active, they haven't left (from the day after their Last Working Day, Malaysia
// time), and their position is ticked in Settings → Operations → Staff to plan (or "No position" is, when they have none).

export const STAFF_TO_PLAN_SETTING = 'planner_staff_to_plan';

export type NotPlannedReason = 'left' | 'position' | 'removed';

export interface StaffToPlan { unplannedPositionIds: string[]; noPositionPlanned: boolean }

/** Everything ticked — the release default, and what a missing or unreadable setting means (nobody disappears by accident). */
export const ALL_PLANNED: StaffToPlan = { unplannedPositionIds: [], noPositionPlanned: true };

/** The stored JSON value (a string on MariaDB, an object on MySQL) as an object, or null. */
function objectOf(stored: unknown): Record<string, unknown> | null {
  let v = stored;
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return null; } }
  return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : null;
}

/** The stored setting, or null when it isn't a valid one. */
export function parseStaffToPlan(stored: unknown): StaffToPlan | null {
  const v = objectOf(stored);
  if (!v) return null;
  const { unplannedPositionIds: ids, noPositionPlanned: none } = v;
  if (!Array.isArray(ids) || !ids.every(x => typeof x === 'string') || typeof none !== 'boolean') return null;
  return { unplannedPositionIds: ids as string[], noPositionPlanned: none };
}

/** Who last saved the setting, or null when it isn't recorded. */
export function lastChangedOf(stored: unknown): { byName: string; at: string } | null {
  const v = objectOf(stored);
  return v && typeof v.changedByName === 'string' && typeof v.changedAt === 'string' ? { byName: v.changedByName, at: v.changedAt } : null;
}

export interface StaffFacts { isActive: boolean; resignedAt: Date | null; positionId: string | null }

/** A current member of staff: an active record who hasn't left. */
export function isCurrentStaff(t: Pick<StaffFacts, 'isActive' | 'resignedAt'>, now: Date): boolean {
  return t.isActive && !hasLeft(t.resignedAt, now);
}

/** The position that decides someone's tick: theirs, or null ("No position") when they have none or it no longer exists. */
export function positionKey(positionId: string | null, knownPositionIds: Set<string>): string | null {
  return positionId && knownPositionIds.has(positionId) ? positionId : null;
}

/** Why someone isn't planned, or null when they are. A position that no longer exists follows the "No position" tick. */
export function notPlannedReason(t: StaffFacts, s: StaffToPlan, knownPositionIds: Set<string>, now: Date): NotPlannedReason | null {
  if (!t.isActive) return 'removed';
  if (!isCurrentStaff(t, now)) return 'left';
  const position = positionKey(t.positionId, knownPositionIds);
  if (position ? s.unplannedPositionIds.includes(position) : !s.noPositionPlanned) return 'position';
  return null;
}

/** A planned person's Last Working Day as a Malaysian date, only while it's today or later (BR-PLAN-71); else null. */
export function upcomingLastDay(resignedAt: Date | null, now: Date): string | null {
  return resignedAt && !hasLeft(resignedAt, now) ? malaysiaDate(resignedAt) : null;
}

/** The refusal for putting someone who isn't planned on a block. */
export function notPlannedMessage(name: string, reason: NotPlannedReason): string {
  if (reason === 'left') return `${name} has left.`;
  if (reason === 'position') return `${name}’s position isn’t planned (Settings → Operations → Staff to plan).`;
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
    if (p.reason === 'position') return `${blocksWord(r.count)} on ${p.name}, whose position isn’t planned.`;
    return `${blocksWord(r.count)} on a teacher who isn’t available any more.`;
  }
  return `${blocksWord(r.count)} on staff who aren’t planned: ${names(r.people.map(p => p.name))}.`;
}
