// Shadowing (operations-planner.md §14, BR-PLAN-130 to 147; ADR 0079): "A shadows B" lets A see B's published lessons on
// A's own Timetable. The rules for setting a list, and which stored links count, with no database. Pure, unit-tested.

/** One person may shadow at most this many colleagues (BR-PLAN-133); any number may shadow one person. */
export const MAX_SHADOWED = 3;

/** A staff member as these rules need them: their name and whether they're current staff now (isCurrentStaff). */
export interface ShadowPerson { name: string; current: boolean }

/** A stored link: A (`teacherId`) shadows B (`shadowedTeacherId`). */
export interface ShadowLink { teacherId: string; shadowedTeacherId: string }

/** Only links where both people are current staff count (BR-PLAN-142): a leaver's links are kept but skipped. */
export const liveLinks = <T extends ShadowLink>(links: T[], people: Map<string, ShadowPerson>): T[] =>
  links.filter(l => !!people.get(l.teacherId)?.current && !!people.get(l.shadowedTeacherId)?.current);

/**
 * Why A may not shadow exactly `wanted` (the final list), or null when they may. Refused, never trimmed: A themselves, the
 * same person twice, someone who isn't (or is no longer) current staff, A who has left, or more than 3 — the cap applies
 * only when the list adds someone, so a link that came back after a cancelled leaving doesn't lock the list (§14.6).
 * `live` is A's links that count now.
 */
export function shadowProblem(a: { id: string } & ShadowPerson, wanted: string[], live: string[], people: Map<string, ShadowPerson>): string | null {
  if (!a.current) return `${a.name} has left, so they can’t shadow anyone.`;
  if (wanted.includes(a.id)) return `${a.name} can’t shadow themselves.`;
  const seen = new Set<string>();
  for (const id of wanted) {
    const b = people.get(id);
    if (!b) return 'One of the people chosen isn’t a staff member any more. Refresh and try again.';
    if (seen.has(id)) return `${b.name} is chosen twice.`;
    if (!b.current) return `${b.name} has left, so they can’t be shadowed.`;
    seen.add(id);
  }
  const adds = wanted.some(id => !live.includes(id));
  if (adds && wanted.length > MAX_SHADOWED) return `${a.name} already shadows ${MAX_SHADOWED} people. Remove one first.`;
  return null;
}

/**
 * What saving `wanted` changes among A's links: who to add, and which live links to remove. A link to someone who isn't
 * current staff isn't on screen, so it's never removed here — it's kept, to come back if their leaving is undone.
 */
export function shadowChanges(live: string[], wanted: string[]): { add: string[]; remove: string[] } {
  return { add: wanted.filter(id => !live.includes(id)), remove: live.filter(id => !wanted.includes(id)) };
}
