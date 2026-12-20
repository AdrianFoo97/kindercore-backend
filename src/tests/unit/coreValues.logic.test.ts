import { describe, it, expect } from 'vitest';
import {
  coreValueNamesProblem, coreValuesOf, idsOrNone, isUnreadable, linkedCoreValues, nextCoreValues, removalFromRules, withCoreValueIds,
} from '../../services/coreValues.logic.js';

// The company's core values (Settings → Company): the rules on their own, no database (ADR 0044 pieces 1 and 2;
// points-rewards.md BR-PTS-156 to 158, 162). Each value has a lasting id, which a rename or a move keeps; earning rules link
// to it by that id.

const INTEGRITY = { id: 'cv-1', name: 'Integrity' };
const KINDNESS = { id: 'cv-2', name: 'Kindness' };
/** Ids new-1, new-2, … in the order they're asked for. */
const ids = () => { let n = 0; return () => `new-${++n}`; };

describe('Core values — giving plain names a lasting id', () => {
  it('gives each plain name its own id, keeping the order, and leaves the ones that have an id as they are', () => {
    expect(withCoreValueIds(['Integrity', 'Kindness'], ids())).toEqual([{ id: 'new-1', name: 'Integrity' }, { id: 'new-2', name: 'Kindness' }]);
    expect(withCoreValueIds(['Love', KINDNESS, { name: 'Care' }, { id: '', name: 'Joy' }], ids()))
      .toEqual([{ id: 'new-1', name: 'Love' }, KINDNESS, { id: 'new-2', name: 'Care' }, { id: 'new-3', name: 'Joy' }]);
  });

  it('has nothing to do for a list that already has ids, an empty list, or no list', () => {
    for (const raw of [[INTEGRITY, KINDNESS], [], undefined, null, 'Integrity', { name: 'Integrity' }]) expect(withCoreValueIds(raw, ids()), JSON.stringify(raw)).toBeNull();
  });

  it('trims the names and drops blank lines, but keeps a name that is there twice — an admin sorts that out', () => {
    expect(withCoreValueIds([' Integrity ', '', '   ', null, 'Integrity'], ids())).toEqual([{ id: 'new-1', name: 'Integrity' }, { id: 'new-2', name: 'Integrity' }]);
  });

  it('reads a list stored as text too, as some databases send it', () => {
    expect(withCoreValueIds('["Integrity"]', ids())).toEqual([{ id: 'new-1', name: 'Integrity' }]);
    expect(withCoreValueIds(JSON.stringify([INTEGRITY]), ids())).toBeNull();
    expect(coreValuesOf(JSON.stringify([INTEGRITY, KINDNESS]))).toEqual([INTEGRITY, KINDNESS]);
  });

  it('knows a stored value that isn’t a list — which must never be replaced — from an empty or missing one', () => {
    for (const raw of ['Integrity', '{"a":1}', { a: 1 }, 5]) expect(isUnreadable(raw), JSON.stringify(raw)).toBe(true);
    for (const raw of [undefined, null, [], '[]', ['Integrity'], [INTEGRITY]]) expect(isUnreadable(raw), JSON.stringify(raw)).toBe(false);
  });
});

describe('Core values — which names can be saved (BR-PTS-158)', () => {
  it('refuses a blank name, a name over 191 characters and a name that is there twice — and says why', () => {
    expect(coreValueNamesProblem(['Integrity', '  '])).toBe('Every core value needs a name.');
    expect(coreValueNamesProblem(['x'.repeat(192)])).toBe('Keep each core value under 192 characters.');
    expect(coreValueNamesProblem(['Integrity', 'Kindness', 'Integrity'])).toBe('“Integrity” is already in the list.');
  });

  it('counts names as the same whatever their capitals and spaces (AC-PTS-177)', () => {
    expect(coreValueNamesProblem(['Kindness', 'kindness '])).toBe('“kindness” is already in the list.');
    expect(coreValueNamesProblem(['Team work', 'TEAM  WORK'])).toBe('“TEAM  WORK” is already in the list.');
  });

  it('takes a name of exactly 191 characters, spaces around it not counted, and an empty list', () => {
    expect(coreValueNamesProblem([`  ${'x'.repeat(191)}  `])).toBeNull();
    expect(coreValueNamesProblem(['Integrity', 'Kindness'])).toBeNull();
    expect(coreValueNamesProblem([])).toBeNull();
  });
});

describe('Core values — the list to store for a save', () => {
  const stored = [INTEGRITY, KINDNESS];

  it('keeps the id of a renamed or moved value, gives a new one its own, and drops a removed one (BR-PTS-156)', () => {
    expect(nextCoreValues(stored, stored, [{ id: 'cv-2', name: ' Care ' }, { id: 'cv-1', name: 'Integrity' }, { name: 'Love' }], ids()))
      .toEqual([{ id: 'cv-2', name: 'Care' }, INTEGRITY, { id: 'new-1', name: 'Love' }]);
    expect(nextCoreValues(stored, stored, [{ id: 'cv-2', name: 'Kindness' }], ids())).toEqual([KINDNESS]);
  });

  it('gives a removed name that is added again a new id, so no rule is linked to it (BR-PTS-157)', () => {
    expect(nextCoreValues(stored, stored, [INTEGRITY, { name: 'Kindness' }], ids())).toEqual([INTEGRITY, { id: 'new-1', name: 'Kindness' }]);
  });

  it('refuses a save made on a list that changed since: renamed, moved, added to, cut, or removed and added again under the same name (BR-PTS-162)', () => {
    for (const before of [[INTEGRITY, { id: 'cv-2', name: 'Care' }], [INTEGRITY, { id: 'cv-8', name: 'Kindness' }], [KINDNESS, INTEGRITY], [INTEGRITY], [...stored, { id: 'cv-3', name: 'Love' }], []]) {
      expect(nextCoreValues(stored, before, stored, ids()), JSON.stringify(before)).toBeNull();
    }
  });

  it('refuses an id that isn’t in the list, or the same id twice', () => {
    expect(nextCoreValues(stored, stored, [{ id: 'cv-9', name: 'Love' }], ids())).toBeNull();
    expect(nextCoreValues(stored, stored, [INTEGRITY, { id: 'cv-1', name: 'Honesty' }], ids())).toBeNull();
  });
});

describe('Core values — the rules linked to them', () => {
  const stored = [INTEGRITY, KINDNESS];

  it('names a rule’s values in the company’s order, reads links stored as text, and leaves out a value that’s gone', () => {
    expect(linkedCoreValues(stored, ['cv-2', 'cv-1'])).toEqual([INTEGRITY, KINDNESS]);
    expect(linkedCoreValues(stored, '["cv-2"]')).toEqual([KINDNESS]);
    expect(linkedCoreValues(stored, ['cv-9', 'cv-1'])).toEqual([INTEGRITY]);
    for (const none of [null, undefined, [], 'not a list', {}]) expect(linkedCoreValues(stored, none), String(none)).toEqual([]);
  });

  it('stores each link once, and nothing rather than an empty list', () => {
    expect(idsOrNone(['cv-1', 'cv-2', 'cv-1'])).toEqual(['cv-1', 'cv-2']);
    expect(idsOrNone([])).toBeNull();
  });

  it('counts the rules using each removed value that the admin hasn’t agreed to take off — not one no rule uses (BR-PTS-157)', () => {
    const rules = [{ id: 'a', coreValueIds: ['cv-1', 'cv-2'] }, { id: 'b', coreValueIds: '["cv-2"]' }, { id: 'c', coreValueIds: null }];
    const inUse = (removed: typeof stored, agreed: string[]) => removalFromRules(removed, rules, agreed).inUse;
    expect(inUse(stored, [])).toEqual([{ ...INTEGRITY, rules: 1 }, { ...KINDNESS, rules: 2 }]);
    expect(inUse(stored, ['cv-2'])).toEqual([{ ...INTEGRITY, rules: 1 }]);
    expect(inUse(stored, ['cv-1', 'cv-2'])).toEqual([]);
    expect(inUse([{ id: 'cv-3', name: 'Love' }], [])).toEqual([]);
  });

  it('takes removed values off the rules that had them, keeping their other links, and leaves every other rule out', () => {
    const rules = [{ id: 'a', coreValueIds: ['cv-1', 'cv-2'] }, { id: 'b', coreValueIds: ['cv-2'] }, { id: 'c', coreValueIds: ['cv-1'] }, { id: 'd', coreValueIds: null }];
    expect(removalFromRules([KINDNESS], rules, ['cv-2']).changed).toEqual([{ id: 'a', coreValueIds: ['cv-1'] }, { id: 'b', coreValueIds: null }]);
  });
});
