import { nameKey } from './branches.logic.js';
import { malaysiaDate } from './staffAccess.service.js';

// A colleague's points request (ADR 0045; points-rewards.md §6.14): the rules on their own, no database.

/** The most a request's "what they saw" may say. */
export const REQUEST_NOTE_MAX = 500;

/** The Malaysian month a request is sent in ('YYYY-MM'): one a month for the same people and rule (BR-PTS-174). */
export const onceMonthOf = (at: Date): string => malaysiaDate(at).slice(0, 7);

/** Why a colleague can't be picked: you may grant them yourself (BR-PTS-167), or nobody can decide (BR-PTS-169). */
export type PickBlock = 'canGrant' | 'noDecider';

export interface Colleague { teacherId: string; name: string; branch: string | null; position: string | null }

/**
 * Colleagues as the request form lists them (BR-PTS-166): by name only. Two current staff with the same name (ignoring
 * capitals and spaces) also show their branch, and their position when the branch is the same too. A to Z.
 */
export function colleagueLabels(people: readonly Colleague[]): { teacherId: string; name: string; branch?: string; position?: string }[] {
  const byName = new Map<string, Colleague[]>();
  for (const p of people) byName.set(nameKey(p.name), [...(byName.get(nameKey(p.name)) ?? []), p]);
  return [...people].sort((a, b) => a.name.localeCompare(b.name)).map(p => {
    const twins = byName.get(nameKey(p.name))!.filter(o => o !== p);
    if (!twins.length) return { teacherId: p.teacherId, name: p.name };
    const sameBranch = twins.some(o => (o.branch ?? '') === (p.branch ?? ''));
    return {
      teacherId: p.teacherId, name: p.name,
      ...(p.branch ? { branch: p.branch } : {}),
      ...(sameBranch && p.position ? { position: p.position } : {}),
    };
  });
}
