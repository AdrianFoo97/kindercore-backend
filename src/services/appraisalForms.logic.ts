// Appraisal forms → who each form is for (appraisal-forms.md BR-AF-2, 4, 5; ADR 0040). Only a LIVE form holds a
// position; these are the words when a position a form uses is on another live form. Pure, unit-tested — the browser
// has the same words (pages/settings/appraisalForms/formSteps.ts), kept in step by a parity test.

/** A position another live form holds, and that form's name. */
export interface LiveHolder { positionId: string; templateName: string }
/** The clashing positions of one live form, in the order of the position list. */
export interface ClashGroup { form: string; names: string[] }

/** "A", "A and B", "A, B and C". */
export const joinNames = (names: string[]): string =>
  (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** The clashes, one group per live form, in the order of `positionsInOrder` (the position list's order). */
export function clashGroups(taken: LiveHolder[], positionsInOrder: { id: string; name: string }[]): ClashGroup[] {
  const formOf = new Map(taken.map(t => [t.positionId, t.templateName]));
  const groups = new Map<string, string[]>();
  for (const p of positionsInOrder) {
    const form = formOf.get(p.id);
    if (form !== undefined) groups.set(form, [...(groups.get(form) ?? []), p.name]);
  }
  return [...groups].map(([form, names]) => ({ form, names }));
}

/** What stops a form going live (shown on Basics, and the Make-live refusal). */
export const clashProblem = ({ form, names }: ClashGroup): string => (names.length === 1
  ? `${names[0]} is on the live form “${form}” — untick it, or take it off that form first.`
  : `${joinNames(names)} are on the live form “${form}” — untick them, or take them off that form first.`);

/** The refusal when a live form's positions are changed to one another live form holds. */
export const clashRefusal = ({ form, names }: ClashGroup): string => (names.length === 1
  ? `${names[0]} is already on the live form “${form}”. Take it off there first.`
  : `${joinNames(names)} are already on the live form “${form}”. Take them off there first.`);
