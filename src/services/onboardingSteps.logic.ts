import { createHash } from 'node:crypto';
import type { ChecklistItem, ChecklistProgressItem } from './checklist.logic.js';

// A joiner's onboarding steps (FB-109; ADR 0043; BR-ONB-23, 27): the steps key that makes a tick save exactly the task it
// was pressed on, and bringing a list up to the latest steps from Settings without losing a tick.

/** A step without its tick: what Settings decides. */
const stepOf = (t: ChecklistItem) => [t.task, t.description ?? '', t.linkLabel ?? '', t.linkUrl ?? '', t.when ?? null];

/** A fingerprint of a list's steps in order — wording, description, link and When, never the ticks. Worked out on read. */
export function stepsKeyOf(list: ChecklistItem[]): string {
  return createHash('sha256').update(JSON.stringify(list.map(stepOf))).digest('hex').slice(0, 32);
}

/** Two steps are the same when everything Settings decides about them is — the When included (BR-ONB-27). */
export const sameStep = (a: ChecklistItem, b: ChecklistItem) => JSON.stringify(stepOf(a)) === JSON.stringify(stepOf(b));

/** Does this list differ from the latest steps in Settings? */
export const differsFrom = (list: ChecklistItem[], template: ChecklistItem[]) =>
  list.length !== template.length || list.some((t, i) => !sameStep(t, template[i]));

export interface StepsUpdate {
  list: ChecklistProgressItem[];
  added: number;
  removed: number;
}

/**
 * The latest steps, keeping the tick on each step whose wording still matches (BR-ONB-27). When the same wording appears
 * more than once, the one with the same When is matched first, then the rest in order.
 */
export function updateToSteps(current: ChecklistProgressItem[], template: ChecklistItem[]): StepsUpdate {
  const used = new Set<number>();
  const take = (i: number) => { used.add(i); return current[i]; };
  const matchOf = (step: ChecklistItem): ChecklistProgressItem | null => {
    const sameWhen = current.findIndex((t, i) => !used.has(i) && t.task === step.task && (t.when ?? null) === (step.when ?? null));
    if (sameWhen >= 0) return take(sameWhen);
    const sameWords = current.findIndex((t, i) => !used.has(i) && t.task === step.task);
    return sameWords >= 0 ? take(sameWords) : null;
  };
  // Same-When matches first across the whole list, so a later step can't take an earlier one's twin.
  const exact = template.map(step => {
    const i = current.findIndex((t, j) => !used.has(j) && t.task === step.task && (t.when ?? null) === (step.when ?? null));
    return i >= 0 ? take(i) : undefined;
  });
  let added = 0;
  const list = template.map((step, i) => {
    const match = exact[i] ?? matchOf(step);
    if (!match) added += 1;
    return { ...step, done: match?.done ?? false };
  });
  return { list, added, removed: current.length - used.size };
}
