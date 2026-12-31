import { describe, it, expect } from 'vitest';
import { isMoment, levelOf, mayReadMomentNote, momentOpens, momentsOf, nextOf, strengthsOf, topValueOf, type GrantRow } from '../../services/strengths.logic.js';

// My strengths (FB-116; ADR 0052; points-rewards.md BR-PTS-183 to 199): the core values someone has been recognised for,
// counted on read from their grants. One moment per value on a grant; one person counts once a day for the same value.

const CARE = { id: 'v-care', name: 'Care', icon: 'hand-heart' };
const GROW = { id: 'v-grow', name: 'Growth', icon: 'seedling' };
const TEAM = { id: 'v-team', name: 'Teamwork', icon: 'people' };
const COMPANY = [CARE, GROW, TEAM];
let n = 0;
const grant = (date: string, values: { id: string; name: string }[], over: Partial<GrantRow> = {}): GrantRow => ({
  id: `g${n++}`, date, createdAt: `${date}T02:00:00.000Z`, label: 'Helped a parent', coreValues: values,
  createdByUserId: `u-hr-${n}`, createdBy: null, suggestedByUserId: null, suggestedByName: null, selfRequested: false, ...over,
});

describe('My strengths — levels', () => {
  it('reaches Starter at 3, Role Model at 8 and Champion at 15, and says how many more to the next', () => {
    expect([0, 2, 3, 7, 8, 14, 15, 40].map(levelOf)).toEqual([null, null, 'Starter', 'Starter', 'Role Model', 'Role Model', 'Champion', 'Champion']);
    expect(nextOf(0)).toEqual({ level: 'Starter', more: 3 });
    expect(nextOf(9)).toEqual({ level: 'Champion', more: 6 });
    expect(nextOf(15)).toBeNull();
  });
});

describe('My strengths — counting', () => {
  it('counts one moment per value on a grant, and one person once a day for the same value', () => {
    const rows = [
      grant('2026-12-01', [CARE, GROW], { createdByUserId: 'u-a' }),
      grant('2026-12-01', [CARE], { createdByUserId: 'u-a' }),           // same person, same day, same value: once
      grant('2026-12-01', [CARE], { createdByUserId: 'u-b' }),           // someone else that day: counts
      grant('2026-12-02', [CARE], { createdByUserId: 'u-a' }),           // the next day: counts
      grant('2026-12-03', [CARE], { createdByUserId: 'u-hr', suggestedByUserId: 'u-a' }), // suggested by u-a: u-a recognised them
      grant('2026-12-03', [CARE], { createdByUserId: 'u-a' }),           // u-a again that day: once
    ];
    expect(strengthsOf(rows, COMPANY).map(s => [s.name, s.count])).toEqual([['Care', 4], ['Growth', 1], ['Teamwork', 0]]);
  });

  it('puts a value no longer in the company list last, with the name of its latest moment, whatever its count — and never as the top value', () => {
    const OLD = { id: 'v-old', name: 'Kindness', icon: 'gem' };
    const rows = [
      ...[1, 2, 3, 4, 5].map(d => grant(`2026-11-0${d}`, [{ ...OLD, name: d === 5 ? 'Kindness first' : 'Kindness' }])),
      grant('2026-12-01', [GROW]), grant('2026-12-02', [GROW]), grant('2026-12-03', [GROW]),
    ];
    const values = strengthsOf(rows, COMPANY);
    expect(values.map(s => [s.id, s.count, s.removed])).toEqual([['v-grow', 3, false], ['v-care', 0, false], ['v-team', 0, false], ['v-old', 5, true]]);
    expect(values[3].name).toBe('Kindness first');
    expect(values.map(s => s.icon)).toEqual(['seedling', 'hand-heart', 'people', 'heart']);
    expect(topValueOf(values)?.id).toBe('v-grow');
    expect(topValueOf(strengthsOf(rows.slice(0, 5), COMPANY))).toBeNull();
  });

  it('names a value as the company calls it now, and gives no top value below Starter', () => {
    const rows = [grant('2026-12-01', [{ id: 'v-care', name: 'Caring' }]), grant('2026-12-02', [{ id: 'v-care', name: 'Caring' }])];
    const values = strengthsOf(rows, COMPANY);
    expect(values[0]).toMatchObject({ name: 'Care', count: 2, level: null, next: { level: 'Starter', more: 1 } });
    expect(topValueOf(values)).toBeNull();
  });

  it('gives the same answer whatever order the rows come in, and reads values stored as text', () => {
    const rows = [grant('2026-12-03', [TEAM]), grant('2026-12-01', [CARE]), grant('2026-12-02', [CARE], { coreValues: JSON.stringify([CARE]) })];
    expect(strengthsOf(rows, COMPANY)).toEqual(strengthsOf([...rows].reverse(), COMPANY));
    expect(strengthsOf(rows, COMPANY)[0]).toMatchObject({ id: 'v-care', count: 2 });
  });
});

// My values in action shows every school value (§6.28a; BR-PTS-372 to 376; AC-PTS-426 to 428): every current core value with
// its count ("Not yet" at 0) and its place in Settings → Company, so the page can colour it as Settings does; removed values
// last, only once recognised. The Known for value comes first; the rest most recognised first, equal counts and every
// "Not yet" in the Settings order. The Known for value's own tie stays "recognised most recently" (BR-PTS-188).
describe('My values in action — every school value (§6.28a)', () => {
  const KINDNESS = { id: 'v-kind', name: 'Kindness', icon: 'hand-heart' };
  const INTEGRITY = { id: 'v-int', name: 'Integrity', icon: 'scales' };
  const TEAMWORK = { id: 'v-teamwork', name: 'Teamwork', icon: 'people' };
  const LOVE = { id: 'v-love', name: 'Love', icon: 'heart' };
  const RESPECT = { id: 'v-respect', name: 'Respect', icon: 'handshake' };
  const SCHOOL = [KINDNESS, INTEGRITY, TEAMWORK, LOVE, RESPECT];
  /** One moment a day for a value, from a different person each time, on these days of December. */
  const onDays = (value: { id: string; name: string }, days: number[]) =>
    days.map(d => grant(`2026-12-${String(d).padStart(2, '0')}`, [value]));
  const listed = (values: ReturnType<typeof strengthsOf>) => values.map(s => [s.name, s.count, s.place]);

  it('lists every school value with its place in Settings: the Known for value, then the most recognised, then equal counts and every “Not yet” in the Settings order — never by who was recognised most recently (AC-PTS-426)', () => {
    // Love's moments are the latest, but Integrity comes before it in Settings, so it comes first.
    const rows = [...onDays(KINDNESS, [1, 2, 3, 4]), ...onDays(INTEGRITY, [5, 6, 7]), ...onDays(LOVE, [10, 11, 12])];
    const values = strengthsOf(rows, SCHOOL);
    expect(listed(values)).toEqual([
      ['Kindness', 4, 0], ['Integrity', 3, 1], ['Love', 3, 3], ['Teamwork', 0, 2], ['Respect', 0, 4],
    ]);
    expect(values.map(s => s.removed)).toEqual([false, false, false, false, false]);
    expect(topValueOf(values)?.id).toBe('v-kind');
  });

  it('lists every value as “Not yet” in the Settings order for a new joiner with no moments, with no Known for value (AC-PTS-427)', () => {
    const values = strengthsOf([], SCHOOL);
    expect(listed(values)).toEqual([
      ['Kindness', 0, 0], ['Integrity', 0, 1], ['Teamwork', 0, 2], ['Love', 0, 3], ['Respect', 0, 4],
    ]);
    expect(topValueOf(values)).toBeNull();
  });

  it('puts the Known for value first when two values are equal — the one recognised most recently, as before — and the other with the rest (BR-PTS-188)', () => {
    // Integrity and Love both at 3; Love's are the latest, so Love is the Known for value though Integrity is first in Settings.
    const rows = [...onDays(INTEGRITY, [1, 2, 3]), ...onDays(LOVE, [10, 11, 12])];
    const values = strengthsOf(rows, SCHOOL);
    expect(topValueOf(values)?.id).toBe('v-love');
    expect(listed(values)).toEqual([
      ['Love', 3, 3], ['Integrity', 3, 1], ['Kindness', 0, 0], ['Teamwork', 0, 2], ['Respect', 0, 4],
    ]);
  });

  it('shows a removed value only once recognised, after every current value — “Not yet” ones too — most recognised first, with no place, and never as the Known for value (AC-PTS-428)', () => {
    const PATIENCE = { id: 'v-patience', name: 'Patience' };
    const GRIT = { id: 'v-grit', name: 'Grit' };
    const CURIOSITY = { id: 'v-curious', name: 'Curiosity', icon: 'lightbulb' }; // added later: "Not yet"
    const rows = [...onDays(GRIT, [1, 2]), ...onDays(PATIENCE, [3, 4, 5, 6]), ...onDays(KINDNESS, [7])];
    const values = strengthsOf(rows, [KINDNESS, CURIOSITY]);
    expect(values.map(s => [s.name, s.count, s.place, s.removed])).toEqual([
      ['Kindness', 1, 0, false], ['Curiosity', 0, 1, false], ['Patience', 4, null, true], ['Grit', 2, null, true],
    ]);
    expect(topValueOf(values)).toBeNull();
  });
});

describe('My strengths — moments', () => {
  it('lists each grant that carried a value, newest first, with the values as named now — never the points or who granted it', () => {
    const rows = [
      grant('2026-12-01', [{ id: 'v-care', name: 'Caring' }], { label: 'Calmed a child' }),
      grant('2026-12-05', [GROW, TEAM], { label: 'Ran a workshop', suggestedByName: 'Ali' }),
      grant('2026-12-06', [], { label: 'Other reason' }),
    ];
    const moments = momentsOf(rows, COMPANY);
    expect(moments.map(m => [m.date, m.rule, m.values, m.suggestedByName])).toEqual([
      ['2026-12-05', 'Ran a workshop', [{ name: 'Growth', icon: 'seedling', nameZh: null }, { name: 'Teamwork', icon: 'people', nameZh: null }], 'Ali'],
      ['2026-12-01', 'Calmed a child', [{ name: 'Care', icon: 'hand-heart', nameZh: null }], null],
    ]);
    expect(Object.keys(moments[0]).sort()).toEqual(['at', 'date', 'id', 'rule', 'selfRequested', 'suggestedByName', 'values']);
  });

  it('gives each moment the moment it was given, in UTC, and says whether they nominated themselves for it (ADR 0052 C, 0055)', () => {
    const rows = [
      grant('2026-12-05', [CARE], { createdAt: new Date('2026-12-04T16:30:00.000Z') }),
      grant('2026-12-06', [CARE], { createdAt: '2026-12-06T01:15:00.000Z', selfRequested: true }),
    ];
    expect(momentsOf(rows, COMPANY).map(m => [m.at, m.selfRequested])).toEqual([
      ['2026-12-06T01:15:00.000Z', true],
      ['2026-12-04T16:30:00.000Z', false],
    ]);
  });

  it('names a removed value as it was on the grant, with the heart (AC-PTS-308)', () => {
    const rows = [grant('2026-12-01', [{ id: 'v-gone', name: 'Kindness' }])];
    expect(momentsOf(rows, COMPANY)[0].values).toEqual([{ name: 'Kindness', icon: 'heart', nameZh: null }]);
  });

  it('counts only an earned grant that carried a core value as a moment', () => {
    expect(isMoment({ kind: 'earned', coreValues: [CARE] })).toBe(true);
    expect(isMoment({ kind: 'earned', coreValues: '[{"id":"v-care","name":"Care"}]' })).toBe(true);
    for (const row of [{ kind: 'earned', coreValues: null }, { kind: 'earned', coreValues: [] }, { kind: 'redeemed', coreValues: [CARE] }, { kind: 'adjusted', coreValues: [CARE] }]) {
      expect(isMoment(row), JSON.stringify(row)).toBe(false);
    }
  });
});

describe('My strengths — nominating themselves (ADR 0055; Q43 b)', () => {
  it('counts their own nominations as moments, once a day per value, as they recognised themselves', () => {
    const rows = [
      grant('2026-12-01', [CARE], { selfRequested: true, createdByUserId: 'u-approver', suggestedByUserId: 'u-me' }),
      grant('2026-12-01', [CARE], { selfRequested: true, createdByUserId: 'u-other-approver', suggestedByUserId: 'u-me' }),
      grant('2026-12-02', [CARE], { selfRequested: true, createdByUserId: 'u-approver', suggestedByUserId: 'u-me' }),
    ];
    expect(strengthsOf(rows, COMPANY).map(s => [s.name, s.count])).toEqual([['Care', 2], ['Growth', 0], ['Teamwork', 0]]);
  });

  it('never counts the approver of their own nomination as the one who recognised them, so the approver’s own grant that day still counts', () => {
    const rows = [
      grant('2026-12-01', [CARE], { selfRequested: true, createdByUserId: 'u-approver', suggestedByUserId: 'u-me' }),
      grant('2026-12-01', [CARE], { createdByUserId: 'u-approver' }),
      grant('2026-12-01', [CARE], { createdByUserId: 'u-hr', suggestedByUserId: 'u-colleague' }),
    ];
    expect(strengthsOf(rows, COMPANY).map(s => [s.name, s.count])).toEqual([['Care', 3], ['Growth', 0], ['Teamwork', 0]]);
  });
});

describe('My strengths — Chinese names (ADR 0070; BR-PTS-282)', () => {
  const CARE_ZH = { ...CARE, nameZh: '关怀' };
  const ZH_COMPANY = [CARE_ZH, GROW, TEAM];

  it('gives each strength the value’s Chinese name today, and none to a value with no Chinese name or one no longer in the list', () => {
    const rows = [
      grant('2026-12-01', [CARE, GROW, { id: 'v-gone', name: 'Kindness' }], { createdByUserId: 'u-a' }),
      grant('2026-12-02', [CARE], { createdByUserId: 'u-a' }),
    ];
    expect(strengthsOf(rows, ZH_COMPANY).map(s => [s.name, s.nameZh])).toEqual([['Care', '关怀'], ['Growth', null], ['Teamwork', null], ['Kindness', null]]);
  });

  it('names a moment’s value with today’s name and today’s Chinese name — never the old English with the new Chinese', () => {
    const rows = [grant('2026-12-01', [{ id: 'v-care', name: 'Caring' }, { id: 'v-gone', name: 'Kindness' }])];
    expect(momentsOf(rows, ZH_COMPANY)[0].values).toEqual([
      { name: 'Care', icon: 'hand-heart', nameZh: '关怀' },
      { name: 'Kindness', icon: 'heart', nameZh: null },
    ]);
  });
});

describe('A moment opens (ADR 0080; BR-PTS-354 to 360)', () => {
  it('opens every moment an approved nomination made, and never a direct grant', () => {
    expect(momentOpens({ nominated: true })).toBe(true);
    expect(momentOpens({ nominated: false })).toBe(false);
  });

  /** Who is reading, as the sheet's reply knows them: the person, a whole-school HR desk or an admin, the nominator. */
  const reader = (over: Partial<{ isOwner: boolean; isWholeSchoolHr: boolean; isNominator: boolean }> = {}) =>
    ({ isOwner: false, isWholeSchoolHr: false, isNominator: false, ...over });

  it('shows the person a colleague’s words only when the nomination was sent after the form said so (Q51 a)', () => {
    expect(mayReadMomentNote({ ...reader({ isOwner: true }), selfRequested: false, receiverSeesNote: true })).toBe(true);
    expect(mayReadMomentNote({ ...reader({ isOwner: true }), selfRequested: false, receiverSeesNote: false })).toBe(false);
  });

  it('always shows the person their own self-nomination’s words, old ones too (BR-PTS-359)', () => {
    expect(mayReadMomentNote({ ...reader({ isOwner: true }), selfRequested: true, receiverSeesNote: false })).toBe(true);
  });

  it('always shows the words to whole-school HR and admins viewing someone’s moments, whatever the nomination (BR-PTS-371; AC-PTS-423, 424)', () => {
    for (const selfRequested of [false, true]) {
      for (const receiverSeesNote of [false, true]) {
        expect(mayReadMomentNote({ ...reader({ isWholeSchoolHr: true }), selfRequested, receiverSeesNote })).toBe(true);
      }
    }
  });

  it('never shows the words to a manager in the line who isn’t whole-school HR or an admin — even on a self-nomination — unless they wrote them (BR-PTS-371; AC-PTS-423 to 425)', () => {
    for (const selfRequested of [false, true]) {
      for (const receiverSeesNote of [false, true]) {
        expect(mayReadMomentNote({ ...reader(), selfRequested, receiverSeesNote }), `self ${selfRequested}, told ${receiverSeesNote}`).toBe(false);
      }
    }
    expect(mayReadMomentNote({ ...reader({ isNominator: true }), selfRequested: false, receiverSeesNote: false })).toBe(true);
  });
});
