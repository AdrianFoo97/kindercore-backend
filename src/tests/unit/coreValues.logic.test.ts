import { describe, it, expect } from 'vitest';
import {
  CORE_VALUE_ICONS, coreValueNamesProblem, coreValueZhNamesProblem, coreValuesOf, grantValuesWithIcons, iconOf, idsOrNone, isCoreValueIcon, isUnreadable,
  linkedCoreValues, newValueIconProblem, nextCoreValues, removalFromRules, valuesOrNone, withCoreValueIds, withIcons,
} from '../../services/coreValues.logic.js';

// The company's core values (Settings → Company): the rules on their own, no database (ADR 0044 pieces 1 and 2;
// points-rewards.md BR-PTS-156 to 158, 162). Each value has a lasting id, which a rename or a move keeps; earning rules link
// to it by that id.

const INTEGRITY = { id: 'cv-1', name: 'Integrity', icon: 'gem' as const, nameZh: null };
const KINDNESS = { id: 'cv-2', name: 'Kindness', icon: 'hand-heart' as const, nameZh: null };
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
    expect(nextCoreValues(stored, stored, [{ id: 'cv-2', name: ' Care ' }, { id: 'cv-1', name: 'Integrity' }, { name: 'Love', icon: 'heart' }], ids()))
      .toEqual([{ id: 'cv-2', name: 'Care', icon: 'hand-heart', nameZh: null }, INTEGRITY, { id: 'new-1', name: 'Love', icon: 'heart', nameZh: null }]);
    expect(nextCoreValues(stored, stored, [{ id: 'cv-2', name: 'Kindness' }], ids())).toEqual([KINDNESS]);
  });

  it('gives a removed name that is added again a new id, so no rule is linked to it (BR-PTS-157)', () => {
    expect(nextCoreValues(stored, stored, [INTEGRITY, { name: 'Kindness', icon: 'heart' }], ids())).toEqual([INTEGRITY, { id: 'new-1', name: 'Kindness', icon: 'heart', nameZh: null }]);
  });

  it('refuses a save made on a list that changed since: renamed, moved, added to, cut, or removed and added again under the same name (BR-PTS-162)', () => {
    for (const before of [[INTEGRITY, { ...KINDNESS, name: 'Care' }], [INTEGRITY, { ...KINDNESS, id: 'cv-8' }], [KINDNESS, INTEGRITY], [INTEGRITY], [...stored, { id: 'cv-3', name: 'Love', icon: 'heart' }], []]) {
      expect(nextCoreValues(stored, before, stored, ids()), JSON.stringify(before)).toBeNull();
    }
  });

  it('refuses an id that isn’t in the list, or the same id twice', () => {
    expect(nextCoreValues(stored, stored, [{ id: 'cv-9', name: 'Love' }], ids())).toBeNull();
    expect(nextCoreValues(stored, stored, [INTEGRITY, { id: 'cv-1', name: 'Honesty' }], ids())).toBeNull();
  });
});

describe('Core values — icons (ADR 0056; BR-PTS-270 to 278)', () => {
  const stored = [INTEGRITY, KINDNESS];

  it('offers exactly the 62 icons, in the picker’s order of its 9 groups, and none that already means rank, a badge, a status or something else in the app (AC-PTS-305)', () => {
    expect(CORE_VALUE_ICONS).toEqual([
      'heart', 'hand-heart', 'helping-hand', 'open-hands', 'warm-drink',
      'child', 'children', 'child-reaching', 'baby', 'pram', 'family',
      'people', 'handshake', 'carry', 'clapping', 'puzzle', 'speech', 'ear',
      'scales', 'anchor', 'fingerprint', 'raised-hand',
      'seedling', 'stairs', 'book', 'reader', 'pencil', 'graduation-cap', 'brain', 'flask', 'bulb',
      'gem', 'target', 'compass', 'peak', 'rocket', 'flame', 'stopwatch',
      'smile', 'laughing-face', 'sun', 'rainbow', 'palette', 'paintbrush', 'music', 'shapes', 'blocks',
      'dove', 'lotus', 'leaf', 'heartbeat', 'apple', 'water-drop', 'umbrella', 'first-aid',
      'globe', 'hands-circle', 'universal-access', 'languages', 'bridge', 'tree', 'recycle',
    ]);
    expect(new Set(CORE_VALUE_ICONS).size).toBe(62);
    for (const banned of [
      'shield', 'star', 'medal', 'award', 'trophy', 'crown', 'lock', 'ring', 'check', 'tick',
      'magnifying-glass', 'search', 'hourglass', 'flag', 'eye', 'house', 'home', 'bullhorn', 'link', 'gift', 'key',
    ]) {
      expect(isCoreValueIcon(banned), banned).toBe(false);
    }
  });

  it('keeps every key of the first set of 20, so a value saved with any of them shows the same icon after the change (AC-PTS-305)', () => {
    for (const key of [
      'heart', 'hand-heart', 'child', 'helping-hand', 'dove', 'people', 'handshake', 'speech', 'ear', 'globe',
      'gem', 'scales', 'anchor', 'compass', 'target', 'seedling', 'book', 'bulb', 'palette', 'smile',
    ]) {
      expect(isCoreValueIcon(key), key).toBe(true);
      expect(iconOf(key)).toBe(key);
    }
  });

  it('shows the heart for a value with no icon, an empty one, or one no longer in the set — and the icon itself otherwise (AC-PTS-300, 310)', () => {
    for (const key of [undefined, null, '', 'trophy', 'fa-heart', 5, {}]) expect(iconOf(key), String(key)).toBe('heart');
    for (const key of CORE_VALUE_ICONS) expect(iconOf(key)).toBe(key);
  });

  it('reads a value saved before icons as the heart, and keeps a stored icon that has since left the set as it was (AC-PTS-300, 310)', () => {
    expect(coreValuesOf([{ id: 'cv-1', name: 'Integrity' }, { id: 'cv-2', name: 'Kindness', icon: '' }]))
      .toEqual([{ id: 'cv-1', name: 'Integrity', icon: 'heart', nameZh: null }, { id: 'cv-2', name: 'Kindness', icon: 'heart', nameZh: null }]);
    expect(coreValuesOf([{ id: 'cv-1', name: 'Integrity', icon: 'trophy' }])).toEqual([{ id: 'cv-1', name: 'Integrity', icon: 'trophy', nameZh: null }]);
  });

  it('saves a new icon picked for a value, keeping its id and name, and lets two values share one (AC-PTS-301, 304)', () => {
    expect(nextCoreValues(stored, stored, [INTEGRITY, { ...KINDNESS, icon: 'gem' }], ids())).toEqual([INTEGRITY, { ...KINDNESS, icon: 'gem' }]);
    expect(nextCoreValues(stored, stored, [INTEGRITY, KINDNESS, { name: 'Teamwork', icon: 'people' }], ids()))
      .toEqual([INTEGRITY, KINDNESS, { id: 'new-1', name: 'Teamwork', icon: 'people', nameZh: null }]);
  });

  it('refuses a save made on a list where someone else changed only an icon meanwhile (AC-PTS-307)', () => {
    expect(nextCoreValues(stored, [INTEGRITY, { ...KINDNESS, icon: 'heart' }], [INTEGRITY, KINDNESS], ids())).toBeNull();
  });

  it('takes a list saved before icons as unchanged when the screen loaded it without icons, as they read as the heart', () => {
    const old = coreValuesOf([{ id: 'cv-1', name: 'Integrity' }]);
    expect(nextCoreValues(old, [{ id: 'cv-1', name: 'Integrity' }], [{ id: 'cv-1', name: 'Integrity', icon: 'heart' }], ids()))
      .toEqual([{ id: 'cv-1', name: 'Integrity', icon: 'heart', nameZh: null }]);
  });

  it('never changes a stored icon that has left the set by itself: sent back as the heart it shows, or not sent, it stays; a real pick replaces it (AC-PTS-310)', () => {
    const odd = [{ id: 'cv-1', name: 'Integrity', icon: 'trophy' }];
    expect(nextCoreValues(odd, odd, [{ id: 'cv-1', name: 'Integrity', icon: 'heart' }], ids())).toEqual([{ ...odd[0], nameZh: null }]);
    expect(nextCoreValues(odd, odd, [{ id: 'cv-1', name: 'Honesty' }], ids())).toEqual([{ id: 'cv-1', name: 'Honesty', icon: 'trophy', nameZh: null }]);
    expect(nextCoreValues(odd, odd, [{ id: 'cv-1', name: 'Integrity', icon: 'gem' }], ids())).toEqual([{ id: 'cv-1', name: 'Integrity', icon: 'gem', nameZh: null }]);
  });

  it('names a rule’s values with their icons, the heart for one whose icon has left the set', () => {
    expect(linkedCoreValues([{ id: 'cv-1', name: 'Integrity', icon: 'trophy' }, KINDNESS], ['cv-1', 'cv-2']))
      .toEqual([{ id: 'cv-1', name: 'Integrity', icon: 'heart', nameZh: null }, KINDNESS]);
  });

  it('keeps only each value’s id and name on a grant, never its icon, so a later icon change shows on old grants (BR-PTS-276)', () => {
    expect(valuesOrNone([INTEGRITY, KINDNESS])).toEqual([{ id: 'cv-1', name: 'Integrity' }, { id: 'cv-2', name: 'Kindness' }]);
    expect(valuesOrNone([])).toBeNull();
  });

  it('gives a grant’s values today’s icon by id: the name as given, a renamed value’s icon, and the heart for a removed one (AC-PTS-302, 308)', () => {
    const today = [{ id: 'cv-1', name: 'Care', icon: 'hand-heart' }];
    expect(grantValuesWithIcons([{ id: 'cv-1', name: 'Kindness' }, { id: 'cv-9', name: 'Gone' }], today))
      .toEqual([{ id: 'cv-1', name: 'Kindness', icon: 'hand-heart', nameZh: null }, { id: 'cv-9', name: 'Gone', icon: 'heart', nameZh: null }]);
    expect(grantValuesWithIcons('[{"id":"cv-1","name":"Kindness","icon":"gem"}]', today)).toEqual([{ id: 'cv-1', name: 'Kindness', icon: 'hand-heart', nameZh: null }]);
    expect(grantValuesWithIcons(null, today)).toBeNull();
    expect(withIcons([{ id: 'cv-1', count: 2 }], today)).toEqual([{ id: 'cv-1', count: 2, icon: 'hand-heart', nameZh: null }]);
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
    expect(inUse([{ id: 'cv-3', name: 'Love', icon: 'heart' }] as unknown as typeof stored, [])).toEqual([]);
  });

  it('takes removed values off the rules that had them, keeping their other links, and leaves every other rule out', () => {
    const rules = [{ id: 'a', coreValueIds: ['cv-1', 'cv-2'] }, { id: 'b', coreValueIds: ['cv-2'] }, { id: 'c', coreValueIds: ['cv-1'] }, { id: 'd', coreValueIds: null }];
    expect(removalFromRules([KINDNESS], rules, ['cv-2']).changed).toEqual([{ id: 'a', coreValueIds: ['cv-1'] }, { id: 'b', coreValueIds: null }]);
  });
});

describe('Core values — Chinese names and a new value’s icon (ADR 0070; BR-PTS-282, 283, 285)', () => {
  const KIND_ZH = { ...KINDNESS, nameZh: '仁爱' };
  const stored = [INTEGRITY, KIND_ZH];

  it('refuses a new value with no icon chosen — “Choose an icon.” — but lets a value already in the list be saved without one (BR-PTS-283)', () => {
    expect(newValueIconProblem([INTEGRITY, { name: 'Teamwork' }])).toBe('Choose an icon.');
    expect(newValueIconProblem([INTEGRITY, { name: 'Teamwork', icon: 'people' }])).toBeNull();
    expect(newValueIconProblem([{ id: 'cv-1', name: 'Integrity' }, { id: 'cv-2', name: 'Care' }])).toBeNull();
    expect(newValueIconProblem([])).toBeNull();
  });

  it('reads a stored Chinese name, and a blank, missing or non-text one as none', () => {
    expect(coreValuesOf([
      { id: 'cv-1', name: 'Integrity', icon: 'gem', nameZh: '诚信' },
      { id: 'cv-2', name: 'Kindness', icon: 'gem', nameZh: '   ' },
      { id: 'cv-3', name: 'Joy', icon: 'gem' },
      { id: 'cv-4', name: 'Love', icon: 'gem', nameZh: 5 },
    ]).map(v => v.nameZh)).toEqual(['诚信', null, null, null]);
  });

  it('keeps a stored Chinese name when the save leaves it out, clears it when sent empty or null, and trims a new one', () => {
    const save = (values: Parameters<typeof nextCoreValues>[2]) => nextCoreValues(stored, stored, values, ids())?.map(v => v.nameZh);
    expect(save([INTEGRITY, { id: 'cv-2', name: 'Kindness' }])).toEqual([null, '仁爱']);
    expect(save([INTEGRITY, { id: 'cv-2', name: 'Kindness', nameZh: '' }])).toEqual([null, null]);
    expect(save([INTEGRITY, { id: 'cv-2', name: 'Kindness', nameZh: null }])).toEqual([null, null]);
    expect(save([{ id: 'cv-1', name: 'Integrity', nameZh: '  诚信  ' }, KIND_ZH])).toEqual(['诚信', '仁爱']);
    expect(save([INTEGRITY, KIND_ZH, { name: 'Joy', icon: 'smile', nameZh: '快乐' }])).toEqual([null, '仁爱', '快乐']);
  });

  it('refuses a save made on a list where someone else changed only a Chinese name meanwhile', () => {
    expect(nextCoreValues(stored, [INTEGRITY, KINDNESS], [INTEGRITY, KIND_ZH], ids())).toBeNull();
    expect(nextCoreValues(stored, [INTEGRITY, { ...KINDNESS, nameZh: '慈爱' }], [INTEGRITY, KIND_ZH], ids())).toBeNull();
    expect(nextCoreValues(stored, [INTEGRITY, { ...KINDNESS, nameZh: ' 仁爱 ' }], [INTEGRITY, KIND_ZH], ids())).not.toBeNull();
  });

  it('refuses two values with the same Chinese name, compared the way English names are, and one over 191 characters; blank ones never clash', () => {
    expect(coreValueZhNamesProblem([{ nameZh: '仁爱' }, { nameZh: ' 仁爱 ' }])).toBe('仁爱 is already a core value.');
    expect(coreValueZhNamesProblem([{ nameZh: 'Ren Ai' }, { nameZh: 'ren  ai' }])).toBe('ren  ai is already a core value.');
    expect(coreValueZhNamesProblem([{ nameZh: 'x'.repeat(192) }])).toBe('Keep each Chinese name under 192 characters.');
    expect(coreValueZhNamesProblem([{ nameZh: 'x'.repeat(191) }, { nameZh: null }, { nameZh: '' }, { nameZh: null }, {}])).toBeNull();
  });

  it('gives a grant its value’s Chinese name only while the name it was given in is still the value’s name (BR-PTS-285, AC-PTS-324)', () => {
    const today = [{ id: 'cv-2', name: 'Care', icon: 'hand-heart', nameZh: '关怀' }];
    expect(grantValuesWithIcons([{ id: 'cv-2', name: 'Kindness' }], today)).toEqual([{ id: 'cv-2', name: 'Kindness', icon: 'hand-heart', nameZh: null }]);
    expect(grantValuesWithIcons([{ id: 'cv-2', name: 'Care' }], today)).toEqual([{ id: 'cv-2', name: 'Care', icon: 'hand-heart', nameZh: '关怀' }]);
    expect(grantValuesWithIcons([{ id: 'cv-9', name: 'Care' }], today)).toEqual([{ id: 'cv-9', name: 'Care', icon: 'heart', nameZh: null }]);
    // Something that names no value (a count by id) reads today's.
    expect(withIcons([{ id: 'cv-2', count: 3 }], today)).toEqual([{ id: 'cv-2', count: 3, icon: 'hand-heart', nameZh: '关怀' }]);
  });

  it('names a rule’s values with today’s Chinese name, and never keeps the Chinese name on a grant', () => {
    expect(linkedCoreValues(stored, ['cv-2'])).toEqual([{ id: 'cv-2', name: 'Kindness', icon: 'hand-heart', nameZh: '仁爱' }]);
    expect(valuesOrNone([KIND_ZH])).toEqual([{ id: 'cv-2', name: 'Kindness' }]);
  });
});
